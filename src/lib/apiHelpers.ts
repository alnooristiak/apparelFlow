import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { logger } from './logger';
import { prisma } from './prisma';
import {
  extractCookieFromHeader,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from './sessionToken';
import {
  calculateCmPerDozen,
  calculateCostingSummary,
  calculateKnitFabricConsumption,
  calculateReverseTargetFob,
  calculateWovenFabricConsumption,
  KnitFabricConsumptionInput,
  round4,
  WovenFabricConsumptionInput,
} from './costingEngine';
import {
  AuditAction,
  AuthActor,
  OrganizationAccessContext,
  PermissionError,
  SubscriptionStatus,
  UserRole,
} from './permissions';

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, code = 'BAD_REQUEST', statusCode = 400) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface RequestAuthContext {
  actor: AuthActor;
  actorOrganization: OrganizationAccessContext | null;
  ipAddress: string | null;
}

export function getClientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || null;
  }
  return request.headers.get('x-real-ip');
}

export async function parseJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new ApiError('Request body must be valid JSON.', 'INVALID_JSON', 400);
  }
}

function toOrgAccessContext(org: {
  id: string;
  isActive: boolean;
  allowedSectionsJson: Prisma.JsonValue;
  subscriptions?: Array<{ status: string }>;
}): OrganizationAccessContext {
  const latestSub = org.subscriptions?.[0];
  return {
    id: org.id,
    isActive: org.isActive,
    allowedSectionsJson: org.allowedSectionsJson,
    subscriptionStatus: latestSub?.status as SubscriptionStatus | undefined,
  };
}

/**
 * Resolves the authenticated user from the signed HttpOnly session cookie.
 * Header-based auth (`x-user-id` / `x-user-email`) is disabled unless ALLOW_HEADER_AUTH === 'true'.
 */
