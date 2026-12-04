# syntax=docker/dockerfile:1

FROM node:20-bookworm-slim AS deps
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci

FROM node:20-bookworm-slim AS cli-deps
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

# 安装运行时数据库同步与备份所需的精简工具依赖（含全部传递依赖）
RUN npm init -y >/dev/null 2>&1 \
  && npm install --no-save prisma@6.19.3 @prisma/client@6.19.3 bcryptjs ali-oss

FROM node:20-bookworm-slim AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

# 同步拷贝 PDF Worker、生成 PostgreSQL 生产 Schema、生成 PG Prisma Client 并执行 standalone 构建
RUN node scripts/copy-pdf-worker.mjs \
  && node scripts/sync-postgres-schema.mjs \
  && npx prisma generate --schema=prisma/schema.postgres.prisma \
  && npm run build

FROM node:20-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# 安装无头 LibreOffice 与完整开源简体中文字体（保障容器内 Word/PPT 1:1 预览与中文 PDF 导出清晰无乱码）
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    openssl \
    libreoffice-writer \
    libreoffice-calc \
    libreoffice-impress \
    fonts-noto-cjk \
    fonts-wqy-zenhei \
    fonts-wqy-microhei \
    fontconfig \
  && fc-cache -fv \
  && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /app/uploads /app/public /app/prisma

# 先放置运行时数据库/OSS 依赖，再覆盖 Next.js standalone 产物与 PostgreSQL 生成客户端
COPY --from=cli-deps /app/node_modules ./node_modules
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma/schema.postgres.prisma ./prisma/schema.postgres.prisma
COPY --from=builder /app/prisma/seed-prod.mjs ./prisma/seed-prod.mjs
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/deploy/scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh \
  && chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
