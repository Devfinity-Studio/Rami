---
phase: 04-live-location-tracking-pipeline
plan: 02
subsystem: ui, maps, telemetry
tags: [react-leaflet, next-dynamic, trpc, idb, shadcn-ui, rbac]
requires:
  - phase: 04-live-location-tracking-pipeline
    provides: Location router, Redis staging, batch-sync, and IndexedDB offline queue (04-01)
provides:
  - Live Field View navigation item in AppShell gated on location.canView && scope === "all"
  - Client-only LiveTeamMap component (react-leaflet) supporting live markers and route playback
  - /admin/live-map page with KPI summary cards, 30s auto-refresh, Emergency Revoke/Restore, and Route History Playback
  - /attendance Field Location Telemetry panel for staging live pings and flushing queued points
affects: [05-payroll, 06-fleet]
tech-stack:
  added: []
  patterns: [next/dynamic client-only Leaflet wrapper, 30s tRPC polling, offline queue flush on checkout]
key-files:
  created:
    - src/components/maps/live-team-map.tsx
    - src/app/admin/live-map/page.tsx
  modified:
    - src/components/layout/app-shell.tsx
    - src/app/attendance/page.tsx
key-decisions:
  - "Loaded LiveTeamMap strictly via next/dynamic(..., { ssr: false }) so Leaflet never accesses window during SSR."
  - "Used shadcn/ui primitives (Card, Tabs, Table, Select, Dialog, Badge, Button, Input, Textarea) with min-h-[44px] touch targets."
  - "Triggered best-effort flushOfflineLocationQueue() + /api/location/batch-sync on check-out in /attendance so staged points persist immediately."
requirements-completed: [LOC-02, LOC-03, LOC-04, LOC-05, LOC-06]
duration: 4min
completed: 2026-12-24
---

# Phase 4 Plan 2: Live Field View Map, Route Playback & Web Live-Ping Panel Summary

**Built the client-only `react-leaflet` Live Field View (`/admin/live-map`), Emergency Revoke/Restore workflow, Historical Route Playback with `@turf/turf` distance, and `/attendance` live-ping testing panel.**

## Accomplishments

- **AppShell Navigation (`src/components/layout/app-shell.tsx`):** Wired `Live Field View` (`/admin/live-map`, `MapPin` icon) gated on `requiredModule: "location"` and `requiredScope: "all"`.
- **Client-Only Map Component (`src/components/maps/live-team-map.tsx`):** Created `LiveTeamMap` (`"use client"`) using `react-leaflet` (`MapContainer`, `TileLayer`, `CircleMarker`, `Polyline`, `Popup`, `useMap`) supporting both `live` status-colored employee markers and `route` polyline + waypoint playback.
- **Admin Live Map Page (`src/app/admin/live-map/page.tsx`):** Implemented KPI summary cards (`Active Online`, `Stale (>5m)`, `Offline`, `Revoked`), `Live Field View` tab with 30s `refetchInterval`, manual `Refresh Now`, status/search filters, desktop `Table` + mobile `Card` roster, Emergency `Revoke Tracking` `Dialog` + `Restore Tracking`, and `Route History Playback` tab with employee/date filters and Turf-computed distance.
- **Attendance Live-Ping Panel (`src/app/attendance/page.tsx`):** Added the `Field Location Telemetry` card when checked in (with `location.canCreate`) supporting `Send Live Ping`, `Sync Staged Points`, and automatic flush on check-out.

## Verification

Full Gravitas verification gate passed with exit code 0:

- `npx tsc --noEmit` — 0 errors
- `npm run lint` — `✔ No ESLint warnings or errors`
- `npx vitest run` — 7 test files passed (49 tests total)
- `npm run build` — production build succeeded (`/admin/live-map` and `/attendance` compiled and prerendered cleanly)

## Self-Check: PASSED
