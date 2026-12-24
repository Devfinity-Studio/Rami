---
phase: 7
slug: fleet-mileage-fuel-calculator
status: approved
shadcn_initialized: true
preset: default
created: 2026-12-24
---

# Phase 7 — UI Design Contract: Fleet, Mileage & Fuel Calculator

> Visual and interaction contract for Phase 7 (`FLET-01`..`FLET-05`).
> Inherits all design tokens, typography, color, spacing, and touch-target policies (`min-h-[44px]`) from Phase 1 and Phase 6.

---

## Navigation (`src/components/layout/app-shell.tsx`)
- Add `Fleet` (`/fleet`, icon `Truck` from `lucide-react`, `requiredModule: "fleet"`).
- Visible to any user with `fleet.canView === true` (`own` scope sees assigned vehicles and own odometer/fuel logs; `all` scope sees all vehicles, assignments, and logs).

## Screen: Fleet, Mileage & Fuel (`/fleet`)
- **Summary KPI Strip:** Total Vehicles, Active Assignments, Total Distance (`km`), Fleet Fuel Spend (currency), Average Efficiency (`km/L`), Average Cost (`cost/km`).
- **4 Tabs (`shadcn` `Tabs`, `min-h-[44px]` triggers):**
  1. **Vehicles (`FLET-01`):** Vehicle registry table/cards showing Plate Number, Model, Fuel Type (`PETROL`, `DIESEL`, `ELECTRIC`, `HYBRID`), Tank Capacity (`L`), Current Odometer (`km`), Status (`ACTIVE`, `MAINTENANCE`, `RETIRED`), and Current Assignee. Includes `Add Vehicle` & `Edit` dialogs (`scope === "all"`).
  2. **Assignments (`FLET-02`):** Employee-to-vehicle assignment & return log. Includes `Assign Vehicle` dialog (`scope === "all"`) and `Return Vehicle` action on active assignments.
  3. **Odometer Logs (`FLET-03`):** Start/end odometer entries with computed trip distance, monotonic validation, and `GAP_FLAGGED` badge when start odometer diverges from the vehicle's last recorded reading. Includes `Log Odometer` dialog.
  4. **Fuel & Efficiency (`FLET-04`, `FLET-05`):** Fuel fill-up log (Liters, Total Cost in integer minor units, Odometer, Full-Tank flag, optional Receipt reference) + per-vehicle deterministic `km/L` (full-tank interval method, div-by-zero guarded) and `cost/km` breakdown. Includes `Log Fuel Fill-Up` dialog.
