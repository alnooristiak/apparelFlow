'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Eye,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { AppShell } from './AppShell';
import { MetricCard } from './MetricCard';
import { StatusBadge } from './StatusBadge';
import { formatUsd } from '../lib/costingEngine';
import { SECTION_KEYS, type SectionKey } from '../lib/permissions';

export interface SuperAdminOrgRow {
  id: string;
  name: string;
  slug: string;
  code: string | null;
  isActive: boolean;
  planTier: 'STARTER' | 'GROWTH' | 'ENTERPRISE';
  subscriptionStatus: string;
  maxUsers: number;
  maxCostingSheets: number;
  activeUsers: number;
  costingSheetsCount: number;
  allowedSections: SectionKey[];
}

export interface SuperAdminAuditRow {
  id: string;
  timestamp: string;
  organizationSlug: string;
  action: string;
  summary: string;
}

export interface SuperAdminPreviewData {
  costingSheets: Array<{
    styleNumber: string;
    versionLabel: string;
    fobPrice: number;
    approvalStatus: string;
  }>;
  materials: Array<{ sku: string; name: string; unitPrice: number; unit: string }>;
  users: Array<{ id: string; name: string; role: string }>;
}

const SECTION_LABELS: Record<SectionKey, string> = {
  costing: 'Costing',
  approvals: 'Approvals',
  inventory: 'Inventory',
  techpacks: 'Tech Packs',
  buyers: 'Buyers',
  reports: 'Reports',
  admin: 'Team & Admin',
};

const ACTION_LABELS: Record<string, string> = {
  CREATE: 'Provisioned',
  UPDATE: 'Inspection',
  PERMISSION_CHANGE: 'Access Updated',
  APPROVE: 'Approved',
  REJECT: 'Rejected',
  SUBMIT_APPROVAL: 'Submitted',
  EXPORT_PDF: 'Quote Export',
  DELETE: 'Deleted',
};

