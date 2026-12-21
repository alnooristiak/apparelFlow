import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from './prisma';
import {
  assertSectionAccess,
  type AuthActor,
  type OrganizationAccessContext,
  PermissionError,
  type SectionKey,
  type SubscriptionStatus,
  type UserRole,
} from './permissions';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
  verifySessionToken,
} from './sessionToken';

export function hashPassword(plainText: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(plainText, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(plainText: string, storedHash: string): boolean {
  if (!storedHash) {
    return false;
  }

  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const derived = scryptSync(plainText, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  }

  if (storedHash.startsWith('sha256:')) {
    const expectedHex = storedHash.slice('sha256:'.length);
    const actual = createHash('sha256').update(plainText).digest();
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  }

  return false;
}

export function isDemoModeEnabled(): boolean {
  if (process.env.ENABLE_DEMO_PERSONA_SWITCH === 'true') {
    return true;
  }
  if (process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_ENABLE_DEMO_MODE === 'true') {
    return true;
  }
  return false;
}

export async function createSessionCookieValue(user: {
  id: string;
  email: string;
  role: UserRole;
  organizationId: string | null;
}): Promise<string> {
  return signSessionToken(
    {
      userId: user.id,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
    },
    SESSION_TTL_SECONDS
  );
}

export function sessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}

export interface PageSessionContext {
  actor: AuthActor;
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    organizationId: string | null;
  };
  organization: OrganizationAccessContext | null;
  organizationName: string;
  isDemoMode: boolean;
}

export async function getCurrentPageSession(): Promise<PageSessionContext | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(rawToken);
  if (!session) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    include: {
      organization: {
        include: {
          subscriptions: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      },
    },
  });

  if (!user || !user.isActive) {
    return null;
  }

  const actor: AuthActor = {
    id: user.id,
    organizationId: user.organizationId,
    role: user.role as UserRole,
    isActive: user.isActive,
    sectionPermissionsJson: user.sectionPermissionsJson,
  };

  const org = user.organization
    ? {
        id: user.organization.id,
        isActive: user.organization.isActive,
        allowedSectionsJson: user.organization.allowedSectionsJson,
        subscriptionStatus: user.organization.subscriptions[0]?.status as
          | SubscriptionStatus
          | undefined,
      }
    : null;

  return {
    actor,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role as UserRole,
      organizationId: user.organizationId,
    },
    organization: org,
    organizationName: user.organization?.name ?? 'ApparelFlow Global Control',
    isDemoMode: isDemoModeEnabled(),
  };
}

export async function requirePageSession(options: {
  nextPath: string;
  requirePlatformSuperAdmin?: boolean;
  requiredSection?: SectionKey;
}): Promise<PageSessionContext> {
  const ctx = await getCurrentPageSession();
  if (!ctx) {
    redirect(`/login?next=${encodeURIComponent(options.nextPath)}`);
  }

  if (options.requirePlatformSuperAdmin && ctx.actor.role !== 'PLATFORM_SUPER_ADMIN') {
    redirect('/dashboard?error=forbidden');
  }

  if (options.requiredSection && ctx.actor.role !== 'PLATFORM_SUPER_ADMIN') {
    if (!ctx.organization) {
      redirect('/login?error=no-org');
    }
    try {
      assertSectionAccess(ctx.actor, ctx.organization, options.requiredSection, 'view');
    } catch (error) {
      if (error instanceof PermissionError) {
        redirect('/dashboard?error=forbidden');
      }
      throw error;
    }
  }

  return ctx;
}
