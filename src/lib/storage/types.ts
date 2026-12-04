import type { Readable } from 'node:stream';

export interface SaveFileInput {
  originalName: string;
  data: Buffer | ReadableStream<Uint8Array>;
}

export interface SaveFileResult {
  storagePath: string;
  sizeBytes: number;
}

export interface ByteRange {
  start: number;
  end: number;
}

/**
 * 统一文件存储抽象接口（支持本地磁盘 LocalDisk 与阿里云私有 OSS 无缝切换）
 */
export interface StorageProvider {
  saveFile(input: SaveFileInput): Promise<SaveFileResult>;
  saveFileAtPath?(
    storagePath: string,
    data: Buffer | ReadableStream<Uint8Array>
  ): Promise<SaveFileResult>;
  getFileStream(storagePath: string, range?: ByteRange): Promise<Readable>;
  getFileSize(storagePath: string): Promise<number>;
  exists(storagePath: string): Promise<boolean>;
  deleteFile(storagePath: string): Promise<void>;
  getLocalFullPath?(storagePath: string): string;
}
