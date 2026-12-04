'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button, Space } from 'antd';
import {
  DownloadOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  RotateLeftOutlined,
  RotateRightOutlined,
  UndoOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons';

export default function ImagePreviewer({
  previewUrl,
  originalName,
  downloadUrl,
}: {
  previewUrl: string;
  originalName: string;
  downloadUrl: string;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    setScale(1);
    setRotation(0);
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

  return (
    <div
      ref={wrapperRef}
      className="flex flex-col bg-slate-900 rounded-lg overflow-hidden border border-slate-200 h-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white border-b border-slate-200">
        <span className="text-xs text-slate-500">
          缩放：{Math.round(scale * 100)}% · 旋转：{rotation}°
        </span>
        <Space size="small" wrap>
          <Button
            size="small"
            icon={<ZoomOutOutlined />}
            onClick={() => setScale((s) => Math.max(0.25, Number((s - 0.25).toFixed(2))))}
          />
          <Button
            size="small"
            icon={<ZoomInOutlined />}
            onClick={() => setScale((s) => Math.min(3, Number((s + 0.25).toFixed(2))))}
          />
          <Button
            size="small"
            icon={<RotateLeftOutlined />}
            onClick={() => setRotation((r) => (r - 90) % 360)}
          />
          <Button
            size="small"
            icon={<RotateRightOutlined />}
            onClick={() => setRotation((r) => (r + 90) % 360)}
          />
          <Button
            size="small"
            icon={<UndoOutlined />}
            onClick={() => {
              setScale(1);
              setRotation(0);
            }}
          >
            重置
          </Button>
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

      <div className="flex-1 overflow-auto p-6 flex items-center justify-center min-h-[460px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={previewUrl}
          alt={originalName}
          style={{
            transform: `scale(${scale}) rotate(${rotation}deg)`,
            transition: 'transform 0.15s ease',
            maxWidth: '100%',
            maxHeight: '72vh',
            objectFit: 'contain',
          }}
        />
      </div>
    </div>
  );
}
