import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { DemoCostingPreview } from '../components/DemoCostingPreview';

const PRICING_TIERS = [
  {
    name: 'Starter',
    price: '$149',
    cadence: '/month',
    description: 'For boutique buying houses and single-unit garment exporters.',
    limits: ['Up to 10 team seats', '100 active costing sheets', 'Knit & Woven consumption engine'],
    highlighted: false,
  },
  {
    name: 'Growth',
    price: '$399',
    cadence: '/month',
    description: 'For multi-line factories requiring maker-checker approvals and rate cards.',
    limits: [
      'Up to 25 team seats',
      '500 active costing sheets',
      'Version Diff + PDF Buyer Quotations',
      '4 Category Admin RBAC roles',
    ],
    highlighted: true,
  },
  {
    name: 'Enterprise',
    price: '$899',
    cadence: '/month',
    description: 'Full multi-factory governance, audit trails, and Super Admin provisioning.',
    limits: [
      '100+ seats & 5,000 costing sheets',
      'Dedicated tenant isolation & AuditLog',
      'Custom commercial & FX workflows',
      'Priority onboarding & ERP exports',
    ],
    highlighted: false,
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 overflow-x-hidden">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
              AF
            </div>
            <div>
              <span className="text-base font-bold tracking-tight">ApparelFlow</span>
              <span className="hidden sm:inline-block ml-2 rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                RMG Costing SaaS
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/login"
              className="rounded-lg px-3 py-2 text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Sign Up
            </Link>
            <Link
              href="/super-admin"
              className="hidden sm:inline-flex rounded-lg px-3 py-2 text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              Super Admin
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Open Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-7xl px-4 pt-12 pb-10 sm:px-6 lg:px-8 lg:pt-16">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Precision Garment Costing & Maker-Checker Governance
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              From Fabric Consumption to Buyer FOB Quote—Without Margin Leaks.
            </h1>
            <p className="max-w-2xl text-base text-slate-600 sm:text-lg">
              ApparelFlow unifies Knit &amp; Woven consumption math, SMV/CM line efficiency,
              Master Material rate cards, immutable version approvals, and instant buyer PDF
              quotations in one multi-tenant workspace.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/dashboard/costing/NT-SS27-104"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
              >
                <Calculator className="h-4 w-4" />
                Launch Costing Workbench
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Organization Dashboard
              </Link>
              <Link
                href="/dashboard/reports"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Reports &amp; PDF Export
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Lock className="h-4 w-4 text-indigo-600" />
                Maker-Checker Version Locking
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Merchandisers cannot self-approve their own sheets. Approved versions lock
                automatically; revisions fork cleanly to v1.1+.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Users className="h-4 w-4 text-emerald-600" />
                Granular Category Admin RBAC
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Separate Costing, Approval, Inventory, and Techpack admins with section-level
                view/create/edit/approve matrices.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:col-span-2 lg:col-span-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-amber-600" />
                Super Admin Pre-Access Inspection
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Platform Super Admins inspect any org section before or after granting customer
                access, with full AuditLog tracking.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Live Calculator Preview */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <DemoCostingPreview />
      </section>

      {/* Pricing Tiers */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Multi-Tenant Plans Built for Garment Exporters
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Provision organizations, toggle allowed sections, and enforce seat &amp; sheet quotas
            from the Super Admin console.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {PRICING_TIERS.map((tier) => (
            <div
              key={tier.name}
              className={`rounded-2xl border p-6 flex flex-col justify-between ${
                tier.highlighted
                  ? 'border-indigo-600 bg-white shadow-md ring-1 ring-indigo-600'
                  : 'border-slate-200 bg-white shadow-xs'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900">{tier.name}</h3>
                  {tier.highlighted ? (
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                      Recommended
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-xs text-slate-600">{tier.description}</p>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
                    {tier.price}
                  </span>
                  <span className="text-xs text-slate-500">{tier.cadence}</span>
                </div>
                <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                  {tier.limits.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                href="/super-admin"
                className={`mt-6 inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                  tier.highlighted
                    ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                    : 'border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                Provision in Super Admin
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
