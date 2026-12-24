# Phase 2: Employee Document Vault - Context

**Gathered:** 2026-12-24
**Status:** Ready for planning
**Mode:** Autonomous Smart Discuss (User Accepted Defaults)

<domain>
## Phase Boundary

Deliver private S3-compatible employee document storage (`DOCS-01`..`DOCS-04`) with presigned upload/download URLs, category/version/expiry metadata, RBAC-gated access (`own` vs `all` scope on `documents`), and dashboard expiry alerts (30/15/7 days + Expired).

</domain>

<decisions>
## Implementation Decisions

### Storage & Presigned URLs
- **S3-Compatible Storage**: Use `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` with configurable `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (supports Cloudflare R2, AWS S3, Upstash Blob S3, MinIO), plus a clean local/dev storage fallback or mockable adapter when S3 env vars are not yet configured.
- **Short-Lived Presigned URLs**: Upload PUT URLs valid for 300s; Preview/Download GET URLs valid for 120s, strictly gated by `requirePermission("documents", "view" | "create" | "edit" | "delete")` and `own` vs `all` scope.
- **File Validation**: Allow `application/pdf`, `image/jpeg`, `image/png`, `image/webp`; max file size `10 MB` enforced both client-side and server-side before issuing presigned URLs.

### Metadata, Versioning & Expiry Alerts
- **Document Categories**: `National ID`, `Passport`, `Driver's License`, `Employment Contract`, `Medical / Insurance`, `Other`.
- **Versioning**: Replacing a document creates a new active version linked to the prior version (`version` integer + `replacedById` / `isLatest` flag) while preserving audit history.
- **Expiry Alerts**: Track `issuedAt` and `expiresAt` (optional); surface `Expired`, `Expiring in 7d`, `Expiring in 15d`, and `Expiring in 30d` alerts on the dashboard and `/documents` view.

### UI & Component Policy
- **UI Library**: `shadcn/ui` + `Aceternity UI` everywhere (with `min-h-[44px]` touch targets for Capacitor mobile compatibility); custom components only if unavailable in both.

</decisions>

<canonical_refs>
## Canonical References

- `.planning/REQUIREMENTS.md` — `DOCS-01`, `DOCS-02`, `DOCS-03`, `DOCS-04`
- `.planning/phases/01-foundation-auth-dynamic-rbac-gravitas-verification-harness/01-UI-SPEC.md` — Color, typography, spacing, and mobile touch-target tokens
- `.planning/research/PITFALLS.md` — Private bucket presigned URL & WebView PDF preview mitigations

</canonical_refs>

<deferred>
## Deferred Ideas

- OCR/AI automatic expiry extraction from uploaded PDFs/images (deferred to v2 `ADVC-02`)
- Native `@capacitor/browser` / `@capacitor/share` mobile bridge hooks (wired in Phase 5)

</deferred>

---

*Phase: 02-employee-document-vault*
*Context gathered: 2026-12-24*
