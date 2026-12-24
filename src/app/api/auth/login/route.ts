import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { env } from "@/env";
import { getRedisClient } from "@/lib/redis";
import {
  AUTH_COOKIE_NAME,
  AUTH_TOKEN_TTL_SECONDS,
  signAuthToken,
} from "@/server/auth/jwt";
import { verifyPassword } from "@/server/auth/password";
import { db } from "@/server/db";
import { roles, users } from "@/server/db/schema";
import { recordAuditEvent } from "@/server/services/audit";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const INVALID_CREDENTIALS_MESSAGE =
  "Invalid email or password. Check your credentials and try again, or contact an administrator if your account is suspended.";

export async function POST(req: Request) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 },
    );
  }

  const parsed = loginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: INVALID_CREDENTIALS_MESSAGE },
      { status: 400 },
    );
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();

  // Upstash Redis sliding-window rate limiting per IP and email
  if (env.NODE_ENV !== "test") {
    const redis = getRedisClient();
    if (redis) {
      const ip =
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
      const rateKey = `ratelimit:login:${ip}:${normalizedEmail}`;
      const attempts = await redis.incr(rateKey);
      if (attempts === 1) {
        await redis.expire(rateKey, 900); // 15 min window
      }
      if (attempts > 10) {
        return NextResponse.json(
          { error: "Too many login attempts. Please try again in 15 minutes." },
          { status: 429, headers: { "Retry-After": "900" } },
        );
      }
    }
  }

  const rows = await db
    .select({
      id: users.id,
      employeeCode: users.employeeCode,
      email: users.email,
      fullName: users.fullName,
      passwordHash: users.passwordHash,
      roleId: users.roleId,
      roleName: roles.name,
      status: users.status,
      tokenVersion: users.tokenVersion,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  const user = rows[0] ?? null;

  if (!user) {
    await recordAuditEvent({
      actorId: null,
      action: "LOGIN_FAILED",
      targetType: "auth",
      targetId: normalizedEmail,
      summary: `Failed login attempt for unknown email ${normalizedEmail}`,
      metadata: { reason: "unknown_email" },
    });
    return NextResponse.json(
      { error: INVALID_CREDENTIALS_MESSAGE },
      { status: 401 },
    );
  }

  const passwordValid = await verifyPassword(
    parsed.data.password,
    user.passwordHash,
  );
  if (!passwordValid) {
    await recordAuditEvent({
      actorId: user.id,
      action: "LOGIN_FAILED",
      targetType: "auth",
      targetId: user.id,
      summary: `Failed login attempt for ${user.email}`,
      metadata: { reason: "invalid_password" },
    });
    return NextResponse.json(
      { error: INVALID_CREDENTIALS_MESSAGE },
      { status: 401 },
    );
  }

  if (user.status !== "ACTIVE") {
    await recordAuditEvent({
      actorId: user.id,
      action: "LOGIN_FAILED",
      targetType: "auth",
      targetId: user.id,
      summary: `Blocked login attempt for suspended user ${user.email}`,
      metadata: { reason: "account_suspended" },
    });
    return NextResponse.json(
      { error: INVALID_CREDENTIALS_MESSAGE },
      { status: 403 },
    );
  }

  await db
    .update(users)
    .set({ lastLoginAt: new Date(), updatedAt: new Date() })
    .where(eq(users.id, user.id));

  await recordAuditEvent({
    actorId: user.id,
    action: "LOGIN_SUCCESS",
    targetType: "auth",
    targetId: user.id,
    summary: `User ${user.email} signed in`,
    metadata: { roleId: user.roleId },
  });

  const token = await signAuthToken({
    sub: user.id,
    roleId: user.roleId,
    tv: user.tokenVersion,
  });

  const response = NextResponse.json({
    token,
    user: {
      id: user.id,
      employeeCode: user.employeeCode,
      email: user.email,
      fullName: user.fullName,
      roleId: user.roleId,
      roleName: user.roleName,
      status: user.status,
    },
  });

  response.cookies.set({
    name: AUTH_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: AUTH_TOKEN_TTL_SECONDS,
  });

  return response;
}
