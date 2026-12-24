"use client";

import { useMemo, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  FileText,
  ShieldAlert,
} from "lucide-react";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import {
  exportReportCsv,
  exportReportExcel,
  exportReportPdf,
  type ReportExportPayload,
} from "@/lib/exports/report-export";
import { trpc } from "@/lib/trpc/client";

type ReportTab = "attendance" | "payroll" | "loans" | "shares" | "fleet";

function fmtMinor(minor: number): string {
  return `$${(minor / 100).toFixed(2)}`;
}

export default function ReportsPage() {
  return (
    <AppShell title="Reports & Exports">
      {(session) => <ReportsContent session={session} />}
    </AppShell>
  );
}

function ReportsContent({ session }: { session: AppSessionData }) {
  const repPerm = session.permissions.reports;
  const canView = repPerm?.canView ?? false;
  const canExport = repPerm?.canExport ?? false;
  const isAllScope = repPerm?.scope === "all";

  const [tab, setTab] = useState<ReportTab>("attendance");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [employeeId, setEmployeeId] = useState("ALL");
  const [roleId, setRoleId] = useState("ALL");

  const filterInput = useMemo(
    () => ({
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      employeeId: isAllScope && employeeId !== "ALL" ? employeeId : undefined,
      roleId: isAllScope && roleId !== "ALL" ? roleId : undefined,
    }),
    [dateFrom, dateTo, employeeId, roleId, isAllScope],
  );

  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: canView && isAllScope && session.permissions.admin_rbac.canView,
  });
  const rolesQuery = trpc.roles.list.useQuery(undefined, {
    enabled: canView && isAllScope && session.permissions.admin_rbac.canView,
  });

  const attQuery = trpc.reports.getAttendanceReport.useQuery(filterInput, {
    enabled: canView && tab === "attendance",
  });
  const payQuery = trpc.reports.getPayrollReport.useQuery(filterInput, {
    enabled: canView && tab === "payroll",
  });
  const loanQuery = trpc.reports.getLoansReport.useQuery(filterInput, {
    enabled: canView && tab === "loans",
  });
  const shareQuery = trpc.reports.getSharesReport.useQuery(filterInput, {
    enabled: canView && tab === "shares",
  });
  const fleetQuery = trpc.reports.getFleetReport.useQuery(filterInput, {
    enabled: canView && tab === "fleet",
  });

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            Access Restricted
          </CardTitle>
          <CardDescription>
            Your role does not have permission to view Reports & Exports.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const buildPayload = (): ReportExportPayload => {
    if (tab === "attendance") {
      return {
        title: "Attendance Report",
        filePrefix: "rami-attendance-report",
        headers: ["Date", "Employee", "Role", "Status", "Check-In", "Check-Out"],
        rows: (attQuery.data ?? []).map((r) => [
          r.workDate,
          r.employeeName,
          r.roleName,
          r.status,
          r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString() : "—",
          r.checkOutAt ? new Date(r.checkOutAt).toLocaleTimeString() : "—",
        ]),
      };
    }
    if (tab === "payroll") {
      return {
        title: "Payroll & Payslips Report",
        filePrefix: "rami-payroll-report",
        headers: [
          "Period",
          "Employee",
          "Base",
          "Shares",
          "Std Ded",
          "Loan EMI",
          "Net Pay",
        ],
        rows: (payQuery.data ?? []).map((r) => [
          r.period,
          r.employeeName,
          fmtMinor(r.baseSalaryMinor),
          fmtMinor(r.sharesMinor),
          fmtMinor(r.standardDeductionMinor),
          fmtMinor(r.loanDeductionMinor),
          fmtMinor(r.netPayMinor),
        ]),
      };
    }
    if (tab === "loans") {
      return {
        title: "Loans Ledger Report",
        filePrefix: "rami-loans-report",
        headers: [
          "Employee",
          "Type",
          "Principal",
          "Scheduled EMI",
          "Remaining",
          "Start",
          "Status",
        ],
        rows: (loanQuery.data ?? []).map((r) => [
          r.employeeName,
          r.loanType,
          fmtMinor(r.principalMinor),
          fmtMinor(r.scheduledEmiMinor),
          fmtMinor(r.remainingBalanceMinor),
          r.startPeriod,
          r.status,
        ]),
      };
    }
    if (tab === "shares") {
      return {
        title: "Percentage Shares Report",
        filePrefix: "rami-shares-report",
        headers: ["Employee", "Description", "Basis", "Rate %", "Share", "Status"],
        rows: (shareQuery.data ?? []).map((r) => [
          r.employeeName,
          r.description,
          fmtMinor(r.basisAmountMinor),
          `${(r.rateBps / 100).toFixed(2)}%`,
          fmtMinor(r.shareAmountMinor),
          r.status,
        ]),
      };
    }
    return {
      title: "Fleet Mileage & Fuel Report",
      filePrefix: "rami-fleet-report",
      headers: ["Plate", "Driver", "Odometer/Fuel", "Liters", "Cost", "Date"],
      rows: (fleetQuery.data?.fuelLogs ?? []).map((f) => [
        f.plateNumber,
        f.employeeName,
        f.isFullTank ? "Full Tank" : "Partial",
        (f.litersMl / 1000).toFixed(2),
        fmtMinor(f.totalCostMinor),
        new Date(f.filledAt).toLocaleDateString(),
      ]),
    };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Cross-Module Reports & Exports
          </h2>
          <p className="text-sm text-muted-foreground">
            Filter operational & financial reports and export to CSV, Excel
            (.xlsx), or PDF.
          </p>
        </div>
        {canExport && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="min-h-[44px]"
              onClick={() => void exportReportCsv(buildPayload())}
            >
              <Download className="mr-2 h-4 w-4" />
              CSV
            </Button>
            <Button
              variant="outline"
              className="min-h-[44px]"
              onClick={() => void exportReportExcel(buildPayload())}
            >
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              Excel (.xlsx)
            </Button>
            <Button
              className="min-h-[44px]"
              onClick={() => void exportReportPdf(buildPayload())}
            >
              <FileText className="mr-2 h-4 w-4" />
              PDF
            </Button>
          </div>
        )}
      </div>

      <Card>
        <CardContent className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="rep-from">From Date</Label>
            <Input
              id="rep-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="min-h-[44px]"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rep-to">To Date</Label>
            <Input
              id="rep-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="min-h-[44px]"
            />
          </div>
          {isAllScope && employeesQuery.data && (
            <div className="space-y-1.5">
              <Label>Employee</Label>
              <Select value={employeeId} onValueChange={setEmployeeId}>
                <SelectTrigger className="min-h-[44px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Employees</SelectItem>
                  {employeesQuery.data.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {isAllScope && rolesQuery.data && (
            <div className="space-y-1.5">
              <Label>Department / Role</Label>
              <Select value={roleId} onValueChange={setRoleId}>
                <SelectTrigger className="min-h-[44px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Roles</SelectItem>
                  {rolesQuery.data.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={(v) => setTab(v as ReportTab)}>
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-5">
          <TabsTrigger value="attendance" className="min-h-[44px]">
            Attendance
          </TabsTrigger>
          <TabsTrigger value="payroll" className="min-h-[44px]">
            Payroll
          </TabsTrigger>
          <TabsTrigger value="loans" className="min-h-[44px]">
            Loans
          </TabsTrigger>
          <TabsTrigger value="shares" className="min-h-[44px]">
            Shares
          </TabsTrigger>
          <TabsTrigger value="fleet" className="min-h-[44px]">
            Fleet & Fuel
          </TabsTrigger>
        </TabsList>

        <TabsContent value="attendance" className="mt-4">
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(attQuery.data ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.workDate}</TableCell>
                    <TableCell className="font-medium">
                      {r.employeeName}
                    </TableCell>
                    <TableCell>{r.roleName}</TableCell>
                    <TableCell>{r.status}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="payroll" className="mt-4">
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Gross</TableHead>
                  <TableHead>Loan EMI</TableHead>
                  <TableHead>Net Pay</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(payQuery.data ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.period}</TableCell>
                    <TableCell className="font-medium">
                      {r.employeeName}
                    </TableCell>
                    <TableCell>{fmtMinor(r.grossPayMinor)}</TableCell>
                    <TableCell>-{fmtMinor(r.loanDeductionMinor)}</TableCell>
                    <TableCell className="font-semibold">
                      {fmtMinor(r.netPayMinor)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="loans" className="mt-4">
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Principal</TableHead>
                  <TableHead>Remaining</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(loanQuery.data ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">
                      {r.employeeName}
                    </TableCell>
                    <TableCell>{r.loanType}</TableCell>
                    <TableCell>{fmtMinor(r.principalMinor)}</TableCell>
                    <TableCell className="font-semibold">
                      {fmtMinor(r.remainingBalanceMinor)}
                    </TableCell>
                    <TableCell>{r.status}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="shares" className="mt-4">
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Rate</TableHead>
                  <TableHead>Share</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(shareQuery.data ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">
                      {r.employeeName}
                    </TableCell>
                    <TableCell>{r.description}</TableCell>
                    <TableCell>{(r.rateBps / 100).toFixed(2)}%</TableCell>
                    <TableCell className="font-semibold">
                      {fmtMinor(r.shareAmountMinor)}
                    </TableCell>
                    <TableCell>{r.status}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="fleet" className="mt-4">
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Driver</TableHead>
                  <TableHead>Liters</TableHead>
                  <TableHead>Cost</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(fleetQuery.data?.fuelLogs ?? []).map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="font-medium">
                      {f.plateNumber}
                    </TableCell>
                    <TableCell>{f.employeeName}</TableCell>
                    <TableCell>{(f.litersMl / 1000).toFixed(2)} L</TableCell>
                    <TableCell className="font-semibold">
                      {fmtMinor(f.totalCostMinor)}
                    </TableCell>
                    <TableCell>
                      {new Date(f.filledAt).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
