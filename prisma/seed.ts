import { createHash, randomBytes, scryptSync } from 'node:crypto';
import {
  ApprovalStatus,
  AuditAction,
  CostingCommentKind,
  CostingSheetStatus,
  MaterialCategory,
  Prisma,
  PrismaClient,
  SubscriptionPlan,
  SubscriptionStatus,
  TechPackFileType,
  UserRole,
} from '@prisma/client';
import {
  calculateCmPerDozen,
  calculateCostingSummary,
  calculateKnitFabricConsumption,
  round2,
  round4,
} from '../src/lib/costingEngine';
import {
  computeCanonicalNtSs27104V11,
  NT_SS27_104_V11_PARAMS,
} from '../src/lib/canonicalStyles';

const prisma = new PrismaClient();

type SectionKey =
  | 'costing'
  | 'approvals'
  | 'inventory'
  | 'techpacks'
  | 'buyers'
  | 'reports'
  | 'admin';

type SectionPermission = {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  approve?: boolean;
};

type SectionPermissionsMap = Record<SectionKey, SectionPermission>;

function hashScryptPassword(plainText: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(plainText, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function hashDemoPassword(plainText: string): string {
  // Deterministic SHA-256 digest for repeatable local seed records; verified alongside scrypt hashes in src/lib/auth.ts.
  return `sha256:${createHash('sha256').update(plainText).digest('hex')}`;
}

function buildPermissions(overrides: Partial<SectionPermissionsMap>): Prisma.InputJsonValue {
  const base: SectionPermissionsMap = {
    costing: { view: false, create: false, edit: false, delete: false },
    approvals: { view: false, create: false, edit: false, delete: false, approve: false },
    inventory: { view: false, create: false, edit: false, delete: false },
    techpacks: { view: false, create: false, edit: false, delete: false },
    buyers: { view: false, create: false, edit: false, delete: false },
    reports: { view: false, create: false, edit: false, delete: false },
    admin: { view: false, create: false, edit: false, delete: false },
  };
  return { ...base, ...overrides } satisfies SectionPermissionsMap;
}

function calcLineCost(consumption: number, wastagePct: number, unitPrice: number): number {
  return round4(consumption * (1 + wastagePct / 100) * unitPrice);
}

async function main(): Promise<void> {
  const allowedSections: SectionKey[] = [
    'costing',
    'approvals',
    'inventory',
    'techpacks',
    'buyers',
    'reports',
    'admin',
  ];

  // 1. Platform Super Admin (global, not bound to a single tenant)
  const platformAdmin = await prisma.user.upsert({
    where: { email: 'superadmin@apparealflow.io' },
    update: {
      name: 'Platform Super Admin',
      role: UserRole.PLATFORM_SUPER_ADMIN,
      isActive: true,
    },
    create: {
      organizationId: null,
      email: 'superadmin@apparealflow.io',
      name: 'Platform Super Admin',
      passwordHash: hashDemoPassword('SuperAdmin#2026'),
      role: UserRole.PLATFORM_SUPER_ADMIN,
      sectionPermissionsJson: buildPermissions({
        costing: { view: true, create: true, edit: true, delete: true },
        approvals: { view: true, create: true, edit: true, delete: true, approve: true },
        inventory: { view: true, create: true, edit: true, delete: true },
        techpacks: { view: true, create: true, edit: true, delete: true },
        buyers: { view: true, create: true, edit: true, delete: true },
        reports: { view: true, create: true, edit: true, delete: true },
        admin: { view: true, create: true, edit: true, delete: true },
      }),
      isActive: true,
    },
  });

  // 1b. Platform Owner Super Admin bootstrap (syncs/re-hashes existing or new DB user)
  const bootstrapSuperAdminEmail = (
    process.env.SUPER_ADMIN_EMAIL?.trim() || 'istiakmahmud3030@gmail.com'
  ).toLowerCase();
  const bootstrapSuperAdminPassword =
    process.env.SUPER_ADMIN_PASSWORD?.trim() || 'istiakmahmud3030';
  const ownerPerms = buildPermissions({
    costing: { view: true, create: true, edit: true, delete: true },
    approvals: { view: true, create: true, edit: true, delete: true, approve: true },
    inventory: { view: true, create: true, edit: true, delete: true },
    techpacks: { view: true, create: true, edit: true, delete: true },
    buyers: { view: true, create: true, edit: true, delete: true },
    reports: { view: true, create: true, edit: true, delete: true },
    admin: { view: true, create: true, edit: true, delete: true },
  });
  const ownerPasswordHash = hashScryptPassword(bootstrapSuperAdminPassword);
  await prisma.user.upsert({
    where: { email: bootstrapSuperAdminEmail },
    update: {
      role: UserRole.PLATFORM_SUPER_ADMIN,
      organizationId: null,
      isActive: true,
      passwordHash: ownerPasswordHash,
      sectionPermissionsJson: ownerPerms,
    },
    create: {
      organizationId: null,
      email: bootstrapSuperAdminEmail,
      name: 'Platform Super Admin',
      passwordHash: ownerPasswordHash,
      role: UserRole.PLATFORM_SUPER_ADMIN,
      sectionPermissionsJson: ownerPerms,
      isActive: true,
    },
  });

  // 2. Demo Organization
  const org = await prisma.organization.upsert({
    where: { slug: 'apex-knitwear-ltd' },
    update: {
      name: 'Apex Knitwear Ltd.',
      allowedSectionsJson: allowedSections,
      isActive: true,
    },
    create: {
      name: 'Apex Knitwear Ltd.',
      slug: 'apex-knitwear-ltd',
      code: 'APEX-01',
      defaultCurrency: 'USD',
      isActive: true,
      allowedSectionsJson: allowedSections,
    },
  });

  // 3. Organization Subscription
  const periodStart = new Date('2026-01-01T00:00:00.000Z');
  const periodEnd = new Date('2027-01-01T00:00:00.000Z');

  const existingSubscription = await prisma.subscription.findFirst({
    where: { organizationId: org.id },
  });

  if (!existingSubscription) {
    await prisma.subscription.create({
      data: {
        organizationId: org.id,
        plan: SubscriptionPlan.ENTERPRISE,
        status: SubscriptionStatus.ACTIVE,
        maxUsers: 100,
        maxCostingSheets: 5000,
        billingEmail: 'billing@apexknitwear.example',
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
      },
    });
  }

  // Additional Demo Organizations for Super Admin multi-tenant governance
  const deltaOrg = await prisma.organization.upsert({
    where: { slug: 'delta-denim-mills' },
    update: {},
    create: {
      name: 'Delta Denim & Woven Mills',
      slug: 'delta-denim-mills',
      code: 'DELTA-02',
      defaultCurrency: 'USD',
      isActive: false,
      allowedSectionsJson: ['costing', 'approvals', 'inventory', 'buyers'],
    },
  });
  const existingDeltaSub = await prisma.subscription.findFirst({
    where: { organizationId: deltaOrg.id },
  });
  if (!existingDeltaSub) {
    await prisma.subscription.create({
      data: {
        organizationId: deltaOrg.id,
        plan: SubscriptionPlan.GROWTH,
        status: SubscriptionStatus.TRIAL,
        maxUsers: 25,
        maxCostingSheets: 500,
        billingEmail: 'ops@deltadenim.example',
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        trialEndsAt: new Date('2027-01-15T00:00:00.000Z'),
      },
    });
  }

  const metroOrg = await prisma.organization.upsert({
    where: { slug: 'metrostitch-apparels' },
    update: {},
    create: {
      name: 'MetroStitch Apparels',
      slug: 'metrostitch-apparels',
      code: 'METRO-03',
      defaultCurrency: 'USD',
      isActive: true,
      allowedSectionsJson: ['costing', 'buyers', 'reports'],
    },
  });
  const existingMetroSub = await prisma.subscription.findFirst({
    where: { organizationId: metroOrg.id },
  });
  if (!existingMetroSub) {
    await prisma.subscription.create({
      data: {
        organizationId: metroOrg.id,
        plan: SubscriptionPlan.STARTER,
        status: SubscriptionStatus.ACTIVE,
        maxUsers: 10,
        maxCostingSheets: 100,
        billingEmail: 'accounts@metrostitch.example',
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
      },
    });
  }

  // 4. Tenant Users across all organization roles
  const fullOrgAdminPerms = buildPermissions({
    costing: { view: true, create: true, edit: true, delete: true },
    approvals: { view: true, create: true, edit: true, delete: true, approve: true },
    inventory: { view: true, create: true, edit: true, delete: true },
    techpacks: { view: true, create: true, edit: true, delete: true },
    buyers: { view: true, create: true, edit: true, delete: true },
    reports: { view: true, create: true, edit: true, delete: true },
    admin: { view: true, create: true, edit: true, delete: true },
  });

  const orgRootAdmin = await prisma.user.upsert({
    where: { email: 'root.admin@apexknitwear.example' },
    update: { organizationId: org.id, role: UserRole.ORG_ROOT_ADMIN },
    create: {
      organizationId: org.id,
      email: 'root.admin@apexknitwear.example',
      name: 'Tariq Rahman',
      passwordHash: hashDemoPassword('OrgRoot#2026'),
      role: UserRole.ORG_ROOT_ADMIN,
      sectionPermissionsJson: fullOrgAdminPerms,
    },
  });

  const localOrgAdminPasswordHash = hashScryptPassword(
    process.env.SEED_ORG_ADMIN_PASSWORD?.trim() || 'OrgAdmin123!'
  );
  await prisma.user.upsert({
    where: { email: 'orgadmin@apparelflow.local' },
    update: {
      organizationId: org.id,
      role: UserRole.ORG_ROOT_ADMIN,
      isActive: true,
      passwordHash: localOrgAdminPasswordHash,
      sectionPermissionsJson: fullOrgAdminPerms,
    },
    create: {
      organizationId: org.id,
      email: 'orgadmin@apparelflow.local',
      name: 'Org Admin',
      passwordHash: localOrgAdminPasswordHash,
      role: UserRole.ORG_ROOT_ADMIN,
      sectionPermissionsJson: fullOrgAdminPerms,
      isActive: true,
    },
  });

  const costingAdmin = await prisma.user.upsert({
    where: { email: 'costing.admin@apexknitwear.example' },
    update: { organizationId: org.id, role: UserRole.COSTING_ADMIN },
    create: {
      organizationId: org.id,
      email: 'costing.admin@apexknitwear.example',
      name: 'Nadia Karim',
      passwordHash: hashDemoPassword('Costing#2026'),
      role: UserRole.COSTING_ADMIN,
      sectionPermissionsJson: buildPermissions({
        costing: { view: true, create: true, edit: true, delete: true },
        approvals: { view: true, create: true, edit: false, delete: false, approve: false },
        inventory: { view: true, create: false, edit: false, delete: false },
        techpacks: { view: true, create: false, edit: false, delete: false },
        buyers: { view: true, create: true, edit: true, delete: false },
        reports: { view: true, create: true, edit: false, delete: false },
      }),
    },
  });

  const approvalAdmin = await prisma.user.upsert({
    where: { email: 'approval.admin@apexknitwear.example' },
    update: { organizationId: org.id, role: UserRole.APPROVAL_ADMIN },
    create: {
      organizationId: org.id,
      email: 'approval.admin@apexknitwear.example',
      name: 'Farhan Ahmed',
      passwordHash: hashDemoPassword('Approval#2026'),
      role: UserRole.APPROVAL_ADMIN,
      sectionPermissionsJson: buildPermissions({
        costing: { view: true, create: false, edit: false, delete: false },
        approvals: { view: true, create: true, edit: true, delete: false, approve: true },
        buyers: { view: true, create: false, edit: false, delete: false },
        reports: { view: true, create: true, edit: false, delete: false },
      }),
    },
  });

  const inventoryAdmin = await prisma.user.upsert({
    where: { email: 'inventory.admin@apexknitwear.example' },
    update: { organizationId: org.id, role: UserRole.INVENTORY_ADMIN },
    create: {
      organizationId: org.id,
      email: 'inventory.admin@apexknitwear.example',
      name: 'Sadia Islam',
      passwordHash: hashDemoPassword('Inventory#2026'),
      role: UserRole.INVENTORY_ADMIN,
      sectionPermissionsJson: buildPermissions({
        costing: { view: true, create: false, edit: false, delete: false },
        inventory: { view: true, create: true, edit: true, delete: true },
        reports: { view: true, create: false, edit: false, delete: false },
      }),
    },
  });

  const techpackAdmin = await prisma.user.upsert({
    where: { email: 'techpack.admin@apexknitwear.example' },
    update: { organizationId: org.id, role: UserRole.TECHPACK_ADMIN },
    create: {
      organizationId: org.id,
      email: 'techpack.admin@apexknitwear.example',
      name: 'Imran Chowdhury',
      passwordHash: hashDemoPassword('Techpack#2026'),
      role: UserRole.TECHPACK_ADMIN,
      sectionPermissionsJson: buildPermissions({
        costing: { view: true, create: false, edit: false, delete: false },
        techpacks: { view: true, create: true, edit: true, delete: true },
        buyers: { view: true, create: false, edit: false, delete: false },
      }),
    },
  });

  const merchandiser = await prisma.user.upsert({
    where: { email: 'merchandiser@apexknitwear.example' },
    update: { organizationId: org.id, role: UserRole.MERCHANDISER },
    create: {
      organizationId: org.id,
      email: 'merchandiser@apexknitwear.example',
      name: 'Mehedi Hasan',
      passwordHash: hashDemoPassword('Merch#2026'),
      role: UserRole.MERCHANDISER,
      sectionPermissionsJson: buildPermissions({
        costing: { view: true, create: true, edit: true, delete: false },
        approvals: { view: true, create: true, edit: false, delete: false, approve: false },
        inventory: { view: true, create: false, edit: false, delete: false },
        techpacks: { view: true, create: true, edit: false, delete: false },
        buyers: { view: true, create: false, edit: false, delete: false },
        reports: { view: true, create: false, edit: false, delete: false },
      }),
    },
  });

  // 5. Buyers
  const buyerNord = await prisma.buyer.upsert({
    where: {
      organizationId_code: {
        organizationId: org.id,
        code: 'NORD-EU',
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      name: 'NordThread Apparel AB',
      code: 'NORD-EU',
      country: 'Sweden',
      contactName: 'Astrid Lindqvist',
      contactEmail: 'sourcing@nordthread.example',
      paymentTerms: 'LC 60 Days',
      defaultCurrency: 'USD',
      targetMarginPct: 16.0,
    },
  });

  const buyerMetro = await prisma.buyer.upsert({
    where: {
      organizationId_code: {
        organizationId: org.id,
        code: 'METRO-US',
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      name: 'MetroWear Retail Inc.',
      code: 'METRO-US',
      country: 'United States',
      contactName: 'Daniel Brooks',
      contactEmail: 'buying@metrowear.example',
      paymentTerms: 'TT 30 Days',
      defaultCurrency: 'USD',
      targetMarginPct: 14.5,
    },
  });

  // 6. Master Materials
  const jerseyFabric = await prisma.masterMaterial.upsert({
    where: {
      organizationId_sku: {
        organizationId: org.id,
        sku: 'FAB-SJ-180-COT',
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      sku: 'FAB-SJ-180-COT',
      name: '180 GSM Combed Single Jersey',
      category: MaterialCategory.FABRIC,
      subCategory: 'Single Jersey',
      composition: '100% Organic Combed Cotton',
      gsm: 180,
      widthOrSize: '64 inch open width',
      unit: 'KG',
      unitPrice: 5.4,
      supplierName: 'Square Textiles PLC',
      leadTimeDays: 18,
      moq: 300,
      stockQty: 1450,
    },
  });

  const ribFabric = await prisma.masterMaterial.upsert({
    where: {
      organizationId_sku: {
        organizationId: org.id,
        sku: 'FAB-RIB-220-LYC',
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      sku: 'FAB-RIB-220-LYC',
      name: '220 GSM 1x1 Cotton Lycra Rib',
      category: MaterialCategory.FABRIC,
      subCategory: 'Rib Knit',
      composition: '95% Cotton / 5% Elastane',
      gsm: 220,
      widthOrSize: '48 inch tubular',
      unit: 'KG',
      unitPrice: 6.1,
      supplierName: 'Square Textiles PLC',
      leadTimeDays: 18,
      moq: 100,
      stockQty: 420,
    },
  });

  const threadTrim = await prisma.masterMaterial.upsert({
    where: {
      organizationId_sku: {
        organizationId: org.id,
        sku: 'TRM-THR-402',
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      sku: 'TRM-THR-402',
      name: 'Spun Polyester Sewing Thread 40/2',
      category: MaterialCategory.TRIM,
      subCategory: 'Sewing Thread',
      composition: '100% Spun Polyester',
      widthOrSize: '4000M Cone',
      unit: 'CONE',
      unitPrice: 1.35,
      supplierName: 'Coats Bangladesh',
      leadTimeDays: 7,
      moq: 100,
      stockQty: 860,
    },
  });

  const labelTrim = await prisma.masterMaterial.upsert({
    where: {
      organizationId_sku: {
        organizationId: org.id,
        sku: 'TRM-LBL-MAIN',
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      sku: 'TRM-LBL-MAIN',
      name: 'Woven Satin Main + Care Label Set',
      category: MaterialCategory.TRIM,
      subCategory: 'Labels',
      widthOrSize: '30x55 mm',
      unit: 'PCS',
      unitPrice: 0.045,
      supplierName: 'Avery Dennison Trim',
      leadTimeDays: 12,
      moq: 2000,
      stockQty: 15000,
    },
  });

  const polybagTrim = await prisma.masterMaterial.upsert({
    where: {
      organizationId_sku: {
        organizationId: org.id,
        sku: 'PKG-POLY-REC',
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      sku: 'PKG-POLY-REC',
      name: 'Recycled LDPE Individual Polybag',
      category: MaterialCategory.PACKAGING,
      subCategory: 'Polybag',
      widthOrSize: '10x14 inch',
      unit: 'PCS',
      unitPrice: 0.032,
      supplierName: 'GreenPack Industries',
      leadTimeDays: 10,
      moq: 5000,
      stockQty: 28000,
    },
  });

  // 7. Sample Costing Sheet + Size Ratios + Versions
  const sheet = await prisma.costingSheet.upsert({
    where: {
      organizationId_styleNumber: {
        organizationId: org.id,
        styleNumber: 'NT-SS27-104',
      },
    },
    update: {},
    create: {
      organizationId: org.id,
      buyerId: buyerNord.id,
      styleNumber: 'NT-SS27-104',
      styleName: 'Nordic Essential Heavyweight Crew Tee',
      season: 'SS27',
      garmentType: 'Mens Crewneck T-Shirt',
      orderQuantity: 12000,
      currency: 'USD',
      status: CostingSheetStatus.ACTIVE,
      notes: 'Enzyme silicone wash required; OEKO-TEX Standard 100 certified dye.',
    },
  });

  const sizeRatios = [
    { sizeCode: 'S', ratio: 1, quantity: 2000, sortOrder: 1 },
    { sizeCode: 'M', ratio: 2, quantity: 4000, sortOrder: 2 },
    { sizeCode: 'L', ratio: 2, quantity: 4000, sortOrder: 3 },
    { sizeCode: 'XL', ratio: 1, quantity: 2000, sortOrder: 4 },
  ];

  for (const sr of sizeRatios) {
    await prisma.sizeRatio.upsert({
      where: {
        costingSheetId_sizeCode: {
          costingSheetId: sheet.id,
          sizeCode: sr.sizeCode,
        },
      },
      update: {
        ratio: sr.ratio,
        quantity: sr.quantity,
        sortOrder: sr.sortOrder,
      },
      create: {
        costingSheetId: sheet.id,
        sizeCode: sr.sizeCode,
        ratio: sr.ratio,
        quantity: sr.quantity,
        sortOrder: sr.sortOrder,
      },
    });
  }

  // Version v1.0 (Approved baseline) via costingEngine
  const v1BodyNetCons = calculateKnitFabricConsumption({
    bodyLength: 74,
    sleeveLength: 24,
    lengthAllowance: 4,
    halfChest: 56,
    chestAllowance: 3,
    gsm: 200,
    wastagePct: 0,
  });
  const v1RibNetCons = calculateKnitFabricConsumption({
    bodyLength: 14,
    sleeveLength: 0,
    lengthAllowance: 2,
    halfChest: 22,
    chestAllowance: 2,
    gsm: 220,
    wastagePct: 0,
  });
  const v1BodyCons = calculateKnitFabricConsumption({
    bodyLength: 74,
    sleeveLength: 24,
    lengthAllowance: 4,
    halfChest: 56,
    chestAllowance: 3,
    gsm: 200,
    wastagePct: 6.5,
  });
  const v1RibCons = calculateKnitFabricConsumption({
    bodyLength: 14,
    sleeveLength: 0,
    lengthAllowance: 2,
    halfChest: 22,
    chestAllowance: 2,
    gsm: 220,
    wastagePct: 5.0,
  });
  const v1BodyCost = round4(v1BodyCons.kgPerPiece * 5.4);
  const v1RibCost = round4(v1RibCons.kgPerPiece * 6.1);
  const v1FabricCost = round4(v1BodyCost + v1RibCost);

  const v1ThreadCost = calcLineCost(0.04, 2.0, 1.35);
  const v1LabelCost = calcLineCost(1.0, 3.0, 0.045);
  const v1PolyCost = calcLineCost(1.0, 2.0, 0.032);
  const v1TrimsCost = round4(v1ThreadCost + v1LabelCost + v1PolyCost);

  const v1WashCost = 0.22;
  const v1PrintCost = 0.18;
  const v1OtherCost = round4(v1WashCost + v1PrintCost);

  const v1Smv = 8.5;
  const v1Eff = 65.0;
  const v1Cm = calculateCmPerDozen(
    { smvMinutes: v1Smv, costPerMinuteBdt: 9.0, lineEfficiencyPct: v1Eff },
    120
  );
  const v1Summary = calculateCostingSummary({
    fabricCostPerDozenUsd: round4(v1FabricCost * 12),
    trimsCostPerDozenUsd: round4(v1TrimsCost * 12),
    cmCostPerDozenBdt: v1Cm.cmPerDozenBdt,
    otherCostPerDozenUsd: round4(v1OtherCost * 12),
    commercialCostPct: 2.0,
    profitMarginPct: 15.0,
    exchangeRateBdtPerUsd: 120,
  });

  const existingV1 = await prisma.costingVersion.findUnique({
    where: {
      costingSheetId_versionLabel: {
        costingSheetId: sheet.id,
        versionLabel: 'v1.0',
      },
    },
  });

  const v1 = existingV1
    ? await prisma.costingVersion.update({
        where: { id: existingV1.id },
        data: {
          organizationId: org.id,
          smv: v1Smv,
          efficiencyPct: v1Eff,
          costPerMinute: 0.075,
          exchangeRate: 120,
          commercialCostPct: 2.0,
          cmCost: v1Cm.cmPerPieceUsd ?? 0,
          fabricCost: v1FabricCost,
          trimsCost: v1TrimsCost,
          otherCost: v1OtherCost,
          totalManufacturingCost: v1Summary.costPerPieceUsd,
          marginPct: 15.0,
          netMarginAmount: v1Summary.netMarginPerPieceUsd,
          netMarginPct: v1Summary.netMarginPct,
          fobPrice: v1Summary.fobPerPieceUsd,
        },
      })
    : await prisma.costingVersion.create({
      data: {
        costingSheetId: sheet.id,
        versionLabel: 'v1.0',
        changeReason: 'Initial buyer proto costing submission',
        approvalStatus: ApprovalStatus.APPROVED,
        createdById: merchandiser.id,
        approvedById: approvalAdmin.id,
        approvedAt: new Date('2026-12-01T10:30:00.000Z'),
        isLocked: true,
        smv: v1Smv,
        efficiencyPct: v1Eff,
        costPerMinute: 0.075,
        exchangeRate: 120,
        commercialCostPct: 2.0,
        cmCost: v1Cm.cmPerPieceUsd ?? 0,
        fabricCost: v1FabricCost,
        trimsCost: v1TrimsCost,
        otherCost: v1OtherCost,
        totalManufacturingCost: v1Summary.costPerPieceUsd,
        marginPct: 15.0,
        netMarginAmount: v1Summary.netMarginPerPieceUsd,
        netMarginPct: v1Summary.netMarginPct,
        fobPrice: v1Summary.fobPerPieceUsd,
        targetFobPrice: 3.6,
        fabricItems: {
          create: [
            {
              masterMaterialId: jerseyFabric.id,
              name: jerseyFabric.name,
              placement: 'Body & Sleeves',
              composition: jerseyFabric.composition,
              gsm: 200,
              unit: 'KG',
              consumptionPerPc: v1BodyNetCons.kgPerPiece,
              wastagePct: 6.5,
              unitPrice: 5.4,
              totalCost: v1BodyCost,
              sortOrder: 1,
            },
            {
              masterMaterialId: ribFabric.id,
              name: ribFabric.name,
              placement: 'Neck Rib',
              composition: ribFabric.composition,
              gsm: ribFabric.gsm,
              unit: 'KG',
              consumptionPerPc: v1RibNetCons.kgPerPiece,
              wastagePct: 5.0,
              unitPrice: 6.1,
              totalCost: v1RibCost,
              sortOrder: 2,
            },
          ],
        },
        trimItems: {
          create: [
            {
              masterMaterialId: threadTrim.id,
              name: threadTrim.name,
              category: 'Sewing Thread',
              unit: 'CONE',
              consumptionPerPc: 0.04,
              wastagePct: 2.0,
              unitPrice: 1.35,
              totalCost: v1ThreadCost,
              sortOrder: 1,
            },
            {
              masterMaterialId: labelTrim.id,
              name: labelTrim.name,
              category: 'Labels',
              unit: 'PCS',
              consumptionPerPc: 1.0,
              wastagePct: 3.0,
              unitPrice: 0.045,
              totalCost: v1LabelCost,
              sortOrder: 2,
            },
            {
              masterMaterialId: polybagTrim.id,
              name: polybagTrim.name,
              category: 'Packaging',
              unit: 'PCS',
              consumptionPerPc: 1.0,
              wastagePct: 2.0,
              unitPrice: 0.032,
              totalCost: v1PolyCost,
              sortOrder: 3,
            },
          ],
        },
        otherCosts: {
          create: [
            {
              category: 'Garment Wash',
              description: 'Enzyme silicone bio-wash',
              calculationType: 'FIXED_PER_PC',
              rate: v1WashCost,
              amountPerPc: v1WashCost,
              sortOrder: 1,
            },
            {
              category: 'Chest Print',
              description: '2-color water-based screen print',
              calculationType: 'FIXED_PER_PC',
              rate: v1PrintCost,
              amountPerPc: v1PrintCost,
              sortOrder: 2,
            },
          ],
        },
      },
    });

  // Version v1.1 (Canonical NT-SS27-104 numbers via costingEngine)
  const canonicalV11 = computeCanonicalNtSs27104V11();
  const existingV2 = await prisma.costingVersion.findUnique({
    where: {
      costingSheetId_versionLabel: {
        costingSheetId: sheet.id,
        versionLabel: 'v1.1',
      },
    },
  });

  const v2 = existingV2
    ? await prisma.costingVersion.update({
        where: { id: existingV2.id },
        data: {
          organizationId: org.id,
          smv: NT_SS27_104_V11_PARAMS.smv,
          efficiencyPct: NT_SS27_104_V11_PARAMS.efficiencyPct,
          costPerMinute: round4(NT_SS27_104_V11_PARAMS.costPerMinuteBdt / NT_SS27_104_V11_PARAMS.exchangeRate),
          exchangeRate: NT_SS27_104_V11_PARAMS.exchangeRate,
          commercialCostPct: NT_SS27_104_V11_PARAMS.commercialCostPct,
          cmCost: canonicalV11.cm.cmPerPieceUsd ?? 0,
          fabricCost: canonicalV11.fabricCostPerPc,
          trimsCost: canonicalV11.trimsCostPerPc,
          otherCost: canonicalV11.otherCostPerPc,
          totalManufacturingCost: canonicalV11.summary.costPerPieceUsd,
          marginPct: NT_SS27_104_V11_PARAMS.profitMarginPct,
          netMarginAmount: canonicalV11.summary.netMarginPerPieceUsd,
          netMarginPct: canonicalV11.summary.netMarginPct,
          fobPrice: canonicalV11.summary.fobPerPieceUsd,
          targetFobPrice: NT_SS27_104_V11_PARAMS.targetFobPrice,
        },
      })
    : await prisma.costingVersion.create({
      data: {
        costingSheetId: sheet.id,
        versionLabel: 'v1.1',
        changeReason: 'CAD marker optimization reduced wastage to 5.5% and improved line efficiency to 68%',
        approvalStatus: ApprovalStatus.PENDING_APPROVAL,
        createdById: merchandiser.id,
        approvedById: null,
        isLocked: false,
        smv: NT_SS27_104_V11_PARAMS.smv,
        efficiencyPct: NT_SS27_104_V11_PARAMS.efficiencyPct,
        costPerMinute: round4(NT_SS27_104_V11_PARAMS.costPerMinuteBdt / NT_SS27_104_V11_PARAMS.exchangeRate),
        exchangeRate: NT_SS27_104_V11_PARAMS.exchangeRate,
        commercialCostPct: NT_SS27_104_V11_PARAMS.commercialCostPct,
        cmCost: canonicalV11.cm.cmPerPieceUsd ?? 0,
        fabricCost: canonicalV11.fabricCostPerPc,
        trimsCost: canonicalV11.trimsCostPerPc,
        otherCost: canonicalV11.otherCostPerPc,
        totalManufacturingCost: canonicalV11.summary.costPerPieceUsd,
        marginPct: NT_SS27_104_V11_PARAMS.profitMarginPct,
        netMarginAmount: canonicalV11.summary.netMarginPerPieceUsd,
        netMarginPct: canonicalV11.summary.netMarginPct,
        fobPrice: canonicalV11.summary.fobPerPieceUsd,
        targetFobPrice: NT_SS27_104_V11_PARAMS.targetFobPrice,
        fabricItems: {
          create: [
            {
              masterMaterialId: jerseyFabric.id,
              name: jerseyFabric.name,
              placement: 'Body & Sleeves',
              composition: jerseyFabric.composition,
              gsm: NT_SS27_104_V11_PARAMS.bodySpec.gsm,
              unit: 'KG',
              consumptionPerPc: canonicalV11.bodyNetCons.kgPerPiece,
              wastagePct: NT_SS27_104_V11_PARAMS.bodySpec.wastagePct,
              unitPrice: NT_SS27_104_V11_PARAMS.bodySpec.unitPrice,
              totalCost: canonicalV11.bodyCostPerPc,
              remarks: 'Updated from CAD marker v2',
              sortOrder: 1,
            },
            {
              masterMaterialId: ribFabric.id,
              name: ribFabric.name,
              placement: 'Neck Rib',
              composition: ribFabric.composition,
              gsm: NT_SS27_104_V11_PARAMS.ribSpec.gsm,
              unit: 'KG',
              consumptionPerPc: canonicalV11.ribNetCons.kgPerPiece,
              wastagePct: NT_SS27_104_V11_PARAMS.ribSpec.wastagePct,
              unitPrice: NT_SS27_104_V11_PARAMS.ribSpec.unitPrice,
              totalCost: canonicalV11.ribCostPerPc,
              sortOrder: 2,
            },
          ],
        },
        trimItems: {
          create: canonicalV11.trimsComputed.map((t, idx) => ({
            masterMaterialId:
              t.sku === 'TRM-THR-402'
                ? threadTrim.id
                : t.sku === 'TRM-LBL-MAIN'
                  ? labelTrim.id
                  : polybagTrim.id,
            name: t.name,
            category: t.category,
            unit: t.unit,
            consumptionPerPc: t.consumptionPerPc,
            wastagePct: t.wastagePct,
            unitPrice: t.unitPrice,
            totalCost: t.costPerPc,
            sortOrder: idx + 1,
          })),
        },
        otherCosts: {
          create: NT_SS27_104_V11_PARAMS.otherCosts.map((o, idx) => ({
            category: o.category,
            description: o.description,
            calculationType: 'FIXED_PER_PC',
            rate: o.amountPerPc,
            amountPerPc: o.amountPerPc,
            sortOrder: idx + 1,
          })),
        },
      },
    });

  await prisma.costingSheet.update({
    where: { id: sheet.id },
    data: { currentVersionId: v2.id, season: 'SS27', orderQuantity: NT_SS27_104_V11_PARAMS.orderQuantity },
  });

  if (existingV1) {
    await prisma.fabricItem.deleteMany({ where: { costingVersionId: v1.id } });
    await prisma.fabricItem.createMany({
      data: [
        {
          costingVersionId: v1.id,
          masterMaterialId: jerseyFabric.id,
          name: jerseyFabric.name,
          placement: 'Body & Sleeves',
          composition: jerseyFabric.composition,
          gsm: 200,
          unit: 'KG',
          consumptionPerPc: v1BodyNetCons.kgPerPiece,
          wastagePct: 6.5,
          unitPrice: 5.4,
          totalCost: v1BodyCost,
          sortOrder: 1,
        },
        {
          costingVersionId: v1.id,
          masterMaterialId: ribFabric.id,
          name: ribFabric.name,
          placement: 'Neck Rib',
          composition: ribFabric.composition,
          gsm: ribFabric.gsm,
          unit: 'KG',
          consumptionPerPc: v1RibNetCons.kgPerPiece,
          wastagePct: 5.0,
          unitPrice: 6.1,
          totalCost: v1RibCost,
          sortOrder: 2,
        },
      ],
    });
  }

  if (existingV2) {
    await prisma.fabricItem.deleteMany({ where: { costingVersionId: v2.id } });
    await prisma.fabricItem.createMany({
      data: [
        {
          costingVersionId: v2.id,
          masterMaterialId: jerseyFabric.id,
          name: jerseyFabric.name,
          placement: 'Body & Sleeves',
          composition: jerseyFabric.composition,
          gsm: NT_SS27_104_V11_PARAMS.bodySpec.gsm,
          unit: 'KG',
          consumptionPerPc: canonicalV11.bodyNetCons.kgPerPiece,
          wastagePct: NT_SS27_104_V11_PARAMS.bodySpec.wastagePct,
          unitPrice: NT_SS27_104_V11_PARAMS.bodySpec.unitPrice,
          totalCost: canonicalV11.bodyCostPerPc,
          remarks: 'Updated from CAD marker v2',
          sortOrder: 1,
        },
        {
          costingVersionId: v2.id,
          masterMaterialId: ribFabric.id,
          name: ribFabric.name,
          placement: 'Neck Rib',
          composition: ribFabric.composition,
          gsm: NT_SS27_104_V11_PARAMS.ribSpec.gsm,
          unit: 'KG',
          consumptionPerPc: canonicalV11.ribNetCons.kgPerPiece,
          wastagePct: NT_SS27_104_V11_PARAMS.ribSpec.wastagePct,
          unitPrice: NT_SS27_104_V11_PARAMS.ribSpec.unitPrice,
          totalCost: canonicalV11.ribCostPerPc,
          sortOrder: 2,
        },
      ],
    });
    await prisma.trimItem.deleteMany({ where: { costingVersionId: v2.id } });
    await prisma.trimItem.createMany({
      data: canonicalV11.trimsComputed.map((t, idx) => ({
        costingVersionId: v2.id,
        masterMaterialId:
          t.sku === 'TRM-THR-402'
            ? threadTrim.id
            : t.sku === 'TRM-LBL-MAIN'
              ? labelTrim.id
              : polybagTrim.id,
        name: t.name,
        category: t.category,
        unit: t.unit,
        consumptionPerPc: t.consumptionPerPc,
        wastagePct: t.wastagePct,
        unitPrice: t.unitPrice,
        totalCost: t.costPerPc,
        sortOrder: idx + 1,
      })),
    });
    await prisma.otherCost.deleteMany({ where: { costingVersionId: v2.id } });
    await prisma.otherCost.createMany({
      data: NT_SS27_104_V11_PARAMS.otherCosts.map((o, idx) => ({
        costingVersionId: v2.id,
        category: o.category,
        description: o.description,
        calculationType: 'FIXED_PER_PC',
        rate: o.amountPerPc,
        amountPerPc: o.amountPerPc,
        sortOrder: idx + 1,
      })),
    });
  }

  if (!existingV1) {
    // 8. Tech Pack Attachment
    await prisma.techPackAttachment.create({
      data: {
        costingSheetId: sheet.id,
        uploadedById: techpackAdmin.id,
        fileName: 'NT-SS27-104_TechPack_RevB.pdf',
        fileUrl: '/uploads/techpacks/NT-SS27-104_TechPack_RevB.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 2481920,
        fileType: TechPackFileType.TECH_PACK_PDF,
        revisionNote: 'Updated neck rib width measurement and chest print placement.',
      },
    });

    // 9. Audit Logs + Initial Comments + Sample Approved Buyer Quote Link
    await prisma.costingComment.createMany({
      data: [
        {
          organizationId: org.id,
          costingSheetId: sheet.id,
          costingVersionId: v1.id,
          authorId: approvalAdmin.id,
          kind: CostingCommentKind.APPROVED,
          body: 'Approved baseline v1.0 for initial buyer proto presentation.',
        },
        {
          organizationId: org.id,
          costingSheetId: sheet.id,
          costingVersionId: v2.id,
          authorId: merchandiser.id,
          kind: CostingCommentKind.SUBMITTED,
          body: 'Submitted v1.1 after CAD marker optimization; targets $3.39 FOB.',
        },
      ],
    });

    await prisma.auditLog.createMany({
      data: [
        {
          organizationId: org.id,
          userId: platformAdmin.id,
          entityType: 'Organization',
          entityId: org.id,
          action: AuditAction.CREATE,
          summary: 'Provisioned Apex Knitwear Ltd. tenant with Enterprise subscription',
          afterJson: { slug: org.slug, allowedSections },
        },
        {
          organizationId: org.id,
          userId: orgRootAdmin.id,
          entityType: 'User',
          entityId: inventoryAdmin.id,
          action: AuditAction.PERMISSION_CHANGE,
          summary: 'Configured inventory section permissions for INVENTORY_ADMIN',
        },
        {
          organizationId: org.id,
          userId: approvalAdmin.id,
          entityType: 'CostingVersion',
          entityId: v1.id,
          action: AuditAction.APPROVE,
          summary: 'Approved NT-SS27-104 v1.0 baseline costing',
          afterJson: { approvalStatus: 'APPROVED', fobPrice: v1Summary.fobPerPieceUsd },
        },
        {
          organizationId: org.id,
          userId: costingAdmin.id,
          entityType: 'CostingVersion',
          entityId: v2.id,
          action: AuditAction.SUBMIT_APPROVAL,
          summary: 'Submitted NT-SS27-104 v1.1 after CAD marker optimization',
          afterJson: { approvalStatus: 'PENDING_APPROVAL', fobPrice: canonicalV11.summary.fobPerPieceUsd },
        },
      ],
    });
  }

  // Ensure an approved BuyerQuoteLink exists for NT-SS27-104 v1.0
  await prisma.buyerQuoteLink.upsert({
    where: { token: 'demo-nt-ss27-104-approved' },
    update: {},
    create: {
      token: 'demo-nt-ss27-104-approved',
      organizationId: org.id,
      costingSheetId: sheet.id,
      costingVersionId: v1.id,
      createdById: approvalAdmin.id,
      recipientEmail: 'sourcing@nordthread.example',
      deliveryTerms: NT_SS27_104_V11_PARAMS.deliveryTerms,
      expiresAt: new Date('2027-06-30T23:59:59.000Z'),
    },
  });

  // 10. Additional portfolio styles computed through costingEngine.ts
  const extraStyles = [
    {
      styleNumber: 'MW-AW26-208',
      styleName: 'Metro Heavy Fleece Zip Hoodie',
      buyerId: buyerMetro.id,
      season: 'AW26',
      garmentType: 'Mens Full-Zip Hoodie',
      orderQuantity: 8500,
      status: CostingSheetStatus.LOCKED,
      approvalStatus: ApprovalStatus.APPROVED,
      isLocked: true,
      approvedById: approvalAdmin.id,
      rejectionReason: null as string | null,
      fabricCostPerPc: 4.18,
      trimsCostPerPc: 0.92,
      otherCostPerPc: 0.45,
      smv: 18.5,
      efficiencyPct: 64,
      marginPct: 18.0,
      fobTarget: 8.85,
    },
    {
      styleNumber: 'NT-SS27-119',
      styleName: 'Relaxed Poplin Oxford Shirt',
      buyerId: buyerNord.id,
      season: 'SS27',
      garmentType: 'Mens Woven Shirt',
      orderQuantity: 6000,
      status: CostingSheetStatus.ACTIVE,
      approvalStatus: ApprovalStatus.DRAFT,
      isLocked: false,
      approvedById: null as string | null,
      rejectionReason: null as string | null,
      fabricCostPerPc: 2.86,
      trimsCostPerPc: 0.54,
      otherCostPerPc: 0.32,
      smv: 16.0,
      efficiencyPct: 62,
      marginPct: 14.0,
      fobTarget: 6.5,
    },
    {
      styleNumber: 'MW-SS27-305',
      styleName: 'Pique Knit Polo Classic',
      buyerId: buyerMetro.id,
      season: 'SS27',
      garmentType: 'Mens Polo Shirt',
      orderQuantity: 15000,
      status: CostingSheetStatus.ACTIVE,
      approvalStatus: ApprovalStatus.REVISION_REQUESTED,
      isLocked: false,
      approvedById: approvalAdmin.id,
      rejectionReason: 'Collar rib wastage (7%) exceeds factory standard; re-quote with 5% wastage and target CM at 68% efficiency.',
      fabricCostPerPc: 2.18,
      trimsCostPerPc: 0.44,
      otherCostPerPc: 0.25,
      smv: 11.2,
      efficiencyPct: 64,
      marginPct: 13.0,
      fobTarget: 4.75,
    },
  ];

  for (const extra of extraStyles) {
    const cm = calculateCmPerDozen(
      { smvMinutes: extra.smv, costPerMinuteBdt: 9.0, lineEfficiencyPct: extra.efficiencyPct },
      120
    );
    const summary = calculateCostingSummary({
      fabricCostPerDozenUsd: round4(extra.fabricCostPerPc * 12),
      trimsCostPerDozenUsd: round4(extra.trimsCostPerPc * 12),
      cmCostPerDozenBdt: cm.cmPerDozenBdt,
      otherCostPerDozenUsd: round4(extra.otherCostPerPc * 12),
      commercialCostPct: 2.0,
      profitMarginPct: extra.marginPct,
      exchangeRateBdtPerUsd: 120,
    });

    const existingExtra = await prisma.costingSheet.findUnique({
      where: {
        organizationId_styleNumber: {
          organizationId: org.id,
          styleNumber: extra.styleNumber,
        },
      },
    });

    if (!existingExtra) {
      const createdSheet = await prisma.costingSheet.create({
        data: {
          organizationId: org.id,
          buyerId: extra.buyerId,
          styleNumber: extra.styleNumber,
          styleName: extra.styleName,
          season: extra.season,
          garmentType: extra.garmentType,
          orderQuantity: extra.orderQuantity,
          currency: 'USD',
          status: extra.status,
          sizeRatios: {
            create: [
              { sizeCode: 'S', ratio: 1, quantity: Math.round(extra.orderQuantity / 6), sortOrder: 1 },
              { sizeCode: 'M', ratio: 2, quantity: Math.round((extra.orderQuantity * 2) / 6), sortOrder: 2 },
              { sizeCode: 'L', ratio: 2, quantity: Math.round((extra.orderQuantity * 2) / 6), sortOrder: 3 },
              { sizeCode: 'XL', ratio: 1, quantity: Math.round(extra.orderQuantity / 6), sortOrder: 4 },
            ],
          },
        },
      });

      const createdVer = await prisma.costingVersion.create({
        data: {
          organizationId: org.id,
          costingSheetId: createdSheet.id,
          versionLabel: 'v1.0',
          changeReason: 'Initial style costing',
          approvalStatus: extra.approvalStatus,
          createdById: merchandiser.id,
          approvedById: extra.approvedById,
          approvedAt: extra.approvalStatus === ApprovalStatus.APPROVED ? new Date('2026-12-12T09:00:00.000Z') : null,
          rejectionReason: extra.rejectionReason,
          isLocked: extra.isLocked,
          smv: extra.smv,
          efficiencyPct: extra.efficiencyPct,
          costPerMinute: 0.075,
          exchangeRate: 120,
          commercialCostPct: 2.0,
          cmCost: cm.cmPerPieceUsd ?? 0,
          fabricCost: extra.fabricCostPerPc,
          trimsCost: extra.trimsCostPerPc,
          otherCost: extra.otherCostPerPc,
          totalManufacturingCost: summary.costPerPieceUsd,
          marginPct: extra.marginPct,
          netMarginAmount: summary.netMarginPerPieceUsd,
          netMarginPct: summary.netMarginPct,
          fobPrice: summary.fobPerPieceUsd,
          targetFobPrice: extra.fobTarget,
          fabricItems: {
            create: [
              {
                name: `${extra.garmentType} Main Shell Fabric`,
                placement: 'Body',
                unit: 'KG',
                consumptionPerPc: 0.35,
                wastagePct: 5.0,
                unitPrice: round4(extra.fabricCostPerPc / 0.3675),
                totalCost: extra.fabricCostPerPc,
                sortOrder: 1,
              },
            ],
          },
          trimItems: {
            create: [
              {
                name: 'Standard Garment Trim Pack',
                category: 'Trims',
                unit: 'SET',
                consumptionPerPc: 1,
                wastagePct: 2.0,
                unitPrice: round4(extra.trimsCostPerPc / 1.02),
                totalCost: extra.trimsCostPerPc,
                sortOrder: 1,
              },
            ],
          },
          otherCosts: {
            create: [
              {
                category: 'Wash & Finishing',
                description: 'Standard garment finishing',
                calculationType: 'FIXED_PER_PC',
                rate: extra.otherCostPerPc,
                amountPerPc: extra.otherCostPerPc,
                sortOrder: 1,
              },
            ],
          },
        },
      });

      await prisma.costingSheet.update({
        where: { id: createdSheet.id },
        data: { currentVersionId: createdVer.id },
      });

      if (extra.rejectionReason) {
        await prisma.costingComment.create({
          data: {
            organizationId: org.id,
            costingSheetId: createdSheet.id,
            costingVersionId: createdVer.id,
            authorId: approvalAdmin.id,
            kind: CostingCommentKind.REVISION_REQUESTED,
            body: extra.rejectionReason,
          },
        });
      }
    }
  }

  console.log('Seeded ApparelFlow database successfully:', {
    organization: org.slug,
    costingSheet: sheet.styleNumber,
  });
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
