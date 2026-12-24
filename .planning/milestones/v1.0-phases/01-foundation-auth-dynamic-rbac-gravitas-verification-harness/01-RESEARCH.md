# Phase 1: Foundation, Auth, Dynamic RBAC & Gravitas Verification Harness — Research

**Researched:** 2026-12-24
**Phase Requirements:** `AUTH-01`, `AUTH-02`, `AUTH-03`, `AUTH-04`, `AUTH-05`, `AUTH-06`, `QUAL-01`, `QUAL-02`
**Repository State:** Greenfield (`package.json`, `src/`, and `components.json` do not exist yet)
**Reference Stack:** `e:\work\virat-crm` (Next.js 15 + React 19 + Drizzle ORM + Neon Postgres + Upstash Redis + tRPC v11 + Tailwind v4 + shadcn/ui + Aceternity UI)

---

## 1. What You Need to Know to Plan Phase 1 Well

Phase 1 establishes the entire application skeleton, database/cache layer, authentication, dynamic RBAC, security audit logging, and the Gravitas/Vitest verification harness. Every subsequent phase (Documents, Attendance, Location, Capacitor, CRM, Fleet, Loans/Shares, Payroll, Reports) depends on Phase 1's auth context, `requirePermission` guard, and module registry.

### Core Architectural Decisions (Locked)
1. **Unified Next.js 15 App Router (`server.url` compatible):** Do **not** configure `output: "export"`. Next.js Route Handlers (`/api/auth/*`, `/api/trpc/*`, `/api/health`) and Server Components must remain active so Capacitor can wrap the hosted URL in Phase 5.
2. **Dual-Mode Auth (`AUTH-01`, `AUTH-02`):** Support both:
   - `HttpOnly`, `SameSite=Lax` (`Secure` in production) session cookie for browser & Capacitor WebView.
   - `Authorization: Bearer <jwt>` header fallback for native Capacitor background HTTP requests (where native plugins post outside the WebView cookie jar) and API clients.
3. **Stateless JWT + Stateful Revocation (`tokenVersion`):** Use `jose` (HS256) for Edge-compatible JWT signing/verification, paired with a `tokenVersion` integer and `status` (`ACTIVE` | `SUSPENDED`) cached in Upstash Redis (`cache:user_ctx:<userId>`). When an admin suspends an employee or changes their role, incrementing `tokenVersion` and deleting the Redis key immediately invalidates active sessions without requiring a Postgres `sessions` table lookup on every request.
4. **Dynamic RBAC with Immediate Redis Invalidation (`AUTH-03`, `AUTH-05`):** Roles and per-module permissions live in Postgres (`roles`, `role_permissions`) and are cached in Upstash Redis (`cache:role_permissions:<roleId>`, TTL 300s). Any role mutation (`create`, `edit`, `clone`, `delete`) **immediately** calls `redis.del(rolePermissionsCacheKey(roleId))` in the same operation.
5. **UI Component Policy (`01-UI-SPEC.md`):** Use **shadcn/ui** and **Aceternity UI** (`@aceternity` registry in `components.json`) everywhere. Custom UI components are permitted **only** as a last resort when neither library provides the needed pattern.
6. **Gravitas + Vitest Harness (`QUAL-01`, `QUAL-02`):** Note that `gravitas` CLI is not installed globally on PATH in this environment; therefore, Gravitas `contract.json` is maintained as a declarative machine-readable artifact (`.gravitas/sessions/phase-1/contract.json`) whose acceptance criteria are backed by real executable npm/Vitest/tsc/eslint/build commands.

---

## 2. Greenfield Project Bootstrap

### 2.1 Package Installation & Scripts
Initialize `package.json` with `"type": "module"` and install the exact verified versions from `STACK.md` (grounded in `virat-crm`):

