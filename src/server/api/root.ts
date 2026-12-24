import { attendanceRouter } from "@/server/api/routers/attendance";
import { auditRouter } from "@/server/api/routers/audit";
import { documentsRouter } from "@/server/api/routers/documents";
import { employeesRouter } from "@/server/api/routers/employees";
import { locationRouter } from "@/server/api/routers/location";
import { rolesRouter } from "@/server/api/routers/roles";
import { createTRPCRouter } from "@/server/api/trpc";

export const appRouter = createTRPCRouter({
  roles: rolesRouter,
  employees: employeesRouter,
  audit: auditRouter,
  documents: documentsRouter,
  attendance: attendanceRouter,
  location: locationRouter,
});

export type AppRouter = typeof appRouter;
