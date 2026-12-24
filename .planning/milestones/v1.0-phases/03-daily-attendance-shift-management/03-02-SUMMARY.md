---
phase: 03-daily-attendance-shift-management
plan: 02
subsystem: attendance-ui
tags: [nextjs, shadcn, trpc, geolocation, attendance, shifts]
requires:
  - "03-01"
provides:
  - "AppShell navigation entries for /attendance and /admin/attendance"
  - "Employee /attendance GPS check-in/out hero card and monthly history"
  - "Admin /admin/attendance daily board, audited manual overrides, pay-period summary, and shift configuration"
affects:
  - src/components/layout/app-shell.tsx
  - src/app/attendance/page.tsx
  - src/app/admin/attendance/page.tsx
  - src/components/ui/tabs.tsx
  - src/components/ui/textarea.tsx
tech-stack:
  added:
    - "@radix-ui/react-tabs (via shadcn tabs)"
    - "shadcn textarea"
  patterns:
    - "6-second timeout promise wrapper around navigator.geolocation.getCurrentPosition with graceful null fallback"
    - "Scope-gated AppShell navigation items (requiredScope: 'all')"
    - "Mandatory client + server auditReason (>= 5 chars) on manual attendance overrides"
key-files:
  created:
    - src/app/attendance/page.tsx
    - src/app/admin/attendance/page.tsx
    - src/components/ui/tabs.tsx
    - src/components/ui/textarea.tsx
  modified:
    - src/components/layout/app-shell.tsx
decisions:
  - "Added shadcn tabs and textarea primitives to support the 3-tab admin attendance console and audited override reason input."
  - "Populated the admin employee selector from trpc.employees.list when admin_rbac.canView is true, merged with team/summary rows so all-scope attendance managers without admin_rbac access still see active team employees."
metrics:
  completed: "2026-12-24"
  tasks: 2
  verification: "tsc --noEmit, npm run lint, vitest run (41/41), next build (14/14 routes)"
---

# Phase 03 Plan 02: Attendance & Team Attendance UI Summary

## What Was Built

1. **Navigation Integration (`src/components/layout/app-shell.tsx`)**
   - Extended `NavItem` with `requiredScope?: "all"` and updated `visibleNavItems` filtering to check both `canView` and `requiredScope`.
   - Added `Attendance` (`/attendance`, `Clock` icon) for users with `attendance.canView`.
   - Added `Team Attendance` (`/admin/attendance`, `CalendarCheck` icon) for users with `attendance.canView && attendance.scope === "all"`.

2. **Employee Daily Attendance (`src/app/attendance/page.tsx`)**
   - Gated on `session.permissions.attendance?.canView` with a permission-denied card fallback.
   - Built the **Today's Attendance** hero card with shift badge, live status badge, `Check In Now` / `Check Out Now` CTAs (`min-h-[44px]`), 6-second GPS capture (`capturePosition()`) with graceful `null` fallback and non-blocking toast, and check-in/out coordinate & worked-duration summary.
   - Built the **Monthly Attendance History** section with `YYYY-MM` month navigation, 6-card summary strip (`Worked Days`, `Late`, `Half Day`, `Leave`, `Absent`, `Total Hours`), and responsive desktop `Table` + mobile `Card` list.

3. **Admin Team Attendance Console (`src/app/admin/attendance/page.tsx`)**
   - Gated on `attendance.canView && attendance.scope === "all"`.
   - Implemented 3 `shadcn` `Tabs`:
     - **Daily Board:** Date picker, status filter, search input, responsive table/cards, and `Mark / Override` dialog with conditional `Leave Type` selector and mandatory `auditReason` (>= 5 chars).
     - **Pay-Period Summary:** Date range (`startDate`, `endDate`) and optional employee filter displaying deterministic `workedDays`, `lateCount`, `halfDayCount`, `absentCount`, `paidLeaveDays`, `unpaidLeaveDays`, and `totalMinutesWorked`.
     - **Shifts:** Shift table and Create/Edit Shift dialog (`name`, `startTime`, `endTime`, `graceMinutes`, `isDefault` switch).

## Verification Results

- `npx tsc --noEmit`: exit code 0
- `npm run lint`: exit code 0 (`✔ No ESLint warnings or errors`)
- `npx vitest run`: exit code 0 (6 test files passed, 41 tests passed)
- `npm run build`: exit code 0 (`14/14` static pages generated, `/attendance` 5.14 kB, `/admin/attendance` 11.5 kB)
