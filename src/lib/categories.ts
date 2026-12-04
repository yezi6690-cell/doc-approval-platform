import { prisma } from './prisma';

export interface CategoryRecord {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  createdAt: Date;
}

export interface CategoryTreeNode {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  createdAt: string;
  submissionCount?: number;
  children: CategoryTreeNode[];
}

export function buildCategoryTree(
  categories: (CategoryRecord & { _count?: { submissions: number } })[]
): CategoryTreeNode[] {
  const nodeMap = new Map<string, CategoryTreeNode>();
  const roots: CategoryTreeNode[] = [];

  for (const cat of categories) {
    nodeMap.set(cat.id, {
      id: cat.id,
      name: cat.name,
      parentId: cat.parentId,
      sortOrder: cat.sortOrder,
      createdAt: cat.createdAt.toISOString(),
      submissionCount: cat._count?.submissions ?? 0,
      children: [],
    });
  }

  for (const cat of categories) {
    const node = nodeMap.get(cat.id)!;
    if (cat.parentId && nodeMap.has(cat.parentId)) {
      nodeMap.get(cat.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortRecursive = (nodes: CategoryTreeNode[]) => {
    nodes.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh-CN'));
    for (const child of nodes) {
      sortRecursive(child.children);
    }
  };
  sortRecursive(roots);

  return roots;
}

export async function getDescendantCategoryIds(categoryId: string): Promise<string[]> {
  const all = await prisma.category.findMany({
    select: { id: true, parentId: true },
  });

  const childrenMap = new Map<string, string[]>();
  for (const item of all) {
    if (item.parentId) {
      const list = childrenMap.get(item.parentId) ?? [];
      list.push(item.id);
      childrenMap.set(item.parentId, list);
    }
  }

  const result: string[] = [];
  const queue: string[] = [categoryId];
  const visited = new Set<string>();

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    result.push(current);
    const children = childrenMap.get(current) ?? [];
    queue.push(...children);
  }

  return result;
}

export async function getCategoryPathMap(): Promise<Map<string, string>> {
  const all = await prisma.category.findMany({
    select: { id: true, name: true, parentId: true },
  });
  const byId = new Map(all.map((c) => [c.id, c]));
  const pathMap = new Map<string, string>();

  for (const cat of all) {
    const parts: string[] = [];
    let cur: typeof cat | undefined = cat;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      parts.unshift(cur.name);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    pathMap.set(cat.id, parts.join(' / '));
  }

  return pathMap;
}
