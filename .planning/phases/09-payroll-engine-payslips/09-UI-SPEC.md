---
phase: 9
slug: payroll-engine-payslips
status: approved
shadcn_initialized: true
preset: default
created: 2026-12-24
---

# Phase 9 — UI Design Contract: Payroll Engine & Payslips

- Add `Payroll` (`/payroll`, icon `ReceiptText`, `requiredModule: "payroll"`) to `AppShell`.
- `/payroll` includes KPI strip + 3 tabs (`min-h-[44px]` triggers):
  1. **My Payslips / Payslips (`PAY-03`, `PAY-04`):** View finalized immutable `payslips` snapshots (`base + shares - standardDeduction - loanEmi = netPay`) and download itemized PDF payslip (`jspdf` + `jspdf-autotable` + `saveAndShareFile` for Capacitor).
  2. **Payroll Runs (`PAY-02`, `PAY-03`, `LOAN-02`, `SHAR-03`):** Admin (`scope === "all"`) selects period (`YYYY-MM`), previews deterministic payroll calculation, and clicks `Finalize & Lock Payroll Run`.
  3. **Salary Structures (`PAY-01`):** Admin configures per-employee `MONTHLY` or `DAILY` base rate and standard deductions in integer minor units.
