# Phase 5: Capacitor Mobile Shell, Background GPS & Offline Resilience - Context

**Gathered:** 2026-12-24
**Status:** Ready for planning
**Mode:** Autonomous Smart Discuss (User Accepted Defaults)

<domain>
## Phase Boundary

Wrap the hosted Next.js 15 web app in Capacitor 8 (`LOC-01`, `MOBL-01`, `MOBL-02`):
- `capacitor.config.ts` using `server.url` (`NEXT_PUBLIC_APP_URL` / hosted HTTPS URL) and `webDir: "out"` with an offline `out/error.html` fallback (preserving Next.js API routes and SSR)
- Shift-coupled `@capacitor-community/background-geolocation` watcher with Android Foreground Service notification and two-step permission onboarding, falling back to browser geolocation on web
- Global offline/reconnect banner + `idb` auto-flush on `online` and `@capacitor/app` `appStateChange` resume
- Native file/PDF open & share helper (`@capacitor/browser`, `@capacitor/filesystem`, `@capacitor/share`) wired into `/documents` (and ready for Phase 10 PDF/Excel exports)

</domain>

<decisions>
## Implementation Decisions

### Capacitor Architecture
- **`server.url` Mode**: `capacitor.config.ts` configures `appId: "com.rami.ops"`, `appName: "Rami Operations"`, `webDir: "out"`, `server.url` from `CAPACITOR_SERVER_URL` (defaulting to `http://10.0.2.2:3000` in local dev or hosted HTTPS URL), `server.errorPath: "error.html"`, and `allowNavigation`.
- **Native Plugins**: `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios`, `@capacitor/app`, `@capacitor/browser`, `@capacitor/filesystem`, `@capacitor/share`, `@capacitor-community/background-geolocation`.
- **Safe Native Wrappers**: All Capacitor plugin imports are guarded by `Capacitor.isNativePlatform()` and dynamic/safe imports so Next.js SSR and desktop browsers never crash.

### Background GPS & Offline Resilience
- **Two-Step Permission Onboarding**: Before starting background tracking on mobile, show an explanatory `shadcn` `Dialog` ("Why Rami tracks location during your active shift") before requesting OS foreground -> background location permission.
- **Auto-Flush**: Listen to browser `window` `online` events and `@capacitor/app` `appStateChange` (`isActive === true`) to flush `idb` offline GPS queue to `/api/location/batch-sync`.

</decisions>

<canonical_refs>
## Canonical References

- `.planning/REQUIREMENTS.md` — `LOC-01`, `MOBL-01`, `MOBL-02`
- `.planning/research/STACK.md` & `.planning/research/PITFALLS.md` — Capacitor `server.url` architecture, Android 12+/14+ background location rules, and WebView PDF handling

</canonical_refs>

<deferred>
## Deferred Ideas

- App Store / Google Play signing & CI store release automation (post-v1 deployment)

</deferred>

---

*Phase: 05-capacitor-mobile-shell-background-gps-offline-resilience*
*Context gathered: 2026-12-24*
