import type { NextRequest } from 'next/server';

const WINDOW_MS = 10 * 60 * 1000; // 10 分钟滑动窗口
const LOCK_DURATION_MS = 10 * 60 * 1000; // 连续错误达到阈值后锁定 10 分钟
const MAX_FAILED_ATTEMPTS = 8;

interface RateLimitEntry {
  failures: number[];
  lockedUntil: number | null;
}

const globalForRateLimit = globalThis as unknown as {
  __loginRateLimitStore?: Map<string, RateLimitEntry>;
};

function getStore(): Map<string, RateLimitEntry> {
  if (!globalForRateLimit.__loginRateLimitStore) {
    globalForRateLimit.__loginRateLimitStore = new Map<string, RateLimitEntry>();
  }
  return globalForRateLimit.__loginRateLimitStore;
}

export function getClientIp(request: NextRequest): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return '127.0.0.1';
}

export function buildLoginRateLimitKey(ip: string, username: string): string {
  return `${ip.trim()}::${username.trim().toLowerCase()}`;
}

export function checkLoginRateLimit(key: string, now = Date.now()): {
  allowed: boolean;
  retryAfterSeconds: number;
  failedCount: number;
} {
  const store = getStore();
  const entry = store.get(key);
  if (!entry) {
    return { allowed: true, retryAfterSeconds: 0, failedCount: 0 };
  }

  if (entry.lockedUntil !== null) {
    if (entry.lockedUntil > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
        failedCount: entry.failures.length,
      };
    }
    // 锁定期已满，自动解封
    store.delete(key);
    return { allowed: true, retryAfterSeconds: 0, failedCount: 0 };
  }

  const cutoff = now - WINDOW_MS;
  entry.failures = entry.failures.filter((ts) => ts > cutoff);
  if (entry.failures.length === 0) {
    store.delete(key);
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    failedCount: entry.failures.length,
  };
}

export function recordLoginFailure(key: string, now = Date.now()): {
  locked: boolean;
  attempts: number;
  remainingAttempts: number;
  retryAfterSeconds: number;
} {
  const store = getStore();
  const cutoff = now - WINDOW_MS;
  const existing = store.get(key);
  const failures = existing
    ? existing.failures.filter((ts) => ts > cutoff)
    : [];

  failures.push(now);

  if (failures.length >= MAX_FAILED_ATTEMPTS) {
    store.set(key, {
      failures,
      lockedUntil: now + LOCK_DURATION_MS,
    });
    return {
      locked: true,
      attempts: failures.length,
      remainingAttempts: 0,
      retryAfterSeconds: Math.ceil(LOCK_DURATION_MS / 1000),
    };
  }

  store.set(key, {
    failures,
    lockedUntil: null,
  });

  return {
    locked: false,
    attempts: failures.length,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - failures.length),
    retryAfterSeconds: 0,
  };
}

export function clearLoginRateLimit(key: string): void {
  getStore().delete(key);
}
