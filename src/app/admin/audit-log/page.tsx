"use client";

import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Loader2,
  Search,
  ShieldAlert,
} from "lucide-react";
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
import { trpc } from "@/lib/trpc/client";

const AUDIT_ACTIONS = [
  "ROLE_CREATED",
  "ROLE_UPDATED",
  "ROLE_CLONED",
  "ROLE_DELETED",
  "ROLE_ASSIGNED",
  "ACCOUNT_CREATED",
  "ACCOUNT_UPDATED",
  "ACCOUNT_SUSPENDED",
  "ACCOUNT_REACTIVATED",
  "LOGIN_SUCCESS",
  "LOGIN_FAILED",
  "SENSITIVE_OVERRIDE",
] as const;

interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: Date | string;
}

function formatTimestamp(value: Date | string, compact = false): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  if (compact) {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  }
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(", ", " ");
}

function actionBadgeVariant(
  action: string,
): "default" | "secondary" | "destructive" | "outline" {
  if (
    action === "ACCOUNT_SUSPENDED" ||
    action === "ROLE_DELETED" ||
    action === "LOGIN_FAILED"
  ) {
    return "destructive";
  }
  if (
    action === "ROLE_CREATED" ||
    action === "ROLE_UPDATED" ||
    action === "ROLE_ASSIGNED"
  ) {
    return "default";
  }
  return "secondary";
}

function AuditLogWorkspace({ session }: { session: AppSessionData }) {
  const canView = session.permissions.admin_rbac?.canView === true;

  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [targetTypeFilter, setTargetTypeFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntry | null>(
    null,
  );

  const auditQuery = trpc.audit.list.useQuery(
    {
      search: search.trim() || undefined,
      action: actionFilter !== "ALL" ? actionFilter : undefined,
      targetType: targetTypeFilter !== "ALL" ? targetTypeFilter : undefined,
      page,
      pageSize: 25,
    },
    {
      enabled: canView,
    },
  );

  const items = useMemo(
    () => (auditQuery.data?.items ?? []) as AuditLogEntry[],
    [auditQuery.data],
  );
  const total = auditQuery.data?.total ?? 0;
  const totalPages = auditQuery.data?.totalPages ?? 1;

  if (!canView) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-destructive">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            Permission Denied
          </CardTitle>
          <CardDescription>
            You do not have permission to view this resource. Contact your
            administrator if you need access.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h2 className="text-[28px] font-semibold leading-tight tracking-tight">
          Security Audit Log
        </h2>
        <p className="text-sm text-muted-foreground">
          Read-only trail of role changes, permission updates, account
          suspensions, and authentication events.
        </p>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search audit event summaries..."
                aria-label="Search audit events"
                className="min-h-[44px] pl-9"
              />
            </div>

            <Select
              value={actionFilter}
              onValueChange={(val) => {
                setActionFilter(val);
                setPage(1);
              }}
            >
              <SelectTrigger
                aria-label="Filter by action"
                className="min-h-[44px]"
              >
                <SelectValue placeholder="All Actions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Actions</SelectItem>
                {AUDIT_ACTIONS.map((act) => (
                  <SelectItem key={act} value={act}>
                    {act}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={targetTypeFilter}
              onValueChange={(val) => {
                setTargetTypeFilter(val);
                setPage(1);
              }}
            >
              <SelectTrigger
                aria-label="Filter by target type"
                className="min-h-[44px]"
              >
                <SelectValue placeholder="All Targets" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Targets</SelectItem>
                <SelectItem value="role">Role</SelectItem>
                <SelectItem value="user">User</SelectItem>
                <SelectItem value="auth">Auth</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Feed */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-semibold">Audit Events</CardTitle>
          <CardDescription>
            {auditQuery.isLoading
              ? "Loading audit events..."
              : `${total} event${total === 1 ? "" : "s"} recorded`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {auditQuery.isLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Loading audit log...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <h3 className="text-base font-semibold">
                No audit events recorded
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Role changes, permission updates, and account suspensions will
                appear here automatically.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs font-semibold">
                        Timestamp
                      </TableHead>
                      <TableHead className="text-xs font-semibold">
                        Actor
                      </TableHead>
                      <TableHead className="text-xs font-semibold">
                        Action
                      </TableHead>
                      <TableHead className="text-xs font-semibold">
                        Summary
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold">
                        Metadata
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {formatTimestamp(entry.createdAt)}
                        </TableCell>
                        <TableCell>
                          {entry.actorName ? (
                            <div>
                              <p className="text-sm font-medium">
                                {entry.actorName}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {entry.actorEmail}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              System / Anonymous
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={actionBadgeVariant(entry.action)}>
                            {entry.action}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-md text-sm">
                          {entry.summary}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="min-h-[44px]"
                            onClick={() => setSelectedEntry(entry)}
                          >
                            <Code2
                              className="mr-1.5 h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Inspect
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Card Stack */}
              <div className="space-y-3 md:hidden">
                {items.map((entry) => (
                  <Card key={entry.id}>
                    <CardContent className="space-y-2.5 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={actionBadgeVariant(entry.action)}>
                          {entry.action}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {formatTimestamp(entry.createdAt, true)}
                        </span>
                      </div>
                      <p className="text-sm">{entry.summary}</p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="truncate text-xs text-muted-foreground">
                          {entry.actorName ?? "System / Anonymous"}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[44px]"
                          onClick={() => setSelectedEntry(entry)}
                        >
                          Inspect
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Pagination */}
              <div className="flex flex-col items-center justify-between gap-3 border-t pt-4 sm:flex-row">
                <p className="text-xs text-muted-foreground">
                  Page {page} of {totalPages} ({total} total)
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="min-h-[44px] gap-1"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="min-h-[44px] gap-1"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Metadata Diff Dialog */}
      <Dialog
        open={Boolean(selectedEntry)}
        onOpenChange={(open) => {
          if (!open) setSelectedEntry(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selectedEntry?.action}</DialogTitle>
            <DialogDescription>{selectedEntry?.summary}</DialogDescription>
          </DialogHeader>
          {selectedEntry && (
            <div className="space-y-3 py-2 text-sm">
              <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-foreground">Target:</span>{" "}
                  {selectedEntry.targetType} ({selectedEntry.targetId ?? "N/A"})
                </div>
                <div>
                  <span className="font-semibold text-foreground">
                    Timestamp:
                  </span>{" "}
                  {formatTimestamp(selectedEntry.createdAt)}
                </div>
              </div>
              <pre className="max-h-[360px] overflow-auto rounded-md border bg-muted p-4 text-xs">
                {JSON.stringify(selectedEntry.metadata ?? {}, null, 2)}
              </pre>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedEntry(null)}
              className="min-h-[44px]"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminAuditLogPage() {
  return (
    <AppShell title="Audit Log">
      {(session) => <AuditLogWorkspace session={session} />}
    </AppShell>
  );
}
