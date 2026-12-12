// Multi-lesson (2) completion: count_lesson / complete_lesson progression.
// When an item contains multiple sub-lessons (e.g. "คลิป VDO ... (2)"), upstream
// tracks overall completion via count_lesson (total) and complete_lesson
// (cumulative completed 1..total). Sub-lesson 1 must reach 100% before
// sub-lesson 2 can complete without 403.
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

test('multi-lesson video (2): clip 1 uses count_lesson=2, complete_lesson progresses 0->1, final Y', async () => {
  // Clip 1 of 2 (624717 clip 1, 299s): should send count_lesson=2,
  // intermediate steps complete_lesson=0, final step complete_lesson=1, item_complete='Y'
  const result = await edClient.completeLesson(4098745, 624717, 2356937, 299, 'test-token', {
    lessonIndex: 1,
    countLesson: 2
  });

  assert.ok(heartbeatCalls.length >= 2, 'video should have multiple steps');
  
  // All steps should have count_lesson=2
  for (const call of heartbeatCalls) {
    assert.equal(call.count_lesson, 2, 'count_lesson should be 2 for multi-lesson item');
  }
  
  // Intermediate steps: complete_lesson should be lessonIndex-1 = 0
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.equal(call.complete_lesson, 0, 'intermediate steps of clip 1 should have complete_lesson=0');
    assert.equal(call.percent < 100, true);
  }
  
  // Final step: complete_lesson should be lessonIndex = 1, item_complete='Y'
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.complete_lesson, 1, 'final step of clip 1 should have complete_lesson=1');
  assert.equal(final.item_complete, 'Y');
  assert.equal(final.percent, 100);
  
  assert.equal(result.complete_lesson, 1);
  assert.equal(result.count_lesson, 2);
});

test('multi-lesson video (2): clip 2 uses count_lesson=2, complete_lesson progresses 1->2, final Y', async () => {
  // Clip 2 of 2: intermediate steps complete_lesson=1, final step complete_lesson=2
  const result = await edClient.completeLesson(4098746, 624717, 2356937, 300, 'test-token', {
    lessonIndex: 2,
    countLesson: 2
  });

  assert.ok(heartbeatCalls.length >= 2);
  
  for (const call of heartbeatCalls) {
    assert.equal(call.count_lesson, 2);
  }
  
  // Intermediate steps: complete_lesson should be lessonIndex-1 = 1
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.equal(call.complete_lesson, 1, 'intermediate steps of clip 2 should have complete_lesson=1');
  }
  
  // Final step: complete_lesson should be 2
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.complete_lesson, 2, 'final step of clip 2 should have complete_lesson=2');
  assert.equal(final.item_complete, 'Y');
  assert.equal(final.percent, 100);
  
  assert.equal(result.complete_lesson, 2);
});

test('multi-lesson document (2): doc 1 uses count_lesson=2, complete_lesson=1, percent=100, Y', async () => {
  // Document lesson 1 of 2 (duration=0)
  const result = await edClient.completeLesson(999001, 888888, 2356937, 0, 'test-token', {
    lessonIndex: 1,
    countLesson: 2
  });

  assert.equal(heartbeatCalls.length, 1, 'docs are single-shot');
  const call = heartbeatCalls[0];
  assert.equal(call.count_lesson, 2);
  assert.equal(call.complete_lesson, 1, 'doc 1 final should have complete_lesson=1');
  assert.equal(call.percent, 100);
  assert.equal(call.item_complete, 'Y');
  assert.equal(call.skipped, false);
  
  assert.equal(result.complete_lesson, 1);
  assert.equal(result.count_lesson, 2);
});

test('multi-lesson document (2): doc 2 uses count_lesson=2, complete_lesson=2, percent=100, Y', async () => {
  const result = await edClient.completeLesson(999002, 888888, 2356937, 0, 'test-token', {
    lessonIndex: 2,
    countLesson: 2
  });

  assert.equal(heartbeatCalls.length, 1);
  const call = heartbeatCalls[0];
  assert.equal(call.count_lesson, 2);
  assert.equal(call.complete_lesson, 2);
  assert.equal(call.percent, 100);
  assert.equal(call.item_complete, 'Y');
  
  assert.equal(result.complete_lesson, 2);
});

test('single lesson (backward compat): defaults to count_lesson=1, complete_lesson 0->1', async () => {
  // No lessonIndex/countLesson provided - should default to single lesson behavior
  const result = await edClient.completeLesson(4370533, 954301, 2356941, 300, 'test-token');

  assert.ok(heartbeatCalls.length >= 2);
  for (const call of heartbeatCalls) {
    assert.equal(call.count_lesson, 1, 'single lesson should have count_lesson=1');
  }
  
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.equal(call.complete_lesson, 0);
  }
  
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.complete_lesson, 1);
  assert.equal(final.item_complete, 'Y');
  
  assert.equal(result.count_lesson, 1);
  assert.equal(result.complete_lesson, 1);
});

test('buildHeartbeatSteps with lessonIndex/countLesson: intermediate complete_lesson = index-1, final = index', () => {
  // Video clip 1 of 2
  const steps1 = edClient.buildHeartbeatSteps(300, { lessonIndex: 1, countLesson: 2 });
  assert.ok(steps1.length >= 2);
  for (const step of steps1.slice(0, -1)) {
    assert.equal(step.complete_lesson, 0, 'clip 1 intermediates');
  }
  assert.equal(steps1[steps1.length - 1].complete_lesson, 1, 'clip 1 final');
  
  // Video clip 2 of 2
  const steps2 = edClient.buildHeartbeatSteps(300, { lessonIndex: 2, countLesson: 2 });
  for (const step of steps2.slice(0, -1)) {
    assert.equal(step.complete_lesson, 1, 'clip 2 intermediates');
  }
  assert.equal(steps2[steps2.length - 1].complete_lesson, 2, 'clip 2 final');
  
  // Doc 1 of 2
  const docSteps1 = edClient.buildHeartbeatSteps(0, { lessonIndex: 1, countLesson: 2 });
  assert.equal(docSteps1.length, 1);
  assert.equal(docSteps1[0].complete_lesson, 1);
  
  // Doc 2 of 2
  const docSteps2 = edClient.buildHeartbeatSteps(0, { lessonIndex: 2, countLesson: 2 });
  assert.equal(docSteps2[0].complete_lesson, 2);
  
  // Default (single lesson) - backward compat
  const singleSteps = edClient.buildHeartbeatSteps(300);
  for (const step of singleSteps.slice(0, -1)) {
    assert.equal(step.complete_lesson, 0);
  }
  assert.equal(singleSteps[singleSteps.length - 1].complete_lesson, 1);
});
