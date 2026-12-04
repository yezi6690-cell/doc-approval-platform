import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { createAndPushNotifications } from '@/lib/notifications';
import { emitSubmissionUpdated } from '@/lib/submission-events';

type ReviewAction =
  | 'REJECT'
  | 'UNLOCK_TO_COLLEGE'
  | 'APPROVE_ARCHIVE'
  | 'PUSH_VIEW'
  | 'PUSH_SIGN';

function normalizeAction(body: Record<string, unknown> | null): ReviewAction | null {
  const actionRaw =
    typeof body?.action === 'string' ? body.action.trim().toUpperCase() : '';
  if (
    actionRaw === 'REJECT' ||
    actionRaw === 'UNLOCK_TO_COLLEGE' ||
    actionRaw === 'APPROVE_ARCHIVE' ||
    actionRaw === 'PUSH_VIEW' ||
    actionRaw === 'PUSH_SIGN'
  ) {
    return actionRaw;
  }

  // 兼容第一、二阶段 decision 参数
  const decisionRaw =
    typeof body?.decision === 'string' ? body.decision.trim().toUpperCase() : '';
  if (decisionRaw === 'APPROVE') return 'APPROVE_ARCHIVE';
  if (decisionRaw === 'REJECT') return 'REJECT';

  return null;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const existing = await prisma.submission.findUnique({
    where: { id },
    include: {
      collegeUser: { select: { id: true, displayName: true } },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: '材料包不存在' }, { status: 404 });
  }
  if (existing.status === 'WITHDRAWN') {
    return NextResponse.json(
      { error: '该材料包已被学院撤回下架，无法执行审批操作' },
      { status: 400 }
    );
  }

  try {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const action = normalizeAction(body);
    const comment = typeof body?.comment === 'string' ? body.comment.trim() : '';

    if (!action) {
      return NextResponse.json(
        { error: '无效的审批动作参数' },
        { status: 400 }
      );
    }

    if (
      (action === 'REJECT' || action === 'UNLOCK_TO_COLLEGE') &&
      !comment
    ) {
      return NextResponse.json(
        { error: '驳回或退回解锁时必须填写具体修改说明' },
        { status: 400 }
      );
    }

    const seniorUserIds = Array.isArray(body?.seniorUserIds)
      ? Array.from(
          new Set<string>(
            body.seniorUserIds.filter(
              (v): v is string => typeof v === 'string' && v.trim().length > 0
            )
          )
        )
      : [];

    let targetSeniors: { id: string; displayName: string }[] = [];
    if (action === 'PUSH_VIEW' || action === 'PUSH_SIGN') {
      if (seniorUserIds.length === 0) {
        return NextResponse.json(
          { error: '请至少勾选 1 位院领导 / 高级用户' },
          { status: 400 }
        );
      }

      targetSeniors = await prisma.user.findMany({
        where: {
          id: { in: seniorUserIds },
          role: 'SENIOR',
          isActive: true,
        },
        select: { id: true, displayName: true },
        orderBy: { createdAt: 'asc' },
      });

      if (targetSeniors.length !== seniorUserIds.length) {
        return NextResponse.json(
          { error: '包含无效或已停用的高级用户账号' },
          { status: 400 }
        );
      }
    }

    const signTypeRaw =
      typeof body?.signType === 'string' ? body.signType.trim().toUpperCase() : '';
    const effectiveSignType: 'SINGLE' | 'COUNTERSIGN' =
      targetSeniors.length <= 1
        ? 'SINGLE'
        : signTypeRaw === 'SINGLE'
          ? 'SINGLE'
          : 'COUNTERSIGN';

    const updated = await prisma.$transaction(async (tx) => {
      if (action === 'REJECT' || action === 'UNLOCK_TO_COLLEGE') {
        await tx.leaderAssignment.updateMany({
          where: { submissionId: id, isActive: true },
          data: { isActive: false },
        });

        const sub = await tx.submission.update({
          where: { id },
          data: {
            status: 'REJECTED',
            isLocked: false,
          },
        });

        await tx.approvalLog.create({
          data: {
            submissionId: id,
            operatorId: auth.user.id,
            action:
              action === 'UNLOCK_TO_COLLEGE' ? 'ADMIN_UNLOCK' : 'ADMIN_REJECT',
            comment,
            version: existing.currentVersion,
          },
        });

        return sub;
      }

      if (action === 'APPROVE_ARCHIVE') {
        await tx.leaderAssignment.updateMany({
          where: { submissionId: id, isActive: true },
          data: { isActive: false },
        });

        const sub = await tx.submission.update({
          where: { id },
          data: {
            status: 'ADMIN_APPROVED',
            isLocked: true,
          },
        });

        await tx.approvalLog.create({
          data: {
            submissionId: id,
            operatorId: auth.user.id,
            action: 'ADMIN_APPROVE',
            comment: comment || '行政初审通过并直接归档（已锁定）',
            version: existing.currentVersion,
          },
        });

        return sub;
      }

      // PUSH_VIEW or PUSH_SIGN
      const maxRoundAgg = await tx.leaderAssignment.aggregate({
        where: { submissionId: id },
        _max: { round: true },
      });
      const nextRound = (maxRoundAgg._max.round ?? 0) + 1;

      await tx.leaderAssignment.updateMany({
        where: { submissionId: id, isActive: true },
        data: { isActive: false },
      });

      const nextStatus =
        action === 'PUSH_VIEW' ? 'SENT_FOR_VIEW' : 'SENT_FOR_SIGN';

      const sub = await tx.submission.update({
        where: { id },
        data: {
          status: nextStatus,
          isLocked: true,
        },
      });

      for (const senior of targetSeniors) {
        await tx.leaderAssignment.create({
          data: {
            submissionId: id,
            seniorUserId: senior.id,
            round: nextRound,
            isActive: true,
            mode: action === 'PUSH_VIEW' ? 'VIEW' : 'SIGN',
            signType: action === 'PUSH_SIGN' ? effectiveSignType : null,
            isRead: false,
            decision: 'PENDING',
          },
        });
      }

      const leaderNames = targetSeniors.map((s) => s.displayName).join('、');
      const modeDesc =
        action === 'PUSH_VIEW'
          ? `呈送院领导阅览（${leaderNames}）`
          : `呈请院领导${
              effectiveSignType === 'COUNTERSIGN' ? '多人会签' : '单人签批'
            }（${leaderNames}）`;

      await tx.approvalLog.create({
        data: {
          submissionId: id,
          operatorId: auth.user.id,
          action:
            action === 'PUSH_VIEW' ? 'ADMIN_PUSH_VIEW' : 'ADMIN_PUSH_SIGN',
          comment: comment ? `${comment}（${modeDesc}）` : modeDesc,
          version: existing.currentVersion,
        },
      });

      return sub;
    });

    // 发送站内通知
    const notificationsToSend: {
      userId: string;
      type: string;
      title: string;
      content: string;
      linkUrl: string;
    }[] = [];

    if (action === 'REJECT' || action === 'UNLOCK_TO_COLLEGE') {
      notificationsToSend.push({
        userId: existing.collegeUserId,
        type: 'REJECTED',
        title: `【退回修改】${existing.title}`,
        content: `行政老师退回意见：${comment}。请进入材料包详情局部替换或补充后重新提交审批。`,
        linkUrl: `/college/submissions/${id}`,
      });
    } else if (action === 'APPROVE_ARCHIVE') {
      notificationsToSend.push({
        userId: existing.collegeUserId,
        type: 'APPROVED',
        title: `【审批通过】${existing.title}`,
        content: `行政老师已完成审批并锁定归档${comment ? `（备注：${comment}）` : ''}。`,
        linkUrl: `/college/submissions/${id}`,
      });
    } else if (action === 'PUSH_VIEW') {
      for (const senior of targetSeniors) {
        notificationsToSend.push({
          userId: senior.id,
          type: 'SENIOR_VIEW',
          title: `【呈送待阅】${existing.collegeUser.displayName}：${existing.title}`,
          content: `${comment ? `行政初审小结：${comment}。` : ''}点开在线阅览即自动记录已阅。`,
          linkUrl: `/senior/submissions/${id}`,
        });
      }
      notificationsToSend.push({
        userId: existing.collegeUserId,
        type: 'APPROVED',
        title: `【已呈送领导阅览】${existing.title}`,
        content: `行政审批已通过并锁定，已呈送院领导（${targetSeniors
          .map((s) => s.displayName)
          .join('、')}）阅览。`,
        linkUrl: `/college/submissions/${id}`,
      });
    } else if (action === 'PUSH_SIGN') {
      const signLabel =
        effectiveSignType === 'COUNTERSIGN' ? '多人会签' : '单人签批';
      for (const senior of targetSeniors) {
        notificationsToSend.push({
          userId: senior.id,
          type: 'SENIOR_SIGN',
          title: `【待您签批·${signLabel}】${existing.collegeUser.displayName}：${existing.title}`,
          content: `${comment ? `行政初审小结：${comment}。` : ''}请进入阅批台审阅并执行同意或退回操作。`,
          linkUrl: `/senior/submissions/${id}`,
        });
      }
      notificationsToSend.push({
        userId: existing.collegeUserId,
        type: 'APPROVED',
        title: `【已呈请领导签批】${existing.title}`,
        content: `行政审批已通过并锁定，已呈请院领导（${targetSeniors
          .map((s) => s.displayName)
          .join('、')}）执行${signLabel}。`,
        linkUrl: `/college/submissions/${id}`,
      });
    }

    if (notificationsToSend.length > 0) {
      await createAndPushNotifications(notificationsToSend);
    }

    emitSubmissionUpdated(id, action);
    return NextResponse.json({ submission: updated });
  } catch (err) {
    console.error('Admin review error:', err);
    return NextResponse.json({ error: '审批操作失败' }, { status: 500 });
  }
}
