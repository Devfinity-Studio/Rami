---
phase: 02-employee-document-vault
plan: 02
subsystem: ui
tags: [nextjs, trpc, shadcn-ui, documents, rbac, expiry-alerts]
requires:
  - phase: 02-employee-document-vault
    plan: 01
    provides: documentsRouter, presigned upload/download API, expiry bucketing
provides:
  - Documents navigation entry in AppShell gated by documents.canView
  - /documents Employee Document Vault page (filters, desktop table, mobile cards, upload/replace dialog, preview modal, delete confirmation)
  - DocumentExpiryAlertsCard widget on / dashboard
affects:
  - src/components/layout/app-shell.tsx
  - src/app/documents/page.tsx
  - src/app/page.tsx
tech-stack:
  added: []
  patterns:
    - Presigned PUT upload flow with client-side MIME (PDF/JPEG/PNG/WEBP) and 10 MB size validation
    - Responsive desktop Table + mobile Card stack with 44px minimum touch targets
    - Short-lived presigned inline preview modal with Capacitor WebView fallback link
key-files:
  created:
    - src/app/documents/page.tsx
  modified:
    - src/components/layout/app-shell.tsx
    - src/app/page.tsx
key-decisions:
  - Derived employee filter/upload options from trpc.employees.list when admin_rbac.canView is enabled, with graceful fallback to distinct employees from trpc.documents.list when scope is all without admin_rbac access.
patterns-established:
  - Document expiry badges mapped consistently across Vault and Dashboard (Expired destructive, 7d red outline, 15d amber outline, 30d secondary, Valid/No Expiry outline).
requirements-completed:
  - DOCS-01
  - DOCS-02
  - DOCS-03
  - DOCS-04
duration: 3min
completed: 2026-12-24
---

# Phase 2 Plan 02: Employee Document Vault UI & Dashboard Expiry Alerts Summary

**Implemented the `/documents` Employee Document Vault UI, wired `Documents` into `AppShell` navigation, and added the Document Expiry Alerts widget to the `/` dashboard.**

## Accomplishments

1. **Navigation Integration (`src/components/layout/app-shell.tsx`)**
   - Added `Documents` (`/documents`) with `FolderLock` icon right after `Overview` in `NAV_ITEMS`, gated by `requiredModule: "documents"` (`session.permissions.documents?.canView`).

2. **Employee Document Vault (`src/app/documents/page.tsx`)**
   - Enforces `documents.canView` with a permission-restricted `Card` fallback, and gates `Upload Document` (`canCreate`), `Replace` (`canEdit`), `Delete` (`canDelete`), and the Employee filter (`scope === "all"`).
   - Built responsive filter bar (`Input` search, Employee `Select`, Category `Select`, Expiry Status `Select`, Clear button) and dual desktop `Table` / mobile `Card` stack with `min-h-[44px]` touch targets.
   - Built Upload / Replace `Dialog` with client-side MIME (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`) and `10 MB` validation, presigned `PUT` upload to storage, and `confirmUpload` / `replaceDocument` mutations.
   - Built Preview `Dialog` rendering `<img>` for raster images and `<iframe>` for PDFs, plus an `"Open in New Tab"` fallback link and `"Download"` button for Capacitor WebView compatibility.
   - Built Delete confirmation `Dialog` requiring explicit confirmation before invoking `trpc.documents.delete`.

3. **Dashboard Expiry Alerts Widget (`src/app/page.tsx`)**
   - Added `DocumentExpiryAlertsCard` gated on `session.permissions.documents?.canView`, querying `trpc.documents.getExpiryAlerts({ limit: 5 })`.
   - Displays counts for `Expired`, `Expiring in 7d`, `Expiring in 15d`, and `Expiring in 30d`, up to 5 urgent items, an empty state (`"All employee documents are up to date"`), and a `"View Document Vault"` link button to `/documents`.

## Verification Results

- `npx tsc --noEmit`: exited 0
- `npm run lint`: exited 0 (`No ESLint warnings or errors`)
- `npx vitest run`: exited 0 (5 test files, 36 tests passed)
- `npm run build`: exited 0 (12/12 static pages generated, `/documents` bundled at 21.8 kB)

## Self-Check: PASSED
