'use client';

import React, { useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  CopyPlus,
  Lock,
  Plus,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../../../../components/AppShell';
import { StatusBadge } from '../../../../components/StatusBadge';
import {
  calculateCmPerDozen,
  calculateCostingSummary,
  calculateKnitFabricConsumption,
  calculateReverseTargetFob,
  calculateWovenFabricConsumption,
  round4,
} from '../../../../lib/costingEngine';
import { DEMO_MASTER_MATERIALS } from '../../../../lib/demoClientData';
import {
  assertCanApproveOrRejectVersion,
  assertCanEditCostingVersion,
  type ApprovalStatus,
  type AuthActor,
  type OrganizationAccessContext,
  PermissionError,
  type UserRole,
} from '../../../../lib/permissions';

type WorkbenchTab = 'GENERAL' | 'FABRIC' | 'TRIMS' | 'CM_OTHER' | 'SIZE_RATIOS';

interface FabricRow {
  id: string;
  name: string;
  placement: string;
  mode: 'KNIT' | 'WOVEN';
  bodyLength: number;
  sleeveLength: number;
  lengthAllowance: number;
  halfChest: number;
  chestAllowance: number;
  gsm: number;
  fabricWidthInch: number;
  wastagePct: number;
  unitPrice: number;
}

interface TrimRow {
  id: string;
  masterMaterialId: string;
  name: string;
  category: string;
  unit: string;
  consumptionPerPc: number;
  wastagePct: number;
  unitPrice: number;
}

interface OtherCostRow {
  id: string;
  category: string;
  description: string;
  amountPerPc: number;
}

interface SizeRatioRow {
  sizeCode: string;
  ratio: number;
}

interface VersionState {
  id: string;
  versionLabel: string;
  changeReason: string;
  approvalStatus: ApprovalStatus;
  isLocked: boolean;
  createdById: string;
  createdByRole: UserRole;
  approvedByName: string | null;
  smv: number;
  cpmBdt: number;
  efficiencyPct: number;
  exchangeRate: number;
  commercialCostPct: number;
  profitMarginPct: number;
  targetFobUsd: number;
  fabrics: FabricRow[];
  trims: TrimRow[];
  otherCosts: OtherCostRow[];
}

const DEMO_ORG_CTX: OrganizationAccessContext = {
  id: 'org-apex-01',
  isActive: true,
  allowedSectionsJson: ['costing', 'approvals', 'inventory', 'techpacks', 'buyers', 'reports', 'admin'],
  subscriptionStatus: 'ACTIVE',
};

const ACTING_USERS: Record<string, AuthActor & { label: string }> = {
  'usr-merch-6': {
    id: 'usr-merch-6',
    label: 'Mehedi Hasan (MERCHANDISER)',
    organizationId: 'org-apex-01',
    role: 'MERCHANDISER',
    isActive: true,
    sectionPermissionsJson: {
      costing: { view: true, create: true, edit: true, delete: false },
      approvals: { view: true, create: true, edit: false, delete: false, approve: false },
    },
  },
  'usr-appr-3': {
    id: 'usr-appr-3',
    label: 'Farhan Ahmed (APPROVAL_ADMIN)',
    organizationId: 'org-apex-01',
    role: 'APPROVAL_ADMIN',
    isActive: true,
    sectionPermissionsJson: {
      costing: { view: true, create: false, edit: false, delete: false },
      approvals: { view: true, create: true, edit: true, delete: false, approve: true },
    },
  },
  'usr-cost-2': {
    id: 'usr-cost-2',
    label: 'Nadia Karim (COSTING_ADMIN)',
    organizationId: 'org-apex-01',
    role: 'COSTING_ADMIN',
    isActive: true,
    sectionPermissionsJson: {
      costing: { view: true, create: true, edit: true, delete: true },
      approvals: { view: true, create: true, edit: false, delete: false, approve: false },
    },
  },
};

const INITIAL_VERSIONS: VersionState[] = [
  {
    id: 'ver-10',
    versionLabel: 'v1.0',
    changeReason: 'Initial buyer proto costing submission',
    approvalStatus: 'APPROVED',
    isLocked: true,
    createdById: 'usr-merch-6',
    createdByRole: 'MERCHANDISER',
    approvedByName: 'Farhan Ahmed',
    smv: 8.5,
    cpmBdt: 9.0,
    efficiencyPct: 65,
    exchangeRate: 120,
    commercialCostPct: 2.0,
    profitMarginPct: 15.0,
    targetFobUsd: 3.6,
    fabrics: [
      {
        id: 'fab-1',
        name: '180 GSM Combed Single Jersey',
        placement: 'Body & Sleeves',
        mode: 'KNIT',
        bodyLength: 72,
        sleeveLength: 24,
        lengthAllowance: 4,
        halfChest: 54,
        chestAllowance: 3,
        gsm: 180,
        fabricWidthInch: 58,
        wastagePct: 6,
        unitPrice: 5.4,
      },
    ],
    trims: [
      {
        id: 'trm-1',
        masterMaterialId: 'mat-trm-1',
        name: 'Spun Polyester Sewing Thread 40/2',
        category: 'Sewing Thread',
        unit: 'CONE',
        consumptionPerPc: 0.04,
        wastagePct: 2,
        unitPrice: 1.35,
      },
      {
        id: 'trm-2',
        masterMaterialId: 'mat-trm-2',
        name: 'Woven Satin Main + Care Label Set',
        category: 'Labels',
        unit: 'PCS',
        consumptionPerPc: 1,
        wastagePct: 3,
        unitPrice: 0.045,
      },
    ],
    otherCosts: [
      { id: 'oth-1', category: 'Garment Wash', description: 'Enzyme silicone wash', amountPerPc: 0.22 },
      { id: 'oth-2', category: 'Chest Print', description: '2-color screen print', amountPerPc: 0.18 },
    ],
  },
  {
    id: 'ver-11',
    versionLabel: 'v1.1',
    changeReason: 'CAD marker optimization & efficiency improvement',
    approvalStatus: 'PENDING_APPROVAL',
    isLocked: false,
    createdById: 'usr-merch-6',
    createdByRole: 'MERCHANDISER',
    approvedByName: null,
    smv: 7.9,
    cpmBdt: 9.0,
    efficiencyPct: 68,
    exchangeRate: 120,
    commercialCostPct: 2.0,
    profitMarginPct: 16.0,
    targetFobUsd: 3.45,
    fabrics: [
      {
        id: 'fab-2',
        name: '180 GSM Combed Single Jersey',
        placement: 'Body & Sleeves',
        mode: 'KNIT',
        bodyLength: 71,
        sleeveLength: 23,
        lengthAllowance: 3,
        halfChest: 53,
        chestAllowance: 3,
        gsm: 180,
        fabricWidthInch: 58,
        wastagePct: 5.5,
        unitPrice: 5.4,
      },
    ],
    trims: [
      {
        id: 'trm-1b',
        masterMaterialId: 'mat-trm-1',
        name: 'Spun Polyester Sewing Thread 40/2',
        category: 'Sewing Thread',
        unit: 'CONE',
        consumptionPerPc: 0.04,
        wastagePct: 2,
        unitPrice: 1.35,
      },
      {
        id: 'trm-2b',
        masterMaterialId: 'mat-trm-2',
        name: 'Woven Satin Main + Care Label Set',
        category: 'Labels',
        unit: 'PCS',
        consumptionPerPc: 1,
        wastagePct: 3,
        unitPrice: 0.045,
      },
      {
        id: 'trm-3b',
        masterMaterialId: 'mat-pkg-1',
        name: 'Recycled LDPE Individual Polybag',
        category: 'Packaging',
        unit: 'PCS',
        consumptionPerPc: 1,
        wastagePct: 2,
        unitPrice: 0.032,
      },
    ],
    otherCosts: [
      { id: 'oth-1b', category: 'Garment Wash', description: 'Bulk bio-wash', amountPerPc: 0.2 },
      { id: 'oth-2b', category: 'Chest Print', description: '2-color screen print', amountPerPc: 0.18 },
    ],
  },
];

export default function CostingWorkbenchPage() {
  const params = useParams<{ sheetId: string }>();
  const sheetId = params?.sheetId ?? 'NT-SS27-104';

  const [activeTab, setActiveTab] = useState<WorkbenchTab>('GENERAL');
  const [versions, setVersions] = useState<VersionState[]>(INITIAL_VERSIONS);
  const [activeVersionId, setActiveVersionId] = useState<string>('ver-11');
  const [actingUserId, setActingUserId] = useState<string>('usr-merch-6');
  const [orderQuantity, setOrderQuantity] = useState<number>(12000);
  const [styleName, setStyleName] = useState<string>('Nordic Essential Heavyweight Crew Tee');
  const [buyerName, setBuyerName] = useState<string>('NordThread Apparel AB');
  const [season, setSeason] = useState<string>('SS27');
  const [sizeRatios, setSizeRatios] = useState<SizeRatioRow[]>([
    { sizeCode: 'S', ratio: 1 },
    { sizeCode: 'M', ratio: 2 },
    { sizeCode: 'L', ratio: 2 },
    { sizeCode: 'XL', ratio: 1 },
  ]);
  const [quickTrimMaterialId, setQuickTrimMaterialId] = useState<string>('mat-trm-3');
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const activeVersion = useMemo(
    () => versions.find((v) => v.id === activeVersionId) ?? versions[0],
    [versions, activeVersionId]
  );

  const actingActor = ACTING_USERS[actingUserId] ?? ACTING_USERS['usr-merch-6'];

  const calculations = useMemo(() => {
    const safeRate = Math.max(activeVersion.exchangeRate, 1);
    const safeEff = Math.max(activeVersion.efficiencyPct, 1);

    const fabricLines = activeVersion.fabrics.map((f) => {
      const qtyPerDozen =
        f.mode === 'KNIT'
          ? calculateKnitFabricConsumption({
              bodyLength: f.bodyLength,
              sleeveLength: f.sleeveLength,
              lengthAllowance: f.lengthAllowance,
              halfChest: f.halfChest,
              chestAllowance: f.chestAllowance,
              gsm: f.gsm,
              wastagePct: f.wastagePct,
            }).kgPerDozen
          : calculateWovenFabricConsumption({
              bodyLength: f.bodyLength,
              lengthAllowance: f.lengthAllowance,
              halfChest: f.halfChest,
              chestAllowance: f.chestAllowance,
              fabricWidthInch: Math.max(f.fabricWidthInch, 1),
              wastagePct: f.wastagePct,
            }).ydsPerDozen;

      const costPerDozen = round4(qtyPerDozen * f.unitPrice);
      return {
        id: f.id,
        qtyPerDozen,
        unitLabel: f.mode === 'KNIT' ? 'kg/dz' : 'yds/dz',
        costPerDozen,
        costPerPc: round4(costPerDozen / 12),
      };
    });

    const fabricCostPerDozenUsd = fabricLines.reduce((s, l) => s + l.costPerDozen, 0);

    const trimLines = activeVersion.trims.map((t) => {
      const costPerPc = round4(t.consumptionPerPc * (1 + t.wastagePct / 100) * t.unitPrice);
      return { id: t.id, costPerPc, costPerDozen: round4(costPerPc * 12) };
    });

    const trimsCostPerDozenUsd = trimLines.reduce((s, l) => s + l.costPerDozen, 0);
    const otherCostPerDozenUsd = activeVersion.otherCosts.reduce(
      (s, o) => s + o.amountPerPc * 12,
      0
    );

    const cm = calculateCmPerDozen(
      {
        smvMinutes: activeVersion.smv,
        costPerMinuteBdt: activeVersion.cpmBdt,
        lineEfficiencyPct: safeEff,
      },
      safeRate
    );

    const summary = calculateCostingSummary({
      fabricCostPerDozenUsd,
      trimsCostPerDozenUsd,
      cmCostPerDozenBdt: cm.cmPerDozenBdt,
      otherCostPerDozenUsd,
      commercialCostPct: activeVersion.commercialCostPct,
      profitMarginPct: activeVersion.profitMarginPct,
      exchangeRateBdtPerUsd: safeRate,
    });

    const reverse = calculateReverseTargetFob({
      targetFobPerPieceUsd: Math.max(activeVersion.targetFobUsd, 0.01),
      totalDozenCostUsd: summary.totalDozenCostUsd,
      exchangeRateBdtPerUsd: safeRate,
    });

    return {
      fabricLines,
      trimLines,
      fabricCostPerPcUsd: round4(fabricCostPerDozenUsd / 12),
      trimsCostPerPcUsd: round4(trimsCostPerDozenUsd / 12),
      otherCostPerPcUsd: round4(otherCostPerDozenUsd / 12),
      cm,
      summary,
      reverse,
    };
  }, [activeVersion]);

  const totalRatioSum = useMemo(
    () => Math.max(sizeRatios.reduce((sum, r) => sum + Math.max(0, r.ratio), 0), 1),
    [sizeRatios]
  );

  function updateActiveVersion(updater: (prev: VersionState) => VersionState) {
    try {
      assertCanEditCostingVersion(
        actingActor,
        {
          id: activeVersion.id,
          organizationId: DEMO_ORG_CTX.id,
          createdById: activeVersion.createdById,
          approvalStatus: activeVersion.approvalStatus,
          isLocked: activeVersion.isLocked,
        },
        DEMO_ORG_CTX
      );
      setVersions((prev) => prev.map((v) => (v.id === activeVersion.id ? updater(v) : v)));
      setFeedback(null);
    } catch (error) {
      if (error instanceof PermissionError) {
        setFeedback({ tone: 'error', text: error.message });
      }
    }
  }

  function handleCreateNewRevision() {
    const nextMinor = versions.length;
    const newId = `ver-${Date.now()}`;
    const cloned: VersionState = {
      ...activeVersion,
      id: newId,
      versionLabel: `v1.${nextMinor}`,
      changeReason: `Revision branched from ${activeVersion.versionLabel}`,
      approvalStatus: 'DRAFT',
      isLocked: false,
      createdById: actingActor.id,
      createdByRole: actingActor.role,
      approvedByName: null,
      fabrics: activeVersion.fabrics.map((f) => ({ ...f, id: `${f.id}-${nextMinor}` })),
      trims: activeVersion.trims.map((t) => ({ ...t, id: `${t.id}-${nextMinor}` })),
      otherCosts: activeVersion.otherCosts.map((o) => ({ ...o, id: `${o.id}-${nextMinor}` })),
    };
    setVersions((prev) => [...prev, cloned]);
    setActiveVersionId(newId);
    setFeedback({
      tone: 'success',
      text: `Created editable revision ${cloned.versionLabel} from ${activeVersion.versionLabel}.`,
    });
  }

  function handleApprovalDecision(decision: 'SUBMIT' | 'APPROVE' | 'REJECT') {
    if (decision === 'SUBMIT') {
      updateActiveVersion((v) => ({ ...v, approvalStatus: 'PENDING_APPROVAL' }));
      setFeedback({
        tone: 'success',
        text: `Submitted ${activeVersion.versionLabel} for approval.`,
      });
      return;
    }

    try {
      assertCanApproveOrRejectVersion(
        actingActor,
        {
          id: activeVersion.id,
          organizationId: DEMO_ORG_CTX.id,
          createdById: activeVersion.createdById,
          approvalStatus: activeVersion.approvalStatus,
          isLocked: activeVersion.isLocked,
        },
        DEMO_ORG_CTX
      );

      setVersions((prev) =>
        prev.map((v) => {
          if (v.id !== activeVersion.id) return v;
          if (decision === 'APPROVE') {
            return {
              ...v,
              approvalStatus: 'APPROVED',
              isLocked: true,
              approvedByName: actingActor.label,
            };
          }
          return {
            ...v,
            approvalStatus: 'REJECTED',
            isLocked: false,
          };
        })
      );

      setFeedback({
        tone: 'success',
        text:
          decision === 'APPROVE'
            ? `${activeVersion.versionLabel} approved and locked by ${actingActor.label}.`
            : `${activeVersion.versionLabel} rejected for revision.`,
      });
    } catch (error) {
      if (error instanceof PermissionError) {
        setFeedback({ tone: 'error', text: error.message });
      }
    }
  }

  function handleQuickFillTrim() {
    const mat = DEMO_MASTER_MATERIALS.find((m) => m.id === quickTrimMaterialId);
    if (!mat) return;
    updateActiveVersion((v) => ({
      ...v,
      trims: [
        ...v.trims,
        {
          id: `trm-${Date.now()}`,
          masterMaterialId: mat.id,
          name: mat.name,
          category: mat.category,
          unit: mat.unit,
          consumptionPerPc: 1,
          wastagePct: 2,
          unitPrice: mat.unitPrice,
        },
      ],
    }));
  }

  const readOnly = activeVersion.isLocked || activeVersion.approvalStatus === 'APPROVED';

  return (
    <AppShell
      title={`Costing Workbench — ${sheetId}`}
      subtitle={`${styleName} • ${buyerName} (${season})`}
      activeRoleLabel={actingActor.role}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Acting User Role"
            value={actingUserId}
            onChange={(e) => {
              setActingUserId(e.target.value);
              setFeedback(null);
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            {Object.values(ACTING_USERS).map((u) => (
              <option key={u.id} value={u.id}>
                Act as: {u.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Costing Version"
            value={activeVersion.id}
            onChange={(e) => {
              setActiveVersionId(e.target.value);
              setFeedback(null);
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.versionLabel} ({v.approvalStatus})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCreateNewRevision}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <CopyPlus className="h-3.5 w-3.5" />
            New Revision
          </button>
        </div>
      }
    >
      {feedback ? (
        <div
          className={`mb-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            feedback.tone === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {feedback.tone === 'error' ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {readOnly ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-900">
          <div className="flex items-center gap-2 font-medium">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Version {activeVersion.versionLabel} is APPROVED and locked. Direct edits are blocked;
              click <strong>New Revision</strong> to create an editable v1.x draft.
            </span>
          </div>
          <StatusBadge label="LOCKED" />
        </div>
      ) : null}

      {/* Desktop Split Screen: Left Tabs + Right Sticky Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Input Workspace */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex overflow-x-auto border-b border-slate-200 bg-slate-50 px-3 pt-2 gap-1">
            {(
              [
                ['GENERAL', 'General / FX'],
                ['FABRIC', 'Fabric (Knit/Woven)'],
                ['TRIMS', 'Trims (Master Fill)'],
                ['CM_OTHER', 'CM / Other Costs'],
                ['SIZE_RATIOS', 'Size Ratios'],
              ] as Array<[WorkbenchTab, string]>
            ).map(([tabKey, label]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`whitespace-nowrap rounded-t-lg px-3.5 py-2.5 text-xs font-semibold border-b-2 transition ${
                  activeTab === tabKey
                    ? 'border-indigo-600 bg-white text-indigo-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="p-5">
            {activeTab === 'GENERAL' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">Style Name</span>
                  <input
                    type="text"
                    value={styleName}
                    onChange={(e) => setStyleName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">Buyer</span>
                  <input
                    type="text"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">Season</span>
                  <input
                    type="text"
                    value={season}
                    onChange={(e) => setSeason(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">Order Quantity (pcs)</span>
                  <input
                    type="number"
                    value={orderQuantity}
                    onChange={(e) => setOrderQuantity(Math.max(1, Number(e.target.value)))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">FX Rate (BDT / USD)</span>
                  <input
                    type="number"
                    value={activeVersion.exchangeRate}
                    onChange={(e) =>
                      updateActiveVersion((v) => ({
                        ...v,
                        exchangeRate: Math.max(1, Number(e.target.value)),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">Commercial Cost (%)</span>
                  <input
                    type="number"
                    step="0.25"
                    value={activeVersion.commercialCostPct}
                    onChange={(e) =>
                      updateActiveVersion((v) => ({
                        ...v,
                        commercialCostPct: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">Profit Margin (%)</span>
                  <input
                    type="number"
                    step="0.5"
                    value={activeVersion.profitMarginPct}
                    onChange={(e) =>
                      updateActiveVersion((v) => ({
                        ...v,
                        profitMarginPct: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-slate-600">Buyer Target FOB ($/pc)</span>
                  <input
                    type="number"
                    step="0.05"
                    value={activeVersion.targetFobUsd}
                    onChange={(e) =>
                      updateActiveVersion((v) => ({
                        ...v,
                        targetFobUsd: Math.max(0.01, Number(e.target.value)),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </label>
                <label className="block text-xs sm:col-span-2">
                  <span className="font-semibold text-slate-600">Version Change Reason</span>
                  <input
                    type="text"
                    value={activeVersion.changeReason}
                    onChange={(e) =>
                      updateActiveVersion((v) => ({ ...v, changeReason: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              </div>
            ) : null}

            {activeTab === 'FABRIC' ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-800">
                    Fabric Consumption Lines (Knit kg/dz &amp; Woven yds/dz)
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveVersion((v) => ({
                        ...v,
                        fabrics: [
                          ...v.fabrics,
                          {
                            id: `fab-${Date.now()}`,
                            name: '220 GSM 1x1 Cotton Lycra Rib',
                            placement: 'Neck Rib',
                            mode: 'KNIT',
                            bodyLength: 14,
                            sleeveLength: 0,
                            lengthAllowance: 2,
                            halfChest: 22,
                            chestAllowance: 2,
                            gsm: 220,
                            fabricWidthInch: 48,
                            wastagePct: 5,
                            unitPrice: 6.1,
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Fabric
                  </button>
                </div>

                {activeVersion.fabrics.map((fab, index) => {
                  const line = calculations.fabricLines[index];
                  return (
                    <div
                      key={fab.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{fab.name}</span>
                          <select
                            value={fab.mode}
                            onChange={(e) => {
                              const nextMode = e.target.value as 'KNIT' | 'WOVEN';
                              updateActiveVersion((v) => ({
                                ...v,
                                fabrics: v.fabrics.map((item) =>
                                  item.id === fab.id ? { ...item, mode: nextMode } : item
                                ),
                              }));
                            }}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                          >
                            <option value="KNIT">KNIT (kg/dz)</option>
                            <option value="WOVEN">WOVEN (yds/dz)</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-3 text-xs">
                          <span className="font-semibold text-indigo-700 tabular-nums">
                            {line.qtyPerDozen.toFixed(4)} {line.unitLabel} • ${line.costPerDozen.toFixed(2)}/dz
                          </span>
                          {activeVersion.fabrics.length > 1 ? (
                            <button
                              type="button"
                              onClick={() =>
                                updateActiveVersion((v) => ({
                                  ...v,
                                  fabrics: v.fabrics.filter((item) => item.id !== fab.id),
                                }))
                              }
                              className="text-rose-600 hover:text-rose-800"
                              aria-label="Remove fabric line"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <label className="text-xs">
                          <span className="text-slate-600">Body Len (cm)</span>
                          <input
                            type="number"
                            value={fab.bodyLength}
                            onChange={(e) =>
                              updateActiveVersion((v) => ({
                                ...v,
                                fabrics: v.fabrics.map((item) =>
                                  item.id === fab.id
                                    ? { ...item, bodyLength: Math.max(0, Number(e.target.value)) }
                                    : item
                                ),
                              }))
                            }
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums"
                          />
                        </label>

                        {fab.mode === 'KNIT' ? (
                          <label className="text-xs">
                            <span className="text-slate-600">Sleeve Len (cm)</span>
                            <input
                              type="number"
                              value={fab.sleeveLength}
                              onChange={(e) =>
                                updateActiveVersion((v) => ({
                                  ...v,
                                  fabrics: v.fabrics.map((item) =>
                                    item.id === fab.id
                                      ? { ...item, sleeveLength: Math.max(0, Number(e.target.value)) }
                                      : item
                                  ),
                                }))
                              }
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums"
                            />
                          </label>
                        ) : (
                          <label className="text-xs">
                            <span className="text-slate-600">Width (inch)</span>
                            <input
                              type="number"
                              value={fab.fabricWidthInch}
                              onChange={(e) =>
                                updateActiveVersion((v) => ({
                                  ...v,
                                  fabrics: v.fabrics.map((item) =>
                                    item.id === fab.id
                                      ? { ...item, fabricWidthInch: Math.max(1, Number(e.target.value)) }
                                      : item
                                  ),
                                }))
                              }
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums"
                            />
                          </label>
                        )}

                        <label className="text-xs">
                          <span className="text-slate-600">Half Chest (cm)</span>
                          <input
                            type="number"
                            value={fab.halfChest}
                            onChange={(e) =>
                              updateActiveVersion((v) => ({
                                ...v,
                                fabrics: v.fabrics.map((item) =>
                                  item.id === fab.id
                                    ? { ...item, halfChest: Math.max(0, Number(e.target.value)) }
                                    : item
                                ),
                              }))
                            }
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums"
                          />
                        </label>

                        <label className="text-xs">
                          <span className="text-slate-600">
                            {fab.mode === 'KNIT' ? 'GSM' : 'Len Allow (cm)'}
                          </span>
                          <input
                            type="number"
                            value={fab.mode === 'KNIT' ? fab.gsm : fab.lengthAllowance}
                            onChange={(e) =>
                              updateActiveVersion((v) => ({
                                ...v,
                                fabrics: v.fabrics.map((item) =>
                                  item.id === fab.id
                                    ? fab.mode === 'KNIT'
                                      ? { ...item, gsm: Math.max(1, Number(e.target.value)) }
                                      : { ...item, lengthAllowance: Math.max(0, Number(e.target.value)) }
                                    : item
                                ),
                              }))
                            }
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums"
                          />
                        </label>

                        <label className="text-xs">
                          <span className="text-slate-600">Wastage (%)</span>
                          <input
                            type="number"
                            step="0.5"
                            value={fab.wastagePct}
                            onChange={(e) =>
                              updateActiveVersion((v) => ({
                                ...v,
                                fabrics: v.fabrics.map((item) =>
                                  item.id === fab.id
                                    ? { ...item, wastagePct: Math.max(0, Number(e.target.value)) }
                                    : item
                                ),
                              }))
                            }
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums"
                          />
                        </label>

                        <label className="text-xs">
                          <span className="text-slate-600">Unit Rate ($)</span>
                          <input
                            type="number"
                            step="0.1"
                            value={fab.unitPrice}
                            onChange={(e) =>
                              updateActiveVersion((v) => ({
                                ...v,
                                fabrics: v.fabrics.map((item) =>
                                  item.id === fab.id
                                    ? { ...item, unitPrice: Math.max(0, Number(e.target.value)) }
                                    : item
                                ),
                              }))
                            }
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm tabular-nums"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {activeTab === 'TRIMS' ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-700">
                      MasterMaterial Quick-Fill:
                    </span>
                    <select
                      value={quickTrimMaterialId}
                      onChange={(e) => setQuickTrimMaterialId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      {DEMO_MASTER_MATERIALS.filter((m) => m.category !== 'FABRIC').map((mat) => (
                        <option key={mat.id} value={mat.id}>
                          {mat.sku} — {mat.name} (${mat.unitPrice}/{mat.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleQuickFillTrim}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Quick-Add Trim
                  </button>
                </div>

                <div className="space-y-2.5">
                  {activeVersion.trims.map((trim, index) => {
                    const line = calculations.trimLines[index];
                    return (
                      <div
                        key={trim.id}
                        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-12 sm:items-center"
                      >
                        <div className="sm:col-span-4">
                          <p className="text-sm font-semibold text-slate-900">{trim.name}</p>
                          <p className="text-xs text-slate-500">
                            {trim.category} • Unit: {trim.unit}
                          </p>
                        </div>
                        <label className="sm:col-span-2 text-xs">
                          <span className="text-slate-500">Cons/pc</span>
                          <input
                            type="number"
                            step="0.01"
                            value={trim.consumptionPerPc}
                            onChange={(e) =>
                              updateActiveVersion((v) => ({
                                ...v,
                                trims: v.trims.map((item) =>
                                  item.id === trim.id
                                    ? { ...item, consumptionPerPc: Math.max(0, Number(e.target.value)) }
                                    : item
                                ),
                              }))
                            }
                            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                          />
                        </label>
                        <label className="sm:col-span-2 text-xs">
                          <span className="text-slate-500">Wastage %</span>
                          <input
                            type="number"
                            step="0.5"
                            value={trim.wastagePct}
                            onChange={(e) =>
                              updateActiveVersion((v) => ({
                                ...v,
                                trims: v.trims.map((item) =>
                                  item.id === trim.id
                                    ? { ...item, wastagePct: Math.max(0, Number(e.target.value)) }
                                    : item
                                ),
                              }))
                            }
                            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                          />
                        </label>
                        <label className="sm:col-span-2 text-xs">
                          <span className="text-slate-500">Rate ($)</span>
                          <input
                            type="number"
                            step="0.005"
                            value={trim.unitPrice}
                            onChange={(e) =>
                              updateActiveVersion((v) => ({
                                ...v,
                                trims: v.trims.map((item) =>
                                  item.id === trim.id
                                    ? { ...item, unitPrice: Math.max(0, Number(e.target.value)) }
                                    : item
                                ),
                              }))
                            }
                            className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm tabular-nums"
                          />
                        </label>
                        <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2">
                          <span className="text-sm font-semibold text-slate-900 tabular-nums">
                            ${line.costPerPc.toFixed(4)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveVersion((v) => ({
                                ...v,
                                trims: v.trims.filter((item) => item.id !== trim.id),
                              }))
                            }
                            className="text-rose-600 hover:text-rose-800"
                            aria-label="Delete trim"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {activeTab === 'CM_OTHER' ? (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <label className="text-xs">
                    <span className="font-semibold text-slate-600">SMV (Minutes)</span>
                    <input
                      type="number"
                      step="0.1"
                      value={activeVersion.smv}
                      onChange={(e) =>
                        updateActiveVersion((v) => ({
                          ...v,
                          smv: Math.max(0.1, Number(e.target.value)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="font-semibold text-slate-600">Cost / Min (BDT)</span>
                    <input
                      type="number"
                      step="0.25"
                      value={activeVersion.cpmBdt}
                      onChange={(e) =>
                        updateActiveVersion((v) => ({
                          ...v,
                          cpmBdt: Math.max(0, Number(e.target.value)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="font-semibold text-slate-600">Line Efficiency (%)</span>
                    <input
                      type="number"
                      value={activeVersion.efficiencyPct}
                      onChange={(e) =>
                        updateActiveVersion((v) => ({
                          ...v,
                          efficiencyPct: Math.max(1, Number(e.target.value)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums"
                    />
                  </label>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-800">
                      Wash, Print, Embroidery &amp; Other Costs
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveVersion((v) => ({
                          ...v,
                          otherCosts: [
                            ...v.otherCosts,
                            {
                              id: `oth-${Date.now()}`,
                              category: 'Lab Testing',
                              description: 'Azo-free & colorfastness',
                              amountPerPc: 0.08,
                            },
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Other Cost
                    </button>
                  </div>
                  {activeVersion.otherCosts.map((oc) => (
                    <div
                      key={oc.id}
                      className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-12 sm:items-center"
                    >
                      <input
                        type="text"
                        value={oc.category}
                        onChange={(e) =>
                          updateActiveVersion((v) => ({
                            ...v,
                            otherCosts: v.otherCosts.map((item) =>
                              item.id === oc.id ? { ...item, category: e.target.value } : item
                            ),
                          }))
                        }
                        className="sm:col-span-4 rounded border border-slate-300 px-2.5 py-1.5 text-sm font-medium"
                      />
                      <input
                        type="text"
                        value={oc.description}
                        onChange={(e) =>
                          updateActiveVersion((v) => ({
                            ...v,
                            otherCosts: v.otherCosts.map((item) =>
                              item.id === oc.id ? { ...item, description: e.target.value } : item
                            ),
                          }))
                        }
                        className="sm:col-span-5 rounded border border-slate-300 px-2.5 py-1.5 text-sm text-slate-600"
                      />
                      <div className="sm:col-span-3 flex items-center gap-2">
                        <input
                          type="number"
                          step="0.01"
                          value={oc.amountPerPc}
                          onChange={(e) =>
                            updateActiveVersion((v) => ({
                              ...v,
                              otherCosts: v.otherCosts.map((item) =>
                                item.id === oc.id
                                  ? { ...item, amountPerPc: Math.max(0, Number(e.target.value)) }
                                  : item
                              ),
                            }))
                          }
                          className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveVersion((v) => ({
                              ...v,
                              otherCosts: v.otherCosts.filter((item) => item.id !== oc.id),
                            }))
                          }
                          className="text-rose-600"
                          aria-label="Delete other cost"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {activeTab === 'SIZE_RATIOS' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-slate-800">
                    Order Size Assortment ({orderQuantity.toLocaleString()} pcs total)
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {sizeRatios.map((sr) => {
                    const qty = Math.round((sr.ratio / totalRatioSum) * orderQuantity);
                    return (
                      <div
                        key={sr.sizeCode}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-900">{sr.sizeCode}</span>
                          <span className="text-xs font-semibold text-indigo-700 tabular-nums">
                            {qty.toLocaleString()} pcs
                          </span>
                        </div>
                        <label className="block text-xs text-slate-600">
                          Ratio
                          <input
                            type="number"
                            min={0}
                            value={sr.ratio}
                            onChange={(e) =>
                              setSizeRatios((prev) =>
                                prev.map((row) =>
                                  row.sizeCode === sr.sizeCode
                                    ? { ...row, ratio: Math.max(0, Number(e.target.value)) }
                                    : row
                                )
                              )
                            }
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums"
                          />
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Right Sticky Live Summary & Approval Controls */}
        <aside className="lg:col-span-4 lg:sticky lg:top-6 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Live Cost Summary ({activeVersion.versionLabel})
                </p>
                <p className="text-xs text-slate-400">
                  Created by {activeVersion.createdByRole}
                </p>
              </div>
              <StatusBadge label={activeVersion.approvalStatus} />
            </div>

            <div className="space-y-2.5 text-sm border-t border-slate-200 pt-3">
              <div className="flex justify-between">
                <span className="text-slate-600">Fabric / pc</span>
                <span className="font-semibold tabular-nums">
                  ${calculations.fabricCostPerPcUsd.toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Trims / pc</span>
                <span className="font-semibold tabular-nums">
                  ${calculations.trimsCostPerPcUsd.toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">CM / pc (৳{(calculations.cm.cmPerPieceBdt).toFixed(2)})</span>
                <span className="font-semibold tabular-nums">
                  ${(calculations.cm.cmPerPieceUsd ?? 0).toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Other Costs / pc</span>
                <span className="font-semibold tabular-nums">
                  ${calculations.otherCostPerPcUsd.toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <span>Total Cost / Dozen</span>
                <span className="font-semibold tabular-nums">
                  ${calculations.summary.totalDozenCostUsd.toFixed(2)} (৳
                  {calculations.summary.totalDozenCostBdt.toFixed(0)})
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-900 p-4 text-white">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Quoted FOB / pc
                </span>
                <span className="text-2xl font-bold tabular-nums">
                  ${calculations.summary.fobPerPieceUsd.toFixed(2)}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-300 tabular-nums">
                <span>BDT Equivalent: ৳{calculations.summary.fobPerPieceBdt.toFixed(2)}</span>
                <span>Net Margin: {calculations.summary.netMarginPct.toFixed(2)}%</span>
              </div>
            </div>

            {/* Reverse Target FOB */}
            <div
              className={`rounded-xl border p-3.5 text-xs ${
                calculations.reverse.isProfitable
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>Reverse Target FOB (${activeVersion.targetFobUsd.toFixed(2)})</span>
                <span className="tabular-nums">
                  {calculations.reverse.netMarginPct.toFixed(2)}% Margin
                </span>
              </div>
              <p className="mt-1 tabular-nums">
                Net per pc: ${calculations.reverse.netMarginAmountPerPieceUsd.toFixed(4)} (৳
                {calculations.reverse.netMarginAmountPerPieceBdt.toFixed(2)})
              </p>
            </div>

            {/* Approval Controls */}
            <div className="border-t border-slate-200 pt-3 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Maker-Checker Approval Controls
              </p>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => handleApprovalDecision('SUBMIT')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Submit for Approval
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleApprovalDecision('APPROVE')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve &amp; Lock
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApprovalDecision('REJECT')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
