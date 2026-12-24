# External Integrations

**Analysis Date:** 2026-12-24

## APIs & External Services

**Mapping & Tile Rendering:**
- OpenStreetMap Tile Server - Serves map tiles (`https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`) for the admin live-map and route-history views (`src/components/maps/live-team-map.tsx`)
  - SDK/Client: `leaflet ^1.9.4` + `react-leaflet ^5.0.0`
  - Auth: None (public tile URL)

**UI Component Registry:**
- Aceternity UI Registry - Configured in `components.json` (`https://ui.aceternity.com/r/{name}.json`) for shadcn CLI component fetching

## Data Storage

**Databases:**
- Neon Postgres (PostgreSQL) - Primary relational store for users, roles, RBAC permissions, attendance logs, location history, documents, and audit logs (`src/server/db/schema/*.ts`)
  - Connection: `DATABASE_URL` (`src/env.ts`, `drizzle.config.ts`)
  - Client: `drizzle-orm/postgres-js` with `postgres` (`postgres.js`) in `src/server/db/index.ts`; automatically disables prepared statements (`prepare: !usesPooler`) when `-pooler` or `pgbouncer=true` is in `DATABASE_URL`. `@neondatabase/serverless ^1.2.2` is also present in `package.json`.

**File Storage:**
- S3-Compatible Object Storage (e.g., Cloudflare R2 / AWS S3) - Stores employee documents via short-lived presigned PUT/GET URLs (`src/server/lib/storage.ts`)
  - SDK/Client: `@aws-sdk/client-s3 ^3.1197.0` + `@aws-sdk/s3-request-presigner ^3.1197.0`
  - Auth: `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (`src/env.ts`)
  - Local Fallback: When S3 credentials are unset, `src/server/lib/storage.ts` issues HS256-signed tokens pointing to `/api/documents/local/[...key]` (`src/app/api/documents/local/`)

**Caching & Ephemeral State:**
- Upstash Redis - Serverless HTTP Redis used for live GPS telemetry (`user:loc:<userId>`, `sync:staging:<userId>`, `tracking:revoked:<userId>`, `ACTIVE_FIELD_USERS`), RBAC permission matrix caching (`cache:role_permissions:<roleId>`), user context caching (`cache:user_ctx:<userId>`), and health checks (`health:ping`) (`src/lib/redis.ts`, `src/server/auth/rbac.ts`, `src/app/api/health/route.ts`)
  - SDK/Client: `@upstash/redis ^1.41.1`
  - Auth: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (`src/env.ts`)

**Client-Side Offline Storage:**
- Browser IndexedDB (`rami-location-db`) - Queues GPS pings locally when offline and flushes to `/api/location/batch-sync` on reconnect (`src/lib/location-queue.ts`)
  - SDK/Client: `idb ^8.0.4`

## Authentication & Identity

**Auth Provider:**
- Custom internal authentication (`src/server/auth/jwt.ts`, `src/server/auth/password.ts`, `src/server/auth/context.ts`, `src/server/auth/rbac.ts`)
  - Implementation: `bcryptjs` (12 salt rounds) for password hashing; `jose` HS256 JWT stored in `rami_session` cookie (7-day TTL) with token-version (`tv`) revocation support and DB-backed dynamic per-module RBAC cached in Upstash Redis.
  - Endpoints: `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`

## Monitoring & Observability

**Error Tracking:**
- None detected (no external APM/error-tracking SDK configured)

**Health & Logs:**
- Health endpoint at `src/app/api/health/route.ts` (`GET /api/health`) checks Postgres (`roles` and `users` counts) and Upstash Redis (`health:ping` round-trip)
- Internal audit trail persisted to Postgres via `src/server/services/audit.ts` and viewed in `src/app/admin/audit-log/page.tsx`

## CI/CD & Deployment

**Hosting:**
- Self-hosted / Node.js Next.js server (`npm run build` / `npm run start`); Capacitor native shell (`capacitor.config.ts`) loads the hosted web app via `server.url` (`CAPACITOR_SERVER_URL` or `NEXT_PUBLIC_APP_URL`, defaulting to `http://10.0.2.2:3000` for Android emulator)

**CI Pipeline:**
- None detected (no `.github/workflows` or CI config files present)

## Environment Configuration

**Required env vars (see `.env.example` and `src/env.ts`):**
- `DATABASE_URL` - PostgreSQL / Neon connection string
- `AUTH_JWT_SECRET` - HS256 signing secret (min 32 chars) for session cookies and local document storage tokens
- `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` - Upstash Redis REST endpoint and token
- `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` - S3-compatible object storage (optional; falls back to local signed endpoints)
- `SEED_ADMIN_EMAIL` & `SEED_ADMIN_PASSWORD` - Initial Super Admin credentials for `npm run db:seed`
- `CAPACITOR_SERVER_URL` / `NEXT_PUBLIC_APP_URL` - Hosted URL for Capacitor `server.url` (`capacitor.config.ts`)

**Secrets location:**
- Local `.env` file (gitignored); example template in `.env.example`

## Webhooks & Callbacks

**Incoming:**
- None

**Outgoing:**
- None

---

*Integration audit: 2026-12-24*
