# Technology Stack

**Analysis Date:** 2026-12-24

## Languages

**Primary:**
- TypeScript `^5.8.2` - Application, API, database schema, Capacitor wrappers, and tests (`src/`, `tests/`, `capacitor.config.ts`, `drizzle.config.ts`, `next.config.ts`, `vitest.config.ts`)

**Secondary:**
- CSS (Tailwind v4) - Global styles and theme variables (`src/styles/globals.css`)
- HTML - Offline fallback page for Capacitor WebView (`out/error.html`)

## Runtime

**Environment:**
- Node.js `v26.7.0` (verified in workspace; `@types/node ^20.14.10` in `package.json`)
- Browser / Capacitor WebView (`com.rami.ops` for Android and iOS)

**Package Manager:**
- npm `11.19.0`
- Lockfile: `package-lock.json` (present)

## Frameworks

**Core:**
- Next.js `^15.2.3` (App Router, Turbopack dev via `next dev --turbo`) - Full-stack React framework, SSR, and Route Handlers (`src/app/`, `next.config.ts`)
- React `^19.3.1` & React DOM `^19.3.1` - UI rendering library (`src/app/`, `src/components/`)
- tRPC `^11.17.0` (`@trpc/server`, `@trpc/client`, `@trpc/react-query`) - Type-safe internal RPC API (`src/server/api/root.ts`, `src/server/api/trpc.ts`, `src/lib/trpc/client.tsx`)
- Capacitor `^8.7.2` (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios`) - Native iOS & Android WebView wrapper (`capacitor.config.ts`)
- Tailwind CSS `^4.0.15` (`@tailwindcss/postcss`) - Utility-first styling (`src/styles/globals.css`)

**Testing:**
- Vitest `^4.1.7` - Unit test runner in Node environment (`vitest.config.ts`, `tests/unit/*.test.ts`)

**Build/Dev:**
- ESLint `^9.23.0` (`eslint-config-next ^15.2.3`, `eslint-plugin-drizzle ^0.2.3`, `typescript-eslint ^8.27.0`) - Linting and Drizzle `where`-clause enforcement (`eslint.config.js`)
- Prettier `^3.5.3` + `prettier-plugin-tailwindcss ^0.6.11` - Code and Tailwind class formatting
- `drizzle-kit ^0.30.5` - Schema push, migration generation, and migration execution (`drizzle.config.ts`)
- `tsx ^4.21.0` - TypeScript script runner (`npm run db:seed` executing `src/server/db/seed.ts`)
- `vite-tsconfig-paths ^6.1.1` - Path alias resolution in tooling

## Key Dependencies

**Critical:**
- `drizzle-orm ^0.41.0` & `postgres ^3.4.4` - Type-safe SQL ORM and Postgres driver (`src/server/db/index.ts`, `src/server/db/schema.ts`); `@neondatabase/serverless ^1.2.2` is also installed
- `@upstash/redis ^1.41.1` - Serverless HTTP Redis client for live location telemetry, RBAC permission caching, and user context caching (`src/lib/redis.ts`)
- `zod ^3.24.2` - Runtime validation for environment variables (`src/env.ts`), tRPC inputs, and forms
- `superjson ^2.2.1` - Serialization for `Date` and complex types across tRPC (`src/server/api/trpc.ts`, `src/lib/trpc/client.tsx`)
- `jose ^6.2.3` & `bcryptjs ^3.0.3` - HS256 JWT session signing/verification and password hashing (`src/server/auth/jwt.ts`, `src/server/auth/password.ts`, `src/server/lib/storage.ts`)
- `@aws-sdk/client-s3 ^3.1197.0` & `@aws-sdk/s3-request-presigner ^3.1197.0` - Presigned PUT/GET URLs for S3-compatible document storage (`src/server/lib/storage.ts`)

**Infrastructure & UI:**
- `@tanstack/react-query ^5.69.0` - Client server-state cache powering tRPC hooks (`src/lib/trpc/client.tsx`)
- `@capacitor-community/background-geolocation ^1.3.2` - Native background GPS tracking (`src/lib/mobile/capacitor-location.ts`)
- `@capacitor/app ^8.1.3`, `@capacitor/browser ^8.0.6`, `@capacitor/filesystem ^8.1.7`, `@capacitor/share ^8.0.4` - Native app lifecycle, in-app browser, and file save/share (`src/lib/mobile/capacitor-files.ts`)
- `idb ^8.0.4` - IndexedDB offline queue (`rami-location-db`) for buffering GPS pings when offline (`src/lib/location-queue.ts`)
- `leaflet ^1.9.4`, `react-leaflet ^5.0.0`, `@turf/turf ^7.5.1` - Interactive live/route maps and geospatial route distance calculations (`src/components/maps/live-team-map.tsx`, `src/server/api/routers/location.ts`)
- `radix-ui ^1.4.3`, `shadcn ^4.2.0`, `lucide-react ^1.12.0`, `class-variance-authority ^0.7.1`, `clsx ^2.1.1`, `tailwind-merge ^3.5.0`, `tw-animate-css ^1.4.0`, `motion ^12.4.7`, `sonner ^2.0.7`, `next-themes ^0.4.6` - UI primitives, animations, toasts, and theming (`components.json`, `src/components/ui/`)
- `react-hook-form ^7.75.0` & `@hookform/resolvers ^5.2.2` - Form state and Zod validation
- `server-only ^0.0.1` - Server module boundary enforcement

## Configuration

**Environment:**
- Validated at server startup via Zod in `src/env.ts` (throws if imported on client)
- Example template in `.env.example`; local overrides in `.env` (loaded via `dotenv/config` in `drizzle.config.ts`)
- Key configs: `DATABASE_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `AUTH_JWT_SECRET`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`

**Build:**
- `tsconfig.json` - Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`, `@/*` -> `./src/*`)
- `next.config.ts` - `reactStrictMode: true`
- `capacitor.config.ts` - `appId: "com.rami.ops"`, `webDir: "out"`, `server.url` from `CAPACITOR_SERVER_URL` or `NEXT_PUBLIC_APP_URL` (default `http://10.0.2.2:3000`)
- `drizzle.config.ts` - Schema `./src/server/db/schema.ts`, migrations output `./drizzle`, dialect `postgresql`
- `eslint.config.js` - Next.js core-web-vitals + TypeScript + Drizzle `where` clause rules
- `vitest.config.ts` - Node test environment, `@` alias, includes `tests/**/*.test.ts` and `src/**/*.test.ts`
- `components.json` - shadcn `new-york` style, RSC enabled, `lucide` icons, `@aceternity` registry configured

## Platform Requirements

**Development:**
- Node.js & npm
- PostgreSQL / Neon Postgres connection (`DATABASE_URL`)
- Upstash Redis REST credentials (optional in local dev; Redis helpers degrade gracefully when unset)
- Android Studio / Xcode for native Capacitor builds (`npm run cap:sync`, `cap:open:android`, `cap:open:ios`)

**Production:**
- Hosted Node.js / Next.js server (`npm run build` && `npm run start`) reachable over HTTPS by web browsers and Capacitor `server.url` mobile clients
- Neon Postgres (pooled or direct) + Upstash Redis + S3-compatible object storage

---

*Stack analysis: 2026-12-24*
