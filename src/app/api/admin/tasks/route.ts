import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap } from '@/lib/categories';
import { createAndPushNotifications } from '@/lib/notifications';

export async function GET() {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const [tasks, activeColleges, pathMap, activeSubmissions] = await Promise.all([
    prisma.collectionTask.findMany({
      orderBy: [{ status: 'desc' }, { createdAt: 'desc' }],
      include: {
        category: { select: { id: true, name: true } },
      },
    }),
    prisma.user.findMany({
      where: { role: 'COLLEGE', isActive: true },
      select: { id: true },
    }),
    getCategoryPathMap(),
    prisma.submission.findMany({
      where: {
        taskId: { not: null },
        status: { not: 'WITHDRAWN' },
      },
      select: {
        taskId: true,
        collegeUserId: true,
      },
    }),
  ]);

  const activeCollegeIds = new Set(activeColleges.map((c) => c.id));
  const submittedByTask = new Map<string, Set<string>>();

  for (const sub of activeSubmissions) {
    if (!sub.taskId || !activeCollegeIds.has(sub.collegeUserId)) continue;
    const set = submittedByTask.get(sub.taskId) ?? new Set<string>();
    set.add(sub.collegeUserId);
    submittedByTask.set(sub.taskId, set);
  }

  return NextResponse.json({
    tasks: tasks.map((t) => {
      const submittedCount = submittedByTask.get(t.id)?.size ?? 0;
      const totalColleges = activeColleges.length;
      return {
        id: t.id,
        title: t.title,
        description: t.description,
        categoryId: t.categoryId,
        categoryPath: t.categoryId
          ? pathMap.get(t.categoryId) || t.category?.name || '未指定目录'
          : '未指定目录',
        deadline: t.deadline ? t.deadline.toISOString() : null,
        status: t.status,
        createdAt: t.createdAt.toISOString(),
        totalColleges,
        submittedCount,
        unsubmittedCount: Math.max(0, totalColleges - submittedCount),
      };
    }),
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json().catch(() => null);
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const description =
      typeof body?.description === 'string' && body.description.trim()
        ? body.description.trim()
        : null;
    const categoryId =
      typeof body?.categoryId === 'string' ? body.categoryId.trim() : '';
    const deadlineRaw = body?.deadline;

    if (!title) {
      return NextResponse.json({ error: '任务标题不能为空' }, { status: 400 });
    }
    if (!categoryId) {
      return NextResponse.json(
        { error: '请选择任务自动归档的目标分类目录' },
        { status: 400 }
      );
    }

    const category = await prisma.category.findUnique({
      where: { id: categoryId },
      select: { id: true, name: true },
    });
    if (!category) {
      return NextResponse.json({ error: '目标分类目录不存在' }, { status: 404 });
    }

    let deadline: Date | null = null;
    if (typeof deadlineRaw === 'string' && deadlineRaw.trim()) {
      const parsed = new Date(deadlineRaw);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json({ error: '截止时间格式无效' }, { status: 400 });
      }
      deadline = parsed;
    }

    const task = await prisma.collectionTask.create({
      data: {
        title,
        description,
        categoryId,
        deadline,
        status: 'OPEN',
      },
    });

    const activeColleges = await prisma.user.findMany({
      where: { role: 'COLLEGE', isActive: true },
      select: { id: true },
    });

    const deadlineTip = deadline
      ? `截止时间：${deadline.toLocaleString('zh-CN')}。`
      : '';
    await createAndPushNotifications(
      activeColleges.map((c) => ({
        userId: c.id,
        type: 'TASK_PUBLISHED',
        title: `新专项收集任务：${task.title}`,
        content: `${deadlineTip}请点击前往查看要求并打包上报材料。`,
        linkUrl: `/college/upload?taskId=${task.id}`,
      }))
    );

    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    console.error('Create task error:', err);
    return NextResponse.json({ error: '创建专项任务失败' }, { status: 500 });
  }
}
