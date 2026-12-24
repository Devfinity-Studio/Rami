# Phase 20: Comprehensive Demo Seed Data & Permanent Nandesari (Vadodara) Live Map Pins

## Scope & Requirements (Gravitas-Gated)
- **DEMO-01 (Complete Org & Workforce Demo Seed):**
  - Idempotent seed (`npm run db:seed` / `src/server/db/seed.ts`) populating Super Admin, 2 Supervisors, and Field Employees linked to those Supervisors (`supervisorId`), with full profile fields (`firstName`, `lastName`, `phone`, `address`, `bloodGroup`, `workLocationType`), linked PDF `employeeDocuments` records, historical + today's `attendanceRecords` (including supervisor photo check-in), and `officeGeofences`.
- **DEMO-02 (Two Permanent Pins near Nandesari, Vadodara, Gujarat on Live Field View):**
  - Render **2 permanent pins** near **Nandesari, Vadodara, Gujarat** (`22.4125, 73.0942` — *Nandesari GIDC Plant A* and `22.4085, 73.0890` — *Nandesari Industrial Gate 2*) on `/admin/live-map` (and backed by `officeGeofences` / permanent site pin data), plus seeded live field employee GPS telemetry near Nandesari (`locationEvents` + Redis live keys).
- **DEMO-03 (Full Financial, Accounting, Fleet & CRM Demo Data + Gravitas Gates):**
  - **CRM:** Leads across all stages (`NEW`..`LOST`) assigned to employees + Customers with GST/PAN/company info.
  - **Fleet:** Vehicles assigned to employees with trip odometer & fuel cost logs.
  - **Loans, Shares & Payroll:** Active & repaid loans, percentage share allocations, and payroll runs with loan EMI auto-deductions.
  - **Accounting & Bills:** Customer `RECEIVABLE` and Vendor `PAYABLE` bills covering `PAID` (full paid), `PARTIAL` (half paid), `OPEN`, and `OVERDUE` (>30 days) states, `billPayments`, and `materialTransactions` (`BOUGHT` & `SOLD`).
  - Pass `npm run db:seed`, `npx tsc --noEmit`, `npm run lint`, `npx vitest run`, and `npm run build`.
