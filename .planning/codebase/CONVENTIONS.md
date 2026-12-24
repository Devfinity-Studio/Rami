# Coding Conventions

**Analysis Date:** 2026-12-24

## Naming Patterns

**Files:**
- Use `kebab-case` for all component, library, utility, and test files: `app-shell.tsx`, `location-telemetry.ts`, `attendance-summary.ts`, `capacitor-files.ts`
- Next.js App Router pages and route handlers follow framework conventions: `page.tsx`, `layout.tsx`, `route.ts` under `src/app/`
- Dynamic route segments use bracket syntax: `src/app/api/trpc/[trpc]/route.ts`, `src/app/api/documents/local/[key]/route.ts`
- Drizzle schema files are grouped by domain under `src/server/db/schema/` (e.g., `auth.ts`, `attendance.ts`, `documents.ts`, `location.ts`) and re-exported from `src/server/db/schema.ts`
- Test files use `*.test.ts` under `tests/unit/` (e.g., `tests/unit/attendance.test.ts`, `tests/unit/rbac.test.ts`)

**Functions:**
- Use `camelCase` for functions, helpers, tRPC procedures, and React hooks: `requirePermission`, `computeWorkedMinutes`, `formatWorkDate`, `recordAuditEvent`, `createTRPCContext`
- Next.js Route Handlers export uppercase HTTP method names: `GET`, `POST`, `PUT`, `DELETE` (e.g., `src/app/api/location/stage/route.ts`, `src/app/api/health/route.ts`)
- Factory/assertion helpers use descriptive prefixes: `buildDefaultPermissionMatrix`, `assertAllScope`, `evaluateCheckInStatus`, `isUniqueViolation`

**Variables:**
- Use `camelCase` for local variables, parameters, and mutable state: `workDate`, `assignedShift`, `isRevoked`, `redisClient`
- Use `UPPER_SNAKE_CASE` for module-level constants, enum tuple arrays, Redis key constants, and static configuration lists:
  - `RBAC_MODULES`, `RBAC_ACTIONS`, `ATTENDANCE_STATUSES`, `LEAVE_TYPES` (`src/server/db/schema/*.ts`, `src/server/auth/rbac.ts`)
  - `ACTIVE_FIELD_USERS_KEY`, `LIVE_TELEMETRY_TTL_SECONDS`, `STAGING_LIST_TTL_SECONDS` (`src/lib/redis.ts`, `src/app/api/location/stage/route.ts`)
  - `NAV_ITEMS` (`src/components/layout/app-shell.tsx`)

**Types & Schemas:**
- Use `PascalCase` for TypeScript interfaces, type aliases, classes, and React components: `TRPCContext`, `AuthenticatedUserContext`, `RolePermissionMatrix`, `RbacError`, `RecordAuditEventInput`
- Use `camelCase` + `Schema` suffix for Zod validation schemas: `envSchema` (`src/env.ts`), `stagePayloadSchema` (`src/app/api/location/stage/route.ts`), `attendanceStatusSchema` (`src/server/api/routers/attendance.ts`)
- Derive TypeScript union types from `as const` arrays rather than duplicating string unions:
  ```typescript
  export const ATTENDANCE_STATUSES = [
    "PRESENT",
    "LATE",
    "HALF_DAY",
    "ABSENT",
    "LEAVE",
  ] as const;
  export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
  ```

**Database Columns & Tables:**
- Use `camelCase` for Drizzle TypeScript property keys and `snake_case` for PostgreSQL column, table, enum, and index names (`src/server/db/schema/attendance.ts`):
  ```typescript
  workDate: varchar("work_date", { length: 10 }).notNull(),
  ```

## Code Style

**Formatting:**
- Prettier `^3.5.3` with `prettier-plugin-tailwindcss` (`^0.6.11`) is installed in `package.json` (no `.prettierrc` file in root; default Prettier formatting is used: 2-space indentation, double quotes, semicolons, trailing commas)
- Use double quotes for strings and trailing commas in multiline objects, arrays, and parameter lists

**Linting:**
- ESLint `^9.23.0` flat config in `eslint.config.js`
- Extends `next/core-web-vitals` and `next/typescript` via `@eslint/eslintrc` `FlatCompat`
- Enforces `eslint-plugin-drizzle` (`^0.2.3`) safety rules across `db` and `ctx.db`:
  - `drizzle/enforce-delete-with-where`: `"error"`
  - `drizzle/enforce-update-with-where`: `"error"`
- Run linting and typechecking together via `npm run check` (`next lint && tsc --noEmit`)

**TypeScript:**
- Strict compiler configuration in `tsconfig.json`:
  - `"strict": true`
  - `"noUncheckedIndexedAccess": true`
  - `"verbatimModuleSyntax": true` (always use `import type` for type-only imports)
  - `"target": "ES2022"`, `"moduleResolution": "bundler"`

## Import Organization

**Order:**
1. Node built-in modules with `node:` protocol (when needed, e.g., `import { randomUUID } from "node:crypto";`)
2. External npm packages (`next/server`, `drizzle-orm`, `zod`, `@trpc/server`, `lucide-react`, `sonner`)
3. Internal `@/*` path-aliased modules (`@/env`, `@/lib/*`, `@/components/*`, `@/server/*`)
4. Relative imports (`./schema/auth`, `./schema`)

