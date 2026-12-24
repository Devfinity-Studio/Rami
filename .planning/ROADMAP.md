# Roadmap: Rami — Workforce, Fleet & CRM Operations Platform

## Overview

Rami is delivered in 10 fine-grained vertical-slice MVP phases, starting from the Next.js 15 + Neon Postgres + Upstash Redis foundation with dynamic RBAC and Gravitas verification, then building out the Employee Document Vault, Daily Attendance, `virat-crm`-pattern Live Location Tracking, Capacitor Mobile Shell & Offline Resilience, Lead & Customer CRM, Fleet Mileage & Fuel Calculator, Loans & Percentage Shares Ledgers, the deterministic Payroll Engine & Payslips, and finally Cross-Module Reports & Exports.

## Phases

**Phase Numbering:**
- Integer phases (1–10): Planned milestone work
- Decimal phases (e.g. 2.1): Urgent insertions (marked with INSERTED)

- [x] **Phase 1: Foundation, Auth, Dynamic RBAC & Gravitas Verification Harness** - Core Next.js/Neon/Redis setup, session + Bearer auth, custom-role RBAC with Redis invalidation, audit log, and Gravitas contract/Vitest harness
- [x] **Phase 2: Employee Document Vault** - Private S3-compatible document uploads/previews via presigned URLs, category/version metadata, and expiry alerts
- [x] **Phase 3: Daily Attendance & Shift Management** - GPS check-in/out, admin manual attendance/leave marking with audit reason, attendance calendar, and pay-period summaries
- [x] **Phase 4: Live Location Tracking Pipeline (`virat-crm` Pattern)** - Redis telemetry staging, atomic 4h/punch-out Postgres batch-sync, emergency revoke, Leaflet Live Field View, and historical route playback
- [x] **Phase 5: Capacitor Mobile Shell, Background GPS & Offline Resilience** - Capacitor 8 wrapper (`server.url`), shift-coupled background geolocation, two-step permission onboarding, `idb` offline queue, and native file/PDF handling
- [x] **Phase 6: Lead & Customer Manager (CRM)** - Configurable lead pipeline stages, follow-up notes & GPS visit check-ins, one-click Lead-to-Customer conversion, customer directory, and Won deal attribution
- [x] **Phase 7: Fleet, Mileage & Fuel Calculator** - Vehicle registry, employee assignments, monotonic odometer logs with gap flagging, fuel fill-ups, and `km/L` / `cost/km` calculations
- [x] **Phase 8: Loans & Percentage Shares Ledgers** - Employee loans/advances, EMI schedules & manual repayment audit trail, configurable share rules, and immutable `share_ledger` accrual from Won deals
- [ ] **Phase 9: Payroll Engine & Payslips** - Integer minor-unit payroll calculation, clamped EMI auto-deduction, approved share payouts, immutable `payslips` snapshots, and itemized PDF downloads
- [ ] **Phase 10: Cross-Module Reports & Exports** - Server-filtered Attendance, Payroll, Loans, Shares, and Fleet reports exported to CSV, Excel (`.xlsx`), and formatted PDFs with mobile share support

## Phase Details

### Phase 1: Foundation, Auth, Dynamic RBAC & Gravitas Verification Harness
**Goal:** Establish the Next.js 15 + Neon Postgres + Upstash Redis foundation, dual-mode (cookie + Bearer) authentication, dynamic custom-role RBAC with Redis cache invalidation, audit logging, and the Gravitas `contract.json` + Vitest verification harness.
**Mode:** mvp
**Depends on:** Nothing (first phase)
**Requirements:** [AUTH-01, AUTH-02, AUTH-03, AUTH-04, AUTH-05, AUTH-06, QUAL-01, QUAL-02]
**UI hint**: yes
**Success Criteria** (what must be TRUE):
  1. User can log in with email and password on both web and Capacitor WebView, persist session across refresh, and log out from any page.
  2. Admin can create, edit, clone, and delete custom roles with per-module permissions (`view`, `create`, `edit`, `delete`, `export`, `own`/`all` scope) and assign or suspend employee accounts.
  3. Server-side `requirePermission` middleware enforces role permissions on all API/tRPC routes and immediately invalidates the Redis permission cache on role edits, recording sensitive changes in the audit log.
  4. Gravitas `contract.json` and Vitest/typecheck/lint/build verification gates execute and pass cleanly.
**Plans:** TBD

### Phase 2: Employee Document Vault
**Goal:** Deliver private S3-compatible employee document storage with presigned upload/download URLs, category/version/expiry metadata, and dashboard expiry alerts.
**Mode:** mvp
**Depends on:** Phase 1
**Requirements:** [DOCS-01, DOCS-02, DOCS-03, DOCS-04]
**UI hint**: yes
**Success Criteria** (what must be TRUE):
  1. Admin or authorized user can upload employee documents (IDs, contracts, licenses) directly to private S3-compatible storage via presigned URLs with MIME and size validation.
  2. Authorized users and employees (for own documents) can preview and download documents via short-lived RBAC-gated presigned URLs.
  3. Documents track categories, issue/expiry dates, and replacement versions, and the dashboard surfaces upcoming (30/15/7-day) and expired document alerts.
