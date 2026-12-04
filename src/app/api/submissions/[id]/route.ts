import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap } from '@/lib/categories';
import { emitSubmissionUpdated } from '@/lib/submission-events';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const submission = await prisma.submission.findUnique({
    where: { id },
    include: {
      collegeUser: { select: { id: true, username: true, displayName: true } },
      category: { select: { id: true, name: true } },
      task: { select: { id: true, title: true } },
      files: { orderBy: [{ version: 'desc' }, { createdAt: 'asc' }] },
      approvalLogs: {
        orderBy: { createdAt: 'desc' },
        include: {
          operator: { select: { id: true, displayName: true, role: true } },
        },
      },
      leaderAssignments: {
        where: { isActive: true },
        orderBy: { createdAt: 'asc' },
        include: {
          seniorUser: { select: { id: true, displayName: true } },
        },
      },
    },
  });

  if (!submission) {
    return NextResponse.json({ error: '材料包不存在' }, { status: 404 });
  }

  const isOwnerCollege =
    auth.user.role === 'COLLEGE' && submission.collegeUserId === auth.user.id;

  // 已撤回材料包仅允许上传本院查看，其他账号一律视为不可见
  if (submission.status === 'WITHDRAWN' && !isOwnerCollege) {
    return NextResponse.json(
      { error: '该材料包已撤回下架，无法访问' },
      { status: 404 }
    );
  }

  const pathMap = await getCategoryPathMap();

  return NextResponse.json({
    submission: {
      ...submission,
      categoryPath: pathMap.get(submission.categoryId) || submission.category.name,
    },
  });
}

export async function PATCH(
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
    return NextResponse.json({ error: '无权修改其他学院的材料包' }, { status: 403 });
  }
  if (existing.isLocked) {
    return NextResponse.json(
      { error: '材料包已通过行政审批并锁定，禁止修改' },
      { status: 403 }
    );
  }
  if (existing.status === 'WITHDRAWN') {
    return NextResponse.json(
      { error: '材料包已撤回下架，无法修改' },
      { status: 400 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const title =
      body?.title !== undefined
        ? typeof body.title === 'string'
          ? body.title.trim()
          : ''
        : existing.title;
    const handlerName =
      body?.handlerName !== undefined
        ? typeof body.handlerName === 'string'
          ? body.handlerName.trim()
          : ''
        : existing.handlerName;
    const categoryId =
      body?.categoryId !== undefined
        ? typeof body.categoryId === 'string'
          ? body.categoryId.trim()
          : ''
        : existing.categoryId;
    const description =
      body?.description !== undefined
        ? typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : null
        : existing.description;

    if (!title) {
      return NextResponse.json({ error: '材料包标题不能为空' }, { status: 400 });
    }
    if (!handlerName) {
      return NextResponse.json({ error: '经办老师姓名不能为空' }, { status: 400 });
    }

    const cat = await prisma.category.findUnique({
      where: { id: categoryId },
      select: { id: true },
    });
    if (!cat) {
      return NextResponse.json({ error: '所选分类目录不存在' }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const sub = await tx.submission.update({
        where: { id },
        data: {
          title,
          handlerName,
          categoryId,
          description,
        },
      });

      await tx.approvalLog.create({
        data: {
          submissionId: id,
          operatorId: auth.user.id,
          action: 'UPDATE_INFO',
          comment: `经办人 ${handlerName} 更新了材料包基本信息`,
          version: existing.currentVersion,
        },
      });

      return sub;
    });

    emitSubmissionUpdated(id, 'UPDATE_INFO');
    return NextResponse.json({ submission: updated });
  } catch (err) {
    console.error('Update submission error:', err);
    return NextResponse.json({ error: '更新材料包信息失败' }, { status: 500 });
  }
}
