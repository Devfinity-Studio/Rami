# Phase 02 Plan 01: Document Vault Schema, Storage Service & tRPC Router Summary

**Executed:** 2026-12-24
**Status:** Complete

## One-Liner

Implemented the `employee_documents` Postgres schema, S3 presigned URL + local HMAC-signed fallback storage layer, RBAC-scoped `documents` tRPC router with versioning & expiry bucketing, and unit tests.

## What Was Built

1. **S3 SDK & Environment Configuration**
   - Installed `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`.
   - Added optional `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` defaults in [`src/env.ts`](src/env.ts) and placeholders in [`.env.example`](.env.example).
   - Added `.rami-local-storage/` to [`.gitignore`](.gitignore) for dev fallback uploads.

2. **Documents Database Schema (`employee_documents`)**
   - Created [`src/server/db/schema/documents.ts`](src/server/db/schema/documents.ts) with `DOCUMENT_CATEGORIES`, `documentCategoryEnum`, and `employeeDocuments` table (`employeeId`, `uploadedById`, `category`, `fileName`, `storageKey`, `mimeType`, `fileSizeBytes`, `version`, `isLatest`, `replacedById`, `issuedAt`, `expiresAt`, `notes`, timestamps, and indexes).
   - Re-exported from [`src/server/db/schema.ts`](src/server/db/schema.ts) and pushed to Neon Postgres via `npx drizzle-kit push --force`.

3. **Storage Helper & Local Dev Fallback**
   - Created [`src/server/lib/storage.ts`](src/server/lib/storage.ts) enforcing allowed MIME types (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`) and max 10 MB size (`validateDocumentUpload`), 300s presigned PUT URLs, 120s presigned GET URLs, and deterministic UTC expiry classification (`classifyExpiryBucket`, `getDaysUntilExpiry`).
   - Created [`src/app/api/documents/local/[key]/route.ts`](src/app/api/documents/local/[key]/route.ts) providing HS256 `jose` token-verified `PUT`/`GET` endpoints scoped under `.rami-local-storage/` with path-traversal and payload-size checks when S3 env vars are unconfigured.

4. **Documents tRPC Router & Audit Events**
   - Extended `AuditAction` in [`src/server/services/audit.ts`](src/server/services/audit.ts) with `DOCUMENT_UPLOADED`, `DOCUMENT_REPLACED`, `DOCUMENT_DELETED`, and `DOCUMENT_DOWNLOADED`.
   - Created [`src/server/api/routers/documents.ts`](src/server/api/routers/documents.ts) with `list`, `getUploadUrl`, `confirmUpload`, `replaceDocument`, `getDownloadUrl`, `delete`, and `getExpiryAlerts`, enforcing `permissionProcedure("documents", ...)` and `own` vs `all` employee scoping.
   - Registered `documents: documentsRouter` in [`src/server/api/root.ts`](src/server/api/root.ts).

5. **Unit Tests**
   - Created [`tests/unit/documents.test.ts`](tests/unit/documents.test.ts) covering MIME/size validation, `classifyExpiryBucket`, presigned TTL constants, `own` vs `all` scoping, cross-employee access rejection, and transactional version replacement (`version` increment, `isLatest` flip, `replacedById` linkage).

## Verification Results

- `npx drizzle-kit push --force`: Exited 0 (`[✓] Changes applied`).
- `npx tsc --noEmit`: Exited 0.
- `npm run lint`: Exited 0 (`✔ No ESLint warnings or errors`).
- `npx vitest run`: Exited 0 — 5 test files passed, 36 tests passed (`tests/unit/documents.test.ts`: 7 tests passed).
