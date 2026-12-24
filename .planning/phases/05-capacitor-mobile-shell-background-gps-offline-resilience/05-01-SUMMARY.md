---
phase: 05-capacitor-mobile-shell-background-gps-offline-resilience
plan: 01
subsystem: mobile-shell
tags: [capacitor, background-geolocation, offline, files, vitest]
requires: []
provides:
  - capacitor.config.ts
  - out/error.html
  - src/lib/mobile/capacitor-location.ts
  - src/lib/mobile/capacitor-files.ts
  - tests/unit/mobile.test.ts
affects:
  - package.json
  - package-lock.json
tech-stack:
  added:
    - "@capacitor/core@^8.4.2"
    - "@capacitor/cli@^8.4.2"
    - "@capacitor/android@^8.4.2"
    - "@capacitor/ios@^8.5.2"
    - "@capacitor/app@^8.1.2"
    - "@capacitor/browser@^8.0.0"
    - "@capacitor/filesystem@^8.0.0"
    - "@capacitor/share@^8.0.0"
    - "@capacitor-community/background-geolocation@^1.2.26"
  patterns:
    - "server.url Capacitor WebView wrapper with offline out/error.html fallback"
    - "SSR-safe native platform guards via Capacitor.isNativePlatform() and dynamic imports"
    - "Shift-coupled location watcher with automatic stop on 403 revoked status"
key-files:
  created:
    - capacitor.config.ts
    - out/error.html
    - src/lib/mobile/capacitor-location.ts
    - src/lib/mobile/capacitor-files.ts
    - tests/unit/mobile.test.ts
  modified:
    - package.json
    - package-lock.json
key-decisions:
  - "Pinned @capacitor/browser, @capacitor/filesystem, and @capacitor/share to ^8.0.0 to match @capacitor/core@^8.4.2 peer dependency."
  - "Used type LocationPingEvent = StagePingResult & { ... } instead of interface extends to compose cleanly with the StagePingResult union."
metrics:
  tests_passed: 54
  test_files_passed: 8
  completed_at: "2026-12-24"
---

# Phase 05 Plan 01: Capacitor 8 Shell, Background GPS Watcher & Native File Bridge Summary

## What Was Built

1. **Capacitor 8 Packages & Configuration (`package.json`, `capacitor.config.ts`, `out/error.html`)**
   - Installed `@capacitor/core`, `@capacitor/app`, `@capacitor/browser`, `@capacitor/filesystem`, `@capacitor/share`, `@capacitor-community/background-geolocation`, and dev dependencies `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios` (all Capacitor 8 compatible).
   - Added `cap:sync`, `cap:open:android`, and `cap:open:ios` scripts to `package.json`.
   - Created `capacitor.config.ts` with `appId: "com.rami.ops"`, `appName: "Rami Operations"`, `webDir: "out"`, `server.url` from `CAPACITOR_SERVER_URL ?? NEXT_PUBLIC_APP_URL ?? "http://10.0.2.2:3000"`, `server.errorPath: "error.html"`, `androidScheme: "https"`, and `allowNavigation` restricted to the configured server hostname.
   - Created self-contained `out/error.html` offline fallback page with a 44px `Retry Connection` button.

2. **Shift-Coupled Background Location Watcher (`src/lib/mobile/capacitor-location.ts`)**
   - Implemented `isNativePlatform()`, `startShiftLocationWatcher()`, `stopShiftLocationWatcher()`, and `getShiftLocationWatcherState()`.
   - Uses `@capacitor-community/background-geolocation` on native platforms and throttled `navigator.geolocation.watchPosition` on web.
   - Stages pings via `stageOrQueueLocationPing`, dispatches `rami:location-queue-updated`, and automatically stops the active watcher + invokes `onRevoked` when `/api/location/stage` returns `403` (`status === "revoked"`).

3. **Native Browser & File Bridge (`src/lib/mobile/capacitor-files.ts`)**
   - Implemented `sanitizeFileName()` to strip path-traversal and unsafe characters before writing to `Directory.Cache`.
   - Implemented `openExternalOrBrowser()` using `@capacitor/browser` on native and `window.open(..., "_blank", "noopener,noreferrer")` on web.
   - Implemented `saveAndShareFile()` using `@capacitor/filesystem` + `@capacitor/share` on native and `Blob` + `<a download>` on web.

4. **Unit Tests (`tests/unit/mobile.test.ts`)**
   - Added 5 Vitest unit tests covering `sanitizeFileName`, `openExternalOrBrowser` web fallback, `startShiftLocationWatcher` / `stopShiftLocationWatcher` lifecycle, automatic stop on `revoked` status, and `flushOfflineLocationQueue` 200 OK vs network failure behavior.

## Verification

- `npx tsc --noEmit` — passed (exit code 0)
- `npm run lint` — passed (`No ESLint warnings or errors`, exit code 0)
- `npx vitest run` — passed (`8` test files, `54` tests passed, exit code 0)

## Next Steps

- Execute Plan `05-02` to wire the two-step permission onboarding dialog, global offline/reconnect banner (`idb` auto-flush on `online` and `@capacitor/app` `appStateChange`), and `/documents` native file integration.
