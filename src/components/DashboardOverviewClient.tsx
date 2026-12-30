'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileBarChart2,
  Layers,
  Plus,
  TrendingUp,
  Users,
} from 'lucide-react';
import { AppShell } from './AppShell';
import { MetricCard } from './MetricCard';
import { StatusBadge } from './StatusBadge';
import { calculateOrderTotalUsd, formatBdt, formatUsd } from '../lib/costingEngine';
import type { ApprovalStatus, UserRole } from '../lib/permissions';

export interface DashboardSheetRow {
  id: string;
  styleNumber: string;
  styleName: string;
  buyerName: string;
  buyerCode: string;
  season: string;
  garmentType: string;
  orderQuantity: number;
  currentVersionId: string | null;
  currentVersionLabel: string;
  approvalStatus: ApprovalStatus;
  fobPerPieceUsd: number;
  exchangeRate: number;
  netMarginPct: number;
  rejectionReason: string | null;
  updatedAt: string;
}

export function DashboardOverviewClient({
  userName,
  userRole,
  organizationName,
  initialSheets,
  forbiddenBanner,
}: {
  userName: string;
  userRole: UserRole;
  organizationName: string;
  initialSheets: DashboardSheetRow[];
  forbiddenBanner?: boolean;
}) {
  const [sheets, setSheets] = useState<DashboardSheetRow[]>(initialSheets);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    forbiddenBanner
      ? {
          tone: 'error',
          text: 'Access denied: your current role does not have permission for that section.',
        }
      : null
  );

  const kpis = useMemo(() => {
    const pending = sheets.filter((s) => s.approvalStatus === 'PENDING_APPROVAL').length;
    const approved = sheets.filter((s) => s.approvalStatus === 'APPROVED').length;
    const avgFob =
      sheets.length > 0
        ? sheets.reduce((sum, s) => sum + s.fobPerPieceUsd, 0) / sheets.length
        : 0;
    const avgMargin =
      sheets.length > 0
        ? sheets.reduce((sum, s) => sum + s.netMarginPct, 0) / sheets.length
        : 0;
    return { pending, approved, avgFob, avgMargin };
  }, [sheets]);

  const filteredSheets = useMemo(() => {
    if (statusFilter === 'ALL') return sheets;
    return sheets.filter((s) => s.approvalStatus === statusFilter);
  }, [sheets, statusFilter]);

  async function handleQuickApprove(sheet: DashboardSheetRow) {
    setBusyId(sheet.id);
    setToast(null);
    try {
      const res = await fetch(`/api/costings/${sheet.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          versionId: sheet.currentVersionId ?? undefined,
          decision: 'APPROVE',
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setToast({ tone: 'error', text: data.error ?? 'Approval rejected by server.' });
        return;
      }

      setSheets((prev) =>
        prev.map((s) =>
          s.id === sheet.id
            ? {
                ...s,
                approvalStatus: 'APPROVED',
                rejectionReason: null,
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : s
        )
      );
      setToast({
        tone: 'success',
        text: `Approved and locked ${sheet.styleNumber} (${sheet.currentVersionLabel}).`,
      });
    } catch {
      setToast({ tone: 'error', text: 'Network error while approving version.' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell
      title="Organization Dashboard"
      subtitle={`${organizationName} — Costing pipeline, pending maker-checker approvals, and buyer margin health.`}
      activeRoleLabel={userRole}
      userName={userName}
      orgLabel={organizationName}
      actions={
        <>
          <Link
            href="/dashboard/team-access"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Users className="h-3.5 w-3.5" />
            Team RBAC
          </Link>
          <Link
            href="/dashboard/reports"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FileBarChart2 className="h-3.5 w-3.5" />
            Reports &amp; PDF
          </Link>
          <Link
            href={`/dashboard/costing/${sheets[0]?.styleNumber ?? 'NT-SS27-104'}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shadow-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Open Workbench
          </Link>
        </>
      }
    >
      {toast ? (
        <div
          className={`mb-5 flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${
            toast.tone === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.tone === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Active Style Sheets"
          value={String(sheets.length)}
          subValue={`${kpis.approved} approved & locked`}
          icon={<Layers className="h-4 w-4" />}
        />
        <MetricCard
          label="Pending Approvals"
          value={String(kpis.pending)}
          subValue="Awaiting Approval Admin review"
          accentClass="text-amber-700 dark:text-amber-400"
          icon={<Clock className="h-4 w-4" />}
        />
        <MetricCard
          label="Average FOB / pc"
          value={formatUsd(kpis.avgFob)}
          subValue={`${formatBdt(kpis.avgFob * 120, 0)} at 120 BDT/USD`}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <MetricCard
          label="Portfolio Net Margin"
          value={`${kpis.avgMargin.toFixed(2)}%`}
          subValue="Weighted style margin"
          accentClass="text-emerald-700 dark:text-emerald-400"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </section>

      <section className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Costing Sheets</h2>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {['ALL', 'PENDING_APPROVAL', 'APPROVED', 'DRAFT', 'REVISION_REQUESTED'].map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-lg px-2.5 py-1 font-medium cursor-pointer ${
                      statusFilter === st
                        ? 'bg-slate-900 text-white dark:bg-indigo-600'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {st.replaceAll('_', ' ')}
                  </button>
                )
              )}
            </div>
          </div>

          {filteredSheets.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No costing sheets match the selected status filter.
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-5 py-3">
                        Style
                      </th>
                      <th className="px-4 py-3">Buyer</th>
                      <th className="px-4 py-3 text-right">Order Qty</th>
                      <th className="px-4 py-3 text-right">Order Value</th>
                      <th className="px-4 py-3 text-right">FOB / pc</th>
                      <th className="px-4 py-3 text-right">Net Margin</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredSheets.map((sheet) => {
                      const orderTotal = calculateOrderTotalUsd(
                        sheet.fobPerPieceUsd,
                        sheet.orderQuantity
                      );
                      return (
                        <tr
                          key={sheet.id}
                          className="hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-5 py-3.5">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {sheet.styleNumber}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[190px]">
                              {sheet.styleName}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-700 dark:text-slate-300">
                            <p className="font-medium">{sheet.buyerName}</p>
                            <p className="text-slate-500 dark:text-slate-400 font-medium">
                              {sheet.season} • {sheet.currentVersionLabel}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-right font-medium tabular-nums text-slate-800 dark:text-slate-200">
                            {sheet.orderQuantity.toLocaleString()}
                          </td>
                          <td className="px-4 py-3.5 text-right font-medium tabular-nums text-slate-700 dark:text-slate-300">
                            {formatUsd(orderTotal, 0)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                            {formatUsd(sheet.fobPerPieceUsd)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {sheet.netMarginPct.toFixed(2)}%
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusBadge label={sheet.approvalStatus} />
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <Link
                              href={`/dashboard/costing/${sheet.styleNumber}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              Open
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 md:hidden">
                {filteredSheets.map((sheet) => {
                  const orderTotal = calculateOrderTotalUsd(
                    sheet.fobPerPieceUsd,
                    sheet.orderQuantity
                  );
                  return (
                    <div
                      key={sheet.id}
                      className="p-4 space-y-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">
                            {sheet.styleNumber} ({sheet.season})
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            {sheet.styleName}
                          </p>
                        </div>
                        <StatusBadge label={sheet.approvalStatus} />
                      </div>
                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 p-2.5 text-xs">
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">
                            Order Total
                          </span>
                          <span className="font-semibold tabular-nums">
                            {formatUsd(orderTotal, 0)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">FOB/pc</span>
                          <span className="font-semibold tabular-nums">
                            {formatUsd(sheet.fobPerPieceUsd)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Margin</span>
                          <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {sheet.netMarginPct.toFixed(2)}%
                          </span>
                        </div>
                      </div>
                      <Link
                        href={`/dashboard/costing/${sheet.styleNumber}`}
                        className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        Open Costing Workbench
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="xl:col-span-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Pending Approval Queue
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Maker-checker enforced on the server: creators cannot self-approve, and approved
              versions lock automatically.
            </p>
            <div className="mt-4 space-y-3">
              {sheets.filter((s) => s.approvalStatus === 'PENDING_APPROVAL').length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  All submitted versions have been reviewed.
                </p>
              ) : (
                sheets
                  .filter((s) => s.approvalStatus === 'PENDING_APPROVAL')
                  .map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-amber-200 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/30 p-3.5 space-y-2 transition-all duration-150 hover:border-amber-300 dark:hover:border-amber-700"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {item.styleNumber} ({item.currentVersionLabel})
                        </span>
                        <span className="text-sm font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">
                          {formatUsd(item.fobPerPieceUsd)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{item.styleName}</p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleQuickApprove(item)}
                          className="flex-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                        >
                          {busyId === item.id ? 'Approving...' : 'Approve & Lock'}
                        </button>
                        <Link
                          href={`/dashboard/costing/${item.styleNumber}`}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          Review
                        </Link>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      </section>
    </AppShell>
  );
}
