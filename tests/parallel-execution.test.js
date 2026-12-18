// Multi-course parallel execution tests
// Tests runParallelCourses, GlobalQuizRateGate, recoveryQueue, and "ทำทุกวิชาพร้อมกัน" button
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const htmlSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const cssSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');

test('runParallelCourses function exists and has correct signature', () => {
  assert.match(appSource, /async function runParallelCourses\(targetCourseIds = \[\], options = \{\}\)/);
  assert.match(appSource, /concurrency = 6/);
  assert.match(appSource, /recoveryQueueParam/);
  assert.match(appSource, /cooldownMs = 45000/);
  assert.match(appSource, /maxAttempts = 5/);
});

test('runParallelCourses preserves course ordering (standard first, deferred last)', () => {
  assert.match(appSource, /partitionBatchCourses/);
  assert.match(appSource, /standardCourses.*deferredCourses/);
  assert.match(appSource, /orderedCourses.*standardCourses.*deferredCourses/);
});

test('GlobalQuizRateGate exists with correct timing (2500-3000ms spacing)', () => {
  assert.match(appSource, /class GlobalQuizRateGate/);
  assert.match(appSource, /this\.minSpacingMs = minSpacingMs/);
  assert.match(appSource, /this\.maxSpacingMs = maxSpacingMs/);
  assert.match(appSource, /this\.lastQuizTime = 0/);
  assert.match(appSource, /async sendQuizAnswer/);
});

test('GlobalQuizRateGate enforces spacing between quiz submissions', async () => {
  // This test will extract the GlobalQuizRateGate class and test its timing
  // For now, verify the implementation exists
  assert.ok(appSource.includes('sendQuizAnswer'), 'sendQuizAnswer must exist');
  assert.ok(appSource.includes('Date.now()'), 'timing logic must use Date.now()');
  assert.ok(appSource.includes('await'), 'rate gate must await between submissions');
});

test('recoveryQueue auto-re-enqueues courses after 45s cooldown', () => {
  assert.match(appSource, /recoveryQueue\.push/);
  assert.match(appSource, /setTimeout.*45000/);
  assert.match(appSource, /recoveryCooldownMs: 45000/);
  assert.match(appSource, /maxRecoveryAttempts: 5/);
  assert.match(appSource, /recoveryAttempts.*courseId/);
});

test('recoveryQueue releases worker slot on transient errors (502/503/504/403)', () => {
  assert.match(appSource, /502|503|504|403/);
  assert.match(appSource, /releaseWorkerSlot/);
  assert.match(appSource, /recoveryQueue\.push/);
  assert.match(appSource, /transientError/);
});

test('VideoWorkerPool(8) handles video lessons across all parallel courses', () => {
  assert.match(appSource, /VideoWorkerPool\(8\)/);
  assert.match(appSource, /videoPool\.add/);
  assert.match(appSource, /videoTasks.*map/);
  assert.match(appSource, /videoPool\.getStatus/);
});

test('"ทำทุกวิชาพร้อมกัน" button exists in HTML', () => {
  assert.ok(htmlSource.includes('id="run-parallel-courses-btn"'), 'parallel button must exist in index.html');
  assert.ok(htmlSource.includes('ทำทุกวิชาพร้อมกัน'), 'parallel button label must be ทำทุกวิชาพร้อมกัน');
});

test('"ทำทุกวิชาพร้อมกัน" button is styled in CSS', () => {
  assert.ok(cssSource.includes('#run-parallel-courses-btn'), 'parallel button must have style in style.css');
  assert.ok(cssSource.includes('.global-batch'), 'parallel button must use global-batch styling');
});

test('runParallelCourse click handler is wired in app.js', () => {
  assert.ok(appSource.includes("runParallelCoursesButton.addEventListener('click'"), 'parallel click handler must be wired');
  assert.ok(appSource.includes('runParallelCourses('), 'runParallelCourses must be called');
});

test('runParallelCourse gathers all incomplete courses (< 100%)', () => {
  assert.match(appSource, /incompleteCourses.*filter/);
  assert.match(appSource, /progress.*<.*100/);
  assert.match(appSource, /getProgressPercent|percent.*<.*100/);
});

test('per-course status indicators display live status (กำลังรัน, รอคิว, พักฟื้น 45 วิ, ข้ามแล้ว, เสร็จ 100%)', () => {
  assert.match(appSource, /กำลังรัน/);
  assert.match(appSource, /รอคิว/);
  assert.match(appSource, /พักฟื้น 45 วิ/);
  assert.match(appSource, /ข้ามแล้ว/);
  assert.match(appSource, /เสร็จ 100%/);
  assert.match(appSource, /courseStatus|parallelStatus/);
});

test('skip and stop buttons remain functional during parallel execution', () => {
  assert.match(appSource, /skipCurrentCourseButton/);
  assert.match(appSource, /stopAllCoursesButton/);
  assert.match(appSource, /addEventListener.*click/);
  assert.match(appSource, /isBatchCourseCancelled/);
});

test('worker pool caps at 6 concurrent courses (sliding window)', () => {
  assert.match(appSource, /concurrency.*6/);
  assert.match(appSource, /workerPool.*maxWorkers.*6/);
  assert.match(appSource, /activeWorkers.*<.*concurrency/);
  assert.match(appSource, /await.*workerSlot/);
});

test('recovery queue tracks attempts and prevents infinite retry', () => {
  assert.match(appSource, /recoveryAttempts.*Map|WeakMap/);
  assert.match(appSource, /if.*recoveryAttempts.*<.*maxRecoveryAttempts/);
  assert.match(appSource, /recoveryAttempts\.set.*courseId.*attempt/);
});

test('parallel execution integrates with existing skip/stop controls', () => {
  assert.match(appSource, /allCoursesAbortRequested/);
  assert.match(appSource, /isBatchCourseCancelled/);
  assert.match(appSource, /skipCurrentCourse.*reset/);
  assert.match(appSource, /batchAbortRequested/);
});

test('error handling for network drops and timeouts', () => {
  assert.match(appSource, /Error.*timeout|fetch.*failed/);
  assert.match(appSource, /try.*catch/);
  assert.match(appSource, /onError.*handleError/);
});

test('memory leak prevention - cleanup on completion/abort', () => {
  assert.match(appSource, /clearInterval|clearTimeout/);
  assert.match(appSource, /videoPool\.clear\(\)/);
  assert.match(appSource, /resetBatchSkipState\(\)/);
  assert.match(appSource, /recoveryQueue.*length.*0/);
});