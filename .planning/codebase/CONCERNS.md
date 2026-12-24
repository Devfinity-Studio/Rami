# Codebase Concerns

**Analysis Date:** 2026-12-24

## Tech Debt

**Monolithic Page Components:**
- Issue: Core UI routes combine data fetching, form state, modal dialogs, tables, and business formatting into single large client files instead of modular feature components.
- Files: `src/app/documents/page.tsx` (1,269 lines), `src/app/admin/attendance/page.tsx` (1,074 lines), `src/app/attendance/page.tsx` (966 lines), `src/app/admin/roles/page.tsx` (948 lines), `src/app/admin/live-map/page.tsx` (824 lines), `src/app/admin/employees/page.tsx` (724 lines)
- Impact: Harder to review, test, and reuse UI logic across web and mobile views; increases risk of regressions when adding new modules.
- Fix approach: Extract feature-specific subcomponents (filters, tables, forms, drawers) under `src/components/<feature>/` and keep page files as thin layout/orchestration wrappers.

**Local Filesystem Storage Fallback:**
- Issue: When S3 environment variables (`S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`) are not configured, document uploads and downloads fall back to writing files into `.rami-local-storage` under `process.cwd()`.
- Files: `src/server/lib/storage.ts`, `src/app/api/documents/local/[key]/route.ts`
- Impact: Uploaded documents are lost on ephemeral or multi-instance serverless deployments (e.g., Vercel) where local disk is not shared or persistent.
- Fix approach: Require S3-compatible object storage in `NODE_ENV === "production"` during startup validation in `src/env.ts` and restrict the local disk route to development/test only.

**Duplicated Location Revocation Logic:**
- Issue: Emergency tracking revocation and restoration logic (Redis key updates, Postgres `employee_tracking_status` upserts, and audit logging) is implemented twice.
- Files: `src/app/api/location/emergency-revoke/route.ts`, `src/server/api/routers/location.ts`
- Impact: Behavioral drift risk if one path is updated (e.g., adding cache keys or audit metadata) without updating the other.
- Fix approach: Extract shared `revokeEmployeeTracking` and `restoreEmployeeTracking` helpers into `src/server/lib/location-sync.ts` or a dedicated `src/server/services/location.ts`.

**Image Element Lint Suppression:**
- Issue: Document image previews suppress `@next/next/no-img-element` to render short-lived presigned URLs.
- Files: `src/app/documents/page.tsx`
- Impact: Minor lint debt; raw `<img>` bypasses Next.js image optimization (acceptable for dynamic presigned URLs, but should be isolated in a dedicated preview component).
- Fix approach: Extract the document preview viewer into a dedicated component with explicit documentation for why unoptimized presigned URLs are used.

## Known Bugs

**Failing Unit Test Suites (`@upstash/redis` & `vi.mock` Hoisting):**
- Symptoms: Running `npx vitest run` fails 2 of 8 test suites (`tests/unit/location.test.ts` and `tests/unit/smoke.test.ts`), reporting `Error: Failed to resolve entry for package "@upstash/redis"` and Vitest `vi.mock` factory hoisting errors (`top level variables inside` `vi.mock`).
- Files: `tests/unit/location.test.ts`, `tests/unit/smoke.test.ts`, `src/lib/redis.ts`, `vitest.config.ts`
- Trigger: Run `npx vitest run`.
- Workaround: None; CI/verification gates relying on `npm test` fail until fixed. Use `vi.hoisted()` for mock functions and configure Vitest/alias resolution for `@upstash/redis`.

**UTC-Only Work Date & Shift Cutoff Evaluation:**
- Symptoms: Attendance `workDate` keys (`YYYY-MM-DD`) and `PRESENT` vs `LATE` shift evaluations are computed strictly in UTC (`date.toISOString().slice(0, 10)`, `getUTCHours()`, `getUTCMinutes()`), ignoring local company/employee timezones.
- Files: `src/server/lib/attendance-summary.ts`, `src/server/api/routers/attendance.ts`
- Trigger: An employee in a non-UTC timezone checks in near UTC midnight or against a shift defined in local wall-clock time.
- Workaround: None; requires storing an explicit IANA timezone (e.g., on `shifts` or company config) and converting timestamps before computing `workDate` and shift minutes.

## Security Considerations

