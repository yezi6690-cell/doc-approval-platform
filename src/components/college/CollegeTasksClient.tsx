'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloudUploadOutlined,
  EyeOutlined,
  ReloadOutlined,
  ScheduleOutlined,
  SettingOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import StatusTag from '@/components/StatusTag';
import PageHeader from '@/components/PageHeader';

interface CollegeTaskItem {
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  categoryPath: string;
  deadline: string | null;
  status: 'OPEN' | 'CLOSED';
  createdAt: string;
  mySubmission: {
    id: string;
    title: string;
    handlerName: string;
    status: string;
    isLocked: boolean;
    currentVersion: number;
    updatedAt: string;
  } | null;
}

function getCountdownLabel(deadlineIso: string | null): {
  text: string;
  urgent: boolean;
} {
  if (!deadlineIso) return { text: '不限截止时间', urgent: false };
  const diffMs = new Date(deadlineIso).getTime() - Date.now();
  if (diffMs <= 0) {
    return { text: '已过截止时间', urgent: true };
  }
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(hours / 24);
  if (days >= 1) {
    return {
      text: `剩余 ${days} 天 ${hours % 24} 小时`,
      urgent: days <= 2,
    };
  }
  return { text: `剩余 ${Math.max(1, hours)} 小时`, urgent: true };
}

export default function CollegeTasksClient() {
  const { message } = App.useApp();
  const [tasks, setTasks] = useState<CollegeTaskItem[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        tasks: CollegeTaskItem[];
        pendingCount: number;
      }>('/api/college/tasks');
      setTasks(res.tasks);
      setPendingCount(res.pendingCount);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载专项任务失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<ScheduleOutlined />}
        title="专项收集任务专区"
        subtitle="查看行政老师发布的专项材料收集要求、截止倒计时及本院提交进度，点击“去提交材料”即可自动关联对应归档目录"
        extra={
          <Button icon={<ReloadOutlined />} onClick={loadTasks}>
            刷新任务
          </Button>
        }
      />

      {pendingCount > 0 ? (
        <Alert
          type="warning"
          showIcon
          icon={<WarningOutlined />}
          title={`当前有 ${pendingCount} 项进行中的专项收集任务尚未提交，请及时安排经办老师整理上传。`}
        />
      ) : (
        !loading &&
        tasks.length > 0 && (
          <Alert
            type="success"
            showIcon
            icon={<CheckCircleOutlined />}
            title="本学院已完成当前全部进行中的专项收集任务。"
          />
        )
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card loading />
          <Card loading />
        </div>
      ) : tasks.length === 0 ? (
        <Card>
          <Empty description="暂无行政发布的专项收集任务" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {tasks.map((task) => {
            const countdown = getCountdownLabel(task.deadline);
            const mySub = task.mySubmission;

            return (
              <Card
                key={task.id}
                className={`interactive-card border-slate-200/90 ${
                  mySub
                    ? 'border-t-2 border-t-emerald-500'
                    : task.status === 'OPEN'
                      ? 'border-t-2 border-t-blue-600'
                      : ''
                }`}
                styles={{ body: { padding: 20 } }}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <Typography.Title level={5} style={{ margin: 0 }}>
                      {task.title}
                    </Typography.Title>
                    {task.status === 'OPEN' ? (
                      <Tag color="green">收集进行中</Tag>
                    ) : (
                      <Tag color="default">已关闭截止</Tag>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <Tag color="blue" style={{ marginInlineEnd: 0 }}>
                      归档目录：{task.categoryPath}
                    </Tag>
                    <Tag
                      icon={<ClockCircleOutlined />}
                      color={countdown.urgent ? 'red' : 'default'}
                      style={{ marginInlineEnd: 0 }}
                    >
                      {countdown.text}
                    </Tag>
                    {task.deadline && (
                      <span className="text-slate-400">
                        （{new Date(task.deadline).toLocaleString('zh-CN')} 截止）
                      </span>
                    )}
                  </div>

                  {task.description && (
                    <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded border border-slate-100 leading-relaxed">
                      {task.description}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-xs text-slate-500 mr-2">
                        本院状态：
                      </span>
                      {mySub ? (
                        <StatusTag
                          status={mySub.status}
                          isLocked={mySub.isLocked}
                        />
                      ) : task.status === 'OPEN' ? (
                        <Tag color="error">待提交</Tag>
                      ) : (
                        <Tag color="default">未提交（已截止）</Tag>
                      )}
                    </div>

                    <Space size="small">
                      {mySub ? (
                        <>
                          <Link href={`/library/${mySub.id}`}>
                            <Button size="small" icon={<EyeOutlined />}>
                              在线阅览
                            </Button>
                          </Link>
                          <Link href={`/college/submissions/${mySub.id}`}>
                            <Button
                              size="small"
                              type="primary"
                              ghost
                              icon={<SettingOutlined />}
                            >
                              {mySub.isLocked ? '查看详情' : '管理 / 更新'}
                            </Button>
                          </Link>
                        </>
                      ) : task.status === 'OPEN' ? (
                        <Link href={`/college/upload?taskId=${task.id}`}>
                          <Button
                            type="primary"
                            size="small"
                            icon={<CloudUploadOutlined />}
                          >
                            去提交材料
                          </Button>
                        </Link>
                      ) : (
                        <Button size="small" disabled>
                          已截止关闭
                        </Button>
                      )}
                    </Space>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
