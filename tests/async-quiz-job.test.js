// Fix 2: POST /api/sync/record/:itemId (and /sync/batch/:itemId) must return
// HTTP 202 + { jobId, status:"running", waitSeconds } immediately and run the
// dwell + sendAnswer in the background; GET /api/sync/job/:jobId reports
// { status, remainingSeconds, result, error } until done.
process.env.QUIZ_DWELL_FLOOR_MS = '0';
process.env.QUIZ_DWELL_PER_QUESTION_MS = '0';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const edClient = require('../services/edClient');
const db = require('../services/db');

// --- stubs (routes look these up on the module objects at call time) ---
let sendAnswerCalls = 0;
let sendAnswerDelayMs = 1500;
const ANSWER = { score: 10, full_score: 10, pass: true };

edClient.beginQuizSession = async () => ({ appNo: 'test-app-no', appTime: 123 });
edClient.sendQuizAnswer = async () => {
  sendAnswerCalls += 1;
  if (sendAnswerDelayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, sendAnswerDelayMs));
  }
  return ANSWER;
};
edClient.setLearnProgress = async () => ({});

const realLoadQuizSolution = db.loadQuizSolution;
db.loadQuizSolution = (itemId) => {
  if (String(itemId) === '111111') return null; // uncached item
  return {
    itemid: Number(itemId),
    courseid: 6572,
    ansJson: [{ quizid: '1', quiz_type: 'M', ans: '2' }],
    totalQuestions: 1,
    isVerified: true
  };
};

const syncRouter = require('../routes/sync');

let server;
let baseUrl;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', syncRouter);
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  db.loadQuizSolution = realLoadQuizSolution;
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

const AUTH = { 'Content-Type': 'application/json', 'x-eed-token': 'test-token' };

async function pollJob(jobId, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    const res = await fetch(`${baseUrl}/api/sync/job/${jobId}`, { headers: AUTH });
    last = await res.json();
    if (res.status === 404) return { status: 404, body: last };
    if (last.status === 'done' || last.status === 'error') return { status: res.status, body: last };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { status: 'timeout', body: last };
}

test('POST /sync/record returns 202 immediately; job finishes in background with pass result', { timeout: 20000 }, async () => {
  const callsBefore = sendAnswerCalls;
  const started = Date.now();
  const res = await fetch(`${baseUrl}/api/sync/record/954261`, {
    method: 'POST',
    headers: AUTH,
    body: JSON.stringify({ recid: '2356941', openid: '657269211667', courseid: 6572, delayMs: 0 })
  });
  const elapsed = Date.now() - started;
  const body = await res.json();

  assert.equal(res.status, 202, `expected 202, got ${res.status}: ${JSON.stringify(body)}`);
  assert.equal(typeof body.jobId, 'string');
  assert.ok(body.jobId.length > 0);
  assert.equal(body.status, 'running');
  assert.equal(typeof body.waitSeconds, 'number');
  assert.ok(elapsed < sendAnswerDelayMs, `POST must not block on submit (took ${elapsed}ms)`);

  const done = await pollJob(body.jobId);
  assert.equal(done.body.status, 'done');
  assert.equal(done.body.remainingSeconds, 0);
  assert.equal(done.body.result.found, true);
  assert.equal(done.body.result.complete, true);
  assert.equal(done.body.result.data.score, 10);
  assert.equal(done.body.result.data.pass, true);
  assert.equal(sendAnswerCalls, callsBefore + 1);
});

test('POST /sync/batch returns 202 + job; polled result is the sendAnswer response', { timeout: 20000 }, async () => {
  sendAnswerDelayMs = 500;
  const res = await fetch(`${baseUrl}/api/sync/batch/954261`, {
    method: 'POST',
    headers: AUTH,
    body: JSON.stringify({
      recid: '2356941', openid: '657269211667', courseid: 6572, delayMs: 0,
      ans: [{ quizid: '1', quiz_type: 'M', ans: '2' }], is_learn: true
    })
  });
  const body = await res.json();
  assert.equal(res.status, 202, `expected 202, got ${res.status}: ${JSON.stringify(body)}`);
  assert.equal(body.status, 'running');

  const done = await pollJob(body.jobId);
  assert.equal(done.body.status, 'done');
  assert.equal(done.body.result.score, 10);
  sendAnswerDelayMs = 0;
});

test('record for uncached item keeps fast path: 200 {found:false}', { timeout: 20000 }, async () => {
  const res = await fetch(`${baseUrl}/api/sync/record/111111`, {
    method: 'POST',
    headers: AUTH,
    body: JSON.stringify({ recid: '2356941', openid: '657269211667', courseid: 6572, delayMs: 0 })
  });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.found, false);
});

test('GET /sync/job/:jobId for unknown id returns 404', { timeout: 20000 }, async () => {
  const res = await fetch(`${baseUrl}/api/sync/job/does-not-exist`, { headers: AUTH });
  assert.equal(res.status, 404);
});

test('background failure surfaces as job status=error with message and httpStatus', { timeout: 20000 }, async () => {
  const realSend = edClient.sendQuizAnswer;
  edClient.sendQuizAnswer = async () => {
    const err = new Error('ต้องดูบทก่อนหน้าให้ครบ 60% ก่อน');
    err.status = 403;
    throw err;
  };
  try {
    const res = await fetch(`${baseUrl}/api/sync/record/954265`, {
      method: 'POST',
      headers: AUTH,
      body: JSON.stringify({ recid: '2356941', openid: '657269211667', courseid: 6572, delayMs: 0 })
    });
    assert.equal(res.status, 202);
    const { jobId } = await res.json();
    const done = await pollJob(jobId);
    assert.equal(done.body.status, 'error');
    assert.match(done.body.error, /60%/);
    assert.equal(done.body.httpStatus, 403);
  } finally {
    edClient.sendQuizAnswer = realSend;
  }
});