**Path Aliases:**
- `@/*` maps to `./src/*` in `tsconfig.json`, `vitest.config.ts`, and `components.json`
- Always use `@/` imports across modules; reserve relative imports (`./`) for intra-directory barrel re-exports (`src/server/db/schema.ts`, `src/server/db/index.ts`)
- Because `verbatimModuleSyntax: true` is enabled, separate type-only imports with `import type` or inline `type` keyword:
  ```typescript
  import { db, type Database } from "@/server/db";
  import type { RbacModule } from "@/server/db/schema";
  ```

## Error Handling

**tRPC Procedures:**
- Throw `TRPCError` with explicit HTTP-aligned codes (`UNAUTHORIZED`, `FORBIDDEN`, `BAD_REQUEST`, `NOT_FOUND`, `CONFLICT`)
- Wrap RBAC checks in `permissionProcedure(module, action)` (`src/server/api/trpc.ts`), catching `RbacError` and converting it to `TRPCError`
- Translate Postgres error codes (e.g., `23505` unique violation via `isUniqueViolation` in `src/server/api/routers/attendance.ts`) into `CONFLICT` `TRPCError`s

**Next.js API Route Handlers:**
- Wrap handler bodies in `try { ... } catch (error)` (`src/app/api/location/stage/route.ts`)
- Parse request JSON safely with `await req.json().catch(() => null)` and validate via `schema.safeParse(rawBody)`
- Return `NextResponse.json({ error: ... }, { status })` with `400` for validation errors, `401`/`403` when catching `RbacError`, and `500` for unexpected failures

**Resilient Cache & Infrastructure Fallbacks:**
- Redis cache helpers (`src/lib/redis.ts`, `src/server/auth/rbac.ts`) swallow Redis read/write/delete errors in `try/catch` blocks so PostgreSQL remains the source of truth when Redis is unavailable or unconfigured

**Client-Side Boundary Guards:**
- Server-only modules (`src/env.ts`, `src/server/db/index.ts`) include an explicit runtime guard:
  ```typescript
  if (typeof window !== "undefined") {
    throw new Error("src/env.ts cannot be imported on the client");
  }
  ```

## Logging

**Framework:** `console` (`console.error` for fatal configuration/startup errors)

**Patterns:**
- Keep request/business paths free of noisy `console.log` statements; use `recordAuditEvent` (`src/server/services/audit.ts`) for persistent operational and security audit trails
- Log structured validation failures on startup (e.g., `console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors)` in `src/env.ts`)

## Comments

**When to Comment:**
- Use brief inline comments to explain non-obvious steps, fallbacks, or numbered phases in complex handlers (e.g., `// 1. Check revocation in Redis first, then fallback to Postgres` in `src/app/api/location/stage/route.ts`, `// Fall back to Postgres if Redis throws` in `src/server/auth/rbac.ts`)
- Avoid redundant comments that restate variable names or simple assignments

**JSDoc/TSDoc:**
- Add concise JSDoc blocks on pure domain utility functions describing behavior, units, and edge-case return values (see `formatWorkDate`, `parseShiftMinutes`, `evaluateCheckInStatus`, and `computeWorkedMinutes` in `src/server/lib/attendance-summary.ts`)

## Function Design

**Size:**
- Extract pure business logic and deterministic calculations into `src/server/lib/` (e.g., `attendance-summary.ts`, `location-telemetry.ts`, `location-sync.ts`) so routers and route handlers stay focused on auth, validation, and persistence

**Parameters:**
- Use single options/input objects for functions with 2+ optional or named parameters (e.g., `RecordAuditEventInput` in `src/server/services/audit.ts`, `createTRPCContext(opts: { req: Request })` in `src/server/api/trpc.ts`)
- Accept optional `database: Database = db` as a trailing parameter in service helpers (`recordAuditEvent`) so callers can pass a Drizzle transaction `tx`

**Return Values:**
- Use explicit return types on exported functions and helpers
- Return `null` rather than `undefined` for missing single records or unconfigured clients (`getRedisClient(): Redis | null`, `record: record ?? null`)
- Return structured result objects for validation helpers (e.g., `{ valid: true } | { valid: false; reason: string }` in `validateCoordinate`)

## Module Design

**Exports:**
- Prefer named exports everywhere (functions, types, routers, constants); reserve `export default` for Next.js App Router pages (`page.tsx`, `layout.tsx`) and root config files (`eslint.config.js`, `vitest.config.ts`)
- Use `"use client";` directive at line 1 of client components (`src/components/layout/app-shell.tsx`)

**Barrel Files:**
- Used selectively for Drizzle schema aggregation (`src/server/db/schema.ts` re-exporting `./schema/auth`, `./schema/documents`, `./schema/attendance`, `./schema/location`)
- Direct file imports (e.g., `@/server/lib/attendance-summary`, `@/server/auth/rbac`) are used elsewhere rather than deep barrel chains

---

*Convention analysis: 2026-12-24*
