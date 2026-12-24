import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetCachedJson,
  mockSetCachedJson,
  mockDeleteCacheKey,
  mockSelectQueue,
  mockInsertReturningQueue,
  mockUpdateReturningQueue,
  mockUpdateCalls,
  mockInsertCalls,
  mockRecordAuditEvent,
} = vi.hoisted(() => ({
  mockGetCachedJson: vi.fn(),
  mockSetCachedJson: vi.fn(),
  mockDeleteCacheKey: vi.fn(),
  mockSelectQueue: [] as unknown[][],
  mockInsertReturningQueue: [] as unknown[][],
  mockUpdateReturningQueue: [] as unknown[][],
  mockUpdateCalls: [] as Array<{ values: Record<string, unknown> }>,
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
      return {
        returning: () => Promise.resolve(returned),
      };
    },
  });

  const makeUpdate = () => ({
    set: (values: Record<string, unknown>) => {
      mockUpdateCalls.push({ values });
      const returned = mockUpdateReturningQueue.shift() ?? [];
      return {
        where: () => ({
          returning: () => Promise.resolve(returned),
          then: (
            onFulfilled?: (value: unknown) => unknown,
            onRejected?: (reason: unknown) => unknown,
          ) => Promise.resolve(returned).then(onFulfilled, onRejected),
        }),
      };
    },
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
import type { AuthenticatedUserContext } from "@/server/auth/context";
import { buildDefaultPermissionMatrix } from "@/server/auth/rbac";

const USER_1_ID = "11111111-1111-4111-8111-111111111111";
const USER_2_ID = "22222222-2222-4222-8222-222222222222";
const ROLE_ID = "33333333-3333-4333-8333-333333333333";
const STAGE_NEW_ID = "44444444-4444-4444-8444-444444444444";
const STAGE_WON_ID = "55555555-5555-4555-8555-555555555555";
const LEAD_ID = "66666666-6666-4666-8666-666666666666";
const CUSTOMER_ID = "77777777-7777-4777-8777-777777777777";
const DEAL_ID = "88888888-8888-4888-8888-888888888888";

function makeCaller(userId: string, scope: "own" | "all") {
  const user: AuthenticatedUserContext = {
    id: userId,
    employeeCode: "EMP-100",
    fullName: scope === "all" ? "Admin User" : "Field Rep",
    email: scope === "all" ? "admin@rami.local" : "rep@rami.local",
    roleId: ROLE_ID,
    roleName: scope === "all" ? "Super Admin" : "Field Employee",
    isSystemRole: scope === "all",
    status: "ACTIVE",
    tokenVersion: 1,
  };

  const permissions = buildDefaultPermissionMatrix();
  permissions.crm = {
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

describe("crmRouter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectQueue.length = 0;
    mockInsertReturningQueue.length = 0;
    mockUpdateReturningQueue.length = 0;
    mockUpdateCalls.length = 0;
    mockInsertCalls.length = 0;
  });

  it("enforces own vs all RBAC scoping on lead, customer, and stage mutations", async () => {
    const ownCaller = makeCaller(USER_1_ID, "own");

    await expect(
      ownCaller.crm.upsertStage({
        code: "NEGOTIATION",
        name: "Negotiation",
        sortOrder: 4,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Other employee's lead -> FORBIDDEN on updateLeadStage
    mockSelectQueue.push([
      {
        id: LEAD_ID,
        fullName: "Acme Prospect",
        stageId: STAGE_NEW_ID,
        assignedToId: USER_2_ID,
        createdById: USER_2_ID,
      },
    ]);
    await expect(
      ownCaller.crm.updateLeadStage({
        leadId: LEAD_ID,
        stageId: STAGE_WON_ID,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Other employee's lead -> FORBIDDEN on convertLeadToCustomer
    mockSelectQueue.push([
      {
        id: LEAD_ID,
        fullName: "Acme Prospect",
        stageId: STAGE_NEW_ID,
        assignedToId: USER_2_ID,
        createdById: USER_2_ID,
        convertedCustomerId: null,
      },
    ]);
    await expect(
      ownCaller.crm.convertLeadToCustomer({ leadId: LEAD_ID }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Other employee's customer -> FORBIDDEN on getCustomerDetail
    mockSelectQueue.push([
      {
        id: CUSTOMER_ID,
        fullName: "Other Customer",
        assignedToId: USER_2_ID,
        createdById: USER_2_ID,
      },
    ]);
    await expect(
      ownCaller.crm.getCustomerDetail({ customerId: CUSTOMER_ID }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Admin with all scope can update another user's lead stage
    const allCaller = makeCaller(USER_1_ID, "all");
    mockSelectQueue.push([
      {
        id: LEAD_ID,
        fullName: "Acme Prospect",
        stageId: STAGE_NEW_ID,
        assignedToId: USER_2_ID,
        createdById: USER_2_ID,
      },
    ]);
    mockUpdateReturningQueue.push([
      {
        id: LEAD_ID,
        fullName: "Acme Prospect",
        stageId: STAGE_WON_ID,
      },
    ]);

    const updated = await allCaller.crm.updateLeadStage({
      leadId: LEAD_ID,
      stageId: STAGE_WON_ID,
    });
    expect(updated?.stageId).toBe(STAGE_WON_ID);
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "CRM_LEAD_STAGE_UPDATED",
        targetId: LEAD_ID,
      }),
    );
  });

  it("converts a lead to a customer in one click, backfills interactions, and prevents duplicate conversion", async () => {
    const caller = makeCaller(USER_1_ID, "own");

    // 1. Existing unconverted lead
    mockSelectQueue.push([
      {
        id: LEAD_ID,
        fullName: "Jane Doe",
        companyName: "Rami Logistics",
        email: "jane@ramilogistics.com",
        phone: "+15550199",
        notes: "Warm inbound",
        stageId: STAGE_NEW_ID,
        estimatedValueMinor: 250000,
        assignedToId: USER_1_ID,
        createdById: USER_1_ID,
        convertedCustomerId: null,
      },
    ]);
    // 2. Won stage lookup
    mockSelectQueue.push([
      {
        id: STAGE_WON_ID,
        code: "WON",
        isWonStage: true,
      },
    ]);
    // Insert customer
    mockInsertReturningQueue.push([
      {
        id: CUSTOMER_ID,
        fullName: "Jane Doe",
        companyName: "Rami Logistics",
        convertedFromLeadId: LEAD_ID,
      },
    ]);
    // Update leads
    mockUpdateReturningQueue.push([]);
    // Update crmInteractions backfill
    mockUpdateReturningQueue.push([]);
    // Insert initial deal
    mockInsertReturningQueue.push([
      {
        id: DEAL_ID,
        customerId: CUSTOMER_ID,
        leadId: LEAD_ID,
        dealValueMinor: 250000,
        status: "OPEN",
        attributedEmployeeId: USER_1_ID,
      },
    ]);

    const converted = await caller.crm.convertLeadToCustomer({
      leadId: LEAD_ID,
      createInitialDeal: true,
    });

    expect(converted.customer.id).toBe(CUSTOMER_ID);
    expect(converted.initialDeal?.dealValueMinor).toBe(250000);
    // Verify crmInteractions backfill update set customerId
    expect(mockUpdateCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          values: expect.objectContaining({ customerId: CUSTOMER_ID }),
        }),
      ]),
    );
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "CRM_LEAD_CONVERTED",
        targetId: CUSTOMER_ID,
      }),
    );

    // Duplicate conversion attempt -> BAD_REQUEST
    mockSelectQueue.push([
      {
        id: LEAD_ID,
        fullName: "Jane Doe",
        assignedToId: USER_1_ID,
        createdById: USER_1_ID,
        convertedCustomerId: CUSTOMER_ID,
      },
    ]);

    await expect(
      caller.crm.convertLeadToCustomer({ leadId: LEAD_ID }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("logs GPS-stamped visit interactions and rejects partial coordinates", async () => {
    const caller = makeCaller(USER_1_ID, "own");

    await expect(
      caller.crm.logInteraction({
        leadId: LEAD_ID,
        type: "VISIT",
        summary: "Partial GPS test",
        latitude: 25.2048,
      }),
    ).rejects.toThrow();

    mockSelectQueue.push([
      {
        id: LEAD_ID,
        fullName: "Site Visit Lead",
        assignedToId: USER_1_ID,
        createdById: USER_1_ID,
        convertedCustomerId: null,
      },
    ]);

    mockInsertReturningQueue.push([
      {
        id: "99999999-9999-4999-8999-999999999999",
        leadId: LEAD_ID,
        customerId: null,
        type: "VISIT",
        summary: "Met warehouse manager on site",
        latitude: 25.2048,
        longitude: 55.2708,
        accuracyMeters: 12.5,
        visitedAt: new Date(),
      },
    ]);

    const logged = await caller.crm.logInteraction({
      leadId: LEAD_ID,
      type: "VISIT",
      summary: "Met warehouse manager on site",
      latitude: 25.2048,
      longitude: 55.2708,
      accuracyMeters: 12.5,
    });

    expect(logged.latitude).toBe(25.2048);
    expect(logged.longitude).toBe(55.2708);
    expect(logged.visitedAt).toBeTruthy();
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "CRM_INTERACTION_LOGGED",
        metadata: expect.objectContaining({
          hasGps: true,
          latitude: 25.2048,
          longitude: 55.2708,
        }),
      }),
    );
  });

  it("marks a deal Won with integer minor units and attributedEmployeeId", async () => {
    const caller = makeCaller(USER_1_ID, "all");

    mockSelectQueue.push([
      {
        id: DEAL_ID,
        customerId: CUSTOMER_ID,
        title: "Annual Fleet Contract",
        dealValueMinor: 500000,
        status: "OPEN",
        attributedEmployeeId: USER_2_ID,
        createdById: USER_1_ID,
      },
    ]);
    mockSelectQueue.push([
      {
        id: CUSTOMER_ID,
        assignedToId: USER_2_ID,
        createdById: USER_1_ID,
      },
    ]);
    const wonAt = new Date();
    mockUpdateReturningQueue.push([
      {
        id: DEAL_ID,
        customerId: CUSTOMER_ID,
        title: "Annual Fleet Contract",
        dealValueMinor: 650000,
        status: "WON",
        attributedEmployeeId: USER_2_ID,
        wonAt,
      },
    ]);

    const wonDeal = await caller.crm.markDealWon({
      dealId: DEAL_ID,
      attributedEmployeeId: USER_2_ID,
      dealValueMinor: 650000,
    });

    expect(wonDeal?.status).toBe("WON");
    expect(wonDeal?.dealValueMinor).toBe(650000);
    expect(wonDeal?.attributedEmployeeId).toBe(USER_2_ID);
    expect(wonDeal?.wonAt).toBeTruthy();
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "CRM_DEAL_WON",
        targetId: DEAL_ID,
        metadata: expect.objectContaining({
          attributedEmployeeId: USER_2_ID,
          dealValueMinor: 650000,
        }),
      }),
    );
  });

  it("validates optional company, pincode, GST, and PAN fields on createCustomer", async () => {
    const caller = makeCaller(USER_1_ID, "own");

    await expect(
      caller.crm.createCustomer({
        firstName: "Rami",
        pincode: "123",
      }),
    ).rejects.toThrow();

    await expect(
      caller.crm.createCustomer({
        firstName: "Rami",
        gstNumber: "INVALIDGST",
      }),
    ).rejects.toThrow();

    await expect(
      caller.crm.createCustomer({
        firstName: "Rami",
        panNumber: "BADPAN",
      }),
    ).rejects.toThrow();

    mockInsertReturningQueue.push([
      {
        id: CUSTOMER_ID,
        firstName: "Rami",
        lastName: "Shah",
        fullName: "Rami Shah",
        companyName: "Rami Corp",
        companyEmail: "ops@ramicorp.in",
        pincode: "400001",
        gstNumber: "22AAAAA0000A1Z5",
        panNumber: "ABCDE1234F",
      },
    ]);

    const created = await caller.crm.createCustomer({
      firstName: "Rami",
      lastName: "Shah",
      companyName: "Rami Corp",
      companyEmail: "ops@ramicorp.in",
      pincode: "400001",
      gstNumber: "22aaaaa0000a1z5",
      panNumber: "abcde1234f",
    });

    expect(created.fullName).toBe("Rami Shah");
    expect(created.gstNumber).toBe("22AAAAA0000A1Z5");
    expect(created.panNumber).toBe("ABCDE1234F");
  });
});
