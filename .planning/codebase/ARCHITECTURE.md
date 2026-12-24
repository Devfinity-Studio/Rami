<!-- refreshed: 2026-12-24 -->
# Architecture

**Analysis Date:** 2026-12-24

## System Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         Client & Mobile Shell                           │
├──────────────────────┬───────────────────────┬──────────────────────────┤
│  Next.js App Router  │  tRPC + React Query   │  Capacitor 8 Native APIs │
│  `src/app/*/page.tsx`│  `src/lib/trpc/`      │  `src/lib/mobile/`       │
└──────────┬───────────┴───────────┬───────────┴────────────┬─────────────┘
           │                       │                        │
           ▼                       ▼                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     Next.js Server & API Layer                          │
├──────────────────────┬───────────────────────┬──────────────────────────┤
│  tRPC v11 Routers    │  REST Route Handlers  │  Auth & Dynamic RBAC     │
│  `src/server/api/`   │  `src/app/api/`       │  `src/server/auth/`      │
└──────────┬───────────┴───────────┬───────────┴────────────┬─────────────┘
           │                       │                        │
           ▼                       ▼                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                   Data, Telemetry & Storage Layer                       │
├──────────────────────┬───────────────────────┬──────────────────────────┤
│  Drizzle + Postgres  │  Upstash Redis        │  S3 / Local File Vault   │
│  `src/server/db/`    │  `src/lib/redis.ts`   │  `src/server/lib/storage`│
└──────────────────────┴───────────────────────┴──────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| App Router Pages | Client/server views for login, overview, attendance, documents, and admin consoles | `src/app/**/page.tsx` |
| App Shell | Authenticated navigation, RBAC-filtered sidebar/mobile drawer, offline sync banner | `src/components/layout/app-shell.tsx` |
| tRPC Client Provider | Configures `httpBatchLink` (`/api/trpc`), `superjson` transformer, and TanStack Query | `src/lib/trpc/client.tsx` |
| tRPC Server & Procedures | Builds `TRPCContext`, enforces `protectedProcedure` and `permissionProcedure(module, action)` | `src/server/api/trpc.ts` |
| tRPC Root Router | Aggregates domain routers (`roles`, `employees`, `audit`, `documents`, `attendance`, `location`) | `src/server/api/root.ts` |
| Auth & Session Context | Extracts Bearer/cookie JWT (`jose`), caches user context in Redis, checks `tokenVersion` & `ACTIVE` status | `src/server/auth/context.ts` |
| Dynamic RBAC Engine | Resolves per-role 10-module permission matrices (`own` vs `all` scope) with Redis cache + Postgres fallback | `src/server/auth/rbac.ts` |
| Audit Service | Records immutable audit events (`ROLE_*`, `ACCOUNT_*`, `DOCUMENT_*`, `ATTENDANCE_*`, `LOCATION_*`) | `src/server/services/audit.ts` |
| Drizzle DB Client | Singleton `postgres` + Drizzle ORM instance configured for pooled or direct Postgres connections | `src/server/db/index.ts` |
| Redis Telemetry & Cache | Manages Upstash Redis keys for RBAC/user caches, live coordinates (`user:loc:*`), staging lists, and revocations | `src/lib/redis.ts` |
| Offline GPS Queue | IndexedDB (`idb`) queue (`rami-location-db`) for offline GPS ping persistence and batch drain | `src/lib/location-queue.ts` |
| Capacitor Bridges | Native background geolocation watcher and native filesystem/share/browser bridges with web fallbacks | `src/lib/mobile/capacitor-location.ts`, `src/lib/mobile/capacitor-files.ts` |
| Document Storage Helper | Presigned S3/R2 URLs with HMAC-signed local filesystem fallback (`/api/documents/local`) | `src/server/lib/storage.ts` |

## Pattern Overview

**Overall:** Modular Full-Stack Monolith (Next.js App Router + tRPC + Drizzle ORM) with Hybrid Hot/Cold Telemetry and Capacitor `server.url` Mobile Wrapper.

**Key Characteristics:**
- **Dual API Surface:** Structured domain CRUD and queries run through tRPC (`/api/trpc/[trpc]`), while auth cookie endpoints (`/api/auth/*`), health checks (`/api/health`), local document streaming (`/api/documents/local`), and high-frequency GPS ingestion (`/api/location/*`) use Next.js REST Route Handlers.
- **Hot/Cold Location Pipeline:** High-frequency GPS pings stage in Upstash Redis (`user:loc:{id}`, `sync:staging:{id}`, `ACTIVE_FIELD_USERS`) and drain in batches to Postgres (`employee_locations`, `employee_tracking_status`) via `/api/location/batch-sync` and `src/server/lib/location-sync.ts`.
- **Dynamic Matrix RBAC:** Permissions are stored in `role_permissions` across 10 modules (`attendance`, `location`, `payroll`, `loans`, `shares`, `fleet`, `documents`, `crm`, `reports`, `admin_rbac`) with 5 actions (`view`, `create`, `edit`, `delete`, `export`) and `own` / `all` data scoping.
- **Capacitor `server.url` Shell:** Native Android/iOS builds load the hosted Next.js server (`capacitor.config.ts`) rather than static export, preserving SSR, Route Handlers, and server secrets while bridging native background GPS and file sharing.

