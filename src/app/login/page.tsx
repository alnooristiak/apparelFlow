import React, { Suspense } from 'react';
import { isDemoModeEnabled } from '../../lib/auth';
import { LoginFormClient } from '../../components/LoginFormClient';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const isDemoMode = isDemoModeEnabled();

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
          Loading sign-in...
        </div>
      }
    >
      <LoginFormClient isDemoMode={isDemoMode} />
    </Suspense>
  );
}