**Insecure Production Default Secrets:**
- Risk: `AUTH_JWT_SECRET` defaults to `"dev-only-jwt-secret-change-in-production-32chars"`, `SEED_ADMIN_PASSWORD` defaults to `"ChangeMe123!"`, and `DATABASE_URL` defaults to a local Postgres string without checking `NODE_ENV === "production"`. If `AUTH_JWT_SECRET` is missing in production, anyone can forge valid session JWTs and storage tokens.
- Files: `src/env.ts`, `src/server/auth/jwt.ts`, `src/server/db/seed.ts`
- Current mitigation: Zod schema enforces `min(32)` characters on `AUTH_JWT_SECRET`.
- Recommendations: Reject default fallback secrets when `NODE_ENV === "production"` in `src/env.ts` so misconfigured deployments fail fast on boot.

**Shared Signing Key for Sessions and Local Storage Tokens:**
- Risk: `src/server/lib/storage.ts` signs `doc_put` and `doc_get` JWTs using `env.AUTH_JWT_SECRET` (the same HS256 secret used for user session cookies).
- Files: `src/server/lib/storage.ts`, `src/server/auth/jwt.ts`
- Current mitigation: Storage tokens include a `purpose` claim (`"doc_put"` or `"doc_get"`) and session tokens require `sub`, `roleId`, and `tv` claims.
- Recommendations: Derive a purpose-scoped subkey (e.g., HKDF/HMAC) or use a separate `STORAGE_SIGNING_SECRET` environment variable.

**No Login Rate Limiting or Brute-Force Lockout:**
- Risk: `POST /api/auth/login` records `LOGIN_FAILED` audit events but allows unlimited password attempts per IP or email.
- Files: `src/app/api/auth/login/route.ts`
- Current mitigation: `bcryptjs` password hashing (`verifyPassword`) slows individual attempts; failed logins are logged to `audit_logs`.
- Recommendations: Add Upstash Redis sliding-window rate limiting per IP and per normalized email on `/api/auth/login`.

**Dual Cookie + JSON Bearer Token Login Response:**
- Risk: `POST /api/auth/login` sets an `HttpOnly` `rami_session` cookie and also returns the raw JWT in the JSON response body (`{ token, user }`), while `extractAuthToken` accepts `Authorization: Bearer` headers. Any client code persisting the JSON token in WebView/JS storage exposes it to XSS.
- Files: `src/app/api/auth/login/route.ts`, `src/server/auth/context.ts`
- Current mitigation: Web requests rely on the `HttpOnly`, `SameSite=lax`, `Secure` (in production) cookie.
- Recommendations: Restrict Bearer token issuance to explicit mobile/API flows or keep Capacitor WebView authenticated exclusively via `HttpOnly` cookies on `server.url`.

**Client-Supplied Document MIME Types Not Magic-Byte Verified:**
- Risk: `confirmUpload` and `getUploadUrl` validate `mimeType` against `ALLOWED_DOCUMENT_MIME_TYPES` from client input, but uploaded bytes are not inspected for magic-byte signatures.
- Files: `src/server/api/routers/documents.ts`, `src/server/lib/storage.ts`, `src/app/api/documents/local/[key]/route.ts`
- Current mitigation: `storageKey` is server-generated, filenames are sanitized, and downloads enforce `Content-Disposition` headers.
- Recommendations: Validate magic bytes on local upload or via S3 post-upload verification, and serve untrusted previews with `X-Content-Type-Options: nosniff`.

## Performance Bottlenecks

**Postgres Write on Every Live GPS Ping:**
- Problem: `POST /api/location/stage` executes a Postgres `INSERT ... ON CONFLICT DO UPDATE` on `employee_tracking_status` (plus an optional `SELECT` fallback) on every incoming location ping, rather than keeping hot telemetry in Redis only.
- Files: `src/app/api/location/stage/route.ts`
- Cause: Updating `lastPingAt`, `lastLat`, `lastLng`, and `lastAccuracy` synchronously in Postgres per ping.
- Improvement path: Write hot telemetry exclusively to Upstash Redis during `/api/location/stage` and update `employee_tracking_status` only during `/api/location/batch-sync` or periodic background flushes.

**Unbounded List Queries Without Pagination:**
- Problem: Core list procedures fetch entire tables/result sets without `limit`, `offset`, or cursor pagination.
- Files: `src/server/api/routers/employees.ts` (`list`), `src/server/api/routers/documents.ts` (`list`), `src/server/api/routers/location.ts` (`getLiveTeam`, `getRouteHistory`)
- Cause: Only `src/server/api/routers/audit.ts` implements `page`/`pageSize` pagination.
- Improvement path: Add cursor or page-based pagination to `employees.list`, `documents.list`, and `location.getRouteHistory`.

