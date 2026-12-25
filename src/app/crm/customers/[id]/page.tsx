"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Briefcase,
  Building2,
  CreditCard,
  FileText,
  History,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  ReceiptText,
  ShieldAlert,
  Trophy,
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
import type { BillPaymentMethod } from "@/server/db/schema/bills";
import type { CrmInteractionType } from "@/server/db/schema/crm";

function formatCurrencyMinor(minor: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

function parseMajorToMinor(value: string): number | null {
  if (!value.trim()) return 0;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

function CustomerProfileContent({ session }: { session: AppSessionData }) {
  const params = useParams<{ id: string }>();
  const customerId = params.id;

  const crmPerm = session.permissions.crm;
  const canView = crmPerm?.canView ?? false;
  const canCreate = crmPerm?.canCreate ?? false;
  const canEdit = crmPerm?.canEdit ?? false;
  const isAllScope = crmPerm?.scope === "all";

  // Deal form
  const [dealTitle, setDealTitle] = useState("");
  const [dealValueMajor, setDealValueMajor] = useState("");
  const [dealEmployeeId, setDealEmployeeId] = useState(session.user.id);

  // Interaction form
  const [interactionType, setInteractionType] =
    useState<CrmInteractionType>("NOTE");
  const [interactionSummary, setInteractionSummary] = useState("");
  const [visitLat, setVisitLat] = useState<number | null>(null);
  const [visitLng, setVisitLng] = useState<number | null>(null);

  // Record Bill Payment modal
  const [payTarget, setPayTarget] = useState<{
    id: string;
    billNumber: string;
    remainingMinor: number;
  } | null>(null);
  const [payAmountMajor, setPayAmountMajor] = useState("");
  const [paymentMethod, setPaymentMethod] =
    useState<BillPaymentMethod>("BANK_TRANSFER");
  const [referenceNumber, setReferenceNumber] = useState("");

  const utils = trpc.useUtils();

  const detailQuery = trpc.crm.getCustomerDetail.useQuery(
    { customerId },
    { enabled: canView && Boolean(customerId) },
  );

  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: canView && isAllScope && session.permissions.admin_rbac.canView,
  });

  const invalidate = () => {
    void utils.crm.getCustomerDetail.invalidate({ customerId });
    void utils.crm.listCustomers.invalidate();
    void utils.bills.listBills.invalidate();
  };

  const createDealMutation = trpc.crm.createDeal.useMutation({
    onSuccess: () => {
      toast.success("Deal added");
      setDealTitle("");
      setDealValueMajor("");
      invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const markWonMutation = trpc.crm.markDealWon.useMutation({
    onSuccess: () => {
      toast.success("Deal marked WON");
      invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const logInteractionMutation = trpc.crm.logInteraction.useMutation({
    onSuccess: () => {
      toast.success("Interaction logged");
      setInteractionSummary("");
      setVisitLat(null);
      setVisitLng(null);
      invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const recordPaymentMutation = trpc.bills.recordPayment.useMutation({
    onSuccess: (res) => {
      toast.success(
        `Recorded payment of ${formatCurrencyMinor(res.appliedMinor)}.`,
      );
      setPayTarget(null);
      setPayAmountMajor("");
      setReferenceNumber("");
      invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  function handleCaptureGps() {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setVisitLat(pos.coords.latitude);
        setVisitLng(pos.coords.longitude);
        toast.success("GPS coordinates attached.");
      },
      (err) => toast.error(err.message || "Unable to acquire GPS."),
      { enableHighAccuracy: true, timeout: 8000 },
    );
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
            You do not have permission to view customer profiles.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading customer profile...
      </div>
    );
  }

  if (detailQuery.error || !detailQuery.data) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="text-lg text-destructive">
            Customer Not Found
          </CardTitle>
          <CardDescription>
            {detailQuery.error?.message ?? "Unable to load customer profile."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="min-h-[44px]">
            <Link href="/crm/customers">Back to Customers</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const {
    customer,
    bills,
    payments,
    billingSummary,
    deals,
    interactions,
    documents,
  } = detailQuery.data;

  const initials = customer.fullName
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      {/* Header */}
      <div className="space-y-3">
        <Button
          type="button"
          variant="ghost"
          asChild
          className="-ml-2 h-9 px-2 text-muted-foreground"
        >
          <Link href="/crm/customers">
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Back to Customer Directory
          </Link>
        </Button>

        <Card className="border-indigo-100 bg-gradient-to-br from-white via-white to-indigo-50/40 shadow-sm">
          <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <Avatar className="h-14 w-14 shrink-0 border border-indigo-200">
                <AvatarFallback className="bg-gradient-to-br from-blue-600 to-indigo-600 text-base font-bold text-white">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="space-y-1">
                <h1 className="text-2xl font-bold tracking-tight">
                  {customer.fullName}
                </h1>
                {customer.companyName && (
                  <p className="flex items-center gap-1.5 text-sm font-medium text-indigo-700">
                    <Building2 className="h-4 w-4" />
                    {customer.companyName}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground">
                  {customer.email && (
                    <span className="flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5" />
                      {customer.email}
                    </span>
                  )}
                  {customer.phone && (
                    <span className="flex items-center gap-1">
                      <Phone className="h-3.5 w-3.5" />
                      {customer.phone}
                    </span>
                  )}
                  {(customer.companyAddress || customer.address) && (
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {customer.companyAddress ?? customer.address}
                      {customer.pincode ? ` - ${customer.pincode}` : ""}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {customer.gstNumber && (
                <Badge variant="outline">GST: {customer.gstNumber}</Badge>
              )}
              {customer.panNumber && (
                <Badge variant="outline">PAN: {customer.panNumber}</Badge>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Billing & Payments Due KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-blue-100 bg-gradient-to-br from-white to-blue-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-blue-700">
              <ReceiptText className="h-4 w-4 text-blue-600" />
              Total Billed
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-blue-950">
              {formatCurrencyMinor(billingSummary.totalBilledMinor)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {bills.length} bill(s) linked
          </CardContent>
        </Card>
        <Card className="border-emerald-100 bg-gradient-to-br from-white to-emerald-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-emerald-700">
              <Banknote className="h-4 w-4 text-emerald-600" />
              Payments Received
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-emerald-700">
              {formatCurrencyMinor(billingSummary.totalPaidMinor)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {payments.length} payment(s) logged
          </CardContent>
        </Card>
        <Card className="border-amber-100 bg-gradient-to-br from-white to-amber-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-amber-700">
              <CreditCard className="h-4 w-4 text-amber-600" />
              Payments Due
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-amber-700">
              {formatCurrencyMinor(billingSummary.totalDueMinor)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Outstanding balance
          </CardContent>
        </Card>
        <Card className="border-rose-100 bg-gradient-to-br from-white to-rose-50/70 shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 font-semibold text-rose-700">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Overdue Balance
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-rose-700">
              {formatCurrencyMinor(billingSummary.overdueMinor)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {billingSummary.overdueCount} overdue bill(s)
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="bills" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="bills" className="min-h-[40px] gap-1.5">
            <ReceiptText className="h-4 w-4" />
            Bills &amp; Payments Due ({bills.length})
          </TabsTrigger>
          <TabsTrigger value="deals" className="min-h-[40px] gap-1.5">
            <Briefcase className="h-4 w-4" />
            Deals ({deals.length})
          </TabsTrigger>
          <TabsTrigger value="history" className="min-h-[40px] gap-1.5">
            <History className="h-4 w-4" />
            History &amp; Notes ({interactions.length})
          </TabsTrigger>
          <TabsTrigger value="documents" className="min-h-[40px] gap-1.5">
            <FileText className="h-4 w-4" />
            Documents ({documents.length})
          </TabsTrigger>
        </TabsList>

        {/* Bills & Payments Due */}
        <TabsContent value="bills" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Customer Bills</CardTitle>
              <CardDescription>
                All invoices linked to this customer or company name.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Bill #</TableHead>
                      <TableHead>Issued</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Paid</TableHead>
                      <TableHead>Balance Due</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bills.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="h-24 text-center text-muted-foreground"
                        >
                          No bills linked to this customer yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      bills.map((bill) => (
                        <TableRow key={bill.id}>
                          <TableCell className="font-mono text-xs font-medium">
                            {bill.billNumber}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {new Date(bill.issuedAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell>
                            {formatCurrencyMinor(bill.amountMinor)}
                          </TableCell>
                          <TableCell className="text-emerald-600">
                            {formatCurrencyMinor(bill.paidAmountMinor)}
                          </TableCell>
                          <TableCell className="font-semibold">
                            {formatCurrencyMinor(bill.remainingMinor)}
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
                                    billNumber: bill.billNumber,
                                    remainingMinor: bill.remainingMinor,
                                  });
                                  setPayAmountMajor(
                                    (bill.remainingMinor / 100).toFixed(2),
                                  );
                                }}
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                Record Payment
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

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Payment History ({payments.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Notes</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={5}
                          className="h-20 text-center text-muted-foreground"
                        >
                          No payments recorded yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      payments.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="text-xs">
                            {new Date(p.receivedAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{p.paymentMethod}</Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {p.referenceNumber ?? "—"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {p.notes ?? "—"}
                          </TableCell>
                          <TableCell className="text-right font-semibold text-emerald-700">
                            {formatCurrencyMinor(p.amountMinor)}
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

        {/* Deals Tab */}
        <TabsContent value="deals" className="space-y-4">
          {canCreate && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Create New Deal</CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  className="grid gap-3 sm:grid-cols-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const dealValueMinor = parseMajorToMinor(dealValueMajor);
                    if (dealValueMinor === null) {
                      toast.error("Invalid deal value.");
                      return;
                    }
                    createDealMutation.mutate({
                      customerId: customer.id,
                      title: dealTitle.trim(),
                      dealValueMinor,
                      attributedEmployeeId: dealEmployeeId,
                    });
                  }}
                >
                  <Input
                    required
                    placeholder="Deal title *"
                    value={dealTitle}
                    onChange={(e) => setDealTitle(e.target.value)}
                    className="min-h-[44px] sm:col-span-2"
                  />
                  <Input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    placeholder="Value (INR) *"
                    value={dealValueMajor}
                    onChange={(e) => setDealValueMajor(e.target.value)}
                    className="min-h-[44px]"
                  />
                  {isAllScope && employeesQuery.data ? (
                    <Select
                      value={dealEmployeeId}
                      onValueChange={setDealEmployeeId}
                    >
                      <SelectTrigger className="min-h-[44px]">
                        <SelectValue placeholder="Attributed rep" />
                      </SelectTrigger>
                      <SelectContent>
                        {employeesQuery.data.map((emp) => (
                          <SelectItem key={emp.id} value={emp.id}>
                            {emp.fullName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : null}
                  <Button
                    type="submit"
                    className="min-h-[44px] gap-1.5"
                    disabled={createDealMutation.isPending}
                  >
                    <Plus className="h-4 w-4" />
                    Add Deal
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {deals.length === 0 ? (
              <Card className="md:col-span-2">
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  No deals recorded yet.
                </CardContent>
              </Card>
            ) : (
              deals.map((deal) => (
                <Card key={deal.id}>
                  <CardContent className="flex items-center justify-between gap-3 p-4">
                    <div>
                      <div className="font-semibold">{deal.title}</div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                        <span>{formatCurrencyMinor(deal.dealValueMinor)}</span>
                        <Badge
                          variant={
                            deal.status === "WON" ? "default" : "secondary"
                          }
                        >
                          {deal.status}
                        </Badge>
                      </div>
                    </div>
                    {canEdit && deal.status === "OPEN" && (
                      <Button
                        size="sm"
                        className="min-h-[40px] gap-1"
                        disabled={markWonMutation.isPending}
                        onClick={() =>
                          markWonMutation.mutate({ dealId: deal.id })
                        }
                      >
                        <Trophy className="h-3.5 w-3.5" />
                        Mark Won
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </TabsContent>

        {/* Activity History Tab */}
        <TabsContent value="history" className="space-y-4">
          {canCreate && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Log Interaction / Visit
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    logInteractionMutation.mutate({
                      customerId: customer.id,
                      type: interactionType,
                      summary: interactionSummary.trim(),
                      latitude: visitLat ?? undefined,
                      longitude: visitLng ?? undefined,
                    });
                  }}
                >
                  <div className="flex flex-wrap gap-2">
                    <Select
                      value={interactionType}
                      onValueChange={(v) =>
                        setInteractionType(v as CrmInteractionType)
                      }
                    >
                      <SelectTrigger className="min-h-[44px] w-40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NOTE">Note</SelectItem>
                        <SelectItem value="CALL">Call</SelectItem>
                        <SelectItem value="EMAIL">Email</SelectItem>
                        <SelectItem value="MEETING">Meeting</SelectItem>
                        <SelectItem value="VISIT">Field Visit</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleCaptureGps}
                      className="min-h-[44px] gap-1.5"
                    >
                      <MapPin className="h-4 w-4" />
                      {visitLat ? "GPS Attached" : "Attach GPS"}
                    </Button>
                  </div>
                  <Textarea
                    required
                    minLength={2}
                    placeholder="Summary of call, visit, or follow-up..."
                    value={interactionSummary}
                    onChange={(e) => setInteractionSummary(e.target.value)}
                  />
                  <Button
                    type="submit"
                    disabled={logInteractionMutation.isPending}
                    className="min-h-[44px]"
                  >
                    Log Activity
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <div className="space-y-3">
            {interactions.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  No activity history logged yet.
                </CardContent>
              </Card>
            ) : (
              interactions.map((item) => (
                <Card key={item.id}>
                  <CardContent className="p-4 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline">{item.type}</Badge>
                      <span className="text-xs text-muted-foreground">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-2">{item.summary}</p>
                    {item.latitude && item.longitude && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        GPS: {item.latitude.toFixed(5)},{" "}
                        {item.longitude.toFixed(5)}
                      </p>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </TabsContent>

        {/* Documents Tab */}
        <TabsContent value="documents">
          <Card>
            <CardContent className="p-4">
              {documents.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No documents attached to this customer.
                </p>
              ) : (
                <div className="space-y-2">
                  {documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between rounded-md border p-3 text-sm"
                    >
                      <span className="font-medium">{doc.fileName}</span>
                      <Badge variant="outline">{doc.mimeType}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Record Payment Dialog */}
      <Dialog
        open={Boolean(payTarget)}
        onOpenChange={(open) => !open && setPayTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Record Payment — {payTarget?.billNumber}
            </DialogTitle>
            <DialogDescription>
              {customer.fullName} · Remaining:{" "}
              {formatCurrencyMinor(payTarget?.remainingMinor ?? 0)}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!payTarget) return;
              const amountMinor = parseMajorToMinor(payAmountMajor);
              if (!amountMinor || amountMinor <= 0) {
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
              <Label>Payment Amount (INR)</Label>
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

export default function CustomerProfilePage() {
  return (
    <AppShell title="Customer Profile">
      {(session) => <CustomerProfileContent session={session} />}
    </AppShell>
  );
}
