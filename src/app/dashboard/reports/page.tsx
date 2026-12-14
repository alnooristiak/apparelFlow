'use client';

import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { AppShell } from '../../../components/AppShell';
import { StatusBadge } from '../../../components/StatusBadge';
import type { QuotationPdfPayload } from '../../../components/QuotationPdfDocument';
import {
  DEMO_COSTING_SHEETS,
  DEMO_MASTER_MATERIALS,
  DEMO_ORGANIZATIONS,
} from '../../../lib/demoClientData';

type ReportTab =
  | 'FOB_COSTING_QUOTATION'
  | 'FABRIC_TRIM_CONSUMPTION'
  | 'VERSION_DIFF'
  | 'APPROVAL_MARGIN_AUDIT'
  | 'ORG_USAGE_MASTER_RATE';

const REPORT_TABS: Array<{ key: ReportTab; label: string }> = [
  { key: 'FOB_COSTING_QUOTATION', label: 'FOB Costing Quotation' },
  { key: 'FABRIC_TRIM_CONSUMPTION', label: 'Fabric & Trim Consumption' },
  { key: 'VERSION_DIFF', label: 'Version Diff (v1.0 vs v1.1)' },
  { key: 'APPROVAL_MARGIN_AUDIT', label: 'Approval & Margin Audit' },
  { key: 'ORG_USAGE_MASTER_RATE', label: 'Org Usage & Master Rate' },
];

const QUOTATION_DATA: QuotationPdfPayload = {
  organizationName: 'Apex Knitwear Ltd.',
  buyerName: 'NordThread Apparel AB',
  styleNumber: 'NT-SS27-104',
  styleName: 'Nordic Essential Heavyweight Crew Tee',
  season: 'SS27',
  orderQuantity: 12000,
  versionLabel: 'v1.1',
  approvalStatus: 'PENDING_APPROVAL',
  fabricCost: 1.454,
  trimsCost: 0.1345,
  cmCost: 0.8713,
  otherCost: 0.38,
  fobPerPieceUsd: 3.39,
  fobPerPieceBdt: 406.8,
  netMarginPct: 16.2,
  generatedAt: '2026-12-14',
  items: [
    { section: 'Fabric', name: '180 GSM Combed Single Jersey (Body)', unit: 'KG', consumption: '0.2280', costPerPc: '$1.2989' },
    { section: 'Fabric', name: '220 GSM 1x1 Cotton Lycra Rib (Neck)', unit: 'KG', consumption: '0.0240', costPerPc: '$0.1537' },
    { section: 'Trim', name: 'Spun Polyester Sewing Thread 40/2', unit: 'CONE', consumption: '0.0400', costPerPc: '$0.0551' },
    { section: 'Trim', name: 'Woven Satin Main + Care Label Set', unit: 'PCS', consumption: '1.0000', costPerPc: '$0.0464' },
    { section: 'Packaging', name: 'Recycled LDPE Individual Polybag', unit: 'PCS', consumption: '1.0000', costPerPc: '$0.0326' },
    { section: 'Other', name: 'Enzyme Silicone Bio-Wash', unit: 'PC', consumption: '1.0000', costPerPc: '$0.2000' },
    { section: 'Other', name: '2-Color Water-Based Chest Print', unit: 'PC', consumption: '1.0000', costPerPc: '$0.1800' },
  ],
};

