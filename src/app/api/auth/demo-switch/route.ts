import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { ApiError, handleApiError, parseJsonBody } from '../../../../lib/apiHelpers';
import {
  createSessionCookieValue,
  isDemoModeEnabled,
  sessionCookieOptions,
} from '../../../../lib/auth';
import { PermissionError, type UserRole } from '../../../../lib/permissions';
import { SESSION_COOKIE_NAME } from '../../../../lib/sessionToken';

interface DemoSwitchBody {
  email: string;
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    if (!isDemoModeEnabled()) {
      throw new PermissionError(
        'Demo persona switcher is disabled. Set ENABLE_DEMO_PERSONA_SWITCH=true in non-production environments to use it.',
        'DEMO_MODE_DISABLED',
        403
      );
    }

    const body = await parseJsonBody<DemoSwitchBody>(request);
    const email = body.email?.trim().toLowerCase();
    if (!email) {
      throw new ApiError('Target demo user email is required.', 'MISSING_EMAIL', 400);
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        organizationId: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      throw new ApiError('Demo user not found or inactive.', 'NOT_FOUND', 404);
    }

    const token = await createSessionCookieValue({
      id: user.id,
      email: user.email,
      role: user.role as UserRole,
      organizationId: user.organizationId,
    });

    const response = NextResponse.json({ user });
    response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
