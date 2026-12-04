import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap } from '@/lib/categories';
import { buildAdminSubmissionWhere } from '@/lib/admin-submissions';
import { buildContentDisposition } from '@/lib/files';
import {
  SUBMISSION_STATUS_META,
  type SubmissionStatus,
} from '@/lib/constants';

function fmtDateTime(d: Date | null | undefined): string {
  if (!d) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
    d.getDate()
  )} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getPushModeLabel(
  assignments: { mode: string; signType: string | null }[]
): string {
  if (assignments.length === 0) return '未呈送';
  const first = assignments[0];
  if (first.mode === 'VIEW') return '呈送阅览';
  if (first.signType === 'COUNTERSIGN') return '呈请签批（多人会签）';
  return '呈请签批（单人签批）';
}

function formatLeaderSummary(
  assignments: {
    mode: string;
    isRead: boolean;
    readAt: Date | null;
    decision: string;
    comment: string | null;
    decidedAt: Date | null;
    seniorUser: { displayName: string };
  }[]
): string {
  if (assignments.length === 0) return '无';
  return assignments
    .map((a) => {
      const name = a.seniorUser.displayName;
      if (a.mode === 'VIEW') {
        const readStr = a.isRead ? `已阅(${fmtDateTime(a.readAt)})` : '待阅';
        return `${name}:${readStr}${a.comment ? `[批示:${a.comment}]` : ''}`;
      }
      const decMap: Record<string, string> = {
        APPROVED: `同意(${fmtDateTime(a.decidedAt)})`,
        REJECTED: `退回(${fmtDateTime(a.decidedAt)})`,
        SKIPPED: '无需再签',
        PENDING: a.isRead ? '已打开·待签' : '待签批',
      };
      const decStr = decMap[a.decision] || a.decision;
      return `${name}:${decStr}${a.comment ? `[意见:${a.comment}]` : ''}`;
    })
    .join('；');
}

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const where = await buildAdminSubmissionWhere(request.nextUrl.searchParams);

  const [submissions, pathMap] = await Promise.all([
    prisma.submission.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        collegeUser: { select: { displayName: true } },
        category: { select: { id: true, name: true } },
        task: { select: { title: true } },
        files: {
          where: { isLatest: true },
          orderBy: { createdAt: 'asc' },
          select: { originalName: true },
        },
        approvalLogs: {
          orderBy: { createdAt: 'desc' },
          select: { action: true, comment: true, createdAt: true },
        },
        leaderAssignments: {
          where: { isActive: true },
          orderBy: { createdAt: 'asc' },
          include: {
            seniorUser: { select: { displayName: true } },
          },
        },
      },
    }),
    getCategoryPathMap(),
  ]);

  const headers = [
    '单据编号',
    '上报类型',
    '归档目录路径',
    '材料包标题',
    '报送学院',
    '经办老师姓名',
    '当前版本号',
    '最新文件数量',
    '最新文件名清单',
    '当前状态',
    '行政初审时间',
    '行政初审意见',
    '呈送模式',
    '院领导阅批明细汇总',
    '首次提交时间',
    '最后更新时间',
  ];

  const rows = submissions.map((s) => {
    const adminLog = s.approvalLogs.find((l) =>
      [
        'ADMIN_APPROVE',
        'ADMIN_PUSH_VIEW',
        'ADMIN_PUSH_SIGN',
        'ADMIN_REJECT',
        'ADMIN_UNLOCK',
      ].includes(l.action)
    );
    const statusLabel =
      SUBMISSION_STATUS_META[s.status as SubmissionStatus]?.label || s.status;

    return [
      s.id,
      s.task ? `专项任务：${s.task.title}` : '日常自主上报',
      pathMap.get(s.categoryId) || s.category.name,
      s.title,
      s.collegeUser.displayName,
      s.handlerName,
      `v${s.currentVersion}`,
      s.files.length,
      s.files.map((f) => f.originalName).join('、'),
      statusLabel,
      adminLog ? fmtDateTime(adminLog.createdAt) : '待初审',
      adminLog?.comment || '',
      getPushModeLabel(s.leaderAssignments),
      formatLeaderSummary(s.leaderAssignments),
      fmtDateTime(s.createdAt),
      fmtDateTime(s.updatedAt),
    ];
  });

  const aoa = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // 自适应列宽（中文字符按双倍宽度估算）
  ws['!cols'] = headers.map((header, colIdx) => {
    let maxLen = header.length * 2;
    for (const row of rows) {
      const val = String(row[colIdx] ?? '');
      let width = 0;
      for (const ch of val) {
        width += ch.charCodeAt(0) > 127 ? 2 : 1;
      }
      maxLen = Math.max(maxLen, Math.min(width, 48));
    }
    return { wch: Math.max(12, maxLen + 3) };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '审批与呈阅汇总台账');
  const xlsxBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  const filename = `审批与呈阅汇总台账_${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new NextResponse(new Uint8Array(xlsxBuffer), {
    status: 200,
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Length': String(xlsxBuffer.byteLength),
      'Content-Disposition': buildContentDisposition(filename, 'attachment'),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store, no-transform',
    },
  });
}
