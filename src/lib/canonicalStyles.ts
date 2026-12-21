import {
  calculateCmPerDozen,
  calculateCostingSummary,
  calculateKnitFabricConsumption,
  calculateOrderTotalUsd,
  round4,
} from './costingEngine';

/**
 * Canonical baseline parameters for NT-SS27-104 (used consistently across
 * landing demo preview, seed data, costing workbench, and reports).
 */
export const NT_SS27_104_V11_PARAMS = {
  styleNumber: 'NT-SS27-104',
  styleName: 'Nordic Essential Heavyweight Crew Tee',
  season: 'SS27',
  buyerName: 'NordThread Apparel AB',
  buyerCode: 'NORD-EU',
  orderQuantity: 12000,
  deliveryTerms: 'FOB Chattogram — 45 days from L/C opening',
  paymentTerms: 'LC 60 Days',
  bodySpec: {
    bodyLength: 74,
    sleeveLength: 24,
    lengthAllowance: 4,
    halfChest: 56,
    chestAllowance: 3,
    gsm: 200,
    wastagePct: 5.5,
    unitPrice: 5.4,
  },
  ribSpec: {
    bodyLength: 14,
    sleeveLength: 0,
    lengthAllowance: 2,
    halfChest: 22,
    chestAllowance: 2,
    gsm: 220,
    wastagePct: 5.0,
    unitPrice: 6.1,
  },
  trims: [
    {
      sku: 'TRM-THR-402',
      name: 'Spun Polyester Sewing Thread 40/2',
      category: 'Sewing Thread',
      unit: 'CONE',
      consumptionPerPc: 0.04,
      wastagePct: 2.0,
      unitPrice: 1.35,
    },
    {
      sku: 'TRM-LBL-MAIN',
      name: 'Woven Satin Main + Care Label Set',
      category: 'Labels',
      unit: 'PCS',
      consumptionPerPc: 1.0,
      wastagePct: 3.0,
      unitPrice: 0.045,
    },
    {
      sku: 'PKG-POLY-REC',
      name: 'Recycled LDPE Individual Polybag',
      category: 'Packaging',
      unit: 'PCS',
      consumptionPerPc: 1.0,
      wastagePct: 2.0,
      unitPrice: 0.032,
    },
  ],
  otherCosts: [
    { category: 'Garment Wash', description: 'Enzyme silicone bio-wash (bulk)', amountPerPc: 0.2 },
    { category: 'Chest Print', description: '2-color water-based screen print', amountPerPc: 0.18 },
  ],
  smv: 7.9,
  costPerMinuteBdt: 9.0,
  efficiencyPct: 68.0,
  exchangeRate: 120.0,
  commercialCostPct: 2.0,
  profitMarginPct: 16.0,
  targetFobPrice: 3.45,
};

export function computeCanonicalNtSs27104V11() {
  const p = NT_SS27_104_V11_PARAMS;
  const bodyNetCons = calculateKnitFabricConsumption({ ...p.bodySpec, wastagePct: 0 });
  const ribNetCons = calculateKnitFabricConsumption({ ...p.ribSpec, wastagePct: 0 });
  const bodyCons = calculateKnitFabricConsumption(p.bodySpec);
  const ribCons = calculateKnitFabricConsumption(p.ribSpec);
  const bodyCostPerDz = round4(bodyCons.kgPerDozen * p.bodySpec.unitPrice);
  const ribCostPerDz = round4(ribCons.kgPerDozen * p.ribSpec.unitPrice);
  const fabricCostPerDozenUsd = round4(bodyCostPerDz + ribCostPerDz);

  const trimsComputed = p.trims.map((t) => {
    const costPerPc = round4(t.consumptionPerPc * (1 + t.wastagePct / 100) * t.unitPrice);
    return { ...t, costPerPc };
  });
  const trimsCostPerPc = round4(trimsComputed.reduce((sum, t) => sum + t.costPerPc, 0));
  const otherCostPerPc = round4(p.otherCosts.reduce((sum, o) => sum + o.amountPerPc, 0));

  const cm = calculateCmPerDozen(
    {
      smvMinutes: p.smv,
      costPerMinuteBdt: p.costPerMinuteBdt,
      lineEfficiencyPct: p.efficiencyPct,
    },
    p.exchangeRate
  );

  const summary = calculateCostingSummary({
    fabricCostPerDozenUsd,
    trimsCostPerDozenUsd: round4(trimsCostPerPc * 12),
    cmCostPerDozenBdt: cm.cmPerDozenBdt,
    otherCostPerDozenUsd: round4(otherCostPerPc * 12),
    commercialCostPct: p.commercialCostPct,
    profitMarginPct: p.profitMarginPct,
    exchangeRateBdtPerUsd: p.exchangeRate,
  });

  const orderTotalUsd = calculateOrderTotalUsd(summary.fobPerPieceUsd, p.orderQuantity);

  return {
    bodyNetCons,
    ribNetCons,
    bodyCons,
    ribCons,
    bodyCostPerPc: round4(bodyCostPerDz / 12),
    ribCostPerPc: round4(ribCostPerDz / 12),
    fabricCostPerPc: round4(fabricCostPerDozenUsd / 12),
    trimsComputed,
    trimsCostPerPc,
    otherCostPerPc,
    cm,
    summary,
    orderTotalUsd,
  };
}
