// Multi-lesson intermediate N: intermediate beats return
// item_complete="N" until the ended beat reports percent=100.
// Browser-exact contract: payload is minimal, percent (never
// view_time>0 alone) is the per-sub-lesson success signal.
process.env.HEARTBEAT_STEP_DELAY_MS = '0';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const edClient = require('../services/edClient');

let heartbeatCalls;
let originalFetch;

function fakeResponse(jsonBody) {
  return {
    ok: true,
    status: 200,
    headers: {
      getSetCookie: () => [],
      get: () => null
    },
    text: async () => JSON.stringify(jsonBody)
  };
}

const LESSON_DURATIONS = { 4098745: 299, 4098746: 300, 4370533: 300 };
let serverState;
function fakeHeartbeatResponse(payload) {
  const duration = Number(payload.duration) || LESSON_DURATIONS[payload.lessonid] || 0;
  if (duration === 0) {
    return {
      success: true, view_time: 0, percent: 100, full_time: 0,
      last_date_view: new Date().toISOString(), item_complete: 'Y',
      count_lesson: 1, complete_lesson: 1, skipped: true
    };
  }
  const st = serverState.get(payload.lessonid) || { view: 0, prevPos: 0 };
  const credited = Math.min(st.prevPos, st.view + 10);
  st.view = Math.max(st.view, credited);
  if (payload.position != null) st.prevPos = Number(payload.position);
  serverState.set(payload.lessonid, st);
  const percent = Math.floor((st.view / duration) * 100);
  const done = Boolean(payload.ended) && percent >= 100;
  return {
    success: true,
    view_time: st.view,
    percent,
    full_time: duration,
    last_date_view: new Date().toISOString(),
    item_complete: done ? 'Y' : 'N',
    count_lesson: 1,
    complete_lesson: done ? 1 : 0,
    skipped: false
  };
}

beforeEach(() => {
  heartbeatCalls = [];
  serverState = new Map();
  originalFetch = global.fetch;
  global.fetch = async (url, options = {}) => {
    const u = String(url);
    if (u.endsWith('/heartbeat')) {
      const payload = JSON.parse(options.body);
      heartbeatCalls.push(payload);
      return fakeResponse(fakeHeartbeatResponse(payload));
    }
    return fakeResponse({});
  };
});

afterEach(() => {
  global.fetch = originalFetch;
});

test('multi-lesson video (2): clip 1 completes at percent=100 despite intermediate item_complete=N', async () => {
  const result = await edClient.completeLesson(4098745, 624717, 2356937, 299, 'test-token', {
    lessonIndex: 1,
    countLesson: 2
  });

  assert.ok(heartbeatCalls.length >= 2, 'should succeed and return the final ended response');
  for (const call of heartbeatCalls) {
    assert.equal(call.view_time, undefined);
    assert.equal(call.percent, undefined);
    assert.equal(call.skipped, undefined);
  }
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.ended, 1);
  assert.equal(final.position, 299);
  assert.equal(result.percent, 100);
  assert.equal(result.item_complete, 'Y');
});

test('multi-lesson video (2): clip 2 completes at percent=100', async () => {
  const result = await edClient.completeLesson(4098746, 624717, 2356937, 300, 'test-token', {
    lessonIndex: 2,
    countLesson: 2
  });

  assert.ok(heartbeatCalls.length >= 2);
  assert.equal(heartbeatCalls[heartbeatCalls.length - 1].ended, 1);
  assert.equal(result.percent, 100);
  assert.equal(result.item_complete, 'Y');
});

test('single lesson (backward compat): completes at percent=100 / Y', async () => {
  const result = await edClient.completeLesson(4370533, 954301, 2356941, 300, 'test-token');

  assert.ok(heartbeatCalls.length >= 2);
  assert.equal(heartbeatCalls[heartbeatCalls.length - 1].ended, 1);
  assert.equal(result.percent, 100);
  assert.equal(result.item_complete, 'Y');
});

test('stalled credit: completeLesson throws when server percent stays <100', async () => {
  // Server that never credits (view_time stays 0): pacing must fail loudly
  // instead of reporting success, so the caller can retry prerequisites.
  const stalledFetch = global.fetch;
  global.fetch = async (url, options = {}) => {
    const u = String(url);
    if (u.endsWith('/heartbeat')) {
      heartbeatCalls.push(JSON.parse(options.body));
      return fakeResponse({
        success: true, view_time: 0, percent: 0, full_time: 300,
        item_complete: 'N', count_lesson: 1, complete_lesson: 0, skipped: true
      });
    }
    return fakeResponse({});
  };
  try {
    await assert.rejects(
      () => edClient.completeLesson(4370533, 954301, 2356941, 300, 'test-token'),
      /percent=0/
    );
  } finally {
    global.fetch = stalledFetch;
  }
});
