# Pitfalls Research

**Domain:** Internal Workforce, Fleet & CRM Operations Platform (Web + Capacitor Mobile Wrapper, Live Background GPS, Payroll/Loans/Percentage Shares, Fleet Mileage/Fuel, Document Vault, Dynamic RBAC)
**Researched:** 2026-12-24
**Confidence:** HIGH

---

## Critical Pitfalls

### Pitfall 1: Capacitor WebView Auth Cookie & CORS Failures

**What goes wrong:**
Authentication works in desktop browsers during development, but fails silently in the iOS/Android Capacitor app: users are logged out on every request, login `Set-Cookie` headers are ignored, or API calls fail with CORS preflight errors.

**Why it happens:**
Capacitor serves the bundled web app from a different origin than the backend API (`capacitor://localhost` on iOS, `http://localhost` on Android vs `https://api.company.com`).
- `SameSite=Lax` or `SameSite=Strict` session cookies are dropped on cross-origin `fetch`/XHR requests from the WebView.
- iOS WKWebView enforces Intelligent Tracking Prevention (ITP), which blocks third-party cookies by default regardless of `SameSite=None; Secure`.
- Setting `Access-Control-Allow-Origin: *` breaks any request with `credentials: 'include'`.

**How to avoid:**
- Use **Bearer token authentication** (short-lived JWT access token + rotating refresh token) for Capacitor/mobile API clients rather than relying solely on `HttpOnly` cookies, OR use `@capacitor/core`'s native HTTP plugin (`CapacitorHttp`) which bypasses WebView CORS/ITP restrictions.
- Store tokens in `@capacitor/preferences` (or a secure keychain/keystore plugin) rather than `localStorage` alone, as iOS can purge WebView `localStorage` under storage pressure.
- Explicitly whitelist `capacitor://localhost`, `http://localhost`, and `https://localhost` in backend CORS `Access-Control-Allow-Origin` alongside `Access-Control-Allow-Credentials: true`.

**Warning signs:**
- Login returns `200 OK` in Xcode/Android Studio logs, but the very next `/api/auth/me` or `/api/location/stage` request returns `401 Unauthorized`.
- Works in `ionic serve` / `next dev` on desktop Chrome, fails only on physical iOS/Android builds.

**Phase to address:**
Phase 1 (Foundation, Auth & Capacitor Shell) — must be validated on physical iOS and Android devices before building downstream modules.

---

### Pitfall 2: OS Killing Background Geolocation & Permission Escalation Traps

**What goes wrong:**
Live location tracking works while the app is open on the desk, then stops completely 3–5 minutes after the employee locks their phone or switches to WhatsApp/Maps. On some Android devices, the app never prompts for background location at all.

**Why it happens:**
- **iOS permission flow:** Requesting `Always` location directly on iOS 13+ only grants "While Using App"; the OS defers the "Change to Always Allow" prompt or silently downgrades if `NSLocationAlwaysAndWhenInUseUsageDescription` and `UIBackgroundModes: ["location"]` are missing from `Info.plist`.
- **Android 12+ two-step rule:** Requesting `ACCESS_FINE_LOCATION` and `ACCESS_BACKGROUND_LOCATION` in the same permission dialog causes Android to **auto-deny** without showing a prompt.
- **Android Foreground Service & OEM battery killers:** Without a persistent foreground service notification (`backgroundMessage` in `@capacitor-community/background-geolocation` + `FOREGROUND_SERVICE_LOCATION` permission on Android 14+), Android Doze kills the watcher. Aggressive OEMs (Xiaomi MIUI, Samsung OneUI, Oppo/Vivo) also kill background services unless battery optimization exemption is requested.

**How to avoid:**
- Implement a two-step permission onboarding UI: (1) explain why foreground location is needed and request foreground permission; (2) only after foreground is granted, guide the user to grant "Allow all the time" (`ACCESS_BACKGROUND_LOCATION`) and prompt to disable battery optimization for the app.
- Configure `@capacitor-community/background-geolocation` with `backgroundTitle`, `backgroundMessage`, `requestPermissions: true`, `stale: false`, and an explicit `distanceFilter` (e.g., 25–50m) to balance battery vs fidelity.
- Include a **browser Geolocation fallback** (`navigator.geolocation.watchPosition`) guarded by `Capacitor.isNativePlatform()` so desktop/mobile-web users don't crash calling native plugins.

