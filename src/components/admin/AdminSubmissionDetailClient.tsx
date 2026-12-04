'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Descriptions,
  Input,
  Modal,
  Radio,
  Space,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  FilePdfOutlined,
  FolderAddOutlined,
  LockOutlined,
  SendOutlined,
  UnlockOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import { APPROVAL_ACTION_LABELS } from '@/lib/constants';
import type { CategoryTreeNode } from '@/lib/categories';
import type {
  SerializedApprovalLogItem,
  SerializedLeaderAssignmentItem,
} from '@/lib/submissions';
import CategoryTreeSelect from '@/components/CategoryTreeSelect';
import StatusTag from '@/components/StatusTag';
import DocumentPackageViewer from '@/components/viewer/DocumentPackageViewer';
import SubmissionProgressTracker, {
  useSubmissionLiveSync,
} from '@/components/SubmissionProgressTracker';

interface AdminSubmissionDetail {
  id: string;
  title: string;
  description: string | null;
  handlerName: string;
  categoryId: string;
  categoryPath: string;
  status: string;
  isLocked: boolean;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  task: { id: string; title: string } | null;
  collegeUser: {
    id: string;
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
  approvalLogs: SerializedApprovalLogItem[];
  leaderAssignments: SerializedLeaderAssignmentItem[];
}

interface SeniorOption {
  id: string;
  username: string;
  displayName: string;
}

type AdminActionMode =
  | 'PUSH_VIEW'
  | 'PUSH_SIGN'
  | 'APPROVE_ARCHIVE'
  | 'REJECT';

export default function AdminSubmissionDetailClient({
  submissionId,
}: {
  submissionId: string;
}) {
  const { message } = App.useApp();
  const [detail, setDetail] = useState<AdminSubmissionDetail | null>(null);
  const [seniors, setSeniors] = useState<SeniorOption[]>([]);
  const [categoryTree, setCategoryTree] = useState<CategoryTreeNode[]>([]);
  const [loading, setLoading] = useState(true);

  const [actionMode, setActionMode] = useState<AdminActionMode>('PUSH_VIEW');
  const [selectedSeniors, setSelectedSeniors] = useState<string[]>([]);
  const [signType, setSignType] = useState<'SINGLE' | 'COUNTERSIGN'>('COUNTERSIGN');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState('');

  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [targetCategoryId, setTargetCategoryId] = useState<string | undefined>();
  const [moving, setMoving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [subRes, senRes, catRes] = await Promise.all([
        apiFetch<{ submission: AdminSubmissionDetail }>(
          `/api/submissions/${submissionId}`
        ),
        apiFetch<{ seniors: SeniorOption[] }>('/api/admin/seniors'),
        apiFetch<{ tree: CategoryTreeNode[] }>('/api/categories'),
      ]);
      setDetail(subRes.submission);
      setSeniors(senRes.seniors);
      setCategoryTree(catRes.tree);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载审阅信息失败');
    } finally {
      setLoading(false);
    }
  }, [submissionId, message]);

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [loadData]);

  useSubmissionLiveSync(submissionId, loadData);

  if (loading && !detail) {
    return <Card loading />;
  }

  if (!detail) {
    return (
      <Card>
        <Alert type="error" showIcon title="未找到该材料包" />
      </Card>
    );
  }

  const latestFiles = detail.files.filter((f) => f.isLatest);
  const historyFiles = detail.files.filter((f) => !f.isLatest);
  const seniorReturnLog = detail.approvalLogs.find(
    (l) => l.action === 'SENIOR_SIGN_RETURN'
  );

  const handleSubmitReview = async () => {
    if (
      (actionMode === 'PUSH_VIEW' || actionMode === 'PUSH_SIGN') &&
      selectedSeniors.length === 0
    ) {
      message.warning('请至少勾选 1 位院领导 / 高级用户');
      return;
    }
    if (actionMode === 'REJECT' && !comment.trim()) {
      message.warning('驳回学院修改时必须填写具体的修改意见');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/submissions/${detail.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: actionMode,
          comment: comment.trim(),
          seniorUserIds: selectedSeniors,
          signType: selectedSeniors.length <= 1 ? 'SINGLE' : signType,
        }),
      });
      message.success('审批与流转指令已执行并推送站内通知');
      setComment('');
      loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '审批提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlockToCollege = async () => {
    if (!unlockReason.trim()) {
      message.warning('请填写驳回原因');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/submissions/${detail.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UNLOCK_TO_COLLEGE',
          comment: unlockReason.trim(),
        }),
      });
      message.success('已驳回给学院修改，已发送站内通知');
      setUnlockModalOpen(false);
      setUnlockReason('');
      loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '操作失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMoveCategory = async () => {
    if (!targetCategoryId) {
      message.warning('请选择目标归档目录');
      return;
    }
    setMoving(true);
    try {
      await apiFetch('/api/admin/submissions/move-category', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionIds: [detail.id],
          targetCategoryId,
        }),
      });
      message.success('已调整材料包归档目录');
      setMoveModalOpen(false);
      loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '移动目录失败');
    } finally {
      setMoving(false);
    }
  };

  const canPushOrReview = detail.status !== 'WITHDRAWN';
  const showPushForm =
    canPushOrReview &&
    (!detail.isLocked ||
      detail.status === 'RETURNED_BY_SENIOR' ||
      detail.status === 'ADMIN_APPROVED');

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          <Link href="/admin/submissions">
            <Button icon={<ArrowLeftOutlined />}>返回审批列表</Button>
          </Link>
          <Typography.Title level={4} style={{ margin: 0, fontSize: 18 }}>
            同屏初审与呈送中枢：{detail.title}
          </Typography.Title>
          <StatusTag status={detail.status} isLocked={detail.isLocked} />
        </Space>

        <Space wrap>
          <Button
            icon={<FolderAddOutlined />}
            onClick={() => {
              setTargetCategoryId(detail.categoryId);
              setMoveModalOpen(true);
            }}
          >
            调整归档目录
          </Button>
          <a href={`/api/submissions/${detail.id}/flow-sheet`}>
            <Button icon={<FilePdfOutlined />}>导出《审批/呈阅流转单》PDF</Button>
          </a>
          {detail.isLocked && detail.status !== 'WITHDRAWN' && (
            <Button
              danger
              icon={<UnlockOutlined />}
              onClick={() => {
                setUnlockReason('');
                setUnlockModalOpen(true);
              }}
            >
              驳回
            </Button>
          )}
        </Space>
      </div>

      {detail.status === 'WITHDRAWN' && (
        <Alert
          type="warning"
          showIcon
          title="该材料包已被学院主动撤回下架，无法执行审批流转。"
        />
      )}

      {detail.status === 'RETURNED_BY_SENIOR' && (
        <Alert
          type="error"
          showIcon
          icon={<WarningOutlined />}
          title="院领导已退回本材料包，请行政老师统筹处理"
          description={
            <div className="space-y-1">
              <div>
                {seniorReturnLog
                  ? `退回记录：${seniorReturnLog.comment}`
                  : '某位院领导退回了本轮签批。'}
              </div>
              <div className="text-xs text-slate-600">
                您可直接在右侧调整呈送领导/目录后重新推送，或点击“驳回”下发给学院修改重传。
              </div>
            </div>
          }
        />
      )}

      {/* 顶部实时进度追踪 */}
      <SubmissionProgressTracker
        status={detail.status}
        isLocked={detail.isLocked}
        createdAt={detail.createdAt}
        updatedAt={detail.updatedAt}
        approvalLogs={detail.approvalLogs}
        leaderAssignments={detail.leaderAssignments}
      />

      {/* 左预览 + 右审阅同屏工作台 */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8 space-y-4">
          <DocumentPackageViewer
            submissionId={detail.id}
            files={latestFiles}
            historyFiles={historyFiles}
            showPresence={detail.status !== 'WITHDRAWN'}
          />
        </div>

        <div className="xl:col-span-4 space-y-4">
          <Card title="材料包元数据" size="small">
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="报送学院">
                {detail.collegeUser.displayName}
              </Descriptions.Item>
              <Descriptions.Item label="经办老师">
                {detail.handlerName}
              </Descriptions.Item>
              <Descriptions.Item label="归档目录">
                {detail.categoryPath}
              </Descriptions.Item>
              <Descriptions.Item label="上报来源">
                {detail.task ? `专项：${detail.task.title}` : '学院日常自主上报'}
              </Descriptions.Item>
              <Descriptions.Item label="当前版本">
                v{detail.currentVersion}（{latestFiles.length} 份有效文件）
              </Descriptions.Item>
              {detail.description && (
                <Descriptions.Item label="补充说明">
                  {detail.description}
                </Descriptions.Item>
              )}
            </Descriptions>
          </Card>

          {canPushOrReview && (
            <Card
              title={
                <span className="inline-flex items-center gap-2">
                  <span className="w-1.5 h-4 rounded-full bg-blue-600 inline-block" />
                  <span>行政核心审批与呈送面板</span>
                </span>
              }
              size="small"
              className="border-blue-200/90"
            >
              {detail.isLocked && !showPushForm ? (
                <div className="space-y-3">
                  <Alert
                    type="info"
                    showIcon
                    icon={<LockOutlined />}
                    title={`当前材料包处于“${
                      detail.status === 'SENT_FOR_VIEW'
                        ? '已呈送阅览'
                        : detail.status === 'SENT_FOR_SIGN'
                          ? '呈请签批中'
                          : '流转完结'
                    }”锁定状态`}
                    description="如需纠正内容，可点击上方“驳回”退回学院重传；若需调整呈送范围，可等待领导表态或退回重推。"
                  />
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <div className="text-xs font-medium text-slate-600 mb-2">
                      选择审批流向动作：
                    </div>
                    <Radio.Group
                      value={actionMode}
                      onChange={(e) => setActionMode(e.target.value)}
                      className="flex flex-col gap-2 w-full"
                    >
                      <Radio
                        value="PUSH_VIEW"
                        className={`w-full !mr-0 rounded-lg border px-3 py-2 transition-colors ${
                          actionMode === 'PUSH_VIEW'
                            ? 'border-blue-500 bg-blue-50/60'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <span className="font-medium text-blue-800">
                          通过并呈送领导阅览（常规·免阻塞）
                        </span>
                      </Radio>
                      <Radio
                        value="PUSH_SIGN"
                        className={`w-full !mr-0 rounded-lg border px-3 py-2 transition-colors ${
                          actionMode === 'PUSH_SIGN'
                            ? 'border-amber-500 bg-amber-50/60'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <span className="font-medium text-amber-700">
                          通过并呈请领导签批（重要·单签/会签）
                        </span>
                      </Radio>
                      <Radio
                        value="APPROVE_ARCHIVE"
                        className={`w-full !mr-0 rounded-lg border px-3 py-2 transition-colors ${
                          actionMode === 'APPROVE_ARCHIVE'
                            ? 'border-emerald-500 bg-emerald-50/60'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <span className="font-medium text-slate-800">
                          通过并直接归档（不呈送领导）
                        </span>
                      </Radio>
                      <Radio
                        value="REJECT"
                        className={`w-full !mr-0 rounded-lg border px-3 py-2 transition-colors ${
                          actionMode === 'REJECT'
                            ? 'border-red-400 bg-red-50/60'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <span className="font-medium text-red-600">
                          驳回学院修改（退回重传）
                        </span>
                      </Radio>
                    </Radio.Group>
                  </div>

                  {(actionMode === 'PUSH_VIEW' || actionMode === 'PUSH_SIGN') && (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                      <div>
                        <div className="text-xs font-medium text-slate-700 mb-1.5">
                          勾选呈送院领导 / 高级用户：
                        </div>
                        <Checkbox.Group
                          value={selectedSeniors}
                          onChange={(vals) => setSelectedSeniors(vals as string[])}
                          className="flex flex-col gap-1.5"
                        >
                          {seniors.map((s) => (
                            <Checkbox key={s.id} value={s.id}>
                              {s.displayName}（{s.username}）
                            </Checkbox>
                          ))}
                        </Checkbox.Group>
                      </div>

                      {actionMode === 'PUSH_SIGN' &&
                        selectedSeniors.length > 1 && (
                          <div>
                            <div className="text-xs font-medium text-slate-700 mb-1">
                              多人签批规则：
                            </div>
                            <Radio.Group
                              size="small"
                              value={signType}
                              onChange={(e) => setSignType(e.target.value)}
                            >
                              <Radio.Button value="COUNTERSIGN">
                                多人会签（须全部同意）
                              </Radio.Button>
                              <Radio.Button value="SINGLE">
                                单人签批（任一同意即结）
                              </Radio.Button>
                            </Radio.Group>
                          </div>
                        )}
                    </div>
                  )}

                  <div>
                    <div className="text-xs font-medium text-slate-700 mb-1">
                      {actionMode === 'REJECT'
                        ? '驳回修改意见（必填）：'
                        : '行政初审小结 / 备注（选填）：'}
                    </div>
                    <Input.TextArea
                      rows={3}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder={
                        actionMode === 'REJECT'
                          ? '请明确说明需要学院修改或替换的文件名及具体问题'
                          : '填写行政初审把关要点，随材料一并呈送领导或归档留痕'
                      }
                    />
                  </div>

                  <Button
                    type="primary"
                    danger={actionMode === 'REJECT'}
                    block
                    size="large"
                    icon={
                      actionMode === 'REJECT' ? (
                        <CloseCircleOutlined />
                      ) : actionMode === 'APPROVE_ARCHIVE' ? (
                        <CheckCircleOutlined />
                      ) : (
                        <SendOutlined />
                      )
                    }
                    loading={submitting}
                    onClick={handleSubmitReview}
                  >
                    {actionMode === 'PUSH_VIEW'
                      ? '审批通过锁定并呈送阅览'
                      : actionMode === 'PUSH_SIGN'
                        ? '审批通过锁定并呈请签批'
                        : actionMode === 'APPROVE_ARCHIVE'
                          ? '审批通过锁定并直接归档'
                          : '确认驳回给学院'}
                  </Button>
                </div>
              )}
            </Card>
          )}

          <Card title="全流程操作与审批时间轴" size="small">
            <Timeline
              items={detail.approvalLogs.map((log) => ({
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
                    <div className="text-xs font-medium text-slate-800">
                      {APPROVAL_ACTION_LABELS[log.action] || log.action}
                      <Tag className="ml-1.5">v{log.version}</Tag>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {log.operator.displayName} ·{' '}
                      {new Date(log.createdAt).toLocaleString('zh-CN')}
                    </div>
                    {log.comment && (
                      <div className="text-xs text-slate-700 mt-1 bg-slate-50 p-1.5 rounded border border-slate-100">
                        {log.comment}
                      </div>
                    )}
                  </div>
                ),
              }))}
            />
          </Card>
        </div>
      </div>

      <Modal
        title="驳回材料（退回重传）"
        open={unlockModalOpen}
        onCancel={() => setUnlockModalOpen(false)}
        onOk={handleUnlockToCollege}
        confirmLoading={submitting}
        okText="确认驳回"
        okButtonProps={{ danger: true }}
        destroyOnHidden
      >
        <div className="space-y-3">
          <Alert
            type="warning"
            showIcon
            title="驳回后材料包状态将置为“已驳回待修改”，本轮尚在进行中的领导阅签指派将自动终止，学院可局部替换文件后重新提审。"
          />
          <Input.TextArea
            rows={4}
            value={unlockReason}
            onChange={(e) => setUnlockReason(e.target.value)}
            placeholder="请填写驳回原因及修改要求"
          />
        </div>
      </Modal>

      <Modal
        title="调整归档分类目录"
        open={moveModalOpen}
        onCancel={() => setMoveModalOpen(false)}
        onOk={handleMoveCategory}
        confirmLoading={moving}
        okText="确认移动"
        destroyOnHidden
      >
        <CategoryTreeSelect
          tree={categoryTree}
          value={targetCategoryId}
          onChange={setTargetCategoryId}
          allowClear={false}
        />
      </Modal>
    </div>
  );
}
