'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Calculator,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  superAdminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
  {
    href: '/dashboard/costing/NT-SS27-104',
    label: 'Costing Workbench',
    icon: <Calculator className="h-4 w-4" />,
  },
  { href: '/dashboard/team-access', label: 'Team & RBAC', icon: <Users className="h-4 w-4" /> },
  { href: '/dashboard/reports', label: 'Reports & PDF', icon: <FileBarChart2 className="h-4 w-4" /> },
  {
    href: '/super-admin',
    label: 'Super Admin',
    icon: <ShieldCheck className="h-4 w-4" />,
    superAdminOnly: true,
  },
];

const ROLE_LABELS: Record<string, string> = {
  PLATFORM_SUPER_ADMIN: 'Platform Super Admin',
  ORG_ROOT_ADMIN: 'Org Root Admin',
  COSTING_ADMIN: 'Costing Admin',
  APPROVAL_ADMIN: 'Approval Admin',
  INVENTORY_ADMIN: 'Inventory Admin',
  TECHPACK_ADMIN: 'Techpack Admin',
  MERCHANDISER: 'Merchandiser',
};

export function AppShell({
  title,
  subtitle,
  activeRoleLabel = 'ORG_ROOT_ADMIN',
  userName,
  orgLabel = 'Apex Knitwear Ltd.',
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  activeRoleLabel?: string;
  userName?: string;
  orgLabel?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const isSuperAdmin = activeRoleLabel.includes('PLATFORM_SUPER_ADMIN');
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.superAdminOnly || isSuperAdmin);
  const friendlyRole = ROLE_LABELS[activeRoleLabel] ?? activeRoleLabel;

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/login');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
              AF
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight text-slate-900">ApparelFlow</span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Costing ERP
              </span>
            </div>
          </Link>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {visibleNavItems.map((item) => {
            const isActive =
              item.href === '/dashboard'
                ? pathname === '/dashboard'
                : pathname.startsWith(item.href.split('/').slice(0, 3).join('/'));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 text-xs space-y-2.5">
          <div>
            <p className="font-semibold text-slate-800 truncate">{orgLabel}</p>
            {userName ? <p className="text-slate-700 truncate">{userName}</p> : null}
            <p className="mt-0.5 text-slate-500 text-[11px] truncate">{friendlyRole}</p>
          </div>
          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOut}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            {signingOut ? 'Signing out...' : 'Sign Out'}
          </button>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-600 text-xs font-bold text-white">
            AF
          </div>
          <span className="text-sm font-bold text-slate-900">ApparelFlow</span>
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {mobileOpen ? (
        <div className="border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <nav className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {visibleNavItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 min-w-0">
        <div className="border-b border-slate-200 bg-white px-4 py-4 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl truncate">
                {title}
              </h1>
              {subtitle ? <p className="mt-1 text-sm text-slate-500">{subtitle}</p> : null}
            </div>
            {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
          </div>
        </div>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
