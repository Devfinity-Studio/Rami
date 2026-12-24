# Feature Research

**Domain:** Internal Workforce, Fleet & CRM Operations Platform (Web + Capacitor Mobile)
**Researched:** 2026-12-24
**Confidence:** HIGH (grounded in `PROJECT.md` requirements, `virat-crm` reference architecture, and internal operations domain patterns)

---

## Feature Landscape

### Table Stakes (Must Have for v1)

Features users and admins assume exist in an internal operations platform. Missing any of these makes a module feel incomplete or forces fallback to spreadsheets.

| Module | Feature | Why Expected | Complexity | Notes |
|--------|---------|--------------|------------|-------|
| **Auth & Dynamic RBAC** | Email/password login + persistent session (Web & Capacitor WebView) | Basic access control for admins and field employees | LOW | Must support secure token/cookie handling inside Capacitor WebView (`iOS`/`Android`) |
| **Auth & Dynamic RBAC** | Admin-managed custom roles & granular per-module permissions (`view`, `create`, `edit`, `delete`, `export`) | Admins need flexible roles (e.g., Field Rep, Fleet Manager, Accountant, HR) without code deploys | MEDIUM | Permission matrix stored in DB; enforces both server-side API authorization and client-side route/UI gating |
| **Auth & Dynamic RBAC** | Employee directory & account lifecycle (create, assign role, deactivate/suspend) | Every other module (attendance, payroll, vehicles, leads) references an employee record | LOW | Deactivating an employee must immediately revoke active sessions and live location tokens |
| **Attendance & Live Location** | Daily check-in / check-out with timestamp & GPS coordinate capture | Core proof of shift start/end for field and office staff | LOW | Works via browser Geolocation API fallback and native Capacitor geolocation |
| **Attendance & Live Location** | Admin manual attendance, shift & leave marking (Present, Absent, Half-Day, Leave) with audit reason | Exceptions happen (dead phone, forgotten punch, approved leave) and payroll depends on accurate days | LOW | Must record who edited the record and when for auditability |
| **Attendance & Live Location** | Background GPS tracking during active shift (`@capacitor-community/background-geolocation`) | Field employees lock their phones or switch apps while driving/visiting customers | HIGH | Uses `virat-crm` pattern: Redis live telemetry + staging (`/api/location/stage`) + batch sync to Postgres (`/api/location/batch-sync`) |
| **Attendance & Live Location** | Admin Live Field View map (Leaflet / `react-leaflet`) | Managers need to see active field staff locations and last-seen timestamps on one map | MEDIUM | Polls or reads Redis live telemetry; shows active vs. stale/offline status |
| **Attendance & Live Location** | Emergency location tracking revoke (`/api/location/emergency-revoke`) | Privacy/compliance and immediate kill-switch when an employee is offboarded or device is lost | LOW | Invalidates tracking session and stops background telemetry ingestion |
| **Payroll, Loans & Shares** | Monthly salary calculation (base salary, attendance/leave deductions, overtime/adjustments) | Core HR/finance expectation; eliminates manual monthly spreadsheet math | MEDIUM | Deterministic calculation engine with locked/finalized pay period status |
| **Payroll, Loans & Shares** | Employee loan & advance ledger with automatic monthly EMI deduction | Companies frequently give salary advances/loans and need automatic payroll recovery | MEDIUM | Tracks principal, installment amount, remaining balance, and per-payslip deduction link |
| **Payroll, Loans & Shares** | Percentage shares calculation (deal/revenue commission and/or profit pool share) | Field/sales/ops staff earn variable percentage shares tied to closed leads or company/branch pools | MEDIUM | Must support configurable percentage rules per employee/role and tie directly into monthly payout |
| **Payroll, Loans & Shares** | Itemized payslip generation (earnings, loan EMI, shares, net pay) | Employees and finance need a verifiable breakdown of every payout | LOW | Viewable in-app (mobile & web) and exportable as PDF |
| **Vehicle & Fuel** | Vehicle registry (plate, make/model, fuel type, status) & employee assignment log | Must know which employee had which vehicle on any given date for accountability and fuel cost attribution | LOW | Tracks assignment start/end timestamps and prevents conflicting active assignments |
| **Vehicle & Fuel** | Starting & ending odometer mileage logging (per trip or daily shift) | Core input for distance traveled and detecting personal/unlogged vehicle use | LOW | Validates `end_odometer >= start_odometer` and flags anomalous gaps from previous end reading |
| **Vehicle & Fuel** | Fuel fill-up logging & automated fuel calculator (cost/km, km/liter efficiency, total spend) | Fleet managers need immediate visibility into fuel spend and efficiency per vehicle/trip | MEDIUM | Deterministic formulas: `distance = end - start`, `km/L = distance / liters`, `cost/km = total_fuel_cost / distance` |
| **Employee Documents** | Centralized document vault per employee (upload, categorize, preview, download) | HR needs instant access to IDs, driver's licenses, contracts, and vehicle papers | MEDIUM | Supports PDF and image uploads from both desktop browser and mobile camera/file picker |
| **Employee Documents** | Document expiry tracking & dashboard alerts | Expired driver's licenses or IDs create legal/operational risk for field & fleet staff | LOW | Flags documents expiring within configurable thresholds (e.g., 30/15/7 days) or already expired |
| **Lead & Customer Manager** | Lead capture & pipeline stages (e.g., New, Contacted, Qualified, Proposal, Won, Lost) | Sales/field reps need a structured funnel to track prospects | LOW | Supports assigning leads to employees and filtering by stage/owner |
| **Lead & Customer Manager** | Follow-up reminders & activity/visit notes | Prevents leads from going cold and logs field visit outcomes | LOW | Timestamped timeline of calls, visits, and status changes |
| **Lead & Customer Manager** | One-click Lead-to-Customer conversion & Customer directory | Preserves lead history when a prospect becomes a paying customer | LOW | Customer profile links to deals/revenue (feeding Percentage Shares) and uploaded documents |
| **Reports & Exports** | Filterable operational & financial reports (date range, employee, role/department) | Management needs cross-cutting views for Attendance, Payroll, Loans, Shares, and Fleet/Fuel | MEDIUM | Server-side filtering and aggregation so large datasets don't stall mobile/web clients |
| **Reports & Exports** | PDF, CSV, and Excel (`.xlsx`) export for all core reports & payslips | Accountants, management, and compliance require portable, printable, and spreadsheet-ready files | MEDIUM | Consistent formatting across PDF (printable) and CSV/XLSX (raw tabular data) |

