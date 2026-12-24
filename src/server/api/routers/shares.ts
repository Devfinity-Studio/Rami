import { TRPCError } from "@trpc/server";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db, type Database } from "@/server/db";
import {
  SHARE_LEDGER_STATUSES,
  SHARE_RULE_TYPES,
  shareLedger,
  shareRules,
  users,
} from "@/server/db/schema";
import { calculateShareAmountMinor } from "@/server/lib/finance-calc";
import { recordAuditEvent } from "@/server/services/audit";

export async function accrueShareForWonDeal(
  params: {
    dealId: string;
    dealTitle: string;
    dealValueMinor: number;
    attributedEmployeeId: string | null;
    actorId: string;
  },
  database: Database = db,
) {
  if (!params.attributedEmployeeId || params.dealValueMinor <= 0) {
    return null;
  }

  // Prefer employee-specific active DEAL_COMMISSION rule, fallback to company-wide rule (employeeId IS NULL)
  const matchingRules = await database
    .select()
    .from(shareRules)
    .where(
      and(
        eq(shareRules.ruleType, "DEAL_COMMISSION"),
        eq(shareRules.isActive, true),
        or(
          eq(shareRules.employeeId, params.attributedEmployeeId),
          isNull(shareRules.employeeId),
        ),
      ),
    )
    .orderBy(desc(shareRules.effectiveFrom));

  const rule =
    matchingRules.find((r) => r.employeeId === params.attributedEmployeeId) ??
    matchingRules[0];

  if (!rule) {
    return null;
  }

  const shareAmountMinor = calculateShareAmountMinor(
    params.dealValueMinor,
    rule.rateBps,
  );
  if (shareAmountMinor <= 0) {
    return null;
  }

  const [entry] = await database
    .insert(shareLedger)
    .values({
      employeeId: params.attributedEmployeeId,
      dealId: params.dealId,
      ruleId: rule.id,
      basisAmountMinor: params.dealValueMinor,
      rateBps: rule.rateBps,
      shareAmountMinor,
      status: "ACCRUED",
      description: `Commission (${(rule.rateBps / 100).toFixed(2)}%) for Won deal: ${params.dealTitle}`,
    })
    .onConflictDoNothing({
      target: [shareLedger.dealId, shareLedger.employeeId],
    })
    .returning();

  if (entry) {
    await recordAuditEvent(
      {
        actorId: params.actorId,
        action: "SHARE_ACCRUED",
        targetType: "share_ledger",
        targetId: entry.id,
        summary: `Accrued ${entry.shareAmountMinor} minor units for Won deal ${params.dealTitle}`,
        metadata: {
          dealId: params.dealId,
          employeeId: params.attributedEmployeeId,
          ruleId: rule.id,
          rateBps: rule.rateBps,
          shareAmountMinor,
        },
      },
      database,
    );
  }

  return entry ?? null;
}

export const sharesRouter = createTRPCRouter({
  listRules: permissionProcedure("shares", "view").query(async ({ ctx }) => {
    const rows = await db
      .select({
        id: shareRules.id,
        employeeId: shareRules.employeeId,
        employeeName: users.fullName,
        name: shareRules.name,
        ruleType: shareRules.ruleType,
        rateBps: shareRules.rateBps,
        isActive: shareRules.isActive,
        effectiveFrom: shareRules.effectiveFrom,
        createdAt: shareRules.createdAt,
      })
      .from(shareRules)
      .leftJoin(users, eq(shareRules.employeeId, users.id))
      .orderBy(desc(shareRules.createdAt));

    if (ctx.scope === "own") {
      return rows.filter(
        (r) => r.employeeId === ctx.user.id || r.employeeId === null,
      );
    }

    return rows;
  }),

  upsertRule: permissionProcedure("shares", "edit")
    .input(
      z.object({
        id: z.string().uuid().optional(),
        employeeId: z.string().uuid().nullable().optional(),
        name: z.string().trim().min(2).max(120),
        ruleType: z.enum(SHARE_RULE_TYPES).default("DEAL_COMMISSION"),
        rateBps: z.number().int().min(1).max(10_000),
        isActive: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only administrators can configure percentage share rules.",
        });
      }

      let rule;
      if (input.id) {
        const [updated] = await db
          .update(shareRules)
          .set({
            employeeId: input.employeeId ?? null,
            name: input.name,
            ruleType: input.ruleType,
            rateBps: input.rateBps,
            isActive: input.isActive,
            updatedAt: new Date(),
          })
          .where(eq(shareRules.id, input.id))
          .returning();
        rule = updated;
      } else {
        const [inserted] = await db
          .insert(shareRules)
          .values({
            employeeId: input.employeeId ?? null,
            name: input.name,
            ruleType: input.ruleType,
            rateBps: input.rateBps,
            isActive: input.isActive,
            createdById: ctx.user.id,
          })
          .returning();
        rule = inserted;
      }

      if (!rule) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Share rule not found.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "SHARE_RULE_UPSERTED",
        targetType: "share_rule",
        targetId: rule.id,
        summary: `Configured share rule ${rule.name} (${(rule.rateBps / 100).toFixed(2)}%)`,
        metadata: {
          employeeId: rule.employeeId,
          ruleType: rule.ruleType,
          rateBps: rule.rateBps,
          isActive: rule.isActive,
        },
      });

      return rule;
    }),

  listLedger: permissionProcedure("shares", "view")
    .input(
      z
        .object({
          employeeId: z.string().uuid().optional(),
          status: z.enum(SHARE_LEDGER_STATUSES).optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const targetEmployeeId =
        ctx.scope === "own" ? ctx.user.id : input?.employeeId;

      const rows = await db
        .select({
          id: shareLedger.id,
          employeeId: shareLedger.employeeId,
          employeeName: users.fullName,
          dealId: shareLedger.dealId,
          ruleId: shareLedger.ruleId,
          payrollRunId: shareLedger.payrollRunId,
          basisAmountMinor: shareLedger.basisAmountMinor,
          rateBps: shareLedger.rateBps,
          shareAmountMinor: shareLedger.shareAmountMinor,
          status: shareLedger.status,
          description: shareLedger.description,
          approvedAt: shareLedger.approvedAt,
          createdAt: shareLedger.createdAt,
        })
        .from(shareLedger)
        .innerJoin(users, eq(shareLedger.employeeId, users.id))
        .orderBy(desc(shareLedger.createdAt));

      return rows.filter((r) => {
        if (targetEmployeeId && r.employeeId !== targetEmployeeId) return false;
        if (input?.status && r.status !== input.status) return false;
        return true;
      });
    }),

  approveShareEntry: permissionProcedure("shares", "edit")
    .input(z.object({ entryId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only administrators can approve share payouts.",
        });
      }

      const [existing] = await db
        .select()
        .from(shareLedger)
        .where(eq(shareLedger.id, input.entryId))
        .limit(1);

      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Share ledger entry not found.",
        });
      }

      if (existing.status !== "ACCRUED") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Only ACCRUED share entries can be approved (current: ${existing.status}).`,
        });
      }

      const [updated] = await db
        .update(shareLedger)
        .set({
          status: "APPROVED",
          approvedById: ctx.user.id,
          approvedAt: new Date(),
        })
        .where(eq(shareLedger.id, existing.id))
        .returning();

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "SHARE_APPROVED",
        targetType: "share_ledger",
        targetId: existing.id,
        summary: `Approved share payout of ${existing.shareAmountMinor} minor units`,
        metadata: {
          employeeId: existing.employeeId,
          shareAmountMinor: existing.shareAmountMinor,
        },
      });

      return updated;
    }),
});
