import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getPresenceManager } from '@/lib/presence';

async function verifySubmissionPresenceAccess(
  submissionId: string,
  userId: string,
  role: string
): Promise<NextResponse | null> {
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    select: { id: true, collegeUserId: true, status: true },
  });

  if (!submission) {
    return NextResponse.json({ error: '材料包不存在' }, { status: 404 });
  }

  const isOwnerCollege =
    role === 'COLLEGE' && submission.collegeUserId === userId;
  if (submission.status === 'WITHDRAWN' && !isOwnerCollege) {
    return NextResponse.json(
      { error: '材料包已撤回下架' },
      { status: 404 }
    );
  }

  return null;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const denied = await verifySubmissionPresenceAccess(
    id,
    auth.user.id,
    auth.user.role
  );
  if (denied) return denied;

  const snapshot = getPresenceManager().getSnapshot(id);
  return NextResponse.json({ presence: snapshot });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const denied = await verifySubmissionPresenceAccess(
    id,
    auth.user.id,
    auth.user.role
  );
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const clientSessionId =
    typeof body?.clientSessionId === 'string'
      ? body.clientSessionId.trim()
      : '';
  const action =
    typeof body?.action === 'string'
      ? body.action.trim().toLowerCase()
      : 'heartbeat';

  if (!clientSessionId || clientSessionId.length > 128) {
    return NextResponse.json(
      { error: '缺少有效的 clientSessionId' },
      { status: 400 }
    );
  }

  const manager = getPresenceManager();
  const snapshot =
    action === 'leave'
      ? manager.leave(id, clientSessionId)
      : manager.joinOrHeartbeat(id, clientSessionId, auth.user);

  return NextResponse.json({ presence: snapshot });
}