---

### Differentiators (High-Value Additions)

Features that elevate Rami above a generic HR/CRM tool by connecting its modules into a single auditable system.

| Module | Feature | Value Proposition | Complexity | Notes |
|--------|---------|-------------------|------------|-------|
| **Attendance & Live Location** | Offline-resilient location staging & auto-flush in Capacitor | Field staff frequently lose cellular signal in rural/underground areas; no lost route history | MEDIUM | Local queue in WebView/Capacitor storage flushes to `/api/location/stage` when connectivity returns |
| **Attendance & Live Location** | Shift-coupled location consent & route playback | Respects employee privacy (tracks only when checked in) while giving admins verifiable daily route history | MEDIUM | Automatically starts/stops tracking on check-in/check-out; renders polyline from Postgres batch-synced points |
| **Payroll, Loans & Shares** | Closed-Deal → Percentage Share auto-accrual | Eliminates manual commission reconciliation between CRM and Payroll | MEDIUM | When a Lead converts/closes with a deal value, eligible employee share accrues into the pending payroll cycle |
| **Payroll, Loans & Shares** | Loan EMI pause/override with audit trail | Real-world flexibility when an employee has an emergency month without breaking the loan ledger | LOW | Allows skipping or adjusting one month's EMI while automatically extending remaining schedule |
| **Vehicle & Fuel** | Odometer & receipt photo attachment + fuel efficiency anomaly flags | Deters fuel theft/padding and spots maintenance issues early (sudden km/L drop) | LOW | Reuses document/file upload pipeline; flags efficiency drops >20% vs. vehicle rolling average |
| **Lead & Customer Manager** | GPS-verified customer check-in / field visit logging | Proves a field rep actually visited a customer site and links CRM activity to Live Location | LOW | Captures current coordinates on "Log Visit" and optionally shows customer pins on the Field View map |
| **Auth & Dynamic RBAC** | Permission-scoped data visibility (Own vs. Team vs. All) | Prevents employees from seeing peers' salaries, loans, or leads while letting managers see their scope | MEDIUM | Extends CRUD+Export permissions with scope (`own` / `all`) on sensitive modules |
| **Reports & Exports** | Cross-module "True Cost per Employee / Vehicle" summary | Combines Salary + Shares + Fuel Spend in one executive view | LOW | Pure aggregation query once Payroll and Fleet modules are in place |

