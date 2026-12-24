---
phase: 6
slug: lead-customer-manager-crm
status: approved
shadcn_initialized: true
preset: default
created: 2026-12-24
---

# Phase 6 — UI Design Contract: Lead & Customer Manager (CRM)

> Visual and interaction contract for Phase 6: Lead & Customer Manager (`CRM-01`..`CRM-05`).
> Inherits all design tokens, typography, color, spacing, and registry policies from `.planning/phases/01-foundation-auth-dynamic-rbac-gravitas-verification-harness/01-UI-SPEC.md`.

---

## Design System

| Property | Value | Source |
|---|---|---|
| Tool | `shadcn` + `Aceternity UI` (`@aceternity`) | `01-UI-SPEC.md` |
| Preset | `default` (New York style, Neutral/Slate base, CSS variables enabled) | `01-UI-SPEC.md` |
| Component library | `radix-ui` via `shadcn` + Aceternity UI | `01-UI-SPEC.md` |
| Icon library | `lucide-react` (`^1.12.0`) | `01-UI-SPEC.md` |
| Font | `Inter` (loaded via `next/font/google`, fallback `system-ui, sans-serif`) | `01-UI-SPEC.md` |

> **Component Policy (Mandatory):** Use **shadcn/ui** and **Aceternity UI** components everywhere. Only build a custom component if the required pattern/component is unavailable in both `shadcn/ui` and `Aceternity UI`.

---

## Spacing, Touch Targets, Typography & Color

Inherits `01-UI-SPEC.md` tokens verbatim:
- **Spacing Scale:** `xs` (4px), `sm` (8px), `md` (16px), `lg` (24px), `xl` (32px), `2xl` (48px), `3xl` (64px).
- **Mobile Touch Target Exception:** `min-h-[44px] min-w-[44px]` for all interactive buttons, stage selectors, lead/customer row actions, GPS check-in buttons, and tab triggers inside Capacitor WebView.
- **Typography:** `Label` (`12px` / `600`), `Body` (`14px` / `400`), `Heading` (`20px` / `600`), `Display` (`28px` / `600`).
- **Color Palette:**
  - Dominant (60%): `#FFFFFF` / `#F8FAFC`
  - Secondary (30%): `#F1F5F9` / Borders `#E2E8F0` / Text `#0F172A` / Muted `#475569`
  - Accent (10%): `#2563EB` (Hover `#1D4ED8`, Foreground `#FFFFFF`)
  - Destructive: `#DC2626` (Hover `#B91C1C`, Foreground `#FFFFFF`)

---

## Phase 6 Screen & Interaction Contracts

### 1. App Shell Navigation (`src/components/layout/app-shell.tsx`)
- Add two CRM navigation items to `NAV_ITEMS` gated by `requiredModule: "crm"` (visible when `permissions.crm.canView === true`):
  - `Leads` (`/crm/leads`, icon `Briefcase` or `Target` from `lucide-react`)
  - `Customers` (`/crm/customers`, icon `Building2` from `lucide-react`)
- Both `own`-scoped field employees and `all`-scoped admins/managers with `crm.canView` see `Leads` and `Customers` in the sidebar and mobile drawer.

### 2. Leads Pipeline & Visit Logging (`/crm/leads`) — `CRM-01`, `CRM-02`, `CRM-03`
- **Focal Point:** Pipeline stage view (horizontal stage columns on desktop, stage filter `Tabs` + `Card` list on mobile `< 768px`, plus a toggleable `Table` view on desktop) showing active leads, their estimated deal value (formatted from integer minor units), assigned owner, and next follow-up date.
- **Header Actions:**
  - Search input (`min-h-[44px]`) filtering by lead name, company, phone, or email.
  - Stage filter `Select` / `Tabs` (`All Stages` + dynamic `crm_pipeline_stages` ordered by `sortOrder`).
  - `New Lead` primary button (`min-h-[44px]`, gated by `crm.canCreate`).
  - `Configure Stages` outline button (`min-h-[44px]`, gated by `crm.canEdit && scope === "all"`).
- **Create / Edit Lead Dialog (`shadcn` `Dialog`):**
  - Fields: Full Name / Contact Name, Company Name, Phone, Email, Source, Estimated Value (input in major currency, converted deterministically to integer minor units on submit), Stage (`Select`), Assigned Employee (`Select` when `scope === "all"`, defaulted to self when `scope === "own"`), Next Follow-Up Date, Notes.
  - Submit button (`min-h-[44px]`).
