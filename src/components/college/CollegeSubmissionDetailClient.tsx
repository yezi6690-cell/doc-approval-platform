'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Tag,
  Timeline,
  Typography,
  Upload,
} from 'antd';
import type { UploadFile } from 'antd';
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  FilePdfOutlined,
  FolderOpenOutlined,
  InboxOutlined,
  LockOutlined,
  PlusOutlined,
  RollbackOutlined,
  ScheduleOutlined,
  SendOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import {
  APPROVAL_ACTION_LABELS,
  formatFileSize,
  validateUploadFile,
} from '@/lib/constants';
import type { CategoryTreeNode } from '@/lib/categories';
import type {
  SerializedApprovalLogItem,
  SerializedLeaderAssignmentItem,
} from '@/lib/submissions';
import CategoryTreeSelect from '@/components/CategoryTreeSelect';
import FileTypeIcon from '@/components/FileTypeIcon';
import StatusTag from '@/components/StatusTag';
import DocumentPackageViewer from '@/components/viewer/DocumentPackageViewer';
import SubmissionProgressTracker, {
  useSubmissionLiveSync,
} from '@/components/SubmissionProgressTracker';

interface SubmissionFileRecord {
  id: string;
  logicalFileKey: string;
  version: number;
  isLatest: boolean;
  originalName: string;
  ext: string;
  sizeBytes: number;
  uploadedByHandler: string;
  createdAt: string;
}

interface SubmissionDetail {
  id: string;
  title: string;
  description: string | null;
  handlerName: string;
  categoryId: string;
  categoryPath: string;
  task: { id: string; title: string } | null;
  status: string;
  isLocked: boolean;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  collegeUser: {
    id: string;
    displayName: string;
  };
  files: SubmissionFileRecord[];
  approvalLogs: SerializedApprovalLogItem[];
  leaderAssignments?: SerializedLeaderAssignmentItem[];
}

