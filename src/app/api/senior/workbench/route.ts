import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap } from '@/lib/categories';

export async function GET() {
  const auth = await requireApiUser(['SENIOR']);
  if (auth.errorResponse) return auth.errorResponse;

  const [assignments, pathMap] = await Promise.all([
    prisma.leaderAssignment.findMany({
      where: {
        seniorUserId: auth.user.id,
        submission: {
          status: { not: 'WITHDRAWN' },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        submission: {
          include: {
            collegeUser: { select: { id: true, displayName: true } },
            category: { select: { id: true, name: true } },
            task: { select: { id: true, title: true } },
            files: {
              where: { isLatest: true },
              select: { id: true, originalName: true },
            },
            approvalLogs: {
              where: {
                action: {
                  in: ['ADMIN_PUSH_VIEW', 'ADMIN_PUSH_SIGN', 'ADMIN_APPROVE'],
                },
              },
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { comment: true, createdAt: true },
            },
            leaderAssignments: {
              where: { isActive: true },
              select: {
                id: true,
                seniorUserId: true,
                mode: true,
                signType: true,
                isRead: true,
                decision: true,
                seniorUser: { select: { id: true, displayName: true } },
              },
            },
          },
        },
      },
    }),
    getCategoryPathMap(),
  ]);

  const mapItem = (a: (typeof assignments)[number]) => ({
    assignmentId: a.id,
    round: a.round,
    isActive: a.isActive,
    mode: a.mode,
    signType: a.signType,
    isRead: a.isRead,
    readAt: a.readAt ? a.readAt.toISOString() : null,
    decision: a.decision,
    comment: a.comment,
    decidedAt: a.decidedAt ? a.decidedAt.toISOString() : null,
    createdAt: a.createdAt.toISOString(),
    submission: {
      id: a.submission.id,
      title: a.submission.title,
      handlerName: a.submission.handlerName,
      status: a.submission.status,
      currentVersion: a.submission.currentVersion,
      updatedAt: a.submission.updatedAt.toISOString(),
      college: a.submission.collegeUser,
      categoryPath:
        pathMap.get(a.submission.categoryId) || a.submission.category.name,
      task: a.submission.task,
      fileCount: a.submission.files.length,
      adminNote: a.submission.approvalLogs[0]?.comment || null,
      coAssignments: a.submission.leaderAssignments.map((co) => ({
        id: co.id,
        seniorUserId: co.seniorUserId,
        displayName: co.seniorUser.displayName,
        mode: co.mode,
        signType: co.signType,
        isRead: co.isRead,
        decision: co.decision,
      })),
    },
  });

  const pendingSigns = assignments
    .filter(
      (a) =>
        a.isActive &&
        a.mode === 'SIGN' &&
        a.decision === 'PENDING' &&
        a.submission.status === 'SENT_FOR_SIGN'
    )
    .map(mapItem);

  const pendingViews = assignments
    .filter(
      (a) =>
        a.isActive &&
        a.mode === 'VIEW' &&
        !a.isRead
    )
    .map(mapItem);

  const handledHistory = assignments
    .filter(
      (a) =>
        (a.mode === 'VIEW' && a.isRead) ||
        (a.mode === 'SIGN' && a.decision !== 'PENDING')
    )
    .sort((a, b) => {
      const ta = (a.decidedAt || a.readAt || a.createdAt).getTime();
      const tb = (b.decidedAt || b.readAt || b.createdAt).getTime();
      return tb - ta;
    })
    .map(mapItem);

  return NextResponse.json({
    stats: {
      pendingSignCount: pendingSigns.length,
      pendingViewCount: pendingViews.length,
      handledCount: handledHistory.length,
    },
    pendingSigns,
    pendingViews,
    handledHistory,
  });
}
