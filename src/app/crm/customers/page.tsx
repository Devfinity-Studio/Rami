"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  FileText,
  Loader2,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc/client";
import type { CrmInteractionType } from "@/server/db/schema/crm";

function formatCurrencyMinor(minor: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

function parseMajorToMinor(value: string): number | null {
  if (!value.trim()) return 0;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

const createCustomerSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().max(80).optional().or(z.literal("")),
  email: z
    .string()
    .trim()
    .email("Invalid email address")
    .optional()
    .or(z.literal("")),
  phone: z
    .string()
    .trim()
    .regex(/^[+\d\s()-]{7,20}$/, "Invalid phone number")
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(500).optional().or(z.literal("")),
  companyName: z.string().trim().max(160).optional().or(z.literal("")),
  companyEmail: z
    .string()
    .trim()
    .email("Invalid company email address")
    .optional()
    .or(z.literal("")),
  companyAddress: z.string().trim().max(500).optional().or(z.literal("")),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Pincode must be 6 digits")
    .optional()
    .or(z.literal("")),
  gstNumber: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine(
      (v) =>
        v === "" ||
        /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(v),
      "GSTIN must be 15 characters (e.g. 22AAAAA0000A1Z5)",
    )
    .optional()
    .or(z.literal("")),
  panNumber: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine(
      (v) => v === "" || /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(v),
      "PAN must be 10 characters (e.g. ABCDE1234F)",
    )
    .optional()
    .or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});

export default function CustomerDirectoryPage() {
  return (
    <AppShell title="Customer Directory">
      {(session) => <CustomerDirectoryContent session={session} />}
    </AppShell>
  );
}