## Layers

**Presentation & UI Layer:**
- Purpose: Renders responsive web and mobile-WebView interfaces, interactive Leaflet maps, and Capacitor onboarding/sync banners.
- Location: `src/app/`, `src/components/`
- Contains: Next.js App Router pages, `AppShell` (`src/components/layout/app-shell.tsx`), shadcn/Radix UI primitives (`src/components/ui/`), dynamic client-only Leaflet map (`src/components/maps/live-team-map.tsx`), and mobile dialogs (`src/components/mobile/`).
- Depends on: `src/lib/trpc/client.tsx`, `src/lib/mobile/`, `src/lib/location-queue.ts`
- Used by: End users (field/office employees and admins).

**API & Transport Layer:**
- Purpose: Validates inputs with `zod`, authenticates requests, enforces RBAC, and dispatches to server logic.
- Location: `src/app/api/`, `src/server/api/`
- Contains: tRPC routers (`src/server/api/routers/*.ts`), tRPC context/middleware (`src/server/api/trpc.ts`), and REST route handlers (`src/app/api/**/route.ts`).
- Depends on: `src/server/auth/`, `src/server/lib/`, `src/server/services/`, `src/server/db/`
- Used by: Frontend tRPC hooks, Capacitor background location plugin, and `fetch` calls.

**Auth, RBAC & Domain Services Layer:**
- Purpose: Enforces JWT verification, token-version invalidation, dynamic RBAC matrix evaluation, audit logging, and domain calculations.
- Location: `src/server/auth/`, `src/server/services/`, `src/server/lib/`
- Contains: JWT signing/verification (`jwt.ts`), bcrypt hashing (`password.ts`), session loading (`context.ts`), RBAC enforcement (`rbac.ts`), audit writer (`audit.ts`), attendance summaries (`attendance-summary.ts`), location sync/telemetry (`location-sync.ts`, `location-telemetry.ts`), and S3/local storage (`storage.ts`).
- Depends on: `src/server/db/`, `src/lib/redis.ts`, `src/env.ts`
- Used by: `src/server/api/routers/`, `src/app/api/`

**Persistence & Cache Layer:**
- Purpose: Provides ACID relational storage in Postgres and low-latency ephemeral state/caching in Upstash Redis.
- Location: `src/server/db/`, `src/lib/redis.ts`
- Contains: Drizzle schema modules (`src/server/db/schema/*.ts`), connection singleton (`src/server/db/index.ts`), seed script (`src/server/db/seed.ts`), and Redis key helpers (`src/lib/redis.ts`).
- Depends on: `postgres`, `drizzle-orm`, `@upstash/redis`, `src/env.ts`
- Used by: Server auth, services, and routers.

## Data Flow

### Primary Request Path (tRPC + Dynamic RBAC)

1. Client component invokes `trpc.<router>.<procedure>.useQuery/useMutation` via `TRPCReactProvider` (`src/lib/trpc/client.tsx:35-56`), sending batched requests to `/api/trpc/[trpc]`.
2. `createTRPCContext` (`src/server/api/trpc.ts:17-25`) calls `getAuthContext(req)` (`src/server/auth/context.ts:104-137`) to extract the `Authorization: Bearer` header or `rami_session` cookie, verify the JWT, and load user context from Redis (`cache:user_ctx:{id}`) or Postgres.
3. `permissionProcedure(module, action)` (`src/server/api/trpc.ts:52-74`) invokes `requirePermission(ctx.user, module, action)` (`src/server/auth/rbac.ts:138-167`), which resolves `RolePermissionMatrix` from Redis (`cache:role_permissions:{roleId}`) or `role_permissions` in Postgres and injects `permissions` and `scope` (`own` | `all`) into `ctx`.
4. The router executes Drizzle queries scoped by `ctx.scope` and `ctx.user.id`, records audit events via `recordAuditEvent` (`src/server/services/audit.ts:34-52`) on mutations, and returns `superjson`-serialized data.

### Location Tracking & Offline Sync Flow

