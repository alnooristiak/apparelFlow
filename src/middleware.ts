import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionToken } from './lib/sessionToken';

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isSuperAdminRoute = pathname === '/super-admin' || pathname.startsWith('/super-admin/');
  const isDashboardRoute = pathname === '/dashboard' || pathname.startsWith('/dashboard/');

  if (!isSuperAdminRoute && !isDashboardRoute) {
    return NextResponse.next();
  }

  const rawCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(rawCookie);

  if (!session) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('next', `${pathname}${search}`);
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
  matcher: ['/dashboard/:path*', '/super-admin/:path*'],
};