**In-Memory Document Expiry Filtering:**
- Problem: `documents.list` fetches all matching `employee_documents` rows from Postgres and filters `expiryStatus` (`expired`, `7d`, `15d`, `30d`, `valid`) in JavaScript.
- Files: `src/server/api/routers/documents.ts`
- Cause: `classifyExpiryBucket` is computed post-query in Node.js instead of using SQL date-range predicates on the indexed `expires_at` column.
- Improvement path: Translate `expiryStatus` filter values into SQL `WHERE expires_at ...` predicates so Postgres uses `employee_documents_expires_at_idx`.

**Extra Redis Round-Trip on Location Staging:**
- Problem: `POST /api/location/stage` runs `Promise.all([set, sadd, rpush])` and then awaits `redis.expire(stagingKey, ...)` sequentially.
- Files: `src/app/api/location/stage/route.ts`
- Cause: `expire` is called outside a Redis pipeline.
- Improvement path: Use an Upstash Redis pipeline (`redis.pipeline()`) to batch `set`, `sadd`, `rpush`, and `expire` into a single HTTP request.

## Fragile Areas

**Concurrent Redis Staging Drain (`RENAME` Race):**
- Files: `src/server/lib/location-sync.ts`
- Why fragile: `drainStagedLocationsToDb` checks `redis.exists(stagingKey)` and then calls `redis.rename(stagingKey, processingKey)`, silently returning `processingKey = null` if `rename` throws. If two `batch-sync` requests overlap, the second returns `{ insertedCount: 0 }` while the first may still be inserting.
- Safe modification: Use a Redis Lua script or atomic `LPOP` with count / lock key (`SET NX EX`) so concurrent drains coordinate cleanly.
- Test coverage: `tests/unit/location.test.ts` mocks Redis and does not test concurrent real-Redis drains (and is currently failing to run).

**Unchunked Offline GPS Queue Flush:**
- Files: `src/lib/location-queue.ts`, `src/lib/mobile/capacitor-location.ts`, `src/components/mobile/offline-sync-banner.tsx`
- Why fragile: `flushOfflineLocationQueue` sends all IndexedDB `pending_pings` in a single `POST /api/location/batch-sync` body. Long offline field shifts can accumulate thousands of points, risking payload size or serverless timeout failures that prevent any pings from being cleared.
- Safe modification: Chunk `points` into batches (e.g., 100–250 points per request) and delete each acknowledged chunk from IndexedDB incrementally.
- Test coverage: `tests/unit/mobile.test.ts` covers basic queue helpers but not large-batch chunking or partial-failure recovery.

**Stale User & RBAC Cache on Out-of-Band DB Changes:**
- Files: `src/server/auth/context.ts`, `src/server/auth/rbac.ts`
- Why fragile: `user_ctx` and `role_permissions` are cached in Redis for 300 seconds (`USER_CONTEXT_TTL_SECONDS`, `ROLE_PERMISSIONS_TTL_SECONDS`). Any direct DB update (e.g., suspending a user or rotating `tokenVersion` outside `employeesRouter`) leaves the old `ACTIVE` context valid for up to 5 minutes.
- Safe modification: Ensure all user/role mutations go through services that call `invalidateUserContext` / `invalidateRolePermissions`, or shorten TTLs.
- Test coverage: `tests/unit/rbac.test.ts` and `tests/unit/auth.test.ts` test helpers with mocks; no live Redis invalidation integration test exists.

**Capacitor `server.url` Build-Time Fallback:**
- Files: `capacitor.config.ts`
- Why fragile: Defaults `serverUrl` to `"http://10.0.2.2:3000"` if `CAPACITOR_SERVER_URL` and `NEXT_PUBLIC_APP_URL` are unset, enabling cleartext HTTP and emulator-only routing.
- Safe modification: Fail native release builds if `CAPACITOR_SERVER_URL` is not an `https://` URL.
- Test coverage: Not covered by automated tests.

## Scaling Limits

**`ACTIVE_FIELD_USERS` Redis Set Growth:**
- Current capacity: Stores every `userId` that has ever staged a location ping via `redis.sadd(ACTIVE_FIELD_USERS_KEY, user.id)`.
- Limit: `user:loc:<id>` keys expire after 15 minutes (`LIVE_TELEMETRY_TTL_SECONDS = 900`), but `ACTIVE_FIELD_USERS` is only cleaned on `emergency-revoke`. Inactive or former employees remain in the set indefinitely, causing `readLiveTelemetryFromRedis` (when called without `userIds`) to issue growing `MGET` calls.
- Scaling path: Replace the unbounded Redis Set with a Redis Sorted Set (`ZADD` with timestamp score + `ZREMRANGEBYSCORE` pruning) or always pass active `userIds` from Postgres as `location.getLiveTeam` currently does.

