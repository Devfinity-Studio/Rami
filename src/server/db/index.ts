import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/env";
import * as schema from "./schema";

if (typeof window !== "undefined") {
  throw new Error("src/server/db/index.ts cannot be imported on the client");
}

const globalForDb = globalThis as unknown as {
  pgClient: ReturnType<typeof postgres> | undefined;
  drizzleDb: PostgresJsDatabase<typeof schema> | undefined;
};

function createPgClient() {
  const usesPooler =
    env.DATABASE_URL.includes("-pooler") ||
    env.DATABASE_URL.includes("pgbouncer=true");

  return postgres(env.DATABASE_URL, {
    prepare: !usesPooler,
    max: env.NODE_ENV === "production" ? 10 : 5,
  });
}

const pgClient = globalForDb.pgClient ?? createPgClient();
if (env.NODE_ENV !== "production") {
  globalForDb.pgClient = pgClient;
}

export const db =
  globalForDb.drizzleDb ?? drizzle(pgClient, { schema });

if (env.NODE_ENV !== "production") {
  globalForDb.drizzleDb = db;
}

export type Database = typeof db;
