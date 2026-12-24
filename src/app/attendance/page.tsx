"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  LogOut,
  MapPin,
  MapPinOff,
  Radio,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
import { SelfieCheckInPanel } from "@/components/attendance/selfie-checkin-panel";
import { LocationOnboardingDialog } from "@/components/mobile/location-onboarding-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  flushOfflineLocationQueue,
  getQueuedLocationCount,
  stageOrQueueLocationPing,
} from "@/lib/location-queue";
import {
  getShiftLocationWatcherState,
  startShiftLocationWatcher,
  stopShiftLocationWatcher,
  type LocationPingEvent,
} from "@/lib/mobile/capacitor-location";
import { trpc } from "@/lib/trpc/client";

type AttendanceStatus = "PRESENT" | "LATE" | "HALF_DAY" | "ABSENT" | "LEAVE";

const STATUS_BADGE_CLASS: Record<AttendanceStatus, string> = {
  PRESENT: "bg-emerald-100 text-emerald-800 border-emerald-200",
  LATE: "bg-amber-100 text-amber-800 border-amber-200",
  HALF_DAY: "bg-orange-100 text-orange-800 border-orange-200",
  LEAVE: "bg-blue-100 text-blue-800 border-blue-200",
  ABSENT: "bg-red-100 text-red-800 border-red-200",
};

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: "Present",
  LATE: "Late",
  HALF_DAY: "Half Day",
  LEAVE: "Leave",
  ABSENT: "Absent",
};

interface GeoPosition {
  lat: number;
  lng: number;
  accuracy: number;
}

function capturePosition(): Promise<GeoPosition | null> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 6500);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        window.clearTimeout(timer);
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      () => {
        window.clearTimeout(timer);
        resolve(null);
      },
      {
        enableHighAccuracy: true,
        timeout: 6000,
        maximumAge: 0,
      },
    );
  });
}

