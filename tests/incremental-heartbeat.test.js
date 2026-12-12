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

beforeEach(() => {
  heartbeatCalls = [];
  originalFetch = global.fetch;
  global.fetch = async (url, options = {}) => {
    const u = String(url);
    if (u.endsWith('/heartbeat')) {
      const payload = JSON.parse(options.body);
      heartbeatCalls.push(payload);
      return fakeResponse({
        success: true,
        view_time: payload.view_time,
        percent: payload.percent,
        full_time: payload.full_time,
        item_complete: payload.item_complete,
        count_lesson: 1,
        complete_lesson: payload.complete_lesson,
        skipped: payload.skipped
      });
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

  assert.equal(heartbeatCalls.length, 6, 'expected 6 heartbeat steps');
  assert.deepEqual(heartbeatCalls.map((c) => c.percent), [0, 25, 50, 75, 90, 100]);
  assert.deepEqual(heartbeatCalls.map((c) => c.position), [0, 75, 150, 225, 270, 300]);
  assert.deepEqual(heartbeatCalls.map((c) => c.view_time), [0, 75, 150, 225, 270, 300]);
  for (const call of heartbeatCalls) {
    assert.equal(call.skipped, false, 'no skipped:true shots');
    assert.equal(call.itemid, '954301');
    assert.equal(call.lessonid, 4370533);
    assert.equal(call.recid, 2356941);
    assert.equal(call.duration, 300);
    assert.equal(call.full_time, 300);
  }
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.equal(call.ended, 0);
    assert.equal(call.item_complete, 'N');
    assert.equal(call.complete_lesson, 0);
  }
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.ended, 1);
  assert.equal(final.item_complete, 'Y');
  assert.equal(final.complete_lesson, 1);

  // completeLesson returns the upstream response of the final step.
  assert.equal(result.percent, 100);
  assert.equal(result.item_complete, 'Y');
});

test('doc 0s: single completing heartbeat (percent=100, Y, skipped=true) — proven contract', async () => {
  const result = await edClient.completeLesson(4370465, 954193, 2356941, 0, 'test-token');

  assert.equal(heartbeatCalls.length, 1, 'docs keep the single-shot completion');
  assert.equal(heartbeatCalls[0].position, 0);
  assert.equal(heartbeatCalls[0].view_time, 0);
  assert.equal(heartbeatCalls[0].percent, 100);
  assert.equal(heartbeatCalls[0].ended, 1);
  assert.equal(heartbeatCalls[0].item_complete, 'Y');
  assert.equal(heartbeatCalls[0].skipped, true, 'docs use skipped=true per proven contract');
  assert.equal(heartbeatCalls[0].count_lesson, 1);
  assert.equal(heartbeatCalls[0].complete_lesson, 1);
  assert.equal(result.item_complete, 'Y');
});

test('multi-clip clip 1 (299s): completes fully to 100%/Y so the 60% gate passes for clip 2', async () => {
  await edClient.completeLesson(4098745, 624717, 2356937, 299, 'test-token');

  assert.equal(heartbeatCalls.length, 6);
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.position, 299);
  assert.equal(final.view_time, 299);
  assert.equal(final.percent, 100);
  assert.equal(final.item_complete, 'Y');
  assert.equal(final.lessonid, 4098745);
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
    assert.equal(last.percent, 100);
    assert.equal(last.item_complete, 'Y');
    assert.equal(last.ended, 1);
  }
});
