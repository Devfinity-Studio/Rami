import { TRPCError } from "@trpc/server";
import { length as turfLength, lineString as turfLineString } from "@turf/turf";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import {
  ACTIVE_FIELD_USERS_KEY,
  getRedisClient,
  readLiveTelemetryFromRedis,
  trackingRevokedKey,
  userLocationKey,
} from "@/lib/redis";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db } from "@/server/db";
import { roles, users } from "@/server/db/schema/auth";
import {
  employeeLocations,
  employeeTrackingStatus,
} from "@/server/db/schema/location";
import { classifyTrackingStatus } from "@/server/lib/location-telemetry";
import { recordAuditEvent } from "@/server/services/audit";

export const locationRouter = createTRPCRouter({
  getLiveTeam: permissionProcedure("location", "view").query(async ({ ctx }) => {
    if (ctx.scope !== "all") {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Admin scope required to view live team locations.",
      });
    }

    const rows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        employeeCode: users.employeeCode,
        email: users.email,
        roleName: roles.name,
        isRevoked: employeeTrackingStatus.isRevoked,
        revokedAt: employeeTrackingStatus.revokedAt,
        revokeReason: employeeTrackingStatus.revokeReason,
        lastPingAt: employeeTrackingStatus.lastPingAt,
        lastLat: employeeTrackingStatus.lastLat,
        lastLng: employeeTrackingStatus.lastLng,
        lastAccuracy: employeeTrackingStatus.lastAccuracy,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .leftJoin(
        employeeTrackingStatus,
        eq(users.id, employeeTrackingStatus.employeeId),
      )
      .where(eq(users.status, "ACTIVE"))
      .orderBy(asc(users.fullName));

    const userIds = rows.map((r) => r.id);
    const redisMap = await readLiveTelemetryFromRedis(userIds);
    const now = new Date();

    const summary = { online: 0, stale: 0, offline: 0, revoked: 0 };

    const employees = rows.map((row) => {
      const redisEntry = redisMap[row.id];
      const telemetry = redisEntry?.telemetry ?? null;
      const isRevoked = Boolean(row.isRevoked || redisEntry?.isRevoked);

      const effectivePingAt = telemetry?.recordedAt ?? row.lastPingAt ?? null;
      const lat = telemetry?.lat ?? row.lastLat ?? null;
      const lng = telemetry?.lng ?? row.lastLng ?? null;
      const accuracy = telemetry?.accuracy ?? row.lastAccuracy ?? null;

      const status = classifyTrackingStatus({
        isRevoked,
        lastPingAt: effectivePingAt,
        now,
      });

      if (status === "ONLINE_TRACKING") summary.online += 1;
      else if (status === "STALE") summary.stale += 1;
      else if (status === "REVOKED") summary.revoked += 1;
      else summary.offline += 1;

      return {
        id: row.id,
        fullName: row.fullName,
        employeeCode: row.employeeCode,
        email: row.email,
        roleName: row.roleName,
        status,
        isRevoked,
        revokedAt: row.revokedAt,
        revokeReason: row.revokeReason,
        lastPingAt: effectivePingAt ? new Date(effectivePingAt) : null,
        lat,
        lng,
        accuracy,
        speed: telemetry?.speed ?? null,
        heading: telemetry?.heading ?? null,
      };
    });

    return { employees, summary };
  }),

  getRouteHistory: permissionProcedure("location", "view")
    .input(
      z.object({
        employeeId: z.string().uuid(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      }),
    )
    .query(async ({ ctx, input }) => {
      if (ctx.scope !== "all" && input.employeeId !== ctx.user.id) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You can only view your own route history.",
        });
      }

      const startOfDay = new Date(`${input.date}T00:00:00.000Z`);
      const endOfDay = new Date(`${input.date}T23:59:59.999Z`);

      const points = await db
        .select({
          id: employeeLocations.id,
          clientPingId: employeeLocations.clientPingId,
          lat: employeeLocations.lat,
          lng: employeeLocations.lng,
          accuracy: employeeLocations.accuracy,
          speed: employeeLocations.speed,
          heading: employeeLocations.heading,
          source: employeeLocations.source,
          recordedAt: employeeLocations.recordedAt,
        })
        .from(employeeLocations)
        .where(
          and(
            eq(employeeLocations.employeeId, input.employeeId),
            gte(employeeLocations.recordedAt, startOfDay),
            lte(employeeLocations.recordedAt, endOfDay),
          ),
        )
        .orderBy(asc(employeeLocations.recordedAt));

      let distanceKm = 0;
      if (points.length >= 2) {
        const line = turfLineString(points.map((p) => [p.lng, p.lat]));
        distanceKm = Number(turfLength(line, { units: "kilometers" }).toFixed(2));
      }

      return {
        points,
        distanceKm,
        pointCount: points.length,
      };
    }),

  revokeTracking: permissionProcedure("location", "edit")
    .input(
      z.object({
        employeeId: z.string().uuid(),
        reason: z.string().max(500).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Admin scope required to revoke tracking.",
        });
      }

      const redis = getRedisClient();
      const now = new Date();

      if (redis) {
        await Promise.all([
          redis.set(trackingRevokedKey(input.employeeId), "1"),
          redis.del(userLocationKey(input.employeeId)),
          redis.srem(ACTIVE_FIELD_USERS_KEY, input.employeeId),
        ]);
      }

      await db
        .insert(employeeTrackingStatus)
        .values({
          employeeId: input.employeeId,
          status: "REVOKED",
          isRevoked: true,
          revokedAt: now,
          revokedById: ctx.user.id,
          revokeReason: input.reason ?? null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: employeeTrackingStatus.employeeId,
          set: {
            status: "REVOKED",
            isRevoked: true,
            revokedAt: now,
            revokedById: ctx.user.id,
            revokeReason: input.reason ?? null,
            updatedAt: now,
          },
        });

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "LOCATION_EMERGENCY_REVOKED",
        targetType: "user",
        targetId: input.employeeId,
        summary: `Emergency location tracking revoked for employee ${input.employeeId}`,
        metadata: { reason: input.reason ?? null },
      });

      return { ok: true, employeeId: input.employeeId, isRevoked: true };
    }),

  restoreTracking: permissionProcedure("location", "edit")
    .input(
      z.object({
        employeeId: z.string().uuid(),
        reason: z.string().max(500).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Admin scope required to restore tracking.",
        });
      }

      const redis = getRedisClient();
      const now = new Date();

      if (redis) {
        await redis.del(trackingRevokedKey(input.employeeId));
      }

      await db
        .insert(employeeTrackingStatus)
        .values({
          employeeId: input.employeeId,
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
        actorId: ctx.user.id,
        action: "LOCATION_TRACKING_RESTORED",
        targetType: "user",
        targetId: input.employeeId,
        summary: `Location tracking restored for employee ${input.employeeId}`,
        metadata: { reason: input.reason ?? null },
      });

      return { ok: true, employeeId: input.employeeId, isRevoked: false };
    }),
});
