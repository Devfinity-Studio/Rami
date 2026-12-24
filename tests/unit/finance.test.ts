import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetCachedJson,
  mockSetCachedJson,
  mockDeleteCacheKey,
  mockSelectQueue,
  mockInsertReturningQueue,
  mockUpdateReturningQueue,
  mockInsertCalls,
  mockRecordAuditEvent,
} = vi.hoisted(() => ({
  mockGetCachedJson: vi.fn(),
  mockSetCachedJson: vi.fn(),
  mockDeleteCacheKey: vi.fn(),
  mockSelectQueue: [] as unknown[][],
  mockInsertReturningQueue: [] as unknown[][],
  mockUpdateReturningQueue: [] as unknown[][],
  mockInsertCalls: [] as Array<{ values: Record<string, unknown> }>,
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

  const makeInsert = () => ({
    values: (values: Record<string, unknown>) => {
      mockInsertCalls.push({ values });
      const returned = mockInsertReturningQueue.shift() ?? [];
      const chain = {
        onConflictDoNothing: () => chain,
        returning: () => Promise.resolve(returned),
      };
      return chain;
    },
  });

  const makeUpdate = () => ({
    set: () => ({
      where: () => ({
        returning: () => Promise.resolve(mockUpdateReturningQueue.shift() ?? []),
        then: (
          onFulfilled?: (value: unknown) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) => Promise.resolve([]).then(onFulfilled, onRejected),
      }),
    }),
  });

  const tx = {
    select: nextSelect,
    insert: makeInsert,
    update: makeUpdate,
  };

  return {
    db: {
      select: nextSelect,
      insert: makeInsert,
      update: makeUpdate,
      transaction: async <T>(fn: (arg: typeof tx) => Promise<T>) => fn(tx),
    },
  };
});

vi.mock("@/server/services/audit", () => ({
  recordAuditEvent: mockRecordAuditEvent,
}));

import { appRouter } from "@/server/api/root";
import { accrueShareForWonDeal } from "@/server/api/routers/shares";
import type { AuthenticatedUserContext } from "@/server/auth/context";
import { buildDefaultPermissionMatrix } from "@/server/auth/rbac";
import {
  calculateEmiDeductionMinor,
  calculateShareAmountMinor,
  clampRepaymentMinor,
} from "@/server/lib/finance-calc";

const USER_1_ID = "11111111-1111-4111-8111-111111111111";
const USER_2_ID = "22222222-2222-4222-8222-222222222222";
const ROLE_ID = "33333333-3333-4333-8333-333333333333";
const LOAN_ID = "44444444-4444-4444-8444-444444444444";
const DEAL_ID = "55555555-5555-4555-8555-555555555555";
const RULE_ID = "66666666-6666-4666-8666-666666666666";

function makeCaller(userId: string, scope: "own" | "all") {
  const user: AuthenticatedUserContext = {
    id: userId,
    employeeCode: "EMP-300",
    fullName: scope === "all" ? "Finance Admin" : "Employee",
    email: "emp@rami.local",
    roleId: ROLE_ID,
    roleName: scope === "all" ? "Super Admin" : "Field Employee",
    isSystemRole: scope === "all",
    status: "ACTIVE",
    tokenVersion: 1,
  };

  const permissions = buildDefaultPermissionMatrix();
  permissions.loans = {
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: scope === "all",
    canExport: scope === "all",
    scope,
  };
  permissions.shares = {
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: scope === "all",
    canExport: scope === "all",
    scope,
  };

  mockGetCachedJson.mockResolvedValue(permissions);

  return appRouter.createCaller({
    req: new Request("http://localhost:3000/api/trpc"),
    user,
  });
}

describe("finance-calc", () => {
  it("computes basis-point shares deterministically in integer minor units", () => {
    // 5.00% (500 bps) of $1,250.00 (125000 minor) = $62.50 (6250 minor)
    expect(calculateShareAmountMinor(125_000, 500)).toBe(6_250);
    // 2.50% (250 bps) of 10001 = 250.025 -> rounded to 250
    expect(calculateShareAmountMinor(10_001, 250)).toBe(250);
    expect(calculateShareAmountMinor(0, 500)).toBe(0);
    expect(calculateShareAmountMinor(100_000, 0)).toBe(0);
  });

  it("clamps manual repayments and EMI deductions cleanly", () => {
    expect(clampRepaymentMinor(50_000, 30_000)).toBe(30_000);
    expect(clampRepaymentMinor(20_000, 30_000)).toBe(20_000);
    expect(
      calculateEmiDeductionMinor({
        scheduledEmiMinor: 50_000,
        remainingBalanceMinor: 35_000,
        maxNetPayMinor: 40_000,
      }),
    ).toBe(35_000);
    expect(
      calculateEmiDeductionMinor({
        scheduledEmiMinor: 50_000,
        remainingBalanceMinor: 100_000,
        maxNetPayMinor: 25_000,
      }),
    ).toBe(25_000);
  });
});

describe("loansRouter & sharesRouter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectQueue.length = 0;
    mockInsertReturningQueue.length = 0;
    mockUpdateReturningQueue.length = 0;
    mockInsertCalls.length = 0;
  });

  it("enforces own vs all RBAC scoping on loans and shares", async () => {
    const ownCaller = makeCaller(USER_1_ID, "own");

    await expect(
      ownCaller.loans.createLoan({
        employeeId: USER_1_ID,
        loanType: "LOAN",
        principalMinor: 100_000,
        scheduledEmiMinor: 10_000,
        startPeriod: "2026-12",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    mockSelectQueue.push([
      {
        id: LOAN_ID,
        employeeId: USER_2_ID,
        remainingBalanceMinor: 50_000,
      },
    ]);
    await expect(
      ownCaller.loans.getLoanLedger({ loanId: LOAN_ID }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(
      ownCaller.shares.upsertRule({
        name: "Default Sales Commission",
        ruleType: "DEAL_COMMISSION",
        rateBps: 500,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("records clamped manual loan repayment and marks loan PAID_OFF when balance hits 0", async () => {
    const adminCaller = makeCaller(USER_1_ID, "all");

    mockSelectQueue.push([
      {
        id: LOAN_ID,
        employeeId: USER_2_ID,
        remainingBalanceMinor: 25_000,
        status: "ACTIVE",
      },
    ]);
    mockUpdateReturningQueue.push([
      {
        id: LOAN_ID,
        employeeId: USER_2_ID,
        remainingBalanceMinor: 0,
        status: "PAID_OFF",
      },
    ]);
    mockInsertReturningQueue.push([{ id: "entry-1" }]);

    const updated = await adminCaller.loans.recordManualRepayment({
      loanId: LOAN_ID,
      amountMinor: 40_000, // exceeds remaining 25,000 -> clamped to 25,000
      reason: "Final settlement via bank transfer",
    });

    expect(updated?.remainingBalanceMinor).toBe(0);
    expect(updated?.status).toBe("PAID_OFF");
    expect(mockInsertCalls[0]?.values).toMatchObject({
      loanId: LOAN_ID,
      entryType: "MANUAL_REPAYMENT",
      amountMinor: -25_000,
      balanceAfterMinor: 0,
    });
  });

  it("accrues immutable share_ledger entry when a CRM deal is marked Won", async () => {
    mockSelectQueue.push([
      {
        id: RULE_ID,
        employeeId: USER_2_ID,
        ruleType: "DEAL_COMMISSION",
        rateBps: 500, // 5%
        isActive: true,
      },
    ]);
    mockInsertReturningQueue.push([
      {
        id: "share-entry-1",
        employeeId: USER_2_ID,
        dealId: DEAL_ID,
        ruleId: RULE_ID,
        basisAmountMinor: 200_000,
        rateBps: 500,
        shareAmountMinor: 10_000,
        status: "ACCRUED",
      },
    ]);

    const entry = await accrueShareForWonDeal({
      dealId: DEAL_ID,
      dealTitle: "Enterprise Fleet Deal",
      dealValueMinor: 200_000,
      attributedEmployeeId: USER_2_ID,
      actorId: USER_1_ID,
    });

    expect(entry?.shareAmountMinor).toBe(10_000);
    expect(entry?.status).toBe("ACCRUED");
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "SHARE_ACCRUED",
        targetId: "share-entry-1",
      }),
      expect.anything(),
    );
  });
});
