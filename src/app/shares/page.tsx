"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Percent,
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
import { Checkbox } from "@/components/ui/checkbox";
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
import type { ShareRuleType } from "@/server/db/schema/finance";

function formatCurrencyMinor(minor: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(minor / 100);
}

export default function SharesPage() {
  return (
    <AppShell title="Percentage Shares">
      {(session) => <SharesContent session={session} />}
    </AppShell>
  );
}

function SharesContent({ session }: { session: AppSessionData }) {
  const sharesPerm = session.permissions.shares;
  const canView = sharesPerm?.canView ?? false;
  const canEdit = sharesPerm?.canEdit ?? false;
  const isAllScope = sharesPerm?.scope === "all";

  const [ruleOpen, setRuleOpen] = useState(false);
  const [ruleName, setRuleName] = useState("");
  const [ruleType, setRuleType] = useState<ShareRuleType>("DEAL_COMMISSION");
  const [rulePercent, setRulePercent] = useState("5");
  const [ruleEmployeeId, setRuleEmployeeId] = useState<string>("ALL");
  const [ruleActive, setRuleActive] = useState(true);

  const utils = trpc.useUtils();

  const rulesQuery = trpc.shares.listRules.useQuery(undefined, {
    enabled: canView,
  });
  const ledgerQuery = trpc.shares.listLedger.useQuery(undefined, {
    enabled: canView,
  });
  const employeesQuery = trpc.employees.list.useQuery(undefined, {
    enabled: canView && isAllScope && session.permissions.admin_rbac.canView,
  });

  const upsertRuleMutation = trpc.shares.upsertRule.useMutation({
    onSuccess: () => {
      toast.success("Share rule saved");
      setRuleOpen(false);
      setRuleName("");
      setRulePercent("5");
      void utils.shares.listRules.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const approveMutation = trpc.shares.approveShareEntry.useMutation({
    onSuccess: () => {
      toast.success("Share entry approved for payroll");
      void utils.shares.listLedger.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const rules = useMemo(() => rulesQuery.data ?? [], [rulesQuery.data]);
  const ledger = useMemo(() => ledgerQuery.data ?? [], [ledgerQuery.data]);

  const kpis = useMemo(() => {
    const activeRules = rules.filter((r) => r.isActive).length;
    const accruedMinor = ledger
      .filter((e) => e.status === "ACCRUED")
      .reduce((acc, e) => acc + e.shareAmountMinor, 0);
    const approvedMinor = ledger
      .filter((e) => e.status === "APPROVED")
      .reduce((acc, e) => acc + e.shareAmountMinor, 0);
    const paidMinor = ledger
      .filter((e) => e.status === "PAID")
      .reduce((acc, e) => acc + e.shareAmountMinor, 0);
    return { activeRules, accruedMinor, approvedMinor, paidMinor };
  }, [rules, ledger]);

  if (!canView) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            Access Restricted
          </CardTitle>
          <CardDescription>
            Your role does not have permission to view Percentage Shares.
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
            Percentage Shares & Commissions
          </h2>
          <p className="text-sm text-muted-foreground">
            Configure commission rules and inspect immutable share_ledger
            accruals from Won CRM deals.
          </p>
        </div>
        {canEdit && isAllScope && (
          <Button className="min-h-[44px]" onClick={() => setRuleOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            New Share Rule
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Rules</CardDescription>
            <CardTitle className="text-2xl">{kpis.activeRules}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Accrued (Pending)</CardDescription>
            <CardTitle className="text-2xl">
              {formatCurrencyMinor(kpis.accruedMinor)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Approved for Payout</CardDescription>
            <CardTitle className="text-2xl">
              {formatCurrencyMinor(kpis.approvedMinor)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Paid Out</CardDescription>
            <CardTitle className="text-2xl">
              {formatCurrencyMinor(kpis.paidMinor)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Tabs defaultValue="ledger">
        <TabsList className="grid h-auto w-full max-w-md grid-cols-2 gap-1">
          <TabsTrigger value="ledger" className="min-h-[44px]">
            Share Ledger
          </TabsTrigger>
          <TabsTrigger value="rules" className="min-h-[44px]">
            Share Rules
          </TabsTrigger>
        </TabsList>

        <TabsContent value="ledger" className="mt-4">
          {ledgerQuery.isLoading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Loading share ledger...
            </div>
          ) : ledger.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Percent className="h-5 w-5 text-muted-foreground" />
                  No share accruals yet
                </CardTitle>
                <CardDescription>
                  Marking a CRM deal as Won with an active commission rule
                  automatically creates an immutable share_ledger entry.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <div className="rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Basis</TableHead>
                    <TableHead>Rate</TableHead>
                    <TableHead>Share</TableHead>
                    <TableHead>Status</TableHead>
                    {canEdit && isAllScope && (
                      <TableHead className="text-right">Action</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ledger.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="font-medium">
                        {entry.employeeName}
                      </TableCell>
                      <TableCell>{entry.description}</TableCell>
                      <TableCell>
                        {formatCurrencyMinor(entry.basisAmountMinor)}
                      </TableCell>
                      <TableCell>
                        {(entry.rateBps / 100).toFixed(2)}%
                      </TableCell>
                      <TableCell className="font-semibold">
                        {formatCurrencyMinor(entry.shareAmountMinor)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            entry.status === "PAID"
                              ? "outline"
                              : entry.status === "APPROVED"
                                ? "default"
                                : "secondary"
                          }
                        >
                          {entry.status}
                        </Badge>
                      </TableCell>
                      {canEdit && isAllScope && (
                        <TableCell className="text-right">
                          {entry.status === "ACCRUED" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="min-h-[44px]"
                              disabled={approveMutation.isPending}
                              onClick={() =>
                                approveMutation.mutate({ entryId: entry.id })
                              }
                            >
                              <CheckCircle2 className="mr-2 h-4 w-4" />
                              Approve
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

        <TabsContent value="rules" className="mt-4">
          <div className="rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rule Name</TableHead>
                  <TableHead>Employee Scope</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Rate</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell>
                      {r.employeeName ?? "Company-Wide Default"}
                    </TableCell>
                    <TableCell>{r.ruleType}</TableCell>
                    <TableCell className="font-semibold">
                      {(r.rateBps / 100).toFixed(2)}%
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.isActive ? "default" : "secondary"}>
                        {r.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {/* New Share Rule Dialog */}
      <Dialog open={ruleOpen} onOpenChange={setRuleOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Percentage Share Rule</DialogTitle>
            <DialogDescription>
              Configure deal commission or profit pool percentages.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const pct = Number(rulePercent);
              if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
                toast.error("Percentage must be between 0.01 and 100.");
                return;
              }
              upsertRuleMutation.mutate({
                name: ruleName.trim(),
                ruleType,
                rateBps: Math.round(pct * 100),
                employeeId:
                  ruleEmployeeId === "ALL" ? null : ruleEmployeeId,
                isActive: ruleActive,
              });
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="r-name">Rule Name *</Label>
              <Input
                id="r-name"
                required
                placeholder="Standard Sales Commission"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Rule Type</Label>
                <Select
                  value={ruleType}
                  onValueChange={(v) => setRuleType(v as ShareRuleType)}
                >
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DEAL_COMMISSION">
                      Deal Commission
                    </SelectItem>
                    <SelectItem value="PROFIT_POOL">Profit Pool</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r-pct">Percentage (%) *</Label>
                <Input
                  id="r-pct"
                  type="number"
                  required
                  min="0.01"
                  max="100"
                  step="0.01"
                  value={rulePercent}
                  onChange={(e) => setRulePercent(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
            {employeesQuery.data && (
              <div className="space-y-1.5">
                <Label>Employee</Label>
                <Select
                  value={ruleEmployeeId}
                  onValueChange={setRuleEmployeeId}
                >
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Company-Wide Default</SelectItem>
                    {employeesQuery.data.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>
                        {emp.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={ruleActive}
                onCheckedChange={(v) => setRuleActive(v === true)}
              />
              Rule is active
            </label>
            <DialogFooter>
              <Button
                type="submit"
                className="min-h-[44px] w-full sm:w-auto"
                disabled={upsertRuleMutation.isPending}
              >
                Save Rule
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
