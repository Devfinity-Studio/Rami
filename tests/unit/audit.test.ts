import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetCachedJson,
  mockSetCachedJson,
  mockDeleteCacheKey,
  mockDbWhere,
  mockDbInsertValues,
  mockDbInsertReturning,
  mockDbUpdateSet,
  mockDbUpdateReturning,
} = vi.hoisted(() => ({
  mockGetCachedJson: vi.fn(),
  mockSetCachedJson: vi.fn(),
  mockDeleteCacheKey: vi.fn(),
  mockDbWhere: vi.fn(),
  mockDbInsertValues: vi.fn(),
  mockDbInsertReturning: vi.fn(),
  mockDbUpdateSet: vi.fn(),
  mockDbUpdateReturning: vi.fn(),
}));

vi.mock("@/lib/redis", () => ({
  getCachedJson: mockGetCachedJson,
  setCachedJson: mockSetCachedJson,
  deleteCacheKey: mockDeleteCacheKey,
  rolePermissionsCacheKey: (roleId: string) => `cache:role_permissions:${roleId}`,
  userContextCacheKey: (userId: string) => `cache:user_ctx:${userId}`,
}));

vi.mock("@/server/db", () => {
  const makeSelectChain = () => {
    const chain = {
      from: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => {
        const promise = mockDbWhere();
        return {
          limit: () => ({
            offset: () => promise,
            then: (
              onFulfilled?: (value: unknown) => unknown,
              onRejected?: (reason: unknown) => unknown,
            ) => Promise.resolve(promise).then(onFulfilled, onRejected),
          }),
          orderBy: () => ({
            limit: () => ({
              offset: () => promise,
              then: (
                onFulfilled?: (value: unknown) => unknown,
                onRejected?: (reason: unknown) => unknown,
              ) => Promise.resolve(promise).then(onFulfilled, onRejected),
            }),
            then: (
              onFulfilled?: (value: unknown) => unknown,
              onRejected?: (reason: unknown) => unknown,
            ) => Promise.resolve(promise).then(onFulfilled, onRejected),
          }),
          then: (
            onFulfilled?: (value: unknown) => unknown,
            onRejected?: (reason: unknown) => unknown,
          ) => Promise.resolve(promise).then(onFulfilled, onRejected),
        };
      },
      orderBy: () => ({
        limit: () => ({
          offset: () => mockDbWhere(),
        }),
      }),
    };
    return chain;
  };

  return {
    db: {
      select: makeSelectChain,
      insert: () => ({
        values: (vals: unknown) => {
          mockDbInsertValues(vals);
          return {
            returning: mockDbInsertReturning,
          };
        },
      }),
      update: () => ({
        set: (vals: unknown) => {
          mockDbUpdateSet(vals);
          return {
            where: () => ({
              returning: mockDbUpdateReturning,
            }),
          };
        },
      }),
    },
  };
});

import { appRouter } from "@/server/api/root";
import type { AuthenticatedUserContext } from "@/server/auth/context";
import { buildDefaultPermissionMatrix } from "@/server/auth/rbac";
import { recordAuditEvent, type AuditAction } from "@/server/services/audit";

const ADMIN_USER: AuthenticatedUserContext = {
  id: "11111111-1111-4111-8111-111111111111",
  employeeCode: "EMP-001",
  email: "admin@rami.local",
  fullName: "System Admin",
  roleId: "22222222-2222-4222-8222-222222222222",
  roleName: "Super Admin",
  isSystemRole: true,
  status: "ACTIVE",
  tokenVersion: 1,
};

function createAdminCaller() {
  const adminMatrix = buildDefaultPermissionMatrix();
  adminMatrix.admin_rbac = {
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: true,
    canExport: true,
    scope: "all",
  };
  mockGetCachedJson.mockResolvedValue(adminMatrix);

  return appRouter.createCaller({
    req: new Request("http://localhost/api/trpc"),
    user: ADMIN_USER,
  });
}

