import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getFileExtension, validateUploadFile } from '@/lib/constants';
import { scheduleOfficePreviewWarmup } from '@/lib/office-converter';
import { getStorageProvider } from '@/lib/storage';

class DuplicateTaskSubmissionError extends Error {
  existingSubmissionId: string;

  constructor(existingSubmissionId: string) {
    super('本学院已提交过该专项任务的材料包，不可重复提交，请在原记录中查看或更新文件');
    this.existingSubmissionId = existingSubmissionId;
  }
}

function isUploadedFile(entry: FormDataEntryValue): entry is File {
  return (
    typeof entry === 'object' &&
    entry !== null &&
    typeof (entry as File).name === 'string' &&
    typeof (entry as File).size === 'number' &&
    typeof (entry as File).stream === 'function'
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(['COLLEGE']);
  if (auth.errorResponse) return auth.errorResponse;

  const storage = getStorageProvider();
  const savedPaths: string[] = [];

  try {
    const formData = await request.formData();
    const title = String(formData.get('title') ?? '').trim();
    const requestedCategoryId = String(formData.get('categoryId') ?? '').trim();
    const taskIdRaw = String(formData.get('taskId') ?? '').trim();
    const taskId = taskIdRaw || null;
    const handlerName = String(formData.get('handlerName') ?? '').trim();
    const descriptionRaw = formData.get('description');
    const description =
      typeof descriptionRaw === 'string' && descriptionRaw.trim()
        ? descriptionRaw.trim()
        : null;

    if (!title) {
      return NextResponse.json({ error: '材料包标题不能为空' }, { status: 400 });
    }
    if (!handlerName) {
      return NextResponse.json(
        { error: '请填写具体经办老师姓名以便责任溯源' },
        { status: 400 }
      );
    }

    let effectiveCategoryId = requestedCategoryId;
    let taskTitle: string | null = null;

    if (taskId) {
      const task = await prisma.collectionTask.findUnique({
        where: { id: taskId },
      });
      if (!task) {
        return NextResponse.json(
          { error: '关联的专项收集任务不存在' },
          { status: 404 }
        );
      }
      if (task.status !== 'OPEN') {
        return NextResponse.json(
          { error: '该专项收集任务已关闭截止，请联系行政老师重新开启后再提交' },
          { status: 400 }
        );
      }
      const existingActive = await prisma.submission.findFirst({
        where: {
          taskId,
          collegeUserId: auth.user.id,
          status: { not: 'WITHDRAWN' },
        },
        select: { id: true },
      });
      if (existingActive) {
        return NextResponse.json(
          {
            error:
              '本学院已提交过该专项任务的材料包，不可重复提交，请在原记录中查看或更新文件',
            existingSubmissionId: existingActive.id,
          },
          { status: 409 }
        );
      }
      if (task.categoryId) {
        effectiveCategoryId = task.categoryId;
      }
      taskTitle = task.title;
    }

    if (!effectiveCategoryId) {
      return NextResponse.json(
        { error: '请选择所属归档分类目录' },
        { status: 400 }
      );
    }

    const category = await prisma.category.findUnique({
      where: { id: effectiveCategoryId },
      select: { id: true },
    });
    if (!category) {
      return NextResponse.json({ error: '所选分类目录不存在' }, { status: 400 });
    }

    const fileEntries = formData.getAll('files').filter(isUploadedFile);
    if (fileEntries.length === 0) {
      return NextResponse.json(
        { error: '请至少上传 1 份材料文件' },
        { status: 400 }
      );
    }

    for (const file of fileEntries) {
      const validationError = validateUploadFile(file.name, file.size);
      if (validationError) {
        return NextResponse.json({ error: validationError }, { status: 400 });
      }
    }

    const preparedFiles: {
      logicalFileKey: string;
      originalName: string;
      ext: string;
      mimeType: string;
      sizeBytes: number;
      storagePath: string;
    }[] = [];

    for (const file of fileEntries) {
      const saved = await storage.saveFile({
        originalName: file.name,
        data: file.stream(),
      });
      savedPaths.push(saved.storagePath);

      const postSaveError = validateUploadFile(file.name, saved.sizeBytes);
      if (postSaveError) {
        throw new Error(postSaveError);
      }

      preparedFiles.push({
        logicalFileKey: randomUUID(),
        originalName: file.name.trim(),
        ext: getFileExtension(file.name.trim()),
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: saved.sizeBytes,
        storagePath: saved.storagePath,
      });
    }

    const submission = await prisma.$transaction(async (tx) => {
      if (taskId) {
        const dup = await tx.submission.findFirst({
          where: {
            taskId,
            collegeUserId: auth.user.id,
            status: { not: 'WITHDRAWN' },
          },
          select: { id: true },
        });
        if (dup) {
          throw new DuplicateTaskSubmissionError(dup.id);
        }
      }

      const created = await tx.submission.create({
        data: {
          title,
          description,
          handlerName,
          collegeUserId: auth.user.id,
          categoryId: effectiveCategoryId,
          taskId,
          status: 'PENDING_ADMIN',
          isLocked: false,
          currentVersion: 1,
          files: {
            create: preparedFiles.map((f) => ({
              logicalFileKey: f.logicalFileKey,
              version: 1,
              isLatest: true,
              originalName: f.originalName,
              ext: f.ext,
              mimeType: f.mimeType,
              sizeBytes: f.sizeBytes,
              storagePath: f.storagePath,
              uploadedByHandler: handlerName,
            })),
          },
          approvalLogs: {
            create: {
              operatorId: auth.user.id,
              action: 'SUBMIT',
              comment: taskTitle
                ? `经办人 ${handlerName} 响应专项任务「${taskTitle}」提交材料包（共 ${preparedFiles.length} 个文件）`
                : `经办人 ${handlerName} 提交材料包（共 ${preparedFiles.length} 个文件）`,
              version: 1,
            },
          },
        },
        include: {
          category: { select: { id: true, name: true } },
          task: { select: { id: true, title: true } },
          files: { where: { isLatest: true }, orderBy: { createdAt: 'asc' } },
        },
      });

      return created;
    });

    scheduleOfficePreviewWarmup(submission.files, storage);

    return NextResponse.json({ submission }, { status: 201 });
  } catch (err) {
    await Promise.allSettled(savedPaths.map((p) => storage.deleteFile(p)));
    if (err instanceof DuplicateTaskSubmissionError) {
      return NextResponse.json(
        {
          error: err.message,
          existingSubmissionId: err.existingSubmissionId,
        },
        { status: 409 }
      );
    }
    console.error('Create submission error:', err);
    const message = err instanceof Error ? err.message : '提交材料包失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
