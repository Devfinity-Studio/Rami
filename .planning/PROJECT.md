# Rami — Workforce, Fleet & CRM Operations Platform

## What This Is

Rami is a unified internal operations web application (wrapped with Capacitor for a native mobile experience on iOS and Android) that manages company employee attendance, live field location tracking, dynamic role-based access control, payroll with loans and percentage shares, vehicle assignment and mileage/fuel tracking, employee document management, and a Lead & Customer Manager. It serves both company admins/managers (via the web dashboard) and field/office employees (via the mobile-wrapped web app).

## Core Value

Admins and employees have a single, reliable source of truth for daily attendance, live field presence, financial payouts (salary, loans, and percentage shares), fleet mileage/fuel costs, and customer/lead pipelines — with zero manual spreadsheet reconciliation and verifiable auditability.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] **Authentication & Dynamic RBAC**: Admin and employee accounts with admin-managed custom roles and granular per-module permissions (view, create, edit, delete, export), plus permission-gated UI/routes
- [ ] **Attendance & Live Location Tracking**: Daily employee check-in/check-out (with timestamps and GPS), admin manual attendance/shift/leave marking, and `virat-crm`-style live location tracking (Capacitor background geolocation + browser fallback, Redis live telemetry + staging/batch-sync to Postgres, emergency revoke, and admin Live Field View map)
- [ ] **Payroll, Loans & Percentage Shares**: Monthly salary calculation with automatic loan/advance EMI deductions, loan ledger tracking, percentage shares (on closed leads/deals/revenue and/or company/branch profit pool), and detailed payslip generation
- [ ] **Vehicle Assignment, Mileage & Fuel Calculator**: Vehicle registry, employee-to-vehicle assignment logs, trip/daily starting and ending odometer mileage tracking, and automated fuel calculator (cost/km, km/liter efficiency, total fuel spend per vehicle/trip)
- [ ] **Employee Document Vault**: Centralized employee document storage (IDs, contracts, licenses, etc.) with upload/preview/download and expiry tracking/alerts
- [ ] **Lead & Customer Manager**: Lead pipeline (capture, assignment, status stages, follow-ups, conversion to customer) and Customer directory (profiles, history, linked documents, visit/deal links)
- [ ] **Reports & Exports**: Filterable reports (by date range, employee, department/role) for Attendance, Salary/Payslips, Loans Ledger, Percentage Shares, and Vehicle Mileage & Fuel — exportable to PDF and CSV/Excel
- [ ] **Capacitor Mobile Wrapper**: Native iOS/Android Capacitor shell wrapping the web app with native feel, background geolocation permissions, and offline-resilient location staging
- [ ] **Gravitas Engineering Reliability**: Contract-driven verification (`contract.json`), executable test/typecheck/build validators, scoped changes, and evidence-backed completion gates across all phases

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
*Last updated: 2026-12-24 after initialization*
