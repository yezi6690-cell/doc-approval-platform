import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.resolve(process.cwd(), 'package.json'));
const { PrismaClient } = require('@prisma/client');
const XLSX = require('xlsx');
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
  return { status: res.status, json, text, headers: res.headers };
}

async function run() {
  const createdSubmissionIds = [];

  try {
    console.log('0. Checking login & seeded Phase 3 workbench state...');
    assert.equal((await fetch(`${BASE_URL}/senior`, { redirect: 'manual' })).status, 307);
    assert.equal((await fetch(`${BASE_URL}/api/senior/workbench`, { redirect: 'manual' })).status, 401);
    assert.equal((await fetch(`${BASE_URL}/api/submissions/fake/flow-sheet`, { redirect: 'manual' })).status, 401);
    assert.equal((await fetch(`${BASE_URL}/api/admin/submissions/export-excel`, { redirect: 'manual' })).status, 401);

    const admin = await login('admin', '123456');
    const cs = await login('cs_college', '123456');
    const fl = await login('fl_college', '123456');
    const em = await login('em_college', '123456');
    const deanZhang = await login('dean_zhang', '123456');
    const deanLi = await login('dean_li', '123456');

    assert.equal(deanZhang.data.homeRoute, '/senior');
    assert.equal(admin.data.homeRoute, '/admin/submissions');
    assert.equal(cs.data.homeRoute, '/college/submissions');

    // Verify seeded senior workbench items
    const zhangWb = await jsonReq('/api/senior/workbench', { cookie: deanZhang.cookie });
    assert.equal(zhangWb.status, 200);
    assert.ok(zhangWb.json.stats.pendingSignCount >= 1);
    assert.ok(zhangWb.json.stats.handledCount >= 1);

    const seniorsRes = await jsonReq('/api/admin/seniors', { cookie: admin.cookie });
    assert.equal(seniorsRes.status, 200);
    const zhangUser = seniorsRes.json.seniors.find((s) => s.username === 'dean_zhang');
    const liUser = seniorsRes.json.seniors.find((s) => s.username === 'dean_li');
    assert.ok(zhangUser && liUser);

    const catsRes = await jsonReq('/api/categories', { cookie: admin.cookie });
    const catId = catsRes.json.flat[0].id;

    // -------------------------------------------------------------------
    console.log('1. Testing College Upload -> Admin Reject -> Partial Replace -> Explicit Resubmit...');
    const uploadForm1 = new FormData();
    uploadForm1.append('title', '三期全流程呈阅验证材料包');
    uploadForm1.append('categoryId', catId);
    uploadForm1.append('handlerName', '林经办');
    uploadForm1.append('files', new File([Buffer.from('DOCX_MAIN')], '申报主稿.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    uploadForm1.append('files', new File([Buffer.from('PDF_BAD_V1')], '附件表_有误旧版.pdf', { type: 'application/pdf' }));

    const sub1Res = await jsonReq('/api/submissions', {
      method: 'POST',
      cookie: cs.cookie,
      body: uploadForm1,
    });
    assert.equal(sub1Res.status, 201);
    const sub1Id = sub1Res.json.submission.id;
    createdSubmissionIds.push(sub1Id);
    const oldPdf = sub1Res.json.submission.files.find((f) => f.originalName === '附件表_有误旧版.pdf');

    // Subscribe SSE live progress channel as college
    const sseAbort = new AbortController();
    const sseStream = await fetch(`${BASE_URL}/api/submissions/${sub1Id}/events/stream`, {
      headers: { Cookie: cs.cookie },
      signal: sseAbort.signal,
    });
    assert.equal(sseStream.status, 200);
    const sseReader = sseStream.body.getReader();
    const initChunk = await sseReader.read();
    assert.ok(new TextDecoder().decode(initChunk.value).includes('CONNECTED'));

    // Admin rejects with sensitive comment
    const rejectSecret = '敏感驳回原因：请替换附件表有误页';
    const rejRes = await jsonReq(`/api/admin/submissions/${sub1Id}/review`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { action: 'REJECT', comment: rejectSecret },
    });
    assert.equal(rejRes.status, 200);
    assert.equal(rejRes.json.submission.status, 'REJECTED');
    assert.equal(rejRes.json.submission.isLocked, false);

    // Check SSE pushed UPDATED
    const sseUpdateChunk = await sseReader.read();
    assert.ok(new TextDecoder().decode(sseUpdateChunk.value).includes('"type":"UPDATED"'));

    // College replaces faulty PDF -> stays REJECTED while editing
    const repForm = new FormData();
    repForm.append('mode', 'REPLACE');
    repForm.append('logicalFileKey', oldPdf.logicalFileKey);
    repForm.append('handlerName', '林经办');
    repForm.append('file', new File([Buffer.from('PDF_GOOD_V2')], '附件表_修正定稿.pdf', { type: 'application/pdf' }));
    const repRes = await jsonReq(`/api/submissions/${sub1Id}/files`, {
      method: 'POST',
      cookie: cs.cookie,
      body: repForm,
    });
    assert.equal(repRes.status, 201);
    assert.equal(repRes.json.updatedSubmission.status, 'REJECTED');

    // College explicitly clicks "修改完毕，重新提交审批"
    const resubmitRes = await jsonReq(`/api/submissions/${sub1Id}/resubmit`, {
      method: 'POST',
      cookie: cs.cookie,
      body: { comment: '已替换附件表为盖章高清版' },
    });
    assert.equal(resubmitRes.status, 200);
    assert.equal(resubmitRes.json.submission.status, 'PENDING_ADMIN');

    const adminNotifs = await jsonReq('/api/notifications', { cookie: admin.cookie });
    assert.ok(
      adminNotifs.json.notifications.some(
        (n) => n.type === 'RESUBMIT' && n.linkUrl?.includes(sub1Id)
      )
    );

    // -------------------------------------------------------------------
    console.log('2. Testing Admin PUSH_VIEW -> Senior Auto-Read + Remark -> Auto-Complete...');
    const adminViewSummary = '行政初审把关：格式规范，请两位院长阅览';
    const pushViewRes = await jsonReq(`/api/admin/submissions/${sub1Id}/review`, {
      method: 'POST',
      cookie: admin.cookie,
      body: {
        action: 'PUSH_VIEW',
        seniorUserIds: [zhangUser.id, liUser.id],
        comment: adminViewSummary,
      },
    });
    assert.equal(pushViewRes.status, 200);
    assert.equal(pushViewRes.json.submission.status, 'SENT_FOR_VIEW');
    assert.equal(pushViewRes.json.submission.isLocked, true);

    // Dean Zhang opens -> auto-marks read (idempotent)
    const read1 = await jsonReq(`/api/senior/submissions/${sub1Id}/read`, {
      method: 'POST',
      cookie: deanZhang.cookie,
    });
    assert.equal(read1.status, 200);
    assert.equal(read1.json.newlyMarkedRead, true);
    assert.equal(read1.json.submissionStatus, 'SENT_FOR_VIEW');

    const read1Repeat = await jsonReq(`/api/senior/submissions/${sub1Id}/read`, {
      method: 'POST',
      cookie: deanZhang.cookie,
    });
    assert.equal(read1Repeat.status, 200);
    assert.equal(read1Repeat.json.newlyMarkedRead, false);

    // Dean Zhang writes optional remark
    const seniorRemark = '拟同意，请按计划稳步推进三期验收。';
    const cmtRes = await jsonReq(`/api/senior/submissions/${sub1Id}/comment`, {
      method: 'POST',
      cookie: deanZhang.cookie,
      body: { comment: seniorRemark },
    });
    assert.equal(cmtRes.status, 200);

    // Dean Li opens -> ALL VIEW leaders read -> auto COMPLETED
    const read2 = await jsonReq(`/api/senior/submissions/${sub1Id}/read`, {
      method: 'POST',
      cookie: deanLi.cookie,
    });
    assert.equal(read2.status, 200);
    assert.equal(read2.json.newlyMarkedRead, true);
    assert.equal(read2.json.submissionStatus, 'COMPLETED');
    sseAbort.abort();

    // -------------------------------------------------------------------
    console.log('3. Testing SIGN + COUNTERSIGN -> Return -> Re-push -> Complete + SINGLE + Unlock...');
    const uploadForm2 = new FormData();
    uploadForm2.append('title', '三期会签与退回测试包');
    uploadForm2.append('categoryId', catId);
    uploadForm2.append('handlerName', '陈经办');
    uploadForm2.append('files', new File([Buffer.from('SIGN_DOC')], '重点项目申报书.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));

    const sub2Res = await jsonReq('/api/submissions', {
      method: 'POST',
      cookie: em.cookie,
      body: uploadForm2,
    });
    assert.equal(sub2Res.status, 201);
    const sub2Id = sub2Res.json.submission.id;
    createdSubmissionIds.push(sub2Id);

    // Round 1: PUSH_SIGN COUNTERSIGN
    const pushSign1 = await jsonReq(`/api/admin/submissions/${sub2Id}/review`, {
      method: 'POST',
      cookie: admin.cookie,
      body: {
        action: 'PUSH_SIGN',
        seniorUserIds: [zhangUser.id, liUser.id],
        signType: 'COUNTERSIGN',
        comment: '重要资金事项请两位院长会签',
      },
    });
    assert.equal(pushSign1.status, 200);
    assert.equal(pushSign1.json.submission.status, 'SENT_FOR_SIGN');

    // Dean Zhang approves -> still SENT_FOR_SIGN
    const zhangSign1 = await jsonReq(`/api/senior/submissions/${sub2Id}/sign`, {
      method: 'POST',
      cookie: deanZhang.cookie,
      body: { decision: 'APPROVED', comment: '同意立项' },
    });
    assert.equal(zhangSign1.status, 200);
    assert.equal(zhangSign1.json.submissionStatus, 'SENT_FOR_SIGN');

    // Dean Li returns -> RETURNED_BY_SENIOR (remains locked!)
    const liReturnReason = '领导退回原因：经费预算明细不够具体';
    const liSign1 = await jsonReq(`/api/senior/submissions/${sub2Id}/sign`, {
      method: 'POST',
      cookie: deanLi.cookie,
      body: { decision: 'REJECTED', comment: liReturnReason },
    });
    assert.equal(liSign1.status, 200);
    assert.equal(liSign1.json.submissionStatus, 'RETURNED_BY_SENIOR');

    const sub2Check = await jsonReq(`/api/submissions/${sub2Id}`, { cookie: admin.cookie });
    assert.equal(sub2Check.json.submission.isLocked, true);

    // Round 2: Admin re-pushes COUNTERSIGN
    const pushSign2 = await jsonReq(`/api/admin/submissions/${sub2Id}/review`, {
      method: 'POST',
      cookie: admin.cookie,
      body: {
        action: 'PUSH_SIGN',
        seniorUserIds: [zhangUser.id, liUser.id],
        signType: 'COUNTERSIGN',
        comment: '已补充预算说明附件，请再次会签',
      },
    });
    assert.equal(pushSign2.status, 200);
    assert.equal(pushSign2.json.submission.status, 'SENT_FOR_SIGN');

    // Both deans approve Round 2 -> COMPLETED
    const zhangSign2 = await jsonReq(`/api/senior/submissions/${sub2Id}/sign`, {
      method: 'POST',
      cookie: deanZhang.cookie,
      body: { decision: 'APPROVED', comment: '同意' },
    });
    assert.equal(zhangSign2.json.submissionStatus, 'SENT_FOR_SIGN');

    const liSign2 = await jsonReq(`/api/senior/submissions/${sub2Id}/sign`, {
      method: 'POST',
      cookie: deanLi.cookie,
      body: { decision: 'APPROVED', comment: '核对无误，同意' },
    });
    assert.equal(liSign2.json.submissionStatus, 'COMPLETED');

    // Also test SINGLE sign mode (1 approval completes & skips other)
    const pushSingle = await jsonReq(`/api/admin/submissions/${sub2Id}/review`, {
      method: 'POST',
      cookie: admin.cookie,
      body: {
        action: 'PUSH_SIGN',
        seniorUserIds: [zhangUser.id, liUser.id],
        signType: 'SINGLE',
        comment: '单签测试',
      },
    });
    assert.equal(pushSingle.status, 200);
    const zhangSingle = await jsonReq(`/api/senior/submissions/${sub2Id}/sign`, {
      method: 'POST',
      cookie: deanZhang.cookie,
      body: { decision: 'APPROVED', comment: '单签同意' },
    });
    assert.equal(zhangSingle.json.submissionStatus, 'COMPLETED');
    const sub2AfterSingle = await jsonReq(`/api/submissions/${sub2Id}`, { cookie: admin.cookie });
    const liSkipped = sub2AfterSingle.json.submission.leaderAssignments.find(
      (a) => a.seniorUser.id === liUser.id
    );
    assert.equal(liSkipped.decision, 'SKIPPED');

    // Test UNLOCK_TO_COLLEGE on locked submission
    const unlockRes = await jsonReq(`/api/admin/submissions/${sub2Id}/review`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { action: 'UNLOCK_TO_COLLEGE', comment: '学院申请勘误解锁' },
    });
    assert.equal(unlockRes.status, 200);
    assert.equal(unlockRes.json.submission.isLocked, false);
    assert.equal(unlockRes.json.submission.status, 'REJECTED');

    // -------------------------------------------------------------------
    console.log('4. Testing Full Read Transparency (Cross-College) & Write Ownership...');
    // Other college (fl_college) CAN export CS submission flow-sheet PDF (200)
    const flFlowSheet = await fetch(`${BASE_URL}/api/submissions/${sub1Id}/flow-sheet`, {
      headers: { Cookie: fl.cookie },
    });
    assert.equal(flFlowSheet.status, 200);
    const flFlowBuf = Buffer.from(await flFlowSheet.arrayBuffer());
    assert.ok(flFlowBuf.subarray(0, 5).toString('utf8') === '%PDF-');

    // Other college CAN subscribe live SSE event stream (200)
    const flSseAbort = new AbortController();
    const flEvents = await fetch(`${BASE_URL}/api/submissions/${sub1Id}/events/stream`, {
      headers: { Cookie: fl.cookie },
      signal: flSseAbort.signal,
    });
    assert.equal(flEvents.status, 200);
    flSseAbort.abort();

    // Other college /api/library/[id] exposes status COMPLETED and full transparency logs/history/assignments
    const flLibDetail = await jsonReq(`/api/library/${sub1Id}`, { cookie: fl.cookie });
    assert.equal(flLibDetail.status, 200);
    assert.equal(flLibDetail.json.item.status, 'COMPLETED');
    assert.equal(flLibDetail.json.item.canViewInternalDetails, true);
    assert.ok(Array.isArray(flLibDetail.json.item.historyFiles) && flLibDetail.json.item.historyFiles.length >= 1);
    assert.ok(Array.isArray(flLibDetail.json.item.approvalLogs) && flLibDetail.json.item.approvalLogs.length >= 1);
    assert.ok(Array.isArray(flLibDetail.json.item.leaderAssignments) && flLibDetail.json.item.leaderAssignments.length >= 1);
    assert.ok(flLibDetail.text.includes(rejectSecret));
    assert.ok(flLibDetail.text.includes(seniorRemark));
    assert.ok(flLibDetail.text.includes(adminViewSummary));

    // Other college can preview and download historical version files (200)
    assert.equal((await fetch(`${BASE_URL}/api/files/${oldPdf.id}/preview`, { headers: { Cookie: fl.cookie } })).status, 200);
    assert.equal((await fetch(`${BASE_URL}/api/files/${oldPdf.id}/download`, { headers: { Cookie: fl.cookie } })).status, 200);

    // Other college MUST still be blocked from modifying or withdrawing (403)
    assert.equal((await jsonReq(`/api/submissions/${sub1Id}`, { method: 'PATCH', cookie: fl.cookie, body: { title: '非法修改' } })).status, 403);
    assert.equal((await jsonReq(`/api/submissions/${sub1Id}/withdraw`, { method: 'POST', cookie: fl.cookie })).status, 403);

    // -------------------------------------------------------------------
    console.log('5. Testing PDF Flow-Sheet & Excel Summary Ledger Exports...');
    for (const actor of [cs, fl, admin, deanZhang]) {
      const pdfRes = await fetch(`${BASE_URL}/api/submissions/${sub1Id}/flow-sheet`, {
        headers: { Cookie: actor.cookie },
      });
      assert.equal(pdfRes.status, 200);
      assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
      const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
      assert.ok(pdfBuf.byteLength > 2000, 'Generated Chinese PDF should be non-trivial size');
      assert.ok(pdfBuf.subarray(0, 5).toString('utf8') === '%PDF-', 'PDF header mismatch');
    }

    // Non-admin blocked from Excel ledger export
    assert.equal((await fetch(`${BASE_URL}/api/admin/submissions/export-excel`, { headers: { Cookie: cs.cookie } })).status, 403);
    assert.equal((await fetch(`${BASE_URL}/api/admin/submissions/export-excel`, { headers: { Cookie: deanZhang.cookie } })).status, 403);

    // Admin exports Excel ledger and XLSX parses it cleanly
    const excelRes = await fetch(
      `${BASE_URL}/api/admin/submissions/export-excel?q=${encodeURIComponent('三期全流程呈阅验证材料包')}`,
      { headers: { Cookie: admin.cookie } }
    );
    assert.equal(excelRes.status, 200);
    assert.ok(excelRes.headers.get('content-type')?.includes('spreadsheetml.sheet'));
    const excelBuf = Buffer.from(await excelRes.arrayBuffer());
    const wb = XLSX.read(excelBuf, { type: 'buffer' });
    assert.ok(wb.SheetNames.includes('审批与呈阅汇总台账'));
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['审批与呈阅汇总台账'], { header: 1 });
    assert.ok(rows.length >= 2);
    assert.equal(rows[0][0], '单据编号');
    assert.ok(rows[0].includes('院领导阅批明细汇总'));
    assert.ok(rows.slice(1).some((r) => String(r).includes('三期全流程呈阅验证材料包')));

    console.log('ALL_PHASE3_CHECKS_PASSED');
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
      await prisma.notification
        .deleteMany({ where: { linkUrl: { contains: sid } } })
        .catch(() => undefined);
      await prisma.submission.delete({ where: { id: sid } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('PHASE3_VERIFICATION_FAILED:', err);
  process.exit(1);
});