export function SuperAdminConsoleClient({
  userName,
  initialOrganizations,
  initialAuditLogs,
  previewByOrgId,
}: {
  userName: string;
  initialOrganizations: SuperAdminOrgRow[];
  initialAuditLogs: SuperAdminAuditRow[];
  previewByOrgId: Record<string, SuperAdminPreviewData>;
}) {
  const [organizations, setOrganizations] = useState<SuperAdminOrgRow[]>(initialOrganizations);
  const [selectedOrgId, setSelectedOrgId] = useState<string>(
    initialOrganizations[0]?.id ?? ''
  );
  const [inspectedSection, setInspectedSection] = useState<SectionKey>('costing');
  const [auditLogs, setAuditLogs] = useState<SuperAdminAuditRow[]>(initialAuditLogs);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyOrgId, setBusyOrgId] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newPlan, setNewPlan] = useState<'STARTER' | 'GROWTH' | 'ENTERPRISE'>('GROWTH');
  const [grantOnCreate, setGrantOnCreate] = useState(false);

  const selectedOrg = useMemo(
    () => organizations.find((o) => o.id === selectedOrgId) ?? organizations[0],
    [organizations, selectedOrgId]
  );

  const platformMetrics = useMemo(() => {
    const activeCount = organizations.filter((o) => o.isActive).length;
    const totalSeats = organizations.reduce((s, o) => s + o.activeUsers, 0);
    const totalSheets = organizations.reduce((s, o) => s + o.costingSheetsCount, 0);
    return { activeCount, totalSeats, totalSheets };
  }, [organizations]);

  function prependAudit(orgSlug: string, action: string, summary: string) {
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setAuditLogs((prev) => [
      {
        id: `aud-${Date.now()}-${prev.length}`,
        timestamp: stamp,
        organizationSlug: orgSlug,
        action,
        summary,
      },
      ...prev,
    ]);
  }

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newSlug.trim()) return;
    setErrorMsg(null);

    try {
      const res = await fetch('/api/super-admin/organizations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          slug: newSlug.trim().toLowerCase().replace(/\s+/g, '-'),
          planTier: newPlan,
          isActive: grantOnCreate,
          subscriptionStatus: grantOnCreate ? 'ACTIVE' : 'TRIAL',
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        organization?: {
          id: string;
          name: string;
          slug: string;
          code: string | null;
          isActive: boolean;
          allowedSectionsJson: SectionKey[];
        };
        subscription?: {
          plan: 'STARTER' | 'GROWTH' | 'ENTERPRISE';
          status: string;
          maxUsers: number;
          maxCostingSheets: number;
        };
      };

      if (!res.ok || !data.organization || !data.subscription) {
        setErrorMsg(data.error ?? 'Failed to provision organization.');
        return;
      }

      const created: SuperAdminOrgRow = {
        id: data.organization.id,
        name: data.organization.name,
        slug: data.organization.slug,
        code: data.organization.code,
        isActive: data.organization.isActive,
        planTier: data.subscription.plan,
        subscriptionStatus: data.subscription.status,
        maxUsers: data.subscription.maxUsers,
        maxCostingSheets: data.subscription.maxCostingSheets,
        activeUsers: 0,
        costingSheetsCount: 0,
        allowedSections: data.organization.allowedSectionsJson,
      };
      setOrganizations((prev) => [created, ...prev]);
      setSelectedOrgId(created.id);
      prependAudit(
        created.slug,
        'CREATE',
        `Provisioned ${created.name} (${created.planTier}, access=${created.isActive ? 'Active' : 'Pre-Access'})`
      );
      setNewName('');
      setNewSlug('');
    } catch {
      setErrorMsg('Network error while creating organization.');
    }
  }

  async function toggleCustomerAccess(org: SuperAdminOrgRow) {
    setErrorMsg(null);
    setBusyOrgId(org.id);
    const nextActive = !org.isActive;
    try {
      const res = await fetch(`/api/super-admin/organizations/${org.id}/access`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isActive: nextActive,
          subscriptionStatus: nextActive ? 'ACTIVE' : 'SUSPENDED',
          reason: `${nextActive ? 'Granted' : 'Suspended'} customer access for ${org.name}`,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed to update access.');
        return;
      }

      setOrganizations((prev) =>
        prev.map((row) =>
          row.id === org.id
            ? {
                ...row,
                isActive: nextActive,
                subscriptionStatus: nextActive ? 'ACTIVE' : 'SUSPENDED',
              }
            : row
        )
      );
      prependAudit(
        org.slug,
        'PERMISSION_CHANGE',
        `${nextActive ? 'Granted' : 'Suspended'} customer access for ${org.name}`
      );
    } finally {
      setBusyOrgId(null);
    }
  }

  async function toggleSectionAccess(org: SuperAdminOrgRow, section: SectionKey) {
    setErrorMsg(null);
    setBusyOrgId(org.id);
    const has = org.allowedSections.includes(section);
    const nextSections = has
      ? org.allowedSections.filter((s) => s !== section)
      : [...org.allowedSections, section];

    try {
      const res = await fetch(`/api/super-admin/organizations/${org.id}/access`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          allowedSectionsJson: nextSections,
          reason: `${has ? 'Disabled' : 'Enabled'} '${SECTION_LABELS[section]}' (${org.isActive ? 'post-access' : 'pre-access'})`,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed to update module access.');
        return;
      }

      setOrganizations((prev) =>
        prev.map((row) =>
          row.id === org.id ? { ...row, allowedSections: nextSections } : row
        )
      );
      prependAudit(
        org.slug,
        'PERMISSION_CHANGE',
        `${has ? 'Disabled' : 'Enabled'} ${SECTION_LABELS[section]} (${org.isActive ? 'post-access' : 'pre-access'})`
      );
    } finally {
      setBusyOrgId(null);
    }
  }

  async function handleInspectSection(section: SectionKey) {
    setInspectedSection(section);
    if (!selectedOrg) return;

    try {
      const res = await fetch(
        `/api/super-admin/organizations/${selectedOrg.id}/access?section=${encodeURIComponent(section)}`
      );
      if (res.ok) {
        prependAudit(
          selectedOrg.slug,
          'UPDATE',
          `Read-only inspection of ${SECTION_LABELS[section]} (${selectedOrg.isActive ? 'after' : 'before'} customer access grant)`
        );
      }
    } catch {
      // Keep UI responsive
    }
  }

  const selectedPreview = selectedOrg ? previewByOrgId[selectedOrg.id] : undefined;

  return (
    <AppShell
      title="Platform Super Admin Console"
      subtitle="Provision customer organizations, toggle section gates before or after granting access, and inspect sections read-only with audit logging."
      activeRoleLabel="PLATFORM_SUPER_ADMIN"
      userName={userName}
      orgLabel="ApparelFlow Global Control"
      inspectionNotice={
        selectedOrg
          ? `Inspecting ${selectedOrg.name} (${selectedOrg.isActive ? 'Post-Access' : 'Pre-Access'})`
          : undefined
      }
    >
      {errorMsg ? (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Customer Orgs"
          value={String(organizations.length)}
          subValue={`${platformMetrics.activeCount} with active access`}
          icon={<Building2 className="h-4 w-4" />}
        />
        <MetricCard
          label="Provisioned Seats"
          value={String(platformMetrics.totalSeats)}
          subValue="Across all active tenants"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <MetricCard
          label="Total Costing Sheets"
          value={String(platformMetrics.totalSheets)}
          subValue="Versioned FOB sheets"
          icon={<Lock className="h-4 w-4" />}
        />
        <MetricCard
          label="Audit Events"
          value={String(auditLogs.length)}
          subValue="Super Admin governance trail"
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </section>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          Provision Customer Organization
        </h2>
        <form
          onSubmit={handleCreateOrg}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end"
        >
          <label className="block text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Organization Name</span>
            <input
              type="text"
              required
              placeholder="e.g. Horizon Knit Composite"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Tenant Slug</span>
            <input
              type="text"
              required
              placeholder="e.g. horizon-knit"
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Plan Tier</span>
            <select
              value={newPlan}
              onChange={(e) =>
                setNewPlan(e.target.value as 'STARTER' | 'GROWTH' | 'ENTERPRISE')
              }
              className="mt-1 w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
            >
              <option value="STARTER">Starter (10 seats / 100 sheets)</option>
              <option value="GROWTH">Growth (25 seats / 500 sheets)</option>
              <option value="ENTERPRISE">Enterprise (100 seats / 5,000 sheets)</option>
            </select>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-slate-600">
            <input
              type="checkbox"
              checked={grantOnCreate}
              onChange={(e) => setGrantOnCreate(e.target.checked)}
              className="h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600"
            />
            Grant customer access immediately
          </label>
          <button
            type="submit"
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-all duration-150 hover:bg-indigo-700 hover:shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Create Organization
          </button>
        </form>
      </section>

      <section className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Tenant Organizations &amp; Module Gates
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Click an organization to inspect pre/post access
              </span>
            </div>

            <div className="space-y-4">
              {organizations.map((org) => {
                const isSelected = org.id === selectedOrg?.id;
                const isBusy = busyOrgId === org.id;
                return (
                  <div
                    key={org.id}
                    className={`rounded-xl border p-4 transition-all duration-150 ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/30 shadow-xs dark:border-indigo-500 dark:bg-indigo-950/30'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedOrgId(org.id)}
                            className="cursor-pointer text-left text-sm font-bold text-slate-900 transition-colors hover:text-indigo-700 dark:text-slate-100 dark:hover:text-indigo-400"
                          >
                            {org.name}
                          </button>
                          <StatusBadge label={org.planTier} />
                          <StatusBadge
                            label={org.isActive ? 'Active Access' : 'Pre-Access'}
                            tone={org.isActive ? 'emerald' : 'amber'}
                          />
                        </div>
                        <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          Slug: <span className="font-mono">{org.slug}</span> • Seats:{' '}
                          {org.activeUsers}/{org.maxUsers} • Sheets: {org.costingSheetsCount}/
                          {org.maxCostingSheets}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedOrgId(org.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Inspect
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => toggleCustomerAccess(org)}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-all duration-150 disabled:opacity-50 ${
                            org.isActive
                              ? 'bg-rose-600 hover:bg-rose-700'
                              : 'bg-emerald-600 hover:bg-emerald-700'
                          }`}
                        >
                          {org.isActive ? (
                            <>
                              <Lock className="h-3.5 w-3.5" />
                              Suspend Access
                            </>
                          ) : (
                            <>
                              <Unlock className="h-3.5 w-3.5" />
                              Grant Access
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 dark:text-slate-400">
                        Allowed Modules &amp; Sections
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {SECTION_KEYS.map((section) => {
                          const enabled = org.allowedSections.includes(section);
                          return (
                            <button
                              key={section}
                              type="button"
                              disabled={isBusy}
                              onClick={() => toggleSectionAccess(org, section)}
                              className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-all duration-150 disabled:opacity-50 ${
                                enabled
                                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60'
                                  : 'border-slate-200 bg-slate-50 text-slate-400 hover:border-slate-300 hover:text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500 dark:hover:border-slate-700 dark:hover:text-slate-300'
                              }`}
                            >
                              {enabled ? 'Enabled: ' : '+ '}
                              {SECTION_LABELS[section]}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="xl:col-span-5 space-y-4">
          {selectedOrg ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                <Eye className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                <span>READ-ONLY INSPECTION MODE</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    Read-Only Section Inspector
                  </p>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {selectedOrg.name}
                  </h3>
                </div>
                <StatusBadge
                  label={selectedOrg.isActive ? 'Post-Access View' : 'Pre-Access View'}
                  tone={selectedOrg.isActive ? 'emerald' : 'amber'}
                />
              </div>

              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Inspect any tenant module before or after granting customer access. Every
                inspection records an immutable audit event.
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {SECTION_KEYS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => handleInspectSection(sec)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all duration-150 ${
                      inspectedSection === sec
                        ? 'bg-slate-900 text-white dark:bg-indigo-600'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {SECTION_LABELS[sec]}
                  </button>
                ))}
              </div>

              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Inspecting: {SECTION_LABELS[inspectedSection]}
                  </span>
                  <span
                    className={`font-semibold ${
                      selectedOrg.allowedSections.includes(inspectedSection)
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {selectedOrg.allowedSections.includes(inspectedSection)
                      ? 'Enabled for customer'
                      : 'Hidden from customer'}
                  </span>
                </div>

                {inspectedSection === 'costing' || inspectedSection === 'approvals' ? (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {(selectedPreview?.costingSheets ?? []).length === 0 ? (
                      <p className="text-slate-500 dark:text-slate-400">
                        No costing sheets created yet.
                      </p>
                    ) : (
                      selectedPreview?.costingSheets.map((sheet) => (
                        <div
                          key={sheet.styleNumber}
                          className="flex items-center justify-between rounded bg-white px-2.5 py-1.5 border border-slate-200 transition-colors hover:border-slate-300 dark:bg-slate-900 dark:border-slate-800 dark:hover:border-slate-700"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-100">
                            {sheet.styleNumber} ({sheet.versionLabel})
                          </span>
                          <span className="tabular-nums text-slate-600 dark:text-slate-300">
                            {formatUsd(sheet.fobPrice)} • {sheet.approvalStatus.replaceAll('_', ' ')}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                ) : inspectedSection === 'inventory' ? (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {(selectedPreview?.materials ?? []).length === 0 ? (
                      <p className="text-slate-500 dark:text-slate-400">
                        No master materials configured yet.
                      </p>
                    ) : (
                      selectedPreview?.materials.map((mat) => (
                        <div
                          key={mat.sku}
                          className="flex items-center justify-between rounded bg-white px-2.5 py-1.5 border border-slate-200 transition-colors hover:border-slate-300 dark:bg-slate-900 dark:border-slate-800 dark:hover:border-slate-700"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-100">
                            {mat.sku}
                          </span>
                          <span className="tabular-nums text-slate-600 dark:text-slate-300">
                            {formatUsd(mat.unitPrice, 3)}/{mat.unit}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {(selectedPreview?.users ?? []).length === 0 ? (
                      <p className="text-slate-500 dark:text-slate-400">
                        No users provisioned for this tenant yet.
                      </p>
                    ) : (
                      selectedPreview?.users.map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center justify-between rounded bg-white px-2.5 py-1.5 border border-slate-200 transition-colors hover:border-slate-300 dark:bg-slate-900 dark:border-slate-800 dark:hover:border-slate-700"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-100">
                            {u.name}
                          </span>
                          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            {u.role.replaceAll('_', ' ')}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Recent Platform Audit Trail
            </h3>
            <div className="mt-3 space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                      {ACTION_LABELS[log.action] ?? log.action}
                    </span>
                    <span className="tabular-nums text-slate-400 dark:text-slate-500">
                      {log.timestamp}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{log.summary}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Tenant: <span className="font-mono">{log.organizationSlug}</span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </AppShell>
  );
}
