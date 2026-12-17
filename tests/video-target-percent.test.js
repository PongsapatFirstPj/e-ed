// Test for video target percentage selector (60% vs 100%)
const { test } = require('node:test');
const assert = require('node:assert');

// Simulate the video completion logic with target percentage
async function simulateVideoCompletionWithTarget(duration, targetPercent = 100) {
  let currentProgress = 0;
  const steps = [];
  const stepDelay = 10; // 10 seconds per step for simulation

  // If target is 0%, stop immediately
  if (targetPercent <= 0) {
    return {
      totalSteps: 0,
      finalProgress: 0,
      targetPercent,
      stoppedEarly: true
    };
  }

  while (currentProgress < duration && currentProgress < (duration * (targetPercent / 100))) {
    const stepSize = Math.min(stepDelay, duration - currentProgress);
    currentProgress += stepSize;
    steps.push({
      progress: Math.min(100, Math.floor((currentProgress / duration) * 100)),
      stepSize,
      targetPercent
    });
  }

  return {
    totalSteps: steps.length,
    finalProgress: steps[steps.length - 1]?.progress || 0,
    targetPercent,
    stoppedEarly: steps[steps.length - 1]?.progress < 100
  };
}

test('video completion stops at 60% when targetPercent is 60', async () => {
  const result = await simulateVideoCompletionWithTarget(100, 60);

  assert.strictEqual(result.targetPercent, 60, 'Target percent should be 60');
  assert.ok(result.stoppedEarly, 'Should stop early when target is 60%');
  assert.ok(result.finalProgress < 100, 'Final progress should be less than 100%');
  assert.ok(result.finalProgress >= 60, 'Final progress should be at least 60%');
});

test('video completion reaches 100% when targetPercent is 100', async () => {
  const result = await simulateVideoCompletionWithTarget(100, 100);

  assert.strictEqual(result.targetPercent, 100, 'Target percent should be 100');
  assert.ok(!result.stoppedEarly, 'Should not stop early when target is 100%');
  assert.strictEqual(result.finalProgress, 100, 'Final progress should be 100%');
});

test('video completion handles 0% target correctly', async () => {
  const result = await simulateVideoCompletionWithTarget(100, 0);

  assert.strictEqual(result.targetPercent, 0, 'Target percent should be 0');
  assert.ok(result.stoppedEarly, 'Should stop immediately with 0% target');
  assert.strictEqual(result.finalProgress, 0, 'Final progress should be 0%');
});

test('video completion handles 50% target correctly', async () => {
  const result = await simulateVideoCompletionWithTarget(200, 50);

  assert.strictEqual(result.targetPercent, 50, 'Target percent should be 50');
  assert.ok(result.stoppedEarly, 'Should stop early when target is 50%');
  assert.ok(result.finalProgress < 100, 'Final progress should be less than 100%');
  assert.ok(result.finalProgress >= 50, 'Final progress should be at least 50%');
});
