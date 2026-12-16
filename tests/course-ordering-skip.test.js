// Course ordering (defer English / >60-item courses) + "ข้ามวิชานี้" skip tests.
// Extracts the self-contained helpers from public/app.js (same pattern as
// video-detection.test.js) so the production logic itself is exercised.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const htmlSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const cssSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');

const blockStart = appSource.indexOf('// === Batch course ordering and skip helpers (self-contained) ===');
const blockEnd = appSource.indexOf('let username = savedAuth', blockStart);
assert.ok(blockStart >= 0 && blockEnd > blockStart, 'batch ordering/skip helper block must exist in public/app.js');
const block = appSource.slice(blockStart, blockEnd);
const helpers = new Function(
  `${block}; return {
    getCourseTitleText, getCourseItemCount, isDeferredBatchCourse,
    partitionBatchCourses, requestSkipCurrentCourse, isBatchCourseCancelled,
    setCurrentBatchCard, clearCurrentBatchCard, wasBatchCourseSkipped,
    resetBatchSkipState, getSkipCurrentCourse: () => skipCurrentCourse,
    getCurrentBatchCard: () => currentBatchCard,
  };`
)();
const {
  getCourseItemCount, isDeferredBatchCourse, partitionBatchCourses,
  requestSkipCurrentCourse, isBatchCourseCancelled, setCurrentBatchCard,
  clearCurrentBatchCard, wasBatchCourseSkipped, resetBatchSkipState,
} = helpers;

const card = (courseData) => ({ courseData, progressValue: { textContent: '' } });
const codes = (cards) => cards.map((c) => c.courseData.module_code);

test('ordering: standard courses first, English courses last, relative order preserved', () => {
  const cards = [
    card({ module_code: 'ENG101', subject_th: 'ภาษาอังกฤษ' }),
    card({ module_code: 'MATH101', subject_th: 'คณิตศาสตร์' }),
    card({ module_code: 'SCI201', subject_th: 'วิทยาศาสตร์' }),
    card({ module_code: 'ENG102', subject_th: 'ภาษาอังกฤษเพื่อการสื่อสาร' }),
    card({ module_code: 'HIS101', subject_th: 'ประวัติศาสตร์' }),
  ];
  const { standardCourses, deferredCourses, orderedCourses } = partitionBatchCourses(cards);
  assert.deepEqual(codes(standardCourses), ['MATH101', 'SCI201', 'HIS101']);
  assert.deepEqual(codes(deferredCourses), ['ENG101', 'ENG102']);
  assert.deepEqual(codes(orderedCourses), ['MATH101', 'SCI201', 'HIS101', 'ENG101', 'ENG102']);
});

test('ordering: English detection is case-insensitive and checks all title fields', () => {
  assert.equal(isDeferredBatchCourse(card({ subject_en: 'English for Engineers' })), true);
  assert.equal(isDeferredBatchCourse(card({ name: 'english conversation' })), true);
  assert.equal(isDeferredBatchCourse(card({ name_th: 'วิชาภาษาอังกฤษพื้นฐาน' })), true);
  assert.equal(isDeferredBatchCourse(card({ subject_th: 'คณิตศาสตร์', name_th: 'Mathematics' })), false);
});

test('ordering: >60 items deferred, exactly 60 stays standard (item_count / total_items / items array)', () => {
  assert.equal(isDeferredBatchCourse(card({ subject_th: 'คณิตศาสตร์', item_count: 75 })), true);
  assert.equal(isDeferredBatchCourse(card({ subject_th: 'คณิตศาสตร์', item_count: 60 })), false);
  assert.equal(isDeferredBatchCourse(card({ subject_th: 'คณิตศาสตร์', total_items: 61 })), true);
  assert.equal(isDeferredBatchCourse(card({ subject_th: 'คณิตศาสตร์', total_items: '75' })), true);
  assert.equal(isDeferredBatchCourse(card({ subject_th: 'คณิตศาสตร์', items: Array.from({ length: 61 }) })), true);
  assert.equal(isDeferredBatchCourse(card({ subject_th: 'คณิตศาสตร์', items: Array.from({ length: 60 }) })), false);
  assert.equal(getCourseItemCount(card({ item_count: 75 })), 75);
  assert.equal(getCourseItemCount(card({})), 0);
});

test('ordering: heavy non-English course is deferred after all standard courses', () => {
  const cards = [
    card({ module_code: 'BIG101', subject_th: 'ฟิสิกส์', item_count: 90 }),
    card({ module_code: 'MATH101', subject_th: 'คณิตศาสตร์', item_count: 10 }),
    card({ module_code: 'ENG101', subject_th: 'ภาษาอังกฤษ', item_count: 5 }),
  ];
  const { orderedCourses } = partitionBatchCourses(cards);
  assert.deepEqual(codes(orderedCourses), ['MATH101', 'BIG101', 'ENG101']);
});

