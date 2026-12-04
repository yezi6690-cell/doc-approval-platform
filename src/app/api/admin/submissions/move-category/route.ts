import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap } from '@/lib/categories';
import { emitSubmissionUpdated } from '@/lib/submission-events';

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json().catch(() => null);
    const submissionIds: string[] = Array.isArray(body?.submissionIds)
      ? Array.from(
          new Set<string>(
            body.submissionIds.filter(
              (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
            )
          )
        )
      : [];
    const targetCategoryId =
      typeof body?.targetCategoryId === 'string'
        ? body.targetCategoryId.trim()
        : '';

    if (submissionIds.length === 0) {
      return NextResponse.json(
        { error: '请选择至少 1 份需要移动归档的材料包' },
        { status: 400 }
      );
    }

    if (!targetCategoryId) {
      return NextResponse.json(
        { error: '请选择目标归档分类目录' },
        { status: 400 }
      );
    }

    const [targetCategory, existingSubs, pathMap] = await Promise.all([
      prisma.category.findUnique({
        where: { id: targetCategoryId },
        select: { id: true, name: true },
      }),
      prisma.submission.findMany({
        where: { id: { in: submissionIds } },
        select: { id: true, currentVersion: true, categoryId: true },
      }),
      getCategoryPathMap(),
    ]);

    if (!targetCategory) {
      return NextResponse.json(
        { error: '目标归档目录不存在' },
        { status: 404 }
      );
    }

    if (existingSubs.length === 0) {
      return NextResponse.json(
        { error: '未找到选中的材料包' },
        { status: 404 }
      );
    }

    const targetPath = pathMap.get(targetCategoryId) || targetCategory.name;

    await prisma.$transaction(async (tx) => {
      await tx.submission.updateMany({
        where: { id: { in: existingSubs.map((s) => s.id) } },
        data: { categoryId: targetCategoryId },
      });

      for (const sub of existingSubs) {
        if (sub.categoryId !== targetCategoryId) {
          await tx.approvalLog.create({
            data: {
              submissionId: sub.id,
              operatorId: auth.user.id,
              action: 'MOVE_CATEGORY',
              comment: `行政老师将材料归档移动至目录「${targetPath}」`,
              version: sub.currentVersion,
            },
          });
        }
      }
    });

    for (const sub of existingSubs) {
      emitSubmissionUpdated(sub.id, 'MOVE_CATEGORY');
    }

    return NextResponse.json({
      movedCount: existingSubs.length,
      targetCategoryId,
      targetPath,
    });
  } catch (err) {
    console.error('Move category error:', err);
    return NextResponse.json({ error: '移动归档目录失败' }, { status: 500 });
  }
}
