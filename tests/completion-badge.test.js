// Standardized completion badge tests.
// Bare green badges ("✓ เสร็จสิ้น" / "✓ ดูครบแล้ว" without (100%) or (X/Y))
// must never render for unloaded/incomplete rows; completed docs/videos use
// exactly ✓ อ่านแล้ว (100%)/(X/Y) and ✓ ดูครบแล้ว (100%)/(X/Y).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const blockStart = appSource.indexOf('// === Video classification and badge helpers');
const blockEnd = appSource.indexOf('// Completed items persistence');
assert.ok(blockStart >= 0 && blockEnd > blockStart, 'classification block must exist');
const block = appSource.slice(blockStart, blockEnd);
const helpers = new Function(
  `${block}; return {
    isLessonUpstreamComplete: typeof isLessonUpstreamComplete === 'function' ? isLessonUpstreamComplete : undefined,
    countUpstreamCompleteLessons: typeof countUpstreamCompleteLessons === 'function' ? countUpstreamCompleteLessons : undefined,
    formatCompletionBadge: typeof formatCompletionBadge === 'function' ? formatCompletionBadge : undefined,
    formatIncompleteLessonLabel: typeof formatIncompleteLessonLabel === 'function' ? formatIncompleteLessonLabel : undefined,
    incompleteLessonEntries: typeof incompleteLessonEntries === 'function' ? incompleteLessonEntries : undefined,
    isVideoLink: typeof isVideoLink === 'function' ? isVideoLink : undefined
  };`
)();
const {
  isLessonUpstreamComplete,
  countUpstreamCompleteLessons,
  formatCompletionBadge,
  formatIncompleteLessonLabel,
  incompleteLessonEntries,
  isVideoLink
} = helpers;

test('standardized badge helpers exist in the self-contained block', () => {
  assert.equal(typeof isLessonUpstreamComplete, 'function');
  assert.equal(typeof countUpstreamCompleteLessons, 'function');
  assert.equal(typeof formatCompletionBadge, 'function');
  assert.equal(typeof formatIncompleteLessonLabel, 'function');
  assert.equal(typeof incompleteLessonEntries, 'function');
});

// --- Upstream per-lesson completion truth ---
test('isLessonUpstreamComplete: percent/view_percent >= 100 counts', () => {
  assert.equal(isLessonUpstreamComplete({ percent: 100 }), true);
  assert.equal(isLessonUpstreamComplete({ percent: '100' }), true);
  assert.equal(isLessonUpstreamComplete({ view_percent: 100 }), true);
  assert.equal(isLessonUpstreamComplete({ progress: 100 }), true);
});

test('isLessonUpstreamComplete: is_read/view_success/item_complete Y counts even without percent', () => {
  assert.equal(isLessonUpstreamComplete({ percent: 0, is_read: 'Y' }), true);
  assert.equal(isLessonUpstreamComplete({ view_success: 'Y' }), true);
  assert.equal(isLessonUpstreamComplete({ item_complete: 'Y' }), true);
  assert.equal(isLessonUpstreamComplete({ is_read: true }), true);
});

test('isLessonUpstreamComplete: no evidence / partial / NaN is NOT complete', () => {
  assert.equal(isLessonUpstreamComplete({}), false);
  assert.equal(isLessonUpstreamComplete({ duration: 0 }), false);
  assert.equal(isLessonUpstreamComplete({ percent: 50 }), false);
  assert.equal(isLessonUpstreamComplete({ percent: NaN, is_read: 'N' }), false);
  assert.equal(isLessonUpstreamComplete(null), false);
  assert.equal(isLessonUpstreamComplete(undefined), false);
});

test('countUpstreamCompleteLessons counts only verified lessons', () => {
  const lessons = [{ percent: 100 }, { is_read: 'Y' }, { percent: 40 }, {}, null];
  assert.equal(countUpstreamCompleteLessons(lessons), 2);
  assert.equal(countUpstreamCompleteLessons([]), 0);
  assert.equal(countUpstreamCompleteLessons(null), 0);
});

