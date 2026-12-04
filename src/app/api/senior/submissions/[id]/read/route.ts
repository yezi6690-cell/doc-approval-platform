import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { createAndPushNotifications } from '@/lib/notifications';
import { emitSubmissionUpdated } from '@/lib/submission-events';

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['SENIOR']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;

  const submission = await prisma.submission.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      status: true,
      currentVersion: true,
      collegeUserId: true,
    },
  });

  if (!submission || submission.status === 'WITHDRAWN') {
    return NextResponse.json(
      { error: '材料包不存在或已撤回' },
      { status: 404 }
    );
  }

  const activeAssignment = await prisma.leaderAssignment.findFirst({
    where: {
      submissionId: id,
      seniorUserId: auth.user.id,
      isActive: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!activeAssignment) {
    return NextResponse.json({
      ok: true,
      assigned: false,
      submissionStatus: submission.status,
    });
  }

  const now = new Date();

  const txResult = await prisma.$transaction(async (tx) => {
    let newlyMarkedRead = false;
    let currentAssignment = activeAssignment;

    if (!activeAssignment.isRead) {
      currentAssignment = await tx.leaderAssignment.update({
        where: { id: activeAssignment.id },
        data: {
          isRead: true,
          readAt: now,
        },
      });
      newlyMarkedRead = true;

      await tx.approvalLog.create({
        data: {
          submissionId: id,
          operatorId: auth.user.id,
          action: 'SENIOR_VIEW_READ',
          comment: `${auth.user.displayName} 已在线打开阅览材料包`,
          version: submission.currentVersion,
        },
      });
    }

    let nextSubmissionStatus = submission.status;
    let newlyCompleted = false;

    if (
      activeAssignment.mode === 'VIEW' &&
      submission.status === 'SENT_FOR_VIEW'
    ) {
      const remainingUnread = await tx.leaderAssignment.count({
        where: {
          submissionId: id,
          isActive: true,
          mode: 'VIEW',
          isRead: false,
        },
      });

      if (remainingUnread === 0) {
        await tx.submission.update({
          where: { id },
          data: { status: 'COMPLETED' },
        });
        nextSubmissionStatus = 'COMPLETED';
        newlyCompleted = true;
      }
    }

    return {
      assignment: currentAssignment,
      newlyMarkedRead,
      newlyCompleted,
      nextSubmissionStatus,
    };
  });

  if (txResult.newlyCompleted) {
    const admins = await prisma.user.findMany({
      where: { role: 'ADMIN', isActive: true },
      select: { id: true },
    });
    const notifyTargets = [
      ...admins.map((a) => ({
        userId: a.id,
        type: 'COMPLETED',
        title: `【全员已阅完结】${submission.title}`,
        content: `本轮呈送阅览的院领导已全部阅览完毕，材料流转已自动完结。`,
        linkUrl: `/admin/submissions/${id}`,
      })),
      {
        userId: submission.collegeUserId,
        type: 'COMPLETED',
        title: `【院领导全部已阅】${submission.title}`,
        content: `所呈送的院领导已全部完成阅览。`,
        linkUrl: `/college/submissions/${id}`,
      },
    ];
    await createAndPushNotifications(notifyTargets);
  }

  if (txResult.newlyMarkedRead || txResult.newlyCompleted) {
    emitSubmissionUpdated(id, 'SENIOR_READ');
  }

  return NextResponse.json({
    ok: true,
    assigned: true,
    newlyMarkedRead: txResult.newlyMarkedRead,
    submissionStatus: txResult.nextSubmissionStatus,
    assignment: {
      ...txResult.assignment,
      readAt: txResult.assignment.readAt
        ? txResult.assignment.readAt.toISOString()
        : null,
      decidedAt: txResult.assignment.decidedAt
        ? txResult.assignment.decidedAt.toISOString()
        : null,
    },
  });
}
