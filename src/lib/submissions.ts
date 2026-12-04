import type { AuthUser } from './auth';
import { prisma } from './prisma';
import { getCategoryPathMap } from './categories';

export interface SerializedFileItem {
  id: string;
  logicalFileKey: string;
  version: number;
  isLatest: boolean;
  originalName: string;
  ext: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByHandler: string;
  createdAt: string;
}

export interface SerializedApprovalLogItem {
  id: string;
  action: string;
  comment: string | null;
  version: number;
  createdAt: string;
  operator: {
    id: string;
    displayName: string;
    role: string;
  };
}

export interface SerializedLeaderAssignmentItem {
  id: string;
  round: number;
  isActive: boolean;
  mode: string;
  signType: string | null;
  isRead: boolean;
  readAt: string | null;
  decision: string;
  comment: string | null;
  decidedAt: string | null;
  seniorUser: {
    id: string;
    displayName: string;
  };
}

export interface SubmissionWithDetails {
  id: string;
  title: string;
  description: string | null;
  handlerName: string;
  collegeUserId: string;
  categoryId: string;
  status: string;
  isLocked: boolean;
  currentVersion: number;
  createdAt: Date;
  updatedAt: Date;
  collegeUser: {
    id: string;
    username: string;
    displayName: string;
  };
  category: {
    id: string;
    name: string;
  };
  task?: {
    id: string;
    title: string;
  } | null;
  files: {
    id: string;
    logicalFileKey: string;
    version: number;
    isLatest: boolean;
    originalName: string;
    ext: string;
    mimeType: string;
    sizeBytes: number;
    uploadedByHandler: string;
    createdAt: Date;
  }[];
  approvalLogs?: {
    id: string;
    action: string;
    comment: string | null;
    version: number;
    createdAt: Date;
    operator: {
      id: string;
      displayName: string;
      role: string;
    };
  }[];
  leaderAssignments?: {
    id: string;
    round: number;
    isActive: boolean;
    mode: string;
    signType: string | null;
    isRead: boolean;
    readAt: Date | null;
    decision: string;
    comment: string | null;
    decidedAt: Date | null;
    seniorUser: {
      id: string;
      displayName: string;
    };
  }[];
}

export interface LibrarySubmissionDetailDTO {
  id: string;
  title: string;
  description: string | null;
  handlerName: string;
  status: string;
  isLocked: boolean;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  college: {
    id: string;
    displayName: string;
  };
  category: {
    id: string;
    name: string;
    pathName: string;
  };
  task: {
    id: string;
    title: string;
  } | null;
  canViewInternalDetails: boolean;
  latestFiles: SerializedFileItem[];
  historyFiles?: SerializedFileItem[];
  approvalLogs?: SerializedApprovalLogItem[];
  leaderAssignments?: SerializedLeaderAssignmentItem[];
}

function serializeFile(f: SubmissionWithDetails['files'][number]): SerializedFileItem {
  return {
    id: f.id,
    logicalFileKey: f.logicalFileKey,
    version: f.version,
    isLatest: f.isLatest,
    originalName: f.originalName,
    ext: f.ext,
    mimeType: f.mimeType,
    sizeBytes: f.sizeBytes,
    uploadedByHandler: f.uploadedByHandler,
    createdAt: f.createdAt.toISOString(),
  };
}

/**
 * 内部共享资料库详情序列化（对全部已登录角色透明展示历史版本、流转时间轴与领导批示，仅屏蔽 WITHDRAWN 状态）
 */
export function serializeSubmissionForLibraryDetail(
  submission: SubmissionWithDetails,
  _viewer: AuthUser,
  categoryPathName?: string
): LibrarySubmissionDetailDTO | null {
  if (submission.status === 'WITHDRAWN') {
    return null;
  }

  const latestFiles = submission.files
    .filter((f) => f.isLatest)
    .map(serializeFile);

  const base: LibrarySubmissionDetailDTO = {
    id: submission.id,
    title: submission.title,
    description: submission.description,
    handlerName: submission.handlerName,
    status: submission.status,
    isLocked: submission.isLocked,
    currentVersion: submission.currentVersion,
    createdAt: submission.createdAt.toISOString(),
    updatedAt: submission.updatedAt.toISOString(),
    college: {
      id: submission.collegeUser.id,
      displayName: submission.collegeUser.displayName,
    },
    category: {
      id: submission.category.id,
      name: submission.category.name,
      pathName: categoryPathName || submission.category.name,
    },
    task: submission.task ?? null,
    canViewInternalDetails: true,
    latestFiles,
  };

  return {
    ...base,
    historyFiles: submission.files
      .filter((f) => !f.isLatest)
      .map(serializeFile),
    approvalLogs: (submission.approvalLogs ?? []).map((log) => ({
      id: log.id,
      action: log.action,
      comment: log.comment,
      version: log.version,
      createdAt: log.createdAt.toISOString(),
      operator: {
        id: log.operator.id,
        displayName: log.operator.displayName,
        role: log.operator.role,
      },
    })),
    leaderAssignments: (submission.leaderAssignments ?? []).map((item) => ({
      id: item.id,
      round: item.round,
      isActive: item.isActive,
      mode: item.mode,
      signType: item.signType,
      isRead: item.isRead,
      readAt: item.readAt ? item.readAt.toISOString() : null,
      decision: item.decision,
      comment: item.comment,
      decidedAt: item.decidedAt ? item.decidedAt.toISOString() : null,
      seniorUser: {
        id: item.seniorUser.id,
        displayName: item.seniorUser.displayName,
      },
    })),
  };
}

/**
 * 共享资料库详情查询（全校三类角色只读透明，WITHDRAWN 材料对资料库不可见）
 */
export async function getLibrarySubmissionDetail(
  id: string,
  viewer: AuthUser
): Promise<LibrarySubmissionDetailDTO | null> {
  const meta = await prisma.submission.findUnique({
    where: { id },
    select: { id: true, status: true },
  });

  if (!meta || meta.status === 'WITHDRAWN') {
    return null;
  }

  const pathMap = await getCategoryPathMap();

  const fullSubmission = await prisma.submission.findUnique({
    where: { id },
    include: {
      collegeUser: {
        select: { id: true, username: true, displayName: true },
      },
      category: {
        select: { id: true, name: true },
      },
      task: {
        select: { id: true, title: true },
      },
      files: {
        orderBy: [{ version: 'desc' }, { createdAt: 'asc' }],
      },
      approvalLogs: {
        orderBy: { createdAt: 'desc' },
        include: {
          operator: {
            select: { id: true, displayName: true, role: true },
          },
        },
      },
      leaderAssignments: {
        where: { isActive: true },
        orderBy: { createdAt: 'asc' },
        include: {
          seniorUser: {
            select: { id: true, displayName: true },
          },
        },
      },
    },
  });

  if (!fullSubmission) return null;
  return serializeSubmissionForLibraryDetail(
    fullSubmission,
    viewer,
    pathMap.get(fullSubmission.categoryId)
  );
}
