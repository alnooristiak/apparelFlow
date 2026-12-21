import { NextResponse } from 'next/server';
import { ApprovalStatus, CostingCommentKind, CostingSheetStatus } from '@prisma/client';
import { prisma } from '../../../../../lib/prisma';
import {
  ApiError,
  handleApiError,
  parseJsonBody,
  resolveRequestAuth,
  resolveTargetOrganization,
  writeAuditLog,
} from '../../../../../lib/apiHelpers';
import {
  assertCanApproveOrRejectVersion,
  assertSectionAccess,
  PermissionError,
} from '../../../../../lib/permissions';

interface RouteContext {
  params: Promise<{ id: string }>;
}

interface ApprovalBody {
  versionId?: string;
  decision: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'REVISION_REQUESTED';
  rejectionReason?: string;
}

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody<ApprovalBody>(request);

    if (!body.decision) {
      throw new ApiError('decision is required (SUBMIT, APPROVE, REJECT, REVISION_REQUESTED).', 'MISSING_DECISION', 400);
    }

    const scopeFilter =
      auth.actor.role !== 'PLATFORM_SUPER_ADMIN' && auth.actor.organizationId
        ? { organizationId: auth.actor.organizationId }
        : {};

    const sheet = await prisma.costingSheet.findFirst({
      where: {
        OR: [{ id }, { styleNumber: id }],
        ...scopeFilter,
      },
      include: {
        versions: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!sheet) {
      throw new ApiError('Costing sheet not found.', 'NOT_FOUND', 404);
    }

    const org = await resolveTargetOrganization(request, auth, sheet.organizationId);

    const version =
      (body.versionId
        ? sheet.versions.find((v) => v.id === body.versionId)
        : sheet.versions.find((v) => v.id === sheet.currentVersionId) ?? sheet.versions[0]) ??
      null;

    if (!version) {
      throw new ApiError('Costing version not found.', 'VERSION_NOT_FOUND', 404);
    }

    if (body.decision === 'SUBMIT') {
      assertSectionAccess(auth.actor, org, 'costing', 'edit');

      if (version.isLocked || version.approvalStatus === ApprovalStatus.APPROVED) {
        throw new PermissionError(
          'Approved/locked versions cannot be re-submitted.',
          'LOCKED_VERSION_IMMUTABLE',
          409
        );
      }
      if (
        version.approvalStatus !== ApprovalStatus.DRAFT &&
        version.approvalStatus !== ApprovalStatus.REVISION_REQUESTED &&
        version.approvalStatus !== ApprovalStatus.REJECTED
      ) {
        throw new ApiError(
          `Cannot submit version from status ${version.approvalStatus}.`,
          'INVALID_VERSION_STATE',
          409
        );
      }

      const updated = await prisma.$transaction(async (tx) => {
        const nextVersion = await tx.costingVersion.update({
          where: { id: version.id },
          data: {
            approvalStatus: ApprovalStatus.PENDING_APPROVAL,
            rejectionReason: null,
          },
        });

        await tx.costingComment.create({
          data: {
            organizationId: sheet.organizationId,
            costingSheetId: sheet.id,
            costingVersionId: version.id,
            authorId: auth.actor.id,
            kind: CostingCommentKind.SUBMITTED,
            body: body.rejectionReason?.trim() || `Submitted ${version.versionLabel} for approval review.`,
          },
        });

        await writeAuditLog(tx, {
          organizationId: sheet.organizationId,
          userId: auth.actor.id,
          entityType: 'CostingVersion',
          entityId: version.id,
          action: 'SUBMIT_APPROVAL',
          summary: `Submitted ${sheet.styleNumber} ${version.versionLabel} for approval`,
          beforeJson: { approvalStatus: version.approvalStatus },
          afterJson: { approvalStatus: ApprovalStatus.PENDING_APPROVAL },
          ipAddress: auth.ipAddress,
        });

        return nextVersion;
      });

      return NextResponse.json({ version: updated });
    }

    // APPROVE / REJECT / REVISION_REQUESTED
    assertCanApproveOrRejectVersion(
      auth.actor,
      {
        id: version.id,
        organizationId: sheet.organizationId,
        createdById: version.createdById,
        approvalStatus: version.approvalStatus,
        isLocked: version.isLocked,
      },
      org
    );

    if (body.decision === 'APPROVE') {
      const updated = await prisma.$transaction(async (tx) => {
        const approved = await tx.costingVersion.update({
          where: { id: version.id },
          data: {
            approvalStatus: ApprovalStatus.APPROVED,
            approvedById: auth.actor.id,
            approvedAt: new Date(),
            rejectionReason: null,
            isLocked: true,
          },
        });

        await tx.costingSheet.update({
          where: { id: sheet.id },
          data: {
            currentVersionId: approved.id,
            status: CostingSheetStatus.LOCKED,
          },
        });

        await tx.costingComment.create({
          data: {
            organizationId: sheet.organizationId,
            costingSheetId: sheet.id,
            costingVersionId: approved.id,
            authorId: auth.actor.id,
            kind: CostingCommentKind.APPROVED,
            body: `Approved and locked ${approved.versionLabel} at $${Number(approved.fobPrice).toFixed(2)} FOB/pc.`,
          },
        });

        await writeAuditLog(tx, {
          organizationId: sheet.organizationId,
          userId: auth.actor.id,
          entityType: 'CostingVersion',
          entityId: approved.id,
          action: 'APPROVE',
          summary: `Approved and locked ${sheet.styleNumber} ${approved.versionLabel}`,
          beforeJson: { approvalStatus: version.approvalStatus, isLocked: version.isLocked },
          afterJson: {
            approvalStatus: ApprovalStatus.APPROVED,
            isLocked: true,
            fobPrice: Number(approved.fobPrice),
          },
          ipAddress: auth.ipAddress,
        });

        return approved;
      });

      return NextResponse.json({ version: updated });
    }

    if (body.decision === 'REJECT' || body.decision === 'REVISION_REQUESTED') {
      const reason = body.rejectionReason?.trim();
      if (!reason || reason.length < 3) {
        throw new ApiError(
          'A descriptive rejectionReason (minimum 3 characters) is required when rejecting or requesting revision.',
          'REJECTION_REASON_REQUIRED',
          400
        );
      }

      const targetStatus =
        body.decision === 'REJECT'
          ? ApprovalStatus.REJECTED
          : ApprovalStatus.REVISION_REQUESTED;

      const commentKind =
        body.decision === 'REJECT'
          ? CostingCommentKind.REJECTED
          : CostingCommentKind.REVISION_REQUESTED;

      const updated = await prisma.$transaction(async (tx) => {
        const rejected = await tx.costingVersion.update({
          where: { id: version.id },
          data: {
            approvalStatus: targetStatus,
            approvedById: auth.actor.id,
            rejectionReason: reason,
            isLocked: false,
          },
        });

        await tx.costingComment.create({
          data: {
            organizationId: sheet.organizationId,
            costingSheetId: sheet.id,
            costingVersionId: rejected.id,
            authorId: auth.actor.id,
            kind: commentKind,
            body: reason,
          },
        });

        await writeAuditLog(tx, {
          organizationId: sheet.organizationId,
          userId: auth.actor.id,
          entityType: 'CostingVersion',
          entityId: rejected.id,
          action: 'REJECT',
          summary: `${targetStatus} ${sheet.styleNumber} ${rejected.versionLabel}: ${reason}`,
          beforeJson: { approvalStatus: version.approvalStatus },
          afterJson: { approvalStatus: targetStatus, rejectionReason: reason },
          ipAddress: auth.ipAddress,
        });

        return rejected;
      });

      return NextResponse.json({ version: updated });
    }

    throw new ApiError(`Unsupported decision '${String(body.decision)}'.`, 'INVALID_DECISION', 400);
  } catch (error) {
    return handleApiError(error);
  }
}
