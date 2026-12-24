---
phase: 3
slug: daily-attendance-shift-management
status: approved
shadcn_initialized: true
preset: default
created: 2026-12-24
---

# Phase 3 — UI Design Contract

> Visual and interaction contract for Phase 3: Daily Attendance & Shift Management (`ATTN-01..04`).
> Inherits all visual, spacing, typography, and color tokens from `.planning/phases/01-foundation-auth-dynamic-rbac-gravitas-verification-harness/01-UI-SPEC.md`.

---

## Design System & Component Policy

| Property | Value | Source |
|----------|-------|--------|
| Tool | `shadcn` + `Aceternity UI` (`@aceternity` registry in `components.json`) | `01-UI-SPEC.md` |
| Preset | `default` (New York style, Slate base, CSS variables enabled) | `components.json` |
| Icon library | `lucide-react` (`^1.12.0`) | `01-UI-SPEC.md` |
| Font | `Inter` (loaded via `next/font/google`, fallback `system-ui, sans-serif`) | `01-UI-SPEC.md` |

> **Component Policy (Mandatory):** Use **shadcn/ui** and **Aceternity UI** components everywhere (`min-h-[44px] min-w-[44px]` touch targets for Capacitor mobile WebView ergonomics). Only build a custom component if the required pattern is unavailable in both `shadcn/ui` and `Aceternity UI`.

---

## Inherited Tokens (from `01-UI-SPEC.md`)

- **Spacing Scale:** `xs` (4px), `sm` (8px), `md` (16px), `lg` (24px), `xl` (32px), `2xl` (48px), `3xl` (64px).
- **Touch Target Minimum:** `min-h-[44px] min-w-[44px]` on all buttons, dialog triggers, select inputs, tabs, and nav links.
- **Typography:** Label (`12px` / `600` / `1.4`), Body (`14px` / `400` / `1.5`), Heading (`20px` / `600` / `1.2`), Display (`28px` / `600` / `1.2`).
- **Color Roles:**
  - Dominant: `#FFFFFF` / `#F8FAFC`
  - Secondary: `#F1F5F9` / `#E2E8F0` / `#0F172A` / `#475569`
  - Accent: `#2563EB` (Hover `#1D4ED8`, Foreground `#FFFFFF`)
  - Destructive: `#DC2626` (Hover `#B91C1C`, Foreground `#FFFFFF`)
  - Status Semantics (Badges):
    - `PRESENT`: Emerald/Green (`bg-emerald-100 text-emerald-800 border-emerald-200`)
    - `LATE`: Amber/Warning (`bg-amber-100 text-amber-800 border-amber-200`)
    - `HALF_DAY`: Orange (`bg-orange-100 text-orange-800 border-orange-200`)
    - `LEAVE`: Blue/Accent (`bg-blue-100 text-blue-800 border-blue-200`)
    - `ABSENT`: Destructive (`bg-red-100 text-red-800 border-red-200`)

---

## Phase 3 Screen & Interaction Contracts

### 1. Navigation Integration (`src/components/layout/app-shell.tsx`)
- **Employee Attendance (`/attendance`):** Visible to any user with `attendance.canView === true`. Label: `Attendance`, Icon: `Clock`.
- **Team Attendance (`/admin/attendance`):** Visible only when `attendance.canView === true && attendance.scope === "all"`. Label: `Team Attendance`, Icon: `CalendarCheck`.

### 2. Employee Daily Attendance (`/attendance`) — `ATTN-01`, `ATTN-03`
- **Focal Point:** Check-In / Check-Out Hero Card at top of viewport, followed by Monthly Attendance Calendar/History.
- **Check-In / Check-Out Hero Card (`shadcn` `Card`, optionally framed with `@aceternity` subtle card surface):**
  - Displays current work date, assigned/default shift badge (e.g., `Default Shift · 09:00–18:00 (15m grace)`), and current day status `Badge` (`Not Checked In`, `Checked In · On Time`, `Checked In · Late`, `Checked Out`, `On Leave`, etc.).
  - Live elapsed/worked duration or check-in/check-out timestamps (`HH:mm` local + GPS coordinate indicator when captured, or `"GPS unavailable — checked in without coordinates"` graceful fallback note).
  - Primary CTA (`min-h-[44px]`):
    - When not checked in: `Check In Now` (`#2563EB` primary button). Requests `navigator.geolocation.getCurrentPosition` with a 6s timeout; if denied/unavailable/timed out, gracefully proceeds with `null` coordinates and informs the user via non-blocking toast/note.
    - When checked in and not checked out: `Check Out Now` (`#2563EB` or outline/secondary-prominent button).
    - When checked out or on leave/absent override: disabled state with clear summary (`Completed · {workedDuration}`).
