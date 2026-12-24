import { Redis } from "@upstash/redis";
import { env } from "@/env";
import type { LiveTelemetryPayload } from "@/server/lib/location-telemetry";

let redisClient: Redis | null = null;

export const ACTIVE_FIELD_USERS_KEY = "ACTIVE_FIELD_USERS";

export function userLocationKey(userId: string): string {
  return `user:loc:${userId}`;
}

export function locationStagingKey(userId: string): string {
  return `sync:staging:${userId}`;
}

export function trackingRevokedKey(userId: string): string {
  return `tracking:revoked:${userId}`;
}

export function getRedisClient(): Redis | null {
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    return null;
  }
  if (!redisClient) {
    redisClient = new Redis({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return redisClient;
}

export function rolePermissionsCacheKey(roleId: string): string {
  return `cache:role_permissions:${roleId}`;
}

export function userContextCacheKey(userId: string): string {
  return `cache:user_ctx:${userId}`;
}

export async function getCachedJson<T>(key: string): Promise<T | null> {
  const client = getRedisClient();
  if (!client) return null;
  try {
    const value = await client.get<T>(key);
    return value ?? null;
  } catch {
    return null;
  }
}

export async function setCachedJson<T>(
  key: string,
  value: T,
  ttlSeconds = 300,
): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;
  try {
    await client.set(key, value, { ex: ttlSeconds });
    return true;
  } catch {
    return false;
  }
}

export async function deleteCacheKey(key: string): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;
  try {
    await client.del(key);
    return true;
  } catch {
    return false;
  }
}

export interface LiveTelemetryEntry {
  telemetry: LiveTelemetryPayload | null;
  isRevoked: boolean;
}

export async function readLiveTelemetryFromRedis(
  userIds?: string[],
): Promise<Record<string, LiveTelemetryEntry>> {
  const result: Record<string, LiveTelemetryEntry> = {};
  const client = getRedisClient();
  if (!client) return result;

  try {
    const targetIds =
      userIds && userIds.length > 0
        ? userIds
        : await client.smembers<string[]>(ACTIVE_FIELD_USERS_KEY);

    if (!targetIds || targetIds.length === 0) {
      return result;
    }

    const locKeys = targetIds.map((id) => userLocationKey(id));
    const revokeKeys = targetIds.map((id) => trackingRevokedKey(id));

    const [locValues, revokeValues] = await Promise.all([
      client.mget<(LiveTelemetryPayload | string | null)[]>(...locKeys),
      client.mget<(string | number | null)[]>(...revokeKeys),
    ]);

    for (let i = 0; i < targetIds.length; i++) {
      const id = targetIds[i]!;
      const rawLoc = locValues[i];
      let telemetry: LiveTelemetryPayload | null = null;
      if (rawLoc) {
        if (typeof rawLoc === "string") {
          try {
            telemetry = JSON.parse(rawLoc) as LiveTelemetryPayload;
          } catch {
            telemetry = null;
          }
        } else {
          telemetry = rawLoc;
        }
      }

      const rawRevoke = revokeValues[i];
      const isRevoked =
        rawRevoke === "1" || rawRevoke === 1 || String(rawRevoke) === "true";

      result[id] = { telemetry, isRevoked };
    }
  } catch {
    return result;
  }

  return result;
}
