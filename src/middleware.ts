import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { sanitizeNextRedirectPath } from './lib/redirectSafety';
import { SESSION_COOKIE_NAME, verifySessionToken } from './lib/sessionToken';

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === '/login') {
    const rawNext = request.nextUrl.searchParams.get('next');
    if (rawNext !== null) {
      const safeNext = sanitizeNextRedirectPath(rawNext, '/dashboard');
      if (safeNext !== rawNext) {
        const cleanUrl = new URL('/login', request.url);
        cleanUrl.searchParams.set('next', safeNext);
        return NextResponse.redirect(cleanUrl);
      }
    }
    return NextResponse.next();
  }

  const isSuperAdminRoute = pathname === '/super-admin' || pathname.startsWith('/super-admin/');
  const isDashboardRoute = pathname === '/dashboard' || pathname.startsWith('/dashboard/');

  if (!isSuperAdminRoute && !isDashboardRoute) {
    return NextResponse.next();
  }

  const rawCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(rawCookie);

  if (!session) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', sanitizeNextRedirectPath(`${pathname}${search}`, '/dashboard'));
    return NextResponse.redirect(loginUrl);
  }

  if (isSuperAdminRoute && session.role !== 'PLATFORM_SUPER_ADMIN') {
    const deniedUrl = new URL('/dashboard', request.url);
    deniedUrl.searchParams.set('error', 'forbidden');
    return NextResponse.redirect(deniedUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/login', '/dashboard/:path*', '/super-admin/:path*'],
};
