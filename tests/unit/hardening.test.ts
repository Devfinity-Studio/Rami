import { describe, expect, it, vi } from "vitest";
import { drainStagedLocationsToDb } from "@/server/lib/location-sync";

describe("v1.1 hardening checks", () => {
  it("skips drainStagedLocationsToDb when another worker holds the Redis sync lock", async () => {
    const mockRedis = {
      set: vi.fn().mockResolvedValue(null),
      exists: vi.fn(),
      rename: vi.fn(),
      lrange: vi.fn(),
      del: vi.fn(),
    };

    const res = await drainStagedLocationsToDb({
      employeeId: "11111111-1111-4111-8111-111111111111",
      redis: mockRedis,
    });

    expect(res).toEqual({
      insertedCount: 0,
      totalProcessed: 0,
      processingKey: null,
    });
    expect(mockRedis.exists).not.toHaveBeenCalled();
    expect(mockRedis.rename).not.toHaveBeenCalled();
  });
});
