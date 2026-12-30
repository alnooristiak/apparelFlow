'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, ShieldCheck, UserCog } from 'lucide-react';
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
  assignedCategories: string[];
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

const ROLE_DISPLAY: Record<UserRole, string> = {
  PLATFORM_SUPER_ADMIN: 'Super Admin',
  ORG_ROOT_ADMIN: 'Org Admin',
  COSTING_ADMIN: 'Costing Admin',
  APPROVAL_ADMIN: 'Approver / Approval Admin',
  INVENTORY_ADMIN: 'Inventory Admin',
  TECHPACK_ADMIN: 'Techpack Admin',
  MERCHANDISER: 'Merchandiser',
  VIEWER: 'Viewer (Read-Only)',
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

  // Add new user / additional admin form
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('MERCHANDISER');
  const [inviteCategories, setInviteCategories] = useState('Knit, Fleece');

  const selectedMember = members.find((m) => m.id === selectedUserId) ?? members[0];
  const actorCtx = {
    id: 'current-admin',
    organizationId: organizationContext.id,
    role: currentUserRole,
    isActive: true,
  };

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (invitePassword.length < 8) {
      setFeedback({ tone: 'error', text: 'Initial password must be at least 8 characters.' });
      return;
    }

    setSaving(true);
    try {
      const assignedCategories = inviteCategories
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);

      const res = await fetch('/api/org/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizationId: organizationContext.id,
          name: inviteName.trim(),
          email: inviteEmail.trim(),
          password: invitePassword,
          role: inviteRole,
          assignedCategories,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: {
          id: string;
          name: string;
          email: string;
          role: UserRole;
          isActive: boolean;
          sectionPermissionsJson: SectionPermissionsMap;
          assignedCategoriesJson?: string[];
        };
      };

      if (!res.ok || !data.user) {
        setFeedback({ tone: 'error', text: data.error ?? 'Failed to add user.' });
        return;
      }

      const added: TeamMemberRow = {
        id: data.user.id,
        name: data.user.name,
        email: data.user.email,
        role: data.user.role,
        isActive: data.user.isActive,
        assignedCategories: data.user.assignedCategoriesJson ?? assignedCategories,
        permissions: data.user.sectionPermissionsJson ?? {},
      };
      setMembers((prev) => [...prev, added]);
      setSelectedUserId(added.id);
      setInviteName('');
      setInviteEmail('');
      setInvitePassword('');
      setFeedback({
        tone: 'success',
        text: `Added ${added.name} (${ROLE_DISPLAY[added.role]}) to ${organizationName}.`,
      });
    } catch {
      setFeedback({ tone: 'error', text: 'Network error while creating user.' });
    } finally {
      setSaving(false);
    }
  }

  async function persistMemberUpdate(
    member: TeamMemberRow,
    nextRole: UserRole,
    nextPermissions: SectionPermissionsMap,
    nextCategories: string[],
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
          assignedCategories: nextCategories,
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
          m.id === member.id
            ? {
                ...m,
                role: nextRole,
                permissions: nextPermissions,
                assignedCategories: nextCategories,
              }
            : m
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
      member.assignedCategories,
      `Updated ${member.name}'s role to ${ROLE_DISPLAY[nextRole]}.`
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
      member.assignedCategories,
      `Saved ${SECTION_LABELS[section]} permissions for ${member.name}.`
    );
  }

  return (
    <AppShell
      title="Team & Section RBAC Governance"
      subtitle="Create multiple organization admins, assign merchandisers/approvers/viewers, and configure granular section permissions."
      activeRoleLabel={currentUserRole}
      userName={currentUserName}
      orgLabel={organizationName}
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

      {/* Add User / Additional Admin Form */}
      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          Add Team Member or Organization Admin
        </h2>
        <form
          onSubmit={handleCreateUser}
          className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end"
        >
          <label className="block text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Full Name</span>
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="e.g. Arif Hossain"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Work Email</span>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="arif@factory.com"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Initial Password</span>
            <input
              type="password"
              required
              minLength={8}
              value={invitePassword}
              onChange={(e) => setInvitePassword(e.target.value)}
              placeholder="Min 8 chars"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Role</span>
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as UserRole)}
              className="mt-1 w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
            >
              {ORG_ASSIGNABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_DISPLAY[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Assigned Categories</span>
            <input
              type="text"
              value={inviteCategories}
              onChange={(e) => setInviteCategories(e.target.value)}
              placeholder="Knit, Woven, Denim"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-all duration-150 hover:bg-indigo-700 hover:shadow-sm disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Add User
          </button>
        </form>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 transition-colors dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <UserCog className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Organization Users ({members.length})
            </h2>
          </div>

          {members.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              No organization users found.
            </p>
          ) : (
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
                    className={`w-full cursor-pointer text-left rounded-xl border p-3.5 transition-all duration-150 ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/40 shadow-xs dark:border-indigo-500 dark:bg-indigo-950/40'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-slate-700 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {member.name}
                      </span>
                      <StatusBadge
                        label={ROLE_DISPLAY[member.role]}
                        tone={member.role === 'ORG_ROOT_ADMIN' ? 'indigo' : 'slate'}
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-500 truncate dark:text-slate-400">
                      {member.email}
                    </p>
                    {member.assignedCategories.length > 0 ? (
                      <p className="mt-1 text-[11px] text-indigo-700 dark:text-indigo-300">
                        Categories: {member.assignedCategories.join(', ')}
                      </p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {selectedMember ? (
          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5 transition-colors dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {selectedMember.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedMember.email}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedMember.role === 'ORG_ROOT_ADMIN' ? (
                  <div className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    <ShieldCheck className="h-4 w-4" />
                    Org Admin (Full Access)
                  </div>
                ) : null}
                <label className="text-xs">
                  <span className="font-semibold text-slate-600 mr-2 dark:text-slate-300">
                    Role:
                  </span>
                  <select
                    disabled={saving}
                    value={selectedMember.role}
                    onChange={(e) =>
                      handleRoleChange(selectedMember, e.target.value as UserRole)
                    }
                    className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-400 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-600"
                  >
                    {ORG_ASSIGNABLE_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_DISPLAY[r]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 dark:bg-slate-950">
                      Section
                    </th>
                    {ACTIONS.map((action) => (
                      <th key={action} className="px-3 py-2.5 text-center">
                        {action}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {SECTION_KEYS.map((section) => {
                    const perm = selectedMember.permissions[section] ?? {};
                    return (
                      <tr
                        key={section}
                        className="transition-colors hover:bg-slate-50/75 dark:hover:bg-slate-800/50"
                      >
                        <td className="sticky left-0 z-10 bg-white px-3 py-3 font-semibold text-slate-800 whitespace-nowrap dark:bg-slate-900 dark:text-slate-100">
                          {SECTION_LABELS[section]}
                        </td>
                        {ACTIONS.map((action) => {
                          const isApprove = action === 'approve';
                          if (isApprove && section !== 'approvals') {
                            return (
                              <td
                                key={action}
                                className="px-3 py-3 text-center text-slate-300 dark:text-slate-600"
                              >
                                —
                              </td>
                            );
                          }
                          const checked = Boolean(perm[action]);
                          return (
                            <td key={action} className="px-3 py-3 text-center">
                              <input
                                type="checkbox"
                                disabled={
                                  saving ||
                                  selectedMember.role === 'ORG_ROOT_ADMIN' ||
                                  (selectedMember.role === 'VIEWER' && action !== 'view')
                                }
                                checked={checked}
                                onChange={() =>
                                  handlePermissionToggle(selectedMember, section, action)
                                }
                                aria-label={`${selectedMember.name} ${section} ${action}`}
                                className="h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600 transition-transform hover:scale-110 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-950"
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

            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <strong className="text-slate-800 dark:text-slate-200">Governance Policy:</strong>{' '}
              Organizations support multiple Org Admins and Category Admins. Merchandisers cannot
              self-approve, Viewers are strictly read-only, and all permission updates are recorded
              in the audit trail.
            </p>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
