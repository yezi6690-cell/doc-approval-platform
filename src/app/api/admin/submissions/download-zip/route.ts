import { NextRequest, NextResponse } from 'next/server';
import { Readable } from 'node:stream';
import JSZip from 'jszip';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';
import { getStorageProvider } from '@/lib/storage';
import { buildContentDisposition } from '@/lib/files';

function sanitizeFolderSegment(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'item';
}

function makeUniquePath(fullPath: string, used: Set<string>): string {
  if (!used.has(fullPath)) {
    used.add(fullPath);
    return fullPath;
  }
  const slashIdx = fullPath.lastIndexOf('/');
  const dir = slashIdx >= 0 ? fullPath.slice(0, slashIdx + 1) : '';
  const name = slashIdx >= 0 ? fullPath.slice(slashIdx + 1) : fullPath;
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';
  let seq = 2;
  while (used.has(`${dir}${base} (${seq})${ext}`)) {
    seq += 1;
  }
  const candidate = `${dir}${base} (${seq})${ext}`;
  used.add(candidate);
  return candidate;
}

async function buildBatchZipResponse(submissionIds: string[]) {
  if (submissionIds.length === 0) {
    return NextResponse.json(
      { error: '请选择至少 1 份材料包进行打包下载' },
      { status: 400 }
    );
  }

  const submissions = await prisma.submission.findMany({
    where: {
      id: { in: submissionIds },
    },
    include: {
      collegeUser: { select: { displayName: true } },
      files: {
        where: { isLatest: true },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (submissions.length === 0) {
    return NextResponse.json(
      { error: '未找到选中的材料包' },
      { status: 404 }
    );
  }

  const storage = getStorageProvider();
  const zip = new JSZip();
  const usedPaths = new Set<string>();
  const usedFolders = new Set<string>();
  let fileCount = 0;

  for (const sub of submissions) {
    let folderBase = sanitizeFolderSegment(
      `${sub.collegeUser.displayName}_${sub.title}`
    );
    if (usedFolders.has(folderBase)) {
      folderBase = `${folderBase}_${sub.id.slice(-4)}`;
    }
    usedFolders.add(folderBase);

    for (const file of sub.files) {
      const exists = await storage.exists(file.storagePath);
      if (!exists) continue;
      const stream = await storage.getFileStream(file.storagePath);
      const entryPath = makeUniquePath(
        `${folderBase}/${sanitizeFolderSegment(file.originalName)}`,
        usedPaths
      );
      zip.file(entryPath, stream);
      fileCount += 1;
    }
  }

  if (fileCount === 0) {
    return NextResponse.json(
      { error: '选中材料包暂无可下载的有效文件' },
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
  const filename = `学院材料批量归档_${new Date().toISOString().slice(0, 10)}.zip`;

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': buildContentDisposition(filename, 'attachment'),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const idsParam = request.nextUrl.searchParams.get('ids') || '';
  const submissionIds = Array.from(
    new Set(
      idsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
  return buildBatchZipResponse(submissionIds);
}

export async function POST(request: NextRequest) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const body = await request.json().catch(() => null);
  const submissionIds: string[] = Array.isArray(body?.submissionIds)
    ? Array.from(
        new Set(
          body.submissionIds.filter(
            (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
          )
        )
      )
    : [];

  return buildBatchZipResponse(submissionIds);
}
