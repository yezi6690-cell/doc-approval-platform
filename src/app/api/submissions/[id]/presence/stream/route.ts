import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getPresenceManager } from '@/lib/presence';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const submission = await prisma.submission.findUnique({
    where: { id },
    select: { id: true, collegeUserId: true, status: true },
  });

  if (!submission) {
    return NextResponse.json({ error: '材料包不存在' }, { status: 404 });
  }

  const isOwnerCollege =
    auth.user.role === 'COLLEGE' && submission.collegeUserId === auth.user.id;
  if (submission.status === 'WITHDRAWN' && !isOwnerCollege) {
    return NextResponse.json({ error: '材料包已撤回下架' }, { status: 404 });
  }

  const clientSessionId =
    request.nextUrl.searchParams.get('clientSessionId')?.trim() || '';
  if (!clientSessionId || clientSessionId.length > 128) {
    return NextResponse.json(
      { error: '缺少有效的 clientSessionId' },
      { status: 400 }
    );
  }

  const manager = getPresenceManager();
  const encoder = new TextEncoder();

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const sendSnapshot = (data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // Stream closed
        }
      };

      const unsubscribe = manager.subscribe(id, sendSnapshot);
      const initial = manager.joinOrHeartbeat(id, clientSessionId, auth.user);
      sendSnapshot(initial);

      const keepaliveTimer = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(': keepalive\n\n'));
        } catch {
          // Stream closed
        }
      }, 15_000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepaliveTimer);
        unsubscribe();
        manager.leave(id, clientSessionId);
      };

      request.signal.addEventListener('abort', () => {
        cleanup?.();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new NextResponse(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
