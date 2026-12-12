// Multi-lesson (2) completion: proven upstream contract.
// Captured payload for itemid 624717 shows every individual sub-lesson uses
// count_lesson=1 and complete_lesson=1 on completion (0 on intermediate steps),
// NOT count_lesson=2 or complete_lesson=2. Parent item completion is tracked
// upstream separately; per-lesson heartbeats always use 1/1.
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

test('multi-lesson video (2): clip 1 uses count_lesson=1, complete_lesson 0->1, skipped=false, final Y', async () => {
  // Clip 1 of 2 (624717 clip 1, 299s): per proven contract, always count_lesson=1,
  // intermediate complete_lesson=0, final complete_lesson=1, item_complete='Y'
  const result = await edClient.completeLesson(4098745, 624717, 2356937, 299, 'test-token', {
    lessonIndex: 1,
    countLesson: 2
  });

  assert.ok(heartbeatCalls.length >= 2, 'video should have multiple steps');
  
  // All steps should have count_lesson=1 (proven contract)
  for (const call of heartbeatCalls) {
    assert.equal(call.count_lesson, 1, 'count_lesson should always be 1 per proven contract');
    assert.equal(call.skipped, false, 'video progressive steps use skipped=false');
  }
  
  // Intermediate steps: complete_lesson=0
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.equal(call.complete_lesson, 0, 'intermediate steps should have complete_lesson=0');
    assert.equal(call.percent < 100, true);
  }
  
  // Final step: complete_lesson=1, item_complete='Y'
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.complete_lesson, 1, 'final step should have complete_lesson=1');
  assert.equal(final.item_complete, 'Y');
  assert.equal(final.percent, 100);
  
  assert.equal(result.complete_lesson, 1);
  assert.equal(result.count_lesson, 1);
});

test('multi-lesson video (2): clip 2 uses count_lesson=1, complete_lesson 0->1, skipped=false, final Y', async () => {
  // Clip 2 of 2: same contract - count_lesson=1, complete_lesson 0->1
  // (NOT 1->2 as previously assumed)
  const result = await edClient.completeLesson(4098746, 624717, 2356937, 300, 'test-token', {
    lessonIndex: 2,
    countLesson: 2
  });

  assert.ok(heartbeatCalls.length >= 2);
  
  for (const call of heartbeatCalls) {
    assert.equal(call.count_lesson, 1, 'count_lesson always 1 per proven contract');
    assert.equal(call.skipped, false);
  }
  
  // Intermediate steps: complete_lesson=0 (NOT 1)
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.equal(call.complete_lesson, 0, 'intermediate steps of clip 2 should have complete_lesson=0');
  }
  
  // Final step: complete_lesson=1 (NOT 2)
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.complete_lesson, 1, 'final step of clip 2 should have complete_lesson=1');
  assert.equal(final.item_complete, 'Y');
  assert.equal(final.percent, 100);
  
  assert.equal(result.complete_lesson, 1);
  assert.equal(result.count_lesson, 1);
});

test('multi-lesson document (2): doc 1 uses count_lesson=1, complete_lesson=1, percent=100, Y, skipped=true', async () => {
  // Document lesson 1 of 2 (duration=0): per proven contract, docs use skipped=true
  const result = await edClient.completeLesson(999001, 888888, 2356937, 0, 'test-token', {
    lessonIndex: 1,
    countLesson: 2
  });

  assert.equal(heartbeatCalls.length, 1, 'docs are single-shot');
  const call = heartbeatCalls[0];
  assert.equal(call.count_lesson, 1);
  assert.equal(call.complete_lesson, 1, 'doc final should have complete_lesson=1');
  assert.equal(call.percent, 100);
  assert.equal(call.item_complete, 'Y');
  assert.equal(call.skipped, true, 'docs use skipped=true per proven contract');
  assert.equal(call.view_time, 0);
  assert.equal(call.position, 0);
  assert.equal(call.duration, 0);
  assert.equal(call.full_time, 0);
  assert.equal(call.ended, 1);
  
  assert.equal(result.complete_lesson, 1);
  assert.equal(result.count_lesson, 1);
});

test('multi-lesson document (2): doc 2 uses count_lesson=1, complete_lesson=1, percent=100, Y, skipped=true', async () => {
  const result = await edClient.completeLesson(999002, 888888, 2356937, 0, 'test-token', {
    lessonIndex: 2,
    countLesson: 2
  });

  assert.equal(heartbeatCalls.length, 1);
  const call = heartbeatCalls[0];
  assert.equal(call.count_lesson, 1);
  assert.equal(call.complete_lesson, 1);
  assert.equal(call.percent, 100);
  assert.equal(call.item_complete, 'Y');
  assert.equal(call.skipped, true);
  
  assert.equal(result.complete_lesson, 1);
  assert.equal(result.count_lesson, 1);
});

test('single lesson (backward compat): defaults to count_lesson=1, complete_lesson 0->1, skipped=false for video', async () => {
  // No lessonIndex/countLesson provided - should default to single lesson behavior
  const result = await edClient.completeLesson(4370533, 954301, 2356941, 300, 'test-token');

  assert.ok(heartbeatCalls.length >= 2);
  for (const call of heartbeatCalls) {
    assert.equal(call.count_lesson, 1, 'single lesson should have count_lesson=1');
    assert.equal(call.skipped, false, 'video uses skipped=false');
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

test('buildHeartbeatSteps ignores lessonIndex/countLesson: always complete_lesson 0->1', () => {
  // Video clip 1 of 2: still 0->1 (options ignored)
  const steps1 = edClient.buildHeartbeatSteps(300, { lessonIndex: 1, countLesson: 2 });
  assert.ok(steps1.length >= 2);
  for (const step of steps1.slice(0, -1)) {
    assert.equal(step.complete_lesson, 0, 'clip 1 intermediates always 0');
  }
  assert.equal(steps1[steps1.length - 1].complete_lesson, 1, 'clip 1 final always 1');
  
  // Video clip 2 of 2: still 0->1 (NOT 1->2)
  const steps2 = edClient.buildHeartbeatSteps(300, { lessonIndex: 2, countLesson: 2 });
  for (const step of steps2.slice(0, -1)) {
    assert.equal(step.complete_lesson, 0, 'clip 2 intermediates always 0');
  }
  assert.equal(steps2[steps2.length - 1].complete_lesson, 1, 'clip 2 final always 1');
  
  // Doc 1 of 2
  const docSteps1 = edClient.buildHeartbeatSteps(0, { lessonIndex: 1, countLesson: 2 });
  assert.equal(docSteps1.length, 1);
  assert.equal(docSteps1[0].complete_lesson, 1);
  
  // Doc 2 of 2: still 1 (NOT 2)
  const docSteps2 = edClient.buildHeartbeatSteps(0, { lessonIndex: 2, countLesson: 2 });
  assert.equal(docSteps2[0].complete_lesson, 1);
  
  // Default (single lesson) - backward compat
  const singleSteps = edClient.buildHeartbeatSteps(300);
  for (const step of singleSteps.slice(0, -1)) {
    assert.equal(step.complete_lesson, 0);
  }
  assert.equal(singleSteps[singleSteps.length - 1].complete_lesson, 1);
});
