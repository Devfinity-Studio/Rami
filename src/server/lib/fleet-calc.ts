export interface OdometerValidationInput {
  startOdometerKm: number;
  endOdometerKm: number;
  previousOdometerKm?: number | null;
}

export interface OdometerValidationResult {
  valid: boolean;
  reason?: string;
  distanceKm: number;
  hasGap: boolean;
  gapKm: number;
}

export function validateOdometerReading(
  input: OdometerValidationInput,
): OdometerValidationResult {
  if (input.startOdometerKm < 0 || input.endOdometerKm < 0) {
    return {
      valid: false,
      reason: "Odometer readings cannot be negative.",
      distanceKm: 0,
      hasGap: false,
      gapKm: 0,
    };
  }

  if (input.endOdometerKm < input.startOdometerKm) {
    return {
      valid: false,
      reason: "Ending odometer reading cannot be less than starting reading.",
      distanceKm: 0,
      hasGap: false,
      gapKm: 0,
    };
  }

  const distanceKm = input.endOdometerKm - input.startOdometerKm;
  const prev = input.previousOdometerKm;
  const hasGap =
    prev !== undefined && prev !== null && prev > 0 && input.startOdometerKm !== prev;
  const gapKm =
    prev !== undefined && prev !== null && prev > 0
      ? input.startOdometerKm - prev
      : 0;

  return {
    valid: true,
    distanceKm,
    hasGap,
    gapKm,
  };
}

export interface FuelLogCalcInput {
  odometerKm: number;
  litersMl: number;
  totalCostMinor: number;
  isFullTank: boolean;
  filledAt?: Date | string;
}

export interface FuelEfficiencySummary {
  fillUpCount: number;
  totalLitersMl: number;
  totalCostMinor: number;
  fullTankDistanceKm: number;
  fullTankLitersMl: number;
  kmPerLiter: number | null;
  costPerKmMinor: number | null;
}

export function calculateFuelEfficiency(
  logs: FuelLogCalcInput[],
): FuelEfficiencySummary {
  if (logs.length === 0) {
    return {
      fillUpCount: 0,
      totalLitersMl: 0,
      totalCostMinor: 0,
      fullTankDistanceKm: 0,
      fullTankLitersMl: 0,
      kmPerLiter: null,
      costPerKmMinor: null,
    };
  }

  const sorted = [...logs].sort((a, b) => {
    if (a.odometerKm !== b.odometerKm) return a.odometerKm - b.odometerKm;
    const ta = a.filledAt ? new Date(a.filledAt).getTime() : 0;
    const tb = b.filledAt ? new Date(b.filledAt).getTime() : 0;
    return ta - tb;
  });

  let totalLitersMl = 0;
  let totalCostMinor = 0;

  let anchorOdometerKm: number | null = null;
  let intervalLitersMl = 0;
  let intervalCostMinor = 0;

  let fullTankDistanceKm = 0;
  let fullTankLitersMl = 0;
  let fullTankCostMinor = 0;

  for (const log of sorted) {
    totalLitersMl += log.litersMl;
    totalCostMinor += log.totalCostMinor;

    if (anchorOdometerKm === null) {
      if (log.isFullTank) {
        anchorOdometerKm = log.odometerKm;
      }
      continue;
    }

    intervalLitersMl += log.litersMl;
    intervalCostMinor += log.totalCostMinor;

    if (log.isFullTank) {
      const dist = log.odometerKm - anchorOdometerKm;
      if (dist > 0) {
        fullTankDistanceKm += dist;
        fullTankLitersMl += intervalLitersMl;
        fullTankCostMinor += intervalCostMinor;
      }
      anchorOdometerKm = log.odometerKm;
      intervalLitersMl = 0;
      intervalCostMinor = 0;
    }
  }

  const kmPerLiter =
    fullTankDistanceKm > 0 && fullTankLitersMl > 0
      ? Number((fullTankDistanceKm / (fullTankLitersMl / 1000)).toFixed(2))
      : null;

  const spanDistanceKm =
    sorted.length >= 2
      ? sorted[sorted.length - 1]!.odometerKm - sorted[0]!.odometerKm
      : 0;

  const costPerKmMinor =
    fullTankDistanceKm > 0
      ? Math.round(fullTankCostMinor / fullTankDistanceKm)
      : spanDistanceKm > 0
        ? Math.round(totalCostMinor / spanDistanceKm)
        : null;

  return {
    fillUpCount: sorted.length,
    totalLitersMl,
    totalCostMinor,
    fullTankDistanceKm,
    fullTankLitersMl,
    kmPerLiter,
    costPerKmMinor,
  };
}
