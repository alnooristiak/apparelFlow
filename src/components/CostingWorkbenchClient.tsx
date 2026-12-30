'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  CopyPlus,
  ExternalLink,
  Link2,
  Lock,
  MessageSquare,
  Plus,
  Save,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AppShell } from './AppShell';
import { StatusBadge } from './StatusBadge';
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
import type { ApprovalStatus, UserRole } from '../lib/permissions';

type WorkbenchTab = 'GENERAL' | 'FABRIC' | 'TRIMS' | 'CM_OTHER' | 'SIZE_RATIOS';

export interface WorkbenchFabricRow {
  id: string;
  masterMaterialId: string | null;
  name: string;
  placement: string;
  composition: string | null;
  gsm: number | null;
  unit: string;
  mode: 'DIRECT' | 'KNIT' | 'WOVEN';
  consumptionPerPc: number;
  bodyLength: number;
  sleeveLength: number;
  lengthAllowance: number;
  halfChest: number;
  chestAllowance: number;
  fabricWidthInch: number;
  wastagePct: number;
  unitPrice: number;
}

export interface WorkbenchTrimRow {
  id: string;
  masterMaterialId: string | null;
  name: string;
  category: string;
  unit: string;
  consumptionPerPc: number;
  wastagePct: number;
  unitPrice: number;
}

export interface WorkbenchOtherCostRow {
  id: string;
  category: string;
  description: string;
  amountPerPc: number;
}

export interface WorkbenchVersionRow {
  id: string;
  rowVersion: number;
  versionLabel: string;
  changeReason: string;
  approvalStatus: ApprovalStatus;
  isLocked: boolean;
  createdById: string;
  createdByName: string;
  createdByRole: UserRole;
  approvedByName: string | null;
  rejectionReason: string | null;
  smv: number;
  cpmBdt: number;
  efficiencyPct: number;
  exchangeRate: number;
  commercialCostPct: number;
  profitMarginPct: number;
  targetFobUsd: number;
  fabrics: WorkbenchFabricRow[];
  trims: WorkbenchTrimRow[];
  otherCosts: WorkbenchOtherCostRow[];
}

export interface WorkbenchCommentRow {
  id: string;
  kind: string;
  body: string;
  createdAt: string;
  authorName: string;
  authorRole: string;
  versionLabel: string | null;
}

export interface WorkbenchQuoteLinkRow {
  id: string;
  token: string;
  versionLabel: string;
  fobPrice: number;
  deliveryTerms: string | null;
  recipientEmail: string | null;
  expiresAt: string;
  revokedAt: string | null;
  viewCount: number;
}

export interface WorkbenchMaterialOption {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  unitPrice: number;
}

export interface DemoPersonaOption {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export function CostingWorkbenchClient({
  sheetId,
  styleNumber,
  initialStyleName,
  buyerName,
  buyerDefaultDeliveryTerms,
  initialSeason,
  initialOrderQuantity,
  initialSizeRatios,
  initialVersions,
  initialCurrentVersionId,
  initialComments,
  initialQuoteLinks,
  masterMaterials,
  currentUser,
  organizationName,
  isDemoMode,
  demoPersonas,
}: {
  sheetId: string;
  styleNumber: string;
  initialStyleName: string;
  buyerName: string;
  buyerDefaultDeliveryTerms: string;
  initialSeason: string;
  initialOrderQuantity: number;
  initialSizeRatios: Array<{ sizeCode: string; ratio: number }>;
  initialVersions: WorkbenchVersionRow[];
  initialCurrentVersionId: string | null;
  initialComments: WorkbenchCommentRow[];
  initialQuoteLinks: WorkbenchQuoteLinkRow[];
  masterMaterials: WorkbenchMaterialOption[];
  currentUser: { id: string; name: string; email: string; role: UserRole };
  organizationName: string;
  isDemoMode: boolean;
  demoPersonas: DemoPersonaOption[];
}) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<WorkbenchTab>('GENERAL');
  const [versions, setVersions] = useState<WorkbenchVersionRow[]>(initialVersions);
  const [activeVersionId, setActiveVersionId] = useState<string>(
    initialCurrentVersionId ?? initialVersions[0]?.id ?? ''
  );
  const [orderQuantity, setOrderQuantity] = useState<number>(initialOrderQuantity);
  const [styleName, setStyleName] = useState<string>(initialStyleName);
  const [season, setSeason] = useState<string>(initialSeason);
  const [sizeRatios, setSizeRatios] = useState(initialSizeRatios);

  const trimCatalog = useMemo(
    () => masterMaterials.filter((m) => m.category !== 'FABRIC'),
    [masterMaterials]
  );
  const [quickTrimMaterialId, setQuickTrimMaterialId] = useState<string>(
    trimCatalog[0]?.id ?? ''
  );

  const [comments, setComments] = useState<WorkbenchCommentRow[]>(initialComments);
  const [newComment, setNewComment] = useState('');
  const [decisionPrompt, setDecisionPrompt] = useState<
    null | 'REJECT' | 'REVISION_REQUESTED'
  >(null);
  const [decisionReason, setDecisionReason] = useState('');

  const [quoteLinks, setQuoteLinks] = useState<WorkbenchQuoteLinkRow[]>(initialQuoteLinks);
  const [shareDays, setShareDays] = useState<number>(14);
  const [shareDeliveryTerms, setShareDeliveryTerms] = useState<string>(
    buyerDefaultDeliveryTerms
  );
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(
    null
  );

  const activeVersion = useMemo(
    () => versions.find((v) => v.id === activeVersionId) ?? versions[0],
    [versions, activeVersionId]
  );

