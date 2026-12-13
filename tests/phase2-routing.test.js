// Phase 2 video routing tests.
// Tests that documents (duration=0, no video sub-lessons) are NOT routed to Phase 2.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// Extract isVideoItem function from public/app.js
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

test('เนื้อหา (2) with duration=0 sub-lessons is NOT a video (should go to Phase 1)', () => {
  const row = fakeRow({
    buttonText: 'เนื้อหา (2)',
    buttonHref: '/topic/9',
    lessons: [
      { lessonid: 1, duration: 0, lesson_link: '/topic/9/lesson/1', title: 'เนื้อหา (2) - หน้า 1' },
      { lessonid: 2, duration: 0, lesson_link: '/topic/9/lesson/2', title: 'เนื้อหา (2) - หน้า 2' }
    ],
    itemData: { title: 'เนื้อหา (2)', item_type: 'R' }
  });
  assert.equal(isVideoItem(row), false, 'เนื้อหา (2) with duration=0 sub-lessons must NOT be routed to Phase 2 video queue');
});

test('คำอธิบายรายวิชา with duration=0 is NOT a video', () => {
  const row = fakeRow({
    buttonText: 'คำอธิบายรายวิชา',
    buttonHref: '/topic/1',
    lessons: [
      { lessonid: 1, duration: 0, lesson_link: '/topic/1/lesson/1', title: 'คำอธิบายรายวิชา' }
    ],
    itemData: { title: 'คำอธิบายรายวิชา', item_type: 'R' }
  });
  assert.equal(isVideoItem(row), false, 'คำอธิบายรายวิชา with duration=0 must NOT be routed to Phase 2 video queue');
});

test('Course Syllabus with no video sub-lessons is NOT a video', () => {
  const row = fakeRow({
    buttonText: 'Course Syllabus',
    buttonHref: '/topic/2',
    lessons: [
      { lessonid: 1, duration: 0, lesson_link: '/topic/2/lesson/1', title: 'Course Syllabus' }
    ],
    itemData: { title: 'Course Syllabus', item_type: 'R' }
  });
  assert.equal(isVideoItem(row), false, 'Course Syllabus with duration=0 must NOT be routed to Phase 2 video queue');
});

test('video lesson with duration>0 sub-lessons IS a video (should go to Phase 2)', () => {
  const row = fakeRow({
    buttonText: 'บทเรียน',
    buttonHref: '/topic/3',
    lessons: [
      { lessonid: 1, duration: 300, lesson_link: '/topic/3/lesson/1', title: 'บทเรียน' }
    ],
    itemData: { title: 'บทเรียน', item_type: 'V' }
  });
  assert.equal(isVideoItem(row), true, 'video lesson with duration>0 must be routed to Phase 2 video queue');
});

test('mixed sub-lessons: if ANY has duration>0, it IS a video', () => {
  const row = fakeRow({
    buttonText: 'Mixed Content',
    buttonHref: '/topic/4',
    lessons: [
      { lessonid: 1, duration: 0, lesson_link: '/topic/4/lesson/1', title: 'Reading' },
      { lessonid: 2, duration: 600, lesson_link: '/topic/4/lesson/2', title: 'Video Clip' }
    ],
    itemData: { title: 'Mixed Content', item_type: 'M' }
  });
  assert.equal(isVideoItem(row), true, 'mixed content with any video sub-lesson must be routed to Phase 2 video queue');
});

test('empty lessons list with video button text is NOT a video (FIXED: no loaded evidence)', () => {
  const row = fakeRow({
    buttonText: 'ดูคลิป (3)',
    buttonHref: '',
    lessons: [],
    itemData: { title: 'Unknown', item_type: '?' }
  });
  assert.equal(isVideoItem(row), false, 'empty lessons list with video button text must NOT be routed to Phase 2 without loaded evidence');
});

test('video class on button but no duration>0 sub-lessons is NOT a video (FIXED)', () => {
  const row = fakeRow({
    buttonText: 'เนื้อหา (2)',
    buttonHref: '/topic/9',
    lessons: [
      { lessonid: 1, duration: 0, lesson_link: '/topic/9/lesson/1', title: 'เนือหา (2) - หน้า 1' }
    ],
    itemData: { title: 'เนื้อหา (2)', item_type: 'R' },
    withVideoClass: true
  });
  assert.equal(isVideoItem(row), false, 'video button class alone is not enough; loaded lessons with duration>0 required');
});