'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Drawer,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  AuditOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  DownloadOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FileZipOutlined,
  FolderAddOutlined,
  ReloadOutlined,
  ScheduleOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import {
  APPROVAL_ACTION_LABELS,
  formatFileSize,
  SUBMISSION_STATUS_META,
} from '@/lib/constants';
import type { CategoryTreeNode } from '@/lib/categories';
import CategoryTreePanel from '@/components/CategoryTreePanel';
import CategoryTreeSelect from '@/components/CategoryTreeSelect';
import PageHeader from '@/components/PageHeader';
import StatusTag from '@/components/StatusTag';
import DocumentPackageViewer from '@/components/viewer/DocumentPackageViewer';

interface AdminSubmissionItem {
  id: string;
  title: string;
  description: string | null;
  handlerName: string;
  status: string;
  isLocked: boolean;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  categoryId: string;
  categoryPath: string;
  task: { id: string; title: string } | null;
  collegeUser: {
    id: string;
    username: string;
    displayName: string;
  };
  files: {
    id: string;
    originalName: string;
    ext: string;
    sizeBytes: number;
    version: number;
  }[];
  approvalLogs: {
    id: string;
    action: string;
    comment: string | null;
    createdAt: string;
    operator: {
      displayName: string;
    };
  }[];
  leaderAssignments?: {
    id: string;
    mode: string;
    isRead: boolean;
    decision: string;
    seniorUser: { displayName: string };
  }[];
}

interface AdminSubmissionDetail {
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
  task: { id: string; title: string } | null;
  collegeUser: {
    displayName: string;
  };
  files: {
    id: string;
    logicalFileKey: string;
    version: number;
    isLatest: boolean;
    originalName: string;
    ext: string;
    sizeBytes: number;
    uploadedByHandler: string;
    createdAt: string;
  }[];
  approvalLogs: {
    id: string;
    action: string;
    comment: string | null;
    version: number;
    createdAt: string;
    operator: {
      displayName: string;
      role: string;
    };
  }[];
}

interface CollegeOption {
  id: string;
  displayName: string;
}

interface TaskOption {
  id: string;
  title: string;
}

