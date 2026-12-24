"use client";

import { useMemo, useState } from "react";
import {
  CalendarCheck,
  Clock,
  Edit3,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
import {
  AdminGeofenceSection,
  AdminPerEmployeeAttendanceSection,
} from "@/components/attendance/admin-geofence-and-employee";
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
import { Switch } from "@/components/ui/switch";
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

type AttendanceStatus = "PRESENT" | "LATE" | "HALF_DAY" | "ABSENT" | "LEAVE";
type LeaveType = "PAID_LEAVE" | "UNPAID_LEAVE" | "SICK_LEAVE";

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

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function getMonthStartDateString(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

function formatTime(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function toInputTime(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.floor(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hrs}h ${mins}m`;
}

export default function AdminAttendancePage() {
  return (
    <AppShell title="Team Attendance">
      {(session) => <AdminAttendanceContent session={session} />}
    </AppShell>
  );
}

function AdminAttendanceContent({ session }: { session: AppSessionData }) {
  const perm = session.permissions.attendance;
  const hasAllAccess = perm?.canView === true && perm.scope === "all";
  const canEdit = perm?.canEdit === true;
  const canViewEmployees = session.permissions.admin_rbac?.canView === true;

  const utils = trpc.useUtils();

  // Daily Board filters
  const [workDate, setWorkDate] = useState<string>(getTodayDateString);
  const [statusFilter, setStatusFilter] = useState<"ALL" | AttendanceStatus>(
    "ALL",
  );
  const [searchTerm, setSearchTerm] = useState("");

  // Pay-Period Summary filters
  const [startDate, setStartDate] = useState<string>(getMonthStartDateString);
  const [endDate, setEndDate] = useState<string>(getTodayDateString);
  const [summaryUserId, setSummaryUserId] = useState<string>("ALL");

  // Override Dialog state
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [ovUserId, setOvUserId] = useState("");
  const [ovWorkDate, setOvWorkDate] = useState(getTodayDateString);
  const [ovShiftId, setOvShiftId] = useState<string>("NONE");
  const [ovStatus, setOvStatus] = useState<AttendanceStatus>("PRESENT");
  const [ovLeaveType, setOvLeaveType] = useState<LeaveType>("PAID_LEAVE");
  const [ovCheckInTime, setOvCheckInTime] = useState("");
  const [ovCheckOutTime, setOvCheckOutTime] = useState("");
  const [ovAuditReason, setOvAuditReason] = useState("");
  const [ovNotes, setOvNotes] = useState("");

  // Shift Dialog state
  const [shiftOpen, setShiftOpen] = useState(false);
  const [editingShiftId, setEditingShiftId] = useState<string | undefined>(
    undefined,
  );
  const [shiftName, setShiftName] = useState("");
  const [shiftStartTime, setShiftStartTime] = useState("09:00");
  const [shiftEndTime, setShiftEndTime] = useState("18:00");
  const [shiftGraceMinutes, setShiftGraceMinutes] = useState("15");
  const [shiftIsDefault, setShiftIsDefault] = useState(false);

  const teamQuery = trpc.attendance.listTeam.useQuery(
    {
      workDate,
      status: statusFilter === "ALL" ? undefined : statusFilter,
      search: searchTerm.trim() || undefined,
    },
    { enabled: hasAllAccess },
  );

  const shiftsQuery = trpc.attendance.listShifts.useQuery(undefined, {
    enabled: hasAllAccess,
  });

  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: hasAllAccess && canViewEmployees,
  });

  const summaryQuery = trpc.attendance.getPayPeriodSummary.useQuery(
    {
      startDate,
      endDate,
      userId: summaryUserId === "ALL" ? undefined : summaryUserId,
    },
    {
      enabled:
        hasAllAccess &&
        Boolean(startDate) &&
        Boolean(endDate) &&
        endDate >= startDate,
    },
  );

  const employeeOptions = useMemo(() => {
    const map = new Map<
      string,
      { id: string; fullName: string; employeeCode: string | null }
    >();
    for (const emp of employeesQuery.data ?? []) {
      map.set(emp.id, {
        id: emp.id,
        fullName: emp.fullName,
        employeeCode: emp.employeeCode,
      });
    }
    for (const row of teamQuery.data ?? []) {
      if (!map.has(row.userId)) {
        map.set(row.userId, {
          id: row.userId,
          fullName: row.fullName,
          employeeCode: row.employeeCode,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.fullName.localeCompare(b.fullName),
    );
  }, [employeesQuery.data, teamQuery.data]);

  const overrideMutation = trpc.attendance.adminOverride.useMutation({
    onSuccess: () => {
      toast.success("Attendance override saved");
      setOverrideOpen(false);
      void utils.attendance.listTeam.invalidate();
      void utils.attendance.getPayPeriodSummary.invalidate();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const upsertShiftMutation = trpc.attendance.upsertShift.useMutation({
    onSuccess: () => {
      toast.success("Shift saved");
      setShiftOpen(false);
      void utils.attendance.listShifts.invalidate();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  function openNewOverrideDialog() {
    setOvUserId(employeeOptions[0]?.id ?? "");
    setOvWorkDate(workDate);
    setOvShiftId("NONE");
    setOvStatus("PRESENT");
    setOvLeaveType("PAID_LEAVE");
    setOvCheckInTime("");
    setOvCheckOutTime("");
    setOvAuditReason("");
    setOvNotes("");
    setOverrideOpen(true);
  }

  function openRowOverrideDialog(row: NonNullable<typeof teamQuery.data>[number]) {
    setOvUserId(row.userId);
    setOvWorkDate(row.workDate);
    setOvShiftId(row.shiftId ?? "NONE");
    setOvStatus(row.status);
    setOvLeaveType(row.leaveType ?? "PAID_LEAVE");
    setOvCheckInTime(toInputTime(row.checkInAt));
    setOvCheckOutTime(toInputTime(row.checkOutAt));
    setOvAuditReason("");
    setOvNotes(row.notes ?? "");
    setOverrideOpen(true);
  }

  function openNewShiftDialog() {
    setEditingShiftId(undefined);
    setShiftName("");
    setShiftStartTime("09:00");
    setShiftEndTime("18:00");
    setShiftGraceMinutes("15");
    setShiftIsDefault(false);
    setShiftOpen(true);
  }

  function openEditShiftDialog(
    shift: NonNullable<typeof shiftsQuery.data>[number],
  ) {
    setEditingShiftId(shift.id);
    setShiftName(shift.name);
    setShiftStartTime(shift.startTime);
    setShiftEndTime(shift.endTime);
    setShiftGraceMinutes(String(shift.graceMinutes));
    setShiftIsDefault(shift.isDefault);
    setShiftOpen(true);
  }

  async function handleSaveOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!ovUserId) {
      toast.error("Please select an employee.");
      return;
    }
    if (ovAuditReason.trim().length < 5) {
      toast.error("Audit reason must be at least 5 characters.");
      return;
    }

    await overrideMutation.mutateAsync({
      userId: ovUserId,
      workDate: ovWorkDate,
      status: ovStatus,
      leaveType: ovStatus === "LEAVE" ? ovLeaveType : null,
      shiftId: ovShiftId === "NONE" ? null : ovShiftId,
      checkInTime: ovCheckInTime.trim() ? ovCheckInTime.trim() : null,
      checkOutTime: ovCheckOutTime.trim() ? ovCheckOutTime.trim() : null,
      auditReason: ovAuditReason.trim(),
      notes: ovNotes.trim() ? ovNotes.trim() : null,
    });
  }

  async function handleSaveShift(e: React.FormEvent) {
    e.preventDefault();
    const grace = Number(shiftGraceMinutes);
    if (!Number.isInteger(grace) || grace < 0 || grace > 180) {
      toast.error("Grace minutes must be between 0 and 180.");
      return;
    }

    await upsertShiftMutation.mutateAsync({
      id: editingShiftId,
      name: shiftName.trim(),
      startTime: shiftStartTime.trim(),
      endTime: shiftEndTime.trim(),
      graceMinutes: grace,
      isDefault: shiftIsDefault,
    });
  }

  if (!hasAllAccess) {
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

  const teamRows = teamQuery.data ?? [];
  const summaryRows = summaryQuery.data ?? [];
  const shiftRows = shiftsQuery.data ?? [];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <Tabs defaultValue="daily-board" className="w-full">
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1 p-1 sm:w-auto sm:inline-grid">
          <TabsTrigger value="daily-board" className="min-h-[44px]">
            Daily Board
          </TabsTrigger>
          <TabsTrigger value="pay-period" className="min-h-[44px]">
            Pay-Period Summary
          </TabsTrigger>
          <TabsTrigger value="shifts" className="min-h-[44px]">
            Shifts
          </TabsTrigger>
          <TabsTrigger value="per-employee" className="min-h-[44px]">
            Per-Employee
          </TabsTrigger>
          <TabsTrigger value="geofences" className="min-h-[44px]">
            Office Geofences
          </TabsTrigger>
        </TabsList>

        <TabsContent value="per-employee" className="mt-4">
          <AdminPerEmployeeAttendanceSection />
        </TabsContent>

        <TabsContent value="geofences" className="mt-4">
          <AdminGeofenceSection />
        </TabsContent>

        {/* Daily Board Tab */}
        <TabsContent value="daily-board" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg font-semibold">
                  <CalendarCheck className="h-5 w-5" aria-hidden="true" />
                  Daily Team Attendance
                </CardTitle>
                <CardDescription>
                  Monitor daily check-ins, late arrivals, and submit audited
                  manual overrides.
                </CardDescription>
              </div>
              {canEdit ? (
                <Button
                  type="button"
                  onClick={openNewOverrideDialog}
                  className="min-h-[44px]"
                >
                  <Edit3 className="mr-2 h-4 w-4" aria-hidden="true" />
                  Mark / Override
                </Button>
              ) : null}
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Filters */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="board-date">Work Date</Label>
                  <Input
                    id="board-date"
                    type="date"
                    value={workDate}
                    onChange={(e) => setWorkDate(e.target.value)}
                    className="min-h-[44px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="board-status">Status</Label>
                  <Select
                    value={statusFilter}
                    onValueChange={(v) =>
                      setStatusFilter(v as "ALL" | AttendanceStatus)
                    }
                  >
                    <SelectTrigger id="board-status" className="min-h-[44px]">
                      <SelectValue placeholder="All statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Statuses</SelectItem>
                      <SelectItem value="PRESENT">Present</SelectItem>
                      <SelectItem value="LATE">Late</SelectItem>
                      <SelectItem value="HALF_DAY">Half Day</SelectItem>
                      <SelectItem value="LEAVE">Leave</SelectItem>
                      <SelectItem value="ABSENT">Absent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="board-search">Search Employee</Label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      id="board-search"
                      placeholder="Name, email, or code"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="min-h-[44px] pl-9"
                    />
                  </div>
                </div>
              </div>

              {teamQuery.isLoading ? (
                <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Loading team attendance...
                </div>
              ) : teamRows.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-8 text-center">
                  <p className="text-base font-semibold">
                    No team attendance records found
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    No records match the selected date or filters. Use
                    &quot;Mark / Override&quot; to record attendance or leave.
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
                          <TableHead>Shift</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Check-In</TableHead>
                          <TableHead>Check-Out</TableHead>
                          <TableHead>Worked</TableHead>
                          <TableHead>Override</TableHead>
                          {canEdit ? (
                            <TableHead className="text-right">Action</TableHead>
                          ) : null}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {teamRows.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell>
                              <div className="font-medium">{row.fullName}</div>
                              <div className="text-xs text-muted-foreground">
                                {row.employeeCode ?? row.email}
                              </div>
                            </TableCell>
                            <TableCell>{row.shiftName ?? "Default"}</TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={STATUS_BADGE_CLASS[row.status]}
                              >
                                {STATUS_LABEL[row.status]}
                                {row.leaveType
                                  ? ` · ${row.leaveType.replace("_", " ")}`
                                  : ""}
                              </Badge>
                            </TableCell>
                            <TableCell>{formatTime(row.checkInAt)}</TableCell>
                            <TableCell>{formatTime(row.checkOutAt)}</TableCell>
                            <TableCell>
                              {formatDuration(row.workedMinutes)}
                            </TableCell>
                            <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">
                              {row.isManualOverride
                                ? (row.auditReason ?? "Manual override")
                                : "—"}
                            </TableCell>
                            {canEdit ? (
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openRowOverrideDialog(row)}
                                  className="min-h-[44px]"
                                >
                                  Override
                                </Button>
                              </TableCell>
                            ) : null}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Mobile Card List */}
                  <div className="flex flex-col gap-3 md:hidden">
                    {teamRows.map((row) => (
                      <Card key={row.id} className="border-border">
                        <CardContent className="space-y-3 p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold">
                                {row.fullName}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {row.employeeCode ?? row.email}
                              </p>
                            </div>
                            <Badge
                              variant="outline"
                              className={STATUS_BADGE_CLASS[row.status]}
                            >
                              {STATUS_LABEL[row.status]}
                            </Badge>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                            <div>
                              <span className="block font-medium text-foreground">
                                In
                              </span>
                              {formatTime(row.checkInAt)}
                            </div>
                            <div>
                              <span className="block font-medium text-foreground">
                                Out
                              </span>
                              {formatTime(row.checkOutAt)}
                            </div>
                            <div>
                              <span className="block font-medium text-foreground">
                                Worked
                              </span>
                              {formatDuration(row.workedMinutes)}
                            </div>
                          </div>
                          {row.isManualOverride && row.auditReason ? (
                            <p className="text-xs text-muted-foreground">
                              Override: {row.auditReason}
                            </p>
                          ) : null}
                          {canEdit ? (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => openRowOverrideDialog(row)}
                              className="min-h-[44px] w-full"
                            >
                              Override
                            </Button>
                          ) : null}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Pay-Period Summary Tab */}
        <TabsContent value="pay-period" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg font-semibold">
                Pay-Period Attendance Summary
              </CardTitle>
              <CardDescription>
                Deterministic attendance totals for payroll calculation and
                leave reconciliation.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="summary-start">Start Date</Label>
                  <Input
                    id="summary-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-[44px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="summary-end">End Date</Label>
                  <Input
                    id="summary-end"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="min-h-[44px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="summary-employee">Employee</Label>
                  <Select
                    value={summaryUserId}
                    onValueChange={setSummaryUserId}
                  >
                    <SelectTrigger
                      id="summary-employee"
                      className="min-h-[44px]"
                    >
                      <SelectValue placeholder="All employees" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Employees</SelectItem>
                      {employeeOptions.map((emp) => (
                        <SelectItem key={emp.id} value={emp.id}>
                          {emp.fullName}
                          {emp.employeeCode ? ` (${emp.employeeCode})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {endDate < startDate ? (
                <p className="text-sm text-destructive">
                  End date must be on or after start date.
                </p>
              ) : summaryQuery.isLoading ? (
                <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Calculating pay-period summary...
                </div>
              ) : summaryRows.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-8 text-center">
                  <p className="text-base font-semibold">
                    No attendance activity in selected range
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Adjust the start and end dates to view pay-period attendance
                    totals.
                  </p>
                </div>
              ) : (
                <>
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Employee</TableHead>
                          <TableHead>Worked Days</TableHead>
                          <TableHead>Late</TableHead>
                          <TableHead>Half Day</TableHead>
                          <TableHead>Absent</TableHead>
                          <TableHead>Paid Leave</TableHead>
                          <TableHead>Unpaid Leave</TableHead>
                          <TableHead>Total Hours</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {summaryRows.map((row) => (
                          <TableRow key={row.userId}>
                            <TableCell>
                              <div className="font-medium">{row.fullName}</div>
                              <div className="text-xs text-muted-foreground">
                                {row.employeeCode ?? row.email}
                              </div>
                            </TableCell>
                            <TableCell>{row.workedDays}</TableCell>
                            <TableCell>{row.lateCount}</TableCell>
                            <TableCell>{row.halfDayCount}</TableCell>
                            <TableCell>{row.absentCount}</TableCell>
                            <TableCell>{row.paidLeaveDays}</TableCell>
                            <TableCell>{row.unpaidLeaveDays}</TableCell>
                            <TableCell className="font-medium">
                              {formatDuration(row.totalMinutesWorked)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="flex flex-col gap-3 md:hidden">
                    {summaryRows.map((row) => (
                      <Card key={row.userId} className="border-border">
                        <CardContent className="space-y-2 p-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-semibold">
                                {row.fullName}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {row.employeeCode ?? row.email}
                              </p>
                            </div>
                            <Badge variant="secondary">
                              {formatDuration(row.totalMinutesWorked)}
                            </Badge>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                            <div>Worked: {row.workedDays}</div>
                            <div>Late: {row.lateCount}</div>
                            <div>Half: {row.halfDayCount}</div>
                            <div>Absent: {row.absentCount}</div>
                            <div>Paid Leave: {row.paidLeaveDays}</div>
                            <div>Unpaid Leave: {row.unpaidLeaveDays}</div>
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

        {/* Shifts Tab */}
        <TabsContent value="shifts" className="mt-4">
          <Card>
            <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg font-semibold">
                  <Clock className="h-5 w-5" aria-hidden="true" />
                  Shift Configuration
                </CardTitle>
                <CardDescription>
                  Define shift start/end times and grace periods used for
                  automatic late detection.
                </CardDescription>
              </div>
              {canEdit ? (
                <Button
                  type="button"
                  onClick={openNewShiftDialog}
                  className="min-h-[44px]"
                >
                  <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                  New Shift
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              {shiftsQuery.isLoading ? (
                <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Loading shifts...
                </div>
              ) : shiftRows.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-8 text-center">
                  <p className="text-base font-semibold">No shifts configured</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Create a default shift to enable automatic late check-in
                    evaluation.
                  </p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Start</TableHead>
                      <TableHead>End</TableHead>
                      <TableHead>Grace (min)</TableHead>
                      <TableHead>Default</TableHead>
                      {canEdit ? (
                        <TableHead className="text-right">Action</TableHead>
                      ) : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shiftRows.map((shift) => (
                      <TableRow key={shift.id}>
                        <TableCell className="font-medium">
                          {shift.name}
                        </TableCell>
                        <TableCell>{shift.startTime}</TableCell>
                        <TableCell>{shift.endTime}</TableCell>
                        <TableCell>{shift.graceMinutes}m</TableCell>
                        <TableCell>
                          {shift.isDefault ? (
                            <Badge variant="secondary">Default</Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        {canEdit ? (
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditShiftDialog(shift)}
                              className="min-h-[44px]"
                            >
                              Edit
                            </Button>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Manual Override & Leave Dialog */}
      <Dialog open={overrideOpen} onOpenChange={setOverrideOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Manual Attendance Override</DialogTitle>
            <DialogDescription>
              Update attendance status, record leave, or adjust timestamps. An
              audit reason is mandatory.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveOverride} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ov-employee">Employee</Label>
              <Select value={ovUserId} onValueChange={setOvUserId}>
                <SelectTrigger id="ov-employee" className="min-h-[44px]">
                  <SelectValue placeholder="Select employee" />
                </SelectTrigger>
                <SelectContent>
                  {employeeOptions.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.fullName}
                      {emp.employeeCode ? ` (${emp.employeeCode})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ov-date">Work Date</Label>
                <Input
                  id="ov-date"
                  type="date"
                  required
                  value={ovWorkDate}
                  onChange={(e) => setOvWorkDate(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ov-shift">Shift</Label>
                <Select value={ovShiftId} onValueChange={setOvShiftId}>
                  <SelectTrigger id="ov-shift" className="min-h-[44px]">
                    <SelectValue placeholder="Select shift" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Default / Unassigned</SelectItem>
                    {shiftRows.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.startTime}–{s.endTime})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ov-status">Status</Label>
                <Select
                  value={ovStatus}
                  onValueChange={(v) => setOvStatus(v as AttendanceStatus)}
                >
                  <SelectTrigger id="ov-status" className="min-h-[44px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PRESENT">Present</SelectItem>
                    <SelectItem value="LATE">Late</SelectItem>
                    <SelectItem value="HALF_DAY">Half Day</SelectItem>
                    <SelectItem value="LEAVE">Leave</SelectItem>
                    <SelectItem value="ABSENT">Absent</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {ovStatus === "LEAVE" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="ov-leave-type">Leave Type</Label>
                  <Select
                    value={ovLeaveType}
                    onValueChange={(v) => setOvLeaveType(v as LeaveType)}
                  >
                    <SelectTrigger id="ov-leave-type" className="min-h-[44px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PAID_LEAVE">Paid Leave</SelectItem>
                      <SelectItem value="UNPAID_LEAVE">Unpaid Leave</SelectItem>
                      <SelectItem value="SICK_LEAVE">Sick Leave</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ov-checkin">Check-In (HH:mm UTC)</Label>
                <Input
                  id="ov-checkin"
                  type="time"
                  value={ovCheckInTime}
                  onChange={(e) => setOvCheckInTime(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ov-checkout">Check-Out (HH:mm UTC)</Label>
                <Input
                  id="ov-checkout"
                  type="time"
                  value={ovCheckOutTime}
                  onChange={(e) => setOvCheckOutTime(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ov-reason">Audit Reason (min 5 characters)</Label>
              <Textarea
                id="ov-reason"
                required
                minLength={5}
                placeholder="Explain why this manual override or leave adjustment is being recorded..."
                value={ovAuditReason}
                onChange={(e) => setOvAuditReason(e.target.value)}
                rows={3}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ov-notes">Notes (optional)</Label>
              <Input
                id="ov-notes"
                placeholder="Optional internal note"
                value={ovNotes}
                onChange={(e) => setOvNotes(e.target.value)}
                className="min-h-[44px]"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOverrideOpen(false)}
                className="min-h-[44px]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  overrideMutation.isPending || ovAuditReason.trim().length < 5
                }
                className="min-h-[44px]"
              >
                {overrideMutation.isPending ? (
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                Save Attendance Override
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Shift Dialog */}
      <Dialog open={shiftOpen} onOpenChange={setShiftOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingShiftId ? "Edit Shift" : "Create Shift"}
            </DialogTitle>
            <DialogDescription>
              Configure shift hours and late arrival grace period.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveShift} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="shift-name">Shift Name</Label>
              <Input
                id="shift-name"
                required
                minLength={2}
                placeholder="e.g., Standard Day Shift"
                value={shiftName}
                onChange={(e) => setShiftName(e.target.value)}
                className="min-h-[44px]"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="shift-start">Start Time (HH:mm)</Label>
                <Input
                  id="shift-start"
                  type="time"
                  required
                  value={shiftStartTime}
                  onChange={(e) => setShiftStartTime(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="shift-end">End Time (HH:mm)</Label>
                <Input
                  id="shift-end"
                  type="time"
                  required
                  value={shiftEndTime}
                  onChange={(e) => setShiftEndTime(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="shift-grace">Grace Period (minutes)</Label>
              <Input
                id="shift-grace"
                type="number"
                min={0}
                max={180}
                required
                value={shiftGraceMinutes}
                onChange={(e) => setShiftGraceMinutes(e.target.value)}
                className="min-h-[44px]"
              />
            </div>

            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <Label htmlFor="shift-default" className="text-sm font-medium">
                  Default Shift
                </Label>
                <p className="text-xs text-muted-foreground">
                  Applied automatically when employees check in.
                </p>
              </div>
              <Switch
                id="shift-default"
                checked={shiftIsDefault}
                onCheckedChange={setShiftIsDefault}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShiftOpen(false)}
                className="min-h-[44px]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={upsertShiftMutation.isPending}
                className="min-h-[44px]"
              >
                {upsertShiftMutation.isPending ? (
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                Save Shift
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