**Plans:** TBD

### Phase 3: Daily Attendance & Shift Management
**Goal:** Enable daily employee GPS check-in/check-out, admin manual attendance/shift/leave overrides with audit reasons, employee attendance history, and pay-period attendance summaries.
**Mode:** mvp
**Depends on:** Phase 1
**Requirements:** [ATTN-01, ATTN-02, ATTN-03, ATTN-04]
**UI hint**: yes
**Success Criteria** (what must be TRUE):
  1. Employee can check in and check out daily with server-authoritative timestamps and GPS coordinates.
  2. Admin/authorized manager can manually mark, edit, or approve attendance, shifts, and leaves with a mandatory audit reason.
  3. Employee can view their own attendance calendar/history and current shift status, and the system computes worked days, late arrivals, absences, and approved leaves per pay period.
**Plans:** TBD

### Phase 4: Live Location Tracking Pipeline (`virat-crm` Pattern)
**Goal:** Implement shift-coupled Redis telemetry staging, atomic 4-hour/punch-out Postgres batch-sync, instant admin emergency revoke, Leaflet Live Field View, and historical route playback.
**Mode:** mvp
**Depends on:** Phase 3
**Requirements:** [LOC-02, LOC-03, LOC-04, LOC-05, LOC-06]
**UI hint**: yes
**Success Criteria** (what must be TRUE):
  1. Client buffers coordinates in IndexedDB (`idb`) when offline and stages live pings to `/api/location/stage` in Upstash Redis (`user:loc:<id>` + staging list).
  2. `/api/location/batch-sync` drains staged Redis queues atomically (commit-before-trim + idempotency key) into Postgres every 4-hour window or on punch-out.
  3. Admin can trigger `/api/location/emergency-revoke` to immediately halt tracking and block `/api/location/stage` without invalidating the user's auth session.
  4. Admin Live Field View (`react-leaflet`) displays active field employees, live status badges (`ONLINE_TRACKING`, stale, offline), last known coordinates, and historical route playback with GPS visit points by date.
**Plans:** TBD

### Phase 5: Capacitor Mobile Shell, Background GPS & Offline Resilience
**Goal:** Wrap the hosted web app in Capacitor 8 (`server.url` + `errorPath`), integrate shift-coupled background geolocation with two-step permission onboarding, handle offline transitions with `idb` auto-flush, and enable native file/PDF handling.
**Mode:** mvp
**Depends on:** Phase 2, Phase 4
**Requirements:** [LOC-01, MOBL-01, MOBL-02]
**UI hint**: yes
**Success Criteria** (what must be TRUE):
  1. Capacitor iOS/Android shell wraps the hosted web app with native-feeling mobile navigation, `error.html` fallback, and two-step background location permission onboarding.
  2. Shift-coupled `@capacitor-community/background-geolocation` captures background GPS with an Android foreground service notification and falls back cleanly to browser geolocation on web.
  3. Mobile app displays an offline banner on network loss, queues GPS pings in IndexedDB, auto-flushes on reconnect, and opens/shares documents and PDFs via `@capacitor/browser` and `@capacitor/share`.
**Plans:** TBD

### Phase 6: Lead & Customer Manager (CRM)
**Goal:** Build configurable lead pipeline stages, follow-ups and GPS-stamped visit check-ins, one-click Lead-to-Customer conversion, customer directory with linked documents, and Won deal attribution.
**Mode:** mvp
**Depends on:** Phase 1, Phase 2
**Requirements:** [CRM-01, CRM-02, CRM-03, CRM-04, CRM-05]
**UI hint**: yes
**Success Criteria** (what must be TRUE):
  1. Authorized users can create, assign, and move leads through configurable pipeline stages and log follow-ups, call/visit notes, and optional GPS-stamped visit check-ins.
  2. Users can convert a qualified/won lead into a Customer record in one click while preserving interaction history and deal value.
  3. Customer directory displays profiles, contacts, interaction history, linked deals, and customer documents, and marking a deal Won with an attributed employee triggers `share_ledger` accrual.
**Plans:** TBD

