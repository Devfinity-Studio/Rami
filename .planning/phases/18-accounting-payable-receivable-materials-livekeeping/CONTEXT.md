# Phase 18: Accounting Upgrade — Payable & Receivable Bills, Materials Bought/Sold & Livekeeping Sync

## Scope & Requirements (Gravitas-Gated)
- **ACCT-01 (Payable & Receivable Bills):** Extend the bills schema and accounting flows to support both `RECEIVABLE` (customer bills) and `PAYABLE` (vendor/supplier bills) with direction-aware balances, payment logging (payments received & payments made), and overdue tracking.
- **ACCT-02 (Materials Bought & Materials Sold):** Add a Materials Bought & Materials Sold ledger (item/material name, SKU/HSN, unit, quantity, unit price, tax/GST, total minor units, party/bill link, transaction date) with summary totals (total bought, total sold, net material margin).
- **ACCT-03 (Livekeeping Sync for Customer & Payable Bills):** Upgrade the Livekeeping sync endpoint (`/api/bills/sync` / `bills` router) to ingest and reconcile both customer (`RECEIVABLE`) and vendor (`PAYABLE`) bills from Livekeeping payloads, including line items / materials when provided.
- **ACCT-04 (Gravitas Verification Gates):** Deterministic unit tests for payable/receivable math, materials bought/sold aggregations, and Livekeeping sync reconciliation, plus `npx tsc --noEmit`, `npm run lint`, `npx vitest run`, and `npm run build` passing with 0 errors.
