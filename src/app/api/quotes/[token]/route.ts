import { NextResponse } from 'next/server';
import { ApprovalStatus } from '@prisma/client';
import { calculateOrderTotalUsd } from '../../../../lib/costingEngine';
import { prisma } from '../../../../lib/prisma';

interface RouteContext {
  params: Promise<{ token: string }>;
}

/**
 * Public read-only buyer quotation endpoint.
 * Strictly strips internal CM, profit margin, commercial %, and wastage % fields.
 */
export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { token } = await context.params;

  const link = await prisma.buyerQuoteLink.findUnique({
    where: { token },
    include: {
      organization: { select: { name: true } },
      costingSheet: {
        select: {
          styleNumber: true,
          styleName: true,
          season: true,
          garmentType: true,
          orderQuantity: true,
          currency: true,
          buyer: {
            select: {
              name: true,
              code: true,
              country: true,
              paymentTerms: true,
            },
          },
          sizeRatios: {
            orderBy: { sortOrder: 'asc' },
            select: { sizeCode: true, ratio: true, quantity: true },
          },
        },
      },
      costingVersion: {
        select: {
          versionLabel: true,
          approvalStatus: true,
          fobPrice: true,
          approvedAt: true,
          fabricItems: {
            orderBy: { sortOrder: 'asc' },
            select: { name: true, placement: true, composition: true, gsm: true },
          },
          trimItems: {
            orderBy: { sortOrder: 'asc' },
            select: { name: true, category: true },
          },
        },
      },
    },
  });

  if (!link) {
    return NextResponse.json({ error: 'Quotation link not found.' }, { status: 404 });
  }

  if (link.revokedAt || link.expiresAt.getTime() < Date.now()) {
    return NextResponse.json(
      { error: 'This buyer quotation link has expired or been revoked.' },
      { status: 410 }
    );
  }

  if (link.costingVersion.approvalStatus !== ApprovalStatus.APPROVED) {
    return NextResponse.json(
      { error: 'This quotation version is not approved for external viewing.' },
      { status: 403 }
    );
  }

  await prisma.buyerQuoteLink.update({
    where: { id: link.id },
    data: {
      viewCount: { increment: 1 },
      lastViewedAt: new Date(),
    },
  });

  const approvedFobPrice = Number(link.costingVersion.fobPrice);
  const orderQuantity = link.costingSheet.orderQuantity;

  return NextResponse.json({
    organizationName: link.organization.name,
    buyer: link.costingSheet.buyer,
    styleNumber: link.costingSheet.styleNumber,
    styleName: link.costingSheet.styleName,
    season: link.costingSheet.season,
    garmentType: link.costingSheet.garmentType,
    currency: link.costingSheet.currency,
    orderQuantity,
    versionLabel: link.costingVersion.versionLabel,
    approvedAt: link.costingVersion.approvedAt,
    approvedFobPrice,
    totalOrderValue: calculateOrderTotalUsd(approvedFobPrice, orderQuantity),
    deliveryTerms:
      link.deliveryTerms ??
      `FOB Chattogram • ${link.costingSheet.buyer.paymentTerms ?? 'LC 60 Days'}`,
    paymentTerms: link.costingSheet.buyer.paymentTerms ?? 'LC 60 Days',
    sizeRatios: link.costingSheet.sizeRatios,
    fabricSpecs: link.costingVersion.fabricItems,
    trimSpecs: link.costingVersion.trimItems,
    expiresAt: link.expiresAt,
  });
}
