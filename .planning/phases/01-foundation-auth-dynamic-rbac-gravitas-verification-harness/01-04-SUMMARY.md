---
phase: 01-foundation-auth-dynamic-rbac-gravitas-verification-harness
plan: 04
subsystem: admin-employees-audit
tags: [trpc, rbac, employees, audit-log, shadcn, vitest]
requires:
  - "01-03"
provides:
  - "tRPC employees router (list, create, update, assignRole, setStatus)"
  - "tRPC audit router (paginated & filterable audit log query)"
  - "/admin/employees UI with responsive Table/Card views, Add/Edit Dialog, and Suspend confirmation"
  - "/admin/audit-log UI with action/target/search filters, pagination, and JSON metadata inspector"
  - "Unit test suite for audit service, employee suspension revocation, and audit filtering"
affects:
  - src/server/api/root.ts
tech-stack:
  added: []
  patterns:
    - "Atomic tokenVersion increment + invalidateUserContext on employee suspension"
    - "Read-only audit log feed with Intl.DateTimeFormat and JSON metadata dialog"
key-files:
  created:
    - src/server/api/routers/employees.ts
    - src/server/api/routers/audit.ts
    - src/app/admin/employees/page.tsx
    - src/app/admin/audit-log/page.tsx
    - tests/unit/audit.test.ts
  modified:
    - src/server/api/root.ts
decisions:
  - "Used Intl.DateTimeFormat in /admin/audit-log instead of adding date-fns so no extra dependency was introduced in package.json."
metrics:
  duration: "~5m"
  completed: "2026-12-24"
---

# Phase 1 Plan 04: Employee Accounts, Audit Log & Final Verification Summary

Implemented the `employees` and `audit` tRPC routers, built the responsive `/admin/employees` and `/admin/audit-log` pages using `shadcn/ui`, added unit tests in `tests/unit/audit.test.ts`, and verified all four Phase 1 Gravitas gates pass with exit code 0.

## Key Changes

1. **Employees & Audit tRPC Routers (`src/server/api/routers/employees.ts`, `src/server/api/routers/audit.ts`, `src/server/api/root.ts`)**:
   - `employees.list`, `employees.create`, `employees.update`, `employees.assignRole`, and `employees.setStatus`, all gated by `permissionProcedure("admin_rbac", ...)`.
   - `employees.setStatus("SUSPENDED")` blocks self-suspension (`BAD_REQUEST`), atomically increments `users.tokenVersion`, calls `invalidateUserContext(userId)` to evict `cache:user_ctx:<userId>`, and records `ACCOUNT_SUSPENDED` via `recordAuditEvent`.
   - `audit.list` provides paginated, filterable (`action`, `actorId`, `targetType`, `search`, `from`, `to`) audit log queries joined with actor details.
   - Registered `employees` and `audit` alongside `roles` in `appRouter`.

2. **Admin UI Pages (`src/app/admin/employees/page.tsx`, `src/app/admin/audit-log/page.tsx`)**:
   - `/admin/employees`: Wrapped in `AppShell`, featuring search + role/status filters, desktop `Table` and mobile `Card` directory, Add/Edit `Dialog`, and Suspend confirmation `Dialog` (`Suspend "{employeeName}"?`) with `min-h-[44px]` touch targets and `01-UI-SPEC.md` empty states.
   - `/admin/audit-log`: Wrapped in `AppShell`, featuring search, action, and target-type filters, desktop `Table` and mobile `Card` feed, pagination, and a `Dialog` to inspect JSON `metadata` diffs.

3. **Unit Tests & Gravitas Verification (`tests/unit/audit.test.ts`)**:
   - Verified `recordAuditEvent` persistence and serialization of `ROLE_CREATED`, `ROLE_UPDATED`, `ROLE_ASSIGNED`, `ACCOUNT_SUSPENDED`, and `LOGIN_FAILED`.
   - Verified `employees.setStatus("SUSPENDED")` increments `tokenVersion`, calls `invalidateUserContext`, logs `ACCOUNT_SUSPENDED`, and rejects self-suspension.
   - Verified `audit.list` filtering and pagination.

## Verification Results

All 4 Gravitas validators from `.gravitas/sessions/phase-1/contract.json` exited with code 0:

- `npx tsc --noEmit`: exit code 0
- `npm run lint`: exit code 0 (`✔ No ESLint warnings or errors`)
- `npx vitest run`: exit code 0 (`4 passed (4)` test files, `29 passed (29)` tests)
- `npm run build`: exit code 0 (all 11 routes compiled and generated cleanly)
