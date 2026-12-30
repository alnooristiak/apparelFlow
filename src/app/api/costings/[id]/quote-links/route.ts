import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { ApprovalStatus } from '@prisma/client';
import { prisma } from '../../../../../lib/prisma';
import {
  ApiError,
  handleApiError,
  parseJsonBody,
  resolveRequestAuth,
  resolveTargetOrganization,
  writeAuditLog,
} from '../../../../../lib/apiHelpers';
import { assertSectionAccess } from '../../../../../lib/permissions';

interface RouteContext {
  params: Promise<{ id: string }>;
}

interface CreateQuoteLinkBody {
  costingVersionId?: string;
  recipientEmail?: string;
  deliveryTerms?: string;
  expiresInDays?: number;
}

export async function GET(request: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const auth = await resolveRequestAuth(request);

    const scopeFilter =
      auth.actor.role !== 'PLATFORM_SUPER_ADMIN' && auth.actor.organizationId
        ? { organizationId: auth.actor.organizationId }
        : {};

    const sheet = await prisma.costingSheet.findFirst({
      where: { OR: [{ id }, { styleNumber: id }], ...scopeFilter },
      select: { id: true, organizationId: true },
    });

    if (!sheet) {
      throw new ApiError('Costing sheet not found.', 'NOT_FOUND', 404);
    }

    const org = await resolveTargetOrganization(request, auth, sheet.organizationId);
    assertSectionAccess(auth.actor, org, 'costing', 'view');

    const links = await prisma.buyerQuoteLink.findMany({
      where: { costingSheetId: sheet.id },
      orderBy: { createdAt: 'desc' },
      include: {
        costingVersion: { select: { id: true, versionLabel: true, fobPrice: true, approvalStatus: true } },
        createdBy: { select: { id: true, name: true, role: true } },
      },
    });

    return NextResponse.json({ items: links });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody<CreateQuoteLinkBody>(request);

    const scopeFilter =
      auth.actor.role !== 'PLATFORM_SUPER_ADMIN' && auth.actor.organizationId
        ? { organizationId: auth.actor.organizationId }
        : {};

    const sheet = await prisma.costingSheet.findFirst({
      where: { OR: [{ id }, { styleNumber: id }], ...scopeFilter },
      include: {
        buyer: true,
        versions: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!sheet) {
      throw new ApiError('Costing sheet not found.', 'NOT_FOUND', 404);
    }

    const org = await resolveTargetOrganization(request, auth, sheet.organizationId);
    assertSectionAccess(auth.actor, org, 'costing', 'view');

    const targetVersion = body.costingVersionId
      ? sheet.versions.find((v) => v.id === body.costingVersionId)
      : sheet.versions.find((v) => v.approvalStatus === ApprovalStatus.APPROVED);

    if (!targetVersion) {
      throw new ApiError(
        'An APPROVED costing version is required to generate a buyer quote share link.',
        'APPROVED_VERSION_REQUIRED',
        409
      );
    }

    if (targetVersion.approvalStatus !== ApprovalStatus.APPROVED) {
      throw new ApiError(
        'Only APPROVED costing versions can be shared externally with buyers.',
        'UNAPPROVED_VERSION_SHARE_FORBIDDEN',
        409
      );
    }

    const days = Math.min(Math.max(Number(body.expiresInDays ?? 14) || 14, 1), 90);
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const token = randomBytes(24).toString('base64url');

    const created = await prisma.$transaction(async (tx) => {
      const link = await tx.buyerQuoteLink.create({
        data: {
          token,
          organizationId: sheet.organizationId,
          costingSheetId: sheet.id,
          costingVersionId: targetVersion.id,
          createdById: auth.actor.id,
          recipientEmail: body.recipientEmail?.trim() || sheet.buyer.contactEmail || null,
          deliveryTerms:
            body.deliveryTerms?.trim() ||
            `FOB Chattogram • ${sheet.buyer.paymentTerms ?? 'LC 60 Days'}`,
          expiresAt,
        },
        include: {
          costingVersion: { select: { id: true, versionLabel: true, fobPrice: true } },
        },
      });

      await writeAuditLog(tx, {
        organizationId: sheet.organizationId,
        userId: auth.actor.id,
        entityType: 'BuyerQuoteLink',
        entityId: link.id,
        action: 'EXPORT_PDF',
        summary: `Created buyer quote share link for ${sheet.styleNumber} ${targetVersion.versionLabel} (expires ${expiresAt.toISOString().slice(0, 10)})`,
        afterJson: {
          versionLabel: targetVersion.versionLabel,
          expiresAt: expiresAt.toISOString(),
          recipientEmail: link.recipientEmail,
        },
        ipAddress: auth.ipAddress,
      });

      return link;
    });

    return NextResponse.json({ quoteLink: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const auth = await resolveRequestAuth(request);
    const { searchParams } = new URL(request.url);
    const linkId = searchParams.get('linkId')?.trim();

    if (!linkId) {
      throw new ApiError('linkId query parameter is required.', 'MISSING_LINK_ID', 400);
    }

    const scopeFilter =
      auth.actor.role !== 'PLATFORM_SUPER_ADMIN' && auth.actor.organizationId
        ? { organizationId: auth.actor.organizationId }
        : {};

    const sheet = await prisma.costingSheet.findFirst({
      where: { OR: [{ id }, { styleNumber: id }], ...scopeFilter },
      select: { id: true, organizationId: true },
    });

    if (!sheet) {
      throw new ApiError('Costing sheet not found.', 'NOT_FOUND', 404);
    }

    const org = await resolveTargetOrganization(request, auth, sheet.organizationId);
    assertSectionAccess(auth.actor, org, 'costing', 'edit');

    const updated = await prisma.$transaction(async (tx) => {
      const revoked = await tx.buyerQuoteLink.update({
        where: { id: linkId, costingSheetId: sheet.id },
        data: { revokedAt: new Date() },
      });

      await writeAuditLog(tx, {
        organizationId: sheet.organizationId,
        userId: auth.actor.id,
        entityType: 'BuyerQuoteLink',
        entityId: revoked.id,
        action: 'DELETE',
        summary: `Revoked buyer quote share link ${revoked.id}`,
        ipAddress: auth.ipAddress,
      });

      return revoked;
    });

    return NextResponse.json({ revoked: true, id: updated.id });
  } catch (error) {
    return handleApiError(error);
  }
}
