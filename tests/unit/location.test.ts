import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetAuthContext = vi.fn();
const mockRequirePermission = vi.fn();
const mockGetRedisClient = vi.fn();

vi.mock("@/server/auth/context", () => ({
  getAuthContext: (...args: unknown[]) => mockGetAuthContext(...args),
}));

vi.mock("@/server/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/auth/rbac")>();
  return {
    ...actual,
    requirePermission: (...args: unknown[]) => mockRequirePermission(...args),
  };
});

vi.mock("@/lib/redis", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/redis")>();
  return {
    ...actual,
    getRedisClient: () => mockGetRedisClient(),
  };
});

import { POST as stagePost } from "@/app/api/location/stage/route";
import { drainStagedLocationsToDb } from "@/server/lib/location-sync";
import {
  classifyTrackingStatus,
  validateCoordinate,
} from "@/server/lib/location-telemetry";

describe("location-telemetry", () => {
  describe("validateCoordinate", () => {
    it("accepts valid coordinates with reasonable accuracy", () => {
      expect(
        validateCoordinate({ lat: 28.6139, lng: 77.209, accuracy: 12 }),
      ).toEqual({ valid: true });
      expect(validateCoordinate({ lat: -33.8688, lng: 151.2093 })).toEqual({
        valid: true,
      });
    });

    it("rejects out-of-bounds, NaN, null-island, and excessive accuracy", () => {
      expect(validateCoordinate({ lat: 91, lng: 77 }).valid).toBe(false);
      expect(validateCoordinate({ lat: 28, lng: -181 }).valid).toBe(false);
      expect(validateCoordinate({ lat: Number.NaN, lng: 77 }).valid).toBe(false);
      expect(validateCoordinate({ lat: 0, lng: 0 }).valid).toBe(false);
      expect(
        validateCoordinate({ lat: 28.6, lng: 77.2, accuracy: 2500 }).valid,
      ).toBe(false);
      expect(
        validateCoordinate({ lat: 28.6, lng: 77.2, accuracy: -5 }).valid,
      ).toBe(false);
    });
  });

  describe("classifyTrackingStatus", () => {
    const now = new Date("2026-12-24T12:00:00.000Z");

    it("returns REVOKED when isRevoked is true regardless of ping age", () => {
      expect(
        classifyTrackingStatus({
          isRevoked: true,
          lastPingAt: new Date("2026-12-24T11:59:00.000Z"),
          now,
        }),
      ).toBe("REVOKED");
    });

    it("returns OFFLINE when lastPingAt is null", () => {
      expect(
        classifyTrackingStatus({
          isRevoked: false,
          lastPingAt: null,
          now,
        }),
      ).toBe("OFFLINE");
    });

    it("classifies <5m as ONLINE_TRACKING, 5-30m as STALE, >30m as OFFLINE", () => {
      expect(
        classifyTrackingStatus({
          isRevoked: false,
          lastPingAt: new Date("2026-12-24T11:58:00.000Z"), // 2 min ago
          now,
        }),
      ).toBe("ONLINE_TRACKING");

      expect(
        classifyTrackingStatus({
          isRevoked: false,
          lastPingAt: new Date("2026-12-24T11:48:00.000Z"), // 12 min ago
          now,
        }),
      ).toBe("STALE");

      expect(
        classifyTrackingStatus({
          isRevoked: false,
          lastPingAt: new Date("2026-12-24T11:15:00.000Z"), // 45 min ago
          now,
        }),
      ).toBe("OFFLINE");
    });
  });
});

describe("POST /api/location/stage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 and does not write telemetry when user tracking is revoked", async () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    mockGetAuthContext.mockResolvedValue({
      id: userId,
      roleId: "role-1",
      email: "field@rami.local",
      fullName: "Field Tech",
      roleName: "Field Staff",
      isSystemRole: false,
      status: "ACTIVE",
      tokenVersion: 1,
      employeeCode: "EMP-1",
    });
    mockRequirePermission.mockResolvedValue({
      allowed: true,
      scope: "own",
    });

    const redisMock = {
      get: vi.fn().mockResolvedValue("1"),
      set: vi.fn(),
      sadd: vi.fn(),
      rpush: vi.fn(),
      expire: vi.fn(),
    };
    mockGetRedisClient.mockReturnValue(redisMock);

    const req = new Request("http://localhost/api/location/stage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat: 28.6139, lng: 77.209, accuracy: 10 }),
    });

    const res = await stagePost(req);
    expect(res.status).toBe(403);
    const json = (await res.json()) as { code: string };
    expect(json.code).toBe("TRACKING_REVOKED");
    expect(redisMock.set).not.toHaveBeenCalled();
    expect(redisMock.rpush).not.toHaveBeenCalled();
  });
});

