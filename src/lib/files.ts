import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { prisma } from './prisma';
import type { AuthUser } from './auth';
import { getStorageProvider, type StorageProvider } from './storage';

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.xlsx':
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.pptx':
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
};

export function resolveMimeType(ext: string, storedMimeType?: string | null): string {
  const normalized = ext.toLowerCase();
  if (MIME_BY_EXT[normalized]) {
    return MIME_BY_EXT[normalized];
  }
  return storedMimeType || 'application/octet-stream';
}

export function buildContentDisposition(
  originalName: string,
  mode: 'attachment' | 'inline'
): string {
  const asciiFallback = originalName
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(originalName);
  return `${mode}; filename="${asciiFallback || 'file'}"; filename*=UTF-8''${encoded}`;
}

export type ParsedByteRange =
  | { kind: 'none' }
  | { kind: 'invalid' }
  | { kind: 'range'; start: number; end: number };

export function parseByteRange(
  rangeHeader: string | null,
  totalSize: number
): ParsedByteRange {
  if (!rangeHeader) {
    return { kind: 'none' };
  }

  const trimmed = rangeHeader.trim();
  if (!trimmed.startsWith('bytes=')) {
    return { kind: 'invalid' };
  }

  const spec = trimmed.slice('bytes='.length).split(',')[0]?.trim();
  if (!spec || !spec.includes('-')) {
    return { kind: 'invalid' };
  }

  if (totalSize <= 0) {
    return { kind: 'invalid' };
  }

  const [startRaw, endRaw] = spec.split('-', 2);

  if (startRaw === '') {
    // Suffix byte range: bytes=-500
    const suffixLen = Number(endRaw);
    if (!Number.isInteger(suffixLen) || suffixLen <= 0) {
      return { kind: 'invalid' };
    }
    const start = Math.max(0, totalSize - suffixLen);
    return { kind: 'range', start, end: totalSize - 1 };
  }

  const start = Number(startRaw);
  if (!Number.isInteger(start) || start < 0 || start >= totalSize) {
    return { kind: 'invalid' };
  }

  if (endRaw === '') {
    return { kind: 'range', start, end: totalSize - 1 };
  }

  const endParsed = Number(endRaw);
  if (!Number.isInteger(endParsed) || endParsed < start) {
    return { kind: 'invalid' };
  }

  const end = Math.min(endParsed, totalSize - 1);
  return { kind: 'range', start, end };
}

export async function resolveAuthorizedFile(fileId: string, viewer: AuthUser) {
  const file = await prisma.submissionFile.findUnique({
    where: { id: fileId },
    include: {
      submission: {
        select: {
          id: true,
          collegeUserId: true,
          status: true,
        },
      },
    },
  });

  if (!file) {
    return {
      errorResponse: NextResponse.json({ error: '文件不存在' }, { status: 404 }),
    };
  }

  const isOwnerCollege =
    viewer.role === 'COLLEGE' && file.submission.collegeUserId === viewer.id;

  // 已撤回材料包：非上传本院一律不可访问
  if (file.submission.status === 'WITHDRAWN' && !isOwnerCollege) {
    return {
      errorResponse: NextResponse.json(
        { error: '该材料已撤回下架，无法访问' },
        { status: 404 }
      ),
    };
  }

  const storage = getStorageProvider();
  const exists = await storage.exists(file.storagePath);
  if (!exists) {
    return {
      errorResponse: NextResponse.json(
        { error: '本地存储文件缺失，请联系管理员' },
        { status: 404 }
      ),
    };
  }

  return {
    file,
    storage,
    contentType: resolveMimeType(file.ext, file.mimeType),
  };
}

/**
 * 带 HTTP Range 支持的统一存储流式响应（兼容 LocalDisk 与 Aliyun OSS，供 PDF / 预览及 Office 转换结果复用）
 */
export async function streamStorageFileWithRange(params: {
  storage: StorageProvider;
  storagePath: string;
  rangeHeader: string | null;
  contentType: string;
  originalName: string;
  extraHeaders?: Record<string, string>;
}): Promise<NextResponse> {
  const {
    storage,
    storagePath,
    rangeHeader,
    contentType,
    originalName,
    extraHeaders,
  } = params;
  const totalSize = await storage.getFileSize(storagePath);
  const parsed = parseByteRange(rangeHeader, totalSize);

  if (parsed.kind === 'invalid') {
    return new NextResponse(null, {
      status: 416,
      headers: {
        'Content-Range': `bytes */${totalSize}`,
        'Accept-Ranges': 'bytes',
      },
    });
  }

  const commonHeaders: Record<string, string> = {
    'Content-Type': contentType,
    'Content-Disposition': buildContentDisposition(originalName, 'inline'),
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store, no-transform',
    ...extraHeaders,
  };

  if (parsed.kind === 'range') {
    const nodeStream = await storage.getFileStream(storagePath, {
      start: parsed.start,
      end: parsed.end,
    });
    const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
    return new NextResponse(webStream, {
      status: 206,
      headers: {
        ...commonHeaders,
        'Content-Range': `bytes ${parsed.start}-${parsed.end}/${totalSize}`,
        'Content-Length': String(parsed.end - parsed.start + 1),
      },
    });
  }

  const nodeStream = await storage.getFileStream(storagePath);
  const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
  return new NextResponse(webStream, {
    status: 200,
    headers: {
      ...commonHeaders,
      'Content-Length': String(totalSize),
    },
  });
}
