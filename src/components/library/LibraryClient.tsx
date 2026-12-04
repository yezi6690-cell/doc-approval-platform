'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  App,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  BookOutlined,
  DownloadOutlined,
  EyeOutlined,
  FileZipOutlined,
  ReloadOutlined,
  ScheduleOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { apiFetch } from '@/lib/client-api';
import { formatFileSize, SUBMISSION_STATUS_META } from '@/lib/constants';
import type { CategoryTreeNode } from '@/lib/categories';
import CategoryTreePanel from '@/components/CategoryTreePanel';
import FileTypeIcon from '@/components/FileTypeIcon';
import PageHeader from '@/components/PageHeader';
import StatusTag from '@/components/StatusTag';

interface LibraryListItem {
  id: string;
  title: string;
  description: string | null;
  handlerName: string;
  status: string;
  isLocked: boolean;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  college: {
    id: string;
    displayName: string;
  };
  category: {
    id: string;
    name: string;
    pathName: string;
  };
  task: {
    id: string;
    title: string;
  } | null;
  latestFiles: {
    id: string;
    logicalFileKey: string;
    version: number;
    originalName: string;
    ext: string;
    sizeBytes: number;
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

export default function LibraryClient({ userRole }: { userRole: string }) {
  const { message } = App.useApp();
  const [items, setItems] = useState<LibraryListItem[]>([]);
  const [colleges, setColleges] = useState<CollegeOption[]>([]);
  const [tasks, setTasks] = useState<TaskOption[]>([]);
  const [categoryTree, setCategoryTree] = useState<CategoryTreeNode[]>([]);
  const [loading, setLoading] = useState(true);

  const [keyword, setKeyword] = useState('');
  const [collegeFilter, setCollegeFilter] = useState<string | undefined>();
  const [categoryFilter, setCategoryFilter] = useState<string | undefined>();
  const [taskFilter, setTaskFilter] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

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

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (keyword.trim()) params.set('q', keyword.trim());
      if (collegeFilter) params.set('collegeUserId', collegeFilter);
      if (categoryFilter) params.set('categoryId', categoryFilter);
      if (taskFilter) params.set('taskId', taskFilter);
      if (statusFilter && statusFilter !== 'ALL') {
        params.set('status', statusFilter);
      }

      const res = await apiFetch<{ items: LibraryListItem[] }>(
        `/api/library?${params.toString()}`
      );
      setItems(res.items);
    } catch (err) {
      message.error(err instanceof Error ? err.message : '加载资料库失败');
    } finally {
      setLoading(false);
    }
  }, [keyword, collegeFilter, categoryFilter, taskFilter, statusFilter, message]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  return (
    <div className="space-y-4">
      <PageHeader
        icon={<BookOutlined />}
        title="全平台内部共享资料库"
        subtitle="支持左侧按多级目录树汇总浏览与多维检索，支持免下载在线阅览 Word / Excel / PPT / PDF / 图片与整包打包下载"
        extra={
          <Button icon={<ReloadOutlined />} onClick={loadLibrary}>
            刷新资料库
          </Button>
        }
      />

      {userRole === 'SENIOR' && (
        <Alert
          type="info"
          showIcon
          title={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                高级用户提示：这里展示全校公开最新材料；需要处理“待我签批”或“呈送待阅”的呈报材料，请前往院长阅批工作台。
              </span>
              <Link href="/senior">
                <Button size="small" type="primary">
                  前往院长阅批工作台
                </Button>
              </Link>
            </div>
          }
        />
      )}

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
                placeholder="搜标题、说明、文件名、经办人"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onPressEnter={loadLibrary}
              />
              <Select
                allowClear
                placeholder="按上报学院筛选"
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
              <Select
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: 'ALL', label: '全部开放状态' },
                  ...Object.entries(SUBMISSION_STATUS_META)
                    .filter(([k]) => k !== 'WITHDRAWN')
                    .map(([k, v]) => ({ value: k, label: v.label })),
                ]}
              />
            </div>
          </Card>

          {loading ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <Card loading />
              <Card loading />
            </div>
          ) : items.length === 0 ? (
            <Card>
              <Empty description="暂无符合条件的共享材料包" />
            </Card>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {items.map((item) => (
                <Card
                  key={item.id}
                  hoverable
                  className="interactive-card border-slate-200"
                  styles={{ body: { padding: 18 } }}
                >
                  <div className="flex flex-col h-full justify-between gap-3">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/library/${item.id}`}
                          className="text-base font-semibold text-slate-900 hover:text-blue-700 leading-snug transition-colors"
                        >
                          <BookOutlined className="mr-1.5 text-blue-700" />
                          {item.title}
                        </Link>
                        <StatusTag
                          status={item.status}
                          isLocked={item.isLocked}
                          showLock={false}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <Tag color="blue" style={{ marginInlineEnd: 0 }}>
                          {item.college.displayName}
                        </Tag>
                        <Tag style={{ marginInlineEnd: 0 }}>
                          {item.category.pathName}
                        </Tag>
                        {item.task && (
                          <Tag
                            icon={<ScheduleOutlined />}
                            color="cyan"
                            style={{ marginInlineEnd: 0 }}
                          >
                            {item.task.title}
                          </Tag>
                        )}
                        <span>经办：{item.handlerName}</span>
                        <span>· v{item.currentVersion}</span>
                      </div>

                      {item.description && (
                        <div className="text-xs text-slate-600 line-clamp-2">
                          {item.description}
                        </div>
                      )}

                      <div className="pt-1 space-y-1.5">
                        {item.latestFiles.map((file) => (
                          <div
                            key={file.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50/90 border border-slate-100 hover:border-slate-200 transition-colors text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileTypeIcon ext={file.ext} size={14} withBg />
                              <span className="truncate text-slate-700 font-medium">
                                {file.originalName}
                              </span>
                              <span className="text-slate-400 shrink-0">
                                ({formatFileSize(file.sizeBytes)})
                              </span>
                            </div>
                            <a
                              href={`/api/files/${file.id}/download`}
                              className="text-blue-700 hover:underline shrink-0 inline-flex items-center gap-1 font-medium"
                            >
                              <DownloadOutlined />
                              下载
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <span>
                        更新于 {new Date(item.updatedAt).toLocaleString('zh-CN')}
                      </span>
                      <Space size="small">
                        <a href={`/api/submissions/${item.id}/download-zip`}>
                          <Button size="small" icon={<FileZipOutlined />}>
                            整包下载
                          </Button>
                        </a>
                        <Link href={`/library/${item.id}`}>
                          <Button type="primary" size="small" icon={<EyeOutlined />}>
                            在线阅览
                          </Button>
                        </Link>
                      </Space>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
