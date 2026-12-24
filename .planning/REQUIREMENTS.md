# Requirements: Rami v1.1 — Production Hardening, Mobile Builds & E2E Verification

**Defined:** 2026-12-24
**Core Value:** Production-ready security, modular Capacitor-ready UI, and verified end-to-end reliability across Postgres, Redis, and Web/Mobile.

## v1.1 Requirements

### Production Hardening & Auth Restoration

- [ ] **HARD-01**: Enforce `DEMO_OPEN_ACCESS="false"` in production, reject default fallback `AUTH_JWT_SECRET` / `DATABASE_URL` when `NODE_ENV === "production"`, and require S3 object storage in production
- [ ] **HARD-02**: Add Upstash Redis sliding-window rate limiting on `POST /api/auth/login` and separate storage signing secret from session JWT secret
- [ ] **HARD-03**: Move hot GPS telemetry in `/api/location/stage` to Redis pipeline only (no Postgres write per ping) and use atomic Lua/lock draining in `drainStagedLocationsToDb`
- [ ] **HARD-04**: Add cursor/page pagination to `employees.list`, `documents.list`, and `location.getRouteHistory`, and push document expiry filtering to SQL

### UI/UX Polish, Modularization & Capacitor Native Builds

- [ ] **MOBX-01**: Refactor monolithic pages (`documents`, `admin/attendance`, `attendance`, `admin/roles`, `admin/live-map`, `admin/employees`) into modular feature components under `src/components/<feature>/`
- [ ] **MOBX-02**: Chunk offline IndexedDB GPS queue flushes into batches of 100–250 points with incremental deletion on acknowledgment
- [ ] **MOBX-03**: Configure release-mode `https://` enforcement for `CAPACITOR_SERVER_URL` and verify `npx cap sync` for Android & iOS

### Live Integration & E2E Playwright Test Suite

- [ ] **E2E-01**: Add live Neon Postgres & Upstash Redis integration tests covering schema constraints, RBAC cache invalidation, and atomic location batch-sync
- [ ] **E2E-02**: Add Playwright E2E tests covering login, attendance check-in/out, CRM lead-to-customer conversion, fleet logging, loans/shares, payroll finalization, and report exports
- [ ] **E2E-03**: Add `favicon.ico` / app icons and verify zero console/network errors across all 15 routes

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| HARD-01..04 | Phase 11 | Pending |
| MOBX-01..03 | Phase 12 | Pending |
| E2E-01..03 | Phase 13 | Pending |
