'use client';

import React, { useMemo, useState } from 'react';
import {
  calculateCmPerDozen,
  calculateCostingSummary,
  calculateKnitFabricConsumption,
  calculateOrderTotalUsd,
  calculateReverseTargetFob,
  calculateWovenFabricConsumption,
  formatBdt,
  formatUsd,
  round4,
} from '../lib/costingEngine';
import { NT_SS27_104_V11_PARAMS } from '../lib/canonicalStyles';

export function DemoCostingPreview() {
  const p = NT_SS27_104_V11_PARAMS;
  const defaultTrimsPerDz = round4(
    p.trims.reduce(
      (sum, t) => sum + t.consumptionPerPc * (1 + t.wastagePct / 100) * t.unitPrice * 12,
      0
    )
  );
  const defaultOtherPerDz = round4(p.otherCosts.reduce((sum, o) => sum + o.amountPerPc * 12, 0));

  const [fabricMode, setFabricMode] = useState<'KNIT' | 'WOVEN'>('KNIT');
  const [bodyLength, setBodyLength] = useState(p.bodySpec.bodyLength);
  const [sleeveLength, setSleeveLength] = useState(p.bodySpec.sleeveLength);
  const [halfChest, setHalfChest] = useState(p.bodySpec.halfChest);
  const [gsm, setGsm] = useState(p.bodySpec.gsm);
  const [fabricWidthInch, setFabricWidthInch] = useState(58);
  const [wastagePct, setWastagePct] = useState(p.bodySpec.wastagePct);
  const [fabricUnitPrice, setFabricUnitPrice] = useState(p.bodySpec.unitPrice);
  const [trimsPerDozenUsd, setTrimsPerDozenUsd] = useState(defaultTrimsPerDz);
  const [smvMinutes, setSmvMinutes] = useState(p.smv);
  const [cpmBdt, setCpmBdt] = useState(p.costPerMinuteBdt);
  const [efficiencyPct, setEfficiencyPct] = useState(p.efficiencyPct);
  const [exchangeRate, setExchangeRate] = useState(p.exchangeRate);
  const [profitMarginPct, setProfitMarginPct] = useState(p.profitMarginPct);
  const [targetFobUsd, setTargetFobUsd] = useState(p.targetFobPrice);

  const computed = useMemo(() => {
    const safeRate = Math.max(exchangeRate, 1);
    const safeEff = Math.max(efficiencyPct, 1);
    const safeWidth = Math.max(fabricWidthInch, 1);

    const bodyConsumption =
      fabricMode === 'KNIT'
        ? calculateKnitFabricConsumption({
            bodyLength,
            sleeveLength,
            lengthAllowance: p.bodySpec.lengthAllowance,
            halfChest,
            chestAllowance: p.bodySpec.chestAllowance,
            gsm,
            wastagePct,
          }).kgPerDozen
        : calculateWovenFabricConsumption({
            bodyLength,
            lengthAllowance: p.bodySpec.lengthAllowance,
            halfChest,
            chestAllowance: p.bodySpec.chestAllowance,
            fabricWidthInch: safeWidth,
            wastagePct,
          }).ydsPerDozen;

    const ribCostPerDozen =
      fabricMode === 'KNIT'
        ? round4(calculateKnitFabricConsumption(p.ribSpec).kgPerDozen * p.ribSpec.unitPrice)
        : 0;

    const fabricCostPerDozenUsd = round4(bodyConsumption * fabricUnitPrice + ribCostPerDozen);
    const cm = calculateCmPerDozen(
      {
        smvMinutes,
        costPerMinuteBdt: cpmBdt,
        lineEfficiencyPct: safeEff,
      },
      safeRate
    );

    const summary = calculateCostingSummary({
      fabricCostPerDozenUsd,
      trimsCostPerDozenUsd: trimsPerDozenUsd,
      cmCostPerDozenBdt: cm.cmPerDozenBdt,
      otherCostPerDozenUsd: defaultOtherPerDz,
      commercialCostPct: p.commercialCostPct,
      profitMarginPct,
      exchangeRateBdtPerUsd: safeRate,
    });

    const reverse = calculateReverseTargetFob({
      targetFobPerPieceUsd: Math.max(targetFobUsd, 0.01),
      totalDozenCostUsd: summary.totalDozenCostUsd,
      exchangeRateBdtPerUsd: safeRate,
    });

    const orderTotalUsd = calculateOrderTotalUsd(summary.fobPerPieceUsd, p.orderQuantity);

    return {
      fabricConsumption: bodyConsumption,
      fabricUnitLabel: fabricMode === 'KNIT' ? 'kg/dz' : 'yds/dz',
      cmPerDozenBdt: cm.cmPerDozenBdt,
      summary,
      reverse,
      orderTotalUsd,
    };
  }, [
    fabricMode,
    bodyLength,
    sleeveLength,
    halfChest,
    gsm,
    fabricWidthInch,
    wastagePct,
    fabricUnitPrice,
    trimsPerDozenUsd,
    smvMinutes,
    cpmBdt,
    efficiencyPct,
    exchangeRate,
    profitMarginPct,
    targetFobUsd,
    p.bodySpec.lengthAllowance,
    p.bodySpec.chestAllowance,
    p.ribSpec,
    p.commercialCostPct,
    p.orderQuantity,
    defaultOtherPerDz,
  ]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-900 px-5 py-3.5 text-white">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
            Live Costing Engine Preview
          </p>
          <p className="text-sm text-slate-200">
            Baseline: {p.styleNumber} ({p.season}) • {p.orderQuantity.toLocaleString()} pcs
          </p>
        </div>
        <div className="inline-flex rounded-lg bg-slate-800 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setFabricMode('KNIT')}
            className={`rounded-md px-3 py-1.5 transition ${
              fabricMode === 'KNIT' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            Knit (kg/dz)
          </button>
          <button
            type="button"
            onClick={() => setFabricMode('WOVEN')}
            className={`rounded-md px-3 py-1.5 transition ${
              fabricMode === 'WOVEN' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            Woven (yds/dz)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-7 p-5 grid grid-cols-2 sm:grid-cols-3 gap-4 border-b lg:border-b-0 lg:border-r border-slate-200">
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Body Length (cm)</span>
            <input
              type="number"
              value={bodyLength}
              onChange={(e) => setBodyLength(Math.max(0, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>
          {fabricMode === 'KNIT' ? (
            <label className="block text-xs">
              <span className="font-medium text-slate-600">Sleeve Length (cm)</span>
              <input
                type="number"
                value={sleeveLength}
                onChange={(e) => setSleeveLength(Math.max(0, Number(e.target.value)))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </label>
          ) : (
            <label className="block text-xs">
              <span className="font-medium text-slate-600">Fabric Width (in)</span>
              <input
                type="number"
                value={fabricWidthInch}
                onChange={(e) => setFabricWidthInch(Math.max(1, Number(e.target.value)))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </label>
          )}
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Half Chest (cm)</span>
            <input
              type="number"
              value={halfChest}
              onChange={(e) => setHalfChest(Math.max(0, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>

          {fabricMode === 'KNIT' ? (
            <label className="block text-xs">
              <span className="font-medium text-slate-600">GSM</span>
              <input
                type="number"
                value={gsm}
                onChange={(e) => setGsm(Math.max(1, Number(e.target.value)))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </label>
          ) : (
            <label className="block text-xs">
              <span className="font-medium text-slate-600">Trims / dz ($)</span>
              <input
                type="number"
                step="0.1"
                value={trimsPerDozenUsd}
                onChange={(e) => setTrimsPerDozenUsd(Math.max(0, Number(e.target.value)))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </label>
          )}

          <label className="block text-xs">
            <span className="font-medium text-slate-600">Wastage (%)</span>
            <input
              type="number"
              step="0.5"
              value={wastagePct}
              onChange={(e) => setWastagePct(Math.max(0, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Fabric Rate ($)</span>
            <input
              type="number"
              step="0.1"
              value={fabricUnitPrice}
              onChange={(e) => setFabricUnitPrice(Math.max(0, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">SMV (min)</span>
            <input
              type="number"
              step="0.1"
              value={smvMinutes}
              onChange={(e) => setSmvMinutes(Math.max(0, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">CPM (BDT)</span>
            <input
              type="number"
              step="0.5"
              value={cpmBdt}
              onChange={(e) => setCpmBdt(Math.max(0, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Efficiency (%)</span>
            <input
              type="number"
              value={efficiencyPct}
              onChange={(e) => setEfficiencyPct(Math.max(1, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">FX (BDT/USD)</span>
            <input
              type="number"
              value={exchangeRate}
              onChange={(e) => setExchangeRate(Math.max(1, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Profit Margin (%)</span>
            <input
              type="number"
              step="0.5"
              value={profitMarginPct}
              onChange={(e) => setProfitMarginPct(Math.max(0, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Buyer Target FOB ($)</span>
            <input
              type="number"
              step="0.05"
              value={targetFobUsd}
              onChange={(e) => setTargetFobUsd(Math.max(0.01, Number(e.target.value)))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>
        </div>

        <div className="lg:col-span-5 bg-slate-50 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Body Fabric Consumption</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {computed.fabricConsumption.toFixed(4)} {computed.fabricUnitLabel}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">CM / Dozen (BDT)</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {formatBdt(computed.cmPerDozenBdt)}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Total Dozen Cost</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {formatUsd(computed.summary.totalDozenCostUsd)} ({formatBdt(computed.summary.totalDozenCostBdt, 0)})
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Order Total ({p.orderQuantity.toLocaleString()} pcs)</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {formatUsd(computed.orderTotalUsd)}
              </span>
            </div>
            <div className="border-t border-slate-200 pt-3 flex items-baseline justify-between">
              <div>
                <span className="text-sm font-semibold text-slate-800 block">Calculated FOB / pc</span>
                <span className="text-xs text-emerald-700 font-medium tabular-nums">
                  Net Margin: {computed.summary.netMarginPct.toFixed(2)}%
                </span>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-indigo-700 tabular-nums">
                  {formatUsd(computed.summary.fobPerPieceUsd)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {formatBdt(computed.summary.fobPerPieceBdt)} / pc
                </p>
              </div>
            </div>
          </div>

          <div
            className={`rounded-xl border p-3.5 text-xs ${
              computed.reverse.isProfitable
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            <div className="flex items-center justify-between font-semibold">
              <span>At Target FOB {formatUsd(computed.reverse.targetFobPerPieceUsd)}/pc</span>
              <span className="tabular-nums">
                Net Margin: {computed.reverse.netMarginPct.toFixed(2)}%
              </span>
            </div>
            <p className="mt-1 tabular-nums opacity-85">
              {computed.reverse.isProfitable ? 'Profit' : 'Deficit'}:{' '}
              {formatUsd(computed.reverse.netMarginAmountPerPieceUsd, 4)}/pc (
              {formatBdt(computed.reverse.netMarginAmountPerPieceBdt)})
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
