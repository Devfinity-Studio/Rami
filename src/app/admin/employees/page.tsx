"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  UserCheck,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, type AppSessionData } from "@/components/layout/app-shell";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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

interface EmployeeItem {
  id: string;
  employeeCode: string | null;
  fullName: string;
  email: string;
  profilePhotoUrl: string | null;
  phone: string | null;
  workLocationType: string | null;
  roleId: string;
  supervisorId: string | null;
  roleName: string;
  isSystemRole: boolean;
  status: "ACTIVE" | "SUSPENDED";
  tokenVersion: number;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function EmployeesWorkspace({ session }: { session: AppSessionData }) {
  const router = useRouter();
  const canView = session.permissions.admin_rbac?.canView === true;
  const canCreate = session.permissions.admin_rbac?.canCreate === true;
  const canEdit = session.permissions.admin_rbac?.canEdit === true;

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Suspend / Reactivate confirmation state
  const [statusTarget, setStatusTarget] = useState<{
    employee: EmployeeItem;
    nextStatus: "ACTIVE" | "SUSPENDED";
  } | null>(null);

  const utils = trpc.useUtils();

  const rolesQuery = trpc.roles.list.useQuery(undefined, {
    enabled: canView,
  });

  const employeesQuery = trpc.employees.list.useQuery(
    {
      search: search.trim() || undefined,
      roleId: roleFilter !== "ALL" ? roleFilter : undefined,
      status:
        statusFilter === "ACTIVE" || statusFilter === "SUSPENDED"
          ? statusFilter
          : undefined,
    },
    {
      enabled: canView,
    },
  );

  const rolesList = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const employeesList = useMemo(
    () => (employeesQuery.data ?? []) as EmployeeItem[],
    [employeesQuery.data],
  );

  const hasActiveFilters =
    search.trim().length > 0 || roleFilter !== "ALL" || statusFilter !== "ALL";

  const setStatusMutation = trpc.employees.setStatus.useMutation({
    onSuccess: async (updated) => {
      toast.success(
        updated.status === "SUSPENDED"
          ? `Suspended "${updated.fullName}"`
          : `Reactivated "${updated.fullName}"`,
      );
      setStatusTarget(null);
      await utils.employees.list.invalidate();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[28px] font-semibold leading-tight tracking-tight">
            Employee Accounts
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage employee profiles, role assignments, and account access
            status.
          </p>
        </div>
        {canCreate && (
          <Button asChild className="min-h-[44px] gap-2">
            <Link href="/admin/employees/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Employee
            </Link>
          </Button>
        )}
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
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email, or employee code..."
                aria-label="Search employees"
                className="min-h-[44px] pl-9"
              />
            </div>

            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger
                aria-label="Filter by role"
                className="min-h-[44px]"
              >
                <SelectValue placeholder="All Roles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Roles</SelectItem>
                {rolesList.map((role) => (
                  <SelectItem key={role.id} value={role.id}>
                    {role.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger
                aria-label="Filter by status"
                className="min-h-[44px]"
              >
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="SUSPENDED">Suspended</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Directory */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-semibold">Directory</CardTitle>
          <CardDescription>
            {employeesQuery.isLoading
              ? "Loading employees..."
              : `${employeesList.length} employee${employeesList.length === 1 ? "" : "s"}`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {employeesQuery.isLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Loading employee accounts...</span>
            </div>
          ) : employeesList.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <h3 className="text-base font-semibold">No employees found</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Add an employee account or clear your search filters to see
                results.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px]"
                    onClick={() => {
                      setSearch("");
                      setRoleFilter("ALL");
                      setStatusFilter("ALL");
                    }}
                  >
                    Clear Filters
                  </Button>
                )}
                {canCreate && (
                  <Button asChild className="min-h-[44px] gap-2">
                    <Link href="/admin/employees/new">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add Employee
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs font-semibold">
                        Name
                      </TableHead>
                      <TableHead className="text-xs font-semibold">
                        Email
                      </TableHead>
                      <TableHead className="text-xs font-semibold">
                        Code
                      </TableHead>
                      <TableHead className="text-xs font-semibold">
                        Role
                      </TableHead>
                      <TableHead className="text-xs font-semibold">
                        Status
                      </TableHead>
                      {canEdit && (
                        <TableHead className="text-right text-xs font-semibold">
                          Actions
                        </TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {employeesList.map((emp) => {
                      const isSelf = emp.id === session.user.id;
                      const isSuspended = emp.status === "SUSPENDED";
                      return (
                        <TableRow
                          key={emp.id}
                          className="cursor-pointer transition-colors hover:bg-muted/50"
                          onClick={() =>
                            router.push(`/admin/employees/${emp.id}`)
                          }
                        >
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-3">
                              <Avatar className="h-9 w-9 shrink-0 border">
                                {emp.profilePhotoUrl && (
                                  <AvatarImage
                                    src={emp.profilePhotoUrl}
                                    alt={emp.fullName}
                                  />
                                )}
                                <AvatarFallback className="bg-indigo-100 text-xs font-semibold text-indigo-700">
                                  {emp.fullName
                                    .split(/\s+/)
                                    .map((p) => p[0])
                                    .join("")
                                    .slice(0, 2)
                                    .toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span>{emp.fullName}</span>
                                  {isSelf && (
                                    <span className="text-xs text-muted-foreground">
                                      (You)
                                    </span>
                                  )}
                                </div>
                                {emp.workLocationType && (
                                  <span className="text-[11px] text-muted-foreground">
                                    {emp.workLocationType === "REMOTE"
                                      ? "Remote"
                                      : emp.workLocationType === "HYBRID"
                                        ? "Hybrid"
                                        : "On-Site"}
                                  </span>
                                )}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {emp.email}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {emp.employeeCode || "—"}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary">{emp.roleName}</Badge>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={isSuspended ? "destructive" : "default"}
                            >
                              {isSuspended ? "Suspended" : "Active"}
                            </Badge>
                          </TableCell>
                          {canEdit && (
                            <TableCell
                              className="text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex justify-end gap-2">
                                <Button
                                  asChild
                                  variant="outline"
                                  size="sm"
                                  className="min-h-[44px]"
                                >
                                  <Link href={`/admin/employees/${emp.id}/edit`}>
                                    <Pencil
                                      className="mr-1.5 h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Edit
                                  </Link>
                                </Button>
                                {isSuspended ? (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="min-h-[44px]"
                                    onClick={() =>
                                      setStatusTarget({
                                        employee: emp,
                                        nextStatus: "ACTIVE",
                                      })
                                    }
                                  >
                                    <UserCheck
                                      className="mr-1.5 h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Reactivate
                                  </Button>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={isSelf}
                                    className="min-h-[44px] text-destructive hover:text-destructive"
                                    onClick={() =>
                                      setStatusTarget({
                                        employee: emp,
                                        nextStatus: "SUSPENDED",
                                      })
                                    }
                                  >
                                    <UserX
                                      className="mr-1.5 h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Suspend
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Card Stack */}
              <div className="space-y-3 md:hidden">
                {employeesList.map((emp) => {
                  const isSelf = emp.id === session.user.id;
                  const isSuspended = emp.status === "SUSPENDED";
                  return (
                    <Card
                      key={emp.id}
                      className="cursor-pointer transition-colors hover:border-primary/40"
                      onClick={() => router.push(`/admin/employees/${emp.id}`)}
                    >
                      <CardContent className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar className="h-10 w-10 shrink-0 border">
                              {emp.profilePhotoUrl && (
                                <AvatarImage
                                  src={emp.profilePhotoUrl}
                                  alt={emp.fullName}
                                />
                              )}
                              <AvatarFallback className="bg-indigo-100 text-xs font-semibold text-indigo-700">
                                {emp.fullName
                                  .split(/\s+/)
                                  .map((p) => p[0])
                                  .join("")
                                  .slice(0, 2)
                                  .toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <p className="truncate font-semibold">
                                {emp.fullName}
                                {isSelf && (
                                  <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                    (You)
                                  </span>
                                )}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">
                                {emp.email}
                              </p>
                              {emp.employeeCode && (
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  Code: {emp.employeeCode}
                                </p>
                              )}
                            </div>
                          </div>
                          <Badge
                            variant={isSuspended ? "destructive" : "default"}
                          >
                            {isSuspended ? "Suspended" : "Active"}
                          </Badge>
                        </div>

                        <div className="flex items-center gap-2">
                          <Badge variant="secondary">{emp.roleName}</Badge>
                        </div>

                        {canEdit && (
                          <div
                            className="flex gap-2 pt-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              asChild
                              variant="outline"
                              className="min-h-[44px] flex-1"
                            >
                              <Link href={`/admin/employees/${emp.id}/edit`}>
                                Edit
                              </Link>
                            </Button>
                            {isSuspended ? (
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-[44px] flex-1"
                                onClick={() =>
                                  setStatusTarget({
                                    employee: emp,
                                    nextStatus: "ACTIVE",
                                  })
                                }
                              >
                                Reactivate
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={isSelf}
                                className="min-h-[44px] flex-1 text-destructive"
                                onClick={() =>
                                  setStatusTarget({
                                    employee: emp,
                                    nextStatus: "SUSPENDED",
                                  })
                                }
                              >
                                Suspend
                              </Button>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Suspend / Reactivate Confirmation Dialog */}
      <Dialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => {
          if (!open) setStatusTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {statusTarget?.nextStatus === "SUSPENDED"
                ? `Suspend "${statusTarget.employee.fullName}"?`
                : `Reactivate "${statusTarget?.employee.fullName}"?`}
            </DialogTitle>
            <DialogDescription>
              {statusTarget?.nextStatus === "SUSPENDED"
                ? "This employee will be immediately signed out and blocked from accessing Rami until reactivated."
                : "This employee will regain access to Rami with their assigned role permissions."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setStatusTarget(null)}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={
                statusTarget?.nextStatus === "SUSPENDED"
                  ? "destructive"
                  : "default"
              }
              disabled={setStatusMutation.isPending}
              className="min-h-[44px]"
              onClick={() => {
                if (!statusTarget) return;
                setStatusMutation.mutate({
                  userId: statusTarget.employee.id,
                  status: statusTarget.nextStatus,
                });
              }}
            >
              {setStatusMutation.isPending
                ? "Updating..."
                : statusTarget?.nextStatus === "SUSPENDED"
                  ? "Suspend Account"
                  : "Reactivate Account"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminEmployeesPage() {
  return (
    <AppShell title="Employees">
      {(session) => <EmployeesWorkspace session={session} />}
    </AppShell>
  );
}
