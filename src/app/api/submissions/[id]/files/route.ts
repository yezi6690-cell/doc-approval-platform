import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getFileExtension, validateUploadFile } from '@/lib/constants';
import { scheduleOfficePreviewWarmup } from '@/lib/office-converter';
import { getStorageProvider } from '@/lib/storage';
import { emitSubmissionUpdated } from '@/lib/submission-events';

function isUploadedFile(entry: FormDataEntryValue | null): entry is File {
  return (
    typeof entry === 'object' &&
    entry !== null &&
    typeof (entry as File).name === 'string' &&
    typeof (entry as File).size === 'number' &&
    typeof (entry as File).stream === 'function'
  );
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['COLLEGE']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const existing = await prisma.submission.findUnique({ where: { id } });

  if (!existing) {
    return NextResponse.json({ error: '材料包不存在' }, { status: 404 });
  }
  if (existing.collegeUserId !== auth.user.id) {
    return NextResponse.json({ error: '无权修改其他学院的材料包' }, { status: 403 });
  }
  if (existing.isLocked) {
    return NextResponse.json(
      { error: '材料包已通过行政审批并锁定，禁止替换或新增文件' },
      { status: 403 }
    );
  }
  if (existing.status === 'WITHDRAWN') {
    return NextResponse.json(
      { error: '材料包已撤回下架，无法修改文件' },
      { status: 400 }
    );
  }

  const storage = getStorageProvider();
  let savedStoragePath: string | null = null;

  try {
    const formData = await request.formData();
    const mode = String(formData.get('mode') ?? 'ADD').trim().toUpperCase();
    const logicalFileKeyInput = String(formData.get('logicalFileKey') ?? '').trim();
    const handlerNameInput = String(formData.get('handlerName') ?? '').trim();
    const effectiveHandler = handlerNameInput || existing.handlerName;
    const fileEntry = formData.get('file');

    if (!isUploadedFile(fileEntry)) {
      return NextResponse.json({ error: '请选择要上传的文件' }, { status: 400 });
    }

    const validationError = validateUploadFile(fileEntry.name, fileEntry.size);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    if (mode !== 'REPLACE' && mode !== 'ADD') {
      return NextResponse.json({ error: '无效的文件操作模式' }, { status: 400 });
    }

    let targetLogicalKey: string = randomUUID();
    let replacedOldName: string | null = null;

    if (mode === 'REPLACE') {
      if (!logicalFileKeyInput) {
        return NextResponse.json(
          { error: '替换文件时必须指定目标文件标识' },
          { status: 400 }
        );
      }
      const currentTarget = await prisma.submissionFile.findFirst({
        where: {
          submissionId: id,
          logicalFileKey: logicalFileKeyInput,
          isLatest: true,
        },
      });
      if (!currentTarget) {
        return NextResponse.json(
          { error: '未找到待替换的当前有效文件' },
          { status: 404 }
        );
      }
      targetLogicalKey = currentTarget.logicalFileKey;
      replacedOldName = currentTarget.originalName;
    }

    const saved = await storage.saveFile({
      originalName: fileEntry.name,
      data: fileEntry.stream(),
    });
    savedStoragePath = saved.storagePath;

    const postSaveError = validateUploadFile(fileEntry.name, saved.sizeBytes);
    if (postSaveError) {
      throw new Error(postSaveError);
    }

    const nextVersion = existing.currentVersion + 1;
    const cleanName = fileEntry.name.trim();

    const result = await prisma.$transaction(async (tx) => {
      if (mode === 'REPLACE') {
        await tx.submissionFile.updateMany({
          where: {
            submissionId: id,
            logicalFileKey: targetLogicalKey,
            isLatest: true,
          },
          data: { isLatest: false },
        });
      }

      const newFile = await tx.submissionFile.create({
        data: {
          submissionId: id,
          logicalFileKey: targetLogicalKey,
          version: nextVersion,
          isLatest: true,
          originalName: cleanName,
          ext: getFileExtension(cleanName),
          mimeType: fileEntry.type || 'application/octet-stream',
          sizeBytes: saved.sizeBytes,
          storagePath: saved.storagePath,
          uploadedByHandler: effectiveHandler,
        },
      });

      const updatedSubmission = await tx.submission.update({
        where: { id },
        data: {
          currentVersion: nextVersion,
          handlerName: effectiveHandler,
        },
      });

      await tx.approvalLog.create({
        data: {
          submissionId: id,
          operatorId: auth.user.id,
          action: mode === 'REPLACE' ? 'REPLACE_FILE' : 'ADD_FILE',
          comment:
            mode === 'REPLACE'
              ? `经办人 ${effectiveHandler} 将文件 "${replacedOldName}" 替换为 "${cleanName}"（v${nextVersion}）`
              : `经办人 ${effectiveHandler} 补充上传文件 "${cleanName}"（v${nextVersion}）`,
          version: nextVersion,
        },
      });

      return { newFile, updatedSubmission };
    });

    scheduleOfficePreviewWarmup([result.newFile], storage);

    emitSubmissionUpdated(id, mode === 'REPLACE' ? 'REPLACE_FILE' : 'ADD_FILE');
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (savedStoragePath) {
      await storage.deleteFile(savedStoragePath).catch(() => undefined);
    }
    console.error('Submission file upload error:', err);
    const message = err instanceof Error ? err.message : '文件更新失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
