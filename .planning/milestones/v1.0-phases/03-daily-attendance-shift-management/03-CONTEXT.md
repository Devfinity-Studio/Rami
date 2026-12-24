# Phase 3: Daily Attendance & Shift Management - Context

**Gathered:** 2026-12-24
**Status:** Ready for planning
**Mode:** Autonomous Smart Discuss (User Accepted Defaults)

<domain>
## Phase Boundary

Enable daily employee GPS check-in/check-out (`ATTN-01`), admin manual attendance/shift/leave overrides with mandatory audit reasons (`ATTN-02`), employee attendance calendar/history and shift status (`ATTN-03`), and deterministic pay-period attendance summaries (`ATTN-04`).

</domain>

<decisions>
## Implementation Decisions

### Attendance & Shift Mechanics
- **Shift Definitions**: Configurable shift templates (`name`, `startTime` HH:mm, `endTime` HH:mm, `graceMinutes`, `isDefault`) with a seeded default `09:00–18:00` (15 min grace) shift.
- **Check-In / Check-Out**: Server-authoritative timestamps (`checkInAt`, `checkOutAt`) with GPS (`checkInLat`, `checkInLng`, `checkInAccuracy`, `checkOutLat`, `checkOutLng`, `checkOutAccuracy`). Late status is computed deterministically against shift start + grace minutes.
- **Admin Manual Override & Leave**: Authorized managers (`attendance.canEdit` + `all` scope) can mark/edit `PRESENT`, `LATE`, `HALF_DAY`, `ABSENT`, `LEAVE` (`PAID_LEAVE` / `UNPAID_LEAVE` / `SICK_LEAVE`) with a mandatory `auditReason` logged to `audit_logs`.
- **Pay-Period Summary**: Pure deterministic helper computing `workedDays`, `lateCount`, `halfDayCount`, `absentCount`, `paidLeaveDays`, `unpaidLeaveDays`, and `totalMinutesWorked` for any `[startDate, endDate]` range (ready for Phase 9 Payroll).

### UI & Component Policy
- **UI Library**: `shadcn/ui` + `Aceternity UI` everywhere (`min-h-[44px]` touch targets for Capacitor mobile ergonomics); custom components only if unavailable in both.

</decisions>

<canonical_refs>
## Canonical References

- `.planning/REQUIREMENTS.md` — `ATTN-01`, `ATTN-02`, `ATTN-03`, `ATTN-04`
- `.planning/phases/01-foundation-auth-dynamic-rbac-gravitas-verification-harness/01-UI-SPEC.md` — Visual & mobile touch-target tokens

</canonical_refs>

<deferred>
## Deferred Ideas

- Shift-coupled continuous background GPS streaming & Leaflet Live Field View (Phase 4 & Phase 5)
- Payroll payout calculation from attendance summary (Phase 9)

</deferred>

---

*Phase: 03-daily-attendance-shift-management*
*Context gathered: 2026-12-24*
