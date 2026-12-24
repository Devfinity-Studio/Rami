# Architecture Research

**Domain:** Internal Workforce, Fleet & CRM Operations Platform (Web + Capacitor Mobile)
**Researched:** 2026-12-24
**Confidence:** HIGH (grounded in `virat-crm` reference telemetry implementation and `PROJECT.md` requirements)

---

## Standard Architecture

### System Overview

Rami is a **modular monolith** built on Next.js (App Router + TypeScript), Drizzle ORM + Neon Postgres (authoritative transactional store), Upstash Redis (ephemeral live telemetry, location staging, and RBAC/config caching), S3-compatible Object Storage (employee document vault), and a Capacitor native shell (`@capacitor/core`, `@capacitor/android`, `@capacitor/ios`, `@capacitor-community/background-geolocation`) wrapping the responsive web app.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT LAYER                                   │
│  ┌───────────────────────────────────┐  ┌────────────────────────────────┐  │
│  │  Web Admin & Office Dashboard     │  │  Capacitor Mobile Shell        │  │
│  │  (Next.js + React + Tailwind +    │  │  (iOS / Android WebView +      │  │
│  │   react-leaflet Live Field View)  │  │   Background Geolocation +     │  │
│  │                                   │  │   Local SQLite/Prefs Buffer)   │  │
│  └─────────────────┬─────────────────┘  └───────────────┬────────────────┘  │
└────────────────────┼────────────────────────────────────┼───────────────────┘
                     │ HTTPS (Cookies / Bearer Headers)   │
