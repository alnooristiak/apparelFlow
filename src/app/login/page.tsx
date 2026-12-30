import React, { Suspense } from 'react';
import { isDemoModeEnabled } from '../../lib/auth';
import { sanitizeNextRedirectPath } from '../../lib/redirectSafety';
import { LoginFormClient } from '../../components/LoginFormClient';

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const isDemoMode = isDemoModeEnabled();
  const sp = await searchParams;
  const initialNext = sp.next ? sanitizeNextRedirectPath(sp.next, '/dashboard') : null;

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
          Loading sign-in...
        </div>
      }
    >
      <LoginFormClient isDemoMode={isDemoMode} initialNext={initialNext} />
    </Suspense>
  );
}
