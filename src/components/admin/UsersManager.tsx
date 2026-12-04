'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BankOutlined,
  CheckCircleOutlined,
  CrownOutlined,
  DeleteOutlined,
  EditOutlined,
  KeyOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import { USER_ROLE_META, type UserRole } from '@/lib/constants';
import PageHeader from '@/components/PageHeader';

interface ManagedUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count: {
    submissions: number;
  };
}

export default function UsersManager() {
  const { message } = App.useApp();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ManagedUser | null>(null);
  const [resetTarget, setResetTarget] = useState<ManagedUser | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [createForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const [resetForm] = Form.useForm();

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ users: ManagedUser[] }>('/api/admin/users');
      setUsers(data.users);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载账号列表失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const stats = useMemo(() => {
    return {
      total: users.length,
      colleges: users.filter((u) => u.role === 'COLLEGE').length,
      seniors: users.filter((u) => u.role === 'SENIOR').length,
      active: users.filter((u) => u.isActive).length,
    };
  }, [users]);

  const handleCreate = async (values: {
    username: string;
    displayName: string;
    role: 'COLLEGE' | 'SENIOR';
    password: string;
  }) => {
    setSubmitting(true);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      message.success('账号创建成功');
      setCreateOpen(false);
      createForm.resetFields();
      loadUsers();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '创建失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (user: ManagedUser, checked: boolean) => {
    try {
      await apiFetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: checked }),
      });
      message.success(checked ? '已启用该账号' : '已停用该账号');
      loadUsers();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '状态切换失败');
    }
  };

  const handleEditSubmit = async (values: {
    displayName: string;
    role?: UserRole;
  }) => {
    if (!editTarget) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/users/${editTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: values.displayName,
          ...(editTarget.role !== 'ADMIN' ? { role: values.role } : {}),
        }),
      });
      message.success('账号信息已更新');
      setEditTarget(null);
      loadUsers();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '更新失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (values: { newPassword: string }) => {
    if (!resetTarget) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/users/${resetTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword: values.newPassword }),
      });
      message.success(`已重置 "${resetTarget.displayName}" 的登录密码`);
      setResetTarget(null);
      resetForm.resetFields();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '重置密码失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (user: ManagedUser) => {
    try {
      await apiFetch(`/api/admin/users/${user.id}`, { method: 'DELETE' });
      message.success('已删除账号');
      loadUsers();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '删除失败');
    }
  };

  const columns: ColumnsType<ManagedUser> = [
    {
      title: '登录账号',
      dataIndex: 'username',
      key: 'username',
      render: (val: string, record) => (
        <Space>
          <span className="font-mono font-medium text-slate-800">{val}</span>
          {record.role === 'ADMIN' && (
            <Tag icon={<SafetyOutlined />} color="purple">
              系统唯一中枢
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: '显示名称（学院 / 姓名）',
      dataIndex: 'displayName',
      key: 'displayName',
    },
    {
      title: '角色类型',
      dataIndex: 'role',
      key: 'role',
      render: (role: UserRole) => {
        const meta = USER_ROLE_META[role];
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: '启用状态',
      dataIndex: 'isActive',
      key: 'isActive',
      render: (active: boolean, record) => (
        <Tooltip
          title={
            record.role === 'ADMIN'
              ? '系统内置保护：禁止停用唯一行政老师账号'
              : active
                ? '点击停用此账号'
                : '点击启用此账号'
          }
        >
          <Switch
            checked={active}
            disabled={record.role === 'ADMIN'}
            checkedChildren="启用"
            unCheckedChildren="停用"
            onChange={(checked) => handleToggleActive(record, checked)}
          />
        </Tooltip>
      ),
    },
    {
      title: '已上报材料包',
      key: 'submissions',
      render: (_, record) =>
        record.role === 'COLLEGE' ? (
          <span>{record._count.submissions} 份</span>
        ) : (
          <span className="text-slate-400">-</span>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 260,
      render: (_, record) => (
        <Space size="small">
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => {
              setEditTarget(record);
              editForm.setFieldsValue({
                displayName: record.displayName,
                role: record.role,
              });
            }}
          >
            编辑
          </Button>
          <Button
            size="small"
            icon={<KeyOutlined />}
            onClick={() => {
              setResetTarget(record);
              resetForm.resetFields();
            }}
          >
            重置密码
          </Button>
          {record.role !== 'ADMIN' && (
            <Popconfirm
              title="确认删除此账号？"
              description="若该账号已有申报记录，请改用“停用账号”。"
              onConfirm={() => handleDelete(record)}
              okText="删除"
              cancelText="取消"
            >
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                disabled={record._count.submissions > 0}
              />
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<TeamOutlined />}
        title="账号维护面板"
        subtitle="统一维护各学院共享账号与院领导高级用户账号，全局仅允许存在 1 个行政老师账号"
        extra={
          <>
            <Button icon={<ReloadOutlined />} onClick={loadUsers}>
              刷新
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                createForm.resetFields();
                createForm.setFieldsValue({ role: 'COLLEGE' });
                setCreateOpen(true);
              }}
            >
              新增账号
            </Button>
          </>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-t-2 border-t-blue-600">
            <Statistic
              title="全站账号总数"
              value={stats.total}
              prefix={<TeamOutlined className="text-blue-600 mr-1" />}
              styles={{ content: { fontWeight: 700, color: '#0f172a' } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-t-2 border-t-indigo-500">
            <Statistic
              title="学院账号"
              value={stats.colleges}
              prefix={<BankOutlined className="text-indigo-600 mr-1" />}
              styles={{ content: { fontWeight: 700, color: '#1e3a8a' } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-t-2 border-t-amber-500">
            <Statistic
              title="院领导账号"
              value={stats.seniors}
              prefix={<CrownOutlined className="text-amber-600 mr-1" />}
              styles={{ content: { fontWeight: 700, color: '#b45309' } }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small" className="border-t-2 border-t-emerald-500">
            <Statistic
              title="当前启用账号"
              value={stats.active}
              prefix={<CheckCircleOutlined className="text-emerald-600 mr-1" />}
              styles={{ content: { fontWeight: 700, color: '#15803d' } }}
            />
          </Card>
        </Col>
      </Row>

      <Alert
        type="info"
        showIcon
        title="账号安全与并发规范：学院账号采用“一院一账号”，支持同院多位老师多设备同时登录；学院端不开放自行改密入口，密码统一由此面板重置。"
      />

      <Card className="overflow-hidden" styles={{ body: { padding: 0 } }}>
        <Table<ManagedUser>
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={users}
          pagination={false}
          scroll={{ x: 860 }}
        />
      </Card>

      <Modal
        title="新增平台账号"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => createForm.submit()}
        confirmLoading={submitting}
        destroyOnHidden
      >
        <Form form={createForm} layout="vertical" onFinish={handleCreate}>
          <Form.Item
            label="账号角色"
            name="role"
            rules={[{ required: true, message: '请选择账号角色' }]}
          >
            <Select
              options={[
                { value: 'COLLEGE', label: '学院账号（COLLEGE）- 支持多端并发' },
                { value: 'SENIOR', label: '高级用户 / 院领导（SENIOR）' },
              ]}
            />
          </Form.Item>
          <Form.Item
            label="登录账号（英文/数字）"
            name="username"
            rules={[
              { required: true, message: '请输入登录账号' },
              {
                pattern: /^[a-zA-Z0-9_.-]{3,32}$/,
                message: '需为 3~32 位字母、数字、下划线、点或中划线',
              },
            ]}
          >
            <Input placeholder="例如 math_college 或 dean_wang" />
          </Form.Item>
          <Form.Item
            label="显示名称（学院全称或领导姓名）"
            name="displayName"
            rules={[{ required: true, message: '请输入显示名称' }]}
          >
            <Input placeholder="例如 数学科学学院 或 王院长" />
          </Form.Item>
          <Form.Item
            label="初始密码"
            name="password"
            rules={[
              { required: true, message: '请设置初始密码' },
              { min: 6, message: '密码至少 6 位' },
            ]}
          >
            <Input.Password placeholder="不少于 6 位字符" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`编辑账号：${editTarget?.username || ''}`}
        open={Boolean(editTarget)}
        onCancel={() => setEditTarget(null)}
        onOk={() => editForm.submit()}
        confirmLoading={submitting}
        destroyOnHidden
      >
        <Form form={editForm} layout="vertical" onFinish={handleEditSubmit}>
          <Form.Item
            label="显示名称"
            name="displayName"
            rules={[{ required: true, message: '显示名称不能为空' }]}
          >
            <Input />
          </Form.Item>
          {editTarget?.role !== 'ADMIN' && (
            <Form.Item label="账号角色" name="role">
              <Select
                options={[
                  { value: 'COLLEGE', label: '学院账号（COLLEGE）' },
                  { value: 'SENIOR', label: '高级用户 / 院领导（SENIOR）' },
                ]}
              />
            </Form.Item>
          )}
        </Form>
      </Modal>

      <Modal
        title={`重置密码：${resetTarget?.displayName || ''}`}
        open={Boolean(resetTarget)}
        onCancel={() => setResetTarget(null)}
        onOk={() => resetForm.submit()}
        confirmLoading={submitting}
        destroyOnHidden
      >
        <Form form={resetForm} layout="vertical" onFinish={handleResetPassword}>
          <Form.Item
            label="新密码"
            name="newPassword"
            rules={[
              { required: true, message: '请输入新密码' },
              { min: 6, message: '密码至少 6 位' },
            ]}
          >
            <Input.Password placeholder="请输入至少 6 位新密码" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
