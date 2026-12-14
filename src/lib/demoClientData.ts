import type {
  ApprovalStatus,
  SectionKey,
  SectionPermissionsMap,
  SubscriptionStatus,
  UserRole,
} from './permissions';

export interface DemoOrganization {
  id: string;
  name: string;
  slug: string;
  code: string;
  isActive: boolean;
  planTier: 'STARTER' | 'GROWTH' | 'ENTERPRISE';
  subscriptionStatus: SubscriptionStatus;
  maxUsers: number;
  maxCostingSheets: number;
  activeUsers: number;
  costingSheetsCount: number;
  allowedSections: SectionKey[];
}

export interface DemoTeamMember {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  permissions: SectionPermissionsMap;
}

export interface DemoMasterMaterial {
  id: string;
  sku: string;
  name: string;
  category: 'FABRIC' | 'TRIM' | 'PACKAGING' | 'OTHER';
  unit: string;
  unitPrice: number;
  supplierName: string;
  stockQty: number;
  gsm?: number;
  composition?: string;
}

export interface DemoCostingSummaryRow {
  id: string;
  styleNumber: string;
  styleName: string;
  buyerName: string;
  buyerCode: string;
  season: string;
  garmentType: string;
  orderQuantity: number;
  currentVersionLabel: string;
  approvalStatus: ApprovalStatus;
  fobPerPieceUsd: number;
  netMarginPct: number;
  updatedAt: string;
}

export const DEMO_ORGANIZATIONS: DemoOrganization[] = [
  {
    id: 'org-apex-01',
    name: 'Apex Knitwear Ltd.',
    slug: 'apex-knitwear-ltd',
    code: 'APEX-01',
    isActive: true,
    planTier: 'ENTERPRISE',
    subscriptionStatus: 'ACTIVE',
    maxUsers: 100,
    maxCostingSheets: 5000,
    activeUsers: 18,
    costingSheetsCount: 142,
    allowedSections: [
      'costing',
      'approvals',
      'inventory',
      'techpacks',
      'buyers',
      'reports',
      'admin',
    ],
  },
  {
    id: 'org-denim-02',
    name: 'Delta Denim & Woven Mills',
    slug: 'delta-denim-mills',
    code: 'DELTA-02',
    isActive: false,
    planTier: 'GROWTH',
    subscriptionStatus: 'TRIAL',
    maxUsers: 25,
    maxCostingSheets: 500,
    activeUsers: 4,
    costingSheetsCount: 9,
    allowedSections: ['costing', 'approvals', 'inventory', 'buyers'],
  },
  {
    id: 'org-stitch-03',
    name: 'MetroStitch Apparels',
    slug: 'metrostitch-apparels',
    code: 'METRO-03',
    isActive: true,
    planTier: 'STARTER',
    subscriptionStatus: 'ACTIVE',
    maxUsers: 10,
    maxCostingSheets: 100,
    activeUsers: 7,
    costingSheetsCount: 44,
    allowedSections: ['costing', 'buyers', 'reports'],
  },
];

export const DEMO_TEAM_MEMBERS: DemoTeamMember[] = [
  {
    id: 'usr-root-1',
    name: 'Tariq Rahman',
    email: 'root.admin@apexknitwear.example',
    role: 'ORG_ROOT_ADMIN',
    isActive: true,
    permissions: {
      costing: { view: true, create: true, edit: true, delete: true },
      approvals: { view: true, create: true, edit: true, delete: true, approve: true },
      inventory: { view: true, create: true, edit: true, delete: true },
      techpacks: { view: true, create: true, edit: true, delete: true },
      buyers: { view: true, create: true, edit: true, delete: true },
      reports: { view: true, create: true, edit: true, delete: true },
      admin: { view: true, create: true, edit: true, delete: true },
    },
  },
  {
    id: 'usr-cost-2',
    name: 'Nadia Karim',
    email: 'costing.admin@apexknitwear.example',
    role: 'COSTING_ADMIN',
    isActive: true,
    permissions: {
      costing: { view: true, create: true, edit: true, delete: true },
      approvals: { view: true, create: true, edit: false, delete: false, approve: false },
      inventory: { view: true, create: false, edit: false, delete: false },
      techpacks: { view: true, create: false, edit: false, delete: false },
      buyers: { view: true, create: true, edit: true, delete: false },
      reports: { view: true, create: true, edit: false, delete: false },
    },
  },
  {
    id: 'usr-appr-3',
    name: 'Farhan Ahmed',
    email: 'approval.admin@apexknitwear.example',
    role: 'APPROVAL_ADMIN',
    isActive: true,
    permissions: {
      costing: { view: true, create: false, edit: false, delete: false },
      approvals: { view: true, create: true, edit: true, delete: false, approve: true },
      buyers: { view: true, create: false, edit: false, delete: false },
      reports: { view: true, create: true, edit: false, delete: false },
    },
  },
  {
    id: 'usr-inv-4',
    name: 'Sadia Islam',
    email: 'inventory.admin@apexknitwear.example',
    role: 'INVENTORY_ADMIN',
    isActive: true,
    permissions: {
      costing: { view: true, create: false, edit: false, delete: false },
      inventory: { view: true, create: true, edit: true, delete: true },
      reports: { view: true, create: false, edit: false, delete: false },
    },
  },
  {
    id: 'usr-tech-5',
    name: 'Imran Chowdhury',
    email: 'techpack.admin@apexknitwear.example',
    role: 'TECHPACK_ADMIN',
    isActive: true,
    permissions: {
      costing: { view: true, create: false, edit: false, delete: false },
      techpacks: { view: true, create: true, edit: true, delete: true },
      buyers: { view: true, create: false, edit: false, delete: false },
    },
  },
  {
    id: 'usr-merch-6',
    name: 'Mehedi Hasan',
    email: 'merchandiser@apexknitwear.example',
    role: 'MERCHANDISER',
    isActive: true,
    permissions: {
      costing: { view: true, create: true, edit: true, delete: false },
      approvals: { view: true, create: true, edit: false, delete: false, approve: false },
      inventory: { view: true, create: false, edit: false, delete: false },
      techpacks: { view: true, create: true, edit: false, delete: false },
      buyers: { view: true, create: false, edit: false, delete: false },
      reports: { view: true, create: false, edit: false, delete: false },
    },
  },
];

