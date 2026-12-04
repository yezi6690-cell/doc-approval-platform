import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { createAndPushNotifications } from '@/lib/notifications';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const task = await prisma.collectionTask.findUnique({ where: { id } });
  if (!task) {
    return NextResponse.json({ error: '专项收集任务不存在' }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const requestedIds = Array.isArray(body?.collegeUserIds)
    ? body.collegeUserIds.filter((v: unknown): v is string => typeof v === 'string')
    : null;

  const [activeColleges, submitted] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'COLLEGE', isActive: true },
      select: { id: true, displayName: true },
    }),
    prisma.submission.findMany({
      where: { taskId: id, status: { not: 'WITHDRAWN' } },
      select: { collegeUserId: true },
    }),
  ]);

  const submittedIds = new Set(submitted.map((s) => s.collegeUserId));
  let targets = activeColleges.filter((c) => !submittedIds.has(c.id));

  if (requestedIds && requestedIds.length > 0) {
    const requestedSet = new Set(requestedIds);
    targets = targets.filter((c) => requestedSet.has(c.id));
  }

  if (targets.length === 0) {
    return NextResponse.json(
      { error: '没有需要催交的未提交学院' },
      { status: 400 }
    );
  }

  const deadlineText = task.deadline
    ? `截止时间：${task.deadline.toLocaleString('zh-CN')}，`
    : '';

  await createAndPushNotifications(
    targets.map((c) => ({
      userId: c.id,
      type: 'TASK_REMINDER',
      title: `【催交提醒】请尽快提交：${task.title}`,
      content: `${deadlineText}行政老师提醒贵学院尽快整理并上传该专项材料包。`,
      linkUrl: `/college/upload?taskId=${task.id}`,
    }))
  );

  return NextResponse.json({
    remindedCount: targets.length,
    remindedColleges: targets,
  });
}
