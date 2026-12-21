import { NextResponse } from 'next/server';
import { prisma } from '../../../lib/prisma';
import { calculateOrderTotalUsd, round2, round4 } from '../../../lib/costingEngine';
import {
  ApiError,
  handleApiError,
  resolveRequestAuth,
  resolveTargetOrganization,
} from '../../../lib/apiHelpers';
import { assertSectionAccess } from '../../../lib/permissions';

type ReportType =
  | 'FOB_COSTING_QUOTATION'
  | 'FABRIC_TRIM_CONSUMPTION'
  | 'VERSION_DIFF'
  | 'APPROVAL_MARGIN_AUDIT'
  | 'ORG_USAGE_MASTER_RATE';

const REPORT_TYPE_ALIASES: Record<string, ReportType> = {
  FOB_COSTING_QUOTATION: 'FOB_COSTING_QUOTATION',
  'fob-quotation': 'FOB_COSTING_QUOTATION',
  fob_quotation: 'FOB_COSTING_QUOTATION',
  FABRIC_TRIM_CONSUMPTION: 'FABRIC_TRIM_CONSUMPTION',
  'fabric-trim-consumption': 'FABRIC_TRIM_CONSUMPTION',
  consumption: 'FABRIC_TRIM_CONSUMPTION',
  VERSION_DIFF: 'VERSION_DIFF',
  'version-diff': 'VERSION_DIFF',
  APPROVAL_MARGIN_AUDIT: 'APPROVAL_MARGIN_AUDIT',
  'approval-margin-audit': 'APPROVAL_MARGIN_AUDIT',
  approval_audit: 'APPROVAL_MARGIN_AUDIT',
  ORG_USAGE_MASTER_RATE: 'ORG_USAGE_MASTER_RATE',
  'org-usage-master-rate': 'ORG_USAGE_MASTER_RATE',
  org_usage: 'ORG_USAGE_MASTER_RATE',
};

function normalizeReportType(raw: string | null): ReportType {
  if (!raw) {
    throw new ApiError(
      'Query parameter type is required (FOB_COSTING_QUOTATION, FABRIC_TRIM_CONSUMPTION, VERSION_DIFF, APPROVAL_MARGIN_AUDIT, ORG_USAGE_MASTER_RATE).',
      'MISSING_REPORT_TYPE',
      400
    );
  }
  const normalized =
    REPORT_TYPE_ALIASES[raw.trim()] ?? REPORT_TYPE_ALIASES[raw.trim().toUpperCase()];
  if (!normalized) {
    throw new ApiError(`Unsupported report type '${raw}'.`, 'INVALID_REPORT_TYPE', 400);
  }
  return normalized;
}

async function loadSheetForReport(organizationId: string, costingSheetId: string | null) {
  const sheet = await prisma.costingSheet.findFirst({
    where: {
      organizationId,
      ...(costingSheetId
        ? { OR: [{ id: costingSheetId }, { styleNumber: costingSheetId }] }
        : {}),
    },
    orderBy: costingSheetId ? undefined : { createdAt: 'asc' },
    include: {
      organization: { select: { id: true, name: true, slug: true, defaultCurrency: true } },
      buyer: true,
      sizeRatios: { orderBy: { sortOrder: 'asc' } },
      versions: {
        orderBy: { createdAt: 'asc' },
        include: {
          createdBy: { select: { id: true, name: true, role: true } },
          approvedBy: { select: { id: true, name: true, role: true } },
          fabricItems: { orderBy: { sortOrder: 'asc' } },
          trimItems: { orderBy: { sortOrder: 'asc' } },
          otherCosts: { orderBy: { sortOrder: 'asc' } },
        },
      },
    },
  });

  if (!sheet) {
    throw new ApiError('No costing sheet found for report generation.', 'NOT_FOUND', 404);
  }
  return sheet;
}

