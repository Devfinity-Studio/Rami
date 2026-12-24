import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import {
  getCachedJson,
  rolePermissionsCacheKey,
  setCachedJson,
} from "@/lib/redis";
import { getAuthContext } from "@/server/auth/context";
import { db } from "@/server/db";
import {
  RBAC_MODULES,
  rolePermissions,
  type RbacModule,
} from "@/server/db/schema";

export interface ModulePermissionState {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  scope: "own" | "all";
}

export type PermissionMatrix = Record<RbacModule, ModulePermissionState>;

function buildDefaultMatrix(): PermissionMatrix {
  const matrix = {} as PermissionMatrix;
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

async function resolveRolePermissions(roleId: string): Promise<PermissionMatrix> {
  const cacheKey = rolePermissionsCacheKey(roleId);
  const cached = await getCachedJson<PermissionMatrix>(cacheKey);
  if (cached) {
    return cached;
  }

  const rows = await db
    .select()
    .from(rolePermissions)
    .where(eq(rolePermissions.roleId, roleId));

  const matrix = buildDefaultMatrix();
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

  await setCachedJson(cacheKey, matrix, 300);
  return matrix;
}

export async function GET(req: Request) {
  const user = await getAuthContext(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const permissions = await resolveRolePermissions(user.roleId);

  return NextResponse.json({
    user: {
      id: user.id,
      employeeCode: user.employeeCode,
      email: user.email,
      fullName: user.fullName,
      roleId: user.roleId,
      roleName: user.roleName,
      isSystemRole: user.isSystemRole,
      status: user.status,
    },
    permissions,
  });
}
