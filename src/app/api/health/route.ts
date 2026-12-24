import { count } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getRedisClient } from "@/lib/redis";
import { db } from "@/server/db";
import { roles, users } from "@/server/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  const timestamp = new Date().toISOString();

  let dbConnected = false;
  let rolesCount = 0;
  let usersCount = 0;
  let dbError: string | undefined;

  try {
    const [rolesResult, usersResult] = await Promise.all([
      db.select({ value: count() }).from(roles),
      db.select({ value: count() }).from(users),
    ]);
    rolesCount = Number(rolesResult[0]?.value ?? 0);
    usersCount = Number(usersResult[0]?.value ?? 0);
    dbConnected = true;
  } catch (err) {
    dbError = err instanceof Error ? err.message : "Database check failed";
  }

  let redisConnected = false;
  let redisError: string | undefined;

  try {
    const redis = getRedisClient();
    if (!redis) {
      redisError = "Redis client not configured";
    } else {
      const pingValue = `pong:${timestamp}`;
      await redis.set("health:ping", pingValue, { ex: 30 });
      const echoed = await redis.get<string>("health:ping");
      redisConnected = echoed === pingValue;
      if (!redisConnected) {
        redisError = "Redis round-trip mismatch";
      }
    }
  } catch (err) {
    redisError = err instanceof Error ? err.message : "Redis check failed";
  }

  const ok = dbConnected && redisConnected;

  return NextResponse.json(
    {
      ok,
      db: {
        connected: dbConnected,
        rolesCount,
        usersCount,
        ...(dbError ? { error: dbError } : {}),
      },
      redis: {
        connected: redisConnected,
        ...(redisError ? { error: redisError } : {}),
      },
      timestamp,
    },
    { status: ok ? 200 : 503 },
  );
}
