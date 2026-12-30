import React from 'react';
import { notFound } from 'next/navigation';
import { prisma } from '../../../../lib/prisma';
import { requirePageSession } from '../../../../lib/auth';
import type { ApprovalStatus, UserRole } from '../../../../lib/permissions';
import {
  CostingWorkbenchClient,
  type DemoPersonaOption,
  type WorkbenchCommentRow,
  type WorkbenchMaterialOption,
  type WorkbenchQuoteLinkRow,
  type WorkbenchVersionRow,
} from '../../../../components/CostingWorkbenchClient';

export const dynamic = 'force-dynamic';

export default async function CostingWorkbenchPage({
  params,
}: {
  params: Promise<{ sheetId: string }>;
}) {
  const { sheetId } = await params;
  const session = await requirePageSession({
    nextPath: `/dashboard/costing/${sheetId}`,
    requiredSection: 'costing',
  });

  const scopeFilter =
    session.actor.role !== 'PLATFORM_SUPER_ADMIN' && session.actor.organizationId
      ? { organizationId: session.actor.organizationId }
      : {};

  const sheet = await prisma.costingSheet.findFirst({
    where: {
      OR: [{ id: sheetId }, { styleNumber: sheetId }],
      ...scopeFilter,
    },
    include: {
      organization: { select: { id: true, name: true } },
      buyer: true,
      sizeRatios: { orderBy: { sortOrder: 'asc' } },
      versions: {
        orderBy: { createdAt: 'desc' },
        include: {
          createdBy: { select: { id: true, name: true, role: true } },
          approvedBy: { select: { id: true, name: true, role: true } },
          fabricItems: { orderBy: { sortOrder: 'asc' } },
          trimItems: { orderBy: { sortOrder: 'asc' } },
          otherCosts: { orderBy: { sortOrder: 'asc' } },
        },
      },
      comments: {
        orderBy: { createdAt: 'desc' },
        include: {
          author: { select: { name: true, role: true } },
          costingVersion: { select: { versionLabel: true } },
        },
      },
      quoteLinks: {
        orderBy: { createdAt: 'desc' },
        include: {
          costingVersion: { select: { versionLabel: true, fobPrice: true } },
        },
      },
    },
  });

  if (!sheet) {
    notFound();
  }

  const [materials, demoUsers] = await Promise.all([
    prisma.masterMaterial.findMany({
      where: { organizationId: sheet.organizationId, isActive: true },
      orderBy: { name: 'asc' },
    }),
    session.isDemoMode
      ? prisma.user.findMany({
          where: { organizationId: sheet.organizationId, isActive: true },
          select: { id: true, name: true, email: true, role: true },
          orderBy: { createdAt: 'asc' },
        })
      : Promise.resolve([]),
  ]);

  const versions: WorkbenchVersionRow[] = sheet.versions.map((v) => {
    const fx = Number(v.exchangeRate) || 120;
    return {
      id: v.id,
      rowVersion: v.rowVersion,
      versionLabel: v.versionLabel,
      changeReason: v.changeReason ?? '',
      approvalStatus: v.approvalStatus as ApprovalStatus,
      isLocked: v.isLocked,
      createdById: v.createdById,
      createdByName: v.createdBy.name,
      createdByRole: v.createdBy.role as UserRole,
      approvedByName: v.approvedBy?.name ?? null,
      rejectionReason: v.rejectionReason,
      smv: Number(v.smv),
      cpmBdt: Math.round(Number(v.costPerMinute) * fx * 100) / 100,
      efficiencyPct: Number(v.efficiencyPct),
      exchangeRate: fx,
      commercialCostPct: Number(v.commercialCostPct),
      profitMarginPct: Number(v.marginPct),
      targetFobUsd: v.targetFobPrice !== null ? Number(v.targetFobPrice) : Number(v.fobPrice),
      fabrics: v.fabricItems.map((f) => ({
        id: f.id,
        masterMaterialId: f.masterMaterialId,
        name: f.name,
        placement: f.placement,
        composition: f.composition,
        gsm: f.gsm,
        unit: f.unit,
        mode: 'DIRECT',
        consumptionPerPc: Number(f.consumptionPerPc),
        bodyLength: 74,
        sleeveLength: 24,
        lengthAllowance: 4,
        halfChest: 56,
        chestAllowance: 3,
        fabricWidthInch: 58,
        wastagePct: Number(f.wastagePct),
        unitPrice: Number(f.unitPrice),
      })),
      trims: v.trimItems.map((t) => ({
        id: t.id,
        masterMaterialId: t.masterMaterialId,
        name: t.name,
        category: t.category ?? 'Trims',
        unit: t.unit,
        consumptionPerPc: Number(t.consumptionPerPc),
        wastagePct: Number(t.wastagePct),
        unitPrice: Number(t.unitPrice),
      })),
      otherCosts: v.otherCosts.map((o) => ({
        id: o.id,
        category: o.category,
        description: o.description ?? '',
        amountPerPc: Number(o.amountPerPc),
      })),
    };
  });

  const comments: WorkbenchCommentRow[] = sheet.comments.map((c) => ({
    id: c.id,
    kind: c.kind,
    body: c.body,
    createdAt: c.createdAt.toISOString().slice(0, 16).replace('T', ' '),
    authorName: c.author.name,
    authorRole: c.author.role,
    versionLabel: c.costingVersion?.versionLabel ?? null,
  }));

  const quoteLinks: WorkbenchQuoteLinkRow[] = sheet.quoteLinks.map((q) => ({
    id: q.id,
    token: q.token,
    versionLabel: q.costingVersion.versionLabel,
    fobPrice: Number(q.costingVersion.fobPrice),
    deliveryTerms: q.deliveryTerms,
    recipientEmail: q.recipientEmail,
    expiresAt: q.expiresAt.toISOString().slice(0, 10),
    revokedAt: q.revokedAt ? q.revokedAt.toISOString().slice(0, 10) : null,
    viewCount: q.viewCount,
  }));

  const materialOptions: WorkbenchMaterialOption[] = materials.map((m) => ({
    id: m.id,
    sku: m.sku,
    name: m.name,
    category: m.category,
    unit: m.unit,
    unitPrice: Number(m.unitPrice),
  }));

  const demoPersonas: DemoPersonaOption[] = demoUsers.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role as UserRole,
  }));

  return (
    <CostingWorkbenchClient
      sheetId={sheet.id}
      styleNumber={sheet.styleNumber}
      initialStyleName={sheet.styleName}
      buyerName={sheet.buyer.name}
      buyerDefaultDeliveryTerms={`FOB Chattogram • ${sheet.buyer.paymentTerms ?? 'LC 60 Days'}`}
      initialSeason={sheet.season ?? 'SS27'}
      initialOrderQuantity={sheet.orderQuantity}
      initialSizeRatios={sheet.sizeRatios.map((sr) => ({
        sizeCode: sr.sizeCode,
        ratio: sr.ratio,
      }))}
      initialVersions={versions}
      initialCurrentVersionId={sheet.currentVersionId}
      initialComments={comments}
      initialQuoteLinks={quoteLinks}
      masterMaterials={materialOptions}
      currentUser={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        role: session.actor.role,
      }}
      organizationName={sheet.organization.name}
      isDemoMode={session.isDemoMode}
      demoPersonas={demoPersonas}
    />
  );
}
