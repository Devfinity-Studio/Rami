import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetCachedJson,
  mockSetCachedJson,
  mockDeleteCacheKey,
  mockDbWhere,
  mockDbInsertReturning,
  mockDbUpdateReturning,
  mockDbDeleteWhere,
  mockRecordAuditEvent,
} = vi.hoisted(() => ({
  mockGetCachedJson: vi.fn(),
  mockSetCachedJson: vi.fn(),
  mockDeleteCacheKey: vi.fn(),
  mockDbWhere: vi.fn(),
  mockDbInsertReturning: vi.fn(),
  mockDbUpdateReturning: vi.fn(),
  mockDbDeleteWhere: vi.fn(),
  mockRecordAuditEvent: vi.fn(),
}));

vi.mock("@/lib/redis", () => ({
  getCachedJson: mockGetCachedJson,
  setCachedJson: mockSetCachedJson,
  deleteCacheKey: mockDeleteCacheKey,
  rolePermissionsCacheKey: (roleId: string) => `cache:role_permissions:${roleId}`,
  userContextCacheKey: (userId: string) => `cache:user_ctx:${userId}`,
}));

vi.mock("@/server/db", () => {
  const tx = {
    insert: () => ({
      values: () => ({
        returning: mockDbInsertReturning,
        onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
      }),
    }),
    update: () => ({
      set: () => ({
        where: () => ({
          returning: mockDbUpdateReturning,
        }),
      }),
    }),
  };

  return {
    db: {
      select: () => ({
        from: () => ({
          where: () => {
            const promise = mockDbWhere();
            return {
              limit: () => promise,
              then: (
                onFulfilled?: (value: unknown) => unknown,
                onRejected?: (reason: unknown) => unknown,
              ) => Promise.resolve(promise).then(onFulfilled, onRejected),
            };
          },
        }),
      }),
      delete: () => ({
        where: mockDbDeleteWhere,
      }),
      transaction: async <T>(fn: (arg: typeof tx) => Promise<T>) => fn(tx),
    },
  };
});

vi.mock("@/server/services/audit", () => ({
  recordAuditEvent: mockRecordAuditEvent,
}));

import type { AuthenticatedUserContext } from "@/server/auth/context";
import {
  RBAC_ACTIONS,
  RBAC_MODULES,
  RbacError,
  buildDefaultPermissionMatrix,
  getRolePermissions,
  hasPermission,
  invalidateRolePermissions,
  requirePermission,
} from "@/server/auth/rbac";
import { appRouter } from "@/server/api/root";

const SAMPLE_USER: AuthenticatedUserContext = {
  id: "11111111-1111-4111-8111-111111111111",
  employeeCode: "EMP-001",
  email: "manager@rami.local",
  fullName: "Operations Manager",
  roleId: "33333333-3333-4333-8333-333333333333",
  roleName: "Operations Manager",
  isSystemRole: false,
  status: "ACTIVE",
  tokenVersion: 1,
};

