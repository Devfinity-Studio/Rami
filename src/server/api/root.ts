import { attendanceRouter } from "@/server/api/routers/attendance";
import { auditRouter } from "@/server/api/routers/audit";
import { crmRouter } from "@/server/api/routers/crm";
import { documentsRouter } from "@/server/api/routers/documents";
import { employeesRouter } from "@/server/api/routers/employees";
import { fleetRouter } from "@/server/api/routers/fleet";
import { loansRouter } from "@/server/api/routers/loans";
import { locationRouter } from "@/server/api/routers/location";
import { rolesRouter } from "@/server/api/routers/roles";
import { sharesRouter } from "@/server/api/routers/shares";
import { createTRPCRouter } from "@/server/api/trpc";

export const appRouter = createTRPCRouter({
  roles: rolesRouter,
  employees: employeesRouter,
  audit: auditRouter,
  documents: documentsRouter,
  attendance: attendanceRouter,
  location: locationRouter,
  crm: crmRouter,
  fleet: fleetRouter,
  loans: loansRouter,
  shares: sharesRouter,
});

export type AppRouter = typeof appRouter;
