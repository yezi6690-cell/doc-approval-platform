import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';

const execFileAsync = promisify(execFile);
const require = createRequire(path.resolve(process.cwd(), 'package.json'));
const { PrismaClient } = require('@prisma/client');
const JSZip = require('jszip');
const XLSX = require('xlsx');
const prisma = new PrismaClient();

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

function extractCookie(setCookieHeader) {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

async function login(username, password, ipHeader = '198.51.100.10') {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': ipHeader,
    },
    body: JSON.stringify({ username, password }),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return {
    status: res.status,
    data,
    headers: res.headers,
    cookie: extractCookie(res.headers.get('set-cookie')),
  };
}

async function jsonReq(urlPath, { method = 'GET', cookie = '', body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method,
    headers,
    body:
      body instanceof FormData
        ? body
        : body
          ? JSON.stringify(body)
          : undefined,
    redirect: 'manual',
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json, text, headers: res.headers };
}

async function verifyRateLimit() {
  console.log('1. Testing login brute-force sliding-window rate limit (8 errors -> 429)...');
  const blockedIp = `203.0.113.${Math.floor(10 + Math.random() * 200)}`;
  const otherIp = `203.0.113.${Math.floor(10 + Math.random() * 200) === Number(blockedIp.split('.').pop()) ? 250 : 251}`;

  for (let i = 1; i <= 7; i += 1) {
    const res = await login('cs_college', `WrongPass_${i}`, blockedIp);
    assert.equal(res.status, 401, `Attempt #${i} should return 401, got ${res.status}`);
  }

  // 8th consecutive failed attempt locks the IP+username tuple cleanly and returns 429
  const eighth = await login('cs_college', 'WrongPass_8', blockedIp);
  assert.equal(eighth.status, 429, `8th failed attempt should return 429, got ${eighth.status}`);
  assert.ok(eighth.headers.get('retry-after'), '429 response should include Retry-After');

  // Even correct password on the locked IP+username remains blocked while locked
  const ninthValid = await login('cs_college', '123456', blockedIp);
  assert.equal(ninthValid.status, 429);

  // Other accounts on same IP and same account on other IP remain unaffected
  const otherUserSameIp = await login('fl_college', '123456', blockedIp);
  assert.equal(otherUserSameIp.status, 200);
  const sameUserOtherIp = await login('cs_college', '123456', otherIp);
  assert.equal(sameUserOtherIp.status, 200);

  // Successful login resets failure counter
  const resetIp = `198.51.100.${Math.floor(50 + Math.random() * 150)}`;
  for (let i = 1; i <= 4; i += 1) {
    assert.equal((await login('em_college', `Bad_${i}`, resetIp)).status, 401);
  }
  assert.equal((await login('em_college', '123456', resetIp)).status, 200);
  // After reset, 5 more errors should still be 401 (only hits 429 on 8th again)
  for (let i = 1; i <= 5; i += 1) {
    assert.equal((await login('em_college', `AfterReset_${i}`, resetIp)).status, 401);
  }
}

async function verifyChangePassword() {
  console.log('2. Testing password self-service (ADMIN/SENIOR allowed & restored, COLLEGE 403)...');
  assert.equal(
    (await jsonReq('/api/auth/change-password', { method: 'POST', body: {} })).status,
    401
  );

  const fl = await login('fl_college', '123456', '198.51.100.21');
  assert.equal(fl.status, 200);
  const collegeAttempt = await jsonReq('/api/auth/change-password', {
    method: 'POST',
    cookie: fl.cookie,
    body: {
      currentPassword: '123456',
      newPassword: 'CollegeHack999',
      confirmPassword: 'CollegeHack999',
    },
  });
  assert.equal(collegeAttempt.status, 403, 'COLLEGE role must be forbidden from changing password');

  for (const [acct, tempPass] of [
    ['admin', 'AdminTemp@2026'],
    ['dean_zhang', 'SeniorTemp@2026'],
  ]) {
    const s1 = await login(acct, '123456', '198.51.100.22');
    assert.equal(s1.status, 200);

    // Wrong current password -> 400
    assert.equal(
      (
        await jsonReq('/api/auth/change-password', {
          method: 'POST',
          cookie: s1.cookie,
          body: {
            currentPassword: 'wrong_old_password',
            newPassword: tempPass,
            confirmPassword: tempPass,
          },
        })
      ).status,
      400
    );

    // Too short -> 400
    assert.equal(
      (
        await jsonReq('/api/auth/change-password', {
          method: 'POST',
          cookie: s1.cookie,
          body: {
            currentPassword: '123456',
            newPassword: '123',
            confirmPassword: '123',
          },
        })
      ).status,
      400
    );

    // Valid change -> 200
    const changeRes = await jsonReq('/api/auth/change-password', {
      method: 'POST',
      cookie: s1.cookie,
      body: {
        currentPassword: '123456',
        newPassword: tempPass,
        confirmPassword: tempPass,
      },
    });
    assert.equal(changeRes.status, 200);

    // Old password rejected, new password works
    assert.equal((await login(acct, '123456', '198.51.100.23')).status, 401);
    const s2 = await login(acct, tempPass, '198.51.100.24');
    assert.equal(s2.status, 200);

    // Restore original password '123456' to keep environment consistent
    const restoreRes = await jsonReq('/api/auth/change-password', {
      method: 'POST',
      cookie: s2.cookie,
      body: {
        currentPassword: tempPass,
        newPassword: '123456',
        confirmPassword: '123456',
      },
    });
    assert.equal(restoreRes.status, 200);
    assert.equal((await login(acct, '123456', '198.51.100.25')).status, 200);
  }
}

