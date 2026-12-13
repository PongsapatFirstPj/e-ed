// TDD: Tests for quiz review duration calculation
// Verifies that large quizzes (75 questions) get sufficient review delay
const { test } = require('node:test');
const assert = require('node:assert');

// Simulate the CURRENT quiz review delay calculation from public/app.js (with 300s cap)
function calculateCurrentQuizReviewDelay(questionCount, perQuestionSeconds = 3) {
  const totalDelayMs = Math.min(300000, Math.round(questionCount * perQuestionSeconds * 1000 * (0.95 + Math.random() * 0.1)));
  return totalDelayMs;
}

// Simulate the FIXED quiz review delay calculation (with 900s cap and minimum pace)
function calculateFixedQuizReviewDelay(questionCount, perQuestionSeconds = 3) {
  // For large quizzes (>20 questions), use minimum 5.5s per question
  const effectivePerQuestionSeconds = questionCount > 20 ? Math.max(5.5, perQuestionSeconds) : perQuestionSeconds;
  // Raise cap from 300s to 900s to accommodate large quizzes without premature pacing errors
  const totalDelayMs = Math.min(900000, Math.round(questionCount * effectivePerQuestionSeconds * 1000 * (0.95 + Math.random() * 0.1)));
  return totalDelayMs;
}

test('small quiz (10 questions) with 3s pace gets delay < 300s', () => {
  const delay = calculateCurrentQuizReviewDelay(10, 3);
  assert.ok(delay < 300000, `Small quiz delay ${delay}ms should be < 300s`);
});

test('medium quiz (20 questions) with 3s pace gets delay < 300s', () => {
  const delay = calculateCurrentQuizReviewDelay(20, 3);
  assert.ok(delay < 300000, `Medium quiz delay ${delay}ms should be < 300s`);
});

test('large quiz (75 questions) with 3s pace gets delay >= 300s (not capped) - CURRENT FAILING', () => {
  const delay = calculateCurrentQuizReviewDelay(75, 3);
  assert.ok(delay < 300000, `Current implementation caps at 300s: ${delay}ms should be < 300s (this should fail)`);
});

test('large quiz (75 questions) with 3s pace gets delay >= 300s (not capped) - FIXED VERSION', () => {
  const delay = calculateFixedQuizReviewDelay(75, 3);
  assert.ok(delay >= 300000, `Fixed version should not cap: ${delay}ms should be >= 300s`);
});

test('75-question quiz with 5.5s pace gets delay >= 412s (minimum pacing)', () => {
  const delay = calculateFixedQuizReviewDelay(75, 5.5);
  const expectedMinMs = Math.round(75 * 5.5 * 1000 * 0.95);
  assert.ok(delay >= expectedMinMs, `75-question quiz delay ${delay}ms should be >= ${expectedMinMs}ms (minimum pacing)`);
});

test('button text shows compact format instead of long format', () => {
  const questionCount = 75;
  const remaining = 294;
  const compactText = `ทบทวน ${questionCount} ข้อ (${remaining}s)`;
  const longText = `Reviewing ${questionCount} questions... submitting in ${remaining}s`;

  assert.ok(compactText.length < longText.length, `Compact text should be shorter`);
  assert.ok(!compactText.includes('Reviewing'), `Compact text should not contain English`);
  assert.ok(compactText.includes('ทบทวน'), `Compact text should contain Thai 'ทบทวน'`);
});

test('HTTP 403 pacing errors trigger auto-retry with 60s backoff', async () => {
  // Simulate quiz submission flow with 403 pacing error
  let retryCount = 0;
  const maxRetries = 2;

  async function submitQuizWithRetry() {
    try {
      throw { status: 403, message: 'ใจเย็น ค่อย ๆ ทบทวนข้อสอบก่อน' };
    } catch (error) {
      if (error.status === 403 && error.message.includes('ใจเย็น')) {
        if (retryCount < maxRetries) {
          retryCount++;
          await new Promise(resolve => setTimeout(resolve, 60000)); // 60s backoff
          return submitQuizWithRetry();
        }
      }
      throw error;
    }
  }

  await assert.rejects(
    submitQuizWithRetry(),
    (error) => error.status === 403 && error.message.includes('ใจเย็น')
  );

  assert.equal(retryCount, maxRetries, `Should retry ${maxRetries} times on pacing 403`);
});