async function buildFobQuotationReport(organizationId: string, searchParams: URLSearchParams) {
  const sheet = await loadSheetForReport(organizationId, searchParams.get('costingSheetId'));
  const versionId = searchParams.get('versionId');
  const version =
    (versionId
      ? sheet.versions.find((v) => v.id === versionId)
      : sheet.versions.find((v) => v.id === sheet.currentVersionId) ??
        sheet.versions[sheet.versions.length - 1]) ?? null;

  if (!version) {
    throw new ApiError('Costing version not found.', 'VERSION_NOT_FOUND', 404);
  }

  const fobPerPc = Number(version.fobPrice);
  const totalOrderValue = calculateOrderTotalUsd(fobPerPc, sheet.orderQuantity);

  return {
    reportType: 'FOB_COSTING_QUOTATION',
    generatedAt: new Date().toISOString(),
    organization: sheet.organization,
    buyer: sheet.buyer,
    style: {
      id: sheet.id,
      styleNumber: sheet.styleNumber,
      styleName: sheet.styleName,
      season: sheet.season,
      garmentType: sheet.garmentType,
      orderQuantity: sheet.orderQuantity,
      currency: sheet.currency,
      sizeRatios: sheet.sizeRatios,
    },
    version: {
      id: version.id,
      versionLabel: version.versionLabel,
      approvalStatus: version.approvalStatus,
      isLocked: version.isLocked,
      createdBy: version.createdBy,
      approvedBy: version.approvedBy,
      approvedAt: version.approvedAt,
    },
    costBreakdownPerPiece: {
      fabricCost: Number(version.fabricCost),
      trimsCost: Number(version.trimsCost),
      cmCost: Number(version.cmCost),
      otherCost: Number(version.otherCost),
      totalManufacturingCost: Number(version.totalManufacturingCost),
      marginPct: Number(version.marginPct),
      netMarginAmount: Number(version.netMarginAmount),
      netMarginPct: Number(version.netMarginPct),
      fobPrice: fobPerPc,
      fobPerDozen: round4(fobPerPc * 12),
      targetFobPrice: version.targetFobPrice !== null ? Number(version.targetFobPrice) : null,
      totalOrderValue,
      smv: Number(version.smv),
      efficiencyPct: Number(version.efficiencyPct),
    },
    items: {
      fabrics: version.fabricItems,
      trims: version.trimItems,
      otherCosts: version.otherCosts,
    },
  };
}

async function buildFabricTrimConsumptionReport(
  organizationId: string,
  searchParams: URLSearchParams
) {
  const sheet = await loadSheetForReport(organizationId, searchParams.get('costingSheetId'));
  const versionId = searchParams.get('versionId');
  const version =
    (versionId
      ? sheet.versions.find((v) => v.id === versionId)
      : sheet.versions.find((v) => v.id === sheet.currentVersionId) ??
        sheet.versions[sheet.versions.length - 1]) ?? null;

  if (!version) {
    throw new ApiError('Costing version not found.', 'VERSION_NOT_FOUND', 404);
  }

  const orderQty = sheet.orderQuantity;

  const fabricRequirements = version.fabricItems.map((item) => {
    const consPerPc = Number(item.consumptionPerPc);
    const wastagePct = Number(item.wastagePct);
    const grossPerPc = round4(consPerPc * (1 + wastagePct / 100));
    const totalRequiredQty = round2(grossPerPc * orderQty);
    const totalSpend = round2(Number(item.totalCost) * orderQty);
    return {
      id: item.id,
      masterMaterialId: item.masterMaterialId,
      name: item.name,
      placement: item.placement,
      composition: item.composition,
      gsm: item.gsm,
      unit: item.unit,
      netConsumptionPerPc: consPerPc,
      wastagePct,
      grossConsumptionPerPc: grossPerPc,
      totalRequiredQty,
      unitPrice: Number(item.unitPrice),
      costPerPc: Number(item.totalCost),
      totalSpend,
    };
  });

  const trimRequirements = version.trimItems.map((item) => {
    const consPerPc = Number(item.consumptionPerPc);
    const wastagePct = Number(item.wastagePct);
    const grossPerPc = round4(consPerPc * (1 + wastagePct / 100));
    const totalRequiredQty = round2(grossPerPc * orderQty);
    const totalSpend = round2(Number(item.totalCost) * orderQty);
    return {
      id: item.id,
      masterMaterialId: item.masterMaterialId,
      name: item.name,
      category: item.category,
      unit: item.unit,
      netConsumptionPerPc: consPerPc,
      wastagePct,
      grossConsumptionPerPc: grossPerPc,
      totalRequiredQty,
      unitPrice: Number(item.unitPrice),
      costPerPc: Number(item.totalCost),
      totalSpend,
    };
  });

  return {
    reportType: 'FABRIC_TRIM_CONSUMPTION',
    generatedAt: new Date().toISOString(),
    styleNumber: sheet.styleNumber,
    styleName: sheet.styleName,
    versionLabel: version.versionLabel,
    orderQuantity: orderQty,
    sizeRatios: sheet.sizeRatios,
    fabricRequirements,
    trimRequirements,
    totals: {
      totalFabricSpend: round2(fabricRequirements.reduce((s, r) => s + r.totalSpend, 0)),
      totalTrimSpend: round2(trimRequirements.reduce((s, r) => s + r.totalSpend, 0)),
    },
  };
}

