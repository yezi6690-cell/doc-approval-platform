import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { emitSubmissionUpdated } from '@/lib/submission-events';

export async function POST(
  _request: NextRequest,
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
    return NextResponse.json({ error: '无权撤回其他学院的材料包' }, { status: 403 });
  }
  if (existing.isLocked) {
    return NextResponse.json(
      { error: '材料包已通过行政审批并锁定，禁止撤回' },
      { status: 403 }
    );
  }
  if (existing.status === 'WITHDRAWN') {
    return NextResponse.json({ error: '该材料包已经处于撤回状态' }, { status: 400 });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const sub = await tx.submission.update({
      where: { id },
      data: {
        status: 'WITHDRAWN',
      },
    });

    await tx.approvalLog.create({
      data: {
        submissionId: id,
        operatorId: auth.user.id,
        action: 'WITHDRAW',
        comment: '学院主动一键撤回材料包并从共享资料库下架',
        version: existing.currentVersion,
      },
    });

    return sub;
  });

  emitSubmissionUpdated(id, 'WITHDRAW');
  return NextResponse.json({ submission: updated });
}
