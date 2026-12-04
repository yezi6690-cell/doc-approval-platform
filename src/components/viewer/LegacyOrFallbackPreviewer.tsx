'use client';

import React from 'react';
import { Alert, Button, Typography } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { formatFileSize } from '@/lib/constants';
import FileTypeIcon from '@/components/FileTypeIcon';

export default function LegacyOrFallbackPreviewer({
  ext,
  originalName,
  sizeBytes,
  downloadUrl,
}: {
  fileId: string;
  ext: string;
  originalName: string;
  sizeBytes: number;
  downloadUrl: string;
}) {
  const normalizedExt = ext.toLowerCase();
  const isLegacyOffice = normalizedExt === '.doc' || normalizedExt === '.ppt';

  return (
    <div className="min-h-[420px] rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
      <div className="max-w-lg space-y-4">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-white shadow-sm border border-slate-200">
          <FileTypeIcon ext={ext} size={34} />
        </div>
        <div>
          <Typography.Title level={5} style={{ marginBottom: 4 }}>
            {originalName}
          </Typography.Title>
          <Typography.Text type="secondary" className="text-xs">
            文件格式：{ext.toUpperCase()} · 文件大小：{formatFileSize(sizeBytes)}
          </Typography.Text>
        </div>

        <Alert
          type="info"
          showIcon
          title={
            isLegacyOffice
              ? '旧版二进制 Office 格式（.doc / .ppt）降级说明'
              : '当前格式暂不支持浏览器内直接展开'
          }
          description={
            isLegacyOffice
              ? '当前运行环境未检测到可用的 LibreOffice / Microsoft Office / WPS 转码引擎，暂无法直接生成 1:1 在线预览。请点击下方按钮下载源文件到本地查阅，或建议另存为 .docx / .pptx 格式上传。'
              : '该文件格式（如 .rar 等专有压缩格式）暂不支持浏览器内在线展开，请点击下方按钮一键下载源文件到本地查阅。'
          }
        />

        <a href={downloadUrl}>
          <Button type="primary" size="large" icon={<DownloadOutlined />}>
            下载源文件到本地（{formatFileSize(sizeBytes)}）
          </Button>
        </a>
      </div>
    </div>
  );
}
