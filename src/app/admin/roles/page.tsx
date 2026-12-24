"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Copy,
  Loader2,
  Pencil,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { trpc } from "@/lib/trpc/client";
import { RBAC_MODULES, type RbacModule } from "@/server/db/schema";

interface ModulePermission {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  scope: "own" | "all";
}

type RolePermissionMatrix = Record<RbacModule, ModulePermission>;

interface RoleItem {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  assignedCount: number;
  permissions: RolePermissionMatrix;
}

const MODULE_LABELS: Record<RbacModule, string> = {
  attendance: "Attendance",
  location: "Location",
  payroll: "Payroll",
  loans: "Loans",
  shares: "Shares",
  fleet: "Fleet",
  documents: "Documents",
  crm: "CRM",
  reports: "Reports",
  admin_rbac: "Admin/RBAC",
};

const PERMISSION_FLAGS: Array<{
  key: keyof Omit<ModulePermission, "scope">;
  label: string;
}> = [
  { key: "canView", label: "View" },
  { key: "canCreate", label: "Create" },
  { key: "canEdit", label: "Edit" },
  { key: "canDelete", label: "Delete" },
  { key: "canExport", label: "Export" },
];

function summarizeScope(matrix: RolePermissionMatrix): string {
  const enabled = RBAC_MODULES.filter((mod) => matrix[mod]?.canView);
  if (enabled.length === 0) return "No modules";
  const allScopeCount = enabled.filter(
    (mod) => matrix[mod]?.scope === "all",
  ).length;
  if (allScopeCount === enabled.length) {
    return `${enabled.length} modules (All)`;
  }
  if (allScopeCount === 0) {
    return `${enabled.length} modules (Own)`;
  }
  return `${enabled.length} modules (Mixed)`;
}

function cloneMatrix(matrix: RolePermissionMatrix): RolePermissionMatrix {
  const copy = {} as RolePermissionMatrix;
  for (const mod of RBAC_MODULES) {
    copy[mod] = { ...matrix[mod] };
  }
  return copy;
}

