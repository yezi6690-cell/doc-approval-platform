'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Input,
  Space,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  CommentOutlined,
  FilePdfOutlined,
  ScheduleOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import {
  APPROVAL_ACTION_LABELS,
  QUICK_SENIOR_PHRASES,
} from '@/lib/constants';
import type { LibrarySubmissionDetailDTO } from '@/lib/submissions';
import StatusTag from '@/components/StatusTag';
import DocumentPackageViewer from '@/components/viewer/DocumentPackageViewer';
import SubmissionProgressTracker, {
  useSubmissionLiveSync,
} from '@/components/SubmissionProgressTracker';

interface MyAssignmentDTO {
  id: string;
  round: number;
  isActive: boolean;
  mode: 'VIEW' | 'SIGN';
  signType: 'SINGLE' | 'COUNTERSIGN' | null;
  isRead: boolean;
  readAt: string | null;
  decision: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SKIPPED';
  comment: string | null;
  decidedAt: string | null;
}

export default function SeniorSubmissionDetailClient({
  submissionId,
}: {
  submissionId: string;
}) {
  const { message } = App.useApp();
  const [item, setItem] = useState<LibrarySubmissionDetailDTO | null>(null);
  const [myAssignment, setMyAssignment] = useState<MyAssignmentDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const autoReadFiredRef = useRef(false);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{
        item: LibrarySubmissionDetailDTO;
        myAssignment: MyAssignmentDTO | null;
      }>(`/api/senior/submissions/${submissionId}`);
      setItem(res.item);
      setMyAssignment(res.myAssignment);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载材料详情失败');
    } finally {
      setLoading(false);
    }
  }, [submissionId, message]);

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [loadData]);

  // 打开页面自动静默打卡已阅（幂等）
  useEffect(() => {
    if (!item || !myAssignment || !myAssignment.isActive) return;
    if (autoReadFiredRef.current) return;
    autoReadFiredRef.current = true;

    fetch(`/api/senior/submissions/${submissionId}/read`, {
      method: 'POST',
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.assignment) {
          setMyAssignment(data.assignment);
          if (data.newlyMarkedRead) {
            loadData();
          }
        }
      })
      .catch(() => undefined);
  }, [item, myAssignment, submissionId, loadData]);

  useSubmissionLiveSync(submissionId, loadData);

  if (loading && !item) {
    return <Card loading />;
  }

  if (!item) {
    return (
      <Card>
        <Alert type="error" showIcon title="该材料包不存在或已被撤回下架" />
      </Card>
    );
  }

  const adminSummaryLog = item.approvalLogs?.find((l) =>
    ['ADMIN_PUSH_VIEW', 'ADMIN_PUSH_SIGN', 'ADMIN_APPROVE'].includes(l.action)
  );

  const handleViewComment = async () => {
    if (!commentText.trim()) {
      message.warning('请先填写或点选快捷批示内容');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/senior/submissions/${item.id}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment: commentText.trim() }),
      });
      message.success('批示已记录并同步通知行政老师与申报学院');
      setCommentText('');
      loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '提交批示失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignDecision = async (decision: 'APPROVED' | 'REJECTED') => {
    if (decision === 'REJECTED' && !commentText.trim()) {
      message.warning('退回处理时必须填写具体退回意见');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/senior/submissions/${item.id}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          comment: commentText.trim(),
        }),
      });
      message.success(
        decision === 'APPROVED'
          ? '已完成签批同意'
          : '已退回至行政老师统筹处理'
      );
      setCommentText('');
      loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '签批操作失败');
    } finally {
      setSubmitting(false);
    }
  };

  const appendPhrase = (phrase: string) => {
    setCommentText((prev) => (prev.trim() ? `${prev.trim()} ${phrase}` : phrase));
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3">
        <Space wrap>
          <Link href="/senior">
            <Button icon={<ArrowLeftOutlined />}>返回阅批工作台</Button>
          </Link>
          <Typography.Title level={4} style={{ margin: 0, fontSize: 18 }}>
            {item.title}
          </Typography.Title>
          <StatusTag status={item.status} isLocked={item.isLocked} />
          {item.task && (
            <Tag icon={<ScheduleOutlined />} color="cyan">
              专项：{item.task.title}
            </Tag>
          )}
        </Space>

        <a href={`/api/submissions/${item.id}/flow-sheet`}>
          <Button icon={<FilePdfOutlined />}>导出《审批/呈阅流转单》PDF</Button>
        </a>
      </div>

      {myAssignment?.isRead && myAssignment.readAt && (
        <Alert
          type="success"
          showIcon
          title={`已自动记录您的已阅时间：${new Date(
            myAssignment.readAt
          ).toLocaleString('zh-CN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          })}`}
        />
      )}

      <Card size="small">
        <Descriptions column={{ xs: 1, sm: 2, lg: 4 }} size="small">
          <Descriptions.Item label="报送学院">
            <Tag color="blue">{item.college.displayName}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="所属目录">
            {item.category.pathName}
          </Descriptions.Item>
          <Descriptions.Item label="经办老师">
            {item.handlerName}
          </Descriptions.Item>
          <Descriptions.Item label="当前版本 / 更新时间">
            v{item.currentVersion} ·{' '}
            {new Date(item.updatedAt).toLocaleString('zh-CN')}
          </Descriptions.Item>
          {adminSummaryLog?.comment && (
            <Descriptions.Item label="行政初审把关意见" span="filled">
              <span className="font-medium text-blue-900">
                {adminSummaryLog.comment}
              </span>
            </Descriptions.Item>
          )}
          {item.description && (
            <Descriptions.Item label="材料说明" span="filled">
              {item.description}
            </Descriptions.Item>
          )}
        </Descriptions>
      </Card>

      <SubmissionProgressTracker
        status={item.status}
        isLocked={item.isLocked}
        createdAt={item.createdAt}
        updatedAt={item.updatedAt}
        approvalLogs={item.approvalLogs}
        leaderAssignments={item.leaderAssignments}
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8">
          <DocumentPackageViewer
            submissionId={item.id}
            files={item.latestFiles}
            historyFiles={item.historyFiles}
            showPresence
          />
        </div>

        <div className="xl:col-span-4 space-y-4">
          {myAssignment && myAssignment.isActive && (
            <Card
              title={
                <span className="inline-flex items-center gap-2">
                  <span
                    className={`w-1.5 h-4 rounded-full inline-block ${
                      myAssignment.mode === 'SIGN' ? 'bg-amber-500' : 'bg-cyan-600'
                    }`}
                  />
                  <span>
                    {myAssignment.mode === 'SIGN'
                      ? `领导签批栏（${
                          myAssignment.signType === 'COUNTERSIGN'
                            ? '多人会签'
                            : '单人签批'
                        }）`
                      : '阅览批示快捷栏（可选填）'}
                  </span>
                </span>
              }
              size="small"
              className={
                myAssignment.mode === 'SIGN'
                  ? 'border-amber-300'
                  : 'border-cyan-200'
              }
            >
              {myAssignment.mode === 'SIGN' &&
              myAssignment.decision !== 'PENDING' ? (
                <Alert
                  type={
                    myAssignment.decision === 'APPROVED' ? 'success' : 'warning'
                  }
                  showIcon
                  title={
                    myAssignment.decision === 'APPROVED'
                      ? '您已完成同意签批'
                      : myAssignment.decision === 'REJECTED'
                        ? '您已退回此材料包至行政老师处理'
                        : '同批领导已签结，无需再签'
                  }
                  description={
                    myAssignment.comment
                      ? `我的批示意见：${myAssignment.comment}`
                      : undefined
                  }
                />
              ) : myAssignment.mode === 'SIGN' &&
                item.status !== 'SENT_FOR_SIGN' ? (
                <Alert
                  type="info"
                  showIcon
                  title="当前材料包已不在签批中状态"
                />
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="text-xs text-slate-500 mb-1.5">
                      常用快捷批示词条（点击插入）：
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_SENIOR_PHRASES.map((phrase) => (
                        <Button
                          key={phrase}
                          size="small"
                          onClick={() => appendPhrase(phrase)}
                        >
                          {phrase}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <Input.TextArea
                    rows={4}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={
                      myAssignment.mode === 'SIGN'
                        ? '同意时选填批示；点击“退回处理”时请填写具体退回理由'
                        : '选填批示或留言（不填也已自动完成“已阅”打卡）'
                    }
                  />

                  {myAssignment.mode === 'VIEW' ? (
                    <Button
                      type="primary"
                      block
                      icon={<CommentOutlined />}
                      loading={submitting}
                      onClick={handleViewComment}
                    >
                      提交阅览批示
                    </Button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="primary"
                        size="large"
                        icon={<CheckCircleOutlined />}
                        loading={submitting}
                        onClick={() => handleSignDecision('APPROVED')}
                      >
                        同意签批
                      </Button>
                      <Button
                        danger
                        size="large"
                        icon={<CloseCircleOutlined />}
                        loading={submitting}
                        onClick={() => handleSignDecision('REJECTED')}
                      >
                        退回处理
                      </Button>
                    </div>
                  )}

                  {myAssignment.mode === 'VIEW' && myAssignment.comment && (
                    <div className="text-xs text-slate-600 bg-slate-50 p-2 rounded border border-slate-100">
                      最近已提交批示：{myAssignment.comment}
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}

          <Card title="审批与流转记录" size="small">
            {!item.approvalLogs || item.approvalLogs.length === 0 ? (
              <Typography.Text type="secondary" className="text-xs">
                暂无流转记录
              </Typography.Text>
            ) : (
              <Timeline
                items={item.approvalLogs.map((log) => ({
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
                        {APPROVAL_ACTION_LABELS[log.action] || log.action} (v
                        {log.version})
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
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
