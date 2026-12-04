#!/bin/sh
set -eu

echo "[entrypoint] Syncing Prisma schema to PostgreSQL..."
node ./node_modules/prisma/build/index.js db push --schema=./prisma/schema.postgres.prisma --skip-generate

echo "[entrypoint] Running idempotent production bootstrap seed..."
node ./prisma/seed-prod.mjs

echo "[entrypoint] Starting Next.js standalone server on ${HOSTNAME:-0.0.0.0}:${PORT:-3000}..."
exec node server.js
