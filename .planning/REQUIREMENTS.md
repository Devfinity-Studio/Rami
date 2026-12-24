# Requirements: Rami — Workforce, Fleet & CRM Operations Platform

**Defined:** 2026-12-24
**Core Value:** Admins and employees have a single, reliable source of truth for daily attendance, live field presence, financial payouts (salary, loans, and percentage shares), fleet mileage/fuel costs, and customer/lead pipelines — with zero manual spreadsheet reconciliation and verifiable auditability.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Authentication & Dynamic RBAC

- [x] **AUTH-01**: User can log in with email and password on both web and Capacitor mobile WebView (cookie + Bearer token fallback)
- [x] **AUTH-02**: User session persists across browser/app refresh and user can log out from any page
- [x] **AUTH-03**: Admin can create, edit, clone, and delete custom roles with granular per-module permissions (`view`, `create`, `edit`, `delete`, `export`, plus `own` vs `all` scope)
- [x] **AUTH-04**: Admin can create, edit, deactivate/suspend, and assign custom roles to employee accounts
- [x] **AUTH-05**: Server-side RBAC middleware (`requirePermission`) enforces role permissions on all API/tRPC endpoints and immediately invalidates Redis permission cache on role edits
- [x] **AUTH-06**: Audit log records role changes, permission edits, account suspensions, and sensitive overrides

### Attendance

- [x] **ATTN-01**: Employee can check in and check out daily with server timestamp and GPS coordinates
- [x] **ATTN-02**: Admin/authorized manager can manually mark, edit, or approve daily attendance, shifts, and leave with an audit reason
- [x] **ATTN-03**: Employee can view their own attendance calendar/history and shift status
- [x] **ATTN-04**: Attendance summary computes worked days, late arrivals, absences, and approved leaves per pay period

### Live Location Tracking (`virat-crm` Pattern)

- [x] **LOC-01**: Capacitor mobile app captures shift-coupled background GPS (`@capacitor-community/background-geolocation`) with browser geolocation fallback and foreground service notification
- [x] **LOC-02**: Client buffers coordinates in IndexedDB (`idb`) when offline and stages live pings to `/api/location/stage` (Upstash Redis `user:loc:<id>` + staging list)
- [x] **LOC-03**: `/api/location/batch-sync` drains staged Redis queues atomically (`RENAME`/Lua + commit-before-trim + idempotency key) into Postgres every 4h window or on punch-out
- [x] **LOC-04**: Admin can trigger `/api/location/emergency-revoke` to immediately stop a user's field tracking and block `/api/location/stage` without breaking auth
- [x] **LOC-05**: Admin Live Field View (`react-leaflet`) displays active field employees, live status badges (`ONLINE_TRACKING`, stale, offline), and last known coordinates from Redis
- [x] **LOC-06**: Admin can view historical route playback and GPS-verified visit points for any employee by date

### Payroll, Loans & Percentage Shares

- [ ] **PAY-01**: Admin can configure employee base salary structure (monthly/daily rate) and standard deductions
- [ ] **PAY-02**: Payroll engine computes monthly gross/net pay deterministically using integer minor units (no floating-point math) from base salary, attendance/leave, shares, and loan EMIs
- [ ] **PAY-03**: Admin can preview, finalize, and lock monthly payroll runs into immutable `payslips` snapshots
- [ ] **PAY-04**: Employee can view and download their own itemized PDF payslips (base + shares - deductions/loans)
- [ ] **LOAN-01**: Admin can issue employee loans or salary advances with principal, EMI amount/schedule, and start period
- [ ] **LOAN-02**: Payroll engine automatically deducts scheduled EMI clamped to `min(scheduled_emi, remaining_balance, max_net_pay)` with `(loan_id, payroll_run_id)` idempotency
- [ ] **LOAN-03**: Admin can pause/adjust an EMI installment or record manual loan repayments with full ledger audit trail
- [ ] **LOAN-04**: Employee and Admin can view running loan balance and transaction ledger
- [ ] **SHAR-01**: Admin can configure employee percentage share rules (per-deal/closed-lead commission % and/or company/branch profit pool %)
- [ ] **SHAR-02**: Closed/won CRM deals automatically accrue immutable `share_ledger` entries for attributed employees
- [ ] **SHAR-03**: Payroll finalization includes accrued/approved percentage share payouts without altering historical snapshots if leads are later reassigned

### Fleet, Mileage & Fuel Calculator

- [ ] **FLET-01**: Admin can manage the company vehicle registry (plate, model, fuel type, tank capacity, status)
- [ ] **FLET-02**: Admin can log vehicle assignments and returns linking employees to vehicles with start/end timestamps
- [ ] **FLET-03**: Employee/Admin can log trip or daily starting and ending odometer readings with monotonic validation and gap flagging
- [ ] **FLET-04**: Employee/Admin can log fuel fill-ups (liters, total cost, odometer, full/partial fill flag, optional receipt)
- [ ] **FLET-05**: Fuel calculator automatically computes distance driven, `km/L` efficiency (across full-tank intervals, guarded against div-by-zero), `cost/km`, and total fuel spend per vehicle and trip

