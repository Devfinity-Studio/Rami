import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ACTIVE_FIELD_USERS_KEY,
  getRedisClient,
  locationStagingKey,
  trackingRevokedKey,
  userLocationKey,
} from "@/lib/redis";
import { getAuthContext } from "@/server/auth/context";
import { RbacError, requirePermission } from "@/server/auth/rbac";
import { db } from "@/server/db";
import { employeeTrackingStatus } from "@/server/db/schema/location";
import {
  validateCoordinate,
  type LiveTelemetryPayload,
} from "@/server/lib/location-telemetry";

const stagePayloadSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  accuracy: z.number().nullable().optional(),
  speed: z.number().nullable().optional(),
  heading: z.number().nullable().optional(),
  recordedAt: z.string().datetime({ offset: true }).optional(),
  clientPingId: z.string().min(1).max(128).optional(),
  source: z.string().min(1).max(32).optional(),
});

const LIVE_TELEMETRY_TTL_SECONDS = 900; // 15 min
const STAGING_LIST_TTL_SECONDS = 172_800; // 48 hours

export async function POST(req: Request) {
  try {
    const user = await getAuthContext(req);
    await requirePermission(user, "location", "create");
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
    }

    const redis = getRedisClient();

    // 1. Check revocation in Redis first, then fallback to Postgres
    let isRevoked = false;
    if (redis) {
      const revokedFlag = await redis.get<string | number | null>(
        trackingRevokedKey(user.id),
      );
      if (
        revokedFlag === "1" ||
        revokedFlag === 1 ||
        String(revokedFlag) === "true"
      ) {
        isRevoked = true;
      }
    }

    if (!isRevoked) {
      const [statusRow] = await db
        .select({ isRevoked: employeeTrackingStatus.isRevoked })
        .from(employeeTrackingStatus)
        .where(eq(employeeTrackingStatus.employeeId, user.id))
        .limit(1);
      if (statusRow?.isRevoked) {
        isRevoked = true;
        if (redis) {
          await redis.set(trackingRevokedKey(user.id), "1");
        }
      }
    }

    if (isRevoked) {
      return NextResponse.json(
        {
          error: "Tracking has been revoked by an administrator.",
          code: "TRACKING_REVOKED",
        },
        { status: 403 },
      );
    }

    // 2. Parse & validate coordinate payload
    const rawBody = await req.json().catch(() => null);
    const parsed = stagePayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid location payload.",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const coordCheck = validateCoordinate({
      lat: data.lat,
      lng: data.lng,
      accuracy: data.accuracy ?? null,
    });
    if (!coordCheck.valid) {
      return NextResponse.json({ error: coordCheck.reason }, { status: 400 });
    }

    const now = new Date();
    const clientPingId = data.clientPingId ?? randomUUID();
    const recordedAt = data.recordedAt ?? now.toISOString();
    const telemetry: LiveTelemetryPayload = {
      employeeId: user.id,
      lat: data.lat,
      lng: data.lng,
      accuracy: data.accuracy ?? null,
      speed: data.speed ?? null,
      heading: data.heading ?? null,
      recordedAt,
      clientPingId,
      source: data.source ?? "web",
    };

    // 3. Update Redis live telemetry & staging list in a single pipeline
    if (redis) {
      const serialized = JSON.stringify(telemetry);
      const stagingKey = locationStagingKey(user.id);
      if (typeof redis.pipeline === "function") {
        const pipe = redis.pipeline();
        pipe.set(userLocationKey(user.id), telemetry, {
          ex: LIVE_TELEMETRY_TTL_SECONDS,
        });
        pipe.sadd(ACTIVE_FIELD_USERS_KEY, user.id);
        pipe.rpush(stagingKey, serialized);
        pipe.expire(stagingKey, STAGING_LIST_TTL_SECONDS);
        await pipe.exec();
      } else {
        await Promise.all([
          redis.set(userLocationKey(user.id), telemetry, {
            ex: LIVE_TELEMETRY_TTL_SECONDS,
          }),
          redis.sadd(ACTIVE_FIELD_USERS_KEY, user.id),
          redis.rpush(stagingKey, serialized),
        ]);
        await redis.expire(stagingKey, STAGING_LIST_TTL_SECONDS);
      }
    } else {
      // Fallback to Postgres only when Redis is unavailable
      await db
        .insert(employeeTrackingStatus)
        .values({
          employeeId: user.id,
          status: "ONLINE_TRACKING",
          isRevoked: false,
          lastPingAt: new Date(recordedAt),
          lastLat: data.lat,
          lastLng: data.lng,
          lastAccuracy: data.accuracy ?? null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: employeeTrackingStatus.employeeId,
          set: {
            status: "ONLINE_TRACKING",
            lastPingAt: new Date(recordedAt),
            lastLat: data.lat,
            lastLng: data.lng,
            lastAccuracy: data.accuracy ?? null,
            updatedAt: now,
          },
        });
    }

    return NextResponse.json({
      ok: true,
      clientPingId,
      stagedAt: now.toISOString(),
    });
  } catch (error) {
    if (error instanceof RbacError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json(
      { error: "Failed to stage location ping." },
      { status: 500 },
    );
  }
}
