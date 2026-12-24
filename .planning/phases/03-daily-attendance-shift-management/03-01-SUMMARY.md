---
phase: 03-daily-attendance-shift-management
plan: 01
subsystem: attendance-backend
tags: [drizzle, trpc, rbac, attendance, shifts, vitest]
provides:
  - "attendance_status and leave_type Postgres enums, shifts table, and attendance_records table"
  - "Seeded default Standard Day Shift (09:00-18:00, 15 min grace)"
  - "Pure deterministic helpers in src/server/lib/attendance-summary.ts"
  - "RBAC-enforced attendance tRPC router (9 procedures) with audit logging"
  - "Unit tests in tests/unit/attendance.test.ts"
affects: [03-02, 09-payroll]
tech-stack:
  added: []
  patterns:
    - "Server-authoritative check-in/out timestamps and workDate derivation"
    - "Unique (userId, workDate) index with conflict handling on double check-in"
    - "Scope-gated admin overrides with mandatory auditReason and audit_logs entry"
key-files:
  created:
    - src/server/db/schema/attendance.ts
    - src/server/lib/attendance-summary.ts
    - src/server/api/routers/attendance.ts
    - tests/unit/attendance.test.ts
  modified:
    - src/server/db/schema.ts
    - src/server/db/seed.ts
    - src/server/services/audit.ts
    - src/server/api/root.ts
decisions:
  - "Used UTC YYYY-MM-DD workDate and UTC shift comparison in attendance-summary.ts for deterministic cross-environment evaluation."
  - "checkIn and checkOut require permissionProcedure('attendance', 'create') so field employees can complete full daily punches."
metrics:
  completed: "2026-12-24"
---

# Phase 03 Plan 01: Attendance Schema, Summary Calculator, and tRPC Router Summary

## What Was Built

1. **Database Schema & Seed (`src/server/db/schema/attendance.ts`, `src/server/db/schema.ts`, `src/server/db/seed.ts`)**
   - Added `attendanceStatusEnum` (`PRESENT`, `LATE`, `HALF_DAY`, `ABSENT`, `LEAVE`) and `leaveTypeEnum` (`PAID_LEAVE`, `UNPAID_LEAVE`, `SICK_LEAVE`).
   - Added `shifts` table (`name`, `startTime`, `endTime`, `graceMinutes`, `isDefault`) and `attendanceRecords` table with a unique index on `(userId, workDate)` plus `workDate` and `status` indexes.
   - Updated `src/server/db/seed.ts` to seed the default `Standard Day Shift` (`09:00`–`18:00`, `15` min grace).
   - Pushed schema to Neon Postgres via `npx drizzle-kit push --force` and ran `npm run db:seed`.

2. **Deterministic Attendance Helpers (`src/server/lib/attendance-summary.ts`)**
   - Implemented `formatWorkDate`, `parseShiftMinutes`, `evaluateCheckInStatus`, `computeWorkedMinutes`, and `summarizePayPeriodAttendance`.

3. **tRPC Router & Audit Logging (`src/server/api/routers/attendance.ts`, `src/server/api/root.ts`, `src/server/services/audit.ts`)**
   - Extended `AuditAction` with `ATTENDANCE_OVERRIDDEN` and `SHIFT_UPSERTED`.
   - Implemented `attendanceRouter` with `getMyToday`, `checkIn`, `checkOut`, `listMyHistory`, `listTeam`, `adminOverride`, `listShifts`, `upsertShift`, and `getPayPeriodSummary`, registered as `appRouter.attendance`.
   - Enforced server-authoritative `new Date()` timestamps for `checkIn`/`checkOut`, `ctx.scope === "all"` checks on `listTeam`, `adminOverride`, and `upsertShift`, `own`-scope filtering on `getPayPeriodSummary`, and mandatory `auditReason` (min 5 chars) with transactional audit logging.

4. **Unit Tests (`tests/unit/attendance.test.ts`)**
   - Added 5 unit tests covering UTC workDate formatting, shift time parsing, grace-minute late evaluation, worked minutes edge cases, and pay-period summary aggregation.

## Verification

- `npx drizzle-kit push --force` — exit code 0 (`[✓] Changes applied`)
- `npm run db:seed` — exit code 0 (`Seeded default shift: Standard Day Shift (09:00-18:00).`)
- `npx tsc --noEmit` — exit code 0
- `npm run lint` — exit code 0 (`✔ No ESLint warnings or errors`)
- `npx vitest run` — exit code 0 (6 test files, 41 tests passed)
