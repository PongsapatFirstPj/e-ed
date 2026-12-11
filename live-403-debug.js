/**
 * Live 403 Debugging Script (v2)
 *
 * Goal: prove 5 consecutive real submissions returning HTTP 200 / pass:true
 * across distinct itemids, with zero HTTP 403, using verified answers from
 * SQLite quiz_solutions (services/db.js) - never naive/template answers.
 *
 * Local auth fix (root cause of prior HTTP 401):
 *   server.js global middleware requires eed_site_session cookie OR Basic
 *   auth BEFORE routes/sync.js runs. The browser obtains the cookie from a
 *   Basic-auth request; script now does the same via GET /api/sync/config
 *   (side-effect free, sets cookie), then sends Cookie + X-EED-Token.
 *   Sending only Authorization: Bearer <upstream-token> can never pass the
 *   local middleware -> 401 in 0.0s before any pacing logic runs.
 *
 * Elimination of extra variable:
 *   No direct upstream GET /api/quiz/:itemId before submission. Server
 *   batch route opens the attempt browser-style (only-item -> getQuiz with
 *   shared app-no/app-time) and enforces dwell from that session start.
 *
 * Test credentials:
 * - Username: 6811675177615
 * - Password: googging
 */

require('dotenv').config({ override: true });
const db = require('./services/db');

const BASE = process.env.DIAG_BASE || 'http://localhost:3000';
const UPSTREAM_BASE = 'https://e-ed.e-tech.ac.th';
const TEST_USERNAME = '6811675177615';
const TEST_PASSWORD = 'googging';
const USER_AGENT = process.env.USER_AGENT || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const basic = 'Basic ' + Buffer.from(`${process.env.SITE_USERNAME}:${process.env.SITE_PASSWORD}`).toString('base64');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stamp = () => new Date().toISOString();
const log = (...a) => console.log(`[${stamp()}]`, ...a);

const REVIEW_PACE_START = Number(process.env.DIAG_REVIEW_PACE_SECONDS) || 5;
const REQUEST_INTERVAL = Number(process.env.DIAG_REQUEST_INTERVAL_SECONDS) || 1.2;
const TARGET_PASSES = 5;

let consecutive403 = 0;
let consecutivePasses = 0;
let reviewPaceSeconds = REVIEW_PACE_START;
const results = [];

function abortIf401(status, where) {
  if (status === 401) {
    log('ABORT: HTTP 401 at', where, '-- stopping per guardrail.');
    process.exit(2);
  }
}

async function jfetch(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, headers: res.headers };
}

// --- Local site auth: Basic -> eed_site_session cookie ---------------------
async function loginLocal() {
  log('Step L: Authenticating with local server (Basic -> cookie)...');
  const res = await fetch(`${BASE}/api/sync/config`, {
    headers: { Authorization: basic, 'User-Agent': USER_AGENT }
  });
  const text = await res.text();
  if (res.status !== 200) throw new Error(`Local auth failed: ${res.status} ${text}`);
  const setCookie = res.headers.getSetCookie?.() || [];
  const sessionCookie = setCookie.find((c) => c.startsWith('eed_site_session='));
  if (!sessionCookie) throw new Error('Local auth did not set eed_site_session cookie');
  const cookie = sessionCookie.split(';', 1)[0];
  log('  Local session cookie obtained (len', cookie.length, ')');
  return cookie;
}