async function verifyStorageAbstraction() {
  console.log('3. Testing StorageProvider & AliyunOssStorageProvider module + config validation...');
  const storageTestCode = `
    import assert from 'node:assert/strict';
    import { Readable } from 'node:stream';
    import {
      getStorageDriverName,
      getStorageProvider,
      AliyunOssStorageProvider,
      resolveAliyunOssConfig,
    } from './src/lib/storage';

    async function main() {
      assert.equal(getStorageDriverName(), 'local');
      const localProvider = getStorageProvider();
      assert.equal(typeof localProvider.getLocalFullPath, 'function');
      assert.equal(typeof localProvider.saveFileAtPath, 'function');

      assert.throws(
        () => resolveAliyunOssConfig({}),
        /ALIYUN_OSS_REGION/
      );

      const cfg = resolveAliyunOssConfig({
        ALIYUN_OSS_REGION: 'oss-cn-hangzhou',
        ALIYUN_OSS_BUCKET: 'college-private-bucket',
        ALIYUN_OSS_ACCESS_KEY_ID: 'LTAI_TEST_KEY',
        ALIYUN_OSS_ACCESS_KEY_SECRET: 'TEST_SECRET',
        ALIYUN_OSS_ENDPOINT: 'oss-cn-hangzhou-internal.aliyuncs.com',
        ALIYUN_OSS_PREFIX: 'prod',
      });
      assert.equal(cfg.endpoint, 'oss-cn-hangzhou-internal.aliyuncs.com');

      const stored = new Map<string, Buffer>();
      const mockClient = {
        async put(key: string, buf: Buffer) {
          stored.set(key, Buffer.from(buf));
          return { name: key };
        },
        async putStream(key: string, stream: Readable) {
          const chunks: Buffer[] = [];
          for await (const c of stream) chunks.push(Buffer.from(c));
          stored.set(key, Buffer.concat(chunks));
          return { name: key };
        },
        async head(key: string) {
          const data = stored.get(key);
          if (!data) throw Object.assign(new Error('NoSuchKey'), { status: 404, code: 'NoSuchKey' });
          return { res: { headers: { 'content-length': String(data.byteLength) } } };
        },
        async getStream(key: string, opts?: { headers?: { Range?: string } }) {
          const data = stored.get(key);
          if (!data) throw Object.assign(new Error('NoSuchKey'), { status: 404, code: 'NoSuchKey' });
          let slice = data;
          if (opts?.headers?.Range) {
            const m = /bytes=(\\d+)-(\\d+)/.exec(opts.headers.Range);
            if (m) slice = data.subarray(Number(m[1]), Number(m[2]) + 1);
          }
          return { stream: Readable.from([slice]) };
        },
        async delete(key: string) {
          stored.delete(key);
        },
      };

      const ossProvider = new AliyunOssStorageProvider(cfg, mockClient as any);
      const saved = await ossProvider.saveFile({
        originalName: '汇报材料.pdf',
        data: Buffer.from('%PDF-1.4-MOCK-CONTENT'),
      });
      assert.ok(saved.storagePath.endsWith('_汇报材料.pdf'));
      assert.equal(await ossProvider.exists(saved.storagePath), true);
      assert.equal(await ossProvider.getFileSize(saved.storagePath), 21);

      const rangeStream = await ossProvider.getFileStream(saved.storagePath, { start: 0, end: 4 });
      const rangeChunks: Buffer[] = [];
      for await (const c of rangeStream) rangeChunks.push(Buffer.from(c));
      assert.equal(Buffer.concat(rangeChunks).toString('utf8'), '%PDF-');

      await ossProvider.saveFileAtPath?.('_previews/file_1.pdf', Buffer.from('%PDF-PREVIEW'));
      assert.equal(await ossProvider.exists('_previews/file_1.pdf'), true);
      await ossProvider.deleteFile(saved.storagePath);
      assert.equal(await ossProvider.exists(saved.storagePath), false);
      console.log('   -> AliyunOssStorageProvider contract verified via tsx');
    }

    main().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  `;

  const tmpTsFile = path.join(os.tmpdir(), `verify_oss_${Date.now()}.ts`);
  const tsxCli = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
  const storageImportPath = path
    .resolve(process.cwd(), 'src/lib/storage/index.ts')
    .replace(/\\/g, '/');

  const ossCheckScript = storageTestCode.replace(
    "'./src/lib/storage'",
    JSON.stringify(storageImportPath)
  );

  await fs.writeFile(tmpTsFile, ossCheckScript, 'utf8');
  try {
    const { stdout } = await execFileAsync(process.execPath, [tsxCli, tmpTsFile], {
      cwd: process.cwd(),
      timeout: 20_000,
    });
    if (stdout) process.stdout.write(stdout);
  } finally {
    await fs.rm(tmpTsFile, { force: true }).catch(() => undefined);
  }
}

