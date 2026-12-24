import { auditRouter } from "@/server/api/routers/audit";
import { employeesRouter } from "@/server/api/routers/employees";
import { rolesRouter } from "@/server/api/routers/roles";
import { createTRPCRouter } from "@/server/api/trpc";

export const appRouter = createTRPCRouter({
  roles: rolesRouter,
  employees: employeesRouter,
  audit: auditRouter,
});

export type AppRouter = typeof appRouter;