async function buildVersionDiffReport(organizationId: string, searchParams: URLSearchParams) {
  const sheet = await loadSheetForReport(organizationId, searchParams.get('costingSheetId'));
  if (sheet.versions.length < 2) {
    throw new ApiError(
      'At least two versions are required on the costing sheet to generate a Version Diff report.',
      'INSUFFICIENT_VERSIONS',
      400
    );
  }

  const fromLabel = searchParams.get('fromVersion')?.trim() || 'v1.0';
  const toLabel = searchParams.get('toVersion')?.trim() || 'v1.1';

  const baseVersion =
    sheet.versions.find((v) => v.versionLabel === fromLabel) ?? sheet.versions[0];
  const compareVersion =
    sheet.versions.find((v) => v.versionLabel === toLabel) ??
    sheet.versions[sheet.versions.length - 1];

  const metricKeys = [
    'smv',
    'efficiencyPct',
    'cmCost',
    'fabricCost',
    'trimsCost',
    'otherCost',
    'totalManufacturingCost',
    'marginPct',
    'netMarginAmount',
    'netMarginPct',
    'fobPrice',
  ] as const;

  const metricDiffs = metricKeys.map((key) => {
    const beforeVal = Number(baseVersion[key]);
    const afterVal = Number(compareVersion[key]);
    const delta = round4(afterVal - beforeVal);
    const deltaPct = beforeVal !== 0 ? round2((delta / beforeVal) * 100) : null;
    return {
      metric: key,
      fromValue: beforeVal,
      toValue: afterVal,
      delta,
      deltaPct,
    };
  });

  return {
    reportType: 'VERSION_DIFF',
    generatedAt: new Date().toISOString(),
    styleNumber: sheet.styleNumber,
    styleName: sheet.styleName,
    fromVersion: {
      id: baseVersion.id,
      versionLabel: baseVersion.versionLabel,
      approvalStatus: baseVersion.approvalStatus,
      changeReason: baseVersion.changeReason,
    },
    toVersion: {
      id: compareVersion.id,
      versionLabel: compareVersion.versionLabel,
      approvalStatus: compareVersion.approvalStatus,
      changeReason: compareVersion.changeReason,
    },
    metricDiffs,
  };
}

