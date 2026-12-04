'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, InputNumber, Select, Space, Spin, Tag } from 'antd';
import {
  DownloadOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  LeftOutlined,
  RightOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons';

type ScaleMode = 'fit' | 0.75 | 1.0 | 1.25 | 1.5 | 2.0;

export default function PdfPreviewer({
  previewUrl,
  downloadUrl,
  loadingText = '正在解析 PDF 文档...',
  badgeText,
  onLoadFailed,
}: {
  previewUrl: string;
  originalName: string;
  downloadUrl: string;
  loadingText?: string;
  badgeText?: string;
  onLoadFailed?: () => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onLoadFailedRef = useRef(onLoadFailed);
  onLoadFailedRef.current = onLoadFailed;

  const pdfDocRef = useRef<{
    numPages: number;
    getPage: (n: number) => Promise<{
      getViewport: (opts: { scale: number }) => { width: number; height: number };
      render: (opts: {
        canvasContext: CanvasRenderingContext2D;
        canvas: HTMLCanvasElement;
        viewport: { width: number; height: number };
      }) => { promise: Promise<void>; cancel: () => void };
    }>;
    destroy?: () => Promise<void>;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [scaleMode, setScaleMode] = useState<ScaleMode | number>('fit');
  const [containerWidth, setContainerWidth] = useState<number>(760);
  const [pageBaseWidth, setPageBaseWidth] = useState<number>(595);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // 监测滚动容器可用宽度，实现“适应页宽 (fit)”自适应缩放
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setContainerWidth(w);
      }
    };

    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading]);

  const computeEffectiveScale = useCallback(() => {
    if (scaleMode === 'fit') {
      const availableWidth = Math.max(280, containerWidth - 48);
      const raw = availableWidth / Math.max(200, pageBaseWidth);
      return Math.min(2.0, Math.max(0.5, Number(raw.toFixed(3))));
    }
    return scaleMode;
  }, [scaleMode, containerWidth, pageBaseWidth]);

  const effectiveScale = computeEffectiveScale();

  useEffect(() => {
    let cancelled = false;
    let activeLoadingTask: { destroy: () => void | Promise<void> } | null = null;
    setLoading(true);
    setError(null);
    setNumPages(0);
    setPageNumber(1);

    (async () => {
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/workers/pdf.worker.min.mjs';

        const loadingTask = pdfjsLib.getDocument({
          url: previewUrl,
          withCredentials: true,
        });
        activeLoadingTask = loadingTask;
        const doc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        pdfDocRef.current = doc as unknown as typeof pdfDocRef.current;
        setNumPages(doc.numPages);
      } catch (err) {
        if (!cancelled) {
          if (onLoadFailedRef.current) {
            onLoadFailedRef.current();
            return;
          }
          setError(
            err instanceof Error
              ? `PDF 加载失败：${err.message}`
              : 'PDF 加载失败，请尝试下载源文件查阅'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      pdfDocRef.current = null;
      if (activeLoadingTask) {
        Promise.resolve(activeLoadingTask.destroy()).catch(() => undefined);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || numPages === 0) return;

    let cancelled = false;
    let currentRenderTask: { cancel: () => void } | null = null;
    setRendering(true);

    (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        if (baseViewport.width > 0 && Math.abs(baseViewport.width - pageBaseWidth) > 1) {
          setPageBaseWidth(baseViewport.width);
        }

        const renderScale =
          scaleMode === 'fit'
            ? Math.min(
                2.0,
                Math.max(
                  0.5,
                  Math.max(280, containerWidth - 48) /
                    Math.max(200, baseViewport.width)
                )
              )
            : scaleMode;

        const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        const cssViewport = page.getViewport({ scale: renderScale });
        const renderViewport = page.getViewport({ scale: renderScale * dpr });

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(cssViewport.width)}px`;
        canvas.style.height = `${Math.floor(cssViewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const task = page.render({
          canvasContext: ctx,
          canvas,
          viewport: renderViewport,
        });
        currentRenderTask = task;
        await task.promise;
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== 'RenderingCancelledException') {
          setError('PDF 页面渲染失败');
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        currentRenderTask?.cancel();
      } catch {
        // Ignore
      }
    };
  }, [numPages, pageNumber, scaleMode, containerWidth, pageBaseWidth]);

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
        <Space size="small" wrap>
          <Button
            size="small"
            icon={<LeftOutlined />}
            disabled={pageNumber <= 1 || loading}
            onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
          />
          <span className="text-xs text-slate-600 flex items-center gap-1">
            第
            <InputNumber
              size="small"
              min={1}
              max={Math.max(1, numPages)}
              value={pageNumber}
              disabled={numPages === 0}
              onChange={(val) => {
                if (typeof val === 'number' && val >= 1 && val <= numPages) {
                  setPageNumber(val);
                }
              }}
              style={{ width: 56 }}
            />
            / {numPages || '-'} 页
          </span>
          <Button
            size="small"
            icon={<RightOutlined />}
            disabled={pageNumber >= numPages || loading}
            onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
          />
          {badgeText && (
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>
              {badgeText}
            </Tag>
          )}
        </Space>

        <Space size="small" wrap>
          <Button
            size="small"
            icon={<ZoomOutOutlined />}
            disabled={effectiveScale <= 0.6}
            onClick={() => {
              const next = Math.max(
                0.5,
                Number((effectiveScale - 0.25).toFixed(2))
              );
              setScaleMode(next);
            }}
          />
          <Select
            size="small"
            value={scaleMode}
            onChange={(val) => setScaleMode(val)}
            style={{ width: 108 }}
            options={[
              { value: 'fit', label: '适应页宽' },
              { value: 0.75, label: '75%' },
              { value: 1.0, label: '100%' },
              { value: 1.25, label: '125%' },
              { value: 1.5, label: '150%' },
              { value: 2.0, label: '200%' },
              ...(typeof scaleMode === 'number' &&
              ![0.75, 1.0, 1.25, 1.5, 2.0].includes(scaleMode)
                ? [{ value: scaleMode, label: `${Math.round(scaleMode * 100)}%` }]
                : []),
            ]}
          />
          <Button
            size="small"
            icon={<ZoomInOutlined />}
            disabled={effectiveScale >= 2.25}
            onClick={() => {
              const next = Math.min(
                2.25,
                Number((effectiveScale + 0.25).toFixed(2))
              );
              setScaleMode(next);
            }}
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

      {/* 不使用 flex justify-center，避免放大/窄屏时左侧溢出被不可滚区域裁切 */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-auto min-h-[460px]"
      >
        {loading ? (
          <div className="py-20 text-center">
            <Spin description={loadingText} />
          </div>
        ) : (
          <div
            style={{
              width: 'max-content',
              minWidth: '100%',
              padding: '20px 24px',
            }}
          >
            <div
              className="relative shadow-md bg-white"
              style={{ margin: '0 auto', width: 'max-content' }}
            >
              {rendering && (
                <div className="absolute inset-0 bg-white/50 flex items-center justify-center z-10">
                  <Spin size="small" />
                </div>
              )}
              <canvas ref={canvasRef} className="block" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
