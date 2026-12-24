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

  it("applies configurable loan deduction policies (FIXED_AMOUNT, PERCENT_OF_NET, cap, and disabled)", () => {
    const baseInput = {
      employeeId: "emp-3",
      employeeName: "Cara",
      employeeCode: "EMP-03",
      payType: "MONTHLY" as const,
      baseAmountMinor: 200_000, // $2,000
      standardDeductionMinor: 0,
      workedDays: 30,
      absentDays: 0,
      workingDaysInPeriod: 30,
      approvedShares: [],
      activeLoans: [
        {
          id: "loan-3",
          scheduledEmiMinor: 80_000,
          remainingBalanceMinor: 150_000,
        },
      ],
    };

    // 1. Disabled auto-deduction -> 0
    const disabled = computeEmployeePayroll({
      ...baseInput,
      loanPolicy: {
        autoDeductLoans: false,
        mode: "SCHEDULED_EMI",
        fixedAmountMinor: 0,
        percentBps: 0,
        maxDeductionPercentBps: 5000,
      },
    });
    expect(disabled.loanDeductionMinor).toBe(0);
    expect(disabled.netPayMinor).toBe(200_000);

    // 2. FIXED_AMOUNT ($300 = 30,000 minor)
    const fixed = computeEmployeePayroll({
      ...baseInput,
      loanPolicy: {
        autoDeductLoans: true,
        mode: "FIXED_AMOUNT",
        fixedAmountMinor: 30_000,
        percentBps: 0,
        maxDeductionPercentBps: 5000,
      },
    });
    expect(fixed.loanDeductionMinor).toBe(30_000);
    expect(fixed.netPayMinor).toBe(170_000);

    // 3. PERCENT_OF_NET (25% of $2,000 = $500 = 50,000 minor)
    const pct = computeEmployeePayroll({
      ...baseInput,
      loanPolicy: {
        autoDeductLoans: true,
        mode: "PERCENT_OF_NET",
        fixedAmountMinor: 0,
        percentBps: 2500,
        maxDeductionPercentBps: 5000,
      },
    });
    expect(pct.loanDeductionMinor).toBe(50_000);
    expect(pct.netPayMinor).toBe(150_000);

    // 4. Max cap (20% of $2,000 = $400 = 40,000 minor) caps $800 scheduled EMI
    const capped = computeEmployeePayroll({
      ...baseInput,
      loanPolicy: {
        autoDeductLoans: true,
        mode: "SCHEDULED_EMI",
        fixedAmountMinor: 0,
        percentBps: 0,
        maxDeductionPercentBps: 2000,
      },
    });
    expect(capped.loanDeductionMinor).toBe(40_000);
    expect(capped.netPayMinor).toBe(160_000);
  });
});
