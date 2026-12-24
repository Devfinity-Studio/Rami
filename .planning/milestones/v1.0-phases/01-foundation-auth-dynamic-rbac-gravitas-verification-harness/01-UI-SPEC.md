---
phase: 1
slug: foundation-auth-dynamic-rbac-gravitas-verification-harness
status: approved
shadcn_initialized: false
preset: default
created: 2026-12-24
---

# Phase 1 — UI Design Contract

> Visual and interaction contract for Phase 1: Foundation, Auth, Dynamic RBAC & Gravitas Verification Harness.
> Pre-populated from `.planning/research/STACK.md`, `.planning/REQUIREMENTS.md`, and `.planning/ROADMAP.md`.

---

## Design System

| Property | Value | Source |
|----------|-------|--------|
| Tool | `shadcn` + `Aceternity UI` (to be initialized in Phase 1 alongside Next.js 15 + Tailwind v4) | `STACK.md` / User |
| Preset | `default` (New York style, Neutral/Slate base, CSS variables enabled) | Default (greenfield) |
| Component library | `radix-ui` (`@radix-ui/react-*` via `shadcn`) + Aceternity UI (`motion` / `framer-motion`) | `STACK.md` / User |
| Icon library | `lucide-react` (`^1.12.0`) | `STACK.md` |
| Font | `Inter` (loaded via `next/font/google`, fallback `system-ui, sans-serif`) | Default |

> **Component Policy (Mandatory):** Use **shadcn/ui** and **Aceternity UI** components everywhere. Only build a custom component if the required pattern/component is unavailable in both `shadcn/ui` and `Aceternity UI`.
>
> **Note:** Repository is currently greenfield (no `package.json` or `components.json` present). Phase 1 foundation tasks will initialize Next.js 15, Tailwind CSS v4 (`@import "tailwindcss";`), `npx shadcn@latest init`, and configure the Aceternity UI registry (`@aceternity` -> `https://ui.aceternity.com/r/{name}.json`) in `components.json`.

---

## Spacing Scale

Declared values (multiples of 4 only):

| Token | Value | Usage |
|-------|-------|-------|
| `xs` | 4px | Icon gaps, inline badge padding, tight table cell gaps |
| `sm` | 8px | Compact element spacing, form field label-to-input gap |
| `md` | 16px | Default element spacing, card internal padding, mobile viewport gutter |
| `lg` | 24px | Section padding, desktop card padding, modal body spacing |
| `xl` | 32px | Layout gaps between dashboard panels and form groups |
| `2xl` | 48px | Major section breaks, login card vertical breathing room |
| `3xl` | 64px | Page-level top/bottom spacing on desktop |

**Exceptions:**
- **44px minimum touch target** (`min-h-[44px] min-w-[44px]`) for all interactive buttons, icon-only actions, permission matrix checkboxes/toggles on mobile, and bottom navigation items to ensure Capacitor iOS/Android WebView ergonomics (`PROJECT.md` Mobile Compatibility constraint).

---

## Typography

| Role | Size | Weight | Line Height | Usage |
|------|------|--------|-------------|-------|
| Label | 12px | 600 (Semibold) | 1.4 | Table headers, permission badges, form field labels, status pills |
| Body | 14px | 400 (Regular) | 1.5 | Form inputs, table cells, audit log entries, helper text, alerts |
| Heading | 20px | 600 (Semibold) | 1.2 | Section titles (e.g., "Role Permissions", "Employee Accounts"), modal headers |
| Display | 28px | 600 (Semibold) | 1.2 | Page titles (e.g., "Access Control", "Sign In") |

- **Declared sizes:** 4 (`12px`, `14px`, `20px`, `28px`)
- **Declared weights:** 2 (`400` Regular, `600` Semibold)

---

## Color

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `#FFFFFF` (Page background `#F8FAFC`) | Main viewport canvas, form inputs, primary table rows |
| Secondary (30%) | `#F1F5F9` (Borders `#E2E8F0`, Text `#0F172A` / Muted `#475569`) | Sidebar navigation, mobile bottom bar, cards, table headers, secondary buttons |
| Accent (10%) | `#2563EB` (Hover `#1D4ED8`, Foreground `#FFFFFF`) | Primary CTAs, active nav item indicator, focus rings, active permission toggle state |
| Destructive | `#DC2626` (Hover `#B91C1C`, Foreground `#FFFFFF`) | Destructive actions only (Delete Role, Suspend Account, Revoke Session) |

**Accent reserved for:**
1. Primary form submit buttons (`Sign In`, `Save Role`, `Create Employee`)
2. Active navigation item highlight (sidebar on desktop, bottom bar on mobile)
3. Keyboard focus-visible rings (`ring-2 ring-[#2563EB]`)
4. Enabled/checked toggle switches in the RBAC permission matrix

---

## Phase 1 Screen & Interaction Contracts

