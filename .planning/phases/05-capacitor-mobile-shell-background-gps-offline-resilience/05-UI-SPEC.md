---
phase: 5
slug: capacitor-mobile-shell-background-gps-offline-resilience
status: approved
shadcn_initialized: true
preset: default
created: 2026-12-24
---

# Phase 5 — UI Design Contract

> Visual and interaction contract for Phase 5: Capacitor Mobile Shell, Background GPS & Offline Resilience (`LOC-01`, `MOBL-01`, `MOBL-02`).
> Inherits all design tokens, spacing, typography, color, and component policies from `01-UI-SPEC.md`.

---

## Design System (Inherited from `01-UI-SPEC.md`)

| Property | Value | Source |
|----------|-------|--------|
| Tool | `shadcn` + `Aceternity UI` | `01-UI-SPEC.md` |
| Preset | `default` (New York style, Neutral/Slate base, CSS variables enabled) | `01-UI-SPEC.md` |
| Component library | `radix-ui` via `shadcn` (`Dialog`, `Button`, `Badge`, `Card`, `Separator`) | `01-UI-SPEC.md` |
| Icon library | `lucide-react` (`^1.12.0`) | `01-UI-SPEC.md` |
| Font | `Inter` (loaded via `next/font/google`, fallback `system-ui, sans-serif`) | `01-UI-SPEC.md` |

> **Component Policy (Mandatory):** Use **shadcn/ui** components everywhere (`Dialog`, `Button`, `Badge`, `Card`). All interactive elements MUST maintain a **44px minimum touch target** (`min-h-[44px] min-w-[44px]`) for Capacitor iOS/Android WebView ergonomics.

---

## Spacing, Typography & Color Tokens

- **Spacing Scale:** `4px` (`xs`), `8px` (`sm`), `16px` (`md`), `24px` (`lg`), `32px` (`xl`), `48px` (`2xl`), `64px` (`3xl`).
- **Typography:**
  - `Label`: `12px`, weight `600` (Semibold), line-height `1.4`
  - `Body`: `14px`, weight `400` (Regular), line-height `1.5`
  - `Heading`: `20px`, weight `600` (Semibold), line-height `1.2`
  - `Display`: `28px`, weight `600` (Semibold), line-height `1.2`
- **Core Palette:**
  - Dominant: `#FFFFFF` / `#F8FAFC`
  - Secondary: `#F1F5F9` / `#E2E8F0` / Text `#0F172A` / Muted `#475569`
  - Accent: `#2563EB` (Hover `#1D4ED8`, Foreground `#FFFFFF`)
  - Destructive: `#DC2626` (Hover `#B91C1C`, Foreground `#FFFFFF`)
- **Semantic Status Colors (Offline & Telemetry):**
  - Offline / Warning Banner: `#FEF3C7` surface, `#FDE68A` border, `#92400E` text (`amber-50` / `amber-200` / `amber-900`)
  - Pending Queue Sync Banner: `#EFF6FF` surface, `#BFDBFE` border, `#1E40AF` text (`blue-50` / `blue-200` / `blue-900`)
  - Active Shift Tracking Badge: `#D1FAE5` surface, `#A7F3D0` border, `#065F46` text (`emerald-100` / `emerald-200` / `emerald-800`)
  - Revoked / Error Badge: `#FEE2E2` surface, `#FECACA` border, `#991B1B` text (`red-100` / `red-200` / `red-800`)

---

## Phase 5 Screen & Interaction Contracts

### 1. Offline Resilience & Auto-Sync Banner (`src/components/mobile/offline-sync-banner.tsx`) — `MOBL-02`
- **Placement:** Mounted inside `AppShell` directly above `<main>` so it appears persistently across all authenticated routes whenever `isOffline === true` OR `pendingCount > 0`. Hidden completely when online and `pendingCount === 0`.
- **Layout:** Compact full-width status strip (`px-4 py-2.5 border-b`) with `flex flex-wrap items-center justify-between gap-2`:
  - **Left:** Status icon (`WifiOff` when offline, `RefreshCw` / `CloudUpload` when online with queued pings) + concise `14px` body message + `Badge` showing `{pendingCount} queued`.
  - **Right:** `shadcn` `Button` (`variant="outline"`, `size="sm"`, `min-h-[44px]` on mobile or `min-h-[36px]` desktop with `min-h-[44px]` touch target) labeled `Sync Now` (disabled when offline or actively syncing, showing `Loader2` spinner while flushing).