async function verifyPostgresSyncAndProdSeed() {
  console.log('4. Testing db:sync-pg, schema.postgres.prisma validation, and clean seed-prod...');
  const prismaCli = path.resolve(
    process.cwd(),
    'node_modules/prisma/build/index.js'
  );
  await execFileAsync(process.execPath, ['scripts/sync-postgres-schema.mjs'], {
    timeout: 15_000,
  });

  const pgSchemaText = await fs.readFile(
    path.join(process.cwd(), 'prisma', 'schema.postgres.prisma'),
    'utf8'
  );
  assert.ok(pgSchemaText.includes('provider = "postgresql"'));
  assert.ok(!pgSchemaText.includes('String[]'));

  await execFileAsync(
    process.execPath,
    [prismaCli, 'validate', '--schema=prisma/schema.postgres.prisma'],
    {
      timeout: 20_000,
      env: {
        ...process.env,
        DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5432/college_materials',
      },
    }
  );

  // Verify idempotent clean production seed on an isolated temp SQLite DB
  const tempDbPath = path.join(process.cwd(), 'prisma', 'verify_prod_tmp.db');
  const tempDbUrl = 'file:./verify_prod_tmp.db';
  try {
    await fs.rm(tempDbPath, { force: true }).catch(() => undefined);
    await execFileAsync(
      process.execPath,
      [prismaCli, 'db', 'push', '--skip-generate'],
      {
        timeout: 20_000,
        env: { ...process.env, DATABASE_URL: tempDbUrl },
      }
    );

    await execFileAsync('node', ['prisma/seed-prod.mjs'], {
      timeout: 15_000,
      env: {
        ...process.env,
        DATABASE_URL: tempDbUrl,
        INIT_ADMIN_USERNAME: 'prod_admin',
        INIT_ADMIN_PASSWORD: 'ProdInitPassword@2026',
        INIT_ADMIN_NAME: '生产初始化管理员',
      },
    });

    // Running seed-prod a second time must stay idempotent
    await execFileAsync('node', ['prisma/seed-prod.mjs'], {
      timeout: 15_000,
      env: {
        ...process.env,
        DATABASE_URL: tempDbUrl,
        INIT_ADMIN_USERNAME: 'prod_admin',
        INIT_ADMIN_PASSWORD: 'ShouldNotOverwriteExisting',
      },
    });

    const tmpPrisma = new PrismaClient({
      datasources: { db: { url: tempDbUrl } },
    });
    try {
      const users = await tmpPrisma.user.findMany();
      assert.equal(users.length, 1, 'Production seed must create only 1 ADMIN user');
      assert.equal(users[0].role, 'ADMIN');
      assert.equal(users[0].username, 'prod_admin');

      const subs = await tmpPrisma.submission.count();
      const tasks = await tmpPrisma.collectionTask.count();
      const notifs = await tmpPrisma.notification.count();
      const cats = await tmpPrisma.category.count();
      assert.equal(subs, 0, 'Production seed must contain 0 fake submissions');
      assert.equal(tasks, 0, 'Production seed must contain 0 fake tasks');
      assert.equal(notifs, 0, 'Production seed must contain 0 fake notifications');
      assert.ok(cats >= 4, 'Production seed should create baseline categories');
    } finally {
      await tmpPrisma.$disconnect();
    }
  } finally {
    await fs.rm(tempDbPath, { force: true }).catch(() => undefined);
    await fs.rm(`${tempDbPath}-journal`, { force: true }).catch(() => undefined);
  }
}