async function buildApprovalMarginAuditReport(
  organizationId: string,
  searchParams: URLSearchParams
) {
  const buyerId = searchParams.get('buyerId')?.trim();

  const [versions, auditLogs] = await Promise.all([
    prisma.costingVersion.findMany({
      where: {
        costingSheet: {
          organizationId,
          ...(buyerId ? { buyerId } : {}),
        },
      },
      include: {
        costingSheet: {
          select: {
            id: true,
            styleNumber: true,
            styleName: true,
            orderQuantity: true,
            buyer: { select: { id: true, name: true, code: true, targetMarginPct: true } },
          },
        },
        createdBy: { select: { id: true, name: true, role: true } },
        approvedBy: { select: { id: true, name: true, role: true } },
      },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.auditLog.findMany({
      where: {
        organizationId,
        action: { in: ['SUBMIT_APPROVAL', 'APPROVE', 'REJECT', 'LOCK'] },
      },
      include: {
        user: { select: { id: true, name: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ]);

  const rows = versions.map((v) => {
    const buyerTargetMargin = Number(v.costingSheet.buyer.targetMarginPct);
    const actualMargin = Number(v.netMarginPct);
    return {
      versionId: v.id,
      styleNumber: v.costingSheet.styleNumber,
      styleName: v.costingSheet.styleName,
      buyerName: v.costingSheet.buyer.name,
      versionLabel: v.versionLabel,
      approvalStatus: v.approvalStatus,
      isLocked: v.isLocked,
      fobPrice: Number(v.fobPrice),
      targetFobPrice: v.targetFobPrice !== null ? Number(v.targetFobPrice) : null,
      netMarginPct: actualMargin,
      buyerTargetMarginPct: buyerTargetMargin,
      marginVariancePct: round2(actualMargin - buyerTargetMargin),
      createdBy: v.createdBy,
      approvedBy: v.approvedBy,
      approvedAt: v.approvedAt,
      rejectionReason: v.rejectionReason,
    };
  });

  const avgNetMarginPct =
    rows.length > 0
      ? round2(rows.reduce((sum, r) => sum + r.netMarginPct, 0) / rows.length)
      : 0;

  return {
    reportType: 'APPROVAL_MARGIN_AUDIT',
    generatedAt: new Date().toISOString(),
    summary: {
      totalVersions: rows.length,
      approvedCount: rows.filter((r) => r.approvalStatus === 'APPROVED').length,
      pendingCount: rows.filter((r) => r.approvalStatus === 'PENDING_APPROVAL').length,
      rejectedCount: rows.filter((r) => r.approvalStatus === 'REJECTED').length,
      avgNetMarginPct,
    },
    versions: rows,
    approvalAuditTrail: auditLogs,
  };
}

async function buildOrgUsageMasterRateReport(organizationId: string) {
  const [org, userCount, sheetCount, buyerCount, materials] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        subscriptions: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    }),
    prisma.user.count({ where: { organizationId, isActive: true } }),
    prisma.costingSheet.count({ where: { organizationId } }),
    prisma.buyer.count({ where: { organizationId, isActive: true } }),
    prisma.masterMaterial.findMany({
      where: { organizationId, isActive: true },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    }),
  ]);

  if (!org) {
    throw new ApiError('Organization not found.', 'ORG_NOT_FOUND', 404);
  }

  const latestSub = org.subscriptions[0] ?? null;

  return {
    reportType: 'ORG_USAGE_MASTER_RATE',
    generatedAt: new Date().toISOString(),
    organization: {
      id: org.id,
      name: org.name,
      slug: org.slug,
      isActive: org.isActive,
      allowedSectionsJson: org.allowedSectionsJson,
    },
    subscription: latestSub,
    usage: {
      activeUsers: userCount,
      maxUsers: latestSub?.maxUsers ?? null,
      costingSheets: sheetCount,
      maxCostingSheets: latestSub?.maxCostingSheets ?? null,
      activeBuyers: buyerCount,
      activeMasterMaterials: materials.length,
    },
    masterRateCard: materials.map((m) => ({
      id: m.id,
      sku: m.sku,
      name: m.name,
      category: m.category,
      subCategory: m.subCategory,
      unit: m.unit,
      unitPrice: Number(m.unitPrice),
      currency: m.currency,
      supplierName: m.supplierName,
      leadTimeDays: m.leadTimeDays,
      stockQty: Number(m.stockQty),
    })),
  };
}

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    const { searchParams } = new URL(request.url);
    const org = await resolveTargetOrganization(
      request,
      auth,
      searchParams.get('organizationId')
    );

    assertSectionAccess(auth.actor, org, 'reports', 'view');

    const reportType = normalizeReportType(searchParams.get('type'));

    switch (reportType) {
      case 'FOB_COSTING_QUOTATION':
        return NextResponse.json(await buildFobQuotationReport(org.id, searchParams));
      case 'FABRIC_TRIM_CONSUMPTION':
        return NextResponse.json(await buildFabricTrimConsumptionReport(org.id, searchParams));
      case 'VERSION_DIFF':
        return NextResponse.json(await buildVersionDiffReport(org.id, searchParams));
      case 'APPROVAL_MARGIN_AUDIT':
        return NextResponse.json(await buildApprovalMarginAuditReport(org.id, searchParams));
      case 'ORG_USAGE_MASTER_RATE':
        return NextResponse.json(await buildOrgUsageMasterRateReport(org.id));
    }
  } catch (error) {
    return handleApiError(error);
  }
}
