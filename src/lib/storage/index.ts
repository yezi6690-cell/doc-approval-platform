import { LocalDiskStorageProvider } from './local';
import {
  AliyunOssStorageProvider,
  resolveAliyunOssConfig,
} from './aliyun-oss';
import type { StorageProvider } from './types';

let storageInstance: StorageProvider | null = null;
let cachedDriverName: string | null = null;

export function getStorageDriverName(): 'local' | 'oss' {
  const raw = (process.env.STORAGE_DRIVER || 'local').trim().toLowerCase();
  if (raw === 'local' || raw === 'oss') {
    return raw;
  }
  throw new Error(
    `不支持的 STORAGE_DRIVER="${raw}"，合法值为 "local" 或 "oss"`
  );
}

export function getStorageProvider(): StorageProvider {
  const driver = getStorageDriverName();
  if (storageInstance && cachedDriverName === driver) {
    return storageInstance;
  }

  if (driver === 'oss') {
    const cfg = resolveAliyunOssConfig();
    storageInstance = new AliyunOssStorageProvider(cfg);
  } else {
    storageInstance = new LocalDiskStorageProvider();
  }

  cachedDriverName = driver;
  return storageInstance;
}

export function resetStorageProviderCache(): void {
  storageInstance = null;
  cachedDriverName = null;
}

export { AliyunOssStorageProvider, resolveAliyunOssConfig };
export type { StorageProvider, SaveFileInput, SaveFileResult } from './types';
