'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  App,
  Button,
  Card,
  Col,
  Input,
  Popconfirm,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloudUploadOutlined,
  ExclamationCircleOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
  RollbackOutlined,
  SearchOutlined,
  SettingOutlined,
  SolutionOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import { SUBMISSION_STATUS_META } from '@/lib/constants';
import StatusTag from '@/components/StatusTag';
import FileTypeIcon from '@/components/FileTypeIcon';
import PageHeader from '@/components/PageHeader';

interface CollegeSubmissionRow {
  id: string;
  title: string;
  handlerName: string;
  status: string;
  isLocked: boolean;
  currentVersion: number;
  updatedAt: string;
  categoryPath: string;
  files: {
    id: string;
    originalName: string;
    ext: string;
    sizeBytes: number;
  }[];
  approvalLogs: {
    action: string;
    comment: string | null;
    createdAt: string;
  }[];
}

export default function CollegeSubmissionsClient() {
  const { message } = App.useApp();
  const [rows, setRows] = useState<CollegeSubmissionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [keyword, setKeyword] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter && statusFilter !== 'ALL') {
        params.set('status', statusFilter);
      }
      if (keyword.trim()) {
        params.set('q', keyword.trim());
      }
      const res = await apiFetch<{ submissions: CollegeSubmissionRow[] }>(
        `/api/college/submissions?${params.toString()}`
      );
      setRows(res.submissions);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载申报记录失败');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, keyword, message]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const active = rows.filter((r) => r.status !== 'WITHDRAWN');
    const inReview = active.filter((r) =>
      ['PENDING_ADMIN', 'SENT_FOR_VIEW', 'SENT_FOR_SIGN', 'RETURNED_BY_SENIOR'].includes(
        r.status
      )
    ).length;
    const completed = active.filter((r) =>
      ['ADMIN_APPROVED', 'COMPLETED'].includes(r.status)
    ).length;
    const rejected = active.filter((r) => r.status === 'REJECTED').length;
    return {
      total: active.length,
      inReview,
      completed,
      rejected,
    };
  }, [rows]);

  const handleWithdraw = async (id: string) => {
    try {
      await apiFetch(`/api/submissions/${id}/withdraw`, { method: 'POST' });
      message.success('已一键撤回，该材料包已从全员共享资料库下架');
      loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '撤回失败');
    }
  };

  const columns: ColumnsType<CollegeSubmissionRow> = [
    {
      title: '材料包信息',
      key: 'title',
      render: (_, record) => {
        const latestLog = record.approvalLogs[0];
        return (
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-900">
              <Link
                href={`/college/submissions/${record.id}`}
                className="text-blue-700 hover:text-blue-600 hover:underline transition-colors text-[14px]"
              >
                {record.title}
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              <Tag style={{ marginInlineEnd: 0 }}>{record.categoryPath}</Tag>
              <span>当前版本 v{record.currentVersion}</span>
              <span>·</span>
              <span>有效文件 {record.files.length} 份</span>
            </div>
            {record.status === 'REJECTED' && latestLog?.comment && (
              <div className="text-xs text-red-700 bg-red-50/90 px-2.5 py-1.5 rounded-md border border-red-200/80">
                <span className="font-medium">驳回修改意见：</span>
                {latestLog.comment}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '经办老师',
      dataIndex: 'handlerName',
      key: 'handlerName',
      width: 115,
      render: (name: string) => (
        <span className="text-slate-700 font-medium text-[13px] whitespace-nowrap">
          {name}
        </span>
      ),
    },
    {
      title: '当前状态',
      key: 'status',
      width: 185,
      render: (_, record) => (
        <StatusTag status={record.status} isLocked={record.isLocked} />
      ),
    },
    {
      title: '文件清单',
      key: 'files',
      width: 260,
      render: (_, record) => (
        <div className="flex flex-wrap gap-1.5">
          {record.files.slice(0, 3).map((f) => (
            <span
              key={f.id}
              className="inline-flex items-center gap-1.5 max-w-[220px] px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200/80 text-xs text-slate-700"
            >
              <FileTypeIcon ext={f.ext} size={13} />
              <span className="truncate">{f.originalName}</span>
            </span>
          ))}
          {record.files.length > 3 && (
            <Tag style={{ marginInlineEnd: 0 }}>+{record.files.length - 3} 份</Tag>
          )}
        </div>
      ),
    },
    {
      title: '更新时间',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 165,
      render: (val: string) => (
        <span className="text-xs text-slate-500">
          {new Date(val).toLocaleString('zh-CN')}
        </span>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 240,
      render: (_, record) => {
        const canModify = !record.isLocked && record.status !== 'WITHDRAWN';
        return (
          <Space size="small" wrap>
            <Link href={`/college/submissions/${record.id}`}>
              <Button size="small" type="primary" ghost icon={<SettingOutlined />}>
                {canModify ? '管理 / 替换' : '查看详情'}
              </Button>
            </Link>
            {record.status !== 'WITHDRAWN' && (
              <Link href={`/library/${record.id}`}>
                <Button size="small" icon={<FolderOpenOutlined />}>
                  共享库
                </Button>
              </Link>
            )}
            {canModify && (
              <Popconfirm
                title="确认一键撤回该材料包？"
                description="撤回后将立即从全员共享资料库下架。"
                onConfirm={() => handleWithdraw(record.id)}
                okText="确认撤回"
                cancelText="取消"
                okButtonProps={{ danger: true }}
              >
                <Button size="small" danger icon={<RollbackOutlined />}>
                  撤回
                </Button>
              </Popconfirm>
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<SolutionOutlined />}
        title="本院申报材料管理"
        subtitle="查看本院已提交材料实时进度、驳回修改意见，并在行政审批锁定前执行一键撤回或局部文件替换"
        extra={
          <>
            <Button icon={<ReloadOutlined />} onClick={loadData}>
              刷新
            </Button>
            <Link href="/college/upload">
              <Button type="primary" icon={<CloudUploadOutlined />}>
                新建材料包上报
              </Button>
            </Link>
          </>
        }
      />

      <Row gutter={[14, 14]}>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-slate-200/90">
            <Statistic
              title="有效上报总数"
              value={stats.total}
              prefix={<FolderOpenOutlined className="text-blue-600 mr-1" />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-blue-100 bg-blue-50/25">
            <Statistic
              title="审阅/流转中"
              value={stats.inReview}
              prefix={<ClockCircleOutlined className="text-blue-600 mr-1" />}
              styles={{ content: { color: '#1d4ed8' } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-emerald-100 bg-emerald-50/25">
            <Statistic
              title="已审结归档"
              value={stats.completed}
              prefix={<CheckCircleOutlined className="text-emerald-600 mr-1" />}
              styles={{ content: { color: '#15803d' } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card
            size="small"
            className={
              stats.rejected > 0
                ? 'border-red-200 bg-red-50/35'
                : 'border-slate-200/90'
            }
          >
            <Statistic
              title="待修改重提"
              value={stats.rejected}
              prefix={
                <ExclamationCircleOutlined
                  className={
                    stats.rejected > 0 ? 'text-red-600 mr-1' : 'text-slate-400 mr-1'
                  }
                />
              }
              styles={{
                content: { color: stats.rejected > 0 ? '#dc2626' : '#475569' },
              }}
            />
          </Card>
        </Col>
      </Row>

      <Card size="small" styles={{ body: { padding: '14px 16px' } }}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input
            allowClear
            prefix={<SearchOutlined className="text-slate-400" />}
            placeholder="搜索标题、经办老师姓名..."
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={loadData}
          />
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'ALL', label: '全部流转状态' },
              ...Object.entries(SUBMISSION_STATUS_META).map(([k, v]) => ({
                value: k,
                label: v.label,
              })),
            ]}
          />
        </div>
      </Card>

      <Card
        className="overflow-hidden"
        styles={{ body: { padding: 0 } }}
      >
        <Table<CollegeSubmissionRow>
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={rows}
          pagination={{ pageSize: 10, showSizeChanger: false }}
          scroll={{ x: 960 }}
        />
      </Card>
    </div>
  );
}
