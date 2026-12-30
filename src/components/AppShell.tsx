'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Calculator,
  Eye,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { ThemeToggle } from './ThemeToggle';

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
  VIEWER: 'Viewer (Read-Only)',
};

export function AppShell({
  title,
  subtitle,
  activeRoleLabel = 'ORG_ROOT_ADMIN',
  userName,
  orgLabel = 'Apex Knitwear Ltd.',
  inspectionNotice,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  activeRoleLabel?: string;
  userName?: string;
  orgLabel?: string;
  inspectionNotice?: string;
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
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col md:flex-row overflow-x-hidden">
      {/* Desktop & Tablet Sidebar (>= 768px) */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 z-20 print:hidden">
        <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white transition-transform duration-150 group-hover:scale-105">
              AF
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                ApparelFlow
              </span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Costing ERP
              </span>
            </div>
          </Link>
          <ThemeToggle compact />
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
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 dark:border-slate-800 p-4 text-xs space-y-2.5">
          <div>
            <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">{orgLabel}</p>
            {userName ? (
              <p className="text-slate-700 dark:text-slate-300 truncate">{userName}</p>
            ) : null}
            <p className="mt-0.5 text-slate-500 dark:text-slate-400 text-[11px] truncate">
              {friendlyRole}
            </p>
          </div>
          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOut}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            {signingOut ? 'Signing out...' : 'Sign Out'}
          </button>
        </div>
      </aside>

      {/* Mobile Top Header (< 768px) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 px-4 md:hidden print:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation drawer"
            className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-600 text-xs font-bold text-white">
              AF
            </div>
            <span className="text-sm font-bold text-slate-900 dark:text-white">ApparelFlow</span>
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOut}
            aria-label="Sign out"
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      {/* Mobile Slide-Over Drawer (< 768px) */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-white dark:bg-slate-900 shadow-xl h-full">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-600 text-xs font-bold text-white">
                  AF
                </div>
                <span className="text-sm font-bold text-slate-900 dark:text-white">ApparelFlow</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation drawer"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
              {visibleNavItems.map((item) => {
                const isActive =
                  item.href === '/dashboard'
                    ? pathname === '/dashboard'
                    : pathname.startsWith(item.href.split('/').slice(0, 3).join('/'));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="border-t border-slate-200 dark:border-slate-800 p-4 text-xs space-y-2">
              <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">{orgLabel}</p>
              {userName ? (
                <p className="text-slate-700 dark:text-slate-300 truncate">{userName}</p>
              ) : null}
              <p className="text-slate-500 dark:text-slate-400 text-[11px]">{friendlyRole}</p>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex-1 md:pl-64 min-w-0">
        {inspectionNotice ? (
          <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 sm:px-6 lg:px-8 print:hidden">
            <div className="mx-auto flex max-w-7xl items-center gap-2">
              <Eye className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <span className="uppercase tracking-wider">READ-ONLY INSPECTION MODE</span>
              <span className="font-normal text-amber-800 dark:text-amber-300">
                — {inspectionNotice}
              </span>
            </div>
          </div>
        ) : null}

        <div className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 px-4 py-4 sm:px-6 lg:px-8 print:border-0 print:bg-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl truncate print:text-slate-900">
                {title}
              </h1>
              {subtitle ? (
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 print:text-slate-600">
                  {subtitle}
                </p>
              ) : null}
            </div>
            {actions ? (
              <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>
            ) : null}
          </div>
        </div>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
