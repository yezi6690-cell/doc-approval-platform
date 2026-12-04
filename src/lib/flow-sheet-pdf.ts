import PDFDocument from 'pdfkit';
import {
  APPROVAL_ACTION_LABELS,
  formatFileSize,
  SUBMISSION_STATUS_META,
  type SubmissionStatus,
} from './constants';
import { resolveCjkPdfFont } from './pdf-font';

export interface FlowSheetSubmissionData {
  id: string;
  title: string;
  description: string | null;
  handlerName: string;
  status: string;
  isLocked: boolean;
  currentVersion: number;
  createdAt: Date;
  updatedAt: Date;
  collegeUser: {
    displayName: string;
  };
  categoryPath: string;
  task: {
    title: string;
  } | null;
  files: {
    originalName: string;
    sizeBytes: number;
    version: number;
    uploadedByHandler: string;
    createdAt: Date;
  }[];
  approvalLogs: {
    action: string;
    comment: string | null;
    version: number;
    createdAt: Date;
    operator: {
      displayName: string;
      role: string;
    };
  }[];
  leaderAssignments: {
    mode: string;
    signType: string | null;
    isRead: boolean;
    readAt: Date | null;
    decision: string;
    comment: string | null;
    decidedAt: Date | null;
    seniorUser: {
      displayName: string;
    };
  }[];
}

function fmtDate(d: Date | null | undefined): string {
  if (!d) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
    d.getDate()
  )} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatSignDecision(
  mode: string,
  isRead: boolean,
  decision: string
): string {
  if (mode === 'VIEW') {
    return isRead ? '已阅' : '待阅';
  }
  switch (decision) {
    case 'APPROVED':
      return '同意签批';
    case 'REJECTED':
      return '退回处理';
    case 'SKIPPED':
      return '无需再签（单签已结）';
    default:
      return isRead ? '已打开·待签批' : '待签批';
  }
}

