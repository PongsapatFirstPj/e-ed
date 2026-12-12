// Fix 1: incremental VDO heartbeats in edClient.completeLesson.
// Stubs global fetch: captures every upstream /heartbeat POST and fakes the
// Sanctum handshake so no network is touched.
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

// Browser-exact heartbeat contract: payload minimal, server computes view_time/percent
const LESSON_DURATIONS = { 4098745: 299, 4098746: 300, 4370533: 300, 4370465: 0 };
function fakeHeartbeatResponse(payload) {
  const duration = Number(payload.duration) || LESSON_DURATIONS[payload.lessonid] || 0;
  const position = Number(payload.position) || 0;
  const ended = Boolean(payload.ended);

  const view_time = position;
  const percent = duration > 0 ? Math.floor((view_time / duration) * 100) : 100;
  const item_complete = ended && percent >= 100 ? 'Y' : 'N';

  return {
    success: true,
    view_time,
    percent,
    full_time: duration,
    last_date_view: new Date().toISOString(),
    item_complete,
    count_lesson: 1,
    complete_lesson: ended && percent >= 100 ? 1 : 0,
    skipped: false
  };
}

beforeEach(() => {
  heartbeatCalls = [];
  originalFetch = global.fetch;
  global.fetch = async (url, options = {}) => {
    const u = String(url);
    if (u.endsWith('/heartbeat')) {
      const payload = JSON.parse(options.body);
      heartbeatCalls.push(payload);
      return fakeResponse(fakeHeartbeatResponse(payload));
    }
    // Sanctum csrf-cookie handshake (and anything else): empty 200.
    return fakeResponse({});
  };
});

afterEach(() => {
  global.fetch = originalFetch;
});

test('video 300s: progressive heartbeats 0/25/50/75/90/100, skipped=false, final Y', async () => {
  const result = await edClient.completeLesson(4370533, 954301, 2356941, 300, 'test-token');

  assert.ok(heartbeatCalls.length >= 2, 'video should have multiple steps');
  // Browser-exact payload: minimal fields, server computes percent
  for (const call of heartbeatCalls) {
    assert.equal(call.itemid, '954301');
    assert.equal(call.lessonid, 4370533);
    assert.equal(call.recid, 2356941);
    // No explicit view_time/percent/skipped/full_time/item_complete in payload
    assert.equal(call.view_time, undefined, 'payload should not include view_time');
    assert.equal(call.percent, undefined, 'payload should not include percent');
    assert.equal(call.skipped, undefined, 'payload should not include skipped');
    assert.equal(call.full_time, undefined, 'payload should not include full_time');
    assert.equal(call.item_complete, undefined, 'payload should not include item_complete');
  }
  // Intermediate steps: ended=0 or undefined, no duration (except final)
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.notEqual(call.ended, 1, 'intermediate steps should not have ended=1');
  }
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.ended, 1);
  assert.equal(final.position, 300);
  assert.equal(final.duration, 300);

  // completeLesson returns the upstream response of the final step.
  assert.equal(result.percent, 100);
  assert.equal(result.item_complete, 'Y');
  assert.equal(result.view_time, 300);
});

test('doc 0s: single bare heartbeat (percent=100) — browser-exact contract', async () => {
  const result = await edClient.completeLesson(4370465, 954193, 2356941, 0, 'test-token');

  assert.equal(heartbeatCalls.length, 1, 'docs are single bare beat');
  // Browser-exact: docs send ONLY {lessonid,itemid,recid}, no position/ended/duration
  assert.equal(heartbeatCalls[0].lessonid, 4370465);
  assert.equal(heartbeatCalls[0].itemid, '954193');
  assert.equal(heartbeatCalls[0].recid, 2356941);
  assert.equal(heartbeatCalls[0].position, undefined);
  assert.equal(heartbeatCalls[0].ended, undefined);
  assert.equal(heartbeatCalls[0].duration, undefined);
  assert.equal(result.percent, 100);
});

test('multi-clip clip 1 (299s): completes fully to 100%/Y so the 60% gate passes for clip 2', async () => {
  const result = await edClient.completeLesson(4098745, 624717, 2356937, 299, 'test-token');

  assert.ok(heartbeatCalls.length >= 2);
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.position, 299);
  assert.equal(final.lessonid, 4098745);
  assert.equal(final.ended, 1);
  assert.equal(final.duration, 299);
  assert.equal(result.percent, 100);
  assert.equal(result.view_time, 299);
});

test('buildHeartbeatSteps: monotonic unique positions, always ends at full duration', () => {
  for (const duration of [1, 2, 7, 10, 61, 406]) {
    const steps = edClient.buildHeartbeatSteps(duration);
    assert.ok(steps.length >= 2, `duration ${duration}: at least start+final`);
    const positions = steps.map((s) => s.position);
    assert.equal(positions[0], 0);
    assert.equal(positions[positions.length - 1], duration);
    for (let i = 1; i < positions.length; i++) {
      assert.ok(positions[i] > positions[i - 1], `duration ${duration}: strictly increasing at ${i}`);
    }
    const last = steps[steps.length - 1];
    assert.equal(last.position, duration);
    assert.equal(last.ended, 1);
  }
});
