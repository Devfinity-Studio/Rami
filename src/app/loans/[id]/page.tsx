"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Banknote,
  Calendar,
  CheckCircle2,
  Landmark,
  Loader2,
  PauseCircle,
  PlayCircle,
  ShieldAlert,
  TrendingDown,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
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
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { trpc } from "@/lib/trpc/client";

function formatCurrencyMinor(minor: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

function parseMajorToMinor(value: string): number | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

function LoanDetailsContent({ session }: { session: AppSessionData }) {
  const params = useParams<{ id: string }>();
  const loanId = params.id;

  const loansPerm = session.permissions.loans;
  const canView = loansPerm?.canView ?? false;
  const canEdit = loansPerm?.canEdit ?? false;

  const [adjustEmiMajor, setAdjustEmiMajor] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [repayMajor, setRepayMajor] = useState("");
  const [repayReason, setRepayReason] = useState("");

  const utils = trpc.useUtils();
  const ledgerQuery = trpc.loans.getLoanLedger.useQuery(
    { loanId },
    { enabled: canView && Boolean(loanId) },
  );

  const invalidate = () => {
    void utils.loans.getLoanLedger.invalidate({ loanId });
    void utils.loans.listLoans.invalidate();
  };

  const adjustMutation = trpc.loans.adjustLoanSchedule.useMutation({
    onSuccess: () => {
      toast.success("Loan schedule updated");
      setAdjustEmiMajor("");
      setAdjustReason("");
      invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const repayMutation = trpc.loans.recordManualRepayment.useMutation({
    onSuccess: () => {
      toast.success("Manual repayment recorded");
      setRepayMajor("");
      setRepayReason("");
      invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const data = ledgerQuery.data;

  const metrics = useMemo(() => {
    if (!data) return null;
    const { loan } = data;
    const repaidMinor = Math.max(
      0,
      loan.principalMinor - loan.remainingBalanceMinor,
    );
    const pct =
      loan.principalMinor > 0
        ? Math.min(100, Math.round((repaidMinor / loan.principalMinor) * 100))
        : 0;
    const currentPeriod = new Date().toISOString().slice(0, 7);
    const isOverdue =
      loan.status === "ACTIVE" &&
      loan.remainingBalanceMinor > 0 &&
      loan.startPeriod < currentPeriod;
    return { repaidMinor, pct, isOverdue };
  }, [data]);

  if (!canView) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-destructive">
            <ShieldAlert className="h-5 w-5" />
            Permission Denied
          </CardTitle>
          <CardDescription>
            You do not have permission to view loan details.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (ledgerQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading loan details...
      </div>
    );
  }

  if (ledgerQuery.error || !data || !metrics) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="text-lg text-destructive">
            Loan Not Found
          </CardTitle>
          <CardDescription>
            {ledgerQuery.error?.message ?? "Unable to load this loan record."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="min-h-[44px]">
            <Link href="/loans">Back to Loans</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { loan, employee, entries } = data;
  const initials = (employee?.fullName ?? "EM")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Button
            type="button"
            variant="ghost"
            asChild
            className="-ml-2 h-9 px-2 text-muted-foreground"
          >
            <Link href="/loans">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back to Loans &amp; Advances
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            <Avatar className="h-11 w-11 border border-indigo-200">
              <AvatarFallback className="bg-gradient-to-br from-blue-600 to-indigo-600 text-sm font-bold text-white">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                {employee?.fullName ?? "Employee"} — {loan.loanType}
              </h1>
              <p className="text-sm text-muted-foreground">
                {employee?.employeeCode ? `${employee.employeeCode} · ` : ""}
                {employee?.email ?? ""} · Start Period: {loan.startPeriod}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{loan.loanType}</Badge>
          <Badge
            variant={
              loan.status === "ACTIVE"
                ? "default"
                : loan.status === "PAID_OFF"
                  ? "secondary"
                  : "outline"
            }
          >
            {loan.status}
          </Badge>
          {metrics.isOverdue && (
            <Badge variant="destructive">Overdue Balance</Badge>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-blue-100 bg-gradient-to-br from-white to-blue-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-blue-700">
              <Landmark className="h-4 w-4 text-blue-600" />
              Principal Issued
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-blue-950">
              {formatCurrencyMinor(loan.principalMinor)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-emerald-100 bg-gradient-to-br from-white to-emerald-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Total Repaid ({metrics.pct}%)
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-emerald-700">
              {formatCurrencyMinor(metrics.repaidMinor)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-amber-100 bg-gradient-to-br from-white to-amber-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-amber-700">
              <TrendingDown className="h-4 w-4 text-amber-600" />
              Remaining Balance
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-amber-700">
              {formatCurrencyMinor(loan.remainingBalanceMinor)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-violet-100 bg-gradient-to-br from-white to-violet-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-violet-700">
              <Calendar className="h-4 w-4 text-violet-600" />
              Scheduled Monthly EMI
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-violet-950">
              {formatCurrencyMinor(loan.scheduledEmiMinor)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Repayment Progress */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between text-sm">
            <CardTitle className="text-base">Repayment Progress</CardTitle>
            <span className="font-semibold text-primary">
              {metrics.pct}% Paid
            </span>
          </div>
          {loan.notes && (
            <CardDescription>Notes: {loan.notes}</CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <Progress value={metrics.pct} className="h-3" />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Actions Column */}
        {canEdit && loan.status !== "PAID_OFF" && (
          <div className="space-y-6 lg:col-span-5">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Banknote className="h-4 w-4 text-emerald-600" />
                  Record Manual Repayment
                </CardTitle>
                <CardDescription>
                  Log a cash, UPI, or bank transfer repayment outside payroll.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const amountMinor = parseMajorToMinor(repayMajor);
                    if (!amountMinor) {
                      toast.error("Enter a valid repayment amount.");
                      return;
                    }
                    repayMutation.mutate({
                      loanId: loan.id,
                      amountMinor,
                      reason: repayReason.trim() || "Manual repayment",
                    });
                  }}
                  className="space-y-3"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="repay-amount">Amount (INR)</Label>
                    <Input
                      id="repay-amount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={repayMajor}
                      onChange={(e) => setRepayMajor(e.target.value)}
                      placeholder="e.g. 5000.00"
                      className="min-h-[44px]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="repay-reason">Reference / Reason</Label>
                    <Input
                      id="repay-reason"
                      value={repayReason}
                      onChange={(e) => setRepayReason(e.target.value)}
                      placeholder="UPI / NEFT / Cash receipt"
                      className="min-h-[44px]"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={repayMutation.isPending}
                    className="min-h-[44px] w-full"
                  >
                    {repayMutation.isPending
                      ? "Recording..."
                      : "Record Repayment"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Adjust EMI Schedule / Status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const scheduledEmiMinor = parseMajorToMinor(adjustEmiMajor);
                    if (!scheduledEmiMinor) {
                      toast.error("Enter a valid EMI amount.");
                      return;
                    }
                    adjustMutation.mutate({
                      loanId: loan.id,
                      scheduledEmiMinor,
                      reason: adjustReason.trim() || "EMI schedule adjustment",
                    });
                  }}
                  className="space-y-3"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="adjust-emi">New Monthly EMI (INR)</Label>
                    <Input
                      id="adjust-emi"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={adjustEmiMajor}
                      onChange={(e) => setAdjustEmiMajor(e.target.value)}
                      placeholder={(loan.scheduledEmiMinor / 100).toFixed(2)}
                      className="min-h-[44px]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="adjust-reason">Adjustment Reason</Label>
                    <Input
                      id="adjust-reason"
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="Approved EMI revision"
                      className="min-h-[44px]"
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={adjustMutation.isPending}
                    className="min-h-[44px] w-full"
                  >
                    {adjustMutation.isPending ? "Updating..." : "Update EMI"}
                  </Button>
                </form>

                <Button
                  type="button"
                  variant="secondary"
                  disabled={adjustMutation.isPending}
                  onClick={() =>
                    adjustMutation.mutate({
                      loanId: loan.id,
                      status: loan.status === "PAUSED" ? "ACTIVE" : "PAUSED",
                      reason:
                        loan.status === "PAUSED"
                          ? "Resumed loan EMI"
                          : "Paused loan EMI",
                    })
                  }
                  className="min-h-[44px] w-full gap-2"
                >
                  {loan.status === "PAUSED" ? (
                    <>
                      <PlayCircle className="h-4 w-4" />
                      Resume EMI Deductions
                    </>
                  ) : (
                    <>
                      <PauseCircle className="h-4 w-4" />
                      Pause EMI Deductions
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Ledger Table Column */}
        <Card
          className={
            canEdit && loan.status !== "PAID_OFF"
              ? "lg:col-span-7"
              : "lg:col-span-12"
          }
        >
          <CardHeader>
            <CardTitle className="text-base">
              Transaction Ledger ({entries.length})
            </CardTitle>
            <CardDescription>
              Complete chronological audit trail of disbursements, payroll EMI
              deductions, and manual repayments.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Balance After</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="h-24 text-center text-muted-foreground"
                      >
                        No ledger entries recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    entries.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell className="text-xs text-muted-foreground">
                          {new Date(entry.createdAt).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{entry.entryType}</Badge>
                        </TableCell>
                        <TableCell className="text-sm">
                          {entry.reason}
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          {entry.entryType === "DISBURSEMENT" ? "+" : "-"}
                          {formatCurrencyMinor(Math.abs(entry.amountMinor))}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {formatCurrencyMinor(entry.balanceAfterMinor)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function LoanDetailsPage() {
  return (
    <AppShell title="Loan Details">
      {(session) => <LoanDetailsContent session={session} />}
    </AppShell>
  );
}
