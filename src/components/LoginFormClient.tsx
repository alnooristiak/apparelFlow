'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, Lock, LogIn } from 'lucide-react';

const DEMO_ACCOUNTS = [
  { label: 'Org Root Admin', email: 'root.admin@apexknitwear.example', pass: 'OrgRoot#2026' },
  { label: 'Costing Admin', email: 'costing.admin@apexknitwear.example', pass: 'Costing#2026' },
  { label: 'Approval Admin', email: 'approval.admin@apexknitwear.example', pass: 'Approval#2026' },
  { label: 'Merchandiser', email: 'merchandiser@apexknitwear.example', pass: 'Merch#2026' },
  { label: 'Platform Super Admin', email: 'superadmin@apparealflow.io', pass: 'SuperAdmin#2026' },
];

export function LoginFormClient({ isDemoMode }: { isDemoMode: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get('next');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: { role: string };
      };
      if (!res.ok) {
        setError(data.error ?? 'Sign in failed.');
        return;
      }

      const fallbackDest =
        data.user?.role === 'PLATFORM_SUPER_ADMIN' ? '/super-admin' : '/dashboard';
      const destination =
        nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')
          ? nextParam
          : fallbackDest;
      router.push(destination);
      router.refresh();
    } catch {
      setError('Unable to connect to authentication service.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <Link href="/" className="flex items-center justify-center gap-2.5 mb-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">
            AF
          </div>
          <span className="text-xl font-bold tracking-tight text-slate-900">ApparelFlow</span>
        </Link>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="text-center">
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Sign in to Workspace</h1>
            <p className="mt-1 text-xs text-slate-500">
              Session-authenticated access for Costing, Approvals, and Governance
            </p>
          </div>

          {error ? (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block text-xs">
              <span className="font-semibold text-slate-700">Work Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-slate-700">Password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <p className="text-center text-xs text-slate-600">
            New organization?{' '}
            <Link href="/signup" className="font-semibold text-indigo-600 hover:text-indigo-700">
              Create workspace account
            </Link>
          </p>

          {isDemoMode ? (
            <div className="border-t border-slate-200 pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Demo Quick-Fill (Development Mode)
              </p>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword(acc.pass);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