### Employee Document Vault

- [x] **DOCS-01**: Admin/authorized user can upload employee documents (IDs, contracts, driver's licenses, etc.) to private S3-compatible storage via presigned URLs with MIME/size validation
- [x] **DOCS-02**: Authorized users and employees (for own docs) can preview and download documents via short-lived RBAC-gated presigned URLs (opening cleanly in `@capacitor/browser` / `@capacitor/share` on mobile)
- [x] **DOCS-03**: Documents support category tags, issue/expiry dates, and version/replacement tracking
- [x] **DOCS-04**: System surfaces upcoming and expired document alerts (e.g., 30/15/7 days before expiry) on the dashboard

### Lead & Customer Manager

- [ ] **CRM-01**: Authorized users can create, assign, and manage leads through configurable pipeline stages (e.g., New, Contacted, Qualified, Proposal, Won, Lost)
- [ ] **CRM-02**: Users can log follow-ups, call/visit notes, and optional GPS-stamped customer visit check-ins on leads and customers
- [ ] **CRM-03**: Users can convert a qualified/won lead into a Customer record with one click, preserving history and deal value
- [ ] **CRM-04**: Customer directory stores customer profiles, contact details, interaction history, linked deals, and customer documents
- [ ] **CRM-05**: Marking a deal as Won with an attributed employee and deal value triggers percentage share calculation in `share_ledger`

### Reports & Exports

- [ ] **REPT-01**: Users with `export`/`view` permission can generate Attendance, Salary/Payslips, Loans Ledger, Percentage Shares, and Vehicle Mileage & Fuel reports
- [ ] **REPT-02**: Every report supports filtering by date range, employee, and department/custom role
- [ ] **REPT-03**: Every report can be exported to CSV and Excel (`.xlsx` via `exceljs`)
- [ ] **REPT-04**: Payslips and summary reports can be exported/printed as formatted PDFs (`jspdf` + `jspdf-autotable`) with native mobile share/save support (`@capacitor/filesystem` + `@capacitor/share`)

### Capacitor Mobile & Gravitas Reliability

- [x] **MOBL-01**: Capacitor iOS/Android shell wraps the hosted web app (`server.url` + `errorPath: "error.html"`), with native-feeling mobile navigation and two-step background location permission onboarding
- [x] **MOBL-02**: Mobile app handles offline network transitions gracefully (offline banner, IndexedDB location queue, auto-flush on reconnect)
- [x] **QUAL-01**: Every phase defines a Gravitas `contract.json` with acceptance criteria and executable validators (typecheck, lint, unit/integration tests, build)
- [x] **QUAL-02**: Core financial, odometer/fuel, RBAC, and location batch-sync logic is covered by automated Vitest test suites

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Advanced Operations & Integrations

- **ADVC-01**: Multi-company / multi-tenant SaaS workspaces and billing
- **ADVC-02**: Automated OCR / AI receipt parsing for fuel and expense slips
- **ADVC-03**: Two-way accounting ERP sync (QuickBooks, Xero, Tally)
- **ADVC-04**: Automated email/WhatsApp/SMS drip campaigns for CRM leads

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Multi-tenant SaaS billing/onboarding | Single-company internal operations platform for v1 |
| Hardware biometric/RFID terminal sync | Attendance uses web/mobile check-in, GPS, and admin marking |
| 24/7 off-shift background GPS tracking | Privacy, battery, and OS policy compliance — shift-coupled only |
| Arbitrary user-authored payroll formula scripting | Error-prone; structured salary + loan EMI + percentage share rules are deterministic |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| AUTH-01..06 | Phase 1 | Complete |
| QUAL-01..02 | Phase 1 | Complete |
| DOCS-01..04 | Phase 2 | Complete |
| ATTN-01..04 | Phase 3 | Complete |
| LOC-02..06 | Phase 4 | Complete |
| LOC-01 | Phase 5 | Complete |
| MOBL-01..02 | Phase 5 | Complete |
| CRM-01..05 | Phase 6 | Pending |
| FLET-01..05 | Phase 7 | Pending |
| LOAN-01, LOAN-03, LOAN-04 | Phase 8 | Pending |
| SHAR-01..02 | Phase 8 | Pending |
| PAY-01..04 | Phase 9 | Pending |
| LOAN-02 | Phase 9 | Pending |
| SHAR-03 | Phase 9 | Pending |
| REPT-01..04 | Phase 10 | Pending |

**Coverage:**
- v1 requirements: 49 total
- Mapped to phases: 49
- Unmapped: 0

---
*Requirements defined: 2026-12-24*
*Last updated: 2026-12-24 after v1 requirements definition*