- **Behavior:**
  - Automatically listens to browser `window` `online` / `offline` events and `@capacitor/app` `appStateChange` (`isActive === true`) to flush IndexedDB (`idb`) queued pings via `flushOfflineLocationQueue()`.
  - Listens for custom `"rami:location-queue-updated"` `window` event so queue count updates immediately when pings are staged or flushed from `/attendance`.

### 2. Two-Step Background Location Permission Onboarding Dialog (`src/components/mobile/location-onboarding-dialog.tsx`) — `LOC-01`, `MOBL-01`
- **Trigger:** Shown on `/attendance` when an employee taps `Check In Now` (or `Enable Field Tracking` while checked in) and has not yet acknowledged the two-step location disclosure (`localStorage` flag `rami_location_onboarding_ack` or native watcher not yet started).
- **Component:** `shadcn` `Dialog` (`sm:max-w-[440px]`, mobile-safe padding `p-6`).
- **Content:**
  - **Step 1 (Disclosure):** Clear heading (`"Shift-Coupled Location Tracking"`), concise 3-bullet explanation:
    1. **Only during active shifts:** Tracking starts when you check in and stops automatically when you check out.
    2. **Offline-resilient:** Pings are saved locally when signal drops and synced when you reconnect.
    3. **Battery & privacy friendly:** An active notification is shown on Android, and administrators can revoke tracking at any time.
  - **Primary CTA:** `Allow Shift Tracking` (`#2563EB` primary `Button`, `min-h-[44px]`), which triggers OS location permission / starts the background watcher.
  - **Secondary CTA:** `Continue Without Background GPS` (`variant="outline"`, `min-h-[44px]`), which proceeds with check-in without starting continuous background tracking.

### 3. Native Document Preview & Share Actions (`src/app/documents/page.tsx`) — `DOCS-02`, `MOBL-01`
- **WebView Compatibility:** Inside Capacitor WebView, `<a target="_blank">` and `<iframe src="...pdf">` can fail or trap the user without a back button.
- **Actions in Preview Dialog & Table/Card Row:**
  - `Open in Browser` / `Open in New Tab` button (`min-h-[44px]`) invokes `openExternalOrBrowser(downloadUrl)` which uses `@capacitor/browser` (`Browser.open({ url })`) on native platforms and `window.open(url, "_blank", "noopener,noreferrer")` on web.
  - `Download` button (`min-h-[44px]`) invokes `openExternalOrBrowser(downloadUrl)` on native platforms (where S3 presigned URLs open in the system browser/viewer for native download/share) and `<a download>` on web.

### 4. Capacitor Offline Fallback Page (`out/error.html`) — `MOBL-01`, `MOBL-02`
- **Purpose:** Rendered locally by Capacitor (`server.errorPath: "error.html"`) if the hosted Next.js server is unreachable at cold start.
- **Visuals:** Self-contained static HTML/CSS (zero external CDN/font dependencies) matching `#F8FAFC` background, `#FFFFFF` centered card (`max-width: 400px`, `border-radius: 12px`, `border: 1px solid #E2E8F0`), `#0F172A` heading (`"Unable to reach Rami Operations"`), `#475569` body copy, and a `44px`-tall `#2563EB` `Retry Connection` button (`window.location.reload()`).

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Offline banner (with queue) | `You are offline. {count} location ping(s) saved locally and will sync automatically when reconnected.` |
| Offline banner (0 queued) | `You are offline. Location pings will be queued locally until your connection returns.` |
| Online pending sync banner | `{count} offline location ping(s) ready to sync.` |
| Sync button | `Sync Now` / `Syncing...` |
| Location onboarding title | `Shift-Coupled Location Tracking` |
| Location onboarding primary CTA | `Allow Shift Tracking` |
| Location onboarding secondary CTA | `Continue Without Background GPS` |
| Offline `error.html` title | `Unable to reach Rami Operations` |
| Offline `error.html` CTA | `Retry Connection` |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| `shadcn` official | `button`, `badge`, `card`, `dialog` | not required |
| Custom components | `OfflineSyncBanner`, `LocationOnboardingDialog` composed strictly from `shadcn` primitives | approved |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved
