import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateCmPerDozen,
  calculateCostingSummary,
  calculateKnitFabricConsumption,
  calculateOrderTotalUsd,
  calculateReverseTargetFob,
  calculateWovenFabricConsumption,
  formatBdt,
  formatUsd,
} from '../src/lib/costingEngine';
import {
  computeCanonicalNtSs27104V11,
  NT_SS27_104_V11_PARAMS,
} from '../src/lib/canonicalStyles';
import {
  getBootstrapSuperAdminConfig,
  hashPassword,
  verifyPassword,
} from '../src/lib/auth';
import {
  resolvePostLoginRedirect,
  sanitizeNextRedirectPath,
} from '../src/lib/redirectSafety';
import {
  assertCanApproveOrRejectVersion,
  assertCanAssignRoleAndPermissions,
  assertCanEditCostingVersion,
  assertSectionAccess,
  normalizeRoleAlias,
  PermissionError,
} from '../src/lib/permissions';

test('knit and woven consumption formulas produce deterministic rounded values', () => {
  const knit = calculateKnitFabricConsumption({
    bodyLength: 74,
    sleeveLength: 24,
    lengthAllowance: 4,
    halfChest: 56,
    chestAllowance: 3,
    gsm: 200,
    wastagePct: 5.5,
  });
  assert.equal(knit.kgPerDozen, 3.0475);
  assert.equal(knit.kgPerPiece, 0.254);

  const woven = calculateWovenFabricConsumption({
    bodyLength: 72,
    lengthAllowance: 4,
    halfChest: 54,
    chestAllowance: 3,
    fabricWidthInch: 58,
    wastagePct: 5,
  });
  assert.equal(woven.ydsPerDozen, 20.5838);
  assert.equal(woven.ydsPerPiece, 1.7153);
});

test('NT-SS27-104 v1.1 canonical costing produces exact FOB, BDT, margin, and order total', () => {
  const canonical = computeCanonicalNtSs27104V11();
  assert.equal(NT_SS27_104_V11_PARAMS.season, 'SS27');
  assert.equal(NT_SS27_104_V11_PARAMS.orderQuantity, 12000);
  assert.equal(canonical.summary.fobPerPieceUsd, 3.39);
  assert.equal(canonical.summary.fobPerPieceBdt, 406.8);
  assert.equal(canonical.summary.netMarginPct, 13.8);
  assert.equal(canonical.orderTotalUsd, 40680);
});

test('currency and order total formatting avoids broken symbols and formats thousands cleanly', () => {
  assert.equal(calculateOrderTotalUsd(3.39, 12000), 40680);
  assert.equal(formatUsd(40680), '$40,680.00');
  assert.equal(formatUsd(3.39), '$3.39');
  assert.equal(formatBdt(406.8), 'BDT 406.80');
  assert.notEqual(formatUsd(calculateOrderTotalUsd(3.39, 12000)), '$406.80');
  assert.equal(formatBdt(406.8).includes('৳'), false);
});

test('CM per dozen and reverse target FOB calculations handle efficiency and margin accurately', () => {
  const cm = calculateCmPerDozen(
    { smvMinutes: 7.9, costPerMinuteBdt: 9, lineEfficiencyPct: 68 },
    120
  );
  assert.equal(cm.cmPerDozenBdt, 1254.7059);
  assert.equal(cm.cmPerPieceUsd, 0.8713);

  const summary = calculateCostingSummary({
    fabricCostPerDozenUsd: 17.7574,
    trimsCostPerDozenUsd: 1.6089,
    cmCostPerDozenBdt: cm.cmPerDozenBdt,
    otherCostPerDozenUsd: 4.56,
    commercialCostPct: 2,
    profitMarginPct: 16,
    exchangeRateBdtPerUsd: 120,
  });
  const reverse = calculateReverseTargetFob({
    targetFobPerPieceUsd: 3.45,
    totalDozenCostUsd: summary.totalDozenCostUsd,
    exchangeRateBdtPerUsd: 120,
  });
  assert.equal(reverse.isProfitable, true);
  assert.equal(reverse.netMarginPct > 13, true);
});

