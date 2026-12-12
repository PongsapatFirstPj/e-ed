// Multi-lesson intermediate N bug: intermediate sub-lessons legitimately return
// item_complete="N" until final sub-lesson. Current code throws prematurely.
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
      // Simulate upstream behavior: intermediate steps return item_complete='N',
      // only final step returns 'Y'
      const isFinal = payload.percent === 100;
      return fakeResponse({
        success: true,
        view_time: payload.view_time,
        percent: payload.percent,
        full_time: payload.full_time,
        item_complete: isFinal ? 'Y' : 'N',
        count_lesson: payload.count_lesson,
        complete_lesson: payload.complete_lesson,
        skipped: payload.skipped
      });
    }
    return fakeResponse({});
  };
});

afterEach(() => {
  global.fetch = originalFetch;
});

test('multi-lesson video (2): intermediate clip 1 returns item_complete="N", should advance to clip 2', async () => {
  // Clip 1 of 2: returns item_complete='N', percent=100, complete_lesson=1
  const result = await edClient.completeLesson(4098745, 624717, 2356937, 299, 'test-token', {
    lessonIndex: 1,
    countLesson: 2
  });

  // Should succeed and return the final step's response
  assert.ok(heartbeatCalls.length >= 2);
  
  // All steps should have count_lesson=2
  for (const call of heartbeatCalls) {
    assert.equal(call.count_lesson, 2);
  }
  
  // Intermediate steps: complete_lesson=0, item_complete='N', percent < 100
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.equal(call.complete_lesson, 0);
    assert.equal(call.item_complete, 'N');
    assert.ok(call.percent < 100);
  }
  
  // Final step: complete_lesson=1, item_complete='Y', percent=100
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.complete_lesson, 1);
  assert.equal(final.item_complete, 'Y');
  assert.equal(final.percent, 100);
  
  // completeLesson returns the final step's response (success)
  assert.equal(result.item_complete, 'Y');
});

test('multi-lesson video (2): final clip 2 returns item_complete="Y"', async () => {
  // Clip 2 of 2: returns item_complete='Y', percent=100, complete_lesson=2
  const result = await edClient.completeLesson(4098746, 624717, 2356937, 300, 'test-token', {
    lessonIndex: 2,
    countLesson: 2
  });

  assert.ok(heartbeatCalls.length >= 2);
  
  for (const call of heartbeatCalls) {
    assert.equal(call.count_lesson, 2);
  }
  
  // Intermediate steps: complete_lesson=1, item_complete='N'
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.equal(call.complete_lesson, 1);
    assert.equal(call.item_complete, 'N');
  }
  
  // Final step: complete_lesson=2, item_complete='Y', percent=100
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.complete_lesson, 2);
  assert.equal(final.item_complete, 'Y');
  assert.equal(final.percent, 100);
  
  assert.equal(result.item_complete, 'Y');
});

test('single lesson (backward compat): still returns item_complete="Y" on final step', async () => {
  // Single lesson: should still work as before
  const result = await edClient.completeLesson(4370533, 954301, 2356941, 300, 'test-token');

  assert.ok(heartbeatCalls.length >= 2);
  for (const call of heartbeatCalls) {
    assert.equal(call.count_lesson, 1);
  }
  
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.equal(call.complete_lesson, 0);
    assert.equal(call.item_complete, 'N');
  }
  
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.complete_lesson, 1);
  assert.equal(final.item_complete, 'Y');
  assert.equal(result.item_complete, 'Y');
});
