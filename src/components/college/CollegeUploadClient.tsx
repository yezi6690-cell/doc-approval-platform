'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  Space,
  Tag,
  Typography,
  Upload,
} from 'antd';
import type { UploadFile } from 'antd';
import {
  ArrowLeftOutlined,
  CloudUploadOutlined,
  InboxOutlined,
  ScheduleOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import {
  ALLOWED_FILE_EXTENSIONS,
  formatFileSize,
  validateUploadFile,
} from '@/lib/constants';
import type { CategoryTreeNode } from '@/lib/categories';
import CategoryTreeSelect from '@/components/CategoryTreeSelect';

interface CollegeTaskInfo {
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  categoryPath: string;
  deadline: string | null;
  status: 'OPEN' | 'CLOSED';
  mySubmission: {
    id: string;
    title: string;
    status: string;
  } | null;
}

export default function CollegeUploadClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const taskIdParam = searchParams.get('taskId')?.trim() || '';

  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [categoryTree, setCategoryTree] = useState<CategoryTreeNode[]>([]);
  const [tasks, setTasks] = useState<CollegeTaskInfo[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadInit = useCallback(async () => {
    try {
      const [catRes, tasksRes] = await Promise.all([
        apiFetch<{ tree: CategoryTreeNode[] }>('/api/categories'),
        apiFetch<{ tasks: CollegeTaskInfo[]; pendingCount: number }>(
          '/api/college/tasks'
        ),
      ]);
      setCategoryTree(catRes.tree);
      setTasks(tasksRes.tasks);
      setPendingCount(tasksRes.pendingCount);

      if (taskIdParam) {
        const matched = tasksRes.tasks.find((t) => t.id === taskIdParam);
        if (matched?.categoryId) {
          form.setFieldValue('categoryId', matched.categoryId);
        }
      }
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载初始化数据失败');
    }
  }, [taskIdParam, form, message]);

  useEffect(() => {
    loadInit();
  }, [loadInit]);

  const activeTask = taskIdParam
    ? tasks.find((t) => t.id === taskIdParam) || null
    : null;

  const isTaskMissing = Boolean(taskIdParam) && tasks.length > 0 && !activeTask;
  const isTaskClosed = activeTask?.status === 'CLOSED';
  const existingTaskSubmission = activeTask?.mySubmission || null;
  const blockUpload =
    isTaskMissing || Boolean(isTaskClosed) || Boolean(existingTaskSubmission);

  const handleBeforeUpload = (file: File) => {
    const err = validateUploadFile(file.name, file.size);
    if (err) {
      message.error(err);
      return Upload.LIST_IGNORE;
    }
    return false;
  };

  const handleFinish = async (values: {
    title: string;
    categoryId: string;
    handlerName: string;
    description?: string;
  }) => {
    if (blockUpload) return;

    if (fileList.length === 0) {
      message.warning('请至少选择并上传 1 份材料文件');
      return;
    }

    const formData = new FormData();
    formData.append('title', values.title.trim());
    formData.append(
      'categoryId',
      activeTask?.categoryId || values.categoryId
    );
    if (activeTask) {
      formData.append('taskId', activeTask.id);
    }
    formData.append('handlerName', values.handlerName.trim());
    if (values.description?.trim()) {
      formData.append('description', values.description.trim());
    }

    let attachedCount = 0;
    for (const item of fileList) {
      const raw = item.originFileObj ?? (item as unknown as File);
      if (raw instanceof File) {
        const err = validateUploadFile(raw.name, raw.size);
        if (err) {
          message.error(err);
          return;
        }
        formData.append('files', raw);
        attachedCount += 1;
      }
    }

    if (attachedCount === 0) {
      message.warning('未能读取待上传文件，请重新选择');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ submission: { id: string } }>(
        '/api/submissions',
        {
          method: 'POST',
          body: formData,
        }
      );
      message.success(
        '材料包上传成功，已进入待行政审批队列并同步开放内部共享查阅'
      );
      router.push(`/college/submissions/${res.submission.id}`);
      router.refresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : '提交材料包失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="bg-white rounded-xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center text-lg shadow-sm shadow-blue-900/15 shrink-0">
            <CloudUploadOutlined />
          </div>
          <div className="min-w-0">
            <Typography.Title level={4} style={{ margin: 0, fontSize: 18 }}>
              {activeTask ? '专项收集任务 · 材料包上报' : '日常材料包自主上报'}
            </Typography.Title>
            <Typography.Text type="secondary" className="text-xs sm:text-[13px]">
              支持一次性打包上传主文档与多份支撑附件，提交后即支持在线免下载阅览
            </Typography.Text>
          </div>
        </div>
        <Space>
          <Link href="/college/tasks">
            <Button icon={<ScheduleOutlined />}>专项任务专区</Button>
          </Link>
          <Link href="/college/submissions">
            <Button icon={<ArrowLeftOutlined />}>本院申报列表</Button>
          </Link>
        </Space>
      </div>

      {!taskIdParam && pendingCount > 0 && (
        <Alert
          type="warning"
          showIcon
          title={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                当前有 <strong>{pendingCount}</strong> 项待交专项收集任务尚未提交，如需响应专项任务请通过任务入口上传以自动统计。
              </span>
              <Link href="/college/tasks">
                <Button size="small" type="primary">
                  前往专项任务专区
                </Button>
              </Link>
            </div>
          }
        />
      )}

      {activeTask && (
        <Card
          size="small"
          className="border-blue-200 bg-blue-50/40"
          title={
            <Space>
              <ScheduleOutlined className="text-blue-700" />
              <span>关联专项任务：{activeTask.title}</span>
              {activeTask.status === 'OPEN' ? (
                <Tag color="green">收集中</Tag>
              ) : (
                <Tag color="red">已截止关闭</Tag>
              )}
            </Space>
          }
        >
          <div className="text-xs text-slate-600 space-y-1">
            <div>
              自动归档目标目录：<Tag color="blue">{activeTask.categoryPath}</Tag>
              {activeTask.deadline && (
                <span>
                  · 截止时间：{new Date(activeTask.deadline).toLocaleString('zh-CN')}
                </span>
              )}
            </div>
            {activeTask.description && <div>任务要求：{activeTask.description}</div>}
          </div>
        </Card>
      )}

      {isTaskMissing && (
        <Alert
          type="error"
          showIcon
          title="未找到该专项收集任务，请返回专项任务专区重新选择。"
          action={
            <Link href="/college/tasks">
              <Button size="small">返回任务专区</Button>
            </Link>
          }
        />
      )}

      {isTaskClosed && (
        <Alert
          type="error"
          showIcon
          title="该专项收集任务已关闭截止，无法新建提交，请联系行政老师重新开启后再试。"
          action={
            <Link href="/college/tasks">
              <Button size="small">返回任务专区</Button>
            </Link>
          }
        />
      )}

      {existingTaskSubmission && (
        <Alert
          type="info"
          showIcon
          title={`本学院已提交过该专项任务的材料包（${existingTaskSubmission.title}）`}
          description="同一学院在同一专项任务下仅保留 1 份有效材料包记录，不可重复提交。如需修改或替换文件，请进入原记录操作。"
          action={
            <Link href={`/college/submissions/${existingTaskSubmission.id}`}>
              <Button size="small" type="primary">
                前往查看 / 更新原记录
              </Button>
            </Link>
          }
        />
      )}

      {!blockUpload && (
        <>
          <Alert
            type="info"
            showIcon
            title="平台规则提示：材料包提交后即刻对全平台登录老师开放最新版在线预览与下载；在行政老师点击“审批通过（锁定）”前，本院可随时一键撤回或局部替换包内文件。"
          />

          <Card>
            <Form form={form} layout="vertical" onFinish={handleFinish} requiredMark>
              <Form.Item
                label="材料包标题"
                name="title"
                rules={[{ required: true, message: '请输入材料包标题' }]}
              >
                <Input
                  placeholder="例如：计算机学院 2026 年本科教学审核评估自评报告材料包"
                  maxLength={120}
                />
              </Form.Item>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Form.Item
                  label="所属归档分类目录"
                  name="categoryId"
                  rules={[{ required: true, message: '请选择所属归档分类目录' }]}
                  extra={
                    activeTask?.categoryId
                      ? `已自动锁定为专项任务指定归档目录：${activeTask.categoryPath}`
                      : undefined
                  }
                >
                  {activeTask?.categoryId ? (
                    <Input value={activeTask.categoryPath} disabled />
                  ) : (
                    <CategoryTreeSelect
                      tree={categoryTree}
                      placeholder="请选择归档目录"
                      allowClear={false}
                    />
                  )}
                </Form.Item>

                <Form.Item
                  label="具体经办老师姓名"
                  name="handlerName"
                  extra="一院共号上传时，用于精确记录具体经办老师以便责任溯源"
                  rules={[
                    { required: true, message: '请填写具体经办老师姓名' },
                    { whitespace: true, message: '经办老师姓名不能为空白' },
                  ]}
                >
                  <Input placeholder="例如：陈明远" maxLength={40} />
                </Form.Item>
              </div>

              <Form.Item label="补充说明（选填）" name="description">
                <Input.TextArea
                  rows={3}
                  placeholder="可填写材料包内容清单摘要、报送背景或备注信息"
                  maxLength={500}
                />
              </Form.Item>

              <Form.Item
                label={`上传材料文件（支持 ${ALLOWED_FILE_EXTENSIONS.join(' / ')}，单文件 ≤ 100MB）`}
                required
              >
                <Upload.Dragger
                  multiple
                  fileList={fileList}
                  beforeUpload={handleBeforeUpload}
                  onChange={({ fileList: nextList }) => setFileList(nextList)}
                  onRemove={(file) => {
                    setFileList((prev) =>
                      prev.filter((item) => item.uid !== file.uid)
                    );
                  }}
                >
                  <p className="ant-upload-drag-icon">
                    <InboxOutlined />
                  </p>
                  <p className="ant-upload-text">
                    点击或将主文档、支撑附件拖拽到此区域打包上传
                  </p>
                  <p className="ant-upload-hint">
                    可一次选择多份文件组成一个材料包，支持后续单独替换包内任一文件
                  </p>
                </Upload.Dragger>

                {fileList.length > 0 && (
                  <div className="mt-2 text-xs text-slate-500">
                    已选择 {fileList.length} 份文件，合计大小：
                    {formatFileSize(
                      fileList.reduce((acc, f) => acc + (f.size || 0), 0)
                    )}
                  </div>
                )}
              </Form.Item>

              <Form.Item className="mb-0 pt-2">
                <Space>
                  <Button
                    type="primary"
                    htmlType="submit"
                    size="large"
                    icon={<CloudUploadOutlined />}
                    loading={submitting}
                  >
                    确认打包提交
                  </Button>
                  <Link href={activeTask ? '/college/tasks' : '/college/submissions'}>
                    <Button size="large" disabled={submitting}>
                      取消
                    </Button>
                  </Link>
                </Space>
              </Form.Item>
            </Form>
          </Card>
        </>
      )}
    </div>
  );
}
