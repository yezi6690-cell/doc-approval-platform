'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  App,
  Badge,
  Button,
  Card,
  Col,
  Empty,
  Row,
  Space,
  Statistic,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import {
  AuditOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CrownOutlined,
  EyeOutlined,
  FileTextOutlined,
  ReloadOutlined,
  ScheduleOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import PageHeader from '@/components/PageHeader';
import StatusTag from '@/components/StatusTag';

interface SeniorWorkbenchItem {
  assignmentId: string;
  round: number;
  isActive: boolean;
  mode: 'VIEW' | 'SIGN';
  signType: 'SINGLE' | 'COUNTERSIGN' | null;
  isRead: boolean;
  readAt: string | null;
  decision: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SKIPPED';
  comment: string | null;
  decidedAt: string | null;
  createdAt: string;
  submission: {
    id: string;
    title: string;
    handlerName: string;
    status: string;
    currentVersion: number;
    updatedAt: string;
    college: { id: string; displayName: string };
    categoryPath: string;
    task: { id: string; title: string } | null;
    fileCount: number;
    adminNote: string | null;
    coAssignments: {
      id: string;
      seniorUserId: string;
      displayName: string;
      mode: string;
      signType: string | null;
      isRead: boolean;
      decision: string;
    }[];
  };
}

interface WorkbenchPayload {
  stats: {
    pendingSignCount: number;
    pendingViewCount: number;
    handledCount: number;
  };
  pendingSigns: SeniorWorkbenchItem[];
  pendingViews: SeniorWorkbenchItem[];
  handledHistory: SeniorWorkbenchItem[];
}

export default function SeniorWorkbenchClient() {
  const { message } = App.useApp();
  const [data, setData] = useState<WorkbenchPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<WorkbenchPayload>('/api/senior/workbench');
      setData(res);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载工作台失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const renderCards = (
    items: SeniorWorkbenchItem[],
    emptyText: string,
    tabKind: 'SIGN' | 'VIEW' | 'HISTORY'
  ) => {
    if (loading && !data) {
      return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card loading />
          <Card loading />
        </div>
      );
    }
    if (items.length === 0) {
      return (
        <Card>
          <Empty description={emptyText} />
        </Card>
      );
    }

    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {items.map((item) => {
          const sub = item.submission;
          const approvedCount = sub.coAssignments.filter(
            (c) => c.decision === 'APPROVED'
          ).length;

          return (
            <Card
              key={item.assignmentId}
              hoverable
              className={`interactive-card border-slate-200 border-t-2 ${
                tabKind === 'SIGN'
                  ? 'border-t-amber-500'
                  : tabKind === 'VIEW'
                    ? 'border-t-cyan-500'
                    : 'border-t-emerald-500'
              }`}
              styles={{ body: { padding: 18 } }}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/senior/submissions/${sub.id}`}
                    className="text-base font-semibold text-slate-900 hover:text-blue-700 leading-snug"
                  >
                    {sub.title}
                  </Link>
                  <StatusTag status={sub.status} showLock={false} />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <Tag color="blue" style={{ marginInlineEnd: 0 }}>
                    {sub.college.displayName}
                  </Tag>
                  <Tag style={{ marginInlineEnd: 0 }}>{sub.categoryPath}</Tag>
                  {sub.task && (
                    <Tag
                      icon={<ScheduleOutlined />}
                      color="cyan"
                      style={{ marginInlineEnd: 0 }}
                    >
                      {sub.task.title}
                    </Tag>
                  )}
                  <span className="text-slate-500">
                    经办：{sub.handlerName} · {sub.fileCount} 份文件 · v
                    {sub.currentVersion}
                  </span>
                </div>

                {sub.adminNote && (
                  <div className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded border border-slate-100">
                    <span className="font-medium text-slate-800">行政初审小结：</span>
                    {sub.adminNote}
                  </div>
                )}

                {item.mode === 'SIGN' && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Tag
                      color={item.signType === 'COUNTERSIGN' ? 'orange' : 'gold'}
                      style={{ marginInlineEnd: 0 }}
                    >
                      {item.signType === 'COUNTERSIGN'
                        ? `多人会签（${approvedCount}/${sub.coAssignments.length} 已同意）`
                        : '单人签批（任一领导同意即结）'}
                    </Tag>
                    {tabKind === 'HISTORY' && (
                      <Tag
                        color={
                          item.decision === 'APPROVED'
                            ? 'green'
                            : item.decision === 'REJECTED'
                              ? 'red'
                              : 'default'
                        }
                        style={{ marginInlineEnd: 0 }}
                      >
                        我的结论：
                        {item.decision === 'APPROVED'
                          ? '已同意'
                          : item.decision === 'REJECTED'
                            ? '已退回'
                            : '无需再签'}
                      </Tag>
                    )}
                  </div>
                )}

                {item.mode === 'VIEW' && tabKind === 'VIEW' && (
                  <div className="text-xs text-cyan-700 bg-cyan-50 px-2.5 py-1.5 rounded border border-cyan-100">
                    点开在线阅览即自动记录已阅时间（免阻塞）
                  </div>
                )}

                {item.mode === 'VIEW' && tabKind === 'HISTORY' && (
                  <div className="text-xs text-slate-600">
                    <Tag color="green">
                      已阅 {item.readAt ? new Date(item.readAt).toLocaleString('zh-CN') : ''}
                    </Tag>
                    {item.comment && <span>批示：{item.comment}</span>}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span>
                    呈送时间：{new Date(item.createdAt).toLocaleString('zh-CN')}
                  </span>
                  <Link href={`/senior/submissions/${sub.id}`}>
                    <Button
                      type={tabKind === 'SIGN' ? 'primary' : 'default'}
                      size="small"
                      icon={
                        tabKind === 'SIGN' ? <AuditOutlined /> : <EyeOutlined />
                      }
                    >
                      {tabKind === 'SIGN'
                        ? '进入在线签批'
                        : tabKind === 'VIEW'
                          ? '打开阅览（记已阅）'
                          : '查看详情'}
                    </Button>
                  </Link>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<CrownOutlined />}
        title="院领导极简阅批工作台"
        subtitle="优先聚焦亟需表态的“待我签批”事项；常规“呈送待阅”材料点开在线阅览即自动记为已阅"
        extra={
          <>
            <Button icon={<ReloadOutlined />} onClick={loadData}>
              刷新待办
            </Button>
            <Link href="/library">
              <Button icon={<FileTextOutlined />}>全校共享资料库</Button>
            </Link>
          </>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} sm={8}>
          <Card size="small" className="border-amber-200 bg-amber-50/30 border-t-2 border-t-amber-500">
            <Statistic
              title="待我签批（重要）"
              value={data?.stats.pendingSignCount ?? 0}
              prefix={<AuditOutlined className="text-amber-600 mr-1" />}
              styles={{
                content: {
                  fontWeight: 700,
                  color: (data?.stats.pendingSignCount ?? 0) > 0 ? '#d97706' : '#334155',
                },
              }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card size="small" className="border-cyan-200 bg-cyan-50/30 border-t-2 border-t-cyan-500">
            <Statistic
              title="呈送待阅（常规）"
              value={data?.stats.pendingViewCount ?? 0}
              prefix={<ClockCircleOutlined className="text-cyan-700 mr-1" />}
              styles={{
                content: {
                  fontWeight: 700,
                  color: (data?.stats.pendingViewCount ?? 0) > 0 ? '#0e7490' : '#334155',
                },
              }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card size="small" className="border-t-2 border-t-emerald-500">
            <Statistic
              title="我已阅批"
              value={data?.stats.handledCount ?? 0}
              prefix={<CheckCircleOutlined className="text-emerald-600 mr-1" />}
              styles={{ content: { fontWeight: 700, color: '#0f172a' } }}
            />
          </Card>
        </Col>
      </Row>

      {(data?.stats.pendingSignCount ?? 0) > 0 && (
        <Alert
          type="warning"
          showIcon
          title={`您当前有 ${data?.stats.pendingSignCount} 份重要材料等待签批表态，请优先审阅。`}
        />
      )}

      <Tabs
        defaultActiveKey="sign"
        size="large"
        items={[
          {
            key: 'sign',
            label: (
              <Space size={6}>
                <span>待我签批（重要）</span>
                <Badge count={data?.stats.pendingSignCount ?? 0} showZero={false} />
              </Space>
            ),
            children: renderCards(
              data?.pendingSigns ?? [],
              '暂无待您签批的重要材料',
              'SIGN'
            ),
          },
          {
            key: 'view',
            label: (
              <Space size={6}>
                <span>呈送待阅（常规）</span>
                <Badge
                  count={data?.stats.pendingViewCount ?? 0}
                  color="#0891b2"
                  showZero={false}
                />
              </Space>
            ),
            children: renderCards(
              data?.pendingViews ?? [],
              '暂无待您阅览的常规呈送材料',
              'VIEW'
            ),
          },
          {
            key: 'history',
            label: `我已阅批（${data?.stats.handledCount ?? 0}）`,
            children: renderCards(
              data?.handledHistory ?? [],
              '暂无已阅批的历史记录',
              'HISTORY'
            ),
          },
        ]}
      />
    </div>
  );
}