**Warning signs:**
- Location trails show straight lines connecting check-in point directly to check-out point hours later.
- `background-geolocation` plugin throws `Permission denied` on Android 12+ without ever showing a system dialog.

**Phase to address:**
Phase 2 (Attendance & Live Location Tracking) — test with screen locked for 30+ minutes on both iOS and Android physical devices.

---

### Pitfall 3: Redis/Postgres Batch-Sync Race Conditions & Duplicate/Lost Telemetry

**What goes wrong:**
In a `virat-crm`-style pipeline (`/api/location/stage` → Redis → `/api/location/batch-sync` → Postgres), location points are either silently dropped during sync, duplicated on network retries, or continue arriving after an admin triggers `/api/location/emergency-revoke`.

**Why it happens:**
- **Non-atomic read-then-delete:** If `batch-sync` reads a Redis list (`LRANGE key 0 -1`) and then deletes it (`DEL key`), any `/api/location/stage` write that arrives between `LRANGE` and `DEL` is **permanently lost**.
- **Missing idempotency:** Mobile clients retrying a timed-out batch upload re-insert the same GPS coordinates into Postgres, inflating point counts and route calculations.
- **Incomplete emergency revoke:** `/api/location/emergency-revoke` clears the Redis live key, but doesn't revoke the tracking session flag in Redis or signal the client watcher to stop — so the next background ping recreates the Redis key.

**How to avoid:**
- Use atomic Redis drain patterns: e.g., `RENAME` the staging key to a processing key (`location:stage:{empId}` → `location:processing:{empId}:{uuid}`) or use a Lua script / `LPOP` with count, so new writes go to a fresh staging key while the current batch is safely written to Postgres.
- Attach a client-generated `clientEventId` (UUID) or enforce a unique constraint on `(employee_id, recorded_at)` in Postgres with `ON CONFLICT DO NOTHING`.
- Have `/api/location/stage` check a Redis `tracking:revoked:{employeeId}` (or active-shift status) before accepting points, returning `403` / `410` with a `STOP_TRACKING` directive that the Capacitor client honors by calling `BackgroundGeolocation.removeWatcher()`.

**Warning signs:**
- Gaps in historical Postgres route logs despite the employee appearing online in Redis live view.
- Duplicate identical timestamps in `location_logs` table.
- Revoked employees reappearing on the Live Field View map 30 seconds later.

**Phase to address:**
Phase 2 (Attendance & Live Location Tracking).

---

### Pitfall 4: GPS Accuracy Drift & Offline Queue Bloat

**What goes wrong:**
1. An employee sitting inside a concrete building appears to "teleport" 800 meters across town on the admin map, or a 10 km drive is recorded as 28 km.
2. An employee working in a rural/basement dead zone reconnects after 6 hours and their phone tries to upload 4,000 queued GPS points in a single HTTP request, timing out or hitting `413 Payload Too Large` and looping forever.

**Why it happens:**
- Raw GPS fixes include low-accuracy cell-tower/Wi-Fi fallbacks (`accuracy: 650m`), cold-start spikes, and mock-location apps.
- Storing unbounded offline queues in `@capacitor/preferences` (which is backed by `UserDefaults`/`SharedPreferences` and meant for small key-value settings, not thousands of records) degrades app startup and causes serialization failures.

**How to avoid:**
- **Server & client filtering:** Reject or flag points with `accuracy > 100` meters (configurable), reject impossible implied speeds (e.g., > 180 km/h between consecutive points), and check `isFromMockProvider` / `mocked` flags on Android. Never sum raw GPS point-to-point distances for payroll/fuel reimbursement without filtering/smoothing (use odometer logs for fleet mileage, not GPS sums).
- **Bounded chunked offline queue:** Store offline GPS points in IndexedDB or SQLite (not `Preferences`), cap queue size (e.g., max 2,000 points or 24h TTL with FIFO eviction), and flush in chunks of **50–100 points per request** with exponential backoff.

