'use client';

import React, { useEffect, useState } from 'react';
import { Button, Empty, Segmented, Space, Tag, Typography } from 'antd';
import { DownloadOutlined, FileZipOutlined } from '@ant-design/icons';
import { formatFileSize } from '@/lib/constants';
import FileTypeIcon from '@/components/FileTypeIcon';
import PresenceBar from './PresenceBar';
import PdfPreviewer from './PdfPreviewer';
import ExcelPreviewer from './ExcelPreviewer';
import ImagePreviewer from './ImagePreviewer';
import ZipPreviewer from './ZipPreviewer';
import OfficeDocumentPreviewer from './OfficeDocumentPreviewer';
import LegacyOrFallbackPreviewer from './LegacyOrFallbackPreviewer';

export interface ViewerFileItem {
  id: string;
  originalName: string;
  ext: string;
  sizeBytes: number;
  version: number;
}

export default function DocumentPackageViewer({
  submissionId,
  files,
  historyFiles = [],
  showPresence = true,
  initialFileId,
}: {
  submissionId: string;
  files: ViewerFileItem[];
  historyFiles?: ViewerFileItem[];
  showPresence?: boolean;
  initialFileId?: string;
}) {
  const [tab, setTab] = useState<'latest' | 'history'>('latest');
  const activeList = tab === 'history' && historyFiles.length > 0 ? historyFiles : files;

  const [selectedFileId, setSelectedFileId] = useState<string>(
    initialFileId || files[0]?.id || ''
  );

  useEffect(() => {
    if (tab === 'history' && historyFiles.length === 0) {
      setTab('latest');
    }
  }, [tab, historyFiles.length]);

  useEffect(() => {
    if (!activeList.some((f) => f.id === selectedFileId)) {
      setSelectedFileId(activeList[0]?.id || '');
    }
  }, [activeList, selectedFileId]);

  const activeFile =
    activeList.find((f) => f.id === selectedFileId) || activeList[0];

  const renderPreview = (file: ViewerFileItem) => {
    const ext = file.ext.toLowerCase();
    const previewUrl = `/api/files/${file.id}/preview`;
    const downloadUrl = `/api/files/${file.id}/download`;

    if (ext === '.pdf') {
      return (
        <PdfPreviewer
          previewUrl={previewUrl}
          originalName={file.originalName}
          downloadUrl={downloadUrl}
        />
      );
    }
    if (
      ext === '.docx' ||
      ext === '.doc' ||
      ext === '.pptx' ||
      ext === '.ppt'
    ) {
      return (
        <OfficeDocumentPreviewer
          key={file.id}
          fileId={file.id}
          ext={file.ext}
          originalName={file.originalName}
          sizeBytes={file.sizeBytes}
          downloadUrl={downloadUrl}
        />
      );
    }
    if (ext === '.xlsx' || ext === '.xls') {
      return (
        <ExcelPreviewer
          previewUrl={previewUrl}
          originalName={file.originalName}
          downloadUrl={downloadUrl}
        />
      );
    }
    if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') {
      return (
        <ImagePreviewer
          previewUrl={previewUrl}
          originalName={file.originalName}
          downloadUrl={downloadUrl}
        />
      );
    }
    if (ext === '.zip') {
      return (
        <ZipPreviewer
          previewUrl={previewUrl}
          originalName={file.originalName}
          downloadUrl={downloadUrl}
        />
      );
    }

    return (
      <LegacyOrFallbackPreviewer
        fileId={file.id}
        ext={file.ext}
        originalName={file.originalName}
        sizeBytes={file.sizeBytes}
        downloadUrl={downloadUrl}
      />
    );
  };

  if (files.length === 0 && historyFiles.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8">
        <Empty description="当前材料包内暂无可阅览文件" />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
      {/* 顶部工具条：多人在线感知 + 整包打包下载 */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-gradient-to-r from-slate-50 via-white to-blue-50/30 border-b border-slate-200/90">
        <div className="flex flex-wrap items-center gap-2">
          {showPresence && <PresenceBar submissionId={submissionId} />}
          {activeFile && (
            <Tag
              color={tab === 'history' ? 'orange' : 'geekblue'}
              style={{ marginInlineEnd: 0 }}
            >
              {tab === 'history' ? '历史旧版：' : '正在查看：'}
              {activeFile.originalName} (v{activeFile.version})
            </Tag>
          )}
        </div>

        <Space size="small" wrap>
          {activeFile && (
            <a href={`/api/files/${activeFile.id}/download`}>
              <Button size="small" icon={<DownloadOutlined />}>
                下载当前文件
              </Button>
            </a>
          )}
          <a href={`/api/submissions/${submissionId}/download-zip`}>
            <Button size="small" type="primary" icon={<FileZipOutlined />}>
              整包打包下载 (.zip)
            </Button>
          </a>
        </Space>
      </div>

      {/* 主体：左侧文件清单 + 右侧在线阅读区 */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200/90 bg-slate-50/60 p-3 space-y-2.5 max-h-64 lg:max-h-[700px] overflow-auto">
          {historyFiles.length > 0 ? (
            <Segmented
              block
              size="small"
              value={tab}
              onChange={(val) => setTab(val as 'latest' | 'history')}
              options={[
                { label: `最新版 (${files.length})`, value: 'latest' },
                { label: `历史旧版 (${historyFiles.length})`, value: 'history' },
              ]}
            />
          ) : (
            <div className="text-xs font-semibold text-slate-600 px-1 pb-1 flex items-center justify-between">
              <span>材料包文件列表</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-600 text-[11px]">
                {files.length} 份
              </span>
            </div>
          )}

          {activeList.map((file) => {
            const isSelected = activeFile?.id === file.id;
            return (
              <div
                key={file.id}
                onClick={() => setSelectedFileId(file.id)}
                className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/15 shadow-sm'
                    : 'border-slate-200/90 bg-white hover:border-blue-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileTypeIcon ext={file.ext} size={16} withBg />
                    <div className="min-w-0">
                      <Typography.Text
                        strong={isSelected}
                        className={`text-xs sm:text-sm block break-all leading-snug ${
                          isSelected ? 'text-blue-900' : 'text-slate-800'
                        }`}
                      >
                        {file.originalName}
                      </Typography.Text>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {formatFileSize(file.sizeBytes)} · v{file.version}
                      </div>
                    </div>
                  </div>
                  <a
                    href={`/api/files/${file.id}/download`}
                    onClick={(e) => e.stopPropagation()}
                    title="下载源文件"
                  >
                    <Button size="small" type="text" icon={<DownloadOutlined />} />
                  </a>
                </div>
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-9 p-3 sm:p-4 bg-slate-100/70 min-h-[520px]">
          {activeFile && renderPreview(activeFile)}
        </div>
      </div>
    </div>
  );
}