describe("Audit service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("recordAuditEvent persists actorId, action, targetType, targetId, summary, and metadata JSON diff", async () => {
    const expectedRow = {
      id: "aaaa1111-1111-4111-8111-111111111111",
      actorId: ADMIN_USER.id,
      action: "ROLE_UPDATED",
      targetType: "role",
      targetId: "33333333-3333-4333-8333-333333333333",
      summary: 'Updated permissions for role "Supervisor"',
      metadata: {
        before: { payroll: { canView: false } },
        after: { payroll: { canView: true } },
      },
      createdAt: new Date(),
    };
    mockDbInsertReturning.mockResolvedValueOnce([expectedRow]);

    const result = await recordAuditEvent({
      actorId: ADMIN_USER.id,
      action: "ROLE_UPDATED",
      targetType: "role",
      targetId: "33333333-3333-4333-8333-333333333333",
      summary: 'Updated permissions for role "Supervisor"',
      metadata: {
        before: { payroll: { canView: false } },
        after: { payroll: { canView: true } },
      },
    });

    expect(mockDbInsertValues).toHaveBeenCalledWith({
      actorId: ADMIN_USER.id,
      action: "ROLE_UPDATED",
      targetType: "role",
      targetId: "33333333-3333-4333-8333-333333333333",
      summary: 'Updated permissions for role "Supervisor"',
      metadata: {
        before: { payroll: { canView: false } },
        after: { payroll: { canView: true } },
      },
    });
    expect(result).toEqual(expectedRow);
  });

  it("audit log entries for core security actions serialize cleanly with optional fields omitted", async () => {
    const actions: AuditAction[] = [
      "ROLE_CREATED",
      "ROLE_UPDATED",
      "ROLE_ASSIGNED",
      "ACCOUNT_SUSPENDED",
      "LOGIN_FAILED",
    ];

    for (const action of actions) {
      mockDbInsertReturning.mockResolvedValueOnce([
        {
          id: "bbbb1111-1111-4111-8111-111111111111",
          actorId: null,
          action,
          targetType: action === "LOGIN_FAILED" ? "auth" : "user",
          targetId: null,
          summary: `Event ${action}`,
          metadata: {},
          createdAt: new Date(),
        },
      ]);

      const created = await recordAuditEvent({
        action,
        targetType: action === "LOGIN_FAILED" ? "auth" : "user",
        summary: `Event ${action}`,
      });

      expect(created?.action).toBe(action);
      expect(() => JSON.stringify(created)).not.toThrow();
    }

    expect(mockDbInsertValues).toHaveBeenCalledTimes(actions.length);
  });
});

describe("employees.setStatus & audit.list routers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("employees.setStatus(SUSPENDED) increments tokenVersion, invalidates Redis user context, and logs ACCOUNT_SUSPENDED", async () => {
    const caller = createAdminCaller();
    const targetUserId = "77777777-7777-4777-8777-777777777777";

    mockDbWhere.mockResolvedValueOnce([
      {
        id: targetUserId,
        fullName: "Field Agent",
        email: "agent@rami.local",
        status: "ACTIVE",
        tokenVersion: 3,
      },
    ]);

    mockDbUpdateReturning.mockResolvedValueOnce([
      {
        id: targetUserId,
        employeeCode: "EMP-010",
        fullName: "Field Agent",
        email: "agent@rami.local",
        roleId: "88888888-8888-4888-8888-888888888888",
        status: "SUSPENDED",
        tokenVersion: 4,
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    mockDbInsertReturning.mockResolvedValueOnce([
      {
        id: "cccc1111-1111-4111-8111-111111111111",
        actorId: ADMIN_USER.id,
        action: "ACCOUNT_SUSPENDED",
        targetType: "user",
        targetId: targetUserId,
        summary: 'Suspended employee account "Field Agent"',
        metadata: {
          previousStatus: "ACTIVE",
          newStatus: "SUSPENDED",
          tokenVersion: 4,
        },
        createdAt: new Date(),
      },
    ]);

    const updated = await caller.employees.setStatus({
      userId: targetUserId,
      status: "SUSPENDED",
    });

    expect(updated.status).toBe("SUSPENDED");
    expect(updated.tokenVersion).toBe(4);
    expect(mockDbUpdateSet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "SUSPENDED",
        tokenVersion: expect.anything(),
      }),
    );
    expect(mockDeleteCacheKey).toHaveBeenCalledWith(
      `cache:user_ctx:${targetUserId}`,
    );
    expect(mockDbInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: ADMIN_USER.id,
        action: "ACCOUNT_SUSPENDED",
        targetType: "user",
        targetId: targetUserId,
      }),
    );
  });

  it("employees.setStatus rejects self-suspension with BAD_REQUEST", async () => {
    const caller = createAdminCaller();

    await expect(
      caller.employees.setStatus({
        userId: ADMIN_USER.id,
        status: "SUSPENDED",
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(mockDeleteCacheKey).not.toHaveBeenCalled();
  });

  it("audit.list supports action/targetType/actorId filtering and pagination", async () => {
    const caller = createAdminCaller();
    const now = new Date();
    const items = [
      {
        id: "dddd1111-1111-4111-8111-111111111111",
        actorId: ADMIN_USER.id,
        actorName: ADMIN_USER.fullName,
        actorEmail: ADMIN_USER.email,
        action: "ACCOUNT_SUSPENDED",
        targetType: "user",
        targetId: "77777777-7777-4777-8777-777777777777",
        summary: 'Suspended employee account "Field Agent"',
        metadata: { tokenVersion: 4 },
        createdAt: now,
      },
    ];

    mockDbWhere
      .mockResolvedValueOnce(items)
      .mockResolvedValueOnce([{ count: 1 }]);

    const res = await caller.audit.list({
      action: "ACCOUNT_SUSPENDED",
      targetType: "user",
      actorId: ADMIN_USER.id,
      page: 1,
      pageSize: 10,
    });

    expect(res).toEqual({
      items,
      total: 1,
      page: 1,
      pageSize: 10,
      totalPages: 1,
    });
  });
});
