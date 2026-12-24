# Project Research Summary

**Project:** Rami — Workforce, Fleet & CRM Operations Platform
**Domain:** Internal Workforce, Fleet & CRM Operations Platform (Web + Capacitor iOS/Android)
**Researched:** 2026-12-24
**Confidence:** HIGH

## Executive Summary

Rami is a single-company internal operations platform unifying Dynamic RBAC, Employee Attendance & Live Background GPS Tracking, Payroll with Loans & Percentage Shares, Fleet Mileage & Fuel Calculations, an Employee Document Vault, a Lead & Customer CRM, and Cross-Module Reporting (PDF/CSV/Excel). Grounded in the proven `virat-crm` production reference stack, the recommended architecture is a **Next.js 15 App Router modular monolith** backed by **Neon Postgres (Drizzle ORM)** for authoritative financial and operational ledgers, **Upstash Redis** for ephemeral live GPS telemetry, staging, and RBAC caching, and **S3-compatible object storage** (presigned URLs) for private documents.

For mobile, **Capacitor 8** should wrap the hosted Next.js application using `server.url` (never `output: "export"`), preserving App Router SSR, tRPC, and Route Handlers (`/api/location/*`) while bridging native `@capacitor-community/background-geolocation`, `@capacitor/app`, and `@capacitor/filesystem` + `@capacitor/share`. High-frequency GPS pings must be staged in Redis and batch-synced to Postgres on a 4-hour global UTC window (or punch-out) using an atomic drain + commit-before-trim invariant—never polled directly against Postgres.

The primary risks are (1) Capacitor WebView cookie/CORS/ITP failures and OS background geolocation kills on physical iOS/Android devices, (2) Redis-to-Postgres batch-sync race conditions or incomplete emergency revokes, (3) floating-point rounding drift, loan EMI over-deduction, or mutable commission attribution in Payroll, and (4) UI-only RBAC enforcement or private document exposure. Mitigating these requires Bearer/native HTTP auth fallback in Capacitor, atomic Redis drain + idempotent Postgres inserts, integer minor-unit / `Decimal` financial math with immutable payroll/share snapshots, and centralized server-side `requirePermission(module, action)` enforcement across every endpoint.

## Key Findings

### Recommended Stack

