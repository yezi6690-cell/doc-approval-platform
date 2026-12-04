import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { createAndPushNotifications } from '@/lib/notifications';
import { emitSubmissionUpdated } from '@/lib/submission-events';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['SENIOR']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const comment = typeof body?.comment === 'string' ? body.comment.trim() : '';

  if (!comment) {
    return NextResponse.json(
      { error: '请填写批示或留言内容' },
      { status: 400 }
    );
  }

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
      mode: 'VIEW',
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!activeAssignment) {
    return NextResponse.json(
      { error: '当前材料包暂无分配给您的有效呈送阅览任务' },
      { status: 400 }
    );
  }

  const now = new Date();
  const txResult = await prisma.$transaction(async (tx) => {
    const updatedAssignment = await tx.leaderAssignment.update({
      where: { id: activeAssignment.id },
      data: {
        isRead: true,
        readAt: activeAssignment.readAt ?? now,
        comment,
        decidedAt: now,
      },
    });

    await tx.approvalLog.create({
      data: {
        submissionId: id,
        operatorId: auth.user.id,
        action: 'SENIOR_VIEW_COMMENT',
        comment: `${auth.user.displayName} 批示：${comment}`,
        version: submission.currentVersion,
      },
    });

    let nextStatus = submission.status;
    if (submission.status === 'SENT_FOR_VIEW') {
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
        nextStatus = 'COMPLETED';
      }
    }

    return { updatedAssignment, nextStatus };
  });

  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', isActive: true },
    select: { id: true },
  });

  await createAndPushNotifications([
    ...admins.map((a) => ({
      userId: a.id,
      type: 'SENIOR_COMMENT',
      title: `【领导阅览批示】${auth.user.displayName} 对「${submission.title}」留有批示`,
      content: `批示内容：${comment}`,
      linkUrl: `/admin/submissions/${id}`,
    })),
    {
      userId: submission.collegeUserId,
      type: 'SENIOR_COMMENT',
      title: `【领导阅览批示】${auth.user.displayName} 审阅了「${submission.title}」`,
      content: `领导批示：${comment}`,
      linkUrl: `/college/submissions/${id}`,
    },
  ]);

  emitSubmissionUpdated(id, 'SENIOR_COMMENT');
  return NextResponse.json({
    ok: true,
    submissionStatus: txResult.nextStatus,
    assignment: txResult.updatedAssignment,
  });
}
