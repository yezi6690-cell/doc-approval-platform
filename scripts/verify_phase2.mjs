import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.resolve(process.cwd(), 'package.json'));
const { PrismaClient } = require('@prisma/client');
const JSZip = require('jszip');
const prisma = new PrismaClient();

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

function extractCookie(setCookieHeader) {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

async function login(username, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  const cookie = extractCookie(res.headers.get('set-cookie'));
  return { status: res.status, data, cookie };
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
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json, headers: res.headers };
}

async function run() {
  const createdSubmissionIds = [];
  const createdTaskIds = [];

  try {
    console.log('1. Phase 1 regression: unauthenticated & auth concurrency...');
    assert.equal((await fetch(`${BASE_URL}/library`, { redirect: 'manual' })).status, 307);
    assert.equal((await fetch(`${BASE_URL}/api/library`, { redirect: 'manual' })).status, 401);
    assert.equal((await fetch(`${BASE_URL}/api/files/fake/preview`, { redirect: 'manual' })).status, 401);
    assert.equal((await fetch(`${BASE_URL}/api/submissions/fake/download-zip`, { redirect: 'manual' })).status, 401);

    const cs1 = await login('cs_college', '123456');
    const cs2 = await login('cs_college', '123456');
    const fl = await login('fl_college', '123456');
    const em = await login('em_college', '123456');
    const admin = await login('admin', '123456');
    const dean = await login('dean_zhang', '123456');
    assert.equal(cs1.status, 200);
    assert.equal(cs2.status, 200);
    assert.equal(fl.status, 200);
    assert.equal(em.status, 200);
    assert.equal(admin.status, 200);
    assert.equal(dean.status, 200);

    console.log('2. Testing preview stream, HTTP Range requests & seeded multi-format files...');
    const libSeedRes = await jsonReq('/api/library?q=' + encodeURIComponent('教学评估核心指标汇总表.xlsx'), {
      cookie: fl.cookie,
    });
    assert.equal(libSeedRes.status, 200);
    assert.ok(libSeedRes.json.items.length >= 1, 'Filename search should find seeded xlsx package');

    const seededCsSub = libSeedRes.json.items.find((i) => i.title.includes('计算机学院'));
    assert.ok(seededCsSub);
    const seededPdf = seededCsSub.latestFiles.find((f) => f.ext === '.pdf');
    assert.ok(seededPdf);
    const seededDocx = seededCsSub.latestFiles.find((f) => f.ext === '.docx');
    assert.ok(seededDocx);

    const docxInfoRes = await jsonReq(`/api/files/${seededDocx.id}/preview-info`, {
      cookie: fl.cookie,
    });
    assert.equal(docxInfoRes.status, 200);
    assert.equal(docxInfoRes.json.ext, '.docx');
    if (docxInfoRes.json.preferPdf) {
      const officePdfRes = await fetch(`${BASE_URL}/api/files/${seededDocx.id}/office-pdf`, {
        headers: { Cookie: fl.cookie },
      });
      assert.equal(officePdfRes.status, 200);
      assert.equal(officePdfRes.headers.get('content-type'), 'application/pdf');
      const officePdfBuf = Buffer.from(await officePdfRes.arrayBuffer());
      assert.ok(officePdfBuf.subarray(0, 5).toString('utf8') === '%PDF-', 'Converted .docx preview should be valid PDF');
      const officeRangeRes = await fetch(`${BASE_URL}/api/files/${seededDocx.id}/office-pdf`, {
        headers: { Cookie: fl.cookie, Range: 'bytes=0-31' },
      });
      assert.equal(officeRangeRes.status, 206);
      const dbDocx = await prisma.submissionFile.findUnique({
        where: { id: seededDocx.id },
        select: { previewPdfPath: true },
      });
      assert.ok(dbDocx?.previewPdfPath?.startsWith('_previews/'), 'previewPdfPath should be persisted in DB');
      console.log(`   -> Office->PDF (.docx) 1:1 conversion verified (engine=${docxInfoRes.json.engine}, cached=${dbDocx.previewPdfPath})`);
    } else {
      console.log('   -> Office->PDF (.docx) engine unavailable in current env; skipping check');
    }

    const pptSearchRes = await jsonReq('/api/library?q=' + encodeURIComponent('外国语学院_教学评估汇报PPT.pptx'), {
      cookie: cs1.cookie,
    });
    assert.equal(pptSearchRes.status, 200);
    const seededFlSub = pptSearchRes.json.items.find((i) => i.title.includes('外国语学院'));
    assert.ok(seededFlSub);
    const seededPptx = seededFlSub.latestFiles.find((f) => f.ext === '.pptx');
    assert.ok(seededPptx);
    const pptxInfoRes = await jsonReq(`/api/files/${seededPptx.id}/preview-info`, {
      cookie: cs1.cookie,
    });
    assert.equal(pptxInfoRes.status, 200);
    if (pptxInfoRes.json.preferPdf) {
      const pptPdfRes = await fetch(`${BASE_URL}/api/files/${seededPptx.id}/office-pdf`, {
        headers: { Cookie: cs1.cookie },
      });
      assert.equal(pptPdfRes.status, 200);
      assert.equal(pptPdfRes.headers.get('content-type'), 'application/pdf');
      const pptPdfBuf = Buffer.from(await pptPdfRes.arrayBuffer());
      assert.ok(pptPdfBuf.subarray(0, 5).toString('utf8') === '%PDF-', 'Converted .pptx preview should be valid PDF');
      console.log(`   -> Office->PDF (.pptx) 1:1 conversion verified (engine=${pptxInfoRes.json.engine})`);
    }

    const fullPreviewRes = await fetch(`${BASE_URL}/api/files/${seededPdf.id}/preview`, {
      headers: { Cookie: fl.cookie },
    });
    assert.equal(fullPreviewRes.status, 200);
    assert.equal(fullPreviewRes.headers.get('accept-ranges'), 'bytes');
    assert.ok(fullPreviewRes.headers.get('content-disposition')?.startsWith('inline;'));
    assert.equal(fullPreviewRes.headers.get('content-type'), 'application/pdf');
    const fullPdfBytes = Buffer.from(await fullPreviewRes.arrayBuffer());
    assert.ok(fullPdfBytes.toString('utf8').startsWith('%PDF-1.4'));

    const rangeRes = await fetch(`${BASE_URL}/api/files/${seededPdf.id}/preview`, {
      headers: { Cookie: fl.cookie, Range: 'bytes=0-31' },
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('content-range'), `bytes 0-31/${fullPdfBytes.length}`);
    const partialBytes = Buffer.from(await rangeRes.arrayBuffer());
    assert.equal(partialBytes.length, 32);
    assert.ok(partialBytes.toString('utf8').startsWith('%PDF-1.4'));

    const invalidRangeRes = await fetch(`${BASE_URL}/api/files/${seededPdf.id}/preview`, {
      headers: { Cookie: fl.cookie, Range: 'bytes=99999999-' },
    });
    assert.equal(invalidRangeRes.status, 416);

    const singleZipRes = await fetch(`${BASE_URL}/api/submissions/${seededCsSub.id}/download-zip`, {
      headers: { Cookie: fl.cookie },
    });
    assert.equal(singleZipRes.status, 200);
    assert.equal(singleZipRes.headers.get('content-type'), 'application/zip');
    const singleZip = await JSZip.loadAsync(await singleZipRes.arrayBuffer());
    assert.equal(Object.keys(singleZip.files).length, 3);

    console.log('3. Testing transparent cross-college reads + strict write ownership + lock/withdraw...');
    const catsRes = await jsonReq('/api/categories', { cookie: admin.cookie });
    const rootCat = catsRes.json.flat[0];
    const altCat = catsRes.json.flat[1] || rootCat;

    const uploadForm = new FormData();
    uploadForm.append('title', '二期回归隐私与锁定测试包');
    uploadForm.append('categoryId', rootCat.id);
    uploadForm.append('handlerName', '王测试');
    uploadForm.append('files', new File([Buffer.from('PDF_OLD_SECRET_V1')], '旧版隐私测试.pdf', { type: 'application/pdf' }));
    uploadForm.append('files', new File([Buffer.from('DOCX_KEEP')], '保留主文件.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));

    const createSubRes = await jsonReq('/api/submissions', {
      method: 'POST',
      cookie: cs1.cookie,
      body: uploadForm,
    });
    assert.equal(createSubRes.status, 201);
    const testSubId = createSubRes.json.submission.id;
    createdSubmissionIds.push(testSubId);
    const oldPdf = createSubRes.json.submission.files.find((f) => f.originalName === '旧版隐私测试.pdf');

    const repForm = new FormData();
    repForm.append('mode', 'REPLACE');
    repForm.append('logicalFileKey', oldPdf.logicalFileKey);
    repForm.append('handlerName', '王测试2');
    repForm.append('file', new File([Buffer.from('PDF_NEW_PUBLIC_V2')], '新版公开.pdf', { type: 'application/pdf' }));
    const repRes = await jsonReq(`/api/submissions/${testSubId}/files`, {
      method: 'POST',
      cookie: cs2.cookie,
      body: repForm,
    });
    assert.equal(repRes.status, 201);
    const newPdf = repRes.json.newFile;

    // 全校只读透明：其他学院可预览和下载非 WITHDRAWN 材料包的历史旧版本文件
    assert.equal((await fetch(`${BASE_URL}/api/files/${oldPdf.id}/preview`, { headers: { Cookie: fl.cookie } })).status, 200);
    assert.equal((await fetch(`${BASE_URL}/api/files/${oldPdf.id}/download`, { headers: { Cookie: fl.cookie } })).status, 200);

    // 严格写隔离：其他学院严禁修改/撤回/重传本院材料包（403）
    assert.equal((await jsonReq(`/api/submissions/${testSubId}`, { method: 'PATCH', cookie: fl.cookie, body: { title: '篡改' } })).status, 403);
    assert.equal((await jsonReq(`/api/submissions/${testSubId}/withdraw`, { method: 'POST', cookie: fl.cookie })).status, 403);
    assert.equal((await jsonReq(`/api/submissions/${testSubId}/resubmit`, { method: 'POST', cookie: fl.cookie })).status, 403);
    const flFileForm = new FormData();
    flFileForm.append('mode', 'ADD');
    flFileForm.append('handlerName', '非法');
    flFileForm.append('file', new File([Buffer.from('X')], 'x.pdf', { type: 'application/pdf' }));
    assert.equal((await jsonReq(`/api/submissions/${testSubId}/files`, { method: 'POST', cookie: fl.cookie, body: flFileForm })).status, 403);
    const testZipRes = await fetch(`${BASE_URL}/api/submissions/${testSubId}/download-zip`, {
      headers: { Cookie: fl.cookie },
    });
    const testZip = await JSZip.loadAsync(await testZipRes.arrayBuffer());
    assert.ok(!testZip.files['旧版隐私测试.pdf']);
    assert.ok(testZip.files['新版公开.pdf']);

    const lockRes = await jsonReq(`/api/admin/submissions/${testSubId}/review`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { decision: 'APPROVE' },
    });
    assert.equal(lockRes.status, 200);
    assert.equal((await jsonReq(`/api/submissions/${testSubId}/withdraw`, { method: 'POST', cookie: cs1.cookie })).status, 403);

    await jsonReq(`/api/admin/submissions/${testSubId}/review`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { decision: 'REJECT', comment: '解锁进行归档与撤回测试' },
    });

    console.log('4. Testing Multi-device Presence (SSE + Heartbeat + Aggregated Counts)...');
    const sseAbort = new AbortController();
    const sseRes = await fetch(
      `${BASE_URL}/api/submissions/${testSubId}/presence/stream?clientSessionId=sess-cs-1`,
      {
        headers: { Cookie: cs1.cookie },
        signal: sseAbort.signal,
      }
    );
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const firstChunk = await reader.read();
    const firstText = new TextDecoder().decode(firstChunk.value);
    assert.ok(firstText.includes('"totalViewers":1'));

    await jsonReq(`/api/submissions/${testSubId}/presence`, {
      method: 'POST',
      cookie: cs2.cookie,
      body: { clientSessionId: 'sess-cs-2', action: 'join' },
    });
    const p3 = await jsonReq(`/api/submissions/${testSubId}/presence`, {
      method: 'POST',
      cookie: dean.cookie,
      body: { clientSessionId: 'sess-dean-1', action: 'join' },
    });
    assert.equal(p3.status, 200);
    assert.equal(p3.json.presence.totalViewers, 3);
    const csGroup = p3.json.presence.viewers.find((v) => v.displayName.includes('计算机'));
    assert.equal(csGroup.count, 2);

    const pAfterLeave = await jsonReq(`/api/submissions/${testSubId}/presence`, {
      method: 'POST',
      cookie: cs2.cookie,
      body: { clientSessionId: 'sess-cs-2', action: 'leave' },
    });
    assert.equal(pAfterLeave.json.presence.totalViewers, 2);
    sseAbort.abort();
    await jsonReq(`/api/submissions/${testSubId}/presence`, {
      method: 'POST',
      cookie: dean.cookie,
      body: { clientSessionId: 'sess-dean-1', action: 'leave' },
    });

    console.log('5. Testing Collection Tasks, Reminders, Notifications & Anti-duplicate...');
    const taskTitle = `自动化验证专项任务_${Date.now()}`;
    const createTaskRes = await jsonReq('/api/admin/tasks', {
      method: 'POST',
      cookie: admin.cookie,
      body: {
        title: taskTitle,
        description: '验证自动归档、未交统计与一键催交',
        categoryId: altCat.id,
        deadline: new Date(Date.now() + 86400_000).toISOString(),
      },
    });
    assert.equal(createTaskRes.status, 201);
    const taskId = createTaskRes.json.task.id;
    createdTaskIds.push(taskId);

    const flNotifs1 = await jsonReq('/api/notifications', { cookie: fl.cookie });
    const pubNotif = flNotifs1.json.notifications.find((n) => n.title.includes(taskTitle));
    assert.ok(pubNotif && !pubNotif.isRead);

    const stats0 = await jsonReq(`/api/admin/tasks/${taskId}`, { cookie: admin.cookie });
    assert.equal(stats0.json.stats.submittedCount, 0);
    assert.equal(stats0.json.stats.unsubmittedCount, 3);

    const taskForm = new FormData();
    taskForm.append('title', '专项任务响应包');
    taskForm.append('categoryId', rootCat.id);
    taskForm.append('taskId', taskId);
    taskForm.append('handlerName', '专项经办人');
    taskForm.append('files', new File([Buffer.from('TASK_DOC')], '任务材料.pdf', { type: 'application/pdf' }));
    const taskSubRes = await jsonReq('/api/submissions', {
      method: 'POST',
      cookie: cs1.cookie,
      body: taskForm,
    });
    assert.equal(taskSubRes.status, 201);
    assert.equal(taskSubRes.json.submission.categoryId, altCat.id);
    const taskSubId = taskSubRes.json.submission.id;
    createdSubmissionIds.push(taskSubId);

    const dupForm = new FormData();
    dupForm.append('title', '重复提交测试');
    dupForm.append('categoryId', altCat.id);
    dupForm.append('taskId', taskId);
    dupForm.append('handlerName', '专项经办人');
    dupForm.append('files', new File([Buffer.from('DUP')], 'dup.pdf', { type: 'application/pdf' }));
    const dupRes = await jsonReq('/api/submissions', {
      method: 'POST',
      cookie: cs2.cookie,
      body: dupForm,
    });
    assert.equal(dupRes.status, 409);

    const stats1 = await jsonReq(`/api/admin/tasks/${taskId}`, { cookie: admin.cookie });
    assert.equal(stats1.json.stats.submittedCount, 1);
    assert.equal(stats1.json.stats.unsubmittedCount, 2);

    const remindRes = await jsonReq(`/api/admin/tasks/${taskId}/remind`, {
      method: 'POST',
      cookie: admin.cookie,
      body: {},
    });
    assert.equal(remindRes.status, 200);
    assert.equal(remindRes.json.remindedCount, 2);

    const flNotifs2 = await jsonReq('/api/notifications', { cookie: fl.cookie });
    const remNotif = flNotifs2.json.notifications.find(
      (n) => n.type === 'TASK_REMINDER' && n.title.includes(taskTitle)
    );
    assert.ok(remNotif && !remNotif.isRead);
    const readOne = await jsonReq(`/api/notifications/${remNotif.id}/read`, {
      method: 'PATCH',
      cookie: fl.cookie,
    });
    assert.equal(readOne.status, 200);

    await jsonReq(`/api/admin/tasks/${taskId}`, {
      method: 'PATCH',
      cookie: admin.cookie,
      body: { status: 'CLOSED' },
    });
    const closedForm = new FormData();
    closedForm.append('title', '逾期提交');
    closedForm.append('categoryId', altCat.id);
    closedForm.append('taskId', taskId);
    closedForm.append('handlerName', '经办');
    closedForm.append('files', new File([Buffer.from('LATE')], 'late.pdf', { type: 'application/pdf' }));
    const closedRes = await jsonReq('/api/submissions', {
      method: 'POST',
      cookie: fl.cookie,
      body: closedForm,
    });
    assert.equal(closedRes.status, 400);

    console.log('6. Testing Admin Move Category, Search by Filename & Batch Archive ZIP...');
    const adminSearchRes = await jsonReq(
      '/api/admin/submissions?q=' + encodeURIComponent('新版公开.pdf'),
      { cookie: admin.cookie }
    );
    assert.equal(adminSearchRes.status, 200);
    assert.ok(adminSearchRes.json.submissions.some((s) => s.id === testSubId));

    const moveRes = await jsonReq('/api/admin/submissions/move-category', {
      method: 'POST',
      cookie: admin.cookie,
      body: {
        submissionIds: [testSubId, taskSubId],
        targetCategoryId: rootCat.id,
      },
    });
    assert.equal(moveRes.status, 200);
    assert.equal(moveRes.json.movedCount, 2);

    const batchZipRes = await fetch(
      `${BASE_URL}/api/admin/submissions/download-zip?ids=${encodeURIComponent(
        `${testSubId},${taskSubId}`
      )}`,
      { headers: { Cookie: admin.cookie } }
    );
    assert.equal(batchZipRes.status, 200);
    const batchZip = await JSZip.loadAsync(await batchZipRes.arrayBuffer());
    const zipEntries = Object.keys(batchZip.files);
    assert.ok(zipEntries.some((p) => p.includes('二期回归隐私与锁定测试包/新版公开.pdf')));
    assert.ok(zipEntries.some((p) => p.includes('专项任务响应包/任务材料.pdf')));

    await jsonReq(`/api/submissions/${testSubId}/withdraw`, {
      method: 'POST',
      cookie: cs1.cookie,
    });
    assert.equal((await jsonReq(`/api/library/${testSubId}`, { cookie: fl.cookie })).status, 404);
    assert.equal((await fetch(`${BASE_URL}/api/files/${newPdf.id}/preview`, { headers: { Cookie: fl.cookie } })).status, 404);
    assert.equal((await fetch(`${BASE_URL}/api/submissions/${testSubId}/download-zip`, { headers: { Cookie: fl.cookie } })).status, 404);

    console.log('ALL_PHASE2_CHECKS_PASSED');
  } finally {
    for (const sid of createdSubmissionIds) {
      const files = await prisma.submissionFile.findMany({
        where: { submissionId: sid },
        select: { storagePath: true, previewPdfPath: true },
      });
      for (const f of files) {
        await fs
          .unlink(path.resolve(process.cwd(), 'uploads', f.storagePath))
          .catch(() => undefined);
        if (f.previewPdfPath) {
          await fs
            .unlink(path.resolve(process.cwd(), 'uploads', f.previewPdfPath))
            .catch(() => undefined);
        }
      }
      await prisma.submission.delete({ where: { id: sid } }).catch(() => undefined);
    }
    for (const tid of createdTaskIds) {
      await prisma.notification
        .deleteMany({ where: { linkUrl: { contains: tid } } })
        .catch(() => undefined);
      await prisma.collectionTask.delete({ where: { id: tid } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('PHASE2_VERIFICATION_FAILED:', err);
  process.exit(1);
});