export default function CollegeSubmissionDetailClient({
  submissionId,
}: {
  submissionId: string;
}) {
  const { message } = App.useApp();
  const [submission, setSubmission] = useState<SubmissionDetail | null>(null);
  const [categoryTree, setCategoryTree] = useState<CategoryTreeNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [resubmitting, setResubmitting] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editForm] = Form.useForm();
  const [savingMeta, setSavingMeta] = useState(false);

  const [fileActionModal, setFileActionModal] = useState<{
    mode: 'REPLACE' | 'ADD';
    targetFile?: SubmissionFileRecord;
  } | null>(null);
  const [modalFileList, setModalFileList] = useState<UploadFile[]>([]);
  const [modalHandlerName, setModalHandlerName] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);

  const loadDetail = useCallback(async () => {
    try {
      const [subRes, catRes] = await Promise.all([
        apiFetch<{ submission: SubmissionDetail }>(
          `/api/submissions/${submissionId}`
        ),
        apiFetch<{ tree: CategoryTreeNode[] }>('/api/categories'),
      ]);
      setSubmission(subRes.submission);
      setCategoryTree(catRes.tree);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载材料包详情失败');
    } finally {
      setLoading(false);
    }
  }, [submissionId, message]);

  useEffect(() => {
    setLoading(true);
    loadDetail();
  }, [loadDetail]);

  // 实时免刷新同步审批/领导阅批进度
  useSubmissionLiveSync(submissionId, loadDetail);

  if (loading && !submission) {
    return <Card loading />;
  }

  if (!submission) {
    return (
      <Card>
        <Alert type="error" title="未找到该材料包或无权访问" showIcon />
      </Card>
    );
  }

  const canModify = !submission.isLocked && submission.status !== 'WITHDRAWN';
  const latestFiles = submission.files.filter((f) => f.isLatest);
  const historyFiles = submission.files.filter((f) => !f.isLatest);
  const latestRejectLog = submission.approvalLogs.find(
    (log) => log.action === 'ADMIN_REJECT' || log.action === 'ADMIN_UNLOCK'
  );

  const handleWithdraw = async () => {
    try {
      await apiFetch(`/api/submissions/${submission.id}/withdraw`, {
        method: 'POST',
      });
      message.success('材料包已撤回并从共享资料库下架');
      loadDetail();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '撤回失败');
    }
  };

  const handleResubmit = async () => {
    setResubmitting(true);
    try {
      await apiFetch(`/api/submissions/${submission.id}/resubmit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      message.success('已重新提交至行政老师审批队列，并发送站内待审通知');
      loadDetail();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '重提失败');
    } finally {
      setResubmitting(false);
    }
  };

  const handleEditMeta = async (values: {
    title: string;
    categoryId: string;
    handlerName: string;
    description?: string;
  }) => {
    setSavingMeta(true);
    try {
      await apiFetch(`/api/submissions/${submission.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      message.success('材料包信息已更新');
      setEditModalOpen(false);
      loadDetail();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '更新失败');
    } finally {
      setSavingMeta(false);
    }
  };

  const openFileActionModal = (
    mode: 'REPLACE' | 'ADD',
    targetFile?: SubmissionFileRecord
  ) => {
    setModalFileList([]);
    setModalHandlerName(submission.handlerName);
    setFileActionModal({ mode, targetFile });
  };

  const handleFileActionSubmit = async () => {
    if (!fileActionModal) return;
    const picked = modalFileList[0];
    const rawFile = picked
      ? picked.originFileObj ?? (picked as unknown as File)
      : null;
    if (!(rawFile instanceof File)) {
      message.warning('请先选择要上传的文件');
      return;
    }
    const validationError = validateUploadFile(rawFile.name, rawFile.size);
    if (validationError) {
      message.error(validationError);
      return;
    }
    if (!modalHandlerName.trim()) {
      message.warning('请填写本次操作的经办老师姓名');
      return;
    }

    const formData = new FormData();
    formData.append('mode', fileActionModal.mode);
    formData.append('handlerName', modalHandlerName.trim());
    if (fileActionModal.mode === 'REPLACE' && fileActionModal.targetFile) {
      formData.append(
        'logicalFileKey',
        fileActionModal.targetFile.logicalFileKey
      );
    }
    formData.append('file', rawFile);

    setUploadingFile(true);
    try {
      await apiFetch(`/api/submissions/${submission.id}/files`, {
        method: 'POST',
        body: formData,
      });
      message.success(
        fileActionModal.mode === 'REPLACE'
          ? '已局部替换文件并生成新版本记录'
          : '已补充上传新文件到当前材料包'
      );
      setFileActionModal(null);
      loadDetail();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '文件更新失败');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleRemoveFile = async (logicalFileKey: string) => {
    try {
      await apiFetch(
        `/api/submissions/${submission.id}/files/${logicalFileKey}`,
        { method: 'DELETE' }
      );
      message.success('已从当前生效版本中移除该文件（历史版本已留存）');
      loadDetail();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '移除文件失败');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          <Link href="/college/submissions">
            <Button icon={<ArrowLeftOutlined />}>返回列表</Button>
          </Link>
          <Typography.Title level={4} style={{ margin: 0, fontSize: 18 }}>
            {submission.title}
          </Typography.Title>
          <StatusTag status={submission.status} isLocked={submission.isLocked} />
          {submission.task && (
            <Tag icon={<ScheduleOutlined />} color="cyan">
              专项：{submission.task.title}
            </Tag>
          )}
        </Space>

        <Space wrap>
          <a href={`/api/submissions/${submission.id}/flow-sheet`}>
            <Button icon={<FilePdfOutlined />}>导出《审批/呈阅流转单》PDF</Button>
          </a>
          {submission.status !== 'WITHDRAWN' && (
            <Link href={`/library/${submission.id}`}>
              <Button icon={<FolderOpenOutlined />}>在共享库中查看</Button>
            </Link>
          )}
          {submission.status === 'REJECTED' && !submission.isLocked && (
            <Button
              type="primary"
              icon={<SendOutlined />}
              loading={resubmitting}
              onClick={handleResubmit}
            >
              修改完毕，重新提交审批
            </Button>
          )}
          {canModify && (
            <>
              <Button
                icon={<EditOutlined />}
                onClick={() => {
                  editForm.setFieldsValue({
                    title: submission.title,
                    categoryId: submission.categoryId,
                    handlerName: submission.handlerName,
                    description: submission.description || '',
                  });
                  setEditModalOpen(true);
                }}
              >
                修改基本信息
              </Button>
              <Popconfirm
                title="确认一键撤回材料包？"
                description="撤回后该材料包将立即从全员共享资料库下架。"
                onConfirm={handleWithdraw}
                okText="确认撤回"
                cancelText="取消"
                okButtonProps={{ danger: true }}
              >
                <Button danger icon={<RollbackOutlined />}>
                  一键撤回
                </Button>
              </Popconfirm>
            </>
          )}
        </Space>
      </div>

      {submission.isLocked && (
        <Alert
          type="info"
          showIcon
          icon={<LockOutlined />}
          title="材料包已锁定保护"
          description="行政老师已审批通过并锁定本材料包，本学院不可再单方面撤回、删除或修改文件。如确需更正，请联系行政老师执行“驳回”重传。"
        />
      )}

      {submission.status === 'WITHDRAWN' && (
        <Alert
          type="warning"
          showIcon
          title="材料包已主动撤回下架"
          description="该材料包当前已从全员共享资料库隐藏下架，仅留存本院历史申报记录。"
        />
      )}

      {submission.status === 'REJECTED' && (
        <Alert
          type="error"
          showIcon
          title="行政退回修改意见"
          description={
            <div className="space-y-2">
              <div className="font-medium">
                {latestRejectLog?.comment || '请核查并修正材料包文件。'}
              </div>
              <div className="text-xs text-slate-600">
                请在下方针对出错文件点击“替换此文件”进行局部重传、补充或移除附件（无需整包重传），全部修改完成后点击右侧“修改完毕，重新提交审批”。
              </div>
              <Button
                type="primary"
                size="small"
                icon={<CheckCircleOutlined />}
                loading={resubmitting}
                onClick={handleResubmit}
              >
                修改完毕，重新提交审批
              </Button>
            </div>
          }
        />
      )}

      {/* 快递级实时进度时间轴 */}
      <SubmissionProgressTracker
        status={submission.status}
        isLocked={submission.isLocked}
        createdAt={submission.createdAt}
        updatedAt={submission.updatedAt}
        approvalLogs={submission.approvalLogs}
        leaderAssignments={submission.leaderAssignments}
      />

      <Card title="材料包基本信息" size="small">
        <Descriptions column={{ xs: 1, sm: 2, md: 3 }} size="small" bordered>
          <Descriptions.Item label="上报学院">
            {submission.collegeUser.displayName}
          </Descriptions.Item>
          <Descriptions.Item label="当前经办老师">
            {submission.handlerName}
          </Descriptions.Item>
          <Descriptions.Item label="所属目录">
            {submission.categoryPath}
          </Descriptions.Item>
          <Descriptions.Item label="当前版本">
            v{submission.currentVersion}
          </Descriptions.Item>
          <Descriptions.Item label="首次提交时间">
            {new Date(submission.createdAt).toLocaleString('zh-CN')}
          </Descriptions.Item>
          <Descriptions.Item label="最近更新时间">
            {new Date(submission.updatedAt).toLocaleString('zh-CN')}
          </Descriptions.Item>
          {submission.description && (
            <Descriptions.Item label="补充说明" span="filled">
              {submission.description}
            </Descriptions.Item>
          )}
        </Descriptions>
      </Card>

      {/* 在线预览核对材料包文件 */}
      <DocumentPackageViewer
        submissionId={submission.id}
        files={latestFiles}
        historyFiles={historyFiles}
        showPresence={submission.status !== 'WITHDRAWN'}
      />

      <Card
        title={`文件版本操作区（当前有效 ${latestFiles.length} 份）`}
        extra={
          canModify && (
            <Button
              type="primary"
              size="small"
              icon={<PlusOutlined />}
              onClick={() => openFileActionModal('ADD')}
            >
              补充新附件
            </Button>
          )
        }
      >
        <div className="space-y-3">
          {latestFiles.map((file) => (
            <div
              key={file.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50/70"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileTypeIcon ext={file.ext} size={20} withBg />
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">
                    {file.originalName}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {formatFileSize(file.sizeBytes)} · v{file.version} · 经办人：
                    {file.uploadedByHandler} ·{' '}
                    {new Date(file.createdAt).toLocaleString('zh-CN')}
                  </div>
                </div>
              </div>

              <Space size="small">
                <a href={`/api/files/${file.id}/download`}>
                  <Button size="small" icon={<DownloadOutlined />}>
                    下载
                  </Button>
                </a>
                {canModify && (
                  <>
                    <Button
                      size="small"
                      type="primary"
                      ghost
                      icon={<SwapOutlined />}
                      onClick={() => openFileActionModal('REPLACE', file)}
                    >
                      替换此文件
                    </Button>
                    <Popconfirm
                      title="确认从材料包中移除此文件？"
                      description="历史记录仍会留存，但全员共享库中将不再展示该文件。"
                      onConfirm={() => handleRemoveFile(file.logicalFileKey)}
                      okText="移除"
                      cancelText="取消"
                    >
                      <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        disabled={latestFiles.length <= 1}
                      />
                    </Popconfirm>
                  </>
                )}
              </Space>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title={`历史被替换/移除文件（${historyFiles.length}）`}>
          {historyFiles.length === 0 ? (
            <Typography.Text type="secondary">
              暂无被替换的历史旧版本文件
            </Typography.Text>
          ) : (
            <div className="space-y-2">
              {historyFiles.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded border border-dashed border-slate-300"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileTypeIcon ext={file.ext} size={16} />
                    <div className="min-w-0">
                      <div className="text-sm text-slate-700 truncate">
                        {file.originalName}{' '}
                        <Tag className="ml-1">v{file.version}</Tag>
                      </div>
                      <div className="text-xs text-slate-400">
                        {formatFileSize(file.sizeBytes)} · {file.uploadedByHandler}{' '}
                        · {new Date(file.createdAt).toLocaleString('zh-CN')}
                      </div>
                    </div>
                  </div>
                  <a href={`/api/files/${file.id}/download`}>
                    <Button size="small" type="link">
                      下载旧版
                    </Button>
                  </a>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="操作与审批流转记录">
          <Timeline
            items={submission.approvalLogs.map((log) => ({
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
        </Card>
      </div>

      <Modal
        title="修改材料包基本信息"
        open={editModalOpen}
        onCancel={() => setEditModalOpen(false)}
        onOk={() => editForm.submit()}
        confirmLoading={savingMeta}
        destroyOnHidden
      >
        <Form form={editForm} layout="vertical" onFinish={handleEditMeta}>
          <Form.Item
            label="材料包标题"
            name="title"
            rules={[{ required: true, message: '请输入材料包标题' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            label="所属归档分类目录"
            name="categoryId"
            rules={[{ required: true, message: '请选择归档目录' }]}
          >
            <CategoryTreeSelect tree={categoryTree} allowClear={false} />
          </Form.Item>
          <Form.Item
            label="经办老师姓名"
            name="handlerName"
            rules={[{ required: true, message: '请填写经办老师姓名' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item label="补充说明" name="description">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={
          fileActionModal?.mode === 'REPLACE'
            ? `局部替换文件：${fileActionModal.targetFile?.originalName}`
            : '补充新附件到材料包'
        }
        open={Boolean(fileActionModal)}
        onCancel={() => setFileActionModal(null)}
        onOk={handleFileActionSubmit}
        confirmLoading={uploadingFile}
        okText="确认上传"
        destroyOnHidden
      >
        <div className="space-y-4">
          {fileActionModal?.mode === 'REPLACE' && (
            <Alert
              type="info"
              showIcon
              title="替换后旧版本文件将自动归入历史记录，全员共享资料库将即刻切换为此次上传的新文件。"
            />
          )}
          <div>
            <div className="text-sm font-medium mb-1">本次经办老师姓名</div>
            <Input
              value={modalHandlerName}
              onChange={(e) => setModalHandlerName(e.target.value)}
              placeholder="请填写经办老师姓名"
            />
          </div>
          <div>
            <div className="text-sm font-medium mb-1">选择文件（单文件 ≤ 100MB）</div>
            <Upload.Dragger
              maxCount={1}
              fileList={modalFileList}
              beforeUpload={(file) => {
                const err = validateUploadFile(file.name, file.size);
                if (err) {
                  message.error(err);
                  return Upload.LIST_IGNORE;
                }
                return false;
              }}
              onChange={({ fileList: next }) => setModalFileList(next)}
              onRemove={() => setModalFileList([])}
            >
              <p className="ant-upload-drag-icon">
                <InboxOutlined />
              </p>
              <p className="ant-upload-text">点击或拖拽文件到此区域</p>
            </Upload.Dragger>
          </div>
        </div>
      </Modal>
    </div>
  );
}
