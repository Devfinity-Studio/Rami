---
phase: 2
slug: employee-document-vault
status: approved
shadcn_initialized: true
preset: default
created: 2026-12-24
---

# Phase 2 — UI Design Contract

> Visual and interaction contract for Phase 2: Employee Document Vault (`DOCS-01`..`DOCS-04`).
> Inherits all design system tokens from Phase 1 (`01-UI-SPEC.md`).

---

## Design System

| Property | Value | Source |
|----------|-------|--------|
| Tool | `shadcn/ui` + `@aceternity` registry | `01-UI-SPEC.md` |
| Preset | `default` (New York style, Neutral/Slate base, CSS variables enabled) | `01-UI-SPEC.md` |
| Icon library | `lucide-react` | `01-UI-SPEC.md` |
| Font | `Inter` (`next/font/google`, fallback `system-ui, sans-serif`) | `01-UI-SPEC.md` |

> **Component Policy (Mandatory):** Use **shadcn/ui** and **Aceternity UI** components everywhere. Only build a custom component if the required pattern/component is unavailable in both `shadcn/ui` and `Aceternity UI`.

---

## Spacing & Touch Targets

Follows the Phase 1 spacing scale (`4px`, `8px`, `16px`, `24px`, `32px`, `48px`, `64px`).

- **44px minimum touch target** (`min-h-[44px] min-w-[44px]`) on all interactive controls: filter `Select` triggers, search `Input`, `Upload Document` CTA, row action buttons (`Preview`, `Download`, `Replace`, `Delete`), dialog submit/cancel buttons, and dashboard alert links.
- Safe-area bottom padding preserved inside `AppShell` for Capacitor WebView.

---

## Color & Typography Tokens

Inherited directly from `01-UI-SPEC.md`:

| Role | Value | Phase 2 Usage |
|------|-------|---------------|
| Dominant (60%) | `#FFFFFF` (Page canvas `#F8FAFC`) | Document table rows, cards, dialog surfaces |
| Secondary (30%) | `#F1F5F9` (Borders `#E2E8F0`, Text `#0F172A` / Muted `#475569`) | Filter bar, table headers, preview frame container, secondary buttons |
| Accent (10%) | `#2563EB` (Hover `#1D4ED8`, Foreground `#FFFFFF`) | `Upload Document` CTA, `Documents` active nav state, focus-visible rings |
| Destructive | `#DC2626` (Hover `#B91C1C`, Foreground `#FFFFFF`) | `Delete` document action, `Expired` status badge |

Expiry Status Badge Mapping:
- **Expired** (`< 0 days`): `Badge` `variant="destructive"` (`#DC2626` / white text)
- **Expiring in 7d** (`0–7 days`): `Badge` with amber/red warning styling (`border-red-300 bg-red-50 text-red-700`)
- **Expiring in 15d** (`8–15 days`): `Badge` with amber warning styling (`border-amber-300 bg-amber-50 text-amber-800`)
- **Expiring in 30d** (`16–30 days`): `Badge` `variant="secondary"` with subtle blue/slate indicator
- **Valid / No Expiry** (`> 30 days` or `null`): `Badge` `variant="outline"`

Typography:
- `Display` (`28px` / `600`), `Heading` (`20px` / `600`), `Body` (`14px` / `400`), `Label` (`12px` / `600`).

---

## Phase 2 Screen & Interaction Contracts

### 1. Document Vault (`/documents`) — `DOCS-01`, `DOCS-02`, `DOCS-03`
- **Navigation:** Added to `AppShell` (`NAV_ITEMS`) with `FileLock2` or `FolderLock` icon, visible only when `session.permissions.documents?.canView === true`.
- **Header & Primary CTA:** Page title `"Employee Document Vault"` with `"Upload Document"` primary button (`min-h-[44px]`, visible when `canCreate === true`).
- **Filter Bar:** Responsive flex/grid bar (`gap-3`) with:
  - Search `Input` (matches file name or notes)
  - Employee `Select` (shown when `scope === "all"`, includes `"All Employees"` option)
  - Category `Select` (`All Categories`, `National ID`, `Passport`, `Driver's License`, `Employment Contract`, `Medical / Insurance`, `Other`)
  - Expiry Status `Select` (`All Statuses`, `Expired`, `Expiring in 7d`, `Expiring in 15d`, `Expiring in 30d`, `Valid`)