1. `startShiftLocationWatcher` (`src/lib/mobile/capacitor-location.ts:82-150`) uses `@capacitor-community/background-geolocation` on native platforms or throttled `navigator.geolocation.watchPosition` on web.
2. Each coordinate calls `stageOrQueueLocationPing` (`src/lib/location-queue.ts:88-130`), which `POST`s to `/api/location/stage` (`src/app/api/location/stage/route.ts`).
3. `/api/location/stage` checks revocation in Redis (`tracking:revoked:{userId}`) and Postgres (`employee_tracking_status`), validates coordinates (`validateCoordinate`), writes live telemetry to `user:loc:{userId}` (15 min TTL), pushes to `sync:staging:{userId}` (48h TTL), and adds the user to `ACTIVE_FIELD_USERS`.
4. If offline or the request fails (non-403), `stageOrQueueLocationPing` persists the ping in IndexedDB (`rami-location-db` / `pending_pings` via `idb`).
5. On reconnect or manual/lifecycle flush, `/api/location/batch-sync` (`src/app/api/location/batch-sync/route.ts`) calls `drainStagedLocationsToDb` (`src/server/lib/location-sync.ts`) to deduplicate on `(employee_id, client_ping_id)` and upsert `employee_locations` and `employee_tracking_status`.
6. Admins can trigger `/api/location/emergency-revoke` (`src/app/api/location/emergency-revoke/route.ts`), which sets `tracking:revoked:{id}` in Redis, removes live telemetry, updates Postgres, and logs `LOCATION_EMERGENCY_REVOKED`.

**State Management:**
- Server/API state is managed by TanStack Query (`staleTime: 30_000`, `retry: 1` in `src/lib/trpc/client.tsx`).
- Session state is fetched from `/api/auth/me` inside `AppShell` (`src/components/layout/app-shell.tsx`).
- Offline GPS queue state is persisted in IndexedDB (`src/lib/location-queue.ts`) and surfaced via `rami:location-queue-updated` custom DOM events to `OfflineSyncBanner` (`src/components/mobile/offline-sync-banner.tsx`).

## Key Abstractions

**`permissionProcedure(module, action)`:**
- Purpose: Declarative tRPC middleware enforcing authentication and per-module RBAC permissions (`view`, `create`, `edit`, `delete`, `export`) while injecting `ctx.scope` (`own` | `all`).
- Examples: `src/server/api/trpc.ts`, `src/server/api/routers/employees.ts`, `src/server/api/routers/documents.ts`, `src/server/api/routers/attendance.ts`, `src/server/api/routers/location.ts`
- Pattern: Higher-order tRPC procedure builder wrapping `protectedProcedure`.

**`drainStagedLocationsToDb` & `stageOrQueueLocationPing`:**
- Purpose: Decouples high-frequency GPS ingestion from Postgres writes using Redis staging lists and client-side IndexedDB buffering with idempotent `clientPingId` deduplication.
- Examples: `src/lib/location-queue.ts`, `src/server/lib/location-sync.ts`, `src/app/api/location/stage/route.ts`, `src/app/api/location/batch-sync/route.ts`
- Pattern: Write-behind staging + idempotent batch drain.

**Dual Storage Driver (`storage.ts`):**
- Purpose: Abstracts S3/Cloudflare R2 presigned URLs and local filesystem HMAC-signed uploads/downloads behind a unified interface.
- Examples: `src/server/lib/storage.ts`, `src/app/api/documents/local/route.ts`
- Pattern: Environment-driven strategy (`isS3Configured()`) with local fallback.

## Entry Points

**Web & Mobile Shell Root:**
- Location: `src/app/layout.tsx`, `src/app/page.tsx`
- Triggers: Initial page load in browser or Capacitor WebView (`server.url` in `capacitor.config.ts`).
- Responsibilities: Mounts `TRPCReactProvider` + `Toaster`, renders `AppShell` and system health / document expiry overview cards.

**tRPC Catch-All Handler:**
- Location: `src/app/api/trpc/[trpc]/route.ts`
- Triggers: `GET`/`POST` requests to `/api/trpc/*`.
- Responsibilities: Bridges Next.js Fetch `Request` to `appRouter` (`src/server/api/root.ts`) with `createTRPCContext`.

**REST Endpoints:**
- Location: `src/app/api/auth/{login,logout,me}/route.ts`, `src/app/api/location/{stage,batch-sync,emergency-revoke}/route.ts`, `src/app/api/documents/local/route.ts`, `src/app/api/health/route.ts`
- Triggers: Direct HTTP `fetch` calls from UI, mobile background tasks, or health probes.
- Responsibilities: Cookie-based auth lifecycle, high-frequency GPS staging/draining/revocation, local document streaming, and DB/Redis readiness checks.

