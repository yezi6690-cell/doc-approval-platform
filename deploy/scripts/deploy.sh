#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${PROJECT_ROOT}"

echo "============================================================"
echo "高校学院资料整理与在线审批阅览平台 · 阿里云一键部署/更新脚本"
echo "============================================================"

if ! command -v docker >/dev/null 2>&1; then
  echo "[ERROR] 未检测到 docker，请先安装 Docker Engine。"
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "[ERROR] 未检测到 docker compose 插件（docker compose v2）。"
  exit 1
fi

if [ ! -f ".env.production" ]; then
  echo "[ERROR] 未找到 .env.production，请先执行："
  echo "  cp .env.production.example .env.production && vim .env.production"
  exit 1
fi

# 安全检查：阻止直接带默认值占位符上公网
if grep -Eq "CHANGE_ME_" .env.production; then
  echo "[ERROR] .env.production 中仍存在 CHANGE_ME_ 占位密码/密钥，请全部修改为高强度随机值后再部署！"
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env.production
set +a

if [ "${#JWT_SECRET}" -lt 24 ]; then
  echo "[ERROR] JWT_SECRET 长度过短（建议至少 32 位随机字符）。"
  exit 1
fi

mkdir -p deploy/nginx/ssl backups/pg

echo "[1/4] 同步 PostgreSQL 生产 Schema..."
if command -v node >/dev/null 2>&1; then
  node scripts/sync-postgres-schema.mjs
fi

echo "[2/4] 构建生产镜像并启动 PostgreSQL / App / Nginx 容器..."
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build --remove-orphans

echo "[3/4] 等待服务健康检查通过..."
HEALTH_OK=0
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1/api/health" >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 2
done

echo "[4/4] 容器运行状态："
docker compose --env-file .env.production -f docker-compose.prod.yml ps

if [ "${HEALTH_OK}" -eq 1 ]; then
  echo ""
  echo "[SUCCESS] 部署成功！健康检查通过。"
  echo "当前存储模式: STORAGE_DRIVER=${STORAGE_DRIVER:-local}"
  echo "公网访问地址: http://<您的阿里云ECS公网IP>/"
else
  echo ""
  echo "[WARN] 容器已启动，但 60s 内暂未收到 http://127.0.0.1/api/health 响应，请查看日志排查："
  echo "  docker compose --env-file .env.production -f docker-compose.prod.yml logs -f app"
  exit 1
fi
