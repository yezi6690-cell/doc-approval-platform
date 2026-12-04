import { NextRequest, NextResponse } from 'next/server';
import { Readable } from 'node:stream';
import JSZip from 'jszip';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getStorageProvider } from '@/lib/storage';
import { buildContentDisposition } from '@/lib/files';

function makeUniqueEntryName(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';
  let seq = 2;
  while (used.has(`${base} (${seq})${ext}`)) {
    seq += 1;
  }
  const candidate = `${base} (${seq})${ext}`;
  used.add(candidate);
  return candidate;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const submission = await prisma.submission.findUnique({
    where: { id },
    include: {
      collegeUser: { select: { displayName: true } },
      files: {
        where: { isLatest: true },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!submission) {
    return NextResponse.json({ error: '材料包不存在' }, { status: 404 });
  }

  const isOwnerCollege =
    auth.user.role === 'COLLEGE' && submission.collegeUserId === auth.user.id;

  if (submission.status === 'WITHDRAWN' && !isOwnerCollege) {
    return NextResponse.json(
      { error: '该材料包已撤回下架，无法打包下载' },
      { status: 404 }
    );
  }

  if (submission.files.length === 0) {
    return NextResponse.json({ error: '材料包内暂无有效文件' }, { status: 404 });
  }

  const storage = getStorageProvider();
  const zip = new JSZip();
  const usedNames = new Set<string>();
  let addedCount = 0;

  for (const file of submission.files) {
    const exists = await storage.exists(file.storagePath);
    if (!exists) continue;
    const stream = await storage.getFileStream(file.storagePath);
    const entryName = makeUniqueEntryName(file.originalName, usedNames);
    zip.file(entryName, stream);
    addedCount += 1;
  }

  if (addedCount === 0) {
    return NextResponse.json(
      { error: '本地存储文件缺失，无法打包下载' },
      { status: 404 }
    );
  }

  const nodeStream = zip.generateNodeStream({
    type: 'nodebuffer',
    streamFiles: true,
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  }) as unknown as Readable;

  const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
  const zipName = `${submission.collegeUser.displayName}_${submission.title}.zip`.replace(
    /[<>:"/\\|?*\x00-\x1f]/g,
    '_'
  );

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': buildContentDisposition(zipName, 'attachment'),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