export const DEMO_MASTER_MATERIALS: DemoMasterMaterial[] = [
  {
    id: 'mat-fab-1',
    sku: 'FAB-SJ-180-COT',
    name: '180 GSM Combed Single Jersey',
    category: 'FABRIC',
    unit: 'KG',
    unitPrice: 5.4,
    supplierName: 'Square Textiles PLC',
    stockQty: 1450,
    gsm: 180,
    composition: '100% Organic Combed Cotton',
  },
  {
    id: 'mat-fab-2',
    sku: 'FAB-RIB-220-LYC',
    name: '220 GSM 1x1 Cotton Lycra Rib',
    category: 'FABRIC',
    unit: 'KG',
    unitPrice: 6.1,
    supplierName: 'Square Textiles PLC',
    stockQty: 420,
    gsm: 220,
    composition: '95% Cotton / 5% Elastane',
  },
  {
    id: 'mat-trm-1',
    sku: 'TRM-THR-402',
    name: 'Spun Polyester Sewing Thread 40/2',
    category: 'TRIM',
    unit: 'CONE',
    unitPrice: 1.35,
    supplierName: 'Coats Bangladesh',
    stockQty: 860,
  },
  {
    id: 'mat-trm-2',
    sku: 'TRM-LBL-MAIN',
    name: 'Woven Satin Main + Care Label Set',
    category: 'TRIM',
    unit: 'PCS',
    unitPrice: 0.045,
    supplierName: 'Avery Dennison Trim',
    stockQty: 15000,
  },
  {
    id: 'mat-trm-3',
    sku: 'TRM-ZIP-YKK5',
    name: 'YKK #5 Metal Open-End Zipper',
    category: 'TRIM',
    unit: 'PCS',
    unitPrice: 0.42,
    supplierName: 'YKK Bangladesh',
    stockQty: 6400,
  },
  {
    id: 'mat-pkg-1',
    sku: 'PKG-POLY-REC',
    name: 'Recycled LDPE Individual Polybag',
    category: 'PACKAGING',
    unit: 'PCS',
    unitPrice: 0.032,
    supplierName: 'GreenPack Industries',
    stockQty: 28000,
  },
];

export const DEMO_COSTING_SHEETS: DemoCostingSummaryRow[] = [
  {
    id: 'NT-SS27-104',
    styleNumber: 'NT-SS27-104',
    styleName: 'Nordic Essential Heavyweight Crew Tee',
    buyerName: 'NordThread Apparel AB',
    buyerCode: 'NORD-EU',
    season: 'SS27',
    garmentType: 'Mens Crewneck T-Shirt',
    orderQuantity: 12000,
    currentVersionLabel: 'v1.1',
    approvalStatus: 'PENDING_APPROVAL',
    fobPerPieceUsd: 3.39,
    netMarginPct: 13.79,
    updatedAt: '2026-12-14',
  },
  {
    id: 'MW-AW26-208',
    styleNumber: 'MW-AW26-208',
    styleName: 'Metro Heavy Fleece Zip Hoodie',
    buyerName: 'MetroWear Retail Inc.',
    buyerCode: 'METRO-US',
    season: 'AW26',
    garmentType: 'Mens Full-Zip Hoodie',
    orderQuantity: 8500,
    currentVersionLabel: 'v1.0',
    approvalStatus: 'APPROVED',
    fobPerPieceUsd: 8.74,
    netMarginPct: 15.2,
    updatedAt: '2026-12-12',
  },
  {
    id: 'NT-SS27-119',
    styleNumber: 'NT-SS27-119',
    styleName: 'Relaxed Poplin Oxford Shirt',
    buyerName: 'NordThread Apparel AB',
    buyerCode: 'NORD-EU',
    season: 'SS27',
    garmentType: 'Mens Woven Shirt',
    orderQuantity: 6000,
    currentVersionLabel: 'v1.0',
    approvalStatus: 'DRAFT',
    fobPerPieceUsd: 6.45,
    netMarginPct: 12.1,
    updatedAt: '2026-12-11',
  },
  {
    id: 'MW-SS27-305',
    styleNumber: 'MW-SS27-305',
    styleName: 'Pique Knit Polo Classic',
    buyerName: 'MetroWear Retail Inc.',
    buyerCode: 'METRO-US',
    season: 'SS27',
    garmentType: 'Mens Polo Shirt',
    orderQuantity: 15000,
    currentVersionLabel: 'v1.2',
    approvalStatus: 'REVISION_REQUESTED',
    fobPerPieceUsd: 4.92,
    netMarginPct: 11.4,
    updatedAt: '2026-12-10',
  },
];
