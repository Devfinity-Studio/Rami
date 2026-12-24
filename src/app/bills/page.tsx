"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BellRing,
  CreditCard,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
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
import type {
  BillPaymentMethod,
  BillType,
  MaterialTransactionType,
} from "@/server/db/schema/bills";

function fmtMinor(minor: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

export default function BillsPage() {
  return (
    <AppShell title="Accounting & Bills">
      {(session) => <BillsContent session={session} />}
    </AppShell>
  );
}

function BillsContent({ session }: { session: AppSessionData }) {
  const crmPerm = session.permissions.crm;
  const canView = crmPerm?.canView ?? false;
  const canCreate = crmPerm?.canCreate ?? false;
  const canEdit = crmPerm?.canEdit ?? false;
  const canDelete = crmPerm?.canDelete ?? false;

  const [activeTab, setActiveTab] = useState("receivable");
  const [search, setSearch] = useState("");
  const [materialFilter, setMaterialFilter] = useState<
    "ALL" | MaterialTransactionType
  >("ALL");

  const [newBillOpen, setNewBillOpen] = useState(false);
  const [newBillType, setNewBillType] = useState<BillType>("RECEIVABLE");
  const [newMaterialOpen, setNewMaterialOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<{
    id: string;
    billType: BillType;
    billNumber: string;
    customerName: string;
    remainingMinor: number;
  } | null>(null);

  // New Bill form
  const [billNumber, setBillNumber] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [partyGstin, setPartyGstin] = useState("");
  const [amountMajor, setAmountMajor] = useState("");
  const [issuedAt, setIssuedAt] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [overdueLimitDays, setOverdueLimitDays] = useState("");

  // Payment form
  const [payAmountMajor, setPayAmountMajor] = useState("");
  const [paymentMethod, setPaymentMethod] =
    useState<BillPaymentMethod>("BANK_TRANSFER");
  const [referenceNumber, setReferenceNumber] = useState("");

  // Material Transaction form
  const [matType, setMatType] = useState<MaterialTransactionType>("BOUGHT");
  const [matName, setMatName] = useState("");
  const [matSku, setMatSku] = useState("");
  const [matUnit, setMatUnit] = useState("PCS");
  const [matQty, setMatQty] = useState("1");
  const [matUnitPriceMajor, setMatUnitPriceMajor] = useState("");
  const [matTaxMajor, setMatTaxMajor] = useState("0");
  const [matPartyName, setMatPartyName] = useState("");
  const [matBillId, setMatBillId] = useState<string>("NONE");

  const utils = trpc.useUtils();

  const billsQuery = trpc.bills.listBills.useQuery(
    { search: search.trim() || undefined },
    { enabled: canView },
  );
  const summaryQuery = trpc.bills.getAccountingSummary.useQuery(undefined, {
    enabled: canView,
  });
  const overdueQuery = trpc.bills.getOverdueAlerts.useQuery(undefined, {
    enabled: canView,
  });
  const paymentsQuery = trpc.bills.listPayments.useQuery(undefined, {
    enabled: canView,
  });
  const materialsQuery = trpc.bills.listMaterials.useQuery(
    {
      transactionType: materialFilter === "ALL" ? undefined : materialFilter,
      search: search.trim() || undefined,
    },
    { enabled: canView },
  );

  async function invalidateAccounting() {
    await Promise.all([
      utils.bills.listBills.invalidate(),
      utils.bills.getAccountingSummary.invalidate(),
      utils.bills.getOverdueAlerts.invalidate(),
      utils.bills.listPayments.invalidate(),
      utils.bills.listMaterials.invalidate(),
    ]);
  }

  const syncMutation = trpc.bills.syncLiveBills.useMutation({
    onSuccess: async (res) => {
      toast.success(
        `Synced ${res.syncedCount} bill(s) & materials from Livekeeping.`,
      );
      await invalidateAccounting();
    },
    onError: (err) => toast.error(err.message),
  });

  const createBillMutation = trpc.bills.createBill.useMutation({
    onSuccess: async () => {
      toast.success("Bill created.");
      setNewBillOpen(false);
      setBillNumber("");
      setCustomerName("");
      setPartyGstin("");
      setAmountMajor("");
      setOverdueLimitDays("");
      await invalidateAccounting();
    },
    onError: (err) => toast.error(err.message),
  });

  const recordPaymentMutation = trpc.bills.recordPayment.useMutation({
    onSuccess: async (res) => {
      toast.success(`Recorded payment of ${fmtMinor(res.appliedMinor)}.`);
      setPayTarget(null);
      setPayAmountMajor("");
      setReferenceNumber("");
      await invalidateAccounting();
    },
    onError: (err) => toast.error(err.message),
  });

  const createMaterialMutation =
    trpc.bills.createMaterialTransaction.useMutation({
      onSuccess: async () => {
        toast.success("Material transaction recorded.");
        setNewMaterialOpen(false);
        setMatName("");
        setMatSku("");
        setMatQty("1");
        setMatUnitPriceMajor("");
        setMatTaxMajor("0");
        setMatPartyName("");
        setMatBillId("NONE");
        await invalidateAccounting();
      },
      onError: (err) => toast.error(err.message),
    });

  const deleteMaterialMutation =
    trpc.bills.deleteMaterialTransaction.useMutation({
      onSuccess: async () => {
        toast.success("Material entry deleted.");
        await invalidateAccounting();
      },
      onError: (err) => toast.error(err.message),
    });

  const allBills = useMemo(() => billsQuery.data ?? [], [billsQuery.data]);
  const receivableBills = useMemo(
    () => allBills.filter((b) => b.billType === "RECEIVABLE"),
    [allBills],
  );
  const payableBills = useMemo(
    () => allBills.filter((b) => b.billType === "PAYABLE"),
    [allBills],
  );
  const overdueData = overdueQuery.data;
  const payments = useMemo(
    () => paymentsQuery.data ?? [],
    [paymentsQuery.data],
  );
  const materials = useMemo(
    () => materialsQuery.data ?? [],
    [materialsQuery.data],
  );
  const summary = summaryQuery.data;

  function handleSyncLivekeepingSample() {
    const now = Date.now();
    const day = 86_400_000;
    syncMutation.mutate({
      bills: [
        {
          externalBillId: "LK-CUST-901",
          billType: "RECEIVABLE",
          billNumber: "INV-LK-901",
          customerName: "Apex Infra Builders",
          partyGstin: "27AABCA1234D1Z5",
          amountMinor: 1450000,
          paidAmountMinor: 0,
          issuedAt: new Date(now - 38 * day),
          source: "LIVEKEEPING",
          notes: "Synced customer invoice from Livekeeping",
          materials: [
            {
              materialName: "TMT Steel Bars 12mm",
              skuOrHsn: "7214",
              unit: "KG",
              quantity: 150,
              unitPriceMinor: 7500,
              taxMinor: 202500,
            },
          ],
        },
        {
          externalBillId: "LK-CUST-902",
          billType: "RECEIVABLE",
          billNumber: "INV-LK-902",
          customerName: "Metro Logistics Hub",
          partyGstin: "29AABCM5678E1Z2",
          amountMinor: 820000,
          paidAmountMinor: 300000,
          issuedAt: new Date(now - 10 * day),
          source: "LIVEKEEPING",
          notes: "Synced customer invoice from Livekeeping",
          materials: [
            {
              materialName: "Portland Cement 50kg",
              skuOrHsn: "2523",
              unit: "BAG",
              quantity: 180,
              unitPriceMinor: 3800,
              taxMinor: 136000,
            },
          ],
        },
        {
          externalBillId: "LK-VEND-401",
          billType: "PAYABLE",
          billNumber: "PUR-LK-401",
          customerName: "Bharat Steel Traders",
          partyGstin: "27AAACB9988F1Z9",
          amountMinor: 960000,
          paidAmountMinor: 200000,
          issuedAt: new Date(now - 24 * day),
          source: "LIVEKEEPING",
          notes: "Synced vendor payable bill from Livekeeping",
          materials: [
            {
              materialName: "Raw Steel Coils",
              skuOrHsn: "7208",
              unit: "KG",
              quantity: 120,
              unitPriceMinor: 6800,
              taxMinor: 144000,
            },
          ],
        },
        {
          externalBillId: "LK-VEND-402",
          billType: "PAYABLE",
          billNumber: "PUR-LK-402",
          customerName: "Shree Cement Distributors",
          partyGstin: "27AAACS4422G1Z1",
          amountMinor: 540000,
          paidAmountMinor: 0,
          issuedAt: new Date(now - 34 * day),
          source: "LIVEKEEPING",
          notes: "Synced overdue vendor payable bill from Livekeeping",
          materials: [
            {
              materialName: "Bulk Clinker Cement",
              skuOrHsn: "2523",
              unit: "BAG",
              quantity: 140,
              unitPriceMinor: 3200,
              taxMinor: 92000,
            },
          ],
        },
      ],
    });
  }

  function openNewBillDialog(type: BillType) {
    setNewBillType(type);
    setNewBillOpen(true);
  }

  function openNewMaterialDialog(type: MaterialTransactionType) {
    setMatType(type);
    setNewMaterialOpen(true);
  }

  if (!canView) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-destructive">
            <ShieldAlert className="h-5 w-5" />
            Permission Denied
          </CardTitle>
          <CardDescription>
            You do not have permission to view accounting and bills.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  function renderBillsTable(
    rows: typeof allBills,
    billType: BillType,
    emptyText: string,
  ) {
    return (
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Bill #</TableHead>
                  <TableHead>
                    {billType === "PAYABLE" ? "Vendor" : "Customer"}
                  </TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Issued</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>
                    {billType === "PAYABLE" ? "Paid Out" : "Received"}
                  </TableHead>
                  <TableHead>Balance</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {billsQuery.isLoading ? (
                  <TableRow>
                    <TableCell colSpan={9} className="h-24 text-center">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
                    </TableCell>
                  </TableRow>
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="h-24 text-center text-muted-foreground"
                    >
                      {emptyText}
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((bill) => (
                    <TableRow key={bill.id}>
                      <TableCell className="font-mono text-xs font-medium">
                        {bill.billNumber}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{bill.customerName}</div>
                        {bill.partyGstin && (
                          <div className="text-xs text-muted-foreground">
                            GSTIN: {bill.partyGstin}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {bill.source}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(bill.issuedAt).toLocaleDateString()} (
                        {bill.daysSinceIssued}d)
                      </TableCell>
                      <TableCell>{fmtMinor(bill.amountMinor)}</TableCell>
                      <TableCell className="text-emerald-600">
                        {fmtMinor(bill.paidAmountMinor)}
                      </TableCell>
                      <TableCell className="font-semibold">
                        {fmtMinor(bill.remainingMinor)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            bill.computedStatus === "PAID"
                              ? "default"
                              : bill.isOverdue
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {bill.isOverdue
                            ? `OVERDUE (${bill.daysOverdue}d)`
                            : bill.computedStatus}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {canEdit && bill.remainingMinor > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-[36px] gap-1"
                            onClick={() => {
                              setPayTarget({
                                id: bill.id,
                                billType: bill.billType,
                                billNumber: bill.billNumber,
                                customerName: bill.customerName,
                                remainingMinor: bill.remainingMinor,
                              });
                              setPayAmountMajor(
                                (bill.remainingMinor / 100).toFixed(2),
                              );
                            }}
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            {billType === "PAYABLE"
                              ? "Pay Vendor"
                              : "Record Payment"}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[28px] font-semibold leading-tight tracking-tight">
            Accounting, Bills &amp; Materials
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage receivable &amp; payable bills, materials bought &amp; sold,
            payments, and Livekeeping sync.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCreate && (
            <>
              <Button
                variant="outline"
                onClick={handleSyncLivekeepingSample}
                disabled={syncMutation.isPending}
                className="min-h-[44px] gap-2"
              >
                {syncMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                Sync Livekeeping
              </Button>
              <Button
                variant="outline"
                onClick={() => openNewMaterialDialog("BOUGHT")}
                className="min-h-[44px] gap-2"
              >
                <Package className="h-4 w-4" />
                Log Material
              </Button>
              <Button
                onClick={() =>
                  openNewBillDialog(
                    activeTab === "payable" ? "PAYABLE" : "RECEIVABLE",
                  )
                }
                className="min-h-[44px] gap-2"
              >
                <Plus className="h-4 w-4" />
                {activeTab === "payable" ? "New Payable Bill" : "New Bill"}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Overdue Notification Banner */}
      {overdueData && overdueData.overdueCount > 0 && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-destructive">
              <BellRing className="h-5 w-5" />
              Overdue Payment Alert ({overdueData.overdueCount} bill
              {overdueData.overdueCount === 1 ? "" : "s"} past{" "}
              {overdueData.defaultLimitDays}-day limit)
            </CardTitle>
            <CardDescription>
              Total unpaid overdue balance:{" "}
              <span className="font-semibold text-destructive">
                {fmtMinor(overdueData.totalOverdueMinor)}
              </span>
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {/* Accounting KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-emerald-100 bg-gradient-to-br from-white to-emerald-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-emerald-700">
              <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
              Receivable Due (Customers)
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-emerald-700">
              {fmtMinor(summary?.receivableDueMinor ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Overdue: {fmtMinor(summary?.receivableOverdueMinor ?? 0)}
          </CardContent>
        </Card>
        <Card className="border-amber-100 bg-gradient-to-br from-white to-amber-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-amber-700">
              <ArrowUpRight className="h-4 w-4 text-amber-600" />
              Payable Due (Vendors)
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-amber-700">
              {fmtMinor(summary?.payableDueMinor ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Overdue: {fmtMinor(summary?.payableOverdueMinor ?? 0)}
          </CardContent>
        </Card>
        <Card className="border-blue-100 bg-gradient-to-br from-white to-blue-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-blue-700">
              <Banknote className="h-4 w-4 text-blue-600" />
              Net Position (AR − AP)
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-blue-950">
              {fmtMinor(summary?.netPositionMinor ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Received: {fmtMinor(summary?.receivablePaidMinor ?? 0)}
          </CardContent>
        </Card>
        <Card className="border-violet-100 bg-gradient-to-br from-white to-violet-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-violet-700">
              <Package className="h-4 w-4 text-violet-600" />
              Materials Margin (Sold − Bought)
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-violet-950">
              {fmtMinor(summary?.materialsNetMarginMinor ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Bought {fmtMinor(summary?.materialsBoughtMinor ?? 0)} · Sold{" "}
            {fmtMinor(summary?.materialsSoldMinor ?? 0)}
          </CardContent>
        </Card>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search bills, materials, party, or HSN/SKU..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-[44px] pl-9"
        />
      </div>

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="space-y-4"
      >
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="receivable" className="min-h-[40px]">
            Receivable Bills ({receivableBills.length})
          </TabsTrigger>
          <TabsTrigger value="payable" className="min-h-[40px]">
            Payable Bills ({payableBills.length})
          </TabsTrigger>
          <TabsTrigger value="materials" className="min-h-[40px]">
            Materials Bought &amp; Sold ({materials.length})
          </TabsTrigger>
          <TabsTrigger value="payments" className="min-h-[40px]">
            Payments Log ({payments.length})
          </TabsTrigger>
          <TabsTrigger value="overdue" className="min-h-[40px]">
            Overdue Alerts ({overdueData?.overdueCount ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="receivable">
          {renderBillsTable(
            receivableBills,
            "RECEIVABLE",
            "No customer receivable bills found. Create one or click Sync Livekeeping.",
          )}
        </TabsContent>

        <TabsContent value="payable">
          {renderBillsTable(
            payableBills,
            "PAYABLE",
            "No vendor payable bills found. Create one or click Sync Livekeeping.",
          )}
        </TabsContent>

        <TabsContent value="materials" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              {(["ALL", "BOUGHT", "SOLD"] as const).map((filterVal) => (
                <Button
                  key={filterVal}
                  type="button"
                  size="sm"
                  variant={materialFilter === filterVal ? "default" : "outline"}
                  onClick={() => setMaterialFilter(filterVal)}
                  className="min-h-[36px]"
                >
                  {filterVal === "ALL"
                    ? "All Materials"
                    : filterVal === "BOUGHT"
                      ? "Materials Bought"
                      : "Materials Sold"}
                </Button>
              ))}
            </div>
            {canCreate && (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openNewMaterialDialog("BOUGHT")}
                  className="min-h-[36px] gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Record Purchase
                </Button>
                <Button
                  size="sm"
                  onClick={() => openNewMaterialDialog("SOLD")}
                  className="min-h-[36px] gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Record Sale
                </Button>
              </div>
            )}
          </div>

          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>Material</TableHead>
                      <TableHead>Party</TableHead>
                      <TableHead>Qty</TableHead>
                      <TableHead>Unit Price</TableHead>
                      <TableHead>Tax / GST</TableHead>
                      <TableHead>Total</TableHead>
                      <TableHead>Linked Bill</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {materials.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={10}
                          className="h-24 text-center text-muted-foreground"
                        >
                          No material transactions recorded yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      materials.map((m) => (
                        <TableRow key={m.id}>
                          <TableCell>
                            <Badge
                              variant={
                                m.transactionType === "SOLD"
                                  ? "default"
                                  : "secondary"
                              }
                            >
                              {m.transactionType}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{m.materialName}</div>
                            {m.skuOrHsn && (
                              <div className="text-xs text-muted-foreground">
                                HSN/SKU: {m.skuOrHsn}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>{m.partyName}</TableCell>
                          <TableCell>
                            {m.quantity} {m.unit}
                          </TableCell>
                          <TableCell>{fmtMinor(m.unitPriceMinor)}</TableCell>
                          <TableCell>{fmtMinor(m.taxMinor)}</TableCell>
                          <TableCell className="font-semibold">
                            {fmtMinor(m.totalMinor)}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {m.billNumber ?? "—"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {new Date(m.transactedAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell className="text-right">
                            {canDelete && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  deleteMaterialMutation.mutate({ id: m.id })
                                }
                                disabled={deleteMaterialMutation.isPending}
                                className="h-8 px-2 text-destructive"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments">
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Direction</TableHead>
                      <TableHead>Bill #</TableHead>
                      <TableHead>Party</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Recorded By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={8}
                          className="h-24 text-center text-muted-foreground"
                        >
                          No payments logged yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      payments.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="text-xs">
                            {new Date(p.receivedAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                p.billType === "PAYABLE"
                                  ? "secondary"
                                  : "default"
                              }
                            >
                              {p.billType === "PAYABLE"
                                ? "Paid Out"
                                : "Received"}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {p.billNumber}
                          </TableCell>
                          <TableCell className="font-medium">
                            {p.customerName}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{p.paymentMethod}</Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {p.referenceNumber ?? "—"}
                          </TableCell>
                          <TableCell className="font-semibold">
                            {fmtMinor(p.amountMinor)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {p.recordedByName ?? "System"}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="overdue">
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>Bill #</TableHead>
                      <TableHead>Party</TableHead>
                      <TableHead>Issued</TableHead>
                      <TableHead>Days Elapsed</TableHead>
                      <TableHead>Limit</TableHead>
                      <TableHead>Overdue Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(overdueData?.items ?? []).length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="h-24 text-center text-muted-foreground"
                        >
                          No overdue bills right now.
                        </TableCell>
                      </TableRow>
                    ) : (
                      (overdueData?.items ?? []).map((b) => (
                        <TableRow key={b.id}>
                          <TableCell>
                            <Badge variant="outline">{b.billType}</Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {b.billNumber}
                          </TableCell>
                          <TableCell className="font-medium">
                            {b.customerName}
                          </TableCell>
                          <TableCell className="text-xs">
                            {new Date(b.issuedAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell className="text-destructive font-medium">
                            {b.daysSinceIssued} days
                          </TableCell>
                          <TableCell>{b.effectiveLimitDays} days</TableCell>
                          <TableCell className="font-semibold text-destructive">
                            <span className="inline-flex items-center gap-1">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              {fmtMinor(b.remainingMinor)}
                            </span>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create Bill Dialog */}
      <Dialog open={newBillOpen} onOpenChange={setNewBillOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              New {newBillType === "PAYABLE" ? "Payable" : "Receivable"} Bill
            </DialogTitle>
            <DialogDescription>
              Create a {newBillType.toLowerCase()} bill with overdue tracking.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const amountMinor = Math.round(Number(amountMajor) * 100);
              if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
                toast.error("Enter a valid positive amount.");
                return;
              }
              createBillMutation.mutate({
                billType: newBillType,
                billNumber: billNumber.trim(),
                customerName: customerName.trim(),
                partyGstin: partyGstin.trim() || null,
                amountMinor,
                issuedAt: new Date(issuedAt),
                overdueLimitDays: overdueLimitDays.trim()
                  ? Number(overdueLimitDays)
                  : undefined,
              });
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label>Bill Type</Label>
              <Select
                value={newBillType}
                onValueChange={(v) => setNewBillType(v as BillType)}
              >
                <SelectTrigger className="min-h-[44px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="RECEIVABLE">
                    Receivable (Customer Bill)
                  </SelectItem>
                  <SelectItem value="PAYABLE">
                    Payable (Vendor / Supplier Bill)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Bill Number</Label>
                <Input
                  required
                  value={billNumber}
                  onChange={(e) => setBillNumber(e.target.value)}
                  placeholder="INV-2026-001"
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-2">
                <Label>
                  {newBillType === "PAYABLE" ? "Vendor Name" : "Customer Name"}
                </Label>
                <Input
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={
                    newBillType === "PAYABLE"
                      ? "Bharat Steel Traders"
                      : "Acme Corp"
                  }
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Amount</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amountMajor}
                  onChange={(e) => setAmountMajor(e.target.value)}
                  placeholder="1500.00"
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-2">
                <Label>Party GSTIN (Optional)</Label>
                <Input
                  value={partyGstin}
                  onChange={(e) => setPartyGstin(e.target.value)}
                  placeholder="27AABCA1234D1Z5"
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Issued Date</Label>
                <Input
                  type="date"
                  required
                  value={issuedAt}
                  onChange={(e) => setIssuedAt(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-2">
                <Label>Overdue Limit (days, optional)</Label>
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={overdueLimitDays}
                  onChange={(e) => setOverdueLimitDays(e.target.value)}
                  placeholder="Default 30"
                  className="min-h-[44px]"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setNewBillOpen(false)}
                className="min-h-[44px]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createBillMutation.isPending}
                className="min-h-[44px]"
              >
                {createBillMutation.isPending ? "Creating..." : "Create Bill"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Material Transaction Dialog */}
      <Dialog open={newMaterialOpen} onOpenChange={setNewMaterialOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Material Bought / Sold</DialogTitle>
            <DialogDescription>
              Log a material purchase or sale entry in the accounting ledger.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const quantity = Number(matQty);
              const unitPriceMinor = Math.round(Number(matUnitPriceMajor) * 100);
              const taxMinor = Math.round(Number(matTaxMajor || "0") * 100);
              if (
                !Number.isFinite(quantity) ||
                quantity <= 0 ||
                !Number.isFinite(unitPriceMinor) ||
                unitPriceMinor < 0
              ) {
                toast.error("Enter valid quantity and unit price.");
                return;
              }
              createMaterialMutation.mutate({
                transactionType: matType,
                materialName: matName.trim(),
                skuOrHsn: matSku.trim() || null,
                unit: matUnit.trim() || "PCS",
                quantity,
                unitPriceMinor,
                taxMinor,
                partyName: matPartyName.trim(),
                billId: matBillId === "NONE" ? null : matBillId,
              });
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Transaction Type</Label>
                <Select
                  value={matType}
                  onValueChange={(v) =>
                    setMatType(v as MaterialTransactionType)
                  }
                >
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BOUGHT">Material Bought</SelectItem>
                    <SelectItem value="SOLD">Material Sold</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Material Name</Label>
                <Input
                  required
                  value={matName}
                  onChange={(e) => setMatName(e.target.value)}
                  placeholder="TMT Steel Bars"
                  className="min-h-[44px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label>SKU / HSN</Label>
                <Input
                  value={matSku}
                  onChange={(e) => setMatSku(e.target.value)}
                  placeholder="7214"
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-2">
                <Label>Quantity</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={matQty}
                  onChange={(e) => setMatQty(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-2">
                <Label>Unit</Label>
                <Input
                  required
                  value={matUnit}
                  onChange={(e) => setMatUnit(e.target.value)}
                  placeholder="KG / PCS / BAG"
                  className="min-h-[44px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Unit Price</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={matUnitPriceMajor}
                  onChange={(e) => setMatUnitPriceMajor(e.target.value)}
                  placeholder="75.00"
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-2">
                <Label>Tax / GST</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={matTaxMajor}
                  onChange={(e) => setMatTaxMajor(e.target.value)}
                  placeholder="0.00"
                  className="min-h-[44px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>
                  {matType === "BOUGHT" ? "Supplier / Vendor" : "Customer"}
                </Label>
                <Input
                  required
                  value={matPartyName}
                  onChange={(e) => setMatPartyName(e.target.value)}
                  placeholder="Party Name"
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-2">
                <Label>Link to Bill (Optional)</Label>
                <Select value={matBillId} onValueChange={setMatBillId}>
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue placeholder="None" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">No linked bill</SelectItem>
                    {allBills.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.billNumber} ({b.customerName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setNewMaterialOpen(false)}
                className="min-h-[44px]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createMaterialMutation.isPending}
                className="min-h-[44px]"
              >
                {createMaterialMutation.isPending
                  ? "Saving..."
                  : "Save Material"}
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {payTarget?.billType === "PAYABLE"
                ? "Pay Vendor Bill"
                : "Record Payment"}{" "}
              — {payTarget?.billNumber}
            </DialogTitle>
            <DialogDescription>
              {payTarget?.customerName} · Remaining:{" "}
              {fmtMinor(payTarget?.remainingMinor ?? 0)}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!payTarget) return;
              const amountMinor = Math.round(Number(payAmountMajor) * 100);
              if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
                toast.error("Enter a valid positive payment amount.");
                return;
              }
              recordPaymentMutation.mutate({
                billId: payTarget.id,
                amountMinor,
                paymentMethod,
                referenceNumber: referenceNumber.trim() || undefined,
              });
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label>Payment Amount</Label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payAmountMajor}
                onChange={(e) => setPayAmountMajor(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-2">
              <Label>Method</Label>
              <Select
                value={paymentMethod}
                onValueChange={(v) => setPaymentMethod(v as BillPaymentMethod)}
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
            <div className="space-y-2">
              <Label>Reference # (Optional)</Label>
              <Input
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="UTR / Cheque / Txn ID"
                className="min-h-[44px]"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPayTarget(null)}
                className="min-h-[44px]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={recordPaymentMutation.isPending}
                className="min-h-[44px]"
              >
                {recordPaymentMutation.isPending
                  ? "Saving..."
                  : "Confirm Payment"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
