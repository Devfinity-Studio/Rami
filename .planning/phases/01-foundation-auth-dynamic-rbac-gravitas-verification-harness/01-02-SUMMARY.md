---
phase: 01-foundation-auth-dynamic-rbac-gravitas-verification-harness
plan: 02
subsystem: auth-and-shell
tags: [auth, jwt, bcryptjs, nextjs, shadcn, app-shell, vitest]
provides:
  - Dual-mode JWT + HttpOnly cookie authentication (`src/server/auth/jwt.ts`, `src/server/auth/password.ts`, `src/server/auth/context.ts`)
  - Auth API endpoints (`/api/auth/login`, `/api/auth/logout`, `/api/auth/me`)
  - Mobile-first `/login` page and responsive `AppShell` (`src/components/layout/app-shell.tsx`)
  - Unit tests for auth, JWT, tokenVersion revocation, and auth endpoints (`tests/unit/auth.test.ts`)
affects: [01-03, 01-04]
requirements-completed: [AUTH-01, AUTH-02]
completed: 2026-12-24
---

# Phase 1 Plan 02: Dual-Mode Auth, Login UI & Responsive App Shell Summary

## What Was Built

1. **Dual-Mode Auth Core (`src/server/auth/`)**
   - `src/server/auth/password.ts`: `hashPassword` and `verifyPassword` using `bcryptjs` (cost 12).
   - `src/server/auth/jwt.ts`: `signAuthToken`, `verifyAuthToken`, `AUTH_COOKIE_NAME` (`rami_session`), and `AUTH_TOKEN_TTL_SECONDS` (7 days) using `jose` HS256.
   - `src/server/auth/context.ts`: `extractAuthToken` (preferring `Authorization: Bearer <token>`, falling back to `rami_session` cookie), `getAuthContext` (with Redis `cache:user_ctx:<userId>` 300s cache + Postgres fallback, enforcing `status === "ACTIVE"` and `tokenVersion === payload.tv`), and `invalidateUserContext`.

2. **Auth Route Handlers (`src/app/api/auth/`)**
   - `POST /api/auth/login`: Validates email/password with `zod` and `bcryptjs`, normalizes email, updates `lastLoginAt`, logs `LOGIN_SUCCESS`/`LOGIN_FAILED` to `audit_logs`, sets `HttpOnly` `SameSite=Lax` `rami_session` cookie, and returns `{ token, user }`.
   - `POST /api/auth/logout`: Clears the `rami_session` cookie.
   - `GET /api/auth/me`: Resolves authenticated user context and role permission matrix (`cache:role_permissions:<roleId>` + Postgres fallback) or returns `401`.

3. **Login UI & Responsive App Shell**
   - Added `shadcn/ui` primitives: `input`, `label`, `sheet`, `separator`, `dropdown-menu`. (`@aceternity/background-beams` returned HTTP 406 from registry, so `shadcn` `Card` surface was used per plan fallback.)
   - `src/app/login/page.tsx`: Centered `max-w-[400px]` `Card`, safe-area inset padding, `44px` minimum touch targets, password visibility toggle with `aria-label`, exact UI-SPEC error banner copy, and loading/disabled submit state.
   - `src/components/layout/app-shell.tsx`: Desktop `240px` left sidebar + top bar with user `DropdownMenu` and `Sign Out`; mobile `56px` header with `Sheet` drawer trigger (`aria-label="Open navigation menu"`) and `64px` fixed bottom navigation with safe-area bottom inset. Nav items filter dynamically by `canView`.
   - `src/app/page.tsx`: Wrapped in `AppShell`, displaying authenticated user profile, permitted modules, and the `/api/health` probe.

4. **Verification**
   - `tests/unit/auth.test.ts`: 9 unit tests covering password hashing, JWT round-trip/tamper/expiry, `extractAuthToken`, `getAuthContext` (cache hit, `SUSPENDED` rejection, `tokenVersion` mismatch), `invalidateUserContext`, `/api/auth/login`, and `/api/auth/me`.
   - `npx tsc --noEmit`: Passed (exit code 0)
   - `npm run lint`: Passed (exit code 0, 0 warnings/errors)
   - `npx vitest run`: Passed (2 test files, 13 tests)
   - `npm run build`: Passed (exit code 0)
