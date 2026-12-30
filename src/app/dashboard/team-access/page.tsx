import React from 'react';
import { prisma } from '../../../lib/prisma';
import { requirePageSession } from '../../../lib/auth';
import { parseSectionPermissions, SECTION_KEYS, type UserRole } from '../../../lib/permissions';
import { TeamAccessClient, type TeamMemberRow } from '../../../components/TeamAccessClient';

export const dynamic = 'force-dynamic';

export default async function TeamAccessPage() {
  const session = await requirePageSession({
    nextPath: '/dashboard/team-access',
    requiredSection: 'admin',
  });

  const targetOrgId =
    session.actor.organizationId ??
    (await prisma.organization.findFirst({ select: { id: true } }))?.id ??
    '';

  const [org, users] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: targetOrgId },
      include: { subscriptions: { orderBy: { createdAt: 'desc' }, take: 1 } },
    }),
    prisma.user.findMany({
      where: { organizationId: targetOrgId },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const members: TeamMemberRow[] = users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role as UserRole,
    isActive: u.isActive,
    assignedCategories: Array.isArray(u.assignedCategoriesJson)
      ? u.assignedCategoriesJson.filter((c): c is string => typeof c === 'string')
      : [],
    permissions: parseSectionPermissions(u.sectionPermissionsJson),
  }));

  return (
    <TeamAccessClient
      currentUserName={session.user.name}
      currentUserRole={session.actor.role}
      organizationName={org?.name ?? session.organizationName}
      organizationContext={{
        id: org?.id ?? targetOrgId,
        isActive: org?.isActive ?? true,
        allowedSectionsJson: org?.allowedSectionsJson ?? [...SECTION_KEYS],
        subscriptionStatus: org?.subscriptions[0]?.status,
      }}
      initialMembers={members}
    />
  );
}
