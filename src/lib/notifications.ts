import { prisma } from './prisma';

export interface NotificationPushEvent {
  type: 'NEW_NOTIFICATION' | 'REFRESH';
  unreadCount?: number;
}

type NotificationListener = (event: NotificationPushEvent) => void;

class NotificationBus {
  private readonly listeners = new Map<string, Set<NotificationListener>>();

  subscribe(userId: string, cb: NotificationListener): () => void {
    let set = this.listeners.get(userId);
    if (!set) {
      set = new Set<NotificationListener>();
      this.listeners.set(userId, set);
    }
    set.add(cb);

    return () => {
      const current = this.listeners.get(userId);
      if (!current) return;
      current.delete(cb);
      if (current.size === 0) {
        this.listeners.delete(userId);
      }
    };
  }

  emit(userId: string, event: NotificationPushEvent) {
    const set = this.listeners.get(userId);
    if (!set) return;
    for (const cb of set) {
      try {
        cb(event);
      } catch {
        // Ignore broken SSE listener
      }
    }
  }
}

const globalForNotif = globalThis as unknown as {
  __campusNotificationBus?: NotificationBus;
};

export function getNotificationBus(): NotificationBus {
  if (!globalForNotif.__campusNotificationBus) {
    globalForNotif.__campusNotificationBus = new NotificationBus();
  }
  return globalForNotif.__campusNotificationBus;
}

export async function createAndPushNotifications(
  items: {
    userId: string;
    type?: string;
    title: string;
    content: string;
    linkUrl?: string | null;
  }[]
) {
  if (items.length === 0) return [];

  const created = await prisma.$transaction(
    items.map((item) =>
      prisma.notification.create({
        data: {
          userId: item.userId,
          type: item.type || 'INFO',
          title: item.title,
          content: item.content,
          linkUrl: item.linkUrl ?? null,
        },
      })
    )
  );

  const bus = getNotificationBus();
  const uniqueUserIds = Array.from(new Set(items.map((i) => i.userId)));

  await Promise.all(
    uniqueUserIds.map(async (uid) => {
      const unreadCount = await prisma.notification.count({
        where: { userId: uid, isRead: false },
      });
      bus.emit(uid, { type: 'NEW_NOTIFICATION', unreadCount });
    })
  );

  return created;
}
