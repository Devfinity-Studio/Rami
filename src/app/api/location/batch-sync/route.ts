import { NextResponse } from "next/server";
import { z } from "zod";
import { getRedisClient } from "@/lib/redis";
import { getAuthContext } from "@/server/auth/context";
import { RbacError, requirePermission } from "@/server/auth/rbac";
import {
  drainStagedLocationsToDb,
  type RedisSyncClient,
} from "@/server/lib/location-sync";

const batchSyncSchema = z
  .object({
    employeeId: z.string().uuid().optional(),
    points: z
      .array(
        z.object({
          clientPingId: z.string().min(1).max(128),
          lat: z.number(),
          lng: z.number(),
          accuracy: z.number().nullable().optional(),
          speed: z.number().nullable().optional(),
          heading: z.number().nullable().optional(),
          recordedAt: z.string().datetime({ offset: true }),
          source: z.string().min(1).max(32).optional(),
        }),
      )
      .optional(),
  })
  .optional();

export async function POST(req: Request) {
  try {
    const user = await getAuthContext(req);
    const perm = await requirePermission(user, "location", "create");
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
    }

    const rawBody = await req.json().catch(() => ({}));
    const parsed = batchSyncSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid batch-sync payload.",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const requestedEmployeeId = parsed.data?.employeeId;
    let targetEmployeeId = user.id;

    if (requestedEmployeeId && requestedEmployeeId !== user.id) {
      if (!perm.permissions.location.canEdit || perm.scope !== "all") {
        return NextResponse.json(
          { error: "Forbidden: cannot sync locations for another employee." },
          { status: 403 },
        );
      }
      targetEmployeeId = requestedEmployeeId;
    }

    const redis = getRedisClient() as unknown as RedisSyncClient | null;
    const result = await drainStagedLocationsToDb({
      employeeId: targetEmployeeId,
      redis,
      clientPoints: parsed.data?.points ?? [],
    });

    return NextResponse.json({
      ok: true,
      insertedCount: result.insertedCount,
      totalProcessed: result.totalProcessed,
    });
  } catch (error) {
    if (error instanceof RbacError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json(
      { error: "Failed to batch-sync locations." },
      { status: 500 },
    );
  }
}
