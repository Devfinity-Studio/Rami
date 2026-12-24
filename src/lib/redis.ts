import { Redis } from "@upstash/redis";
import { env } from "@/env";

let redisClient: Redis | null = null;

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
