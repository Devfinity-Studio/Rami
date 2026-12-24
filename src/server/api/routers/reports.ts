import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db } from "@/server/db";
import {
  attendanceRecords,
  employeeLoans,
  fuelLogs,
  odometerLogs,
  payslips,
  roles,
  shareLedger,
  users,
  vehicles,
} from "@/server/db/schema";

const reportFilterSchema = z
  .object({
    dateFrom: z.string().optional(),
    dateTo: z.string().optional(),
    employeeId: z.string().uuid().optional(),
    roleId: z.string().uuid().optional(),
  })
  .optional();

function inDateRange(
  dateVal: Date | string,
  dateFrom?: string,
  dateTo?: string,
): boolean {
  const iso =
    typeof dateVal === "string"
      ? dateVal.slice(0, 10)
      : dateVal.toISOString().slice(0, 10);
  if (dateFrom && iso < dateFrom) return false;
  if (dateTo && iso > dateTo) return false;
  return true;
}

export const reportsRouter = createTRPCRouter({
  getAttendanceReport: permissionProcedure("reports", "view")
    .input(reportFilterSchema)
    .query(async ({ ctx, input }) => {
      const targetEmployeeId =
        ctx.scope === "own" ? ctx.user.id : input?.employeeId;

      const rows = await db
        .select({
          id: attendanceRecords.id,
          workDate: attendanceRecords.workDate,
          employeeId: attendanceRecords.userId,
          employeeName: users.fullName,
          roleId: users.roleId,
          roleName: roles.name,
          status: attendanceRecords.status,
          checkInAt: attendanceRecords.checkInAt,
          checkOutAt: attendanceRecords.checkOutAt,
          notes: attendanceRecords.notes,
        })
        .from(attendanceRecords)
        .innerJoin(users, eq(attendanceRecords.userId, users.id))
        .innerJoin(roles, eq(users.roleId, roles.id))
        .orderBy(desc(attendanceRecords.workDate));

      return rows.filter((r) => {
        if (targetEmployeeId && r.employeeId !== targetEmployeeId) return false;
        if (input?.roleId && r.roleId !== input.roleId) return false;
        if (!inDateRange(r.workDate, input?.dateFrom, input?.dateTo)) {
          return false;
        }
        return true;
      });
    }),

  getPayrollReport: permissionProcedure("reports", "view")
    .input(reportFilterSchema)
    .query(async ({ ctx, input }) => {
      const targetEmployeeId =
        ctx.scope === "own" ? ctx.user.id : input?.employeeId;

      const rows = await db
        .select({
          id: payslips.id,
          period: payslips.period,
          employeeId: payslips.employeeId,
          employeeName: payslips.employeeNameSnapshot,
          roleId: users.roleId,
          roleName: roles.name,
          payType: payslips.payType,
          baseSalaryMinor: payslips.baseSalaryMinor,
          sharesMinor: payslips.sharesMinor,
          grossPayMinor: payslips.grossPayMinor,
          standardDeductionMinor: payslips.standardDeductionMinor,
          loanDeductionMinor: payslips.loanDeductionMinor,
          netPayMinor: payslips.netPayMinor,
          createdAt: payslips.createdAt,
        })
        .from(payslips)
        .innerJoin(users, eq(payslips.employeeId, users.id))
        .innerJoin(roles, eq(users.roleId, roles.id))
        .orderBy(desc(payslips.period));

      return rows.filter((r) => {
        if (targetEmployeeId && r.employeeId !== targetEmployeeId) return false;
        if (input?.roleId && r.roleId !== input.roleId) return false;
        if (input?.dateFrom && `${r.period}-01` < input.dateFrom) return false;
        if (input?.dateTo && `${r.period}-01` > input.dateTo) return false;
        return true;
      });
    }),

  getLoansReport: permissionProcedure("reports", "view")
    .input(reportFilterSchema)
    .query(async ({ ctx, input }) => {
      const targetEmployeeId =
        ctx.scope === "own" ? ctx.user.id : input?.employeeId;

      const rows = await db
        .select({
          id: employeeLoans.id,
          employeeId: employeeLoans.employeeId,
          employeeName: users.fullName,
          roleId: users.roleId,
          roleName: roles.name,
          loanType: employeeLoans.loanType,
          principalMinor: employeeLoans.principalMinor,
          scheduledEmiMinor: employeeLoans.scheduledEmiMinor,
          remainingBalanceMinor: employeeLoans.remainingBalanceMinor,
          startPeriod: employeeLoans.startPeriod,
          status: employeeLoans.status,
          createdAt: employeeLoans.createdAt,
        })
        .from(employeeLoans)
        .innerJoin(users, eq(employeeLoans.employeeId, users.id))
        .innerJoin(roles, eq(users.roleId, roles.id))
        .orderBy(desc(employeeLoans.createdAt));

      return rows.filter((r) => {
        if (targetEmployeeId && r.employeeId !== targetEmployeeId) return false;
        if (input?.roleId && r.roleId !== input.roleId) return false;
        if (!inDateRange(r.createdAt, input?.dateFrom, input?.dateTo)) {
          return false;
        }
        return true;
      });
    }),

  getSharesReport: permissionProcedure("reports", "view")
    .input(reportFilterSchema)
    .query(async ({ ctx, input }) => {
      const targetEmployeeId =
        ctx.scope === "own" ? ctx.user.id : input?.employeeId;

      const rows = await db
        .select({
          id: shareLedger.id,
          employeeId: shareLedger.employeeId,
          employeeName: users.fullName,
          roleId: users.roleId,
          roleName: roles.name,
          basisAmountMinor: shareLedger.basisAmountMinor,
          rateBps: shareLedger.rateBps,
          shareAmountMinor: shareLedger.shareAmountMinor,
          status: shareLedger.status,
          description: shareLedger.description,
          createdAt: shareLedger.createdAt,
        })
        .from(shareLedger)
        .innerJoin(users, eq(shareLedger.employeeId, users.id))
        .innerJoin(roles, eq(users.roleId, roles.id))
        .orderBy(desc(shareLedger.createdAt));

      return rows.filter((r) => {
        if (targetEmployeeId && r.employeeId !== targetEmployeeId) return false;
        if (input?.roleId && r.roleId !== input.roleId) return false;
        if (!inDateRange(r.createdAt, input?.dateFrom, input?.dateTo)) {
          return false;
        }
        return true;
      });
    }),

  getFleetReport: permissionProcedure("reports", "view")
    .input(reportFilterSchema)
    .query(async ({ ctx, input }) => {
      const targetEmployeeId =
        ctx.scope === "own" ? ctx.user.id : input?.employeeId;

      const [odoRows, fuelRows] = await Promise.all([
        db
          .select({
            id: odometerLogs.id,
            plateNumber: vehicles.plateNumber,
            vehicleModel: vehicles.model,
            employeeId: odometerLogs.employeeId,
            employeeName: users.fullName,
            roleId: users.roleId,
            distanceKm: odometerLogs.distanceKm,
            hasGap: odometerLogs.hasGap,
            loggedAt: odometerLogs.loggedAt,
          })
          .from(odometerLogs)
          .innerJoin(vehicles, eq(odometerLogs.vehicleId, vehicles.id))
          .innerJoin(users, eq(odometerLogs.employeeId, users.id))
          .orderBy(desc(odometerLogs.loggedAt)),
        db
          .select({
            id: fuelLogs.id,
            plateNumber: vehicles.plateNumber,
            vehicleModel: vehicles.model,
            employeeId: fuelLogs.employeeId,
            employeeName: users.fullName,
            roleId: users.roleId,
            litersMl: fuelLogs.litersMl,
            totalCostMinor: fuelLogs.totalCostMinor,
            isFullTank: fuelLogs.isFullTank,
            filledAt: fuelLogs.filledAt,
          })
          .from(fuelLogs)
          .innerJoin(vehicles, eq(fuelLogs.vehicleId, vehicles.id))
          .innerJoin(users, eq(fuelLogs.employeeId, users.id))
          .orderBy(desc(fuelLogs.filledAt)),
      ]);

      const filteredOdo = odoRows.filter((r) => {
        if (targetEmployeeId && r.employeeId !== targetEmployeeId) return false;
        if (input?.roleId && r.roleId !== input.roleId) return false;
        if (!inDateRange(r.loggedAt, input?.dateFrom, input?.dateTo)) {
          return false;
        }
        return true;
      });

      const filteredFuel = fuelRows.filter((r) => {
        if (targetEmployeeId && r.employeeId !== targetEmployeeId) return false;
        if (input?.roleId && r.roleId !== input.roleId) return false;
        if (!inDateRange(r.filledAt, input?.dateFrom, input?.dateTo)) {
          return false;
        }
        return true;
      });

      return {
        odometerLogs: filteredOdo,
        fuelLogs: filteredFuel,
      };
    }),
});
