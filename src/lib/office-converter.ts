import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { prisma } from '@/lib/prisma';
import type { StorageProvider } from '@/lib/storage';

const execFileAsync = promisify(execFile);

const WORD_EXTS = new Set(['.docx', '.doc']);
const PPT_EXTS = new Set(['.pptx', '.ppt']);
const OFFICE_PDF_EXTS = new Set([...WORD_EXTS, ...PPT_EXTS]);

const LIBREOFFICE_CANDIDATES = [
  'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
  'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
  '/usr/bin/soffice',
  '/usr/bin/libreoffice',
  '/usr/local/bin/soffice',
  '/Applications/LibreOffice.app/Contents/MacOS/soffice',
];

const WORD_PROG_IDS = [
  { progId: 'Word.Application', label: 'COM:Word.Application' },
  { progId: 'KWPS.Application', label: 'COM:KWPS.Application' },
  { progId: 'WPS.Application', label: 'COM:WPS.Application' },
];

const PPT_PROG_IDS = [
  { progId: 'PowerPoint.Application', label: 'COM:PowerPoint.Application' },
  { progId: 'KWPP.Application', label: 'COM:KWPP.Application' },
];

export interface OfficePdfResult {
  storagePath: string;
  relativePath: string;
  fullPath?: string;
  engine: string;
}

export interface OfficeConverter {
  isAvailable(ext?: string): Promise<boolean>;
  detectEngine(ext?: string): Promise<string | null>;
  convertToPdf(
    inputFullPath: string,
    fileId: string,
    ext?: string
  ): Promise<OfficePdfResult | null>;
  convertFileToPath(
    inputFullPath: string,
    targetPdfPath: string,
    ext?: string
  ): Promise<string | null>;
}

export function isOfficeConvertibleExt(ext: string): boolean {
  return OFFICE_PDF_EXTS.has(ext.toLowerCase());
}

export function getUploadRootDir(): string {
  return path.resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads');
}

export function getPreviewRelativePath(fileId: string): string {
  return `_previews/${fileId}.pdf`;
}

export function resolvePreviewFullPath(relativePath: string): string | null {
  const uploadRoot = getUploadRootDir();
  const normalized = path
    .normalize(relativePath)
    .replace(/^([/\\])+/, '');
  const resolved = path.resolve(uploadRoot, normalized);
  if (!resolved.startsWith(uploadRoot + path.sep) && resolved !== uploadRoot) {
    return null;
  }
  return resolved;
}

async function isValidPdfFile(filePath: string): Promise<boolean> {
  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile() || stat.size < 16) return false;
    const handle = await fsp.open(filePath, 'r');
    try {
      const buf = Buffer.alloc(5);
      const { bytesRead } = await handle.read(buf, 0, 5, 0);
      return bytesRead === 5 && buf.toString('ascii') === '%PDF-';
    } finally {
      await handle.close();
    }
  } catch {
    return false;
  }
}

