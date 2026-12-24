---
phase: 01-foundation-auth-dynamic-rbac-gravitas-verification-harness
plan: 03
subsystem: rbac-trpc-admin-roles
tags: [rbac, trpc, redis, audit-log, shadcn, admin-ui]
requires:
  - "01-02"
provides:
  - "Dynamic RBAC engine (getRolePermissions, hasPermission, requirePermission, invalidateRolePermissions)"
  - "tRPC v11 server/client setup with protectedProcedure and permissionProcedure"
  - "RBAC-gated roles router (list, getById, create, update, clone, delete)"
  - "/admin/roles Permission Matrix Editor UI"
affects:
  - src/server/auth/rbac.ts
  - src/server/api/trpc.ts
  - src/server/api/routers/roles.ts
  - src/server/api/root.ts
  - src/app/api/trpc/[trpc]/route.ts
  - src/app/api/auth/me/route.ts
  - src/lib/trpc/client.tsx
  - src/app/layout.tsx
  - src/app/admin/roles/page.tsx
  - tests/unit/rbac.test.ts
tech-stack:
  added:
    - "shadcn/ui table, dialog, select, switch, checkbox"
  patterns:
    - "tRPC v11 permissionProcedure(module, action) middleware"
    - "Synchronous Redis cache invalidation (cache:role_permissions:<roleId>) on role mutations"
key-files:
  created:
    - src/server/auth/rbac.ts
    - src/server/api/trpc.ts
    - src/server/api/routers/roles.ts
    - src/server/api/root.ts
    - src/app/api/trpc/[trpc]/route.ts
    - src/lib/trpc/client.tsx
    - src/app/admin/roles/page.tsx
    - src/components/ui/table.tsx
    - src/components/ui/dialog.tsx
    - src/components/ui/select.tsx
    - src/components/ui/switch.tsx
    - src/components/ui/checkbox.tsx
    - tests/unit/rbac.test.ts
  modified:
    - src/app/api/auth/me/route.ts
    - src/app/layout.tsx
key-decisions:
  - "Reused getRolePermissions from src/server/auth/rbac.ts inside src/app/api/auth/me/route.ts to eliminate duplicated permission matrix resolution logic."
  - "Wrapped Redis reads/writes in try/catch inside getRolePermissions so Postgres fallback remains resilient even if Redis throws."
patterns-established:
  - "All tRPC mutations on roles call invalidateRolePermissions(roleId) synchronously and recordAuditEvent with actorId and metadata."
  - "System roles (isSystem === true) and roles with assigned users (assignedCount > 0) are blocked from deletion with TRPCError CONFLICT."
requirements-completed: [AUTH-03, AUTH-05]
completed: 2026-12-24
---

# Phase 01 Plan 03: Dynamic RBAC, tRPC Roles Router & `/admin/roles` Matrix Summary

Implemented the dynamic RBAC permission engine with Redis caching and synchronous invalidation, tRPC v11 server/client infrastructure with `permissionProcedure`, the full `roles` router, and the responsive `/admin/roles` Permission Matrix Editor UI.

## Accomplishments

- **Dynamic RBAC Engine ([`src/server/auth/rbac.ts`](file:///e:/work/Rami/src/server/auth/rbac.ts))**:
  - Implemented `getRolePermissions(roleId)` with `cache:role_permissions:<roleId>` Redis caching (300s TTL), Postgres `role_permissions` fallback, and default-deny (`false` / `"own"`) matrix construction.
  - Implemented `hasPermission`, `requirePermission(authContext, module, action)` (returning `{ allowed, user, ctx, permissions, scope }` or throwing `RbacError` 401/403), and `invalidateRolePermissions(roleId)`.
  - Updated [`src/app/api/auth/me/route.ts`](file:///e:/work/Rami/src/app/api/auth/me/route.ts) to reuse `getRolePermissions`.
- **tRPC v11 & Roles Router**:
  - Created [`src/server/api/trpc.ts`](file:///e:/work/Rami/src/server/api/trpc.ts) with `createTRPCContext`, `protectedProcedure`, and `permissionProcedure(module, action)`.
  - Created [`src/server/api/routers/roles.ts`](file:///e:/work/Rami/src/server/api/routers/roles.ts) implementing `list`, `getById`, `create`, `update`, `clone`, and `delete` with DB transactions, synchronous `invalidateRolePermissions`, `recordAuditEvent` logging, and `CONFLICT` guards preventing deletion of system roles or roles with assigned employees.
  - Wired [`src/server/api/root.ts`](file:///e:/work/Rami/src/server/api/root.ts), [`src/app/api/trpc/[trpc]/route.ts`](file:///e:/work/Rami/src/app/api/trpc/[trpc]/route.ts), [`src/lib/trpc/client.tsx`](file:///e:/work/Rami/src/lib/trpc/client.tsx), and mounted `TRPCReactProvider` in [`src/app/layout.tsx`](file:///e:/work/Rami/src/app/layout.tsx).
- **`/admin/roles` Permission Matrix UI ([`src/app/admin/roles/page.tsx`](file:///e:/work/Rami/src/app/admin/roles/page.tsx))**:
  - Installed `shadcn` `table`, `dialog`, `select`, `switch`, and `checkbox` primitives.
  - Built responsive Role List (`Table` on desktop, `Card` stack on mobile), Permission Matrix Editor across all 10 modules (`View`, `Create`, `Edit`, `Delete`, `Export` `Switch` toggles + `Own`/`All` `Select` with `min-h-[44px]` touch targets), unsaved-changes guard, and Create/Clone/Delete dialogs matching `01-UI-SPEC.md` copywriting.
- **Unit Tests ([`tests/unit/rbac.test.ts`](file:///e:/work/Rami/tests/unit/rbac.test.ts))**:
  - Added 11 unit tests covering `hasPermission`, `getRolePermissions` (cache hit, miss, Redis error fallback), `requirePermission` (401/403/allow), `invalidateRolePermissions`, and `roles` router cache invalidation & deletion guards.

## Verification

- `npx tsc --noEmit`: exit code 0
- `npm run lint`: exit code 0 (no ESLint warnings or errors)
- `npx vitest run`: exit code 0 (3 test files, 24 tests passed)
- `npm run build`: exit code 0 (compiled and generated static/dynamic routes including `/admin/roles` and `/api/trpc/[trpc]`)
