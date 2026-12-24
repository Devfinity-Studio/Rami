---
phase: 17-bills-live-sync-payments-received-log-overdue-payment-alerts
status: complete
completed: 2026-12-24
---

# Phase 17 Summary: Bills Live Sync, Payments Log & Overdue Alerts

- **Schema (`src/server/db/schema/bills.ts`, `src/server/db/schema/payroll.ts`):** Added `bills` (with `externalBillId` for idempotent live sync), `billPayments`, and `systemSettings.defaultBillOverdueDays` (default `30`); pushed to Neon Postgres.
- **Overdue Calculator (`src/server/lib/bills-calc.ts`) & Tests (`tests/unit/bills.test.ts`):** Deterministic `computeBillOverdueState` evaluating remaining balance, `daysSinceIssued`, and `daysOverdue` against per-bill or system default (`30`-day) limits.
- **API (`src/server/api/routers/bills.ts`, `src/app/api/bills/sync/route.ts`):** Implemented live bill sync (`syncLiveBillsBatch`), `listBills`, `getOverdueAlerts`, `createBill`, `recordPayment` (atomic transaction updating `paidAmountMinor` & status), and `listPayments`.
- **UI (`src/app/bills/page.tsx`, `src/app/page.tsx`, `src/app/admin/settings/page.tsx`, `src/components/layout/app-shell.tsx`):** Added **Bills & Payments** (`/bills`), **Overdue Payment Alerts** banner on `/` and `/bills`, and configurable `defaultBillOverdueDays` in `/admin/settings`.