describe("drainStagedLocationsToDb atomic batch-sync", () => {
  const employeeId = "22222222-2222-4222-8222-222222222222";

  it("renames staging key before lrange, uses onConflictDoNothing, and deletes processing key on success", async () => {
    const callOrder: string[] = [];
    const ping = {
      employeeId,
      clientPingId: "ping-1",
      lat: 28.6139,
      lng: 77.209,
      accuracy: 15,
      recordedAt: "2026-12-24T12:00:00.000Z",
      source: "web",
    };

    const redisMock = {
      exists: vi.fn().mockResolvedValue(1),
      rename: vi.fn().mockImplementation(async () => {
        callOrder.push("rename");
        return "OK";
      }),
      lrange: vi.fn().mockImplementation(async () => {
        callOrder.push("lrange");
        return [JSON.stringify(ping)];
      }),
      del: vi.fn().mockImplementation(async () => {
        callOrder.push("del");
        return 1;
      }),
    };

    const returningMock = vi.fn().mockResolvedValue([{ id: "row-1" }]);
    const onConflictDoNothingMock = vi
      .fn()
      .mockReturnValue({ returning: returningMock });
    const valuesMock = vi
      .fn()
      .mockReturnValue({ onConflictDoNothing: onConflictDoNothingMock });
    const insertMock = vi.fn().mockReturnValue({ values: valuesMock });
    const dbMock = { insert: insertMock } as unknown as Parameters<
      typeof drainStagedLocationsToDb
    >[0]["database"];

    const result = await drainStagedLocationsToDb({
      employeeId,
      redis: redisMock,
      database: dbMock,
      clientPoints: [
        // Duplicate of staged ping + a new offline ping
        ping,
        {
          clientPingId: "ping-2",
          lat: 28.62,
          lng: 77.21,
          accuracy: 20,
          recordedAt: "2026-12-24T12:01:00.000Z",
          source: "offline",
        },
      ],
    });

    expect(callOrder).toEqual(["rename", "lrange", "del"]);
    expect(redisMock.rename).toHaveBeenCalledWith(
      `sync:staging:${employeeId}`,
      expect.stringMatching(new RegExp(`^sync:processing:${employeeId}:`)),
    );
    expect(onConflictDoNothingMock).toHaveBeenCalledTimes(1);
    expect(result.totalProcessed).toBe(2);
    expect(result.insertedCount).toBe(1);
    expect(redisMock.del).toHaveBeenCalledTimes(1);
  });

  it("does NOT delete processing key if Postgres insert throws", async () => {
    const ping = {
      employeeId,
      clientPingId: "ping-err",
      lat: 28.6139,
      lng: 77.209,
      accuracy: 15,
      recordedAt: "2026-12-24T12:00:00.000Z",
      source: "web",
    };

    const redisMock = {
      exists: vi.fn().mockResolvedValue(1),
      rename: vi.fn().mockResolvedValue("OK"),
      lrange: vi.fn().mockResolvedValue([JSON.stringify(ping)]),
      del: vi.fn(),
    };

    const returningMock = vi
      .fn()
      .mockRejectedValue(new Error("Postgres connection lost"));
    const onConflictDoNothingMock = vi
      .fn()
      .mockReturnValue({ returning: returningMock });
    const valuesMock = vi
      .fn()
      .mockReturnValue({ onConflictDoNothing: onConflictDoNothingMock });
    const insertMock = vi.fn().mockReturnValue({ values: valuesMock });
    const dbMock = { insert: insertMock } as unknown as Parameters<
      typeof drainStagedLocationsToDb
    >[0]["database"];

    await expect(
      drainStagedLocationsToDb({
        employeeId,
        redis: redisMock,
        database: dbMock,
      }),
    ).rejects.toThrow("Postgres connection lost");

    expect(redisMock.del).not.toHaveBeenCalled();
  });
});
