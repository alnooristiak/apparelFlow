import React from 'react';
import { notFound } from 'next/navigation';
import { ApprovalStatus } from '@prisma/client';
import { Calendar, CheckCircle2, Package, ShieldCheck, Truck } from 'lucide-react';
import { prisma } from '../../../lib/prisma';
import { calculateOrderTotalUsd, formatUsd } from '../../../lib/costingEngine';
import { ThemeToggle } from '../../../components/ThemeToggle';

export const dynamic = 'force-dynamic';

/**
 * Expiring, read-only public buyer quotation view.
 * Explicitly omits internal CM, SMV, efficiency, profit margin, commercial %, and wastage %.
 */
export default async function PublicBuyerQuotePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const link = await prisma.buyerQuoteLink.findUnique({
    where: { token },
    include: {
      organization: { select: { name: true } },
      costingSheet: {
        select: {
          styleNumber: true,
          styleName: true,
          season: true,
          garmentType: true,
          orderQuantity: true,
          currency: true,
          buyer: {
            select: {
              name: true,
              code: true,
              country: true,
              paymentTerms: true,
            },
          },
          sizeRatios: {
            orderBy: { sortOrder: 'asc' },
            select: { sizeCode: true, ratio: true, quantity: true },
          },
        },
      },
      costingVersion: {
        select: {
          versionLabel: true,
          approvalStatus: true,
          fobPrice: true,
          approvedAt: true,
          fabricItems: {
            orderBy: { sortOrder: 'asc' },
            select: { name: true, placement: true, composition: true, gsm: true },
          },
          trimItems: {
            orderBy: { sortOrder: 'asc' },
            select: { name: true, category: true },
          },
        },
      },
    },
  });

  if (!link) {
    notFound();
  }

  const isExpired = Boolean(link.revokedAt) || link.expiresAt.getTime() < Date.now();
  const isApproved = link.costingVersion.approvalStatus === ApprovalStatus.APPROVED;

  if (isExpired || !isApproved) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6 text-center shadow-xs space-y-3">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            {isExpired ? 'Quotation Link Expired' : 'Quotation Not Available'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isExpired
              ? 'This shared buyer quotation link has expired or been revoked by the supplier.'
              : 'Only approved quotations can be viewed via a buyer share link.'}
          </p>
        </div>
      </div>
    );
  }

  await prisma.buyerQuoteLink.update({
    where: { id: link.id },
    data: {
      viewCount: { increment: 1 },
      lastViewedAt: new Date(),
    },
  });

  const approvedFob = Number(link.costingVersion.fobPrice);
  const orderQuantity = link.costingSheet.orderQuantity;
  const orderTotalUsd = calculateOrderTotalUsd(approvedFob, orderQuantity);
  const deliveryTerms =
    link.deliveryTerms ??
    `FOB Chattogram • ${link.costingSheet.buyer.paymentTerms ?? 'LC 60 Days'}`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 py-8 px-4 sm:px-6 lg:px-8 print-surface">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-center justify-between print:hidden">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Buyer Quotation Portal
          </span>
          <ThemeToggle />
        </div>

        <header className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6 shadow-xs print:border-slate-300 print:bg-white">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approved Buyer FOB Quotation ({link.costingVersion.versionLabel})
              </div>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {link.costingSheet.styleNumber} — {link.costingSheet.styleName}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Supplier: <strong>{link.organization.name}</strong> • Buyer:{' '}
                <strong>{link.costingSheet.buyer.name}</strong> ({link.costingSheet.buyer.code})
              </p>
            </div>

            <div className="rounded-xl bg-slate-900 dark:bg-slate-800 px-5 py-4 text-white text-right">
              <span className="text-[11px] uppercase tracking-wider text-slate-300 block">
                Approved Unit Price
              </span>
              <span className="text-3xl font-bold tabular-nums">{formatUsd(approvedFob)}</span>
              <span className="block text-xs text-slate-300 mt-1 tabular-nums">
                Total Order ({orderQuantity.toLocaleString()} pcs): {formatUsd(orderTotalUsd)}
              </span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
            <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-3.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <Truck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Delivery Terms
              </div>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                {deliveryTerms}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-3.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <Package className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Season &amp; Garment
              </div>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                {link.costingSheet.season ?? 'SS27'} • {link.costingSheet.garmentType}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-3.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <Calendar className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Quote Valid Until
              </div>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white tabular-nums">
                {link.expiresAt.toISOString().slice(0, 10)}
              </p>
            </div>
          </div>
        </header>

        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">
              Size Ratio Assortment ({orderQuantity.toLocaleString()} pcs)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Size</th>
                    <th className="px-3 py-2 text-right">Ratio</th>
                    <th className="px-3 py-2 text-right">Quantity (pcs)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {link.costingSheet.sizeRatios.map((sr) => (
                    <tr
                      key={sr.sizeCode}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <td className="px-3 py-2.5 font-semibold">{sr.sizeCode}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{sr.ratio}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                        {sr.quantity.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Approved Material Specification
            </h2>
            <div className="space-y-2 text-xs">
              {link.costingVersion.fabricItems.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-3"
                >
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {f.placement}: {f.name}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                    {f.composition ?? 'Standard mill composition'}
                    {f.gsm ? ` • ${f.gsm} GSM` : ''}
                  </p>
                </div>
              ))}
              {link.costingVersion.trimItems.map((t, idx) => (
                <div
                  key={`${t.name}-${idx}`}
                  className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">{t.name}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {t.category ?? 'Trim'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <footer className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-2">
          <ShieldCheck className="h-4 w-4 text-slate-400" />
          <span>Read-only ApparelFlow Buyer Quotation • Approved pricing &amp; delivery terms</span>
        </footer>
      </div>
    </div>
  );
}
