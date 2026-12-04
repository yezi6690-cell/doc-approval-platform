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

  const { file, storage, contentType } = resolved;
  const rangeHeader = request.headers.get('range');
  const wantPdf =
    request.nextUrl.searchParams.get('as') === 'pdf' ||
    request.nextUrl.searchParams.get('converted') === '1';

  // 若显式请求 Office 文档（.docx/.doc/.pptx/.ppt）转 1:1 PDF 预览
  if (wantPdf && isOfficeConvertibleExt(file.ext)) {
    const converted = await ensureOfficePreviewPdf(file, storage);
    if (converted) {
      return streamStorageFileWithRange({
        storage,
        storagePath: converted.storagePath,
        rangeHeader,
        contentType: 'application/pdf',
        originalName: `${file.originalName}.pdf`,
        extraHeaders: {
          'X-Office-Engine': encodeURIComponent(converted.engine),
        },
      });
    }
    return NextResponse.json(
      { error: '未检测到可用 Office 转码服务，请使用兼容预览或直接下载查阅' },
      { status: 404 }
    );
  }

  return streamStorageFileWithRange({
    storage,
    storagePath: file.storagePath,
    rangeHeader,
    contentType,
    originalName: file.originalName,
  });
}
