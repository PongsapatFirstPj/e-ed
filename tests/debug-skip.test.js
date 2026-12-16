// Debug test for skip logic
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('debug: trace skip state', () => {
  // Reset state manually (simulate the helpers)
  let skipCurrentCourse = false;
  let currentBatchCard = null;
  const skippedBatchCards = new Set();

  function setCurrentBatchCard(card) {
    currentBatchCard = card || null;
    skipCurrentCourse = false; // Reset skip flag for the new card
  }

  function requestSkipCurrentCourse() {
    if (currentBatchCard) skippedBatchCards.add(currentBatchCard);
    skipCurrentCourse = true;
  }

  function wasBatchCourseSkipped(card) {
    return !!card && skippedBatchCards.has(card);
  }

  function resetBatchSkipState() {
    skipCurrentCourse = false;
    currentBatchCard = null;
    skippedBatchCards.clear();
  }

  const a = { courseData: { module_code: 'A' } };
  const b = { courseData: { module_code: 'B' } };

  console.log('After resetBatchSkipState:');
  console.log('  skipCurrentCourse:', skipCurrentCourse);
  console.log('  currentBatchCard:', currentBatchCard);
  console.log('  skippedBatchCards size:', skippedBatchCards.size);

  setCurrentBatchCard(a);
  console.log('After setCurrentBatchCard(a):');
  console.log('  skipCurrentCourse:', skipCurrentCourse);
  console.log('  currentBatchCard:', currentBatchCard);
  console.log('  wasBatchCourseSkipped(a):', wasBatchCourseSkipped(a));
  console.log('  wasBatchCourseSkipped(b):', wasBatchCourseSkipped(b));

  requestSkipCurrentCourse();
  console.log('After requestSkipCurrentCourse():');
  console.log('  skipCurrentCourse:', skipCurrentCourse);
  console.log('  currentBatchCard:', currentBatchCard);
  console.log('  wasBatchCourseSkipped(a):', wasBatchCourseSkipped(a));
  console.log('  wasBatchCourseSkipped(b):', wasBatchCourseSkipped(b));

  setCurrentBatchCard(b);
  console.log('After setCurrentBatchCard(b):');
  console.log('  skipCurrentCourse:', skipCurrentCourse);
  console.log('  currentBatchCard:', currentBatchCard);
  console.log('  wasBatchCourseSkipped(a):', wasBatchCourseSkipped(a));
  console.log('  wasBatchCourseSkipped(b):', wasBatchCourseSkipped(b));

  console.log('skippedBatchCards contents:', Array.from(skippedBatchCards));
});
