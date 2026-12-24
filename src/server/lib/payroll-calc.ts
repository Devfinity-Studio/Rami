import { calculateEmiDeductionMinor } from "./finance-calc";

export interface PayrollEmployeeCalcInput {
  employeeId: string;
  employeeName: string;
  employeeCode: string | null;
  payType: "MONTHLY" | "DAILY";
  baseAmountMinor: number;
  standardDeductionMinor: number;
  workedDays: number;
  absentDays: number;
  workingDaysInPeriod: number;
  approvedShares: Array<{ id: string; shareAmountMinor: number }>;
  activeLoans: Array<{
    id: string;
    scheduledEmiMinor: number;
    remainingBalanceMinor: number;
  }>;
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

  let availableForLoans = Math.max(0, grossPayMinor - standardDeductionMinor);
  let loanDeductionMinor = 0;
  const loanDeductions: Array<{ loanId: string; deductedMinor: number }> = [];

  for (const loan of input.activeLoans) {
    if (availableForLoans <= 0) break;
    const deducted = calculateEmiDeductionMinor({
      scheduledEmiMinor: loan.scheduledEmiMinor,
      remainingBalanceMinor: loan.remainingBalanceMinor,
      maxNetPayMinor: availableForLoans,
    });
    if (deducted > 0) {
      loanDeductions.push({ loanId: loan.id, deductedMinor: deducted });
      loanDeductionMinor += deducted;
      availableForLoans -= deducted;
    }
  }

  const netPayMinor = Math.max(
    0,
    grossPayMinor - standardDeductionMinor - loanDeductionMinor,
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
    loanDeductionMinor,
    netPayMinor,
    loanDeductions,
    shareEntryIds: input.approvedShares.map((s) => s.id),
  };
}
