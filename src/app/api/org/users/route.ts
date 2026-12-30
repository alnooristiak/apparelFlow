import { NextResponse } from 'next/server';
import { Prisma, UserRole as PrismaUserRole } from '@prisma/client';
import { prisma } from '../../../../lib/prisma';
import {
  ApiError,
  handleApiError,
  parseJsonBody,
  resolveRequestAuth,
  resolveTargetOrganization,
  writeAuditLog,
} from '../../../../lib/apiHelpers';
import { hashPassword } from '../../../../lib/auth';
import {
  assertCanAssignRoleAndPermissions,
  assertSectionAccess,
  normalizeRoleAlias,
  type SectionPermissionsMap,
  type UserRole,
} from '../../../../lib/permissions';

interface CreateOrgUserBody {
  organizationId?: string;
  name: string;
  email: string;
  password: string;
  role: string;
  assignedCategories?: string[];
  sectionPermissionsJson?: SectionPermissionsMap;
}

interface UpdateOrgUserBody {
  organizationId?: string;
  userId: string;
  role: string;
  assignedCategories?: string[];
  sectionPermissionsJson: SectionPermissionsMap;
  isActive?: boolean;
}

function defaultPermissionsForRole(role: UserRole): SectionPermissionsMap {
  switch (role) {
    case 'ORG_ROOT_ADMIN':
    case 'PLATFORM_SUPER_ADMIN':
      return {
        costing: { view: true, create: true, edit: true, delete: true },
        approvals: { view: true, create: true, edit: true, delete: true, approve: true },
        inventory: { view: true, create: true, edit: true, delete: true },
        techpacks: { view: true, create: true, edit: true, delete: true },
        buyers: { view: true, create: true, edit: true, delete: true },
        reports: { view: true, create: true, edit: true, delete: true },
        admin: { view: true, create: true, edit: true, delete: true },
      };
    case 'APPROVAL_ADMIN':
      return {
        costing: { view: true, create: false, edit: false, delete: false },
        approvals: { view: true, create: true, edit: true, delete: false, approve: true },
        buyers: { view: true, create: false, edit: false, delete: false },
        reports: { view: true, create: true, edit: false, delete: false },
      };
    case 'COSTING_ADMIN':
      return {
        costing: { view: true, create: true, edit: true, delete: true },
        approvals: { view: true, create: true, edit: false, delete: false, approve: false },
        inventory: { view: true, create: false, edit: false, delete: false },
        techpacks: { view: true, create: false, edit: false, delete: false },
        buyers: { view: true, create: true, edit: true, delete: false },
        reports: { view: true, create: true, edit: false, delete: false },
      };
    case 'INVENTORY_ADMIN':
      return {
        costing: { view: true, create: false, edit: false, delete: false },
        inventory: { view: true, create: true, edit: true, delete: true },
        reports: { view: true, create: false, edit: false, delete: false },
      };
    case 'TECHPACK_ADMIN':
      return {
        costing: { view: true, create: false, edit: false, delete: false },
        techpacks: { view: true, create: true, edit: true, delete: true },
        buyers: { view: true, create: false, edit: false, delete: false },
      };
    case 'VIEWER':
      return {
        costing: { view: true, create: false, edit: false, delete: false },
        approvals: { view: true, create: false, edit: false, delete: false, approve: false },
        inventory: { view: true, create: false, edit: false, delete: false },
        techpacks: { view: true, create: false, edit: false, delete: false },
        buyers: { view: true, create: false, edit: false, delete: false },
        reports: { view: true, create: false, edit: false, delete: false },
      };
    case 'MERCHANDISER':
    default:
      return {
        costing: { view: true, create: true, edit: true, delete: false },
        approvals: { view: true, create: true, edit: false, delete: false, approve: false },
        inventory: { view: true, create: false, edit: false, delete: false },
        techpacks: { view: true, create: true, edit: false, delete: false },
        buyers: { view: true, create: false, edit: false, delete: false },
        reports: { view: true, create: false, edit: false, delete: false },
      };
  }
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

    assertSectionAccess(auth.actor, org, 'admin', 'view');

    const users = await prisma.user.findMany({
      where: { organizationId: org.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        sectionPermissionsJson: true,
        assignedCategoriesJson: true,
        lastLoginAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    return NextResponse.json({ organizationId: org.id, items: users });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody<CreateOrgUserBody>(request);
    const org = await resolveTargetOrganization(request, auth, body.organizationId);

    const name = body.name?.trim();
    const email = body.email?.trim().toLowerCase();
    const password = body.password ?? '';
    const resolvedRole = body.role ? normalizeRoleAlias(body.role) : null;

    if (!name || !email || !resolvedRole || password.length < 8) {
      throw new ApiError(
        'name, valid email, valid role, and password (min 8 chars) are required.',
        'MISSING_REQUIRED_FIELDS',
        400
      );
    }

    const permissions = body.sectionPermissionsJson ?? defaultPermissionsForRole(resolvedRole);
    assertCanAssignRoleAndPermissions(auth.actor, org, resolvedRole, permissions);

    const assignedCategories = Array.isArray(body.assignedCategories)
      ? body.assignedCategories.map((c) => c.trim()).filter(Boolean)
      : [];

    const created = await prisma.$transaction(async (tx) => {
      const [subscription, currentUsers] = await Promise.all([
        tx.subscription.findFirst({
          where: { organizationId: org.id },
          orderBy: { createdAt: 'desc' },
        }),
        tx.user.count({ where: { organizationId: org.id, isActive: true } }),
      ]);

      if (subscription && currentUsers >= subscription.maxUsers) {
        throw new ApiError(
          `Seat limit reached (${currentUsers}/${subscription.maxUsers}). Upgrade subscription to add more users.`,
          'SEAT_QUOTA_EXCEEDED',
          409
        );
      }

      const user = await tx.user.create({
        data: {
          organizationId: org.id,
          name,
          email,
          passwordHash: hashPassword(password),
          role: resolvedRole as PrismaUserRole,
          sectionPermissionsJson: permissions as Prisma.InputJsonValue,
          assignedCategoriesJson: assignedCategories as Prisma.InputJsonValue,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          sectionPermissionsJson: true,
          assignedCategoriesJson: true,
        },
      });

      await writeAuditLog(tx, {
        organizationId: org.id,
        userId: auth.actor.id,
        entityType: 'User',
        entityId: user.id,
        action: 'CREATE',
        summary: `Added ${user.email} with role ${resolvedRole}`,
        afterJson: {
          email: user.email,
          role: resolvedRole,
          assignedCategories,
        },
        ipAddress: auth.ipAddress,
      });

      return user;
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody<UpdateOrgUserBody>(request);
    const org = await resolveTargetOrganization(request, auth, body.organizationId);

    const resolvedRole = body.role ? normalizeRoleAlias(body.role) : null;
    if (!body.userId || !resolvedRole || !body.sectionPermissionsJson) {
      throw new ApiError(
        'userId, valid role, and sectionPermissionsJson are required.',
        'MISSING_REQUIRED_FIELDS',
        400
      );
    }

    assertCanAssignRoleAndPermissions(
      auth.actor,
      org,
      resolvedRole,
      body.sectionPermissionsJson
    );

    const existing = await prisma.user.findFirst({
      where: { id: body.userId, organizationId: org.id },
    });

    if (!existing) {
      throw new ApiError('User not found in target organization.', 'USER_NOT_FOUND', 404);
    }

    const assignedCategories =
      body.assignedCategories !== undefined
        ? body.assignedCategories.map((c) => c.trim()).filter(Boolean)
        : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      const nextUser = await tx.user.update({
        where: { id: existing.id },
        data: {
          role: resolvedRole as PrismaUserRole,
          sectionPermissionsJson: body.sectionPermissionsJson as Prisma.InputJsonValue,
          ...(assignedCategories !== undefined
            ? { assignedCategoriesJson: assignedCategories as Prisma.InputJsonValue }
            : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          sectionPermissionsJson: true,
          assignedCategoriesJson: true,
        },
      });

      await writeAuditLog(tx, {
        organizationId: org.id,
        userId: auth.actor.id,
        entityType: 'User',
        entityId: existing.id,
        action: 'PERMISSION_CHANGE',
        summary: `Updated ${existing.email} role to ${resolvedRole}`,
        beforeJson: {
          role: existing.role,
          sectionPermissionsJson: existing.sectionPermissionsJson,
          assignedCategoriesJson: existing.assignedCategoriesJson,
        },
        afterJson: {
          role: nextUser.role,
          sectionPermissionsJson: nextUser.sectionPermissionsJson,
          assignedCategoriesJson: nextUser.assignedCategoriesJson,
        },
        ipAddress: auth.ipAddress,
      });

      return nextUser;
    });

    return NextResponse.json({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