describe("RBAC engine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hasPermission checks all 5 actions across all 10 modules", () => {
    expect(RBAC_MODULES).toHaveLength(10);
    expect(RBAC_ACTIONS).toEqual(["view", "create", "edit", "delete", "export"]);

    const matrix = buildDefaultPermissionMatrix();
    for (const mod of RBAC_MODULES) {
      for (const action of RBAC_ACTIONS) {
        expect(hasPermission(matrix, mod, action)).toBe(false);
      }
    }

    matrix.payroll.canView = true;
    matrix.payroll.canExport = true;
    matrix.fleet.canCreate = true;
    matrix.crm.canEdit = true;
    matrix.admin_rbac.canDelete = true;

    expect(hasPermission(matrix, "payroll", "view")).toBe(true);
    expect(hasPermission(matrix, "payroll", "export")).toBe(true);
    expect(hasPermission(matrix, "payroll", "delete")).toBe(false);
    expect(hasPermission(matrix, "fleet", "create")).toBe(true);
    expect(hasPermission(matrix, "crm", "edit")).toBe(true);
    expect(hasPermission(matrix, "admin_rbac", "delete")).toBe(true);
  });

  it("getRolePermissions returns cached matrix on Redis hit without querying DB", async () => {
    const cachedMatrix = buildDefaultPermissionMatrix();
    cachedMatrix.attendance.canView = true;
    cachedMatrix.attendance.scope = "all";
    mockGetCachedJson.mockResolvedValueOnce(cachedMatrix);

    const result = await getRolePermissions(SAMPLE_USER.roleId);

    expect(result).toEqual(cachedMatrix);
    expect(mockGetCachedJson).toHaveBeenCalledWith(
      `cache:role_permissions:${SAMPLE_USER.roleId}`,
    );
    expect(mockDbWhere).not.toHaveBeenCalled();
  });

  it("getRolePermissions queries DB and populates Redis on cache miss", async () => {
    mockGetCachedJson.mockResolvedValueOnce(null);
    mockDbWhere.mockResolvedValueOnce([
      {
        roleId: SAMPLE_USER.roleId,
        module: "crm",
        canView: true,
        canCreate: true,
        canEdit: false,
        canDelete: false,
        canExport: true,
        scope: "all",
      },
    ]);

    const result = await getRolePermissions(SAMPLE_USER.roleId);

    expect(result.crm).toEqual({
      canView: true,
      canCreate: true,
      canEdit: false,
      canDelete: false,
      canExport: true,
      scope: "all",
    });
    expect(result.payroll.canView).toBe(false);
    expect(result.payroll.scope).toBe("own");
    expect(mockSetCachedJson).toHaveBeenCalledWith(
      `cache:role_permissions:${SAMPLE_USER.roleId}`,
      result,
      300,
    );
  });

  it("getRolePermissions falls back to DB when Redis throws", async () => {
    mockGetCachedJson.mockRejectedValueOnce(new Error("Redis connection error"));
    mockDbWhere.mockResolvedValueOnce([
      {
        roleId: SAMPLE_USER.roleId,
        module: "fleet",
        canView: true,
        canCreate: false,
        canEdit: true,
        canDelete: false,
        canExport: false,
        scope: "own",
      },
    ]);

    const result = await getRolePermissions(SAMPLE_USER.roleId);

    expect(result.fleet.canView).toBe(true);
    expect(result.fleet.canEdit).toBe(true);
    expect(result.fleet.scope).toBe("own");
  });

  it("requirePermission throws 401 UNAUTHORIZED when user is null", async () => {
    await expect(
      requirePermission(null, "admin_rbac", "view"),
    ).rejects.toMatchObject({
      name: "RbacError",
      code: "UNAUTHORIZED",
      status: 401,
    });
  });

  it("requirePermission throws 403 FORBIDDEN when permission is denied", async () => {
    const matrix = buildDefaultPermissionMatrix();
    matrix.attendance.canView = true;
    mockGetCachedJson.mockResolvedValueOnce(matrix);

    let caught: unknown;
    try {
      await requirePermission(SAMPLE_USER, "payroll", "edit");
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(RbacError);
    expect(caught).toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
  });

  it("requirePermission returns allowed context and scope when permitted", async () => {
    const matrix = buildDefaultPermissionMatrix();
    matrix.admin_rbac.canView = true;
    matrix.admin_rbac.scope = "all";
    mockGetCachedJson.mockResolvedValueOnce(matrix);

    const result = await requirePermission(SAMPLE_USER, "admin_rbac", "view");

    expect(result.allowed).toBe(true);
    expect(result.user).toEqual(SAMPLE_USER);
    expect(result.ctx).toEqual(SAMPLE_USER);
    expect(result.scope).toBe("all");
    expect(result.permissions.admin_rbac.canView).toBe(true);
  });

  it("invalidateRolePermissions deletes cache:role_permissions:<roleId>", async () => {
    mockDeleteCacheKey.mockResolvedValueOnce(true);

    await invalidateRolePermissions("role-123");

    expect(mockDeleteCacheKey).toHaveBeenCalledWith(
      "cache:role_permissions:role-123",
    );
  });
});