- **Lead Detail / Actions Sheet (`shadcn` `Sheet`):**
  - Stage progression `Select` (`min-h-[44px]`, calls `crm.updateLeadStage`).
  - **Log Interaction / GPS Visit (`CRM-02`):** Form with Interaction Type (`CALL`, `NOTE`, `EMAIL`, `MEETING`, `VISIT`), Summary/Notes (`Textarea`), optional Next Follow-Up timestamp, and a `Capture GPS Visit` toggle/button (`min-h-[44px]`) that reads current device coordinates via `navigator.geolocation` (or Capacitor geolocation fallback) and attaches `latitude`, `longitude`, `accuracyMeters`, and `visitedAt` to `crm.logInteraction`.
  - **1-Click Convert to Customer (`CRM-03`):** Primary CTA `Convert to Customer` (`min-h-[44px]`, disabled if already converted) that calls `crm.convertLeadToCustomer`, creating the `customers` record, migrating/linking existing `crm_interactions` to the new `customerId`, and optionally creating an initial deal from `estimatedValueMinor`.
  - Chronological interaction timeline showing `VISIT` GPS badges (`lat, lng`) when present.
- **Configure Pipeline Stages Dialog (`shadcn` `Dialog`):**
  - List of `crm_pipeline_stages` with `name`, `code`, `sortOrder`, `isWonStage`, `isLostStage`, and inline add/edit form calling `crm.upsertStage`.

### 3. Customer Directory & Deal Management (`/crm/customers`) — `CRM-02`, `CRM-04`, `CRM-05`
- **Focal Point:** Searchable customer directory (`shadcn` `Table` on desktop, `Card` stack on mobile) displaying Customer Name, Company, Phone/Email, Assigned Owner, Active/Won Deals count, and Total Won Value (formatted from integer minor units).
- **Customer Detail Sheet (`shadcn` `Sheet`):**
  - Organized with `shadcn` `Tabs` (`min-h-[44px]` triggers):
    1. **Profile & Contacts:** Name, company, email, phone, address, assigned employee, converted-from lead badge.
    2. **History & Visits (`CRM-02`):** Interaction timeline + inline `Log Interaction / GPS Visit` form (`crm.logInteraction` with `customerId`).
    3. **Deals (`CRM-05`):** Linked `crm_deals` list showing title, value (integer minor units formatted), status (`OPEN`, `WON`, `LOST`), `attributedEmployeeId`, and `wonAt`.
       - `New Deal` inline form/dialog (`crm.createDeal`) with Title, Value, Attributed Employee (`Select`), and Notes.
       - `Mark Won` action button (`min-h-[44px]`) on `OPEN` deals calling `crm.markDealWon` with attributed employee and final deal value, recording `wonAt` and audit log entry.
    4. **Documents (`CRM-04`):** Linked `customer_documents` list with file name, category, size, and `Attach Document` form (`crm.attachCustomerDocument` storing document metadata + storage key/URL).

---

## Copywriting Contract

| Element | Copy |
|---|---|
| Page Title (Leads) | `Leads Pipeline` |
| Page Title (Customers) | `Customer Directory` |
| Primary CTA (Leads) | `New Lead` |
| Primary CTA (Convert) | `Convert to Customer` |
| Primary CTA (Visit) | `Log Interaction` / `Capture GPS Visit` |
| Primary CTA (Deal) | `New Deal` / `Mark Won` |
| Empty state heading (Leads) | `No leads in pipeline` |
| Empty state body (Leads) | `Create a new lead or adjust your stage and search filters to see results.` |
| Empty state heading (Customers) | `No customers yet` |
| Empty state body (Customers) | `Convert a qualified lead to create your first customer record.` |
| Error state (GPS unavailable) | `Unable to capture GPS coordinates. You can still save the interaction without location.` |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|---|---|---|
| `shadcn` official | `badge`, `button`, `card`, `checkbox`, `dialog`, `dropdown-menu`, `input`, `label`, `select`, `separator`, `sheet`, `sonner`, `switch`, `table`, `tabs`, `textarea` | not required |
| `@aceternity` | Optional visual polish where applicable; existing `shadcn` primitives cover all Phase 6 tables, sheets, dialogs, and tabs | approved by user |
| Custom components | None required beyond standard page/feature composition | fallback only |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved
