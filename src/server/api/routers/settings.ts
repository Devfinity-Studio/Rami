import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  createTRPCRouter,
  permissionProcedure,
  protectedProcedure,
} from "@/server/api/trpc";
import { db, type Database } from "@/server/db";
import {
  LOAN_DEDUCTION_MODES,
  PAY_TYPES,
  systemSettings,
} from "@/server/db/schema";
import { recordAuditEvent } from "@/server/services/audit";

export const DEFAULT_SYSTEM_SETTINGS = {
  companyName: "Rami Operations",
  currencyCode: "INR",
  currencySymbol: "₹",
  defaultPayType: "MONTHLY" as const,
  defaultStandardDeductionMinor: 0,
  autoDeductLoansInPayroll: true,
  loanDeductionMode: "SCHEDULED_EMI" as const,
  defaultLoanDeductionFixedMinor: 0,
  defaultLoanDeductionPercentBps: 1000,
  maxLoanDeductionPercentBps: 5000,
  defaultGraceMinutes: 15,
  defaultGeofenceRadiusMeters: 250,
  defaultBillOverdueDays: 30,
  salaryPayoutDay: 1,
  pfEsiDueDay: 15,
};

export async function loadOrDefaultSystemSettings(database: Database = db) {
  const [row] = await database.select().from(systemSettings).limit(1);
  if (row) return row;
  return {
    id: null,
    ...DEFAULT_SYSTEM_SETTINGS,
    updatedById: null,
    updatedAt: new Date(),
  };
}

export const settingsRouter = createTRPCRouter({
  getSystemSettings: protectedProcedure.query(async () => {
    return loadOrDefaultSystemSettings();
  }),

  updateSystemSettings: permissionProcedure("admin_rbac", "edit")
    .input(
      z.object({
        companyName: z.string().trim().min(1).max(120),
        currencyCode: z.string().trim().min(2).max(8),
        currencySymbol: z.string().trim().min(1).max(8),
        defaultPayType: z.enum(PAY_TYPES),
        defaultStandardDeductionMinor: z.number().int().nonnegative(),
        autoDeductLoansInPayroll: z.boolean(),
        loanDeductionMode: z.enum(LOAN_DEDUCTION_MODES),
        defaultLoanDeductionFixedMinor: z.number().int().nonnegative(),
        defaultLoanDeductionPercentBps: z.number().int().min(0).max(10_000),
        maxLoanDeductionPercentBps: z.number().int().min(0).max(10_000),
        defaultGraceMinutes: z.number().int().min(0).max(240),
        defaultGeofenceRadiusMeters: z.number().int().min(20).max(50_000),
        defaultBillOverdueDays: z.number().int().min(1).max(365).default(30),
        salaryPayoutDay: z.number().int().min(1).max(28).default(1),
        pfEsiDueDay: z.number().int().min(1).max(28).default(15),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only administrators can update system settings.",
        });
      }

      const [existing] = await db.select().from(systemSettings).limit(1);
      let saved;

      if (existing) {
        const [updated] = await db
          .update(systemSettings)
          .set({
            ...input,
            updatedById: ctx.user.id,
            updatedAt: new Date(),
          })
          .where(eq(systemSettings.id, existing.id))
          .returning();
        saved = updated;
      } else {
        const [inserted] = await db
          .insert(systemSettings)
          .values({
            ...input,
            updatedById: ctx.user.id,
          })
          .returning();
        saved = inserted;
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "SYSTEM_SETTINGS_UPDATED",
        targetType: "system_settings",
        targetId: saved?.id ?? "default",
        summary: `Updated system settings (loanMode=${input.loanDeductionMode}, autoDeduct=${input.autoDeductLoansInPayroll})`,
        metadata: input,
      });

      return saved;
    }),
});
