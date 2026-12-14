import { createHash } from 'node:crypto';
import {
  ApprovalStatus,
  AuditAction,
  CostingSheetStatus,
  MaterialCategory,
  Prisma,
  PrismaClient,
  SubscriptionPlan,
  SubscriptionStatus,
  TechPackFileType,
  UserRole,
} from '@prisma/client';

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

function hashDemoPassword(plainText: string): string {
  // Deterministic SHA-256 digest for repeatable local seed records; replace with scrypt/argon2 in runtime auth.
  return `sha256:${createHash('sha256').update(plainText).digest('hex')}`;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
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

  // 4. Tenant Users across all organization roles
  const orgRootAdmin = await prisma.user.upsert({
    where: { email: 'root.admin@apexknitwear.example' },
    update: { organizationId: org.id, role: UserRole.ORG_ROOT_ADMIN },
    create: {
      organizationId: org.id,
      email: 'root.admin@apexknitwear.example',
      name: 'Tariq Rahman',
      passwordHash: hashDemoPassword('OrgRoot#2026'),
      role: UserRole.ORG_ROOT_ADMIN,
      sectionPermissionsJson: buildPermissions({
        costing: { view: true, create: true, edit: true, delete: true },
        approvals: { view: true, create: true, edit: true, delete: true, approve: true },
        inventory: { view: true, create: true, edit: true, delete: true },
        techpacks: { view: true, create: true, edit: true, delete: true },
        buyers: { view: true, create: true, edit: true, delete: true },
        reports: { view: true, create: true, edit: true, delete: true },
        admin: { view: true, create: true, edit: true, delete: true },
      }),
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

  await prisma.buyer.upsert({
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

  // Version v1.0 (Approved baseline)
  const existingV1 = await prisma.costingVersion.findUnique({
    where: {
      costingSheetId_versionLabel: {
        costingSheetId: sheet.id,
        versionLabel: 'v1.0',
      },
    },
  });

  if (!existingV1) {
    const v1BodyCost = calcLineCost(0.24, 6.0, 5.4);
    const v1RibCost = calcLineCost(0.025, 5.0, 6.1);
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
    const v1Cpm = 0.075;
    const v1CmCost = round4((v1Smv * v1Cpm) / (v1Eff / 100));

    const v1TotalMfg = round4(v1FabricCost + v1TrimsCost + v1CmCost + v1OtherCost);
    const v1MarginPct = 15.0;
    const v1Fob = round4(v1TotalMfg * (1 + v1MarginPct / 100));
    const v1NetMarginAmt = round4(v1Fob - v1TotalMfg);
    const v1NetMarginPct = round2((v1NetMarginAmt / v1Fob) * 100);

    const v1 = await prisma.costingVersion.create({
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
        costPerMinute: v1Cpm,
        cmCost: v1CmCost,
        fabricCost: v1FabricCost,
        trimsCost: v1TrimsCost,
        otherCost: v1OtherCost,
        totalManufacturingCost: v1TotalMfg,
        marginPct: v1MarginPct,
        netMarginAmount: v1NetMarginAmt,
        netMarginPct: v1NetMarginPct,
        fobPrice: v1Fob,
        targetFobPrice: 3.6,
        fabricItems: {
          create: [
            {
              masterMaterialId: jerseyFabric.id,
              name: jerseyFabric.name,
              placement: 'Body & Sleeves',
              composition: jerseyFabric.composition,
              gsm: jerseyFabric.gsm,
              unit: 'KG',
              consumptionPerPc: 0.24,
              wastagePct: 6.0,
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
              consumptionPerPc: 0.025,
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

    // Version v1.1 (Pending approval after SMV & fabric optimization)
    const v2BodyCost = calcLineCost(0.228, 5.5, 5.4);
    const v2RibCost = calcLineCost(0.024, 5.0, 6.1);
    const v2FabricCost = round4(v2BodyCost + v2RibCost);

    const v2TrimsCost = v1TrimsCost;
    const v2OtherCost = round4(0.2 + 0.18);

    const v2Smv = 7.9;
    const v2Eff = 68.0;
    const v2Cpm = 0.075;
    const v2CmCost = round4((v2Smv * v2Cpm) / (v2Eff / 100));

    const v2TotalMfg = round4(v2FabricCost + v2TrimsCost + v2CmCost + v2OtherCost);
    const v2MarginPct = 16.0;
    const v2Fob = round4(v2TotalMfg * (1 + v2MarginPct / 100));
    const v2NetMarginAmt = round4(v2Fob - v2TotalMfg);
    const v2NetMarginPct = round2((v2NetMarginAmt / v2Fob) * 100);

    const v2 = await prisma.costingVersion.create({
      data: {
        costingSheetId: sheet.id,
        versionLabel: 'v1.1',
        changeReason: 'CAD marker optimization reduced body consumption to 0.228 kg and improved line efficiency to 68%',
        approvalStatus: ApprovalStatus.PENDING_APPROVAL,
        createdById: costingAdmin.id,
        approvedById: null,
        isLocked: false,
        smv: v2Smv,
        efficiencyPct: v2Eff,
        costPerMinute: v2Cpm,
        cmCost: v2CmCost,
        fabricCost: v2FabricCost,
        trimsCost: v2TrimsCost,
        otherCost: v2OtherCost,
        totalManufacturingCost: v2TotalMfg,
        marginPct: v2MarginPct,
        netMarginAmount: v2NetMarginAmt,
        netMarginPct: v2NetMarginPct,
        fobPrice: v2Fob,
        targetFobPrice: 3.45,
        fabricItems: {
          create: [
            {
              masterMaterialId: jerseyFabric.id,
              name: jerseyFabric.name,
              placement: 'Body & Sleeves',
              composition: jerseyFabric.composition,
              gsm: jerseyFabric.gsm,
              unit: 'KG',
              consumptionPerPc: 0.228,
              wastagePct: 5.5,
              unitPrice: 5.4,
              totalCost: v2BodyCost,
              remarks: 'Updated from CAD marker v2',
              sortOrder: 1,
            },
            {
              masterMaterialId: ribFabric.id,
              name: ribFabric.name,
              placement: 'Neck Rib',
              composition: ribFabric.composition,
              gsm: ribFabric.gsm,
              unit: 'KG',
              consumptionPerPc: 0.024,
              wastagePct: 5.0,
              unitPrice: 6.1,
              totalCost: v2RibCost,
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
              description: 'Enzyme silicone bio-wash (bulk discount)',
              calculationType: 'FIXED_PER_PC',
              rate: 0.2,
              amountPerPc: 0.2,
              sortOrder: 1,
            },
            {
              category: 'Chest Print',
              description: '2-color water-based screen print',
              calculationType: 'FIXED_PER_PC',
              rate: 0.18,
              amountPerPc: 0.18,
              sortOrder: 2,
            },
          ],
        },
      },
    });

    await prisma.costingSheet.update({
      where: { id: sheet.id },
      data: { currentVersionId: v2.id },
    });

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

    // 9. Audit Logs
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
          afterJson: { approvalStatus: 'APPROVED', fobPrice: v1Fob },
        },
        {
          organizationId: org.id,
          userId: costingAdmin.id,
          entityType: 'CostingVersion',
          entityId: v2.id,
          action: AuditAction.SUBMIT_APPROVAL,
          summary: 'Submitted NT-SS27-104 v1.1 after CAD marker optimization',
          afterJson: { approvalStatus: 'PENDING_APPROVAL', fobPrice: v2Fob },
        },
      ],
    });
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
