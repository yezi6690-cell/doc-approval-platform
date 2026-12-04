import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap } from '@/lib/categories';

export async function GET() {
  const auth = await requireApiUser(['COLLEGE']);
  if (auth.errorResponse) return auth.errorResponse;

  const [tasks, mySubmissions, pathMap] = await Promise.all([
    prisma.collectionTask.findMany({
      orderBy: [{ status: 'desc' }, { createdAt: 'desc' }],
      include: {
        category: { select: { id: true, name: true } },
      },
    }),
    prisma.submission.findMany({
      where: {
        collegeUserId: auth.user.id,
        taskId: { not: null },
        status: { not: 'WITHDRAWN' },
      },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        taskId: true,
        title: true,
        handlerName: true,
        status: true,
        isLocked: true,
        currentVersion: true,
        updatedAt: true,
      },
    }),
    getCategoryPathMap(),
  ]);

  const myByTaskId = new Map<string, (typeof mySubmissions)[number]>();
  for (const sub of mySubmissions) {
    if (sub.taskId && !myByTaskId.has(sub.taskId)) {
      myByTaskId.set(sub.taskId, sub);
    }
  }

  let pendingCount = 0;
  const items = tasks.map((t) => {
    const mySub = myByTaskId.get(t.id) ?? null;
    if (t.status === 'OPEN' && !mySub) {
      pendingCount += 1;
    }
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
      mySubmission: mySub
        ? {
            ...mySub,
            updatedAt: mySub.updatedAt.toISOString(),
          }
        : null,
    };
  });

  return NextResponse.json({
    tasks: items,
    pendingCount,
  });
}
