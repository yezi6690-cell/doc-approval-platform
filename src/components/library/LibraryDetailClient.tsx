'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { Button, Card, Descriptions, Space, Tag, Timeline, Typography } from 'antd';
import {
  ArrowLeftOutlined,
  DownloadOutlined,
  FilePdfOutlined,
  ScheduleOutlined,
} from '@ant-design/icons';
import { APPROVAL_ACTION_LABELS, formatFileSize } from '@/lib/constants';
import type { LibrarySubmissionDetailDTO } from '@/lib/submissions';
import FileTypeIcon from '@/components/FileTypeIcon';
import StatusTag from '@/components/StatusTag';
import DocumentPackageViewer from '@/components/viewer/DocumentPackageViewer';
import SubmissionProgressTracker, {
  useSubmissionLiveSync,
} from '@/components/SubmissionProgressTracker';

export default function LibraryDetailClient({
  item: initialItem,
}: {
  item: LibrarySubmissionDetailDTO;
}) {
  const [item, setItem] = useState<LibrarySubmissionDetailDTO>(initialItem);

  const refreshItem = useCallback(async () => {
    try {
      const res = await fetch(`/api/library/${initialItem.id}`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.item) setItem(data.item);
      }
    } catch {
      // ignore transient network errors
    }
  }, [initialItem.id]);

  useSubmissionLiveSync(item.id, refreshItem);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          <Link href="/library">
            <Button icon={<ArrowLeftOutlined />}>返回共享资料库</Button>
          </Link>
          <Typography.Title level={4} style={{ margin: 0, fontSize: 18 }}>
            {item.title}
          </Typography.Title>
          <StatusTag status={item.status} isLocked={item.isLocked} />
          {item.task && (
            <Tag icon={<ScheduleOutlined />} color="cyan">
              专项：{item.task.title}
            </Tag>
          )}
        </Space>

        <a href={`/api/submissions/${item.id}/flow-sheet`}>
          <Button icon={<FilePdfOutlined />} type="primary" ghost>
            导出《审批/呈阅流转单》PDF
          </Button>
        </a>
      </div>

      <Card size="small">
        <Descriptions column={{ xs: 1, sm: 2, lg: 4 }} size="small">
          <Descriptions.Item label="上报学院">
            <Tag color="blue">{item.college.displayName}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="所属目录">
            {item.category.pathName}
          </Descriptions.Item>
          <Descriptions.Item label="经办老师">
            {item.handlerName}
          </Descriptions.Item>
          <Descriptions.Item label="当前版本 / 更新时间">
            v{item.currentVersion} ·{' '}
            {new Date(item.updatedAt).toLocaleString('zh-CN')}
          </Descriptions.Item>
          {item.description && (
            <Descriptions.Item label="材料说明" span="filled">
              {item.description}
            </Descriptions.Item>
          )}
        </Descriptions>
      </Card>

      <SubmissionProgressTracker
        status={item.status}
        isLocked={item.isLocked}
        createdAt={item.createdAt}
        updatedAt={item.updatedAt}
        approvalLogs={item.approvalLogs}
        leaderAssignments={item.leaderAssignments}
      />

      {/* 全格式免下载在线文档材料包阅读器 + 多人在线感知 */}
      <DocumentPackageViewer
        submissionId={item.id}
        files={item.latestFiles}
        historyFiles={item.historyFiles ?? []}
        showPresence
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card
          title={`历史版本记录（${item.historyFiles?.length ?? 0}）`}
          size="small"
        >
          {!item.historyFiles || item.historyFiles.length === 0 ? (
            <Typography.Text type="secondary" className="text-xs">
              暂无历史旧版本文件
            </Typography.Text>
          ) : (
            <div className="space-y-2">
              {item.historyFiles.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-dashed border-slate-300 bg-slate-50/40 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileTypeIcon ext={file.ext} size={15} withBg />
                    <div className="min-w-0">
                      <div className="font-medium text-slate-700 truncate">
                        {file.originalName}（v{file.version}）
                      </div>
                      <div className="text-slate-400">
                        {formatFileSize(file.sizeBytes)} ·{' '}
                        {new Date(file.createdAt).toLocaleString('zh-CN')}
                      </div>
                    </div>
                  </div>
                  <a href={`/api/files/${file.id}/download`}>
                    <Button size="small" type="link" icon={<DownloadOutlined />}>
                      下载旧版
                    </Button>
                  </a>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="审批与流转记录" size="small">
          {!item.approvalLogs || item.approvalLogs.length === 0 ? (
            <Typography.Text type="secondary" className="text-xs">
              暂无流转记录
            </Typography.Text>
          ) : (
            <Timeline
              items={item.approvalLogs.map((log) => ({
                color:
                  log.action === 'ADMIN_APPROVE' ||
                  log.action === 'SENIOR_SIGN_APPROVE'
                    ? 'green'
                    : log.action === 'ADMIN_REJECT' ||
                        log.action === 'ADMIN_UNLOCK' ||
                        log.action === 'SENIOR_SIGN_RETURN'
                      ? 'red'
                      : 'blue',
                content: (
                  <div>
                    <div className="text-xs font-medium text-slate-800">
                      {APPROVAL_ACTION_LABELS[log.action] || log.action} (v
                      {log.version})
                    </div>
                    <div className="text-xs text-slate-500">
                      {log.operator.displayName} ·{' '}
                      {new Date(log.createdAt).toLocaleString('zh-CN')}
                    </div>
                    {log.comment && (
                      <div className="text-xs text-slate-700 mt-1 bg-slate-50 p-1.5 rounded border border-slate-100">
                        {log.comment}
                      </div>
                    )}
                  </div>
                ),
              }))}
            />
          )}
        </Card>
      </div>
    </div>
  );
}
