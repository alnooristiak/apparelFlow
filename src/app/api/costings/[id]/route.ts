import { NextResponse } from 'next/server';
import { ApprovalStatus, CostingSheetStatus } from '@prisma/client';
import { prisma } from '../../../../lib/prisma';
import {
  ApiError,
  computeCostingVersionPayload,
  CostingVersionCalculationInput,
  handleApiError,
  parseJsonBody,
  resolveRequestAuth,
  resolveTargetOrganization,
  writeAuditLog,
} from '../../../../lib/apiHelpers';
import {
  assertCanEditCostingVersion,
  assertSectionAccess,
  PermissionError,
} from '../../../../lib/permissions';

interface RouteContext {
  params: Promise<{ id: string }>;
}

interface UpdateCostingBody extends Partial<CostingVersionCalculationInput> {
  mode?: 'update_draft' | 'create_version';
  versionId?: string;
  versionLabel?: string;
  expectedRowVersion?: number;
  expectedUpdatedAt?: string;
  changeReason?: string;
  styleName?: string;
  season?: string | null;
  garmentType?: string;
  orderQuantity?: number;
  notes?: string | null;
  status?: CostingSheetStatus;
}

function getNextVersionLabel(existingLabels: string[]): string {
  let maxMinor = 0;
  let major = 1;
  for (const label of existingLabels) {
    const match = /^v(\d+)\.(\d+)$/i.exec(label.trim());
    if (match) {
      const maj = Number(match[1]);
      const min = Number(match[2]);
      if (maj > major || (maj === major && min > maxMinor)) {
        major = maj;
        maxMinor = min;
      }
    }
  }
  return `v${major}.${maxMinor + 1}`;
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
      where: {
        OR: [{ id }, { styleNumber: id }],
        ...scopeFilter,
      },
      include: {
        buyer: true,
        sizeRatios: { orderBy: { sortOrder: 'asc' } },
        techPackAttachments: {
          orderBy: { createdAt: 'desc' },
          include: { uploadedBy: { select: { id: true, name: true, role: true } } },
        },
        comments: {
          orderBy: { createdAt: 'desc' },
          include: {
            author: { select: { id: true, name: true, role: true } },
            costingVersion: { select: { id: true, versionLabel: true } },
          },
        },
        quoteLinks: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        versions: {
          orderBy: { createdAt: 'desc' },
          include: {
            createdBy: { select: { id: true, name: true, email: true, role: true } },
            approvedBy: { select: { id: true, name: true, email: true, role: true } },
            fabricItems: { orderBy: { sortOrder: 'asc' } },
            trimItems: { orderBy: { sortOrder: 'asc' } },
            otherCosts: { orderBy: { sortOrder: 'asc' } },
          },
        },
      },
    });

    if (!sheet) {
      throw new ApiError('Costing sheet not found.', 'NOT_FOUND', 404);
    }

    const org = await resolveTargetOrganization(request, auth, sheet.organizationId);
    assertSectionAccess(auth.actor, org, 'costing', 'view');

    return NextResponse.json(sheet);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody<UpdateCostingBody>(request);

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
        versions: {
          orderBy: { createdAt: 'desc' },
          include: {
            fabricItems: { orderBy: { sortOrder: 'asc' } },
            trimItems: { orderBy: { sortOrder: 'asc' } },
            otherCosts: { orderBy: { sortOrder: 'asc' } },
          },
        },
      },
    });

    if (!sheet) {
      throw new ApiError('Costing sheet not found.', 'NOT_FOUND', 404);
    }

    const org = await resolveTargetOrganization(request, auth, sheet.organizationId);

    const baseVersion =
      (body.versionId
        ? sheet.versions.find((v) => v.id === body.versionId)
        : sheet.versions.find((v) => v.id === sheet.currentVersionId) ?? sheet.versions[0]) ??
      null;

    if (!baseVersion) {
      throw new ApiError('Base costing version not found.', 'VERSION_NOT_FOUND', 404);
    }

    const isCreateNewVersion = body.mode === 'create_version';
    if (isCreateNewVersion) {
      assertSectionAccess(auth.actor, org, 'costing', 'create');
    } else {
      assertCanEditCostingVersion(
        auth.actor,
        {
          id: baseVersion.id,
          organizationId: sheet.organizationId,
          createdById: baseVersion.createdById,
          approvalStatus: baseVersion.approvalStatus,
          isLocked: baseVersion.isLocked,
        },
        org
      );
    }

    const calcInput: CostingVersionCalculationInput = {
      smv: body.smv ?? Number(baseVersion.smv),
      efficiencyPct: body.efficiencyPct ?? Number(baseVersion.efficiencyPct),
      costPerMinuteBdt:
        body.costPerMinuteBdt ??
        Number(baseVersion.costPerMinute) *
          (body.exchangeRateBdtPerUsd ?? Number(baseVersion.exchangeRate)),
      exchangeRateBdtPerUsd: body.exchangeRateBdtPerUsd ?? Number(baseVersion.exchangeRate),
      commercialCostPct: body.commercialCostPct ?? Number(baseVersion.commercialCostPct),
      marginPct: body.marginPct ?? Number(baseVersion.marginPct),
      targetFobPrice:
        body.targetFobPrice !== undefined
          ? body.targetFobPrice
          : baseVersion.targetFobPrice !== null
            ? Number(baseVersion.targetFobPrice)
            : null,
      fabricItems:
        body.fabricItems ??
        baseVersion.fabricItems.map((f) => ({
          masterMaterialId: f.masterMaterialId,
          name: f.name,
          placement: f.placement,
          composition: f.composition,
          gsm: f.gsm,
          unit: f.unit,
          consumptionPerPc: Number(f.consumptionPerPc),
          wastagePct: Number(f.wastagePct),
          unitPrice: Number(f.unitPrice),
          remarks: f.remarks,
        })),
      trimItems:
        body.trimItems ??
        baseVersion.trimItems.map((t) => ({
          masterMaterialId: t.masterMaterialId,
          name: t.name,
          category: t.category,
          unit: t.unit,
          consumptionPerPc: Number(t.consumptionPerPc),
          wastagePct: Number(t.wastagePct),
          unitPrice: Number(t.unitPrice),
          remarks: t.remarks,
        })),
      otherCosts:
        body.otherCosts ??
        baseVersion.otherCosts.map((o) => ({
          category: o.category,
          description: o.description,
          calculationType: o.calculationType,
          rate: Number(o.rate),
        })),
    };

    const computed = computeCostingVersionPayload(calcInput);

    const result = await prisma.$transaction(async (tx) => {
      if (
        body.styleName !== undefined ||
        body.season !== undefined ||
        body.garmentType !== undefined ||
        body.orderQuantity !== undefined ||
        body.notes !== undefined ||
        body.status !== undefined
      ) {
        await tx.costingSheet.update({
          where: { id: sheet.id },
          data: {
            styleName: body.styleName?.trim() ?? sheet.styleName,
            season: body.season !== undefined ? body.season : sheet.season,
            garmentType: body.garmentType?.trim() ?? sheet.garmentType,
            orderQuantity: body.orderQuantity ?? sheet.orderQuantity,
            notes: body.notes !== undefined ? body.notes : sheet.notes,
            status: body.status ?? sheet.status,
          },
        });
      }

      if (isCreateNewVersion) {
        const nextLabel =
          body.versionLabel?.trim() ||
          getNextVersionLabel(sheet.versions.map((v) => v.versionLabel));

        const newVersion = await tx.costingVersion.create({
          data: {
            organizationId: sheet.organizationId,
            costingSheetId: sheet.id,
            versionLabel: nextLabel,
            changeReason:
              body.changeReason?.trim() || `Revision branched from ${baseVersion.versionLabel}`,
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

        await tx.costingSheet.update({
          where: { id: sheet.id },
          data: { currentVersionId: newVersion.id },
        });

        await writeAuditLog(tx, {
          organizationId: sheet.organizationId,
          userId: auth.actor.id,
          entityType: 'CostingVersion',
          entityId: newVersion.id,
          action: 'CREATE',
          summary: `Created version ${newVersion.versionLabel} on ${sheet.styleNumber}`,
          beforeJson: { baseVersion: baseVersion.versionLabel, fobPrice: Number(baseVersion.fobPrice) },
          afterJson: { versionLabel: newVersion.versionLabel, fobPrice: computed.fobPrice },
          ipAddress: auth.ipAddress,
        });

        return { version: newVersion, calculationSummary: computed.summary };
      }

      // Optimistic locking check before mutating draft in place
      if (
        body.expectedRowVersion !== undefined &&
        baseVersion.rowVersion !== body.expectedRowVersion
      ) {
        throw new ApiError(
          'This costing draft was modified by another user. Reload the latest version before saving.',
          'CONFLICT_STALE_VERSION',
          409
        );
      }
      if (
        body.expectedUpdatedAt &&
        baseVersion.updatedAt.toISOString() !== body.expectedUpdatedAt
      ) {
        throw new ApiError(
          'This costing draft was modified concurrently. Reload before saving.',
          'CONFLICT_STALE_VERSION',
          409
        );
      }

      const lockResult = await tx.costingVersion.updateMany({
        where: {
          id: baseVersion.id,
          isLocked: false,
          ...(body.expectedRowVersion !== undefined
            ? { rowVersion: body.expectedRowVersion }
            : {}),
        },
        data: {
          rowVersion: { increment: 1 },
        },
      });

      if (lockResult.count === 0) {
        throw new ApiError(
          'Concurrent update detected or version is locked. Reload the latest draft.',
          'CONFLICT_STALE_VERSION',
          409
        );
      }

      // Update unlocked draft version in place
      await tx.fabricItem.deleteMany({ where: { costingVersionId: baseVersion.id } });
      await tx.trimItem.deleteMany({ where: { costingVersionId: baseVersion.id } });
      await tx.otherCost.deleteMany({ where: { costingVersionId: baseVersion.id } });

      const updatedVersion = await tx.costingVersion.update({
        where: { id: baseVersion.id },
        data: {
          organizationId: sheet.organizationId,
          changeReason: body.changeReason?.trim() ?? baseVersion.changeReason,
          approvalStatus: ApprovalStatus.DRAFT,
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

      await writeAuditLog(tx, {
        organizationId: sheet.organizationId,
        userId: auth.actor.id,
        entityType: 'CostingVersion',
        entityId: updatedVersion.id,
        action: 'UPDATE',
        summary: `Updated draft ${updatedVersion.versionLabel} on ${sheet.styleNumber}`,
        beforeJson: { fobPrice: Number(baseVersion.fobPrice) },
        afterJson: { fobPrice: computed.fobPrice, netMarginPct: computed.netMarginPct },
        ipAddress: auth.ipAddress,
      });

      return { version: updatedVersion, calculationSummary: computed.summary };
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const auth = await resolveRequestAuth(request);

    const sheet = await prisma.costingSheet.findUnique({
      where: { id },
      include: {
        versions: { select: { id: true, isLocked: true, approvalStatus: true } },
      },
    });

    if (!sheet) {
      throw new ApiError('Costing sheet not found.', 'NOT_FOUND', 404);
    }

    const org = await resolveTargetOrganization(request, auth, sheet.organizationId);
    assertSectionAccess(auth.actor, org, 'costing', 'delete');

    const hasLockedApproved = sheet.versions.some(
      (v) => v.isLocked || v.approvalStatus === ApprovalStatus.APPROVED
    );

    if (
      hasLockedApproved &&
      auth.actor.role !== 'PLATFORM_SUPER_ADMIN' &&
      auth.actor.role !== 'ORG_ROOT_ADMIN'
    ) {
      throw new PermissionError(
        'Cannot delete a costing sheet containing locked APPROVED versions.',
        'LOCKED_SHEET_DELETE_FORBIDDEN',
        409
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.costingSheet.delete({ where: { id: sheet.id } });
      await writeAuditLog(tx, {
        organizationId: sheet.organizationId,
        userId: auth.actor.id,
        entityType: 'CostingSheet',
        entityId: sheet.id,
        action: 'DELETE',
        summary: `Deleted costing sheet ${sheet.styleNumber}`,
        beforeJson: { styleNumber: sheet.styleNumber, versionCount: sheet.versions.length },
        ipAddress: auth.ipAddress,
      });
    });

    return NextResponse.json({ deleted: true, id: sheet.id });
  } catch (error) {
    return handleApiError(error);
  }
}
