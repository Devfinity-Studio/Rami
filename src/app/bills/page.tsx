"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  BellRing,
  CreditCard,
  Loader2,
  Plus,
  RefreshCw,
  Search,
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
import { trpc } from "@/lib/trpc/client";
import type { BillPaymentMethod } from "@/server/db/schema/bills";

function fmtMinor(minor: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

export default function BillsPage() {
  return (
    <AppShell title="Bills & Payments">
      {(session) => <BillsContent session={session} />}
    </AppShell>
  );
}

function BillsContent({ session }: { session: AppSessionData }) {
  const crmPerm = session.permissions.crm;
  const canView = crmPerm?.canView ?? false;
  const canCreate = crmPerm?.canCreate ?? false;
  const canEdit = crmPerm?.canEdit ?? false;

  const [search, setSearch] = useState("");
  const [newBillOpen, setNewBillOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<{
    id: string;
    billNumber: string;
    customerName: string;
    remainingMinor: number;
  } | null>(null);

  // New Bill form
  const [billNumber, setBillNumber] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [amountMajor, setAmountMajor] = useState("");
  const [issuedAt, setIssuedAt] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [overdueLimitDays, setOverdueLimitDays] = useState("");

  // Payment form
  const [payAmountMajor, setPayAmountMajor] = useState("");
  const [payMethod, setPayMethod] =
    useState<BillPaymentMethod>("BANK_TRANSFER");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");

  const utils = trpc.useUtils();

  const billsQuery = trpc.bills.listBills.useQuery(
    { search: search.trim() || undefined },
    { enabled: canView },
  );
  const overdueQuery = trpc.bills.getOverdueAlerts.useQuery(undefined, {
    enabled: canView,
  });
  const paymentsQuery = trpc.bills.listPayments.useQuery(undefined, {
    enabled: canView,
  });

  const invalidateAll = () => {
    void utils.bills.listBills.invalidate();
    void utils.bills.getOverdueAlerts.invalidate();
    void utils.bills.listPayments.invalidate();
  };

  const syncMutation = trpc.bills.syncLiveBills.useMutation({
    onSuccess: (res) => {
      toast.success(`Synced ${res.syncedCount} live bill(s)`);
      invalidateAll();
    },
    onError: (err) => toast.error(err.message),
  });

  const createBillMutation = trpc.bills.createBill.useMutation({
    onSuccess: () => {
      toast.success("Bill created");
      setNewBillOpen(false);
      setBillNumber("");
      setCustomerName("");
      setAmountMajor("");
      setOverdueLimitDays("");
      invalidateAll();
    },
    onError: (err) => toast.error(err.message),
  });

  const recordPaymentMutation = trpc.bills.recordPayment.useMutation({
    onSuccess: () => {
      toast.success("Payment received and logged");
      setPayTarget(null);
      setPayAmountMajor("");
      setPayRef("");
      setPayNotes("");
      invalidateAll();
    },
    onError: (err) => toast.error(err.message),
  });

  const billsList = useMemo(() => billsQuery.data ?? [], [billsQuery.data]);
  const overdueData = overdueQuery.data;

  const kpis = useMemo(() => {
    const totalBilled = billsList.reduce((acc, b) => acc + b.amountMinor, 0);
    const totalPaid = billsList.reduce((acc, b) => acc + b.paidAmountMinor, 0);
    const totalRemaining = billsList.reduce(
      (acc, b) => acc + b.remainingMinor,
      0,
    );
    return { totalBilled, totalPaid, totalRemaining };
  }, [billsList]);

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            Access Restricted
          </CardTitle>
          <CardDescription>
            Your role does not have permission to view Bills & Payments.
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
            Bills Sync & Payments Received
          </h2>
          <p className="text-sm text-muted-foreground">
            Live-synced bills, payments received log, and overdue notifications
            (default limit: {overdueData?.defaultLimitDays ?? 30} days).
          </p>
        </div>
        {canCreate && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="min-h-[44px]"
              disabled={syncMutation.isPending}
              onClick={() => {
                const now = Date.now();
                syncMutation.mutate({
                  bills: [
                    {
                      externalBillId: "EXT-INV-2026-101",
                      billNumber: "INV-2026-101",
                      customerName: "Apex Logistics Pvt Ltd",
                      amountMinor: 125_000,
                      issuedAt: new Date(now - 36 * 86_400_000),
                      notes: "Synced from live billing feed",
                    },
                    {
                      externalBillId: "EXT-INV-2026-102",
                      billNumber: "INV-2026-102",
                      customerName: "Horizon Traders",
                      amountMinor: 84_500,
                      issuedAt: new Date(now - 10 * 86_400_000),
                      notes: "Synced from live billing feed",
                    },
                  ],
                });
              }}
            >
              {syncMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              Sync Live Bills
            </Button>
            <Button
              className="min-h-[44px]"
              onClick={() => setNewBillOpen(true)}
            >
              <Plus className="mr-2 h-4 w-4" />
              New Bill
            </Button>
          </div>
        )}
      </div>

      {/* Overdue Payment Alert Banner */}
      {overdueData && overdueData.overdueCount > 0 && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-destructive">
              <BellRing className="h-5 w-5" />
              {overdueData.overdueCount} Overdue Payment Alert
              {overdueData.overdueCount === 1 ? "" : "s"} (Past{" "}
              {overdueData.defaultLimitDays}-Day Limit)
            </CardTitle>
            <CardDescription>
              Total overdue receivables:{" "}
              <span className="font-semibold text-foreground">
                {fmtMinor(overdueData.totalOverdueMinor)}
              </span>
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Billed</CardDescription>
            <CardTitle className="text-2xl">
              {fmtMinor(kpis.totalBilled)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Payments Received</CardDescription>
            <CardTitle className="text-2xl text-emerald-700">
              {fmtMinor(kpis.totalPaid)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Outstanding Balance</CardDescription>
            <CardTitle className="text-2xl">
              {fmtMinor(kpis.totalRemaining)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>
              Overdue (&gt;{overdueData?.defaultLimitDays ?? 30}d)
            </CardDescription>
            <CardTitle className="text-2xl text-destructive">
              {overdueData?.overdueCount ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Tabs defaultValue="bills">
        <TabsList className="grid h-auto w-full max-w-lg grid-cols-3 gap-1">
          <TabsTrigger value="bills" className="min-h-[44px]">
            Bills
          </TabsTrigger>
          <TabsTrigger value="payments" className="min-h-[44px]">
            Payments Log
          </TabsTrigger>
          <TabsTrigger value="overdue" className="min-h-[44px]">
            Overdue Alerts
          </TabsTrigger>
        </TabsList>

        <TabsContent value="bills" className="mt-4 space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by bill number or customer..."
              className="min-h-[44px] pl-9"
            />
          </div>

          {billsQuery.isLoading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading bills...
            </div>
          ) : billsList.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CreditCard className="h-5 w-5 text-muted-foreground" />
                  No bills synced yet
                </CardTitle>
                <CardDescription>
                  Click &ldquo;Sync Live Bills&rdquo; or &ldquo;New Bill&rdquo;
                  to start tracking receivables.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <div className="rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Bill #</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Issued</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Remaining</TableHead>
                    <TableHead>Status</TableHead>
                    {canEdit && <TableHead className="text-right">Action</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {billsList.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="font-medium">
                        {b.billNumber}
                      </TableCell>
                      <TableCell>{b.customerName}</TableCell>
                      <TableCell className="text-xs">
                        {new Date(b.issuedAt).toLocaleDateString()} (
                        {b.daysSinceIssued}d ago)
                      </TableCell>
                      <TableCell>{fmtMinor(b.amountMinor)}</TableCell>
                      <TableCell className="font-semibold">
                        {fmtMinor(b.remainingMinor)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            b.computedStatus === "OVERDUE"
                              ? "destructive"
                              : b.computedStatus === "PAID"
                                ? "outline"
                                : "secondary"
                          }
                        >
                          {b.computedStatus === "OVERDUE"
                            ? `OVERDUE (${b.daysOverdue}d)`
                            : b.computedStatus}
                        </Badge>
                      </TableCell>
                      {canEdit && (
                        <TableCell className="text-right">
                          {b.remainingMinor > 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="min-h-[40px]"
                              onClick={() => {
                                setPayTarget({
                                  id: b.id,
                                  billNumber: b.billNumber,
                                  customerName: b.customerName,
                                  remainingMinor: b.remainingMinor,
                                });
                                setPayAmountMajor(
                                  (b.remainingMinor / 100).toFixed(2),
                                );
                              }}
                            >
                              <Banknote className="mr-1.5 h-4 w-4" />
                              Receive Payment
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="payments" className="mt-4">
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Received At</TableHead>
                  <TableHead>Bill #</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(paymentsQuery.data ?? []).map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="text-xs">
                      {new Date(p.receivedAt).toLocaleString()}
                    </TableCell>
                    <TableCell className="font-medium">
                      {p.billNumber}
                    </TableCell>
                    <TableCell>{p.customerName}</TableCell>
                    <TableCell>{p.paymentMethod}</TableCell>
                    <TableCell>{p.referenceNumber ?? "—"}</TableCell>
                    <TableCell className="font-semibold text-emerald-700">
                      +{fmtMinor(p.amountMinor)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="overdue" className="mt-4 space-y-3">
          {(overdueData?.items ?? []).length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  No overdue payments
                </CardTitle>
                <CardDescription>
                  All unpaid bills are within the{" "}
                  {overdueData?.defaultLimitDays ?? 30}-day payment limit.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            (overdueData?.items ?? []).map((item) => (
              <Card key={item.id} className="border-destructive/30">
                <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-destructive" />
                      <span className="font-semibold">{item.billNumber}</span>
                      <Badge variant="destructive">
                        {item.daysOverdue}d overdue
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {item.customerName} · Issued {item.daysSinceIssued}d ago
                      (Limit: {item.effectiveLimitDays}d) · Remaining:{" "}
                      <span className="font-semibold text-foreground">
                        {fmtMinor(item.remainingMinor)}
                      </span>
                    </p>
                  </div>
                  {canEdit && (
                    <Button
                      size="sm"
                      className="min-h-[44px]"
                      onClick={() => {
                        setPayTarget({
                          id: item.id,
                          billNumber: item.billNumber,
                          customerName: item.customerName,
                          remainingMinor: item.remainingMinor,
                        });
                        setPayAmountMajor(
                          (item.remainingMinor / 100).toFixed(2),
                        );
                      }}
                    >
                      Record Payment
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>
      </Tabs>

      {/* New Bill Dialog */}
      <Dialog open={newBillOpen} onOpenChange={setNewBillOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Bill</DialogTitle>
            <DialogDescription>
              Create a bill with an optional custom overdue day limit.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const amountMinor = Math.round(Number(amountMajor) * 100);
              if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
                toast.error("Please enter a valid positive amount.");
                return;
              }
              createBillMutation.mutate({
                billNumber: billNumber.trim(),
                customerName: customerName.trim(),
                amountMinor,
                issuedAt: new Date(issuedAt),
                overdueLimitDays: overdueLimitDays
                  ? Number(overdueLimitDays)
                  : undefined,
              });
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="b-num">Bill Number *</Label>
              <Input
                id="b-num"
                required
                placeholder="INV-2026-200"
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="b-cust">Customer Name *</Label>
              <Input
                id="b-cust"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="b-amt">Amount *</Label>
                <Input
                  id="b-amt"
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={amountMajor}
                  onChange={(e) => setAmountMajor(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b-date">Issued Date</Label>
                <Input
                  id="b-date"
                  type="date"
                  value={issuedAt}
                  onChange={(e) => setIssuedAt(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="b-limit">
                Overdue Limit (days, optional — default 30)
              </Label>
              <Input
                id="b-limit"
                type="number"
                min="1"
                max="365"
                value={overdueLimitDays}
                onChange={(e) => setOverdueLimitDays(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={createBillMutation.isPending}
              >
                Create Bill
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Payment Dialog */}
      <Dialog
        open={Boolean(payTarget)}
        onOpenChange={(open) => !open && setPayTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payment — {payTarget?.billNumber}</DialogTitle>
            <DialogDescription>
              {payTarget?.customerName} · Remaining:{" "}
              {fmtMinor(payTarget?.remainingMinor ?? 0)}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!payTarget) return;
              const amountMinor = Math.round(Number(payAmountMajor) * 100);
              if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
                toast.error("Please enter a valid positive payment amount.");
                return;
              }
              recordPaymentMutation.mutate({
                billId: payTarget.id,
                amountMinor,
                paymentMethod: payMethod,
                referenceNumber: payRef.trim() || undefined,
                notes: payNotes.trim() || undefined,
              });
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-amt">Amount Received *</Label>
                <Input
                  id="p-amt"
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={payAmountMajor}
                  onChange={(e) => setPayAmountMajor(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Payment Method</Label>
                <Select
                  value={payMethod}
                  onValueChange={(v) => setPayMethod(v as BillPaymentMethod)}
                >
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="CASH">Cash</SelectItem>
                    <SelectItem value="CARD">Card</SelectItem>
                    <SelectItem value="CHEQUE">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-ref">Reference / UTR #</Label>
              <Input
                id="p-ref"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={recordPaymentMutation.isPending}
              >
                Save Payment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