- **Runtime:** `next@^15.2.3`, `react@^19.3.1`, `react-dom@^19.3.1`, `typescript@^5.8.2`
- **API & Validation:** `@trpc/server@^11.17.0`, `@trpc/client@^11.17.0`, `@trpc/react-query@^11.17.0`, `@tanstack/react-query@^5.69.0`, `zod@^3.24.2`, `superjson@^2.2.1`, `server-only@^0.0.1`
- **DB & Cache:** `drizzle-orm@^0.41.0`, `@neondatabase/serverless@^1.2.2`, `postgres@^3.4.4`, `@upstash/redis@^1.41.1`
- **Auth:** `jose@^6.2.3`, `bcryptjs@^3.0.3` (plus `@types/bcryptjs` or TS declarations if needed)
- **UI & Styling:** `tailwindcss@^4.0.15`, `@tailwindcss/postcss@^4.0.15`, `radix-ui@^1.4.3`, `lucide-react@^1.12.0`, `shadcn@^4.23.0`, `sonner@^2.0.7`, `clsx@^2.1.1`, `tailwind-merge@^3.5.0`, `class-variance-authority@^0.7.1`, `tw-animate-css@^1.4.0`, `motion@^15.0.2` (for Aceternity UI), `react-hook-form@^7.75.0`, `@hookform/resolvers@^5.2.2`
- **Dev & Verification:** `drizzle-kit@^0.30.5`, `vitest@^4.1.7`, `vite-tsconfig-paths@^6.1.1`, `tsx@^4.21.0`, `dotenv@^17.4.2`, `eslint@^9.23.0`, `eslint-config-next@^15.2.3`, `eslint-plugin-drizzle@^0.2.3`, `typescript-eslint@^8.27.0`, `prettier@^3.5.3`, `prettier-plugin-tailwindcss@^0.6.11`, `@types/node@^20.14.10`, `@types/react@^19.0.0`, `@types/react-dom@^19.0.0`

Required `package.json` scripts:
```json
{
  "dev": "next dev --turbo",
  "build": "next build",
  "start": "next start",
  "lint": "next lint",
  "typecheck": "tsc --noEmit",
  "check": "next lint && tsc --noEmit",
  "test": "vitest run",
  "test:watch": "vitest",
  "db:generate": "drizzle-kit generate",
  "db:migrate": "drizzle-kit migrate",
  "db:push": "drizzle-kit push",
  "db:seed": "tsx src/server/db/seed.ts"
}
```

### 2.2 Configuration Files
1. **`tsconfig.json`:** Enable `"strict": true`, `"noUncheckedIndexedAccess": true`, `"verbatimModuleSyntax": true`, `"moduleResolution": "Bundler"`, `"paths": { "@/*": ["./src/*"] }`.
2. **`eslint.config.js`:** Flat ESLint 9 config extending `next/core-web-vitals` + `typescript-eslint` + `eslint-plugin-drizzle` with:
   - `"drizzle/enforce-delete-with-where": ["error", { drizzleObjectName: ["db", "ctx.db"] }]`
   - `"drizzle/enforce-update-with-where": ["error", { drizzleObjectName: ["db", "ctx.db"] }]`
   This prevents accidental full-table `UPDATE`/`DELETE` mutations in Drizzle.
3. **`vitest.config.ts`:** Configure `vite-tsconfig-paths` so `@/*` imports resolve identically in tests and application code, with `environment: "node"` by default.
4. **`components.json`:** Configure both `shadcn` and the `@aceternity` registry:
   ```json
   {
     "$schema": "https://ui.shadcn.com/schema.json",
     "style": "new-york",
     "rsc": true,
     "tsx": true,
     "tailwind": {
       "config": "",
       "css": "src/styles/globals.css",
       "baseColor": "slate",
       "cssVariables": true,
       "prefix": ""
     },
     "iconLibrary": "lucide",
     "aliases": {
       "components": "@/components",
       "utils": "@/lib/utils",
       "ui": "@/components/ui",
       "lib": "@/lib",
       "hooks": "@/hooks"
     },
     "registries": {
       "@aceternity": "https://ui.aceternity.com/registry/{name}.json"
     }
   }
   ```
