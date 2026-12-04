import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const parentId =
      typeof body?.parentId === 'string' && body.parentId.trim()
        ? body.parentId.trim()
        : null;
    const sortOrder =
      typeof body?.sortOrder === 'number' && Number.isFinite(body.sortOrder)
        ? Math.trunc(body.sortOrder)
        : 0;

    if (!name) {
      return NextResponse.json({ error: '目录名称不能为空' }, { status: 400 });
    }

    if (parentId) {
      const parent = await prisma.category.findUnique({
        where: { id: parentId },
        select: { id: true },
      });
      if (!parent) {
        return NextResponse.json({ error: '指定的上级目录不存在' }, { status: 404 });
      }
    }

    const duplicate = await prisma.category.findFirst({
      where: { name, parentId },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: '同级目录下已存在同名分类' },
        { status: 409 }
      );
    }

    const created = await prisma.category.create({
      data: { name, parentId, sortOrder },
    });

    return NextResponse.json({ category: created }, { status: 201 });
  } catch (err) {
    console.error('Create category error:', err);
    return NextResponse.json({ error: '创建目录失败' }, { status: 500 });
  }
}
