import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap, getDescendantCategoryIds } from '@/lib/categories';

export async function GET(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const collegeUserId = request.nextUrl.searchParams.get('collegeUserId')?.trim();
  const categoryId = request.nextUrl.searchParams.get('categoryId')?.trim();
  const taskId = request.nextUrl.searchParams.get('taskId')?.trim();
  const status = request.nextUrl.searchParams.get('status')?.trim();
  const q = request.nextUrl.searchParams.get('q')?.trim();

  // 严禁在全员共享资料库中查询到 WITHDRAWN 状态的材料包
  const where: Record<string, unknown> = {
    status: { not: 'WITHDRAWN' },
  };

  if (collegeUserId) {
    where.collegeUserId = collegeUserId;
  }

  if (taskId) {
    where.taskId = taskId;
  }

  if (categoryId) {
    const ids = await getDescendantCategoryIds(categoryId);
    where.categoryId = { in: ids };
  }

  if (status && status !== 'ALL' && status !== 'WITHDRAWN') {
    where.status = status;
  }

  if (q) {
    where.OR = [
      { title: { contains: q } },
      { handlerName: { contains: q } },
      { description: { contains: q } },
      {
        files: {
          some: {
            isLatest: true,
            originalName: { contains: q },
          },
        },
      },
    ];
  }

  const [submissions, pathMap] = await Promise.all([
    prisma.submission.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        description: true,
        handlerName: true,
        status: true,
        isLocked: true,
        currentVersion: true,
        createdAt: true,
        updatedAt: true,
        categoryId: true,
        collegeUser: {
          select: {
            id: true,
            displayName: true,
          },
        },
        category: {
          select: {
            id: true,
            name: true,
          },
        },
        task: {
          select: {
            id: true,
            title: true,
          },
        },
        // 仅返回最新生效文件清单，严禁返回历史旧版本及审批驳回日志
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
            createdAt: true,
          },
        },
      },
    }),
    getCategoryPathMap(),
  ]);

  return NextResponse.json({
    items: submissions.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      handlerName: s.handlerName,
      status: s.status,
      isLocked: s.isLocked,
      currentVersion: s.currentVersion,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
      college: s.collegeUser,
      category: {
        id: s.category.id,
        name: s.category.name,
        pathName: pathMap.get(s.categoryId) || s.category.name,
      },
      task: s.task,
      latestFiles: s.files.map((f) => ({
        ...f,
        createdAt: f.createdAt.toISOString(),
      })),
    })),
  });
}
