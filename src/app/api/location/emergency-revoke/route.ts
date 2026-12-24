import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ACTIVE_FIELD_USERS_KEY,
  getRedisClient,
  trackingRevokedKey,
  userLocationKey,
} from "@/lib/redis";
import { getAuthContext } from "@/server/auth/context";
import { RbacError, requirePermission } from "@/server/auth/rbac";
import { db } from "@/server/db";
import { employeeTrackingStatus } from "@/server/db/schema/location";
import { recordAuditEvent } from "@/server/services/audit";

const emergencyRevokeSchema = z.object({
  employeeId: z.string().uuid(),
  reason: z.string().max(500).optional(),
  action: z.enum(["revoke", "restore"]).default("revoke"),
});

export async function POST(req: Request) {
  try {
    const user = await getAuthContext(req);
    const perm = await requirePermission(user, "location", "edit");
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
    }

    if (perm.scope !== "all") {
      return NextResponse.json(
        { error: "Forbidden: admin scope required to revoke tracking." },
        { status: 403 },
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = emergencyRevokeSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid emergency-revoke payload.",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const { employeeId, reason, action } = parsed.data;
    const redis = getRedisClient();
    const now = new Date();

    if (action === "revoke") {
      if (redis) {
        await Promise.all([
          redis.set(trackingRevokedKey(employeeId), "1"),
          redis.del(userLocationKey(employeeId)),
          redis.srem(ACTIVE_FIELD_USERS_KEY, employeeId),
        ]);
      }

      await db
        .insert(employeeTrackingStatus)
        .values({
          employeeId,
          status: "REVOKED",
          isRevoked: true,
          revokedAt: now,
          revokedById: user.id,
          revokeReason: reason ?? null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: employeeTrackingStatus.employeeId,
          set: {
            status: "REVOKED",
            isRevoked: true,
            revokedAt: now,
            revokedById: user.id,
            revokeReason: reason ?? null,
            updatedAt: now,
          },
        });

      await recordAuditEvent({
        actorId: user.id,
        action: "LOCATION_EMERGENCY_REVOKED",
        targetType: "user",
        targetId: employeeId,
        summary: `Emergency location tracking revoked for employee ${employeeId}`,
        metadata: { reason: reason ?? null },
      });

      return NextResponse.json({
        ok: true,
        employeeId,
        isRevoked: true,
      });
    }

    // Restore tracking
    if (redis) {
      await redis.del(trackingRevokedKey(employeeId));
    }

    await db
      .insert(employeeTrackingStatus)
      .values({
        employeeId,
        status: "OFFLINE",
        isRevoked: false,
        revokedAt: null,
        revokedById: null,
        revokeReason: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: employeeTrackingStatus.employeeId,
        set: {
          status: "OFFLINE",
          isRevoked: false,
          revokedAt: null,
          revokedById: null,
          revokeReason: null,
          updatedAt: now,
        },
      });

    await recordAuditEvent({
      actorId: user.id,
      action: "LOCATION_TRACKING_RESTORED",
      targetType: "user",
      targetId: employeeId,
      summary: `Location tracking restored for employee ${employeeId}`,
      metadata: { reason: reason ?? null },
    });

    return NextResponse.json({
      ok: true,
      employeeId,
      isRevoked: false,
    });
  } catch (error) {
    if (error instanceof RbacError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json(
      { error: "Failed to update tracking revocation state." },
      { status: 500 },
    );
  }
}
