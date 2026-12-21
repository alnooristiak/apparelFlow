'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck, UserCog } from 'lucide-react';
import { AppShell } from './AppShell';
import { StatusBadge } from './StatusBadge';
import {
  assertCanAssignRoleAndPermissions,
  ORG_ASSIGNABLE_ROLES,
  type OrganizationAccessContext,
  PermissionError,
  SECTION_KEYS,
  type SectionAction,
  type SectionKey,
  type SectionPermissionsMap,
  type UserRole,
} from '../lib/permissions';

export interface TeamMemberRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  permissions: SectionPermissionsMap;
}

const ACTIONS: SectionAction[] = ['view', 'create', 'edit', 'delete', 'approve'];

const SECTION_LABELS: Record<SectionKey, string> = {
  costing: 'Costing',
  approvals: 'Approvals',
  inventory: 'Inventory',
  techpacks: 'Tech Packs',
  buyers: 'Buyers',
  reports: 'Reports',
  admin: 'Team & Admin',
};

export function TeamAccessClient({
  currentUserName,
  currentUserRole,
  organizationName,
  organizationContext,
  initialMembers,
}: {
  currentUserName: string;
  currentUserRole: UserRole;
  organizationName: string;
  organizationContext: OrganizationAccessContext;
  initialMembers: TeamMemberRow[];
}) {
  const [members, setMembers] = useState<TeamMemberRow[]>(initialMembers);
  const [selectedUserId, setSelectedUserId] = useState<string>(
    initialMembers.find((m) => m.role === 'MERCHANDISER')?.id ?? initialMembers[0]?.id ?? ''
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(
    null
  );

  const selectedMember = members.find((m) => m.id === selectedUserId) ?? members[0];
  const actorCtx = {
    id: 'current-admin',
    organizationId: organizationContext.id,
    role: currentUserRole,
    isActive: true,
  };

  async function persistMemberUpdate(
    member: TeamMemberRow,
    nextRole: UserRole,
    nextPermissions: SectionPermissionsMap,
    successText: string
  ) {
    setSaving(true);
    setFeedback(null);
    try {
      assertCanAssignRoleAndPermissions(
        actorCtx,
        organizationContext,
        nextRole,
        nextPermissions
      );

      const res = await fetch('/api/org/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizationId: organizationContext.id,
          userId: member.id,
          role: nextRole,
          sectionPermissionsJson: nextPermissions,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({ tone: 'error', text: data.error ?? 'Failed to save permission update.' });
        return;
      }

      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id ? { ...m, role: nextRole, permissions: nextPermissions } : m
        )
      );
      setFeedback({ tone: 'success', text: successText });
    } catch (error) {
      if (error instanceof PermissionError) {
        setFeedback({ tone: 'error', text: error.message });
      } else {
        setFeedback({ tone: 'error', text: 'Unable to save permissions.' });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleRoleChange(member: TeamMemberRow, nextRole: UserRole) {
    await persistMemberUpdate(
      member,
      nextRole,
      member.permissions,
      `Updated ${member.name}'s role to ${nextRole.replaceAll('_', ' ')}.`
    );
  }

  async function handlePermissionToggle(
    member: TeamMemberRow,
    section: SectionKey,
    action: SectionAction
  ) {
    const currentSection = member.permissions[section] ?? {
      view: false,
      create: false,
      edit: false,
      delete: false,
      approve: false,
    };

    const nextPermissions: SectionPermissionsMap = {
      ...member.permissions,
      [section]: {
        ...currentSection,
        [action]: !currentSection[action],
      },
    };

    await persistMemberUpdate(
      member,
      member.role,
      nextPermissions,
      `Saved ${SECTION_LABELS[section]} permissions for ${member.name}.`
    );
  }

  return (
    <AppShell
      title="Team & Section RBAC Governance"
      subtitle="Assign category admin roles and configure granular read, write, and approval permissions within your organization."
      activeRoleLabel={currentUserRole}
      userName={currentUserName}
      orgLabel={organizationName}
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <UserCog className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Organization Users</h2>
          </div>

          <div className="space-y-2.5">
            {members.map((member) => {
              const isSelected = member.id === selectedMember?.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => {
                    setSelectedUserId(member.id);
                    setFeedback(null);
                  }}
                  className={`w-full text-left rounded-xl border p-3.5 transition ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">{member.name}</span>
                    <StatusBadge
                      label={member.role}
                      tone={member.role === 'ORG_ROOT_ADMIN' ? 'indigo' : 'slate'}
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500 truncate">{member.email}</p>
                </button>
              );
            })}
          </div>
        </div>

        {selectedMember ? (
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">{selectedMember.name}</h2>
                <p className="text-xs text-slate-500">{selectedMember.email}</p>
              </div>

              {selectedMember.role === 'ORG_ROOT_ADMIN' ? (
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                  <ShieldCheck className="h-4 w-4" />
                  Root Admin (Full Org Access)
                </div>
              ) : (
                <label className="text-xs">
                  <span className="font-semibold text-slate-600 mr-2">Assigned Role:</span>
                  <select
                    disabled={saving}
                    value={selectedMember.role}
                    onChange={(e) =>
                      handleRoleChange(selectedMember, e.target.value as UserRole)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-50"
                  >
                    {ORG_ASSIGNABLE_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r.replaceAll('_', ' ')}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Section</th>
                    {ACTIONS.map((action) => (
                      <th key={action} className="px-3 py-2.5 text-center">
                        {action}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {SECTION_KEYS.map((section) => {
                    const perm = selectedMember.permissions[section] ?? {};
                    return (
                      <tr key={section} className="hover:bg-slate-50/75">
                        <td className="px-3 py-3 font-semibold text-slate-800">
                          {SECTION_LABELS[section]}
                        </td>
                        {ACTIONS.map((action) => {
                          const isApprove = action === 'approve';
                          if (isApprove && section !== 'approvals') {
                            return (
                              <td key={action} className="px-3 py-3 text-center text-slate-300">
                                —
                              </td>
                            );
                          }
                          const checked = Boolean(perm[action]);
                          return (
                            <td key={action} className="px-3 py-3 text-center">
                              <input
                                type="checkbox"
                                disabled={saving || selectedMember.role === 'ORG_ROOT_ADMIN'}
                                checked={checked}
                                onChange={() =>
                                  handlePermissionToggle(selectedMember, section, action)
                                }
                                aria-label={`${selectedMember.name} ${section} ${action}`}
                                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                              />
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <strong>Maker-Checker Policy:</strong> Merchandisers cannot be granted approval
              rights, and disabled tenant modules cannot be assigned to individual users. All
              changes are persisted and logged in the audit trail.
            </p>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