async function checkRegProgId(progId: string): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  try {
    await execFileAsync('reg', ['query', `HKCR\\${progId}`], {
      timeout: 3000,
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

async function detectLibreOfficePath(): Promise<string | null> {
  const candidates: string[] = [];
  const envBin = process.env.LIBREOFFICE_BIN?.trim();
  if (envBin) candidates.push(envBin);
  candidates.push(...LIBREOFFICE_CANDIDATES);

  for (const candidate of candidates) {
    try {
      await fsp.access(candidate, fs.constants.F_OK);
      return candidate;
    } catch {
      // continue checking next path
    }
  }
  return null;
}

const inFlightByFileId = new Map<string, Promise<OfficePdfResult | null>>();
let serialQueue: Promise<unknown> = Promise.resolve();

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = serialQueue.then(fn, fn);
  serialQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export class LocalOfficeConverter implements OfficeConverter {
  private readonly cacheDir: string;
  private cachedEngineProbe: {
    libreOffice: string | null;
    wordEngine: string | null;
    pptEngine: string | null;
    probedAt: number;
  } | null = null;

  constructor() {
    this.cacheDir = path.join(getUploadRootDir(), '_previews');
  }

  private async probeEngines() {
    const now = Date.now();
    if (this.cachedEngineProbe && now - this.cachedEngineProbe.probedAt < 60_000) {
      return this.cachedEngineProbe;
    }

    const libreOffice = await detectLibreOfficePath();
    let wordEngine: string | null = libreOffice ? `LibreOffice (${libreOffice})` : null;
    let pptEngine: string | null = libreOffice ? `LibreOffice (${libreOffice})` : null;

    if (!libreOffice && process.platform === 'win32') {
      for (const candidate of WORD_PROG_IDS) {
        if (await checkRegProgId(candidate.progId)) {
          wordEngine = candidate.label;
          break;
        }
      }
      for (const candidate of PPT_PROG_IDS) {
        if (await checkRegProgId(candidate.progId)) {
          pptEngine = candidate.label;
          break;
        }
      }
    }

    this.cachedEngineProbe = {
      libreOffice,
      wordEngine,
      pptEngine,
      probedAt: now,
    };
    return this.cachedEngineProbe;
  }

  async detectEngine(ext?: string): Promise<string | null> {
    const probe = await this.probeEngines();
    const normExt = ext?.toLowerCase();
    if (normExt && PPT_EXTS.has(normExt)) {
      return probe.pptEngine;
    }
    if (normExt && WORD_EXTS.has(normExt)) {
      return probe.wordEngine;
    }
    return probe.libreOffice
      ? `LibreOffice (${probe.libreOffice})`
      : probe.wordEngine || probe.pptEngine;
  }

  async isAvailable(ext?: string): Promise<boolean> {
    const engine = await this.detectEngine(ext);
    return Boolean(engine);
  }

  private async convertWithLibreOffice(
    sofficeBin: string,
    inputFullPath: string,
    targetPdfPath: string
  ): Promise<string | null> {
    const workDir = path.join(
      path.dirname(targetPdfPath),
      `tmp_lo_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`
    );
    await fsp.mkdir(workDir, { recursive: true });

    try {
      await execFileAsync(
        sofficeBin,
        [
          '--headless',
          '--norestore',
          '--convert-to',
          'pdf',
          '--outdir',
          workDir,
          inputFullPath,
        ],
        { timeout: 30_000, windowsHide: true }
      );

      const expectedBase = path.parse(inputFullPath).name;
      const candidate = path.join(workDir, `${expectedBase}.pdf`);
      if (!(await isValidPdfFile(candidate))) {
        return null;
      }
      await fsp.rm(targetPdfPath, { force: true }).catch(() => undefined);
      await fsp.rename(candidate, targetPdfPath);
      return `LibreOffice (${sofficeBin})`;
    } catch (err) {
      console.warn('LibreOffice Office->PDF conversion failed:', err);
      return null;
    } finally {
      await fsp.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async convertWithWindowsCom(
    family: 'word' | 'ppt',
    inputFullPath: string,
    targetPdfPath: string
  ): Promise<string | null> {
    if (process.platform !== 'win32') return null;

    const tmpOut = path.join(
      path.dirname(targetPdfPath),
      `tmp_com_${Date.now()}_${Math.random().toString(16).slice(2, 8)}.pdf`
    );

    const psScript =
      family === 'word'
        ? [
            "$ErrorActionPreference = 'Stop'",
            '$inputPath = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:OFFICE_INPUT_B64))',
            '$outputPath = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:OFFICE_OUTPUT_B64))',
            '$word = $null',
            '$doc = $null',
            '$engineUsed = ""',
            "foreach ($progId in @('Word.Application', 'KWPS.Application', 'WPS.Application')) {",
            '  try {',
            '    $word = New-Object -ComObject $progId',
            '    $engineUsed = $progId',
            '    break',
            '  } catch {}',
            '}',
            "if ($null -eq $word) { throw 'NO_WORD_COM_AVAILABLE' }",
            'try {',
            '  $word.Visible = $false',
            '  $word.DisplayAlerts = 0',
            '  $doc = $word.Documents.Open($inputPath, $false, $true, $false)',
            '  $doc.ExportAsFixedFormat($outputPath, 17)',
            '  Write-Output ("ENGINE=" + $engineUsed)',
            '} finally {',
            '  if ($null -ne $doc) {',
            '    try { $doc.Close([ref]$false) } catch {}',
            '    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc) } catch {}',
            '  }',
            '  if ($null -ne $word) {',
            '    try { $word.Quit([ref]$false) } catch {}',
            '    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) } catch {}',
            '  }',
            '  [GC]::Collect()',
            '  [GC]::WaitForPendingFinalizers()',
            '}',
          ].join('; ')
        : [
            "$ErrorActionPreference = 'Stop'",
            '$inputPath = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:OFFICE_INPUT_B64))',
            '$outputPath = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:OFFICE_OUTPUT_B64))',
            '$ppt = $null',
            '$pres = $null',
            '$engineUsed = ""',
            "foreach ($progId in @('PowerPoint.Application', 'KWPP.Application')) {",
            '  try {',
            '    $ppt = New-Object -ComObject $progId',
            '    $engineUsed = $progId',
            '    break',
            '  } catch {}',
            '}',
            "if ($null -eq $ppt) { throw 'NO_PPT_COM_AVAILABLE' }",
            'try {',
            '  $ppt.DisplayAlerts = 1',
            '  $pres = $ppt.Presentations.Open($inputPath, -1, 0, 0)',
            '  $pres.SaveAs($outputPath, 32)',
            '  Write-Output ("ENGINE=" + $engineUsed)',
            '} finally {',
            '  if ($null -ne $pres) {',
            '    try { $pres.Close() } catch {}',
            '    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($pres) } catch {}',
            '  }',
            '  if ($null -ne $ppt) {',
            '    try { $ppt.Quit() } catch {}',
            '    try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) } catch {}',
            '  }',
            '  [GC]::Collect()',
            '  [GC]::WaitForPendingFinalizers()',
            '}',
          ].join('; ');

    try {
      const { stdout } = await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-STA',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          psScript,
        ],
        {
          timeout: 30_000,
          windowsHide: true,
          env: {
            ...process.env,
            OFFICE_INPUT_B64: Buffer.from(inputFullPath, 'utf8').toString('base64'),
            OFFICE_OUTPUT_B64: Buffer.from(tmpOut, 'utf8').toString('base64'),
          },
        }
      );

      if (!(await isValidPdfFile(tmpOut))) {
        return null;
      }

      await fsp.rm(targetPdfPath, { force: true }).catch(() => undefined);
      await fsp.rename(tmpOut, targetPdfPath);
      const match = /ENGINE=([^\r\n]+)/.exec(stdout || '');
      return match ? `COM:${match[1].trim()}` : `COM:${family}`;
    } catch (err) {
      console.warn(`Windows COM (${family}) conversion fallback:`, err);
      return null;
    } finally {
      await fsp.rm(tmpOut, { force: true }).catch(() => undefined);
    }
  }

  async convertFileToPath(
    inputFullPath: string,
    targetPdfPath: string,
    ext?: string
  ): Promise<string | null> {
    const resolvedExt = (ext || path.extname(inputFullPath)).toLowerCase();
    if (!isOfficeConvertibleExt(resolvedExt)) {
      return null;
    }

    try {
      await fsp.access(inputFullPath, fs.constants.R_OK);
    } catch {
      return null;
    }

    await fsp.mkdir(path.dirname(targetPdfPath), { recursive: true });
    const probe = await this.probeEngines();
    let usedEngine: string | null = null;

    if (probe.libreOffice) {
      usedEngine = await this.convertWithLibreOffice(
        probe.libreOffice,
        inputFullPath,
        targetPdfPath
      );
    }

    if (!usedEngine && process.platform === 'win32') {
      const family = PPT_EXTS.has(resolvedExt) ? 'ppt' : 'word';
      usedEngine = await this.convertWithWindowsCom(
        family,
        inputFullPath,
        targetPdfPath
      );
    }

    return usedEngine;
  }

  async convertToPdf(
    inputFullPath: string,
    fileId: string,
    ext?: string
  ): Promise<OfficePdfResult | null> {
    const resolvedExt = (ext || path.extname(inputFullPath)).toLowerCase();
    if (!isOfficeConvertibleExt(resolvedExt)) {
      return null;
    }

    await fsp.mkdir(this.cacheDir, { recursive: true });
    const relativePath = getPreviewRelativePath(fileId);
    const targetPdfPath = path.join(this.cacheDir, `${fileId}.pdf`);

    if (await isValidPdfFile(targetPdfPath)) {
      return {
        storagePath: relativePath,
        fullPath: targetPdfPath,
        relativePath,
        engine: 'cache',
      };
    }

    const existingPromise = inFlightByFileId.get(fileId);
    if (existingPromise) {
      return existingPromise;
    }

    const conversionTask = runSerialized<OfficePdfResult | null>(async () => {
      if (await isValidPdfFile(targetPdfPath)) {
        return {
          storagePath: relativePath,
          fullPath: targetPdfPath,
          relativePath,
          engine: 'cache',
        };
      }

      const usedEngine = await this.convertFileToPath(
        inputFullPath,
        targetPdfPath,
        resolvedExt
      );

      if (!usedEngine) {
        return null;
      }

      return {
        storagePath: relativePath,
        fullPath: targetPdfPath,
        relativePath,
        engine: usedEngine,
      };
    }).finally(() => {
      inFlightByFileId.delete(fileId);
    });

    inFlightByFileId.set(fileId, conversionTask);
    return conversionTask;
  }
}

let converterInstance: OfficeConverter | null = null;

export function getOfficeConverter(): OfficeConverter {
  if (!converterInstance) {
    converterInstance = new LocalOfficeConverter();
  }
  return converterInstance;
}

/**
 * 为已入库的文件确保生成并持久化 1:1 Office 预览 PDF 缓存（兼容 LocalDisk 与 Aliyun OSS）
 */
export async function ensureOfficePreviewPdf(
  file: {
    id: string;
    ext: string;
    storagePath: string;
    previewPdfPath?: string | null;
  },
  storage: StorageProvider
): Promise<OfficePdfResult | null> {
  if (!isOfficeConvertibleExt(file.ext)) {
    return null;
  }

  const defaultRel = getPreviewRelativePath(file.id);

  // 分支 A：本地磁盘存储模式
  if (storage.getLocalFullPath) {
    if (file.previewPdfPath) {
      const existingFullPath = resolvePreviewFullPath(file.previewPdfPath);
      if (existingFullPath && (await isValidPdfFile(existingFullPath))) {
        return {
          storagePath: file.previewPdfPath,
          fullPath: existingFullPath,
          relativePath: file.previewPdfPath,
          engine: 'cache',
        };
      }
    }

    const defaultFull = resolvePreviewFullPath(defaultRel);
    if (defaultFull && (await isValidPdfFile(defaultFull))) {
      if (file.previewPdfPath !== defaultRel) {
        await prisma.submissionFile
          .update({
            where: { id: file.id },
            data: { previewPdfPath: defaultRel },
          })
          .catch(() => undefined);
      }
      return {
        storagePath: defaultRel,
        fullPath: defaultFull,
        relativePath: defaultRel,
        engine: 'cache',
      };
    }

    const inputFullPath = storage.getLocalFullPath(file.storagePath);
    const converter = getOfficeConverter();
    const converted = await converter.convertToPdf(inputFullPath, file.id, file.ext);
    if (!converted) {
      return null;
    }

    if (file.previewPdfPath !== converted.relativePath) {
      await prisma.submissionFile
        .update({
          where: { id: file.id },
          data: { previewPdfPath: converted.relativePath },
        })
        .catch(() => undefined);
    }

    return converted;
  }

  // 分支 B：远程存储模式（例如 Aliyun OSS）-> 借助 os.tmpdir() 中转转换后写回 OSS _previews/[fileId].pdf
  if (file.previewPdfPath && (await storage.exists(file.previewPdfPath))) {
    return {
      storagePath: file.previewPdfPath,
      relativePath: file.previewPdfPath,
      engine: 'cache',
    };
  }

  if (await storage.exists(defaultRel)) {
    if (file.previewPdfPath !== defaultRel) {
      await prisma.submissionFile
        .update({
          where: { id: file.id },
          data: { previewPdfPath: defaultRel },
        })
        .catch(() => undefined);
    }
    return {
      storagePath: defaultRel,
      relativePath: defaultRel,
      engine: 'cache',
    };
  }

  if (!storage.saveFileAtPath) {
    return null;
  }

  const existingPromise = inFlightByFileId.get(file.id);
  if (existingPromise) {
    return existingPromise;
  }

  const remoteTask = runSerialized<OfficePdfResult | null>(async () => {
    if (await storage.exists(defaultRel)) {
      return {
        storagePath: defaultRel,
        relativePath: defaultRel,
        engine: 'cache',
      };
    }

    const converter = getOfficeConverter();
    if (!(await converter.isAvailable(file.ext))) {
      return null;
    }

    const tempDir = await fsp.mkdtemp(
      path.join(os.tmpdir(), `office-conv-${file.id}-`)
    );
    const safeExt = file.ext.toLowerCase();
    const tmpInputPath = path.join(tempDir, `source${safeExt}`);
    const tmpOutputPath = path.join(tempDir, 'output.pdf');

    try {
      const readStream = await storage.getFileStream(file.storagePath);
      await pipeline(readStream, fs.createWriteStream(tmpInputPath));

      const usedEngine = await converter.convertFileToPath(
        tmpInputPath,
        tmpOutputPath,
        safeExt
      );
      if (!usedEngine || !(await isValidPdfFile(tmpOutputPath))) {
        return null;
      }

      const pdfBuffer = await fsp.readFile(tmpOutputPath);
      await storage.saveFileAtPath!(defaultRel, pdfBuffer);

      await prisma.submissionFile
        .update({
          where: { id: file.id },
          data: { previewPdfPath: defaultRel },
        })
        .catch(() => undefined);

      return {
        storagePath: defaultRel,
        relativePath: defaultRel,
        engine: usedEngine,
      };
    } finally {
      await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }).finally(() => {
    inFlightByFileId.delete(file.id);
  });

  inFlightByFileId.set(file.id, remoteTask);
  return remoteTask;
}

/**
 * 上传后异步预热 Office 文档的 PDF 预览（不阻塞接口响应）
 */
export function scheduleOfficePreviewWarmup(
  files: Array<{
    id: string;
    ext: string;
    storagePath: string;
    previewPdfPath?: string | null;
  }>,
  storage: StorageProvider
): void {
  const targets = files.filter((f) => isOfficeConvertibleExt(f.ext));
  if (targets.length === 0) return;

  setTimeout(() => {
    void (async () => {
      for (const file of targets) {
        try {
          await ensureOfficePreviewPdf(file, storage);
        } catch {
          // ignore warmup failures; viewer falls back cleanly
        }
      }
    })();
  }, 50);
}
