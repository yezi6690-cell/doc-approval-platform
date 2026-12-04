'use client';

import React from 'react';
import { TreeSelect } from 'antd';
import type { CategoryTreeNode } from '@/lib/categories';

interface TreeSelectOption {
  value: string;
  title: string;
  children?: TreeSelectOption[];
}

function mapToTreeOptions(nodes: CategoryTreeNode[]): TreeSelectOption[] {
  return nodes.map((node) => ({
    value: node.id,
    title: node.name,
    children:
      node.children && node.children.length > 0
        ? mapToTreeOptions(node.children)
        : undefined,
  }));
}

export default function CategoryTreeSelect({
  tree,
  value,
  onChange,
  placeholder = '请选择归档分类目录',
  allowClear = true,
  style,
}: {
  tree: CategoryTreeNode[];
  value?: string;
  onChange?: (val: string | undefined) => void;
  placeholder?: string;
  allowClear?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <TreeSelect
      treeData={mapToTreeOptions(tree)}
      value={value}
      onChange={(v) => onChange?.(v)}
      placeholder={placeholder}
      allowClear={allowClear}
      treeDefaultExpandAll
      showSearch
      treeNodeFilterProp="title"
      style={{ width: '100%', ...style }}
    />
  );
}
