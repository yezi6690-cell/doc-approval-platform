'use client';

import React, { useEffect, useState } from 'react';
import { Card, Descriptions, Steps, Tag, Typography } from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  EyeOutlined,
  MinusCircleOutlined,
} from '@ant-design/icons';
import type {
  SerializedApprovalLogItem,
  SerializedLeaderAssignmentItem,
} from '@/lib/submissions';

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function useSubmissionLiveSync(
  submissionId: string,
  onUpdated: () => void
) {
  useEffect(() => {
    if (!submissionId) return;
    let closed = false;
    const es = new EventSource(`/api/submissions/${submissionId}/events/stream`);

    es.onmessage = (event) => {
      if (closed) return;
      try {
        const payload = JSON.parse(event.data);
        if (payload?.type === 'UPDATED') {
          onUpdated();
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    return () => {
      closed = true;
      es.close();
    };
  }, [submissionId, onUpdated]);
}

export default function SubmissionProgressTracker({
  status,
  isLocked,
  createdAt,
  updatedAt,
  approvalLogs = [],
  leaderAssignments = [],
}: {
  status: string;
  isLocked: boolean;
  createdAt: string;
  updatedAt: string;
  approvalLogs?: SerializedApprovalLogItem[];
  leaderAssignments?: SerializedLeaderAssignmentItem[];
}) {
  const adminLog = approvalLogs.find((l) =>
    [
      'ADMIN_APPROVE',
      'ADMIN_PUSH_VIEW',
      'ADMIN_PUSH_SIGN',
      'ADMIN_REJECT',
      'ADMIN_UNLOCK',
    ].includes(l.action)
  );

  let currentStep = 1;
  let adminStepStatus: 'wait' | 'process' | 'finish' | 'error' = 'process';
  let leaderStepStatus: 'wait' | 'process' | 'finish' | 'error' = 'wait';
  let completeStepStatus: 'wait' | 'process' | 'finish' | 'error' = 'wait';

  if (status === 'PENDING_ADMIN') {
    currentStep = 1;
    adminStepStatus = 'process';
  } else if (status === 'REJECTED') {
    currentStep = 1;
    adminStepStatus = 'error';
  } else if (status === 'ADMIN_APPROVED') {
    currentStep = 3;
    adminStepStatus = 'finish';
    leaderStepStatus = 'finish';
    completeStepStatus = 'finish';
  } else if (status === 'SENT_FOR_VIEW' || status === 'SENT_FOR_SIGN') {
    currentStep = 2;
    adminStepStatus = 'finish';
    leaderStepStatus = 'process';
  } else if (status === 'RETURNED_BY_SENIOR') {
    currentStep = 2;
    adminStepStatus = 'finish';
    leaderStepStatus = 'error';
  } else if (status === 'COMPLETED') {
    currentStep = 3;
    adminStepStatus = 'finish';
    leaderStepStatus = 'finish';
    completeStepStatus = 'finish';
  }

  const pushModeSummary = (() => {
    if (leaderAssignments.length === 0) {
      return status === 'ADMIN_APPROVED'
        ? '行政直接审批归档（未呈送领导）'
        : '等待行政初审后分流';
    }
    const first = leaderAssignments[0];
    if (first.mode === 'VIEW') {
      return '常规材料 · 呈送阅览（免阻塞，点开即记已阅）';
    }
    return first.signType === 'COUNTERSIGN'
      ? '重要材料 · 呈请多人会签'
      : '重要材料 · 呈请单人签批';
  })();

  const renderLeaderBadges = () => {
    if (leaderAssignments.length === 0) return null;
    return (
      <div className="mt-3.5 p-3 rounded-lg bg-slate-50/90 border border-slate-100">
        <div className="text-xs font-medium text-slate-600 mb-2">
          院领导实时阅批进度（{pushModeSummary}）：
        </div>
        <div className="flex flex-wrap gap-2">
          {leaderAssignments.map((a) => {
            if (a.mode === 'VIEW') {
              return (
                <Tag
                  key={a.id}
                  color={a.isRead ? 'green' : 'default'}
                  icon={a.isRead ? <CheckCircleOutlined /> : <ClockCircleOutlined />}
                  style={{ padding: '2px 8px' }}
                >
                  {a.seniorUser.displayName}：
                  {a.isRead ? `已阅 (${fmtTime(a.readAt)})` : '待阅'}
                  {a.comment ? ` · 批示：${a.comment}` : ''}
                </Tag>
              );
            }

            if (a.decision === 'APPROVED') {
              return (
                <Tag
                  key={a.id}
                  color="green"
                  icon={<CheckCircleOutlined />}
                  style={{ padding: '2px 8px' }}
                >
                  {a.seniorUser.displayName}：已签批同意 ({fmtTime(a.decidedAt)})
                  {a.comment ? ` · ${a.comment}` : ''}
                </Tag>
              );
            }

            if (a.decision === 'REJECTED') {
              return (
                <Tag
                  key={a.id}
                  color="red"
                  icon={<CloseCircleOutlined />}
                  style={{ padding: '2px 8px' }}
                >
                  {a.seniorUser.displayName}：已退回 ({fmtTime(a.decidedAt)})
                  {a.comment ? ` · 原因：${a.comment}` : ''}
                </Tag>
              );
            }

            if (a.decision === 'SKIPPED') {
              return (
                <Tag
                  key={a.id}
                  color="default"
                  icon={<MinusCircleOutlined />}
                  style={{ padding: '2px 8px' }}
                >
                  {a.seniorUser.displayName}：无需再签
                </Tag>
              );
            }

            return (
              <Tag
                key={a.id}
                color={a.isRead ? 'processing' : 'warning'}
                icon={a.isRead ? <EyeOutlined /> : <ClockCircleOutlined />}
                style={{ padding: '2px 8px' }}
              >
                {a.seniorUser.displayName}：
                {a.isRead ? `已打开阅览 (${fmtTime(a.readAt)}) · 待签批` : '待签批'}
              </Tag>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <Card
      size="small"
      className="border-slate-200/90 bg-gradient-to-b from-white to-slate-50/30"
      styles={{ body: { padding: '16px 20px' } }}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2">
          <span className="w-1.5 h-4 rounded-full bg-blue-600 inline-block" />
          <Typography.Text strong className="text-sm text-slate-800">
            全流程实时进度追踪
          </Typography.Text>
        </span>
        <Typography.Text type="secondary" className="text-xs">
          {isLocked ? '材料包已锁定保护' : '当前未锁定'} · 最近更新：{fmtTime(updatedAt)}
        </Typography.Text>
      </div>

      <Steps
        size="small"
        current={currentStep}
        items={[
          {
            title: '学院上报',
            status: status === 'WITHDRAWN' ? 'error' : 'finish',
            content: fmtTime(createdAt),
          },
          {
            title: '行政初审',
            status: adminStepStatus,
            content:
              status === 'PENDING_ADMIN'
                ? '待行政老师审阅'
                : status === 'REJECTED'
                  ? '已驳回待学院修改'
                  : adminLog
                    ? fmtTime(adminLog.createdAt)
                    : '已审核通过',
          },
          {
            title: '院领导呈阅/签批',
            status: leaderStepStatus,
            content:
              status === 'RETURNED_BY_SENIOR'
                ? '领导退回行政处理'
                : status === 'SENT_FOR_VIEW'
                  ? '领导阅览中'
                  : status === 'SENT_FOR_SIGN'
                    ? '领导签批中'
                    : leaderAssignments.length > 0
                      ? '阅批已完成'
                      : status === 'ADMIN_APPROVED'
                        ? '无需呈送'
                        : '待进入',
          },
          {
            title: '完结归档',
            status: completeStepStatus,
            content:
              status === 'COMPLETED' || status === 'ADMIN_APPROVED'
                ? '流转完结可归档'
                : '待完结',
          },
        ]}
      />

      {renderLeaderBadges()}

      {adminLog && status !== 'PENDING_ADMIN' && (
        <Descriptions size="small" column={1} className="mt-3">
          <Descriptions.Item label="最近行政审批备注">
            {adminLog.comment || '无'}
          </Descriptions.Item>
        </Descriptions>
      )}
    </Card>
  );
}
