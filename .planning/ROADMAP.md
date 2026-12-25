# Roadmap: Rami — Workforce, Fleet & CRM Operations Platform

## Milestones

- ✅ **v1.0 — Rami v1.0 Operations Platform** (Phases 1–10) — Shipped 2026-12-24 ([v1.0-ROADMAP.md](milestones/v1.0-ROADMAP.md))
- 🚧 **v1.1 — Production Hardening, Mobile Builds & E2E Verification** (Phases 11–13) — Active

## Phases (v1.1)

- [x] **Phase 11: Production Hardening & Auth Restoration** - Fail-fast production env checks, login rate limiting, storage signing separation, Redis-only location staging, atomic batch-sync lock, and SQL pagination
- [x] **Phase 12: UI/UX Modularization & Capacitor Release Readiness** - Extract modular feature components, chunked offline GPS queue flushes, and HTTPS Capacitor release config + `cap sync`
- [x] **Phase 13: Live Integration & Playwright E2E Suite** - Live Postgres/Redis integration tests, Playwright E2E flows across all modules, and zero-error route/icon polish

## Phase Details

### Phase 11: Production Hardening & Auth Restoration

**Goal:** Harden authentication, secrets, Redis location pipeline, and query scalability for production deployment.
**Requirements:** [HARD-01, HARD-02, HARD-03, HARD-04]
**Success Criteria:**

  1. Production startup fails fast if `AUTH_JWT_SECRET`, `S3_*`, or `DEMO_OPEN_ACCESS` are misconfigured.
  2. `POST /api/auth/login` enforces Redis rate limiting and storage tokens use a derived/dedicated signing key.
  3. `/api/location/stage` uses a single Redis pipeline without per-ping Postgres writes, and `drainStagedLocationsToDb` is concurrency-safe.
  4. `employees.list`, `documents.list`, and `location.getRouteHistory` support pagination and SQL-side expiry filtering.

### Phase 12: UI/UX Modularization & Capacitor Release Readiness

**Goal:** Modularize oversized page components, harden offline GPS batch flushing, and prepare Capacitor native builds.
**Requirements:** [MOBX-01, MOBX-02, MOBX-03]
**Success Criteria:**

  1. Large route files are split into clean, reusable feature components under `src/components/`.
  2. Offline GPS queue flushes chunk points in batches with incremental acknowledgment.
  3. `capacitor.config.ts` enforces HTTPS in release builds and `npx cap sync` succeeds cleanly.

### Phase 13: Live Integration & Playwright E2E Suite

**Goal:** Verify end-to-end correctness with live DB/Redis integration tests and Playwright browser E2E tests.
**Requirements:** [E2E-01, E2E-02, E2E-03]
**Success Criteria:**

  1. Integration tests verify Drizzle constraints, RBAC cache invalidation, and Redis->Postgres sync atomicity.
  2. Playwright E2E suite passes across core operational workflows with zero console or 404/500 network errors.

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 11. Production Hardening & Auth Restoration | 0/TBD | Not started | - |
| 12. UI/UX Modularization & Capacitor Release Readiness | 0/TBD | Not started | - |
| 13. Live Integration & Playwright E2E Suite | 0/TBD | Not started | - |

### Phase 14: Use STITCH MCP to improve UI/UX, fix UI issues, and ensure responsiveness across mobile phones and large screens

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 13
**Plans:** 0 plans

Plans:

- [ ] TBD (run /gsd-plan-phase 14 to break down)

### Phase 15: Role Switcher, Role-Specific Views, Selfie + GPS + Geofenced Attendance & Per-Employee Admin Attendance

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 14
**Plans:** 0 plans

Plans:

- [ ] TBD (run /gsd-plan-phase 15 to break down)

### Phase 16: Configurable Payroll Loan Auto-Deduction Rules & Admin System Settings Tab

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 15
**Plans:** 0 plans

Plans:

- [ ] TBD (run /gsd-plan-phase 16 to break down)

