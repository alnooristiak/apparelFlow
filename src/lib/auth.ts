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
  if (!storedHash || typeof plainText !== 'string') {
    return false;
  }

  try {
    if (storedHash.startsWith('scrypt:')) {
      const parts = storedHash.split(':');
      if (parts.length !== 3) return false;
      const [, salt, expectedHex] = parts;
      if (!salt || !expectedHex) return false;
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
  } catch {
    return false;
  }

  return false;
}

export function isDemoModeEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEMO_SWITCHER === 'true';
}

export const ALL_SECTION_ADMIN_PERMISSIONS = {
  costing: { view: true, create: true, edit: true, delete: true },
  approvals: { view: true, create: true, edit: true, delete: true, approve: true },
  inventory: { view: true, create: true, edit: true, delete: true },
  techpacks: { view: true, create: true, edit: true, delete: true },
  buyers: { view: true, create: true, edit: true, delete: true },
  reports: { view: true, create: true, edit: true, delete: true },
  admin: { view: true, create: true, edit: true, delete: true },
};

export function getBootstrapSuperAdminConfig(): {
  email: string;
  password: string;
} {
  const email = (process.env.SUPER_ADMIN_EMAIL?.trim() || 'istiakmahmud3030@gmail.com').toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD?.trim() || 'istiakmahmud3030';
  return { email, password };
}

function timingSafeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Authenticates a user against Neon DB credentials, and idempotently syncs/re-hashes
 * the configured SUPER_ADMIN_EMAIL account when matching the configured bootstrap password.
 */
export async function authenticateUserCredentials(rawEmail: string, password: string) {
  const email = rawEmail.trim().toLowerCase();
  const { email: bootstrapEmail, password: bootstrapPassword } = getBootstrapSuperAdminConfig();

  if (email === bootstrapEmail && timingSafeStringMatch(password, bootstrapPassword)) {
    const existing = await prisma.user.findUnique({
      where: { email: bootstrapEmail },
      include: {
        organization: {
          select: { id: true, name: true, slug: true, isActive: true },
        },
      },
    });

    if (
      existing &&
      existing.role === 'PLATFORM_SUPER_ADMIN' &&
      existing.organizationId === null &&
      existing.isActive &&
      verifyPassword(bootstrapPassword, existing.passwordHash)
    ) {
      return existing;
    }

    const bootstrapped = await prisma.user.upsert({
      where: { email: bootstrapEmail },
      update: {
        role: 'PLATFORM_SUPER_ADMIN',
        organizationId: null,
        isActive: true,
        passwordHash: hashPassword(bootstrapPassword),
        sectionPermissionsJson: ALL_SECTION_ADMIN_PERMISSIONS,
      },
      create: {
        organizationId: null,
        email: bootstrapEmail,
        name: 'Platform Super Admin',
        passwordHash: hashPassword(bootstrapPassword),
        role: 'PLATFORM_SUPER_ADMIN',
        sectionPermissionsJson: ALL_SECTION_ADMIN_PERMISSIONS,
        isActive: true,
      },
      include: {
        organization: {
          select: { id: true, name: true, slug: true, isActive: true },
        },
      },
    });
    return bootstrapped;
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
    return null;
  }

  return user;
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