// --- Upstream (direct, read-only except login) ------------------------------
async function login() {
  log('Step 0: Logging in to upstream portal...');
  const res = await jfetch(`${UPSTREAM_BASE}/api/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': USER_AGENT
    },
    body: JSON.stringify({ username: TEST_USERNAME, password: TEST_PASSWORD, app_type: 'web' })
  });
  abortIf401(res.status, 'upstream login');
  if (res.status !== 200) throw new Error('Login failed: ' + JSON.stringify(res.body));
  const result = res.body;
  if (!result || !result.username || !result.token) {
    throw new Error('Invalid login response: ' + JSON.stringify(result));
  }
  log('Logged in as:', result.username, '| token length:', result.token.length);
  return result;
}

async function getAllCourses(username, token) {
  log('Step 1: Fetching courses from upstream...');
  const res = await jfetch(
    `${UPSTREAM_BASE}/api/courses?${new URLSearchParams({ year: 2569, term: 2, id_code: username })}`,
    { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': USER_AGENT } }
  );
  abortIf401(res.status, 'courses');
  if (res.status !== 200) throw new Error('Failed to fetch courses: ' + JSON.stringify(res.body));
  let courses = res.body || [];
  if (!Array.isArray(courses)) {
    courses = courses.courses || courses.data || Object.values(courses).find(Array.isArray) || [];
  }
  const registered = courses.filter((c) => c?.recid && c.course_id && c.open_id);
  if (!registered.length) throw new Error('No registered course found');
  for (const c of registered) {
    log('  Enrolled course:', c.course_id, c.subject_th || c.name_th, '| recid:', c.recid, '| openid:', c.open_id);
  }
  return registered;
}

async function getCourseItems(course, token) {
  log('Step 2: Fetching course items from upstream...');
  const res = await jfetch(
    `${UPSTREAM_BASE}/api/course/${course.course_id}/v2Items?${new URLSearchParams({ recid: course.recid })}`,
    { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': USER_AGENT } }
  );
  abortIf401(res.status, 'items');
  if (res.status !== 200) throw new Error('Failed to fetch items: ' + JSON.stringify(res.body));
  const data = res.body || {};
  const units = Array.isArray(data) ? data : data.items || data.data || [];
  const flat = [];
  for (const unit of units) {
    for (const it of (unit.child || unit.children || [])) flat.push(it);
  }
  const quizzes = flat.filter((it) => String(it?.item_type || '').toUpperCase() === 'Q' && (it.itemid || it.item_id));
  log('Found', quizzes.length, 'quiz items');
  return quizzes;
}

// --- Submission via local server (exercises server pacing/session code) -----
function isCompleteItem(it) {
  const done = it.view_success === 'Y' || it.view_success === true;
  const full = Number(it.item_score) > 0 && Number(it.stu_score) >= Number(it.item_score);
  return done && full;
}

function extractPass(body) {
  const candidates = [body, body?.data, body?.result, Array.isArray(body?.data) ? body.data[0] : null]
    .filter((c) => c && typeof c === 'object');
  for (const c of candidates) {
    if (c.pass === true) return { pass: true, score: c.score ?? c.stu_score ?? null, full: c.full_score ?? c.item_score ?? null };
  }
  for (const c of candidates) {
    if (c.score != null && c.full_score != null && Number(c.score) === Number(c.full_score)) {
      return { pass: true, score: c.score, full: c.full_score };
    }
    if (c.score != null && c.item_score != null && Number(c.item_score) > 0 && Number(c.score) >= Number(c.item_score)) {
      return { pass: true, score: c.score, full: c.item_score };
    }
  }
  const first = candidates[0] || {};
  return { pass: false, score: first.score ?? first.stu_score ?? null, full: first.full_score ?? first.item_score ?? null };
}

async function submitQuiz(itemId, course, answers, paceSeconds, token, siteCookie) {
  const recid = String(course.recid);
  const openid = String(course.open_id || course.openid || '');
  const courseId = Number(course.course_id);
  const questionCount = answers.length;
  const totalDelayMs = Math.min(300000, Math.round(questionCount * paceSeconds * 1000 * (0.95 + Math.random() * 0.1)));
  const serverDwellMs = Math.min(300000, Math.max(totalDelayMs, questionCount * 5500, 85000));

  log('Preparing submission:');
  log('  recid:', typeof recid, recid, '| itemid:', typeof itemId, itemId,
      '| openid:', typeof openid, openid, '| courseid:', typeof courseId, courseId);
  log('  questions:', questionCount, '| client pace:', paceSeconds, 's/q | client delayMs:', totalDelayMs,
      '| expected server dwell:', serverDwellMs, 'ms');
  log('  ans[0]:', answers[0], '| types:',
      typeof answers[0].quizid, typeof answers[0].quiz_type, typeof answers[0].ans);

  const payload = {
    recid,
    itemid: itemId,
    openid,
    courseid: courseId,
    ans: answers.map(({ quizid, quiz_type, ans }) => ({
      quizid: String(quizid),
      quiz_type: String(quiz_type),
      ans: Array.isArray(ans) ? ans.join(',') : String(ans)
    })),
    is_learn: true,
    delayMs: totalDelayMs
  };

  log('Submitting to /api/sync/batch/' + itemId + ' (Cookie + X-EED-Token, interval ' + REQUEST_INTERVAL + 's)...');
  const t0 = Date.now();
  const res = await jfetch(`${BASE}/api/sync/batch/${itemId}`, {
    method: 'POST',
    headers: {
      'X-EED-Token': token,
      'X-Request-Interval-Seconds': String(REQUEST_INTERVAL),
      'Content-Type': 'application/json',
      Cookie: siteCookie,
      'User-Agent': USER_AGENT
    },
    body: JSON.stringify(payload)
  });
  const elapsedMs = Date.now() - t0;
  const elapsedSeconds = elapsedMs / 1000;

  log('Response: HTTP', res.status, '| elapsed:', elapsedSeconds.toFixed(1), 's');
  log('  body:', JSON.stringify(res.body).slice(0, 600));

  abortIf401(res.status, 'batch');
  return { status: res.status, body: res.body, elapsedMs, elapsedSeconds, payload, serverDwellMs };
}

function printTable() {
  log('\n=== RESULTS TABLE ===');
  log('itemid | questions | wait(s) | HTTP | pass | score');
  for (const r of results) {
    log(`${r.itemId} | ${r.questions} | ${r.waitSeconds.toFixed(1)} | ${r.http} | ${r.pass} | ${r.score}`);
  }
}

async function main() {
  log('========================================');
  log('Live 403 Debugging Script v2 Started');
  log('review pace start:', reviewPaceSeconds, 's/q | request interval:', REQUEST_INTERVAL, 's');
  log('========================================');

  const siteCookie = await loginLocal();
  const { username, token } = await login();
  const courses = await getAllCourses(username, token);

  // Candidates across ALL enrolled courses: distinct items with a verified
  // DB solution. Read TASKS.md (Rule 2): prefer Terminal 2 completed items
  // (905645, 905649, 905653, 905657, 901985) for live testing; exclude
  // Terminal 2 in-progress item 905661 to avoid collision.
  const T2_COMPLETED_PREF = [905645, 905649, 905653, 905657, 901985, 852281];
  const T2_CURRENT_EXCLUDE = new Set([905661]);
  const candidates = [];
  for (const course of courses) {
    let quizzes = [];
    try {
      quizzes = await getCourseItems(course, token);
    } catch (error) {
      log('  Skipping course', course.course_id, 'items fetch failed:', error.message);
      continue;
    }
    for (const it of quizzes) {
      const itemId = Number(it.itemid || it.item_id);
      if (!itemId || T2_CURRENT_EXCLUDE.has(itemId)) continue;
      const solution = db.loadQuizSolution(itemId);
      if (!solution) continue;
      candidates.push({
        it,
        itemId,
        course,
        complete: isCompleteItem(it),
        solutionCourseid: solution.courseid,
        prefIndex: T2_COMPLETED_PREF.indexOf(itemId)
      });
    }
  }
  candidates.sort((a, b) => {
    const pa = a.prefIndex === -1 ? 999 : a.prefIndex;
    const pb = b.prefIndex === -1 ? 999 : b.prefIndex;
    if (pa !== pb) return pa - pb;
    if (a.complete !== b.complete) return a.complete ? 1 : -1;
    return a.itemId - b.itemId;
  });

  log('Candidates with verified DB solutions:', candidates.length);
  for (const c of candidates) {
    log('  item', c.itemId, '| enrolledCourse:', c.course.course_id,
        '| solutionCourse:', c.solutionCourseid,
        (Number(c.course.course_id) !== Number(c.solutionCourseid) ? ' <-- COURSE MISMATCH' : ''),
        '| complete:', c.complete,
        '| score:', c.it.stu_score, '/', c.it.item_score, '| percent:', c.it.student_percent,
        '| DB questions:', db.loadQuizSolution(c.itemId).totalQuestions,
        '| T2 pref:', c.prefIndex === -1 ? '-' : c.prefIndex);
  }
  if (!candidates.length) throw new Error('No candidate items with verified DB solutions');

  if (process.env.DIAG_DISCOVER_ONLY === '1') {
    log('DIAG_DISCOVER_ONLY=1 -- listing candidates only, no submissions made.');
    process.exit(0);
  }

  const used = new Set();
  while (consecutivePasses < TARGET_PASSES) {
    const next = candidates.find((c) => !used.has(c.itemId));
    if (!next) {
      log('No unused candidate items remain.');
      break;
    }
    used.add(next.itemId);

    log('\n========================================');
    log('ATTEMPT item', next.itemId, '| consecutive passes:', consecutivePasses,
        '| consecutive 403s:', consecutive403, '| pace:', reviewPaceSeconds, 's/q');
    log('========================================');

    const solution = db.loadQuizSolution(next.itemId);
    const answers = solution.ansJson.map((a) => ({
      quizid: String(a.quizid),
      quiz_type: String(a.quiz_type),
      ans: Array.isArray(a.ans) ? a.ans.join(',') : String(a.ans)
    }));

    const result = await submitQuiz(next.itemId, next.course, answers, reviewPaceSeconds, token, siteCookie);
    const outcome = result.status === 200 ? extractPass(result.body) : { pass: false, score: null };

    results.push({
      itemId: next.itemId,
      questions: answers.length,
      waitSeconds: result.elapsedSeconds,
      http: result.status,
      pass: result.status === 200 ? outcome.pass : false,
      score: outcome.score != null ? `${outcome.score}/${outcome.full ?? '?'}` : '-'
    });

    if (result.status === 403) {
      consecutive403++;
      consecutivePasses = 0;
      const cooldownMs = Math.min(300000, [30000, 60000, 90000, 120000, 180000][Math.min(consecutive403 - 1, 4)]);
      // Escalate pace for the NEXT distinct item (one hypothesis variable).
      reviewPaceSeconds = [8, 12, 18, 25][Math.min(consecutive403 - 1, 3)];
      log(`HTTP 403 on item ${next.itemId} after ${result.elapsedSeconds.toFixed(1)}s dwell (serverDwellMs ${result.serverDwellMs}).`);
      log(`Reset consecutive passes to 0. Cooldown ${cooldownMs}ms, next pace ${reviewPaceSeconds}s/q. Session/headers/payload logged above.`);
      printTable();
      log('Waiting cooldown before next distinct item...');
      await sleep(cooldownMs);
      continue;
    }

    if (result.status === 200 && outcome.pass === true) {
      consecutivePasses++;
      consecutive403 = 0;
      log(`PASS ${consecutivePasses}/${TARGET_PASSES} on item ${next.itemId} (HTTP 200, pass:true, score ${outcome.score}/${outcome.full ?? '?'})`);
      printTable();
      continue;
    }

    if (result.status === 200) {
      consecutivePasses = 0;
      log(`HTTP 200 but NOT pass:true on item ${next.itemId} (score ${outcome.score}/${outcome.full ?? '?'}). Distinct-item flow continues; counter reset.`);
      printTable();
      continue;
    }

    // Other non-200 (non-401/403): log, reset, move to next distinct item.
    consecutivePasses = 0;
    log(`HTTP ${result.status} on item ${next.itemId}. Counter reset; moving to next distinct item.`);
    printTable();
  }

  log('\n========================================');
  if (consecutivePasses >= TARGET_PASSES) {
    log(`SUCCESS: ${TARGET_PASSES} consecutive passes (HTTP 200 / pass:true, zero 403 in final streak) across distinct items.`);
    log(`Safe settings demonstrated: Review pace ${reviewPaceSeconds}s/question, Request Interval ${REQUEST_INTERVAL}s`);
    log('Eliminating hypothesis: local-auth 401 (missing eed_site_session cookie) was masking all pacing tests;');
    log('with cookie auth fixed, server-enforced dwell max(client pace, 5.5s/q, 85s floor) from beginQuizSession avoids 403.');
  } else {
    log(`STOPPED: consecutive passes = ${consecutivePasses}/${TARGET_PASSES}. See results table.`);
  }
  log('========================================');
  printTable();
  process.exit(consecutivePasses >= TARGET_PASSES ? 0 : 1);
}

main().catch((error) => {
  log('\nERROR:', error.message);
  log('Stack:', error.stack);
  printTable();
  process.exit(1);
});
