import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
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

interface CreateBuyerBody {
  organizationId?: string;
  name: string;
  code: string;
  country?: string;
  contactName?: string;
  contactEmail?: string;
  paymentTerms?: string;
  defaultCurrency?: string;
  targetMarginPct?: number;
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

    assertSectionAccess(auth.actor, org, 'buyers', 'view');

    const search = searchParams.get('search')?.trim();
    const activeOnly = searchParams.get('activeOnly') !== 'false';

    const where: Prisma.BuyerWhereInput = {
      organizationId: org.id,
    };
    if (activeOnly) where.isActive = true;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
        { country: { contains: search, mode: 'insensitive' } },
      ];
    }

    const items = await prisma.buyer.findMany({
      where,
      include: {
        _count: { select: { costingSheets: true } },
      },
      orderBy: { name: 'asc' },
    });

    return NextResponse.json({ organizationId: org.id, total: items.length, items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody<CreateBuyerBody>(request);
    const org = await resolveTargetOrganization(request, auth, body.organizationId);

    assertSectionAccess(auth.actor, org, 'buyers', 'create');

    if (!body.name?.trim() || !body.code?.trim()) {
      throw new ApiError('name and code are required.', 'MISSING_REQUIRED_FIELDS', 400);
    }

    const created = await prisma.$transaction(async (tx) => {
      const buyer = await tx.buyer.create({
        data: {
          organizationId: org.id,
          name: body.name.trim(),
          code: body.code.trim().toUpperCase(),
          country: body.country?.trim() || null,
          contactName: body.contactName?.trim() || null,
          contactEmail: body.contactEmail?.trim() || null,
          paymentTerms: body.paymentTerms?.trim() || null,
          defaultCurrency: body.defaultCurrency?.trim() || 'USD',
          targetMarginPct: body.targetMarginPct ?? 15.0,
        },
      });

      await writeAuditLog(tx, {
        organizationId: org.id,
        userId: auth.actor.id,
        entityType: 'Buyer',
        entityId: buyer.id,
        action: 'CREATE',
        summary: `Created buyer ${buyer.code} (${buyer.name})`,
        afterJson: { code: buyer.code, name: buyer.name },
        ipAddress: auth.ipAddress,
      });

      return buyer;
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
