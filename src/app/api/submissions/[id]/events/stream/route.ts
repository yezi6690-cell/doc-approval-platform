import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getSubmissionEventBus } from '@/lib/submission-events';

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
    return NextResponse.json(
      { error: '该材料包已撤回下架，无法订阅实时流转' },
      { status: 404 }
    );
  }

  const bus = getSubmissionEventBus();
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const sendEvent = (payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          // Stream closed
        }
      };

      const unsubscribe = bus.subscribe(id, sendEvent);
      sendEvent({ type: 'CONNECTED', submissionId: id });

      const keepaliveTimer = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(': keepalive\n\n'));
        } catch {
          // Stream closed
        }
      }, 20_000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepaliveTimer);
        unsubscribe();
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