5. **Environment Validation (`src/env.ts`):** Validate `DATABASE_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `AUTH_JWT_SECRET` (min 32 chars), and `NODE_ENV` via `zod` (or `@t3-oss/env-nextjs`). Provide safe `.env.example` documenting all required keys.

---

## 3. Database & Redis Architecture

### 3.1 Neon Postgres + Drizzle Connection (`src/server/db/index.ts`)
- Detect Neon PgBouncer `-pooler` / `pgbouncer=true` in `DATABASE_URL` and set `prepare: !usesPooler` on `postgres(...)` to avoid prepared-statement errors behind PgBouncer.
- Cache connection on `globalThis` in development to survive Next.js HMR reloads.
- Export `db` with `* as schema` so Drizzle relational queries (`db.query.*`) work out of the box.

### 3.2 Phase 1 Drizzle Schema (`src/server/db/schema/auth.ts`)
Keep the schema clean, normalized, and strictly typed:

1. **`roles` table:**
   - `id`: `uuid` PK (`defaultRandom()`)
   - `name`: `varchar(80)` unique, not null (e.g., `"Super Admin"`, `"Field Technician"`, `"Fleet Manager"`)
   - `description`: `text` nullable
   - `isSystem`: `boolean` default `false` (protects `Super Admin` from deletion)
   - `createdAt`, `updatedAt`: `timestamp({ withTimezone: true })`

2. **`role_permissions` table:**
   - `id`: `uuid` PK (`defaultRandom()`)
   - `roleId`: `uuid` FK -> `roles.id` (`onDelete: "cascade"`)
   - `module`: `rbacModuleEnum` not null — canonical enum covering all 10 platform modules:
     `["attendance", "location", "payroll", "loans", "shares", "fleet", "documents", "crm", "reports", "admin_rbac"]`
   - `canView`: `boolean` default `false`
   - `canCreate`: `boolean` default `false`
   - `canEdit`: `boolean` default `false`
   - `canDelete`: `boolean` default `false`
   - `canExport`: `boolean` default `false`
   - `scope`: `rbacScopeEnum` (`"own" | "all"`) default `"own"`
   - Unique index on `(roleId, module)` so each role has at most one permission row per module.

3. **`users` table:**
   - `id`: `uuid` PK (`defaultRandom()`)
   - `employeeCode`: `varchar(32)` unique nullable
   - `fullName`: `varchar(120)` not null
   - `email`: `varchar(255)` unique not null (always stored lowercased/trimmed)
   - `passwordHash`: `text` not null (`bcryptjs` hash)
   - `roleId`: `uuid` FK -> `roles.id` (`onDelete: "restrict"`) — prevents deleting a role while employees are assigned to it
   - `status`: `userStatusEnum` (`"ACTIVE" | "SUSPENDED"`) default `"ACTIVE"`
   - `tokenVersion`: `integer` default `1` not null (incremented on suspension, password reset, or forced logout)
   - `lastLoginAt`: `timestamp({ withTimezone: true })` nullable
   - `createdAt`, `updatedAt`: `timestamp({ withTimezone: true })`

4. **`audit_logs` table (`AUTH-06`):**
   - `id`: `uuid` PK (`defaultRandom()`)
   - `actorId`: `uuid` FK -> `users.id` (`onDelete: "set null"`) nullable (null for failed login with unknown email)
   - `action`: `varchar(64)` not null (e.g., `ROLE_CREATED`, `ROLE_UPDATED`, `ROLE_CLONED`, `ROLE_DELETED`, `ROLE_ASSIGNED`, `ACCOUNT_CREATED`, `ACCOUNT_UPDATED`, `ACCOUNT_SUSPENDED`, `ACCOUNT_REACTIVATED`, `LOGIN_SUCCESS`, `LOGIN_FAILED`, `SENSITIVE_OVERRIDE`)
   - `targetType`: `varchar(64)` not null (`role`, `user`, `auth`)
   - `targetId`: `varchar(128)` nullable
   - `summary`: `text` not null (human-readable description)
   - `metadata`: `jsonb` default `{}` not null (before/after diffs, IP, user-agent)
   - `createdAt`: `timestamp({ withTimezone: true })` defaultNow() not null
   - Indexes on `(createdAt)`, `(actorId)`, `(action)` for fast filtering in `/admin/audit-log`.

### 3.3 Upstash Redis Keys & Cache Strategy (`src/lib/redis.ts`)
- `cache:role_permissions:<roleId>` -> JSON map of `Record<RbacModule, PermissionSet>` (TTL: `300` seconds)
- `cache:user_ctx:<userId>` -> `{ id, email, fullName, roleId, roleName, status, tokenVersion }` (TTL: `300` seconds)
- **Invalidation Rules:**
  - Role updated / cloned / deleted -> `await redis.del(rolePermissionsCacheKey(roleId))`
  - Employee role changed / suspended / reactivated -> `await redis.del(userContextCacheKey(userId))`
  - **Graceful Degradation:** Wrap Redis reads/writes in `try/catch` (or use a lazy Redis client) so if Upstash Redis is temporarily unreachable or in unit tests without live Redis, RBAC falls back cleanly to Postgres without crashing requests.

---

## 4. Authentication & Dynamic RBAC Implementation

### 4.1 Dual-Mode Auth Flow (`AUTH-01`, `AUTH-02`)
1. **Token Extraction (`extractAuthToken(req)`):**
   - Check `Authorization: Bearer <token>` header first (supports Capacitor native plugins & API clients).
   - Fall back to `rami_session` `HttpOnly` cookie (supports web browsers & Capacitor WebView).
2. **JWT Payload (`jose` HS256):**
   - `{ sub: userId, roleId, tv: tokenVersion, iat, exp }` (e.g., 7-day expiry).
3. **Request Verification (`getAuthContext(req)`):**
   - Verify JWT signature & expiry with `jose.jwtVerify`.
   - Load user context from Redis (`cache:user_ctx:<sub >`) or Postgres `users` + `roles`.
   - Reject (`401`/`403`) if user not found, `user.status !== "ACTIVE"`, or `user.tokenVersion !== payload.tv`.
4. **Endpoints:**
   - `POST /api/auth/login`: Validates email + password (`bcryptjs.compare`), checks `ACTIVE` status, writes `LOGIN_SUCCESS` or `LOGIN_FAILED` to `audit_logs`, sets `rami_session` cookie, and returns `{ token, user, permissions }` (so Capacitor clients can also store/use the token if needed).
   - `POST /api/auth/logout`: Clears `rami_session` cookie (and optionally increments `tokenVersion` if `"logout everywhere"` is requested).
   - `GET /api/auth/me`: Returns current user + resolved permission matrix (used by client shell & session persistence check).

### 4.2 Server-Side `requirePermission` (`AUTH-05`)
Design a single shared authorization engine in `src/server/auth/rbac.ts`:
- `getRolePermissions(roleId)`: Checks Redis `cache:role_permissions:<roleId>`; on miss, queries `role_permissions` in Postgres, builds a complete `Record<RbacModule, ModulePermission>` (defaulting missing modules to all `false` / `"own"`), and populates Redis.
- `hasPermission(permissions, module, action)`: Pure deterministic function checking `permissions[module]?.[actionKey] === true`. (If `role.isSystem && role.name === "Super Admin"`, optionally bypass or ensure all permissions are seeded `true` — explicit seeded `true` rows + `isSystem` guard is cleaner and auditable).
- `requirePermission(ctx, module, action)`:
  - Used inside tRPC middleware (`permissionProcedure(module, action)`) **and** Next.js Route Handlers.
  - Throws `TRPCError({ code: "UNAUTHORIZED" })` if unauthenticated, `TRPCError({ code: "FORBIDDEN" })` if lacking permission.
  - Returns `{ user, permissions, scope: permissions[module].scope }` so downstream queries can enforce `own` vs `all` data scoping!

### 4.3 Admin Role & Employee Workflows (`AUTH-03`, `AUTH-04`, `AUTH-06`)
- **Roles tRPC Router (`src/server/api/routers/roles.ts`):**
  - `list`: Returns all roles with assigned user counts and permission matrices.
  - `create`: Inserts role + `role_permissions` rows in a transaction, logs `ROLE_CREATED`.
  - `update`: Updates role metadata + upserts `role_permissions` in a transaction, **invalidates Redis `cache:role_permissions:<roleId>`**, logs `ROLE_UPDATED` with before/after diff.
  - `clone`: Copies an existing role's permissions into a new role name, logs `ROLE_CLONED`.
  - `delete`: Blocks deletion if `isSystem === true` or if any `users` reference `roleId` (returns clear `409 Conflict` / `BAD_REQUEST` message matching UI-SPEC), otherwise deletes, invalidates Redis, and logs `ROLE_DELETED`.
- **Employees tRPC Router (`src/server/api/routers/employees.ts`):**
  - `list`: Searchable by name/email/code and filterable by `roleId` and `status`.
  - `create`: Hashes initial password with `bcryptjs`, creates user, logs `ACCOUNT_CREATED`.
  - `update` / `assignRole`: Updates `fullName`, `email`, `roleId`, invalidates `cache:user_ctx:<userId>`, logs `ROLE_ASSIGNED` / `ACCOUNT_UPDATED`.
  - `setStatus` (`ACTIVE` | `SUSPENDED`): Updates status, increments `tokenVersion` on suspend, invalidates `cache:user_ctx:<userId>`, logs `ACCOUNT_SUSPENDED` / `ACCOUNT_REACTIVATED`.
- **Audit Log Router (`src/server/api/routers/audit.ts`):**
  - `list`: Paginated, filterable by `action`, `actorId`, `targetType`, date range; gated by `requirePermission("admin_rbac", "view")`.

---

## 5. UI & Mobile-First Implementation Notes (`01-UI-SPEC.md`)

- **Component Sourcing:** Initialize `shadcn` (`button`, `input`, `label`, `card`, `table`, `dialog`, `sheet`, `select`, `switch`, `checkbox`, `badge`, `sonner`, `dropdown-menu`, `separator`) and install `@aceternity` components (`sidebar`, `background-beams` or `bento-grid` where appropriate).
- **Responsive App Shell:**
  - Desktop (`>= 768px`): Aceternity/shadcn collapsible left sidebar (`240px`, `#F1F5F9` surface) filtered dynamically by the user's `canView` permissions + top bar with role `Badge` and `Sign Out`.
  - Mobile / Capacitor (`< 768px`): `56px` compact top header + `shadcn` `Sheet` drawer for full navigation + `64px` fixed bottom nav with `pb-[env(safe-area-inset-bottom)]`.
  - Touch Targets: Enforce `min-h-[44px] min-w-[44px]` on all interactive buttons, password visibility toggles, permission switches, and nav items.
