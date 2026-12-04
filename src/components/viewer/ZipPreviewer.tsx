'use client';

import React, { useEffect, useState } from 'react';
import { Alert, Button, Spin, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  DownloadOutlined,
  FileOutlined,
  FolderOutlined,
} from '@ant-design/icons';
import JSZip from 'jszip';
import { formatFileSize } from '@/lib/constants';

interface ZipEntryItem {
  path: string;
  isDir: boolean;
  sizeBytes: number;
}

export default function ZipPreviewer({
  previewUrl,
  downloadUrl,
}: {
  previewUrl: string;
  originalName: string;
  downloadUrl: string;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<ZipEntryItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const res = await fetch(previewUrl, {
          signal: controller.signal,
          credentials: 'include',
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buffer = await res.arrayBuffer();
        if (controller.signal.aborted) return;

        const zip = await JSZip.loadAsync(buffer);
        const list: ZipEntryItem[] = Object.values(zip.files)
          .map((f) => {
            const internal = f as unknown as {
              _data?: { uncompressedSize?: number };
            };
            return {
              path: f.name,
              isDir: f.dir,
              sizeBytes: f.dir ? 0 : internal._data?.uncompressedSize ?? 0,
            };
          })
          .sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'));

        setEntries(list);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? `压缩包目录解析失败：${err.message}`
              : '压缩包目录解析失败'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [previewUrl]);

  const columns: ColumnsType<ZipEntryItem> = [
    {
      title: '压缩包内部路径与文件名',
      dataIndex: 'path',
      key: 'path',
      render: (p: string, record) => (
        <span className="inline-flex items-center gap-2 font-mono text-xs">
          {record.isDir ? (
            <FolderOutlined className="text-amber-500" />
          ) : (
            <FileOutlined className="text-slate-500" />
          )}
          <span>{p}</span>
        </span>
      ),
    },
    {
      title: '类型',
      key: 'isDir',
      width: 90,
      render: (_, record) =>
        record.isDir ? <Tag color="gold">文件夹</Tag> : <Tag>文件</Tag>,
    },
    {
      title: '解压大小',
      dataIndex: 'sizeBytes',
      key: 'sizeBytes',
      width: 120,
      render: (size: number, record) =>
        record.isDir ? '-' : formatFileSize(size),
    },
  ];

  if (error) {
    return (
      <div className="p-6">
        <Alert
          type="error"
          showIcon
          title={error}
          action={
            <a href={downloadUrl}>
              <Button size="small" type="primary" icon={<DownloadOutlined />}>
                下载源文件
              </Button>
            </a>
          }
        />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-slate-50">
        <span className="text-xs text-slate-600">
          ZIP 压缩包目录结构只读预览（共 {entries.length} 项）
        </span>
        <a href={downloadUrl}>
          <Button size="small" type="primary" icon={<DownloadOutlined />}>
            下载完整压缩包
          </Button>
        </a>
      </div>
      {loading ? (
        <div className="py-16 text-center">
          <Spin description="正在读取压缩包目录..." />
        </div>
      ) : (
        <Table<ZipEntryItem>
          rowKey="path"
          size="small"
          columns={columns}
          dataSource={entries}
          pagination={{ pageSize: 12, hideOnSinglePage: true }}
        />
      )}
    </div>
  );
}