function RolesWorkspace({ session }: { session: AppSessionData }) {
  const canView = session.permissions.admin_rbac?.canView === true;
  const canCreate = session.permissions.admin_rbac?.canCreate === true;
  const canEdit = session.permissions.admin_rbac?.canEdit === true;
  const canDelete = session.permissions.admin_rbac?.canDelete === true;

  const utils = trpc.useUtils();
  const rolesQuery = trpc.roles.list.useQuery(undefined, {
    enabled: canView,
  });

  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftMatrix, setDraftMatrix] = useState<RolePermissionMatrix | null>(
    null,
  );
  const [pendingRoleSwitchId, setPendingRoleSwitchId] = useState<string | null>(
    null,
  );

  // Create dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");

  // Clone dialog state
  const [cloneSource, setCloneSource] = useState<RoleItem | null>(null);
  const [cloneName, setCloneName] = useState("");
  const [cloneDescription, setCloneDescription] = useState("");

  // Delete dialog state
  const [roleToDelete, setRoleToDelete] = useState<RoleItem | null>(null);

  const rolesList = useMemo(
    () => (rolesQuery.data ?? []) as RoleItem[],
    [rolesQuery.data],
  );

  const customRoles = useMemo(
    () => rolesList.filter((r) => !r.isSystem),
    [rolesList],
  );

  const selectedRole = useMemo(
    () => rolesList.find((r) => r.id === selectedRoleId) ?? null,
    [rolesList, selectedRoleId],
  );

  const applyRoleToDraft = useCallback((role: RoleItem) => {
    setSelectedRoleId(role.id);
    setDraftName(role.name);
    setDraftDescription(role.description ?? "");
    setDraftMatrix(cloneMatrix(role.permissions));
  }, []);

  useEffect(() => {
    if (rolesList.length > 0 && !selectedRoleId) {
      const first = rolesList[0];
      if (first) {
        applyRoleToDraft(first);
      }
    }
  }, [rolesList, selectedRoleId, applyRoleToDraft]);

  const hasUnsavedChanges = useMemo(() => {
    if (!selectedRole || !draftMatrix) return false;
    if (draftName !== selectedRole.name) return true;
    if ((draftDescription || "") !== (selectedRole.description ?? "")) {
      return true;
    }
    return (
      JSON.stringify(draftMatrix) !== JSON.stringify(selectedRole.permissions)
    );
  }, [selectedRole, draftMatrix, draftName, draftDescription]);

  const handleSelectRole = (role: RoleItem) => {
    if (role.id === selectedRoleId) return;
    if (hasUnsavedChanges) {
      setPendingRoleSwitchId(role.id);
      return;
    }
    applyRoleToDraft(role);
  };

  const confirmDiscardAndSwitch = () => {
    if (!pendingRoleSwitchId) return;
    const nextRole = rolesList.find((r) => r.id === pendingRoleSwitchId);
    setPendingRoleSwitchId(null);
    if (nextRole) {
      applyRoleToDraft(nextRole);
    }
  };

  const createMutation = trpc.roles.create.useMutation({
    onSuccess: async (created) => {
      toast.success(`Role "${created.name}" created`);
      setCreateOpen(false);
      setCreateName("");
      setCreateDescription("");
      await utils.roles.list.invalidate();
      applyRoleToDraft(created as RoleItem);
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const updateMutation = trpc.roles.update.useMutation({
    onSuccess: async (updated) => {
      toast.success(`Permissions saved for "${updated.name}"`);
      await utils.roles.list.invalidate();
      if (selectedRole) {
        setDraftName(updated.name);
        setDraftDescription(updated.description ?? "");
        setDraftMatrix(cloneMatrix(updated.permissions as RolePermissionMatrix));
      }
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const cloneMutation = trpc.roles.clone.useMutation({
    onSuccess: async (cloned) => {
      toast.success(`Cloned role as "${cloned.name}"`);
      setCloneSource(null);
      setCloneName("");
      setCloneDescription("");
      await utils.roles.list.invalidate();
      applyRoleToDraft(cloned as RoleItem);
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const deleteMutation = trpc.roles.delete.useMutation({
    onSuccess: async (res) => {
      toast.success("Role deleted");
      setRoleToDelete(null);
      await utils.roles.list.invalidate();
      if (selectedRoleId === res.deletedId) {
        setSelectedRoleId(null);
        setDraftMatrix(null);
      }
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

  const togglePermission = (
    mod: RbacModule,
    key: keyof Omit<ModulePermission, "scope">,
    checked: boolean,
  ) => {
    if (!draftMatrix || !canEdit) return;
    setDraftMatrix({
      ...draftMatrix,
      [mod]: {
        ...draftMatrix[mod],
        [key]: checked,
      },
    });
  };

  const changeScope = (mod: RbacModule, scope: "own" | "all") => {
    if (!draftMatrix || !canEdit) return;
    setDraftMatrix({
      ...draftMatrix,
      [mod]: {
        ...draftMatrix[mod],
        scope,
      },
    });
  };

  const handleSavePermissions = () => {
    if (!selectedRole || !draftMatrix) return;
    updateMutation.mutate({
      id: selectedRole.id,
      name: selectedRole.isSystem ? undefined : draftName.trim(),
      description: draftDescription.trim() || null,
      permissions: draftMatrix,
    });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[28px] font-semibold leading-tight tracking-tight">
            Access Control
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage roles, module permissions, and data scopes. Updates apply
            immediately across all active sessions.
          </p>
        </div>
        {canCreate && (
          <Button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="min-h-[44px] gap-2"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Role
          </Button>
        )}
      </div>

      {/* Empty Custom Roles Banner */}
      {!rolesQuery.isLoading && customRoles.length === 0 && (
        <Card className="border-dashed">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              No custom roles configured
            </CardTitle>
            <CardDescription>
              Create a role to define module permissions and data scope for your
              team.
            </CardDescription>
          </CardHeader>
          {canCreate && (
            <CardContent>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(true)}
                className="min-h-[44px] gap-2"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Role
              </Button>
            </CardContent>
          )}
        </Card>
      )}

      {/* Role List */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-semibold">Roles</CardTitle>
          <CardDescription>
            Select a role to configure its per-module permissions and data
            scope.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {rolesQuery.isLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Loading roles...</span>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs font-semibold">
                        Role Name
                      </TableHead>
                      <TableHead className="text-xs font-semibold">
                        Assigned Users
                      </TableHead>
                      <TableHead className="text-xs font-semibold">
                        Scope Summary
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rolesList.map((role) => {
                      const isSelected = role.id === selectedRoleId;
                      return (
                        <TableRow
                          key={role.id}
                          data-state={isSelected ? "selected" : undefined}
                          className="cursor-pointer"
                          onClick={() => handleSelectRole(role)}
                        >
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-2">
                              <ShieldCheck
                                className="h-4 w-4 text-primary"
                                aria-hidden="true"
                              />
                              <span>{role.name}</span>
                              {role.isSystem && (
                                <Badge variant="secondary">System</Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>{role.assignedCount}</TableCell>
                          <TableCell className="text-muted-foreground">
                            {summarizeScope(role.permissions)}
                          </TableCell>
                          <TableCell
                            className="text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                variant={isSelected ? "default" : "outline"}
                                size="sm"
                                className="min-h-[44px]"
                                onClick={() => handleSelectRole(role)}
                              >
                                <Pencil
                                  className="mr-1.5 h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Edit
                              </Button>
                              {canCreate && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="min-h-[44px]"
                                  onClick={() => {
                                    setCloneSource(role);
                                    setCloneName(`${role.name} Copy`);
                                    setCloneDescription(
                                      role.description ?? "",
                                    );
                                  }}
                                >
                                  <Copy
                                    className="mr-1.5 h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Clone
                                </Button>
                              )}
                              {canDelete && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={
                                    role.isSystem || role.assignedCount > 0
                                  }
                                  className="min-h-[44px] text-destructive hover:text-destructive"
                                  onClick={() => setRoleToDelete(role)}
                                >
                                  <Trash2
                                    className="mr-1.5 h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Delete
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Card Stack */}
              <div className="space-y-3 md:hidden">
                {rolesList.map((role) => {
                  const isSelected = role.id === selectedRoleId;
                  return (
                    <Card
                      key={role.id}
                      className={
                        isSelected ? "border-primary ring-1 ring-primary" : ""
                      }
                    >
                      <CardContent className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{role.name}</span>
                              {role.isSystem && (
                                <Badge variant="secondary">System</Badge>
                              )}
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {role.assignedCount} assigned ·{" "}
                              {summarizeScope(role.permissions)}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant={isSelected ? "default" : "outline"}
                            className="min-h-[44px] flex-1"
                            onClick={() => handleSelectRole(role)}
                          >
                            Edit
                          </Button>
                          {canCreate && (
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-[44px] flex-1"
                              onClick={() => {
                                setCloneSource(role);
                                setCloneName(`${role.name} Copy`);
                                setCloneDescription(role.description ?? "");
                              }}
                            >
                              Clone
                            </Button>
                          )}
                          {canDelete && (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={role.isSystem || role.assignedCount > 0}
                              className="min-h-[44px] text-destructive"
                              onClick={() => setRoleToDelete(role)}
                            >
                              Delete
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Permission Matrix Editor */}
      {selectedRole && draftMatrix && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-xl font-semibold">
                Role Permissions: {selectedRole.name}
              </CardTitle>
              <CardDescription>
                Configure view, create, edit, delete, export, and record scope
                for each module.
              </CardDescription>
            </div>
            {canEdit && (
              <Button
                type="button"
                disabled={updateMutation.isPending || !hasUnsavedChanges}
                onClick={handleSavePermissions}
                className="min-h-[44px] gap-2"
              >
                {updateMutation.isPending ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                Save Role Permissions
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Role Name & Description */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="role-name" className="text-xs font-semibold">
                  Role Name
                </Label>
                <Input
                  id="role-name"
                  value={draftName}
                  disabled={!canEdit || selectedRole.isSystem}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-2">
                <Label
                  htmlFor="role-description"
                  className="text-xs font-semibold"
                >
                  Description
                </Label>
                <Input
                  id="role-description"
                  value={draftDescription}
                  disabled={!canEdit}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  placeholder="Optional summary of responsibilities"
                  className="min-h-[44px]"
                />
              </div>
            </div>

            {/* Desktop Permission Matrix Table */}
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs font-semibold">
                      Module
                    </TableHead>
                    {PERMISSION_FLAGS.map((flag) => (
                      <TableHead
                        key={flag.key}
                        className="text-center text-xs font-semibold"
                      >
                        {flag.label}
                      </TableHead>
                    ))}
                    <TableHead className="w-[140px] text-xs font-semibold">
                      Scope
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {RBAC_MODULES.map((mod) => {
                    const perm = draftMatrix[mod];
                    return (
                      <TableRow key={mod}>
                        <TableCell className="font-medium">
                          {MODULE_LABELS[mod]}
                        </TableCell>
                        {PERMISSION_FLAGS.map((flag) => (
                          <TableCell key={flag.key} className="text-center">
                            <div className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center">
                              <Switch
                                aria-label={`${MODULE_LABELS[mod]} ${flag.label}`}
                                checked={perm[flag.key]}
                                disabled={!canEdit}
                                onCheckedChange={(checked) =>
                                  togglePermission(mod, flag.key, checked)
                                }
                              />
                            </div>
                          </TableCell>
                        ))}
                        <TableCell>
                          <Select
                            value={perm.scope}
                            disabled={!canEdit}
                            onValueChange={(val: "own" | "all") =>
                              changeScope(mod, val)
                            }
                          >
                            <SelectTrigger
                              aria-label={`${MODULE_LABELS[mod]} Scope`}
                              className="min-h-[44px]"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="own">Own</SelectItem>
                              <SelectItem value="all">All</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Permission Matrix Cards */}
            <div className="space-y-3 md:hidden">
              {RBAC_MODULES.map((mod) => {
                const perm = draftMatrix[mod];
                return (
                  <Card key={mod}>
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base font-semibold">
                          {MODULE_LABELS[mod]}
                        </CardTitle>
                        <Select
                          value={perm.scope}
                          disabled={!canEdit}
                          onValueChange={(val: "own" | "all") =>
                            changeScope(mod, val)
                          }
                        >
                          <SelectTrigger
                            aria-label={`${MODULE_LABELS[mod]} Scope`}
                            className="min-h-[44px] w-[110px]"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="own">Own</SelectItem>
                            <SelectItem value="all">All</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 gap-2 pt-0">
                      {PERMISSION_FLAGS.map((flag) => (
                        <label
                          key={flag.key}
                          className="flex min-h-[44px] items-center justify-between rounded-md border border-border px-3 text-sm"
                        >
                          <span>{flag.label}</span>
                          <Switch
                            aria-label={`${MODULE_LABELS[mod]} ${flag.label}`}
                            checked={perm[flag.key]}
                            disabled={!canEdit}
                            onCheckedChange={(checked) =>
                              togglePermission(mod, flag.key, checked)
                            }
                          />
                        </label>
                      ))}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Create Role Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Role</DialogTitle>
            <DialogDescription>
              Create a new custom role and configure its module permissions.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="create-role-name" className="text-xs font-semibold">
                Role Name
              </Label>
              <Input
                id="create-role-name"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="e.g., Field Supervisor"
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-2">
              <Label
                htmlFor="create-role-desc"
                className="text-xs font-semibold"
              >
                Description
              </Label>
              <Input
                id="create-role-desc"
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                placeholder="Optional description"
                className="min-h-[44px]"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                createMutation.isPending || createName.trim().length < 2
              }
              onClick={() =>
                createMutation.mutate({
                  name: createName.trim(),
                  description: createDescription.trim() || null,
                })
              }
              className="min-h-[44px]"
            >
              {createMutation.isPending ? "Creating..." : "Create Role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Clone Role Dialog */}
      <Dialog
        open={Boolean(cloneSource)}
        onOpenChange={(open) => {
          if (!open) setCloneSource(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clone Role</DialogTitle>
            <DialogDescription>
              Copy all module permissions and scopes from &quot;
              {cloneSource?.name}&quot;.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="clone-role-name" className="text-xs font-semibold">
                New Role Name
              </Label>
              <Input
                id="clone-role-name"
                value={cloneName}
                onChange={(e) => setCloneName(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="clone-role-desc" className="text-xs font-semibold">
                Description
              </Label>
              <Input
                id="clone-role-desc"
                value={cloneDescription}
                onChange={(e) => setCloneDescription(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCloneSource(null)}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={cloneMutation.isPending || cloneName.trim().length < 2}
              onClick={() => {
                if (!cloneSource) return;
                cloneMutation.mutate({
                  sourceRoleId: cloneSource.id,
                  name: cloneName.trim(),
                  description: cloneDescription.trim() || null,
                });
              }}
              className="min-h-[44px]"
            >
              {cloneMutation.isPending ? "Cloning..." : "Clone Role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Role Confirmation Dialog */}
      <Dialog
        open={Boolean(roleToDelete)}
        onOpenChange={(open) => {
          if (!open) setRoleToDelete(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete role &quot;{roleToDelete?.name}&quot;?
            </DialogTitle>
            <DialogDescription>
              This role will be permanently removed. Reassign any affected
              employees before deleting.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRoleToDelete(null)}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (!roleToDelete) return;
                deleteMutation.mutate({ id: roleToDelete.id });
              }}
              className="min-h-[44px]"
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete Role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unsaved Changes Guard Dialog */}
      <Dialog
        open={Boolean(pendingRoleSwitchId)}
        onOpenChange={(open) => {
          if (!open) setPendingRoleSwitchId(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard unsaved permission changes?</DialogTitle>
            <DialogDescription>
              You have unsaved edits to &quot;{selectedRole?.name}&quot;.
              Switching roles will discard those changes.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingRoleSwitchId(null)}
              className="min-h-[44px]"
            >
              Stay on Current Role
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmDiscardAndSwitch}
              className="min-h-[44px]"
            >
              Discard Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminRolesPage() {
  return (
    <AppShell title="Access Control">
      {(session) => <RolesWorkspace session={session} />}
    </AppShell>
  );
}
