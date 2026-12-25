"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Briefcase,
  Clock,
  Database,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { trpc } from "@/lib/trpc/client";
import { RBAC_MODULES } from "@/server/db/schema";
import type { DocumentCategory } from "@/server/db/schema/documents";
import type { ExpiryBucket } from "@/server/lib/storage";

interface HealthResponse {
  ok: boolean;
  db: {
    connected: boolean;
    rolesCount: number;
    usersCount: number;
    error?: string;
  };
  redis: {
    connected: boolean;
    error?: string;
  };
  timestamp: string;
}

const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  NATIONAL_ID: "National ID",
  PASSPORT: "Passport",
  DRIVERS_LICENSE: "Driver's License",
  EMPLOYMENT_CONTRACT: "Employment Contract",
  MEDICAL_INSURANCE: "Medical / Insurance",
  AADHAR_CARD: "Aadhar Card",
  PAN_CARD: "PAN Card",
  TENTH_MARKSHEET: "10th Marksheet",
  TWELFTH_MARKSHEET: "12th Marksheet",
  HEALTH_REPORT: "Health Report",
  OTHER: "Other",
};

function AlertExpiryBadge({
  bucket,
  days,
}: {
  bucket: ExpiryBucket;
  days: number;
}) {
  if (bucket === "expired") {
    return (
      <Badge variant="destructive">
        {days < 0 ? `Expired (${Math.abs(days)}d ago)` : "Expired"}
      </Badge>
    );
  }
  if (bucket === "7d") {
    return (
      <Badge
        variant="outline"
        className="border-red-300 bg-red-50 text-red-700"
      >
        Expiring in {days}d
      </Badge>
    );
  }
  if (bucket === "15d") {
    return (
      <Badge
        variant="outline"
        className="border-amber-300 bg-amber-50 text-amber-800"
      >
        Expiring in {days}d
      </Badge>
    );
  }
  return <Badge variant="secondary">Expiring in {days}d</Badge>;
}

