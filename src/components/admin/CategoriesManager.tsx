'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  App,
  Button,
  Card,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ApartmentOutlined,
  DeleteOutlined,
  EditOutlined,
  FolderAddOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import type { CategoryTreeNode } from '@/lib/categories';
import CategoryTreeSelect from '@/components/CategoryTreeSelect';
import PageHeader from '@/components/PageHeader';

interface FlatCategory {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  submissionCount: number;
}

export default function CategoriesManager() {
  const { message } = App.useApp();
  const [tree, setTree] = useState<CategoryTreeNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingNode, setEditingNode] = useState<CategoryTreeNode | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        tree: CategoryTreeNode[];
        flat: FlatCategory[];
      }>('/api/categories');
      setTree(data.tree);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载目录树失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const openCreateModal = (parentId?: string) => {
    setEditingNode(null);
    form.resetFields();
    form.setFieldsValue({
      parentId: parentId || undefined,
      sortOrder: 0,
    });
    setModalOpen(true);
  };

  const openEditModal = (node: CategoryTreeNode) => {
    setEditingNode(node);
    form.setFieldsValue({
      name: node.name,
      parentId: node.parentId || undefined,
      sortOrder: node.sortOrder,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (values: {
    name: string;
    parentId?: string;
    sortOrder?: number;
  }) => {
    setSubmitting(true);
    try {
      if (editingNode) {
        await apiFetch(`/api/admin/categories/${editingNode.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: values.name,
            parentId: values.parentId || null,
            sortOrder: values.sortOrder ?? 0,
          }),
        });
        message.success('目录已更新');
      } else {
        await apiFetch('/api/admin/categories', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: values.name,
            parentId: values.parentId || null,
            sortOrder: values.sortOrder ?? 0,
          }),
        });
        message.success('目录创建成功');
      }
      setModalOpen(false);
      loadCategories();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (node: CategoryTreeNode) => {
    try {
      await apiFetch(`/api/admin/categories/${node.id}`, {
        method: 'DELETE',
      });
      message.success('目录已删除');
      loadCategories();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '删除目录失败');
    }
  };

  const columns: ColumnsType<CategoryTreeNode> = [
    {
      title: '目录名称（树形层级）',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, record) => (
        <Space>
          <span className="font-medium text-slate-800">{name}</span>
          {!record.parentId && <Tag color="blue">一级目录</Tag>}
        </Space>
      ),
    },
    {
      title: '排序号',
      dataIndex: 'sortOrder',
      key: 'sortOrder',
      width: 100,
    },
    {
      title: '直接关联材料包',
      dataIndex: 'submissionCount',
      key: 'submissionCount',
      width: 150,
      render: (count?: number) => (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
          {count ?? 0} 份
        </span>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 280,
      render: (_, record) => (
        <Space size="small">
          <Button
            size="small"
            icon={<FolderAddOutlined />}
            onClick={() => openCreateModal(record.id)}
          >
            添加子目录
          </Button>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => openEditModal(record)}
          >
            编辑
          </Button>
          <Popconfirm
            title="确认删除该目录？"
            description="仅空目录且无子目录时可删除。"
            onConfirm={() => handleDelete(record)}
            okText="删除"
            cancelText="取消"
          >
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              disabled={
                record.children.length > 0 || (record.submissionCount ?? 0) > 0
              }
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<ApartmentOutlined />}
        title="全局归档目录管理"
        subtitle="统一规划并维护多级资料分类目录树，供学院上报归档与全站资料筛选使用"
        extra={
          <>
            <Button icon={<ReloadOutlined />} onClick={loadCategories}>
              刷新
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => openCreateModal()}
            >
              新增一级目录
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden" styles={{ body: { padding: 0 } }}>
        {tree.length === 0 && !loading ? (
          <div className="py-12">
            <Empty description="暂无分类目录，请点击右上角新增" />
          </div>
        ) : (
          <Table<CategoryTreeNode>
            rowKey="id"
            loading={loading}
            columns={columns}
            dataSource={tree}
            pagination={false}
            expandable={{ defaultExpandAllRows: true }}
            scroll={{ x: 760 }}
          />
        )}
      </Card>

      <Modal
        title={editingNode ? `编辑目录：${editingNode.name}` : '新增归档目录'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={submitting}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Form.Item
            label="目录名称"
            name="name"
            rules={[{ required: true, message: '请输入目录名称' }]}
          >
            <Input placeholder="例如 2026年度本科教学评估" />
          </Form.Item>
          <Form.Item label="上级目录（留空则为一级根目录）" name="parentId">
            <CategoryTreeSelect
              tree={tree}
              placeholder="作为一级根目录（不选上级）"
              allowClear
            />
          </Form.Item>
          <Form.Item label="排序权重（数字越小越靠前）" name="sortOrder">
            <InputNumber min={0} max={9999} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
