# Walking Skeleton — Rami Workforce, Fleet & CRM Operations Platform

**Phase:** 1
**Generated:** 2026-12-24

## Capability Proven End-to-End

> An authenticated admin or employee can load the Next.js 15 app, verify live Neon Postgres + Upstash Redis connectivity via `/api/health` and the home status card, sign in via email/password (`HttpOnly` cookie + Bearer JWT), manage dynamic RBAC roles and employee accounts with immediate Redis cache invalidation, and inspect security audit events.

## Architectural Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Framework | Next.js 15 App Router (`^15.2.3`) + React 19 (`^19.3.1`), NO `output: "export"` | Preserves SSR, Route Handlers (`/api/auth/*`, `/api/trpc/*`, `/api/health`), and Capacitor `server.url` compatibility for Phase 5. |
| Data layer | Neon Postgres (`@neondatabase/serverless` + `postgres` with `prepare: !usesPooler`) + Drizzle ORM (`^0.41.0`) | Type-safe SQL schema, PgBouncer pooler compatibility, and ACID transactions for financial/RBAC ledgers. |
| Cache & Live Telemetry | Upstash Redis (`@upstash/redis ^1.41.1`) with graceful fallback | Sub-millisecond RBAC permission matrix caching (`cache:role_permissions:<roleId>`) and user context revocation (`cache:user_ctx:<userId>`), ready for Phase 4 GPS staging. |
| API Layer | tRPC v11 (`^11.17.0`) + `zod` + `superjson` + Next.js Route Handlers | End-to-end type safety between Next.js backend and React UI; Route Handlers for auth cookies and future native GPS endpoints. |
| Auth & RBAC | `jose` HS256 JWT (`rami_session` `HttpOnly` cookie + `Authorization: Bearer` fallback) + `bcryptjs` + `tokenVersion` | Works identically in browser, Capacitor WebView, and native background HTTP plugins; immediate revocation on suspend. |
| UI System | Tailwind CSS v4 + `shadcn/ui` + `@aceternity` registry (`components.json`) | Consistent New York/Slate design system with 44px mobile touch targets and zero custom UI unless absent from both libraries. |
| Verification Harness | Gravitas `.gravitas/sessions/phase-1/contract.json` + Vitest `^4.1.7` + `eslint-plugin-drizzle` | Enforces `tsc --noEmit`, `next lint`, `vitest run`, and `next build` on every phase. |
| Directory layout | `src/app/*` (routes/API), `src/server/*` (db, auth, api, services), `src/components/*` (ui, layout), `tests/unit/*` | Clean separation of server-only DB/auth logic and client UI components. |

## Stack Touched in Phase 1

- [x] Project scaffold (Next.js 15, TypeScript strict, Tailwind v4, ESLint + `eslint-plugin-drizzle`, Vitest, `shadcn` + `@aceternity`)
- [x] Routing — `/`, `/login`, `/admin/roles`, `/admin/employees`, `/admin/audit-log`, `/api/health`, `/api/auth/*`, `/api/trpc/*`
- [x] Database — Neon Postgres schema pushed via `npx drizzle-kit push`, seeded `Super Admin` + admin user, real read/write via `/api/health` and auth/RBAC/audit flows
- [x] UI — Interactive system status check, login form, responsive app shell, RBAC permission matrix editor, employee directory, and audit log feed
- [x] Verification — Gravitas `contract.json` + Vitest unit suites + `tsc --noEmit` + `npm run lint` + `npm run build`

## Out of Scope (Deferred to Later Slices)

- Employee Document Vault & S3 presigned URLs (Phase 2)
- Daily Attendance GPS check-in/out & shift overrides (Phase 3)
- Live Location Redis staging, 4h batch-sync & Leaflet Live Field View (Phase 4)
- Capacitor 8 native wrapper, background geolocation & offline `idb` queue (Phase 5)
- Lead & Customer CRM (Phase 6), Fleet & Fuel Calculator (Phase 7), Loans & Shares (Phase 8), Payroll & Payslips (Phase 9), Reports & Exports (Phase 10)

## Subsequent Slice Plan

Each later phase adds one vertical slice on top of this skeleton without altering its architectural decisions:

- Phase 2: Employee Document Vault (private S3 presigned uploads/downloads + expiry alerts)
- Phase 3: Daily Attendance & Shift Management (GPS check-in/out + admin overrides)
- Phase 4: Live Location Tracking Pipeline (Redis staging + atomic Postgres batch-sync + Leaflet)
- Phase 5: Capacitor Mobile Shell, Background GPS & Offline Resilience
- Phase 6: Lead & Customer Manager (CRM)
- Phase 7: Fleet, Mileage & Fuel Calculator
- Phase 8: Loans & Percentage Shares Ledgers
- Phase 9: Payroll Engine & Payslips
- Phase 10: Cross-Module Reports & Exports