- **Unsaved Changes Guard:** On `/admin/roles`, track dirty state in the permission matrix editor and prompt confirmation before switching roles or navigating away.

---

## 6. Common Pitfalls & Gotchas

1. **Stale JWT after Suspension:** If auth only verifies the JWT signature, a suspended employee remains logged in until the 7-day token expires. **Fix:** Always check `status === "ACTIVE"` and `tokenVersion === payload.tv` via Redis `cache:user_ctx:<userId>` (with Postgres fallback).
2. **Forgotten Redis Invalidation:** Editing a role without deleting `cache:role_permissions:<roleId>` leaves old permissions active for up to 5 minutes (`AUTH-05` requires *immediate* invalidation). **Fix:** Encapsulate role mutations and `redis.del(...)` in a single service function tested by Vitest.
3. **Neon Pooler + Prepared Statements:** Using `postgres(url)` with Neon's `-pooler` endpoint fails if `prepare: true` (the default). **Fix:** Set `prepare: !usesPooler`.
4. **Drizzle Update/Delete Without `where`:** `eslint-plugin-drizzle` will fail lint if any `.update(table).set(...)` or `.delete(table)` lacks `.where(...)`.
5. **Client-Only RBAC:** Hiding sidebar links in React is UX, not security. Every tRPC procedure and Route Handler must call `requirePermission`.
6. **Capacitor Cookie vs Bearer:** Native background services cannot read `HttpOnly` WebView cookies. Returning `{ token }` from `/api/auth/login` (in addition to setting the cookie) and accepting `Authorization: Bearer` in `extractAuthToken` makes Phase 5 seamless.

