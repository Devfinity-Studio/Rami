import { describe, expect, it } from "vitest";
import {
  computeBillOverdueState,
  computeMaterialTotalMinor,
  summarizeAccountingLedger,
} from "@/server/lib/bills-calc";

describe("bills-calc", () => {
  it("flags unpaid bills past the default 30-day limit as OVERDUE", () => {
    const now = new Date("2026-12-24T00:00:00.000Z");
    const issued20DaysAgo = new Date("2026-12-04T00:00:00.000Z");
    const issued35DaysAgo = new Date("2026-11-19T00:00:00.000Z");

    const withinLimit = computeBillOverdueState({
      amountMinor: 100_000,
      paidAmountMinor: 0,
      issuedAt: issued20DaysAgo,
      dueAt: new Date("2027-01-03T00:00:00.000Z"),
      defaultLimitDays: 30,
      now,
    });
    expect(withinLimit.isOverdue).toBe(false);
    expect(withinLimit.computedStatus).toBe("OPEN");
    expect(withinLimit.remainingMinor).toBe(100_000);

    const pastLimit = computeBillOverdueState({
      amountMinor: 100_000,
      paidAmountMinor: 25_000,
      issuedAt: issued35DaysAgo,
      dueAt: new Date("2026-12-19T00:00:00.000Z"),
      defaultLimitDays: 30,
      now,
    });
    expect(pastLimit.isOverdue).toBe(true);
    expect(pastLimit.daysOverdue).toBe(5);
    expect(pastLimit.computedStatus).toBe("OVERDUE");
    expect(pastLimit.remainingMinor).toBe(75_000);
  });

  it("marks fully paid bills as PAID and never overdue", () => {
    const now = new Date("2026-12-24T00:00:00.000Z");
    const issued45DaysAgo = new Date("2026-11-09T00:00:00.000Z");

    const paid = computeBillOverdueState({
      amountMinor: 100_000,
      paidAmountMinor: 100_000,
      issuedAt: issued45DaysAgo,
      dueAt: new Date("2026-12-09T00:00:00.000Z"),
      defaultLimitDays: 30,
      now,
    });
    expect(paid.isOverdue).toBe(false);
    expect(paid.daysOverdue).toBe(0);
    expect(paid.computedStatus).toBe("PAID");
    expect(paid.remainingMinor).toBe(0);
  });

  it("computes deterministic material totals including tax", () => {
    expect(
      computeMaterialTotalMinor({
        quantity: 2.5,
        unitPriceMinor: 4000,
        taxMinor: 1800,
      }),
    ).toBe(11_800);
  });

  it("summarizes receivable, payable, and materials bought/sold ledger totals", () => {
    const summary = summarizeAccountingLedger({
      bills: [
        {
          billType: "RECEIVABLE",
          amountMinor: 500_000,
          paidAmountMinor: 200_000,
          remainingMinor: 300_000,
          isOverdue: true,
          computedStatus: "OVERDUE",
        },
        {
          billType: "PAYABLE",
          amountMinor: 250_000,
          paidAmountMinor: 50_000,
          remainingMinor: 200_000,
          isOverdue: false,
          computedStatus: "PARTIAL",
        },
        {
          billType: "PAYABLE",
          amountMinor: 100_000,
          paidAmountMinor: 0,
          remainingMinor: 0,
          isOverdue: false,
          computedStatus: "VOID",
        },
      ],
      materials: [
        { transactionType: "BOUGHT", totalMinor: 180_000 },
        { transactionType: "SOLD", totalMinor: 320_000 },
      ],
    });

    expect(summary).toEqual({
      receivableTotalMinor: 500_000,
      receivablePaidMinor: 200_000,
      receivableDueMinor: 300_000,
      receivableOverdueMinor: 300_000,
      payableTotalMinor: 250_000,
      payablePaidMinor: 50_000,
      payableDueMinor: 200_000,
      payableOverdueMinor: 0,
      netPositionMinor: 100_000,
      materialsBoughtMinor: 180_000,
      materialsSoldMinor: 320_000,
      materialsNetMarginMinor: 140_000,
    });
  });
});