### 1. Authentication (`/login`) — `AUTH-01`, `AUTH-02`
- **Focal Point:** Centered single-column auth card (`max-w-[400px]`, `p-6` on mobile / `p-8` on desktop) over `#F8FAFC` background (optionally enhanced with subtle Aceternity UI background/card surface); safe-area inset padding (`pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]`) for Capacitor WebView.
- **Fields:** Email (`type="email"`, `autoComplete="email"`), Password (`type="password"`, show/hide toggle with `44px` touch target and `aria-label="Show password"` / `"Hide password"`), and primary submit button (`Sign In`).
- **States:** Submitting spinner + disabled inputs to prevent double-submit; inline error banner above form on invalid credentials or suspended account (`401`/`403`).
- **Session & Logout:** Persistent header/sidebar user menu with `Sign Out` action accessible from every authenticated page.

### 2. Responsive App Shell (`/`) — `AUTH-02`, Mobile Compatibility
- **Focal Point:** Active module workspace framed by a `shadcn` / Aceternity `Sidebar` on desktop and mobile drawer/bottom bar on phones.
- **Desktop (`>= 768px`):** Collapsible left sidebar (`240px` width, `#F1F5F9` surface) showing only modules permitted by the user's cached RBAC matrix + top bar with current user role badge and `Sign Out`.
- **Mobile / Capacitor (`< 768px`):** Top compact header (`56px` height) with page title + `shadcn` `Sheet` drawer trigger (`aria-label="Open navigation menu"`) for secondary modules, and fixed bottom navigation bar (`64px` + safe-area bottom inset) for primary quick-access items.

### 3. Dynamic Role Management (`/admin/roles`) — `AUTH-03`, `AUTH-05`
- **Focal Point:** RBAC Permission Matrix Editor for the selected role.
- **Role List:** `shadcn` `Table` (desktop) / `Card` stack (mobile) displaying Role Name, Assigned User Count, Scope Summary, and row actions (`Edit`, `Clone`, `Delete`).
- **Permission Matrix Editor:** Grid organized by module (`Attendance`, `Location`, `Payroll`, `Loans`, `Shares`, `Fleet`, `Documents`, `CRM`, `Reports`, `Admin/RBAC`) using `shadcn` `Switch` / `Checkbox` and `Select` components:
  - `View`, `Create`, `Edit`, `Delete`, `Export` (boolean toggles)
  - `Scope`: Segmented control or `Select` (`Own` vs `All`)
- **Behavior:** Saving immediately triggers Redis permission cache invalidation; unsaved changes prompt confirmation before navigating away.

### 4. Employee Account Management (`/admin/employees`) — `AUTH-04`
- **Focal Point:** Searchable, role-filterable employee directory table/cards.
- **Directory:** `shadcn` `Table` / `Card` list showing Name, Email, Assigned Role `Badge`, Status `Badge` (`Active` / `Suspended`), and actions (`Edit`, `Assign Role`, `Suspend` / `Reactivate`).
- **Create / Edit Drawer or Dialog:** `shadcn` `Dialog` / `Sheet` with Email, Full Name, Initial Password (on create), Custom Role `Select`, and Active/Suspended status.

### 5. Security Audit Log (`/admin/audit-log`) — `AUTH-06`
- **Focal Point:** Filterable read-only audit event table/feed.
- **Read-Only Feed:** Filterable by actor, target, and action type (`ROLE_CREATED`, `ROLE_UPDATED`, `ROLE_DELETED`, `ROLE_ASSIGNED`, `ACCOUNT_SUSPENDED`, `LOGIN_FAILED`), displaying timestamp, actor, action summary, and expandable JSON diff/metadata.

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| Primary CTA (Auth) | `Sign In` |
| Primary CTA (Roles) | `Create Role` / `Save Role Permissions` |
| Primary CTA (Employees) | `Add Employee` |
| Empty state heading (Roles) | `No custom roles configured` |
| Empty state body (Roles) | `Create a role to define module permissions and data scope for your team.` |
| Empty state heading (Employees) | `No employees found` |
| Empty state body (Employees) | `Add an employee account or clear your search filters to see results.` |
| Empty state heading (Audit Log) | `No audit events recorded` |
| Empty state body (Audit Log) | `Role changes, permission updates, and account suspensions will appear here automatically.` |
| Error state (Auth) | `Invalid email or password. Check your credentials and try again, or contact an administrator if your account is suspended.` |
| Error state (Permission Denied) | `You do not have permission to view this resource. Contact your administrator if you need access.` |
| Destructive confirmation — Delete Role | `Delete role "{roleName}"?`: `This role will be permanently removed. Reassign any affected employees before deleting.` |
| Destructive confirmation — Suspend Account | `Suspend "{employeeName}"?`: `This employee will be immediately signed out and blocked from accessing Rami until reactivated.` |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| `shadcn` official | `button`, `input`, `label`, `card`, `table`, `dialog`, `sheet`, `select`, `switch`, `checkbox`, `badge`, `sonner`, `dropdown-menu`, `separator` | not required |
| `@aceternity` (`https://ui.aceternity.com/r/{name}.json`) | `sidebar`, `bento-grid`, `animated-tabs` / `floating-dock` / `background-beams` (where applicable for app shell, login, and dashboard surfaces) | approved by user |
| Custom components | Fallback only — permitted solely when a required component is unavailable in both `shadcn` and `Aceternity UI` | fallback only |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved
