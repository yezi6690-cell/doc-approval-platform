'use client';

import React, { useEffect, useState } from 'react';
import { Spin } from 'antd';
import PdfPreviewer from './PdfPreviewer';
import DocxPreviewer from './DocxPreviewer';
import PptxPreviewer from './PptxPreviewer';
import LegacyOrFallbackPreviewer from './LegacyOrFallbackPreviewer';

export default function OfficeDocumentPreviewer({
  fileId,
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
  const [checking, setChecking] = useState(true);
  const [preferPdf, setPreferPdf] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setChecking(true);
    setFallbackMode(false);
    setPreferPdf(false);

    fetch(`/api/files/${fileId}/preview-info`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.preferPdf) {
          setPreferPdf(true);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fileId]);

  if (checking) {
    return (
      <div className="py-24 text-center bg-slate-50 rounded-lg border border-slate-200 min-h-[460px] flex items-center justify-center">
        <Spin description="正在检测 Office 1:1 高保真排版引擎..." />
      </div>
    );
  }

  if (preferPdf && !fallbackMode) {
    return (
      <PdfPreviewer
        previewUrl={`/api/files/${fileId}/office-pdf`}
        originalName={originalName}
        downloadUrl={downloadUrl}
        loadingText="正在生成与本地完全一致的 1:1 原貌排版视图，请稍候..."
        badgeText="1:1 原貌排版"
        onLoadFailed={() => setFallbackMode(true)}
      />
    );
  }

  const previewUrl = `/api/files/${fileId}/preview`;
  if (normalizedExt === '.docx') {
    return (
      <DocxPreviewer
        previewUrl={previewUrl}
        originalName={originalName}
        downloadUrl={downloadUrl}
      />
    );
  }

  if (normalizedExt === '.pptx') {
    return (
      <PptxPreviewer
        previewUrl={previewUrl}
        originalName={originalName}
        downloadUrl={downloadUrl}
      />
    );
  }

  return (
    <LegacyOrFallbackPreviewer
      fileId={fileId}
      ext={ext}
      originalName={originalName}
      sizeBytes={sizeBytes}
      downloadUrl={downloadUrl}
    />
  );
}
