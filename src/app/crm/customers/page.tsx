"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Building2,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc/client";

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
  const router = useRouter();
  const crmPerm = session.permissions.crm;
  const canView = crmPerm?.canView ?? false;
  const canCreate = crmPerm?.canCreate ?? false;

  const [search, setSearch] = useState("");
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

  const utils = trpc.useUtils();

  const customersQuery = trpc.crm.listCustomers.useQuery(
    { search: search.trim() || undefined },
    { enabled: canView },
  );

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
                  <TableRow
                    key={c.id}
                    className="cursor-pointer transition-colors hover:bg-muted/50"
                    onClick={() => router.push(`/crm/customers/${c.id}`)}
                  >
                    <TableCell className="font-medium text-primary hover:underline">
                      {c.fullName}
                    </TableCell>
                    <TableCell>{c.companyName ?? "—"}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {c.phone ?? c.email ?? "—"}
                    </TableCell>
                    <TableCell>{c.assignedToName ?? "Unassigned"}</TableCell>
                    <TableCell
                      className="text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button asChild variant="outline" className="min-h-[44px]">
                        <Link href={`/crm/customers/${c.id}`}>
                          Open Profile
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="grid gap-3 md:hidden">
            {customers.map((c) => (
              <Card
                key={c.id}
                className="cursor-pointer transition-colors hover:border-primary/40"
                onClick={() => router.push(`/crm/customers/${c.id}`)}
              >
                <CardHeader className="pb-2">
                  <CardTitle className="text-base text-primary">
                    {c.fullName}
                  </CardTitle>
                  <CardDescription>
                    {c.companyName ?? "Individual"}
                  </CardDescription>
                </CardHeader>
                <CardContent
                  className="space-y-3 text-sm"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="text-muted-foreground">
                    {c.phone ?? c.email ?? "No contact info"}
                  </div>
                  <Button
                    asChild
                    variant="outline"
                    className="min-h-[44px] w-full"
                  >
                    <Link href={`/crm/customers/${c.id}`}>Open Profile</Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}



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
