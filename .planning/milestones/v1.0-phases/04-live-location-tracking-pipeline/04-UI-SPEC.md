---
phase: 4
slug: live-location-tracking-pipeline
status: approved
shadcn_initialized: true
preset: default
created: 2026-12-24
---

# Phase 4 — UI Design Contract

> Visual and interaction contract for Phase 4: Live Location Tracking Pipeline (`LOC-02..06`).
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
  - Live Tracking Status Semantics (Badges & Map Markers):
    - `ONLINE_TRACKING` (< 5 min): Emerald (`bg-emerald-100 text-emerald-800 border-emerald-200`, marker `#10B981`)
    - `STALE` (5–30 min): Amber (`bg-amber-100 text-amber-800 border-amber-200`, marker `#F59E0B`)
    - `OFFLINE` (> 30 min or no recent ping): Slate (`bg-slate-100 text-slate-700 border-slate-200`, marker `#64748B`)
    - `REVOKED` (Emergency lockout active): Destructive (`bg-red-100 text-red-800 border-red-200`, marker `#DC2626`)

---

## Phase 4 Screen & Interaction Contracts

### 1. Navigation Integration (`src/components/layout/app-shell.tsx`)
- **Live Field View (`/admin/live-map`):** Visible only when `location.canView === true && location.scope === "all"`. Label: `Live Field View`, Icon: `MapPin`.

### 2. Admin Live Field View & Route Playback (`/admin/live-map`) — `LOC-04`, `LOC-05`, `LOC-06`
- **Access Guard:** Requires `location.canView === true && location.scope === "all"`. Otherwise renders permission-denied `Card`.
- **Top KPI Summary Strip (`shadcn` `Card` 4-column responsive grid `grid-cols-2 lg:grid-cols-4`):**
  1. `Active Online` (`ONLINE_TRACKING` count, emerald accent)
  2. `Stale (>5m)` (`STALE` count, amber accent)
  3. `Offline` (`OFFLINE` count, slate accent)
  4. `Revoked` (`REVOKED` count, red accent)
- **View Switcher (`shadcn` `Tabs` with `min-h-[44px]` triggers):**
  1. **Live Field View Tab:**
     - **Toolbar:** Auto-refresh indicator (`Auto-refresh: 30s`), manual `Refresh Now` button (`min-h-[44px]`), status filter `Select` (`ALL`, `ONLINE_TRACKING`, `STALE`, `OFFLINE`, `REVOKED`), and search input (employee name / code).
     - **Interactive Map (`LiveTeamMap`, client-only via `next/dynamic(..., { ssr: false })`):**
       - `react-leaflet` `MapContainer` (`h-[380px] md:h-[460px] w-full rounded-md border border-border overflow-hidden`) with OpenStreetMap `TileLayer`.
       - Renders status-colored markers (`CircleMarker` or `Marker`) for employees with known coordinates, displaying a `Popup` with Employee Name, Status `Badge`, Last Seen relative/timestamp, Accuracy (`±Xm`), and quick `View Route` / `Revoke Tracking` actions.
       - Clicking an employee row/card centers/focuses the map on their last known coordinate.
     - **Live Team Roster (`Table` on desktop / `Card` stack on mobile):**
       - Columns: Employee (Name + Code), Status `Badge`, Last Seen, Coordinates + Accuracy, and Actions (`Revoke Tracking` in destructive style or `Restore Tracking` in outline style, gated on `location.canEdit`).
  2. **Historical Route Playback Tab (`LOC-06`):**
     - **Filter Bar:** Employee `Select` (required), Date picker (`YYYY-MM-DD`, defaults to today), and `Load Route` / `Flush & Sync` controls (`min-h-[44px]`).
     - **Route Summary Strip:** Total GPS Points, Computed Distance (`km` via `@turf/turf` `length()`), First Ping Time, Last Ping Time.
     - **Map Playback Surface (`LiveTeamMap` in route mode):**
       - Draws `Polyline` (`#2563EB`, weight `4`) connecting ordered points, plus start marker, end marker, and clickable waypoint markers with timestamp + accuracy popup.
     - **Point Timeline (`Table` / `Card` list):**
       - Ordered chronological list of recorded pings (`recordedAt`, `lat`, `lng`, `accuracy`, `source`).
- **Emergency Revoke Dialog (`shadcn` `Dialog`) — `LOC-04`:**
  - Triggered by clicking `Revoke Tracking` on an active/stale/offline employee.
  - Displays target employee name and email, warning that `/api/location/stage` will immediately return `403` without signing the employee out of Rami.
  - Optional/recommended `Reason` `Input` or `Textarea` (recorded in `audit_logs` as `LOCATION_EMERGENCY_REVOKED`).
  - Actions: `Cancel` (`min-h-[44px]`) and destructive `Revoke Tracking` (`#DC2626`, `min-h-[44px]`).
  - **Restore Tracking:** Clicking `Restore Tracking` on a `REVOKED` employee clears the Redis revoke flag + Postgres `employee_tracking_status` and records `LOCATION_TRACKING_RESTORED` in `audit_logs`.

### 3. Employee Attendance Live Ping Testing Panel (`/attendance`) — `LOC-02`, `LOC-03`
- **Condition:** Shown on `/attendance` only when the employee is currently checked in (has `checkInAt` and no `checkOutAt`) and `location.canCreate === true`.
- **Card (`shadcn` `Card`):**
  - Displays live field telemetry status (`Staging Active` or `Tracking Revoked by Admin` if `403` received), queued offline `idb` ping count, and last staged timestamp/coordinates.
  - Touch-friendly actions (`min-h-[44px]`):
    - `Send Live Ping` (captures browser geolocation, buffers in `idb` if offline or posts to `/api/location/stage` when online).
    - `Sync Staged Points` (calls `/api/location/batch-sync` to flush client `idb` queue + Redis staging list into Postgres).
  - On `Check Out Now`, `/attendance` also triggers a best-effort `/api/location/batch-sync` flush so staged points persist immediately on punch-out.

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Page Title | `Live Field View` |
| Primary CTA (Refresh) | `Refresh Now` |
| Destructive CTA (Revoke) | `Revoke Tracking` |
| Secondary CTA (Restore) | `Restore Tracking` |
| Empty state heading (Live Map) | `No field employees reporting` |
| Empty state body (Live Map) | `Employees who check in or stage location pings will appear on the live map.` |
| Empty state heading (Route History) | `No route points recorded` |
| Empty state body (Route History) | `Select an employee and date with synced GPS pings to view their historical route.` |
| Revoke Dialog Title | `Emergency Revoke Tracking for "{employeeName}"?` |
| Revoke Dialog Body | `This immediately blocks live location staging for this employee without signing them out of Rami. You can restore tracking at any time.` |
| Error state (Permission Denied) | `You do not have permission to view this resource. Contact your administrator if you need access.` |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| `shadcn` official | `badge`, `button`, `card`, `dialog`, `input`, `label`, `select`, `separator`, `table`, `tabs`, `textarea`, `sonner` | not required |
| `@aceternity` (`https://ui.aceternity.com/r/{name}.json`) | Optional subtle surface framing where applicable | approved by user |
| Custom components | `LiveTeamMap` (`react-leaflet` wrapper) — custom because `shadcn` and `Aceternity UI` do not provide a Leaflet map component | fallback only |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved
