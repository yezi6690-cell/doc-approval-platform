'use client';

import React, { useMemo, useState } from 'react';
import { Button, Card, Tree } from 'antd';
import type { DataNode } from 'antd/es/tree';
import {
  FolderOpenOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
} from '@ant-design/icons';
import type { CategoryTreeNode } from '@/lib/categories';

function toTreeNodes(nodes: CategoryTreeNode[]): DataNode[] {
  return nodes.map((n) => ({
    key: n.id,
    title: (
      <span className="flex items-center justify-between gap-2 text-xs sm:text-[13px] py-0.5">
        <span className="truncate text-slate-700">{n.name}</span>
        {typeof n.submissionCount === 'number' && n.submissionCount > 0 && (
          <span className="text-[11px] font-medium bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full shrink-0">
            {n.submissionCount}
          </span>
        )}
      </span>
    ),
    children: n.children.length > 0 ? toTreeNodes(n.children) : undefined,
  }));
}

export default function CategoryTreePanel({
  tree,
  selectedCategoryId,
  onSelect,
}: {
  tree: CategoryTreeNode[];
  selectedCategoryId?: string;
  onSelect: (categoryId: string | undefined) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);

  const treeData = useMemo<DataNode[]>(() => {
    return [
      {
        key: '__ALL__',
        title: (
          <span className="font-semibold text-xs sm:text-[13px] text-slate-800 py-0.5 inline-block">
            全部归档目录
          </span>
        ),
        children: toTreeNodes(tree),
      },
    ];
  }, [tree]);

  if (collapsed) {
    return (
      <div className="shrink-0 lg:sticky lg:top-[76px]">
        <Button
          icon={<MenuUnfoldOutlined />}
          onClick={() => setCollapsed(false)}
          title="展开目录树"
          className="shadow-sm"
        >
          展开目录树
        </Button>
      </div>
    );
  }

  return (
    <Card
      size="small"
      className="w-full lg:w-64 shrink-0 border-slate-200/90 lg:sticky lg:top-[76px]"
      title={
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
          <span className="w-6 h-6 rounded-md bg-blue-50 text-blue-700 inline-flex items-center justify-center">
            <FolderOpenOutlined style={{ fontSize: 13 }} />
          </span>
          <span>归档目录树</span>
        </span>
      }
      extra={
        <Button
          type="text"
          size="small"
          icon={<MenuFoldOutlined />}
          onClick={() => setCollapsed(true)}
          title="收起目录树"
        />
      }
      styles={{ body: { padding: '10px 8px' } }}
    >
      <Tree
        blockNode
        defaultExpandAll
        selectedKeys={[selectedCategoryId || '__ALL__']}
        treeData={treeData}
        onSelect={(keys) => {
          const picked = keys[0] ? String(keys[0]) : '__ALL__';
          onSelect(picked === '__ALL__' ? undefined : picked);
        }}
      />
    </Card>
  );
}
