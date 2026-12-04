'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Empty,
  Progress,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ArrowLeftOutlined,
  BellOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  EyeOutlined,
  FileZipOutlined,
  PoweroffOutlined,
  ReloadOutlined,
  SendOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import StatusTag from '@/components/StatusTag';
import DocumentPackageViewer, {
  type ViewerFileItem,
} from '@/components/viewer/DocumentPackageViewer';

interface SubmittedRow {
  college: {
    id: string;
    username: string;
    displayName: string;
  };
  submission: {
    id: string;
    title: string;
    description: string | null;
    handlerName: string;
    status: string;
    isLocked: boolean;
    currentVersion: number;
    createdAt: string;
    updatedAt: string;
    categoryPath: string;
    latestFiles: ViewerFileItem[];
  };
}

interface UnsubmittedRow {
  id: string;
  username: string;
  displayName: string;
}

interface TaskDashboardData {
  task: {
    id: string;
    title: string;
    description: string | null;
    categoryId: string | null;
    categoryPath: string;
    deadline: string | null;
    status: 'OPEN' | 'CLOSED';
    createdAt: string;
  };
  stats: {
    totalColleges: number;
    submittedCount: number;
    unsubmittedCount: number;
    ratePercent: number;
  };
  submittedColleges: SubmittedRow[];
  unsubmittedColleges: UnsubmittedRow[];
}