**Warning signs:**
- Spiderweb-like scribbles around a static office building on the Leaflet map.
- Mobile app freezing on launch after an employee returns from a low-signal area.

**Phase to address:**
Phase 2 (Attendance & Live Location Tracking).

---

### Pitfall 5: Payroll Floating-Point Drift, Loan EMI Over-Deduction & Share Attribution Disputes

**What goes wrong:**
- **Rounding drift:** Sum of payslip line items doesn't equal net pay by ₹0.01–₹0.05, or loan balances never quite reach `0.00`.
- **EMI over-deduction:** An employee with ₹1,500 remaining on a loan has a ₹5,000 EMI deducted, resulting in a `-₹3,500` loan balance or a negative net salary. Re-running payroll for a month double-deducts the EMI.
- **Percentage share disputes:** Reassigning a lead/customer or changing a role's share percentage retroactively changes last month's or unfinalized commission calculations, causing employee disputes.

**Why it happens:**
- Using IEEE 754 JS `number` floats for currency math instead of integer minor units (cents/paisa) or fixed-precision `Decimal`.
- Treating loan deduction as `net = gross - loan.monthlyEmi` without clamping to remaining balance or checking net pay floor.
- Computing percentage shares dynamically from mutable CRM `leads` / `users` tables at payroll view time rather than locking immutable ledger entries.

**How to avoid:**
- Store all monetary amounts as **integer minor units** (`BIGINT` cents/paisa) or `NUMERIC(12,2)` in Postgres, and use a deterministic decimal library (e.g., `decimal.js`) with explicit `ROUND_HALF_UP` at the final line-item boundary.
- Cap EMI deductions atomically inside a DB transaction:
  `deduction = min(scheduled_emi, loan.remaining_balance, max(0, available_net_pay))`
  Key every loan repayment ledger row by `(loan_id, payroll_run_id)` with a unique constraint so re-running or retrying payroll cannot double-deduct.
- **Immutable share & payroll snapshots:** When a deal/lead is marked Won/Closed, write an immutable `share_ledger` record capturing `(employee_id, deal_id, deal_amount, share_percentage, share_amount)` at that moment. When a payroll run is finalized, snapshot all earnings, EMI deductions, and share payouts into `payslips` so future CRM or role edits never alter historical payslips.

**Warning signs:**
- `loan.remaining_balance < 0` in the database.
- Payslip PDF totals differing from CSV export totals by 1 cent.
- Employees questioning why their commission changed after a lead was reassigned for follow-up.

**Phase to address:**
Phase 4 (Payroll, Loans & Percentage Shares).

---

### Pitfall 6: Odometer Gaps/Rollbacks & Fuel Efficiency Division-by-Zero / Partial-Fill Distortion

**What goes wrong:**
- Vehicle mileage reports show negative trip distances, missing 500 km gaps between drivers, or `Infinity` / `NaN` km/L fuel efficiency that crashes PDF/CSV exports.
- A driver adds 5 liters of fuel (partial fill) after driving 300 km, and the dashboard reports `60 km/L` efficiency, skewing fleet cost-per-km averages.

**Why it happens:**
- Allowing free-form odometer entry without comparing against the vehicle's `last_odometer_reading`.
- Dividing `distance / fuel_liters` or `fuel_cost / distance` without guarding `0` or `NULL`.
- Calculating `km/L` on every fuel entry regardless of whether the tank was filled to full.

**How to avoid:**
- Enforce server-side monotonic odometer validation: `end_odometer >= start_odometer`, and compare `start_odometer` against the vehicle's previous `end_odometer`. If `start_odometer > prev_end_odometer`, record an explicit **odometer gap warning** (or require an admin-approved gap reason) rather than silently losing the distance.
- Guard all efficiency formulas: return `null` (displayed as `N/A` or `—`) when `liters <= 0` or `distance <= 0`.
- Track an `is_full_tank` boolean on fuel logs. Compute `km/L` only across **full-tank-to-full-tank** intervals (summing any intermediate partial-fill liters into the interval), while still tracking total `fuel_spend` and `cost/km` over date ranges.

