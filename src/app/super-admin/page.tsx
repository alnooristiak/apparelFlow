'use client';

import React, { useMemo, useState } from 'react';
import {
  Building2,
  Eye,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { MetricCard } from '../../components/MetricCard';
import { StatusBadge } from '../../components/StatusBadge';
import {
  DEMO_COSTING_SHEETS,
  DEMO_MASTER_MATERIALS,
  DEMO_ORGANIZATIONS,
  DEMO_TEAM_MEMBERS,
  type DemoOrganization,
} from '../../lib/demoClientData';
import { SECTION_KEYS, type SectionKey } from '../../lib/permissions';

interface SuperAdminAuditEntry {
  id: string;
  timestamp: string;
  organizationSlug: string;
  action: string;
  summary: string;
}

export default function SuperAdminPage() {
  const [organizations, setOrganizations] = useState<DemoOrganization[]>(DEMO_ORGANIZATIONS);
  const [selectedOrgId, setSelectedOrgId] = useState<string>(DEMO_ORGANIZATIONS[1].id);
  const [inspectedSection, setInspectedSection] = useState<SectionKey>('costing');
  const [auditLogs, setAuditLogs] = useState<SuperAdminAuditEntry[]>([
    {
      id: 'aud-1',
      timestamp: '2026-12-14 13:10',
      organizationSlug: 'apex-knitwear-ltd',
      action: 'PERMISSION_CHANGE',
      summary: 'Granted ENTERPRISE customer access and enabled all 7 sections.',
    },
    {
      id: 'aud-2',
      timestamp: '2026-12-14 13:25',
      organizationSlug: 'delta-denim-mills',
      action: 'INSPECT_PRE_ACCESS',
      summary: 'Inspected costing & inventory setup before granting customer access.',
    },
  ]);

  // Provision new customer org form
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

  function appendAudit(orgSlug: string, action: string, summary: string) {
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

  function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newSlug.trim()) return;
    const cleanSlug = newSlug.trim().toLowerCase().replace(/\s+/g, '-');
    const created: DemoOrganization = {
      id: `org-${Date.now()}`,
      name: newName.trim(),
      slug: cleanSlug,
      code: cleanSlug.slice(0, 5).toUpperCase(),
      isActive: grantOnCreate,
      planTier: newPlan,
      subscriptionStatus: grantOnCreate ? 'ACTIVE' : 'TRIAL',
      maxUsers: newPlan === 'ENTERPRISE' ? 100 : newPlan === 'GROWTH' ? 25 : 10,
      maxCostingSheets: newPlan === 'ENTERPRISE' ? 5000 : newPlan === 'GROWTH' ? 500 : 100,
      activeUsers: 1,
      costingSheetsCount: 0,
      allowedSections: ['costing', 'approvals', 'inventory', 'buyers', 'reports'],
    };
    setOrganizations((prev) => [created, ...prev]);
    setSelectedOrgId(created.id);
    appendAudit(
      created.slug,
      'CREATE',
      `Provisioned ${created.name} (${created.planTier}, customerAccess=${created.isActive})`
    );
    setNewName('');
    setNewSlug('');
  }

  function toggleCustomerAccess(orgId: string) {
    setOrganizations((prev) =>
      prev.map((org) => {
        if (org.id !== orgId) return org;
        const nextActive = !org.isActive;
        appendAudit(
          org.slug,
          'PERMISSION_CHANGE',
          `${nextActive ? 'Granted' : 'Suspended'} customer access for ${org.name}`
        );
        return {
          ...org,
          isActive: nextActive,
          subscriptionStatus: nextActive ? 'ACTIVE' : 'SUSPENDED',
        };
      })
    );
  }

  function toggleSectionAccess(orgId: string, section: SectionKey) {
    setOrganizations((prev) =>
      prev.map((org) => {
        if (org.id !== orgId) return org;
        const has = org.allowedSections.includes(section);
        const nextSections = has
          ? org.allowedSections.filter((s) => s !== section)
          : [...org.allowedSections, section];
        appendAudit(
          org.slug,
          'PERMISSION_CHANGE',
          `${has ? 'Disabled' : 'Enabled'} section '${section}' (${org.isActive ? 'post-access' : 'pre-access'})`
        );
        return { ...org, allowedSections: nextSections };
      })
    );
  }

  function handleInspectSection(section: SectionKey) {
    setInspectedSection(section);
    if (selectedOrg) {
      appendAudit(
        selectedOrg.slug,
        selectedOrg.isActive ? 'INSPECT_POST_ACCESS' : 'INSPECT_PRE_ACCESS',
        `PLATFORM_SUPER_ADMIN read-only inspection of '${section}' (${selectedOrg.isActive ? 'after' : 'before'} customer access grant)`
      );
    }
  }

  return (
    <AppShell
      title="Platform Super Admin Console"
      subtitle="Provision customer organizations, toggle section gates before or after granting access, and inspect sections read-only with audit logging."
      activeRoleLabel="PLATFORM_SUPER_ADMIN"
      orgLabel="ApparelFlow Global Control"
    >
      {/* Platform Usage KPIs */}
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

      {/* Provision New Organization */}
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
          Provision Customer Organization
        </h2>
        <form
          onSubmit={handleCreateOrg}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end"
        >
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Organization Name</span>
            <input
              type="text"
              required
              placeholder="e.g. Horizon Knit Composite"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Tenant Slug</span>
            <input
              type="text"
              required
              placeholder="e.g. horizon-knit"
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600">Plan Tier</span>
            <select
              value={newPlan}
              onChange={(e) =>
                setNewPlan(e.target.value as 'STARTER' | 'GROWTH' | 'ENTERPRISE')
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="STARTER">STARTER (10 seats / 100 sheets)</option>
              <option value="GROWTH">GROWTH (25 seats / 500 sheets)</option>
              <option value="ENTERPRISE">ENTERPRISE (100 seats / 5000 sheets)</option>
            </select>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={grantOnCreate}
              onChange={(e) => setGrantOnCreate(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            Grant customer access immediately
          </label>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Organization
          </button>
        </form>
      </section>

      {/* Split Screen: Organization Governance + Read-Only Section Inspector */}
      <section className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Organizations & Section Toggles */}
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-bold text-slate-900">
                Tenant Organizations &amp; Section Gates
              </h2>
              <span className="text-xs text-slate-500">
                Click an org to inspect pre/post access
              </span>
            </div>

            <div className="space-y-4">
              {organizations.map((org) => {
                const isSelected = org.id === selectedOrg?.id;
                return (
                  <div
                    key={org.id}
                    className={`rounded-xl border p-4 transition ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/30'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedOrgId(org.id)}
                            className="text-left text-sm font-bold text-slate-900 hover:text-indigo-700"
                          >
                            {org.name}
                          </button>
                          <StatusBadge label={org.planTier} />
                          <StatusBadge
                            label={org.isActive ? 'ACCESS_GRANTED' : 'PRE_ACCESS_LOCKED'}
                            tone={org.isActive ? 'emerald' : 'amber'}
                          />
                        </div>
                        <p className="mt-1 text-xs text-slate-500 tabular-nums">
                          Slug: <span className="font-mono">{org.slug}</span> • Seats:{' '}
                          {org.activeUsers}/{org.maxUsers} • Sheets: {org.costingSheetsCount}/
                          {org.maxCostingSheets}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedOrgId(org.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCustomerAccess(org.id)}
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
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

                    <div className="mt-3 pt-3 border-t border-slate-200/80">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                        Allowed Sections (`allowedSectionsJson`)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {SECTION_KEYS.map((section) => {
                          const enabled = org.allowedSections.includes(section);
                          return (
                            <button
                              key={section}
                              type="button"
                              onClick={() => toggleSectionAccess(org.id, section)}
                              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                                enabled
                                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                  : 'border-slate-200 bg-slate-50 text-slate-400 hover:text-slate-600'
                              }`}
                            >
                              {enabled ? '✓ ' : '+ '}
                              {section}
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

        {/* Right: Read-Only Section Inspector & Audit Trail */}
        <div className="xl:col-span-5 space-y-4">
          {selectedOrg ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                    Read-Only Section Inspector
                  </p>
                  <h3 className="text-base font-bold text-slate-900">{selectedOrg.name}</h3>
                </div>
                <StatusBadge
                  label={selectedOrg.isActive ? 'POST_ACCESS_VIEW' : 'PRE_ACCESS_VIEW'}
                  tone={selectedOrg.isActive ? 'emerald' : 'amber'}
                />
              </div>

              <p className="mt-1 text-xs text-slate-500">
                Super Admin can inspect any section regardless of customer access or section toggle
                state. Every inspection writes an AuditLog entry.
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {SECTION_KEYS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => handleInspectSection(sec)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      inspectedSection === sec
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {sec}
                  </button>
                ))}
              </div>

              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    Inspecting: <span className="font-mono">{inspectedSection}</span>
                  </span>
                  <span
                    className={`font-semibold ${
                      selectedOrg.allowedSections.includes(inspectedSection)
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {selectedOrg.allowedSections.includes(inspectedSection)
                      ? 'Enabled for customer'
                      : 'Hidden from customer'}
                  </span>
                </div>

                {inspectedSection === 'costing' || inspectedSection === 'approvals' ? (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200">
                    {DEMO_COSTING_SHEETS.slice(0, 3).map((sheet) => (
                      <div
                        key={sheet.id}
                        className="flex items-center justify-between rounded bg-white px-2.5 py-1.5 border border-slate-200"
                      >
                        <span className="font-medium text-slate-800">
                          {sheet.styleNumber} ({sheet.currentVersionLabel})
                        </span>
                        <span className="tabular-nums text-slate-600">
                          ${sheet.fobPerPieceUsd.toFixed(2)} • {sheet.approvalStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : inspectedSection === 'inventory' ? (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200">
                    {DEMO_MASTER_MATERIALS.slice(0, 3).map((mat) => (
                      <div
                        key={mat.id}
                        className="flex items-center justify-between rounded bg-white px-2.5 py-1.5 border border-slate-200"
                      >
                        <span className="font-medium text-slate-800">{mat.sku}</span>
                        <span className="tabular-nums text-slate-600">
                          ${mat.unitPrice.toFixed(3)}/{mat.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200">
                    {DEMO_TEAM_MEMBERS.slice(0, 3).map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between rounded bg-white px-2.5 py-1.5 border border-slate-200"
                      >
                        <span className="font-medium text-slate-800">{u.name}</span>
                        <span className="font-mono text-[11px] text-slate-600">{u.role}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {/* Audit Log Feed */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900">Recent Platform AuditLog</h3>
            <div className="mt-3 space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-indigo-700">{log.action}</span>
                    <span className="tabular-nums text-slate-400">{log.timestamp}</span>
                  </div>
                  <p className="mt-1 text-slate-700">{log.summary}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    tenant: {log.organizationSlug}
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