function DocumentExpiryAlertsCard({ enabled }: { enabled: boolean }) {
  const alertsQuery = trpc.documents.getExpiryAlerts.useQuery(
    { limit: 5 },
    { enabled },
  );

  if (!enabled) {
    return null;
  }

  const counts = alertsQuery.data?.counts;
  const items = alertsQuery.data?.items ?? [];

  return (
    <Card className="border-border bg-card shadow-sm">
      <CardHeader className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="h-5 w-5 text-amber-600"
              aria-hidden="true"
            />
            <CardTitle className="text-xl font-semibold">
              Document Expiry Alerts
            </CardTitle>
          </div>
          {counts ? (
            <Badge
              variant={counts.totalAlerts > 0 ? "destructive" : "secondary"}
            >
              {counts.totalAlerts} Alert{counts.totalAlerts === 1 ? "" : "s"}
            </Badge>
          ) : null}
        </div>
        <CardDescription>
          Monitors expired documents and records expiring within 7, 15, or 30
          days.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {alertsQuery.isLoading ? (
          <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Checking document expiry alerts...</span>
          </div>
        ) : alertsQuery.isError ? (
          <p className="text-sm text-destructive">
            Failed to load document expiry alerts.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border bg-secondary/40 p-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  Expired
                </p>
                <p className="mt-1 text-2xl font-semibold text-destructive">
                  {counts?.expired ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-secondary/40 p-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  Expiring in 7d
                </p>
                <p className="mt-1 text-2xl font-semibold text-red-700">
                  {counts?.expiring7d ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-secondary/40 p-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  Expiring in 15d
                </p>
                <p className="mt-1 text-2xl font-semibold text-amber-700">
                  {counts?.expiring15d ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-secondary/40 p-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  Expiring in 30d
                </p>
                <p className="mt-1 text-2xl font-semibold text-foreground">
                  {counts?.expiring30d ?? 0}
                </p>
              </div>
            </div>

            {items.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-secondary/20 px-4 py-6 text-center text-sm text-muted-foreground">
                All employee documents are up to date
              </div>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {item.fileName}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {item.employeeName} ·{" "}
                        {CATEGORY_LABELS[item.category as DocumentCategory]}
                      </p>
                    </div>
                    <AlertExpiryBadge
                      bucket={item.expiryBucket}
                      days={item.daysUntilExpiry}
                    />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>

      <CardFooter>
        <Button asChild variant="outline" className="min-h-[44px] gap-2">
          <Link href="/admin/employees">
            <Users className="h-4 w-4" aria-hidden="true" />
            Manage Employee Documents
          </Link>
        </Button>
      </CardFooter>
    </Card>
  );
}

function OverdueBillsAlertCard({ enabled }: { enabled: boolean }) {
  const overdueQuery = trpc.bills.getOverdueAlerts.useQuery(undefined, {
    enabled,
  });

  if (!enabled || !overdueQuery.data || overdueQuery.data.overdueCount === 0) {
    return null;
  }

  return (
    <Card className="border-destructive/40 bg-destructive/5 shadow-2xs">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base text-destructive">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            Overdue Payment Alerts (&gt;{overdueQuery.data.defaultLimitDays}d)
          </CardTitle>
          <Badge variant="destructive">
            {overdueQuery.data.overdueCount} Overdue
          </Badge>
        </div>
        <CardDescription>
          {overdueQuery.data.items
            .slice(0, 2)
            .map((i) => `${i.billNumber} (${i.customerName}, ${i.daysOverdue}d)`)
            .join(" · ")}
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button asChild size="sm" variant="outline" className="min-h-[40px]">
          <Link href="/bills">View Bills & Payments</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}

function PayrollComplianceAlertCard({ enabled }: { enabled: boolean }) {
  const alertsQuery = trpc.payroll.getComplianceAlerts.useQuery(undefined, {
    enabled,
  });
  const d = alertsQuery.data;
  if (
    !enabled ||
    !d ||
    (!d.isSalaryPayoutToday && !d.isSalaryPayoutSoon && !d.isPfEsiReminderActive)
  ) {
    return null;
  }

  return (
    <Card className="border-amber-200 bg-amber-50/60 shadow-2xs">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base text-amber-900">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            Salary &amp; PF/ESI Compliance Alerts
          </CardTitle>
          <Badge variant="secondary">Payroll</Badge>
        </div>
        <CardDescription className="space-y-1 text-amber-900/90">
          {(d.isSalaryPayoutToday || d.isSalaryPayoutSoon) && (
            <span className="block">
              {d.isSalaryPayoutToday
                ? `Salary Payout Due Today (Day ${d.salaryPayoutDay} of month).`
                : `Salary Payout due in ${d.daysUntilSalaryPayout} day(s) (Day ${d.salaryPayoutDay}).`}
            </span>
          )}
          {d.isPfEsiReminderActive && (
            <span className="block">
              {d.isPfEsiDueToday
                ? `PF & ESI Remittance Due Today (Day ${d.pfEsiDueDay}).`
                : `PF & ESI 5-Day Reminder: Due in ${d.daysUntilPfEsiDue} day(s) (Day ${d.pfEsiDueDay}) · ${d.pfEnrolledCount} PF, ${d.esiEnrolledCount} ESI enrolled.`}
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button asChild size="sm" variant="outline" className="min-h-[40px]">
          <Link href="/payroll">Open Payroll &amp; Compliance</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const checkHealth = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const data = (await res.json()) as HealthResponse;
      setHealth(data);
      if (data.ok) {
        toast.success("All systems operational");
      } else {
        toast.error("System health check reported degraded services");
      }
    } catch {
      toast.error("Failed to reach /api/health");
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <AppShell title="Operations Overview">
      {(session) => {
        const permittedModules = RBAC_MODULES.filter(
          (mod) => session.permissions[mod]?.canView,
        );
        const canViewDocuments = session.permissions.documents?.canView === true;

        const isAdminView =
          session.permissions.admin_rbac?.canView ||
          session.permissions.attendance?.scope === "all";

        return (
          <div className="space-y-6">
            {/* Role-Specific Quick Actions Strip (2x2 on Phone, 4-col on Desktop) */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {isAdminView ? (
                <>
                  <Button
                    asChild
                    className="min-h-[52px] justify-start gap-3 rounded-xl px-4 text-sm font-semibold shadow-2xs"
                  >
                    <Link href="/admin/attendance">
                      <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>Team Attendance</span>
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="min-h-[56px] justify-start gap-3 rounded-xl border-blue-200 bg-gradient-to-br from-white to-blue-50/70 px-4 text-sm font-semibold transition-transform hover:-translate-y-0.5 hover:border-blue-300 active:scale-[0.98]"
                  >
                    <Link href="/admin/live-map">
                      <Briefcase
                        className="h-5 w-5 shrink-0 text-blue-600"
                        aria-hidden="true"
                      />
                      <span>Live Field View</span>
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="min-h-[56px] justify-start gap-3 rounded-xl border-amber-200 bg-gradient-to-br from-white to-amber-50/70 px-4 text-sm font-semibold transition-transform hover:-translate-y-0.5 hover:border-amber-300 active:scale-[0.98]"
                  >
                    <Link href="/payroll">
                      <Truck
                        className="h-5 w-5 shrink-0 text-amber-600"
                        aria-hidden="true"
                      />
                      <span>Payroll Runs</span>
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="min-h-[56px] justify-start gap-3 rounded-xl border-emerald-200 bg-gradient-to-br from-white to-emerald-50/70 px-4 text-sm font-semibold transition-transform hover:-translate-y-0.5 hover:border-emerald-300 active:scale-[0.98]"
                  >
                    <Link href="/reports">
                      <BarChart3
                        className="h-5 w-5 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>Reports</span>
                    </Link>
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    asChild
                    className="min-h-[56px] justify-start gap-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-sm font-semibold shadow-sm transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
                  >
                    <Link href="/attendance">
                      <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>Selfie Check-In</span>
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="min-h-[56px] justify-start gap-3 rounded-xl border-blue-200 bg-gradient-to-br from-white to-blue-50/70 px-4 text-sm font-semibold transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
                  >
                    <Link href="/crm/leads">
                      <Briefcase
                        className="h-5 w-5 shrink-0 text-blue-600"
                        aria-hidden="true"
                      />
                      <span>My Leads</span>
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="min-h-[56px] justify-start gap-3 rounded-xl border-emerald-200 bg-gradient-to-br from-white to-emerald-50/70 px-4 text-sm font-semibold transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
                  >
                    <Link href="/loans">
                      <BarChart3
                        className="h-5 w-5 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>My Loans</span>
                    </Link>
                  </Button>
                </>
              )}
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-7">
                <PayrollComplianceAlertCard
                  enabled={session.permissions.payroll?.canView === true}
                />
                <OverdueBillsAlertCard
                  enabled={session.permissions.crm?.canView === true}
                />
                <DocumentExpiryAlertsCard enabled={canViewDocuments} />

                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22 }}
                >
                <Card className="border-indigo-100 bg-gradient-to-br from-white via-white to-indigo-50/40 shadow-sm">
                  <CardHeader className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck
                          className="h-5 w-5 text-primary"
                          aria-hidden="true"
                        />
                        <CardTitle className="text-xl font-semibold">
                          Welcome, {session.user.fullName}
                        </CardTitle>
                      </div>
                      <Badge variant="default">{session.user.roleName}</Badge>
                    </div>
                    <CardDescription>
                      Signed in as {session.user.email}
                      {session.user.employeeCode
                        ? ` · ${session.user.employeeCode}`
                        : ""}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-xs font-semibold text-muted-foreground uppercase">
                      Permitted Modules ({permittedModules.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {permittedModules.length > 0 ? (
                        permittedModules.map((mod) => (
                          <Badge key={mod} variant="secondary">
                            {mod.replace("_", " ")} (
                            {session.permissions[mod].scope})
                          </Badge>
                        ))
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          No modules are currently enabled for your role.
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
                </motion.div>
              </div>

              <div className="lg:col-span-5">
                <Card className="border-border bg-card shadow-2xs">
              <CardHeader className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Activity
                      className="h-5 w-5 text-primary"
                      aria-hidden="true"
                    />
                    <CardTitle className="text-xl font-semibold">
                      Platform Health Probe
                    </CardTitle>
                  </div>
                  <Badge variant={health?.ok ? "default" : "secondary"}>
                    {health === null
                      ? "Walking Skeleton"
                      : health.ok
                        ? "Healthy"
                        : "Degraded"}
                  </Badge>
                </div>
                <CardDescription>
                  Phase 1 foundation health probe for Neon Postgres and Upstash
                  Redis.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border bg-secondary/50 p-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Database className="h-4 w-4" aria-hidden="true" />
                        Neon Postgres
                      </span>
                      <Badge
                        variant={
                          health === null
                            ? "outline"
                            : health.db.connected
                              ? "default"
                              : "destructive"
                        }
                      >
                        {health === null
                          ? "Pending"
                          : health.db.connected
                            ? "Connected"
                            : "Error"}
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm text-foreground">
                      {health
                        ? `${health.db.rolesCount} roles · ${health.db.usersCount} users`
                        : "Click refresh to verify database"}
                    </p>
                  </div>

                  <div className="rounded-lg border border-border bg-secondary/50 p-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Server className="h-4 w-4" aria-hidden="true" />
                        Upstash Redis
                      </span>
                      <Badge
                        variant={
                          health === null
                            ? "outline"
                            : health.redis.connected
                              ? "default"
                              : "destructive"
                        }
                      >
                        {health === null
                          ? "Pending"
                          : health.redis.connected
                            ? "Connected"
                            : "Error"}
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm text-foreground">
                      {health
                        ? health.redis.connected
                          ? "Round-trip ping verified"
                          : (health.redis.error ?? "Connection failed")
                        : "Click refresh to verify cache"}
                    </p>
                  </div>
                </div>

                {health?.timestamp ? (
                  <p className="text-xs text-muted-foreground">
                    Last checked: {new Date(health.timestamp).toLocaleString()}
                  </p>
                ) : null}
              </CardContent>

              <CardFooter>
                <Button
                  type="button"
                  onClick={checkHealth}
                  disabled={loading}
                  className="min-h-[44px] w-full sm:w-auto"
                >
                  <RefreshCw
                    className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  {loading ? "Checking..." : "Refresh System Status"}
                </Button>
              </CardFooter>
                </Card>
              </div>
            </div>
          </div>
        );
      }}
    </AppShell>
  );
}
