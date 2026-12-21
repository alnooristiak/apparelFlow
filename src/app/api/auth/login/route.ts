import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { ApiError, handleApiError, parseJsonBody } from '../../../../lib/apiHelpers';
import {
  createSessionCookieValue,
  sessionCookieOptions,
  verifyPassword,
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

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        organization: {
          select: { id: true, name: true, slug: true, isActive: true },
        },
      },
    });

    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      throw new ApiError('Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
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
