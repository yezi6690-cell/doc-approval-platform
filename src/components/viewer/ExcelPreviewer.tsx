'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Input, Space, Spin, Tabs } from 'antd';
import {
  DownloadOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  SearchOutlined,
} from '@ant-design/icons';

interface SheetData {
  name: string;
  rows: string[][];
}

function getColLabel(index: number): string {
  let label = '';
  let n = index;
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

export default function ExcelPreviewer({
  previewUrl,
  downloadUrl,
}: {
  previewUrl: string;
  originalName: string;
  downloadUrl: string;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [activeSheet, setActiveSheet] = useState('');
  const [filterText, setFilterText] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setFilterText('');

    (async () => {
      try {
        const res = await fetch(previewUrl, {
          signal: controller.signal,
          credentials: 'include',
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buffer = await res.arrayBuffer();
        if (controller.signal.aborted) return;

        const XLSX = await import('xlsx');
        const wb = XLSX.read(buffer, { type: 'array' });
        const parsed: SheetData[] = wb.SheetNames.map((name) => {
          const ws = wb.Sheets[name];
          const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
            header: 1,
            defval: '',
          });
          const rows = rawRows.map((r) =>
            (Array.isArray(r) ? r : []).map((cell) =>
              cell === null || cell === undefined ? '' : String(cell)
            )
          );
          return { name, rows };
        });

        setSheets(parsed);
        setActiveSheet(parsed[0]?.name || '');
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? `Excel 表格解析失败：${err.message}`
              : 'Excel 表格解析失败'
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

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const currentSheet = useMemo(
    () => sheets.find((s) => s.name === activeSheet) || sheets[0],
    [sheets, activeSheet]
  );

  const maxCols = useMemo(() => {
    if (!currentSheet) return 0;
    return Math.max(
      1,
      ...currentSheet.rows.map((r) => r.length)
    );
  }, [currentSheet]);

  const { headerRow, bodyRows } = useMemo(() => {
    if (!currentSheet || currentSheet.rows.length === 0) {
      return { headerRow: [] as string[], bodyRows: [] as string[][] };
    }
    const [first, ...rest] = currentSheet.rows;
    const kw = filterText.trim().toLowerCase();
    const filtered = kw
      ? rest.filter((row) =>
          row.some((cell) => cell.toLowerCase().includes(kw))
        )
      : rest;
    return { headerRow: first, bodyRows: filtered };
  }, [currentSheet, filterText]);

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
      className="flex flex-col bg-white rounded-lg overflow-hidden border border-slate-200 h-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white border-b border-slate-200">
        <Space size="small" wrap>
          <Input
            size="small"
            allowClear
            prefix={<SearchOutlined className="text-slate-400" />}
            placeholder="表格内关键词过滤..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            style={{ width: 220 }}
          />
          {currentSheet && (
            <span className="text-xs text-slate-500">
              共 {bodyRows.length} / {Math.max(0, currentSheet.rows.length - 1)} 行数据
            </span>
          )}
        </Space>

        <Space size="small">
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

      <div className="flex-1 overflow-auto min-h-[420px] max-h-[560px]">
        {loading ? (
          <div className="py-20 text-center">
            <Spin description="正在解析工作簿..." />
          </div>
        ) : !currentSheet || currentSheet.rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            当前工作表暂无单元格内容
          </div>
        ) : (
          <table className="w-full border-collapse text-xs text-slate-800">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-100 text-slate-500">
                <th className="border border-slate-200 px-2 py-1.5 text-center w-10 bg-slate-100">
                  #
                </th>
                {Array.from({ length: maxCols }).map((_, idx) => (
                  <th
                    key={idx}
                    className="border border-slate-200 px-2.5 py-1 text-center font-mono font-normal bg-slate-100"
                  >
                    {getColLabel(idx)}
                  </th>
                ))}
              </tr>
              <tr className="bg-blue-50/90 font-semibold text-slate-900">
                <th className="border border-slate-200 px-2 py-2 text-center bg-blue-50">
                  1
                </th>
                {Array.from({ length: maxCols }).map((_, idx) => (
                  <th
                    key={idx}
                    className="border border-slate-200 px-3 py-2 text-left whitespace-nowrap bg-blue-50"
                  >
                    {headerRow[idx] ?? ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={maxCols + 1}
                    className="text-center py-8 text-slate-400 border border-slate-200"
                  >
                    未匹配到符合筛选条件的数据行
                  </td>
                </tr>
              ) : (
                bodyRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}
                  >
                    <td className="border border-slate-200 px-2 py-1.5 text-center text-slate-400 bg-slate-50">
                      {rIdx + 2}
                    </td>
                    {Array.from({ length: maxCols }).map((_, cIdx) => (
                      <td
                        key={cIdx}
                        className="border border-slate-200 px-3 py-1.5 max-w-[320px] break-words"
                      >
                        {row[cIdx] ?? ''}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {sheets.length > 0 && (
        <div className="border-t border-slate-200 px-3 bg-slate-50">
          <Tabs
            size="small"
            tabPlacement="bottom"
            activeKey={activeSheet}
            onChange={setActiveSheet}
            items={sheets.map((s) => ({
              key: s.name,
              label: s.name,
            }))}
            style={{ marginBottom: 0 }}
          />
        </div>
      )}
    </div>
  );
}