---

## 7. Validation Architecture

This section defines the deterministic verification gates (`QUAL-01`, `QUAL-02`) and Nyquist validation structure for Phase 1.

### 7.1 Executable Verification Commands

| Gate | Command | Scope | Pass Criteria |
|------|---------|-------|---------------|
| **Typecheck** | `npx tsc --noEmit` | Entire TypeScript codebase | Exit code `0`, 0 type errors |
| **Lint** | `npm run lint` | Next.js + TypeScript + `eslint-plugin-drizzle` | Exit code `0`, 0 errors/warnings |
| **Unit & Integration Tests** | `npx vitest run` | Auth, RBAC, Redis invalidation, Audit Log suites | Exit code `0`, all tests pass, 0 skipped |
| **Production Build** | `npm run build` | Next.js App Router SSR, API routes, client bundles | Exit code `0`, build completes cleanly |

### 7.2 Vitest Test Suite Plan (`QUAL-02`)
Tests should run deterministically without requiring external network calls (mocking/stubbing Redis & DB clients cleanly via Vitest `vi.mock` or dependency-injected repositories):

1. **`tests/unit/auth.test.ts` (`AUTH-01`, `AUTH-02`)**
   - `bcryptjs` password hash & verify (valid vs invalid password).
   - `jose` JWT sign & verify (valid token, expired token, tampered signature).
   - `extractAuthToken`: prioritizes `Authorization: Bearer <token>`, falls back to `rami_session` cookie, returns `null` when absent.
   - `getAuthContext`: rejects `SUSPENDED` users and rejects tokens with mismatched `tokenVersion`.