---

### Anti-Features (Deliberately NOT Built in v1)

Features that sound appealing on paper but introduce disproportionate complexity, maintenance burden, or scope creep for a v1 internal platform.

| Feature | Why Requested | Why Problematic | Alternative in v1 |
|---------|---------------|-----------------|-------------------|
| **Multi-tenant SaaS billing, org switching & public signup** | "Maybe we'll sell this later" | Forces tenant isolation across every query, Stripe billing, onboarding flows, and slows every module | Build cleanly for a single company (`PROJECT.md` Out of Scope); add tenant IDs only if/when productized |
| **Hardware biometric / RFID terminal firmware sync** | "We might buy wall-mounted fingerprint scanners" | Proprietary vendor SDKs, local network bridges, and hardware support headaches | Web + Capacitor GPS check-in/check-out + Admin manual attendance marking |
| **Two-way ERP / Accounting sync (QuickBooks, Xero, Tally)** | "Accountant wants auto-journal entries" | Fragile OAuth, chart-of-accounts mapping edge cases, and reconciliation bugs | Clean, deterministic PDF/CSV/Excel exports for Payroll, Loans, Shares, and Fuel |
| **24/7 off-shift background GPS tracking** | "Always know where company phones are" | Battery drain, OS background-kill penalties (iOS/Android), and severe employee privacy/trust issues | Track strictly between check-in and check-out, with explicit shift indicator and emergency revoke |
| **Arbitrary user-defined payroll/commission scripting engine** | "What if we invent a complex formula later?" | Building a custom formula parser/sandbox is error-prone and hard to audit | Support structured, deterministic rules (base + attendance + loan EMI + % share of deal/pool) |
| **Automated AI/OCR parsing of uploaded documents & fuel receipts** | "Auto-read expiry dates and liters from photos" | High failure rate on blurry mobile photos, extra AI API cost/latency, still requires manual verification | Fast mobile upload with simple manual expiry date / amount entry and photo preview |
| **Full CRM marketing automation (bulk email, VoIP dialer, WhatsApp bot)** | "HubSpot has it" | Turns an internal ops platform into a deliverability/telephony compliance project | Focused Lead pipeline, follow-up reminders, visit notes, and Customer directory |
| **Real-time WebSocket push on every CRUD table** | "Everything should update live without refresh" | Unnecessary socket infrastructure overhead for payroll, documents, and reports | Use Redis + polling/SSE only where it matters (Live Field View); standard request/response elsewhere |

---

## Feature Dependencies

