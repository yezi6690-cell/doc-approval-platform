import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap } from '@/lib/categories';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const [task, activeColleges, submissions, pathMap] = await Promise.all([
    prisma.collectionTask.findUnique({
      where: { id },
      include: { category: { select: { id: true, name: true } } },
    }),
    prisma.user.findMany({
      where: { role: 'COLLEGE', isActive: true },
      select: { id: true, username: true, displayName: true },
      orderBy: { displayName: 'asc' },
    }),
    prisma.submission.findMany({
      where: { taskId: id, status: { not: 'WITHDRAWN' } },
      orderBy: { updatedAt: 'desc' },
      include: {
        collegeUser: {
          select: { id: true, username: true, displayName: true, isActive: true },
        },
        category: { select: { id: true, name: true } },
        files: {
          where: { isLatest: true },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            logicalFileKey: true,
            version: true,
            originalName: true,
            ext: true,
            mimeType: true,
            sizeBytes: true,
            uploadedByHandler: true,
            createdAt: true,
          },
        },
      },
    }),
    getCategoryPathMap(),
  ]);

  if (!task) {
    return NextResponse.json({ error: '专项收集任务不存在' }, { status: 404 });
  }

  const submissionByCollegeId = new Map(
    submissions.map((s) => [s.collegeUserId, s])
  );

  const submittedColleges = [];
  const unsubmittedColleges = [];

  for (const college of activeColleges) {
    const sub = submissionByCollegeId.get(college.id);
    if (sub) {
      submittedColleges.push({
        college,
        submission: {
          id: sub.id,
          title: sub.title,
          description: sub.description,
          handlerName: sub.handlerName,
          status: sub.status,
          isLocked: sub.isLocked,
          currentVersion: sub.currentVersion,
          createdAt: sub.createdAt.toISOString(),
          updatedAt: sub.updatedAt.toISOString(),
          categoryPath: pathMap.get(sub.categoryId) || sub.category.name,
          latestFiles: sub.files.map((f) => ({
            ...f,
            isLatest: true,
            createdAt: f.createdAt.toISOString(),
          })),
        },
      });
    } else {
      unsubmittedColleges.push(college);
    }
  }

  const totalColleges = activeColleges.length;
  const submittedCount = submittedColleges.length;
  const unsubmittedCount = unsubmittedColleges.length;
  const ratePercent =
    totalColleges > 0 ? Math.round((submittedCount / totalColleges) * 100) : 0;

  return NextResponse.json({
    task: {
      id: task.id,
      title: task.title,
      description: task.description,
      categoryId: task.categoryId,
      categoryPath: task.categoryId
        ? pathMap.get(task.categoryId) || task.category?.name || '未指定目录'
        : '未指定目录',
      deadline: task.deadline ? task.deadline.toISOString() : null,
      status: task.status,
      createdAt: task.createdAt.toISOString(),
    },
    stats: {
      totalColleges,
      submittedCount,
      unsubmittedCount,
      ratePercent,
    },
    submittedColleges,
    unsubmittedColleges,
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const existing = await prisma.collectionTask.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: '专项收集任务不存在' }, { status: 404 });
  }

  try {
    const body = await request.json().catch(() => null);
    const updateData: {
      title?: string;
      description?: string | null;
      categoryId?: string | null;
      deadline?: Date | null;
      status?: string;
    } = {};

    if (body?.title !== undefined) {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) {
        return NextResponse.json({ error: '任务标题不能为空' }, { status: 400 });
      }
      updateData.title = title;
    }

    if (body?.description !== undefined) {
      updateData.description =
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : null;
    }

    if (body?.categoryId !== undefined) {
      const categoryId =
        typeof body.categoryId === 'string' && body.categoryId.trim()
          ? body.categoryId.trim()
          : null;
      if (categoryId) {
        const cat = await prisma.category.findUnique({
          where: { id: categoryId },
          select: { id: true },
        });
        if (!cat) {
          return NextResponse.json(
            { error: '指定的归档目录不存在' },
            { status: 404 }
          );
        }
      }
      updateData.categoryId = categoryId;
    }

    if (body?.deadline !== undefined) {
      if (body.deadline === null || body.deadline === '') {
        updateData.deadline = null;
      } else if (typeof body.deadline === 'string') {
        const parsed = new Date(body.deadline);
        if (Number.isNaN(parsed.getTime())) {
          return NextResponse.json(
            { error: '截止时间格式无效' },
            { status: 400 }
          );
        }
        updateData.deadline = parsed;
      }
    }

    if (body?.status !== undefined) {
      const status =
        typeof body.status === 'string' ? body.status.trim().toUpperCase() : '';
      if (status !== 'OPEN' && status !== 'CLOSED') {
        return NextResponse.json(
          { error: '任务状态仅支持 OPEN 或 CLOSED' },
          { status: 400 }
        );
      }
      updateData.status = status;
    }

    const updated = await prisma.collectionTask.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({ task: updated });
  } catch (err) {
    console.error('Update task error:', err);
    return NextResponse.json({ error: '更新任务失败' }, { status: 500 });
  }
}
