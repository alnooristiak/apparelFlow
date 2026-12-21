import React from 'react';
import { prisma } from '../../lib/prisma';
import { requirePageSession } from '../../lib/auth';
import { parseAllowedSections } from '../../lib/permissions';
import {
  SuperAdminConsoleClient,
  type SuperAdminAuditRow,
  type SuperAdminOrgRow,
  type SuperAdminPreviewData,
} from '../../components/SuperAdminConsoleClient';

export const dynamic = 'force-dynamic';

export default async function SuperAdminPage() {
  const session = await requirePageSession({
    nextPath: '/super-admin',
    requirePlatformSuperAdmin: true,
  });

  const [organizations, recentAuditLogs] = await Promise.all([
    prisma.organization.findMany({
      include: {
        subscriptions: { orderBy: { createdAt: 'desc' }, take: 1 },
        users: {
          select: { id: true, name: true, role: true },
          take: 5,
        },
        masterMaterials: {
          select: { sku: true, name: true, unitPrice: true, unit: true },
          take: 5,
        },
        costingSheets: {
          select: {
            styleNumber: true,
            currentVersionId: true,
            versions: {
              orderBy: { createdAt: 'desc' },
              take: 2,
              select: { id: true, versionLabel: true, fobPrice: true, approvalStatus: true },
            },
          },
          take: 5,
        },
        _count: {
          select: { users: true, costingSheets: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: {
        organization: { select: { slug: true } },
      },
    }),
  ]);

  const orgRows: SuperAdminOrgRow[] = organizations.map((org) => {
    const latestSub = org.subscriptions[0];
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      code: org.code,
      isActive: org.isActive,
      planTier: latestSub?.plan ?? 'STARTER',
      subscriptionStatus: latestSub?.status ?? 'TRIAL',
      maxUsers: latestSub?.maxUsers ?? 10,
      maxCostingSheets: latestSub?.maxCostingSheets ?? 100,
      activeUsers: org._count.users,
      costingSheetsCount: org._count.costingSheets,
      allowedSections: Array.from(parseAllowedSections(org.allowedSectionsJson)),
    };
  });

  const previewByOrgId: Record<string, SuperAdminPreviewData> = {};
  for (const org of organizations) {
    previewByOrgId[org.id] = {
      costingSheets: org.costingSheets.map((s) => {
        const ver =
          s.versions.find((v) => v.id === s.currentVersionId) ?? s.versions[0];
        return {
          styleNumber: s.styleNumber,
          versionLabel: ver?.versionLabel ?? 'v1.0',
          fobPrice: ver ? Number(ver.fobPrice) : 0,
          approvalStatus: ver?.approvalStatus ?? 'DRAFT',
        };
      }),
      materials: org.masterMaterials.map((m) => ({
        sku: m.sku,
        name: m.name,
        unitPrice: Number(m.unitPrice),
        unit: m.unit,
      })),
      users: org.users,
    };
  }

  const auditRows: SuperAdminAuditRow[] = recentAuditLogs.map((log) => ({
    id: log.id,
    timestamp: log.createdAt.toISOString().slice(0, 16).replace('T', ' '),
    organizationSlug: log.organization?.slug ?? 'platform',
    action: log.action,
    summary: log.summary,
  }));

  return (
    <SuperAdminConsoleClient
      userName={session.user.name}
      initialOrganizations={orgRows}
      initialAuditLogs={auditRows}
      previewByOrgId={previewByOrgId}
    />
  );
}
