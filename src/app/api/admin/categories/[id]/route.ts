import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getDescendantCategoryIds } from '@/lib/categories';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: '目录不存在' }, { status: 404 });
  }

  try {
    const body = await request.json().catch(() => null);
    const name =
      body?.name !== undefined
        ? typeof body.name === 'string'
          ? body.name.trim()
          : ''
        : existing.name;
    const parentId =
      body?.parentId !== undefined
        ? typeof body.parentId === 'string' && body.parentId.trim()
          ? body.parentId.trim()
          : null
        : existing.parentId;
    const sortOrder =
      body?.sortOrder !== undefined &&
      typeof body.sortOrder === 'number' &&
      Number.isFinite(body.sortOrder)
        ? Math.trunc(body.sortOrder)
        : existing.sortOrder;

    if (!name) {
      return NextResponse.json({ error: '目录名称不能为空' }, { status: 400 });
    }

    if (parentId) {
      if (parentId === id) {
        return NextResponse.json(
          { error: '目录不能将自身设为上级目录' },
          { status: 400 }
        );
      }
      const descendants = await getDescendantCategoryIds(id);
      if (descendants.includes(parentId)) {
        return NextResponse.json(
          { error: '不能将子目录设为自身的上级目录（避免循环引用）' },
          { status: 400 }
        );
      }
      const parentExists = await prisma.category.findUnique({
        where: { id: parentId },
        select: { id: true },
      });
      if (!parentExists) {
        return NextResponse.json({ error: '指定的上级目录不存在' }, { status: 404 });
      }
    }

    const duplicate = await prisma.category.findFirst({
      where: {
        name,
        parentId,
        NOT: { id },
      },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: '同级目录下已存在同名分类' },
        { status: 409 }
      );
    }

    const updated = await prisma.category.update({
      where: { id },
      data: { name, parentId, sortOrder },
    });

    return NextResponse.json({ category: updated });
  } catch (err) {
    console.error('Update category error:', err);
    return NextResponse.json({ error: '更新目录失败' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const existing = await prisma.category.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          children: true,
          submissions: true,
          collectionTasks: true,
        },
      },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: '目录不存在' }, { status: 404 });
  }

  if (existing._count.children > 0) {
    return NextResponse.json(
      { error: '请先删除或移走该目录下的子目录' },
      { status: 400 }
    );
  }

  if (existing._count.submissions > 0 || existing._count.collectionTasks > 0) {
    return NextResponse.json(
      { error: '该目录下已有归档材料包或收集任务，不可删除' },
      { status: 400 }
    );
  }

  await prisma.category.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
