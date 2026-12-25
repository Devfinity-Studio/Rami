import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://postgres:postgres@localhost:5432/rami_dev"),
  UPSTASH_REDIS_REST_URL: z.string().default(""),
  UPSTASH_REDIS_REST_TOKEN: z.string().default(""),
  AUTH_JWT_SECRET: z
    .string()
    .min(32)
    .default("dev-only-jwt-secret-change-in-production-32chars"),
  SEED_ADMIN_EMAIL: z.string().email().default("admin@rami.local"),
  SEED_ADMIN_PASSWORD: z.string().min(8).default("ChangeMe123!"),
  S3_ENDPOINT: z.string().default(""),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().default(""),
  S3_ACCESS_KEY_ID: z.string().default(""),
  S3_SECRET_ACCESS_KEY: z.string().default(""),
  AWS_ENDPOINT_URL_S3: z.string().default(""),
  AWS_REGION: z.string().default("us-east-2"),
  AWS_ACCESS_KEY_ID: z.string().default(""),
  AWS_SECRET_ACCESS_KEY: z.string().default(""),
  NEON_STORAGE_BUCKET: z.string().default("uploads"),
  STORAGE_SIGNING_SECRET: z.string().default(""),
  DEMO_OPEN_ACCESS: z.enum(["true", "false"]).default("false"),
});

const DEV_JWT_FALLBACK = "dev-only-jwt-secret-change-in-production-32chars";
const DEV_DB_FALLBACK = "postgresql://postgres:postgres@localhost:5432/rami_dev";

function loadEnv() {
  if (typeof window !== "undefined") {
    throw new Error("src/env.ts cannot be imported on the client");
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
    throw new Error("Invalid environment variables");
  }

  const data = parsed.data;
  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  if (data.NODE_ENV === "production" && !isBuildPhase) {
    if (data.AUTH_JWT_SECRET === DEV_JWT_FALLBACK) {
      throw new Error("AUTH_JWT_SECRET must be set to a secure secret in production.");
    }
    if (data.DATABASE_URL === DEV_DB_FALLBACK) {
      throw new Error("DATABASE_URL must be configured for production.");
    }
    const hasBucket = Boolean(data.S3_BUCKET || data.NEON_STORAGE_BUCKET);
    const hasAccessKey = Boolean(data.S3_ACCESS_KEY_ID || data.AWS_ACCESS_KEY_ID);
    const hasSecretKey = Boolean(
      data.S3_SECRET_ACCESS_KEY || data.AWS_SECRET_ACCESS_KEY,
    );
    if (!hasBucket || !hasAccessKey || !hasSecretKey) {
      throw new Error("Object storage credentials are required in production.");
    }
  }

  return data;
}

export const env = loadEnv();
