import { NextRequest, NextResponse } from 'next/server';
import { Readable } from 'node:stream';
import { requireApiUser } from '@/lib/auth';
import {
  buildContentDisposition,
  resolveAuthorizedFile,
} from '@/lib/files';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { fileId } = await context.params;
  const resolved = await resolveAuthorizedFile(fileId, auth.user);
  if ('errorResponse' in resolved) return resolved.errorResponse;

  const { file, storage, contentType } = resolved;
  const totalSize = await storage.getFileSize(file.storagePath);
  const nodeStream = await storage.getFileStream(file.storagePath);
  const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(totalSize),
      'Content-Disposition': buildContentDisposition(
        file.originalName,
        'attachment'
      ),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store, no-transform',
    },
  });
}
