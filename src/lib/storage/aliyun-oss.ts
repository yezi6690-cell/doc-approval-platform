import OSS from 'ali-oss';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type {
  ByteRange,
  SaveFileInput,
  SaveFileResult,
  StorageProvider,
} from './types';

export interface AliyunOssConfig {
  region: string;
  bucket: string;
  accessKeyId: string;
  accessKeySecret: string;
  endpoint?: string;
  prefix?: string;
}

function sanitizeFilename(name: string): string {
  const base = path.basename(name).trim() || 'file';
  return base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
}

function getYearMonthPrefix(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function resolveAliyunOssConfig(
  env: NodeJS.ProcessEnv = process.env
): AliyunOssConfig {
  const region = env.ALIYUN_OSS_REGION?.trim() || '';
  const bucket = env.ALIYUN_OSS_BUCKET?.trim() || '';
  const accessKeyId = env.ALIYUN_OSS_ACCESS_KEY_ID?.trim() || '';
  const accessKeySecret = env.ALIYUN_OSS_ACCESS_KEY_SECRET?.trim() || '';
  const endpoint = env.ALIYUN_OSS_ENDPOINT?.trim() || undefined;
  const prefix = env.ALIYUN_OSS_PREFIX?.trim().replace(/^\/+|\/+$/g, '') || '';

  const missing: string[] = [];
  if (!region) missing.push('ALIYUN_OSS_REGION');
  if (!bucket) missing.push('ALIYUN_OSS_BUCKET');
  if (!accessKeyId) missing.push('ALIYUN_OSS_ACCESS_KEY_ID');
  if (!accessKeySecret) missing.push('ALIYUN_OSS_ACCESS_KEY_SECRET');

  if (missing.length > 0) {
    throw new Error(
      `阿里云 OSS 存储配置缺失，请检查环境变量: ${missing.join(', ')}`
    );
  }

  return {
    region,
    bucket,
    accessKeyId,
    accessKeySecret,
    endpoint,
    prefix: prefix || undefined,
  };
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { status?: number; code?: string; name?: string };
  return (
    rec.status === 404 ||
    rec.code === 'NoSuchKey' ||
    rec.name === 'NoSuchKeyError'
  );
}

export class AliyunOssStorageProvider implements StorageProvider {
  private readonly client: OSS;
  private readonly prefix: string;

  constructor(config?: AliyunOssConfig, customClient?: OSS) {
    const resolved = config || resolveAliyunOssConfig();
    this.prefix = resolved.prefix
      ? resolved.prefix.replace(/^\/+|\/+$/g, '')
      : '';

    if (customClient) {
      this.client = customClient;
      return;
    }

    const ossOptions: OSS.Options = {
      region: resolved.region,
      bucket: resolved.bucket,
      accessKeyId: resolved.accessKeyId,
      accessKeySecret: resolved.accessKeySecret,
      timeout: 120_000,
    };

    if (resolved.endpoint) {
      ossOptions.endpoint = resolved.endpoint;
      if (resolved.endpoint.startsWith('http://')) {
        ossOptions.secure = false;
      }
    }

    this.client = new OSS(ossOptions);
  }

  private resolveObjectKey(storagePath: string): string {
    const normalized = storagePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const segments = normalized.split('/').filter(Boolean);
    if (segments.length === 0 || segments.some((s) => s === '..' || s === '.')) {
      throw new Error('非法的 OSS 对象路径');
    }
    const cleanRel = segments.join('/');
    return this.prefix ? `${this.prefix}/${cleanRel}` : cleanRel;
  }

  private async putDataAtKey(
    storagePath: string,
    data: Buffer | ReadableStream<Uint8Array>
  ): Promise<SaveFileResult> {
    const objectKey = this.resolveObjectKey(storagePath);

    if (Buffer.isBuffer(data)) {
      await this.client.put(objectKey, data);
      return {
        storagePath,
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
    const piped = nodeReadable.pipe(counter);
    await this.client.putStream(objectKey, piped);

    return {
      storagePath,
      sizeBytes: totalBytes,
    };
  }

  async saveFile(input: SaveFileInput): Promise<SaveFileResult> {
    const folder = getYearMonthPrefix();
    const safeName = sanitizeFilename(input.originalName);
    const relativePath = `${folder}/${randomUUID()}_${safeName}`;
    return this.putDataAtKey(relativePath, input.data);
  }

  async saveFileAtPath(
    storagePath: string,
    data: Buffer | ReadableStream<Uint8Array>
  ): Promise<SaveFileResult> {
    const cleanPath = storagePath.replace(/\\/g, '/').replace(/^\/+/, '');
    return this.putDataAtKey(cleanPath, data);
  }

  async getFileStream(storagePath: string, range?: ByteRange): Promise<Readable> {
    const objectKey = this.resolveObjectKey(storagePath);
    const options: OSS.GetStreamOptions | undefined = range
      ? {
          headers: {
            Range: `bytes=${range.start}-${range.end}`,
          },
        }
      : undefined;

    const result = await this.client.getStream(objectKey, options);
    if (!result?.stream) {
      throw new Error(`OSS 文件流读取失败: ${objectKey}`);
    }
    return result.stream as Readable;
  }

  async getFileSize(storagePath: string): Promise<number> {
    const objectKey = this.resolveObjectKey(storagePath);
    const head = await this.client.head(objectKey);
    const headers = head.res.headers as Record<
      string,
      string | string[] | undefined
    >;
    const rawLen = headers['content-length'];
    const size = Number(Array.isArray(rawLen) ? rawLen[0] : rawLen);
    if (!Number.isFinite(size) || size < 0) {
      throw new Error(`无法获取 OSS 对象大小: ${objectKey}`);
    }
    return size;
  }

  async exists(storagePath: string): Promise<boolean> {
    const objectKey = this.resolveObjectKey(storagePath);
    try {
      await this.client.head(objectKey);
      return true;
    } catch (err) {
      if (isNotFoundError(err)) {
        return false;
      }
      throw err;
    }
  }

  async deleteFile(storagePath: string): Promise<void> {
    const objectKey = this.resolveObjectKey(storagePath);
    try {
      await this.client.delete(objectKey);
    } catch (err) {
      if (!isNotFoundError(err)) {
        throw err;
      }
    }
  }
}
