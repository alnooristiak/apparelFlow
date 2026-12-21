import { NextResponse } from 'next/server';
import { sessionCookieOptions } from '../../../../lib/auth';
import { SESSION_COOKIE_NAME } from '../../../../lib/sessionToken';

export async function POST(): Promise<NextResponse> {
  const response = NextResponse.json({ signedOut: true });
  response.cookies.set(SESSION_COOKIE_NAME, '', sessionCookieOptions(0));
  return response;
}
