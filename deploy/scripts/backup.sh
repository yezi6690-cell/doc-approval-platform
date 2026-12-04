#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${PROJECT_ROOT}"

ENV_FILE="${PROJECT_ROOT}/.env.production"
if [ ! -f "${ENV_FILE}" ]; then
  echo "[ERROR] 未找到 ${ENV_FILE}，无法执行数据库备份。"
  exit 1
fi

set -a
# shellcheck disable=SC1091
source "${ENV_FILE}"
set +a

PG_DB="${POSTGRES_DB:-college_materials}"
PG_USER="${POSTGRES_USER:-college_user}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

BACKUP_DIR="${PROJECT_ROOT}/backups/pg"
mkdir -p "${BACKUP_DIR}"

TIMESTAMP="$(date '+%Y%m%d_%H%M%S')"
MONTH_PREFIX="$(date '+%Y-%m')"
BACKUP_NAME="college_pg_${TIMESTAMP}.sql.gz"
TMP_PATH="${BACKUP_DIR}/.${BACKUP_NAME}.tmp"
FINAL_PATH="${BACKUP_DIR}/${BACKUP_NAME}"

echo "[backup] 开始导出 PostgreSQL 数据库 (${PG_DB}) -> ${FINAL_PATH} ..."
docker compose --env-file "${ENV_FILE}" -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U "${PG_USER}" -d "${PG_DB}" --no-owner --no-acl | gzip -9 > "${TMP_PATH}"

if [ ! -s "${TMP_PATH}" ] || ! gzip -t "${TMP_PATH}"; then
  rm -f "${TMP_PATH}"
  echo "[ERROR] 备份文件校验失败，已清理损坏的临时文件！"
  exit 1
fi

mv "${TMP_PATH}" "${FINAL_PATH}"
chmod 600 "${FINAL_PATH}"
echo "[backup] 本地数据库备份完成（大小：$(du -h "${FINAL_PATH}" | cut -f1)）。"

# 若配置了阿里云 OSS 凭证与 Bucket，自动加密归档至 OSS db-backups/ 目录
if [ -n "${ALIYUN_OSS_BUCKET:-}" ] && [ -n "${ALIYUN_OSS_REGION:-}" ] && \
   [ -n "${ALIYUN_OSS_ACCESS_KEY_ID:-}" ] && [ -n "${ALIYUN_OSS_ACCESS_KEY_SECRET:-}" ]; then
  OSS_OBJECT_KEY="db-backups/${MONTH_PREFIX}/${BACKUP_NAME}"
  echo "[backup] 检测到阿里云 OSS 配置，正在上传归档至 oss://${ALIYUN_OSS_BUCKET}/${OSS_OBJECT_KEY} ..."

  cat "${FINAL_PATH}" | docker compose --env-file "${ENV_FILE}" -f docker-compose.prod.yml exec -T \
    -e BACKUP_OSS_KEY="${OSS_OBJECT_KEY}" app node -e "
      const fs = require('fs');
      const OSS = require('ali-oss');
      (async () => {
        const buf = fs.readFileSync(0);
        const cfg = {
          region: process.env.ALIYUN_OSS_REGION,
          bucket: process.env.ALIYUN_OSS_BUCKET,
          accessKeyId: process.env.ALIYUN_OSS_ACCESS_KEY_ID,
          accessKeySecret: process.env.ALIYUN_OSS_ACCESS_KEY_SECRET,
          timeout: 120000,
        };
        if (process.env.ALIYUN_OSS_ENDPOINT) {
          cfg.endpoint = process.env.ALIYUN_OSS_ENDPOINT;
          if (cfg.endpoint.startsWith('http://')) cfg.secure = false;
        }
        const client = new OSS(cfg);
        await client.put(process.env.BACKUP_OSS_KEY, buf, {
          headers: { 'x-oss-server-side-encryption': 'AES256' },
        });
        console.log('[backup] OSS upload succeeded:', process.env.BACKUP_OSS_KEY);
      })().catch((err) => {
        console.error('[backup] OSS upload failed:', err);
        process.exit(1);
      });
    "
fi

echo "[backup] 清理超过 ${RETENTION_DAYS} 天的历史本地备份..."
find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'college_pg_*.sql.gz' -mtime +"${RETENTION_DAYS}" -delete

echo "[backup] 每日备份任务全部完成。"