**Postgres Connection Pool Sizing:**
- Current capacity: `src/server/db/index.ts` configures `postgres(env.DATABASE_URL, { max: 10 })` in production.
- Limit: In multi-instance or serverless deployments without a connection pooler (`-pooler` / `pgbouncer=true`), concurrent instances can exhaust Neon/Postgres connection limits.
- Scaling path: Switch to `@neondatabase/serverless` HTTP/Pool driver (already installed in `package.json`) or enforce a pooled `DATABASE_URL` in production.

## Dependencies at Risk

**`@upstash/redis` (`^1.41.1`) in Vitest:**
- Risk: Vitest 4.1.x fails to resolve the package entry for `@upstash/redis` during test runs (`tests/unit/location.test.ts`, `tests/unit/smoke.test.ts`).
- Impact: Blocks running the full `npm test` suite cleanly.
- Migration plan: Update `vitest.config.ts` (`resolve` / `deps.optimizer` or `server.deps.inline`) or upgrade `@upstash/redis` to a version with clean ESM/Node export maps.

**Unused Installed vs Missing Stack Dependencies:**
- Risk: `@neondatabase/serverless` is listed in `package.json` while `src/server/db/index.ts` uses `postgres` (`postgres.js`). Meanwhile, planned reporting libraries (`jspdf`, `jspdf-autotable`, `exceljs`, `file-saver`) are not yet installed.
- Impact: Potential bundle/driver mismatch for serverless deployments and unimplemented export capabilities.
- Migration plan: Standardize on `@neondatabase/serverless` for serverless Postgres or remove the unused dependency; install `jspdf` and `exceljs` when implementing report exports.

## Missing Critical Features

**Unimplemented Core Operational Modules:**
- Problem: `RBAC_MODULES` in `src/server/db/schema/auth.ts` declares 10 modules (`attendance`, `location`, `payroll`, `loans`, `shares`, `fleet`, `documents`, `crm`, `reports`, `admin_rbac`), but only `attendance`, `location`, `documents`, and `admin_rbac` (`roles`, `employees`, `audit`) have database schemas, tRPC routers (`src/server/api/root.ts`), and UI routes.
- Blocks: Payroll runs, employee loan & EMI deductions, percentage shares, vehicle/mileage/fuel tracking, Lead & Customer CRM, and unified reporting.

**PDF, Excel (`.xlsx`), and CSV Report Exports:**
- Problem: `canExport` permissions exist in RBAC and `saveAndShareFile` exists in `src/lib/mobile/capacitor-files.ts`, but no PDF/Excel/CSV export generators or endpoints are implemented for attendance, documents, or upcoming financial modules.
- Blocks: Auditable payslips, attendance exports, and compliance/fleet reporting.

## Test Coverage Gaps

**Broken Unit Suites:**
- What's not tested: `tests/unit/location.test.ts` and `tests/unit/smoke.test.ts` fail before executing any test cases due to module resolution and `vi.mock` hoisting errors.
- Files: `tests/unit/location.test.ts`, `tests/unit/smoke.test.ts`
- Risk: Location staging, coordinate validation, tracking status classification, and RBAC smoke checks are not verified by `npm test`.
- Priority: High

**Zero UI / React Component Tests:**
- What's not tested: All Next.js pages (`src/app/**/*.tsx`) and client components (`src/components/**/*.tsx`, including `src/components/maps/live-team-map.tsx`, `src/components/mobile/offline-sync-banner.tsx`, and `src/components/layout/app-shell.tsx`).
- Files: `src/app/**/*.tsx`, `src/components/**/*.tsx`
- Risk: Permission-gated UI rendering, mobile offline sync banner behavior, and map/form interactions can regress silently.
- Priority: Medium

**No Live Database or Redis Integration Tests:**
- What's not tested: Drizzle schema constraints, unique index conflict handling (`attendance_records_user_work_date_idx`, `employee_locations_employee_ping_idx`), and Redis `RENAME`->`LRANGE`->`DEL` sync atomicity are only exercised against in-memory mocks.
- Files: `src/server/api/routers/*.ts`, `src/server/lib/location-sync.ts`, `src/app/api/location/stage/route.ts`
- Risk: SQL/Redis runtime errors or migration mismatches are not caught until manual testing.
- Priority: High

---

*Concerns audit: 2026-12-24*
