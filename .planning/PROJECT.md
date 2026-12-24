# Rami — Workforce, Fleet & CRM Operations Platform

## What This Is

Rami is a unified internal operations web application (wrapped with Capacitor for a native mobile experience on iOS and Android) that manages company employee attendance, live field location tracking, dynamic role-based access control, payroll with loans and percentage shares, vehicle assignment and mileage/fuel tracking, employee document management, and a Lead & Customer Manager. It serves both company admins/managers (via the web dashboard) and field/office employees (via the mobile-wrapped web app).

## Core Value

Admins and employees have a single, reliable source of truth for daily attendance, live field presence, financial payouts (salary, loans, and percentage shares), fleet mileage/fuel costs, and customer/lead pipelines — with zero manual spreadsheet reconciliation and verifiable auditability.

## Requirements

### Validated

- ✓ **v1.0 Operations Platform (Phases 1–10)**: Auth & Dynamic RBAC, Employee Document Vault, Daily Attendance, `virat-crm` Live Location Pipeline, Capacitor 8 Mobile Shell, Lead & Customer CRM, Fleet/Mileage/Fuel Calculator, Loans & Percentage Shares Ledgers, Deterministic Payroll & PDF Payslips, and Cross-Module CSV/Excel/PDF Reports — shipped `v1.0` (2026-12-24).

### Current Milestone: v1.1 — Production Hardening, Mobile Builds & E2E Verification

**Goal:** Harden production security/auth, modularize large UI pages and Capacitor offline/release config, and add live DB/Redis integration + Playwright E2E coverage.

### Active

- [ ] **Production Hardening & Auth Restoration**: Re-enable login enforcement in production (`DEMO_OPEN_ACCESS="false"`), reject default secrets/local storage in production, add login rate limiting, move GPS staging to Redis-only pipelines, and paginate list queries
- [ ] **UI/UX Modularization & Capacitor Release Readiness**: Refactor monolithic pages into modular feature components, chunk offline GPS flushes, and enforce HTTPS release config for `cap sync`
- [ ] **Live Integration & Playwright E2E Suite**: Add live Neon Postgres / Upstash Redis integration tests, Playwright E2E suite, and `favicon.ico` polish

### Out of Scope

- Public multi-tenant SaaS billing/onboarding — this is a single-company internal operations platform for v1
- Hardware biometric/RFID terminal firmware integration — attendance uses web/mobile check-in, GPS, and admin marking
- Third-party accounting ERP sync (QuickBooks/Xero) — internal payroll, loans, and PDF/CSV/Excel exports cover v1

## Context

- **Platform & Mobile Strategy**: Web application wrapped with Capacitor (`@capacitor/core`, `@capacitor/android`, `@capacitor/ios`, `@capacitor-community/background-geolocation`) to deliver a native mobile feel on phones.
- **Reference Architecture (`virat-crm`)**: The user previously built live location tracking in `virat-crm` using Next.js, TypeScript, Drizzle ORM, Neon Postgres, Upstash Redis (for live telemetry & location staging), batch-sync APIs (`/api/location/stage`, `/api/location/batch-sync`, `/api/location/emergency-revoke`), and Leaflet (`react-leaflet`) for the Admin Live Field View. Tech stack recommendation will be finalized during project research.
- **Engineering Governance (`gravitas`)**: All implementation phases follow the `gravitas` skill invariants — ground before mutating, stay in declared scope, executable verification hierarchy (`VERDICT: PASS` / `FAIL`), and evidence-backed completion.

## Constraints

- **Mobile Compatibility**: Web UI must be responsive and Capacitor-compatible (no desktop-only assumptions; background geolocation and file uploads must work cleanly inside Capacitor WebView).
- **Engineering Reliability**: Every phase must define and pass executable verification gates (typecheck, lint, unit/integration tests, build) per Gravitas standards.
- **Data Integrity**: Financial calculations (salary, loan EMI deductions, percentage shares, fuel cost/km) and odometer/attendance logs must be auditable and deterministic.
- **UI Component Policy**: Use **shadcn/ui** and **Aceternity UI** components everywhere across the application; only create custom components when a needed component is unavailable in both libraries.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Web app + Capacitor native wrapper | Single codebase delivering desktop admin dashboard and native-feeling mobile app with background GPS | — Pending |
| `virat-crm`-style live location pipeline | Proven pattern: Capacitor background geolocation + Redis live telemetry/staging + batch sync to Postgres + Leaflet live map | — Pending |
| Granular dynamic RBAC | Admin needs to create/add custom roles with per-module permissions rather than fixed hardcoded roles | — Pending |
| Gravitas reliability governance | Enforces scoped planning, contract criteria, and executable verification across all phases | — Pending |
| shadcn/ui + Aceternity UI everywhere | Standardizes UI primitives & rich interactive components; custom components only as last-resort fallback | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-24 after starting Milestone v1.1*
