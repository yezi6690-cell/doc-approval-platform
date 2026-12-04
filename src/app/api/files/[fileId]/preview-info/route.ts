import { NextRequest, NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth';
import { resolveAuthorizedFile } from '@/lib/files';
import {
  getOfficeConverter,
  isOfficeConvertibleExt,
} from '@/lib/office-converter';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { fileId } = await context.params;
  const resolved = await resolveAuthorizedFile(fileId, auth.user);
  if ('errorResponse' in resolved) return resolved.errorResponse;

  const { file } = resolved;
  const supportsOfficePdf = isOfficeConvertibleExt(file.ext);
  const converter = getOfficeConverter();
  const engine = supportsOfficePdf
    ? await converter.detectEngine(file.ext)
    : null;
  const canConvertToPdf = Boolean(file.previewPdfPath || engine);

  return NextResponse.json({
    id: file.id,
    ext: file.ext,
    canConvertToPdf,
    preferPdf: supportsOfficePdf && canConvertToPdf,
    hasCachedPdf: Boolean(file.previewPdfPath),
    engine,
  });
}
