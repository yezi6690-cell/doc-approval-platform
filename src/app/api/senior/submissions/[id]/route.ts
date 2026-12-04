import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getLibrarySubmissionDetail } from '@/lib/submissions';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['SENIOR']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const [detail, myActiveAssignment, myLatestAssignment] = await Promise.all([
    getLibrarySubmissionDetail(id, auth.user),
    prisma.leaderAssignment.findFirst({
      where: {
        submissionId: id,
        seniorUserId: auth.user.id,
        isActive: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.leaderAssignment.findFirst({
      where: {
        submissionId: id,
        seniorUserId: auth.user.id,
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  if (!detail) {
    return NextResponse.json(
      { error: '材料包不存在或已被撤回下架' },
      { status: 404 }
    );
  }

  const assignment = myActiveAssignment || myLatestAssignment || null;

  return NextResponse.json({
    item: detail,
    myAssignment: assignment
      ? {
          id: assignment.id,
          round: assignment.round,
          isActive: assignment.isActive,
          mode: assignment.mode,
          signType: assignment.signType,
          isRead: assignment.isRead,
          readAt: assignment.readAt ? assignment.readAt.toISOString() : null,
          decision: assignment.decision,
          comment: assignment.comment,
          decidedAt: assignment.decidedAt
            ? assignment.decidedAt.toISOString()
            : null,
        }
      : null,
  });
}
