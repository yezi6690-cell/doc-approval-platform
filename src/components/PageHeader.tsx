'use client';

import React from 'react';
import { Typography } from 'antd';

export default function PageHeader({
  title,
  subtitle,
  icon,
  extra,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
        {icon && (
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center text-lg shadow-sm shadow-blue-900/15 shrink-0">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <Typography.Title
            level={4}
            style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#0f172a' }}
          >
            {title}
          </Typography.Title>
          {subtitle && (
            <Typography.Text
              type="secondary"
              className="block text-xs sm:text-[13px] mt-0.5 leading-relaxed text-slate-500"
            >
              {subtitle}
            </Typography.Text>
          )}
        </div>
      </div>

      {extra && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{extra}</div>}
    </div>
  );
}