```
[Auth & Dynamic RBAC]
    │
    ├──requires──> [Employee Directory & Profiles]
    │                   │
    │                   ├──required by──> [Attendance (Check-in/out & Admin Marking)]
    │                   │                       │
    │                   │                       ├──triggers──> [Live Location Tracking (Capacitor + Redis -> Postgres)]
    │                   │                       │                   └──feeds──> [Admin Live Field View Map]
    │                   │                       │
    │                   │                       └──feeds──> [Payroll Engine]
    │                   │
    │                   ├──required by──> [Loan & Advance Ledger] ──feeds──> [Payroll Engine (Auto EMI)]
    │                   │
    │                   ├──required by──> [Lead & Customer Manager]
    │                   │                       └──closed deals──> [Percentage Shares] ──feeds──> [Payroll Engine]
    │                   │
    │                   ├──required by──> [Vehicle Assignment & Mileage/Fuel]
    │                   │                       └──links──> [Employee Documents (Licenses/Vehicle Docs)]
    │                   │
    │                   └──required by──> [Employee Document Vault & Expiry Alerts]
    │
    └──gates──> [Reports & Exports (PDF / CSV / Excel)] <──aggregates── [All Operational Modules]
```

### Dependency Notes

- **Auth & Dynamic RBAC + Employee Directory must be Phase 1:** Every module needs authenticated users, role-based permission checks (`view`, `create`, `edit`, `delete`, `export`), and an `employeeId` foreign key.
- **Attendance before Live Location:** Live location tracking is operationally and legally tied to active shift status (check-in starts tracking, check-out/emergency-revoke stops it).
- **Attendance + Loans + Lead/Deal Conversions before Payroll Finalization:** Monthly payroll depends on worked/leave days (Attendance), active EMI schedules (Loans), and accrued commissions/shares (Leads/Deals or Profit Pool).
- **Vehicle Registry before Mileage & Fuel Calculator:** Odometer logs and fuel fill-ups must attach to a specific vehicle and active employee assignment.
- **Reports & Exports last (or incremental per module):** While the export utility (PDF/CSV/XLSX) can be built early as a shared service, cross-module reports depend on the underlying data models being finalized.

---

## MVP Definition

### Launch With (v1)

Minimum viable product to replace spreadsheets and deliver the full Core Value in `PROJECT.md`:

- [ ] **Auth & Dynamic RBAC** — Login, custom roles, per-module `view/create/edit/delete/export` permissions, employee lifecycle.
- [ ] **Attendance & Live Location** — Check-in/out with GPS, admin manual marking, Capacitor background geolocation, Redis staging + Postgres batch sync, emergency revoke, Admin Live Field View map.
- [ ] **Payroll, Loans & Percentage Shares** — Base salary + attendance adjustments, loan ledger + auto EMI deduction, percentage shares on closed deals/pools, itemized payslip view + PDF.
- [ ] **Vehicle Assignment & Fuel Calculator** — Vehicle registry, assignment logs, start/end odometer logs, fuel fill-ups with automated `km/L` and `cost/km` calculations.
- [ ] **Employee Document Vault** — Upload/preview/download documents (IDs, licenses, contracts) + expiry alerts.
- [ ] **Lead & Customer Manager** — Lead pipeline stages, follow-ups, conversion to customer directory, deal value tracking.
- [ ] **Reports & Exports** — Filtered reports for Attendance, Payroll/Payslips, Loans, Shares, and Fleet/Fuel exported to PDF, CSV, and Excel.
- [ ] **Capacitor Mobile Wrapper** — Responsive web app wrapped for iOS/Android with native background geolocation and offline-resilient staging.

### Add After Validation (v1.x)

High-value enhancements to add once core workflows are proven in daily company use:

- [ ] **GPS-verified Customer Visit Check-ins** — Link field rep visits on the Lead/Customer timeline directly to GPS coordinates and map pins.
- [ ] **Historical Route Playback** — Replay an employee's shift path on the Leaflet map from batch-synced Postgres coordinates.
- [ ] **Fuel Efficiency Anomaly Alerts** — Automated flags when a vehicle's `km/L` drops sharply or odometer gaps appear.
- [ ] **Loan EMI Pause/Skip Workflow** — Formal UI for pausing/rescheduling a monthly EMI with audit notes.
- [ ] **Push Notifications (Capacitor)** — Alerts for document expiry, new lead assignment, or payslip publication.

### Future Consideration (v2+)

Defer until v1.x is stable and internal users request them:

- [ ] **Vehicle Maintenance & Service Scheduler** — Oil change, tire rotation, and insurance renewal workflows beyond basic document expiry.
- [ ] **Expense Reimbursement Claims** — General non-fuel field expenses (tolls, meals, lodging) tied to payroll.
- [ ] **Accounting ERP Integration** — Automated export/sync to QuickBooks, Xero, or Tally.
- [ ] **Multi-branch / Multi-company Support** — If Rami expands beyond a single company deployment.

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Auth & Dynamic RBAC (Custom Roles + Matrix) | HIGH | MEDIUM | P1 |
| Employee Directory & Lifecycle | HIGH | LOW | P1 |
| Daily Attendance (Check-in/out + Admin Marking) | HIGH | LOW | P1 |
| Live Location Pipeline (Capacitor + Redis + Batch Sync + Map) | HIGH | HIGH | P1 |
| Payroll Engine + Loan EMI Auto-Deduction | HIGH | MEDIUM | P1 |
| Percentage Shares (Deal/Pool) + Payslips | HIGH | MEDIUM | P1 |
| Vehicle Registry, Assignment & Odometer/Fuel Calculator | HIGH | MEDIUM | P1 |
| Employee Document Vault & Expiry Alerts | MEDIUM | MEDIUM | P1 |
| Lead Pipeline & Customer Directory | HIGH | MEDIUM | P1 |
| PDF / CSV / Excel Reports & Exports | HIGH | MEDIUM | P1 |
| Offline Location Queue & Auto-Flush | MEDIUM | MEDIUM | P2 |
| Historical Route Playback on Map | MEDIUM | MEDIUM | P2 |
| GPS-Verified Customer Visit Logging | MEDIUM | LOW | P2 |
| Fuel Anomaly Detection & Alerts | LOW | LOW | P2 |
| Maintenance Scheduler & General Expense Claims | LOW | MEDIUM | P3 |

**Priority key:**
- **P1:** Must have for v1 launch
- **P2:** Should have, add in v1.x after core validation
- **P3:** Nice to have, future consideration (v2+)

---

## Competitor Feature Analysis

| Feature | Fragmented SaaS Stack (e.g., Zoho People + Fleetio + HubSpot) | Spreadsheets + WhatsApp | Rami (Our Approach) |
|---------|---------------------------------------------------------------|-------------------------|---------------------|
| **Attendance & Live GPS** | Separate HR app + separate GPS tracker; no shared shift context | Manual WhatsApp "reached" messages; unverifiable | Unified check-in/out + shift-coupled Capacitor background GPS + Redis/Postgres Live Field View |
| **Dynamic RBAC** | Rigid per-seat tiers; custom roles locked behind enterprise plans | File-level sharing; no row/module granularity | Admin-defined custom roles with `view/create/edit/delete/export` per module at zero per-seat markup |
| **Payroll, Loans & Shares** | HR payroll rarely auto-syncs CRM commissions or informal company loans | Error-prone manual Excel formulas every month | Single deterministic engine combining attendance, loan EMI ledger, and CRM deal/pool % shares |
| **Fleet Mileage & Fuel** | Expensive per-vehicle SaaS subscriptions; disconnected from employee attendance | Paper logbooks or lost fuel receipts | Simple odometer start/end + automated `km/L` & `cost/km` calculator tied to employee assignments |
| **Reports & Exports** | Siloed exports per tool; manual VLOOKUPs to combine | Manual copy-paste | Cross-module filtered reports in PDF, CSV, and Excel from one source of truth |

---

## Sources

- Internal Project Specification: `e:\work\Rami\.planning\PROJECT.md`
- Reference Live Location Architecture: `virat-crm` (Next.js, TypeScript, Drizzle ORM, Neon Postgres, Upstash Redis, `/api/location/stage`, `/api/location/batch-sync`, `/api/location/emergency-revoke`, `react-leaflet`, `@capacitor-community/background-geolocation`)
- Industry domain patterns for internal workforce management, field sales CRM, and light fleet operations.

---
*Feature research for: Rami — Workforce, Fleet & CRM Operations Platform*
*Researched: 2026-12-24*