2. **`tests/unit/rbac.test.ts` (`AUTH-03`, `AUTH-05`)**
   - `hasPermission`: verifies `view`, `create`, `edit`, `delete`, `export` across all 10 modules and `own` vs `all` scope.
   - `getRolePermissions`: returns cached matrix on Redis hit without querying DB; queries DB and populates Redis on cache miss; falls back to DB if Redis throws.
   - `requirePermission`: throws `UNAUTHORIZED` when unauthenticated, `FORBIDDEN` when permission is `false`, returns `{ user, permissions, scope }` when allowed.
   - `invalidateRolePermissions`: verifies `redis.del("cache:role_permissions:<roleId>")` is called immediately on role update/clone/delete.
3. **`tests/unit/audit.test.ts` (`AUTH-06`)**
   - Verifies `recordAuditEvent` writes structured action, actorId, targetType, targetId, summary, and metadata diff for `ROLE_CREATED`, `ROLE_UPDATED`, `ROLE_ASSIGNED`, `ACCOUNT_SUSPENDED`, and `LOGIN_FAILED`.

### 7.3 Gravitas `contract.json` Specification (`QUAL-01`)
Create `.gravitas/sessions/phase-1/contract.json` following `.agents/skills/gravitas/references/task-contract.md`:

```json
{
  "mode": "implement",
  "objective": "Establish Next.js 15 + Neon Postgres + Upstash Redis foundation, dual-mode auth, dynamic RBAC with immediate Redis invalidation, audit log, and Vitest verification harness",
  "acceptance_criteria": [
    "AUTH-01: POST /api/auth/login authenticates email/password via bcryptjs, sets HttpOnly cookie, and returns Bearer JWT",
    "AUTH-02: GET /api/auth/me persists session across refresh and POST /api/auth/logout clears session",
    "AUTH-03: Admin role CRUD (create, edit, clone, delete) persists per-module permissions and scope in role_permissions",
    "AUTH-04: Admin employee CRUD supports role assignment and account suspension with tokenVersion revocation",
    "AUTH-05: requirePermission enforces RBAC on all API/tRPC endpoints and immediately invalidates Redis cache on role edits",
    "AUTH-06: audit_logs records role changes, permission edits, account suspensions, and login failures",
    "QUAL-01: npx tsc --noEmit, npm run lint, and npm run build pass with exit code 0",
    "QUAL-02: npx vitest run passes all auth, RBAC, and audit log test suites with 0 failures"
  ],
  "non_goals": [
    "Do not implement Document Vault (Phase 2), Attendance (Phase 3), or Capacitor native build (Phase 5)",
    "Do not use Next.js output: 'export'"
  ],
  "risk": "high",
  "budget": "balanced",
  "allowed_write_scope": [
    "package.json",
    "tsconfig.json",
    "eslint.config.js",
    "vitest.config.ts",
    "next.config.ts",
    "components.json",
    ".env.example",
    ".gravitas/",
    "src/",
    "tests/",
    "drizzle/"
  ],
  "verification": "suite",
  "validators": [
    { "id": "typecheck", "command": "npx tsc --noEmit" },
    { "id": "lint", "command": "npm run lint" },
    { "id": "unit", "command": "npx vitest run" },
    { "id": "build", "command": "npm run build" }
  ]
}
```

---

*Phase 1 research complete. Ready for `/gsd-plan-phase 1`.*