async function verifyLocalFeaturesAndSseHeaders() {
  console.log('5. Testing SSE X-Accel-Buffering headers & local Core E2E smoke check...');
  const admin = await login('admin', '123456', '198.51.100.30');
  const fl = await login('fl_college', '123456', '198.51.100.31');
  assert.equal(admin.status, 200);
  assert.equal(fl.status, 200);

  const libRes = await jsonReq('/api/library', { cookie: admin.cookie });
  assert.equal(libRes.status, 200);
  assert.ok(libRes.json.items.length >= 1);
  const sub = libRes.json.items.find((i) =>
    i.latestFiles.some((f) => f.ext === '.docx')
  );
  assert.ok(sub, 'Expected seeded submission with .docx');
  const docxFile = sub.latestFiles.find((f) => f.ext === '.docx');

  // Verify all 3 SSE endpoints include X-Accel-Buffering: no
  const sseUrls = [
    '/api/notifications/stream',
    `/api/submissions/${sub.id}/events/stream`,
    `/api/submissions/${sub.id}/presence/stream?clientSessionId=phase4-sse-check`,
  ];
  for (const url of sseUrls) {
    const controller = new AbortController();
    const res = await fetch(`${BASE_URL}${url}`, {
      headers: { Cookie: admin.cookie },
      signal: controller.signal,
    });
    assert.equal(res.status, 200, `${url} should return 200`);
    assert.ok(
      res.headers.get('content-type')?.includes('text/event-stream'),
      `${url} should return text/event-stream`
    );
    assert.equal(
      res.headers.get('x-accel-buffering'),
      'no',
      `${url} must include X-Accel-Buffering: no`
    );
    controller.abort();
  }

  // Verify Office->PDF preview, zip download, flow-sheet PDF, Excel export
  const infoRes = await jsonReq(`/api/files/${docxFile.id}/preview-info`, {
    cookie: fl.cookie,
  });
  assert.equal(infoRes.status, 200);
  if (infoRes.json.preferPdf) {
    const pdfRes = await fetch(`${BASE_URL}/api/files/${docxFile.id}/office-pdf`, {
      headers: { Cookie: fl.cookie },
    });
    assert.equal(pdfRes.status, 200);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');
  }

  const zipRes = await fetch(`${BASE_URL}/api/submissions/${sub.id}/download-zip`, {
    headers: { Cookie: fl.cookie },
  });
  assert.equal(zipRes.status, 200);
  const zip = await JSZip.loadAsync(await zipRes.arrayBuffer());
  assert.ok(Object.keys(zip.files).length >= 1);

  const flowRes = await fetch(`${BASE_URL}/api/submissions/${sub.id}/flow-sheet`, {
    headers: { Cookie: fl.cookie },
  });
  assert.equal(flowRes.status, 200);
  const flowBuf = Buffer.from(await flowRes.arrayBuffer());
  assert.equal(flowBuf.subarray(0, 5).toString('utf8'), '%PDF-');

  const excelRes = await fetch(`${BASE_URL}/api/admin/submissions/export-excel`, {
    headers: { Cookie: admin.cookie },
  });
  assert.equal(excelRes.status, 200);
  const wb = XLSX.read(Buffer.from(await excelRes.arrayBuffer()), {
    type: 'buffer',
  });
  assert.ok(wb.SheetNames.includes('审批与呈阅汇总台账'));
}

async function run() {
  try {
    await verifyRateLimit();
    await verifyChangePassword();
    await verifyStorageAbstraction();
    await verifyPostgresSyncAndProdSeed();
    await verifyLocalFeaturesAndSseHeaders();
    console.log('ALL_PHASE4_CHECKS_PASSED');
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('PHASE4_VERIFICATION_FAILED:', err);
  process.exit(1);
});
