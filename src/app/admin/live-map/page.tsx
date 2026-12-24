"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import {
  Crosshair,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Route,
  Search,
  ShieldAlert,
  ShieldOff,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
import type {
  LiveMapMarker,
  RouteMapPoint,
  TrackingStatusType,
} from "@/components/maps/live-team-map";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc/client";

const LiveTeamMap = dynamic(
  () => import("@/components/maps/live-team-map"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[380px] items-center justify-center rounded-md border border-border bg-muted/30 text-sm text-muted-foreground md:h-[460px]">
        Loading map...
      </div>
    ),
  },
);

const STATUS_BADGE_CLASS: Record<TrackingStatusType, string> = {
  ONLINE_TRACKING: "bg-emerald-100 text-emerald-800 border-emerald-200",
  STALE: "bg-amber-100 text-amber-800 border-amber-200",
  OFFLINE: "bg-slate-100 text-slate-700 border-slate-200",
  REVOKED: "bg-red-100 text-red-800 border-red-200",
};

const STATUS_LABEL: Record<TrackingStatusType, string> = {
  ONLINE_TRACKING: "Online",
  STALE: "Stale (>5m)",
  OFFLINE: "Offline",
  REVOKED: "Revoked",
};

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatTimeOnly(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function AdminLiveMapPage() {
  return (
    <AppShell title="Live Field View">
      {(session) => <AdminLiveMapContent session={session} />}
    </AppShell>
  );
}

function AdminLiveMapContent({ session }: { session: AppSessionData }) {
  const canViewAll =
    session.permissions.location?.canView === true &&
    session.permissions.location?.scope === "all";
  const canEdit = session.permissions.location?.canEdit === true;

  const [activeTab, setActiveTab] = useState<"live" | "route">("live");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(
    null,
  );

  // Route playback state
  const [routeEmployeeId, setRouteEmployeeId] = useState<string>("");
  const [routeDate, setRouteDate] = useState<string>(getTodayDateString);

  // Emergency revoke dialog state
  const [revokeTarget, setRevokeTarget] = useState<{
    id: string;
    fullName: string;
    email: string;
  } | null>(null);
  const [revokeReason, setRevokeReason] = useState("");

  const utils = trpc.useUtils();

  const liveTeamQuery = trpc.location.getLiveTeam.useQuery(undefined, {
    enabled: canViewAll,
    refetchInterval: 30_000,
  });

  const effectiveRouteEmployeeId =
    routeEmployeeId || liveTeamQuery.data?.employees[0]?.id || "";

  const routeHistoryQuery = trpc.location.getRouteHistory.useQuery(
    {
      employeeId: effectiveRouteEmployeeId,
      date: routeDate,
    },
    {
      enabled:
        canViewAll &&
        activeTab === "route" &&
        Boolean(effectiveRouteEmployeeId) &&
        Boolean(routeDate),
    },
  );

  const revokeMutation = trpc.location.revokeTracking.useMutation({
    onSuccess: () => {
      toast.success("Emergency tracking revocation applied");
      setRevokeTarget(null);
      setRevokeReason("");
      void utils.location.getLiveTeam.invalidate();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const restoreMutation = trpc.location.restoreTracking.useMutation({
    onSuccess: () => {
      toast.success("Location tracking restored");
      void utils.location.getLiveTeam.invalidate();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const employees = useMemo(
    () => liveTeamQuery.data?.employees ?? [],
    [liveTeamQuery.data?.employees],
  );
  const summary = liveTeamQuery.data?.summary ?? {
    online: 0,
    stale: 0,
    offline: 0,
    revoked: 0,
  };

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (statusFilter !== "ALL" && emp.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        emp.fullName.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q) ||
        (emp.employeeCode?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [employees, statusFilter, searchQuery]);

  const liveMarkers: LiveMapMarker[] = useMemo(() => {
    return filteredEmployees
      .filter(
        (emp): emp is typeof emp & { lat: number; lng: number } =>
          emp.lat !== null && emp.lng !== null,
      )
      .map((emp) => ({
        employeeId: emp.id,
        fullName: emp.fullName,
        employeeCode: emp.employeeCode,
        status: emp.status,
        lat: emp.lat,
        lng: emp.lng,
        accuracy: emp.accuracy,
        lastPingAt: emp.lastPingAt,
      }));
  }, [filteredEmployees]);

  const routePoints: RouteMapPoint[] = useMemo(() => {
    return (routeHistoryQuery.data?.points ?? []).map((pt) => ({
      id: pt.id,
      lat: pt.lat,
      lng: pt.lng,
      accuracy: pt.accuracy,
      source: pt.source,
      recordedAt: pt.recordedAt,
    }));
  }, [routeHistoryQuery.data?.points]);

  if (!canViewAll) {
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

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Active Online
            </p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600">
              {summary.online}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Stale (&gt;5m)
            </p>
            <p className="mt-1 text-2xl font-semibold text-amber-600">
              {summary.stale}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Offline
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-600">
              {summary.offline}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Revoked
            </p>
            <p className="mt-1 text-2xl font-semibold text-destructive">
              {summary.revoked}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* View Switcher Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "live" | "route")}
        className="space-y-4"
      >
        <TabsList className="h-auto w-full justify-start gap-1 p-1 sm:w-auto">
          <TabsTrigger value="live" className="min-h-[44px] gap-2 px-4">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            <span>Live Field View</span>
          </TabsTrigger>
          <TabsTrigger value="route" className="min-h-[44px] gap-2 px-4">
            <Route className="h-4 w-4" aria-hidden="true" />
            <span>Route History Playback</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: LIVE FIELD VIEW */}
        <TabsContent value="live" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-lg font-semibold">
                  Live Field View
                </CardTitle>
                <CardDescription>
                  Auto-refresh: 30s · Click a marker or employee row to focus.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={liveTeamQuery.isFetching}
                onClick={() => void liveTeamQuery.refetch()}
                className="min-h-[44px] gap-2"
              >
                <RefreshCw
                  className={`h-4 w-4 ${liveTeamQuery.isFetching ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Refresh Now</span>
              </Button>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Toolbar */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search employee name, code, or email..."
                    className="min-h-[44px] pl-9"
                  />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="min-h-[44px] w-full sm:w-[200px]">
                    <SelectValue placeholder="Filter status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Statuses</SelectItem>
                    <SelectItem value="ONLINE_TRACKING">Online</SelectItem>
                    <SelectItem value="STALE">Stale (&gt;5m)</SelectItem>
                    <SelectItem value="OFFLINE">Offline</SelectItem>
                    <SelectItem value="REVOKED">Revoked</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Map */}
              {liveTeamQuery.isLoading ? (
                <div className="flex h-[380px] items-center justify-center rounded-md border border-border bg-muted/30 text-sm text-muted-foreground md:h-[460px]">
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Loading live field telemetry...
                </div>
              ) : (
                <LiveTeamMap
                  mode="live"
                  markers={liveMarkers}
                  selectedEmployeeId={selectedEmployeeId}
                  onSelectEmployee={(id) => setSelectedEmployeeId(id)}
                />
              )}

              {/* Roster */}
              {filteredEmployees.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-8 text-center">
                  <p className="text-base font-semibold">
                    No field employees reporting
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Employees who check in or stage location pings will appear
                    on the live map.
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Employee</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Last Seen</TableHead>
                          <TableHead>Coordinates &amp; Accuracy</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredEmployees.map((emp) => (
                          <TableRow key={emp.id}>
                            <TableCell>
                              <div className="font-medium">{emp.fullName}</div>
                              <div className="text-xs text-muted-foreground">
                                {emp.employeeCode ?? emp.email} · {emp.roleName}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={STATUS_BADGE_CLASS[emp.status]}
                              >
                                {STATUS_LABEL[emp.status]}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {formatDateTime(emp.lastPingAt)}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {emp.lat !== null && emp.lng !== null ? (
                                <span>
                                  {emp.lat.toFixed(5)}, {emp.lng.toFixed(5)}
                                  {emp.accuracy !== null
                                    ? ` (±${Math.round(emp.accuracy)}m)`
                                    : ""}
                                </span>
                              ) : (
                                "No coordinates"
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-2">
                                {emp.lat !== null && emp.lng !== null ? (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                      setSelectedEmployeeId(emp.id)
                                    }
                                    className="min-h-[44px] gap-1"
                                  >
                                    <Crosshair
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Focus
                                  </Button>
                                ) : null}
                                {canEdit ? (
                                  emp.isRevoked ? (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={restoreMutation.isPending}
                                      onClick={() =>
                                        restoreMutation.mutate({
                                          employeeId: emp.id,
                                        })
                                      }
                                      className="min-h-[44px] gap-1"
                                    >
                                      <RotateCcw
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      Restore Tracking
                                    </Button>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="destructive"
                                      size="sm"
                                      onClick={() => {
                                        setRevokeTarget({
                                          id: emp.id,
                                          fullName: emp.fullName,
                                          email: emp.email,
                                        });
                                        setRevokeReason("");
                                      }}
                                      className="min-h-[44px] gap-1"
                                    >
                                      <ShieldOff
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      Revoke Tracking
                                    </Button>
                                  )
                                ) : null}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Mobile Card List */}
                  <div className="flex flex-col gap-3 md:hidden">
                    {filteredEmployees.map((emp) => (
                      <Card key={emp.id} className="border-border">
                        <CardContent className="space-y-3 p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-semibold">{emp.fullName}</p>
                              <p className="text-xs text-muted-foreground">
                                {emp.employeeCode ?? emp.email}
                              </p>
                            </div>
                            <Badge
                              variant="outline"
                              className={STATUS_BADGE_CLASS[emp.status]}
                            >
                              {STATUS_LABEL[emp.status]}
                            </Badge>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            <p>Last seen: {formatDateTime(emp.lastPingAt)}</p>
                            <p>
                              Coords:{" "}
                              {emp.lat !== null && emp.lng !== null
                                ? `${emp.lat.toFixed(5)}, ${emp.lng.toFixed(5)}`
                                : "No coordinates"}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {emp.lat !== null && emp.lng !== null ? (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => setSelectedEmployeeId(emp.id)}
                                className="min-h-[44px] flex-1 gap-1"
                              >
                                <Crosshair
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                                Focus
                              </Button>
                            ) : null}
                            {canEdit ? (
                              emp.isRevoked ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  disabled={restoreMutation.isPending}
                                  onClick={() =>
                                    restoreMutation.mutate({
                                      employeeId: emp.id,
                                    })
                                  }
                                  className="min-h-[44px] flex-1 gap-1"
                                >
                                  <RotateCcw
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                  Restore Tracking
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  variant="destructive"
                                  onClick={() => {
                                    setRevokeTarget({
                                      id: emp.id,
                                      fullName: emp.fullName,
                                      email: emp.email,
                                    });
                                    setRevokeReason("");
                                  }}
                                  className="min-h-[44px] flex-1 gap-1"
                                >
                                  <ShieldOff
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                  Revoke Tracking
                                </Button>
                              )
                            ) : null}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: ROUTE HISTORY PLAYBACK */}
        <TabsContent value="route" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg font-semibold">
                Route History Playback
              </CardTitle>
              <CardDescription>
                Inspect synced GPS trails and Turf-computed route distance for
                any employee and date.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Filter Bar */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="route-employee">Employee</Label>
                  <Select
                    value={effectiveRouteEmployeeId}
                    onValueChange={setRouteEmployeeId}
                  >
                    <SelectTrigger
                      id="route-employee"
                      className="min-h-[44px] w-full"
                    >
                      <SelectValue placeholder="Select employee" />
                    </SelectTrigger>
                    <SelectContent>
                      {employees.map((emp) => (
                        <SelectItem key={emp.id} value={emp.id}>
                          {emp.fullName}{" "}
                          {emp.employeeCode ? `(${emp.employeeCode})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="route-date">Date (UTC)</Label>
                  <Input
                    id="route-date"
                    type="date"
                    value={routeDate}
                    onChange={(e) => setRouteDate(e.target.value)}
                    className="min-h-[44px]"
                  />
                </div>

                <div className="flex items-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={routeHistoryQuery.isFetching}
                    onClick={() => void routeHistoryQuery.refetch()}
                    className="min-h-[44px] w-full gap-2"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${routeHistoryQuery.isFetching ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    <span>Refresh Route</span>
                  </Button>
                </div>
              </div>

              {/* Route Summary Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Point Count
                  </p>
                  <p className="mt-1 text-lg font-semibold">
                    {routeHistoryQuery.data?.pointCount ?? 0}
                  </p>
                </div>
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Total Distance
                  </p>
                  <p className="mt-1 text-lg font-semibold">
                    {(routeHistoryQuery.data?.distanceKm ?? 0).toFixed(2)} km
                  </p>
                </div>
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs font-semibold text-muted-foreground">
                    First Ping
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    {routePoints[0]
                      ? formatTimeOnly(routePoints[0].recordedAt)
                      : "—"}
                  </p>
                </div>
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Last Ping
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    {(() => {
                      const lastPoint = routePoints[routePoints.length - 1];
                      return lastPoint
                        ? formatTimeOnly(lastPoint.recordedAt)
                        : "—";
                    })()}
                  </p>
                </div>
              </div>

              {/* Route Map */}
              {routeHistoryQuery.isLoading ? (
                <div className="flex h-[380px] items-center justify-center rounded-md border border-border bg-muted/30 text-sm text-muted-foreground md:h-[460px]">
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Loading route history...
                </div>
              ) : (
                <LiveTeamMap mode="route" routePoints={routePoints} />
              )}

              {/* Chronological Point Timeline */}
              {routePoints.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-8 text-center">
                  <p className="text-base font-semibold">
                    No route points recorded
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Select an employee and date with synced GPS pings to view
                    their historical route.
                  </p>
                </div>
              ) : (
                <div className="max-h-[340px] overflow-auto rounded-md border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>#</TableHead>
                        <TableHead>Recorded At</TableHead>
                        <TableHead>Coordinates</TableHead>
                        <TableHead>Accuracy</TableHead>
                        <TableHead>Source</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {routePoints.map((pt, idx) => (
                        <TableRow key={pt.id}>
                          <TableCell className="font-medium">
                            {idx + 1}
                          </TableCell>
                          <TableCell>{formatTimeOnly(pt.recordedAt)}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {pt.lat.toFixed(5)}, {pt.lng.toFixed(5)}
                          </TableCell>
                          <TableCell>
                            {pt.accuracy !== null
                              ? `±${Math.round(pt.accuracy)}m`
                              : "—"}
                          </TableCell>
                          <TableCell>{pt.source}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Emergency Revoke Dialog */}
      <Dialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setRevokeTarget(null);
            setRevokeReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Emergency Revoke Tracking for &ldquo;{revokeTarget?.fullName}
              &rdquo;?
            </DialogTitle>
            <DialogDescription>
              This immediately blocks live location staging for this employee
              without signing them out of Rami. You can restore tracking at any
              time.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="revoke-reason">Reason (optional)</Label>
            <Textarea
              id="revoke-reason"
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="e.g., Shift ended early, privacy override, or lost device"
              rows={3}
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRevokeTarget(null)}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={revokeMutation.isPending || !revokeTarget}
              onClick={() => {
                if (!revokeTarget) return;
                revokeMutation.mutate({
                  employeeId: revokeTarget.id,
                  reason: revokeReason.trim() || undefined,
                });
              }}
              className="min-h-[44px]"
            >
              {revokeMutation.isPending ? "Revoking..." : "Revoke Tracking"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
