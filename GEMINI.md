<!-- GSD:project-start source:PROJECT.md -->

## Project

**Rami — Workforce, Fleet & CRM Operations Platform**

Rami is a unified internal operations web application (wrapped with Capacitor for a native mobile experience on iOS and Android) that manages company employee attendance, live field location tracking, dynamic role-based access control, payroll with loans and percentage shares, vehicle assignment and mileage/fuel tracking, employee document management, and a Lead & Customer Manager. It serves both company admins/managers (via the web dashboard) and field/office employees (via the mobile-wrapped web app).

**Core Value:** Admins and employees have a single, reliable source of truth for daily attendance, live field presence, financial payouts (salary, loans, and percentage shares), fleet mileage/fuel costs, and customer/lead pipelines — with zero manual spreadsheet reconciliation and verifiable auditability.

### Constraints

- **Mobile Compatibility**: Web UI must be responsive and Capacitor-compatible (no desktop-only assumptions; background geolocation and file uploads must work cleanly inside Capacitor WebView).
- **Engineering Reliability**: Every phase must define and pass executable verification gates (typecheck, lint, unit/integration tests, build) per Gravitas standards.
- **Data Integrity**: Financial calculations (salary, loan EMI deductions, percentage shares, fuel cost/km) and odometer/attendance logs must be auditable and deterministic.

<!-- GSD:project-end -->

<!-- GSD:stack-start source:research/STACK.md -->

## Technology Stack

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| **Next.js (App Router)** | `^15.2.3` | Full-stack React framework & API layer | Proven in `virat-crm` with Capacitor `server.url`; unifies admin dashboard SSR, Route Handlers (`/api/location/*`), and tRPC in one codebase. |
| **React** | `^19.3.1` | UI rendering library | Current 2026 standard; pairs with Next.js 15, TanStack Query v5, and Radix/shadcn UI primitives. |
| **TypeScript** | `^5.8.2` | End-to-end type safety | Essential for deterministic financial math (payroll, loan EMIs, percentage shares, fuel cost/km) and tRPC + Drizzle schema inference. |
| **Capacitor** | `^8.4.2` (`core`, `cli`, `android`) / `^8.5.2` (`ios`) | Native iOS & Android wrapper | Wraps the web app in a native shell with access to background geolocation, app lifecycle, and native file sharing without maintaining separate Swift/Kotlin apps. |
| **Neon Postgres** | `@neondatabase/serverless ^1.2.2` | Primary relational database | Serverless Postgres with branching for safe migrations, connection pooling, and strong ACID guarantees for payroll ledgers, loans, attendance, and CRM data. |
| **Drizzle ORM** | `^0.41.0` (`drizzle-kit ^0.30.5`) | Type-safe SQL ORM & migrations | Lightweight, zero-overhead SQL builder with exact schema-to-TypeScript inference, ideal for complex aggregations (payroll, mileage, RBAC joins) and serverless cold starts. |
| **Upstash Redis** | `@upstash/redis ^1.41.1` | Live location telemetry, staging & RBAC cache | HTTP/REST-based serverless Redis. Absorbs high-frequency GPS pings (`/api/location/stage`), stores ephemeral live coordinates with TTLs, and caches dynamic RBAC permission matrices without hammering Postgres. |
| **tRPC** | `^11.17.0` (`server`, `client`, `react-query`) | Type-safe internal RPC API | Eliminates REST boilerplate between Next.js backend and React frontend; pairs with `zod` for input validation and `superjson` for `Date`/`Decimal` serialization. |
| **Tailwind CSS** | `^4.0.15` | Utility-first styling | Mobile-first responsive design system compatible with Capacitor WebViews and `shadcn` component primitives. |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| **`@capacitor-community/background-geolocation`** | `^1.2.26` | Native background GPS tracking | Required for continuous field employee tracking when the mobile app is backgrounded or screen-locked. |
| **`@capacitor/app`** | `^8.1.2` | Native app lifecycle & deep links | Detect foreground/background transitions to flush staged GPS batches and handle app resume state. |
| **`@capacitor/filesystem`** + **`@capacitor/share`** | `^7.x` / `^8.x` | Native file saving & sharing | **Required on mobile** when exporting PDF/Excel/CSV reports inside Capacitor WebView (where `<a download>` / `file-saver` alone can fail). |
| **`leaflet`** + **`react-leaflet`** | `^1.9.4` / `^5.0.0` | Interactive live map | Admin Live Field View showing employee markers, last-seen timestamps, and trip trails. Must be loaded client-side (`ssr: false`). |
| **`@turf/turf`** | `^7.3.5` | Geospatial calculations | Geofence check-in validation (radius from site/office), route distance calculation, and bounding-box clustering. |
| **`@aws-sdk/client-s3`** + **`@aws-sdk/s3-request-presigner`** | `^3.1041.0` | S3-compatible object storage | Employee Document Vault (IDs, contracts, licenses). Generates short-lived presigned PUT/GET URLs so files upload/download directly without hitting Next.js body-size limits. |
| **`jspdf`** + **`jspdf-autotable`** | `^4.2.1` / `^5.0.8` | PDF report & payslip generation | Deterministic client/server PDF generation for monthly payslips, attendance summaries, and fleet reports. |
| **`exceljs`** + **`file-saver`** | `^4.4.0` / `^2.0.5` | Excel (`.xlsx`) & CSV exports | Styled multi-sheet Excel workbooks and CSV exports for Attendance, Payroll, Loans Ledger, Percentage Shares, and Mileage/Fuel reports. |
| **`idb`** | `^8.0.4` | IndexedDB wrapper | Offline-resilient client-side queue for staging GPS pings and check-in events when field employees lose cellular connectivity. |
| **`jose`** + **`bcryptjs`** | `^6.2.3` / `^3.0.3` | JWT/session signing & password hashing | Edge-compatible session tokens (`jose`) and secure password hashing (`bcryptjs`) for internal employee/admin auth + dynamic RBAC. |
| **`@tanstack/react-query`** | `^5.69.0` | Server state & polling | Powers tRPC hooks and Live Field View auto-refresh intervals. |
| **`react-hook-form`** + **`@hookform/resolvers`** + **`zod`** | `^7.75.0` / `^5.2.2` / `^3.24.2` | Form state & schema validation | Validated forms for employee onboarding, loan creation, odometer/fuel logs, and lead/customer pipelines. |
| **`shadcn`** + **`radix-ui`** + **`lucide-react`** | `^4.23.0` / `^1.4.3` / `^1.12.0` | Accessible UI components & icons | Fast, consistent admin tables, modals, drawers (`vaul`), and mobile-friendly touch targets. |
| **`recharts`** | `^3.8.0` | Data visualization | Fleet fuel efficiency trends, monthly payroll breakdowns, and attendance/lead conversion charts. |
| **`date-fns`** | `^4.1.0` | Date/time manipulation | Payroll period boundaries, attendance shift calculations, document expiry alerts, and timezone-safe formatting. |
| **`sonner`** | `^2.0.7` | Toast notifications | Non-blocking feedback for check-in/out, upload status, and export completion. |

