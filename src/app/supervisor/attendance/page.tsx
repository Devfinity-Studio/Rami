"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  Upload,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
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
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc/client";

interface LinkedEmployee {
  id: string;
  employeeCode: string | null;
  fullName: string;
  email: string;
  supervisorId: string | null;
  todayRecord: {
    id: string;
    userId: string;
    status: string;
    checkInAt: Date | string | null;
    checkOutAt: Date | string | null;
    selfieDataUrl: string | null;
    notes: string | null;
  } | null;
}

function formatCheckInTime(value: Date | string | null): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function compressImageDataUrl(
  source: HTMLVideoElement | HTMLImageElement,
  sourceWidth: number,
  sourceHeight: number,
): string {
  const maxWidth = 640;
  const scale = sourceWidth > maxWidth ? maxWidth / sourceWidth : 1;
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable.");
  }
  ctx.drawImage(source, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

function SupervisorAttendanceWorkspace({
  session,
}: {
  session: AppSessionData;
}) {
  const canView = session.permissions.attendance?.canView === true;
  const canCreate = session.permissions.attendance?.canCreate === true;

  const [search, setSearch] = useState("");
  const [selectedEmployee, setSelectedEmployee] =
    useState<LinkedEmployee | null>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStartingCamera, setIsStartingCamera] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const utils = trpc.useUtils();
  const linkedQuery = trpc.attendance.listLinkedEmployees.useQuery(undefined, {
    enabled: canView,
  });

  const markMutation = trpc.attendance.supervisorMarkWithPhoto.useMutation({
    onSuccess: async (res) => {
      toast.success(
        `Attendance marked (${res.status}) for ${selectedEmployee?.fullName ?? "employee"}.`,
      );
      closeCaptureDialog();
      await utils.attendance.listLinkedEmployees.invalidate();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraError(
        "Live camera is not supported here. Use the Upload / Take Photo button below.",
      );
      return;
    }
    setIsStartingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCameraError(
        "Camera access was denied or unavailable. Use the Upload / Take Photo button below.",
      );
    } finally {
      setIsStartingCamera(false);
    }
  }, [stopCamera]);

  const closeCaptureDialog = useCallback(() => {
    stopCamera();
    setSelectedEmployee(null);
    setPhotoDataUrl(null);
    setNotes("");
    setCoords(null);
    setCameraError(null);
  }, [stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  function openCaptureDialog(employee: LinkedEmployee) {
    setSelectedEmployee(employee);
    setPhotoDataUrl(null);
    setNotes(employee.todayRecord?.notes ?? "");
    setCoords(null);
    setCameraError(null);

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCoords({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          });
        },
        () => {
          // Optional GPS for supervisor check-in
        },
        { enableHighAccuracy: true, timeout: 8000 },
      );
    }

    void startCamera();
  }

  function handleCaptureFromVideo() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      toast.error("Camera frame is not ready yet.");
      return;
    }
    try {
      const dataUrl = compressImageDataUrl(
        video,
        video.videoWidth,
        video.videoHeight,
      );
      setPhotoDataUrl(dataUrl);
      stopCamera();
    } catch {
      toast.error("Failed to capture photo from camera.");
    }
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const dataUrl = compressImageDataUrl(img, img.width, img.height);
          setPhotoDataUrl(dataUrl);
          stopCamera();
        } catch {
          toast.error("Failed to process selected image.");
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function handleRetake() {
    setPhotoDataUrl(null);
    void startCamera();
  }

  function handleSubmit() {
    if (!selectedEmployee || !photoDataUrl) return;
    markMutation.mutate({
      employeeId: selectedEmployee.id,
      photoDataUrl,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      notes: notes.trim() || null,
    });
  }

  const employees = useMemo(
    () => (linkedQuery.data?.employees ?? []) as LinkedEmployee[],
    [linkedQuery.data?.employees],
  );

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (emp) =>
        emp.fullName.toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q) ||
        (emp.employeeCode?.toLowerCase().includes(q) ?? false),
    );
  }, [employees, search]);

  const markedCount = useMemo(
    () => employees.filter((e) => e.todayRecord !== null).length,
    [employees],
  );

  if (!canView) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-destructive">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            Permission Denied
          </CardTitle>
          <CardDescription>
            You do not have permission to view supervisor attendance.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Supervisor Photo Attendance
          </h1>
          <p className="text-sm text-muted-foreground">
            Mark daily attendance for your linked employees by capturing a
            photo.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => void linkedQuery.refetch()}
          disabled={linkedQuery.isFetching}
          className="min-h-[44px] gap-2"
        >
          <RefreshCw
            className={`h-4 w-4 ${linkedQuery.isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="border-blue-100 bg-gradient-to-br from-white to-blue-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs font-semibold text-blue-700">
              <Users className="h-4 w-4 text-blue-600" />
              Linked Employees
            </CardDescription>
            <CardTitle className="text-3xl font-bold text-blue-950">
              {employees.length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-emerald-100 bg-gradient-to-br from-white to-emerald-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Marked Today
            </CardDescription>
            <CardTitle className="text-3xl font-bold text-emerald-700">
              {markedCount}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-amber-100 bg-gradient-to-br from-white to-amber-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2 text-xs font-semibold text-amber-700">
              <Clock className="h-4 w-4 text-amber-600" />
              Pending
            </CardDescription>
            <CardTitle className="text-3xl font-bold text-amber-700">
              {Math.max(0, employees.length - markedCount)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search linked employees by name, code, or email..."
          className="min-h-[44px] pl-9"
        />
      </div>

      {/* Linked Employees Grid */}
      {linkedQuery.isLoading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading linked employees...
        </div>
      ) : filteredEmployees.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Users className="mb-3 h-10 w-10 text-muted-foreground/50" />
            <p className="text-base font-medium">
              {employees.length === 0
                ? "No linked employees found"
                : "No matching employees"}
            </p>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              {employees.length === 0
                ? "Ask a Super Admin to assign employees to you under Administration → Employees."
                : "Try clearing or changing your search query."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredEmployees.map((emp) => {
            const record = emp.todayRecord;
            return (
              <Card key={emp.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">
                        {emp.fullName}
                      </CardTitle>
                      <CardDescription className="truncate text-xs">
                        {emp.employeeCode ? `${emp.employeeCode} · ` : ""}
                        {emp.email}
                      </CardDescription>
                    </div>
                    {record ? (
                      <Badge
                        variant={
                          record.status === "LATE" ? "secondary" : "default"
                        }
                        className="shrink-0"
                      >
                        {record.status}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="shrink-0">
                        Pending
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {record ? (
                    <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-2.5">
                      {record.selfieDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={record.selfieDataUrl}
                          alt={`Attendance photo for ${emp.fullName}`}
                          className="h-14 w-14 shrink-0 rounded-md object-cover border"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground">
                          <Camera className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0 text-xs">
                        <p className="font-medium text-foreground">
                          Checked in at {formatCheckInTime(record.checkInAt)}
                        </p>
                        {record.notes && (
                          <p className="mt-0.5 truncate text-muted-foreground">
                            {record.notes}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                      Not marked yet for {linkedQuery.data?.workDate ?? "today"}
                      .
                    </div>
                  )}

                  {canCreate && (
                    <Button
                      type="button"
                      onClick={() => openCaptureDialog(emp)}
                      variant={record ? "outline" : "default"}
                      className="min-h-[48px] w-full gap-2 text-sm font-semibold"
                    >
                      <Camera className="h-4 w-4" />
                      {record ? "Retake Photo" : "Click Photo & Mark"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Photo Capture Dialog */}
      <Dialog
        open={selectedEmployee !== null}
        onOpenChange={(open) => {
          if (!open) closeCaptureDialog();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-primary" />
              Mark Attendance: {selectedEmployee?.fullName}
            </DialogTitle>
            <DialogDescription>
              Capture a live photo of the employee to record their attendance
              for today.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-lg border bg-black/90 aspect-[4/3] flex items-center justify-center">
              {photoDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoDataUrl}
                  alt="Captured employee attendance"
                  className="h-full w-full object-cover"
                />
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="h-full w-full object-cover"
                  />
                  {isStartingCamera && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-white text-sm">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Starting camera...
                    </div>
                  )}
                  {cameraError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/95 p-4 text-center text-sm text-muted-foreground">
                      <Camera className="mb-2 h-8 w-8 opacity-50" />
                      <p>{cameraError}</p>
                    </div>
                  )}
                </>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileSelected}
              className="hidden"
            />

            <div className="flex flex-wrap gap-2">
              {!photoDataUrl ? (
                <>
                  <Button
                    type="button"
                    onClick={handleCaptureFromVideo}
                    disabled={Boolean(cameraError) || isStartingCamera}
                    className="min-h-[44px] flex-1 gap-2"
                  >
                    <Camera className="h-4 w-4" />
                    Capture Photo
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] gap-2"
                  >
                    <Upload className="h-4 w-4" />
                    Upload / Camera
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleRetake}
                  className="min-h-[44px] w-full gap-2"
                >
                  <RefreshCw className="h-4 w-4" />
                  Retake Photo
                </Button>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="supervisor-notes" className="text-xs font-semibold">
                Notes (Optional)
              </Label>
              <Textarea
                id="supervisor-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Site name, shift note, or remarks..."
                rows={2}
              />
            </div>

            {coords && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                GPS attached ({coords.lat.toFixed(5)}, {coords.lng.toFixed(5)})
              </p>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={closeCaptureDialog}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSubmit}
              disabled={!photoDataUrl || markMutation.isPending}
              className="min-h-[44px] gap-2"
            >
              {markMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {markMutation.isPending ? "Saving..." : "Save Attendance"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SupervisorAttendancePage() {
  return (
    <AppShell title="Supervisor Attendance">
      {(session) => <SupervisorAttendanceWorkspace session={session} />}
    </AppShell>
  );
}