### Phase 17: Bills Live Sync, Payments Received Log & Overdue Payment Alerts (30-Day Default Limit)

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 16
**Plans:** 0 plans

Plans:

- [ ] TBD (run /gsd-plan-phase 17 to break down)

### Phase 18: Accounting Upgrade — Payable & Receivable Bills, Materials Bought/Sold & Livekeeping Sync

**Goal:** Upgrade the accounting system with Accounts Payable (vendor/supplier bills) alongside Accounts Receivable (customer bills), a Materials Bought & Materials Sold ledger (quantities, unit prices, GST/tax, net totals), and bidirectional/webhook-ready Livekeeping sync for both customer bills and payable bills — enforced by Gravitas verification gates.
**Requirements**: [ACCT-01, ACCT-02, ACCT-03, ACCT-04]
**Depends on:** Phase 17
**Status:** Complete (Gravitas verified)
**Plans:** 1 plan

Plans:

- [x] Phase 18 executed: Payable & Receivable bills, Materials Bought/Sold ledger, Livekeeping sync, unit tests, and full build verification.

### Phase 19: Full UI Rebuild with Stitch MCP, Prebuilt shadcn/ui & Aceternity UI Components

**Goal:** Rebuild the entire Rami UI using Stitch MCP for design direction and prebuilt shadcn/ui & Aceternity UI components (via CLI/registries rather than custom hand-rolled primitives) to deliver a more colorful, accessible, mobile-friendly (larger touch targets), and microanimated experience across every page — verified by Gravitas gates.
**Requirements**: [UIX-01, UIX-02, UIX-03, UIX-04]
**Depends on:** Phase 18
**Status:** Complete (Gravitas verified)
**Plans:** 4 plans

Plans:

- [x] 19-01-PLAN.md — Stitch MCP Design System, Color Tokens & Prebuilt Component Installation
- [x] 19-02-PLAN.md — AppShell, Navigation, Microanimations, Overview Dashboard & Login
- [x] 19-03-PLAN.md — Core Workforce, Attendance, Live Map & Employee Management Pages
- [x] 19-04-PLAN.md — CRM, Fleet, Finance, Accounting, Reports, Admin & Gravitas Verification

### Phase 20: Comprehensive Demo Seed Data & Permanent Nandesari (Vadodara) Live Map Pins

**Goal:** Seed rich, realistic, idempotent demo data across every module in Rami (Admin → Supervisor → Team linkages, employees with full profiles & PDFs, attendance, geofences, two permanent pins near Nandesari, Vadodara, Gujarat on Live Field View, CRM leads/customers, fleet/fuel logs, loans, percentage shares, payroll runs, and full-paid/half-paid/open/overdue receivable & payable bills + materials bought/sold) — verified by Gravitas gates.
**Requirements**: [DEMO-01, DEMO-02, DEMO-03]
**Depends on:** Phase 19
**Status:** Complete (Gravitas verified)
**Plans:** 1 plan

Plans:

- [x] Phase 20 executed: Comprehensive idempotent demo seed (`seed.ts`), 2 permanent Nandesari (Vadodara, Gujarat) Live Map pins, and full Gravitas verification.

### Phase 21: Neon Object Storage Bucket (`uploads`) for Documents, PFPs & Objects

**Goal:** Provision a Neon Object Storage bucket (`uploads`) via Neon CLI (`morning-surf-86630143`), verify real file upload/list/read with the Neon Files SDK, and wire Rami's document vault, employee/supervisor PFPs, and object uploads to Neon Object Storage — enforced by Gravitas verification gates.
**Requirements**: [STOR-01, STOR-02, STOR-03]
**Depends on:** Phase 20
**Status:** Complete (Gravitas verified)
**Plans:** 1 plan

Plans:

- [x] Phase 21 executed: Neon `uploads` bucket provisioned, Files SDK verified, and Documents/PFPs/Objects wired to Neon Object Storage.
