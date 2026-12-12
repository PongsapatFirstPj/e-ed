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

// Browser-exact heartbeat contract: payload minimal, server computes
// view_time/percent from REAL elapsed seconds between beats, capped by
// the PREVIOUS beat's reported position (verified live on 624717/624733:
// direct jumps and rapid strides earn zero credit; 1x lockstep earns
// second-for-second). Tests compress time (delay=0) so each beat is
// credited as if one 10s step elapsed.
const LESSON_DURATIONS = { 4098745: 299, 4098746: 300, 4370533: 300, 4370465: 0, 4099999: 382 };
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
  // Attempt 1 is the direct full-duration prime; pacing steps after it
  // carry ended=1 only at the final position (which may repeat once
  // while the server confirms percent=100).
  assert.equal(heartbeatCalls[0].position, 300, 'first beat is the direct full-duration attempt');
  for (const call of heartbeatCalls.slice(1, -1)) {
    if (call.ended === 1) assert.equal(call.position, 300, 'ended only at full duration');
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

test('long video 382s: drives view_time all the way to 382 (100%), never stops at 100s (26%)', async () => {
  const result = await edClient.completeLesson(4099999, 624637, 2356937, 382, 'test-token');

  const positions = heartbeatCalls.map((c) => c.position);
  assert.ok(positions.length > 10, `must not stop after ~10 steps at 100s (got ${positions.length} beats)`);
  assert.equal(Math.max(...positions), 382, 'must drive position all the way to real duration 382');
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.position, 382);
  assert.equal(final.ended, 1);
  assert.equal(result.view_time, 382);
  assert.equal(result.percent, 100);
  assert.equal(result.count_lesson, 1);
  assert.equal(result.complete_lesson, 1);
});

test('buildHeartbeatSteps: every non-final step is random 20-30s, final step clamps to exact remainder', () => {
  for (let run = 0; run < 50; run++) {
    const steps = edClient.buildHeartbeatSteps(1000);
    const positions = steps.map((s) => s.position);
    assert.equal(positions[positions.length - 1], 1000);
    assert.equal(steps[steps.length - 1].ended, 1);
    for (let i = 1; i < positions.length; i++) {
      const delta = positions[i] - positions[i - 1];
      assert.ok(Number.isInteger(delta), `delta must be integer (got ${delta})`);
      if (i < positions.length - 1) {
        assert.ok(delta >= 20 && delta <= 30, `non-final delta ${delta} must be in [20,30]`);
        assert.equal(steps[i].ended, 0);
      } else {
        assert.ok(delta >= 1 && delta <= 30, `final clamped delta ${delta} must be in [1,30]`);
      }
    }
  }
});

test('buildHeartbeatSteps: exact remainder clamping (12s remain, raw roll 30 -> step 12 to duration)', () => {
  const originalRandom = Math.random;
  Math.random = () => 0.99; // rawStep = floor(0.99*11)+20 = 30
  try {
    const nearEnd = edClient.buildHeartbeatSteps(100, { initialViewTime: 88 });
    assert.deepEqual(nearEnd.map((s) => s.position), [88, 100]);
    assert.equal(nearEnd[nearEnd.length - 1].ended, 1);

    const fromStart = edClient.buildHeartbeatSteps(100);
    assert.deepEqual(fromStart.map((s) => s.position), [0, 30, 60, 90, 100]);
    assert.equal(fromStart[fromStart.length - 1].ended, 1);
  } finally {
    Math.random = originalRandom;
  }
});

test('completeLesson: pacing beats advance random 20-30s, clamp final beat exactly to duration, reach percent 100', async () => {
  const result = await edClient.completeLesson(4370533, 954301, 2356941, 300, 'test-token', { delayMs: 0 });
  const pacingPositions = heartbeatCalls.slice(1).map((c) => c.position);
  const unique = [...new Set(pacingPositions)]; // final beat may repeat at duration while server confirms
  assert.ok(unique.length >= 2);
  assert.equal(unique[unique.length - 1], 300, 'must land exactly on duration, never overshoot');
  let prev = 0;
  for (let i = 0; i < unique.length; i++) {
    const delta = unique[i] - prev;
    if (i < unique.length - 1) {
      assert.ok(delta >= 20 && delta <= 30, `pacing delta ${delta} must be in [20,30]`);
    } else {
      assert.ok(delta >= 1 && delta <= 30, `final clamped delta ${delta} must be in [1,30]`);
    }
    prev = unique[i];
  }
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.position, 300);
  assert.equal(final.ended, 1);
  assert.equal(final.duration, 300);
  assert.equal(result.percent, 100);
  assert.equal(result.view_time, 300);
});

// Capture sleep delays without real waiting: forwards callback to real timer at 0ms.
function stubTimers(delays) {
  const original = global.setTimeout;
  global.setTimeout = (cb, ms, ...args) => { delays.push(ms); return original(cb, 0, ...args); };
  return () => { global.setTimeout = original; };
}

test('completeLesson: real-time wait matches actualStep (final 12s remainder waits 12000ms, not raw 30s)', async () => {
  const delays = [];
  const restoreTimers = stubTimers(delays);
  const originalRandom = Math.random;
  const originalEnv = process.env.HEARTBEAT_STEP_DELAY_MS;
  Math.random = () => 0.99; // rawStep 30
  delete process.env.HEARTBEAT_STEP_DELAY_MS; // production mode: no test speed override
  try {
    const result = await edClient.completeLesson(4370533, 954301, 2356941, 100, 'test-token', { initialViewTime: 88 });
    assert.equal(result.percent, 100);
    assert.equal(delays[0], 12000, `first pacing wait must be clamped remainder 12s*1000 (got ${delays[0]})`);
    const pacing = heartbeatCalls.slice(1);
    assert.equal(pacing[0].position, 100, 'first pacing beat lands exactly on duration (88+12)');
    assert.equal(pacing[0].ended, 1);
  } finally {
    restoreTimers();
    Math.random = originalRandom;
    if (originalEnv === undefined) delete process.env.HEARTBEAT_STEP_DELAY_MS;
    else process.env.HEARTBEAT_STEP_DELAY_MS = originalEnv;
  }
});

test('completeLesson: HEARTBEAT_STEP_DELAY_MS env override is respected (tests stay fast)', async () => {
  const delays = [];
  const restoreTimers = stubTimers(delays);
  const originalRandom = Math.random;
  const originalEnv = process.env.HEARTBEAT_STEP_DELAY_MS;
  Math.random = () => 0.99;
  process.env.HEARTBEAT_STEP_DELAY_MS = '0';
  try {
    const result = await edClient.completeLesson(4370533, 954301, 2356941, 100, 'test-token', { initialViewTime: 88 });
    assert.equal(result.percent, 100);
    // waitMs=0 skips sleepMs entirely, so no timer is ever armed with a real delay.
    assert.ok(delays.every((d) => d === 0),
      `env delay override 0 must govern every wait (got ${delays.slice(0, 3).join(',')})`);
  } finally {
    restoreTimers();
    Math.random = originalRandom;
    if (originalEnv === undefined) delete process.env.HEARTBEAT_STEP_DELAY_MS;
    else process.env.HEARTBEAT_STEP_DELAY_MS = originalEnv;
  }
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
