import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db, type Database } from "@/server/db";
import {
  PAY_TYPES,
  attendanceRecords,
  employeeLoans,
  loanLedgerEntries,
  payrollRuns,
  payslips,
  salaryStructures,
  shareLedger,
  users,
} from "@/server/db/schema";
import {
  computeComplianceAlerts,
  computeEmployeePayroll,
} from "@/server/lib/payroll-calc";
import { loadOrDefaultSystemSettings } from "@/server/api/routers/settings";
import { recordAuditEvent } from "@/server/services/audit";

function getPeriodDateRange(period: string): {
  startDate: string;
  endDate: string;
  workingDaysInPeriod: number;
} {
  const [yearStr, monthStr] = period.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${period}-01`,
    endDate: `${period}-${String(lastDay).padStart(2, "0")}`,
    workingDaysInPeriod: lastDay,
  };
}

async function buildPayrollPreviewData(period: string, database: Database = db) {
  const { startDate, endDate, workingDaysInPeriod } = getPeriodDateRange(period);

  const structures = await database
    .select({
      id: salaryStructures.id,
      employeeId: salaryStructures.employeeId,
      employeeName: users.fullName,
      employeeCode: users.employeeCode,
      payType: salaryStructures.payType,
      baseAmountMinor: salaryStructures.baseAmountMinor,
      standardDeductionMinor: salaryStructures.standardDeductionMinor,
      pfEnabled: salaryStructures.pfEnabled,
      pfAmountMinor: salaryStructures.pfAmountMinor,
      esiEnabled: salaryStructures.esiEnabled,
      esiAmountMinor: salaryStructures.esiAmountMinor,
    })
    .from(salaryStructures)
    .innerJoin(users, eq(salaryStructures.employeeId, users.id))
    .where(eq(users.status, "ACTIVE"));

  if (structures.length === 0) {
    return [];
  }

  const employeeIds = structures.map((s) => s.employeeId);

  const [attendanceRows, approvedShares, activeLoans, settings] =
    await Promise.all([
      database
        .select()
        .from(attendanceRecords)
        .where(inArray(attendanceRecords.userId, employeeIds)),
      database
        .select()
        .from(shareLedger)
        .where(
          and(
            inArray(shareLedger.employeeId, employeeIds),
            eq(shareLedger.status, "APPROVED"),
            isNull(shareLedger.payrollRunId),
          ),
        ),
      database
        .select()
        .from(employeeLoans)
        .where(
          and(
            inArray(employeeLoans.employeeId, employeeIds),
            eq(employeeLoans.status, "ACTIVE"),
            lte(employeeLoans.startPeriod, period),
          ),
        ),
      loadOrDefaultSystemSettings(database),
    ]);

  const loanPolicy = {
    autoDeductLoans: settings.autoDeductLoansInPayroll,
    mode: settings.loanDeductionMode,
    fixedAmountMinor: settings.defaultLoanDeductionFixedMinor,
    percentBps: settings.defaultLoanDeductionPercentBps,
    maxDeductionPercentBps: settings.maxLoanDeductionPercentBps,
  };

  return structures.map((st) => {
    const empAttendance = attendanceRows.filter(
      (a) =>
        a.userId === st.employeeId &&
        a.workDate >= startDate &&
        a.workDate <= endDate,
    );
    const workedDays = empAttendance.filter(
      (a) => a.status === "PRESENT" || a.status === "LATE" || a.status === "LEAVE",
    ).length;
    const absentDays = empAttendance.filter((a) => a.status === "ABSENT").length;

    const empShares = approvedShares.filter(
      (s) => s.employeeId === st.employeeId,
    );
    const empLoans = activeLoans.filter(
      (l) => l.employeeId === st.employeeId && l.remainingBalanceMinor > 0,
    );

    return computeEmployeePayroll({
      employeeId: st.employeeId,
      employeeName: st.employeeName,
      employeeCode: st.employeeCode,
      payType: st.payType,
      baseAmountMinor: st.baseAmountMinor,
      standardDeductionMinor: st.standardDeductionMinor,
      pfEnabled: st.pfEnabled,
      pfAmountMinor: st.pfAmountMinor,
      esiEnabled: st.esiEnabled,
      esiAmountMinor: st.esiAmountMinor,
      workedDays,
      absentDays,
      workingDaysInPeriod,
      approvedShares: empShares,
      activeLoans: empLoans,
      loanPolicy,
    });
  });
}

export const payrollRouter = createTRPCRouter({
  listSalaryStructures: permissionProcedure("payroll", "view").query(
    async ({ ctx }) => {
      const rows = await db
        .select({
          id: salaryStructures.id,
          employeeId: salaryStructures.employeeId,
          employeeName: users.fullName,
          employeeCode: users.employeeCode,
          payType: salaryStructures.payType,
          baseAmountMinor: salaryStructures.baseAmountMinor,
          standardDeductionMinor: salaryStructures.standardDeductionMinor,
          pfEnabled: salaryStructures.pfEnabled,
          pfAmountMinor: salaryStructures.pfAmountMinor,
          esiEnabled: salaryStructures.esiEnabled,
          esiAmountMinor: salaryStructures.esiAmountMinor,
          updatedAt: salaryStructures.updatedAt,
        })
        .from(salaryStructures)
        .innerJoin(users, eq(salaryStructures.employeeId, users.id))
        .orderBy(desc(salaryStructures.updatedAt));

      if (ctx.scope === "own") {
        return rows.filter((r) => r.employeeId === ctx.user.id);
      }
      return rows;
    },
  ),

  upsertSalaryStructure: permissionProcedure("payroll", "edit")
    .input(
      z.object({
        employeeId: z.string().uuid(),
        payType: z.enum(PAY_TYPES).default("MONTHLY"),
        baseAmountMinor: z.number().int().nonnegative(),
        standardDeductionMinor: z.number().int().nonnegative().default(0),
        pfEnabled: z.boolean().default(false),
        pfAmountMinor: z.number().int().nonnegative().default(0),
        esiEnabled: z.boolean().default(false),
        esiAmountMinor: z.number().int().nonnegative().default(0),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only payroll administrators can configure salary structures.",
        });
      }

      const [existing] = await db
        .select()
        .from(salaryStructures)
        .where(eq(salaryStructures.employeeId, input.employeeId))
        .limit(1);

      let structure;
      if (existing) {
        const [updated] = await db
          .update(salaryStructures)
          .set({
            payType: input.payType,
            baseAmountMinor: input.baseAmountMinor,
            standardDeductionMinor: input.standardDeductionMinor,
            pfEnabled: input.pfEnabled,
            pfAmountMinor: input.pfEnabled ? input.pfAmountMinor : 0,
            esiEnabled: input.esiEnabled,
            esiAmountMinor: input.esiEnabled ? input.esiAmountMinor : 0,
            updatedById: ctx.user.id,
            updatedAt: new Date(),
          })
          .where(eq(salaryStructures.id, existing.id))
          .returning();
        structure = updated;
      } else {
        const [inserted] = await db
          .insert(salaryStructures)
          .values({
            employeeId: input.employeeId,
            payType: input.payType,
            baseAmountMinor: input.baseAmountMinor,
            standardDeductionMinor: input.standardDeductionMinor,
            pfEnabled: input.pfEnabled,
            pfAmountMinor: input.pfEnabled ? input.pfAmountMinor : 0,
            esiEnabled: input.esiEnabled,
            esiAmountMinor: input.esiEnabled ? input.esiAmountMinor : 0,
            updatedById: ctx.user.id,
          })
          .returning();
        structure = inserted;
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "SALARY_STRUCTURE_UPSERTED",
        targetType: "salary_structure",
        targetId: structure?.id ?? input.employeeId,
        summary: `Updated salary structure (${input.payType}, base=${input.baseAmountMinor})`,
        metadata: {
          employeeId: input.employeeId,
          payType: input.payType,
          baseAmountMinor: input.baseAmountMinor,
          standardDeductionMinor: input.standardDeductionMinor,
        },
      });

      return structure;
    }),

  listRuns: permissionProcedure("payroll", "view").query(async () => {
    return db.select().from(payrollRuns).orderBy(desc(payrollRuns.period));
  }),

  getComplianceAlerts: permissionProcedure("payroll", "view").query(async () => {
    const [settings, structures] = await Promise.all([
      loadOrDefaultSystemSettings(),
      db
        .select({
          pfEnabled: salaryStructures.pfEnabled,
          esiEnabled: salaryStructures.esiEnabled,
        })
        .from(salaryStructures),
    ]);

    const pfEnrolledCount = structures.filter((s) => s.pfEnabled).length;
    const esiEnrolledCount = structures.filter((s) => s.esiEnabled).length;

    return computeComplianceAlerts({
      salaryPayoutDay: settings.salaryPayoutDay,
      pfEsiDueDay: settings.pfEsiDueDay,
      pfEnrolledCount,
      esiEnrolledCount,
    });
  }),

  previewRun: permissionProcedure("payroll", "view")
    .input(
      z.object({
        period: z.string().regex(/^\d{4}-\d{2}$/, "Period must be YYYY-MM"),
      }),
    )
    .query(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only payroll administrators can preview payroll runs.",
        });
      }
      return buildPayrollPreviewData(input.period);
    }),

  finalizeRun: permissionProcedure("payroll", "create")
    .input(
      z.object({
        period: z.string().regex(/^\d{4}-\d{2}$/, "Period must be YYYY-MM"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only payroll administrators can finalize payroll runs.",
        });
      }

      const [existingRun] = await db
        .select()
        .from(payrollRuns)
        .where(eq(payrollRuns.period, input.period))
        .limit(1);

      if (existingRun?.status === "FINALIZED") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Payroll run for ${input.period} is already finalized and locked.`,
        });
      }

      const result = await db.transaction(async (tx) => {
        const items = await buildPayrollPreviewData(input.period, tx as unknown as Database);
        if (items.length === 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "No active employees have configured salary structures.",
          });
        }

        const totalGrossMinor = items.reduce(
          (acc, i) => acc + i.grossPayMinor,
          0,
        );
        const totalNetMinor = items.reduce((acc, i) => acc + i.netPayMinor, 0);
        const now = new Date();

        const [run] = await tx
          .insert(payrollRuns)
          .values({
            period: input.period,
            status: "FINALIZED",
            employeeCount: items.length,
            totalGrossMinor,
            totalNetMinor,
            createdById: ctx.user.id,
            finalizedById: ctx.user.id,
            finalizedAt: now,
          })
          .returning();

        if (!run) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create finalized payroll run.",
          });
        }

        for (const item of items) {
          // 1. Insert immutable payslip snapshot
          await tx.insert(payslips).values({
            payrollRunId: run.id,
            employeeId: item.employeeId,
            employeeNameSnapshot: item.employeeName,
            employeeCodeSnapshot: item.employeeCode,
            period: input.period,
            payType: item.payType,
            workedDays: item.workedDays,
            absentDays: item.absentDays,
            baseSalaryMinor: item.baseSalaryMinor,
            sharesMinor: item.sharesMinor,
            grossPayMinor: item.grossPayMinor,
            standardDeductionMinor: item.standardDeductionMinor,
            loanDeductionMinor: item.loanDeductionMinor,
            netPayMinor: item.netPayMinor,
            breakdown: {
              basePayMinor: item.baseSalaryMinor,
              sharesMinor: item.sharesMinor,
              standardDeductionMinor: item.standardDeductionMinor,
              pfDeductionMinor: item.pfDeductionMinor,
              esiDeductionMinor: item.esiDeductionMinor,
              loanDeductions: item.loanDeductions,
              shareEntryIds: item.shareEntryIds,
            },
          });

          // 2. Apply idempotent loan EMI deductions
          for (const ld of item.loanDeductions) {
            const [loan] = await tx
              .select()
              .from(employeeLoans)
              .where(eq(employeeLoans.id, ld.loanId))
              .limit(1);

            if (!loan || loan.remainingBalanceMinor <= 0) continue;

            const nextBalance = Math.max(
              0,
              loan.remainingBalanceMinor - ld.deductedMinor,
            );
            const [insertedLedger] = await tx
              .insert(loanLedgerEntries)
              .values({
                loanId: loan.id,
                payrollRunId: run.id,
                actorId: ctx.user.id,
                entryType: "PAYROLL_EMI",
                amountMinor: -ld.deductedMinor,
                balanceAfterMinor: nextBalance,
                reason: `Payroll EMI deduction (${input.period})`,
              })
              .onConflictDoNothing({
                target: [
                  loanLedgerEntries.loanId,
                  loanLedgerEntries.payrollRunId,
                ],
              })
              .returning();

            if (insertedLedger) {
              await tx
                .update(employeeLoans)
                .set({
                  remainingBalanceMinor: nextBalance,
                  status: nextBalance === 0 ? "PAID_OFF" : loan.status,
                  updatedAt: now,
                })
                .where(eq(employeeLoans.id, loan.id));
            }
          }

          // 3. Mark approved shares as PAID and lock to this payrollRunId
          if (item.shareEntryIds.length > 0) {
            await tx
              .update(shareLedger)
              .set({
                status: "PAID",
                payrollRunId: run.id,
              })
              .where(inArray(shareLedger.id, item.shareEntryIds));
          }
        }

        return run;
      });

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "PAYROLL_FINALIZED",
        targetType: "payroll_run",
        targetId: result.id,
        summary: `Finalized payroll run ${input.period} (${result.employeeCount} employees)`,
        metadata: {
          period: input.period,
          employeeCount: result.employeeCount,
          totalGrossMinor: result.totalGrossMinor,
          totalNetMinor: result.totalNetMinor,
        },
      });

      return result;
    }),

  listPayslips: permissionProcedure("payroll", "view")
    .input(
      z
        .object({
          period: z.string().optional(),
          employeeId: z.string().uuid().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const targetEmployeeId =
        ctx.scope === "own" ? ctx.user.id : input?.employeeId;

      const rows = await db
        .select()
        .from(payslips)
        .orderBy(desc(payslips.period), desc(payslips.createdAt));

      return rows.filter((p) => {
        if (targetEmployeeId && p.employeeId !== targetEmployeeId) return false;
        if (input?.period && p.period !== input.period) return false;
        return true;
      });
    }),
});