describe("roles tRPC router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function createCaller(user: AuthenticatedUserContext | null) {
    return appRouter.createCaller({
      req: new Request("http://localhost/api/trpc"),
      user,
    });
  }

  it("roles.update invalidates Redis cache and records ROLE_UPDATED audit log", async () => {
    const adminMatrix = buildDefaultPermissionMatrix();
    adminMatrix.admin_rbac = {
      canView: true,
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canExport: true,
      scope: "all",
    };
    mockGetCachedJson.mockResolvedValueOnce(adminMatrix);

    const targetRoleId = "44444444-4444-4444-8444-444444444444";
    mockDbWhere
      // 1. existing role lookup
      .mockResolvedValueOnce([
        {
          id: targetRoleId,
          name: "Field Lead",
          description: "Old desc",
          isSystem: false,
        },
      ])
      // 2. previous permissions lookup
      .mockResolvedValueOnce([]);

    mockDbUpdateReturning.mockResolvedValueOnce([
      {
        id: targetRoleId,
        name: "Field Lead",
        description: "Updated desc",
        isSystem: false,
      },
    ]);

    const caller = createCaller(SAMPLE_USER);
    const updatedMatrix = buildDefaultPermissionMatrix();
    updatedMatrix.attendance.canView = true;

    const result = await caller.roles.update({
      id: targetRoleId,
      description: "Updated desc",
      permissions: updatedMatrix,
    });

    expect(result.name).toBe("Field Lead");
    expect(mockDeleteCacheKey).toHaveBeenCalledWith(
      `cache:role_permissions:${targetRoleId}`,
    );
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: SAMPLE_USER.id,
        action: "ROLE_UPDATED",
        targetType: "role",
        targetId: targetRoleId,
      }),
    );
  });

  it("roles.delete rejects system roles with CONFLICT", async () => {
    const adminMatrix = buildDefaultPermissionMatrix();
    adminMatrix.admin_rbac.canDelete = true;
    mockGetCachedJson.mockResolvedValueOnce(adminMatrix);

    const systemRoleId = "55555555-5555-4555-8555-555555555555";
    mockDbWhere.mockResolvedValueOnce([
      {
        id: systemRoleId,
        name: "Super Admin",
        description: "System role",
        isSystem: true,
      },
    ]);

    const caller = createCaller(SAMPLE_USER);
    await expect(
      caller.roles.delete({ id: systemRoleId }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(mockDbDeleteWhere).not.toHaveBeenCalled();
  });

  it("roles.delete rejects roles with assigned users and invalidates cache on valid delete", async () => {
    const adminMatrix = buildDefaultPermissionMatrix();
    adminMatrix.admin_rbac.canDelete = true;
    mockGetCachedJson.mockResolvedValue(adminMatrix);

    const customRoleId = "66666666-6666-4666-8666-666666666666";
    // First call: assignedCount = 2 -> CONFLICT
    mockDbWhere
      .mockResolvedValueOnce([
        {
          id: customRoleId,
          name: "Driver",
          description: null,
          isSystem: false,
        },
      ])
      .mockResolvedValueOnce([{ count: 2 }]);

    const caller = createCaller(SAMPLE_USER);
    await expect(
      caller.roles.delete({ id: customRoleId }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
    });

    // Second call: assignedCount = 0 -> deletes & invalidates cache
    mockDbWhere
      .mockResolvedValueOnce([
        {
          id: customRoleId,
          name: "Driver",
          description: null,
          isSystem: false,
        },
      ])
      .mockResolvedValueOnce([{ count: 0 }]);

    const res = await caller.roles.delete({ id: customRoleId });
    expect(res).toEqual({ deletedId: customRoleId });
    expect(mockDeleteCacheKey).toHaveBeenCalledWith(
      `cache:role_permissions:${customRoleId}`,
    );
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ROLE_DELETED",
        targetId: customRoleId,
      }),
    );
  });
});
