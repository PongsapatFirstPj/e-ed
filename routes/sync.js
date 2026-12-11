const express = require('express');
const edClient = require('../services/edClient');
const db = require('../services/db');

const router = express.Router();
const lastRequestAt = new Map();
// Tracks opened upstream quiz sessions (only-item -> getQuiz, with the
// attempt's app-no/app-time pair) per token+item+recid so the batch flow
// can enforce the review pace between session start and answer submission
// without restarting the session on every hill-climbing probe.
const quizSessions = new Map();
const QUIZ_SESSION_TTL_MS = 10 * 60 * 1000;

const sleep = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs));

function requestInterval(req, res) {
  const raw = req.get('X-Request-Interval-Seconds');
  const seconds = raw == null ? 0 : Number(raw);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 60) {
    res.status(400).json({ error: 'ช่วงเวลาคำขอไม่ถูกต้อง' });
    return null;
  }
  return seconds;
}

async function waitForRequestInterval(token, seconds) {
  const now = Date.now();
  const waitMs = Math.max(0, (lastRequestAt.get(token) || 0) + seconds * 1000 - now);
  if (waitMs) await sleep(waitMs);
}

async function sendQuizAnswerWithInterval(itemId, payload, token, seconds, session) {
  await waitForRequestInterval(token, seconds);
  try {
    return await edClient.sendQuizAnswer(itemId, payload, token, session);
  } finally {
    lastRequestAt.set(token, Date.now());
  }
}

function quizSessionKey(token, itemId, recid) {
  return `${token}:${itemId}:${recid}`;
}

// Minimum dwell between quiz-session open (only-item -> getQuiz) and
// sendAnswer, per the verified browser flow; shorter gaps are rejected
// upstream with the 403 pacing message.
const REVIEW_FLOOR_MS = 85000;
const REVIEW_PER_QUESTION_MS = 5500;

// Required dwell: max(client pace, 5.5s/question, 85s floor), capped at 5 min.
function requiredDwellMs(payload, delayOverride) {
  const count = Array.isArray(payload?.ans) ? payload.ans.length : 0;
  const raw = Number(delayOverride ?? payload?.delayMs);
  const fromClient = Number.isInteger(raw) && raw > 0 ? raw : 0;
  return Math.min(300000, Math.max(fromClient, count * REVIEW_PER_QUESTION_MS, REVIEW_FLOOR_MS));
}

// Returns the opened session entry for this token+item+recid, opening a
// fresh upstream attempt (only-item -> getQuiz) when none is active.
async function ensureQuizSession(itemId, token, payload) {
  const recid = payload?.recid;
  if (recid == null || String(recid).trim() === '') return null;
  const key = quizSessionKey(token, itemId, String(recid));
  const existing = quizSessions.get(key);
  if (existing && Date.now() - existing.startedAt < QUIZ_SESSION_TTL_MS) return { ...existing, fresh: false };
  const startedAt = Date.now();
  const session = await edClient.beginQuizSession(itemId, token, { courseid: payload.courseid });
  const entry = { startedAt, session };
  quizSessions.set(key, entry);
  return { ...entry, fresh: true };
}

// Exact browser payload types for /sendAnswer.
function normalizeAnswerPayload(payload, itemId) {
  const out = { ...(payload || {}) };
  if (out.recid != null && out.recid !== '') out.recid = Number(out.recid);
  out.itemid = Number(itemId);
  if (out.openid != null) out.openid = String(out.openid);
  if (out.courseid != null && out.courseid !== '') out.courseid = Number(out.courseid);
  if (out.is_learn == null) out.is_learn = true;
  return out;
}

// Post-submit completion tracking, browser-style. Only ever called after
// sendAnswer returned HTTP 200; failures are logged and swallowed because
// sendAnswer's own response already carries its set_learn_progress result.
async function reportLearnProgress(itemId, payload, startedAt, token) {
  try {
    await edClient.setLearnProgress(itemId, payload?.recid, (Date.now() - startedAt) / 1000, token);
  } catch (error) {
    console.warn(`[setLearnProgress item ${itemId}] HTTP ${error.status || 502}: ${error.message}`);
  }
}

function tokenFromRequest(req) {
  return req.headers['x-eed-token']
    || req.body?.token
    || req.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
}

router.get('/sync/config', async (_req, res) => {
  return res.status(200).json({
    aiEnabled: edClient.ENABLE_AI_SOLVER === true,
    enableFallback: edClient.ENABLE_FALLBACK === true,
    quizProbeDelayMs: edClient.QUIZ_PROBE_DELAY_MS
  });
});