### Phase 7: Fleet, Mileage & Fuel Calculator
**Goal:** Deliver the company vehicle registry, employee-to-vehicle assignment logs, monotonic start/end odometer tracking with gap flagging, fuel fill-up logging, and deterministic `km/L` and `cost/km` calculations.
**Mode:** mvp
**Depends on:** Phase 1
**Requirements:** [FLET-01, FLET-02, FLET-03, FLET-04, FLET-05]
**UI hint**: yes
**Success Criteria** (what must be TRUE):
  1. Admin can manage the vehicle registry (plate, model, fuel type, tank capacity, status) and log employee-to-vehicle assignments and returns.
  2. Employee or Admin can log trip/daily starting and ending odometer readings with monotonic validation and gap flagging.
  3. Employee or Admin can log fuel fill-ups (liters, total cost, odometer, full/partial flag, optional receipt) and the calculator deterministically computes distance, `km/L` across full-tank intervals (div-by-zero guarded), `cost/km`, and total fuel spend.
**Plans:** TBD

### Phase 8: Loans & Percentage Shares Ledgers
**Goal:** Implement employee loan/advance issuance with EMI schedules, pause/override and manual repayment audit trails, running loan balances, configurable percentage share rules, and immutable `share_ledger` accrual from Won CRM deals.
**Mode:** mvp
**Depends on:** Phase 1, Phase 6
**Requirements:** [LOAN-01, LOAN-03, LOAN-04, SHAR-01, SHAR-02]
**UI hint**: yes
**Success Criteria** (what must be TRUE):
  1. Admin can issue employee loans or salary advances with principal, EMI amount/schedule, and start period.
  2. Admin can pause/adjust an EMI installment or record manual repayments with a full ledger audit trail, and both Admin and Employee can view running balances and transaction ledgers.
  3. Admin can configure percentage share rules (per-deal commission % and/or profit pool %), and closed/won CRM deals automatically accrue immutable `share_ledger` entries for attributed employees.
**Plans:** TBD

### Phase 9: Payroll Engine & Payslips
**Goal:** Build deterministic integer minor-unit monthly payroll calculation combining base salary, attendance/leave summaries, clamped loan EMI deductions, and approved percentage shares, locking finalized runs into immutable `payslips` snapshots with itemized PDF downloads.
**Mode:** mvp
**Depends on:** Phase 3, Phase 8
**Requirements:** [PAY-01, PAY-02, PAY-03, PAY-04, LOAN-02, SHAR-03]
**UI hint**: yes
**Success Criteria** (what must be TRUE):
  1. Admin can configure employee base salary structures (monthly/daily rate) and standard deductions.
  2. Payroll engine deterministically computes gross/net pay in integer minor units, automatically deducts loan EMIs clamped to `min(scheduled_emi, remaining_balance, max_net_pay)` with `(loan_id, payroll_run_id)` idempotency, and includes accrued percentage shares without mutating historical snapshots on later lead reassignments.
  3. Admin can preview, finalize, and lock monthly payroll runs into immutable `payslips` snapshots, and employees can view and download their own itemized PDF payslips.
**Plans:** TBD

### Phase 10: Cross-Module Reports & Exports
**Goal:** Deliver RBAC-gated, server-filtered reports across Attendance, Payroll/Payslips, Loans Ledger, Percentage Shares, and Fleet Mileage & Fuel with CSV, Excel (`.xlsx`), and formatted PDF exports including mobile share/save.
**Mode:** mvp
**Depends on:** Phase 5, Phase 7, Phase 9
**Requirements:** [REPT-01, REPT-02, REPT-03, REPT-04]
**UI hint**: yes
**Success Criteria** (what must be TRUE):
  1. Users with `export`/`view` permission can generate Attendance, Salary/Payslips, Loans Ledger, Percentage Shares, and Vehicle Mileage & Fuel reports.
  2. Every report supports filtering by date range, employee, and department/custom role.
  3. Every report exports cleanly to CSV and Excel (`.xlsx` via `exceljs`), and payslips/summary reports export to formatted PDFs (`jspdf` + `jspdf-autotable`) with native mobile share/save (`@capacitor/filesystem` + `@capacitor/share`).
**Plans:** TBD

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation, Auth, Dynamic RBAC & Gravitas Verification Harness | 4/4 | Complete | 2026-12-24 |
| 2. Employee Document Vault | 2/2 | Complete | 2026-12-24 |
| 3. Daily Attendance & Shift Management | 2/2 | Complete | 2026-12-24 |
| 4. Live Location Tracking Pipeline (`virat-crm` Pattern) | 2/2 | Complete | 2026-12-24 |
| 5. Capacitor Mobile Shell, Background GPS & Offline Resilience | 2/2 | Complete | 2026-12-24 |
| 6. Lead & Customer Manager (CRM) | 0/TBD | Not started | - |
| 7. Fleet, Mileage & Fuel Calculator | 0/TBD | Not started | - |
| 8. Loans & Percentage Shares Ledgers | 0/TBD | Not started | - |
| 9. Payroll Engine & Payslips | 0/TBD | Not started | - |
| 10. Cross-Module Reports & Exports | 0/TBD | Not started | - |
