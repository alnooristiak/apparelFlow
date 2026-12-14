import { NextResponse } from 'next/server';
import { SubscriptionPlan, SubscriptionStatus } from '@prisma/client';
import { prisma } from '../../../../../../lib/prisma';
import {
  ApiError,
  handleApiError,
  parseJsonBody,
  resolveRequestAuth,
  writeAuditLog,
} from '../../../../../../lib/apiHelpers';
import {
  assertCanManageSubscriptions,
  assertCanToggleOrgSectionAccess,
  assertPlatformSuperAdmin,
  parseAllowedSections,
  SECTION_KEYS,
  SectionKey,
} from '../../../../../../lib/permissions';

interface RouteContext {
  params: Promise<{ orgId: string }>;
}

interface UpdateOrgAccessBody {
  isActive?: boolean;
  allowedSectionsJson?: SectionKey[];
  planTier?: SubscriptionPlan;
  subscriptionStatus?: SubscriptionStatus;
  maxUsers?: number;
  maxCostingSheets?: number;
  billingEmail?: string | null;
  reason?: string;
}

/**
 * Super Admin section inspection endpoint:
 * Allows PLATFORM_SUPER_ADMIN to inspect any organization's sections, users,
 * subscription, and recent audit logs before or after granting customer access.
 */
export async function GET(request: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const { orgId } = await context.params;
    const auth = await resolveRequestAuth(request);
    assertPlatformSuperAdmin(auth.actor, 'inspect organization access and sections');

    const { searchParams } = new URL(request.url);
    const inspectedSection = searchParams.get('section')?.trim();

    const organization = await prisma.organization.findUnique({
      where: { id: orgId },
      include: {
        subscriptions: { orderBy: { createdAt: 'desc' }, take: 5 },
        users: {
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            isActive: true,
            sectionPermissionsJson: true,
            lastLoginAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        _count: {
          select: {
            buyers: true,
            masterMaterials: true,
            costingSheets: true,
          },
        },
      },
    });

    if (!organization) {
      throw new ApiError('Organization not found.', 'ORG_NOT_FOUND', 404);
    }

    const enabledSections = Array.from(parseAllowedSections(organization.allowedSectionsJson));
    const recentAuditLogs = await prisma.auditLog.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
      },
    });

    await writeAuditLog(prisma, {
      organizationId: orgId,
      userId: auth.actor.id,
      entityType: 'Organization',
      entityId: orgId,
      action: 'UPDATE',
      summary: inspectedSection
        ? `PLATFORM_SUPER_ADMIN inspected section '${inspectedSection}' on ${organization.slug}`
        : `PLATFORM_SUPER_ADMIN inspected organization access on ${organization.slug}`,
      afterJson: {
        customerAccessGranted: organization.isActive,
        inspectedSection: inspectedSection ?? null,
        enabledSections,
      },
      ipAddress: auth.ipAddress,
    });

    return NextResponse.json({
      organization,
      enabledSections,
      inspectedSection: inspectedSection ?? null,
      superAdminAccessMode: organization.isActive ? 'POST_ACCESS_GRANT' : 'PRE_ACCESS_INSPECTION',
      recentAuditLogs,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function handleAccessUpdate(request: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const { orgId } = await context.params;
    const auth = await resolveRequestAuth(request);
    assertCanToggleOrgSectionAccess(auth.actor);
    assertCanManageSubscriptions(auth.actor);

    const body = await parseJsonBody<UpdateOrgAccessBody>(request);

    const existing = await prisma.organization.findUnique({
      where: { id: orgId },
      include: {
        subscriptions: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    if (!existing) {
      throw new ApiError('Organization not found.', 'ORG_NOT_FOUND', 404);
    }

    const beforeSections = Array.from(parseAllowedSections(existing.allowedSectionsJson));
    const nextSections = body.allowedSectionsJson
      ? Array.from(
          new Set(
            body.allowedSectionsJson.filter((s): s is SectionKey =>
              (SECTION_KEYS as readonly string[]).includes(s)
            )
          )
        )
      : beforeSections;

    const latestSub = existing.subscriptions[0] ?? null;

    const updated = await prisma.$transaction(async (tx) => {
      const updatedOrg = await tx.organization.update({
        where: { id: orgId },
        data: {
          isActive: body.isActive ?? existing.isActive,
          allowedSectionsJson: nextSections,
        },
      });

      let updatedSub = latestSub;
      if (
        body.planTier !== undefined ||
        body.subscriptionStatus !== undefined ||
        body.maxUsers !== undefined ||
        body.maxCostingSheets !== undefined ||
        body.billingEmail !== undefined
      ) {
        if (latestSub) {
          updatedSub = await tx.subscription.update({
            where: { id: latestSub.id },
            data: {
              plan: body.planTier ?? latestSub.plan,
              status: body.subscriptionStatus ?? latestSub.status,
              maxUsers: body.maxUsers ?? latestSub.maxUsers,
              maxCostingSheets: body.maxCostingSheets ?? latestSub.maxCostingSheets,
              billingEmail:
                body.billingEmail !== undefined ? body.billingEmail : latestSub.billingEmail,
            },
          });
        } else {
          const now = new Date();
          updatedSub = await tx.subscription.create({
            data: {
              organizationId: orgId,
              plan: body.planTier ?? SubscriptionPlan.STARTER,
              status: body.subscriptionStatus ?? SubscriptionStatus.ACTIVE,
              maxUsers: body.maxUsers ?? 10,
              maxCostingSheets: body.maxCostingSheets ?? 100,
              billingEmail: body.billingEmail ?? null,
              currentPeriodStart: now,
              currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
            },
          });
        }
      }

      await writeAuditLog(tx, {
        organizationId: orgId,
        userId: auth.actor.id,
        entityType: 'Organization',
        entityId: orgId,
        action: 'PERMISSION_CHANGE',
        summary:
          body.reason?.trim() ||
          `Updated access/subscription for ${existing.slug} (active=${updatedOrg.isActive})`,
        beforeJson: {
          isActive: existing.isActive,
          allowedSections: beforeSections,
          planTier: latestSub?.plan ?? null,
          subscriptionStatus: latestSub?.status ?? null,
        },
        afterJson: {
          isActive: updatedOrg.isActive,
          allowedSections: nextSections,
          planTier: updatedSub?.plan ?? null,
          subscriptionStatus: updatedSub?.status ?? null,
        },
        ipAddress: auth.ipAddress,
      });

      return { organization: updatedOrg, subscription: updatedSub };
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext): Promise<NextResponse> {
  return handleAccessUpdate(request, context);
}

export async function PUT(request: Request, context: RouteContext): Promise<NextResponse> {
  return handleAccessUpdate(request, context);
}