function formatTime(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.floor(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hrs}h ${mins}m`;
}

function getCurrentMonthString(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function shiftMonth(month: string, delta: number): string {
  const [yStr, mStr] = month.split("-");
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function formatMonthLabel(month: string): string {
  const [yStr, mStr] = month.split("-");
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
  return date.toLocaleDateString([], {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function AttendancePage() {
  return (
    <AppShell title="Daily Attendance">
      {(session) => <AttendanceContent session={session} />}
    </AppShell>
  );
}

function AttendanceContent({ session }: { session: AppSessionData }) {
  const canView = session.permissions.attendance?.canView === true;
  const canCreate = session.permissions.attendance?.canCreate === true;
  const isAdminScope =
    session.permissions.attendance?.scope === "all" ||
    session.user.isSystemRole;
  const canStageLocation = session.permissions.location?.canCreate === true;

  const [selectedMonth, setSelectedMonth] = useState<string>(
    getCurrentMonthString,
  );
  const [capturingGps, setCapturingGps] = useState(false);

  // Live-ping staging & offline queue state
  const [queuedCount, setQueuedCount] = useState(0);
  const [lastStagedAt, setLastStagedAt] = useState<string | null>(null);
  const [lastStagedCoords, setLastStagedCoords] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);
  const [trackingRevoked, setTrackingRevoked] = useState(false);
  const [stagingPing, setStagingPing] = useState(false);
  const [syncingPings, setSyncingPings] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [watcherActive, setWatcherActive] = useState<boolean>(
    () => getShiftLocationWatcherState().active,
  );

  useEffect(() => {
    const refreshQueue = () => {
      void getQueuedLocationCount()
        .then((count) => setQueuedCount(count))
        .catch(() => undefined);
    };

    refreshQueue();
    window.addEventListener("rami:location-queue-updated", refreshQueue);
    return () => {
      window.removeEventListener("rami:location-queue-updated", refreshQueue);
      void stopShiftLocationWatcher();
    };
  }, []);

  const startTrackingWatcher = useCallback(async () => {
    try {
      const state = await startShiftLocationWatcher({
        onPingResult: (result: LocationPingEvent) => {
          setLastStagedAt(result.recordedAt);
          setLastStagedCoords({
            lat: result.lat,
            lng: result.lng,
            accuracy: result.accuracy ?? 0,
          });
          void getQueuedLocationCount()
            .then((count) => setQueuedCount(count))
            .catch(() => undefined);
        },
        onRevoked: () => {
          setTrackingRevoked(true);
          setWatcherActive(false);
          toast.error("Location tracking has been revoked by an administrator.");
        },
        onError: (err) => {
          toast.error(err.message);
        },
      });
      setWatcherActive(state.active);
      setTrackingRevoked(false);
    } catch (err) {
      setWatcherActive(false);
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to start shift location tracking",
      );
    }
  }, []);

  const utils = trpc.useUtils();

  const todayQuery = trpc.attendance.getMyToday.useQuery(undefined, {
    enabled: canView,
  });

  useEffect(() => {
    if (todayQuery.data?.record?.checkOutAt && watcherActive) {
      void stopShiftLocationWatcher().then(() => setWatcherActive(false));
    }
  }, [todayQuery.data?.record?.checkOutAt, watcherActive]);

  const historyQuery = trpc.attendance.listMyHistory.useQuery(
    { month: selectedMonth },
    { enabled: canView },
  );

  const checkInMutation = trpc.attendance.checkIn.useMutation({
    onSuccess: () => {
      toast.success("Checked in successfully");
      void utils.attendance.getMyToday.invalidate();
      void utils.attendance.listMyHistory.invalidate();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const checkOutMutation = trpc.attendance.checkOut.useMutation({
    onSuccess: () => {
      toast.success("Checked out successfully");
      void utils.attendance.getMyToday.invalidate();
      void utils.attendance.listMyHistory.invalidate();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const handleSelfieCheckIn = useCallback(
    async (payload: {
      lat: number;
      lng: number;
      accuracy: number;
      selfieDataUrl: string;
    }) => {
      await checkInMutation.mutateAsync({
        lat: payload.lat,
        lng: payload.lng,
        accuracy: payload.accuracy,
        selfieDataUrl: payload.selfieDataUrl,
        shiftId: todayQuery.data?.shift?.id,
      });

      if (canStageLocation && !trackingRevoked) {
        const acknowledged =
          typeof window !== "undefined" &&
          window.localStorage.getItem("rami_location_onboarding_ack") === "1";
        if (acknowledged) {
          await startTrackingWatcher();
        } else {
          setOnboardingOpen(true);
        }
      }
    },
    [
      canStageLocation,
      checkInMutation,
      startTrackingWatcher,
      todayQuery.data?.shift?.id,
      trackingRevoked,
    ],
  );

  const handleCheckOut = useCallback(async () => {
    setCapturingGps(true);
    try {
      const coords = await capturePosition();
      if (!coords) {
        toast.info(
          "Location unavailable — checking out without GPS coordinates",
        );
      }
      await checkOutMutation.mutateAsync(
        coords
          ? {
              lat: coords.lat,
              lng: coords.lng,
              accuracy: coords.accuracy,
            }
          : undefined,
      );
      await stopShiftLocationWatcher();
      setWatcherActive(false);
      await flushOfflineLocationQueue()
        .then(async (res) => {
          setQueuedCount(res.remainingCount);
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("rami:location-queue-updated"));
          }
          if (res.flushedCount === 0) {
            await fetch("/api/location/batch-sync", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({}),
            }).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    } finally {
      setCapturingGps(false);
    }
  }, [checkOutMutation]);

  const handleSendLivePing = useCallback(async () => {
    setStagingPing(true);
    try {
      const coords = await capturePosition();
      if (!coords) {
        toast.error(
          "Unable to capture browser location. Check location permissions.",
        );
        return;
      }

      const nowIso = new Date().toISOString();
      const result = await stageOrQueueLocationPing({
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
        recordedAt: nowIso,
        source: "web",
      });

      const count = await getQueuedLocationCount().catch(() => queuedCount);
      setQueuedCount(count);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("rami:location-queue-updated"));
      }

      if (result.status === "revoked") {
        setTrackingRevoked(true);
        toast.error("Location tracking has been revoked by an administrator.");
      } else if (result.status === "staged") {
        setTrackingRevoked(false);
        setLastStagedAt(nowIso);
        setLastStagedCoords(coords);
        toast.success("Live GPS ping staged");
      } else {
        setTrackingRevoked(false);
        setLastStagedAt(nowIso);
        setLastStagedCoords(coords);
        toast.info("Offline — GPS ping queued locally for sync");
      }
    } finally {
      setStagingPing(false);
    }
  }, [queuedCount]);

  const handleSyncStagedPoints = useCallback(async () => {
    setSyncingPings(true);
    try {
      const res = await flushOfflineLocationQueue();
      setQueuedCount(res.remainingCount);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("rami:location-queue-updated"));
      }

      if (res.flushedCount === 0) {
        const apiRes = await fetch("/api/location/batch-sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        if (!apiRes.ok) {
          toast.error("Failed to sync staged location points");
          return;
        }
        const data = (await apiRes.json()) as { insertedCount?: number };
        toast.success(
          `Synced ${data.insertedCount ?? 0} staged point(s) to database`,
        );
      } else {
        toast.success(
          `Synced ${res.flushedCount} queued point(s) to database`,
        );
      }
    } catch {
      toast.error("Failed to sync staged location points");
    } finally {
      setSyncingPings(false);
    }
  }, []);

  const heroStatus = useMemo(() => {
    const rec = todayQuery.data?.record;
    if (!rec) {
      return {
        label: "Not Checked In",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
      };
    }
    if (rec.checkOutAt) {
      return {
        label: `Checked Out · ${formatDuration(rec.workedMinutes)}`,
        badgeClass: STATUS_BADGE_CLASS[rec.status],
      };
    }
    if (rec.status === "LEAVE") {
      return {
        label: "On Leave",
        badgeClass: STATUS_BADGE_CLASS.LEAVE,
      };
    }
    if (rec.status === "ABSENT") {
      return {
        label: "Absent",
        badgeClass: STATUS_BADGE_CLASS.ABSENT,
      };
    }
    if (rec.status === "LATE") {
      return {
        label: "Checked In · Late",
        badgeClass: STATUS_BADGE_CLASS.LATE,
      };
    }
    if (rec.status === "HALF_DAY") {
      return {
        label: "Checked In · Half Day",
        badgeClass: STATUS_BADGE_CLASS.HALF_DAY,
      };
    }
    return {
      label: "Checked In · On Time",
      badgeClass: STATUS_BADGE_CLASS.PRESENT,
    };
  }, [todayQuery.data?.record]);

  if (!canView) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            Permission Denied
          </CardTitle>
          <CardDescription>
            You do not have permission to view this resource. Contact your
            administrator if you need access.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (isAdminScope) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="text-lg font-semibold">
            Team Attendance Management
          </CardTitle>
          <CardDescription>
            Administrators view per-employee attendance, selfies, and office
            geofences from Team Attendance rather than checking in personally.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="min-h-[44px]">
            <Link href="/admin/attendance">Open Team Attendance</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const todayRecord = todayQuery.data?.record ?? null;
  const activeShift = todayQuery.data?.shift ?? null;
  const isBusy =
    capturingGps || checkInMutation.isPending || checkOutMutation.isPending;

  const summary = historyQuery.data?.summary;
  const records = historyQuery.data?.records ?? [];
  const currentMonth = getCurrentMonthString();

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      {/* Hero Check-In / Check-Out Card */}
      <Card className="border-border shadow-xs">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-xl font-semibold">
                Today&apos;s Attendance
              </CardTitle>
              <Badge variant="outline" className={heroStatus.badgeClass}>
                {heroStatus.label}
              </Badge>
            </div>
            <CardDescription className="flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                {todayQuery.data?.workDate ?? "Loading date..."}
              </span>
              {activeShift ? (
                <Badge variant="secondary" className="font-medium">
                  {activeShift.name} · {activeShift.startTime}–
                  {activeShift.endTime} ({activeShift.graceMinutes}m grace)
                </Badge>
              ) : null}
            </CardDescription>
          </div>

          {/* Primary CTA */}
          <div className="flex shrink-0 items-center gap-2">
            {todayQuery.isLoading ? (
              <Button disabled className="min-h-[44px] min-w-[140px]">
                <Loader2
                  className="mr-2 h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
                Loading...
              </Button>
            ) : !todayRecord ? (
              <Badge variant="secondary" className="min-h-[36px] px-3">
                Selfie + GPS Required Below
              </Badge>
            ) : todayRecord.checkInAt && !todayRecord.checkOutAt ? (
              <Button
                type="button"
                variant="secondary"
                disabled={isBusy || !canCreate}
                onClick={handleCheckOut}
                className="min-h-[44px] min-w-[150px] border border-primary/30 bg-primary/10 text-primary hover:bg-primary/20"
              >
                {isBusy ? (
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                )}
                {capturingGps ? "Locating..." : "Check Out Now"}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                disabled
                className="min-h-[44px]"
              >
                <Clock className="mr-2 h-4 w-4" aria-hidden="true" />
                Completed · {formatDuration(todayRecord.workedMinutes)}
              </Button>
            )}
          </div>
        </CardHeader>

        {!todayRecord && !todayQuery.isLoading && canCreate ? (
          <CardContent className="border-t border-border pt-4">
            <SelfieCheckInPanel
              disabled={checkInMutation.isPending}
              onSubmitCheckIn={handleSelfieCheckIn}
            />
          </CardContent>
        ) : null}

        {todayRecord ? (
          <CardContent className="grid gap-3 border-t border-border pt-4 sm:grid-cols-3">
            <div className="rounded-md bg-muted/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Check-In
              </p>
              <p className="mt-1 text-base font-semibold">
                {formatTime(todayRecord.checkInAt)}
              </p>
              {todayRecord.checkInAt ? (
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  {todayRecord.checkInLat !== null &&
                  todayRecord.checkInLng !== null ? (
                    <>
                      <MapPin
                        className="h-3.5 w-3.5 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>
                        GPS captured ({todayRecord.checkInLat.toFixed(4)},{" "}
                        {todayRecord.checkInLng.toFixed(4)})
                      </span>
                    </>
                  ) : (
                    <>
                      <MapPinOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>GPS unavailable — checked in without coordinates</span>
                    </>
                  )}
                </p>
              ) : null}
            </div>

            <div className="rounded-md bg-muted/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Check-Out
              </p>
              <p className="mt-1 text-base font-semibold">
                {formatTime(todayRecord.checkOutAt)}
              </p>
              {todayRecord.checkOutAt ? (
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  {todayRecord.checkOutLat !== null &&
                  todayRecord.checkOutLng !== null ? (
                    <>
                      <MapPin
                        className="h-3.5 w-3.5 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>
                        GPS captured ({todayRecord.checkOutLat.toFixed(4)},{" "}
                        {todayRecord.checkOutLng.toFixed(4)})
                      </span>
                    </>
                  ) : (
                    <>
                      <MapPinOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>GPS unavailable — checked out without coordinates</span>
                    </>
                  )}
                </p>
              ) : null}
            </div>

            <div className="rounded-md bg-muted/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Worked Duration
              </p>
              <p className="mt-1 text-base font-semibold">
                {formatDuration(todayRecord.workedMinutes)}
              </p>
              {todayRecord.isManualOverride && todayRecord.auditReason ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Override: {todayRecord.auditReason}
                </p>
              ) : null}
            </div>
          </CardContent>
        ) : null}
      </Card>

      {/* Live Field Location Telemetry & Batch-Sync Panel (when checked in) */}
      {Boolean(todayRecord?.checkInAt) &&
      !todayRecord?.checkOutAt &&
      canStageLocation ? (
        <Card className="border-border shadow-xs">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="flex items-center gap-2 text-base font-semibold">
                  <Radio className="h-4 w-4 text-primary" aria-hidden="true" />
                  Field Location Telemetry
                </CardTitle>
                {trackingRevoked ? (
                  <Badge
                    variant="outline"
                    className="border-red-200 bg-red-100 text-red-800"
                  >
                    Tracking Revoked
                  </Badge>
                ) : queuedCount > 0 ? (
                  <Badge
                    variant="outline"
                    className="border-amber-200 bg-amber-100 text-amber-800"
                  >
                    Offline Queue: {queuedCount}
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-emerald-200 bg-emerald-100 text-emerald-800"
                  >
                    Staging Ready
                  </Badge>
                )}
                {watcherActive ? (
                  <Badge
                    variant="outline"
                    className="border-emerald-200 bg-emerald-100 text-emerald-800"
                  >
                    Background GPS Active
                  </Badge>
                ) : !trackingRevoked ? (
                  <Badge
                    variant="outline"
                    className="border-slate-200 bg-slate-100 text-slate-700"
                  >
                    Stopped
                  </Badge>
                ) : null}
              </div>
              <CardDescription className="text-xs">
                {lastStagedAt && lastStagedCoords
                  ? `Last staged at ${formatTime(lastStagedAt)} (${lastStagedCoords.lat.toFixed(4)}, ${lastStagedCoords.lng.toFixed(4)} ±${Math.round(lastStagedCoords.accuracy)}m)`
                  : "Stage a browser GPS ping or flush queued points to verify live tracking."}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!watcherActive && !trackingRevoked ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const acknowledged =
                      typeof window !== "undefined" &&
                      window.localStorage.getItem(
                        "rami_location_onboarding_ack",
                      ) === "1";
                    if (acknowledged) {
                      void startTrackingWatcher();
                    } else {
                      setOnboardingOpen(true);
                    }
                  }}
                  className="min-h-[44px] gap-2"
                >
                  <Radio className="h-4 w-4" aria-hidden="true" />
                  <span>Enable Shift Tracking</span>
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                disabled={stagingPing || syncingPings}
                onClick={handleSendLivePing}
                className="min-h-[44px] gap-2"
              >
                {stagingPing ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Send Live Ping</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={stagingPing || syncingPings}
                onClick={handleSyncStagedPoints}
                className="min-h-[44px] gap-2"
              >
                {syncingPings ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Sync Staged Points</span>
              </Button>
            </div>
          </CardHeader>
        </Card>
      ) : null}

      {/* Monthly History & Summary */}
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg font-semibold">
              Monthly Attendance History
            </CardTitle>
            <CardDescription>
              {formatMonthLabel(selectedMonth)}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
              className="min-h-[44px] min-w-[44px]"
              aria-label="Previous Month"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Previous</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={selectedMonth === currentMonth}
              onClick={() => setSelectedMonth(currentMonth)}
              className="min-h-[44px]"
            >
              Current Month
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
              className="min-h-[44px] min-w-[44px]"
              aria-label="Next Month"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-md border border-border bg-card p-3">
              <p className="text-xs font-semibold text-muted-foreground">
                Worked Days
              </p>
              <p className="mt-1 text-lg font-semibold">
                {summary?.workedDays ?? 0}
              </p>
            </div>
            <div className="rounded-md border border-border bg-card p-3">
              <p className="text-xs font-semibold text-muted-foreground">
                Late
              </p>
              <p className="mt-1 text-lg font-semibold">
                {summary?.lateCount ?? 0}
              </p>
            </div>
            <div className="rounded-md border border-border bg-card p-3">
              <p className="text-xs font-semibold text-muted-foreground">
                Half Day
              </p>
              <p className="mt-1 text-lg font-semibold">
                {summary?.halfDayCount ?? 0}
              </p>
            </div>
            <div className="rounded-md border border-border bg-card p-3">
              <p className="text-xs font-semibold text-muted-foreground">
                Leave
              </p>
              <p className="mt-1 text-lg font-semibold">
                {(summary?.paidLeaveDays ?? 0) + (summary?.unpaidLeaveDays ?? 0)}
              </p>
            </div>
            <div className="rounded-md border border-border bg-card p-3">
              <p className="text-xs font-semibold text-muted-foreground">
                Absent
              </p>
              <p className="mt-1 text-lg font-semibold">
                {summary?.absentCount ?? 0}
              </p>
            </div>
            <div className="rounded-md border border-border bg-card p-3">
              <p className="text-xs font-semibold text-muted-foreground">
                Total Hours
              </p>
              <p className="mt-1 text-lg font-semibold">
                {formatDuration(summary?.totalMinutesWorked ?? 0)}
              </p>
            </div>
          </div>

          {historyQuery.isLoading ? (
            <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
              <Loader2
                className="mr-2 h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              Loading attendance history...
            </div>
          ) : records.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="text-base font-semibold">
                No attendance records for this month
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Your daily check-ins, check-outs, and approved leaves for the
                selected month will appear here.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Work Date</TableHead>
                      <TableHead>Shift</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Check-In</TableHead>
                      <TableHead>Check-Out</TableHead>
                      <TableHead>Worked</TableHead>
                      <TableHead>Notes / Override</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {records.map((rec) => (
                      <TableRow key={rec.id}>
                        <TableCell className="font-medium">
                          {rec.workDate}
                        </TableCell>
                        <TableCell>{rec.shiftName ?? "Default"}</TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={STATUS_BADGE_CLASS[rec.status]}
                          >
                            {STATUS_LABEL[rec.status]}
                            {rec.leaveType
                              ? ` · ${rec.leaveType.replace("_", " ")}`
                              : ""}
                          </Badge>
                        </TableCell>
                        <TableCell>{formatTime(rec.checkInAt)}</TableCell>
                        <TableCell>{formatTime(rec.checkOutAt)}</TableCell>
                        <TableCell>
                          {formatDuration(rec.workedMinutes)}
                        </TableCell>
                        <TableCell className="max-w-[240px] truncate text-xs text-muted-foreground">
                          {rec.isManualOverride && rec.auditReason
                            ? `Override: ${rec.auditReason}`
                            : (rec.notes ?? "—")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Card List */}
              <div className="flex flex-col gap-3 md:hidden">
                {records.map((rec) => (
                  <Card key={rec.id} className="border-border">
                    <CardContent className="space-y-2 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          {rec.workDate}
                        </span>
                        <Badge
                          variant="outline"
                          className={STATUS_BADGE_CLASS[rec.status]}
                        >
                          {STATUS_LABEL[rec.status]}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                        <div>
                          <span className="block font-medium text-foreground">
                            In
                          </span>
                          {formatTime(rec.checkInAt)}
                        </div>
                        <div>
                          <span className="block font-medium text-foreground">
                            Out
                          </span>
                          {formatTime(rec.checkOutAt)}
                        </div>
                        <div>
                          <span className="block font-medium text-foreground">
                            Worked
                          </span>
                          {formatDuration(rec.workedMinutes)}
                        </div>
                      </div>
                      {rec.isManualOverride && rec.auditReason ? (
                        <p className="text-xs text-muted-foreground">
                          Override: {rec.auditReason}
                        </p>
                      ) : null}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <LocationOnboardingDialog
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
        onAllowTracking={() => {
          if (typeof window !== "undefined") {
            window.localStorage.setItem("rami_location_onboarding_ack", "1");
          }
          setOnboardingOpen(false);
          void startTrackingWatcher();
        }}
        onSkipTracking={() => {
          setOnboardingOpen(false);
          toast.info("Checked in without background GPS tracking");
        }}
      />
    </div>
  );
}
