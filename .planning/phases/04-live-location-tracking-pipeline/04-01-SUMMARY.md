# Phase 04-01 Summary: Live Location Redis Staging, Batch-Sync & Revoke APIs

**Completed:** 2026-12-24
**Status:** Complete

## Implemented

- **Dependencies (`package.json`, `package-lock.json`)**:
  - Installed `idb`, `leaflet`, `react-leaflet`, `@turf/turf`, and `@types/leaflet`.
- **Database Schema (`src/server/db/schema/location.ts`, `src/server/db/schema.ts`)**:
  - Added `trackingStatusEnum` (`ONLINE_TRACKING`, `STALE`, `OFFLINE`, `REVOKED`), `employeeLocations` (with unique `(employeeId, clientPingId)` idempotency index `employee_locations_employee_ping_idx` and `(employeeId, recordedAt)` index), and `employeeTrackingStatus`.
  - Pushed schema to Neon Postgres via `npx drizzle-kit push --force`.
- **Redis Telemetry, Validation & Offline Queue (`src/lib/redis.ts`, `src/server/lib/location-telemetry.ts`, `src/lib/location-queue.ts`)**:
  - Added `ACTIVE_FIELD_USERS_KEY`, `userLocationKey`, `locationStagingKey`, `trackingRevokedKey`, and `readLiveTelemetryFromRedis` to `src/lib/redis.ts`.
  - Implemented `validateCoordinate` and `classifyTrackingStatus` in `src/server/lib/location-telemetry.ts`.
  - Implemented IndexedDB (`idb`) offline queue (`enqueueLocationPing`, `getQueuedLocationPings`, `getQueuedLocationCount`, `removeQueuedLocationPings`, `stageOrQueueLocationPing`, `flushOfflineLocationQueue`) in `src/lib/location-queue.ts`.
- **API Routes, Atomic Batch-Sync & tRPC Router**:
  - Added `LOCATION_EMERGENCY_REVOKED` and `LOCATION_TRACKING_RESTORED` to `src/server/services/audit.ts`.
  - Implemented `drainStagedLocationsToDb` in `src/server/lib/location-sync.ts` using atomic `RENAME` -> `LRANGE` -> Postgres `ON CONFLICT DO NOTHING` -> `DEL` processing key only after DB insert succeeds.
  - Created `POST /api/location/stage`, `POST /api/location/batch-sync`, and `POST /api/location/emergency-revoke`.
  - Created `src/server/api/routers/location.ts` (`getLiveTeam`, `getRouteHistory`, `revokeTracking`, `restoreTracking`) and registered `location` in `src/server/api/root.ts`.
- **Tests (`tests/unit/location.test.ts`)**:
  - Added 8 unit tests covering coordinate validation, status badge classification, 403 revoke blocking on `/api/location/stage`, and atomic batch-sync idempotency & failure safety.

## Verification

- `npx drizzle-kit push --force`: exited 0 (`[✓] Changes applied`).
- `npx tsc --noEmit`: exited 0.
- `npm run lint`: exited 0 (`No ESLint warnings or errors`).
- `npx vitest run`: exited 0 (`7 passed (7)` test files, `49 passed (49)` tests including `tests/unit/location.test.ts` (8 tests)).
