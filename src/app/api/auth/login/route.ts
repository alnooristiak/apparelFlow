import { NextResponse } from 'next/server';
import { AuditAction } from '@prisma/client';
import { prisma } from '../../../../lib/prisma';
import {
  ApiError,
  getClientIp,
  handleApiError,
  parseJsonBody,
} from '../../../../lib/apiHelpers';
import {
  authenticateUserCredentials,
  createSessionCookieValue,
  sessionCookieOptions,
} from '../../../../lib/auth';
import type { UserRole } from '../../../../lib/permissions';
import { SESSION_COOKIE_NAME } from '../../../../lib/sessionToken';

interface LoginBody {
  email?: unknown;
  password?: unknown;
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await parseJsonBody<LoginBody>(request);
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !password) {
      throw new ApiError('Email and password are required.', 'MISSING_CREDENTIALS', 400);
    }

    const user = await authenticateUserCredentials(email, password);
    if (!user) {
      throw new ApiError('Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }

    const ipAddress = getClientIp(request);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      }),
      prisma.auditLog.create({
        data: {
          organizationId: user.organizationId,
          userId: user.id,
          entityType: 'User',
          entityId: user.id,
          action: AuditAction.UPDATE,
          summary: `Authenticated login for ${user.email} (${user.role})`,
          afterJson: {
            event: 'AUTH_LOGIN',
            role: user.role,
            organizationSlug: user.organization?.slug ?? 'platform',
          },
          ipAddress,
        },
      }),
    ]);

    const token = await createSessionCookieValue({
      id: user.id,
      email: user.email,
      role: user.role as UserRole,
      organizationId: user.organizationId,
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
        organization: user.organization,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
