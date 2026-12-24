import { randomUUID } from "node:crypto";
import { locationStagingKey } from "@/lib/redis";
import { db, type Database } from "@/server/db";
import { employeeLocations } from "@/server/db/schema/location";
import {
  validateCoordinate,
  type LiveTelemetryPayload,
} from "@/server/lib/location-telemetry";

export interface SyncPointInput {
  clientPingId: string;
  lat: number;
  lng: number;
  accuracy?: number | null;
  speed?: number | null;
  heading?: number | null;
  recordedAt: string;
  source?: string;
}

export interface RedisSyncClient {
  exists: (...keys: string[]) => Promise<number>;
  rename: (source: string, destination: string) => Promise<unknown>;
  lrange: <T = string>(
    key: string,
    start: number,
    stop: number,
  ) => Promise<T[]>;
  del: (...keys: string[]) => Promise<number>;
  set?: (
    key: string,
    value: unknown,
    opts?: { nx?: boolean; ex?: number },
  ) => Promise<unknown>;
}

export interface DrainStagedLocationsResult {
  insertedCount: number;
  totalProcessed: number;
  processingKey: string | null;
}

/**
 * Atomically drains Redis staging list (RENAME -> LRANGE -> Postgres ON CONFLICT DO NOTHING -> DEL)
 * and merges any client-supplied offline points.
 * The processing key is deleted ONLY after the Postgres insert succeeds.
 */
export async function drainStagedLocationsToDb(params: {
  employeeId: string;
  redis: RedisSyncClient | null;
  database?: Database;
  clientPoints?: SyncPointInput[];
}): Promise<DrainStagedLocationsResult> {
  const { employeeId, redis, database = db, clientPoints = [] } = params;
  const stagingKey = locationStagingKey(employeeId);
  const lockKey = `sync:lock:${employeeId}`;
  let lockAcquired = false;
  let processingKey: string | null = null;
  const stagedPayloads: SyncPointInput[] = [];

  if (redis) {
    if (typeof redis.set === "function") {
      const lockRes = await redis.set(lockKey, "1", { nx: true, ex: 30 });
      if (!lockRes) {
        return { insertedCount: 0, totalProcessed: 0, processingKey: null };
      }
      lockAcquired = true;
    }

    const hasStaging = await redis.exists(stagingKey);
    if (hasStaging > 0) {
      processingKey = `sync:processing:${employeeId}:${randomUUID()}`;
      try {
        await redis.rename(stagingKey, processingKey);
      } catch {
        // Race condition: another concurrent request may have just renamed it
        processingKey = null;
      }

      if (processingKey) {
        const rawItems = await redis.lrange<string | LiveTelemetryPayload>(
          processingKey,
          0,
          -1,
        );
        for (const item of rawItems) {
          try {
            const parsed =
              typeof item === "string"
                ? (JSON.parse(item) as Partial<LiveTelemetryPayload>)
                : item;
            if (
              parsed &&
              typeof parsed.lat === "number" &&
              typeof parsed.lng === "number" &&
              typeof parsed.clientPingId === "string" &&
              typeof parsed.recordedAt === "string"
            ) {
              stagedPayloads.push({
                clientPingId: parsed.clientPingId,
                lat: parsed.lat,
                lng: parsed.lng,
                accuracy: parsed.accuracy ?? null,
                speed: parsed.speed ?? null,
                heading: parsed.heading ?? null,
                recordedAt: parsed.recordedAt,
                source: parsed.source ?? "web",
              });
            }
          } catch {
            // Skip malformed Redis entry
          }
        }
      }
    }
  }

  if (redis && lockAcquired) {
    await redis.del(lockKey).catch(() => {});
  }

  // Merge staged + client offline points, deduplicating by clientPingId
  const deduped = new Map<string, SyncPointInput>();
  for (const pt of [...stagedPayloads, ...clientPoints]) {
    const check = validateCoordinate({
      lat: pt.lat,
      lng: pt.lng,
      accuracy: pt.accuracy ?? null,
    });
    if (!check.valid) continue;

    const recordedDate = new Date(pt.recordedAt);
    if (Number.isNaN(recordedDate.getTime())) continue;

    deduped.set(pt.clientPingId, pt);
  }

  const validPoints = Array.from(deduped.values());
  let insertedCount = 0;

  if (validPoints.length > 0) {
    const rowsToInsert = validPoints.map((pt) => ({
      employeeId,
      clientPingId: pt.clientPingId,
      lat: pt.lat,
      lng: pt.lng,
      accuracy: pt.accuracy ?? null,
      speed: pt.speed ?? null,
      heading: pt.heading ?? null,
      source: pt.source ?? "web",
      recordedAt: new Date(pt.recordedAt),
    }));

    const inserted = await database
      .insert(employeeLocations)
      .values(rowsToInsert)
      .onConflictDoNothing({
        target: [employeeLocations.employeeId, employeeLocations.clientPingId],
      })
      .returning({ id: employeeLocations.id });

    insertedCount = inserted.length;
  }

  // Delete processing key ONLY after Postgres insert has succeeded
  if (redis && processingKey) {
    await redis.del(processingKey);
  }

  return {
    insertedCount,
    totalProcessed: validPoints.length,
    processingKey,
  };
}