const VERSION_DIFF_ROWS = [
  { metric: 'SMV (min)', v10: 8.5, v11: 7.9, unit: 'min' },
  { metric: 'Line Efficiency (%)', v10: 65.0, v11: 68.0, unit: '%' },
  { metric: 'Fabric Cost / pc', v10: 1.534, v11: 1.454, unit: 'USD' },
  { metric: 'Trims Cost / pc', v10: 0.1345, v11: 0.1345, unit: 'USD' },
  { metric: 'CM Cost / pc', v10: 0.9808, v11: 0.8713, unit: 'USD' },
  { metric: 'Other Cost / pc', v10: 0.4, v11: 0.38, unit: 'USD' },
  { metric: 'Quoted FOB / pc', v10: 3.51, v11: 3.39, unit: 'USD' },
  { metric: 'Net Margin (%)', v10: 13.04, v11: 16.2, unit: '%' },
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

export default function ReportsPage() {
  const [activeReport, setActiveReport] = useState<ReportTab>('FOB_COSTING_QUOTATION');
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const activeOrg = DEMO_ORGANIZATIONS[0];

  const csvConfig = useMemo(() => {
    switch (activeReport) {
      case 'FOB_COSTING_QUOTATION':
        return {
          filename: 'NT-SS27-104_fob_quotation.csv',
          headers: ['Section', 'Item', 'Unit', 'Consumption/pc', 'Cost/pc'],
          rows: QUOTATION_DATA.items.map((i) => [
            i.section,
            i.name,
            i.unit,
            i.consumption,
            i.costPerPc,
          ]),
        };
      case 'FABRIC_TRIM_CONSUMPTION':
        return {
          filename: 'NT-SS27-104_material_consumption.csv',
          headers: ['Section', 'Material', 'Unit', 'PerPc', 'OrderTotalQty(12000)'],
          rows: QUOTATION_DATA.items
            .filter((i) => i.section !== 'Other')
            .map((i) => [
              i.section,
              i.name,
              i.unit,
              i.consumption,
              (Number(i.consumption) * QUOTATION_DATA.orderQuantity).toFixed(2),
            ]),
        };
      case 'VERSION_DIFF':
        return {
          filename: 'NT-SS27-104_version_diff_v1_vs_v1_1.csv',
          headers: ['Metric', 'v1.0', 'v1.1', 'Delta', 'Unit'],
          rows: VERSION_DIFF_ROWS.map((r) => [
            r.metric,
            r.v10,
            r.v11,
            (r.v11 - r.v10).toFixed(4),
            r.unit,
          ]),
        };
      case 'APPROVAL_MARGIN_AUDIT':
        return {
          filename: 'apex_approval_margin_audit.csv',
          headers: ['Style', 'Buyer', 'Version', 'Status', 'FOB(USD)', 'NetMargin(%)'],
          rows: DEMO_COSTING_SHEETS.map((s) => [
            s.styleNumber,
            s.buyerName,
            s.currentVersionLabel,
            s.approvalStatus,
            s.fobPerPieceUsd.toFixed(2),
            s.netMarginPct.toFixed(2),
          ]),
        };
      case 'ORG_USAGE_MASTER_RATE':
        return {
          filename: 'apex_org_usage_master_rate.csv',
          headers: ['SKU', 'Material', 'Category', 'Unit', 'Rate(USD)', 'StockQty'],
          rows: DEMO_MASTER_MATERIALS.map((m) => [
            m.sku,
            m.name,
            m.category,
            m.unit,
            m.unitPrice.toFixed(4),
            m.stockQty,
          ]),
        };
    }
  }, [activeReport]);

  async function handleDownloadPdf() {
    try {
      setIsExportingPdf(true);
      const { generateQuotationPdfBlob } = await import(
        '../../../components/QuotationPdfDocument'
      );
      const blob = await generateQuotationPdfBlob(QUOTATION_DATA);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${QUOTATION_DATA.styleNumber}_${QUOTATION_DATA.versionLabel}_Quotation.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsExportingPdf(false);
    }
  }

  return (
    <AppShell
      title="Reports, Version Diff & PDF Quotations"
      subtitle="Structured analytical reports powered by /api/reports with CSV export and @react-pdf/renderer buyer quotation generation."
      activeRoleLabel="COSTING_ADMIN / APPROVAL_ADMIN"
      actions={
        <>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print View
          </button>
          <button
            type="button"
            onClick={() =>
              downloadCsvFile(csvConfig.filename, csvConfig.headers, csvConfig.rows)
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={isExportingPdf}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {isExportingPdf ? 'Generating PDF...' : 'Download Quotation PDF'}
          </button>
        </>
      }
    >
      {/* Report Switcher */}
      <div className="mb-6 flex overflow-x-auto gap-2 pb-1">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveReport(tab.key)}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold border transition ${
              activeReport === tab.key
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Report Content */}
      {activeReport === 'FOB_COSTING_QUOTATION' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                <FileText className="h-4 w-4" />
                Printable Buyer FOB Quotation
              </div>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                {QUOTATION_DATA.styleNumber} — {QUOTATION_DATA.styleName}
              </h2>
              <p className="text-xs text-slate-500">
                {QUOTATION_DATA.organizationName} • Buyer: {QUOTATION_DATA.buyerName} • Season:{' '}
                {QUOTATION_DATA.season}
              </p>
            </div>
            <div className="text-right">
              <StatusBadge label={QUOTATION_DATA.approvalStatus} />
              <p className="mt-1 text-2xl font-bold text-indigo-700 tabular-nums">
                ${QUOTATION_DATA.fobPerPieceUsd.toFixed(2)} / pc
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                ৳{QUOTATION_DATA.fobPerPieceBdt.toFixed(2)} • Order:{' '}
                {QUOTATION_DATA.orderQuantity.toLocaleString()} pcs
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Section</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5">Unit</th>
                  <th className="px-4 py-2.5 text-right">Cons / pc</th>
                  <th className="px-4 py-2.5 text-right">Cost / pc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {QUOTATION_DATA.items.map((item, idx) => (
                  <tr key={`${item.name}-${idx}`}>
                    <td className="px-4 py-2.5 font-semibold text-slate-700">{item.section}</td>
                    <td className="px-4 py-2.5 text-slate-900">{item.name}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{item.unit}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{item.consumption}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {item.costPerPc}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {activeReport === 'FABRIC_TRIM_CONSUMPTION' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            Order Material Requirements ({QUOTATION_DATA.orderQuantity.toLocaleString()} pcs)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Material</th>
                  <th className="px-4 py-2.5 text-right">Per Pc</th>
                  <th className="px-4 py-2.5 text-right">Total Order Qty</th>
                  <th className="px-4 py-2.5">Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {QUOTATION_DATA.items
                  .filter((i) => i.section !== 'Other')
                  .map((item, idx) => (
                    <tr key={`${item.name}-${idx}`}>
                      <td className="px-4 py-3 font-medium">{item.section}</td>
                      <td className="px-4 py-3">{item.name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{item.consumption}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-indigo-700">
                        {(Number(item.consumption) * QUOTATION_DATA.orderQuantity).toLocaleString(
                          undefined,
                          { maximumFractionDigits: 2 }
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{item.unit}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {activeReport === 'VERSION_DIFF' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            Version Diff — NT-SS27-104 (v1.0 Approved vs v1.1 Pending Approval)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Costing Metric</th>
                  <th className="px-4 py-2.5 text-right">v1.0</th>
                  <th className="px-4 py-2.5 text-right">v1.1</th>
                  <th className="px-4 py-2.5 text-right">Delta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {VERSION_DIFF_ROWS.map((row) => {
                  const delta = row.v11 - row.v10;
                  const favorable =
                    row.metric.includes('Margin') || row.metric.includes('Efficiency')
                      ? delta >= 0
                      : delta <= 0;
                  return (
                    <tr key={row.metric}>
                      <td className="px-4 py-3 font-medium text-slate-900">{row.metric}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {row.v10.toFixed(4)} {row.unit}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900">
                        {row.v11.toFixed(4)} {row.unit}
                      </td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums font-semibold ${
                          delta === 0
                            ? 'text-slate-400'
                            : favorable
                              ? 'text-emerald-700'
                              : 'text-rose-700'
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
        </div>
      ) : null}

      {activeReport === 'APPROVAL_MARGIN_AUDIT' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-slate-900">Approval &amp; Margin Audit</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Style</th>
                  <th className="px-4 py-2.5">Buyer</th>
                  <th className="px-4 py-2.5">Version</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">FOB / pc</th>
                  <th className="px-4 py-2.5 text-right">Net Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {DEMO_COSTING_SHEETS.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-semibold">{s.styleNumber}</td>
                    <td className="px-4 py-3 text-slate-600">{s.buyerName}</td>
                    <td className="px-4 py-3 font-mono text-xs">{s.currentVersionLabel}</td>
                    <td className="px-4 py-3">
                      <StatusBadge label={s.approvalStatus} />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      ${s.fobPerPieceUsd.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-700">
                      {s.netMarginPct.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {activeReport === 'ORG_USAGE_MASTER_RATE' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Subscription Plan</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{activeOrg.planTier}</p>
              <p className="text-xs text-slate-500">Status: {activeOrg.subscriptionStatus}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Active Seats</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {activeOrg.activeUsers} / {activeOrg.maxUsers}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500 uppercase">Costing Sheets Used</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {activeOrg.costingSheetsCount} / {activeOrg.maxCostingSheets}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 mb-4">Master Material Rate Card</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">SKU</th>
                    <th className="px-4 py-2.5">Material</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5 text-right">Unit Rate</th>
                    <th className="px-4 py-2.5 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {DEMO_MASTER_MATERIALS.map((mat) => (
                    <tr key={mat.id}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold">{mat.sku}</td>
                      <td className="px-4 py-3">{mat.name}</td>
                      <td className="px-4 py-3">
                        <StatusBadge label={mat.category} />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        ${mat.unitPrice.toFixed(4)} / {mat.unit}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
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
    </AppShell>
  );
}
