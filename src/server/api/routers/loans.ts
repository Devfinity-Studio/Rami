import { TRPCError } from "@trpc/server";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db } from "@/server/db";
import {
  LOAN_STATUSES,
  LOAN_TYPES,
  employeeLoans,
  loanLedgerEntries,
  users,
} from "@/server/db/schema";
import { clampRepaymentMinor } from "@/server/lib/finance-calc";
import { recordAuditEvent } from "@/server/services/audit";

export const loansRouter = createTRPCRouter({
  listLoans: permissionProcedure("loans", "view")
    .input(
      z
        .object({
          employeeId: z.string().uuid().optional(),
          status: z.enum(LOAN_STATUSES).optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const targetEmployeeId =
        ctx.scope === "own" ? ctx.user.id : input?.employeeId;

      const rows = await db
        .select({
          id: employeeLoans.id,
          employeeId: employeeLoans.employeeId,
          employeeName: users.fullName,
          employeeCode: users.employeeCode,
          loanType: employeeLoans.loanType,
          principalMinor: employeeLoans.principalMinor,
          scheduledEmiMinor: employeeLoans.scheduledEmiMinor,
          remainingBalanceMinor: employeeLoans.remainingBalanceMinor,
          startPeriod: employeeLoans.startPeriod,
          status: employeeLoans.status,
          notes: employeeLoans.notes,
          createdAt: employeeLoans.createdAt,
          updatedAt: employeeLoans.updatedAt,
        })
        .from(employeeLoans)
        .innerJoin(users, eq(employeeLoans.employeeId, users.id))
        .orderBy(desc(employeeLoans.createdAt));

      return rows.filter((r) => {
        if (targetEmployeeId && r.employeeId !== targetEmployeeId) return false;
        if (input?.status && r.status !== input.status) return false;
        return true;
      });
    }),

  getLoanLedger: permissionProcedure("loans", "view")
    .input(z.object({ loanId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const [loan] = await db
        .select()
        .from(employeeLoans)
        .where(eq(employeeLoans.id, input.loanId))
        .limit(1);

      if (!loan) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Loan not found." });
      }

      if (ctx.scope === "own" && loan.employeeId !== ctx.user.id) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You can only view your own loan ledger.",
        });
      }

      const entries = await db
        .select()
        .from(loanLedgerEntries)
        .where(eq(loanLedgerEntries.loanId, loan.id))
        .orderBy(asc(loanLedgerEntries.createdAt));

      const [employee] = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          employeeCode: users.employeeCode,
          email: users.email,
        })
        .from(users)
        .where(eq(users.id, loan.employeeId))
        .limit(1);

      return { loan, employee: employee ?? null, entries };
    }),

  createLoan: permissionProcedure("loans", "create")
    .input(
      z.object({
        employeeId: z.string().uuid(),
        loanType: z.enum(LOAN_TYPES).default("LOAN"),
        principalMinor: z.number().int().positive(),
        scheduledEmiMinor: z.number().int().positive(),
        startPeriod: z
          .string()
          .regex(/^\d{4}-\d{2}$/, "Start period must be YYYY-MM"),
        notes: z.string().trim().max(1000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only administrators can issue loans or advances.",
        });
      }

      const created = await db.transaction(async (tx) => {
        const [loan] = await tx
          .insert(employeeLoans)
          .values({
            employeeId: input.employeeId,
            issuedById: ctx.user.id,
            loanType: input.loanType,
            principalMinor: input.principalMinor,
            scheduledEmiMinor: Math.min(
              input.scheduledEmiMinor,
              input.principalMinor,
            ),
            remainingBalanceMinor: input.principalMinor,
            startPeriod: input.startPeriod,
            status: "ACTIVE",
            notes: input.notes || null,
          })
          .returning();

        if (!loan) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create loan.",
          });
        }

        await tx.insert(loanLedgerEntries).values({
          loanId: loan.id,
          actorId: ctx.user.id,
          entryType: "DISBURSEMENT",
          amountMinor: input.principalMinor,
          balanceAfterMinor: input.principalMinor,
          reason: input.notes?.trim() || `${input.loanType} disbursed`,
        });

        return loan;
      });

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "LOAN_ISSUED",
        targetType: "employee_loan",
        targetId: created.id,
        summary: `Issued ${created.loanType} of ${created.principalMinor} minor units`,
        metadata: {
          employeeId: created.employeeId,
          principalMinor: created.principalMinor,
          scheduledEmiMinor: created.scheduledEmiMinor,
          startPeriod: created.startPeriod,
        },
      });

      return created;
    }),

  adjustLoanSchedule: permissionProcedure("loans", "edit")
    .input(
      z.object({
        loanId: z.string().uuid(),
        status: z.enum(["ACTIVE", "PAUSED", "CANCELLED"]).optional(),
        scheduledEmiMinor: z.number().int().positive().optional(),
        reason: z.string().trim().min(3).max(500),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only administrators can adjust loan schedules.",
        });
      }

      const [existing] = await db
        .select()
        .from(employeeLoans)
        .where(eq(employeeLoans.id, input.loanId))
        .limit(1);

      if (!existing) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Loan not found." });
      }

      if (existing.status === "PAID_OFF") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Paid-off loans cannot be adjusted.",
        });
      }

      const nextStatus = input.status ?? existing.status;
      const nextEmi = input.scheduledEmiMinor ?? existing.scheduledEmiMinor;

      const updated = await db.transaction(async (tx) => {
        const [loan] = await tx
          .update(employeeLoans)
          .set({
            status: nextStatus,
            scheduledEmiMinor: nextEmi,
            updatedAt: new Date(),
          })
          .where(eq(employeeLoans.id, existing.id))
          .returning();

        await tx.insert(loanLedgerEntries).values({
          loanId: existing.id,
          actorId: ctx.user.id,
          entryType: "ADJUSTMENT",
          amountMinor: 0,
          balanceAfterMinor: existing.remainingBalanceMinor,
          reason: input.reason,
        });

        return loan;
      });

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "LOAN_SCHEDULE_ADJUSTED",
        targetType: "employee_loan",
        targetId: existing.id,
        summary: `Adjusted loan schedule (${nextStatus}, EMI=${nextEmi}): ${input.reason}`,
        metadata: {
          previousStatus: existing.status,
          nextStatus,
          previousEmiMinor: existing.scheduledEmiMinor,
          nextEmiMinor: nextEmi,
          reason: input.reason,
        },
      });

      return updated;
    }),

  recordManualRepayment: permissionProcedure("loans", "edit")
    .input(
      z.object({
        loanId: z.string().uuid(),
        amountMinor: z.number().int().positive(),
        reason: z.string().trim().min(3).max(500),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only administrators can record manual loan repayments.",
        });
      }

      const [existing] = await db
        .select()
        .from(employeeLoans)
        .where(eq(employeeLoans.id, input.loanId))
        .limit(1);

      if (!existing) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Loan not found." });
      }

      if (existing.remainingBalanceMinor <= 0 || existing.status === "PAID_OFF") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Loan has no remaining balance.",
        });
      }

      const appliedMinor = clampRepaymentMinor(
        input.amountMinor,
        existing.remainingBalanceMinor,
      );
      const nextBalanceMinor = existing.remainingBalanceMinor - appliedMinor;
      const nextStatus = nextBalanceMinor === 0 ? "PAID_OFF" : existing.status;

      const updated = await db.transaction(async (tx) => {
        const [loan] = await tx
          .update(employeeLoans)
          .set({
            remainingBalanceMinor: nextBalanceMinor,
            status: nextStatus,
            updatedAt: new Date(),
          })
          .where(eq(employeeLoans.id, existing.id))
          .returning();

        await tx.insert(loanLedgerEntries).values({
          loanId: existing.id,
          actorId: ctx.user.id,
          entryType: "MANUAL_REPAYMENT",
          amountMinor: -appliedMinor,
          balanceAfterMinor: nextBalanceMinor,
          reason: input.reason,
        });

        return loan;
      });

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "LOAN_MANUAL_REPAYMENT",
        targetType: "employee_loan",
        targetId: existing.id,
        summary: `Recorded manual repayment of ${appliedMinor} minor units`,
        metadata: {
          requestedMinor: input.amountMinor,
          appliedMinor,
          balanceAfterMinor: nextBalanceMinor,
          reason: input.reason,
        },
      });

      return updated;
    }),
});
