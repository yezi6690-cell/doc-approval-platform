import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap } from '@/lib/categories';
import { buildAdminSubmissionWhere } from '@/lib/admin-submissions';

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const where = await buildAdminSubmissionWhere(request.nextUrl.searchParams);

  const [submissions, pathMap] = await Promise.all([
    prisma.submission.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        collegeUser: { select: { id: true, username: true, displayName: true } },
        category: { select: { id: true, name: true } },
        task: { select: { id: true, title: true } },
        files: {
          where: { isLatest: true },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            originalName: true,
            ext: true,
            sizeBytes: true,
            version: true,
          },
        },
        approvalLogs: {
          orderBy: { createdAt: 'desc' },
          take: 1,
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