export async function generateFlowSheetPdfBuffer(
  data: FlowSheetSubmissionData
): Promise<Buffer> {
  const fontInfo = resolveCjkPdfFont();
  if (!fontInfo) {
    throw new Error(
      '服务端未找到可用的中文字体，请配置 PDF_FONT_PATH 环境变量'
    );
  }

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 42, bottom: 42, left: 42, right: 42 },
      info: {
        Title: `线上审批与呈阅流转单 - ${data.title}`,
        Author: '高校学院资料整理与在线审批阅览平台',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.registerFont('CJK', fontInfo.path, fontInfo.family);
    doc.font('CJK');

    const pageLeft = 42;
    const contentWidth = doc.page.width - 84; // ~511.28pt
    const pageBottomLimit = doc.page.height - 56;

    const ensureSpace = (neededHeight: number) => {
      if (doc.y + neededHeight > pageBottomLimit) {
        doc.addPage();
        doc.font('CJK');
      }
    };

    const drawSectionHeading = (label: string) => {
      ensureSpace(34);
      doc.moveDown(0.5);
      const y = doc.y;
      doc.rect(pageLeft, y, 4, 14).fill('#1e40af');
      doc
        .fillColor('#0f172a')
        .fontSize(11)
        .text(label, pageLeft + 10, y + 1, { width: contentWidth - 10 });
      doc.y = y + 20;
    };

    const drawTableRow = (
      cells: { text: string; width: number; bg?: string; boldColor?: string }[],
      fontSize = 9,
      minHeight = 22
    ) => {
      doc.fontSize(fontSize);
      const cellPaddingX = 6;
      const cellPaddingY = 5;

      let rowHeight = minHeight;
      for (const cell of cells) {
        const textH = doc.heightOfString(cell.text || '-', {
          width: Math.max(20, cell.width - cellPaddingX * 2),
        });
        rowHeight = Math.max(rowHeight, textH + cellPaddingY * 2);
      }

      ensureSpace(rowHeight + 4);
      const startY = doc.y;
      let cursorX = pageLeft;

      for (const cell of cells) {
        if (cell.bg) {
          doc.save();
          doc.rect(cursorX, startY, cell.width, rowHeight).fill(cell.bg);
          doc.restore();
        }
        doc
          .lineWidth(0.5)
          .strokeColor('#cbd5e1')
          .rect(cursorX, startY, cell.width, rowHeight)
          .stroke();

        doc
          .fillColor(cell.boldColor || '#1e293b')
          .fontSize(fontSize)
          .text(cell.text || '-', cursorX + cellPaddingX, startY + cellPaddingY, {
            width: Math.max(20, cell.width - cellPaddingX * 2),
          });
        cursorX += cell.width;
      }

      doc.y = startY + rowHeight;
    };

    // 1. 顶部公文抬头
    doc
      .fillColor('#1e3a8a')
      .fontSize(16)
      .text('高校学院资料线上审批与呈阅流转单', pageLeft, doc.y, {
        width: contentWidth,
        align: 'center',
      });
    doc.moveDown(0.35);

    doc
      .fillColor('#475569')
      .fontSize(8.5)
      .text(
        `单据编号：${data.id}    |    生成时间：${fmtDate(new Date())}    |    当前版本：v${data.currentVersion}`,
        pageLeft,
        doc.y,
        { width: contentWidth, align: 'center' }
      );
    doc.moveDown(0.5);

    doc
      .lineWidth(1.5)
      .strokeColor('#1e40af')
      .moveTo(pageLeft, doc.y)
      .lineTo(pageLeft + contentWidth, doc.y)
      .stroke();
    doc.moveDown(0.6);

    // 2. 基础信息表
    drawSectionHeading('一、材料包基础信息');
    const statusLabel =
      SUBMISSION_STATUS_META[data.status as SubmissionStatus]?.label ||
      data.status;

    const colLabelW = 86;
    const colValW = (contentWidth - colLabelW * 2) / 2;

    drawTableRow([
      { text: '材料包标题', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
      { text: data.title, width: contentWidth - colLabelW },
    ]);
    drawTableRow([
      { text: '报送学院', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
      { text: data.collegeUser.displayName, width: colValW },
      { text: '经办老师', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
      { text: data.handlerName, width: colValW },
    ]);
    drawTableRow([
      { text: '归档分类', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
      { text: data.categoryPath, width: colValW },
      { text: '当前总状态', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
      {
        text: `${statusLabel}${data.isLocked ? '（已锁定归档）' : '（未锁定）'}`,
        width: colValW,
      },
    ]);
    drawTableRow([
      { text: '上报来源', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
      {
        text: data.task ? `专项任务：${data.task.title}` : '学院日常自主上报',
        width: colValW,
      },
      { text: '首次/最近更新', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
      {
        text: `${fmtDate(data.createdAt)} / ${fmtDate(data.updatedAt)}`,
        width: colValW,
      },
    ]);
    if (data.description) {
      drawTableRow([
        { text: '补充说明', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
        { text: data.description, width: contentWidth - colLabelW },
      ]);
    }

    // 3. 当前有效文件清单
    drawSectionHeading(`二、当前有效文件清单（共 ${data.files.length} 份）`);
    drawTableRow(
      [
        { text: '序号', width: 34, bg: '#e2e8f0', boldColor: '#0f172a' },
        { text: '文件名称', width: 237, bg: '#e2e8f0', boldColor: '#0f172a' },
        { text: '大小', width: 65, bg: '#e2e8f0', boldColor: '#0f172a' },
        { text: '版本', width: 42, bg: '#e2e8f0', boldColor: '#0f172a' },
        { text: '经办/上传时间', width: 133, bg: '#e2e8f0', boldColor: '#0f172a' },
      ],
      8.5
    );

    if (data.files.length === 0) {
      drawTableRow([{ text: '暂无有效文件', width: contentWidth }], 8.5);
    } else {
      data.files.forEach((f, idx) => {
        drawTableRow(
          [
            { text: String(idx + 1), width: 34 },
            { text: f.originalName, width: 237 },
            { text: formatFileSize(f.sizeBytes), width: 65 },
            { text: `v${f.version}`, width: 42 },
            { text: `${f.uploadedByHandler} · ${fmtDate(f.createdAt)}`, width: 133 },
          ],
          8.5
        );
      });
    }

    // 4. 行政初审意见栏
    drawSectionHeading('三、行政初审把关记录');
    const adminLogs = data.approvalLogs.filter((l) =>
      ['ADMIN_APPROVE', 'ADMIN_PUSH_VIEW', 'ADMIN_PUSH_SIGN', 'ADMIN_REJECT', 'ADMIN_UNLOCK'].includes(
        l.action
      )
    );
    if (adminLogs.length === 0) {
      drawTableRow([
        { text: '审核状态', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
        { text: '尚未形成行政审核记录（待行政老师初审）', width: contentWidth - colLabelW },
      ]);
    } else {
      const latestAdmin = adminLogs[0];
      drawTableRow([
        { text: '行政审核人', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
        { text: latestAdmin.operator.displayName, width: colValW },
        { text: '审核时间', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
        { text: fmtDate(latestAdmin.createdAt), width: colValW },
      ]);
      drawTableRow([
        { text: '最新初审结论', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
        {
          text: `${APPROVAL_ACTION_LABELS[latestAdmin.action] || latestAdmin.action}：${
            latestAdmin.comment || '无附加意见'
          }`,
          width: contentWidth - colLabelW,
        },
      ]);
    }

    // 5. 院领导呈阅与签批记录栏
    drawSectionHeading('四、院领导呈阅与签批记录');
    if (data.leaderAssignments.length === 0) {
      drawTableRow([
        { text: '呈送状态', width: colLabelW, bg: '#f1f5f9', boldColor: '#0f172a' },
        { text: '未呈送院领导（行政直接归档或尚在审批中）', width: contentWidth - colLabelW },
      ]);
    } else {
      drawTableRow(
        [
          { text: '院领导', width: 85, bg: '#e2e8f0', boldColor: '#0f172a' },
          { text: '呈送模式', width: 95, bg: '#e2e8f0', boldColor: '#0f172a' },
          { text: '阅批结论', width: 85, bg: '#e2e8f0', boldColor: '#0f172a' },
          { text: '已阅/表态时间', width: 105, bg: '#e2e8f0', boldColor: '#0f172a' },
          { text: '批示/意见', width: 141, bg: '#e2e8f0', boldColor: '#0f172a' },
        ],
        8.5
      );

      for (const a of data.leaderAssignments) {
        const modeText =
          a.mode === 'VIEW'
            ? '呈送阅览'
            : a.signType === 'COUNTERSIGN'
              ? '呈请签批(会签)'
              : '呈请签批(单签)';
        const statusText = formatSignDecision(a.mode, a.isRead, a.decision);
        const timeText = a.decidedAt
          ? fmtDate(a.decidedAt)
          : a.readAt
            ? `已阅 ${fmtDate(a.readAt)}`
            : '尚未查阅';

        drawTableRow(
          [
            { text: a.seniorUser.displayName, width: 85 },
            { text: modeText, width: 95 },
            { text: statusText, width: 85 },
            { text: timeText, width: 105 },
            { text: a.comment || '（无）', width: 141 },
          ],
          8.5
        );
      }
    }

    // 6. 流转审计日志摘要
    drawSectionHeading('五、全流程流转审计摘要');
    const recentLogs = data.approvalLogs.slice(0, 12);
    for (const log of recentLogs) {
      drawTableRow(
        [
          { text: fmtDate(log.createdAt), width: 96, bg: '#f8fafc' },
          { text: `${log.operator.displayName} (v${log.version})`, width: 110 },
          {
            text: `${APPROVAL_ACTION_LABELS[log.action] || log.action}${
              log.comment ? `：${log.comment}` : ''
            }`,
            width: contentWidth - 206,
          },
        ],
        8,
        18
      );
    }

    ensureSpace(28);
    doc.moveDown(0.8);
    doc
      .fillColor('#64748b')
      .fontSize(8)
      .text(
        '说明：本流转单由“高校学院资料整理与在线审批阅览平台”依据系统真实审批与阅读留痕自动生成，可直接用于教学科研迎评归档。',
        pageLeft,
        doc.y,
        { width: contentWidth, align: 'center' }
      );

    doc.end();
  });
}
