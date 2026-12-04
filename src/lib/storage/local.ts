import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type {
  ByteRange,
  SaveFileInput,
  SaveFileResult,
  StorageProvider,
} from './types';

function sanitizeFilename(name: string): string {
  const base = path.basename(name).trim() || 'file';
  return base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
}

function getYearMonthPrefix(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export class LocalDiskStorageProvider implements StorageProvider {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    const targetDir = rootDir || process.env.UPLOAD_DIR || './uploads';
    this.rootDir = path.resolve(process.cwd(), targetDir);
  }

  private resolveSafePath(relativePath: string): string {
    const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const fullPath = path.resolve(this.rootDir, normalized);
    const rootWithSep = this.rootDir.endsWith(path.sep)
      ? this.rootDir
      : this.rootDir + path.sep;
    if (fullPath !== this.rootDir && !fullPath.startsWith(rootWithSep)) {
      throw new Error('非法文件路径访问');
    }
    return fullPath;
  }

  getLocalFullPath(storagePath: string): string {
    return this.resolveSafePath(storagePath);
  }

  private async writeDataToPath(
    relativePath: string,
    data: Buffer | ReadableStream<Uint8Array>
  ): Promise<SaveFileResult> {
    const fullPath = this.resolveSafePath(relativePath);
    await fsp.mkdir(path.dirname(fullPath), { recursive: true });

    if (Buffer.isBuffer(data)) {
      await fsp.writeFile(fullPath, data);
      return {
        storagePath: relativePath,
        sizeBytes: data.byteLength,
      };
    }

    let totalBytes = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        totalBytes += chunk.byteLength;
        callback(null, chunk);
      },
    });

    const nodeReadable = Readable.fromWeb(
      data as unknown as WebReadableStream
    );
    const writeStream = fs.createWriteStream(fullPath);

    try {
      await pipeline(nodeReadable, counter, writeStream);
    } catch (err) {
      await fsp.unlink(fullPath).catch(() => undefined);
      throw err;
    }

    return {
      storagePath: relativePath,
      sizeBytes: totalBytes,
    };
  }

  async saveFile(input: SaveFileInput): Promise<SaveFileResult> {
    const folder = getYearMonthPrefix();
    const safeName = sanitizeFilename(input.originalName);
    const storedFilename = `${randomUUID()}_${safeName}`;
    const relativePath = `${folder}/${storedFilename}`;
    return this.writeDataToPath(relativePath, input.data);
  }

  async saveFileAtPath(
    storagePath: string,
    data: Buffer | ReadableStream<Uint8Array>
  ): Promise<SaveFileResult> {
    const normalized = storagePath.replace(/\\/g, '/').replace(/^\/+/, '');
    return this.writeDataToPath(normalized, data);
  }

  async getFileStream(storagePath: string, range?: ByteRange): Promise<Readable> {
    const fullPath = this.resolveSafePath(storagePath);
    await fsp.access(fullPath, fs.constants.R_OK);
    if (range) {
      return fs.createReadStream(fullPath, {
        start: range.start,
        end: range.end,
      });
    }
    return fs.createReadStream(fullPath);
  }

  async getFileSize(storagePath: string): Promise<number> {
    const fullPath = this.resolveSafePath(storagePath);
    const stat = await fsp.stat(fullPath);
    return stat.size;
  }

  async exists(storagePath: string): Promise<boolean> {
    try {
      const fullPath = this.resolveSafePath(storagePath);
      await fsp.access(fullPath, fs.constants.R_OK);
      return true;
    } catch {
      return false;
    }
  }

  async deleteFile(storagePath: string): Promise<void> {
    try {
      const fullPath = this.resolveSafePath(storagePath);
      await fsp.unlink(fullPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        throw err;
      }
    }
  }
}