test('incompleteLessonEntries returns only unverified lessons with original 1-based indexes', () => {
  const lessons = [
    { lessonid: 1, percent: 100 },
    { lessonid: 2, percent: 0 },
    { lessonid: 3, is_read: 'Y' },
    { lessonid: 4, duration: 0 }
  ];
  const entries = incompleteLessonEntries(lessons);
  assert.deepEqual(entries.map((e) => e.idx), [2, 4]);
  assert.deepEqual(entries.map((e) => e.lesson.lessonid), [2, 4]);
});

// --- Standardized green badges ---
test('completed single document renders ✓ อ่านแล้ว (100%)', () => {
  assert.equal(formatCompletionBadge(false, 1, 1), '✓ อ่านแล้ว (100%)');
});

test('completed multi-part document renders ✓ อ่านแล้ว (2/2)', () => {
  assert.equal(formatCompletionBadge(false, 2, 2), '✓ อ่านแล้ว (2/2)');
  assert.equal(formatCompletionBadge(false, 3, 3), '✓ อ่านแล้ว (3/3)');
});

test('completed single video renders ✓ ดูครบแล้ว (100%)', () => {
  assert.equal(formatCompletionBadge(true, 1, 1), '✓ ดูครบแล้ว (100%)');
});

test('completed multi-part video renders ✓ ดูครบแล้ว (2/2)', () => {
  assert.equal(formatCompletionBadge(true, 2, 2), '✓ ดูครบแล้ว (2/2)');
});

test('incomplete or unloaded counts never produce a green badge', () => {
  for (const [completed, total] of [[0, 2], [1, 2], [0, 1], [0, 0], [NaN, NaN], [undefined, undefined], [2, undefined], [undefined, 2], [1, 0]]) {
    assert.equal(formatCompletionBadge(false, completed, total), null, `doc ${completed}/${total} must not be green`);
    assert.equal(formatCompletionBadge(true, completed, total), null, `video ${completed}/${total} must not be green`);
  }
});

// --- Pending labels for incomplete rows ---
test('incomplete multi-part document renders pending อ่านเนื้อหา (completed/total)', () => {
  assert.equal(formatIncompleteLessonLabel(false, 0, 2), 'อ่านเนื้อหา (0/2)');
  assert.equal(formatIncompleteLessonLabel(false, 1, 2), 'อ่านเนื้อหา (1/2)');
});

test('incomplete multi-part video renders pending ดูคลิป (completed/total)', () => {
  assert.equal(formatIncompleteLessonLabel(true, 0, 2), 'ดูคลิป (0/2)');
  assert.equal(formatIncompleteLessonLabel(true, 1, 3), 'ดูคลิป (1/3)');
});

test('pending labels never look completed and NaN counts fall back to bare action text', () => {
  assert.equal(formatIncompleteLessonLabel(false, NaN, NaN), 'อ่านเนื้อหา');
  assert.equal(formatIncompleteLessonLabel(true, undefined, undefined), 'ดูคลิป');
  assert.ok(!formatIncompleteLessonLabel(false, 0, 2).includes('✓'));
  assert.ok(!formatIncompleteLessonLabel(true, 0, 2).includes('NaN'));
});

// --- Source-level guarantees in public/app.js ---
test('app.js never renders bare ✓ เสร็จสิ้น / ✓ ดูครบแล้ว completed badges', () => {
  assert.ok(!/['"`]✓ (?:เสร็จสิ้น|ดูครบแล้ว)['"`]/.test(appSource),
    'bare green badge literals without (100%) or (X/Y) must not exist');
  assert.ok(!appSource.includes('✓ เสร็จสิ้น ('),
    'documents must use ✓ อ่านแล้ว (...), never ✓ เสร็จสิ้น (...)');
});

test('app.js standardized badge sites use formatCompletionBadge', () => {
  assert.ok(appSource.includes('formatCompletionBadge('), 'badge rendering must go through formatCompletionBadge');
  assert.ok(appSource.includes('countUpstreamCompleteLessons'), 'completed count must derive from verified lessons');
});
