import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { createAndPushNotifications } from '@/lib/notifications';
import { emitSubmissionUpdated } from '@/lib/submission-events';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['COLLEGE']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const existing = await prisma.submission.findUnique({ where: { id } });

  if (!existing) {
    return NextResponse.json({ error: '材料包不存在' }, { status: 404 });
  }
  if (existing.collegeUserId !== auth.user.id) {
    return NextResponse.json(
      { error: '无权操作其他学院的材料包' },
      { status: 403 }
    );
  }
  if (existing.isLocked) {
    return NextResponse.json(
      { error: '材料包已处于锁定状态，无需重提' },
      { status: 403 }
    );
  }
  if (existing.status !== 'REJECTED') {
    return NextResponse.json(
      { error: '仅处于“已驳回待修改”状态的材料包可执行重提审批' },
      { status: 400 }
    );
  }

  const body = await request.json().catch(() => null);
  const comment =
    typeof body?.comment === 'string' && body.comment.trim()
      ? body.comment.trim()
      : '';

  const updated = await prisma.$transaction(async (tx) => {
    const sub = await tx.submission.update({
      where: { id },
      data: { status: 'PENDING_ADMIN' },
    });

    await tx.approvalLog.create({
      data: {
        submissionId: id,
        operatorId: auth.user.id,
        action: 'RESUBMIT',
        comment: comment || `经办人 ${existing.handlerName} 修改完毕，重新提交行政审批`,
        version: existing.currentVersion,
      },
    });

    return sub;
  });

  const adminUsers = await prisma.user.findMany({
    where: { role: 'ADMIN', isActive: true },
    select: { id: true },
  });

  if (adminUsers.length > 0) {
    await createAndPushNotifications(
      adminUsers.map((admin) => ({
        userId: admin.id,
        type: 'RESUBMIT',
        title: `【重提待审】${auth.user.displayName} 已修改重提：${existing.title}`,
        content:
          comment ||
          `学院已完成修改并重新提交（当前 v${existing.currentVersion}），请点击进入同屏初审台核验。`,
        linkUrl: `/admin/submissions/${id}`,
      }))
    );
  }

  emitSubmissionUpdated(id, 'RESUBMIT');
  return NextResponse.json({ submission: updated });
}
