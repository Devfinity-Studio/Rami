import { calculateEmiDeductionMinor } from "./finance-calc";

export interface PayrollLoanPolicy {
  autoDeductLoans: boolean;
  mode: "SCHEDULED_EMI" | "FIXED_AMOUNT" | "PERCENT_OF_NET";
  fixedAmountMinor: number;
  percentBps: number;
  maxDeductionPercentBps: number;
}

export interface PayrollEmployeeCalcInput {
  employeeId: string;
  employeeName: string;
  employeeCode: string | null;
  payType: "MONTHLY" | "DAILY";
  baseAmountMinor: number;
  standardDeductionMinor: number;
  pfEnabled?: boolean;
  pfAmountMinor?: number;
  esiEnabled?: boolean;
  esiAmountMinor?: number;
  workedDays: number;
  absentDays: number;
  workingDaysInPeriod: number;
  approvedShares: Array<{ id: string; shareAmountMinor: number }>;
  activeLoans: Array<{
    id: string;
    scheduledEmiMinor: number;
    remainingBalanceMinor: number;
  }>;
  loanPolicy?: PayrollLoanPolicy;
}

export interface PayrollEmployeeCalcResult {
  employeeId: string;
  employeeName: string;
  employeeCode: string | null;
  payType: "MONTHLY" | "DAILY";
  workedDays: number;
  absentDays: number;
  baseSalaryMinor: number;
  sharesMinor: number;
  grossPayMinor: number;
  standardDeductionMinor: number;
  pfDeductionMinor: number;
  esiDeductionMinor: number;
  loanDeductionMinor: number;
  netPayMinor: number;
  loanDeductions: Array<{ loanId: string; deductedMinor: number }>;
  shareEntryIds: string[];
}

export function computeEmployeePayroll(
  input: PayrollEmployeeCalcInput,
): PayrollEmployeeCalcResult {
  const safeWorkingDays = Math.max(1, input.workingDaysInPeriod);
  let baseSalaryMinor = 0;

  if (input.payType === "DAILY") {
    baseSalaryMinor = Math.max(0, input.baseAmountMinor * input.workedDays);
  } else {
    if (input.absentDays > 0) {
      const payableDays = Math.max(0, safeWorkingDays - input.absentDays);
      baseSalaryMinor = Math.round(
        (input.baseAmountMinor * payableDays) / safeWorkingDays,
      );
    } else {
      baseSalaryMinor = Math.max(0, input.baseAmountMinor);
    }
  }

  const sharesMinor = input.approvedShares.reduce(
    (acc, s) => acc + Math.max(0, s.shareAmountMinor),
    0,
  );
  const grossPayMinor = baseSalaryMinor + sharesMinor;
  const standardDeductionMinor = Math.min(
    Math.max(0, input.standardDeductionMinor),
    grossPayMinor,
  );

  let remainingForStatutory = Math.max(0, grossPayMinor - standardDeductionMinor);
  const pfDeductionMinor = input.pfEnabled
    ? Math.min(Math.max(0, input.pfAmountMinor ?? 0), remainingForStatutory)
    : 0;
  remainingForStatutory -= pfDeductionMinor;

  const esiDeductionMinor = input.esiEnabled
    ? Math.min(Math.max(0, input.esiAmountMinor ?? 0), remainingForStatutory)
    : 0;

  const availableAfterStd = Math.max(
    0,
    grossPayMinor - standardDeductionMinor - pfDeductionMinor - esiDeductionMinor,
  );
  const policy: PayrollLoanPolicy = input.loanPolicy ?? {
    autoDeductLoans: true,
    mode: "SCHEDULED_EMI",
    fixedAmountMinor: 0,
    percentBps: 0,
    maxDeductionPercentBps: 10_000,
  };

  let loanDeductionMinor = 0;
  const loanDeductions: Array<{ loanId: string; deductedMinor: number }> = [];

  if (policy.autoDeductLoans && availableAfterStd > 0 && input.activeLoans.length > 0) {
    const cappedPool = Math.min(
      availableAfterStd,
      Math.round(
        (availableAfterStd * Math.max(0, Math.min(10_000, policy.maxDeductionPercentBps))) /
          10_000,
      ),
    );

    let remainingPool = cappedPool;
    if (policy.mode === "FIXED_AMOUNT") {
      remainingPool = Math.min(cappedPool, Math.max(0, policy.fixedAmountMinor));
    } else if (policy.mode === "PERCENT_OF_NET") {
      remainingPool = Math.min(
        cappedPool,
        Math.round(
          (availableAfterStd * Math.max(0, Math.min(10_000, policy.percentBps))) /
            10_000,
        ),
      );
    }

    for (const loan of input.activeLoans) {
      if (remainingPool <= 0) break;
      const targetForLoan =
        policy.mode === "SCHEDULED_EMI" ? loan.scheduledEmiMinor : remainingPool;
      const deducted = calculateEmiDeductionMinor({
        scheduledEmiMinor: targetForLoan,
        remainingBalanceMinor: loan.remainingBalanceMinor,
        maxNetPayMinor: remainingPool,
      });
      if (deducted > 0) {
        loanDeductions.push({ loanId: loan.id, deductedMinor: deducted });
        loanDeductionMinor += deducted;
        remainingPool -= deducted;
      }
    }
  }

  const netPayMinor = Math.max(
    0,
    grossPayMinor -
      standardDeductionMinor -
      pfDeductionMinor -
      esiDeductionMinor -
      loanDeductionMinor,
  );

  return {
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    employeeCode: input.employeeCode,
    payType: input.payType,
    workedDays: input.workedDays,
    absentDays: input.absentDays,
    baseSalaryMinor,
    sharesMinor,
    grossPayMinor,
    standardDeductionMinor,
    pfDeductionMinor,
    esiDeductionMinor,
    loanDeductionMinor,
    netPayMinor,
    loanDeductions,
    shareEntryIds: input.approvedShares.map((s) => s.id),
  };
}

export interface ComplianceAlertsResult {
  salaryPayoutDay: number;
  daysUntilSalaryPayout: number;
  isSalaryPayoutToday: boolean;
  isSalaryPayoutSoon: boolean;
  pfEsiDueDay: number;
  daysUntilPfEsiDue: number;
  isPfEsiReminderActive: boolean;
  isPfEsiDueToday: boolean;
  pfEnrolledCount: number;
  esiEnrolledCount: number;
}

function daysUntilDayOfMonth(now: Date, targetDay: number): number {
  const safeTarget = Math.min(28, Math.max(1, Math.round(targetDay)));
  const currentDay = now.getDate();
  if (currentDay <= safeTarget) {
    return safeTarget - currentDay;
  }
  const daysInThisMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
  ).getDate();
  return daysInThisMonth - currentDay + safeTarget;
}

export function computeComplianceAlerts(input: {
  salaryPayoutDay: number;
  pfEsiDueDay: number;
  pfEnrolledCount: number;
  esiEnrolledCount: number;
  now?: Date;
}): ComplianceAlertsResult {
  const now = input.now ?? new Date();
  const salaryPayoutDay = Math.min(28, Math.max(1, input.salaryPayoutDay));
  const pfEsiDueDay = Math.min(28, Math.max(1, input.pfEsiDueDay));

  const daysUntilSalaryPayout = daysUntilDayOfMonth(now, salaryPayoutDay);
  const daysUntilPfEsiDue = daysUntilDayOfMonth(now, pfEsiDueDay);

  return {
    salaryPayoutDay,
    daysUntilSalaryPayout,
    isSalaryPayoutToday: daysUntilSalaryPayout === 0,
    isSalaryPayoutSoon:
      daysUntilSalaryPayout > 0 && daysUntilSalaryPayout <= 3,
    pfEsiDueDay,
    daysUntilPfEsiDue,
    isPfEsiReminderActive:
      daysUntilPfEsiDue >= 0 && daysUntilPfEsiDue <= 5,
    isPfEsiDueToday: daysUntilPfEsiDue === 0,
    pfEnrolledCount: input.pfEnrolledCount,
    esiEnrolledCount: input.esiEnrolledCount,
  };
}