function CustomerDirectoryContent({ session }: { session: AppSessionData }) {
  const crmPerm = session.permissions.crm;
  const canView = crmPerm?.canView ?? false;
  const canCreate = crmPerm?.canCreate ?? false;
  const canEdit = crmPerm?.canEdit ?? false;
  const isAllScope = crmPerm?.scope === "all";

  const [search, setSearch] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null,
  );
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);

  // Add Customer form state
  const [cFirstName, setCFirstName] = useState("");
  const [cLastName, setCLastName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cAddress, setCAddress] = useState("");
  const [cCompanyName, setCCompanyName] = useState("");
  const [cCompanyEmail, setCCompanyEmail] = useState("");
  const [cCompanyAddress, setCCompanyAddress] = useState("");
  const [cPincode, setCPincode] = useState("");
  const [cGstNumber, setCGstNumber] = useState("");
  const [cPanNumber, setCPanNumber] = useState("");
  const [cNotes, setCNotes] = useState("");
  const [cErrors, setCErrors] = useState<Record<string, string>>({});

  // Interaction / GPS Visit state
  const [interactionType, setInteractionType] =
    useState<CrmInteractionType>("VISIT");
  const [interactionSummary, setInteractionSummary] = useState("");
  const [gpsCoords, setGpsCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
  } | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);

  // New Deal state
  const [dealTitle, setDealTitle] = useState("");
  const [dealValueMajor, setDealValueMajor] = useState("0");
  const [dealAttributedTo, setDealAttributedTo] = useState(session.user.id);
  const [dealNotes, setDealNotes] = useState("");

  // Attach Document state
  const [docFileName, setDocFileName] = useState("");
  const [docCategory, setDocCategory] = useState("CONTRACT");
  const [docStorageKey, setDocStorageKey] = useState("");
  const [docNotes, setDocNotes] = useState("");

  const utils = trpc.useUtils();

  const customersQuery = trpc.crm.listCustomers.useQuery(
    { search: search.trim() || undefined },
    { enabled: canView },
  );

  const detailQuery = trpc.crm.getCustomerDetail.useQuery(
    { customerId: selectedCustomerId ?? "" },
    { enabled: canView && Boolean(selectedCustomerId) },
  );

  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: canView && isAllScope && session.permissions.admin_rbac.canView,
  });

  const createCustomerMutation = trpc.crm.createCustomer.useMutation({
    onSuccess: () => {
      toast.success("Customer added");
      setAddCustomerOpen(false);
      setCFirstName("");
      setCLastName("");
      setCEmail("");
      setCPhone("");
      setCAddress("");
      setCCompanyName("");
      setCCompanyEmail("");
      setCCompanyAddress("");
      setCPincode("");
      setCGstNumber("");
      setCPanNumber("");
      setCNotes("");
      setCErrors({});
      void utils.crm.listCustomers.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const logInteractionMutation = trpc.crm.logInteraction.useMutation({
    onSuccess: () => {
      toast.success("Interaction logged");
      setInteractionSummary("");
      setGpsCoords(null);
      if (selectedCustomerId) {
        void utils.crm.getCustomerDetail.invalidate({
          customerId: selectedCustomerId,
        });
      }
    },
    onError: (err) => toast.error(err.message),
  });

  const createDealMutation = trpc.crm.createDeal.useMutation({
    onSuccess: () => {
      toast.success("Deal created");
      setDealTitle("");
      setDealValueMajor("0");
      setDealNotes("");
      if (selectedCustomerId) {
        void utils.crm.getCustomerDetail.invalidate({
          customerId: selectedCustomerId,
        });
      }
    },
    onError: (err) => toast.error(err.message),
  });

  const markDealWonMutation = trpc.crm.markDealWon.useMutation({
    onSuccess: () => {
      toast.success("Deal marked Won");
      if (selectedCustomerId) {
        void utils.crm.getCustomerDetail.invalidate({
          customerId: selectedCustomerId,
        });
      }
    },
    onError: (err) => toast.error(err.message),
  });

  const attachDocMutation = trpc.crm.attachCustomerDocument.useMutation({
    onSuccess: () => {
      toast.success("Customer document attached");
      setDocFileName("");
      setDocStorageKey("");
      setDocNotes("");
      if (selectedCustomerId) {
        void utils.crm.getCustomerDetail.invalidate({
          customerId: selectedCustomerId,
        });
      }
    },
    onError: (err) => toast.error(err.message),
  });

  const customers = useMemo(
    () => customersQuery.data ?? [],
    [customersQuery.data],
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
            Your role does not have permission to view the Customer Directory.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const handleCaptureGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error(
        "Unable to capture GPS coordinates. You can still save the interaction without location.",
      );
      return;
    }

    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Number.isFinite(pos.coords.accuracy)
            ? pos.coords.accuracy
            : undefined,
        });
        setInteractionType("VISIT");
        setCapturingGps(false);
        toast.success("GPS coordinates captured");
      },
      () => {
        setCapturingGps(false);
        toast.error(
          "Unable to capture GPS coordinates. You can still save the interaction without location.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Customer Directory
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage converted customers, visit history, deals with Won
            attribution, and linked documents.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="min-h-[44px]">
            <Link href="/crm/leads">Leads Pipeline</Link>
          </Button>
          {canCreate && (
            <Button
              className="min-h-[44px]"
              onClick={() => setAddCustomerOpen(true)}
            >
              <Plus className="mr-2 h-4 w-4" />
              Add Customer
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customers by name, company, email, or phone..."
              className="min-h-[44px] pl-9"
            />
          </div>
        </CardContent>
      </Card>

      {customersQuery.isLoading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading customers...
        </div>
      ) : customers.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-5 w-5 text-muted-foreground" />
              No customers yet
            </CardTitle>
            <CardDescription>
              Convert a qualified lead to create your first customer record.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <div className="hidden rounded-lg border bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customers.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.fullName}</TableCell>
                    <TableCell>{c.companyName ?? "—"}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {c.phone ?? c.email ?? "—"}
                    </TableCell>
                    <TableCell>{c.assignedToName ?? "Unassigned"}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        className="min-h-[44px]"
                        onClick={() => setSelectedCustomerId(c.id)}
                      >
                        Open Profile
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="grid gap-3 md:hidden">
            {customers.map((c) => (
              <Card key={c.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{c.fullName}</CardTitle>
                  <CardDescription>
                    {c.companyName ?? "Individual"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="text-muted-foreground">
                    {c.phone ?? c.email ?? "No contact info"}
                  </div>
                  <Button
                    variant="outline"
                    className="min-h-[44px] w-full"
                    onClick={() => setSelectedCustomerId(c.id)}
                  >
                    Open Profile
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      <Sheet
        open={Boolean(selectedCustomerId)}
        onOpenChange={(open) => !open && setSelectedCustomerId(null)}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {detailQuery.isLoading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading customer details...
            </div>
          ) : detailQuery.data ? (
            <>
              <SheetHeader>
                <SheetTitle>{detailQuery.data.customer.fullName}</SheetTitle>
                <SheetDescription>
                  {detailQuery.data.customer.companyName ?? "Customer Profile"}
                </SheetDescription>
              </SheetHeader>

              <Tabs defaultValue="profile" className="mt-6">
                <TabsList className="grid h-auto w-full grid-cols-4 gap-1">
                  <TabsTrigger value="profile" className="min-h-[44px]">
                    Profile
                  </TabsTrigger>
                  <TabsTrigger value="history" className="min-h-[44px]">
                    History
                  </TabsTrigger>
                  <TabsTrigger value="deals" className="min-h-[44px]">
                    Deals
                  </TabsTrigger>
                  <TabsTrigger value="documents" className="min-h-[44px]">
                    Docs
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="profile" className="mt-4 space-y-3 text-sm">
                  <div className="rounded-lg border p-4 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Contact Details
                    </p>
                    <div>
                      <span className="text-muted-foreground">Email: </span>
                      <span>{detailQuery.data.customer.email ?? "—"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Phone: </span>
                      <span>{detailQuery.data.customer.phone ?? "—"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Address: </span>
                      <span>{detailQuery.data.customer.address ?? "—"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Notes: </span>
                      <span>{detailQuery.data.customer.notes ?? "—"}</span>
                    </div>
                    {detailQuery.data.customer.convertedFromLeadId && (
                      <Badge variant="outline" className="gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Converted from Lead
                      </Badge>
                    )}
                  </div>

                  <div className="rounded-lg border p-4 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Company Details
                    </p>
                    <div>
                      <span className="text-muted-foreground">Company: </span>
                      <span>
                        {detailQuery.data.customer.companyName ?? "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        Company Email:{" "}
                      </span>
                      <span>
                        {detailQuery.data.customer.companyEmail ?? "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        Company Address:{" "}
                      </span>
                      <span>
                        {detailQuery.data.customer.companyAddress ?? "—"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div>
                        <span className="block text-xs text-muted-foreground">
                          Pincode
                        </span>
                        <span>{detailQuery.data.customer.pincode ?? "—"}</span>
                      </div>
                      <div>
                        <span className="block text-xs text-muted-foreground">
                          GSTIN
                        </span>
                        <span>
                          {detailQuery.data.customer.gstNumber ?? "—"}
                        </span>
                      </div>
                      <div>
                        <span className="block text-xs text-muted-foreground">
                          PAN
                        </span>
                        <span>
                          {detailQuery.data.customer.panNumber ?? "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="history" className="mt-4 space-y-4">
                  {canCreate && (
                    <div className="space-y-3 rounded-lg border p-4">
                      <h3 className="font-semibold">
                        Log Interaction / GPS Visit
                      </h3>
                      <Select
                        value={interactionType}
                        onValueChange={(v) =>
                          setInteractionType(v as CrmInteractionType)
                        }
                      >
                        <SelectTrigger className="min-h-[44px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="VISIT">Field Visit</SelectItem>
                          <SelectItem value="CALL">Phone Call</SelectItem>
                          <SelectItem value="MEETING">Meeting</SelectItem>
                          <SelectItem value="EMAIL">Email</SelectItem>
                          <SelectItem value="NOTE">Note</SelectItem>
                        </SelectContent>
                      </Select>
                      <Textarea
                        placeholder="Summary of interaction..."
                        value={interactionSummary}
                        onChange={(e) => setInteractionSummary(e.target.value)}
                      />
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-[44px] flex-1"
                          onClick={handleCaptureGps}
                          disabled={capturingGps}
                        >
                          <MapPin className="mr-2 h-4 w-4" />
                          Capture GPS Visit
                        </Button>
                        <Button
                          type="button"
                          className="min-h-[44px] flex-1"
                          disabled={
                            !interactionSummary.trim() ||
                            logInteractionMutation.isPending
                          }
                          onClick={() =>
                            logInteractionMutation.mutate({
                              customerId: detailQuery.data.customer.id,
                              type: interactionType,
                              summary: interactionSummary.trim(),
                              latitude: gpsCoords?.latitude,
                              longitude: gpsCoords?.longitude,
                              accuracyMeters: gpsCoords?.accuracyMeters,
                            })
                          }
                        >
                          Log Interaction
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {detailQuery.data.interactions.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-md border p-3 text-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="secondary">{item.type}</Badge>
                          <span className="text-xs text-muted-foreground">
                            {new Date(item.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1.5">{item.summary}</p>
                        {item.latitude !== null && item.longitude !== null && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-emerald-700">
                            <MapPin className="h-3.5 w-3.5" />
                            {item.latitude.toFixed(5)},{" "}
                            {item.longitude.toFixed(5)}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </TabsContent>

                <TabsContent value="deals" className="mt-4 space-y-4">
                  {canCreate && (
                    <form
                      className="space-y-3 rounded-lg border p-4"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const minor = parseMajorToMinor(dealValueMajor);
                        if (minor === null) {
                          toast.error("Invalid deal value.");
                          return;
                        }
                        createDealMutation.mutate({
                          customerId: detailQuery.data.customer.id,
                          title: dealTitle.trim(),
                          dealValueMinor: minor,
                          attributedEmployeeId: isAllScope
                            ? dealAttributedTo
                            : session.user.id,
                          notes: dealNotes.trim() || undefined,
                        });
                      }}
                    >
                      <h3 className="font-semibold">New Deal</h3>
                      <div className="space-y-1.5">
                        <Label htmlFor="deal-title">Title *</Label>
                        <Input
                          id="deal-title"
                          required
                          value={dealTitle}
                          onChange={(e) => setDealTitle(e.target.value)}
                          className="min-h-[44px]"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="deal-value">Deal Value</Label>
                        <Input
                          id="deal-value"
                          type="number"
                          min="0"
                          step="0.01"
                          value={dealValueMajor}
                          onChange={(e) => setDealValueMajor(e.target.value)}
                          className="min-h-[44px]"
                        />
                      </div>
                      {isAllScope && employeesQuery.data && (
                        <div className="space-y-1.5">
                          <Label>Attributed Employee</Label>
                          <Select
                            value={dealAttributedTo}
                            onValueChange={setDealAttributedTo}
                          >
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
                      <Button
                        type="submit"
                        className="min-h-[44px] w-full"
                        disabled={createDealMutation.isPending}
                      >
                        <Plus className="mr-2 h-4 w-4" />
                        New Deal
                      </Button>
                    </form>
                  )}

                  <div className="space-y-2">
                    {detailQuery.data.deals.map((deal) => (
                      <div
                        key={deal.id}
                        className="flex flex-col gap-2 rounded-md border p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <div className="font-medium">{deal.title}</div>
                          <div className="text-xs text-muted-foreground">
                            {formatCurrencyMinor(deal.dealValueMinor)} ·{" "}
                            {deal.status}
                            {deal.wonAt &&
                              ` · Won ${new Date(deal.wonAt).toLocaleDateString()}`}
                          </div>
                        </div>
                        {canEdit && deal.status === "OPEN" && (
                          <Button
                            size="sm"
                            className="min-h-[44px]"
                            disabled={markDealWonMutation.isPending}
                            onClick={() =>
                              markDealWonMutation.mutate({
                                dealId: deal.id,
                                attributedEmployeeId:
                                  deal.attributedEmployeeId ?? session.user.id,
                                dealValueMinor: deal.dealValueMinor,
                              })
                            }
                          >
                            <Trophy className="mr-2 h-4 w-4" />
                            Mark Won
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </TabsContent>

                <TabsContent value="documents" className="mt-4 space-y-4">
                  {canCreate && (
                    <form
                      className="space-y-3 rounded-lg border p-4"
                      onSubmit={(e) => {
                        e.preventDefault();
                        attachDocMutation.mutate({
                          customerId: detailQuery.data.customer.id,
                          fileName: docFileName.trim(),
                          category: docCategory,
                          storageKey:
                            docStorageKey.trim() ||
                            `crm/${detailQuery.data.customer.id}/${Date.now()}-${docFileName.trim()}`,
                          notes: docNotes.trim() || undefined,
                        });
                      }}
                    >
                      <h3 className="font-semibold">Attach Document</h3>
                      <div className="space-y-1.5">
                        <Label htmlFor="doc-name">File Name *</Label>
                        <Input
                          id="doc-name"
                          required
                          placeholder="signed-contract.pdf"
                          value={docFileName}
                          onChange={(e) => setDocFileName(e.target.value)}
                          className="min-h-[44px]"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Category</Label>
                        <Select
                          value={docCategory}
                          onValueChange={setDocCategory}
                        >
                          <SelectTrigger className="min-h-[44px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="CONTRACT">Contract</SelectItem>
                            <SelectItem value="PROPOSAL">Proposal</SelectItem>
                            <SelectItem value="INVOICE">Invoice</SelectItem>
                            <SelectItem value="OTHER">Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="doc-key">
                          Storage Key / Reference (optional)
                        </Label>
                        <Input
                          id="doc-key"
                          value={docStorageKey}
                          onChange={(e) => setDocStorageKey(e.target.value)}
                          className="min-h-[44px]"
                        />
                      </div>
                      <Button
                        type="submit"
                        className="min-h-[44px] w-full"
                        disabled={attachDocMutation.isPending}
                      >
                        <FileText className="mr-2 h-4 w-4" />
                        Attach Document
                      </Button>
                    </form>
                  )}

                  <div className="space-y-2">
                    {detailQuery.data.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between rounded-md border p-3 text-sm"
                      >
                        <div>
                          <div className="font-medium">{doc.fileName}</div>
                          <div className="text-xs text-muted-foreground">
                            {doc.category} · {doc.mimeType}
                          </div>
                        </div>
                        <Badge variant="outline">Linked</Badge>
                      </div>
                    ))}
                  </div>
                </TabsContent>
              </Tabs>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Add Customer Dialog */}
      <Dialog open={addCustomerOpen} onOpenChange={setAddCustomerOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add Customer</DialogTitle>
            <DialogDescription>
              Create a customer record directly with optional company and tax
              details.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = createCustomerSchema.safeParse({
                firstName: cFirstName,
                lastName: cLastName,
                email: cEmail,
                phone: cPhone,
                address: cAddress,
                companyName: cCompanyName,
                companyEmail: cCompanyEmail,
                companyAddress: cCompanyAddress,
                pincode: cPincode,
                gstNumber: cGstNumber,
                panNumber: cPanNumber,
                notes: cNotes,
              });
              if (!parsed.success) {
                const fieldErrors: Record<string, string> = {};
                for (const issue of parsed.error.issues) {
                  const key = String(issue.path[0] ?? "form");
                  if (!fieldErrors[key]) {
                    fieldErrors[key] = issue.message;
                  }
                }
                setCErrors(fieldErrors);
                toast.error("Please fix the highlighted validation errors.");
                return;
              }
              setCErrors({});
              createCustomerMutation.mutate(parsed.data);
            }}
          >
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Personal & Contact Details
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cust-fname">First Name *</Label>
                  <Input
                    id="cust-fname"
                    required
                    value={cFirstName}
                    onChange={(e) => setCFirstName(e.target.value)}
                    className="min-h-[44px]"
                  />
                  {cErrors.firstName && (
                    <p className="text-xs text-destructive">
                      {cErrors.firstName}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cust-lname">Last Name</Label>
                  <Input
                    id="cust-lname"
                    value={cLastName}
                    onChange={(e) => setCLastName(e.target.value)}
                    className="min-h-[44px]"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cust-email">Email</Label>
                  <Input
                    id="cust-email"
                    type="email"
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
                    className="min-h-[44px]"
                  />
                  {cErrors.email && (
                    <p className="text-xs text-destructive">{cErrors.email}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cust-phone">Phone Number</Label>
                  <Input
                    id="cust-phone"
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    className="min-h-[44px]"
                  />
                  {cErrors.phone && (
                    <p className="text-xs text-destructive">{cErrors.phone}</p>
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-address">Address</Label>
                <Textarea
                  id="cust-address"
                  value={cAddress}
                  onChange={(e) => setCAddress(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-3 border-t pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Company Details (Optional)
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cust-comp-name">Company Name</Label>
                  <Input
                    id="cust-comp-name"
                    value={cCompanyName}
                    onChange={(e) => setCCompanyName(e.target.value)}
                    className="min-h-[44px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cust-comp-email">Company Email</Label>
                  <Input
                    id="cust-comp-email"
                    type="email"
                    value={cCompanyEmail}
                    onChange={(e) => setCCompanyEmail(e.target.value)}
                    className="min-h-[44px]"
                  />
                  {cErrors.companyEmail && (
                    <p className="text-xs text-destructive">
                      {cErrors.companyEmail}
                    </p>
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-comp-addr">Company Address</Label>
                <Textarea
                  id="cust-comp-addr"
                  value={cCompanyAddress}
                  onChange={(e) => setCCompanyAddress(e.target.value)}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cust-pincode">Pincode</Label>
                  <Input
                    id="cust-pincode"
                    placeholder="400001"
                    value={cPincode}
                    onChange={(e) => setCPincode(e.target.value)}
                    className="min-h-[44px]"
                  />
                  {cErrors.pincode && (
                    <p className="text-xs text-destructive">
                      {cErrors.pincode}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cust-gst">GST Number</Label>
                  <Input
                    id="cust-gst"
                    placeholder="22AAAAA0000A1Z5"
                    value={cGstNumber}
                    onChange={(e) =>
                      setCGstNumber(e.target.value.toUpperCase())
                    }
                    className="min-h-[44px]"
                  />
                  {cErrors.gstNumber && (
                    <p className="text-xs text-destructive">
                      {cErrors.gstNumber}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cust-pan">PAN Number</Label>
                  <Input
                    id="cust-pan"
                    placeholder="ABCDE1234F"
                    value={cPanNumber}
                    onChange={(e) =>
                      setCPanNumber(e.target.value.toUpperCase())
                    }
                    className="min-h-[44px]"
                  />
                  {cErrors.panNumber && (
                    <p className="text-xs text-destructive">
                      {cErrors.panNumber}
                    </p>
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust-notes">Notes</Label>
                <Textarea
                  id="cust-notes"
                  value={cNotes}
                  onChange={(e) => setCNotes(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={createCustomerMutation.isPending}
              >
                {createCustomerMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Save Customer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