- **Monthly Attendance History & Calendar (`ATTN-03`):**
  - Month selector (`YYYY-MM` navigation: Previous Month / Current Month / Next Month buttons with `min-h-[44px]`).
  - Monthly summary strip (`Card` / mini-stat grid): `Worked Days`, `Late`, `Half Day`, `Leave`, `Absent`, `Total Hours`.
  - Responsive history view:
    - **Desktop (`>= 768px`):** `shadcn` `Table` showing Work Date, Shift, Status `Badge`, Check-In (`HH:mm` + GPS icon if coordinates present), Check-Out (`HH:mm`), Worked Duration, and Notes/Audit Reason (if overridden).
    - **Mobile (`< 768px`):** Stacked `shadcn` `Card` list with status badge, check-in/out times, and worked duration.

### 3. Admin Team Attendance, Shifts & Pay-Period Summary (`/admin/attendance`) — `ATTN-02`, `ATTN-04`
- **Access Guard:** Requires `attendance.canView === true && attendance.scope === "all"`. Otherwise renders permission-denied `Card`.
- **View Switcher (`shadcn` / `@aceternity` Tabs with `min-h-[44px]` triggers):**
  1. **Daily Board:**
     - Date picker (`YYYY-MM-DD`, defaults to today), status filter `Select` (`ALL`, `PRESENT`, `LATE`, `HALF_DAY`, `ABSENT`, `LEAVE`), and search input (name / employee code).
     - Team attendance `Table` (desktop) / `Card` list (mobile) showing Employee, Shift, Status `Badge`, Check-In / Check-Out times, Worked Duration, Manual Override indicator, and `Mark / Override` action button (`min-h-[44px]`, gated on `attendance.canEdit`).
     - **Manual Override & Leave Dialog (`shadcn` `Dialog`):**
       - Employee selector (pre-filled when clicked from a row, or selectable for marking an absent/leave employee who hasn't checked in).
       - Work Date (`YYYY-MM-DD`), Shift `Select`, Status `Select` (`PRESENT`, `LATE`, `HALF_DAY`, `ABSENT`, `LEAVE`).
       - Conditional Leave Type `Select` (`PAID_LEAVE`, `UNPAID_LEAVE`, `SICK_LEAVE`) shown when Status is `LEAVE`.
       - Optional Check-In / Check-Out time inputs (`HH:mm`) for manual correction.
       - **Mandatory `auditReason` `Textarea`** (min 5 characters, client + server validated) explaining why the override is being made.
  2. **Pay-Period Summary (`ATTN-04`):**
     - Date range inputs (`startDate`, `endDate`, defaulting to current month `1st` to today/end of month) + optional Employee filter.
     - Deterministic summary `Table` / `Card` list showing Employee, `Worked Days`, `Late`, `Half Day`, `Absent`, `Paid Leave`, `Unpaid Leave`, and `Total Hours` (`totalMinutesWorked` formatted as `Xh Ym`).
  3. **Shift Configuration:**
     - List of configured shifts (`Name`, `Start Time`, `End Time`, `Grace Minutes`, `Default` badge, `Edit` button).
     - Create / Edit Shift `Dialog` (`name`, `startTime` `HH:mm`, `endTime` `HH:mm`, `graceMinutes`, `isDefault` `Switch`).

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Primary CTA (Check In) | `Check In Now` |
| Primary CTA (Check Out) | `Check Out Now` |
| Primary CTA (Admin Override) | `Save Attendance Override` |
| Primary CTA (Shift Config) | `Save Shift` |
| Empty state heading (History) | `No attendance records for this month` |
| Empty state body (History) | `Your daily check-ins, check-outs, and approved leaves for the selected month will appear here.` |
| Empty state heading (Team Board) | `No team attendance records found` |
| Empty state body (Team Board) | `No records match the selected date or filters. Use "Mark / Override" to record attendance or leave.` |
| Empty state heading (Pay-Period Summary) | `No attendance activity in selected range` |
| Empty state body (Pay-Period Summary) | `Adjust the start and end dates to view pay-period attendance totals.` |
| Permission Denied | `You do not have permission to view this resource. Contact your administrator if you need access.` |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| `shadcn` official | `button`, `input`, `label`, `card`, `table`, `dialog`, `select`, `switch`, `badge`, `sonner`, `separator`, `textarea`, `tabs` | not required |
| `@aceternity` (`https://ui.aceternity.com/r/{name}.json`) | `@aceternity/tabs` or `@aceternity/card-spotlight` where enhancing hero/tab surfaces | approved by user |
| Custom components | Fallback only — permitted solely when unavailable in both `shadcn` and `Aceternity UI` | fallback only |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved
