# Phase 4: Live Location Tracking Pipeline (`virat-crm` Pattern) - Context

**Gathered:** 2026-12-24
**Status:** Ready for planning
**Mode:** Autonomous Smart Discuss (User Accepted Defaults)

<domain>
## Phase Boundary

Implement the `virat-crm`-pattern live location pipeline (`LOC-02`..`LOC-06`):
- IndexedDB (`idb`) offline coordinate buffering + `/api/location/stage` Redis live telemetry & staging
- `/api/location/batch-sync` atomic Redis-to-Postgres drain (every 4h window or on punch-out)
- `/api/location/emergency-revoke` instant admin tracking lockout without destroying auth
- `/admin/live-map` Leaflet Live Field View (`react-leaflet`, `ssr: false`) with live status badges (`ONLINE_TRACKING`, `STALE`, `OFFLINE`, `REVOKED`) and historical route playback by employee & date

</domain>

<decisions>
## Implementation Decisions

### Redis Telemetry & Batch-Sync (`virat-crm` Pattern)
- **Live Telemetry Keys**: `user:loc:<userId>` (JSON payload, 900s TTL), `ACTIVE_FIELD_USERS` set, `sync:staging:<userId>` list (48h TTL), `tracking:revoked:<userId>` flag.
- **Staging (`/api/location/stage`)**: Authenticates via `getAuthContext(request)`, checks `tracking:revoked:<userId>` (returns `403` if revoked), filters invalid/impossible coordinates, updates `user:loc:<userId>` + `ACTIVE_FIELD_USERS`, and appends to `sync:staging:<userId>`.
- **Atomic Batch-Sync (`/api/location/batch-sync`)**: Drains `sync:staging:<userId>` atomically using `RENAME` to a processing key (or Lua script) + merges any client offline `idb` points, inserts into `employee_locations` with `ON CONFLICT DO NOTHING` idempotency (`clientPingId` / `(employeeId, recordedAt)`), and deletes the processing key only after Postgres commit succeeds.
- **Emergency Revoke (`/api/location/emergency-revoke`)**: Requires `location.canEdit` (`all` scope); sets `tracking:revoked:<userId>`, updates `employee_tracking_status` in Postgres, and records `LOCATION_EMERGENCY_REVOKED` in `audit_logs`.

### Live Field View & Route Playback
- **Map Library**: `leaflet ^1.9.4` + `react-leaflet ^5.0.0` + `@turf/turf ^7.3.5` loaded via `next/dynamic(..., { ssr: false })` inside `shadcn/ui` cards/tabs.
- **Status Classification**: `ONLINE_TRACKING` (< 5 min), `STALE` (5–30 min), `OFFLINE` (> 30 min or punched out), `REVOKED`.

</decisions>

<canonical_refs>
## Canonical References

- `.planning/REQUIREMENTS.md` — `LOC-02`, `LOC-03`, `LOC-04`, `LOC-05`, `LOC-06`
- `.planning/research/ARCHITECTURE.md` & `.planning/research/PITFALLS.md` — Atomic batch-sync & accuracy filtering

</canonical_refs>

<deferred>
## Deferred Ideas

- Native `@capacitor-community/background-geolocation` & two-step mobile permissions (Phase 5)

</deferred>

---

*Phase: 04-live-location-tracking-pipeline*
*Context gathered: 2026-12-24*
