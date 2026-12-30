'use client';

import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { AppShell } from './AppShell';
import { StatusBadge } from './StatusBadge';
import type { QuotationPdfPayload } from './QuotationPdfDocument';
import { calculateOrderTotalUsd, formatBdt, formatUsd } from '../lib/costingEngine';
import type { UserRole } from '../lib/permissions';

type ReportTab =
  | 'FOB_COSTING_QUOTATION'
  | 'FABRIC_TRIM_CONSUMPTION'
  | 'VERSION_DIFF'
  | 'APPROVAL_MARGIN_AUDIT'
  | 'ORG_USAGE_MASTER_RATE';

export interface VersionDiffMetricRow {
  metric: string;
  v10: number;
  v11: number;
  unit: string;
  higherIsBetter: boolean;
}

export interface ReportAuditRow {
  id: string;
  styleNumber: string;
  buyerName: string;
  versionLabel: string;
  approvalStatus: string;
  fobPerPieceUsd: number;
  netMarginPct: number;
  rejectionReason: string | null;
}

export interface ReportMaterialRateRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  unitPrice: number;
  stockQty: number;
}

const REPORT_TABS: Array<{ key: ReportTab; label: string }> = [
  { key: 'FOB_COSTING_QUOTATION', label: 'FOB Costing Quotation' },
  { key: 'FABRIC_TRIM_CONSUMPTION', label: 'Fabric & Trim Consumption' },
  { key: 'VERSION_DIFF', label: 'Version Diff (v1.0 vs v1.1)' },
  { key: 'APPROVAL_MARGIN_AUDIT', label: 'Approval & Margin Audit' },
  { key: 'ORG_USAGE_MASTER_RATE', label: 'Org Usage & Master Rate' },
];

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (cell: string | number) => {
    const str = String(cell);
    return str.includes(',') || str.includes('"') ? `"${str.replaceAll('"', '""')}"` : str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join(
    '\n'
  );
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ReportsClient({
  userName,
  userRole,
  organizationName,
  quotationData,
  versionDiffRows,
  auditRows,
  orgUsage,
  materialRates,
}: {
  userName: string;
  userRole: UserRole;
  organizationName: string;
  quotationData: QuotationPdfPayload;
  versionDiffRows: VersionDiffMetricRow[];
  auditRows: ReportAuditRow[];
  orgUsage: {
    planTier: string;
    subscriptionStatus: string;
    activeUsers: number;
    maxUsers: number;
    costingSheetsCount: number;
    maxCostingSheets: number;
  };
  materialRates: ReportMaterialRateRow[];
}) {
  const [activeReport, setActiveReport] = useState<ReportTab>('FOB_COSTING_QUOTATION');
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const orderTotalUsd = calculateOrderTotalUsd(
    quotationData.fobPerPieceUsd,
    quotationData.orderQuantity
  );

  const csvConfig = useMemo(() => {
    switch (activeReport) {
      case 'FOB_COSTING_QUOTATION':
        return {
          filename: `${quotationData.styleNumber}_fob_quotation.csv`,
          headers: ['Section', 'Item', 'Unit', 'Consumption/pc', 'Cost/pc'],
          rows: quotationData.items.map((i) => [
            i.section,
            i.name,
            i.unit,
            i.consumption,
            i.costPerPc,
          ]),
        };
      case 'FABRIC_TRIM_CONSUMPTION':
        return {
          filename: `${quotationData.styleNumber}_material_consumption.csv`,
          headers: ['Section', 'Material', 'Unit', 'PerPc', `OrderTotalQty(${quotationData.orderQuantity})`],
          rows: quotationData.items
            .filter((i) => i.section !== 'Other')
            .map((i) => [
              i.section,
              i.name,
              i.unit,
              i.consumption,
              (Number(i.consumption) * quotationData.orderQuantity).toFixed(2),
            ]),
        };
      case 'VERSION_DIFF':
        return {
          filename: `${quotationData.styleNumber}_version_diff_v1_vs_v1_1.csv`,
          headers: ['Metric', 'v1.0', 'v1.1', 'Delta', 'Unit'],
          rows: versionDiffRows.map((r) => [
            r.metric,
            r.v10,
            r.v11,
            (r.v11 - r.v10).toFixed(4),
            r.unit,
          ]),
        };
      case 'APPROVAL_MARGIN_AUDIT':
        return {
          filename: 'approval_margin_audit.csv',
          headers: ['Style', 'Buyer', 'Version', 'Status', 'FOB(USD)', 'NetMargin(%)', 'RejectionNote'],
          rows: auditRows.map((s) => [
            s.styleNumber,
            s.buyerName,
            s.versionLabel,
            s.approvalStatus,
            s.fobPerPieceUsd.toFixed(2),
            s.netMarginPct.toFixed(2),
            s.rejectionReason ?? '',
          ]),
        };
      case 'ORG_USAGE_MASTER_RATE':
        return {
          filename: 'org_usage_master_rate.csv',
          headers: ['SKU', 'Material', 'Category', 'Unit', 'Rate(USD)', 'StockQty'],
          rows: materialRates.map((m) => [
            m.sku,
            m.name,
            m.category,
            m.unit,
            m.unitPrice.toFixed(4),
            m.stockQty,
          ]),
        };
    }
  }, [activeReport, quotationData, versionDiffRows, auditRows, materialRates]);

  async function handleDownloadPdf() {
    try {
      setIsExportingPdf(true);
      const { generateQuotationPdfBlob } = await import('./QuotationPdfDocument');
      const blob = await generateQuotationPdfBlob(quotationData);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${quotationData.styleNumber}_${quotationData.versionLabel}_Quotation.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsExportingPdf(false);
    }
  }

  return (
    <AppShell
      title="Reports, Version Diff & PDF Quotations"
      subtitle="Unified costing reports, CSV exports, and buyer PDF quotations synchronized with live database records."
      activeRoleLabel={userRole}
      userName={userName}
      orgLabel={organizationName}
      actions={
        <>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print View
          </button>
          <button
            type="button"
            onClick={() =>
              downloadCsvFile(csvConfig.filename, csvConfig.headers, csvConfig.rows)
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={isExportingPdf}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 shadow-xs cursor-pointer disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {isExportingPdf ? 'Generating PDF...' : 'Download Quotation PDF'}
          </button>
        </>
      }
    >
      <div className="mb-6 flex overflow-x-auto gap-2 pb-1 print:hidden">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveReport(tab.key)}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold border cursor-pointer ${
              activeReport === tab.key
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeReport === 'FOB_COSTING_QUOTATION' ? (
        <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6 shadow-xs space-y-6 pb-20 md:pb-6 print-surface print:border-slate-300">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                <FileText className="h-4 w-4" />
                Printable Buyer FOB Quotation ({quotationData.versionLabel})
              </div>
              <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white print:text-slate-900">
                {quotationData.styleNumber} — {quotationData.styleName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {quotationData.organizationName} • Buyer: {quotationData.buyerName} • Season:{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {quotationData.season}
                </span>
              </p>
            </div>
            <div className="text-right space-y-1">
              <StatusBadge label={quotationData.approvalStatus} />
              <p className="text-2xl font-bold text-indigo-700 dark:text-indigo-400 tabular-nums">
                {formatUsd(quotationData.fobPerPieceUsd)} / pc
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatBdt(quotationData.fobPerPieceBdt)} / pc
              </p>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                Order Total ({quotationData.orderQuantity.toLocaleString()} pcs):{' '}
                {formatUsd(orderTotalUsd)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-4 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Fabric / pc</span>
              <span className="font-bold tabular-nums">{formatUsd(quotationData.fabricCost, 4)}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Trims / pc</span>
              <span className="font-bold tabular-nums">{formatUsd(quotationData.trimsCost, 4)}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">CM / pc</span>
              <span className="font-bold tabular-nums">{formatUsd(quotationData.cmCost, 4)}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Other / pc</span>
              <span className="font-bold tabular-nums">{formatUsd(quotationData.otherCost, 4)}</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 block">Net Margin</span>
              <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {quotationData.netMarginPct.toFixed(2)}%
              </span>
            </div>
          </div>

          <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-4 py-2.5">
                    Section
                  </th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5">Unit</th>
                  <th className="px-4 py-2.5 text-right">Cons / pc</th>
                  <th className="px-4 py-2.5 text-right">Cost / pc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {quotationData.items.map((item, idx) => (
                  <tr
                    key={`${item.name}-${idx}`}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {item.section}
                    </td>
                    <td className="px-4 py-2.5 text-slate-900 dark:text-slate-100">{item.name}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                      {item.unit}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{item.consumption}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {item.costPerPc}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-2.5 sm:hidden">
            {quotationData.items.map((item, idx) => (
              <div
                key={`mob-${item.name}-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                    {item.section}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                    {item.costPerPc}
                  </span>
                </div>
                <p className="font-medium text-slate-800 dark:text-slate-200">{item.name}</p>
                <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                  Cons/pc: {item.consumption} {item.unit}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {activeReport === 'FABRIC_TRIM_CONSUMPTION' ? (
        <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6 shadow-xs space-y-4 pb-20 md:pb-6">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Order Material Requirements ({quotationData.orderQuantity.toLocaleString()} pcs)
          </h2>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-4 py-2.5">
                    Category
                  </th>
                  <th className="px-4 py-2.5">Material</th>
                  <th className="px-4 py-2.5 text-right">Per Pc</th>
                  <th className="px-4 py-2.5 text-right">Total Order Qty</th>
                  <th className="px-4 py-2.5">Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {quotationData.items
                  .filter((i) => i.section !== 'Other')
                  .map((item, idx) => (
                    <tr
                      key={`${item.name}-${idx}`}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-4 py-3 font-medium">
                        {item.section}
                      </td>
                      <td className="px-4 py-3">{item.name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{item.consumption}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-indigo-700 dark:text-indigo-400">
                        {(Number(item.consumption) * quotationData.orderQuantity).toLocaleString(
                          undefined,
                          { maximumFractionDigits: 2 }
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {item.unit}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {activeReport === 'VERSION_DIFF' ? (
        <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6 shadow-xs space-y-4 pb-20 md:pb-6">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Version Diff — {quotationData.styleNumber} (v1.0 Approved vs v1.1)
          </h2>
          {versionDiffRows.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              At least two versions are needed for comparison.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-4 py-2.5">
                      Costing Metric
                    </th>
                    <th className="px-4 py-2.5 text-right">v1.0</th>
                    <th className="px-4 py-2.5 text-right">v1.1</th>
                    <th className="px-4 py-2.5 text-right">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {versionDiffRows.map((row) => {
                    const delta = row.v11 - row.v10;
                    const favorable = row.higherIsBetter ? delta >= 0 : delta <= 0;
                    return (
                      <tr
                        key={row.metric}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-4 py-3 font-medium text-slate-900 dark:text-white">
                          {row.metric}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                          {row.v10.toFixed(4)} {row.unit}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900 dark:text-white">
                          {row.v11.toFixed(4)} {row.unit}
                        </td>
                        <td
                          className={`px-4 py-3 text-right tabular-nums font-semibold ${
                            delta === 0
                              ? 'text-slate-400'
                              : favorable
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {delta > 0 ? '+' : ''}
                          {delta.toFixed(4)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {activeReport === 'APPROVAL_MARGIN_AUDIT' ? (
        <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6 shadow-xs space-y-4 pb-20 md:pb-6">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Approval &amp; Margin Audit
          </h2>
          <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-4 py-2.5">
                    Style
                  </th>
                  <th className="px-4 py-2.5">Buyer</th>
                  <th className="px-4 py-2.5">Version</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">FOB / pc</th>
                  <th className="px-4 py-2.5 text-right">Net Margin</th>
                  <th className="px-4 py-2.5">Review Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {auditRows.map((s) => (
                  <tr
                    key={s.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-4 py-3 font-semibold whitespace-nowrap">
                      {s.styleNumber}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{s.buyerName}</td>
                    <td className="px-4 py-3 font-mono text-xs">{s.versionLabel}</td>
                    <td className="px-4 py-3">
                      <StatusBadge label={s.approvalStatus} />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      {formatUsd(s.fobPerPieceUsd)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {s.netMarginPct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate">
                      {s.rejectionReason ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-2.5 sm:hidden">
            {auditRows.map((s) => (
              <div
                key={`mob-${s.id}`}
                className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-3.5 text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {s.styleNumber} ({s.versionLabel})
                  </span>
                  <StatusBadge label={s.approvalStatus} />
                </div>
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>{s.buyerName}</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {formatUsd(s.fobPerPieceUsd)} • {s.netMarginPct.toFixed(2)}%
                  </span>
                </div>
                {s.rejectionReason ? (
                  <p className="rounded bg-rose-50 px-2.5 py-1.5 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800">
                    {s.rejectionReason}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {activeReport === 'ORG_USAGE_MASTER_RATE' ? (
        <div className="space-y-6 pb-20 md:pb-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4 transition-all hover:border-indigo-300 dark:hover:border-indigo-700">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">
                Subscription Plan
              </p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                {orgUsage.planTier}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Status: {orgUsage.subscriptionStatus}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4 transition-all hover:border-indigo-300 dark:hover:border-indigo-700">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">
                Active Seats
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                {orgUsage.activeUsers} / {orgUsage.maxUsers}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-4 transition-all hover:border-indigo-300 dark:hover:border-indigo-700">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase">
                Costing Sheets Used
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                {orgUsage.costingSheetsCount} / {orgUsage.maxCostingSheets}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
              Master Material Rate Card
            </h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-4 py-2.5">
                      SKU
                    </th>
                    <th className="px-4 py-2.5">Material</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5 text-right">Unit Rate</th>
                    <th className="px-4 py-2.5 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {materialRates.map((mat) => (
                    <tr
                      key={mat.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-4 py-3 font-mono text-xs font-semibold">
                        {mat.sku}
                      </td>
                      <td className="px-4 py-3">{mat.name}</td>
                      <td className="px-4 py-3">
                        <StatusBadge label={mat.category} />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        {formatUsd(mat.unitPrice, 4)} / {mat.unit}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {mat.stockQty.toLocaleString()} {mat.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* Mobile Bottom Sticky Export Bar */}
      <div className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 dark:border-slate-800 dark:bg-slate-900/95 backdrop-blur px-4 py-2.5 flex items-center gap-2 print:hidden">
        <button
          type="button"
          onClick={() =>
            downloadCsvFile(csvConfig.filename, csvConfig.headers, csvConfig.rows)
          }
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Export CSV
        </button>
        <button
          type="button"
          disabled={isExportingPdf}
          onClick={handleDownloadPdf}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" />
          {isExportingPdf ? 'Generating...' : 'Download PDF'}
        </button>
      </div>
    </AppShell>
  );
}
