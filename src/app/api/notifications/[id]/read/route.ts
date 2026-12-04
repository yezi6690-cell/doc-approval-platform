import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getNotificationBus } from '@/lib/notifications';

export async function PATCH(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const existing = await prisma.notification.findUnique({
    where: { id },
    select: { id: true, userId: true },
  });

  if (!existing || existing.userId !== auth.user.id) {
    return NextResponse.json({ error: '通知不存在' }, { status: 404 });
  }

  await prisma.notification.update({
    where: { id },
    data: { isRead: true },
  });

  const unreadCount = await prisma.notification.count({
    where: { userId: auth.user.id, isRead: false },
  });

  getNotificationBus().emit(auth.user.id, {
    type: 'REFRESH',
    unreadCount,
  });

  return NextResponse.json({ ok: true, unreadCount });
}
