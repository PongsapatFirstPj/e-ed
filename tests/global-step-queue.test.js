// Test for globalStepQueue initialization to prevent ReferenceError
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

test('globalStepQueue is uncommented and initialized at module level', () => {
  // Check that there is an uncommented line defining globalStepQueue
  const lines = appSource.split('\n');
  const hasActiveDefinition = lines.some((line) => {
    const trimmed = line.trim();
    return trimmed.startsWith('const globalStepQueue = new GlobalStepQueue') &&
           !trimmed.startsWith('// const globalStepQueue = new GlobalStepQueue');
  });
  assert.ok(hasActiveDefinition, 'globalStepQueue must be actively defined and not commented out');
});

test('GlobalStepQueue class is defined', () => {
  assert.ok(appSource.includes('class GlobalStepQueue'), 'GlobalStepQueue class must exist');
});

test('GlobalStepQueue has acquire() method', () => {
  assert.ok(appSource.includes('async acquire()'), 'GlobalStepQueue must have acquire() method');
});

test('GlobalStepQueue has release() method', () => {
  assert.ok(appSource.includes('release()'), 'GlobalStepQueue must have release() method');
});

test('GlobalStepQueue has getStatus() method', () => {
  assert.ok(appSource.includes('getStatus()'), 'GlobalStepQueue must have getStatus() method');
});
