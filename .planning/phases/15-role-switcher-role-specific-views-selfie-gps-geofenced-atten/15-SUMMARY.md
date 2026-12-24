---
phase: 15-role-switcher-role-specific-views-selfie-gps-geofenced-atten
status: complete
completed: 2026-12-24
---

# Phase 15 Summary: Role Switcher, Role-Specific Views & Geofenced Selfie Attendance

- **Role Switcher & Role-Specific Views:**
  - Added `/api/auth/demo-role` (`GET`/`POST`) and `rami_demo_role_id` cookie/header support in `src/server/auth/context.ts`.
  - Added Role Switcher `<Select>` in `AppShell` (desktop header & mobile drawer) and role-specific Quick Actions on `/` (`Team Attendance`, `Live Field View`, `Payroll Runs`, `Reports` for Admin vs `Selfie Check-In`, `My Leads`, `My Documents`, `My Loans` for Field Employee).
- **Geofenced Selfie + GPS Attendance:**
  - Added `officeGeofences` table and `selfieDataUrl`, `geofenceId`, `geofenceDistanceMeters`, `withinGeofence` columns to `src/server/db/schema/attendance.ts` (pushed to Neon Postgres).
  - Implemented deterministic Haversine distance & geofence evaluation in `src/server/lib/geofence.ts` and `tests/unit/geofence.test.ts`.
  - Enforced mandatory GPS + selfie image + active office geofence radius in `attendance.checkIn` and added `listGeofences`, `upsertGeofence`, and `getEmployeeAttendance` in `src/server/api/routers/attendance.ts`.
  - Built `src/components/attendance/selfie-checkin-panel.tsx` (camera capture + photo fallback + live GPS geofence status) and `src/components/attendance/admin-geofence-and-employee.tsx` (Per-Employee attendance & selfie audit + Office Geofence configuration) wired into `/attendance` and `/admin/attendance`.
