"use client";

import { useState } from "react";
import {
  Camera,
  Loader2,
  MapPin,
  Plus,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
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
import { trpc } from "@/lib/trpc/client";

export function AdminPerEmployeeAttendanceSection() {
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [month, setMonth] = useState<string>(
    new Date().toISOString().slice(0, 7),
  );
  const [previewSelfie, setPreviewSelfie] = useState<string | null>(null);

  const employeesQuery = trpc.employees.list.useQuery();
  const activeUserId = selectedUserId || employeesQuery.data?.[0]?.id || "";

  const empAttQuery = trpc.attendance.getEmployeeAttendance.useQuery(
    { userId: activeUserId, month },
    { enabled: Boolean(activeUserId) && /^\d{4}-\d{2}$/.test(month) },
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserCheck className="h-5 w-5 text-primary" />
            Per-Employee Attendance & Selfie Audit
          </CardTitle>
          <CardDescription>
            Inspect an individual employee&apos;s monthly attendance, GPS
            check-in coordinates, geofence compliance, and selfie verification.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Employee</Label>
            <Select value={activeUserId} onValueChange={setSelectedUserId}>
              <SelectTrigger className="min-h-[44px]">
                <SelectValue placeholder="Select employee" />
              </SelectTrigger>
              <SelectContent>
                {(employeesQuery.data ?? []).map((emp) => (
                  <SelectItem key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeCode ?? emp.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="emp-att-month">Month (YYYY-MM)</Label>
            <Input
              id="emp-att-month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="min-h-[44px]"
            />
          </div>
        </CardContent>
      </Card>

      {empAttQuery.isLoading ? (
        <div className="flex items-center justify-center py-8 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading employee attendance...
        </div>
      ) : empAttQuery.data ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Worked Days</CardDescription>
                <CardTitle className="text-xl">
                  {empAttQuery.data.summary.workedDays}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Late</CardDescription>
                <CardTitle className="text-xl">
                  {empAttQuery.data.summary.lateCount}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Absent</CardDescription>
                <CardTitle className="text-xl">
                  {empAttQuery.data.summary.absentCount}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Paid Leaves</CardDescription>
                <CardTitle className="text-xl">
                  {empAttQuery.data.summary.paidLeaveDays}
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Check-In / Out</TableHead>
                  <TableHead>Geofence</TableHead>
                  <TableHead>Selfie</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {empAttQuery.data.records.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-8 text-center text-muted-foreground"
                    >
                      No attendance records for this employee in {month}.
                    </TableCell>
                  </TableRow>
                ) : (
                  empAttQuery.data.records.map((rec) => (
                    <TableRow key={rec.id}>
                      <TableCell className="font-medium">
                        {rec.workDate}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{rec.status}</Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        {rec.checkInAt
                          ? new Date(rec.checkInAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}{" "}
                        →{" "}
                        {rec.checkOutAt
                          ? new Date(rec.checkOutAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </TableCell>
                      <TableCell className="text-xs">
                        {rec.withinGeofence ? (
                          <Badge variant="default">
                            Inside ({rec.geofenceDistanceMeters ?? 0}m)
                          </Badge>
                        ) : rec.checkInLat !== null ? (
                          <span className="text-muted-foreground">
                            {rec.checkInLat.toFixed(4)},{" "}
                            {rec.checkInLng?.toFixed(4)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        {rec.selfieDataUrl ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="min-h-[40px]"
                            onClick={() =>
                              setPreviewSelfie(rec.selfieDataUrl ?? null)
                            }
                          >
                            <Camera className="mr-1.5 h-3.5 w-3.5" />
                            View
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            None
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </>
      ) : null}

      <Dialog
        open={Boolean(previewSelfie)}
        onOpenChange={(open) => !open && setPreviewSelfie(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Check-In Selfie Verification</DialogTitle>
          </DialogHeader>
          {previewSelfie && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={previewSelfie}
              alt="Employee check-in selfie"
              className="w-full rounded-lg border object-cover"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminGeofenceSection() {
  const [name, setName] = useState("Main Office");
  const [centerLat, setCenterLat] = useState("");
  const [centerLng, setCenterLng] = useState("");
  const [radiusMeters, setRadiusMeters] = useState("250");
  const [isActive, setIsActive] = useState(true);

  const utils = trpc.useUtils();
  const geofencesQuery = trpc.attendance.listGeofences.useQuery();

  const upsertMutation = trpc.attendance.upsertGeofence.useMutation({
    onSuccess: () => {
      toast.success("Office geofence saved");
      void utils.attendance.listGeofences.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const handleUseCurrentLocation = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast.error("Geolocation is unavailable.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCenterLat(pos.coords.latitude.toFixed(6));
        setCenterLng(pos.coords.longitude.toFixed(6));
        toast.success("Office coordinates captured");
      },
      () => toast.error("Failed to read current GPS coordinates."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Configure Office Geofence
          </CardTitle>
          <CardDescription>
            Restrict employee selfie check-ins to within the configured radius
            around your office coordinates.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const lat = Number(centerLat);
              const lng = Number(centerLng);
              const rad = Number(radiusMeters);
              if (
                !Number.isFinite(lat) ||
                !Number.isFinite(lng) ||
                !Number.isFinite(rad)
              ) {
                toast.error("Please enter valid coordinates and radius.");
                return;
              }
              upsertMutation.mutate({
                name: name.trim(),
                centerLat: lat,
                centerLng: lng,
                radiusMeters: Math.round(rad),
                isActive,
              });
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="gf-name">Office Name *</Label>
                <Input
                  id="gf-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gf-lat">Latitude *</Label>
                <Input
                  id="gf-lat"
                  required
                  type="number"
                  step="any"
                  value={centerLat}
                  onChange={(e) => setCenterLat(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gf-lng">Longitude *</Label>
                <Input
                  id="gf-lng"
                  required
                  type="number"
                  step="any"
                  value={centerLng}
                  onChange={(e) => setCenterLng(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gf-radius">Radius (meters) *</Label>
                <Input
                  id="gf-radius"
                  required
                  type="number"
                  min="20"
                  max="50000"
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={isActive}
                  onCheckedChange={(v) => setIsActive(v === true)}
                />
                Enforce geofence on check-in
              </label>
              <Button
                type="button"
                variant="outline"
                onClick={handleUseCurrentLocation}
                className="min-h-[44px]"
              >
                <MapPin className="mr-2 h-4 w-4" />
                Use Current Location
              </Button>
              <Button
                type="submit"
                disabled={upsertMutation.isPending}
                className="min-h-[44px]"
              >
                <Plus className="mr-2 h-4 w-4" />
                Save Geofence
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Office Name</TableHead>
              <TableHead>Coordinates</TableHead>
              <TableHead>Radius</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(geofencesQuery.data ?? []).map((gf) => (
              <TableRow key={gf.id}>
                <TableCell className="font-medium">{gf.name}</TableCell>
                <TableCell className="text-xs">
                  {gf.centerLat.toFixed(5)}, {gf.centerLng.toFixed(5)}
                </TableCell>
                <TableCell>{gf.radiusMeters}m</TableCell>
                <TableCell>
                  <Badge variant={gf.isActive ? "default" : "secondary"}>
                    {gf.isActive ? "Active" : "Disabled"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-[40px]"
                    onClick={() =>
                      upsertMutation.mutate({
                        id: gf.id,
                        name: gf.name,
                        centerLat: gf.centerLat,
                        centerLng: gf.centerLng,
                        radiusMeters: gf.radiusMeters,
                        isActive: !gf.isActive,
                      })
                    }
                  >
                    {gf.isActive ? "Disable" : "Enable"}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
