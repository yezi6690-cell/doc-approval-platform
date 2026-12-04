import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap } from '@/lib/categories';

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(['COLLEGE']);
  if (auth.errorResponse) return auth.errorResponse;

  const status = request.nextUrl.searchParams.get('status')?.trim();
  const q = request.nextUrl.searchParams.get('q')?.trim();

  const where: Record<string, unknown> = {
    collegeUserId: auth.user.id,
  };

  if (status && status !== 'ALL') {
    where.status = status;
  }

  if (q) {
    where.OR = [
      { title: { contains: q } },
      { handlerName: { contains: q } },
      { description: { contains: q } },
    ];
  }

  const [submissions, pathMap] = await Promise.all([
    prisma.submission.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        category: { select: { id: true, name: true } },
        task: { select: { id: true, title: true } },
        files: {
          where: { isLatest: true },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            logicalFileKey: true,
            version: true,
            originalName: true,
            ext: true,
            sizeBytes: true,
            uploadedByHandler: true,
            createdAt: true,
          },
        },
        approvalLogs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            operator: { select: { id: true, displayName: true, role: true } },
          },
        },
      },
    }),
    getCategoryPathMap(),
  ]);

  return NextResponse.json({
    submissions: submissions.map((s) => ({
      ...s,
      categoryPath: pathMap.get(s.categoryId) || s.category.name,
    })),
  });
}