test('RBAC, maker-checker, locked snapshot, and VIEWER constraints are enforced', () => {
  const org = {
    id: 'org-1',
    isActive: true,
    allowedSectionsJson: ['costing', 'approvals', 'reports', 'admin'],
    subscriptionStatus: 'ACTIVE' as const,
  };

  assert.equal(normalizeRoleAlias('SUPER_ADMIN'), 'PLATFORM_SUPER_ADMIN');
  assert.equal(normalizeRoleAlias('ORG_ADMIN'), 'ORG_ROOT_ADMIN');
  assert.equal(normalizeRoleAlias('APPROVER'), 'APPROVAL_ADMIN');

  const merch = {
    id: 'u-merch',
    organizationId: 'org-1',
    role: 'MERCHANDISER' as const,
    isActive: true,
    sectionPermissionsJson: {
      costing: { view: true, create: true, edit: true, delete: false },
      approvals: { view: true, create: true, edit: false, delete: false, approve: false },
    },
  };

  const approver = {
    id: 'u-appr',
    organizationId: 'org-1',
    role: 'APPROVAL_ADMIN' as const,
    isActive: true,
    sectionPermissionsJson: {
      approvals: { view: true, create: true, edit: true, delete: false, approve: true },
    },
  };

  // Maker cannot self-approve even if role is APPROVAL_ADMIN
  assert.throws(
    () =>
      assertCanApproveOrRejectVersion(
        approver,
        {
          id: 'v1',
          organizationId: 'org-1',
          createdById: approver.id,
          approvalStatus: 'PENDING_APPROVAL',
          isLocked: false,
        },
        org
      ),
    (err: unknown) => err instanceof PermissionError && err.code === 'SELF_APPROVAL_FORBIDDEN'
  );

  // Locked APPROVED version cannot be edited
  assert.throws(
    () =>
      assertCanEditCostingVersion(
        merch,
        {
          id: 'v1',
          organizationId: 'org-1',
          createdById: merch.id,
          approvalStatus: 'APPROVED',
          isLocked: true,
        },
        org
      ),
    (err: unknown) => err instanceof PermissionError && err.code === 'LOCKED_VERSION_IMMUTABLE'
  );

  // VIEWER cannot mutate costing
  const viewer = {
    id: 'u-view',
    organizationId: 'org-1',
    role: 'VIEWER' as const,
    isActive: true,
    sectionPermissionsJson: {
      costing: { view: true, create: true, edit: true, delete: false },
    },
  };
  assert.throws(
    () => assertSectionAccess(viewer, org, 'costing', 'edit'),
    (err: unknown) => err instanceof PermissionError
  );

  // ORG_ROOT_ADMIN can promote/assign additional ORG_ROOT_ADMIN inside their org
  const rootAdmin = {
    id: 'u-root',
    organizationId: 'org-1',
    role: 'ORG_ROOT_ADMIN' as const,
    isActive: true,
  };
  assert.doesNotThrow(() =>
    assertCanAssignRoleAndPermissions(rootAdmin, org, 'ORG_ROOT_ADMIN', {
      costing: { view: true, create: true, edit: true, delete: true },
    })
  );
});

test('password hashing and Super Admin bootstrap config work securely', () => {
  const cfg = getBootstrapSuperAdminConfig();
  assert.equal(cfg.email, process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase() || 'istiakmahmud3030@gmail.com');
  assert.equal(cfg.password, process.env.SUPER_ADMIN_PASSWORD?.trim() || 'istiakmahmud3030');

  const hashed = hashPassword('StrongPass#2026');
  assert.equal(hashed.startsWith('scrypt:'), true);
  assert.equal(verifyPassword('StrongPass#2026', hashed), true);
  assert.equal(verifyPassword('WrongPass', hashed), false);
});

test('next redirect hardening blocks open/protocol-relative redirects and preserves valid relative paths', () => {
  assert.equal(sanitizeNextRedirectPath('/super-admin'), '/super-admin');
  assert.equal(sanitizeNextRedirectPath('/dashboard/reports?tab=diff'), '/dashboard/reports?tab=diff');

  // Unsafe inputs fall back strictly to /dashboard
  assert.equal(sanitizeNextRedirectPath('https://evil.example/phish'), '/dashboard');
  assert.equal(sanitizeNextRedirectPath('//evil.example/phish'), '/dashboard');
  assert.equal(sanitizeNextRedirectPath('/\\evil.example'), '/dashboard');
  assert.equal(sanitizeNextRedirectPath('%2F%2Fevil.example'), '/dashboard');
  assert.equal(sanitizeNextRedirectPath('javascript:alert(1)'), '/dashboard');
  assert.equal(sanitizeNextRedirectPath('/dashboard\nLocation: evil'), '/dashboard');

  // Post-login role fallback behavior
  assert.equal(resolvePostLoginRedirect(null, 'PLATFORM_SUPER_ADMIN'), '/super-admin');
  assert.equal(resolvePostLoginRedirect(null, 'ORG_ROOT_ADMIN'), '/dashboard');
  assert.equal(resolvePostLoginRedirect('//evil.example', 'PLATFORM_SUPER_ADMIN'), '/dashboard');
  assert.equal(resolvePostLoginRedirect('/super-admin', 'PLATFORM_SUPER_ADMIN'), '/super-admin');
});
