"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, Settings, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { trpc } from "@/lib/trpc/client";
import type { LoanDeductionMode, PayType } from "@/server/db/schema/payroll";

export default function AdminSettingsPage() {
  return (
    <AppShell title="System Settings">
      {(session) => <AdminSettingsContent session={session} />}
    </AppShell>
  );
}

function AdminSettingsContent({ session }: { session: AppSessionData }) {
  const adminPerm = session.permissions.admin_rbac;
  const canEdit = adminPerm?.canEdit && adminPerm?.scope === "all";

  const settingsQuery = trpc.settings.getSystemSettings.useQuery();
  const utils = trpc.useUtils();

  const [companyName, setCompanyName] = useState("Rami Operations");
  const [currencyCode, setCurrencyCode] = useState("INR");
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [defaultPayType, setDefaultPayType] = useState<PayType>("MONTHLY");
  const [defaultStdDedMajor, setDefaultStdDedMajor] = useState("0");
  const [autoDeductLoans, setAutoDeductLoans] = useState(true);
  const [loanDeductionMode, setLoanDeductionMode] =
    useState<LoanDeductionMode>("SCHEDULED_EMI");
  const [fixedLoanMajor, setFixedLoanMajor] = useState("0");
  const [percentLoanPct, setPercentLoanPct] = useState("10");
  const [maxLoanPct, setMaxLoanPct] = useState("50");
  const [defaultGraceMinutes, setDefaultGraceMinutes] = useState("15");
  const [defaultGeofenceRadius, setDefaultGeofenceRadius] = useState("250");
  const [defaultBillOverdueDays, setDefaultBillOverdueDays] = useState("30");
  const [salaryPayoutDay, setSalaryPayoutDay] = useState("1");
  const [pfEsiDueDay, setPfEsiDueDay] = useState("15");

  useEffect(() => {
    const s = settingsQuery.data;
    if (!s) return;
    setCompanyName(s.companyName);
    setCurrencyCode(s.currencyCode);
    setCurrencySymbol(s.currencySymbol);
    setDefaultPayType(s.defaultPayType);
    setDefaultStdDedMajor(
      (s.defaultStandardDeductionMinor / 100).toFixed(2),
    );
    setAutoDeductLoans(s.autoDeductLoansInPayroll);
    setLoanDeductionMode(s.loanDeductionMode);
    setFixedLoanMajor((s.defaultLoanDeductionFixedMinor / 100).toFixed(2));
    setPercentLoanPct((s.defaultLoanDeductionPercentBps / 100).toFixed(2));
    setMaxLoanPct((s.maxLoanDeductionPercentBps / 100).toFixed(2));
    setDefaultGraceMinutes(String(s.defaultGraceMinutes));
    setDefaultGeofenceRadius(String(s.defaultGeofenceRadiusMeters));
    setDefaultBillOverdueDays(String(s.defaultBillOverdueDays ?? 30));
    setSalaryPayoutDay(String(s.salaryPayoutDay ?? 1));
    setPfEsiDueDay(String(s.pfEsiDueDay ?? 15));
  }, [settingsQuery.data]);

  const updateMutation = trpc.settings.updateSystemSettings.useMutation({
    onSuccess: () => {
      toast.success("System settings saved");
      void utils.settings.getSystemSettings.invalidate();
      void utils.payroll.previewRun.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  if (!adminPerm?.canView) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            Access Restricted
          </CardTitle>
          <CardDescription>
            Only administrators can view and configure System Settings.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (settingsQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading system settings...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <Settings className="h-5 w-5 text-primary" />
          Admin System Settings
        </h2>
        <p className="text-sm text-muted-foreground">
          Configure company defaults, automatic payroll loan deduction rules,
          and attendance geofence defaults.
        </p>
      </div>

      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          updateMutation.mutate({
            companyName: companyName.trim(),
            currencyCode: currencyCode.trim().toUpperCase(),
            currencySymbol: currencySymbol.trim(),
            defaultPayType,
            defaultStandardDeductionMinor: Math.max(
              0,
              Math.round((Number(defaultStdDedMajor) || 0) * 100),
            ),
            autoDeductLoansInPayroll: autoDeductLoans,
            loanDeductionMode,
            defaultLoanDeductionFixedMinor: Math.max(
              0,
              Math.round((Number(fixedLoanMajor) || 0) * 100),
            ),
            defaultLoanDeductionPercentBps: Math.min(
              10_000,
              Math.max(0, Math.round((Number(percentLoanPct) || 0) * 100)),
            ),
            maxLoanDeductionPercentBps: Math.min(
              10_000,
              Math.max(0, Math.round((Number(maxLoanPct) || 0) * 100)),
            ),
            defaultGraceMinutes: Math.max(
              0,
              Math.round(Number(defaultGraceMinutes) || 0),
            ),
            defaultGeofenceRadiusMeters: Math.max(
              20,
              Math.round(Number(defaultGeofenceRadius) || 250),
            ),
            defaultBillOverdueDays: Math.max(
              1,
              Math.min(365, Math.round(Number(defaultBillOverdueDays) || 30)),
            ),
            salaryPayoutDay: Math.max(
              1,
              Math.min(28, Math.round(Number(salaryPayoutDay) || 1)),
            ),
            pfEsiDueDay: Math.max(
              1,
              Math.min(28, Math.round(Number(pfEsiDueDay) || 15)),
            ),
          });
        }}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Company & Currency Defaults
            </CardTitle>
            <CardDescription>
              Organization identity and default display currency settings.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="set-company">Company Name</Label>
              <Input
                id="set-company"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="set-curr-code">Currency Code</Label>
              <Input
                id="set-curr-code"
                required
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="set-curr-sym">Currency Symbol</Label>
              <Input
                id="set-curr-sym"
                required
                value={currencySymbol}
                onChange={(e) => setCurrencySymbol(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Payroll & Automatic Loan Deduction Rules
            </CardTitle>
            <CardDescription>
              Control how active employee loans are automatically deducted
              during monthly payroll runs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-medium">
              <Checkbox
                checked={autoDeductLoans}
                onCheckedChange={(v) => setAutoDeductLoans(v === true)}
              />
              Automatically deduct active employee loans during payroll
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Loan Deduction Calculation Mode</Label>
                <Select
                  value={loanDeductionMode}
                  onValueChange={(v) =>
                    setLoanDeductionMode(v as LoanDeductionMode)
                  }
                >
                  <SelectTrigger className="min-h-[44px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SCHEDULED_EMI">
                      Per-Loan Scheduled EMI
                    </SelectItem>
                    <SelectItem value="FIXED_AMOUNT">
                      Fixed Amount Per Payroll
                    </SelectItem>
                    <SelectItem value="PERCENT_OF_NET">
                      Percentage of Net Pay
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="set-max-loan-pct">
                  Max Loan Deduction Cap (% of Net Pay)
                </Label>
                <Input
                  id="set-max-loan-pct"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={maxLoanPct}
                  onChange={(e) => setMaxLoanPct(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="set-fixed-loan">
                  Fixed Loan Deduction Amount (for Fixed Amount mode)
                </Label>
                <Input
                  id="set-fixed-loan"
                  type="number"
                  min="0"
                  step="0.01"
                  value={fixedLoanMajor}
                  onChange={(e) => setFixedLoanMajor(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="set-pct-loan">
                  Loan Deduction % (for Percentage mode)
                </Label>
                <Input
                  id="set-pct-loan"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={percentLoanPct}
                  onChange={(e) => setPercentLoanPct(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 border-t pt-4">
              <div className="space-y-1.5">
                <Label>Default Pay Type</Label>
                <Select
                  value={defaultPayType}
                  onValueChange={(v) => setDefaultPayType(v as PayType)}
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
              <div className="space-y-1.5">
                <Label htmlFor="set-std-ded">
                  Default Standard Deduction
                </Label>
                <Input
                  id="set-std-ded"
                  type="number"
                  min="0"
                  step="0.01"
                  value={defaultStdDedMajor}
                  onChange={(e) => setDefaultStdDedMajor(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="set-payout-day">
                  Salary Payout Day of Month (1–28)
                </Label>
                <Input
                  id="set-payout-day"
                  type="number"
                  min="1"
                  max="28"
                  value={salaryPayoutDay}
                  onChange={(e) => setSalaryPayoutDay(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="set-pf-esi-day">
                  PF &amp; ESI Due Day (Alerts 5 days earlier)
                </Label>
                <Input
                  id="set-pf-esi-day"
                  type="number"
                  min="1"
                  max="28"
                  value={pfEsiDueDay}
                  onChange={(e) => setPfEsiDueDay(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Attendance & Geofence Defaults
            </CardTitle>
            <CardDescription>
              Default shift grace period and office geofence radius.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="set-grace">Default Grace Minutes</Label>
              <Input
                id="set-grace"
                type="number"
                min="0"
                max="240"
                value={defaultGraceMinutes}
                onChange={(e) => setDefaultGraceMinutes(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="set-gf-radius">
                Default Geofence Radius (meters)
              </Label>
              <Input
                id="set-gf-radius"
                type="number"
                min="20"
                max="50000"
                value={defaultGeofenceRadius}
                onChange={(e) => setDefaultGeofenceRadius(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="set-bill-overdue">
                Default Bill Overdue Notification Limit (days)
              </Label>
              <Input
                id="set-bill-overdue"
                type="number"
                min="1"
                max="365"
                value={defaultBillOverdueDays}
                onChange={(e) => setDefaultBillOverdueDays(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
          </CardContent>
        </Card>

        {canEdit && (
          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={updateMutation.isPending}
              className="min-h-[44px] w-full sm:w-auto"
            >
              {updateMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              Save System Settings
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}
