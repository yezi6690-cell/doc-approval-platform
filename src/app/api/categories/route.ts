import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { buildCategoryTree } from '@/lib/categories';

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const categories = await prisma.category.findMany({
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    include: {
      _count: {
        select: {
          submissions: {
            where: { status: { not: 'WITHDRAWN' } },
          },
        },
      },
    },
  });

  return NextResponse.json({
    tree: buildCategoryTree(categories),
    flat: categories.map((c) => ({
      id: c.id,
      name: c.name,
      parentId: c.parentId,
      sortOrder: c.sortOrder,
      submissionCount: c._count.submissions,
      createdAt: c.createdAt.toISOString(),
    })),
  });
}
