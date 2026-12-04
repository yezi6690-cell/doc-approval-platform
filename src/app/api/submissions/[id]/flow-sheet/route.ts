import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getCategoryPathMap } from '@/lib/categories';
import { buildContentDisposition } from '@/lib/files';
import { generateFlowSheetPdfBuffer } from '@/lib/flow-sheet-pdf';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const [submission, pathMap] = await Promise.all([
    prisma.submission.findUnique({
      where: { id },
      include: {
        collegeUser: { select: { id: true, displayName: true } },
        category: { select: { id: true, name: true } },
        task: { select: { title: true } },
        files: {
          where: { isLatest: true },
          orderBy: { createdAt: 'asc' },
          select: {
            originalName: true,
            sizeBytes: true,
            version: true,
            uploadedByHandler: true,
            createdAt: true,
          },
        },
        approvalLogs: {
          orderBy: { createdAt: 'desc' },
          include: {
            operator: { select: { displayName: true, role: true } },
          },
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

  if (!submission) {
    return NextResponse.json({ error: '材料包不存在' }, { status: 404 });
  }

  const isOwnerCollege =
    auth.user.role === 'COLLEGE' &&
    submission.collegeUserId === auth.user.id;

  // 已撤回下架材料：仅上传本院可见，非上传本院一律不可访问
  if (submission.status === 'WITHDRAWN' && !isOwnerCollege) {
    return NextResponse.json(
      { error: '该材料包已撤回下架，无法导出流转单' },
      { status: 404 }
    );
  }

  try {
    const pdfBuffer = await generateFlowSheetPdfBuffer({
      id: submission.id,
      title: submission.title,
      description: submission.description,
      handlerName: submission.handlerName,
      status: submission.status,
      isLocked: submission.isLocked,
      currentVersion: submission.currentVersion,
      createdAt: submission.createdAt,
      updatedAt: submission.updatedAt,
      collegeUser: { displayName: submission.collegeUser.displayName },
      categoryPath:
        pathMap.get(submission.categoryId) || submission.category.name,
      task: submission.task,
      files: submission.files,
      approvalLogs: submission.approvalLogs,
      leaderAssignments: submission.leaderAssignments,
    });

    const isInline = request.nextUrl.searchParams.get('inline') === '1';
    const filename =
      `线上审批呈阅流转单_${submission.collegeUser.displayName}_${submission.title}.pdf`.replace(
        /[<>:"/\\|?*\x00-\x1f]/g,
        '_'
      );

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Length': String(pdfBuffer.byteLength),
        'Content-Disposition': buildContentDisposition(
          filename,
          isInline ? 'inline' : 'attachment'
        ),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store, no-transform',
      },
    });
  } catch (err) {
    console.error('Flow sheet PDF error:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `生成流转单 PDF 失败：${err.message}`
            : '生成流转单 PDF 失败',
      },
      { status: 500 }
    );
  }
}
