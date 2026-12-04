import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { emitSubmissionUpdated } from '@/lib/submission-events';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string; logicalFileKey: string }> }
) {
  const auth = await requireApiUser(['COLLEGE']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id, logicalFileKey } = await context.params;
  const existing = await prisma.submission.findUnique({ where: { id } });

  if (!existing) {
    return NextResponse.json({ error: '材料包不存在' }, { status: 404 });
  }
  if (existing.collegeUserId !== auth.user.id) {
    return NextResponse.json({ error: '无权修改其他学院的材料包' }, { status: 403 });
  }
  if (existing.isLocked) {
    return NextResponse.json(
      { error: '材料包已通过行政审批并锁定，禁止移除文件' },
      { status: 403 }
    );
  }
  if (existing.status === 'WITHDRAWN') {
    return NextResponse.json(
      { error: '材料包已撤回下架，无法移除文件' },
      { status: 400 }
    );
  }

  const activeFiles = await prisma.submissionFile.findMany({
    where: { submissionId: id, isLatest: true },
  });

  const targetFile = activeFiles.find((f) => f.logicalFileKey === logicalFileKey);
  if (!targetFile) {
    return NextResponse.json({ error: '未找到要移除的当前文件' }, { status: 404 });
  }

  if (activeFiles.length <= 1) {
    return NextResponse.json(
      { error: '材料包内至少需保留 1 份有效文件；如需作废请使用“一键撤回”' },
      { status: 400 }
    );
  }

  const nextVersion = existing.currentVersion + 1;

  await prisma.$transaction(async (tx) => {
    await tx.submissionFile.updateMany({
      where: {
        submissionId: id,
        logicalFileKey,
        isLatest: true,
      },
      data: { isLatest: false },
    });

    await tx.submission.update({
      where: { id },
      data: {
        currentVersion: nextVersion,
      },
    });

    await tx.approvalLog.create({
      data: {
        submissionId: id,
        operatorId: auth.user.id,
        action: 'REMOVE_FILE',
        comment: `移除包内文件 "${targetFile.originalName}"（v${nextVersion}）`,
        version: nextVersion,
      },
    });
  });

  emitSubmissionUpdated(id, 'REMOVE_FILE');
  return NextResponse.json({ ok: true, currentVersion: nextVersion });
}