**Database Seeder:**
- Location: `src/server/db/seed.ts`
- Triggers: `npm run db:seed` (`tsx src/server/db/seed.ts`).
- Responsibilities: Seeds default system roles, RBAC permission matrices, default shift, and initial admin user.

## Architectural Constraints

- **Server-Only Boundaries:** `src/env.ts` and `src/server/db/index.ts` throw immediately if imported in a browser (`typeof window !== "undefined"`).
- **Client-Only Map Rendering:** `src/components/maps/live-team-map.tsx` imports `leaflet` and `leaflet/dist/leaflet.css` directly (`"use client"`) and must be loaded dynamically with `ssr: false` from Next.js pages to avoid `window is not defined` during SSR.
- **Global Singletons:** `src/server/db/index.ts` stores `pgClient` and `drizzleDb` on `globalThis` in non-production to prevent connection exhaustion during Next.js HMR; `src/lib/redis.ts` caches `redisClient` at module scope; `src/lib/location-queue.ts` and `src/lib/mobile/capacitor-location.ts` hold module-level `dbPromise` and `activeWatcher` state in the browser.
- **Pooler Compatibility:** `src/server/db/index.ts` disables prepared statements (`prepare: !usesPooler`) when `DATABASE_URL` targets Neon/PgBouncer poolers.
- **Capacitor `server.url` Mode:** `capacitor.config.ts` points native apps to `CAPACITOR_SERVER_URL` / `NEXT_PUBLIC_APP_URL` with `out/error.html` as the offline fallback; `output: "export"` is intentionally not used so Next.js API routes and server-side secrets remain intact.

## Anti-Patterns

### Unscoped Drizzle `update` or `delete` Calls

**What happens:** Calling `db.update(table).set(...)` or `db.delete(table)` without a `.where(...)` clause.
**Why it's wrong:** Can corrupt or wipe entire tables; enforced as a build-blocking lint error by `eslint-plugin-drizzle` in `eslint.config.js`.
**Do this instead:** Always chain `.where(eq(...))` on `db.update` and `db.delete` calls (see `src/app/api/location/emergency-revoke/route.ts`).

### Importing `src/env.ts` or `src/server/*` in Client Components

**What happens:** Importing server environment variables or database clients into `"use client"` modules.
**Why it's wrong:** Triggers runtime errors (`src/env.ts cannot be imported on the client`) or leaks secrets to the client bundle.
**Do this instead:** Keep client components limited to `import type` from `src/server/*` (as in `src/app/page.tsx` and `src/components/layout/app-shell.tsx`) and fetch data via tRPC or `/api/*`.

### Writing High-Frequency GPS Pings Directly to Postgres

**What happens:** Inserting every 5–15 second GPS coordinate directly into `employee_locations` in Postgres.
**Why it's wrong:** Exhausts serverless Postgres connections and inflates compute/egress costs.
**Do this instead:** Stage pings in Upstash Redis via `/api/location/stage` (with IndexedDB fallback in `src/lib/location-queue.ts`) and flush batches via `/api/location/batch-sync`.

## Error Handling

**Strategy:** Typed domain errors (`RbacError` in `src/server/auth/rbac.ts`) mapped to tRPC error codes (`TRPCError`) or HTTP JSON status codes (`400`, `401`, `403`, `500`), paired with `zod` schema validation at every API boundary.

**Patterns:**
- **tRPC Procedures:** `permissionProcedure` catches `RbacError` and rethrows `TRPCError` (`UNAUTHORIZED` / `FORBIDDEN`).
- **REST Route Handlers:** Wrap handlers in `try/catch`, return `NextResponse.json({ error }, { status })` for `ZodError` (`400`) and `RbacError` (`401`/`403`), and log/mask unexpected `500` failures.
- **Redis Graceful Degradation:** `src/lib/redis.ts` and `src/server/auth/rbac.ts` catch Redis errors and return `null`/`false` so Postgres remains the authoritative fallback.

## Cross-Cutting Concerns

**Logging:** `console.error` for fatal env misconfiguration (`src/env.ts`); structured domain activity is persisted to `audit_logs` via `recordAuditEvent` (`src/server/services/audit.ts`).
**Validation:** `zod` schemas validate environment variables (`src/env.ts`), tRPC procedure inputs, and REST request bodies.
**Authentication:** `jose` HS256 JWTs (`src/server/auth/jwt.ts`) carried in `httpOnly` cookie `rami_session` or `Authorization: Bearer` header, verified against `users.tokenVersion` and `users.status === "ACTIVE"` in `src/server/auth/context.ts`.

---

*Architecture analysis: 2026-12-24*
