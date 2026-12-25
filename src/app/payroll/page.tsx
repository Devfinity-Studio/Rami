"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Download,
  Lock,
  Plus,
  ReceiptText,
  ShieldAlert,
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
import { downloadPayslipPdf } from "@/lib/exports/payslip-pdf";
import { trpc } from "@/lib/trpc/client";
import type { PayType } from "@/server/db/schema/payroll";

function formatCurrencyMinor(minor: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

export default function PayrollPage() {
  return (
    <AppShell title="Payroll & Payslips">
      {(session) => <PayrollContent session={session} />}
    </AppShell>
  );
}

function PayrollContent({ session }: { session: AppSessionData }) {
  const payPerm = session.permissions.payroll;
  const canView = payPerm?.canView ?? false;
  const canCreate = payPerm?.canCreate ?? false;
  const canEdit = payPerm?.canEdit ?? false;
  const isAllScope = payPerm?.scope === "all";

  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [salaryOpen, setSalaryOpen] = useState(false);
  const [empId, setEmpId] = useState(session.user.id);
  const [payType, setPayType] = useState<PayType>("MONTHLY");
  const [baseMajor, setBaseMajor] = useState("3000");
  const [dedMajor, setDedMajor] = useState("0");
  const [pfEnabled, setPfEnabled] = useState(false);
  const [pfMajor, setPfMajor] = useState("1800");
  const [esiEnabled, setEsiEnabled] = useState(false);
  const [esiMajor, setEsiMajor] = useState("450");

  const utils = trpc.useUtils();

  const payslipsQuery = trpc.payroll.listPayslips.useQuery(undefined, {
    enabled: canView,
  });
  const runsQuery = trpc.payroll.listRuns.useQuery(undefined, {
    enabled: canView && isAllScope,
  });
  const previewQuery = trpc.payroll.previewRun.useQuery(
    { period },
    { enabled: canView && isAllScope && /^\d{4}-\d{2}$/.test(period) },
  );
  const structuresQuery = trpc.payroll.listSalaryStructures.useQuery(undefined, {
    enabled: canView,
  });
  const settingsQuery = trpc.settings.getSystemSettings.useQuery(undefined, {
    enabled: canView && isAllScope,
  });
  const complianceAlertsQuery = trpc.payroll.getComplianceAlerts.useQuery(
    undefined,
    { enabled: canView },
  );
  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: canView && isAllScope && session.permissions.admin_rbac.canView,
  });

  const upsertSalaryMutation = trpc.payroll.upsertSalaryStructure.useMutation({
    onSuccess: () => {
      toast.success("Salary structure saved");
      setSalaryOpen(false);
      void utils.payroll.listSalaryStructures.invalidate();
      void utils.payroll.previewRun.invalidate({ period });
    },
    onError: (err) => toast.error(err.message),
  });

  const finalizeMutation = trpc.payroll.finalizeRun.useMutation({
    onSuccess: () => {
      toast.success(`Payroll run ${period} finalized & locked`);
      void utils.payroll.listRuns.invalidate();
      void utils.payroll.listPayslips.invalidate();
      void utils.loans.listLoans.invalidate();
      void utils.shares.listLedger.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const payslipsList = useMemo(
    () => payslipsQuery.data ?? [],
    [payslipsQuery.data],
  );
  const previewList = useMemo(
    () => previewQuery.data ?? [],
    [previewQuery.data],
  );

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            Access Restricted
          </CardTitle>
          <CardDescription>
            Your role does not have permission to view Payroll & Payslips.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Payroll Engine & Payslips
          </h2>
          <p className="text-sm text-muted-foreground">
            Deterministic integer minor-unit payroll with clamped loan EMIs,
            shares, and immutable PDF payslips.
          </p>
        </div>
        {canEdit && isAllScope && (
          <Button className="min-h-[44px]" onClick={() => setSalaryOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Configure Salary
          </Button>
        )}
      </div>

      <Tabs defaultValue="payslips">
        <TabsList className="grid h-auto w-full max-w-lg grid-cols-3 gap-1">
          <TabsTrigger value="payslips" className="min-h-[44px]">
            Payslips
          </TabsTrigger>
          {isAllScope && (
            <TabsTrigger value="runs" className="min-h-[44px]">
              Payroll Runs
            </TabsTrigger>
          )}
          <TabsTrigger value="structures" className="min-h-[44px]">
            Salary Structures
          </TabsTrigger>
        </TabsList>

        <TabsContent value="payslips" className="mt-4">
          {payslipsList.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ReceiptText className="h-5 w-5 text-muted-foreground" />
                  No finalized payslips yet
                </CardTitle>
                <CardDescription>
                  Finalized payroll runs generate immutable payslip snapshots
                  here.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <div className="rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Period</TableHead>
                    <TableHead>Employee</TableHead>
                    <TableHead>Base</TableHead>
                    <TableHead>Shares</TableHead>
                    <TableHead>Deductions</TableHead>
                    <TableHead>Net Pay</TableHead>
                    <TableHead className="text-right">PDF</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payslipsList.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-medium">{p.period}</TableCell>
                      <TableCell>{p.employeeNameSnapshot}</TableCell>
                      <TableCell>
                        {formatCurrencyMinor(p.baseSalaryMinor)}
                      </TableCell>
                      <TableCell>
                        {formatCurrencyMinor(p.sharesMinor)}
                      </TableCell>
                      <TableCell>
                        -
                        {formatCurrencyMinor(
                          p.standardDeductionMinor + p.loanDeductionMinor,
                        )}
                      </TableCell>
                      <TableCell className="font-semibold">
                        {formatCurrencyMinor(p.netPayMinor)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-[44px]"
                          onClick={() => void downloadPayslipPdf(p)}
                        >
                          <Download className="mr-2 h-4 w-4" />
                          PDF
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {isAllScope && (
          <TabsContent value="runs" className="mt-4 space-y-4">
            <Card>
              <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-1.5">
                  <Label htmlFor="pay-period">Pay Period (YYYY-MM)</Label>
                  <Input
                    id="pay-period"
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                    className="min-h-[44px] w-44"
                  />
                </div>
                {canCreate && (
                  <Button
                    className="min-h-[44px]"
                    disabled={
                      finalizeMutation.isPending || previewList.length === 0
                    }
                    onClick={() => finalizeMutation.mutate({ period })}
                  >
                    <Lock className="mr-2 h-4 w-4" />
                    Finalize & Lock Run
                  </Button>
                )}
              </CardContent>
            </Card>

            {settingsQuery.data && (
              <Card className="border-primary/20 bg-primary/5">
                <CardContent className="flex flex-col gap-2 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm">
                    <span className="font-semibold">
                      Loan Auto-Deduction Policy:{" "}
                    </span>
                    {settingsQuery.data.autoDeductLoansInPayroll
                      ? `${settingsQuery.data.loanDeductionMode} (Cap: ${(settingsQuery.data.maxLoanDeductionPercentBps / 100).toFixed(0)}% of net pay)`
                      : "Disabled"}
                  </div>
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="min-h-[40px]"
                  >
                    <Link href="/admin/settings">Configure in Settings</Link>
                  </Button>
                </CardContent>
              </Card>
            )}

            {complianceAlertsQuery.data &&
              (complianceAlertsQuery.data.isSalaryPayoutToday ||
                complianceAlertsQuery.data.isSalaryPayoutSoon ||
                complianceAlertsQuery.data.isPfEsiReminderActive) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(complianceAlertsQuery.data.isSalaryPayoutToday ||
                    complianceAlertsQuery.data.isSalaryPayoutSoon) && (
                    <Card className="border-amber-200 bg-amber-50/70">
                      <CardContent className="pt-4 text-sm">
                        <p className="font-semibold text-amber-900">
                          {complianceAlertsQuery.data.isSalaryPayoutToday
                            ? `Salary Payout Due Today (Day ${complianceAlertsQuery.data.salaryPayoutDay})`
                            : `Salary Payout in ${complianceAlertsQuery.data.daysUntilSalaryPayout} day(s) (Day ${complianceAlertsQuery.data.salaryPayoutDay})`}
                        </p>
                        <p className="text-xs text-amber-800">
                          Configured in Admin Settings. Finalize the payroll run
                          before payout.
                        </p>
                      </CardContent>
                    </Card>
                  )}
                  {complianceAlertsQuery.data.isPfEsiReminderActive && (
                    <Card className="border-blue-200 bg-blue-50/70">
                      <CardContent className="pt-4 text-sm">
                        <p className="font-semibold text-blue-900">
                          {complianceAlertsQuery.data.isPfEsiDueToday
                            ? `PF & ESI Remittance Due Today (Day ${complianceAlertsQuery.data.pfEsiDueDay})`
                            : `PF & ESI Reminder: Due in ${complianceAlertsQuery.data.daysUntilPfEsiDue} day(s) (Day ${complianceAlertsQuery.data.pfEsiDueDay})`}
                        </p>
                        <p className="text-xs text-blue-800">
                          Enrolled: {complianceAlertsQuery.data.pfEnrolledCount}{" "}
                          PF · {complianceAlertsQuery.data.esiEnrolledCount} ESI
                        </p>
                      </CardContent>
                    </Card>
                  )}
                </div>
              )}

            <div className="rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Pay Type</TableHead>
                    <TableHead>Base</TableHead>
                    <TableHead>Shares</TableHead>
                    <TableHead>Std + PF/ESI</TableHead>
                    <TableHead>Loan EMI</TableHead>
                    <TableHead>Net Pay</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {previewList.map((row) => (
                    <TableRow key={row.employeeId}>
                      <TableCell className="font-medium">
                        {row.employeeName}
                      </TableCell>
                      <TableCell>{row.payType}</TableCell>
                      <TableCell>
                        {formatCurrencyMinor(row.baseSalaryMinor)}
                      </TableCell>
                      <TableCell>
                        {formatCurrencyMinor(row.sharesMinor)}
                      </TableCell>
                      <TableCell>
                        -
                        {formatCurrencyMinor(
                          row.standardDeductionMinor +
                            row.pfDeductionMinor +
                            row.esiDeductionMinor,
                        )}
                      </TableCell>
                      <TableCell>
                        -{formatCurrencyMinor(row.loanDeductionMinor)}
                      </TableCell>
                      <TableCell className="font-semibold">
                        {formatCurrencyMinor(row.netPayMinor)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {(runsQuery.data ?? []).length > 0 && (
              <div className="rounded-lg border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Run Period</TableHead>
                      <TableHead>Employees</TableHead>
                      <TableHead>Total Gross</TableHead>
                      <TableHead>Total Net</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(runsQuery.data ?? []).map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-medium">
                          {r.period}
                        </TableCell>
                        <TableCell>{r.employeeCount}</TableCell>
                        <TableCell>
                          {formatCurrencyMinor(r.totalGrossMinor)}
                        </TableCell>
                        <TableCell className="font-semibold">
                          {formatCurrencyMinor(r.totalNetMinor)}
                        </TableCell>
                        <TableCell>
                          <Badge>{r.status}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>
        )}

        <TabsContent value="structures" className="mt-4">
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Pay Type</TableHead>
                  <TableHead>Base Rate</TableHead>
                  <TableHead>Standard Deduction</TableHead>
                  <TableHead>PF (Optional)</TableHead>
                  <TableHead>ESI (Optional)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(structuresQuery.data ?? []).map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">
                      {s.employeeName}
                    </TableCell>
                    <TableCell>{s.payType}</TableCell>
                    <TableCell>
                      {formatCurrencyMinor(s.baseAmountMinor)}
                    </TableCell>
                    <TableCell>
                      {formatCurrencyMinor(s.standardDeductionMinor)}
                    </TableCell>
                    <TableCell>
                      {s.pfEnabled
                        ? formatCurrencyMinor(s.pfAmountMinor)
                        : "Off"}
                    </TableCell>
                    <TableCell>
                      {s.esiEnabled
                        ? formatCurrencyMinor(s.esiAmountMinor)
                        : "Off"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {/* Configure Salary Dialog */}
      <Dialog open={salaryOpen} onOpenChange={setSalaryOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Configure Salary Structure</DialogTitle>
            <DialogDescription>
              Set monthly or daily base pay and standard deductions.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const baseAmountMinor = Math.round(Number(baseMajor) * 100);
              const standardDeductionMinor = Math.round(Number(dedMajor) * 100);
              const pfAmountMinor = pfEnabled
                ? Math.round((Number(pfMajor) || 0) * 100)
                : 0;
              const esiAmountMinor = esiEnabled
                ? Math.round((Number(esiMajor) || 0) * 100)
                : 0;
              if (
                !Number.isFinite(baseAmountMinor) ||
                baseAmountMinor < 0 ||
                !Number.isFinite(standardDeductionMinor) ||
                standardDeductionMinor < 0 ||
                pfAmountMinor < 0 ||
                esiAmountMinor < 0
              ) {
                toast.error("Please enter valid non-negative amounts.");
                return;
              }
              upsertSalaryMutation.mutate({
                employeeId: empId,
                payType,
                baseAmountMinor,
                standardDeductionMinor,
                pfEnabled,
                pfAmountMinor,
                esiEnabled,
                esiAmountMinor,
              });
            }}
          >
            {employeesQuery.data && (
              <div className="space-y-1.5">
                <Label>Employee</Label>
                <Select value={empId} onValueChange={setEmpId}>
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {employeesQuery.data.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>
                        {emp.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Pay Type</Label>
              <Select
                value={payType}
                onValueChange={(v) => setPayType(v as PayType)}
              >
                <SelectTrigger className="min-h-[44px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MONTHLY">Monthly Salary</SelectItem>
                  <SelectItem value="DAILY">Daily Rate</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="s-base">Base Amount *</Label>
                <Input
                  id="s-base"
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={baseMajor}
                  onChange={(e) => setBaseMajor(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-ded">Standard Deduction</Label>
                <Input
                  id="s-ded"
                  type="number"
                  min="0"
                  step="0.01"
                  value={dedMajor}
                  onChange={(e) => setDedMajor(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>

            <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={pfEnabled}
                    onChange={(e) => setPfEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-input"
                  />
                  Include PF (Optional)
                </label>
                {pfEnabled && (
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Monthly PF (INR)"
                    value={pfMajor}
                    onChange={(e) => setPfMajor(e.target.value)}
                    className="min-h-[44px]"
                  />
                )}
              </div>
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={esiEnabled}
                    onChange={(e) => setEsiEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-input"
                  />
                  Include ESI (Optional)
                </label>
                {esiEnabled && (
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Monthly ESI (INR)"
                    value={esiMajor}
                    onChange={(e) => setEsiMajor(e.target.value)}
                    className="min-h-[44px]"
                  />
                )}
              </div>
            </div>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={upsertSalaryMutation.isPending}
              >
                Save Structure
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
