'use client';

import React from 'react';
import { Tag, Space } from 'antd';
import { LockOutlined } from '@ant-design/icons';
import {
  SUBMISSION_STATUS_META,
  type SubmissionStatus,
} from '@/lib/constants';

export default function StatusTag({
  status,
  isLocked,
  showLock = true,
}: {
  status: string;
  isLocked?: boolean;
  showLock?: boolean;
}) {
  const meta =
    SUBMISSION_STATUS_META[status as SubmissionStatus] ?? {
      label: status,
      color: 'default',
    };

  return (
    <Space size={4} wrap>
      <Tag color={meta.color} style={{ marginInlineEnd: 0 }}>
        {meta.label}
      </Tag>
      {showLock && isLocked && (
        <Tag
          icon={<LockOutlined />}
          color="geekblue"
          style={{ marginInlineEnd: 0 }}
        >
          已锁定
        </Tag>
      )}
    </Space>
  );
}
