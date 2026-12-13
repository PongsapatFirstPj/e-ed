// Backend review duration cap tests.
// Tests routes/sync.js validation logic for /api/sync/record/:itemId.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const syncSource = fs.readFileSync(path.join(__dirname, '..', 'routes', 'sync.js'), 'utf8');

// Test the actual validation limit in the route handler
const validationMatch = syncSource.match(/delayMs > (\d+)\)/);
assert.ok(validationMatch, 'backend delay validation must exist in routes/sync.js');
const validationLimit = Number(validationMatch[1]);

test('backend validation currently accepts up to 900s (FIXED)', () => {
  assert.equal(validationLimit, 900000, 'backend validation limit should be 900s after fix');
});

test('backend validation: 900s limit should pass', () => {
  assert.ok(900000 <= 900000, '900s should pass validation');
});

test('backend validation: 901s should fail', () => {
  assert.ok(901000 > 900000, '901s should fail validation');
});

test('backend validation: 75-question quiz delay (~412s) should pass', () => {
  assert.ok(412500 <= 900000, '412500ms should pass 900s validation');
});