# Phase 6: Lead & Customer Manager (CRM) - Context

**Gathered:** 2026-12-24
**Status:** Ready for planning
**Mode:** Autonomous Smart Discuss (User Accepted Defaults)

<domain>
## Phase Boundary

Build the Lead & Customer Manager (`CRM-01`..`CRM-05`):
- Configurable lead pipeline stages (`crm_pipeline_stages`), lead capture, assignment, and stage progression (`leads`)
- Follow-ups, call/visit notes, and optional GPS-stamped customer visit check-ins (`crm_interactions`)
- One-click Lead-to-Customer conversion preserving interaction history and deal value (`customers`)
- Customer directory with profiles, contacts, interaction history, linked deals (`crm_deals`), and customer documents
- Won deal attribution (`attributedEmployeeId`, `dealValueMinor`, `wonAt`) ready for Phase 8 `share_ledger` accrual

</domain>

<decisions>
## Implementation Decisions

### Schema & Integer Minor-Unit Math
- **Pipeline Stages (`crm_pipeline_stages`)**: Seeded defaults (`NEW`, `CONTACTED`, `QUALIFIED`, `PROPOSAL`, `WON`, `LOST`) with `sortOrder`, `isWonStage`, `isLostStage`, and admin configurability.
- **Currency Representation**: All deal values (`estimatedValueMinor`, `dealValueMinor`) stored as `bigint` / `integer` minor units (paise/cents) — zero floating-point drift.
- **RBAC Scoping**: Enforces `requirePermission("crm", action)` with `own` (assigned/created) vs `all` scope.

### UI & Component Policy
- **UI Library**: `shadcn/ui` + `Aceternity UI` everywhere (`min-h-[44px]` touch targets for Capacitor mobile ergonomics); custom components only if unavailable in both.

</decisions>

<canonical_refs>
## Canonical References

- `.planning/REQUIREMENTS.md` — `CRM-01`, `CRM-02`, `CRM-03`, `CRM-04`, `CRM-05`
- `.planning/phases/01-foundation-auth-dynamic-rbac-gravitas-verification-harness/01-UI-SPEC.md` — Visual & mobile touch-target tokens

</canonical_refs>

<deferred>
## Deferred Ideas

- Automatic `share_ledger` payout accrual on `WON` deal (wired in Phase 8 when `share_ledger` & `share_rules` tables are introduced)
- Bulk email/WhatsApp/SMS drip automation (v2 `ADVC-04`)

</deferred>

---

*Phase: 06-lead-customer-manager-crm*
*Context gathered: 2026-12-24*
