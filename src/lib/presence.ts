import type { AuthUser } from './auth';
import type { UserRole } from './constants';

export interface PresenceViewerAggregate {
  userId: string;
  displayName: string;
  role: UserRole;
  count: number;
}

export interface PresenceSnapshot {
  submissionId: string;
  totalViewers: number;
  viewers: PresenceViewerAggregate[];
  updatedAt: string;
}

interface PresenceEntry {
  clientSessionId: string;
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;
  lastSeenAt: number;
}

type SnapshotListener = (snapshot: PresenceSnapshot) => void;

const PRESENCE_TTL_MS = 35_000;
const SWEEP_INTERVAL_MS = 10_000;

class PresenceManager {
  private readonly rooms = new Map<string, Map<string, PresenceEntry>>();
  private readonly listeners = new Map<string, Set<SnapshotListener>>();
  private sweepTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.ensureSweepTimer();
  }

  private ensureSweepTimer() {
    if (this.sweepTimer) return;
    this.sweepTimer = setInterval(() => {
      this.sweepAllExpired();
    }, SWEEP_INTERVAL_MS);
    if (typeof this.sweepTimer.unref === 'function') {
      this.sweepTimer.unref();
    }
  }

  private buildSnapshot(submissionId: string): PresenceSnapshot {
    const room = this.rooms.get(submissionId);
    if (!room || room.size === 0) {
      return {
        submissionId,
        totalViewers: 0,
        viewers: [],
        updatedAt: new Date().toISOString(),
      };
    }

    const grouped = new Map<string, PresenceViewerAggregate>();
    for (const entry of room.values()) {
      const existing = grouped.get(entry.userId);
      if (existing) {
        existing.count += 1;
      } else {
        grouped.set(entry.userId, {
          userId: entry.userId,
          displayName: entry.displayName,
          role: entry.role,
          count: 1,
        });
      }
    }

    return {
      submissionId,
      totalViewers: room.size,
      viewers: Array.from(grouped.values()).sort((a, b) =>
        a.displayName.localeCompare(b.displayName, 'zh-CN')
      ),
      updatedAt: new Date().toISOString(),
    };
  }

  private notifyRoom(submissionId: string) {
    const roomListeners = this.listeners.get(submissionId);
    if (!roomListeners || roomListeners.size === 0) return;
    const snapshot = this.buildSnapshot(submissionId);
    for (const cb of roomListeners) {
      try {
        cb(snapshot);
      } catch {
        // Ignore broken listener
      }
    }
  }

  private sweepRoom(submissionId: string): boolean {
    const room = this.rooms.get(submissionId);
    if (!room) return false;
    const now = Date.now();
    let changed = false;
    for (const [sessionId, entry] of room.entries()) {
      if (now - entry.lastSeenAt > PRESENCE_TTL_MS) {
        room.delete(sessionId);
        changed = true;
      }
    }
    if (room.size === 0) {
      this.rooms.delete(submissionId);
    }
    return changed;
  }

  private sweepAllExpired() {
    for (const submissionId of Array.from(this.rooms.keys())) {
      const changed = this.sweepRoom(submissionId);
      if (changed) {
        this.notifyRoom(submissionId);
      }
    }
  }

  joinOrHeartbeat(
    submissionId: string,
    clientSessionId: string,
    user: AuthUser
  ): PresenceSnapshot {
    let room = this.rooms.get(submissionId);
    if (!room) {
      room = new Map<string, PresenceEntry>();
      this.rooms.set(submissionId, room);
    }

    const hadSession = room.has(clientSessionId);
    room.set(clientSessionId, {
      clientSessionId,
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      lastSeenAt: Date.now(),
    });

    const expiredRemoved = this.sweepRoom(submissionId);
    const snapshot = this.buildSnapshot(submissionId);
    if (!hadSession || expiredRemoved) {
      this.notifyRoom(submissionId);
    }
    return snapshot;
  }

  leave(submissionId: string, clientSessionId: string): PresenceSnapshot {
    const room = this.rooms.get(submissionId);
    let removed = false;
    if (room) {
      removed = room.delete(clientSessionId);
      if (room.size === 0) {
        this.rooms.delete(submissionId);
      }
    }
    const expiredRemoved = this.sweepRoom(submissionId);
    const snapshot = this.buildSnapshot(submissionId);
    if (removed || expiredRemoved) {
      this.notifyRoom(submissionId);
    }
    return snapshot;
  }

  getSnapshot(submissionId: string): PresenceSnapshot {
    const changed = this.sweepRoom(submissionId);
    const snapshot = this.buildSnapshot(submissionId);
    if (changed) {
      this.notifyRoom(submissionId);
    }
    return snapshot;
  }

  subscribe(submissionId: string, listener: SnapshotListener): () => void {
    let set = this.listeners.get(submissionId);
    if (!set) {
      set = new Set<SnapshotListener>();
      this.listeners.set(submissionId, set);
    }
    set.add(listener);

    return () => {
      const current = this.listeners.get(submissionId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.listeners.delete(submissionId);
      }
    };
  }
}

const globalForPresence = globalThis as unknown as {
  __campusPresenceManager?: PresenceManager;
};

export function getPresenceManager(): PresenceManager {
  if (!globalForPresence.__campusPresenceManager) {
    globalForPresence.__campusPresenceManager = new PresenceManager();
  }
  return globalForPresence.__campusPresenceManager;
}
