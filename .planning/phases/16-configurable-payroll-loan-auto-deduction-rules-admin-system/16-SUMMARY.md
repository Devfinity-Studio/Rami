---
phase: 16-configurable-payroll-loan-auto-deduction-rules-admin-system
status: complete
completed: 2026-12-24
---

# Phase 16 Summary: Configurable Payroll Loan Auto-Deduction & Admin Settings

- **Schema (`src/server/db/schema/payroll.ts`):** Added `systemSettings` table with company/currency defaults, `autoDeductLoansInPayroll`, `loanDeductionMode` (`SCHEDULED_EMI`, `FIXED_AMOUNT`, `PERCENT_OF_NET`), `defaultLoanDeductionFixedMinor`, `defaultLoanDeductionPercentBps`, `maxLoanDeductionPercentBps`, and attendance/geofence defaults (pushed to Neon Postgres).
- **Payroll Engine (`src/server/lib/payroll-calc.ts`, `src/server/api/routers/payroll.ts`):** Integrated `PayrollLoanPolicy` into `computeEmployeePayroll` and `buildPayrollPreviewData` so monthly payroll runs automatically deduct loans according to admin settings.
- **Settings API & UI (`src/server/api/routers/settings.ts`, `src/app/admin/settings/page.tsx`, `src/components/layout/app-shell.tsx`, `src/app/payroll/page.tsx`):** Added `settingsRouter`, wired `Settings` (`/admin/settings`) into `AppShell` (`admin_rbac` `all` scope), and surfaced the active policy banner on `/payroll`.
- **Tests (`tests/unit/payroll.test.ts`):** Added unit tests covering `FIXED_AMOUNT`, `PERCENT_OF_NET`, cap enforcement, and disabled auto-deduction.
