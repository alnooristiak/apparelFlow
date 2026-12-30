import { NextResponse } from 'next/server';
import { SubscriptionPlan, SubscriptionStatus, UserRole as PrismaUserRole } from '@prisma/client';
import { prisma } from '../../../../lib/prisma';
import {
  ApiError,
  getClientIp,
  handleApiError,
  parseJsonBody,
  writeAuditLog,
} from '../../../../lib/apiHelpers';
import {
  createSessionCookieValue,
  hashPassword,
  sessionCookieOptions,
} from '../../../../lib/auth';
import { SECTION_KEYS, type UserRole } from '../../../../lib/permissions';
import { SESSION_COOKIE_NAME } from '../../../../lib/sessionToken';

interface SignupBody {
  organizationName: string;
  organizationSlug?: string;
  name: string;
  email: string;
  password: string;
}

function toSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await parseJsonBody<SignupBody>(request);
    const organizationName = body.organizationName?.trim();
    const name = body.name?.trim();
    const email = body.email?.trim().toLowerCase();
    const password = body.password ?? '';

    if (!organizationName || organizationName.length < 2) {
      throw new ApiError('Organization name must be at least 2 characters.', 'INVALID_ORG_NAME', 400);
    }
    if (!name || name.length < 2) {
      throw new ApiError('Your full name must be at least 2 characters.', 'INVALID_NAME', 400);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new ApiError('A valid work email address is required.', 'INVALID_EMAIL', 400);
    }
    if (password.length < 8) {
      throw new ApiError('Password must be at least 8 characters.', 'WEAK_PASSWORD', 400);
    }

    const baseSlug = toSlug(body.organizationSlug || organizationName) || 'org';
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new ApiError('An account with this email already exists.', 'EMAIL_EXISTS', 409);
    }

    const existingSlug = await prisma.organization.findUnique({ where: { slug: baseSlug } });
    const slug = existingSlug ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

    const now = new Date();
    const trialEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const fullOrgPermissions = {
      costing: { view: true, create: true, edit: true, delete: true },
      approvals: { view: true, create: true, edit: true, delete: true, approve: true },
      inventory: { view: true, create: true, edit: true, delete: true },
      techpacks: { view: true, create: true, edit: true, delete: true },
      buyers: { view: true, create: true, edit: true, delete: true },
      reports: { view: true, create: true, edit: true, delete: true },
      admin: { view: true, create: true, edit: true, delete: true },
    };

    const ipAddress = getClientIp(request);

    const created = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: organizationName,
          slug,
          code: slug.replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase() || 'ORG',
          defaultCurrency: 'USD',
          isActive: true,
          allowedSectionsJson: [...SECTION_KEYS],
        },
      });

      await tx.subscription.create({
        data: {
          organizationId: org.id,
          plan: SubscriptionPlan.STARTER,
          status: SubscriptionStatus.TRIAL,
          maxUsers: 10,
          maxCostingSheets: 100,
          billingEmail: email,
          currentPeriodStart: now,
          currentPeriodEnd: trialEnd,
          trialEndsAt: trialEnd,
        },
      });

      const user = await tx.user.create({
        data: {
          organizationId: org.id,
          email,
          name,
          passwordHash: hashPassword(password),
          role: PrismaUserRole.ORG_ROOT_ADMIN,
          sectionPermissionsJson: fullOrgPermissions,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          organizationId: true,
        },
      });

      await writeAuditLog(tx, {
        organizationId: org.id,
        userId: user.id,
        entityType: 'Organization',
        entityId: org.id,
        action: 'CREATE',
        summary: `Self-service signup created organization '${org.name}' and initial ORG_ROOT_ADMIN (${user.email})`,
        afterJson: { slug: org.slug, role: user.role },
        ipAddress,
      });

      return { org, user };
    });

    const token = await createSessionCookieValue({
      id: created.user.id,
      email: created.user.email,
      role: created.user.role as UserRole,
      organizationId: created.user.organizationId,
    });

    const response = NextResponse.json(
      {
        user: created.user,
        organization: {
          id: created.org.id,
          name: created.org.name,
          slug: created.org.slug,
        },
      },
      { status: 201 }
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
