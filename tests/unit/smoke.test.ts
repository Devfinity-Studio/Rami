import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  rolePermissionsCacheKey,
  userContextCacheKey,
} from "@/lib/redis";
import { RBAC_MODULES } from "@/server/db/schema/auth";

const mockFrom = vi.fn();
const mockSelect = vi.fn(() => ({ from: mockFrom }));
const mockRedisSet = vi.fn();
const mockRedisGet = vi.fn();

vi.mock("@/server/db", () => ({
  db: {
    select: mockSelect,
  },
}));

vi.mock("@/lib/redis", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/redis")>();
  return {
    ...actual,
    getRedisClient: vi.fn(() => ({
      set: mockRedisSet,
      get: mockRedisGet,
    })),
  };
});

describe("Phase 1 Walking Skeleton Smoke Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("defines all 10 RBAC_MODULES", () => {
    expect(RBAC_MODULES).toHaveLength(10);
    expect(RBAC_MODULES).toEqual([
      "attendance",
      "location",
      "payroll",
      "loans",
      "shares",
      "fleet",
      "documents",
      "crm",
      "reports",
      "admin_rbac",
    ]);
  });

  it("formats Redis cache keys deterministically", () => {
    expect(rolePermissionsCacheKey("role-123")).toBe(
      "cache:role_permissions:role-123",
    );
    expect(userContextCacheKey("user-456")).toBe("cache:user_ctx:user-456");
  });

  it("GET /api/health returns healthy payload when DB and Redis succeed", async () => {
    mockFrom
      .mockResolvedValueOnce([{ value: 2 }])
      .mockResolvedValueOnce([{ value: 1 }]);
    mockRedisSet.mockResolvedValueOnce("OK");
    mockRedisGet.mockImplementationOnce(async () => {
      const firstCall = mockRedisSet.mock.calls[0];
      return firstCall ? firstCall[1] : null;
    });

    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    const body = (await response.json()) as {
      ok: boolean;
      db: { connected: boolean; rolesCount: number; usersCount: number };
      redis: { connected: boolean };
      timestamp: string;
    };

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.db).toEqual({
      connected: true,
      rolesCount: 2,
      usersCount: 1,
    });
    expect(body.redis).toEqual({ connected: true });
    expect(typeof body.timestamp).toBe("string");
  });

  it("GET /api/health returns 503 when DB throws", async () => {
    mockFrom.mockRejectedValueOnce(new Error("Connection refused"));
    mockRedisSet.mockResolvedValueOnce("OK");
    mockRedisGet.mockImplementationOnce(async () => {
      const firstCall = mockRedisSet.mock.calls[0];
      return firstCall ? firstCall[1] : null;
    });

    const { GET } = await import("@/app/api/health/route");
    const response = await GET();
    const body = (await response.json()) as {
      ok: boolean;
      db: { connected: boolean; error?: string };
      redis: { connected: boolean };
    };

    expect(response.status).toBe(503);
    expect(body.ok).toBe(false);
    expect(body.db.connected).toBe(false);
    expect(body.db.error).toBe("Connection refused");
    expect(body.redis.connected).toBe(true);
  });
});
