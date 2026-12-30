/**
 * Server-side RBAC, multi-tenant feature gating, and maker-checker enforcement
 * for ApparelFlow.
 */

export const USER_ROLES = [
  'PLATFORM_SUPER_ADMIN',
  'ORG_ROOT_ADMIN',
  'COSTING_ADMIN',
  'APPROVAL_ADMIN',
  'INVENTORY_ADMIN',
  'TECHPACK_ADMIN',
  'MERCHANDISER',
  'VIEWER',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_ALIASES: Record<string, UserRole> = {
  SUPER_ADMIN: 'PLATFORM_SUPER_ADMIN',
  PLATFORM_SUPER_ADMIN: 'PLATFORM_SUPER_ADMIN',
  ORG_ADMIN: 'ORG_ROOT_ADMIN',
  ORG_ROOT_ADMIN: 'ORG_ROOT_ADMIN',
  COSTING_ADMIN: 'COSTING_ADMIN',
  APPROVER: 'APPROVAL_ADMIN',
  APPROVAL_ADMIN: 'APPROVAL_ADMIN',
  INVENTORY_ADMIN: 'INVENTORY_ADMIN',
  TECHPACK_ADMIN: 'TECHPACK_ADMIN',
  MERCHANDISER: 'MERCHANDISER',
  VIEWER: 'VIEWER',
};

export function normalizeRoleAlias(role: string): UserRole | null {
  return ROLE_ALIASES[role.trim().toUpperCase()] ?? null;
}

export const CATEGORY_ADMIN_ROLES = [
  'COSTING_ADMIN',
  'APPROVAL_ADMIN',
  'INVENTORY_ADMIN',
  'TECHPACK_ADMIN',
] as const;

export type CategoryAdminRole = (typeof CATEGORY_ADMIN_ROLES)[number];

export const ORG_ASSIGNABLE_ROLES: readonly UserRole[] = [
  'ORG_ROOT_ADMIN',
  'COSTING_ADMIN',
  'APPROVAL_ADMIN',
  'INVENTORY_ADMIN',
  'TECHPACK_ADMIN',
  'MERCHANDISER',
  'VIEWER',
];

export const SECTION_KEYS = [
  'costing',
  'approvals',
  'inventory',
  'techpacks',
  'buyers',
  'reports',
  'admin',
] as const;

export type SectionKey = (typeof SECTION_KEYS)[number];

export type SectionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve';

export type SectionPermission = {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  approve?: boolean;
};

export type SectionPermissionsMap = Partial<Record<SectionKey, Partial<SectionPermission>>>;

export type ApprovalStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'REVISION_REQUESTED'
  | 'ARCHIVED';

export type SubscriptionStatus =
  | 'TRIAL'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'CANCELED'
  | 'SUSPENDED';

export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'SUBMIT_APPROVAL'
  | 'APPROVE'
  | 'REJECT'
  | 'LOCK'
  | 'EXPORT_PDF'
  | 'PERMISSION_CHANGE';

export interface AuthActor {
  id: string;
  organizationId: string | null;
  role: UserRole;
  isActive: boolean;
  sectionPermissionsJson?: unknown;
}

export interface OrganizationAccessContext {
  id: string;
  isActive: boolean;
  allowedSectionsJson?: unknown;
  subscriptionStatus?: SubscriptionStatus;
}

export interface CostingVersionTarget {
  id: string;
  organizationId: string;
  createdById: string;
  approvalStatus: ApprovalStatus;
  isLocked: boolean;
}

export interface AuditLogClient {
  auditLog: {
    create(args: {
      data: {
        organizationId?: string | null;
        userId?: string | null;
        entityType: string;
        entityId: string;
        action: AuditAction;
        summary: string;
        beforeJson?: unknown;
        afterJson?: unknown;
        ipAddress?: string | null;
      };
    }): Promise<unknown>;
  };
}

export class PermissionError extends Error {
  public readonly statusCode: 400 | 403 | 409;
  public readonly code: string;

  constructor(message: string, code = 'FORBIDDEN', statusCode: 400 | 403 | 409 = 403) {
    super(message);
    this.name = 'PermissionError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

const ROLE_ALLOWED_SECTIONS: Record<UserRole, readonly SectionKey[]> = {
  PLATFORM_SUPER_ADMIN: SECTION_KEYS,
  ORG_ROOT_ADMIN: SECTION_KEYS,
  COSTING_ADMIN: ['costing', 'approvals', 'inventory', 'techpacks', 'buyers', 'reports'],
  APPROVAL_ADMIN: ['costing', 'approvals', 'buyers', 'reports'],
  INVENTORY_ADMIN: ['costing', 'inventory', 'reports'],
  TECHPACK_ADMIN: ['costing', 'techpacks', 'buyers'],
  MERCHANDISER: ['costing', 'approvals', 'inventory', 'techpacks', 'buyers', 'reports'],
  VIEWER: ['costing', 'approvals', 'inventory', 'techpacks', 'buyers', 'reports'],
};

const ROLE_APPROVAL_CAPABLE: ReadonlySet<UserRole> = new Set([
  'PLATFORM_SUPER_ADMIN',
  'ORG_ROOT_ADMIN',
  'APPROVAL_ADMIN',
]);

export function parseAllowedSections(raw: unknown): Set<SectionKey> {
  if (!Array.isArray(raw)) {
    return new Set<SectionKey>();
  }
  const valid = new Set<SectionKey>();
  for (const item of raw) {
    if (typeof item === 'string' && (SECTION_KEYS as readonly string[]).includes(item)) {
      valid.add(item as SectionKey);
    }
  }
  return valid;
}

export function parseSectionPermissions(raw: unknown): SectionPermissionsMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const record = raw as Record<string, unknown>;
  const parsed: SectionPermissionsMap = {};

  for (const key of SECTION_KEYS) {
    const entry = record[key];
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const perm = entry as Record<string, unknown>;
      parsed[key] = {
        view: Boolean(perm.view),
        create: Boolean(perm.create),
        edit: Boolean(perm.edit),
        delete: Boolean(perm.delete),
        approve: perm.approve === undefined ? undefined : Boolean(perm.approve),
      };
    }
  }
  return parsed;
}

function assertActiveActor(actor: AuthActor): void {
  if (!actor.isActive) {
    throw new PermissionError('User account is inactive.', 'USER_INACTIVE', 403);
  }
}

function assertActiveTenantSubscription(org: OrganizationAccessContext): void {
  if (!org.isActive) {
    throw new PermissionError('Organization is suspended or inactive.', 'ORG_INACTIVE', 403);
  }
  if (
    org.subscriptionStatus &&
    org.subscriptionStatus !== 'ACTIVE' &&
    org.subscriptionStatus !== 'TRIAL'
  ) {
    throw new PermissionError(
      `Organization subscription status (${org.subscriptionStatus}) does not permit access.`,
      'SUBSCRIPTION_INACTIVE',
      403
    );
  }
}

export function isPlatformSuperAdmin(actor: AuthActor): boolean {
  return actor.isActive && actor.role === 'PLATFORM_SUPER_ADMIN';
}

/**
 * PLATFORM_SUPER_ADMIN can inspect any organization and any section
 * both before and after customer access is granted.
 */
export function assertCanInspectOrganization(
  actor: AuthActor,
  targetOrg: OrganizationAccessContext
): void {
  assertActiveActor(actor);

  if (actor.role === 'PLATFORM_SUPER_ADMIN') {
    return;
  }

  if (actor.organizationId !== targetOrg.id) {
    throw new PermissionError(
      'Cross-organization access is denied.',
      'CROSS_TENANT_DENIED',
      403
    );
  }

  assertActiveTenantSubscription(targetOrg);
}

/**
 * Verifies whether the actor can perform an action in a specific section
 * of the target organization.
 */
export function canAccessSection(
  actor: AuthActor,
  targetOrg: OrganizationAccessContext,
  section: SectionKey,
  action: SectionAction = 'view'
): boolean {
  if (!actor.isActive) {
    return false;
  }

  // PLATFORM_SUPER_ADMIN can inspect/access any org section regardless of customer access grants.
  if (actor.role === 'PLATFORM_SUPER_ADMIN') {
    return true;
  }

  if (actor.organizationId !== targetOrg.id) {
    return false;
  }

  if (!targetOrg.isActive) {
    return false;
  }

  if (
    targetOrg.subscriptionStatus &&
    targetOrg.subscriptionStatus !== 'ACTIVE' &&
    targetOrg.subscriptionStatus !== 'TRIAL'
  ) {
    return false;
  }

  const orgAllowedSections = parseAllowedSections(targetOrg.allowedSectionsJson);
  if (!orgAllowedSections.has(section)) {
    return false;
  }

  if (actor.role === 'ORG_ROOT_ADMIN') {
    return true;
  }

  const roleCeiling = ROLE_ALLOWED_SECTIONS[actor.role];
  if (!roleCeiling.includes(section)) {
    return false;
  }

  if (action === 'approve' && !ROLE_APPROVAL_CAPABLE.has(actor.role)) {
    return false;
  }

  if (actor.role === 'VIEWER' && action !== 'view') {
    return false;
  }

  const permissions = parseSectionPermissions(actor.sectionPermissionsJson);
  const sectionPerm = permissions[section];
  if (!sectionPerm) {
    return false;
  }

  return sectionPerm[action] === true;
}

export function assertSectionAccess(
  actor: AuthActor,
  targetOrg: OrganizationAccessContext,
  section: SectionKey,
  action: SectionAction = 'view'
): void {
  assertActiveActor(actor);
  assertCanInspectOrganization(actor, targetOrg);

  if (!canAccessSection(actor, targetOrg, section, action)) {
    throw new PermissionError(
      `Role ${actor.role} is not permitted to ${action} section '${section}'.`,
      'SECTION_ACCESS_DENIED',
      403
    );
  }
}

export function assertPlatformSuperAdmin(actor: AuthActor, actionLabel: string): void {
  assertActiveActor(actor);
  if (actor.role !== 'PLATFORM_SUPER_ADMIN') {
    throw new PermissionError(
      `Only PLATFORM_SUPER_ADMIN can ${actionLabel}.`,
      'SUPER_ADMIN_REQUIRED',
      403
    );
  }
}

export function assertCanManageSubscriptions(actor: AuthActor): void {
  assertPlatformSuperAdmin(actor, 'manage plans and subscriptions');
}

export function assertCanToggleOrgSectionAccess(actor: AuthActor): void {
  assertPlatformSuperAdmin(actor, 'toggle organization section access');
}

/**
 * Enforces ORG_ROOT_ADMIN (or PLATFORM_SUPER_ADMIN) rules for user management
 * and assigning category admin roles + section permissions within an organization.
 */
export function assertCanAssignRoleAndPermissions(
  actor: AuthActor,
  targetOrg: OrganizationAccessContext,
  targetRole: UserRole,
  assignedPermissions?: SectionPermissionsMap
): void {
  assertActiveActor(actor);

  if (actor.role === 'PLATFORM_SUPER_ADMIN') {
    return;
  }

  if (actor.role !== 'ORG_ROOT_ADMIN') {
    throw new PermissionError(
      'Only ORG_ROOT_ADMIN or PLATFORM_SUPER_ADMIN can manage organization users and roles.',
      'ORG_ADMIN_REQUIRED',
      403
    );
  }

  if (actor.organizationId !== targetOrg.id) {
    throw new PermissionError(
      'ORG_ROOT_ADMIN can only manage users inside their own organization.',
      'CROSS_TENANT_DENIED',
      403
    );
  }

  assertActiveTenantSubscription(targetOrg);

  if (!ORG_ASSIGNABLE_ROLES.includes(targetRole)) {
    throw new PermissionError(
      `ORG_ROOT_ADMIN cannot assign role '${targetRole}'. Assignable roles: ${ORG_ASSIGNABLE_ROLES.join(', ')}.`,
      'ROLE_ASSIGNMENT_FORBIDDEN',
      403
    );
  }

  if (assignedPermissions) {
    if (targetRole === 'MERCHANDISER' && assignedPermissions.approvals?.approve) {
      throw new PermissionError(
        'Maker-checker policy forbids granting approval permission to MERCHANDISER.',
        'SELF_APPROVAL_POLICY_VIOLATION',
        403
      );
    }

    if (targetRole === 'VIEWER') {
      for (const [section, perm] of Object.entries(assignedPermissions)) {
        if (perm && (perm.create || perm.edit || perm.delete || perm.approve)) {
          throw new PermissionError(
            `VIEWER role is strictly read-only and cannot be granted write/approve rights on '${section}'.`,
            'VIEWER_READ_ONLY_POLICY',
            403
          );
        }
      }
    }

    const orgSections = parseAllowedSections(targetOrg.allowedSectionsJson);
    for (const [section, perm] of Object.entries(assignedPermissions)) {
      if (!perm) continue;
      const hasAnyTrue = Boolean(
        perm.view || perm.create || perm.edit || perm.delete || perm.approve
      );
      if (hasAnyTrue && !orgSections.has(section as SectionKey)) {
        throw new PermissionError(
          `Cannot grant permissions for disabled organization section '${section}'.`,
          'ORG_SECTION_NOT_ENABLED',
          400
        );
      }
    }
  }
}

/**
 * Enforces maker-checker rule:
 * - MERCHANDISER (and non-approver roles) cannot approve versions.
 * - No user may self-approve a CostingVersion they created.
 * - Version must be in PENDING_APPROVAL state and unlocked.
 */
export function assertCanApproveOrRejectVersion(
  actor: AuthActor,
  version: CostingVersionTarget,
  targetOrg: OrganizationAccessContext
): void {
  assertSectionAccess(actor, targetOrg, 'approvals', 'approve');

  if (!ROLE_APPROVAL_CAPABLE.has(actor.role)) {
    throw new PermissionError(
      `Role ${actor.role} is not permitted to approve or reject costing versions.`,
      'APPROVAL_ROLE_REQUIRED',
      403
    );
  }

  if (version.createdById === actor.id) {
    throw new PermissionError(
      'Maker-checker violation: users cannot self-approve or self-reject their own costing version.',
      'SELF_APPROVAL_FORBIDDEN',
      403
    );
  }

  if (version.isLocked || version.approvalStatus === 'APPROVED') {
    throw new PermissionError(
      'Approved or locked costing versions cannot be re-decided.',
      'LOCKED_VERSION_IMMUTABLE',
      409
    );
  }

  if (version.approvalStatus !== 'PENDING_APPROVAL') {
    throw new PermissionError(
      `Only PENDING_APPROVAL versions can be approved or rejected (current status: ${version.approvalStatus}).`,
      'INVALID_VERSION_STATE',
      409
    );
  }
}

/**
 * Enforces immutability of locked/APPROVED costing versions and edit permissions.
 */
export function assertCanEditCostingVersion(
  actor: AuthActor,
  version: CostingVersionTarget,
  targetOrg: OrganizationAccessContext
): void {
  assertSectionAccess(actor, targetOrg, 'costing', 'edit');

  if (version.isLocked || version.approvalStatus === 'APPROVED') {
    throw new PermissionError(
      'Locked APPROVED costing versions cannot be edited directly. Create a new revision instead.',
      'LOCKED_VERSION_IMMUTABLE',
      409
    );
  }
}

/**
 * Writes an AuditLog record after asserting PLATFORM_SUPER_ADMIN privileges.
 */
export async function recordPlatformAuditLog(
  client: AuditLogClient,
  actor: AuthActor,
  entry: {
    organizationId?: string | null;
    entityType: string;
    entityId: string;
    action: AuditAction;
    summary: string;
    beforeJson?: unknown;
    afterJson?: unknown;
    ipAddress?: string | null;
  }
): Promise<void> {
  assertPlatformSuperAdmin(actor, 'write platform audit log entries');

  await client.auditLog.create({
    data: {
      organizationId: entry.organizationId ?? null,
      userId: actor.id,
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      summary: entry.summary,
      beforeJson: entry.beforeJson,
      afterJson: entry.afterJson,
      ipAddress: entry.ipAddress ?? null,
    },
  });
}

/**
 * Helper for PLATFORM_SUPER_ADMIN to toggle an organization's allowed sections
 * and record an AuditLog entry atomically or sequentially.
 */
export async function executeSuperAdminSectionToggle<T>(
  client: AuditLogClient,
  actor: AuthActor,
  params: {
    organizationId: string;
    beforeSections: SectionKey[];
    afterSections: SectionKey[];
    ipAddress?: string | null;
  },
  applyChange: (allowedSections: SectionKey[]) => Promise<T>
): Promise<T> {
  assertCanToggleOrgSectionAccess(actor);

  const uniqueSections = Array.from(new Set(params.afterSections));
  const result = await applyChange(uniqueSections);

  await recordPlatformAuditLog(client, actor, {
    organizationId: params.organizationId,
    entityType: 'Organization',
    entityId: params.organizationId,
    action: 'PERMISSION_CHANGE',
    summary: `Updated organization allowed sections (${uniqueSections.join(', ')})`,
    beforeJson: { allowedSections: params.beforeSections },
    afterJson: { allowedSections: uniqueSections },
    ipAddress: params.ipAddress,
  });

  return result;
}
