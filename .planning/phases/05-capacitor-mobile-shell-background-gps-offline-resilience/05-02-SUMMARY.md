---
phase: 05-capacitor-mobile-shell-background-gps-offline-resilience
plan: 02
subsystem: mobile-ui
tags: [capacitor, offline-sync, background-geolocation, shadcn, documents]
requires:
  - 05-01
provides:
  - OfflineSyncBanner mounted in AppShell with auto-flush on online & app resume
  - LocationOnboardingDialog two-step disclosure for shift-coupled background GPS
  - Shift-coupled watcher start/stop wired into /attendance
  - Capacitor WebView-safe document preview & download via openExternalOrBrowser in /documents
affects:
  - src/components/mobile/offline-sync-banner.tsx
  - src/components/mobile/location-onboarding-dialog.tsx
  - src/components/layout/app-shell.tsx
  - src/app/attendance/page.tsx
  - src/app/documents/page.tsx
tech-stack:
  added: []
  patterns:
    - Custom window event (`rami:location-queue-updated`) synchronizing IndexedDB queue state across OfflineSyncBanner and AttendancePage
    - Two-step shift-coupled GPS onboarding (`rami_location_onboarding_ack` in localStorage) before starting native/web background watcher
    - Platform-aware external browser opening (`@capacitor/browser` on native, `noopener,noreferrer` tab on web)
key-files:
  created:
    - src/components/mobile/offline-sync-banner.tsx
    - src/components/mobile/location-onboarding-dialog.tsx
  modified:
    - src/components/layout/app-shell.tsx
    - src/app/attendance/page.tsx
    - src/app/documents/page.tsx
key-decisions:
  - "Coupled background geolocation watcher strictly to active check-in state and stopped it on check-out, revocation (403), and unmount."
  - "Kept all interactive buttons at min-h-[44px] for Capacitor WebView touch ergonomics."
requirements-completed:
  - LOC-01
  - MOBL-01
  - MOBL-02
duration: ~5m
completed: 2026-12-24
---

# Phase 05 Plan 02: Mobile UI Wiring, Offline Sync Banner & Background GPS Summary

**Wired global offline/pending-sync banner, two-step shift-coupled background GPS onboarding, and Capacitor-safe document preview/download.**

## Performance

- **Duration:** ~5m
- **Completed:** 2026-12-24
- **Tasks:** 3/3 completed
- **Files created:** 2
- **Files modified:** 3

## Accomplishments

1. **Global Offline & Auto-Sync Banner (`src/components/mobile/offline-sync-banner.tsx` & `src/components/layout/app-shell.tsx`)**
   - Built `OfflineSyncBanner` using `shadcn/ui` `Badge` and `Button` (`min-h-[44px]`) with semantic amber/blue status styling from `05-UI-SPEC.md`.
   - Subscribed to `window` `online`/`offline` events, `rami:location-queue-updated` custom events, and `@capacitor/app` `appStateChange` (`isActive: true`) on native platforms to automatically flush IndexedDB queued pings via `flushOfflineLocationQueue()`.
   - Mounted `<OfflineSyncBanner />` inside `AppShell` directly above `<main>`.

2. **Two-Step Background GPS Onboarding & Shift-Coupled Watcher (`src/components/mobile/location-onboarding-dialog.tsx` & `src/app/attendance/page.tsx`)**
   - Created `LocationOnboardingDialog` with `shadcn/ui` `Dialog` and `Button` (`min-h-[44px]`) presenting the 3-bullet shift-coupled tracking disclosure (`Allow Shift Tracking` / `Continue Without Background GPS`).
   - Wired `startShiftLocationWatcher` and `stopShiftLocationWatcher` into `/attendance`: starts after check-in (gated by `rami_location_onboarding_ack`), stops on check-out, on `onRevoked`, or on unmount, and displays `Background GPS Active` / `Stopped` status with an `Enable Shift Tracking` action in the Field Location Telemetry card.

3. **Capacitor WebView-Safe Document Preview & Download (`src/app/documents/page.tsx`)**
   - Updated `handleDownload` to use `openExternalOrBrowser(res.downloadUrl)` when running on a native Capacitor platform.
   - Replaced the preview dialog's static `<a target="_blank">` link with a `min-h-[44px]` `Open in Browser` `Button` calling `openExternalOrBrowser(previewState.downloadUrl)`.

## Verification Results

All Gravitas verification gates passed with exit code 0 after the final edit:
- `npx tsc --noEmit` — passed (0 errors)
- `npm run lint` — passed (`No ESLint warnings or errors`)
- `npx vitest run` — passed (`8` test files, `54` tests passed)
- `npm run build` — passed (`18/18` static pages generated)

## Self-Check: PASSED

All artifacts exist, all acceptance criteria are met, and the full verification suite passed cleanly.
