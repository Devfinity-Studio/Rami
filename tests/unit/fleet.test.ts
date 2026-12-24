import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetCachedJson,
  mockSetCachedJson,
  mockDeleteCacheKey,
  mockSelectQueue,
  mockInsertReturningQueue,
  mockUpdateReturningQueue,
  mockRecordAuditEvent,
} = vi.hoisted(() => ({
  mockGetCachedJson: vi.fn(),
  mockSetCachedJson: vi.fn(),
  mockDeleteCacheKey: vi.fn(),
  mockSelectQueue: [] as unknown[][],
  mockInsertReturningQueue: [] as unknown[][],
  mockUpdateReturningQueue: [] as unknown[][],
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
    values: () => ({
      returning: () => Promise.resolve(mockInsertReturningQueue.shift() ?? []),
    }),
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
import type { AuthenticatedUserContext } from "@/server/auth/context";
import { buildDefaultPermissionMatrix } from "@/server/auth/rbac";
import {
  calculateFuelEfficiency,
  validateOdometerReading,
} from "@/server/lib/fleet-calc";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const ROLE_ID = "22222222-2222-4222-8222-222222222222";
const VEHICLE_ID = "33333333-3333-4333-8333-333333333333";

function makeCaller(scope: "own" | "all") {
  const user: AuthenticatedUserContext = {
    id: USER_ID,
    employeeCode: "EMP-200",
    fullName: scope === "all" ? "Fleet Admin" : "Driver",
    email: "driver@rami.local",
    roleId: ROLE_ID,
    roleName: scope === "all" ? "Super Admin" : "Field Employee",
    isSystemRole: scope === "all",
    status: "ACTIVE",
    tokenVersion: 1,
  };

  const permissions = buildDefaultPermissionMatrix();
  permissions.fleet = {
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

describe("fleet-calc", () => {
  it("validates monotonic odometer readings and flags gaps", () => {
    const invalid = validateOdometerReading({
      startOdometerKm: 1200,
      endOdometerKm: 1150,
      previousOdometerKm: 1200,
    });
    expect(invalid.valid).toBe(false);

    const contiguous = validateOdometerReading({
      startOdometerKm: 1200,
      endOdometerKm: 1350,
      previousOdometerKm: 1200,
    });
    expect(contiguous.valid).toBe(true);
    expect(contiguous.distanceKm).toBe(150);
    expect(contiguous.hasGap).toBe(false);

    const gapped = validateOdometerReading({
      startOdometerKm: 1420,
      endOdometerKm: 1500,
      previousOdometerKm: 1350,
    });
    expect(gapped.valid).toBe(true);
    expect(gapped.distanceKm).toBe(80);
    expect(gapped.hasGap).toBe(true);
    expect(gapped.gapKm).toBe(70);
  });

  it("computes deterministic full-tank km/L and cost/km with div-by-zero guards", () => {
    expect(calculateFuelEfficiency([])).toEqual({
      fillUpCount: 0,
      totalLitersMl: 0,
      totalCostMinor: 0,
      fullTankDistanceKm: 0,
      fullTankLitersMl: 0,
      kmPerLiter: null,
      costPerKmMinor: null,
    });

    // Single full-tank fill-up -> distance is 0 -> null efficiency (no div-by-zero)
    const single = calculateFuelEfficiency([
      {
        odometerKm: 10000,
        litersMl: 40000,
        totalCostMinor: 4000,
        isFullTank: true,
      },
    ]);
    expect(single.kmPerLiter).toBeNull();
    expect(single.costPerKmMinor).toBeNull();

    // Full-tank baseline at 10,000 km -> partial 10 L at 10,150 km -> full 20 L at 10,300 km
    // Interval: 300 km on 30 L => 10.00 km/L; cost: 3000 minor / 300 km => 10 minor/km
    const multi = calculateFuelEfficiency([
      {
        odometerKm: 10000,
        litersMl: 45000,
        totalCostMinor: 4500,
        isFullTank: true,
      },
      {
        odometerKm: 10150,
        litersMl: 10000,
        totalCostMinor: 1000,
        isFullTank: false,
      },
      {
        odometerKm: 10300,
        litersMl: 20000,
        totalCostMinor: 2000,
        isFullTank: true,
      },
    ]);
    expect(multi.fullTankDistanceKm).toBe(300);
    expect(multi.fullTankLitersMl).toBe(30000);
    expect(multi.kmPerLiter).toBe(10);
    expect(multi.costPerKmMinor).toBe(10);
  });
});

describe("fleetRouter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectQueue.length = 0;
    mockInsertReturningQueue.length = 0;
    mockUpdateReturningQueue.length = 0;
  });

  it("forbids own-scope users from managing vehicles or assignments", async () => {
    const ownCaller = makeCaller("own");

    await expect(
      ownCaller.fleet.upsertVehicle({
        plateNumber: "DXB-1001",
        model: "Toyota Hilux",
        fuelType: "DIESEL",
        tankCapacityLiters: 80,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(
      ownCaller.fleet.assignVehicle({
        vehicleId: VEHICLE_ID,
        employeeId: USER_ID,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("logs odometer readings and rejects non-monotonic entries", async () => {
    const caller = makeCaller("own");

    mockSelectQueue.push([
      {
        id: VEHICLE_ID,
        plateNumber: "DXB-1001",
        currentOdometerKm: 1000,
      },
    ]);
    mockSelectQueue.push([
      {
        id: "44444444-4444-4444-8444-444444444444",
        endOdometerKm: 1000,
      },
    ]);

    await expect(
      caller.fleet.logOdometer({
        vehicleId: VEHICLE_ID,
        startOdometerKm: 1050,
        endOdometerKm: 1020,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    mockSelectQueue.push([
      {
        id: VEHICLE_ID,
        plateNumber: "DXB-1001",
        currentOdometerKm: 1000,
      },
    ]);
    mockSelectQueue.push([
      {
        id: "44444444-4444-4444-8444-444444444444",
        endOdometerKm: 1000,
      },
    ]);
    mockInsertReturningQueue.push([
      {
        id: "55555555-5555-4555-8555-555555555555",
        vehicleId: VEHICLE_ID,
        startOdometerKm: 1050,
        endOdometerKm: 1200,
        distanceKm: 150,
        hasGap: true,
        gapKm: 50,
      },
    ]);

    const logged = await caller.fleet.logOdometer({
      vehicleId: VEHICLE_ID,
      startOdometerKm: 1050,
      endOdometerKm: 1200,
      tripPurpose: "Client delivery",
    });

    expect(logged.distanceKm).toBe(150);
    expect(logged.hasGap).toBe(true);
    expect(logged.gapKm).toBe(50);
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "FLEET_ODOMETER_LOGGED",
      }),
    );
  });
});
