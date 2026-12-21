import { NextResponse } from 'next/server';
import { CostingCommentKind } from '@prisma/client';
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

interface CreateCommentBody {
  costingVersionId?: string;
  body: string;
}

async function resolveSheetForActor(idOrStyle: string, actorRole: string, orgId: string | null) {
  const scopeFilter =
    actorRole !== 'PLATFORM_SUPER_ADMIN' && orgId ? { organizationId: orgId } : {};

  const sheet = await prisma.costingSheet.findFirst({
    where: {
      OR: [{ id: idOrStyle }, { styleNumber: idOrStyle }],
      ...scopeFilter,
    },
    select: { id: true, organizationId: true, styleNumber: true },
  });

  if (!sheet) {
    throw new ApiError('Costing sheet not found.', 'NOT_FOUND', 404);
  }
  return sheet;
}

export async function GET(request: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const auth = await resolveRequestAuth(request);
    const sheet = await resolveSheetForActor(id, auth.actor.role, auth.actor.organizationId);
    const org = await resolveTargetOrganization(request, auth, sheet.organizationId);
    assertSectionAccess(auth.actor, org, 'costing', 'view');

    const [comments, auditLogs] = await Promise.all([
      prisma.costingComment.findMany({
        where: { costingSheetId: sheet.id },
        orderBy: { createdAt: 'desc' },
        include: {
          author: { select: { id: true, name: true, role: true } },
          costingVersion: { select: { id: true, versionLabel: true, approvalStatus: true } },
        },
      }),
      prisma.auditLog.findMany({
        where: {
          organizationId: sheet.organizationId,
          OR: [
            { entityType: 'CostingSheet', entityId: sheet.id },
            { summary: { contains: sheet.styleNumber } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          user: { select: { id: true, name: true, role: true } },
        },
      }),
    ]);

    return NextResponse.json({ comments, auditLogs });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, context: RouteContext): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const auth = await resolveRequestAuth(request);
    const body = await parseJsonBody<CreateCommentBody>(request);
    const sheet = await resolveSheetForActor(id, auth.actor.role, auth.actor.organizationId);
    const org = await resolveTargetOrganization(request, auth, sheet.organizationId);

    assertSectionAccess(auth.actor, org, 'costing', 'view');

    const text = body.body?.trim();
    if (!text) {
      throw new ApiError('Comment body cannot be empty.', 'EMPTY_COMMENT', 400);
    }

    const created = await prisma.$transaction(async (tx) => {
      const comment = await tx.costingComment.create({
        data: {
          organizationId: sheet.organizationId,
          costingSheetId: sheet.id,
          costingVersionId: body.costingVersionId ?? null,
          authorId: auth.actor.id,
          kind: CostingCommentKind.NOTE,
          body: text,
        },
        include: {
          author: { select: { id: true, name: true, role: true } },
          costingVersion: { select: { id: true, versionLabel: true, approvalStatus: true } },
        },
      });

      await writeAuditLog(tx, {
        organizationId: sheet.organizationId,
        userId: auth.actor.id,
        entityType: 'CostingComment',
        entityId: comment.id,
        action: 'CREATE',
        summary: `Added comment on ${sheet.styleNumber}: ${text.slice(0, 80)}`,
        ipAddress: auth.ipAddress,
      });

      return comment;
    });

    return NextResponse.json({ comment: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
