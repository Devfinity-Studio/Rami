"use client";

import { useMemo, useState } from "react";
import {
  Banknote,
  Landmark,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc/client";
import type { LoanType } from "@/server/db/schema/finance";

function formatCurrencyMinor(minor: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

function parseMajorToMinor(value: string): number | null {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

export default function LoansPage() {
  return (
    <AppShell title="Loans & Advances">
      {(session) => <LoansContent session={session} />}
    </AppShell>
  );
}

function LoansContent({ session }: { session: AppSessionData }) {
  const loansPerm = session.permissions.loans;
  const canView = loansPerm?.canView ?? false;
  const canCreate = loansPerm?.canCreate ?? false;
  const canEdit = loansPerm?.canEdit ?? false;
  const isAllScope = loansPerm?.scope === "all";

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);

  // Issue loan state
  const [employeeId, setEmployeeId] = useState(session.user.id);
  const [loanType, setLoanType] = useState<LoanType>("LOAN");
  const [principalMajor, setPrincipalMajor] = useState("");
  const [emiMajor, setEmiMajor] = useState("");
  const [startPeriod, setStartPeriod] = useState(
    new Date().toISOString().slice(0, 7),
  );
  const [notes, setNotes] = useState("");

  // Schedule adjustment & manual repayment state
  const [adjustEmiMajor, setAdjustEmiMajor] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [repayMajor, setRepayMajor] = useState("");
  const [repayReason, setRepayReason] = useState("");

  const utils = trpc.useUtils();

  const loansQuery = trpc.loans.listLoans.useQuery(undefined, {
    enabled: canView,
  });
  const ledgerQuery = trpc.loans.getLoanLedger.useQuery(
    { loanId: selectedLoanId ?? "" },
    { enabled: canView && Boolean(selectedLoanId) },
  );
  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: canView && isAllScope && session.permissions.admin_rbac.canView,
  });

  const invalidateLoans = () => {
    void utils.loans.listLoans.invalidate();
    if (selectedLoanId) {
      void utils.loans.getLoanLedger.invalidate({ loanId: selectedLoanId });
    }
  };

  const createLoanMutation = trpc.loans.createLoan.useMutation({
    onSuccess: () => {
      toast.success("Loan issued");
      setCreateOpen(false);
      setPrincipalMajor("");
      setEmiMajor("");
      setNotes("");
      invalidateLoans();
    },
    onError: (err) => toast.error(err.message),
  });

  const adjustMutation = trpc.loans.adjustLoanSchedule.useMutation({
    onSuccess: () => {
      toast.success("Loan schedule updated");
      setAdjustEmiMajor("");
      setAdjustReason("");
      invalidateLoans();
    },
    onError: (err) => toast.error(err.message),
  });

  const repayMutation = trpc.loans.recordManualRepayment.useMutation({
    onSuccess: () => {
      toast.success("Manual repayment recorded");
      setRepayMajor("");
      setRepayReason("");
      invalidateLoans();
    },
    onError: (err) => toast.error(err.message),
  });

  const loans = useMemo(() => loansQuery.data ?? [], [loansQuery.data]);
  const kpis = useMemo(() => {
    const activeCount = loans.filter((l) => l.status === "ACTIVE").length;
    const totalPrincipal = loans.reduce((acc, l) => acc + l.principalMinor, 0);
    const totalRemaining = loans.reduce(
      (acc, l) => acc + l.remainingBalanceMinor,
      0,
    );
    return {
      activeCount,
      totalPrincipal,
      totalRemaining,
      totalRepaid: totalPrincipal - totalRemaining,
    };
  }, [loans]);

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            Access Restricted
          </CardTitle>
          <CardDescription>
            Your role does not have permission to view Employee Loans.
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
            Employee Loans & Advances
          </h2>
          <p className="text-sm text-muted-foreground">
            Track loan disbursements, scheduled EMIs, manual repayments, and
            running balances.
          </p>
        </div>
        {canCreate && isAllScope && (
          <Button
            className="min-h-[44px]"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="mr-2 h-4 w-4" />
            Issue Loan / Advance
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Loans</CardDescription>
            <CardTitle className="text-2xl">{kpis.activeCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Principal Issued</CardDescription>
            <CardTitle className="text-2xl">
              {formatCurrencyMinor(kpis.totalPrincipal)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Repaid</CardDescription>
            <CardTitle className="text-2xl">
              {formatCurrencyMinor(kpis.totalRepaid)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Outstanding Balance</CardDescription>
            <CardTitle className="text-2xl">
              {formatCurrencyMinor(kpis.totalRemaining)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {loansQuery.isLoading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading loans...
        </div>
      ) : loans.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Landmark className="h-5 w-5 text-muted-foreground" />
              No loans recorded
            </CardTitle>
            <CardDescription>
              Issued employee loans and salary advances will appear here.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Principal</TableHead>
                <TableHead>Scheduled EMI</TableHead>
                <TableHead>Remaining</TableHead>
                <TableHead>Start</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loans.map((loan) => (
                <TableRow key={loan.id}>
                  <TableCell className="font-medium">
                    {loan.employeeName}
                  </TableCell>
                  <TableCell>{loan.loanType}</TableCell>
                  <TableCell>
                    {formatCurrencyMinor(loan.principalMinor)}
                  </TableCell>
                  <TableCell>
                    {formatCurrencyMinor(loan.scheduledEmiMinor)}
                  </TableCell>
                  <TableCell className="font-semibold">
                    {formatCurrencyMinor(loan.remainingBalanceMinor)}
                  </TableCell>
                  <TableCell>{loan.startPeriod}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        loan.status === "ACTIVE"
                          ? "default"
                          : loan.status === "PAID_OFF"
                            ? "outline"
                            : "secondary"
                      }
                    >
                      {loan.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-[44px]"
                      onClick={() => setSelectedLoanId(loan.id)}
                    >
                      View Ledger
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Issue Loan Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Issue Loan / Salary Advance</DialogTitle>
            <DialogDescription>
              Create a new employee loan with scheduled monthly EMI deduction.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const principalMinor = parseMajorToMinor(principalMajor);
              const scheduledEmiMinor = parseMajorToMinor(emiMajor);
              if (!principalMinor || !scheduledEmiMinor) {
                toast.error("Please enter valid positive amounts.");
                return;
              }
              createLoanMutation.mutate({
                employeeId,
                loanType,
                principalMinor,
                scheduledEmiMinor,
                startPeriod,
                notes: notes || undefined,
              });
            }}
          >
            {employeesQuery.data && (
              <div className="space-y-1.5">
                <Label>Employee</Label>
                <Select value={employeeId} onValueChange={setEmployeeId}>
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
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Type</Label>
                <Select
                  value={loanType}
                  onValueChange={(v) => setLoanType(v as LoanType)}
                >
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOAN">Loan</SelectItem>
                    <SelectItem value="ADVANCE">Salary Advance</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="l-period">Start Period (YYYY-MM)</Label>
                <Input
                  id="l-period"
                  required
                  value={startPeriod}
                  onChange={(e) => setStartPeriod(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="l-principal">Principal *</Label>
                <Input
                  id="l-principal"
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={principalMajor}
                  onChange={(e) => setPrincipalMajor(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="l-emi">Monthly EMI *</Label>
                <Input
                  id="l-emi"
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={emiMajor}
                  onChange={(e) => setEmiMajor(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="l-notes">Notes</Label>
              <Textarea
                id="l-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={createLoanMutation.isPending}
              >
                Issue Loan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Loan Ledger Sheet */}
      <Sheet
        open={Boolean(selectedLoanId)}
        onOpenChange={(open) => !open && setSelectedLoanId(null)}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {ledgerQuery.isLoading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading ledger...
            </div>
          ) : ledgerQuery.data ? (
            <>
              <SheetHeader>
                <SheetTitle>
                  {ledgerQuery.data.loan.loanType} Ledger
                </SheetTitle>
                <SheetDescription>
                  Remaining:{" "}
                  {formatCurrencyMinor(
                    ledgerQuery.data.loan.remainingBalanceMinor,
                  )}{" "}
                  · EMI:{" "}
                  {formatCurrencyMinor(ledgerQuery.data.loan.scheduledEmiMinor)}{" "}
                  · Status: {ledgerQuery.data.loan.status}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-6 space-y-6">
                {canEdit &&
                  isAllScope &&
                  ledgerQuery.data.loan.status !== "PAID_OFF" && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <form
                        className="space-y-3 rounded-lg border p-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const nextEmi = adjustEmiMajor.trim()
                            ? parseMajorToMinor(adjustEmiMajor)
                            : undefined;
                          if (adjustEmiMajor.trim() && !nextEmi) {
                            toast.error("Invalid EMI amount.");
                            return;
                          }
                          adjustMutation.mutate({
                            loanId: ledgerQuery.data.loan.id,
                            status:
                              ledgerQuery.data.loan.status === "PAUSED"
                                ? "ACTIVE"
                                : "PAUSED",
                            scheduledEmiMinor: nextEmi ?? undefined,
                            reason: adjustReason.trim(),
                          });
                        }}
                      >
                        <h4 className="text-sm font-semibold">
                          Pause / Adjust EMI
                        </h4>
                        <Input
                          type="number"
                          min="0.01"
                          step="0.01"
                          placeholder="New EMI (optional)"
                          value={adjustEmiMajor}
                          onChange={(e) => setAdjustEmiMajor(e.target.value)}
                          className="min-h-[44px]"
                        />
                        <Input
                          required
                          minLength={3}
                          placeholder="Audit reason *"
                          value={adjustReason}
                          onChange={(e) => setAdjustReason(e.target.value)}
                          className="min-h-[44px]"
                        />
                        <Button
                          type="submit"
                          variant="outline"
                          className="min-h-[44px] w-full"
                          disabled={adjustMutation.isPending}
                        >
                          {ledgerQuery.data.loan.status === "PAUSED" ? (
                            <PlayCircle className="mr-2 h-4 w-4" />
                          ) : (
                            <PauseCircle className="mr-2 h-4 w-4" />
                          )}
                          {ledgerQuery.data.loan.status === "PAUSED"
                            ? "Resume & Save"
                            : "Pause & Save"}
                        </Button>
                      </form>

                      <form
                        className="space-y-3 rounded-lg border p-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const amountMinor = parseMajorToMinor(repayMajor);
                          if (!amountMinor) {
                            toast.error("Invalid repayment amount.");
                            return;
                          }
                          repayMutation.mutate({
                            loanId: ledgerQuery.data.loan.id,
                            amountMinor,
                            reason: repayReason.trim(),
                          });
                        }}
                      >
                        <h4 className="text-sm font-semibold">
                          Manual Repayment
                        </h4>
                        <Input
                          type="number"
                          required
                          min="0.01"
                          step="0.01"
                          placeholder="Amount *"
                          value={repayMajor}
                          onChange={(e) => setRepayMajor(e.target.value)}
                          className="min-h-[44px]"
                        />
                        <Input
                          required
                          minLength={3}
                          placeholder="Receipt / reason *"
                          value={repayReason}
                          onChange={(e) => setRepayReason(e.target.value)}
                          className="min-h-[44px]"
                        />
                        <Button
                          type="submit"
                          className="min-h-[44px] w-full"
                          disabled={repayMutation.isPending}
                        >
                          <Banknote className="mr-2 h-4 w-4" />
                          Record Repayment
                        </Button>
                      </form>
                    </div>
                  )}

                <div className="space-y-2">
                  <h4 className="text-sm font-semibold">Transaction Ledger</h4>
                  {ledgerQuery.data.entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between rounded-md border p-3 text-sm"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary">{entry.entryType}</Badge>
                          <span className="text-xs text-muted-foreground">
                            {new Date(entry.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {entry.reason}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="font-semibold">
                          {entry.amountMinor >= 0 ? "+" : ""}
                          {formatCurrencyMinor(entry.amountMinor)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Bal: {formatCurrencyMinor(entry.balanceAfterMinor)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