**Warning signs:**
- `NaN` or `Infinity` appearing in fleet export CSVs.
- Vehicles showing 3x better fuel efficiency on short top-ups than manufacturer specs.

**Phase to address:**
Phase 5 (Vehicle Assignment, Mileage & Fuel Calculator).

---

### Pitfall 7: Dynamic RBAC UI-Only Gating & Stale Permission Caches

**What goes wrong:**
An admin removes `payroll:export` or `employees:edit` from a custom role, the sidebar link disappears, **but** the employee can still hit `/api/payroll/export` or call a Server Action directly—or their old permissions remain active for hours until they log out and back in.

**Why it happens:**
- Developers implement `<PermissionGate permission="payroll:export">` on the frontend and forget to enforce the exact same check in every API route / Server Action.
- Permissions are baked into a long-lived JWT at login, so live edits to custom roles in the admin panel don't take effect until token expiration.
- Module-level checks (`canView`) are enforced without **record-level scoping** (e.g., an employee with `documents:view` or `leads:view` can pass `?employeeId=other_user_id` to read peers' data).

**How to avoid:**
- Create a single server-side `requirePermission(module, action, scopeCheck?)` middleware/helper used by **every** API route and Server Action.
- Store role → permission mappings in Redis (or query Postgres with short-TTL cache) keyed by `roleId`, and **invalidate the Redis key immediately** whenever an admin updates a role's permissions.
- Enforce **ownership/scope** on data queries (`own` vs `team` vs `all`): never trust `employeeId` from query params or request body unless the caller's role has `all` scope for that module.

**Warning signs:**
- API routes only checking `if (!session?.user)` without checking `module` + `action`.
- Admin role edits requiring "ask the user to log out and back in" to take effect.

**Phase to address:**
Phase 1 (Authentication & Dynamic RBAC) — and audited as a gate in every subsequent module phase.

---

### Pitfall 8: Employee Document PII Leakage & Capacitor WebView Preview Traps

**What goes wrong:**
1. Employee passports, national IDs, contracts, and driver's licenses are uploaded to a public bucket or served from a predictable `/uploads/` URL, exposing sensitive PII.
2. In Capacitor iOS/Android, clicking "Preview PDF" or "Download" on a presigned URL navigates the WebView away from `capacitor://localhost` to the S3/R2 URL — trapping the user inside a full-screen PDF with no back button and no way to return to the app.

**Why it happens:**
- Using public object storage URLs for convenience, or generating presigned URLs with 7-day expiries.
- Treating `<a href={presignedUrl} target="_blank">` the same in Capacitor WebView as in desktop Chrome.

**How to avoid:**
- Store all employee documents in a **private** bucket/storage. Serve downloads/previews only via short-lived (60–300 second) presigned URLs generated *after* server-side RBAC + ownership verification, and log document access in an audit table.
- Validate MIME types and file sizes server-side (and via presigned upload conditions) to block HTML/SVG/executable uploads that could cause stored XSS.
- In Capacitor, open external document URLs using `@capacitor/browser` (`Browser.open({ url })`) or download via `Filesystem` + `@capacitor/share` instead of navigating the main WebView.

**Warning signs:**
- Document URLs in the database work in an incognito browser window without logging in.
- Tapping a contract PDF on iOS leaves the user stuck on a white/PDF screen requiring force-quit.

**Phase to address:**
Phase 6 (Employee Document Vault & Expiry Alerts).

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Storing offline GPS queue in `localStorage` or `CapacitorPreferences` | 5 lines of code, no schema needed | App freezes/crashes when queue exceeds a few hundred points; data loss on iOS eviction | Never for telemetry queues (use IndexedDB/SQLite) |
| Floating-point JS `number` for payroll/loans/shares | No `Decimal` dependency | Rounding mismatches across payslips, loan ledgers, and CSV exports | Never for financial calculations |
| Baking full RBAC permissions into JWT claims | Zero DB/Redis lookup per request | Revoked permissions stay active until JWT expires | Only if JWT TTL is ≤ 5 min with refresh-time re-fetch |
| Computing percentage shares on-the-fly from live CRM tables | No separate `share_ledger` table | Lead reassignment or rate changes corrupt historical payouts | Never for finalized payroll |
| Skipping server-side RBAC when UI hides the button | Faster endpoint scaffolding | Trivial privilege escalation via direct API calls (IDOR/broken access control) | Never |

---

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| **Upstash Redis** (Live telemetry + staging) | Using `LRANGE` + `DEL` to drain staged GPS points | Use atomic `RENAME` + read or Lua script so concurrent `/api/location/stage` writes aren't lost |
| **Neon Postgres** (Serverless pooling) | Running unbounded `INSERT` loops for batch GPS sync or payroll | Use batched multi-row `INSERT ... ON CONFLICT DO NOTHING` inside a single transaction |
| **Capacitor Background Geolocation** | Calling native plugin directly on web/desktop | Guard with `Capacitor.isNativePlatform()` and fall back to `navigator.geolocation.watchPosition` |
| **Leaflet (`react-leaflet`) in Next.js** | Importing Leaflet at top-level SSR | Dynamically import with `next/dynamic(..., { ssr: false })` to avoid `window is not defined` |
| **PDF / Excel Exports** | Generating huge multi-month exports synchronously in a serverless route | Stream/paginate queries and cap export date ranges or run with explicit timeout/size limits |

---

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Rendering all historical GPS breadcrumbs on Leaflet map at once | Admin Live Field View freezes browser tab | Separate "Live View" (latest point per active employee from Redis) from "Route History" (single employee + single day, simplified/decimated) | > 50 employees × 500+ points/day (~25k+ markers) |
| N+1 queries during monthly payroll generation | Payroll run times out (>10–30s serverless limit) | Batch-fetch attendance summaries, active loans, and unbilled share ledger rows per payroll period | > 100 employees with 30 days attendance + loans |
| Unbounded `location_logs` table growth | Slow historical route queries and high Neon storage/egress | Index `(employee_id, recorded_at DESC)` and partition/archive or downsample points older than retention window | ~3–6 months of 30s intervals across 50+ field staff (~5M+ rows) |

---

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| **API routes missing RBAC action/scope check** | Any authenticated field employee can export all salaries, edit roles, or view all CRM leads | Central `requirePermission(module, action)` + `own`/`all` scope filter on every endpoint |
| **Mock GPS / timestamp spoofing** | Field employees fake check-in locations or backdate GPS points | Check `mocked`/`isFromMockProvider` on Android, validate server `received_at` vs client `recorded_at` skew, flag anomalies |
| **Public bucket or long-lived presigned URLs for HR docs** | Leak of employee passports, contracts, and bank/ID PII | Private bucket + 60–300s presigned URLs + audit log + RBAC check before signing |
| **Unvalidated file uploads in Document Vault / Fuel Receipts** | Stored XSS (HTML/SVG) or storage abuse | Allowlist MIME types (`pdf`, `png`, `jpg`, `webp`), enforce max file size, set `Content-Disposition: attachment` for downloads |

---

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| **Silent background GPS failure** | Employee thinks they are checked in and tracked; admin sees them offline and disputes attendance | Show persistent status indicator in mobile app ("Tracking Active" / "Location Permission Needed" / "Battery Optimization Warning") |
| **No partial-fill option on fuel log** | Drivers either skip logging partial top-ups or corrupt fleet `km/L` metrics | Include a simple "Full Tank?" toggle (default on) and handle partial fills cleanly in calculations |
| **Opening presigned PDFs inside Capacitor WebView** | iOS users get trapped on the PDF view with no Back button | Use `@capacitor/browser` or native share sheet for previews/downloads |
| **Destructive payroll/loan actions without dry-run preview** | Accidental EMI deduction or wrong share payout before realizing attendance was incomplete | Provide a "Draft / Preview Payroll" state before "Finalize & Lock" |

---

## "Looks Done But Isn't" Checklist

- [ ] **Capacitor Auth:** Tested on physical iOS and Android devices (not just desktop browser), surviving app kill & cold restart.
- [ ] **Background Geolocation:** Tested with phone screen locked for 30+ minutes on both iOS (`Always` permission) and Android (Foreground Service notification visible).
- [ ] **Redis → Postgres Sync:** Verified atomic drain under concurrent writes and idempotent retries (no lost or duplicate points).
- [ ] **Emergency Revoke:** Verified that revoking tracking stops new points at `/api/location/stage` AND stops the mobile watcher.
- [ ] **Payroll & Loans:** Verified final EMI installment caps at `remaining_balance` (never goes negative) and re-running payroll is idempotent.
- [ ] **Percentage Shares:** Verified reassigning a lead or editing role rates does not retroactively alter finalized payslips.
- [ ] **Fuel & Odometer:** Verified `0` liters / `0` distance does not produce `NaN`/`Infinity` in UI or CSV/PDF exports, and decreasing odometers are rejected.
- [ ] **Dynamic RBAC:** Verified direct `curl` / `fetch` calls to restricted APIs return `403 Forbidden` immediately after an admin revokes a permission.
- [ ] **Document Vault:** Verified document URLs fail when accessed unauthenticated and open cleanly in Capacitor without trapping the WebView.

---

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Lost/duplicate GPS points in Redis-Postgres sync | LOW–MEDIUM | Add unique constraint `(employee_id, recorded_at)` + deduplicate existing rows; deploy atomic `RENAME`/Lua drain |
| Loan EMI over-deduction in a finalized payroll | MEDIUM | Issue a reversal/adjustment ledger entry in `loan_ledger` and a corrective adjustment in the next payroll run (never mutate locked historical payslip rows silently) |
| Retroactive percentage share mismatch | MEDIUM | Backfill immutable `share_ledger` from deal close audit history and freeze finalized payslips |
| Publicly exposed employee documents | HIGH | Immediately make bucket private, rotate bucket keys/URLs, audit access logs, and notify affected staff |

---

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Capacitor WebView cookies/CORS/auth | Phase 1 (Auth, RBAC & Capacitor Shell) | Cold-start & API auth test on iOS + Android physical devices |
| Dynamic RBAC UI-only gating & stale caches | Phase 1 (Auth, RBAC & Capacitor Shell) | Automated integration tests calling every API with insufficient role → `403` |
| Background geolocation OS killing & permissions | Phase 2 (Attendance & Live Location) | 30-min locked-screen field test on iOS & Android |
| Redis/Postgres sync race conditions & revoke | Phase 2 (Attendance & Live Location) | Concurrent stage + batch-sync + duplicate retry test; revoke blocks new writes |
| GPS accuracy drift & offline queue bloat | Phase 2 (Attendance & Live Location) | Unit tests for accuracy/speed filter + chunked offline queue flush (500+ points) |
| Payroll rounding, EMI over-deduction & shares | Phase 4 (Payroll, Loans & Percentage Shares) | Deterministic unit tests for final EMI cap, integer/Decimal math, and idempotent runs |
| Odometer gaps & fuel div-by-zero / partial fills | Phase 5 (Vehicle Mileage & Fuel Calculator) | Unit tests for `0` liters, `0` km, partial fills, and monotonic odometer checks |
| Document PII leakage & WebView PDF trap | Phase 6 (Employee Document Vault) | Verify unauthenticated URL returns `403` and Capacitor opens PDF via native browser/share |

---

## Sources

- Capacitor Security & Cookies/CORS documentation (WKWebView ITP & `capacitor://localhost` origin behavior)
- `@capacitor-community/background-geolocation` documentation (Android Foreground Service & iOS `Always` permission escalation)
- Android 12+ / 14+ Location & Foreground Service Permission Model (`ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION`)
- `virat-crm` reference architecture notes in [PROJECT.md](file:///e:/work/Rami/.planning/PROJECT.md)

---
*Pitfalls research for: Rami — Workforce, Fleet & CRM Operations Platform*
*Researched: 2026-12-24*
