import { and, desc, eq, gte, ilike, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db } from "@/server/db";
import { auditLogs, users } from "@/server/db/schema";

export const auditRouter = createTRPCRouter({
  list: permissionProcedure("admin_rbac", "view")
    .input(
      z
        .object({
          action: z.string().trim().max(64).optional(),
          actorId: z.string().uuid().optional(),
          targetType: z.string().trim().max(64).optional(),
          search: z.string().trim().max(120).optional(),
          from: z.coerce.date().optional(),
          to: z.coerce.date().optional(),
          page: z.number().int().min(1).default(1),
          pageSize: z.number().int().min(1).max(100).default(25),
        })
        .optional(),
    )
    .query(async ({ input }) => {
      const page = input?.page ?? 1;
      const pageSize = input?.pageSize ?? 25;
      const offset = (page - 1) * pageSize;

      const conditions = [];

      if (input?.action) {
        conditions.push(eq(auditLogs.action, input.action));
      }

      if (input?.actorId) {
        conditions.push(eq(auditLogs.actorId, input.actorId));
      }

      if (input?.targetType) {
        conditions.push(eq(auditLogs.targetType, input.targetType));
      }

      if (input?.search) {
        conditions.push(ilike(auditLogs.summary, `%${input.search}%`));
      }

      if (input?.from) {
        conditions.push(gte(auditLogs.createdAt, input.from));
      }

      if (input?.to) {
        conditions.push(lte(auditLogs.createdAt, input.to));
      }

      const whereClause =
        conditions.length > 0 ? and(...conditions) : undefined;

      const [items, countRows] = await Promise.all([
        db
          .select({
            id: auditLogs.id,
            actorId: auditLogs.actorId,
            actorName: users.fullName,
            actorEmail: users.email,
            action: auditLogs.action,
            targetType: auditLogs.targetType,
            targetId: auditLogs.targetId,
            summary: auditLogs.summary,
            metadata: auditLogs.metadata,
            createdAt: auditLogs.createdAt,
          })
          .from(auditLogs)
          .leftJoin(users, eq(auditLogs.actorId, users.id))
          .where(whereClause)
          .orderBy(desc(auditLogs.createdAt))
          .limit(pageSize)
          .offset(offset),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(auditLogs)
          .where(whereClause),
      ]);

      const total = Number(countRows[0]?.count ?? 0);

      return {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    }),
});
