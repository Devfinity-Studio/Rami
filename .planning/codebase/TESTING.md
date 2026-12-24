# Testing Patterns

**Analysis Date:** 2026-12-24

## Test Framework

**Runner:**
- Vitest `^4.1.7` (observed `v4.1.12` on execution)
- Config: `vitest.config.ts` (sets `environment: "node"`, resolves `@` alias to `./src`, includes `tests/**/*.test.ts` and `src/**/*.test.ts`)

**Assertion Library:**
- Vitest built-in `expect`

**Run Commands:**
```bash
npm test              # Run all tests once (vitest run)
npm run test:watch    # Run Vitest in watch mode (vitest)
npm run check         # Run ESLint + TypeScript typecheck (next lint && tsc --noEmit)
```

## Test File Organization

**Location:**
- Unit and route-handler tests are centralized in `tests/unit/` rather than co-located in `src/`

**Naming:**
- Domain-grouped `<domain>.test.ts` files matching backend/client feature areas:
  - `tests/unit/attendance.test.ts`
  - `tests/unit/audit.test.ts`
  - `tests/unit/auth.test.ts`
  - `tests/unit/documents.test.ts`
  - `tests/unit/location.test.ts`
  - `tests/unit/mobile.test.ts`
  - `tests/unit/rbac.test.ts`
  - `tests/unit/smoke.test.ts`

**Structure:**
```text
tests/
└── unit/
    ├── attendance.test.ts
    ├── audit.test.ts
    ├── auth.test.ts
    ├── documents.test.ts
    ├── location.test.ts
    ├── mobile.test.ts
    ├── rbac.test.ts
    └── smoke.test.ts
```

## Test Structure

**Suite Organization:**
```typescript
import { beforeEach, describe, expect, it, vi } from "vitest";

// 1. Hoisted mock functions (when mocking modules)
const { mockGetCachedJson, mockDbWhere } = vi.hoisted(() => ({
  mockGetCachedJson: vi.fn(),
  mockDbWhere: vi.fn(),
}));

// 2. Module mocks via vi.mock(...)
vi.mock("@/lib/redis", () => ({ ... }));
vi.mock("@/server/db", () => ({ ... }));

// 3. Imports of modules under test AFTER vi.mock declarations
import { getRolePermissions } from "@/server/auth/rbac";

describe("RBAC engine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns cached matrix on Redis hit without querying DB", async () => {
    // Arrange -> Act -> Assert
  });
});
```

**Patterns:**
- Reset all mocks before each test with `beforeEach(() => { vi.clearAllMocks(); })`
- Restore global stubs (`window`, `navigator`, `CustomEvent`) in `afterEach` with `vi.unstubAllGlobals()` when testing browser/Capacitor helpers (`tests/unit/mobile.test.ts`)
- Define reusable sample constants at the top of the suite (e.g., `SAMPLE_USER` in `tests/unit/rbac.test.ts`)

## Mocking

**Framework:** Vitest `vi.mock`, `vi.hoisted`, `vi.fn`, and `vi.stubGlobal`

**Patterns:**
```typescript
// Hoist mock handles before vi.mock factories (src/tests/unit/rbac.test.ts, audit.test.ts)
const { mockDbWhere, mockDbInsertReturning } = vi.hoisted(() => ({
  mockDbWhere: vi.fn(),
  mockDbInsertReturning: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => {
          const promise = mockDbWhere();
          return {
            limit: () => promise,
            then: (onFulfilled, onRejected) =>
              Promise.resolve(promise).then(onFulfilled, onRejected),
          };
        },
      }),
    }),
  },
}));
```
- **Important Vitest caveat:** Avoid `vi.mock("@/lib/redis", async (importOriginal) => ...)` if `@upstash/redis` cannot be resolved in the test environment; prefer full factory mocks (`vi.mock("@/lib/redis", () => ({ ... }))` as used in `tests/unit/rbac.test.ts` and `tests/unit/auth.test.ts`). Currently `tests/unit/location.test.ts` and `tests/unit/smoke.test.ts` fail suite loading because they call `importOriginal` on `@/lib/redis` which imports `@upstash/redis`.

**What to Mock:**
- Database client (`@/server/db`) using chainable `select`/`insert`/`update`/`delete`/`transaction` stubs
- Redis cache helpers (`@/lib/redis`)
- Audit service (`@/server/services/audit`) when testing auth/RBAC/router side effects
- Native/browser APIs (`@capacitor/core`, `idb`, `window`, `navigator`) when running in `environment: "node"` (`tests/unit/mobile.test.ts`)

**What NOT to Mock:**
- Pure domain calculation modules (`@/server/lib/attendance-summary`, `validateCoordinate`, `classifyTrackingStatus`, `sanitizeFileName`)
- Real cryptographic helpers (`hashPassword`, `verifyPassword`, `signAuthToken`, `verifyAuthToken` in `tests/unit/auth.test.ts`)

## Fixtures and Factories

**Test Data:**
- Inline constants (`SAMPLE_USER`) and inline object literals per test case rather than a separate fixtures directory
- Deterministic ISO timestamps (e.g., `new Date("2026-12-24T09:15:00.000Z")`) and deterministic UUIDs (e.g., `"11111111-1111-4111-8111-111111111111"`)

**Location:**
- Defined directly inside each `tests/unit/*.test.ts` file; no shared test-helper directory exists

## Coverage

**Requirements:** None enforced in `vitest.config.ts` or `package.json` scripts

**View Coverage:**
```bash
npx vitest run --coverage
```

## Test Types

**Unit Tests:**
- Pure business math and validation (`tests/unit/attendance.test.ts`, `tests/unit/mobile.test.ts`)
- RBAC permission matrix evaluation and caching (`tests/unit/rbac.test.ts`)
- Password hashing and JWT signing/verification (`tests/unit/auth.test.ts`)

**Integration Tests:**
- tRPC router procedures invoked directly via `appRouter.createCaller(...)` with mocked DB/Redis (`tests/unit/rbac.test.ts`, `tests/unit/audit.test.ts`, `tests/unit/documents.test.ts`)
- Next.js App Router API route handlers (`POST` / `GET`) invoked directly with standard `Request` objects (`tests/unit/location.test.ts`, `tests/unit/auth.test.ts`, `tests/unit/smoke.test.ts`)

**E2E Tests:**
- Not used

## Common Patterns

**Async Testing:**
```typescript
it("computes and returns summary", async () => {
  const res = await stagePost(req);
  expect(res.status).toBe(403);
  const json = (await res.json()) as { code: string };
  expect(json.code).toBe("TRACKING_REVOKED");
});
```

**Error Testing:**
```typescript
// Synchronous throw assertion (tests/unit/attendance.test.ts)
expect(() => parseShiftMinutes("25:00")).toThrow();

// Async rejection / RBAC error assertion (tests/unit/rbac.test.ts)
await expect(requirePermission(null, "attendance", "view")).rejects.toThrow(
  RbacError,
);
```

---

*Testing analysis: 2026-12-24*
