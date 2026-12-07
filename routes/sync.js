const express = require('express');
const edClient = require('../services/edClient');
const kvStore = require('../services/kvStore');

const router = express.Router();
const lastRequestAt = new Map();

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

async function sendQuizAnswerWithInterval(itemId, payload, token, seconds) {
  await waitForRequestInterval(token, seconds);
  try {
    return await edClient.sendQuizAnswer(itemId, payload, token);
  } finally {
    lastRequestAt.set(token, Date.now());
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

router.get('/sync/quiz/:itemId', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  if (!token || !/^\d+$/.test(String(itemId || ''))) {
    return res.status(400).json({ error: 'ข้อมูลรายการหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }

  try {
    let data = kvStore.loadQuizTemplate(itemId);
    if (!data) {
      data = await edClient.getQuiz(itemId, token, req.query);
      kvStore.saveQuizTemplate(itemId, data);
    }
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
    const quizData = kvStore.loadQuizTemplate(itemId);
    const result = await edClient.getQuizWithAnswers(itemId, token, { recid, openid, courseid }, quizData);
    return res.status(200).json(result);
  } catch (error) {
    console.error(`[/api/sync/solve/${itemId}] HTTP ${error.status || 502}: ${error.message}`);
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
    const cachedPayload = kvStore.loadRecord(itemId, quizSession);
    if (cachedPayload) Object.assign(cachedPayload, { itemid: String(itemId), ...quizSession });
    await edClient.getQuiz(itemId, token, quizSession);
    await sleep(delayMs);
    if (!cachedPayload) return res.status(200).json({ found: false });
    const data = await sendQuizAnswerWithInterval(itemId, cachedPayload, token, interval);
    const candidates = [data, data?.data, data?.result, Array.isArray(data?.data) ? data.data[0] : null];
    const complete = candidates.some((entry) => entry && typeof entry === 'object' && (
      entry.pass === true || (entry.score != null && entry.full_score != null && Number(entry.score) === Number(entry.full_score))
    ));
    if (complete) kvStore.saveRecord(itemId, cachedPayload);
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
    const data = await sendQuizAnswerWithInterval(itemId, payload, token, interval);
    const candidates = [data, data?.data, data?.result, Array.isArray(data?.data) ? data.data[0] : null];
    if (candidates.some((entry) => entry && typeof entry === 'object' && (
      entry.pass === true || (entry.score != null && entry.full_score != null && Number(entry.score) === Number(entry.full_score))
    ))) kvStore.saveRecord(itemId, payload);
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