export async function resolveRequestAuth(request: Request): Promise<RequestAuthContext> {
  const rawCookie = extractCookieFromHeader(
    request.headers.get('cookie'),
    SESSION_COOKIE_NAME
  );
  const session = await verifySessionToken(rawCookie);

  const allowHeaderAuth = process.env.ALLOW_HEADER_AUTH === 'true';
  const headerUserId = allowHeaderAuth ? request.headers.get('x-user-id')?.trim() : undefined;
  const headerUserEmail = allowHeaderAuth ? request.headers.get('x-user-email')?.trim() : undefined;

  const lookupUserId = session?.userId ?? headerUserId;
  const lookupEmail = !lookupUserId ? headerUserEmail : undefined;

  if (!lookupUserId && !lookupEmail) {
    throw new ApiError(
      'Authentication required. Please sign in to access this endpoint.',
      'UNAUTHORIZED',
      401
    );
  }

  const user = await prisma.user.findUnique({
    where: lookupUserId ? { id: lookupUserId } : { email: lookupEmail! },
    include: {
      organization: {
        include: {
          subscriptions: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      },
    },
  });

  if (!user || !user.isActive) {
    throw new ApiError('Authenticated user is missing or inactive.', 'UNAUTHORIZED', 401);
  }

  const actor: AuthActor = {
    id: user.id,
    organizationId: user.organizationId,
    role: user.role as UserRole,
    isActive: user.isActive,
    sectionPermissionsJson: user.sectionPermissionsJson,
  };

  return {
    actor,
    actorOrganization: user.organization ? toOrgAccessContext(user.organization) : null,
    ipAddress: getClientIp(request),
  };
}

/**
 * Resolves the target organization context, enforcing tenant isolation for non-super-admins.
 */
export async function resolveTargetOrganization(
  request: Request,
  auth: RequestAuthContext,
  requestedOrgId?: string | null
): Promise<OrganizationAccessContext> {
  const headerOrgId = request.headers.get('x-organization-id')?.trim() || null;
  const candidateOrgId = requestedOrgId?.trim() || headerOrgId || auth.actor.organizationId;

  if (!candidateOrgId) {
    throw new ApiError('Target organizationId is required.', 'ORG_REQUIRED', 400);
  }

  if (
    auth.actor.role !== 'PLATFORM_SUPER_ADMIN' &&
    auth.actor.organizationId !== candidateOrgId
  ) {
    throw new PermissionError(
      'Cross-organization access is denied.',
      'CROSS_TENANT_DENIED',
      403
    );
  }

  if (auth.actorOrganization && auth.actorOrganization.id === candidateOrgId) {
    return auth.actorOrganization;
  }

  const org = await prisma.organization.findUnique({
    where: { id: candidateOrgId },
    include: {
      subscriptions: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  });

  if (!org) {
    throw new ApiError('Organization not found.', 'ORG_NOT_FOUND', 404);
  }

  return toOrgAccessContext(org);
}

export async function writeAuditLog(
  tx: Prisma.TransactionClient | typeof prisma,
  entry: {
    organizationId?: string | null;
    userId?: string | null;
    entityType: string;
    entityId: string;
    action: AuditAction;
    summary: string;
    beforeJson?: Prisma.InputJsonValue;
    afterJson?: Prisma.InputJsonValue;
    ipAddress?: string | null;
  }
): Promise<void> {
  await tx.auditLog.create({
    data: {
      organizationId: entry.organizationId ?? null,
      userId: entry.userId ?? null,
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

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof PermissionError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  if (error instanceof RangeError) {
    return NextResponse.json(
      { error: error.message, code: 'INVALID_CALCULATION_INPUT' },
      { status: 400 }
    );
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    logger.warn('prisma_known_error', { code: error.code });
    if (error.code === 'P2002') {
      return NextResponse.json(
        { error: 'A record with the same unique identifier already exists.', code: 'CONFLICT' },
        { status: 409 }
      );
    }
    if (error.code === 'P2025') {
      return NextResponse.json(
        { error: 'Requested record was not found.', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }
    if (error.code === 'P2028') {
      return NextResponse.json(
        { error: 'Database transaction timed out. Please retry.', code: 'DB_TIMEOUT' },
        { status: 503 }
      );
    }
  }
  if (error instanceof Prisma.PrismaClientInitializationError) {
    logger.error('prisma_init_error', { errorCode: error.errorCode });
    return NextResponse.json(
      { error: 'Database connection is unavailable. Check DATABASE_URL and retry.', code: 'DB_UNAVAILABLE' },
      { status: 503 }
    );
  }
  logger.error('unhandled_api_error', { error });
  return NextResponse.json(
    { error: 'Internal server error.', code: 'INTERNAL_ERROR' },
    { status: 500 }
  );
}

export interface FabricItemInput {
  masterMaterialId?: string | null;
  name: string;
  placement: string;
  composition?: string | null;
  gsm?: number | null;
  unit?: string;
  consumptionPerPc?: number;
  knitSpec?: KnitFabricConsumptionInput;
  wovenSpec?: WovenFabricConsumptionInput;
  wastagePct?: number;
  unitPrice: number;
  remarks?: string | null;
}

export interface TrimItemInput {
  masterMaterialId?: string | null;
  name: string;
  category?: string | null;
  unit?: string;
  consumptionPerPc: number;
  wastagePct?: number;
  unitPrice: number;
  remarks?: string | null;
}

export interface OtherCostInput {
  category: string;
  description?: string | null;
  calculationType?: string;
  rate: number;
}

export interface CostingVersionCalculationInput {
  smv: number;
  efficiencyPct?: number;
  costPerMinuteBdt?: number;
  exchangeRateBdtPerUsd?: number;
  commercialCostPct?: number;
  marginPct?: number;
  targetFobPrice?: number | null;
  fabricItems: FabricItemInput[];
  trimItems: TrimItemInput[];
  otherCosts?: OtherCostInput[];
}

export interface ComputedCostingVersionPayload {
  smv: number;
  efficiencyPct: number;
  costPerMinuteUsd: number;
  exchangeRate: number;
  commercialCostPct: number;
  cmCost: number;
  fabricCost: number;
  trimsCost: number;
  otherCost: number;
  totalManufacturingCost: number;
  marginPct: number;
  netMarginAmount: number;
  netMarginPct: number;
  fobPrice: number;
  targetFobPrice: number | null;
  summary: ReturnType<typeof calculateCostingSummary>;
  fabricItems: Array<{
    masterMaterialId: string | null;
    name: string;
    placement: string;
    composition: string | null;
    gsm: number | null;
    unit: string;
    consumptionPerPc: number;
    wastagePct: number;
    unitPrice: number;
    totalCost: number;
    remarks: string | null;
    sortOrder: number;
  }>;
  trimItems: Array<{
    masterMaterialId: string | null;
    name: string;
    category: string | null;
    unit: string;
    consumptionPerPc: number;
    wastagePct: number;
    unitPrice: number;
    totalCost: number;
    remarks: string | null;
    sortOrder: number;
  }>;
  otherCosts: Array<{
    category: string;
    description: string | null;
    calculationType: string;
    rate: number;
    amountPerPc: number;
    sortOrder: number;
  }>;
}

/**
 * Performs server-side authoritative costing calculations for a CostingVersion.
 */
export function computeCostingVersionPayload(
  input: CostingVersionCalculationInput
): ComputedCostingVersionPayload {
  const efficiencyPct = input.efficiencyPct ?? 65;
  const exchangeRateBdtPerUsd = input.exchangeRateBdtPerUsd ?? 120;
  const costPerMinuteBdt = input.costPerMinuteBdt ?? 9.0;
  const commercialCostPct = input.commercialCostPct ?? 0;
  const marginPct = input.marginPct ?? 15;

  if (exchangeRateBdtPerUsd <= 0 || !Number.isFinite(exchangeRateBdtPerUsd)) {
    throw new ApiError('exchangeRateBdtPerUsd must be positive.', 'INVALID_EXCHANGE_RATE', 400);
  }

  const computedFabrics = (input.fabricItems ?? []).map((item, idx) => {
    let consumptionPerPc = item.consumptionPerPc;
    let grossConsumptionPerPc = item.consumptionPerPc;
    let unit = item.unit ?? 'KG';
    const wastagePct = item.wastagePct ?? (item.knitSpec?.wastagePct ?? item.wovenSpec?.wastagePct ?? 5);

    if (item.knitSpec) {
      consumptionPerPc = calculateKnitFabricConsumption({
        ...item.knitSpec,
        wastagePct: 0,
      }).kgPerPiece;
      grossConsumptionPerPc = calculateKnitFabricConsumption({
        ...item.knitSpec,
        wastagePct,
      }).kgPerPiece;
      unit = item.unit ?? 'KG';
    } else if (item.wovenSpec) {
      consumptionPerPc = calculateWovenFabricConsumption({
        ...item.wovenSpec,
        wastagePct: 0,
      }).ydsPerPiece;
      grossConsumptionPerPc = calculateWovenFabricConsumption({
        ...item.wovenSpec,
        wastagePct,
      }).ydsPerPiece;
      unit = item.unit ?? 'YDS';
    }

    if (
      consumptionPerPc === undefined ||
      grossConsumptionPerPc === undefined ||
      !Number.isFinite(consumptionPerPc) ||
      consumptionPerPc < 0
    ) {
      throw new ApiError(`Fabric item '${item.name}' requires valid consumptionPerPc.`, 'INVALID_FABRIC', 400);
    }

    const totalCost = item.knitSpec || item.wovenSpec
      ? round4(grossConsumptionPerPc * item.unitPrice)
      : round4(consumptionPerPc * (1 + wastagePct / 100) * item.unitPrice);

    return {
      masterMaterialId: item.masterMaterialId ?? null,
      name: item.name,
      placement: item.placement,
      composition: item.composition ?? null,
      gsm: item.gsm ?? item.knitSpec?.gsm ?? null,
      unit,
      consumptionPerPc: round4(consumptionPerPc),
      wastagePct,
      unitPrice: round4(item.unitPrice),
      totalCost,
      remarks: item.remarks ?? null,
      sortOrder: idx + 1,
    };
  });

  const computedTrims = (input.trimItems ?? []).map((item, idx) => {
    const wastagePct = item.wastagePct ?? 3;
    const totalCost = round4(item.consumptionPerPc * (1 + wastagePct / 100) * item.unitPrice);
    return {
      masterMaterialId: item.masterMaterialId ?? null,
      name: item.name,
      category: item.category ?? null,
      unit: item.unit ?? 'PCS',
      consumptionPerPc: round4(item.consumptionPerPc),
      wastagePct,
      unitPrice: round4(item.unitPrice),
      totalCost,
      remarks: item.remarks ?? null,
      sortOrder: idx + 1,
    };
  });

  const fabricCostPerPc = round4(computedFabrics.reduce((sum, f) => sum + f.totalCost, 0));
  const trimsCostPerPc = round4(computedTrims.reduce((sum, t) => sum + t.totalCost, 0));

  const computedOtherCosts = (input.otherCosts ?? []).map((item, idx) => {
    const calcType = item.calculationType ?? 'FIXED_PER_PC';
    let amountPerPc = item.rate;
    if (calcType === 'PCT_OF_FABRIC') {
      amountPerPc = fabricCostPerPc * (item.rate / 100);
    }
    return {
      category: item.category,
      description: item.description ?? null,
      calculationType: calcType,
      rate: round4(item.rate),
      amountPerPc: round4(amountPerPc),
      sortOrder: idx + 1,
    };
  });

  const otherCostPerPc = round4(
    computedOtherCosts.reduce((sum, o) => sum + o.amountPerPc, 0)
  );

  const cmResult = calculateCmPerDozen(
    {
      smvMinutes: input.smv,
      costPerMinuteBdt,
      lineEfficiencyPct: efficiencyPct,
    },
    exchangeRateBdtPerUsd
  );

  const summary = calculateCostingSummary({
    fabricCostPerDozenUsd: fabricCostPerPc * 12,
    trimsCostPerDozenUsd: trimsCostPerPc * 12,
    cmCostPerDozenBdt: cmResult.cmPerDozenBdt,
    otherCostPerDozenUsd: otherCostPerPc * 12,
    commercialCostPct,
    profitMarginPct: marginPct,
    exchangeRateBdtPerUsd,
  });

  let finalNetMarginAmount = summary.netMarginPerPieceUsd;
  let finalNetMarginPct = summary.netMarginPct;

  if (input.targetFobPrice !== undefined && input.targetFobPrice !== null) {
    const reverse = calculateReverseTargetFob({
      targetFobPerPieceUsd: input.targetFobPrice,
      totalDozenCostUsd: summary.totalDozenCostUsd,
      exchangeRateBdtPerUsd,
    });
    finalNetMarginAmount = reverse.netMarginAmountPerPieceUsd;
    finalNetMarginPct = reverse.netMarginPct;
  }

  return {
    smv: round4(input.smv),
    efficiencyPct,
    costPerMinuteUsd: round4(costPerMinuteBdt / exchangeRateBdtPerUsd),
    exchangeRate: round4(exchangeRateBdtPerUsd),
    commercialCostPct: round4(commercialCostPct),
    cmCost: cmResult.cmPerPieceUsd ?? round4(cmResult.cmPerDozenBdt / 12 / exchangeRateBdtPerUsd),
    fabricCost: fabricCostPerPc,
    trimsCost: trimsCostPerPc,
    otherCost: otherCostPerPc,
    totalManufacturingCost: summary.costPerPieceUsd,
    marginPct,
    netMarginAmount: finalNetMarginAmount,
    netMarginPct: finalNetMarginPct,
    fobPrice: summary.fobPerPieceUsd,
    targetFobPrice: input.targetFobPrice ?? null,
    summary,
    fabricItems: computedFabrics,
    trimItems: computedTrims,
    otherCosts: computedOtherCosts,
  };
}
