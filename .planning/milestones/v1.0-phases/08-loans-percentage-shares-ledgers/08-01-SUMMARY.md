---
phase: 08-loans-percentage-shares-ledgers
plan: 01
status: complete
completed: 2026-12-24
---

# Phase 8 Plan 01 Summary: Loans & Percentage Shares Backend

## What Was Built
- `src/server/db/schema/finance.ts` & `src/server/db/schema.ts`: Added `employeeLoans`, `loanLedgerEntries`, `shareRules`, and `shareLedger` with integer minor-unit currency columns and `(dealId, employeeId)` idempotency; pushed to Neon Postgres.
- `src/server/lib/finance-calc.ts`: Implemented deterministic `calculateShareAmountMinor`, `clampRepaymentMinor`, and `calculateEmiDeductionMinor`.
- `src/server/api/routers/loans.ts`, `src/server/api/routers/shares.ts`, `src/server/api/routers/crm.ts`, `src/server/api/root.ts`: Implemented `loansRouter`, `sharesRouter`, and automatic Won-deal `share_ledger` accrual in `crm.markDealWon`.
- `tests/unit/finance.test.ts`: Added unit tests for basis-point share math, repayment/EMI clamping, RBAC scoping, and Won-deal accrual.
