import { getDescendantCategoryIds } from './categories';

export async function buildAdminSubmissionWhere(
  searchParams: URLSearchParams
): Promise<Record<string, unknown>> {
  const status = searchParams.get('status')?.trim();
  const collegeUserId = searchParams.get('collegeUserId')?.trim();
  const categoryId = searchParams.get('categoryId')?.trim();
  const taskId = searchParams.get('taskId')?.trim();
  const q = searchParams.get('q')?.trim();

  const where: Record<string, unknown> = {};

  if (status && status !== 'ALL') {
    where.status = status;
  }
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
  if (q) {
    where.OR = [
      { title: { contains: q } },
      { description: { contains: q } },
      { handlerName: { contains: q } },
      { collegeUser: { displayName: { contains: q } } },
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

  return where;
}