### Development & Verification Tools (Gravitas Aligned)

| Tool | Purpose | Notes |
|------|---------|-------|
| **`vitest`** | Unit & integration testing (`^4.1.7`) | Fast TypeScript test runner for verifying deterministic payroll, loan EMI, percentage share, and fuel/odometer math. |
| **`eslint`** + **`typescript-eslint`** | Static linting (`^9.23.0` / `^8.27.0`) | Enforce `eslint-plugin-drizzle` (`^0.2.3`) and Next.js rules (`tsc --noEmit` + `next lint`). |
| **`prettier`** + **`prettier-plugin-tailwindcss`** | Code formatting (`^3.5.3`) | Consistent formatting across TypeScript and Tailwind classes. |
| **`tsx`** | TypeScript script runner (`^4.21.0`) | Run database seeders, RBAC bootstrap scripts, and verification checks directly. |
| **`dotenv`** | Environment loading (`^17.4.2`) | Local `.env` loading for `drizzle-kit` migrations and scripts. |

## Capacitor Architecture: Static Export vs `server.url` vs API Routes

| Mode | How It Works | Verdict for Rami |
|------|--------------|------------------|
| **`server.url` (Recommended)** | Capacitor `capacitor.config.ts` points `server.url` to the hosted HTTPS Next.js deployment, with `webDir: "out"` containing a minimal offline `error.html` fallback. | **USE THIS.** Preserves Next.js App Router SSR, Route Handlers (`/api/location/stage`, `/api/location/batch-sync`, `/api/location/emergency-revoke`), tRPC, and server-side DB/Redis secrets. Native plugins (`@capacitor-community/background-geolocation`, `@capacitor/app`) still bridge seamlessly to JS. |
| **Static Export (`output: "export"`)** | Bundles static HTML/JS/CSS into `out/` inside the APK/IPA. | **DO NOT USE.** Breaks Next.js API routes, SSR, middleware, and server-side Drizzle/Redis access. Would force maintaining a completely separate backend API server and duplicating auth/CORS handling. |
| **Separate API Server + Static Capacitor** | Host Express/Fastify separately and point static Capacitor app to it via CORS. | **AVOID.** Unnecessary operational complexity for a single-company internal platform; loses tRPC + Next.js App Router colocation. |

### Capacitor-Specific Implementation Notes

## Installation

# Core framework & API

# Database & Redis

# Capacitor & Native Geolocation

# Maps & Geospatial

# Storage, Auth & Reports

