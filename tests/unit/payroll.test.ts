import { describe, expect, it } from "vitest";
import { computeEmployeePayroll } from "@/server/lib/payroll-calc";

describe("payroll-calc", () => {
  it("computes deterministic monthly payroll with shares and clamped EMI deductions", () => {
    const result = computeEmployeePayroll({
      employeeId: "emp-1",
      employeeName: "Alice",
      employeeCode: "EMP-01",
      payType: "MONTHLY",
      baseAmountMinor: 300_000, // $3,000.00
      standardDeductionMinor: 20_000, // $200.00
      workedDays: 22,
      absentDays: 0,
      workingDaysInPeriod: 30,
      approvedShares: [
        { id: "s1", shareAmountMinor: 50_000 }, // $500.00
      ],
      activeLoans: [
        {
          id: "loan-1",
          scheduledEmiMinor: 100_000, // $1,000.00
          remainingBalanceMinor: 75_000, // $750.00 remaining -> clamped to 75,000
        },
      ],
    });

    expect(result.baseSalaryMinor).toBe(300_000);
    expect(result.sharesMinor).toBe(50_000);
    expect(result.grossPayMinor).toBe(350_000);
    expect(result.standardDeductionMinor).toBe(20_000);
    expect(result.loanDeductionMinor).toBe(75_000);
    expect(result.netPayMinor).toBe(255_000);
  });

  it("clamps loan EMI to maxNetPayMinor when net pay is smaller than scheduled EMI", () => {
    const result = computeEmployeePayroll({
      employeeId: "emp-2",
      employeeName: "Bob",
      employeeCode: "EMP-02",
      payType: "DAILY",
      baseAmountMinor: 10_000, // $100/day
      standardDeductionMinor: 10_000,
      workedDays: 5, // $500
      absentDays: 0,
      workingDaysInPeriod: 30,
      approvedShares: [],
      activeLoans: [
        {
          id: "loan-2",
          scheduledEmiMinor: 60_000,
          remainingBalanceMinor: 120_000,
        },
      ],
    });

    // Gross = 50,000; standard deduction = 10,000 -> available for loan = 40,000
    expect(result.grossPayMinor).toBe(50_000);
    expect(result.loanDeductionMinor).toBe(40_000);
    expect(result.netPayMinor).toBe(0);
  });
});