  const calculations = useMemo(() => {
    if (!activeVersion) {
      return null;
    }
    const safeRate = Math.max(activeVersion.exchangeRate, 1);
    const safeEff = Math.max(activeVersion.efficiencyPct, 1);

    const fabricLines = activeVersion.fabrics.map((f) => {
      if (f.mode === 'DIRECT') {
        const costPerPc = round4(f.consumptionPerPc * (1 + f.wastagePct / 100) * f.unitPrice);
        return {
          id: f.id,
          consumptionPerPc: f.consumptionPerPc,
          qtyPerDozen: round4(f.consumptionPerPc * 12),
          unitLabel: `${f.unit}/dz`,
          costPerPc,
          costPerDozen: round4(costPerPc * 12),
        };
      }

      const qtyPerDozen =
        f.mode === 'KNIT'
          ? calculateKnitFabricConsumption({
              bodyLength: f.bodyLength,
              sleeveLength: f.sleeveLength,
              lengthAllowance: f.lengthAllowance,
              halfChest: f.halfChest,
              chestAllowance: f.chestAllowance,
              gsm: f.gsm ?? 180,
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
        consumptionPerPc: round4(qtyPerDozen / 12),
        qtyPerDozen,
        unitLabel: f.mode === 'KNIT' ? 'kg/dz' : 'yds/dz',
        costPerDozen,
        costPerPc: round4(costPerDozen / 12),
      };
    });

    const fabricCostPerDozenUsd = round4(
      fabricLines.reduce((s, l) => s + l.costPerDozen, 0)
    );

    const trimLines = activeVersion.trims.map((t) => {
      const costPerPc = round4(t.consumptionPerPc * (1 + t.wastagePct / 100) * t.unitPrice);
      return { id: t.id, costPerPc, costPerDozen: round4(costPerPc * 12) };
    });

    const trimsCostPerDozenUsd = round4(trimLines.reduce((s, l) => s + l.costPerDozen, 0));
    const otherCostPerDozenUsd = round4(
      activeVersion.otherCosts.reduce((s, o) => s + o.amountPerPc * 12, 0)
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

    const orderTotalUsd = calculateOrderTotalUsd(summary.fobPerPieceUsd, orderQuantity);

    return {
      fabricLines,
      trimLines,
      fabricCostPerPcUsd: round4(fabricCostPerDozenUsd / 12),
      trimsCostPerPcUsd: round4(trimsCostPerDozenUsd / 12),
      otherCostPerPcUsd: round4(otherCostPerDozenUsd / 12),
      cm,
      summary,
      reverse,
      orderTotalUsd,
    };
  }, [activeVersion, orderQuantity]);

  const totalRatioSum = useMemo(
    () => Math.max(sizeRatios.reduce((sum, r) => sum + Math.max(0, r.ratio), 0), 1),
    [sizeRatios]
  );

  if (!activeVersion || !calculations) {
    return (
      <AppShell
        title={`Costing Workbench — ${styleNumber}`}
        activeRoleLabel={currentUser.role}
        userName={currentUser.name}
        orgLabel={organizationName}
      >
        <p className="text-sm text-slate-600">No costing version found for this style.</p>
      </AppShell>
    );
  }

  const readOnly = activeVersion.isLocked || activeVersion.approvalStatus === 'APPROVED';

  function updateLocalVersion(updater: (prev: WorkbenchVersionRow) => WorkbenchVersionRow) {
    if (readOnly) {
      setFeedback({
        tone: 'error',
        text: 'Locked APPROVED costing versions cannot be edited directly. Create a new revision instead.',
      });
      return;
    }
    setVersions((prev) => prev.map((v) => (v.id === activeVersion.id ? updater(v) : v)));
    setFeedback(null);
  }

  function buildApiPayload(mode: 'update_draft' | 'create_version') {
    return {
      mode,
      versionId: activeVersion.id,
      expectedRowVersion: mode === 'update_draft' ? activeVersion.rowVersion : undefined,
      changeReason: activeVersion.changeReason,
      styleName,
      season,
      orderQuantity,
      smv: activeVersion.smv,
      efficiencyPct: activeVersion.efficiencyPct,
      costPerMinuteBdt: activeVersion.cpmBdt,
      exchangeRateBdtPerUsd: activeVersion.exchangeRate,
      commercialCostPct: activeVersion.commercialCostPct,
      marginPct: activeVersion.profitMarginPct,
      targetFobPrice: activeVersion.targetFobUsd,
      fabricItems: activeVersion.fabrics.map((f) =>
        f.mode === 'DIRECT'
          ? {
              masterMaterialId: f.masterMaterialId,
              name: f.name,
              placement: f.placement,
              composition: f.composition,
              gsm: f.gsm,
              unit: f.unit,
              consumptionPerPc: f.consumptionPerPc,
              wastagePct: f.wastagePct,
              unitPrice: f.unitPrice,
            }
          : f.mode === 'KNIT'
            ? {
                masterMaterialId: f.masterMaterialId,
                name: f.name,
                placement: f.placement,
                composition: f.composition,
                gsm: f.gsm ?? 180,
                unit: 'KG',
                knitSpec: {
                  bodyLength: f.bodyLength,
                  sleeveLength: f.sleeveLength,
                  lengthAllowance: f.lengthAllowance,
                  halfChest: f.halfChest,
                  chestAllowance: f.chestAllowance,
                  gsm: f.gsm ?? 180,
                  wastagePct: f.wastagePct,
                },
                wastagePct: f.wastagePct,
                unitPrice: f.unitPrice,
              }
            : {
                masterMaterialId: f.masterMaterialId,
                name: f.name,
                placement: f.placement,
                composition: f.composition,
                unit: 'YDS',
                wovenSpec: {
                  bodyLength: f.bodyLength,
                  lengthAllowance: f.lengthAllowance,
                  halfChest: f.halfChest,
                  chestAllowance: f.chestAllowance,
                  fabricWidthInch: Math.max(f.fabricWidthInch, 1),
                  wastagePct: f.wastagePct,
                },
                wastagePct: f.wastagePct,
                unitPrice: f.unitPrice,
              }
      ),
      trimItems: activeVersion.trims.map((t) => ({
        masterMaterialId: t.masterMaterialId,
        name: t.name,
        category: t.category,
        unit: t.unit,
        consumptionPerPc: t.consumptionPerPc,
        wastagePct: t.wastagePct,
        unitPrice: t.unitPrice,
      })),
      otherCosts: activeVersion.otherCosts.map((o) => ({
        category: o.category,
        description: o.description,
        calculationType: 'FIXED_PER_PC',
        rate: o.amountPerPc,
      })),
    };
  }

  async function handleSaveOrBranch(mode: 'update_draft' | 'create_version') {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/costings/${sheetId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildApiPayload(mode)),
      });
      const data = (await res.json()) as {
        error?: string;
        version?: { id: string; rowVersion?: number; versionLabel: string; fobPrice: string | number };
      };
      if (!res.ok || !data.version) {
        setFeedback({ tone: 'error', text: data.error ?? 'Failed to save version.' });
        return;
      }

      if (mode === 'create_version') {
        const created: WorkbenchVersionRow = {
          ...activeVersion,
          id: data.version.id,
          rowVersion: data.version.rowVersion ?? 1,
          versionLabel: data.version.versionLabel,
          approvalStatus: 'DRAFT',
          isLocked: false,
          createdById: currentUser.id,
          createdByName: currentUser.name,
          createdByRole: currentUser.role,
          approvedByName: null,
          rejectionReason: null,
        };
        setVersions((prev) => [created, ...prev]);
        setActiveVersionId(created.id);
        setFeedback({
          tone: 'success',
          text: `Created editable revision ${created.versionLabel} in database.`,
        });
      } else {
        const nextRv = data.version.rowVersion ?? activeVersion.rowVersion + 1;
        setVersions((prev) =>
          prev.map((v) =>
            v.id === activeVersion.id
              ? { ...v, rowVersion: nextRv, approvalStatus: 'DRAFT', rejectionReason: null }
              : v
          )
        );
        setFeedback({
          tone: 'success',
          text: `Saved ${activeVersion.versionLabel} to Neon PostgreSQL.`,
        });
      }
      router.refresh();
    } catch {
      setFeedback({ tone: 'error', text: 'Network error while saving costing version.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleApprovalDecision(
    decision: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'REVISION_REQUESTED',
    reasonText?: string
  ) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/costings/${sheetId}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          versionId: activeVersion.id,
          decision,
          rejectionReason: reasonText,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({ tone: 'error', text: data.error ?? 'Action rejected by server.' });
        return;
      }

      const nextStatus: ApprovalStatus =
        decision === 'SUBMIT'
          ? 'PENDING_APPROVAL'
          : decision === 'APPROVE'
            ? 'APPROVED'
            : decision === 'REJECT'
              ? 'REJECTED'
              : 'REVISION_REQUESTED';

      setVersions((prev) =>
        prev.map((v) =>
          v.id === activeVersion.id
            ? {
                ...v,
                approvalStatus: nextStatus,
                isLocked: decision === 'APPROVE',
                approvedByName: decision === 'APPROVE' ? currentUser.name : v.approvedByName,
                rejectionReason: reasonText ?? null,
              }
            : v
        )
      );

      setComments((prev) => [
        {
          id: `cmt-${Date.now()}`,
          kind:
            decision === 'SUBMIT'
              ? 'SUBMITTED'
              : decision === 'APPROVE'
                ? 'APPROVED'
                : decision,
          body:
            reasonText ??
            (decision === 'APPROVE'
              ? `Approved and locked ${activeVersion.versionLabel}.`
              : `Submitted ${activeVersion.versionLabel} for approval review.`),
          createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
          authorName: currentUser.name,
          authorRole: currentUser.role,
          versionLabel: activeVersion.versionLabel,
        },
        ...prev,
      ]);

      setDecisionPrompt(null);
      setDecisionReason('');
      setFeedback({
        tone: 'success',
        text:
          decision === 'APPROVE'
            ? `${activeVersion.versionLabel} approved and locked by ${currentUser.name}.`
            : decision === 'SUBMIT'
              ? `Submitted ${activeVersion.versionLabel} for approval.`
              : `Recorded ${decision.replaceAll('_', ' ')} reason on ${activeVersion.versionLabel}.`,
      });
      router.refresh();
    } catch {
      setFeedback({ tone: 'error', text: 'Network error while updating approval status.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    const text = newComment.trim();
    if (!text) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/costings/${sheetId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ costingVersionId: activeVersion.id, body: text }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({ tone: 'error', text: data.error ?? 'Failed to add comment.' });
        return;
      }
      setComments((prev) => [
        {
          id: `cmt-${Date.now()}`,
          kind: 'NOTE',
          body: text,
          createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
          authorName: currentUser.name,
          authorRole: currentUser.role,
          versionLabel: activeVersion.versionLabel,
        },
        ...prev,
      ]);
      setNewComment('');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateQuoteLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/costings/${sheetId}/quote-links`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          costingVersionId: activeVersion.id,
          expiresInDays: shareDays,
          deliveryTerms: shareDeliveryTerms,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        quoteLink?: {
          id: string;
          token: string;
          deliveryTerms: string | null;
          recipientEmail: string | null;
          expiresAt: string;
        };
      };
      if (!res.ok || !data.quoteLink) {
        setFeedback({ tone: 'error', text: data.error ?? 'Unable to create buyer quote link.' });
        return;
      }

      setQuoteLinks((prev) => [
        {
          id: data.quoteLink!.id,
          token: data.quoteLink!.token,
          versionLabel: activeVersion.versionLabel,
          fobPrice: calculations?.summary.fobPerPieceUsd ?? 0,
          deliveryTerms: data.quoteLink!.deliveryTerms,
          recipientEmail: data.quoteLink!.recipientEmail,
          expiresAt: data.quoteLink!.expiresAt.slice(0, 10),
          revokedAt: null,
          viewCount: 0,
        },
        ...prev,
      ]);
      setFeedback({
        tone: 'success',
        text: `Generated expiring buyer quote link for ${activeVersion.versionLabel}.`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeLink(linkId: string) {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/costings/${sheetId}/quote-links?linkId=${encodeURIComponent(linkId)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setQuoteLinks((prev) =>
          prev.map((l) =>
            l.id === linkId ? { ...l, revokedAt: new Date().toISOString().slice(0, 10) } : l
          )
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoPersonaSwitch(email: string) {
    setBusy(true);
    try {
      const res = await fetch('/api/auth/demo-switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        setFeedback({ tone: 'error', text: d.error ?? 'Unable to switch persona.' });
        return;
      }
      router.refresh();
      window.location.reload();
    } finally {
      setBusy(false);
    }
  }

  function handleQuickFillTrim() {
    const mat = trimCatalog.find((m) => m.id === quickTrimMaterialId);
    if (!mat) return;
    updateLocalVersion((v) => ({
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

  function copyShareUrl(token: string) {
    const url = `${window.location.origin}/quote/${token}`;
    navigator.clipboard?.writeText(url);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  }

  return (
    <AppShell
      title={`Costing Workbench — ${styleNumber}`}
      subtitle={`${styleName} • ${buyerName} (${season})`}
      activeRoleLabel={currentUser.role}
      userName={currentUser.name}
      orgLabel={organizationName}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {isDemoMode && demoPersonas.length > 0 ? (
            <select
              aria-label="Demo Persona Switcher"
              disabled={busy}
              value={currentUser.email}
              onChange={(e) => handleDemoPersonaSwitch(e.target.value)}
              className="cursor-pointer rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 transition-colors hover:border-amber-400 focus:outline-none dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:border-amber-700"
            >
              {demoPersonas.map((u) => (
                <option key={u.id} value={u.email}>
                  Act as (Demo): {u.name} ({u.role.replaceAll('_', ' ')})
                </option>
              ))}
            </select>
          ) : null}

          <select
            aria-label="Costing Version"
            value={activeVersion.id}
            onChange={(e) => {
              setActiveVersionId(e.target.value);
              setFeedback(null);
            }}
            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.versionLabel} ({v.approvalStatus.replaceAll('_', ' ')})
              </option>
            ))}
          </select>

          {!readOnly ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSaveOrBranch('update_draft')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-all duration-150 hover:bg-slate-800 hover:shadow-xs disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              <Save className="h-3.5 w-3.5" />
              Save Draft
            </button>
          ) : null}

          <button
            type="button"
            disabled={busy}
            onClick={() => handleSaveOrBranch('create_version')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
          >
            <CopyPlus className="h-3.5 w-3.5" />
            New Revision
          </button>
        </div>
      }
    >
      {feedback ? (
        <div
          className={`mb-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm transition-colors ${
            feedback.tone === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200'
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
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200">
          <div className="flex items-center gap-2 font-medium">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Version {activeVersion.versionLabel} is APPROVED and locked. Direct edits are
              blocked; click <strong>New Revision</strong> to branch an editable draft.
            </span>
          </div>
          <StatusBadge label="LOCKED" />
        </div>
      ) : null}

      {activeVersion.rejectionReason ? (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          <span className="font-bold uppercase tracking-wider block">
            Latest {activeVersion.approvalStatus.replaceAll('_', ' ')} Reason
          </span>
          <p className="mt-1 text-sm">{activeVersion.rejectionReason}</p>
        </div>
      ) : null}

      {/* Mobile & Tablet Sticky Live Summary Bar (< 1024px) */}
      <div className="lg:hidden sticky top-14 md:top-0 z-20 mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-white shadow-md dark:border dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center gap-3">
          <div>
            <span className="block text-[10px] uppercase tracking-wider text-slate-400">FOB / pc</span>
            <span className="text-base font-bold tabular-nums">
              {formatUsd(calculations.summary.fobPerPieceUsd)}
            </span>
          </div>
          <div className="h-6 w-px bg-slate-700" />
          <div>
            <span className="block text-[10px] uppercase tracking-wider text-slate-400">Margin</span>
            <span className="text-sm font-semibold text-emerald-400 tabular-nums">
              {calculations.summary.netMarginPct.toFixed(2)}%
            </span>
          </div>
        </div>
        <span className="rounded-full bg-slate-800 border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 tabular-nums">
          FX {activeVersion.exchangeRate} BDT/USD
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start pb-20 lg:pb-0">
        <div className="lg:col-span-8 space-y-6">
          {/* Tabs Container */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden transition-colors dark:border-slate-800 dark:bg-slate-900">
            <div className="flex overflow-x-auto border-b border-slate-200 bg-slate-50 px-3 pt-2 gap-1 dark:border-slate-800 dark:bg-slate-950">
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
                  className={`cursor-pointer whitespace-nowrap rounded-t-lg px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-all duration-150 ${
                    activeTab === tabKey
                      ? 'border-indigo-600 bg-white text-indigo-700 dark:border-indigo-400 dark:bg-slate-900 dark:text-indigo-300'
                      : 'border-transparent text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900/60 dark:hover:text-slate-100'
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
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Style Name
                    </span>
                    <input
                      type="text"
                      value={styleName}
                      onChange={(e) => setStyleName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Season</span>
                    <input
                      type="text"
                      value={season}
                      onChange={(e) => setSeason(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Order Quantity (pcs)
                    </span>
                    <input
                      type="number"
                      value={orderQuantity}
                      onChange={(e) => setOrderQuantity(Math.max(1, Number(e.target.value)))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      FX Rate (BDT / USD)
                    </span>
                    <input
                      type="number"
                      value={activeVersion.exchangeRate}
                      onChange={(e) =>
                        updateLocalVersion((v) => ({
                          ...v,
                          exchangeRate: Math.max(1, Number(e.target.value)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Commercial Cost (%)
                    </span>
                    <input
                      type="number"
                      step="0.25"
                      value={activeVersion.commercialCostPct}
                      onChange={(e) =>
                        updateLocalVersion((v) => ({
                          ...v,
                          commercialCostPct: Math.max(0, Number(e.target.value)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Profit Margin (%)
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      value={activeVersion.profitMarginPct}
                      onChange={(e) =>
                        updateLocalVersion((v) => ({
                          ...v,
                          profitMarginPct: Math.max(0, Number(e.target.value)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Buyer Target FOB ($/pc)
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      value={activeVersion.targetFobUsd}
                      onChange={(e) =>
                        updateLocalVersion((v) => ({
                          ...v,
                          targetFobUsd: Math.max(0.01, Number(e.target.value)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                    />
                  </label>
                  <label className="block text-xs sm:col-span-2">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Version Change Reason
                    </span>
                    <input
                      type="text"
                      value={activeVersion.changeReason}
                      onChange={(e) =>
                        updateLocalVersion((v) => ({ ...v, changeReason: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                    />
                  </label>
                </div>
              ) : null}

              {activeTab === 'FABRIC' ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                      Fabric Consumption Lines (Direct, Knit kg/dz, Woven yds/dz)
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateLocalVersion((v) => ({
                          ...v,
                          fabrics: [
                            ...v.fabrics,
                            {
                              id: `fab-${Date.now()}`,
                              masterMaterialId: null,
                              name: '220 GSM 1x1 Cotton Lycra Rib',
                              placement: 'Neck Rib',
                              composition: '95% Cotton / 5% Elastane',
                              gsm: 220,
                              unit: 'KG',
                              mode: 'KNIT',
                              consumptionPerPc: 0.0177,
                              bodyLength: 14,
                              sleeveLength: 0,
                              lengthAllowance: 2,
                              halfChest: 22,
                              chestAllowance: 2,
                              fabricWidthInch: 48,
                              wastagePct: 5,
                              unitPrice: 6.1,
                            },
                          ],
                        }))
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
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
                        className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {fab.name} ({fab.placement})
                            </span>
                            <select
                              value={fab.mode}
                              onChange={(e) => {
                                const nextMode = e.target.value as 'DIRECT' | 'KNIT' | 'WOVEN';
                                updateLocalVersion((v) => ({
                                  ...v,
                                  fabrics: v.fabrics.map((item) =>
                                    item.id === fab.id ? { ...item, mode: nextMode } : item
                                  ),
                                }));
                              }}
                              className="cursor-pointer rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                            >
                              <option value="DIRECT">Direct Cons/pc</option>
                              <option value="KNIT">Knit Formula (kg/dz)</option>
                              <option value="WOVEN">Woven Formula (yds/dz)</option>
                            </select>
                          </div>

                          <div className="flex items-center gap-3 text-xs">
                            <span className="font-semibold text-indigo-700 tabular-nums dark:text-indigo-400">
                              {line.qtyPerDozen.toFixed(4)} {line.unitLabel} •{' '}
                              {formatUsd(line.costPerDozen)}/dz
                            </span>
                            {activeVersion.fabrics.length > 1 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  updateLocalVersion((v) => ({
                                    ...v,
                                    fabrics: v.fabrics.filter((item) => item.id !== fab.id),
                                  }))
                                }
                                className="cursor-pointer text-rose-600 transition-colors hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-300"
                                aria-label="Remove fabric line"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            ) : null}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {fab.mode === 'DIRECT' ? (
                            <label className="text-xs">
                              <span className="text-slate-600 dark:text-slate-400">
                                Net Cons/pc ({fab.unit})
                              </span>
                              <input
                                type="number"
                                step="0.001"
                                value={fab.consumptionPerPc}
                                onChange={(e) =>
                                  updateLocalVersion((v) => ({
                                    ...v,
                                    fabrics: v.fabrics.map((item) =>
                                      item.id === fab.id
                                        ? {
                                            ...item,
                                            consumptionPerPc: Math.max(0, Number(e.target.value)),
                                          }
                                        : item
                                    ),
                                  }))
                                }
                                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                              />
                            </label>
                          ) : (
                            <>
                              <label className="text-xs">
                                <span className="text-slate-600 dark:text-slate-400">
                                  Body Len (cm)
                                </span>
                                <input
                                  type="number"
                                  value={fab.bodyLength}
                                  onChange={(e) =>
                                    updateLocalVersion((v) => ({
                                      ...v,
                                      fabrics: v.fabrics.map((item) =>
                                        item.id === fab.id
                                          ? {
                                              ...item,
                                              bodyLength: Math.max(0, Number(e.target.value)),
                                            }
                                          : item
                                      ),
                                    }))
                                  }
                                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                                />
                              </label>
                              {fab.mode === 'KNIT' ? (
                                <label className="text-xs">
                                  <span className="text-slate-600 dark:text-slate-400">
                                    Sleeve Len (cm)
                                  </span>
                                  <input
                                    type="number"
                                    value={fab.sleeveLength}
                                    onChange={(e) =>
                                      updateLocalVersion((v) => ({
                                        ...v,
                                        fabrics: v.fabrics.map((item) =>
                                          item.id === fab.id
                                            ? {
                                                ...item,
                                                sleeveLength: Math.max(0, Number(e.target.value)),
                                              }
                                            : item
                                        ),
                                      }))
                                    }
                                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                                  />
                                </label>
                              ) : (
                                <label className="text-xs">
                                  <span className="text-slate-600 dark:text-slate-400">
                                    Width (inch)
                                  </span>
                                  <input
                                    type="number"
                                    value={fab.fabricWidthInch}
                                    onChange={(e) =>
                                      updateLocalVersion((v) => ({
                                        ...v,
                                        fabrics: v.fabrics.map((item) =>
                                          item.id === fab.id
                                            ? {
                                                ...item,
                                                fabricWidthInch: Math.max(1, Number(e.target.value)),
                                              }
                                            : item
                                        ),
                                      }))
                                    }
                                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                                  />
                                </label>
                              )}
                              <label className="text-xs">
                                <span className="text-slate-600 dark:text-slate-400">
                                  Half Chest (cm)
                                </span>
                                <input
                                  type="number"
                                  value={fab.halfChest}
                                  onChange={(e) =>
                                    updateLocalVersion((v) => ({
                                      ...v,
                                      fabrics: v.fabrics.map((item) =>
                                        item.id === fab.id
                                          ? {
                                              ...item,
                                              halfChest: Math.max(0, Number(e.target.value)),
                                            }
                                          : item
                                      ),
                                    }))
                                  }
                                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                                />
                              </label>
                            </>
                          )}

                          <label className="text-xs">
                            <span className="text-slate-600 dark:text-slate-400">Wastage (%)</span>
                            <input
                              type="number"
                              step="0.5"
                              value={fab.wastagePct}
                              onChange={(e) =>
                                updateLocalVersion((v) => ({
                                  ...v,
                                  fabrics: v.fabrics.map((item) =>
                                    item.id === fab.id
                                      ? { ...item, wastagePct: Math.max(0, Number(e.target.value)) }
                                      : item
                                  ),
                                }))
                              }
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                            />
                          </label>

                          <label className="text-xs">
                            <span className="text-slate-600 dark:text-slate-400">
                              Unit Rate ($)
                            </span>
                            <input
                              type="number"
                              step="0.1"
                              value={fab.unitPrice}
                              onChange={(e) =>
                                updateLocalVersion((v) => ({
                                  ...v,
                                  fabrics: v.fabrics.map((item) =>
                                    item.id === fab.id
                                      ? { ...item, unitPrice: Math.max(0, Number(e.target.value)) }
                                      : item
                                  ),
                                }))
                              }
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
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
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Master Material Quick-Fill:
                      </span>
                      <select
                        value={quickTrimMaterialId}
                        onChange={(e) => setQuickTrimMaterialId(e.target.value)}
                        className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                      >
                        {trimCatalog.map((mat) => (
                          <option key={mat.id} value={mat.id}>
                            {mat.sku} — {mat.name} ({formatUsd(mat.unitPrice, 3)}/{mat.unit})
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleQuickFillTrim}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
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
                          className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-3 transition-colors hover:border-slate-300 sm:grid-cols-12 sm:items-center dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700"
                        >
                          <div className="sm:col-span-4">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {trim.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {trim.category} • Unit: {trim.unit}
                            </p>
                          </div>
                          <label className="sm:col-span-2 text-xs">
                            <span className="text-slate-500 dark:text-slate-400">Cons/pc</span>
                            <input
                              type="number"
                              step="0.01"
                              value={trim.consumptionPerPc}
                              onChange={(e) =>
                                updateLocalVersion((v) => ({
                                  ...v,
                                  trims: v.trims.map((item) =>
                                    item.id === trim.id
                                      ? {
                                          ...item,
                                          consumptionPerPc: Math.max(0, Number(e.target.value)),
                                        }
                                      : item
                                  ),
                                }))
                              }
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                            />
                          </label>
                          <label className="sm:col-span-2 text-xs">
                            <span className="text-slate-500 dark:text-slate-400">Wastage %</span>
                            <input
                              type="number"
                              step="0.5"
                              value={trim.wastagePct}
                              onChange={(e) =>
                                updateLocalVersion((v) => ({
                                  ...v,
                                  trims: v.trims.map((item) =>
                                    item.id === trim.id
                                      ? { ...item, wastagePct: Math.max(0, Number(e.target.value)) }
                                      : item
                                  ),
                                }))
                              }
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                            />
                          </label>
                          <label className="sm:col-span-2 text-xs">
                            <span className="text-slate-500 dark:text-slate-400">Rate ($)</span>
                            <input
                              type="number"
                              step="0.005"
                              value={trim.unitPrice}
                              onChange={(e) =>
                                updateLocalVersion((v) => ({
                                  ...v,
                                  trims: v.trims.map((item) =>
                                    item.id === trim.id
                                      ? { ...item, unitPrice: Math.max(0, Number(e.target.value)) }
                                      : item
                                  ),
                                }))
                              }
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                            />
                          </label>
                          <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2">
                            <span className="text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                              {formatUsd(line.costPerPc, 4)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateLocalVersion((v) => ({
                                  ...v,
                                  trims: v.trims.filter((item) => item.id !== trim.id),
                                }))
                              }
                              className="cursor-pointer text-rose-600 transition-colors hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-300"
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
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                    <label className="text-xs">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        SMV (Minutes)
                      </span>
                      <input
                        type="number"
                        step="0.1"
                        value={activeVersion.smv}
                        onChange={(e) =>
                          updateLocalVersion((v) => ({
                            ...v,
                            smv: Math.max(0.1, Number(e.target.value)),
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                      />
                    </label>
                    <label className="text-xs">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Cost / Min (BDT)
                      </span>
                      <input
                        type="number"
                        step="0.25"
                        value={activeVersion.cpmBdt}
                        onChange={(e) =>
                          updateLocalVersion((v) => ({
                            ...v,
                            cpmBdt: Math.max(0, Number(e.target.value)),
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                      />
                    </label>
                    <label className="text-xs">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Line Efficiency (%)
                      </span>
                      <input
                        type="number"
                        value={activeVersion.efficiencyPct}
                        onChange={(e) =>
                          updateLocalVersion((v) => ({
                            ...v,
                            efficiencyPct: Math.max(1, Number(e.target.value)),
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                      />
                    </label>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                        Wash, Print, Embroidery &amp; Other Costs
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          updateLocalVersion((v) => ({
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
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Other Cost
                      </button>
                    </div>
                    {activeVersion.otherCosts.map((oc) => (
                      <div
                        key={oc.id}
                        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 p-3 transition-colors hover:border-slate-300 sm:grid-cols-12 sm:items-center dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700"
                      >
                        <input
                          type="text"
                          value={oc.category}
                          onChange={(e) =>
                            updateLocalVersion((v) => ({
                              ...v,
                              otherCosts: v.otherCosts.map((item) =>
                                item.id === oc.id ? { ...item, category: e.target.value } : item
                              ),
                            }))
                          }
                          className="sm:col-span-4 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                        />
                        <input
                          type="text"
                          value={oc.description}
                          onChange={(e) =>
                            updateLocalVersion((v) => ({
                              ...v,
                              otherCosts: v.otherCosts.map((item) =>
                                item.id === oc.id ? { ...item, description: e.target.value } : item
                              ),
                            }))
                          }
                          className="sm:col-span-5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-600 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600"
                        />
                        <div className="sm:col-span-3 flex items-center gap-2">
                          <input
                            type="number"
                            step="0.01"
                            value={oc.amountPerPc}
                            onChange={(e) =>
                              updateLocalVersion((v) => ({
                                ...v,
                                otherCosts: v.otherCosts.map((item) =>
                                  item.id === oc.id
                                    ? { ...item, amountPerPc: Math.max(0, Number(e.target.value)) }
                                    : item
                                ),
                              }))
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateLocalVersion((v) => ({
                                ...v,
                                otherCosts: v.otherCosts.filter((item) => item.id !== oc.id),
                              }))
                            }
                            className="cursor-pointer text-rose-600 transition-colors hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-300"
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
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Order Size Assortment ({orderQuantity.toLocaleString()} pcs total)
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {sizeRatios.map((sr) => {
                      const qty = Math.round((sr.ratio / totalRatioSum) * orderQuantity);
                      return (
                        <div
                          key={sr.sizeCode}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {sr.sizeCode}
                            </span>
                            <span className="text-xs font-semibold text-indigo-700 tabular-nums dark:text-indigo-400">
                              {qty.toLocaleString()} pcs
                            </span>
                          </div>
                          <label className="block text-xs text-slate-600 dark:text-slate-400">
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
                              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 tabular-nums transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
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

          {/* Buyer Quote Share Link Manager */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 transition-colors dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Expiring Buyer Quotation Share Links
                </h3>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Hides CM, profit margin &amp; wastage; exposes approved FOB, size ratios &amp; terms
              </span>
            </div>

            {activeVersion.approvalStatus === 'APPROVED' ? (
              <form
                onSubmit={handleCreateQuoteLink}
                className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <label className="sm:col-span-6 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Delivery &amp; Incoterms
                  </span>
                  <input
                    type="text"
                    value={shareDeliveryTerms}
                    onChange={(e) => setShareDeliveryTerms(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                  />
                </label>
                <label className="sm:col-span-3 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Expires In
                  </span>
                  <select
                    value={shareDays}
                    onChange={(e) => setShareDays(Number(e.target.value))}
                    className="mt-1 w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-slate-600"
                  >
                    <option value={7}>7 days</option>
                    <option value={14}>14 days</option>
                    <option value={30}>30 days</option>
                  </select>
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="sm:col-span-3 inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Create Share Link
                </button>
              </form>
            ) : (
              <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-400">
                Switch to an <strong className="text-slate-800 dark:text-slate-200">APPROVED</strong>{' '}
                version (e.g., v1.0) to generate an external buyer quotation link.
              </p>
            )}

            {quoteLinks.length > 0 ? (
              <div className="space-y-2">
                {quoteLinks.map((lnk) => (
                  <div
                    key={lnk.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {lnk.versionLabel} • {formatUsd(lnk.fobPrice)}/pc
                        </span>
                        <StatusBadge
                          label={lnk.revokedAt ? 'Revoked' : `Expires ${lnk.expiresAt}`}
                          tone={lnk.revokedAt ? 'rose' : 'emerald'}
                        />
                        <span className="text-slate-500 tabular-nums dark:text-slate-400">
                          {lnk.viewCount} views
                        </span>
                      </div>
                      <p className="text-slate-500 mt-0.5 dark:text-slate-400">
                        {lnk.deliveryTerms}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/quote/${lnk.token}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Preview
                      </Link>
                      <button
                        type="button"
                        onClick={() => copyShareUrl(lnk.token)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {copiedToken === lnk.token ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copy URL
                          </>
                        )}
                      </button>
                      {!lnk.revokedAt ? (
                        <button
                          type="button"
                          onClick={() => handleRevokeLink(lnk.id)}
                          className="cursor-pointer rounded border border-rose-200 bg-rose-50 px-2.5 py-1 font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/60"
                        >
                          Revoke
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {/* Rejection & Comment Audit Trail */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 transition-colors dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Approval, Rejection &amp; Comment History
              </h3>
            </div>

            <form onSubmit={handleAddComment} className="flex gap-2">
              <input
                type="text"
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Add costing review note or buyer feedback..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
              />
              <button
                type="submit"
                disabled={busy || !newComment.trim()}
                className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                Post Note
              </button>
            </form>

            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {comments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No comments or review history yet.
                </p>
              ) : (
                comments.map((c) => (
                  <div
                    key={c.id}
                    className={`rounded-lg border p-3 text-xs transition-colors ${
                      c.kind === 'REJECTED' || c.kind === 'REVISION_REQUESTED'
                        ? 'border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/40'
                        : c.kind === 'APPROVED'
                          ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/40'
                          : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {c.authorName}
                        </span>
                        <StatusBadge label={c.kind} />
                        {c.versionLabel ? (
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {c.versionLabel}
                          </span>
                        ) : null}
                      </div>
                      <span className="tabular-nums text-slate-400 dark:text-slate-500">
                        {c.createdAt}
                      </span>
                    </div>
                    <p className="mt-1.5 text-slate-800 dark:text-slate-200">{c.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Sticky Live Summary & Approval Controls */}
        <aside className="lg:col-span-4 lg:sticky lg:top-6 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 transition-colors dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Live Cost Summary ({activeVersion.versionLabel})
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Created by {activeVersion.createdByName}
                </p>
              </div>
              <StatusBadge label={activeVersion.approvalStatus} />
            </div>

            <div className="space-y-2.5 text-sm border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Fabric / pc</span>
                <span className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatUsd(calculations.fabricCostPerPcUsd, 4)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Trims / pc</span>
                <span className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatUsd(calculations.trimsCostPerPcUsd, 4)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  CM / pc ({formatBdt(calculations.cm.cmPerPieceBdt)})
                </span>
                <span className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatUsd(calculations.cm.cmPerPieceUsd ?? 0, 4)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Other Costs / pc</span>
                <span className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatUsd(calculations.otherCostPerPcUsd, 4)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Total Cost / Dozen</span>
                <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {formatUsd(calculations.summary.totalDozenCostUsd)} (
                  {formatBdt(calculations.summary.totalDozenCostBdt, 0)})
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>Order Total ({orderQuantity.toLocaleString()} pcs)</span>
                <span className="font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatUsd(calculations.orderTotalUsd)}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-900 p-4 text-white dark:border dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Quoted FOB / pc
                </span>
                <span className="text-2xl font-bold tabular-nums">
                  {formatUsd(calculations.summary.fobPerPieceUsd)}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-300 tabular-nums">
                <span>{formatBdt(calculations.summary.fobPerPieceBdt)} / pc</span>
                <span>Net Margin: {calculations.summary.netMarginPct.toFixed(2)}%</span>
              </div>
            </div>

            <div
              className={`rounded-xl border p-3.5 text-xs transition-colors ${
                calculations.reverse.isProfitable
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>Reverse Target FOB ({formatUsd(activeVersion.targetFobUsd)})</span>
                <span className="tabular-nums">
                  {calculations.reverse.netMarginPct.toFixed(2)}% Margin
                </span>
              </div>
              <p className="mt-1 tabular-nums">
                Net per pc: {formatUsd(calculations.reverse.netMarginAmountPerPieceUsd, 4)} (
                {formatBdt(calculations.reverse.netMarginAmountPerPieceBdt)})
              </p>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-2 dark:border-slate-800">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Maker-Checker Approval Controls
              </p>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleApprovalDecision('SUBMIT')}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <Send className="h-3.5 w-3.5" />
                  Submit for Approval
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleApprovalDecision('APPROVE')}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve &amp; Lock
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setDecisionPrompt('REJECT')}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition-all duration-150 hover:bg-rose-700 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject / Revise
                  </button>
                </div>
              </div>

              {decisionPrompt ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2.5 mt-2 dark:border-rose-900/60 dark:bg-rose-950/50">
                  <div className="flex items-center justify-between text-xs font-bold text-rose-900 dark:text-rose-200">
                    <span>Required Decision Reason</span>
                    <select
                      value={decisionPrompt}
                      onChange={(e) =>
                        setDecisionPrompt(e.target.value as 'REJECT' | 'REVISION_REQUESTED')
                      }
                      className="cursor-pointer rounded border border-rose-300 bg-white px-2 py-0.5 text-[11px] text-slate-900 dark:border-rose-800 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="REJECT">Reject</option>
                      <option value="REVISION_REQUESTED">Request Revision</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    placeholder="Explain target FOB, wastage, or SMV discrepancy..."
                    className="w-full rounded-lg border border-rose-300 bg-white p-2 text-xs text-slate-900 focus:outline-none dark:border-rose-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy || decisionReason.trim().length < 3}
                      onClick={() => handleApprovalDecision(decisionPrompt, decisionReason)}
                      className="flex-1 cursor-pointer rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-50"
                    >
                      Confirm Decision
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDecisionPrompt(null);
                        setDecisionReason('');
                      }}
                      className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile & Tablet Bottom Sticky Action Bar (< 1024px) */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur px-4 py-2.5 flex items-center justify-between gap-2 transition-colors dark:border-slate-800 dark:bg-slate-900/95">
        {!readOnly ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSaveOrBranch('update_draft')}
            className="flex-1 inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            <Save className="h-3.5 w-3.5" />
            Save Draft
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSaveOrBranch('create_version')}
            className="flex-1 inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
          >
            <CopyPlus className="h-3.5 w-3.5" />
            New Revision
          </button>
        )}
        <button
          type="button"
          disabled={busy || readOnly}
          onClick={() => handleApprovalDecision('SUBMIT')}
          className="flex-1 inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <Send className="h-3.5 w-3.5" />
          Submit
        </button>
        <Link
          href="/dashboard/reports"
          className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Export
        </Link>
      </div>
    </AppShell>
  );
}
