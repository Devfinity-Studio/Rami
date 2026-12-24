# Phase 19: Full UI Rebuild with Stitch MCP, Prebuilt shadcn/ui & Aceternity UI Components

## Scope & Requirements (Gravitas-Gated)
- **UIX-01 (Stitch MCP Design System & Screen Direction):** Use the installed `StitchMCP` server (`create_design_system` / `generate_screen_from_text` / `list_projects`) to establish a cohesive, colorful, high-contrast, accessible visual design system and layout direction for desktop and mobile.
- **UIX-02 (Prebuilt shadcn/ui & Aceternity UI Components):** Install and compose prebuilt `shadcn/ui` and Aceternity UI components (via `npx shadcn@latest add ...` and Aceternity UI registry URLs) rather than hand-rolling custom UI primitives.
- **UIX-03 (Microanimations, Colorful Palette, Accessibility & Mobile Touch Targets):**
  - Add smooth, purposeful microanimations (respecting `prefers-reduced-motion`).
  - Upgrade the color system with vibrant, accessible semantic accents (WCAG AA contrast, clear focus rings, ARIA labels).
  - Ensure generous mobile touch areas (`>= 44px–48px` tap targets, comfortable mobile spacing, responsive cards/tables, and clean bottom/drawer navigation).
- **UIX-04 (Full-App Rollout & Gravitas Verification):**
  - Rebuild `AppShell`, Overview Dashboard, Attendance, Supervisor Attendance, Team Attendance, Live Map, CRM Leads & Customers, Fleet, Loans, Shares, Payroll, Accounting & Bills, Reports, Employees (list/new/edit), Roles, Settings, and Login.
  - Pass `npx tsc --noEmit`, `npm run lint`, `npx vitest run`, `npm run build`, and live browser inspection on both desktop and mobile viewports with zero console/network errors.
