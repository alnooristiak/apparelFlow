'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck, UserCog } from 'lucide-react';
import { AppShell } from '../../../components/AppShell';
import { StatusBadge } from '../../../components/StatusBadge';
import { DEMO_TEAM_MEMBERS, type DemoTeamMember } from '../../../lib/demoClientData';
import {
  assertCanAssignRoleAndPermissions,
  ORG_ASSIGNABLE_ROLES,
  type OrganizationAccessContext,
  PermissionError,
  SECTION_KEYS,
  type SectionAction,
  type SectionKey,
  type UserRole,
} from '../../../lib/permissions';

const ORG_CONTEXT: OrganizationAccessContext = {
  id: 'org-apex-01',
  isActive: true,
  allowedSectionsJson: [...SECTION_KEYS],
  subscriptionStatus: 'ACTIVE',
};

const ROOT_ADMIN_ACTOR = {
  id: 'usr-root-1',
  organizationId: 'org-apex-01',
  role: 'ORG_ROOT_ADMIN' as UserRole,
  isActive: true,
};

const ACTIONS: SectionAction[] = ['view', 'create', 'edit', 'delete', 'approve'];

export default function TeamAccessPage() {
  const [members, setMembers] = useState<DemoTeamMember[]>(DEMO_TEAM_MEMBERS);
  const [selectedUserId, setSelectedUserId] = useState<string>(DEMO_TEAM_MEMBERS[5].id);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(
    null
  );

  const selectedMember = members.find((m) => m.id === selectedUserId) ?? members[0];

  function handleRoleChange(userId: string, nextRole: UserRole) {
    const member = members.find((m) => m.id === userId);
    if (!member) return;

    try {
      assertCanAssignRoleAndPermissions(
        ROOT_ADMIN_ACTOR,
        ORG_CONTEXT,
        nextRole,
        member.permissions
      );
      setMembers((prev) =>
        prev.map((m) => (m.id === userId ? { ...m, role: nextRole } : m))
      );
      setFeedback({
        tone: 'success',
        text: `Updated ${member.name}'s role to ${nextRole}.`,
      });
    } catch (error) {
      if (error instanceof PermissionError) {
        setFeedback({ tone: 'error', text: error.message });
      }
    }
  }

  function handlePermissionToggle(
    userId: string,
    section: SectionKey,
    action: SectionAction
  ) {
    const member = members.find((m) => m.id === userId);
    if (!member) return;

    const currentSection = member.permissions[section] ?? {
      view: false,
      create: false,
      edit: false,
      delete: false,
      approve: false,
    };

    const nextPermissions = {
      ...member.permissions,
      [section]: {
        ...currentSection,
        [action]: !currentSection[action],
      },
    };

    try {
      assertCanAssignRoleAndPermissions(
        ROOT_ADMIN_ACTOR,
        ORG_CONTEXT,
        member.role,
        nextPermissions
      );
      setMembers((prev) =>
        prev.map((m) => (m.id === userId ? { ...m, permissions: nextPermissions } : m))
      );
      setFeedback(null);
    } catch (error) {
      if (error instanceof PermissionError) {
        setFeedback({ tone: 'error', text: error.message });
      }
    }
  }

  return (
    <AppShell
      title="Team & Section RBAC Governance"
      subtitle="ORG_ROOT_ADMIN interface to assign the 4 Category Admin roles + Merchandiser and configure granular section read/write/approve permissions."
      activeRoleLabel="ORG_ROOT_ADMIN"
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
        {/* Left: Organization Members */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <UserCog className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Organization Users</h2>
          </div>

          <div className="space-y-2.5">
            {members.map((member) => {
              const isSelected = member.id === selectedMember.id;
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

        {/* Right: Role Selector & Permission Matrix */}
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
                  value={selectedMember.role}
                  onChange={(e) =>
                    handleRoleChange(selectedMember.id, e.target.value as UserRole)
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
                >
                  {ORG_ASSIGNABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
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
                      <td className="px-3 py-3 font-semibold text-slate-800 capitalize">
                        {section}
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
                              disabled={selectedMember.role === 'ORG_ROOT_ADMIN'}
                              checked={checked}
                              onChange={() =>
                                handlePermissionToggle(selectedMember.id, section, action)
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
            <strong>Policy Enforcement:</strong> Trying to grant <code>approvals.approve</code> to
            a <code>MERCHANDISER</code> or assign <code>ORG_ROOT_ADMIN</code>/
            <code>PLATFORM_SUPER_ADMIN</code> is rejected by{' '}
            <code>assertCanAssignRoleAndPermissions</code>.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