export default function AdminTaskDetailClient({ taskId }: { taskId: string }) {
  const { message } = App.useApp();
  const [data, setData] = useState<TaskDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<SubmittedRow | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<TaskDashboardData>(
        `/api/admin/tasks/${taskId}`
      );
      setData(res);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载任务看板失败');
    } finally {
      setLoading(false);
    }
  }, [taskId, message]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRemind = async (collegeUserIds?: string[]) => {
    const key = collegeUserIds ? collegeUserIds[0] : 'ALL';
    setRemindingId(key);
    try {
      const res = await apiFetch<{ remindedCount: number }>(
        `/api/admin/tasks/${taskId}/remind`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            collegeUserIds ? { collegeUserIds } : {}
          ),
        }
      );
      message.success(`已向 ${res.remindedCount} 个未交学院发送站内催交弹窗/红点提醒`);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '催交失败');
    } finally {
      setRemindingId(null);
    }
  };

  const handleToggleStatus = async () => {
    if (!data) return;
    const nextStatus = data.task.status === 'OPEN' ? 'CLOSED' : 'OPEN';
    try {
      await apiFetch(`/api/admin/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      message.success(
        nextStatus === 'CLOSED' ? '已关闭截止该任务' : '已重新开启该任务'
      );
      loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '操作失败');
    }
  };

  if (loading && !data) {
    return <Card loading />;
  }

  if (!data) {
    return (
      <Card>
        <Alert type="error" showIcon title="未找到该专项收集任务" />
      </Card>
    );
  }

  const submittedColumns: ColumnsType<SubmittedRow> = [
    {
      title: '学院名称',
      key: 'college',
      render: (_, record) => (
        <Tag color="green" icon={<CheckCircleOutlined />}>
          {record.college.displayName}
        </Tag>
      ),
    },
    {
      title: '上报材料包',
      key: 'title',
      render: (_, record) => (
        <div>
          <div className="font-medium text-slate-900">
            {record.submission.title}
          </div>
          <div className="text-xs text-slate-500">
            经办人：{record.submission.handlerName} ·{' '}
            {record.submission.latestFiles.length} 个文件 · v
            {record.submission.currentVersion}
          </div>
        </div>
      ),
    },
    {
      title: '提交时间',
      key: 'updatedAt',
      width: 165,
      render: (_, record) =>
        new Date(record.submission.updatedAt).toLocaleString('zh-CN'),
    },
    {
      title: '审批状态',
      key: 'status',
      width: 175,
      render: (_, record) => (
        <StatusTag
          status={record.submission.status}
          isLocked={record.submission.isLocked}
        />
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 280,
      render: (_, record) => (
        <Space size="small">
          <Link href={`/admin/submissions/${record.submission.id}`}>
            <Button size="small" type="primary">
              初审与呈送
            </Button>
          </Link>
          <Button
            size="small"
            icon={<EyeOutlined />}
            onClick={() => setPreviewTarget(record)}
          >
            快览
          </Button>
          <a href={`/api/submissions/${record.submission.id}/download-zip`}>
            <Button size="small" icon={<FileZipOutlined />}>
              整包
            </Button>
          </a>
        </Space>
      ),
    },
  ];

  const unsubmittedColumns: ColumnsType<UnsubmittedRow> = [
    {
      title: '未交学院',
      key: 'displayName',
      render: (_, record) => (
        <Tag color="red" icon={<CloseCircleOutlined />}>
          {record.displayName}
        </Tag>
      ),
    },
    {
      title: '登录账号',
      dataIndex: 'username',
      key: 'username',
      render: (val: string) => <span className="font-mono text-xs">{val}</span>,
    },
    {
      title: '站内催交',
      key: 'action',
      width: 150,
      render: (_, record) => (
        <Button
          size="small"
          danger
          icon={<SendOutlined />}
          loading={remindingId === record.id}
          onClick={() => handleRemind([record.id])}
        >
          站内催交
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          <Link href="/admin/tasks">
            <Button icon={<ArrowLeftOutlined />}>返回任务列表</Button>
          </Link>
          <Typography.Title level={4} style={{ margin: 0, fontSize: 18 }}>
            {data.task.title}
          </Typography.Title>
          {data.task.status === 'OPEN' ? (
            <Tag color="green">收集中</Tag>
          ) : (
            <Tag color="default">已截止关闭</Tag>
          )}
        </Space>

        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={loadData}>
            刷新统计
          </Button>
          <Button
            danger={data.task.status === 'OPEN'}
            icon={<PoweroffOutlined />}
            onClick={handleToggleStatus}
          >
            {data.task.status === 'OPEN' ? '关闭停止收集' : '重新开启收集'}
          </Button>
        </Space>
      </div>

      <Card size="small">
        <Descriptions column={{ xs: 1, sm: 2, md: 3 }} size="small">
          <Descriptions.Item label="自动归档目录">
            <Tag color="blue">{data.task.categoryPath}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="截止时间">
            {data.task.deadline ? (
              <span className="inline-flex items-center gap-1">
                <ClockCircleOutlined />
                {new Date(data.task.deadline).toLocaleString('zh-CN')}
              </span>
            ) : (
              '不限截止时间'
            )}
          </Descriptions.Item>
          <Descriptions.Item label="创建时间">
            {new Date(data.task.createdAt).toLocaleString('zh-CN')}
          </Descriptions.Item>
          {data.task.description && (
            <Descriptions.Item label="任务说明" span="filled">
              {data.task.description}
            </Descriptions.Item>
          )}
        </Descriptions>
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-t-2 border-t-blue-600">
            <Statistic
              title="应交学院总数（启用）"
              value={data.stats.totalColleges}
              styles={{ content: { fontWeight: 700, color: '#0f172a' } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-t-2 border-t-emerald-500">
            <Statistic
              title="已提交学院"
              value={data.stats.submittedCount}
              styles={{ content: { fontWeight: 700, color: '#15803d' } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-t-2 border-t-rose-500">
            <Statistic
              title="尚未提交学院"
              value={data.stats.unsubmittedCount}
              styles={{
                content: {
                  fontWeight: 700,
                  color: data.stats.unsubmittedCount > 0 ? '#dc2626' : '#64748b',
                },
              }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-t-2 border-t-indigo-500">
            <div className="text-xs text-slate-500 mb-2">整体完成进度</div>
            <Progress
              percent={data.stats.ratePercent}
              status={data.stats.ratePercent === 100 ? 'success' : 'active'}
            />
          </Card>
        </Col>
      </Row>

      <Card
        title={
          <span className="text-red-700 font-semibold">
            未提交学院名单（{data.unsubmittedColleges.length} 院）
          </span>
        }
        extra={
          data.unsubmittedColleges.length > 0 && (
            <Button
              type="primary"
              danger
              icon={<BellOutlined />}
              loading={remindingId === 'ALL'}
              onClick={() => handleRemind()}
            >
              一键催交全部未交学院
            </Button>
          )
        }
        styles={{ body: { padding: data.unsubmittedColleges.length ? 0 : 24 } }}
      >
        {data.unsubmittedColleges.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="全部启用学院均已提交！"
          />
        ) : (
          <Table<UnsubmittedRow>
            rowKey="id"
            columns={unsubmittedColumns}
            dataSource={data.unsubmittedColleges}
            pagination={false}
          />
        )}
      </Card>

      <Card
        title={
          <span className="text-emerald-700 font-semibold">
            已提交学院名单（{data.submittedColleges.length} 院）
          </span>
        }
        styles={{ body: { padding: data.submittedColleges.length ? 0 : 24 } }}
      >
        {data.submittedColleges.length === 0 ? (
          <Empty description="暂无学院提交材料包" />
        ) : (
          <Table<SubmittedRow>
            rowKey={(r) => r.college.id}
            columns={submittedColumns}
            dataSource={data.submittedColleges}
            pagination={false}
            scroll={{ x: 860 }}
          />
        )}
      </Card>

      <Drawer
        title={
          previewTarget
            ? `${previewTarget.college.displayName} · ${previewTarget.submission.title}`
            : '在线预览'
        }
        open={Boolean(previewTarget)}
        onClose={() => setPreviewTarget(null)}
        size={1060}
        extra={
          previewTarget && (
            <Link href={`/library/${previewTarget.submission.id}`}>
              <Button size="small">在共享资料库打开</Button>
            </Link>
          )
        }
      >
        {previewTarget && (
          <DocumentPackageViewer
            submissionId={previewTarget.submission.id}
            files={previewTarget.submission.latestFiles}
            showPresence
          />
        )}
      </Drawer>
    </div>
  );
}
