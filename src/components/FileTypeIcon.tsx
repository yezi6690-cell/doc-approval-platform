'use client';

import React from 'react';
import {
  FileWordOutlined,
  FileExcelOutlined,
  FilePptOutlined,
  FilePdfOutlined,
  FileImageOutlined,
  FileZipOutlined,
  FileOutlined,
} from '@ant-design/icons';

const FILE_TYPE_THEME: Record<
  string,
  { icon: React.ComponentType<{ style?: React.CSSProperties }>; color: string; bg: string }
> = {
  '.doc': { icon: FileWordOutlined, color: '#2563eb', bg: '#eff6ff' },
  '.docx': { icon: FileWordOutlined, color: '#2563eb', bg: '#eff6ff' },
  '.xls': { icon: FileExcelOutlined, color: '#16a34a', bg: '#f0fdf4' },
  '.xlsx': { icon: FileExcelOutlined, color: '#16a34a', bg: '#f0fdf4' },
  '.ppt': { icon: FilePptOutlined, color: '#ea580c', bg: '#fff7ed' },
  '.pptx': { icon: FilePptOutlined, color: '#ea580c', bg: '#fff7ed' },
  '.pdf': { icon: FilePdfOutlined, color: '#dc2626', bg: '#fef2f2' },
  '.jpg': { icon: FileImageOutlined, color: '#7c3aed', bg: '#f5f3ff' },
  '.jpeg': { icon: FileImageOutlined, color: '#7c3aed', bg: '#f5f3ff' },
  '.png': { icon: FileImageOutlined, color: '#7c3aed', bg: '#f5f3ff' },
  '.zip': { icon: FileZipOutlined, color: '#d97706', bg: '#fffbeb' },
  '.rar': { icon: FileZipOutlined, color: '#d97706', bg: '#fffbeb' },
};

export default function FileTypeIcon({
  ext,
  size = 18,
  withBg = false,
}: {
  ext: string;
  size?: number;
  withBg?: boolean;
}) {
  const normalized = ext.toLowerCase();
  const cfg = FILE_TYPE_THEME[normalized] ?? {
    icon: FileOutlined,
    color: '#64748b',
    bg: '#f1f5f9',
  };
  const IconComp = cfg.icon;

  if (withBg) {
    const boxSize = Math.round(size * 1.75);
    return (
      <span
        className="inline-flex items-center justify-center rounded-lg shrink-0"
        style={{
          width: boxSize,
          height: boxSize,
          backgroundColor: cfg.bg,
        }}
      >
        <IconComp style={{ fontSize: size, color: cfg.color }} />
      </span>
    );
  }

  return <IconComp style={{ fontSize: size, color: cfg.color }} />;
}
