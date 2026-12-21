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
import {
  assertCanAssignRoleAndPermissions,
  assertSectionAccess,
  type SectionPermissionsMap,
  type UserRole,
} from '../../../../lib/permissions';

interface UpdateOrgUserBody {
  organizationId?: string;
  userId: string;
  role: UserRole;
  sectionPermissionsJson: SectionPermissionsMap;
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
        lastLoginAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    return NextResponse.json({ organizationId: org.id, items: users });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody<UpdateOrgUserBody>(request);
    const org = await resolveTargetOrganization(request, auth, body.organizationId);

    if (!body.userId || !body.role || !body.sectionPermissionsJson) {
      throw new ApiError(
        'userId, role, and sectionPermissionsJson are required.',
        'MISSING_REQUIRED_FIELDS',
        400
      );
    }

    assertCanAssignRoleAndPermissions(
      auth.actor,
      org,
      body.role,
      body.sectionPermissionsJson
    );

    const existing = await prisma.user.findFirst({
      where: { id: body.userId, organizationId: org.id },
    });

    if (!existing) {
      throw new ApiError('User not found in target organization.', 'USER_NOT_FOUND', 404);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const nextUser = await tx.user.update({
        where: { id: existing.id },
        data: {
          role: body.role as PrismaUserRole,
          sectionPermissionsJson: body.sectionPermissionsJson as Prisma.InputJsonValue,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          sectionPermissionsJson: true,
        },
      });

      await writeAuditLog(tx, {
        organizationId: org.id,
        userId: auth.actor.id,
        entityType: 'User',
        entityId: existing.id,
        action: 'PERMISSION_CHANGE',
        summary: `Updated ${existing.email} role to ${body.role}`,
        beforeJson: {
          role: existing.role,
          sectionPermissionsJson: existing.sectionPermissionsJson,
        },
        afterJson: {
          role: nextUser.role,
          sectionPermissionsJson: nextUser.sectionPermissionsJson,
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
