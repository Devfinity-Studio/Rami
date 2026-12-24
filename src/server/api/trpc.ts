import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import {
  getAuthContext,
  type AuthenticatedUserContext,
} from "@/server/auth/context";
import {
  RbacError,
  requirePermission,
  type RbacAction,
  type RbacModule,
} from "@/server/auth/rbac";

export interface TRPCContext {
  req: Request;
  user: AuthenticatedUserContext | null;
}

export async function createTRPCContext(opts: {
  req: Request;
}): Promise<TRPCContext> {
  const user = await getAuthContext(opts.req);
  return {
    req: opts.req,
    user,
  };
}

const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
});

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Authentication required.",
    });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export function permissionProcedure(module: RbacModule, action: RbacAction) {
  return protectedProcedure.use(async ({ ctx, next }) => {
    try {
      const result = await requirePermission(ctx.user, module, action);
      return next({
        ctx: {
          ...ctx,
          user: result.user,
          permissions: result.permissions,
          scope: result.scope,
        },
      });
    } catch (error) {
      if (error instanceof RbacError) {
        throw new TRPCError({
          code: error.code,
          message: error.message,
        });
      }
      throw error;
    }
  });
}
