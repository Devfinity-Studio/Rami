import { eq } from "drizzle-orm";
import {
  deleteCacheKey,
  getCachedJson,
  rolePermissionsCacheKey,
  setCachedJson,
} from "@/lib/redis";
import type { AuthenticatedUserContext } from "@/server/auth/context";
import { db } from "@/server/db";
import {
  RBAC_MODULES,
  rolePermissions,
  type RbacModule,
} from "@/server/db/schema";

export { RBAC_MODULES, type RbacModule };

export const RBAC_ACTIONS = [
  "view",
  "create",
  "edit",
  "delete",
  "export",
] as const;

export type RbacAction = (typeof RBAC_ACTIONS)[number];
export type RbacScope = "own" | "all";

export interface ModulePermission {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  scope: RbacScope;
}

export type RolePermissionMatrix = Record<RbacModule, ModulePermission>;

const ROLE_PERMISSIONS_TTL_SECONDS = 300;

export class RbacError extends Error {
  readonly code: "UNAUTHORIZED" | "FORBIDDEN";
  readonly status: 401 | 403;

  constructor(code: "UNAUTHORIZED" | "FORBIDDEN", message: string) {
    super(message);
    this.name = "RbacError";
    this.code = code;
    this.status = code === "UNAUTHORIZED" ? 401 : 403;
  }
}

export function buildDefaultPermissionMatrix(): RolePermissionMatrix {
  const matrix = {} as RolePermissionMatrix;
  for (const mod of RBAC_MODULES) {
    matrix[mod] = {
      canView: false,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canExport: false,
      scope: "own",
    };
  }
  return matrix;
}

export async function getRolePermissions(
  roleId: string,
): Promise<RolePermissionMatrix> {
  const cacheKey = rolePermissionsCacheKey(roleId);

  try {
    const cached = await getCachedJson<RolePermissionMatrix>(cacheKey);
    if (cached) {
      return cached;
    }
  } catch {
    // Fall back to Postgres if Redis throws
  }

  const rows = await db
    .select()
    .from(rolePermissions)
    .where(eq(rolePermissions.roleId, roleId));

  const matrix = buildDefaultPermissionMatrix();
  for (const row of rows) {
    matrix[row.module] = {
      canView: row.canView,
      canCreate: row.canCreate,
      canEdit: row.canEdit,
      canDelete: row.canDelete,
      canExport: row.canExport,
      scope: row.scope,
    };
  }

  try {
    await setCachedJson(cacheKey, matrix, ROLE_PERMISSIONS_TTL_SECONDS);
  } catch {
    // Ignore cache write failures; Postgres remains source of truth
  }

  return matrix;
}

export async function invalidateRolePermissions(roleId: string): Promise<void> {
  try {
    await deleteCacheKey(rolePermissionsCacheKey(roleId));
  } catch {
    // Best-effort invalidation
  }
}

const ACTION_FIELD_MAP: Record<RbacAction, keyof Omit<ModulePermission, "scope">> = {
  view: "canView",
  create: "canCreate",
  edit: "canEdit",
  delete: "canDelete",
  export: "canExport",
};

export function hasPermission(
  matrix: RolePermissionMatrix,
  module: RbacModule,
  action: RbacAction,
): boolean {
  const entry = matrix[module];
  if (!entry) return false;
  return Boolean(entry[ACTION_FIELD_MAP[action]]);
}

export interface RequirePermissionResult {
  allowed: true;
  user: AuthenticatedUserContext;
  ctx: AuthenticatedUserContext;
  permissions: RolePermissionMatrix;
  scope: RbacScope;
}

export async function requirePermission(
  authContext: AuthenticatedUserContext | null,
  module: RbacModule,
  action: RbacAction,
): Promise<RequirePermissionResult> {
  if (!authContext) {
    throw new RbacError("UNAUTHORIZED", "Authentication required.");
  }

  const permissions = await getRolePermissions(authContext.roleId);
  if (!hasPermission(permissions, module, action)) {
    throw new RbacError(
      "FORBIDDEN",
      "You do not have permission to view this resource. Contact your administrator if you need access.",
    );
  }

  return {
    allowed: true,
    user: authContext,
    ctx: authContext,
    permissions,
    scope: permissions[module]?.scope ?? "own",
  };
}
