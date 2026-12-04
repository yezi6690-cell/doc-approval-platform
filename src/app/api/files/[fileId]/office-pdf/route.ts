import { NextRequest, NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth';
import { resolveAuthorizedFile, streamStorageFileWithRange } from '@/lib/files';
import {
  ensureOfficePreviewPdf,
  isOfficeConvertibleExt,
} from '@/lib/office-converter';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { fileId } = await context.params;
  const resolved = await resolveAuthorizedFile(fileId, auth.user);
  if ('errorResponse' in resolved) return resolved.errorResponse;

  const { file, storage } = resolved;
  if (!isOfficeConvertibleExt(file.ext)) {
    return NextResponse.json(
      { converted: false, error: '该文件格式不支持 Office 1:1 PDF 转码' },
      { status: 400 }
    );
  }

  const converted = await ensureOfficePreviewPdf(file, storage);
  if (!converted) {
    return NextResponse.json(
      {
        converted: false,
        error: '当前运行环境暂未完成 1:1 PDF 转码，请使用兼容预览模式或直接下载查阅',
      },
      { status: 404 }
    );
  }

  return streamStorageFileWithRange({
    storage,
    storagePath: converted.storagePath,
    rangeHeader: request.headers.get('range'),
    contentType: 'application/pdf',
    originalName: `${file.originalName}.pdf`,
    extraHeaders: {
      'X-Office-Engine': encodeURIComponent(converted.engine),
    },
  });
}
