'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  App,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Progress,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BarChartOutlined,
  EditOutlined,
  PlusOutlined,
  PoweroffOutlined,
  ReloadOutlined,
  ScheduleOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import type { CategoryTreeNode } from '@/lib/categories';
import CategoryTreeSelect from '@/components/CategoryTreeSelect';
import PageHeader from '@/components/PageHeader';

interface AdminTaskRow {
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  categoryPath: string;
  deadline: string | null;
  status: 'OPEN' | 'CLOSED';
  createdAt: string;
  totalColleges: number;
  submittedCount: number;
  unsubmittedCount: number;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export default function AdminTasksClient() {
  const { message } = App.useApp();
  const [tasks, setTasks] = useState<AdminTaskRow[]>([]);
  const [categoryTree, setCategoryTree] = useState<CategoryTreeNode[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<AdminTaskRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tasksRes, catRes] = await Promise.all([
        apiFetch<{ tasks: AdminTaskRow[] }>('/api/admin/tasks'),
        apiFetch<{ tree: CategoryTreeNode[] }>('/api/categories'),
      ]);
      setTasks(tasksRes.tasks);
      setCategoryTree(catRes.tree);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载专项任务失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditingTask(null);
    form.resetFields();
    setModalOpen(true);
  };

  const openEditModal = (task: AdminTaskRow) => {
    setEditingTask(task);
    form.setFieldsValue({
      title: task.title,
      description: task.description || '',
      categoryId: task.categoryId || undefined,
      deadlineLocal: toDatetimeLocalValue(task.deadline),
    });
    setModalOpen(true);
  };

  const handleSubmit = async (values: {
    title: string;
    description?: string;
    categoryId: string;
    deadlineLocal?: string;
  }) => {
    setSubmitting(true);
    const deadlineIso = values.deadlineLocal
      ? new Date(values.deadlineLocal).toISOString()
      : null;

    try {
      if (editingTask) {
        await apiFetch(`/api/admin/tasks/${editingTask.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: values.title,
            description: values.description || '',
            categoryId: values.categoryId,
            deadline: deadlineIso,
          }),
        });
        message.success('专项收集任务已更新');
      } else {
        await apiFetch('/api/admin/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: values.title,
            description: values.description || '',
            categoryId: values.categoryId,
            deadline: deadlineIso,
          }),
        });
        message.success('专项收集任务已发布，并已向全部启用学院推送站内通知');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (task: AdminTaskRow) => {
    const nextStatus = task.status === 'OPEN' ? 'CLOSED' : 'OPEN';
    try {
      await apiFetch(`/api/admin/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      message.success(
        nextStatus === 'CLOSED' ? '任务已关闭截止' : '任务已重新开启收集'
      );
      loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '状态切换失败');
    }
  };

  const columns: ColumnsType<AdminTaskRow> = [
    {
      title: '专项收集任务',
      key: 'title',
      render: (_, record) => (
        <div className="space-y-1">
          <div className="font-semibold text-slate-900">
            <Link
              href={`/admin/tasks/${record.id}`}
              className="text-blue-800 hover:underline"
            >
              {record.title}
            </Link>
          </div>
          <div className="text-xs text-slate-500">
            自动归档目录：<Tag>{record.categoryPath}</Tag>
            {record.deadline && (
              <span>
                · 截止：{new Date(record.deadline).toLocaleString('zh-CN')}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 110,
      render: (status: string) =>
        status === 'OPEN' ? (
          <Tag color="green">收集中</Tag>
        ) : (
          <Tag color="default">已截止关闭</Tag>
        ),
    },
    {
      title: '学院提交进度',
      key: 'progress',
      width: 240,
      render: (_, record) => {
        const pct =
          record.totalColleges > 0
            ? Math.round((record.submittedCount / record.totalColleges) * 100)
            : 0;
        return (
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-emerald-700 font-medium">
                已交 {record.submittedCount} / {record.totalColleges} 院
              </span>
              {record.unsubmittedCount > 0 && (
                <span className="text-red-600 font-medium">
                  未交 {record.unsubmittedCount} 院
                </span>
              )}
            </div>
            <Progress
              percent={pct}
              size="small"
              status={pct === 100 ? 'success' : 'active'}
            />
          </div>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 300,
      render: (_, record) => (
        <Space size="small" wrap>
          <Link href={`/admin/tasks/${record.id}`}>
            <Button size="small" type="primary" icon={<BarChartOutlined />}>
              统计与催交
            </Button>
          </Link>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => openEditModal(record)}
          >
            编辑
          </Button>
          <Button
            size="small"
            danger={record.status === 'OPEN'}
            icon={<PoweroffOutlined />}
            onClick={() => handleToggleStatus(record)}
          >
            {record.status === 'OPEN' ? '关闭' : '重开'}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<ScheduleOutlined />}
        title="专项收集任务管理"
        subtitle="发布面向各学院的命题材料收集任务，系统自动比对已交/未交学院名单并支持一键站内催交"
        extra={
          <>
            <Button icon={<ReloadOutlined />} onClick={loadData}>
              刷新
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={openCreateModal}
            >
              发布专项收集任务
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden" styles={{ body: { padding: 0 } }}>
        <Table<AdminTaskRow>
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={tasks}
          pagination={{ pageSize: 10, showSizeChanger: false }}
          scroll={{ x: 880 }}
        />
      </Card>

      <Modal
        title={editingTask ? '编辑专项收集任务' : '发布专项收集任务'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={submitting}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Form.Item
            label="任务标题"
            name="title"
            rules={[{ required: true, message: '请输入专项任务标题' }]}
          >
            <Input placeholder="例如：2026年春季学期课程思政示范课申报" />
          </Form.Item>
          <Form.Item
            label="指定自动归档目录"
            name="categoryId"
            rules={[{ required: true, message: '请选择目标归档目录' }]}
            extra="学院响应此任务上传的材料包将自动归入该目录"
          >
            <CategoryTreeSelect tree={categoryTree} allowClear={false} />
          </Form.Item>
          <Form.Item label="截止时间（选填）" name="deadlineLocal">
            <Input type="datetime-local" />
          </Form.Item>
          <Form.Item label="任务要求与报送说明（选填）" name="description">
            <Input.TextArea
              rows={3}
              placeholder="请明确材料清单格式、签章要求等注意事项"
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