# UI & Forms

# Dev dependencies

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| **Next.js `server.url` in Capacitor** | Next.js Static Export + External Hono/Fastify API | Only if offline-first cold boot (launching the entire app with zero network) is a strict requirement. |
| **Drizzle ORM + Neon Postgres** | Prisma ORM | Only if the team already has deep Prisma expertise and does not mind heavier serverless cold starts. |
| **Custom `jose` + Dynamic RBAC DB tables** | Better Auth / Clerk | If you need social OAuth, passkeys, or multi-tenant SaaS orgs. For single-company internal ops with custom per-module RBAC, custom `jose` + DB tables is simpler and avoids vendor lock-in. |
| **Leaflet + Turf** | Mapbox GL JS / Google Maps | Only if you need 3D vector buildings, turn-by-turn navigation inside the app, or Street View and have budget for per-load map fees. |
| **Cloudflare R2 (via AWS S3 SDK)** | AWS S3 / Neon Object Storage | Any S3-compatible provider works identically with `@aws-sdk/client-s3`; R2 is preferred for zero egress fees on document previews/downloads. |
| **jsPDF + ExcelJS** | React-PDF / Server Puppeteer | Use `@react-pdf/renderer` only if you need complex multi-column magazine-style layouts; avoid Puppeteer on serverless. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| **Next.js `output: "export"`** | Strips API routes (`/api/location/*`), SSR, and server-side DB/Redis secrets, breaking the unified architecture. | `server.url` in `capacitor.config.ts` pointing to hosted Next.js. |
| **Polling Postgres for live GPS** | Writing/querying Neon Postgres every 5–10 seconds per field employee exhausts connection pools, spikes compute/egress costs, and degrades DB performance. | Upstash Redis for hot telemetry + `/api/location/batch-sync` to Postgres. |
| **`localStorage` for offline GPS queue** | Synchronous API blocks the UI thread, has a 5MB cap, and is unreliable under background WebView suspension. | `idb` (IndexedDB) + `@capacitor-community/background-geolocation`. |
| **Prisma ORM** | Larger runtime binary, slower serverless cold starts, and less direct control over complex financial/audit SQL queries. | Drizzle ORM (`drizzle-orm` + `drizzle-kit`). |
| **`xlsx` (SheetJS community)** | Unpatched security advisories in older npm versions and lacks cell styling/formatting for clean financial reports. | `exceljs` for styled `.xlsx` and `.csv` exports. |
| **Puppeteer / Playwright for PDFs** | >100MB binary bloats deployments and breaks edge/serverless function size limits. | `jspdf` + `jspdf-autotable`. |
| **Floating-point JS `number` for currency** | IEEE-754 floating-point drift (`0.1 + 0.2 !== 0.3`) corrupts payroll, loan EMI schedules, and percentage shares. | Store integer minor units (paise/cents) or Postgres `numeric(12,2)` with deterministic rounding helpers. |
| **`moment.js`** | Deprecated, mutable, and large bundle size. | `date-fns` v4. |

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| `next@^15.2.3` | `react@^19.3.1` | Next 15 App Router natively supports React 19. |
| `react-leaflet@^5.0.0` | `react@^19.3.1` & `leaflet@^1.9.4` | Must be imported via `next/dynamic(..., { ssr: false })` to avoid `window is not defined` during SSR. |
| `@capacitor/core@^8.4.2` | `@capacitor/android@^8.4.2` & `@capacitor/ios@^8.5.2` | Keep `@capacitor/core` and `@capacitor/cli` on matching major version (`8.x`). |
| `drizzle-orm@^0.41.0` | `drizzle-kit@^0.30.5` & `@neondatabase/serverless@^1.2.2` | Proven together in `virat-crm`; use `drizzle-orm/neon-http` for serverless queries and `drizzle-orm/neon-serverless` (Pool) when interactive transactions are needed (e.g., payroll run + loan EMI deduction). |
| `tailwindcss@^4.0.15` | `@tailwindcss/postcss@^4.0.15` | Tailwind v4 uses CSS-first `@import "tailwindcss";` config instead of `tailwind.config.js`. |

## Sources

- `e:\work\virat-crm\package.json` — Verified working dependency versions for Next.js 15, React 19, Drizzle ORM, Neon, Upstash Redis, Capacitor 8, Leaflet 1.9 + React-Leaflet 5, Turf 7, AWS SDK S3, jsPDF 4, and ExcelJS 4. (Confidence: HIGH)
- `e:\work\virat-crm\capacitor.config.ts` — Verified `server.url` + `errorPath` + `allowNavigation` Capacitor configuration pattern. (Confidence: HIGH)
- `e:\work\Rami\.planning\PROJECT.md` — Project requirements, constraints, and Gravitas reliability gates. (Confidence: HIGH)

<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.agent/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:

- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
