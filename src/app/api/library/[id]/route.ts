import { NextRequest, NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth';
import { getLibrarySubmissionDetail } from '@/lib/submissions';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const dto = await getLibrarySubmissionDetail(id, auth.user);

  if (!dto) {
    return NextResponse.json(
      { error: '该资料不存在或已被学院撤回下架' },
      { status: 404 }
    );
  }

  return NextResponse.json({ item: dto });
}
