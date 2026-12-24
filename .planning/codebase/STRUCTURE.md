# Codebase Structure

**Analysis Date:** 2026-12-24

## Directory Layout

```text
rami/
├── .agents/                    # Local agent skills (redis-best-practices, upstash-redis-js)
├── .gravitas/                  # Gravitas verification session contracts
├── .planning/                  # GSD planning, roadmap, research, and codebase docs
│   ├── codebase/               # Architecture, structure, stack, conventions, concerns docs
│   ├── phases/                 # Phase plans, summaries, context, and UI specs
│   └── research/               # Initial stack, features, pitfalls, and architecture research
├── out/                        # Capacitor minimal offline fallback webDir (`error.html`)
├── src/
│   ├── app/                    # Next.js App Router pages and API route handlers
│   │   ├── admin/              # Admin-scoped management consoles
│   │   ├── api/                # REST Route Handlers + tRPC catch-all endpoint
│   │   ├── attendance/         # Employee daily attendance & shift check-in/out page
│   │   ├── documents/          # Employee document vault page
│   │   └── login/              # Authentication page
│   ├── components/             # Reusable React UI, layout, map, and mobile components
│   │   ├── layout/             # Authenticated `AppShell` navigation wrapper
│   │   ├── maps/               # Client-only Leaflet live map & route trail component
│   │   ├── mobile/             # Capacitor location onboarding & offline sync banner
│   │   └── ui/                 # shadcn / Radix UI primitive components
│   ├── lib/                    # Client/isomorphic helpers, Redis client, tRPC & mobile bridges
│   │   ├── mobile/             # Capacitor native geolocation and file/share bridges
│   │   └── trpc/               # tRPC React Query client provider
│   ├── server/                 # Server-only backend code (never imported in client bundles)
│   │   ├── api/                # tRPC initialization, context, and domain routers
│   │   ├── auth/               # JWT, bcrypt, session context, and dynamic RBAC engine
│   │   ├── db/                 # Drizzle client, schema modules, and database seeder
│   │   ├── lib/                # Domain helpers (storage, attendance summary, location sync)
│   │   └── services/           # Cross-cutting services (audit logging)
│   ├── styles/                 # Tailwind CSS v4 global stylesheet
│   └── env.ts                  # Zod-validated server environment loader
├── tests/
│   └── unit/                   # Vitest unit & integration test suites
├── capacitor.config.ts         # Capacitor 8 native iOS/Android `server.url` config
├── components.json             # shadcn/ui CLI configuration
├── drizzle.config.ts           # Drizzle Kit migration config (`./drizzle` output)
├── eslint.config.js            # ESLint 9 + `eslint-plugin-drizzle` flat config
├── next.config.ts              # Next.js 15 configuration
├── package.json                # Dependencies and npm scripts
├── tsconfig.json               # TypeScript strict config with `@/*` -> `./src/*` alias
└── vitest.config.ts            # Vitest node-environment test config
```

## Directory Purposes

**`src/app/`:**
- Purpose: Next.js App Router entry points for UI pages and backend HTTP endpoints.
- Contains: `layout.tsx`, `page.tsx`, feature routes (`login/`, `attendance/`, `documents/`), admin routes (`admin/attendance/`, `admin/audit-log/`, `admin/employees/`, `admin/live-map/`, `admin/roles/`), and API routes (`api/`).
- Key files: `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/api/trpc/[trpc]/route.ts`, `src/app/api/health/route.ts`

**`src/components/`:**
- Purpose: Shared UI building blocks and domain-specific client components.
- Contains: `layout/app-shell.tsx`, `maps/live-team-map.tsx`, `mobile/location-onboarding-dialog.tsx`, `mobile/offline-sync-banner.tsx`, and `ui/*.tsx` primitives.
- Key files: `src/components/layout/app-shell.tsx`, `src/components/maps/live-team-map.tsx`

**`src/lib/`:**
- Purpose: Browser/isomorphic utilities, IndexedDB offline queue, Upstash Redis client, tRPC React provider, and Capacitor native wrappers.
- Contains: `redis.ts`, `location-queue.ts`, `utils.ts`, `trpc/client.tsx`, `mobile/capacitor-location.ts`, `mobile/capacitor-files.ts`.
- Key files: `src/lib/redis.ts`, `src/lib/location-queue.ts`, `src/lib/trpc/client.tsx`

**`src/server/`:**
- Purpose: All server-only backend logic, database schemas, auth/RBAC enforcement, and tRPC routers.
- Contains: `api/root.ts`, `api/trpc.ts`, `api/routers/*.ts`, `auth/*.ts`, `db/index.ts`, `db/schema.ts`, `db/schema/*.ts`, `db/seed.ts`, `lib/*.ts`, `services/audit.ts`.
- Key files: `src/server/api/root.ts`, `src/server/api/trpc.ts`, `src/server/auth/rbac.ts`, `src/server/db/index.ts`, `src/server/db/schema.ts`

**`tests/unit/`:**
- Purpose: Automated Vitest verification suites for domain logic, RBAC, auth, and mobile helpers.
- Contains: `attendance.test.ts`, `audit.test.ts`, `auth.test.ts`, `documents.test.ts`, `location.test.ts`, `mobile.test.ts`, `rbac.test.ts`, `smoke.test.ts`.
- Key files: `tests/unit/rbac.test.ts`, `tests/unit/location.test.ts`, `tests/unit/attendance.test.ts`

## Key File Locations

**Entry Points:**
- `src/app/layout.tsx`: Root HTML layout with `Inter` font, `TRPCReactProvider`, and `Toaster`.
- `src/app/page.tsx`: Main dashboard overview page.
- `src/app/api/trpc/[trpc]/route.ts`: tRPC HTTP batch handler.
- `src/server/db/seed.ts`: CLI database bootstrapper (`npm run db:seed`).

**Configuration:**
- `src/env.ts`: Server-side Zod environment schema.
- `capacitor.config.ts`: Capacitor `com.rami.ops` native shell configuration.
- `drizzle.config.ts`: Drizzle ORM schema and migration output configuration.
- `eslint.config.js`: Linting rules including `drizzle/enforce-delete-with-where` and `drizzle/enforce-update-with-where`.
- `vitest.config.ts`: Vitest alias (`@` -> `./src`) and test glob configuration.

**Core Logic:**
- `src/server/api/root.ts`: Registers all tRPC routers.
- `src/server/auth/rbac.ts`: Dynamic permission matrix loader and `requirePermission` guard.
- `src/server/auth/context.ts`: JWT extraction and Redis-cached user context loader.
- `src/server/lib/location-sync.ts`: Drains staged Redis/IndexedDB GPS points into Postgres.
- `src/server/lib/storage.ts`: Presigned S3/R2 and signed local document storage driver.

**Testing:**
- `tests/unit/*.test.ts`: Unit and integration test suites executed via `npm test`.

## Naming Conventions

**Files:**
- `kebab-case.ts` / `kebab-case.tsx`: Used consistently across all source files, components, routes, and tests (e.g., `app-shell.tsx`, `location-telemetry.ts`, `live-team-map.tsx`).
- `page.tsx` / `route.ts` / `layout.tsx`: Standard Next.js App Router conventions inside `src/app/`.
- `*.test.ts`: Vitest test files inside `tests/unit/`.

**Directories:**
- `kebab-case`: All route and feature directories (e.g., `live-map/`, `audit-log/`, `batch-sync/`, `emergency-revoke/`).
- `[param]`: Next.js dynamic route segments (e.g., `src/app/api/trpc/[trpc]/`).

## Where to Add New Code

**New Feature / Domain Module:**
- Schema: Add a new schema module in `src/server/db/schema/<domain>.ts` and re-export it from `src/server/db/schema.ts`.
- tRPC Router: Create `src/server/api/routers/<domain>.ts` using `permissionProcedure("<module>", "<action>")` and register it in `src/server/api/root.ts`.
- Domain Helpers: Place deterministic business logic in `src/server/lib/<domain>-*.ts`.
- Pages: Add employee views under `src/app/<domain>/page.tsx` and admin views under `src/app/admin/<domain>/page.tsx`, then register navigation items in `NAV_ITEMS` in `src/components/layout/app-shell.tsx`.
- Tests: Add unit/integration tests in `tests/unit/<domain>.test.ts`.

**New REST Endpoint:**
- Implementation: Create `src/app/api/<area>/<endpoint>/route.ts` exporting HTTP method handlers (`GET`, `POST`, etc.) with `getAuthContext` + `requirePermission` + `zod` validation.

**New UI Component:**
- Primitive UI: Add shadcn components under `src/components/ui/`.
- Feature/Composite UI: Place under `src/components/<feature>/<component-name>.tsx`.

**Utilities:**
- Shared client/isomorphic helpers: `src/lib/<utility>.ts` (or `src/lib/mobile/` for Capacitor-specific wrappers).
- Server-only helpers: `src/server/lib/<utility>.ts`.

## Special Directories

**`out/`:**
- Purpose: Minimal static `webDir` referenced by `capacitor.config.ts` containing `error.html` for offline native fallback.
- Generated: No (static fallback).
- Committed: Yes.

**`.next/`:**
- Purpose: Next.js build and dev server cache.
- Generated: Yes.
- Committed: No (gitignored).

**`.planning/`:**
- Purpose: GSD project roadmap, phase plans, research, and `.planning/codebase/` analysis documents.
- Generated: Partially (via GSD commands).
- Committed: Yes.

**`.gravitas/`:**
- Purpose: Gravitas verification session contracts (e.g., `.gravitas/sessions/phase-1/contract.json`).
- Generated: Yes.
- Committed: Yes.

---

*Structure analysis: 2026-12-24*
