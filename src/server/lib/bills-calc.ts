import type { BillStatus } from "@/server/db/schema/bills";

const MS_PER_DAY = 86_400_000;

export interface BillOverdueInput {
  amountMinor: number;
  paidAmountMinor: number;
  issuedAt: Date | string;
  dueAt: Date | string;
  overdueLimitDays?: number | null;
  defaultLimitDays?: number;
  status?: BillStatus;
  now?: Date;
}

export interface BillOverdueEvaluation {
  remainingMinor: number;
  effectiveLimitDays: number;
  daysSinceIssued: number;
  isOverdue: boolean;
  daysOverdue: number;
  computedStatus: BillStatus;
}

export function computeBillOverdueState(
  input: BillOverdueInput,
): BillOverdueEvaluation {
  const now = input.now ?? new Date();
  const issuedMs = new Date(input.issuedAt).getTime();
  const dueMs = new Date(input.dueAt).getTime();

  const remainingMinor = Math.max(0, input.amountMinor - input.paidAmountMinor);
  const effectiveLimitDays =
    input.overdueLimitDays !== undefined && input.overdueLimitDays !== null
      ? Math.max(1, input.overdueLimitDays)
      : Math.max(1, input.defaultLimitDays ?? 30);

  const daysSinceIssued = Math.max(
    0,
    Math.floor((now.getTime() - issuedMs) / MS_PER_DAY),
  );

  if (input.status === "VOID") {
    return {
      remainingMinor: 0,
      effectiveLimitDays,
      daysSinceIssued,
      isOverdue: false,
      daysOverdue: 0,
      computedStatus: "VOID",
    };
  }

  if (remainingMinor === 0) {
    return {
      remainingMinor: 0,
      effectiveLimitDays,
      daysSinceIssued,
      isOverdue: false,
      daysOverdue: 0,
      computedStatus: "PAID",
    };
  }

  const pastLimit = daysSinceIssued > effectiveLimitDays;
  const pastDue = now.getTime() > dueMs;
  const isOverdue = pastLimit || pastDue;

  const daysPastLimit = Math.max(0, daysSinceIssued - effectiveLimitDays);
  const daysPastDue = Math.max(0, Math.floor((now.getTime() - dueMs) / MS_PER_DAY));
  const daysOverdue = isOverdue ? Math.max(1, daysPastLimit, daysPastDue) : 0;

  const computedStatus: BillStatus = isOverdue
    ? "OVERDUE"
    : input.paidAmountMinor > 0
      ? "PARTIAL"
      : "OPEN";

  return {
    remainingMinor,
    effectiveLimitDays,
    daysSinceIssued,
    isOverdue,
    daysOverdue,
    computedStatus,
  };
}
