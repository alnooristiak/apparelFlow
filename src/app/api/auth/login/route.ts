import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import {
  ApiError,
  getClientIp,
  handleApiError,
  parseJsonBody,
  writeAuditLog,
} from '../../../../lib/apiHelpers';
import {
  authenticateUserCredentials,
  createSessionCookieValue,
  sessionCookieOptions,
} from '../../../../lib/auth';
import type { UserRole } from '../../../../lib/permissions';
import { SESSION_COOKIE_NAME } from '../../../../lib/sessionToken';

interface LoginBody {
  email: string;
  password: string;
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await parseJsonBody<LoginBody>(request);
    const email = body.email?.trim().toLowerCase();
    const password = body.password ?? '';

    if (!email || !password) {
      throw new ApiError('Email and password are required.', 'MISSING_CREDENTIALS', 400);
    }

    const user = await authenticateUserCredentials(email, password);
    if (!user) {
      throw new ApiError('Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }

    const ipAddress = getClientIp(request);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });

      await writeAuditLog(tx, {
        organizationId: user.organizationId,
        userId: user.id,
        entityType: 'User',
        entityId: user.id,
        action: 'UPDATE',
        summary: `Authenticated login for ${user.email} (${user.role})`,
        afterJson: {
          event: 'AUTH_LOGIN',
          role: user.role,
          organizationSlug: user.organization?.slug ?? 'platform',
        },
        ipAddress,
      });
    });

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
