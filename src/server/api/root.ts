import { rolesRouter } from "@/server/api/routers/roles";
import { createTRPCRouter } from "@/server/api/trpc";

export const appRouter = createTRPCRouter({
  roles: rolesRouter,
});

export type AppRouter = typeof appRouter;
