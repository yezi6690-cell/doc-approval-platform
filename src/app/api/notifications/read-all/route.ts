import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getNotificationBus } from '@/lib/notifications';

export async function POST() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  await prisma.notification.updateMany({
    where: { userId: auth.user.id, isRead: false },
    data: { isRead: true },
  });

  getNotificationBus().emit(auth.user.id, {
    type: 'REFRESH',
    unreadCount: 0,
  });

  return NextResponse.json({ ok: true, unreadCount: 0 });
}
