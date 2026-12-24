/**
 * Deterministic integer minor-unit finance helpers.
 * All currency inputs and outputs are integer minor units (e.g. cents/paise).
 * Basis points (bps): 100 bps = 1.00%, 10000 bps = 100.00%.
 */

export function calculateShareAmountMinor(
  basisAmountMinor: number,
  rateBps: number,
): number {
  if (!Number.isFinite(basisAmountMinor) || !Number.isFinite(rateBps)) {
    return 0;
  }
  if (basisAmountMinor <= 0 || rateBps <= 0) {
    return 0;
  }
  return Math.round((basisAmountMinor * rateBps) / 10_000);
}

export function clampRepaymentMinor(
  requestedMinor: number,
  remainingBalanceMinor: number,
): number {
  if (!Number.isFinite(requestedMinor) || !Number.isFinite(remainingBalanceMinor)) {
    return 0;
  }
  if (requestedMinor <= 0 || remainingBalanceMinor <= 0) {
    return 0;
  }
  return Math.min(Math.round(requestedMinor), Math.round(remainingBalanceMinor));
}

export function calculateEmiDeductionMinor(params: {
  scheduledEmiMinor: number;
  remainingBalanceMinor: number;
  maxNetPayMinor: number;
}): number {
  const { scheduledEmiMinor, remainingBalanceMinor, maxNetPayMinor } = params;
  if (
    scheduledEmiMinor <= 0 ||
    remainingBalanceMinor <= 0 ||
    maxNetPayMinor <= 0
  ) {
    return 0;
  }
  return Math.min(
    Math.round(scheduledEmiMinor),
    Math.round(remainingBalanceMinor),
    Math.round(maxNetPayMinor),
  );
}
