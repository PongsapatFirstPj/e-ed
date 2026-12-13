// NaN badge fix tests.
// Tests that unloaded multi-part items never render (NaN/NaN) and are never
// treated as complete by isRowCompleted().
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// --- Extract isRowCompleted function ---
const rowStart = appSource.indexOf('function isRowCompleted');
const rowEnd = appSource.indexOf('stopAllCourseButton.addEventListener', rowStart);
assert.ok(rowStart >= 0 && rowEnd > rowStart, 'isRowCompleted must exist in public/app.js');
const rowCode = appSource.slice(rowStart, rowEnd);
const { isRowCompleted } = new Function('isVideoLink',
  `${rowCode}; return { isRowCompleted };`)(() => false);

function fakeRow({ buttonText = '', lessons = [], itemData = {} } = {}) {
  const row = {
    actionButton: {
      textContent: buttonText,
      href: '',
      dataset: {},
      classList: { contains: () => false }
    },
    lessons,
    itemData
  };
  return row;
}

// --- Issue: NaN badge rendering ---
test('multi-part item with parenthesized count (2) and no loaded lessons is NOT complete', () => {
  const row = fakeRow({
    buttonText: '✓ เสร็จสิ้น (NaN/NaN)',
    lessons: [],  // lessons not loaded yet
    itemData: { title: 'เนื้อหา เรื่อง จุลินทรีย์ในอาหาร (2)' }
  });
  assert.equal(isRowCompleted(row), false, 'row with NaN/NaN badge and no loaded lessons must NOT be complete');
});

test('multi-part item with undefined counts is NOT complete', () => {
  const row = fakeRow({
    buttonText: '✓ ดูครบแล้ว (NaN/NaN)',
    lessons: [],
    itemData: { 
      title: 'คลิป VDO เรื่อง ... (2)',
      count_lesson: undefined,
      complete_lesson: undefined
    }
  });
  assert.equal(isRowCompleted(row), false, 'row with undefined counts must NOT be complete');
});

test('row with NaN completed/total is NOT complete', () => {
  const row = fakeRow({
    buttonText: '✓ เสร็จสิ้น (NaN/NaN)',
    lessons: [
      { lessonid: 1, duration: 0, percent: 0 }
    ],
    itemData: { title: 'เนื้อหา (2)' }
  });
  assert.equal(isRowCompleted(row), false, 'row with NaN counts must NOT be complete');
});

test('row with parenthesized title and incomplete lessons is NOT complete', () => {
  const row = fakeRow({
    buttonText: '✓ เสร็จสิ้น (2/2)',
    lessons: [
      { lessonid: 1, duration: 0, percent: 50 },
      { lessonid: 2, duration: 0, percent: 0 }
    ],
    itemData: { title: 'เนื้อหา (2)' }
  });
  assert.equal(isRowCompleted(row), false, 'incomplete lessons must NOT be complete even with green badge text');
});

// --- Multi-part title detection ---
test('title with (2) indicates multi-part even without loaded lessons', () => {
  const row = fakeRow({
    buttonText: '✓ เสร็จสิ้น (100%)',
    lessons: [],
    itemData: { title: 'เนื้อหา เรื่อง จุลินทรีย์ในอาหาร (2)' }
  });
  // Should return false because title indicates multi-part and lessons are not loaded/verified
  assert.equal(isRowCompleted(row), false);
});

test('title with (3) indicates multi-part', () => {
  const row = fakeRow({
    buttonText: '✓ เสร็จสิ้น (100%)',
    lessons: [],
    itemData: { title: 'คลิป VDO (3)' }
  });
  assert.equal(isRowCompleted(row), false);
});

// --- Badge rendering guards (real helper from public/app.js) ---
const badgeBlockStart = appSource.indexOf('// === Video classification and badge helpers');
const badgeBlockEnd = appSource.indexOf('// Completed items persistence');
const { formatCompletionBadge } = new Function(
  `${appSource.slice(badgeBlockStart, badgeBlockEnd)}; return { formatCompletionBadge };`
)();

test('badge rendering: NaN counts produce NO green badge (never bare, never NaN/NaN)', () => {
  const badge = formatCompletionBadge(false, Number(undefined), Number(undefined));
  assert.equal(badge, null, 'unloaded counts must not render a green badge');
});

test('badge rendering: valid counts produce standardized format', () => {
  assert.equal(formatCompletionBadge(false, 2, 2), '✓ อ่านแล้ว (2/2)');
  assert.equal(formatCompletionBadge(true, 2, 2), '✓ ดูครบแล้ว (2/2)');
  assert.equal(formatCompletionBadge(false, 1, 1), '✓ อ่านแล้ว (100%)');
});