router.get('/sync/solution-cache/:itemId', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  if (!token || !/^\d+$/.test(String(itemId || ''))) {
    return res.status(400).json({ error: 'ข้อมูลรายการหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }
  try {
    const solution = db.loadQuizSolution(itemId);
    if (solution) {
      return res.status(200).json({ found: true, ansJson: solution.ansJson, itemid: solution.itemid, courseid: solution.courseid });
    }
    return res.status(200).json({ found: false });
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.get('/sync/quiz/:itemId', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  if (!token || !/^\d+$/.test(String(itemId || ''))) {
    return res.status(400).json({ error: 'ข้อมูลรายการหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }

  try {
    // In the SQLite model, we don't cache templates. Fetch from upstream.
    const data = await edClient.getQuiz(itemId, token, req.query);
    return res.status(200).json(data);
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.get('/item/:itemId/lessons', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  const { recid } = req.query;
  if (!token || !/^\d+$/.test(String(itemId || '')) || !/^\d+$/.test(String(recid || ''))) {
    return res.status(400).json({ error: 'ข้อมูลรายการหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }

  try {
    const lessons = await edClient.getItemLessons(itemId, recid, token);
    return res.status(200).json(lessons);
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.post('/heartbeat', async (req, res) => {
  const token = tokenFromRequest(req);
  if (!token) {
    return res.status(400).json({ error: 'การเข้าสู่ระบบไม่ถูกต้อง' });
  }

  try {
    const data = await edClient.sendHeartbeat(req.body || {}, token);
    return res.status(200).json(data);
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.get('/sync/inspect/:itemId', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  if (!token || !/^\d+$/.test(String(itemId || ''))) {
    return res.status(400).json({ error: 'ข้อมูลรายการหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }

  try {
    const quizData = await edClient.getQuiz(itemId, token, req.query);
    return res.status(200).json({ endpointUrl: edClient.getQuizAnswerEndpoint(itemId), quizData });
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.post('/sync/lesson/:itemId', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  const { lessonid, recid, duration } = req.body || {};
  const videoDuration = Number(duration ?? 0);
  if (!token || !/^\d+$/.test(String(itemId || '')) || !/^\d+$/.test(String(lessonid || '')) || !/^\d+$/.test(String(recid || '')) || !Number.isFinite(videoDuration) || videoDuration < 0) {
    return res.status(400).json({ error: 'ข้อมูลบทเรียนหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }

  try {
    const data = await edClient.completeLesson(lessonid, itemId, recid, videoDuration, token);
    return res.status(200).json(data);
  } catch (error) {
    console.error(`[/api/sync/lesson/${itemId}] HTTP ${error.status || 502}: ${error.message}`);
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.post('/sync/solve/:itemId', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  if (!token || !/^\d+$/.test(String(itemId || ''))) {
    return res.status(400).json({ error: 'ข้อมูลรายการหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }

  try {
    const { recid, openid, courseid } = req.body || {};
    // In the SQLite model, we don't cache templates. Fetch from upstream.
    const quizData = await edClient.getQuiz(itemId, token, { recid, openid, courseid });
    const result = await edClient.getQuizWithAnswers(itemId, token, { recid, openid, courseid }, quizData);
    return res.status(200).json(result);
  } catch (error) {
    console.error(`[/api/sync/solve/${itemId}] HTTP ${error.status || 502}: ${error.message}`);
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.post('/sync/save-solution/:itemId', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  const { recid, courseid, ans } = req.body || {};
  if (!token || !/^\d+$/.test(String(itemId || '')) || !recid || String(recid).trim() === '' || !courseid) {
    return res.status(400).json({ error: 'ข้อมูลรายการหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }
  if (!Array.isArray(ans) || !ans.length) {
    return res.status(400).json({ error: 'คำตอบไม่ถูกต้อง' });
  }
  try {
    db.saveQuizSolution(itemId, courseid, ans);
    return res.status(200).json({ ok: true, itemid: Number(itemId), courseid: Number(courseid) });
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.post('/sync/fallback-log/:itemId', (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  const events = req.body?.events;
  if (!token || !/^\d+$/.test(String(itemId || '')) || !Array.isArray(events)) {
    return res.status(400).json({ error: 'ข้อมูลบันทึกการลองคำตอบไม่ถูกต้อง' });
  }

  const safeEvents = events.slice(0, 100).map((event) => ({
    quizid: String(event?.quizid || '').slice(0, 100),
    status: String(event?.status || '').slice(0, 120),
    ai_answer: String(event?.ai_answer || '').slice(0, 100),
    corrected_answer: event?.corrected_answer == null ? undefined : String(event.corrected_answer).slice(0, 100),
    tested_answer: event?.tested_answer == null ? undefined : String(event.tested_answer).slice(0, 100),
    score_before: Number.isFinite(Number(event?.score_before)) ? Number(event.score_before) : undefined,
    score_after: Number.isFinite(Number(event?.score_after)) ? Number(event.score_after) : undefined,
    score: Number.isFinite(Number(event?.score)) ? Number(event.score) : undefined
  }));
  console.log(`[Quiz fallback item ${itemId}] ${JSON.stringify(safeEvents)}`);
  return res.status(204).end();
});

router.post('/sync/record/:itemId', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  const { recid, openid, courseid } = req.body || {};
  if (!token || !/^\d+$/.test(String(itemId || '')) || recid == null || String(recid).trim() === '' || openid == null || String(openid).trim() === '') {
    return res.status(400).json({ error: 'ข้อมูลรายการหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }
  const interval = requestInterval(req, res);
  if (interval == null) return;
  // shortcut: review waits cap at five minutes; raise with the frontend cap for longer quizzes.
  const delayMs = Number(req.body?.delayMs ?? 30000);
  if (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 300000) {
    return res.status(400).json({ error: 'ช่วงเวลาทบทวนไม่ถูกต้อง' });
  }
  try {
    const activeOpenid = String(openid);
    const coursePrefix = activeOpenid.slice(0, 4);
    const activeCourseid = courseid == null || courseid === ''
      ? (/^\d{4}$/.test(coursePrefix) ? Number(coursePrefix) : coursePrefix)
      : courseid;
    const quizSession = { recid: String(recid), openid: activeOpenid, courseid: activeCourseid };
    // Load the cached payload from quiz_solutions table.
    const solution = db.loadQuizSolution(itemId);
    if (!solution) return res.status(200).json({ found: false });
    const cachedPayload = {
      recid: String(recid),
      itemid: solution.itemid,
      openid: activeOpenid,
      courseid: activeCourseid,
      ans: solution.ansJson,
      is_learn: true
    };
    // Open the attempt browser-style (only-item -> quiz fetch), dwell for
    // the required review pace, then submit under the same app headers.
    const startedAt = Date.now();
    const session = await edClient.beginQuizSession(itemId, token, { courseid: quizSession.courseid });
    quizSessions.set(quizSessionKey(token, itemId, quizSession.recid), { startedAt, session });
    const remainingMs = requiredDwellMs(cachedPayload, delayMs) - (Date.now() - startedAt);
    if (remainingMs > 0) await sleep(remainingMs);
    const sendPayload = normalizeAnswerPayload(cachedPayload, itemId);
    const data = await sendQuizAnswerWithInterval(itemId, sendPayload, token, interval, session);
    // HTTP 200 reached: completion tracking (never before submit).
    await reportLearnProgress(itemId, sendPayload, startedAt, token);
    const candidates = [data, data?.data, data?.result, Array.isArray(data?.data) ? data.data[0] : null];
    const complete = candidates.some((entry) => entry && typeof entry === 'object' && (
      entry.pass === true || (entry.score != null && entry.full_score != null && Number(entry.score) === Number(entry.full_score))
    ));
    // In the SQLite model, we don't cache full records in sync_records. The quiz_solutions table
    // already contains the verified answers.
    return res.status(200).json({ found: true, complete, data });
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.post('/sync/batch/:itemId', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  if (!token || !/^\d+$/.test(String(itemId || ''))) {
    return res.status(400).json({ error: 'ข้อมูลรายการหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }

  const interval = requestInterval(req, res);
  if (interval == null) return;
  try {
    const payload = req.body || {};
    // Uncached submissions reach here without an opened upstream attempt:
    // open one browser-style (only-item -> quiz fetch) and enforce the
    // review pace between session open and sendAnswer, otherwise upstream
    // rejects with 403 "ใจเย็น ค่อย ๆ ทบทวนข้อสอบก่อน". Hill-climbing
    // probes reuse the active session and its app-no/app-time headers, so
    // only the remaining pace (if any) is waited out.
    const entry = await ensureQuizSession(itemId, token, payload);
    if (entry) {
      const remainingMs = requiredDwellMs(payload) - (Date.now() - entry.startedAt);
      if (remainingMs > 0) await sleep(remainingMs);
    }
    // delayMs is a local pacing hint, not part of the upstream contract;
    // send the exact browser payload types.
    const { delayMs: _delayMs, ...rawPayload } = payload;
    const sendPayload = normalizeAnswerPayload(rawPayload, itemId);
    const data = await sendQuizAnswerWithInterval(itemId, sendPayload, token, interval, entry?.session);
    // HTTP 200 reached on a freshly opened attempt: report completion
    // progress once per attempt (never before submit, never on probes).
    if (entry?.fresh) await reportLearnProgress(itemId, sendPayload, entry.startedAt, token);
    const candidates = [data, data?.data, data?.result, Array.isArray(data?.data) ? data.data[0] : null];
    // In the SQLite model, we don't cache full records in sync_records. The quiz_solutions table
    // already contains the verified answers.
    return res.status(200).json(data);
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.post('/sync/kv/lookup', async (req, res) => {
  const { prompt, candidates } = req.body || {};
  if (!prompt || !Array.isArray(candidates)) {
    return res.status(400).json({ error: 'ข้อมูลคำถามหรือตัวเลือกไม่ถูกต้อง' });
  }
  try {
    const id = edClient.kvFindCachedId(prompt, candidates);
    return res.status(200).json({ id });
  } catch (error) {
    return res.status(502).json({ error: error.message });
  }
});

router.post('/sync/kv/save', async (req, res) => {
  const { prompt, option } = req.body || {};
  if (!prompt || !option) {
    return res.status(400).json({ error: 'ข้อมูลคำถามหรือตัวเลือกไม่ถูกต้อง' });
  }
  try {
    edClient.kvSaveCachedPair(prompt, option);
    return res.status(204).end();
  } catch (error) {
    return res.status(502).json({ error: error.message });
  }
});

module.exports = router;