See [STACK.md](file:///e:/work/Rami/.planning/research/STACK.md) for full version matrix, installation commands, and alternatives.

**Core technologies:**
- **Next.js `^15.2.3` (App Router) + React `^19.3.1` + TypeScript `^5.8.2`:** Unified full-stack framework for admin SSR, tRPC endpoints, Route Handlers, and deterministic financial logic.
- **Capacitor `^8.4.2` / `^8.5.2` (`server.url` mode) + `@capacitor-community/background-geolocation`:** Native iOS/Android shell with background GPS, lifecycle flush (`@capacitor/app`), and native PDF/Excel sharing (`@capacitor/filesystem` + `@capacitor/share`).
- **Neon Postgres (`@neondatabase/serverless ^1.2.2`) + Drizzle ORM (`^0.41.0`):** Authoritative transactional store for payroll, loans, attendance, fleet, documents metadata, and CRM.
- **Upstash Redis (`^1.41.1`):** Hot live location presence (`900s` TTL), 48h location staging lists, and RBAC permission matrix cache (`300s` TTL).
- **tRPC `^11.17.0` + Zod `^3.24.2` + TanStack Query `^5.69.0`:** End-to-end type-safe internal RPC and polling for Live Field View.
- **Leaflet `^1.9.4` + `react-leaflet` `^5.0.0` + `@turf/turf` `^7.3.5`:** Client-only (`ssr: false`) interactive Live Field View map and geofence/distance math.
- **AWS S3 SDK (`@aws-sdk/client-s3` + `s3-request-presigner`):** Direct presigned PUT/GET URLs for the Employee Document Vault (Cloudflare R2 preferred for zero egress).
- **jsPDF `^4.2.1` (`jspdf-autotable`) + ExcelJS `^4.4.0`:** Deterministic PDF payslips/reports and styled `.xlsx`/`.csv` exports.
- **`jose` + `bcryptjs` + `idb` + `vitest`:** Edge-compatible session signing, password hashing, IndexedDB offline GPS queue, and unit/integration testing.

**Avoid:** Next.js `output: "export"`, direct per-ping Postgres writes, `localStorage` for offline GPS queues, Prisma ORM, `xlsx` (SheetJS community), Puppeteer for PDFs, and IEEE-754 JS `number` floats for currency.

### Expected Features

See [FEATURES.md](file:///e:/work/Rami/.planning/research/FEATURES.md) for the full prioritization matrix and dependency graph.

**Table Stakes (Must Have for v1):**
- **Auth & Dynamic RBAC:** Email/password login, persistent Web + Capacitor sessions, admin-managed custom roles with per-module `view/create/edit/delete/export` permissions, employee lifecycle & immediate revocation.
- **Attendance & Live Location:** GPS check-in/out, admin manual attendance/leave marking with audit reason, Capacitor background GPS (Redis staging → Postgres batch sync), emergency revoke, and Leaflet Live Field View map.
- **Payroll, Loans & Shares:** Monthly salary calculation, loan/advance ledger with automatic EMI deduction, percentage shares (deal/revenue/profit pool), and itemized PDF payslips.
- **Vehicle & Fuel:** Vehicle registry, employee assignment log, start/end odometer logs, fuel fill-ups, and automated `km/L` and `cost/km` calculator.
- **Employee Document Vault:** Upload/preview/download IDs, licenses, and contracts with expiry tracking and dashboard alerts.
- **Lead & Customer Manager:** Lead pipeline stages, follow-ups/visit notes, one-click conversion to Customer directory, and deal value linkage.
- **Reports & Exports:** Filterable Attendance, Payroll, Loans, Shares, and Fleet/Fuel reports exported to PDF, CSV, and Excel (`.xlsx`).

**Differentiators (High-Value Additions):**
- Offline-resilient `idb` location queue with chunked auto-flush on reconnect.
- Shift-coupled location tracking (auto-start on check-in, auto-stop on check-out) and historical route playback.
- Closed-Deal → Percentage Share auto-accrual into pending payroll.
- Permission-scoped visibility (`own` vs `team` vs `all`) and loan EMI pause/override with audit trail.
- GPS-verified customer visit check-ins and fuel efficiency anomaly flags (>20% drop).

**Anti-Features (Deliberately Excluded from v1):**
- Multi-tenant SaaS billing/org switching (single-company v1).
- Hardware biometric/RFID terminal firmware sync or 24/7 off-shift GPS tracking.
- Two-way ERP accounting sync (QuickBooks/Xero/Tally) — use clean exports instead.
- Arbitrary user-defined payroll scripting engines, AI/OCR receipt parsing, bulk marketing/VoIP CRM, or global WebSockets on CRUD tables.

### Architecture Approach

See [ARCHITECTURE.md](file:///e:/work/Rami/.planning/research/ARCHITECTURE.md) for system diagrams, data flows, and scaling notes.

Rami is structured as a **modular monolith** in Next.js App Router with domain-split Drizzle schemas (`auth`, `location`, `payroll`, `fleet`, `docs`, `crm`) and pure, unit-testable calculation services in `src/server/services/`.

**Major components:**
1. **Auth & Dynamic RBAC Gateway:** Session verification + centralized `requirePermission(module, action)` middleware backed by Redis-cached `role_permissions` (invalidated on role edit) and Layer B GPS lockout checks.
2. **Two-Tier Telemetry Pipeline (`virat-crm` pattern):** `/api/location/stage` writes hot presence (`900s` TTL) and staging lists (`48h` TTL) to Upstash Redis; `/api/location/batch-sync` drains Redis atomically and commits chunked inserts to Neon Postgres on 4-hour UTC windows + FNV-1a jitter or punch-out; `/api/location/emergency-revoke` locks tracking without destroying the auth session.
3. **Immutable Financial & Fleet Ledgers:** Pure deterministic calculators write append-only `payslips`, `loan_repayments`, `share_allocations`, and monotonic `mileage_logs` / `fuel_logs`.
4. **Private Document Vault & Reporting Engine:** Presigned S3 upload/download flows with RBAC checks and server-filtered PDF/CSV/Excel serializers.

### Critical Pitfalls & Mitigations

See [PITFALLS.md](file:///e:/work/Rami/.planning/research/PITFALLS.md) for the full checklist, recovery strategies, and phase mapping.

1. **Capacitor WebView Cookie/CORS & ITP Failures** — Use Bearer tokens (stored in `@capacitor/preferences`/keychain) or `CapacitorHttp` for mobile API calls, whitelist `capacitor://localhost` / `http://localhost`, and validate on physical iOS/Android devices in Phase 1.
2. **OS Background Geolocation Kills & Android 12+ Permission Auto-Deny** — Implement two-step permission onboarding (foreground first, then background + battery exemption), configure Android Foreground Service notification, and guard native calls with `Capacitor.isNativePlatform()`.
3. **Redis/Postgres Batch-Sync Races & Incomplete Revokes** — Use atomic Redis `RENAME`/Lua drain + commit-before-trim, attach `clientEventId` / `(employee_id, recorded_at)` `ON CONFLICT DO NOTHING`, and check Redis revoke flags in `/api/location/stage` returning a `STOP_TRACKING` directive.
4. **Payroll Float Drift, Loan Over-Deduction & Share Disputes** — Store integer minor units (`BIGINT`) or `NUMERIC(12,2)` with `Decimal` `ROUND_HALF_UP`, clamp EMI to `min(emi, remaining_balance, max(0, net_pay))` with unique `(loan_id, payroll_run_id)`, and snapshot immutable `share_ledger` + `payslips`.
5. **Odometer Gaps, Fuel Div-by-Zero & UI-Only RBAC** — Enforce monotonic odometer checks with gap warnings, guard `liters <= 0` / `distance <= 0` (`null`), compute `km/L` across full-tank intervals, and enforce `requirePermission` + `own`/`all` scoping on every server route.
6. **Private Document Leaks & WebView PDF Traps** — Use private buckets with 60–300s presigned URLs, MIME allowlists, and `@capacitor/browser` / `@capacitor/share` on mobile so PDFs don't trap the WebView.

## Implications for Roadmap

Based on dependencies and risk reduction, a **6-phase delivery sequence** is recommended:

### Phase 1: Core Platform, Auth, Dynamic RBAC & Capacitor Shell
**Rationale:** Every module depends on employee identity, custom role permissions, and verified Web + Capacitor mobile auth.
**Delivers:** Next.js 15 + Drizzle/Neon + Upstash Redis foundation, session + Bearer auth, custom roles & `module:action` permission matrix with Redis cache invalidation, employee directory, Capacitor `server.url` shell, and Gravitas verification harness (`typecheck`, `lint`, `vitest`, `build`).
**Addresses:** Auth & Dynamic RBAC, Employee Directory & Lifecycle.
**Avoids:** Capacitor WebView cookie/CORS traps (Pitfall 1) and UI-only RBAC gating (Pitfall 7).

### Phase 2: Attendance & Live Location Pipeline
**Rationale:** Live GPS tracking is shift-coupled to check-in/check-out, and Attendance feeds Payroll.
**Delivers:** Check-in/out with GPS, admin manual attendance/leave marking with audit log, `/api/location/stage`, `/api/location/batch-sync`, `/api/location/emergency-revoke`, `idb` offline queue, `@capacitor-community/background-geolocation` integration, and client-only `react-leaflet` Live Field View.
**Uses:** Upstash Redis, Neon Postgres, Leaflet + Turf, `@capacitor-community/background-geolocation`, `idb`.
**Avoids:** OS background geolocation kills (Pitfall 2), Redis/Postgres sync races (Pitfall 3), and GPS drift/queue bloat (Pitfall 4).

### Phase 3: Lead & Customer CRM + Employee Document Vault
**Rationale:** CRM closed deals are an upstream input to Payroll Percentage Shares; Document Vault shares the S3 presigned upload pattern used later for fuel receipts.
**Delivers:** Lead pipeline stages, follow-ups, one-click Lead-to-Customer conversion, customer directory & visit logs, private S3 Document Vault (upload, preview via `@capacitor/browser`, download, expiry alerts).
**Avoids:** Document PII leakage and Capacitor WebView PDF traps (Pitfall 8).

### Phase 4: Fleet, Mileage & Fuel Calculator
**Rationale:** Independent of Payroll/CRM and provides vehicle cost/efficiency data before final reporting.
**Delivers:** Vehicle registry, employee-to-vehicle assignment logs, monotonic start/end odometer logging with gap warnings, fuel fill-up logs (`is_full_tank` support), and deterministic `km/L` and `cost/km` calculations.
**Avoids:** Odometer rollbacks, partial-fill distortion, and division-by-zero `NaN`/`Infinity` errors (Pitfall 6).

### Phase 5: Payroll, Loans & Percentage Shares Engine
**Rationale:** Depends on Phase 2 (Attendance worked/leave days) and Phase 3 (CRM Closed Deals for percentage shares).
**Delivers:** Draft/Preview → Finalize payroll runs, base salary + attendance adjustments, loan & advance ledger with atomic capped EMI auto-deduction, immutable deal/pool percentage share allocations, and itemized in-app + PDF payslips.
**Avoids:** Floating-point rounding drift, negative loan balances, double EMI deductions, and retroactive commission changes (Pitfall 5).

### Phase 6: Cross-Module Reporting, Exports & Hardening
**Rationale:** Aggregates finalized schemas from Phases 2–5 into unified operational and financial exports.
**Delivers:** Server-filtered reports (Attendance, Payroll/Payslips, Loans Ledger, Percentage Shares, Vehicle Mileage & Fuel), PDF/CSV/Excel (`.xlsx`) exports with Capacitor native share support, audit log review, and end-to-end physical device verification.

### Phase Ordering Rationale

- **Identity & RBAC first (Phase 1)** guarantees every subsequent API route and UI view enforces `requirePermission` and `own`/`all` scope from day one.
- **Attendance & Location before Payroll (Phase 2 → 5)** ensures worked days, leaves, and shift telemetry are settled before salary math.
- **CRM & Documents before Payroll (Phase 3 → 5)** ensures `CLOSED_WON` deals and `share_ledger` records exist when Payroll computes percentage shares.
- **Reporting last (Phase 6)** avoids rework while schemas stabilize, though shared PDF/CSV/XLSX utilities can be scaffolded alongside Phase 5 payslips.

### Research Flags

Phases likely needing deeper implementation-level verification during planning:
- **Phase 1 & 2 (Capacitor Auth & Background Geolocation):** Physical iOS (`Info.plist`, WKWebView ITP) and Android 12–14 (`ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION`, OEM battery exemptions) behavior requires device testing early.
- **Phase 5 (Payroll & Percentage Shares):** Confirm exact company business rules for leave/overtime proration and whether percentage shares are calculated on gross deal revenue vs. net profit pool before writing schema migrations.

Phases with standard patterns (skip deep research):
- **Phase 3 (CRM & S3 Presigned Vault):** Standard CRUD + S3 presigned URLs.
- **Phase 4 (Fleet, Odometer & Fuel):** Deterministic arithmetic and monotonic validation.
- **Phase 6 (Reporting & Exports):** Established `jspdf-autotable` and `exceljs` patterns.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Directly aligned with `virat-crm` production reference (`package.json`, `capacitor.config.ts`). |
| Features | HIGH | Grounded in `PROJECT.md` requirements and internal ops domain workflows. |
| Architecture | HIGH | Proven two-tier Redis + Neon Postgres telemetry pattern and modular monolith structure. |
| Pitfalls | HIGH | Covers verified mobile WebView/OS geolocation, financial precision, and RBAC failure modes. |

**Overall confidence:** HIGH

### Gaps to Address

- **Payroll Proration & Share Rules:** Exact company formulas for half-day/overtime rates and deal vs. profit-pool share percentages should be confirmed during Phase 5 planning.
- **S3 Provider Selection:** Confirm whether Cloudflare R2, AWS S3, or Neon Object Storage will be provisioned in `.env` prior to Phase 3.

## Sources

- [STACK.md](file:///e:/work/Rami/.planning/research/STACK.md) — Dependency versions, Capacitor `server.url` decision, and Gravitas tooling.
- [FEATURES.md](file:///e:/work/Rami/.planning/research/FEATURES.md) — Table stakes, differentiators, anti-features, and dependency graph.
- [ARCHITECTURE.md](file:///e:/work/Rami/.planning/research/ARCHITECTURE.md) — Modular monolith layout, two-tier telemetry pipeline, and build order.
- [PITFALLS.md](file:///e:/work/Rami/.planning/research/PITFALLS.md) — Critical mobile, telemetry, financial, and security pitfalls with phase mapping.

---
*Research completed: 2026-12-24*
*Ready for roadmap: yes*
