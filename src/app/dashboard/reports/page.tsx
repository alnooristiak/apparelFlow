import React from 'react';
import { prisma } from '../../../lib/prisma';
import { requirePageSession } from '../../../lib/auth';
import { formatUsd, round2 } from '../../../lib/costingEngine';
import {
  ReportsClient,
  type ReportAuditRow,
  type ReportMaterialRateRow,
  type VersionDiffMetricRow,
} from '../../../components/ReportsClient';
import type { QuotationPdfPayload } from '../../../components/QuotationPdfDocument';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const session = await requirePageSession({
    nextPath: '/dashboard/reports',
    requiredSection: 'reports',
  });

  const targetOrgId =
    session.actor.organizationId ??
    (await prisma.organization.findFirst({ select: { id: true } }))?.id ??
    '';

  const [org, userCount, sheets, materials] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: targetOrgId },
      include: { subscriptions: { orderBy: { createdAt: 'desc' }, take: 1 } },
    }),
    prisma.user.count({ where: { organizationId: targetOrgId, isActive: true } }),
    prisma.costingSheet.findMany({
      where: { organizationId: targetOrgId },
      include: {
        buyer: true,
        versions: {
          orderBy: { createdAt: 'asc' },
          include: {
            fabricItems: { orderBy: { sortOrder: 'asc' } },
            trimItems: { orderBy: { sortOrder: 'asc' } },
            otherCosts: { orderBy: { sortOrder: 'asc' } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.masterMaterial.findMany({
      where: { organizationId: targetOrgId, isActive: true },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    }),
  ]);

  const primarySheet =
    sheets.find((s) => s.styleNumber === 'NT-SS27-104') ?? sheets[0];
  const primaryVersion =
    primarySheet?.versions.find((v) => v.id === primarySheet.currentVersionId) ??
    primarySheet?.versions[primarySheet.versions.length - 1];

  const exchangeRate = primaryVersion ? Number(primaryVersion.exchangeRate) : 120;
  const fobUsd = primaryVersion ? Number(primaryVersion.fobPrice) : 0;

  const quotationData: QuotationPdfPayload = {
    organizationName: org?.name ?? session.organizationName,
    buyerName: primarySheet?.buyer.name ?? 'Buyer',
    styleNumber: primarySheet?.styleNumber ?? 'N/A',
    styleName: primarySheet?.styleName ?? 'No Costing Sheet',
    season: primarySheet?.season ?? 'SS27',
    orderQuantity: primarySheet?.orderQuantity ?? 0,
    versionLabel: primaryVersion?.versionLabel ?? 'v1.0',
    approvalStatus: primaryVersion?.approvalStatus ?? 'DRAFT',
    fabricCost: primaryVersion ? Number(primaryVersion.fabricCost) : 0,
    trimsCost: primaryVersion ? Number(primaryVersion.trimsCost) : 0,
    cmCost: primaryVersion ? Number(primaryVersion.cmCost) : 0,
    otherCost: primaryVersion ? Number(primaryVersion.otherCost) : 0,
    fobPerPieceUsd: fobUsd,
    fobPerPieceBdt: round2(fobUsd * exchangeRate),
    netMarginPct: primaryVersion ? Number(primaryVersion.netMarginPct) : 0,
    generatedAt: new Date().toISOString().slice(0, 10),
    items: primaryVersion
      ? [
          ...primaryVersion.fabricItems.map((f) => ({
            section: 'Fabric',
            name: `${f.name} (${f.placement})`,
            unit: f.unit,
            consumption: Number(f.consumptionPerPc).toFixed(4),
            costPerPc: formatUsd(Number(f.totalCost), 4),
          })),
          ...primaryVersion.trimItems.map((t) => ({
            section: t.category === 'Packaging' ? 'Packaging' : 'Trim',
            name: t.name,
            unit: t.unit,
            consumption: Number(t.consumptionPerPc).toFixed(4),
            costPerPc: formatUsd(Number(t.totalCost), 4),
          })),
          ...primaryVersion.otherCosts.map((o) => ({
            section: 'Other',
            name: o.description ? `${o.category} — ${o.description}` : o.category,
            unit: 'PC',
            consumption: '1.0000',
            costPerPc: formatUsd(Number(o.amountPerPc), 4),
          })),
        ]
      : [],
  };

  const v10 = primarySheet?.versions.find((v) => v.versionLabel === 'v1.0') ?? primarySheet?.versions[0];
  const v11 =
    primarySheet?.versions.find((v) => v.versionLabel === 'v1.1') ??
    primarySheet?.versions[primarySheet.versions.length - 1];

  const versionDiffRows: VersionDiffMetricRow[] =
    v10 && v11
      ? [
          { metric: 'SMV (min)', v10: Number(v10.smv), v11: Number(v11.smv), unit: 'min', higherIsBetter: false },
          { metric: 'Line Efficiency (%)', v10: Number(v10.efficiencyPct), v11: Number(v11.efficiencyPct), unit: '%', higherIsBetter: true },
          { metric: 'Fabric Cost / pc', v10: Number(v10.fabricCost), v11: Number(v11.fabricCost), unit: 'USD', higherIsBetter: false },
          { metric: 'Trims Cost / pc', v10: Number(v10.trimsCost), v11: Number(v11.trimsCost), unit: 'USD', higherIsBetter: false },
          { metric: 'CM Cost / pc', v10: Number(v10.cmCost), v11: Number(v11.cmCost), unit: 'USD', higherIsBetter: false },
          { metric: 'Other Cost / pc', v10: Number(v10.otherCost), v11: Number(v11.otherCost), unit: 'USD', higherIsBetter: false },
          { metric: 'Quoted FOB / pc', v10: Number(v10.fobPrice), v11: Number(v11.fobPrice), unit: 'USD', higherIsBetter: false },
          { metric: 'Net Margin (%)', v10: Number(v10.netMarginPct), v11: Number(v11.netMarginPct), unit: '%', higherIsBetter: true },
        ]
      : [];

  const auditRows: ReportAuditRow[] = sheets.flatMap((s) =>
    s.versions.map((v) => ({
      id: v.id,
      styleNumber: s.styleNumber,
      buyerName: s.buyer.name,
      versionLabel: v.versionLabel,
      approvalStatus: v.approvalStatus,
      fobPerPieceUsd: Number(v.fobPrice),
      netMarginPct: Number(v.netMarginPct),
      rejectionReason: v.rejectionReason,
    }))
  );

  const latestSub = org?.subscriptions[0];
  const materialRates: ReportMaterialRateRow[] = materials.map((m) => ({
    id: m.id,
    sku: m.sku,
    name: m.name,
    category: m.category,
    unit: m.unit,
    unitPrice: Number(m.unitPrice),
    stockQty: Number(m.stockQty),
  }));

  return (
    <ReportsClient
      userName={session.user.name}
      userRole={session.actor.role}
      organizationName={org?.name ?? session.organizationName}
      quotationData={quotationData}
      versionDiffRows={versionDiffRows}
      auditRows={auditRows}
      orgUsage={{
        planTier: latestSub?.plan ?? 'STARTER',
        subscriptionStatus: latestSub?.status ?? 'TRIAL',
        activeUsers: userCount,
        maxUsers: latestSub?.maxUsers ?? 10,
        costingSheetsCount: sheets.length,
        maxCostingSheets: latestSub?.maxCostingSheets ?? 100,
      }}
      materialRates={materialRates}
    />
  );
}
