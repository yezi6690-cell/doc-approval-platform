'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Space, Spin, Tag, Typography } from 'antd';
import {
  DownloadOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  LeftOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { parsePptxBuffer, type PptxSlideData } from '@/lib/pptx-parser';

export default function PptxPreviewer({
  previewUrl,
  downloadUrl,
}: {
  previewUrl: string;
  originalName: string;
  downloadUrl: string;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [slides, setSlides] = useState<PptxSlideData[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setSlides([]);
    setCurrentIdx(0);

    (async () => {
      try {
        const res = await fetch(previewUrl, {
          signal: controller.signal,
          credentials: 'include',
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buffer = await res.arrayBuffer();
        if (controller.signal.aborted) return;

        cleanupRef.current?.();
        const parsed = await parsePptxBuffer(buffer);
        if (controller.signal.aborted) {
          parsed.cleanup();
          return;
        }
        cleanupRef.current = parsed.cleanup;
        setSlides(parsed.slides);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? `PPTX 幻灯片解析失败：${err.message}`
              : 'PPTX 幻灯片解析失败'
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
      cleanupRef.current?.();
      cleanupRef.current = null;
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

  const activeSlide = slides[currentIdx];

  return (
    <div
      ref={wrapperRef}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') setCurrentIdx((i) => Math.max(0, i - 1));
        if (e.key === 'ArrowRight')
          setCurrentIdx((i) => Math.min(slides.length - 1, i + 1));
      }}
      className="flex flex-col bg-slate-200/70 rounded-lg overflow-hidden border border-slate-200 h-full outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white border-b border-slate-200">
        <Space size="small">
          <Button
            size="small"
            icon={<LeftOutlined />}
            disabled={currentIdx <= 0 || loading}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
          >
            上一页
          </Button>
          <span className="text-xs text-slate-600 px-1">
            第 {slides.length > 0 ? currentIdx + 1 : 0} / {slides.length} 页
          </span>
          <Button
            size="small"
            icon={<RightOutlined />}
            disabled={currentIdx >= slides.length - 1 || loading}
            onClick={() =>
              setCurrentIdx((i) => Math.min(slides.length - 1, i + 1))
            }
          >
            下一页
          </Button>
        </Space>

        <Space size="small">
          <Tag color="blue">纯本地 PPTX 幻灯片阅览模式</Tag>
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

      {loading ? (
        <div className="py-24 text-center flex-1">
          <Spin description="正在解析 PPTX 幻灯片结构与图片..." />
        </div>
      ) : slides.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500 flex-1">
          未检测到幻灯片内容，请点击右上角下载源文件查看
        </div>
      ) : (
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-[450px]">
          {/* 幻灯片页码缩略目录 */}
          <div className="md:w-52 bg-white border-b md:border-b-0 md:border-r border-slate-200 overflow-auto p-2 flex md:flex-col gap-1.5 shrink-0 max-h-36 md:max-h-none">
            {slides.map((s, idx) => (
              <button
                key={s.slideNumber}
                type="button"
                onClick={() => setCurrentIdx(idx)}
                className={`text-left px-2.5 py-2 rounded border text-xs transition-colors shrink-0 md:shrink ${
                  idx === currentIdx
                    ? 'border-blue-600 bg-blue-50 text-blue-900 font-medium'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="text-[11px] text-slate-400">
                  幻灯片 {idx + 1}
                </div>
                <div className="truncate max-w-[160px]">{s.title}</div>
              </button>
            ))}
          </div>

          {/* 幻灯片主展示区 */}
          <div className="flex-1 overflow-auto p-4 sm:p-6 flex items-start justify-center">
            {activeSlide && (
              <div className="w-full max-w-3xl bg-white rounded-xl shadow-md border border-slate-200 p-6 sm:p-8 space-y-5 min-h-[360px]">
                <div className="border-b border-slate-100 pb-3">
                  <Tag color="geekblue" className="mb-2">
                    Slide {currentIdx + 1} / {slides.length}
                  </Tag>
                  <Typography.Title level={4} style={{ margin: 0, color: '#0f172a' }}>
                    {activeSlide.title}
                  </Typography.Title>
                </div>

                {activeSlide.paragraphs.length > 0 ? (
                  <div className="space-y-2.5 text-sm sm:text-base text-slate-700 leading-relaxed">
                    {activeSlide.paragraphs.map((line, i) => (
                      <div key={i} className="pl-2 border-l-2 border-blue-200">
                        {line}
                      </div>
                    ))}
                  </div>
                ) : (
                  activeSlide.images.length === 0 && (
                    <Typography.Text type="secondary">
                      （此页暂无可提取正文要点）
                    </Typography.Text>
                  )
                )}

                {activeSlide.images.length > 0 && (
                  <div className="pt-2 space-y-3">
                    <div className="text-xs font-medium text-slate-500">
                      幻灯片内嵌图片（{activeSlide.images.length}）
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {activeSlide.images.map((img, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 p-2 flex items-center justify-center"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.url}
                            alt={img.name}
                            className="max-h-64 object-contain"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
