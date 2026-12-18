// Truthful document-completion + fast doc routing tests.
// Tests isVideoItem routing and isRowCompleted completion logic.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// Mock liveActivityMonitor for tests
global.liveActivityMonitor = {
  logActivity: () => {},
  updateCourseActivity: () => {}
};

// --- Extract isVideoItem function from public/app.js ---
const blockStart = appSource.indexOf('// === Video classification');
const blockEnd = appSource.indexOf('// Completed items persistence');
assert.ok(blockStart >= 0 && blockEnd > blockStart, 'video classification block must exist in public/app.js');
const block = appSource.slice(blockStart, blockEnd);
const { isVideoItem } = new Function(`${block}; return { isVideoItem };`)();

function fakeRow({ buttonText = '', buttonHref = '', lessons = [], itemData = {}, withVideoClass = false } = {}) {
  return {
    actionButton: {
      textContent: buttonText,
      href: buttonHref,
      dataset: {},
      classList: { contains: (cls) => withVideoClass && cls === 'unit-item-video' }
    },
    lessons,
    itemData
  };
}

// --- Issue 3: loaded sub-lesson truth must outrank stale button/title probes ---
test('multi-part reading item เนื้อหา (2): duration-0 sub-lessons are NOT video even with stale video button/class', () => {
  const row = fakeRow({
    buttonText: 'ดูคลิป (2)',
    withVideoClass: true,
    lessons: [
      { lessonid: 1, duration: 0, lesson_link: '/topic/9/lesson/1', title: 'เนื้อหา (2) - หน้า 1' },
      { lessonid: 2, duration: 0, lesson_link: '/topic/9/lesson/2', title: 'เนื้อหา (2) - หน้า 2' }
    ],
    itemData: { title: 'เนื้อหา (2)' }
  });
  assert.equal(isVideoItem(row), false, 'doc sub-items (duration 0) must stay in Phase 1, not Phase 2 video queue');
});

test('loaded video sub-lessons still classify as video regardless of doc-like button text', () => {
  const row = fakeRow({
    buttonText: 'เริ่มทำ',
    lessons: [{ lessonid: 1, duration: 240, lesson_link: '/lesson/1', title: 'บทเรียน' }],
    itemData: { title: 'บทเรียน' }
  });
  assert.equal(isVideoItem(row), true);
});

// --- isRowCompleted: upstream truth over stale button text ---
const rowStart = appSource.indexOf('function isRowCompleted');
const rowEnd = appSource.indexOf('stopAllCourseButton.addEventListener', rowStart);
assert.ok(rowStart >= 0 && rowEnd > rowStart, 'isRowCompleted must exist in public/app.js');
const rowCode = appSource.slice(rowStart, rowEnd);
const { isRowCompleted } = new Function('isVideoLink',
  `${rowCode}; return { isRowCompleted };`)(() => false);

test('isRowCompleted: doc row with incomplete upstream lessons is NOT completed despite ✓ อ่านแล้ว text', () => {
  const row = fakeRow({
    buttonText: '✓ อ่านแล้ว (100%)',
    lessons: [{ lessonid: 1, duration: 0, percent: 0 }]
  });
  row.actionButton.textContent = '✓ อ่านแล้ว (100%)';
  assert.equal(isRowCompleted(row), false);
});

test('isRowCompleted: upstream-complete lessons win over stale actionable text', () => {
  const row = fakeRow({
    buttonText: 'เริ่มทำ',
    lessons: [{ lessonid: 1, duration: 0, percent: 100 }]
  });
  assert.equal(isRowCompleted(row), true);
});

test('isRowCompleted: scored quiz text still counts when no lessons are loaded', () => {
  const row = fakeRow({ buttonText: 'ได้ 10 คะแนน · เริ่มทำ', lessons: [], itemData: { item_type: 'Q' } });
  assert.equal(isRowCompleted(row), true);
});

// --- Issue 3: fast real sync for documents in completeOneLesson ---
const lessonStart = appSource.indexOf('async function completeOneLesson');
const lessonEnd = appSource.indexOf('// Find preceding incomplete content rows', lessonStart);
assert.ok(lessonStart >= 0 && lessonEnd > lessonStart, 'completeOneLesson must exist in public/app.js');
const lessonCode = appSource.slice(lessonStart, lessonEnd);

function makeCompleter({ beatResult, beatError } = {}) {
  const calls = { delays: [], beats: [] };
  const fakeDelay = async (ms) => { calls.delays.push(ms); };
  const fakeBeat = async (itemId, payload, options) => {
    calls.beats.push({ itemId, payload, options });
    if (beatError) throw beatError;
    return beatResult;
  };
  const zeroProgressError = (raw) => { const e = new Error('zero progress'); e.zeroProgress = true; e.rawResult = raw; return e; };
  const completeOneLesson = new Function(
    'postLessonHeartbeatStep', 'delay', 'zeroProgressError', 'isVideoLink',
    `${lessonCode}; return completeOneLesson;`
  )(fakeBeat, fakeDelay, zeroProgressError, () => false);
  return { completeOneLesson, calls };
}

test('doc lesson: waits 3-5s reading dwell, then one real beat bypassing GlobalStepQueue', async () => {
  const { completeOneLesson, calls } = makeCompleter({ beatResult: { percent: 100 } });
  const btn = { textContent: '' };
  const result = await completeOneLesson(btn, 123, 'rec1', { lessonid: 9, duration: 0 }, 1, 1);
  assert.equal(result.percent, 100);
  assert.equal(calls.beats.length, 1, 'exactly one real upstream beat');
  assert.equal(calls.beats[0].payload.lessonid, 9);
  assert.equal(calls.beats[0].payload.skipGlobalQueue, true, 'doc beats must bypass the video GlobalStepQueue');
  assert.equal(calls.delays.length, 1, 'one reading dwell before the beat');
  assert.ok(calls.delays[0] >= 3000 && calls.delays[0] <= 5000, `reading delay ${calls.delays[0]}ms must be within 3-5s`);
});

test('doc lesson: beat without upstream-complete evidence throws zero-progress (no false green)', async () => {
  const { completeOneLesson } = makeCompleter({ beatResult: { success: true } });
  const btn = { textContent: '' };
  await assert.rejects(
    completeOneLesson(btn, 123, 'rec1', { lessonid: 9, duration: 0, percent: 0 }, 1, 1),
    (e) => e.zeroProgress === true
  );
});

test('doc lesson: upstream is_read=Y acknowledgment counts as complete even without percent', async () => {
  const { completeOneLesson } = makeCompleter({ beatResult: { is_read: 'Y' } });
  const btn = { textContent: '' };
  const result = await completeOneLesson(btn, 123, 'rec1', { lessonid: 9, duration: 0 }, 1, 1);
  assert.equal(result.is_read, 'Y');
});