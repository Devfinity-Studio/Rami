import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockGetCachedJson,
  mockSetCachedJson,
  mockDeleteCacheKey,
  mockSelectLimit,
  mockUserUpdateWhere,
  mockRecordAuditEvent,
} = vi.hoisted(() => ({
  mockGetCachedJson: vi.fn(),
  mockSetCachedJson: vi.fn(),
  mockDeleteCacheKey: vi.fn(),
  mockSelectLimit: vi.fn(),
  mockUserUpdateWhere: vi.fn(),
  mockRecordAuditEvent: vi.fn(),
}));

vi.mock("@/lib/redis", () => ({
  getCachedJson: mockGetCachedJson,
  setCachedJson: mockSetCachedJson,
  deleteCacheKey: mockDeleteCacheKey,
  userContextCacheKey: (userId: string) => `cache:user_ctx:${userId}`,
  rolePermissionsCacheKey: (roleId: string) => `cache:role_permissions:${roleId}`,
}));

vi.mock("@/server/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: () => ({
            limit: mockSelectLimit,
          }),
        }),
        where: () => ({
          limit: mockSelectLimit,
        }),
      }),
    }),
    update: () => ({
      set: () => ({
        where: mockUserUpdateWhere,
      }),
    }),
  },
}));

vi.mock("@/server/services/audit", () => ({
  recordAuditEvent: mockRecordAuditEvent,
}));

import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  AUTH_COOKIE_NAME,
  signAuthToken,
  verifyAuthToken,
} from "@/server/auth/jwt";
import {
  extractAuthToken,
  getAuthContext,
  invalidateUserContext,
  type AuthenticatedUserContext,
} from "@/server/auth/context";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as meGet } from "@/app/api/auth/me/route";

const SAMPLE_USER: AuthenticatedUserContext = {
  id: "11111111-1111-4111-8111-111111111111",
  employeeCode: "EMP-001",
  email: "admin@rami.local",
  fullName: "Super Admin",
  roleId: "22222222-2222-4222-8222-222222222222",
  roleName: "Super Admin",
  isSystemRole: true,
  status: "ACTIVE",
  tokenVersion: 1,
};

describe("auth password helpers", () => {
  it("hashes and verifies matching and non-matching passwords", async () => {
    const hash = await hashPassword("SecretPass123!");
    expect(hash).not.toBe("SecretPass123!");
    await expect(verifyPassword("SecretPass123!", hash)).resolves.toBe(true);
    await expect(verifyPassword("WrongPass!", hash)).resolves.toBe(false);
    await expect(verifyPassword("", hash)).resolves.toBe(false);
  });
});

describe("auth JWT helpers", () => {
  it("round-trips valid tokens and rejects tampered or expired tokens", async () => {
    const token = await signAuthToken({
      sub: SAMPLE_USER.id,
      roleId: SAMPLE_USER.roleId,
      tv: 1,
    });

    const verified = await verifyAuthToken(token);
    expect(verified).toEqual({
      sub: SAMPLE_USER.id,
      roleId: SAMPLE_USER.roleId,
      tv: 1,
    });

    const tampered = `${token.slice(0, -4)}xxxx`;
    await expect(verifyAuthToken(tampered)).resolves.toBeNull();

    const expired = await signAuthToken(
      { sub: SAMPLE_USER.id, roleId: SAMPLE_USER.roleId, tv: 1 },
      -10,
    );
    await expect(verifyAuthToken(expired)).resolves.toBeNull();
  });
});

describe("extractAuthToken", () => {
  it("prefers Authorization Bearer header, falls back to rami_session cookie, and returns null if absent", () => {
    const reqWithBoth = new Request("http://localhost/api/auth/me", {
      headers: {
        authorization: "Bearer header-token",
        cookie: `${AUTH_COOKIE_NAME}=cookie-token`,
      },
    });
    expect(extractAuthToken(reqWithBoth)).toBe("header-token");

    const reqWithCookieOnly = new Request("http://localhost/api/auth/me", {
      headers: {
        cookie: `other=1; ${AUTH_COOKIE_NAME}=cookie-token`,
      },
    });
    expect(extractAuthToken(reqWithCookieOnly)).toBe("cookie-token");

    const reqWithNeither = new Request("http://localhost/api/auth/me");
    expect(extractAuthToken(reqWithNeither)).toBeNull();
  });
});

describe("getAuthContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns cached active user when tokenVersion matches", async () => {
    const token = await signAuthToken({
      sub: SAMPLE_USER.id,
      roleId: SAMPLE_USER.roleId,
      tv: 1,
    });
    mockGetCachedJson.mockResolvedValueOnce(SAMPLE_USER);

    const req = new Request("http://localhost/api/auth/me", {
      headers: { authorization: `Bearer ${token}` },
    });

    const ctx = await getAuthContext(req);
    expect(ctx).toEqual(SAMPLE_USER);
    expect(mockSelectLimit).not.toHaveBeenCalled();
  });

  it("rejects SUSPENDED users", async () => {
    const token = await signAuthToken({
      sub: SAMPLE_USER.id,
      roleId: SAMPLE_USER.roleId,
      tv: 1,
    });
    mockGetCachedJson.mockResolvedValueOnce({
      ...SAMPLE_USER,
      status: "SUSPENDED",
    });

    const req = new Request("http://localhost/api/auth/me", {
      headers: { authorization: `Bearer ${token}` },
    });

    await expect(getAuthContext(req)).resolves.toBeNull();
  });

  it("rejects tokens when tokenVersion mismatches", async () => {
    const token = await signAuthToken({
      sub: SAMPLE_USER.id,
      roleId: SAMPLE_USER.roleId,
      tv: 1,
    });
    mockGetCachedJson.mockResolvedValueOnce(null);
    mockSelectLimit.mockResolvedValueOnce([
      {
        ...SAMPLE_USER,
        tokenVersion: 2,
      },
    ]);

    const req = new Request("http://localhost/api/auth/me", {
      headers: { authorization: `Bearer ${token}` },
    });

    await expect(getAuthContext(req)).resolves.toBeNull();
  });

  it("invalidates user context cache key", async () => {
    await invalidateUserContext(SAMPLE_USER.id);
    expect(mockDeleteCacheKey).toHaveBeenCalledWith(
      `cache:user_ctx:${SAMPLE_USER.id}`,
    );
  });
});

describe("auth route handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("POST /api/auth/login validates password, sets HttpOnly cookie, and returns Bearer token", async () => {
    const passwordHash = await hashPassword("ChangeMe123!");
    mockSelectLimit.mockResolvedValueOnce([
      {
        ...SAMPLE_USER,
        passwordHash,
      },
    ]);
    mockUserUpdateWhere.mockResolvedValueOnce(undefined);
    mockRecordAuditEvent.mockResolvedValueOnce(undefined);

    const req = new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "ADMIN@RAMI.LOCAL",
        password: "ChangeMe123!",
      }),
    });

    const res = await loginPost(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { token: string; user: { email: string } };
    expect(body.token).toBeTruthy();
    expect(body.user.email).toBe("admin@rami.local");

    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${AUTH_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "LOGIN_SUCCESS" }),
    );
  });

  it("GET /api/auth/me returns 401 when unauthenticated", async () => {
    const req = new Request("http://localhost/api/auth/me");
    const res = await meGet(req);
    expect(res.status).toBe(401);
  });
});
