'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Badge, Popover, Space, Tag, Typography } from 'antd';
import { EyeOutlined, TeamOutlined } from '@ant-design/icons';
import type { PresenceSnapshot } from '@/lib/presence';
import { USER_ROLE_META } from '@/lib/constants';

function generateClientSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function PresenceBar({
  submissionId,
}: {
  submissionId: string;
}) {
  const sessionIdRef = useRef<string | null>(null);
  if (!sessionIdRef.current) {
    sessionIdRef.current = generateClientSessionId();
  }

  const [snapshot, setSnapshot] = useState<PresenceSnapshot>({
    submissionId,
    totalViewers: 0,
    viewers: [],
    updatedAt: '',
  });

  useEffect(() => {
    const clientSessionId = sessionIdRef.current!;
    let disposed = false;

    const sendPresence = (action: 'join' | 'heartbeat' | 'leave') => {
      const url = `/api/submissions/${submissionId}/presence`;
      const payload = JSON.stringify({ clientSessionId, action });
      if (action === 'leave' && typeof navigator !== 'undefined' && navigator.sendBeacon) {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon(url, blob);
        return;
      }
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: action === 'leave',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!disposed && data?.presence) {
            setSnapshot(data.presence);
          }
        })
        .catch(() => undefined);
    };

    const es = new EventSource(
      `/api/submissions/${submissionId}/presence/stream?clientSessionId=${encodeURIComponent(
        clientSessionId
      )}`
    );

    es.onmessage = (event) => {
      if (disposed) return;
      try {
        const parsed = JSON.parse(event.data) as PresenceSnapshot;
        if (typeof parsed?.totalViewers === 'number') {
          setSnapshot(parsed);
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const heartbeatTimer = setInterval(() => {
      sendPresence('heartbeat');
    }, 15_000);

    const handlePageHide = () => {
      sendPresence('leave');
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      disposed = true;
      clearInterval(heartbeatTimer);
      window.removeEventListener('pagehide', handlePageHide);
      es.close();
      sendPresence('leave');
    };
  }, [submissionId]);

  const popoverContent = (
    <div className="w-64 space-y-2">
      <div className="text-xs font-medium text-slate-600">
        正在同时在线阅览的老师/终端（{snapshot.totalViewers}）
      </div>
      {snapshot.viewers.length === 0 ? (
        <Typography.Text type="secondary" className="text-xs">
          正在连接在场感知通道...
        </Typography.Text>
      ) : (
        <div className="space-y-1.5">
          {snapshot.viewers.map((v) => {
            const roleMeta = USER_ROLE_META[v.role];
            return (
              <div
                key={v.userId}
                className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded bg-slate-50"
              >
                <span className="font-medium text-slate-800 truncate">
                  {v.displayName}
                  {v.count > 1 && (
                    <span className="ml-1 text-blue-700 font-semibold">
                      ×{v.count}
                    </span>
                  )}
                </span>
                <Tag color={roleMeta?.color || 'default'} style={{ marginInlineEnd: 0 }}>
                  {roleMeta?.shortLabel || v.role}
                </Tag>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <Popover content={popoverContent} placement="bottomLeft" trigger="hover">
      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50/90 hover:bg-emerald-100/70 border border-emerald-200/90 text-emerald-800 text-xs font-medium cursor-pointer select-none transition-colors shadow-[0_1px_2px_rgba(16,185,129,0.08)]">
        <Badge status="processing" color="#10b981" />
        <TeamOutlined />
        <span>
          当前 <strong>{Math.max(1, snapshot.totalViewers)}</strong> 位老师正在在线阅览
        </span>
        {snapshot.viewers.length > 0 && (
          <Space size={4} className="hidden sm:inline-flex">
            <EyeOutlined className="text-emerald-600" />
            <span className="text-emerald-700 max-w-[220px] truncate">
              {snapshot.viewers
                .map((v) =>
                  v.count > 1 ? `${v.displayName}×${v.count}` : v.displayName
                )
                .join('、')}
            </span>
          </Space>
        )}
      </div>
    </Popover>
  );
}