- **Document List:**
  - **Desktop (`>= 768px`):** `shadcn` `Table` inside `Card` showing: Document Title / File Name (`v{version}` badge), Employee Name, Category `Badge`, Issued / Expiry Date + Expiry Status `Badge`, File Size, and Row Actions (`Preview`, `Download`, `Replace` if `canEdit`, `Delete` if `canDelete`).
  - **Mobile (`< 768px`):** Stacked `Card` list with clear metadata rows and `min-h-[44px]` action buttons.
- **RBAC Scope Behavior:**
  - When `scope === "own"`, employee selector is hidden/locked to current user and only the current user's latest active documents are listed.
  - When `scope === "all"`, user sees documents across all employees and can filter by employee.

### 2. Upload / Replace Document Dialog — `DOCS-01`, `DOCS-03`
- **Trigger:** `"Upload Document"` button (create mode) or row `"Replace"` button (replace mode, pre-fills employee & category and increments version).
- **Fields:**
  - Employee `Select` (required in create mode when `scope === "all"`; auto-bound to `session.user.id` when `scope === "own"`; locked in replace mode)
  - Category `Select` (`National ID`, `Passport`, `Driver's License`, `Employment Contract`, `Medical / Insurance`, `Other`)
  - File `Input` (`type="file"`, `accept="application/pdf,image/jpeg,image/png,image/webp"`) with client-side MIME + `10 MB` max size check before requesting presigned PUT URL
  - Optional `Issued Date` (`type="date"`) and `Expiry Date` (`type="date"`)
  - Optional `Notes` (`Input`)
- **Upload Flow:**
  1. Client validates MIME & size (`<= 10 MB`).
  2. Calls `trpc.documents.getUploadUrl` (or `replaceDocument` after upload).
  3. Uploads file directly to presigned `PUT` URL (S3 or local dev fallback `/api/documents/local/[key]`) with loading spinner.
  4. Calls `trpc.documents.confirmUpload` (or `trpc.documents.replaceDocument`) to persist metadata and emit audit log.
  5. Shows `sonner` toast `"Document uploaded"` / `"New document version saved"` and invalidates queries.

### 3. Document Preview Modal — `DOCS-02`
- **Trigger:** Row `"Preview"` button calls `trpc.documents.getDownloadUrl` (short-lived 120s presigned GET URL).
- **Surface:** `shadcn` `Dialog` (`max-w-4xl`) displaying document title, category badge, version badge, and expiry status.
- **Viewer:**
  - For `image/jpeg`, `image/png`, `image/webp`: responsive `<img>` inside `#F1F5F9` container.
  - For `application/pdf`: `<iframe>` (`h-[65vh] w-full rounded border`) plus an `"Open in New Tab"` / `"Download"` button (`min-h-[44px]`) for Capacitor WebView / mobile PDF fallback.

### 4. Dashboard Expiry Alerts Card (`/`) — `DOCS-04`
- **Location:** Rendered on `/` (`src/app/page.tsx`) inside `AppShell` when `session.permissions.documents?.canView === true`.
- **Content:** `shadcn` `Card` titled `"Document Expiry Alerts"` showing summary counts for `Expired`, `Expiring in 7d`, `Expiring in 15d`, and `Expiring in 30d`, plus up to 5 most urgent expiring/expired document items (Employee, Category, File Name, Days Remaining / Expired badge) and a `"View Document Vault"` link button (`min-h-[44px]`) to `/documents`.

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Primary CTA (Vault) | `Upload Document` |
| Replace CTA | `Replace Version` |
| Empty state heading (Vault) | `No documents found` |
| Empty state body (Vault) | `Upload an employee document or clear your filters to see records.` |
| Empty state (Expiry Alerts) | `All employee documents are up to date` |
| Error state (File validation) | `Only PDF, JPEG, PNG, and WEBP files up to 10 MB are allowed.` |
| Destructive confirmation — Delete Document | `Delete "{fileName}"?`: `This will remove the document record from the active vault. This action is recorded in the audit log.` |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| `shadcn` official | `button`, `input`, `label`, `card`, `table`, `dialog`, `select`, `badge`, `sonner`, `separator` | not required |
| `@aceternity` | Inherited from `01-UI-SPEC.md` | approved by user |
| Custom components | None required beyond standard React page composition | fallback only |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved
