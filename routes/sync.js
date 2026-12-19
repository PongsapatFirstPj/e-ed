const crypto = require('node:crypto');
const express = require('express');
const edClient = require('../services/edClient');
const db = require('../services/db');

const router = express.Router();

// === Job Queue for Course Sync ===
// In-memory job manager for tracking running course sync jobs
const jobManager = {
  jobs: new Map(), // jobId -> job data
  activeJobs: new Map(), // token -> jobId (track latest active job per session)
  
  // Create a new job
  createJob(token, courses, videoTargetPercent) {
    const jobId = crypto.randomUUID();
    const job = {
      jobId,
      token,
      status: 'running',
      summary: {
        active: 0,
        completed: 0,
        skipped: 0,
        errors: 0
      },
      perCourse: {},
      logs: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      videoTargetPercent
    };
    
    this.jobs.set(jobId, job);
    this.activeJobs.set(token, jobId);
    return job;
  },
  
  // Get job by ID
  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  },
  
  // Update job status
  updateJobStatus(jobId, status) {
    const job = this.jobs.get(jobId);
    if (job) {
      job.status = status;
      job.updatedAt = new Date();
    }
  },
  
  // Add log entry to job
  addLog(jobId, level, message, courseId = null, lessonTitle = null) {
    const job = this.jobs.get(jobId);
    if (job) {
      job.logs.push({
        timestamp: new Date(),
        level,
        message,
        courseId,
        lessonTitle
      });
      // Keep only last 100 log entries
      if (job.logs.length > 100) {
        job.logs = job.logs.slice(-100);
      }
    }
  },
  
  // Stop job
  stopJob(jobId) {
    this.updateJobStatus(jobId, 'stopped');
  },
  
  // Clean up completed jobs older than 24 hours
  cleanup() {
    const now = Date.now();
    const cleanupThreshold = 24 * 60 * 60 * 1000;
    
    for (const [jobId, job] of this.jobs.entries()) {
      if (job.status === 'completed' || job.status === 'stopped' || job.status === 'failed') {
        if (now - job.createdAt.getTime() > cleanupThreshold) {
          this.jobs.delete(jobId);
        }
      }
    }
  }
};

// Periodic cleanup every 5 minutes
setInterval(() => jobManager.cleanup(), 5 * 60 * 1000);

// Track opened upstream quiz sessions (only-item -> getQuiz, with the
// attempt's app-no/app-time pair) per token+item+recid so the batch flow
// can enforce the review pace between session start and answer submission
// without restarting the session on every hill-climbing probe.
const quizSessions = new Map();
const QUIZ_SESSION_TTL_MS = 10 * 60 * 1000;

const sleep = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs));

// Track last request time per token for rate limiting
const lastRequestAt = new Map();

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

// Dwell overrides exist so tests can run without real waits; production
// defaults (85s floor, 5.5s/question) are unchanged when unset.
function reviewFloorMs() {
  const value = Number(process.env.QUIZ_DWELL_FLOOR_MS);
  return Number.isFinite(value) && value >= 0 ? value : REVIEW_FLOOR_MS;
}

function reviewPerQuestionMs() {
  const value = Number(process.env.QUIZ_DWELL_PER_QUESTION_MS);
  return Number.isFinite(value) && value >= 0 ? value : REVIEW_PER_QUESTION_MS;
}

// Required dwell: max(client pace, 5.5s/question, 85s floor), capped at 5 min.
function requiredDwellMs(payload, delayOverride) {
  const count = Array.isArray(payload?.ans) ? payload.ans.length : 0;
  const raw = Number(delayOverride ?? payload?.delayMs);
  const fromClient = Number.isInteger(raw) && raw > 0 ? raw : 0;
  return Math.min(900000, Math.max(fromClient, count * reviewPerQuestionMs(), reviewFloorMs()));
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

// In-memory background jobs for quiz submission: the dwell wait (~85s) must
// not hold the HTTP request open (proxy timeouts / frozen button). POST
// /sync/record and /sync/batch return 202 + jobId immediately; the client
// polls GET /sync/job/:jobId for { status, remainingSeconds, result, error }.
const quizJobs = new Map();
const QUIZ_JOB_TTL_MS = 30 * 60 * 1000;
const QUIZ_JOB_MAX = 200;

function pruneQuizJobs() {
  const now = Date.now();
  for (const [jobId, job] of quizJobs) {
    if (job.status !== 'running' && now - job.updatedAt > QUIZ_JOB_TTL_MS) quizJobs.delete(jobId);
  }
  while (quizJobs.size > QUIZ_JOB_MAX) {
    const oldest = quizJobs.keys().next().value;
    if (oldest === undefined) break;
    quizJobs.delete(oldest);
  }
}

function startQuizJob(itemId, waitMs, run) {
  pruneQuizJobs();
  const jobId = crypto.randomUUID();
  const now = Date.now();
  const job = {
    jobId,
    itemId: String(itemId),
    status: 'running',
    startedAt: now,
    endsAt: now + Math.max(0, waitMs),
    updatedAt: now,
    result: null,
    error: null,
    httpStatus: null
  };
  quizJobs.set(jobId, job);
  (async () => {
    try {
      job.result = await run();
      job.status = 'done';
    } catch (error) {
      job.status = 'error';
      job.error = error.message || 'ส่งคำตอบไม่สำเร็จ';
      job.httpStatus = error.status || 502;
    } finally {
      job.updatedAt = Date.now();
    }
  })();
  return job;
}

function quizJobView(job) {
  return {
    jobId: job.jobId,
    status: job.status,
    remainingSeconds: job.status === 'running'
      ? Math.max(0, Math.ceil((job.endsAt - Date.now()) / 1000))
      : 0,
    result: job.result,
    error: job.error,
    httpStatus: job.httpStatus
  };
}

function tokenFromRequest(req) {
  return req.headers['x-eed-token']
    || req.body?.token
    || req.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
}

function parseVideoTargetPercent(req) {
  let videoTargetPercent = 100; // Default to 100%
  if (req.body?.videoTargetPercent !== undefined) {
    const parsed = Number(req.body.videoTargetPercent);
    if (parsed === 60 || parsed === 100) {
      videoTargetPercent = parsed;
    }
  }
  return videoTargetPercent;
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

  const targetPercent = parseVideoTargetPercent(req);

  try {
    const data = await edClient.sendHeartbeat({
      ...req.body,
      targetPercent
    }, token);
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
  const { lessonid, recid, duration, lessonIndex, countLesson, viewTime } = req.body || {};
  const videoDuration = Number(duration ?? 0);
  if (!token || !/^\d+$/.test(String(itemId || '')) || !/^\d+$/.test(String(lessonid || '')) || !/^\d+$/.test(String(recid || '')) || !Number.isFinite(videoDuration) || videoDuration < 0) {
    return res.status(400).json({ error: 'ข้อมูลบทเรียนหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }

  // Validate optional lessonIndex/countLesson if provided
  let parsedLessonIndex;
  let parsedCountLesson;
  if (lessonIndex != null) {
    parsedLessonIndex = Number(lessonIndex);
    if (!Number.isInteger(parsedLessonIndex) || parsedLessonIndex < 1) {
      return res.status(400).json({ error: 'ข้อมูลบทเรียนหรือการเข้าสู่ระบบไม่ถูกต้อง' });
    }
  }
  if (countLesson != null) {
    parsedCountLesson = Number(countLesson);
    if (!Number.isInteger(parsedCountLesson) || parsedCountLesson < 1) {
      return res.status(400).json({ error: 'ข้อมูลบทเรียนหรือการเข้าสู่ระบบไม่ถูกต้อง' });
    }
  }

  const targetPercent = parseVideoTargetPercent(req);

  try {
    const data = await edClient.completeLesson(lessonid, itemId, recid, videoDuration, token, {
      lessonIndex: parsedLessonIndex,
      countLesson: parsedCountLesson,
      initialViewTime: viewTime != null && Number.isFinite(Number(viewTime)) && Number(viewTime) >= 0 ? Number(viewTime) : undefined,
      targetPercent
    });
    return res.status(200).json(data);
  } catch (error) {
    console.error(`[/api/sync/lesson/${itemId}] HTTP ${error.status || 502}: ${error.message}`);
    return res.status(error.status || 502).json({ error: error.message });
  }
});

// Single browser-exact heartbeat beat. The portal frontend drives the
// 1x pacing loop (one short request per beat, button shows live %), so
// no request ever holds open for a whole clip. Payload mirrors the
// upstream lesson page: {lessonid,itemid,recid[,position][,ended,duration]}.
router.post('/sync/lesson/:itemId/step', async (req, res) => {
  const token = tokenFromRequest(req);
  const itemId = req.params.itemId;
  const { lessonid, recid, position, duration, ended } = req.body || {};
  if (!token || !/^\d+$/.test(String(itemId || '')) || !/^\d+$/.test(String(lessonid || '')) || !/^\d+$/.test(String(recid || ''))) {
    return res.status(400).json({ error: 'ข้อมูลบทเรียนหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }
  let parsedPosition;
  if (position != null) {
    parsedPosition = Number(position);
    if (!Number.isFinite(parsedPosition) || parsedPosition < 0) {
      return res.status(400).json({ error: 'ข้อมูลตำแหน่งบทเรียนไม่ถูกต้อง' });
    }
  }
  let parsedDuration;
  if (duration != null) {
    parsedDuration = Number(duration);
    if (!Number.isFinite(parsedDuration) || parsedDuration < 0) {
      return res.status(400).json({ error: 'ข้อมูลความยาวบทเรียนไม่ถูกต้อง' });
    }
  }

  const targetPercent = parseVideoTargetPercent(req);

  try {
    const data = await edClient.sendLessonHeartbeat({
      lessonid,
      itemid: itemId,
      recid,
      position: parsedPosition,
      duration: parsedDuration,
      ended: ended ? 1 : 0,
      targetPercent
    }, token);
    return res.status(200).json(data);
  } catch (error) {
    console.error(`[/api/sync/lesson/${itemId}/step] HTTP ${error.status || 502}: ${error.message}`);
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

router.get('/sync/job/:jobId', async (req, res) => {
  const token = tokenFromRequest(req);
  if (!token) {
    return res.status(400).json({ error: 'ข้อมูลรายการหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }
  const job = quizJobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({ error: 'ไม่พบงานส่งคำตอบ หรือหมดอายุแล้ว' });
  }
  return res.status(200).json(quizJobView(job));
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
  if (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 900000) {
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
    // Async job: open the attempt browser-style (only-item -> quiz fetch),
    // dwell for the required review pace, then submit under the same app
    // headers — in the background, so this request returns 202 immediately
    // instead of holding the connection open for the whole dwell.
    const waitMs = requiredDwellMs(cachedPayload, delayMs);
    const job = startQuizJob(itemId, waitMs, async () => {
      const startedAt = Date.now();
      const session = await edClient.beginQuizSession(itemId, token, { courseid: quizSession.courseid });
      quizSessions.set(quizSessionKey(token, itemId, quizSession.recid), { startedAt, session });
      const remainingMs = waitMs - (Date.now() - startedAt);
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
      return { found: true, complete, data };
    });
    return res.status(202).json({
      jobId: job.jobId,
      status: 'running',
      waitSeconds: Math.ceil(waitMs / 1000)
    });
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
    // Estimate the dwell the background job will wait (fresh session: full
    // dwell; reused session: only what is left) for the 202 response.
    const existing = payload?.recid != null
      ? quizSessions.get(quizSessionKey(token, itemId, String(payload.recid)))
      : null;
    const waitMs = existing && Date.now() - existing.startedAt < QUIZ_SESSION_TTL_MS
      ? Math.max(0, requiredDwellMs(payload) - (Date.now() - existing.startedAt))
      : requiredDwellMs(payload);
    // Async job (same contract as /sync/record): upstream rejects with 403
    // "ใจเย็น ค่อย ๆ ทบทวนข้อสอบก่อน" when the review pace between session
    // open and sendAnswer is too short, so the wait still happens — in the
    // background. Hill-climbing probes reuse the active session and its
    // app-no/app-time headers, so only the remaining pace (if any) is waited.
    const job = startQuizJob(itemId, waitMs, async () => {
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
      // In the SQLite model, we don't cache full records in sync_records. The quiz_solutions table
      // already contains the verified answers.
      return data;
    });
    return res.status(202).json({
      jobId: job.jobId,
      status: 'running',
      waitSeconds: Math.ceil(waitMs / 1000)
    });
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

// === Job Queue Endpoints ===

// POST /api/sync/jobs/start - Start a new course sync job
router.post('/sync/jobs/start', async (req, res) => {
  const { courses, videoTargetPercent } = req.body || {};
  
  // Validate videoTargetPercent
  if (!Number.isFinite(videoTargetPercent) || ![60, 100].includes(videoTargetPercent)) {
    return res.status(400).json({ error: 'videoTargetPercent must be 60 or 100' });
  }
  
  // Get token from authorization header
  const auth = req.get('authorization');
  if (!auth || !auth.startsWith('Basic ')) {
    return res.status(401).json({ error: 'Authorization required' });
  }
  
  const token = auth.replace('Basic ', '');
  
  // Create new job
  const job = jobManager.createJob(token, courses || [], videoTargetPercent);
  
  // Update summary
  job.summary.active = (courses || []).length;
  
  // Return immediately with 202
  res.status(202).json({
    jobId: job.jobId,
    status: 'running',
    videoTargetPercent: job.videoTargetPercent
  });
});

// GET /api/sync/jobs/:jobId - Get job status
router.get('/sync/jobs/:jobId', async (req, res) => {
  const { jobId } = req.params;
  const job = jobManager.getJob(jobId);
  
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }
  
  res.status(200).json({
    jobId: job.jobId,
    status: job.status,
    summary: job.summary,
    perCourse: job.perCourse,
    logs: job.logs,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    videoTargetPercent: job.videoTargetPercent
  });
});

// POST /api/sync/jobs/:jobId/stop - Stop a running job
router.post('/sync/jobs/:jobId/stop', async (req, res) => {
  const { jobId } = req.params;
  const job = jobManager.getJob(jobId);
  
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }
  
  if (job.status !== 'running') {
    return res.status(400).json({ error: 'Job is not running' });
  }
  
  // Stop the job
  jobManager.stopJob(jobId);
  
  res.status(200).json({
    jobId: job.jobId,
    status: 'stopped'
  });
});

module.exports = router;
