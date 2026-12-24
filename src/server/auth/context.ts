import { eq } from "drizzle-orm";
import { env } from "@/env";
import {
  deleteCacheKey,
  getCachedJson,
  setCachedJson,
  userContextCacheKey,
} from "@/lib/redis";
import { db } from "@/server/db";
import { roles, users } from "@/server/db/schema";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "./jwt";

export interface AuthenticatedUserContext {
  id: string;
  employeeCode: string | null;
  email: string;
  fullName: string;
  roleId: string;
  roleName: string;
  isSystemRole: boolean;
  status: "ACTIVE" | "SUSPENDED";
  tokenVersion: number;
}

const USER_CONTEXT_TTL_SECONDS = 300;

function parseCookieValue(cookieHeader: string, name: string): string | null {
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      const raw = part.slice(eqIndex + 1).trim();
      if (!raw) return null;
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

export function extractAuthToken(
  source: Request | { headers: Headers; cookies?: { get(name: string): { value: string } | undefined } },
): string | null {
  const authHeader = source.headers.get("authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]) {
      return match[1].trim();
    }
  }

  if ("cookies" in source && source.cookies) {
    const cookie = source.cookies.get(AUTH_COOKIE_NAME);
    if (cookie?.value) {
      return cookie.value;
    }
  }

  const cookieHeader = source.headers.get("cookie");
  if (cookieHeader) {
    return parseCookieValue(cookieHeader, AUTH_COOKIE_NAME);
  }

  return null;
}

async function loadUserContext(
  userId: string,
): Promise<AuthenticatedUserContext | null> {
  const cacheKey = userContextCacheKey(userId);
  const cached = await getCachedJson<AuthenticatedUserContext>(cacheKey);
  if (cached) {
    return cached;
  }

  const rows = await db
    .select({
      id: users.id,
      employeeCode: users.employeeCode,
      email: users.email,
      fullName: users.fullName,
      roleId: users.roleId,
      roleName: roles.name,
      isSystemRole: roles.isSystem,
      status: users.status,
      tokenVersion: users.tokenVersion,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, userId))
    .limit(1);

  const userCtx = rows[0] ?? null;
  if (!userCtx) {
    return null;
  }

  await setCachedJson(cacheKey, userCtx, USER_CONTEXT_TTL_SECONDS);
  return userCtx;
}

export const DEMO_ROLE_COOKIE = "rami_demo_role_id";

function extractDemoRoleId(
  source: Request | { headers: Headers; cookies?: { get(name: string): { value: string } | undefined } },
): string | null {
  const headerVal = source.headers.get("x-demo-role-id");
  if (headerVal) return headerVal.trim();

  if ("cookies" in source && source.cookies) {
    const c = source.cookies.get(DEMO_ROLE_COOKIE);
    if (c?.value) return c.value;
  }

  const cookieHeader = source.headers.get("cookie");
  if (cookieHeader) {
    return parseCookieValue(cookieHeader, DEMO_ROLE_COOKIE);
  }
  return null;
}

async function loadDemoUserContext(
  source: Request | { headers: Headers; cookies?: { get(name: string): { value: string } | undefined } },
): Promise<AuthenticatedUserContext | null> {
  const demoEmail = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
  const byEmail = await db
    .select({
      id: users.id,
      employeeCode: users.employeeCode,
      email: users.email,
      fullName: users.fullName,
      roleId: users.roleId,
      roleName: roles.name,
      isSystemRole: roles.isSystem,
      status: users.status,
      tokenVersion: users.tokenVersion,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.email, demoEmail))
    .limit(1);

  let baseUser = byEmail[0]?.status === "ACTIVE" ? byEmail[0] : null;
  if (!baseUser) {
    const anyActive = await db
      .select({
        id: users.id,
        employeeCode: users.employeeCode,
        email: users.email,
        fullName: users.fullName,
        roleId: users.roleId,
        roleName: roles.name,
        isSystemRole: roles.isSystem,
        status: users.status,
        tokenVersion: users.tokenVersion,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.status, "ACTIVE"))
      .limit(1);
    baseUser = anyActive[0] ?? null;
  }

  if (!baseUser) return null;

  const requestedRoleId = extractDemoRoleId(source);
  if (requestedRoleId && requestedRoleId !== baseUser.roleId) {
    const [targetRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.id, requestedRoleId))
      .limit(1);
    if (targetRole) {
      return {
        ...baseUser,
        roleId: targetRole.id,
        roleName: targetRole.name,
        isSystemRole: targetRole.isSystem,
      };
    }
  }

  return baseUser;
}

export async function getAuthContext(
  source: Request | { headers: Headers; cookies?: { get(name: string): { value: string } | undefined } },
): Promise<AuthenticatedUserContext | null> {
  const token = extractAuthToken(source);
  if (!token) {
    if (
      env.NODE_ENV === "development" &&
      env.DEMO_OPEN_ACCESS === "true"
    ) {
      return loadDemoUserContext(source);
    }
    return null;
  }

  const payload = await verifyAuthToken(token);
  if (!payload) {
    return null;
  }

  const userCtx = await loadUserContext(payload.sub);
  if (!userCtx) {
    return null;
  }

  if (userCtx.status !== "ACTIVE") {
    return null;
  }

  if (userCtx.tokenVersion !== payload.tv) {
    return null;
  }

  return userCtx;
}

export async function invalidateUserContext(userId: string): Promise<void> {
  await deleteCacheKey(userContextCacheKey(userId));
}