export default function AdminSubmissionsClient() {
  const { message } = App.useApp();
  const [items, setItems] = useState<AdminSubmissionItem[]>([]);
  const [colleges, setColleges] = useState<CollegeOption[]>([]);
  const [tasks, setTasks] = useState<TaskOption[]>([]);
  const [categoryTree, setCategoryTree] = useState<CategoryTreeNode[]>([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [collegeFilter, setCollegeFilter] = useState<string | undefined>();
  const [categoryFilter, setCategoryFilter] = useState<string | undefined>();
  const [taskFilter, setTaskFilter] = useState<string | undefined>();
  const [keyword, setKeyword] = useState('');

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const [moveModal, setMoveModal] = useState<{
    submissionIds: string[];
    titleLabel: string;
  } | null>(null);
  const [targetCategoryId, setTargetCategoryId] = useState<string | undefined>();
  const [movingCategory, setMovingCategory] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<AdminSubmissionDetail | null>(null);

  const [reviewModal, setReviewModal] = useState<{
    id: string;
    title: string;
    decision: 'APPROVE' | 'REJECT';
  } | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const loadMeta = useCallback(async () => {
    try {
      const [colRes, catRes, taskRes] = await Promise.all([
        apiFetch<{ colleges: CollegeOption[] }>('/api/colleges'),
        apiFetch<{ tree: CategoryTreeNode[] }>('/api/categories'),
        apiFetch<{ tasks: TaskOption[] }>('/api/tasks/options'),
      ]);
      setColleges(colRes.colleges);
      setCategoryTree(catRes.tree);
      setTasks(taskRes.tasks);
    } catch {
      // handled gracefully
    }
  }, []);

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter && statusFilter !== 'ALL') params.set('status', statusFilter);
      if (collegeFilter) params.set('collegeUserId', collegeFilter);
      if (categoryFilter) params.set('categoryId', categoryFilter);
      if (taskFilter) params.set('taskId', taskFilter);
      if (keyword.trim()) params.set('q', keyword.trim());

      const res = await apiFetch<{ submissions: AdminSubmissionItem[] }>(
        `/api/admin/submissions?${params.toString()}`
      );
      setItems(res.submissions);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载材料列表失败');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, collegeFilter, categoryFilter, taskFilter, keyword, message]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  const openDetailDrawer = async (id: string) => {
    setDrawerOpen(true);
    setDetailLoading(true);
    try {
      const res = await apiFetch<{ submission: AdminSubmissionDetail }>(
        `/api/submissions/${id}`
      );
      setDetail(res.submission);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载详情失败');
    } finally {
      setDetailLoading(false);
    }
  };

  const openReviewModal = (
    item: { id: string; title: string },
    decision: 'APPROVE' | 'REJECT'
  ) => {
    setReviewComment('');
    setReviewModal({ id: item.id, title: item.title, decision });
  };

  const handleReviewSubmit = async () => {
    if (!reviewModal) return;
    if (reviewModal.decision === 'REJECT' && !reviewComment.trim()) {
      message.warning('驳回修改必须填写具体的修改意见');
      return;
    }

    setReviewSubmitting(true);
    try {
      await apiFetch(`/api/admin/submissions/${reviewModal.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision: reviewModal.decision,
          comment: reviewComment.trim(),
        }),
      });
      message.success(
        reviewModal.decision === 'APPROVE'
          ? '已审批通过并锁定材料包'
          : '已驳回，等待学院修改重传'
      );
      const reviewedId = reviewModal.id;
      setReviewModal(null);
      loadSubmissions();
      if (drawerOpen && detail?.id === reviewedId) {
        openDetailDrawer(reviewedId);
      }
    } catch (err) {
      message.error(err instanceof Error ? err.message : '审批失败');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const openMoveModal = (submissionIds: string[], titleLabel: string) => {
    setTargetCategoryId(undefined);
    setMoveModal({ submissionIds, titleLabel });
  };

  const handleMoveSubmit = async () => {
    if (!moveModal || !targetCategoryId) {
      message.warning('请选择目标归档目录');
      return;
    }
    setMovingCategory(true);
    try {
      const res = await apiFetch<{ movedCount: number; targetPath: string }>(
        '/api/admin/submissions/move-category',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            submissionIds: moveModal.submissionIds,
            targetCategoryId,
          }),
        }
      );
      message.success(`已将 ${res.movedCount} 份材料移动至「${res.targetPath}」`);
      setMoveModal(null);
      setSelectedRowKeys([]);
      loadSubmissions();
      loadMeta();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '移动归档失败');
    } finally {
      setMovingCategory(false);
    }
  };

  const selectedIdStrings = selectedRowKeys.map(String);

  const buildFilterQueryString = () => {
    const params = new URLSearchParams();
    if (statusFilter && statusFilter !== 'ALL') params.set('status', statusFilter);
    if (collegeFilter) params.set('collegeUserId', collegeFilter);
    if (categoryFilter) params.set('categoryId', categoryFilter);
    if (taskFilter) params.set('taskId', taskFilter);
    if (keyword.trim()) params.set('q', keyword.trim());
    return params.toString();
  };

  const columns: ColumnsType<AdminSubmissionItem> = [
    {
      title: '材料包标题',
      dataIndex: 'title',
      key: 'title',
      render: (title: string, record) => (
        <div className="space-y-1">
          <Link
            href={`/admin/submissions/${record.id}`}
            className="font-semibold text-slate-800 hover:text-blue-700 transition-colors"
          >
            {title}
          </Link>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
              {record.categoryPath}
            </span>
            <span>· v{record.currentVersion}</span>
            <span>· {record.files.length} 份文件</span>
            {record.task && (
              <Tag icon={<ScheduleOutlined />} color="cyan" style={{ marginInlineEnd: 0 }}>
                {record.task.title}
              </Tag>
            )}
          </div>
          {record.leaderAssignments && record.leaderAssignments.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {record.leaderAssignments.map((a) => (
                <Tag
                  key={a.id}
                  color={
                    a.mode === 'VIEW'
                      ? a.isRead
                        ? 'green'
                        : 'default'
                      : a.decision === 'APPROVED'
                        ? 'green'
                        : a.decision === 'REJECTED'
                          ? 'red'
                          : 'orange'
                  }
                  style={{ fontSize: 11, marginInlineEnd: 0 }}
                >
                  {a.seniorUser.displayName}：
                  {a.mode === 'VIEW'
                    ? a.isRead
                      ? '已阅'
                      : '待阅'
                    : a.decision === 'APPROVED'
                      ? '已同意'
                      : a.decision === 'REJECTED'
                        ? '已退回'
                        : a.decision === 'SKIPPED'
                          ? '无需再签'
                          : '待签'}
                </Tag>
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      title: '上报学院',
      key: 'college',
      width: 165,
      render: (_, record) => record.collegeUser.displayName,
    },
    {
      title: '经办老师',
      dataIndex: 'handlerName',
      key: 'handlerName',
      width: 100,
    },
    {
      title: '状态与锁定',
      key: 'status',
      width: 180,
      render: (_, record) => (
        <StatusTag status={record.status} isLocked={record.isLocked} />
      ),
    },
    {
      title: '最近更新',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      width: 160,
      render: (val: string) => new Date(val).toLocaleString('zh-CN'),
    },
    {
      title: '操作',
      key: 'actions',
      width: 390,
      render: (_, record) => (
        <Space size="small" wrap>
          <Link href={`/admin/submissions/${record.id}`}>
            <Button size="small" type="primary" icon={<AuditOutlined />}>
              同屏初审
            </Button>
          </Link>
          <Button
            size="small"
            icon={<EyeOutlined />}
            onClick={() => openDetailDrawer(record.id)}
          >
            快览
          </Button>
          <Button
            size="small"
            icon={<FolderAddOutlined />}
            onClick={() => openMoveModal([record.id], record.title)}
          >
            归档
          </Button>
          {record.status !== 'WITHDRAWN' && (
            <>
              <Button
                size="small"
                type="primary"
                ghost
                icon={<CheckCircleOutlined />}
                disabled={record.isLocked && record.status === 'ADMIN_APPROVED'}
                onClick={() => openReviewModal(record, 'APPROVE')}
              >
                通过
              </Button>
              <Button
                size="small"
                danger
                icon={<CloseCircleOutlined />}
                onClick={() => openReviewModal(record, 'REJECT')}
              >
                驳回
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<AuditOutlined />}
        title="行政材料初审与归档整理控制台"
        subtitle="支持左侧目录树汇总筛选、免下载在线同屏审阅、审批通过/驳回重传、批量移动归档目录及批量打包下载"
        extra={
          <>
            <a
              href={`/api/admin/submissions/export-excel?${buildFilterQueryString()}`}
            >
              <Button icon={<FileExcelOutlined />}>
                导出《审批与呈阅汇总台账》.xlsx
              </Button>
            </a>
            <Button icon={<ReloadOutlined />} onClick={loadSubmissions}>
              刷新列表
            </Button>
          </>
        }
      />

      <div className="flex flex-col lg:flex-row gap-4 items-start">
        <CategoryTreePanel
          tree={categoryTree}
          selectedCategoryId={categoryFilter}
          onSelect={setCategoryFilter}
        />

        <div className="flex-1 min-w-0 w-full space-y-4">
          <Card size="small">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <Input
                allowClear
                prefix={<SearchOutlined className="text-slate-400" />}
                placeholder="搜标题、说明、文件名、经办人、学院"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onPressEnter={loadSubmissions}
              />
              <Select
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'ALL', label: '全部状态' },
                  ...Object.entries(SUBMISSION_STATUS_META).map(([k, v]) => ({
                    value: k,
                    label: v.label,
                  })),
                ]}
              />
              <Select
                allowClear
                placeholder="按学院筛选"
                value={collegeFilter}
                onChange={setCollegeFilter}
                options={colleges.map((c) => ({
                  value: c.id,
                  label: c.displayName,
                }))}
              />
              <Select
                allowClear
                placeholder="按专项收集任务筛选"
                value={taskFilter}
                onChange={setTaskFilter}
                options={tasks.map((t) => ({
                  value: t.id,
                  label: t.title,
                }))}
              />
            </div>
          </Card>

          {selectedIdStrings.length > 0 && (
            <div className="bg-blue-50/90 border border-blue-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-blue-900 font-medium flex items-center gap-2">
                <span>已勾选 {selectedIdStrings.length} 份材料包</span>
                <Button
                  type="link"
                  size="small"
                  onClick={() => setSelectedRowKeys([])}
                >
                  取消选择
                </Button>
              </div>
              <Space wrap>
                <Button
                  size="small"
                  icon={<FolderAddOutlined />}
                  onClick={() =>
                    openMoveModal(
                      selectedIdStrings,
                      `已选 ${selectedIdStrings.length} 份材料包`
                    )
                  }
                >
                  批量移动归档（{selectedIdStrings.length}）
                </Button>
                <a
                  href={`/api/admin/submissions/download-zip?ids=${encodeURIComponent(
                    selectedIdStrings.join(',')
                  )}`}
                >
                  <Button size="small" type="primary" icon={<FileZipOutlined />}>
                    批量归档打包下载（{selectedIdStrings.length}）
                  </Button>
                </a>
              </Space>
            </div>
          )}

          <Card className="overflow-hidden" styles={{ body: { padding: 0 } }}>
            <Table<AdminSubmissionItem>
              rowKey="id"
              loading={loading}
              columns={columns}
              dataSource={items}
              rowSelection={{
                selectedRowKeys,
                onChange: setSelectedRowKeys,
              }}
              pagination={{ pageSize: 10, showSizeChanger: false }}
              scroll={{ x: 1020 }}
            />
          </Card>
        </div>
      </div>

      <Drawer
        title={detail ? `在线审阅材料包：${detail.title}` : '材料详情'}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        size={1060}
        loading={detailLoading}
        extra={
          detail &&
          detail.status !== 'WITHDRAWN' && (
            <Space wrap>
              <Link href={`/library/${detail.id}`}>
                <Button size="small">独立全屏页面</Button>
              </Link>
              <Button
                size="small"
                type="primary"
                icon={<CheckCircleOutlined />}
                disabled={detail.isLocked && detail.status === 'ADMIN_APPROVED'}
                onClick={() => openReviewModal(detail, 'APPROVE')}
              >
                审批通过
              </Button>
              <Button
                size="small"
                danger
                icon={<CloseCircleOutlined />}
                onClick={() => openReviewModal(detail, 'REJECT')}
              >
                驳回
              </Button>
            </Space>
          )
        }
      >
        {detail && (
          <div className="space-y-5">
            {detail.status === 'WITHDRAWN' && (
              <Alert
                type="warning"
                showIcon
                title="该材料包已被上报学院主动撤回，现已从全员共享资料库下架。"
              />
            )}
            <Descriptions column={{ xs: 1, sm: 2, md: 3 }} bordered size="small">
              <Descriptions.Item label="上报学院">
                {detail.collegeUser.displayName}
              </Descriptions.Item>
              <Descriptions.Item label="经办老师">
                {detail.handlerName}
              </Descriptions.Item>
              <Descriptions.Item label="归档目录">
                {detail.categoryPath}
              </Descriptions.Item>
              <Descriptions.Item label="当前版本">
                v{detail.currentVersion}
              </Descriptions.Item>
              <Descriptions.Item label="当前状态">
                <StatusTag status={detail.status} isLocked={detail.isLocked} />
              </Descriptions.Item>
              <Descriptions.Item label="来源任务">
                {detail.task ? detail.task.title : '学院日常自主上报'}
              </Descriptions.Item>
              {detail.description && (
                <Descriptions.Item label="补充说明" span="filled">
                  {detail.description}
                </Descriptions.Item>
              )}
            </Descriptions>

            <DocumentPackageViewer
              submissionId={detail.id}
              files={detail.files.filter((f) => f.isLatest)}
              showPresence={detail.status !== 'WITHDRAWN'}
            />

            {detail.files.some((f) => !f.isLatest) && (
              <div>
                <Typography.Title level={5}>
                  被替换/移除的历史文件（仅本院/行政/领导可见）
                </Typography.Title>
                <div className="space-y-2">
                  {detail.files
                    .filter((f) => !f.isLatest)
                    .map((file) => (
                      <div
                        key={file.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-dashed border-slate-300 bg-white"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-600 truncate">
                            {file.originalName}（v{file.version} 历史版本）
                          </div>
                          <div className="text-xs text-slate-400">
                            {formatFileSize(file.sizeBytes)} ·{' '}
                            {new Date(file.createdAt).toLocaleString('zh-CN')}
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
              </div>
            )}

            <div>
              <Typography.Title level={5}>流转与审批日志</Typography.Title>
              <Timeline
                items={detail.approvalLogs.map((log) => ({
                  color:
                    log.action === 'ADMIN_APPROVE'
                      ? 'green'
                      : log.action === 'ADMIN_REJECT' || log.action === 'ADMIN_UNLOCK'
                        ? 'red'
                        : 'blue',
                  content: (
                    <div>
                      <div className="text-sm font-medium text-slate-800">
                        {APPROVAL_ACTION_LABELS[log.action] || log.action}
                        <Tag className="ml-2">v{log.version}</Tag>
                      </div>
                      <div className="text-xs text-slate-500">
                        {log.operator.displayName} ·{' '}
                        {new Date(log.createdAt).toLocaleString('zh-CN')}
                      </div>
                      {log.comment && (
                        <div className="text-xs text-slate-700 mt-1 bg-slate-50 p-2 rounded border border-slate-100">
                          {log.comment}
                        </div>
                      )}
                    </div>
                  ),
                }))}
              />
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        title={`移动归档目录：${moveModal?.titleLabel || ''}`}
        open={Boolean(moveModal)}
        onCancel={() => setMoveModal(null)}
        onOk={handleMoveSubmit}
        confirmLoading={movingCategory}
        okText="确认移动"
        destroyOnHidden
      >
        <div className="space-y-3">
          <Typography.Text type="secondary" className="block text-xs">
            选择目标分类目录后，所选材料包将立即归入该目录并在流转日志中记录归档调整。
          </Typography.Text>
          <CategoryTreeSelect
            tree={categoryTree}
            value={targetCategoryId}
            onChange={setTargetCategoryId}
            placeholder="请选择目标归档分类目录"
            allowClear={false}
          />
        </div>
      </Modal>

      <Modal
        title={
          reviewModal?.decision === 'APPROVE'
            ? `审批通过并锁定：${reviewModal.title}`
            : `驳回材料（退回重传）：${reviewModal?.title || ''}`
        }
        open={Boolean(reviewModal)}
        onCancel={() => setReviewModal(null)}
        onOk={handleReviewSubmit}
        confirmLoading={reviewSubmitting}
        okText={reviewModal?.decision === 'APPROVE' ? '确认通过并锁定' : '确认驳回'}
        okButtonProps={{
          danger: reviewModal?.decision === 'REJECT',
        }}
        destroyOnHidden
      >
        <div className="space-y-3">
          {reviewModal?.decision === 'APPROVE' ? (
            <Alert
              type="success"
              showIcon
              title="通过后该材料包将置为“行政审批通过”并锁定（isLocked = true），学院端无法再单方面撤回或修改文件。"
            />
          ) : (
            <Alert
              type="warning"
              showIcon
              title="驳回后该材料包将置为“已驳回待修改”，若已呈送领导则同步终止本轮指派，学院端可局部替换文件后重新提交。"
            />
          )}
          <div>
            <div className="text-sm font-medium mb-1">
              {reviewModal?.decision === 'APPROVE'
                ? '初审备注（选填）'
                : '驳回修改意见（必填）'}
            </div>
            <Input.TextArea
              rows={4}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder={
                reviewModal?.decision === 'APPROVE'
                  ? '可填写审核通过意见，留空将使用默认通过备注'
                  : '请填写驳回原因及修改要求'
              }
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
