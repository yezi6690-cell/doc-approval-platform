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
  const decision =
    typeof body?.decision === 'string' ? body.decision.trim().toUpperCase() : '';
  const comment = typeof body?.comment === 'string' ? body.comment.trim() : '';

  if (decision !== 'APPROVED' && decision !== 'REJECTED') {
    return NextResponse.json(
      { error: '签批结论仅支持 APPROVED 或 REJECTED' },
      { status: 400 }
    );
  }

  if (decision === 'REJECTED' && !comment) {
    return NextResponse.json(
      { error: '退回处理时必须填写具体退回意见' },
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
      collegeUser: { select: { displayName: true } },
    },
  });

  if (!submission || submission.status === 'WITHDRAWN') {
    return NextResponse.json(
      { error: '材料包不存在或已撤回' },
      { status: 404 }
    );
  }

  if (submission.status !== 'SENT_FOR_SIGN') {
    return NextResponse.json(
      { error: '当前材料包不处于“呈请签批中”状态，无法签批' },
      { status: 400 }
    );
  }

  const activeAssignment = await prisma.leaderAssignment.findFirst({
    where: {
      submissionId: id,
      seniorUserId: auth.user.id,
      isActive: true,
      mode: 'SIGN',
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!activeAssignment) {
    return NextResponse.json(
      { error: '未找到分配给您的有效签批任务' },
      { status: 404 }
    );
  }

  if (activeAssignment.decision !== 'PENDING') {
    return NextResponse.json(
      { error: '您已完成本轮签批表态，不可重复操作' },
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
        decision,
        comment: comment || (decision === 'APPROVED' ? '同意' : null),
        decidedAt: now,
      },
    });

    await tx.approvalLog.create({
      data: {
        submissionId: id,
        operatorId: auth.user.id,
        action:
          decision === 'APPROVED'
            ? 'SENIOR_SIGN_APPROVE'
            : 'SENIOR_SIGN_RETURN',
        comment:
          decision === 'APPROVED'
            ? `${auth.user.displayName} 同意签批${comment ? `：${comment}` : ''}`
            : `${auth.user.displayName} 退回处理：${comment}`,
        version: submission.currentVersion,
      },
    });

    let nextStatus = submission.status;

    if (decision === 'REJECTED') {
      // 任一领导退回 -> 先退回至唯一行政老师统筹处理（保持锁定）
      await tx.leaderAssignment.updateMany({
        where: {
          submissionId: id,
          isActive: true,
          mode: 'SIGN',
          decision: 'PENDING',
          NOT: { id: activeAssignment.id },
        },
        data: { decision: 'SKIPPED' },
      });

      await tx.submission.update({
        where: { id },
        data: { status: 'RETURNED_BY_SENIOR' },
      });
      nextStatus = 'RETURNED_BY_SENIOR';
    } else if (activeAssignment.signType === 'SINGLE') {
      // 单人签批（或签）：任一同意即终审完结
      await tx.leaderAssignment.updateMany({
        where: {
          submissionId: id,
          isActive: true,
          mode: 'SIGN',
          decision: 'PENDING',
          NOT: { id: activeAssignment.id },
        },
        data: { decision: 'SKIPPED' },
      });

      await tx.submission.update({
        where: { id },
        data: { status: 'COMPLETED' },
      });
      nextStatus = 'COMPLETED';
    } else {
      // COUNTERSIGN 多人会签：全部必签领导同意方算完结
      const pendingRemaining = await tx.leaderAssignment.count({
        where: {
          submissionId: id,
          isActive: true,
          mode: 'SIGN',
          decision: 'PENDING',
        },
      });
      if (pendingRemaining === 0) {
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

  const notifications: {
    userId: string;
    type: string;
    title: string;
    content: string;
    linkUrl: string;
  }[] = [];

  if (decision === 'REJECTED') {
    for (const a of admins) {
      notifications.push({
        userId: a.id,
        type: 'SENIOR_RETURNED',
        title: `【领导退回待处理】${auth.user.displayName} 退回：${submission.title}`,
        content: `退回原因：${comment}。请行政老师统筹处理（可直接调整重推，或转发驳回至学院修改）。`,
        linkUrl: `/admin/submissions/${id}`,
      });
    }
  } else if (txResult.nextStatus === 'COMPLETED') {
    for (const a of admins) {
      notifications.push({
        userId: a.id,
        type: 'COMPLETED',
        title: `【签批流转完结】${submission.title}`,
        content: `院领导已全部同意签批，材料流转完结并可导出《审批/呈阅流转单》PDF。`,
        linkUrl: `/admin/submissions/${id}`,
      });
    }
    notifications.push({
      userId: submission.collegeUserId,
      type: 'COMPLETED',
      title: `【院领导签批通过】${submission.title}`,
      content: `材料包已获院领导签批同意并流转完结，可前往详情页导出《审批/呈阅流转单》PDF 存档。`,
      linkUrl: `/college/submissions/${id}`,
    });
  } else {
    for (const a of admins) {
      notifications.push({
        userId: a.id,
        type: 'INFO',
        title: `【会签进展】${auth.user.displayName} 已签批同意：${submission.title}`,
        content: `当前处于多人会签中，等待其余领导表态。`,
        linkUrl: `/admin/submissions/${id}`,
      });
    }
  }

  if (notifications.length > 0) {
    await createAndPushNotifications(notifications);
  }

  emitSubmissionUpdated(id, 'SENIOR_SIGN');
  return NextResponse.json({
    ok: true,
    submissionStatus: txResult.nextStatus,
    assignment: txResult.updatedAssignment,
  });
}
