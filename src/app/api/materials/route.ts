import { NextResponse } from 'next/server';
import { MaterialCategory, Prisma } from '@prisma/client';
import { prisma } from '../../../lib/prisma';
import {
  ApiError,
  handleApiError,
  parseJsonBody,
  resolveRequestAuth,
  resolveTargetOrganization,
  writeAuditLog,
} from '../../../lib/apiHelpers';
import { assertSectionAccess } from '../../../lib/permissions';

interface CreateMaterialBody {
  organizationId?: string;
  sku: string;
  name: string;
  category: MaterialCategory;
  subCategory?: string;
  composition?: string;
  gsm?: number;
  widthOrSize?: string;
  unit: string;
  unitPrice: number;
  currency?: string;
  supplierName?: string;
  leadTimeDays?: number;
  moq?: number;
  stockQty?: number;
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

    assertSectionAccess(auth.actor, org, 'inventory', 'view');

    const category = searchParams.get('category')?.trim() as MaterialCategory | undefined;
    const search = searchParams.get('search')?.trim();
    const activeOnly = searchParams.get('activeOnly') !== 'false';

    const where: Prisma.MasterMaterialWhereInput = {
      organizationId: org.id,
    };
    if (activeOnly) where.isActive = true;
    if (category) where.category = category;
    if (search) {
      where.OR = [
        { sku: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
        { supplierName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const items = await prisma.masterMaterial.findMany({
      where,
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });

    return NextResponse.json({ organizationId: org.id, total: items.length, items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody<CreateMaterialBody>(request);
    const org = await resolveTargetOrganization(request, auth, body.organizationId);

    assertSectionAccess(auth.actor, org, 'inventory', 'create');

    if (!body.sku?.trim() || !body.name?.trim() || !body.category || !body.unit?.trim()) {
      throw new ApiError(
        'sku, name, category, and unit are required.',
        'MISSING_REQUIRED_FIELDS',
        400
      );
    }

    if (typeof body.unitPrice !== 'number' || !Number.isFinite(body.unitPrice) || body.unitPrice < 0) {
      throw new ApiError('unitPrice must be a non-negative number.', 'INVALID_UNIT_PRICE', 400);
    }

    const created = await prisma.$transaction(async (tx) => {
      const material = await tx.masterMaterial.create({
        data: {
          organizationId: org.id,
          sku: body.sku.trim(),
          name: body.name.trim(),
          category: body.category,
          subCategory: body.subCategory?.trim() || null,
          composition: body.composition?.trim() || null,
          gsm: body.gsm ?? null,
          widthOrSize: body.widthOrSize?.trim() || null,
          unit: body.unit.trim(),
          unitPrice: body.unitPrice,
          currency: body.currency?.trim() || 'USD',
          supplierName: body.supplierName?.trim() || null,
          leadTimeDays: body.leadTimeDays ?? null,
          moq: body.moq ?? null,
          stockQty: body.stockQty ?? 0,
        },
      });

      await writeAuditLog(tx, {
        organizationId: org.id,
        userId: auth.actor.id,
        entityType: 'MasterMaterial',
        entityId: material.id,
        action: 'CREATE',
        summary: `Created material ${material.sku} (${material.name})`,
        afterJson: { sku: material.sku, category: material.category, unitPrice: Number(material.unitPrice) },
        ipAddress: auth.ipAddress,
      });

      return material;
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
