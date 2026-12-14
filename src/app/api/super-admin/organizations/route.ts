import { NextResponse } from 'next/server';
import { SubscriptionPlan, SubscriptionStatus } from '@prisma/client';
import { prisma } from '../../../../lib/prisma';
import {
  ApiError,
  handleApiError,
  parseJsonBody,
  resolveRequestAuth,
  writeAuditLog,
} from '../../../../lib/apiHelpers';
import {
  assertPlatformSuperAdmin,
  SECTION_KEYS,
  SectionKey,
} from '../../../../lib/permissions';

interface CreateOrganizationBody {
  name: string;
  slug: string;
  code?: string;
  defaultCurrency?: string;
  isActive?: boolean;
  allowedSectionsJson?: SectionKey[];
  planTier?: SubscriptionPlan;
  subscriptionStatus?: SubscriptionStatus;
  maxUsers?: number;
  maxCostingSheets?: number;
  billingEmail?: string;
  periodDays?: number;
}

function sanitizeSections(sections?: SectionKey[]): SectionKey[] {
  if (!sections || !Array.isArray(sections) || sections.length === 0) {
    return ['costing', 'approvals', 'inventory', 'techpacks', 'buyers', 'reports'];
  }
  return Array.from(
    new Set(
      sections.filter((s): s is SectionKey => (SECTION_KEYS as readonly string[]).includes(s))
    )
  );
}

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    assertPlatformSuperAdmin(auth.actor, 'list all organizations');

    const organizations = await prisma.organization.findMany({
      include: {
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: {
            users: true,
            buyers: true,
            masterMaterials: true,
            costingSheets: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      total: organizations.length,
      items: organizations,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    assertPlatformSuperAdmin(auth.actor, 'provision organizations and plans');

    const body = await parseJsonBody<CreateOrganizationBody>(request);
    if (!body.name?.trim() || !body.slug?.trim()) {
      throw new ApiError('name and slug are required.', 'MISSING_REQUIRED_FIELDS', 400);
    }

    const allowedSections = sanitizeSections(body.allowedSectionsJson);
    const plan = body.planTier ?? SubscriptionPlan.STARTER;
    const status = body.subscriptionStatus ?? SubscriptionStatus.TRIAL;
    const now = new Date();
    const periodDays = body.periodDays ?? 30;
    const periodEnd = new Date(now.getTime() + periodDays * 24 * 60 * 60 * 1000);

    const created = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: body.name.trim(),
          slug: body.slug.trim().toLowerCase(),
          code: body.code?.trim().toUpperCase() || null,
          defaultCurrency: body.defaultCurrency?.trim() || 'USD',
          isActive: body.isActive ?? false,
          allowedSectionsJson: allowedSections,
        },
      });

      const subscription = await tx.subscription.create({
        data: {
          organizationId: org.id,
          plan,
          status,
          maxUsers: body.maxUsers ?? (plan === 'ENTERPRISE' ? 100 : plan === 'GROWTH' ? 25 : 10),
          maxCostingSheets:
            body.maxCostingSheets ?? (plan === 'ENTERPRISE' ? 5000 : plan === 'GROWTH' ? 500 : 100),
          billingEmail: body.billingEmail?.trim() || null,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          trialEndsAt: status === SubscriptionStatus.TRIAL ? periodEnd : null,
        },
      });

      await writeAuditLog(tx, {
        organizationId: org.id,
        userId: auth.actor.id,
        entityType: 'Organization',
        entityId: org.id,
        action: 'CREATE',
        summary: `Provisioned organization ${org.slug} (${plan}/${status})`,
        afterJson: {
          slug: org.slug,
          isActive: org.isActive,
          planTier: plan,
          allowedSectionsJson: allowedSections,
        },
        ipAddress: auth.ipAddress,
      });

      return { organization: org, subscription };
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