test('skip: requestSkipCurrentCourse cancels only the active course, not the next one', () => {
  resetBatchSkipState();
  const a = card({ module_code: 'A' });
  const b = card({ module_code: 'B' });
  setCurrentBatchCard(a);
  requestSkipCurrentCourse();
  assert.equal(helpers.getSkipCurrentCourse(), true, 'skipCurrentCourse flag must be set');
  assert.equal(isBatchCourseCancelled(a, false), true);
  assert.equal(isBatchCourseCancelled(b, false), false, 'next course must NOT be cancelled');
  assert.equal(wasBatchCourseSkipped(a), true);
  assert.equal(wasBatchCourseSkipped(b), false);
});

test('skip: Phase 1 loop aborts active course mid-loop and advances to the next course', async () => {
  resetBatchSkipState();
  const a = card({ module_code: 'A' });
  const b = card({ module_code: 'B' });
  const processed = [];
  const skipped = [];
  
  // Mirrors production contract: queue receives isCancelled bound to its card.
  const fakeQueue = async (current, onSecondItem) => {
    for (let i = 1; i <= 3; i++) {
      if (isBatchCourseCancelled(current, false)) return 'aborted';
      processed.push(`${current.courseData.module_code}:${i}`);
      if (i === 2 && onSecondItem) onSecondItem();
    }
    return 'done';
  };
  
  // Test A: should skip on second item
  setCurrentBatchCard(a);
  const outcomeA = await fakeQueue(a, () => requestSkipCurrentCourse());
  if (wasBatchCourseSkipped(a)) {
    skipped.push(a.courseData.module_code);
  } else {
    assert.equal(outcomeA, 'done');
  }
  clearCurrentBatchCard(a);
  
  // Test B: should run normally (no skip triggered)
  setCurrentBatchCard(b);
  const outcomeB = await fakeQueue(b, () => {}); // No skip callback
  if (wasBatchCourseSkipped(b)) {
    skipped.push(b.courseData.module_code);
  } else {
    assert.equal(outcomeB, 'done');
  }
  clearCurrentBatchCard(b);
  
  assert.deepEqual(skipped, ['A'], 'only course A is skipped');
  assert.deepEqual(processed, ['A:1', 'A:2', 'B:1', 'B:2', 'B:3'], 'A stops after skip, B runs fully');
  assert.equal(helpers.getSkipCurrentCourse(), false, 'flag reset before next course');
});

test('skip: works in Phase 2 context too (cancelled callback bound per course)', async () => {
  resetBatchSkipState();
  const c = card({ module_code: 'C' });
  const d = card({ module_code: 'D' });
  setCurrentBatchCard(c);
  requestSkipCurrentCourse();
  // Phase 2 task for C sees cancellation; D (queued behind) does not.
  assert.equal(isBatchCourseCancelled(c, false), true);
  assert.equal(isBatchCourseCancelled(d, false), false);
  clearCurrentBatchCard(c);
  setCurrentBatchCard(d);
  assert.equal(isBatchCourseCancelled(d, false), false, 'D can run after C was skipped');
});

test('skip: resetBatchSkipState clears flag, current card and skipped set', () => {
  const a = card({ module_code: 'A' });
  setCurrentBatchCard(a);
  requestSkipCurrentCourse();
  resetBatchSkipState();
  assert.equal(helpers.getSkipCurrentCourse(), false);
  assert.equal(helpers.getCurrentBatchCard(), null);
  assert.equal(wasBatchCourseSkipped(a), false);
  assert.equal(isBatchCourseCancelled(a, false), false);
});

test('source wiring: skip button exists in HTML, is styled, and is wired in app.js', () => {
  assert.ok(htmlSource.includes('id="skip-current-course-btn"'), 'skip button must exist in index.html');
  assert.ok(htmlSource.includes('ข้ามวิชานี้'), 'skip button label must be ข้ามวิชานี้');
  assert.ok(cssSource.includes('.global-batch-skip'), 'skip button must have floating style in style.css');
  assert.ok(appSource.includes("skipCurrentCourseButton.addEventListener('click'"), 'skip click handler must be wired');
  assert.ok(appSource.includes('let skipCurrentCourse = false;'), 'skipCurrentCourse must be a module-level flag');
  assert.ok(
    appSource.includes('กำลังทำชุดวิชาภาษาอังกฤษ / >60 ข้อ (ลำดับท้ายสุด)'),
    'deferred-courses banner text must be present'
  );
  assert.ok(appSource.includes('partitionBatchCourses'), 'runAllCoursesInParallel must use partitionBatchCourses');
});
