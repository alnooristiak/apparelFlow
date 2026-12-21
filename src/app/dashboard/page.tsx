import React from 'react';
import { prisma } from '../../lib/prisma';
import { requirePageSession } from '../../lib/auth';
import {
  DashboardOverviewClient,
  type DashboardSheetRow,
} from '../../components/DashboardOverviewClient';
import type { ApprovalStatus } from '../../lib/permissions';

export const dynamic = 'force-dynamic';

export default async function DashboardOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await requirePageSession({
    nextPath: '/dashboard',
  });
  const sp = await searchParams;

  const orgFilter =
    session.actor.role === 'PLATFORM_SUPER_ADMIN'
      ? {}
      : { organizationId: session.actor.organizationId ?? '__none__' };

  const sheets = await prisma.costingSheet.findMany({
    where: orgFilter,
    include: {
      buyer: { select: { name: true, code: true } },
      versions: {
        orderBy: { createdAt: 'desc' },
        take: 5,
      },
    },
    orderBy: { updatedAt: 'desc' },
  });

  const rows: DashboardSheetRow[] = sheets.map((s) => {
    const activeVer =
      s.versions.find((v) => v.id === s.currentVersionId) ?? s.versions[0];
    return {
      id: s.id,
      styleNumber: s.styleNumber,
      styleName: s.styleName,
      buyerName: s.buyer.name,
      buyerCode: s.buyer.code,
      season: s.season ?? 'SS27',
      garmentType: s.garmentType,
      orderQuantity: s.orderQuantity,
      currentVersionId: activeVer?.id ?? null,
      currentVersionLabel: activeVer?.versionLabel ?? 'v1.0',
      approvalStatus: (activeVer?.approvalStatus ?? 'DRAFT') as ApprovalStatus,
      fobPerPieceUsd: activeVer ? Number(activeVer.fobPrice) : 0,
      exchangeRate: activeVer ? Number(activeVer.exchangeRate) : 120,
      netMarginPct: activeVer ? Number(activeVer.netMarginPct) : 0,
      rejectionReason: activeVer?.rejectionReason ?? null,
      updatedAt: s.updatedAt.toISOString().slice(0, 10),
    };
  });

  return (
    <DashboardOverviewClient
      userName={session.user.name}
      userRole={session.actor.role}
      organizationName={session.organizationName}
      initialSheets={rows}
      forbiddenBanner={sp.error === 'forbidden'}
    />
  );
}
