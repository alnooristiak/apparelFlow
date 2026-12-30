import { NextResponse } from 'next/server';
import { ApprovalStatus, CostingSheetStatus, Prisma } from '@prisma/client';
import { prisma } from '../../../lib/prisma';
import {
  ApiError,
  computeCostingVersionPayload,
  CostingVersionCalculationInput,
  handleApiError,
  parseJsonBody,
  resolveRequestAuth,
  resolveTargetOrganization,
  writeAuditLog,
} from '../../../lib/apiHelpers';
import { assertSectionAccess } from '../../../lib/permissions';

interface SizeRatioInput {
  sizeCode: string;
  ratio: number;
  quantity: number;
}

interface CreateCostingBody extends CostingVersionCalculationInput {
  organizationId?: string;
  buyerId: string;
  styleNumber: string;
  styleName: string;
  season?: string;
  garmentType: string;
  orderQuantity?: number;
  currency?: string;
  notes?: string;
  changeReason?: string;
  sizeRatios?: SizeRatioInput[];
}

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    const { searchParams } = new URL(request.url);
    const org = await resolveTargetOrganization(
      request,
      auth,
      searchParams.get('organizationId')
    );

    assertSectionAccess(auth.actor, org, 'costing', 'view');

    const buyerId = searchParams.get('buyerId')?.trim();
    const status = searchParams.get('status')?.trim() as CostingSheetStatus | undefined;
    const approvalStatus = searchParams.get('approvalStatus')?.trim() as ApprovalStatus | undefined;
    const season = searchParams.get('season')?.trim();
    const search = searchParams.get('search')?.trim();
    const limit = Math.min(Math.max(Number(searchParams.get('limit') ?? 50) || 50, 1), 200);
    const offset = Math.max(Number(searchParams.get('offset') ?? 0) || 0, 0);

    const where: Prisma.CostingSheetWhereInput = {
      organizationId: org.id,
    };

    if (buyerId) where.buyerId = buyerId;
    if (status) where.status = status;
    if (season) where.season = season;
    if (approvalStatus) {
      where.versions = {
        some: { approvalStatus },
      };
    }
    if (search) {
      where.OR = [
        { styleNumber: { contains: search, mode: 'insensitive' } },
        { styleName: { contains: search, mode: 'insensitive' } },
        { garmentType: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, sheets] = await Promise.all([
      prisma.costingSheet.count({ where }),
      prisma.costingSheet.findMany({
        where,
        include: {
          buyer: {
            select: { id: true, name: true, code: true, defaultCurrency: true },
          },
          sizeRatios: {
            orderBy: { sortOrder: 'asc' },
          },
          versions: {
            orderBy: { createdAt: 'desc' },
            take: 3,
            include: {
              createdBy: { select: { id: true, name: true, role: true } },
              approvedBy: { select: { id: true, name: true, role: true } },
            },
          },
          _count: {
            select: { versions: true, techPackAttachments: true },
          },
        },
        orderBy: { updatedAt: 'desc' },
        take: limit,
        skip: offset,
      }),
    ]);

    return NextResponse.json({
      organizationId: org.id,
      total,
      limit,
      offset,
      items: sheets,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody<CreateCostingBody>(request);
    const org = await resolveTargetOrganization(request, auth, body.organizationId);

    assertSectionAccess(auth.actor, org, 'costing', 'create');

    if (!body.buyerId || !body.styleNumber?.trim() || !body.styleName?.trim() || !body.garmentType?.trim()) {
      throw new ApiError(
        'buyerId, styleNumber, styleName, and garmentType are required.',
        'MISSING_REQUIRED_FIELDS',
        400
      );
    }

    if (typeof body.smv !== 'number' || !Number.isFinite(body.smv) || body.smv <= 0) {
      throw new ApiError('smv must be a positive number.', 'INVALID_SMV', 400);
    }

    const buyer = await prisma.buyer.findFirst({
      where: { id: body.buyerId, organizationId: org.id },
    });
    if (!buyer) {
      throw new ApiError('Buyer not found in target organization.', 'BUYER_NOT_FOUND', 404);
    }

    const computed = computeCostingVersionPayload(body);

    const created = await prisma.$transaction(async (tx) => {
      const sheet = await tx.costingSheet.create({
        data: {
          organizationId: org.id,
          buyerId: buyer.id,
          styleNumber: body.styleNumber.trim(),
          styleName: body.styleName.trim(),
          season: body.season?.trim() || null,
          garmentType: body.garmentType.trim(),
          orderQuantity: body.orderQuantity ?? 1000,
          currency: body.currency?.trim() || buyer.defaultCurrency || 'USD',
          status: CostingSheetStatus.ACTIVE,
          notes: body.notes?.trim() || null,
          sizeRatios: body.sizeRatios?.length
            ? {
                create: body.sizeRatios.map((sr, index) => ({
                  sizeCode: sr.sizeCode.trim(),
                  ratio: sr.ratio,
                  quantity: sr.quantity,
                  sortOrder: index + 1,
                })),
              }
            : undefined,
        },
      });

      const version = await tx.costingVersion.create({
        data: {
          organizationId: org.id,
          costingSheetId: sheet.id,
          versionLabel: 'v1.0',
          changeReason: body.changeReason?.trim() || 'Initial costing creation',
          approvalStatus: ApprovalStatus.DRAFT,
          createdById: auth.actor.id,
          smv: computed.smv,
          efficiencyPct: computed.efficiencyPct,
          costPerMinute: computed.costPerMinuteUsd,
          exchangeRate: computed.exchangeRate,
          commercialCostPct: computed.commercialCostPct,
          cmCost: computed.cmCost,
          fabricCost: computed.fabricCost,
          trimsCost: computed.trimsCost,
          otherCost: computed.otherCost,
          totalManufacturingCost: computed.totalManufacturingCost,
          marginPct: computed.marginPct,
          netMarginAmount: computed.netMarginAmount,
          netMarginPct: computed.netMarginPct,
          fobPrice: computed.fobPrice,
          targetFobPrice: computed.targetFobPrice,
          isLocked: false,
          fabricItems: { create: computed.fabricItems },
          trimItems: { create: computed.trimItems },
          otherCosts: { create: computed.otherCosts },
        },
        include: {
          fabricItems: { orderBy: { sortOrder: 'asc' } },
          trimItems: { orderBy: { sortOrder: 'asc' } },
          otherCosts: { orderBy: { sortOrder: 'asc' } },
        },
      });

      const updatedSheet = await tx.costingSheet.update({
        where: { id: sheet.id },
        data: { currentVersionId: version.id },
        include: {
          buyer: true,
          sizeRatios: { orderBy: { sortOrder: 'asc' } },
        },
      });

      await writeAuditLog(tx, {
        organizationId: org.id,
        userId: auth.actor.id,
        entityType: 'CostingSheet',
        entityId: sheet.id,
        action: 'CREATE',
        summary: `Created costing sheet ${sheet.styleNumber} with initial version v1.0`,
        afterJson: {
          styleNumber: sheet.styleNumber,
          versionLabel: version.versionLabel,
          fobPrice: computed.fobPrice,
          netMarginPct: computed.netMarginPct,
        },
        ipAddress: auth.ipAddress,
      });

      return { sheet: updatedSheet, version, calculationSummary: computed.summary };
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
