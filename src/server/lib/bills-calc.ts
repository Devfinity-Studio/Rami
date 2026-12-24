import type {
  BillStatus,
  BillType,
  MaterialTransactionType,
} from "@/server/db/schema/bills";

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

export function computeMaterialTotalMinor(input: {
  quantity: number;
  unitPriceMinor: number;
  taxMinor?: number;
}): number {
  const base = Math.round(input.quantity * input.unitPriceMinor);
  return Math.max(0, base + (input.taxMinor ?? 0));
}

export interface AccountingLedgerSummary {
  receivableTotalMinor: number;
  receivablePaidMinor: number;
  receivableDueMinor: number;
  receivableOverdueMinor: number;
  payableTotalMinor: number;
  payablePaidMinor: number;
  payableDueMinor: number;
  payableOverdueMinor: number;
  netPositionMinor: number;
  materialsBoughtMinor: number;
  materialsSoldMinor: number;
  materialsNetMarginMinor: number;
}

export function summarizeAccountingLedger(params: {
  bills: Array<{
    billType: BillType;
    amountMinor: number;
    paidAmountMinor: number;
    remainingMinor: number;
    isOverdue: boolean;
    computedStatus: BillStatus;
  }>;
  materials: Array<{
    transactionType: MaterialTransactionType;
    totalMinor: number;
  }>;
}): AccountingLedgerSummary {
  let receivableTotalMinor = 0;
  let receivablePaidMinor = 0;
  let receivableDueMinor = 0;
  let receivableOverdueMinor = 0;
  let payableTotalMinor = 0;
  let payablePaidMinor = 0;
  let payableDueMinor = 0;
  let payableOverdueMinor = 0;

  for (const b of params.bills) {
    if (b.computedStatus === "VOID") continue;
    if (b.billType === "PAYABLE") {
      payableTotalMinor += b.amountMinor;
      payablePaidMinor += b.paidAmountMinor;
      payableDueMinor += b.remainingMinor;
      if (b.isOverdue) payableOverdueMinor += b.remainingMinor;
    } else {
      receivableTotalMinor += b.amountMinor;
      receivablePaidMinor += b.paidAmountMinor;
      receivableDueMinor += b.remainingMinor;
      if (b.isOverdue) receivableOverdueMinor += b.remainingMinor;
    }
  }

  let materialsBoughtMinor = 0;
  let materialsSoldMinor = 0;
  for (const m of params.materials) {
    if (m.transactionType === "BOUGHT") {
      materialsBoughtMinor += m.totalMinor;
    } else {
      materialsSoldMinor += m.totalMinor;
    }
  }

  return {
    receivableTotalMinor,
    receivablePaidMinor,
    receivableDueMinor,
    receivableOverdueMinor,
    payableTotalMinor,
    payablePaidMinor,
    payableDueMinor,
    payableOverdueMinor,
    netPositionMinor: receivableDueMinor - payableDueMinor,
    materialsBoughtMinor,
    materialsSoldMinor,
    materialsNetMarginMinor: materialsSoldMinor - materialsBoughtMinor,
  };
}
