// Video classification tests for runCurrentCourseQueue({ filter: 'video-only' }).
// The classifier lives in browser code (public/app.js), so these tests extract
// the self-contained isVideoLink/isVideoItem block and evaluate it directly.
// Proven bug: a Thai-titled item whose button says "ดูคลิป (3)" (title contains
// no "video", lesson_link has no video markers, but sub-lessons have
// duration > 0) was skipped by Phase 2 because detection was URL-only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const start = appSource.indexOf('// === Video classification');
const end = appSource.indexOf('// Completed items persistence');
assert.ok(start >= 0 && end > start, 'video classification block must exist in public/app.js');
const block = appSource.slice(start, end);
const { isVideoLink, isVideoItem } = new Function(`${block}; return { isVideoLink, isVideoItem };`)();

// lessons: null = sub-lessons NOT loaded yet (button/metadata fallback applies);
// lessons: []  = loaded but empty (authoritative "no video" — see phase2-routing).
function fakeRow({ buttonText = '', lessons = null, itemData = {}, isQuiz, href = '', dataset, withVideoClass = false } = {}) {
  const row = {
    actionButton: {
      textContent: buttonText,
      href,
      dataset: dataset || {},
      classList: { contains: (cls) => withVideoClass && cls === 'unit-item-video' }
    },
    lessons,
    itemData
  };
  if (isQuiz !== undefined) row.isQuiz = isQuiz;
  return row;
}

// The exact proven case: Thai title "สื่อประกอบการสอนสารสนเทศ...", button
// "ดูคลิป (3)", no "video" anywhere in title/URL, lessons carry duration > 0.
test('proven case: Thai-titled row, button "ดูคลิป (3)", duration>0 lessons, no video markers -> video', () => {
  const row = fakeRow({
    buttonText: 'ดูคลิป (3)',
    lessons: [
      { lesson_link: '/lesson/101', duration: 299 },
      { lesson_link: '/lesson/102', duration: 300 },
      { lesson_link: '/lesson/103', duration: 282 }
    ],
    itemData: { title: 'สื่อประกอบการสอนสารสนเทศและระบบการจัดการเนื้อหาเว็บไซด์ (3)' }
  });
  assert.equal(isVideoItem(row), true);
});

test('button label alone classifies as video (even with no lessons/duration)', () => {
  for (const label of ['ดูคลิป (3)', 'ดูคลิป', 'ดูทั้งหมด (3 คลิป)', 'กำลังดู 1/3 (45%)...', 'ดูครบแล้ว (100%)', '✓ ดูครบแล้ว (2/2)']) {
    assert.equal(isVideoItem(fakeRow({ buttonText: label })), true, `"${label}" must be video`);
  }
});

test('document/quiz button labels are NOT video', () => {
  for (const label of ['เริ่มทำ', 'เริ่มทำ (2 รายการ)', '✓ อ่านแล้ว (100%)', '✓ เสร็จสิ้น (2/2)', 'ได้ 10 คะแนน (ทำซ้ำ)', 'ลองใหม่']) {
    assert.equal(isVideoItem(fakeRow({ buttonText: label })), false, `"${label}" must not be video`);
  }
});

test('lesson duration > 0 alone classifies as video (no button text)', () => {
  const row = fakeRow({ buttonText: 'เริ่มทำ', lessons: [{ lesson_link: '/x', duration: 240 }] });
  assert.equal(isVideoItem(row), true);
});

test('lesson video URL alone classifies as video', () => {
  for (const link of ['https://youtube.com/watch?v=abc', 'https://youtu.be/abc', 'https://cdn.example.com/a.mp4', 'https://cdn.example.com/a.m3u8?token=1', 'https://cdn.example.com/stream/123']) {
    const row = fakeRow({ buttonText: 'เริ่มทำ', lessons: [{ lesson_link: link, duration: 0 }] });
    assert.equal(isVideoItem(row), true, `${link} must be video`);
  }
});

test('item metadata: duration>0, type=video, is_video=Y each classify as video', () => {
  assert.equal(isVideoItem(fakeRow({ itemData: { duration: 300 } })), true);
  assert.equal(isVideoItem(fakeRow({ itemData: { type: 'video' } })), true);
  assert.equal(isVideoItem(fakeRow({ itemData: { is_video: 'Y' } })), true);
  assert.equal(isVideoItem(fakeRow({ itemData: { is_video: true } })), true);
});

test('unit-item-video class and dataset.video mark a row as video', () => {
  assert.equal(isVideoItem(fakeRow({ buttonText: 'เริ่มทำ', withVideoClass: true })), true);
  assert.equal(isVideoItem(fakeRow({ buttonText: 'เริ่มทำ', dataset: { video: 'true' } })), true);
});

test('Thai title mentioning คลิป/วิดีโอ classifies as video; plain Thai doc title does not', () => {
  assert.equal(isVideoItem(fakeRow({ itemData: { title: 'คลิปแนะนำบทที่ 1' } })), true);
  assert.equal(isVideoItem(fakeRow({ itemData: { title: 'เอกสารประกอบการสอน บทที่ 1' } })), false);
});

test('quiz rows are never videos (isQuiz / item_type Q), even with video-ish text', () => {
  assert.equal(isVideoItem(fakeRow({ buttonText: 'ดูคลิป', isQuiz: true })), false);
  assert.equal(isVideoItem(fakeRow({ buttonText: 'ดูคลิป', itemData: { item_type: 'Q' } })), false);
});

test('row without actionButton still classifies via lessons/metadata', () => {
  const row = { lessons: [{ lesson_link: null, duration: 180 }], itemData: {} };
  assert.equal(isVideoItem(row), true);
  const docRow = { lessons: [{ lesson_link: null, duration: 0 }], itemData: { title: 'เอกสารบทที่ 2' } };
  assert.equal(isVideoItem(docRow), false);
});

test('isVideoLink string contract preserved (existing callers)', () => {
  assert.equal(isVideoLink('https://youtube.com/watch?v=1'), true);
  assert.equal(isVideoLink('https://example.com/file.mp4'), true);
  assert.equal(isVideoLink('/subject/1/topic/2/lesson'), false);
  assert.equal(isVideoLink(null), false);
  assert.equal(isVideoLink(''), false);
});

test('isVideoLink lesson-object contract: duration>0 wins over plain link', () => {
  assert.equal(isVideoLink({ lesson_link: '/lesson/9', duration: 299 }), true);
  assert.equal(isVideoLink({ lesson_link: '/lesson/9', duration: 0 }), false);
});

test('completed doc row (✓ อ่านแล้ว) is not reclassified as video by title fallback', () => {
  const row = fakeRow({ buttonText: '✓ อ่านแล้ว (100%)', lessons: [{ lesson_link: '/doc', duration: 0 }], itemData: { title: 'สรุปเนื้อหา' } });
  assert.equal(isVideoItem(row), false);
});
