import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetCachedJson, mockSelectQueue } = vi.hoisted(() => ({
  mockGetCachedJson: vi.fn(),
  mockSelectQueue: [] as unknown[][],
}));

vi.mock("@/lib/redis", () => ({
  getCachedJson: mockGetCachedJson,
  setCachedJson: vi.fn(),
  deleteCacheKey: vi.fn(),
  rolePermissionsCacheKey: (roleId: string) => `cache:role_permissions:${roleId}`,
  userContextCacheKey: (userId: string) => `cache:user_ctx:${userId}`,
}));

vi.mock("@/server/db", () => {
  const nextSelect = () => {
    const result = mockSelectQueue.shift() ?? [];
    const chain = {
      from: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => Promise.resolve(result),
      then: (
        onFulfilled?: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => Promise.resolve(result).then(onFulfilled, onRejected),
    };
    return chain;
  };

  return {
    db: {
      select: nextSelect,
    },
  };
});

import { appRouter } from "@/server/api/root";
import type { AuthenticatedUserContext } from "@/server/auth/context";
import { buildDefaultPermissionMatrix } from "@/server/auth/rbac";

const USER_1_ID = "11111111-1111-4111-8111-111111111111";
const USER_2_ID = "22222222-2222-4222-8222-222222222222";
const ROLE_ID = "33333333-3333-4333-8333-333333333333";

function makeCaller(scope: "own" | "all", canView = true) {
  const user: AuthenticatedUserContext = {
    id: USER_1_ID,
    employeeCode: "EMP-400",
    fullName: "Reporter",
    email: "rep@rami.local",
    roleId: ROLE_ID,
    roleName: "Role",
    isSystemRole: scope === "all",
    status: "ACTIVE",
    tokenVersion: 1,
  };

  const permissions = buildDefaultPermissionMatrix();
  permissions.reports = {
    canView,
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canExport: scope === "all",
    scope,
  };

  mockGetCachedJson.mockResolvedValue(permissions);

  return appRouter.createCaller({
    req: new Request("http://localhost:3000/api/trpc"),
    user,
  });
}

describe("reportsRouter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectQueue.length = 0;
  });

  it("forbids users without reports.canView", async () => {
    const caller = makeCaller("own", false);
    await expect(caller.reports.getAttendanceReport()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("filters attendance report to own user when scope is own", async () => {
    const caller = makeCaller("own", true);
    mockSelectQueue.push([
      {
        id: "a1",
        workDate: "2026-12-20",
        employeeId: USER_1_ID,
        employeeName: "Self",
        roleId: ROLE_ID,
        roleName: "Role",
        status: "PRESENT",
        checkInAt: null,
        checkOutAt: null,
        notes: null,
      },
      {
        id: "a2",
        workDate: "2026-12-20",
        employeeId: USER_2_ID,
        employeeName: "Other",
        roleId: ROLE_ID,
        roleName: "Role",
        status: "PRESENT",
        checkInAt: null,
        checkOutAt: null,
        notes: null,
      },
    ]);

    const rows = await caller.reports.getAttendanceReport();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.employeeId).toBe(USER_1_ID);
  });
});
