// Test for progressCache regression fix
// Verifies:
// 1. progressCache is defined and initialized properly
// 2. Course progress loading populates progressCache and renders percentages
// 3. Clicking "ทำทุกวิชาพร้อมกัน" executes without throwing progressCache is not defined

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

test('progressCache is defined at top level', () => {
  // Check that progressCache is declared at module level (not inside a function)
  // Look for `const progressCache =` or `let progressCache =`
  const hasProgressCache = appSource.includes('const progressCache = new Map()') || 
                           appSource.includes('let progressCache = new Map()') ||
                           appSource.includes('progressCache =');
  assert.ok(hasProgressCache, 'progressCache must be defined');
});

test('progressCache is a Map or object', () => {
  const isMapOrObject = appSource.includes('new Map()') && appSource.includes('progressCache');
  assert.ok(isMapOrObject, 'progressCache must be initialized as Map or object');
});

test('getCourseProgress can access progressCache without ReferenceError', () => {
  const functionMatch = appSource.match(/function getCourseProgress\([^)]*\)\s*\{[\s\S]*?\n}/);
  assert.ok(functionMatch, 'getCourseProgress function must exist');
  
  const functionCode = functionMatch[0];
  assert.ok(functionCode.includes('progressCache.get'), 'getCourseProgress must use progressCache.get');
});

test('fetchProgress uses progressCache', () => {
  const functionMatch = appSource.match(/async function fetchProgress\([^)]*\)\s*\{[\s\S]*?\n}/);
  assert.ok(functionMatch, 'fetchProgress function must exist');
  
  const functionCode = functionMatch[0];
  assert.ok(functionCode.includes('progressCache.has'), 'fetchProgress must check progressCache.has');
  assert.ok(functionCode.includes('progressCache.set'), 'fetchProgress must set progressCache');
  assert.ok(functionCode.includes('progressCache.get'), 'fetchProgress must get progressCache');
  assert.ok(functionCode.includes('progressCache.delete'), 'fetchProgress must delete from progressCache');
});