┌────────────────────▼────────────────────────────────────▼───────────────────┐
│                        API & AUTH / RBAC GATEWAY                            │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │  Session Verification + Dynamic RBAC Guard (module:action check)      │  │
│  │  + GPS Lockout Guard (Layer B check for field-restricted routes)      │  │
│  └───────────────────────────────────┬───────────────────────────────────┘  │
├──────────────────────────────────────▼──────────────────────────────────────┤
│                        DOMAIN MODULES (MODULAR MONOLITH)                    │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────────┐  │
│  │ Auth &       │  │ Attendance & │  │ Payroll,     │  │ Fleet, Mileage  │  │
│  │ Dynamic RBAC │  │ Location     │  │ Loans &      │  │ & Fuel          │  │
│  │              │  │ Pipeline     │  │ Shares       │  │ Calculator      │  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └────────┬────────┘  │
│         │                 │                 │                   │           │
│  ┌──────▼───────┐  ┌──────▼───────┐  ┌──────▼───────────────────▼────────┐  │
│  │ Document     │  │ Lead &       │  │ Reporting & Export Engine         │  │
│  │ Vault        │  │ Customer CRM │  │ (PDF / CSV / Excel Aggregator)    │  │
│  └──────┬───────┘  └──────┬───────┘  └────────────────┬──────────────────┘  │
├─────────┼─────────────────┼───────────────────────────┼─────────────────────┤
│         │                 │   DATA & STORAGE LAYER    │                     │
│  ┌──────▼─────────────────▼───────────────────────────▼──────┐  ┌────────┐  │
│  │  Neon Postgres (Drizzle ORM)                              │  │ Upstash│  │
│  │  Authoritative ledgers: users, roles, attendance,         │  │ Redis  │  │
│  │  locations, payroll, loans, shares, vehicles, fuel,       │  │ Live   │  │
│  │  documents metadata, leads, customers, audit_logs         │  │ GPS &  │  │
│  └───────────────────────────────────────────────────────────┘  │ Stage  │  │
│  ┌───────────────────────────────────────────────────────────┐  └────────┘  │
│  │  S3-Compatible Object Storage (Presigned Upload/Download) │              │
│  └───────────────────────────────────────────────────────────┘              │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Typical Implementation |
|---|---|---|
| **Auth & Dynamic RBAC** | User authentication, session issuance (HTTP-only cookies + bearer token fallback for Capacitor), custom role CRUD, granular `module:action` (`view`, `create`, `edit`, `delete`, `export`) permission matrix, UI `<FeatureGate>` and API route guards | Session middleware + `roles` / `role_permissions` tables + Redis cache (`cache:role_permissions:<role>`, 5-min TTL) |
| **Attendance & Location Pipeline** | Daily employee check-in/check-out (timestamp + GPS), admin manual attendance/shift/leave marking, `virat-crm`-style live GPS staging, global 4h batch sync to Postgres, emergency revoke/tamper lockout, and Leaflet Live Field View | `/api/attendance/*`, `/api/location/stage`, `/api/location/batch-sync`, `/api/location/emergency-revoke`, Upstash Redis + Neon Postgres + `react-leaflet` |
| **Payroll, Loans & Shares Engine** | Monthly salary computation, loan/advance disbursement & EMI ledger, deterministic EMI auto-deduction during payroll runs, percentage share calculation (from closed CRM deals/revenue or branch profit pools), and payslip generation | Pure deterministic calculation services + immutable `payroll_runs`, `payslips`, `loans`, `loan_repayments`, `share_allocations` tables |
| **Fleet, Mileage & Fuel** | Vehicle registry, employee-to-vehicle assignment logs, trip/daily start & end odometer readings, fuel fill-up logs, and automated metrics (`cost/km`, `km/L`, total fuel spend) | `vehicles`, `vehicle_assignments`, `mileage_logs`, `fuel_logs` tables + odometer continuity validation |
| **Document Vault** | Centralized employee document management (IDs, contracts, driver's licenses, vehicle papers), presigned direct uploads/downloads, preview, and document expiry tracking/alerts | `employee_documents` metadata table in Postgres + S3-compatible object storage + scheduled expiry check |
| **Lead & Customer CRM** | Lead pipeline (capture, assignment, stages, follow-up reminders, conversion to customer), customer directory, interaction/visit history, and deal/revenue linkage to Payroll Shares | `leads`, `lead_activities`, `customers`, `customer_visits`, `deals` tables |
| **Reporting & Export Engine** | Cross-module filtered queries (date range, employee, role/department) for Attendance, Salary/Payslips, Loans Ledger, Percentage Shares, and Vehicle Mileage & Fuel; generates PDF and CSV/Excel outputs | Server-side query builders + streaming CSV/XLSX serializer + PDF payslip/report renderer |
| **Capacitor Mobile Shell** | Native iOS/Android wrapper providing native navigation feel, persistent background geolocation, `PROVIDERS_CHANGED` tamper detection, and offline-resilient local coordinate queue | `@capacitor/core`, `@capacitor-community/background-geolocation`, `@capacitor/preferences` or SQLite buffer, native-to-web bridge |

---

## Recommended Project Structure

```
src/
├── app/                          # Next.js App Router (pages + API routes)
│   ├── (auth)/                   # Login, lockout screen
│   ├── (dashboard)/              # Protected web/mobile UI routes
│   │   ├── attendance/           # Check-in/out & admin attendance sheet
│   │   ├── live-map/             # Admin Live Field View (react-leaflet)
│   │   ├── payroll/              # Salary runs, loans ledger, shares, payslips
│   │   ├── fleet/                # Vehicles, assignments, odometer & fuel logs
│   │   ├── documents/            # Employee Document Vault & expiry alerts
│   │   ├── crm/                  # Leads pipeline & Customer directory
│   │   ├── reports/              # Filterable reports + PDF/CSV/Excel export
│   │   └── settings/roles/       # Dynamic RBAC role & permission builder
│   └── api/
│       ├── auth/                 # Login, logout, session refresh
│       ├── rbac/                 # Roles & permissions CRUD
│       ├── attendance/           # Check-in, check-out, admin mark, leave
│       ├── location/             # stage, batch-sync, emergency-revoke, live
│       ├── payroll/              # Runs, loans, shares, payslips
│       ├── fleet/                # Vehicles, assignments, mileage, fuel
│       ├── documents/            # Presigned upload/download, metadata, expiry
│       ├── crm/                  # Leads, customers, visits, deals
│       └── reports/              # Export endpoints (PDF, CSV, XLSX)
├── components/
│   ├── auth/                     # <FeatureGate>, permission hooks
│   ├── layout/                   # Responsive shell (mobile bottom nav + desktop sidebar)
│   ├── maps/                     # LiveTeamMap (client-only dynamic import for Leaflet)
│   └── ui/                       # Shared design system primitives
├── lib/
│   ├── auth/                     # Session parsing, RBAC evaluator
│   ├── capacitor/                # Native bridge, background-geo service, offline queue
│   ├── redis.ts                  # Upstash Redis client, key builders, sync window math
│   ├── storage.ts                # S3-compatible presigned URL client
│   └── validators/               # Shared Zod schemas (request + form validation)
├── server/
│   ├── db/
│   │   ├── index.ts              # Drizzle + Neon serverless pool
│   │   └── schema/               # Domain-split Drizzle schemas (auth, location, payroll, fleet, docs, crm)
│   └── services/                 # Pure business logic (payroll calc, fuel calc, share calc, RBAC)
└── capacitor/                    # Native project config & platform folders (android/, ios/)
```

### Structure Rationale

- **Domain-split `server/db/schema/` & `server/services/`:** Keeps financial math (payroll, loan EMIs, percentage shares, fuel cost/km) isolated in pure, unit-testable TypeScript modules decoupled from HTTP handlers—directly supporting Gravitas verification gates.
- **`lib/capacitor/` isolation:** Encapsulates all `@capacitor/*` imports behind runtime capability checks (`Capacitor.isNativePlatform()`), ensuring the exact same codebase runs cleanly in desktop browsers with graceful web geolocation fallback.
- **Client-only `components/maps/`:** Leaflet requires `window` and DOM access; isolating it in a dynamically imported (`ssr: false`) component prevents Next.js SSR crashes.

---

## Architectural Patterns

### Pattern 1: Two-Tier Telemetry Staging & Deferred Batch Sync (`virat-crm` Pattern)

**What:** Separate high-frequency live presence (Redis) from durable historical storage (Neon Postgres). Field devices push GPS breadcrumbs to `/api/location/stage`, which updates an ephemeral Redis presence key (`user:loc:<userId>`, 900s TTL) and appends points to a Redis staging list (`sync:staging:<userId>`, 48h TTL). Devices only hit Postgres via `/api/location/batch-sync` on a global 4-hour UTC boundary (`00:00, 04:00, 08:00, 12:00, 16:00, 20:00 UTC`) plus deterministic FNV-1a per-user jitter (`0..44,999 ms`), or on explicit `punch_out` / `manual_flush`.
**When to use:** Always for live field tracking on serverless Postgres (Neon), where continuous per-ping DB writes would exhaust connection pools and prevent compute scale-to-zero.
**Trade-offs:**
- *Pros:* Sub-second Live Map reads from Redis; zero Postgres write storms; offline resilience via device SQLite + 48h Redis staging.
- *Cons:* Historical breadcrumb queries lag up to 4 hours unless a manual flush is triggered (live current position is still real-time via Redis).

```typescript
// Commit-before-trim invariant (from virat-crm batch-sync):
// 1. Read staged lists from Redis (LRANGE) WITHOUT deleting
// 2. Merge with caller's offline SQLite batch, sort & deduplicate
// 3. Insert into Postgres inside a single db.transaction()
// 4. ONLY AFTER Postgres commit succeeds, LTRIM + SREM Redis staging keys
```

### Pattern 2: Capability-Based Dynamic RBAC with Cached Permission Matrix

**What:** Instead of checking `if (user.role === "ADMIN")`, every protected route and UI feature checks `hasPermission(user, moduleKey, action)` against an admin-managed `role_permissions` table cached in Redis (`cache:role_permissions:<role>`).
**When to use:** Required across all modules because admins must be able to create custom roles with arbitrary module/action combinations (`view`, `create`, `edit`, `delete`, `export`).
**Trade-offs:**
- *Pros:* Zero code deploys to add/modify roles; uniform enforcement across API and UI.
- *Cons:* Requires cache invalidation whenever an admin edits a role's permissions.

### Pattern 3: Immutable Financial Ledgers & Deterministic Calculators

**What:** Payroll runs, loan repayments, and share allocations are append-only ledger records linked to source entities (attendance summaries, active loans, closed CRM deals). Calculations run in pure functions taking explicit inputs (base salary, working days, active loan EMI schedule, closed deal revenue/profit pool %) and write immutable `payslip_line_items`.
**When to use:** All Payroll, Loans, Shares, and Fuel/Mileage calculations.
**Trade-offs:**
- *Pros:* Full auditability; past payslips never mutate retroactively if a base salary or share percentage changes later.
- *Cons:* Corrections require an explicit adjustment/reversal entry rather than editing historical rows.

---

## Data Flow

### 1. Live Location & Attendance Pipeline (Capacitor + Redis + Postgres + Leaflet)

```
[Capacitor Background Geolocation] (or Web Geolocation fallback)
    │
    ├─(Hardware GPS disabled / permission revoked)──────────────────────────┐
    │                                                                       ▼
    ▼ (Active Check-In)                                     [/api/location/emergency-revoke]
[Local Device Buffer (SQLite/Prefs)]                            │
    │                                                           ├─► Postgres: tracking_status (isLockedOut=true)
    │ (Periodic ping while online)                              ├─► Postgres: admin_alerts + audit_log
    ▼                                                           └─► Redis: DEL user:loc:<id>, SET lock flag
[/api/location/stage]
    ├─► Redis: RPUSH sync:staging:<id> (48h TTL) + SADD active:staged_users
    └─► Redis: SET user:loc:<id> (900s TTL) + SADD active:field_users
            │
            ▼ (Admin opens /live-map)
    [LiveMapPage / Polling API] ──► readLiveTelemetryFromRedis() ──► [react-leaflet LiveTeamMap]

    │ (Every 4h UTC + FNV-1a jitter, OR on Attendance Check-Out)
    ▼
[/api/location/batch-sync]
    ├─► Drain Redis sync:staging:* + caller offline buffer
    ├─► Sort ascending & deduplicate (employeeId, recordedAt, lat6, lng6)
    ├─► Postgres Transaction:
    │     ├─► Chunked INSERT (1000 rows) into employee_locations
    │     ├─► UPSERT employee_tracking_status (latest coords, online=true)
    │     └─► UPDATE users (lastLat, lastLng, lastActiveAt)
    └─► Post-Commit: LTRIM & SREM Redis staging keys
```

### 2. Attendance → Payroll, Loans & Percentage Shares Flow

```
[Daily Attendance Logs] ──┐
  (Check-in/out + Admin   │
   leave/shift overrides) │
                          ▼
[Active Loans Ledger] ──► [Payroll Calculation Engine] ──► [Immutable Payroll Run & Payslips]
  (Remaining balance,     ▲                                     │
   monthly EMI amount)    │                                     ├─► Auto-record loan_repayment rows
                          │                                     └─► Mark share_allocations as PAID
[CRM Closed Deals] ───────┘
  (Deal value / profit pool
   × employee share %)
```

### 3. Fleet Assignment, Odometer & Fuel Flow

```
[Vehicle Registry] ──► [Employee Assignment Log]
                             │
                             ▼
[Trip / Daily Odometer Log] (start_odometer, end_odometer -> distance_km)
                             │
                             ▼
[Fuel Fill-up Log] (liters, total_cost) ──► [Fuel Calculator]
                                              ├─► efficiency = distance_km / liters (km/L)
                                              └─► unit_cost  = total_cost / distance_km (cost/km)
```

### 4. Document Vault & CRM-to-Reporting Flow

- **Document Vault:** Client requests presigned upload URL (`/api/documents/presign`) → uploads file directly to S3-compatible storage → confirms metadata (`employeeId`, `docType`, `expiresAt`, `storageKey`) in Postgres. Scheduled/on-load expiry scanner flags documents nearing or past `expiresAt`.
- **Lead & Customer CRM:** `Lead` progresses through configurable stages → on conversion, creates/links `Customer` record and optional `Deal` → `CustomerVisit` logs tie into field attendance/GPS coordinates → `Deal` closure feeds the Percentage Shares engine.
- **Reporting Engine:** Queries Postgres authoritative tables (Attendance, Payslips, Loan Ledger, Shares, Mileage & Fuel) with RBAC scope filtering and streams PDF or CSV/Excel downloads.

---

## Suggested Build Order (Phased Delivery)

Dependencies flow strictly downward from identity and core infrastructure to domain modules and native wrapping:

```
Phase 1: Core Platform, Auth & Dynamic RBAC
   │  (Next.js, Drizzle/Neon, Upstash Redis, Session Auth, Custom Roles & Permissions,
   │   Gravitas verification harness: typecheck, lint, test, build)
   ▼
Phase 2: Attendance & Live Location Pipeline + Capacitor Shell
   │  (Check-in/out, admin marking, /api/location/stage, /batch-sync, /emergency-revoke,
   │   Leaflet Live Field View, Capacitor iOS/Android wrapper + background-geolocation)
   ▼
Phase 3: Lead & Customer CRM + Employee Document Vault
   │  (Leads pipeline, Customer directory, Customer visits, S3 presigned Document Vault + expiry)
   │  [Independent of Fleet; CRM Deals must exist before Payroll Percentage Shares]
   ▼
Phase 4: Fleet, Mileage & Fuel Calculator
   │  (Vehicle registry, employee assignments, odometer continuity, fuel efficiency/cost calc)
   ▼
Phase 5: Payroll, Loans & Percentage Shares Engine
   │  (Depends on Phase 2 Attendance + Phase 3 CRM Deals; salary runs, EMI auto-deduction,
   │   share payouts, immutable payslip generation)
   ▼
Phase 6: Cross-Module Reporting & Export Engine + Hardening
      (Depends on Phases 2–5 data models; filterable PDF/CSV/Excel exports,
       end-to-end mobile/web verification, audit log review)
```

---

## Scaling Considerations

| Scale | Architecture Adjustments |
|---|---|
| **0–500 employees** (v1 target) | Single Next.js modular monolith + Neon Postgres + Upstash Redis free/pro tier + S3 bucket. 4-hour global batch sync keeps Neon compute idle between windows. |
| **500–5,000 employees** | Partition `employee_locations` by month/week; move PDF/Excel heavy exports to background jobs; add read-replica or pagination on Live Map clustering (`leaflet.markercluster`). |
| **5,000+ employees** | Extract location ingestion (`/stage`, `/batch-sync`) into a dedicated edge worker/service; stream telemetry over WebSockets/SSE instead of polling. |

### Scaling Priorities

1. **First bottleneck:** `employee_locations` table growth and Live Map marker rendering. *Fix:* 30-day retention purge policy (as noted in `virat-crm`) + marker clustering on `LiveTeamMap`.
2. **Second bottleneck:** Synchronous PDF/XLSX generation for large payroll/attendance exports. *Fix:* Stream CSVs and cap or paginate synchronous PDFs per run.

---

## Anti-Patterns

### Anti-Pattern 1: Writing Every GPS Ping Directly to Postgres

**What people do:** `INSERT INTO employee_locations` on every 10–30 second mobile GPS callback.
**Why it's wrong:** Exhausts serverless Postgres connections, prevents Neon scale-to-zero, and inflates storage/egress costs.
**Do this instead:** Stage breadcrumbs in Redis (`sync:staging:<userId>`) and flush in chunked transactions on the 4-hour global window or punch-out.

### Anti-Pattern 2: Deleting Redis Staging Before Postgres Commit

**What people do:** `LPOP` or `DEL` Redis staging keys before running the DB insert.
**Why it's wrong:** Any transient Postgres/network error permanently loses field telemetry.
**Do this instead:** Read with `LRANGE`, commit the Postgres transaction, and only then `LTRIM` the exact `readCount` from Redis.

### Anti-Pattern 3: Destroying User Session on GPS Revoke

**What people do:** Log the user out when `emergency-revoke` or `gps_disabled` fires.
**Why it's wrong:** Prevents the mobile app from displaying the lockout/re-enable prompt and breaks recovery when GPS is turned back on.
**Do this instead:** Keep the auth session intact, set `isLockedOut = true` in `employee_tracking_status` and Redis, and clear lockout automatically once valid location pings resume.

---

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---|---|---|
| **Neon Postgres** | Drizzle ORM over `@neondatabase/serverless` | Authoritative store; accessed in batched/transactional writes for telemetry |
| **Upstash Redis** | `@upstash/redis` REST client with short request timeouts | Ephemeral live GPS (`900s` TTL), staging (`48h` TTL), RBAC/config cache (`300s` TTL) |
| **S3-Compatible Storage** | Presigned PUT/GET URLs | Direct browser/Capacitor upload & download; avoids proxying large files through Next.js |
| **Capacitor Native Plugins** | `@capacitor-community/background-geolocation` + local storage | Must gracefully degrade to `navigator.geolocation` on desktop web |
| **Leaflet / Map Tiles** | `react-leaflet` (client-only dynamic import) | Tile provider URL configurable via env var |

### Internal Boundaries

| Boundary | Communication | Notes |
|---|---|---|
| **CRM Deals ↔ Payroll Shares** | Shared Postgres tables + `share_allocations` service | Payroll reads `CLOSED_WON` deals; never mutates CRM deal state directly |
| **Attendance ↔ Location** | Check-in/out triggers tracking state & `batch-sync` (`punch_out`) | Location lockout blocks field check-in/CRM visit actions via Layer B guard |
| **RBAC ↔ All Modules** | Middleware + `requirePermission(module, action)` helper | Centralized permission check; cached in Redis with immediate invalidation on role edit |

---
*Architecture research for: Rami — Workforce, Fleet & CRM Operations Platform*
*Researched: 2026-12-24*
