// Multi-lesson (2) completion: browser-exact heartbeat contract.
// Verified live against upstream item 624717/624733: the web UI posts
// ONLY {lessonid,itemid,recid[,position][,ended,duration]}; the server
// computes view_time/percent/item_complete from real elapsed seconds
// between beats. Explicit view_time/percent/skipped fields in the
// payload earn nothing. Each sub-lesson must reach percent>=100.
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

const LESSON_DURATIONS = { 4098745: 299, 4098746: 300, 4370533: 300, 999001: 0, 999002: 0 };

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
    return fakeResponse({});
  };
});

afterEach(() => {
  global.fetch = originalFetch;
});

function assertBrowserExactPayload(call) {
  assert.equal(typeof call.lessonid, 'number');
  assert.equal(typeof call.itemid, 'string');
  assert.equal(typeof call.recid, 'number');
  assert.equal(call.view_time, undefined, 'payload must not send view_time (server computes)');
  assert.equal(call.percent, undefined, 'payload must not send percent (server computes)');
  assert.equal(call.skipped, undefined, 'payload must not send skipped');
  assert.equal(call.full_time, undefined, 'payload must not send full_time');
  assert.equal(call.item_complete, undefined, 'payload must not send item_complete');
  assert.equal(call.success, undefined, 'payload must not send success');
}

test('multi-lesson video (2): clip 1 paces in 1x lockstep and ends with ended beat at 100%', async () => {
  const result = await edClient.completeLesson(4098745, 624717, 2356937, 299, 'test-token', {
    lessonIndex: 1,
    countLesson: 2
  });

  assert.ok(heartbeatCalls.length >= 2, 'video should have multiple steps');
  for (const call of heartbeatCalls) {
    assertBrowserExactPayload(call);
    assert.equal(call.lessonid, 4098745);
    assert.equal(call.itemid, '624717');
  }
  // Positions strictly increase by stepSeconds (1x lockstep), except the
  // final ended beat jumps to full duration after the 60% gate.
  const positions = heartbeatCalls.map((c) => c.position);
  for (let i = 1; i < positions.length; i++) {
    assert.ok(positions[i] > positions[i - 1], `position ${i} should increase`);
  }
  for (const call of heartbeatCalls.slice(0, -1)) {
    assert.notEqual(call.ended, 1, 'intermediate steps have no ended flag');
  }
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.ended, 1, 'final beat is the player-ended beat');
  assert.equal(final.position, 299);
  assert.equal(final.duration, 299);

  assert.equal(result.percent, 100);
  assert.equal(result.view_time, 299);
});

test('multi-lesson video (2): clip 2 uses the same browser-exact contract', async () => {
  const result = await edClient.completeLesson(4098746, 624717, 2356937, 300, 'test-token', {
    lessonIndex: 2,
    countLesson: 2
  });

  assert.ok(heartbeatCalls.length >= 2);
  for (const call of heartbeatCalls) assertBrowserExactPayload(call);
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.ended, 1);
  assert.equal(final.position, 300);
  assert.equal(result.percent, 100);
});

test('multi-lesson document (2): doc 1 is one bare beat, no position/ended/duration', async () => {
  const result = await edClient.completeLesson(999001, 888888, 2356937, 0, 'test-token', {
    lessonIndex: 1,
    countLesson: 2
  });

  assert.equal(heartbeatCalls.length, 1, 'docs are single bare beat');
  const call = heartbeatCalls[0];
  assertBrowserExactPayload(call);
  assert.equal(call.lessonid, 999001);
  assert.equal(call.position, undefined);
  assert.equal(call.ended, undefined);
  assert.equal(call.duration, undefined);
  assert.equal(result.percent, 100);
});

test('multi-lesson document (2): doc 2 is one bare beat', async () => {
  const result = await edClient.completeLesson(999002, 888888, 2356937, 0, 'test-token', {
    lessonIndex: 2,
    countLesson: 2
  });

  assert.equal(heartbeatCalls.length, 1);
  assertBrowserExactPayload(heartbeatCalls[0]);
  assert.equal(result.percent, 100);
});

test('single lesson (backward compat): same pacing contract without lessonIndex/countLesson', async () => {
  const result = await edClient.completeLesson(4370533, 954301, 2356941, 300, 'test-token');

  assert.ok(heartbeatCalls.length >= 2);
  for (const call of heartbeatCalls) assertBrowserExactPayload(call);
  const final = heartbeatCalls[heartbeatCalls.length - 1];
  assert.equal(final.ended, 1);
  assert.equal(final.position, 300);
  assert.equal(result.percent, 100);
});

test('buildHeartbeatSteps: planned beats ignore lessonIndex/countLesson, end with ended at duration', () => {
  for (const opts of [{ lessonIndex: 1, countLesson: 2 }, { lessonIndex: 2, countLesson: 2 }, {}]) {
    const steps = edClient.buildHeartbeatSteps(300, opts);
    assert.ok(steps.length >= 2);
    const positions = steps.map((s) => s.position);
    assert.equal(positions[0], 0);
    for (let i = 1; i < positions.length; i++) {
      assert.ok(positions[i] > positions[i - 1], `strictly increasing at ${i}`);
    }
    assert.equal(steps[steps.length - 1].position, 300);
    assert.equal(steps[steps.length - 1].ended, 1);
    for (const step of steps.slice(0, -1)) assert.notEqual(step.ended, 1);
  }

  const docSteps = edClient.buildHeartbeatSteps(0, { lessonIndex: 1, countLesson: 2 });
  assert.equal(docSteps.length, 1, 'docs plan a single bare beat');
  assert.equal(docSteps[0].position, undefined);
});
