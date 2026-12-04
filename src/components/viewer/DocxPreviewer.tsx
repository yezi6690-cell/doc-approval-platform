'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Select, Space, Spin } from 'antd';
import {
  DownloadOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
} from '@ant-design/icons';

export default function DocxPreviewer({
  previewUrl,
  downloadUrl,
}: {
  previewUrl: string;
  originalName: string;
  downloadUrl: string;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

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
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const buffer = await res.arrayBuffer();
        if (controller.signal.aborted || !contentRef.current) return;

        contentRef.current.innerHTML = '';
        const { renderAsync } = await import('docx-preview');
        await renderAsync(buffer, contentRef.current, undefined, {
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
          useBase64URL: true,
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? `Word 文档渲染失败：${err.message}`
              : 'Word 文档渲染失败'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();

    return () => {
      controller.abort();
      if (contentRef.current) {
        contentRef.current.innerHTML = '';
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!wrapperRef.current) return;
    if (document.fullscreenElement === wrapperRef.current) {
      await document.exitFullscreen();
    } else {
      await wrapperRef.current.requestFullscreen();
    }
  };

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
    <div
      ref={wrapperRef}
      className="flex flex-col bg-slate-200/70 rounded-lg overflow-hidden border border-slate-200 h-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white border-b border-slate-200">
        <span className="text-xs text-slate-500">
          Word (.docx) 高保真网页阅读视图（只读）
        </span>
        <Space size="small">
          <Select
            size="small"
            value={scale}
            onChange={setScale}
            style={{ width: 92 }}
            options={[
              { value: 0.75, label: '75%' },
              { value: 0.9, label: '90%' },
              { value: 1, label: '100%' },
              { value: 1.2, label: '120%' },
            ]}
          />
          <Button
            size="small"
            icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
            onClick={toggleFullscreen}
          >
            {isFullscreen ? '退出全屏' : '全屏'}
          </Button>
          <a href={downloadUrl}>
            <Button size="small" icon={<DownloadOutlined />}>
              下载
            </Button>
          </a>
        </Space>
      </div>

      <div className="flex-1 overflow-auto min-h-[460px]">
        {loading && (
          <div className="py-20 text-center">
            <Spin description="正在解析排版 Word 文档..." />
          </div>
        )}
        <div
          style={{
            width: 'max-content',
            minWidth: '100%',
            padding: '20px 24px',
          }}
        >
          <div
            ref={contentRef}
            style={{
              zoom: scale,
              margin: '0 auto',
              width: 'max-content',
            }}
          />
        </div>
      </div>
    </div>
  );
}
