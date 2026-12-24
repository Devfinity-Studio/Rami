---
phase: 1
slug: foundation-auth-dynamic-rbac-gravitas-verification-harness
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-24
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest `^4.1.7` |
| **Config file** | `vitest.config.ts` (Wave 1 installs) |
| **Quick run command** | `npx vitest run` |
| **Full suite command** | `npx tsc --noEmit && npm run lint && npx vitest run && npm run build` |
| **Estimated runtime** | ~30 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run` (plus `npx tsc --noEmit` on schema/API edits)
- **After every plan wave:** Run `npx tsc --noEmit && npm run lint && npx vitest run`
- **Before `/gsd-verify-work`:** Full suite (`tsc --noEmit`, `lint`, `vitest run`, `build`, Gravitas `contract.json` validators) must be green
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 1-01-01 | 01 | 1 | QUAL-01, QUAL-02 | — | Gravitas `contract.json` & Vitest harness initialized | unit | `npx vitest run` | ❌ W1 | ⬜ pending |
| 1-02-01 | 02 | 1 | AUTH-01, AUTH-02 | T-01-01 | `jose` HS256 JWT + `bcryptjs` + cookie/Bearer dual-mode auth | unit/int | `npx vitest run src/server/lib/auth.test.ts` | ❌ W1 | ⬜ pending |
| 1-03-01 | 03 | 2 | AUTH-03, AUTH-05 | T-01-02 | `requirePermission` blocks unauthorized roles & invalidates Redis cache | unit/int | `npx vitest run src/server/lib/rbac.test.ts` | ❌ W2 | ⬜ pending |
| 1-04-01 | 04 | 2 | AUTH-04, AUTH-06 | T-01-03 | Employee suspend revokes session (`tokenVersion`) & writes audit log | unit/int | `npx vitest run src/server/lib/audit.test.ts` | ❌ W2 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `vitest.config.ts` — Vitest configuration for Next.js / TypeScript path aliases (`@/`)
- [ ] `package.json` — Install `vitest`, `@vitejs/plugin-react` (if needed), `tsc`, `eslint`
- [ ] `.gravitas/sessions/phase-1/contract.json` — Gravitas contract & validator definitions

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Visual layout & mobile 44px touch targets on `/login`, `/admin/roles`, `/admin/employees` | AUTH-01, AUTH-03, AUTH-04 | Visual/responsive layout inspection in browser | Inspect at 375px mobile & 1280px desktop viewports |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
