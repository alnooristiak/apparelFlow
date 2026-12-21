/**
 * Pure garment costing calculation engine for ApparelFlow.
 * Zero side effects; all monetary and consumption outputs use deterministic rounding.
 */

export interface KnitFabricConsumptionInput {
  bodyLength: number;
  sleeveLength: number;
  lengthAllowance: number;
  halfChest: number;
  chestAllowance: number;
  gsm: number;
  wastagePct: number;
}

export interface KnitFabricConsumptionResult {
  kgPerDozen: number;
  kgPerPiece: number;
}

export interface WovenFabricConsumptionInput {
  bodyLength: number;
  lengthAllowance: number;
  halfChest: number;
  chestAllowance: number;
  fabricWidthInch: number;
  wastagePct: number;
}

export interface WovenFabricConsumptionResult {
  ydsPerDozen: number;
  ydsPerPiece: number;
}

export interface CmPerDozenInput {
  smvMinutes: number;
  costPerMinuteBdt: number;
  lineEfficiencyPct: number;
}

export interface CmCalculationResult {
  cmPerDozenBdt: number;
  cmPerPieceBdt: number;
  cmPerDozenUsd?: number;
  cmPerPieceUsd?: number;
}

export interface CostingSummaryInput {
  fabricCostPerDozenUsd: number;
  trimsCostPerDozenUsd: number;
  cmCostPerDozenBdt: number;
  otherCostPerDozenUsd: number;
  commercialCostPct: number;
  profitMarginPct: number;
  exchangeRateBdtPerUsd: number;
}

export interface CostingSummaryResult {
  cmCostPerDozenUsd: number;
  baseManufacturingCostPerDozenUsd: number;
  commercialCostPerDozenUsd: number;
  totalDozenCostUsd: number;
  totalDozenCostBdt: number;
  profitAmountPerDozenUsd: number;
  totalDozenFobUsd: number;
  totalDozenFobBdt: number;
  fobPerPieceUsd: number;
  fobPerPieceBdt: number;
  costPerPieceUsd: number;
  costPerPieceBdt: number;
  netMarginPerPieceUsd: number;
  netMarginPerPieceBdt: number;
  netMarginPct: number;
}

export interface ReverseTargetFobInput {
  targetFobPerPieceUsd: number;
  totalDozenCostUsd: number;
  exchangeRateBdtPerUsd: number;
}

export interface ReverseTargetFobResult {
  targetFobPerPieceUsd: number;
  targetFobPerPieceBdt: number;
  targetFobPerDozenUsd: number;
  costPerPieceUsd: number;
  costPerPieceBdt: number;
  netMarginAmountPerPieceUsd: number;
  netMarginAmountPerPieceBdt: number;
  netMarginPct: number;
  markupPctOnCost: number;
  isProfitable: boolean;
}

export function roundTo(value: number, decimals = 4): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Cannot round non-finite number: ${value}`);
  }
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function round2(value: number): number {
  return roundTo(value, 2);
}

export function round4(value: number): number {
  return roundTo(value, 4);
}

function assertNonNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite non-negative number (received ${value}).`);
  }
}

function assertPositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a finite positive number (received ${value}).`);
  }
}

/**
 * Calculates knit fabric consumption in kg/dozen and kg/piece:
 * (((bodyLength + sleeveLength + lengthAllowance) * (halfChest + chestAllowance) * 2 * gsm * 12) / 10000000) * (1 + wastagePct / 100)
 */
export function calculateKnitFabricConsumption(
  input: KnitFabricConsumptionInput
): KnitFabricConsumptionResult {
  assertNonNegative('bodyLength', input.bodyLength);
  assertNonNegative('sleeveLength', input.sleeveLength);
  assertNonNegative('lengthAllowance', input.lengthAllowance);
  assertNonNegative('halfChest', input.halfChest);
  assertNonNegative('chestAllowance', input.chestAllowance);
  assertNonNegative('gsm', input.gsm);
  assertNonNegative('wastagePct', input.wastagePct);

  const rawKgPerDozen =
    (((input.bodyLength + input.sleeveLength + input.lengthAllowance) *
      (input.halfChest + input.chestAllowance) *
      2 *
      input.gsm *
      12) /
      10000000) *
    (1 + input.wastagePct / 100);

  return {
    kgPerDozen: round4(rawKgPerDozen),
    kgPerPiece: round4(rawKgPerDozen / 12),
  };
}

/**
 * Calculates woven fabric consumption in yds/dozen and yds/piece:
 * (((bodyLength + lengthAllowance) * (halfChest + chestAllowance) * 2 * 12) / (fabricWidthInch * 91.44)) * (1 + wastagePct / 100)
 */
export function calculateWovenFabricConsumption(
  input: WovenFabricConsumptionInput
): WovenFabricConsumptionResult {
  assertNonNegative('bodyLength', input.bodyLength);
  assertNonNegative('lengthAllowance', input.lengthAllowance);
  assertNonNegative('halfChest', input.halfChest);
  assertNonNegative('chestAllowance', input.chestAllowance);
  assertPositive('fabricWidthInch', input.fabricWidthInch);
  assertNonNegative('wastagePct', input.wastagePct);

  const rawYdsPerDozen =
    (((input.bodyLength + input.lengthAllowance) *
      (input.halfChest + input.chestAllowance) *
      2 *
      12) /
      (input.fabricWidthInch * 91.44)) *
    (1 + input.wastagePct / 100);

  return {
    ydsPerDozen: round4(rawYdsPerDozen),
    ydsPerPiece: round4(rawYdsPerDozen / 12),
  };
}

/**
 * Calculates Cut & Make (CM) per dozen in BDT:
 * (smvMinutes * costPerMinuteBdt * 12) / (lineEfficiencyPct / 100)
 */
export function calculateCmPerDozen(
  input: CmPerDozenInput,
  exchangeRateBdtPerUsd?: number
): CmCalculationResult {
  assertNonNegative('smvMinutes', input.smvMinutes);
  assertNonNegative('costPerMinuteBdt', input.costPerMinuteBdt);
  assertPositive('lineEfficiencyPct', input.lineEfficiencyPct);

  const rawCmPerDozenBdt =
    (input.smvMinutes * input.costPerMinuteBdt * 12) / (input.lineEfficiencyPct / 100);

  const result: CmCalculationResult = {
    cmPerDozenBdt: round4(rawCmPerDozenBdt),
    cmPerPieceBdt: round4(rawCmPerDozenBdt / 12),
  };

  if (exchangeRateBdtPerUsd !== undefined) {
    assertPositive('exchangeRateBdtPerUsd', exchangeRateBdtPerUsd);
    const rawCmPerDozenUsd = rawCmPerDozenBdt / exchangeRateBdtPerUsd;
    result.cmPerDozenUsd = round4(rawCmPerDozenUsd);
    result.cmPerPieceUsd = round4(rawCmPerDozenUsd / 12);
  }

  return result;
}

/**
 * Computes total dozen cost (including commercial cost %), profit margin %,
 * and calculated FOB per piece in both USD and BDT.
 */
export function calculateCostingSummary(input: CostingSummaryInput): CostingSummaryResult {
  assertNonNegative('fabricCostPerDozenUsd', input.fabricCostPerDozenUsd);
  assertNonNegative('trimsCostPerDozenUsd', input.trimsCostPerDozenUsd);
  assertNonNegative('cmCostPerDozenBdt', input.cmCostPerDozenBdt);
  assertNonNegative('otherCostPerDozenUsd', input.otherCostPerDozenUsd);
  assertNonNegative('commercialCostPct', input.commercialCostPct);
  assertNonNegative('profitMarginPct', input.profitMarginPct);
  assertPositive('exchangeRateBdtPerUsd', input.exchangeRateBdtPerUsd);

  const rawCmPerDozenUsd = input.cmCostPerDozenBdt / input.exchangeRateBdtPerUsd;
  const rawBaseMfgPerDozenUsd =
    input.fabricCostPerDozenUsd +
    input.trimsCostPerDozenUsd +
    rawCmPerDozenUsd +
    input.otherCostPerDozenUsd;

  const rawCommercialPerDozenUsd = rawBaseMfgPerDozenUsd * (input.commercialCostPct / 100);
  const rawTotalDozenCostUsd = rawBaseMfgPerDozenUsd + rawCommercialPerDozenUsd;
  const rawTotalDozenCostBdt = rawTotalDozenCostUsd * input.exchangeRateBdtPerUsd;

  const rawProfitPerDozenUsd = rawTotalDozenCostUsd * (input.profitMarginPct / 100);
  const rawTotalDozenFobUsd = rawTotalDozenCostUsd + rawProfitPerDozenUsd;

  const rawFobPerPieceUsd = rawTotalDozenFobUsd / 12;
  const quotedFobPerPieceUsd = round2(rawFobPerPieceUsd);
  const quotedFobPerPieceBdt = round2(quotedFobPerPieceUsd * input.exchangeRateBdtPerUsd);
  const rawCostPerPieceUsd = rawTotalDozenCostUsd / 12;
  const rawCostPerPieceBdt = rawTotalDozenCostBdt / 12;

  const rawNetMarginPerPieceUsd = quotedFobPerPieceUsd - rawCostPerPieceUsd;
  const rawNetMarginPerPieceBdt = rawNetMarginPerPieceUsd * input.exchangeRateBdtPerUsd;
  const rawNetMarginPct =
    quotedFobPerPieceUsd > 0 ? (rawNetMarginPerPieceUsd / quotedFobPerPieceUsd) * 100 : 0;

  return {
    cmCostPerDozenUsd: round4(rawCmPerDozenUsd),
    baseManufacturingCostPerDozenUsd: round4(rawBaseMfgPerDozenUsd),
    commercialCostPerDozenUsd: round4(rawCommercialPerDozenUsd),
    totalDozenCostUsd: round4(rawTotalDozenCostUsd),
    totalDozenCostBdt: round2(rawTotalDozenCostBdt),
    profitAmountPerDozenUsd: round4(rawProfitPerDozenUsd),
    totalDozenFobUsd: round2(quotedFobPerPieceUsd * 12),
    totalDozenFobBdt: round2(quotedFobPerPieceUsd * 12 * input.exchangeRateBdtPerUsd),
    fobPerPieceUsd: quotedFobPerPieceUsd,
    fobPerPieceBdt: quotedFobPerPieceBdt,
    costPerPieceUsd: round4(rawCostPerPieceUsd),
    costPerPieceBdt: round2(rawCostPerPieceBdt),
    netMarginPerPieceUsd: round4(rawNetMarginPerPieceUsd),
    netMarginPerPieceBdt: round2(rawNetMarginPerPieceBdt),
    netMarginPct: round2(rawNetMarginPct),
  };
}

export function calculateOrderTotalUsd(fobPerPieceUsd: number, orderQuantity: number): number {
  assertNonNegative('fobPerPieceUsd', fobPerPieceUsd);
  assertNonNegative('orderQuantity', orderQuantity);
  return round2(round2(fobPerPieceUsd) * orderQuantity);
}

export function formatUsd(amount: number, decimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatBdt(amount: number, decimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `BDT ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe)}`;
}

/**
 * Reverse-calculates net margin % and margin amount from a buyer's target FOB/piece (USD).
 */
export function calculateReverseTargetFob(
  input: ReverseTargetFobInput
): ReverseTargetFobResult {
  assertPositive('targetFobPerPieceUsd', input.targetFobPerPieceUsd);
  assertNonNegative('totalDozenCostUsd', input.totalDozenCostUsd);
  assertPositive('exchangeRateBdtPerUsd', input.exchangeRateBdtPerUsd);

  const rawCostPerPieceUsd = input.totalDozenCostUsd / 12;
  const rawNetMarginUsd = input.targetFobPerPieceUsd - rawCostPerPieceUsd;
  const rawNetMarginPct = (rawNetMarginUsd / input.targetFobPerPieceUsd) * 100;
  const rawMarkupPctOnCost =
    rawCostPerPieceUsd > 0 ? (rawNetMarginUsd / rawCostPerPieceUsd) * 100 : 100;

  return {
    targetFobPerPieceUsd: round4(input.targetFobPerPieceUsd),
    targetFobPerPieceBdt: round2(input.targetFobPerPieceUsd * input.exchangeRateBdtPerUsd),
    targetFobPerDozenUsd: round4(input.targetFobPerPieceUsd * 12),
    costPerPieceUsd: round4(rawCostPerPieceUsd),
    costPerPieceBdt: round2(rawCostPerPieceUsd * input.exchangeRateBdtPerUsd),
    netMarginAmountPerPieceUsd: round4(rawNetMarginUsd),
    netMarginAmountPerPieceBdt: round2(rawNetMarginUsd * input.exchangeRateBdtPerUsd),
    netMarginPct: round2(rawNetMarginPct),
    markupPctOnCost: round2(rawMarkupPctOnCost),
    isProfitable: rawNetMarginUsd >= 0,
  };
}
