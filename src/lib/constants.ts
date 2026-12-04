export type UserRole = 'ADMIN' | 'COLLEGE' | 'SENIOR';

export type SubmissionStatus =
  | 'PENDING_ADMIN'
  | 'REJECTED'
  | 'ADMIN_APPROVED'
  | 'SENT_FOR_VIEW'
  | 'SENT_FOR_SIGN'
  | 'RETURNED_BY_SENIOR'
  | 'COMPLETED'
  | 'WITHDRAWN';

export const USER_ROLE_META: Record<
  UserRole,
  { label: string; color: string; shortLabel: string }
> = {
  ADMIN: { label: '行政老师（中枢）', shortLabel: '行政中枢', color: 'purple' },
  COLLEGE: { label: '学院账号（上报）', shortLabel: '学院账号', color: 'blue' },
  SENIOR: { label: '高级用户（领导）', shortLabel: '院领导', color: 'gold' },
};

export const SUBMISSION_STATUS_META: Record<
  SubmissionStatus,
  { label: string; color: string }
> = {
  PENDING_ADMIN: { label: '待行政审批', color: 'processing' },
  REJECTED: { label: '已驳回待修改', color: 'error' },
  ADMIN_APPROVED: { label: '行政审批通过', color: 'success' },
  SENT_FOR_VIEW: { label: '已呈送阅览', color: 'cyan' },
  SENT_FOR_SIGN: { label: '呈请签批中', color: 'warning' },
  RETURNED_BY_SENIOR: { label: '院领导退回待处理', color: 'volcano' },
  COMPLETED: { label: '流转完结', color: 'green' },
  WITHDRAWN: { label: '已撤回下架', color: 'default' },
};

export const APPROVAL_ACTION_LABELS: Record<string, string> = {
  SUBMIT: '学院首次上报',
  RESUBMIT: '学院修改完毕重新提交',
  UPDATE_INFO: '更新材料包信息',
  REPLACE_FILE: '替换包内文件',
  ADD_FILE: '补充材料附件',
  REMOVE_FILE: '移除包内文件',
  WITHDRAW: '学院主动撤回',
  ADMIN_APPROVE: '行政审批通过（直接归档）',
  ADMIN_PUSH_VIEW: '行政通过并呈送领导阅览',
  ADMIN_PUSH_SIGN: '行政通过并呈请领导签批',
  ADMIN_REJECT: '行政驳回修改',
  ADMIN_UNLOCK: '行政驳回重传',
  MOVE_CATEGORY: '行政调整归档目录',
  SENIOR_VIEW_READ: '院领导在线阅览（已阅）',
  SENIOR_VIEW_COMMENT: '院领导填写阅览批示',
  SENIOR_SIGN_APPROVE: '院领导签批同意',
  SENIOR_SIGN_RETURN: '院领导签批退回',
};

export const NOTIFICATION_TYPE_META: Record<
  string,
  { label: string; color: string }
> = {
  TASK_REMINDER: { label: '催交提醒', color: 'red' },
  TASK_PUBLISHED: { label: '新收集任务', color: 'blue' },
  RESUBMIT: { label: '材料重提待审', color: 'geekblue' },
  APPROVED: { label: '初审通过', color: 'green' },
  REJECTED: { label: '退回修改', color: 'red' },
  SENIOR_VIEW: { label: '呈送待阅', color: 'cyan' },
  SENIOR_SIGN: { label: '待您签批', color: 'orange' },
  SENIOR_COMMENT: { label: '领导批示', color: 'purple' },
  SENIOR_RETURNED: { label: '领导退回', color: 'volcano' },
  COMPLETED: { label: '流转完结', color: 'green' },
  INFO: { label: '系统消息', color: 'default' },
};

export const QUICK_SENIOR_PHRASES = [
  '已阅。',
  '同意。',
  '拟同意，请按计划稳步推进。',
  '材料详实规范，予以肯定。',
  '请行政老师核对补充材料后再行呈报。',
] as const;

export const ALLOWED_FILE_EXTENSIONS = [
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.zip',
  '.rar',
] as const;

export const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100MB

export function getFileExtension(filename: string): string {
  const dotIdx = filename.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === filename.length - 1) {
    return '';
  }
  return filename.slice(dotIdx).toLowerCase();
}

export function validateUploadFile(
  filename: string,
  sizeBytes: number
): string | null {
  if (!filename || !filename.trim()) {
    return '文件名不能为空';
  }
  const ext = getFileExtension(filename.trim());
  if (
    !ext ||
    !ALLOWED_FILE_EXTENSIONS.includes(
      ext as (typeof ALLOWED_FILE_EXTENSIONS)[number]
    )
  ) {
    return `文件 "${filename}" 格式不支持，仅支持 ${ALLOWED_FILE_EXTENSIONS.join(', ')}`;
  }
  if (sizeBytes <= 0) {
    return `文件 "${filename}" 为空文件，无法上传`;
  }
  if (sizeBytes > MAX_FILE_SIZE_BYTES) {
    return `文件 "${filename}" 超过单文件 100MB 大小限制`;
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
