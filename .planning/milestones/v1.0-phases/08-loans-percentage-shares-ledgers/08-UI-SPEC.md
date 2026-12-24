---
phase: 8
slug: loans-percentage-shares-ledgers
status: approved
shadcn_initialized: true
preset: default
created: 2026-12-24
---

# Phase 8 — UI Design Contract: Loans & Percentage Shares Ledgers

> Visual and interaction contract for Phase 8 (`LOAN-01`, `LOAN-03`, `LOAN-04`, `SHAR-01`, `SHAR-02`).
> Inherits all design tokens, typography, color, spacing, and touch-target policies (`min-h-[44px]`) from Phase 1.

---

## Navigation (`src/components/layout/app-shell.tsx`)
- Add `Loans` (`/loans`, icon `Landmark` from `lucide-react`, `requiredModule: "loans"`).
- Add `Shares` (`/shares`, icon `Percent` from `lucide-react`, `requiredModule: "shares"`).

## Screen 1: Employee Loans & Advances (`/loans`) — `LOAN-01`, `LOAN-03`, `LOAN-04`
- **KPI Summary Strip:** Active Loans Count, Total Principal Issued, Total Repaid, Outstanding Balance.
- **Loans Table / Mobile Cards:** Employee, Loan Type (`LOAN`, `ADVANCE`), Principal, Scheduled EMI, Start Period (`YYYY-MM`), Remaining Balance, Status (`ACTIVE`, `PAUSED`, `PAID_OFF`, `CANCELLED`), and `View Ledger` button (`min-h-[44px]`).
- **Admin Actions (`scope === "all"`):**
  - `Issue Loan / Advance` dialog (`loans.createLoan`) with Employee, Type, Principal, Scheduled EMI, Start Period (`YYYY-MM`), and Notes.
  - Inside **Loan Detail Sheet**:
    - `Pause / Resume` or `Adjust EMI` form (`loans.adjustLoanSchedule`) with mandatory reason.
    - `Record Manual Repayment` form (`loans.recordManualRepayment`) clamped to remaining balance with mandatory reason.
    - Chronological **Transaction Ledger** (`DISBURSEMENT`, `MANUAL_REPAYMENT`, `PAYROLL_EMI`, `ADJUSTMENT`) showing running balance after each entry.

## Screen 2: Percentage Shares & Commissions (`/shares`) — `SHAR-01`, `SHAR-02`
- **KPI Summary Strip:** Active Share Rules, Total Accrued, Approved for Payout, Paid Out.
- **2 Tabs (`shadcn` `Tabs`, `min-h-[44px]` triggers):**
  1. **Share Ledger (`SHAR-02`):** Immutable `share_ledger` entries showing Employee, Source Deal / Description, Basis Amount, Share Rate (`bps` formatted as `%`), Accrued Amount (integer minor units), Status (`ACCRUED`, `APPROVED`, `PAID`, `VOID`), and `Approve` / `Manual Accrual` actions (`scope === "all"`).
  2. **Share Rules (`SHAR-01`):** Configurable `share_rules` per employee (or company-wide default) with Rule Type (`DEAL_COMMISSION`, `PROFIT_POOL`), Basis Points (`100 bps = 1.00%`), Effective From, and Active toggle. Includes `New Share Rule` dialog (`scope === "all"`).
