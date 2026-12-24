# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-24)

**Core value:** Admins and employees have a single, reliable source of truth for daily attendance, live field presence, financial payouts (salary, loans, and percentage shares), fleet mileage/fuel costs, and customer/lead pipelines — with zero manual spreadsheet reconciliation and verifiable auditability.
**Current focus:** Phase 5 — Capacitor Mobile Shell, Background GPS & Offline Resilience

## Current Position

Phase: 5 of 10 (Capacitor Mobile Shell, Background GPS & Offline Resilience)
Plan: 0 of TBD in current phase
Status: Ready to plan
Last activity: 2026-12-24 — Verified and completed Phase 4 (Live Location Tracking Pipeline (`virat-crm` Pattern))

Progress: [████░░░░░░] 40%

## Performance Metrics

**Velocity:**
- Total plans completed: 0
- Average duration: - min
- Total execution time: 0.0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| - | - | - | - |

**Recent Trend:**
- Last 5 plans: -
- Trend: -

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- Web app + Capacitor 8 (`server.url` + `errorPath`) over static export to preserve Next.js 15 App Router SSR, tRPC, and `/api/location/*` handlers.
- `virat-crm`-style two-tier location pipeline (Upstash Redis live presence/staging + atomic 4h/punch-out batch-sync to Neon Postgres).
- Integer minor-unit financial math and immutable `payslips` / `share_ledger` snapshots.

### Pending Todos

None yet.

### Blockers/Concerns

None yet.

## Deferred Items

| Category | Item | Status | Deferred At |
|----------|------|--------|-------------|
| *(none)* | | | |

## Session Continuity

Last session: 2026-12-24 13:23
Stopped at: Phase 4 verified and complete; ready to plan Phase 5
Resume file: None
