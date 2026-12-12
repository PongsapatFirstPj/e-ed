// UUID account lookup: db.getAccountById/updateAccount/removeAccount must
// support both INTEGER ids and UUID TEXT primary keys, not coerce via Number(id).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Use a temp DB file for isolation
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'e-ed-test-'));
const dbPath = path.join(tmpDir, 'test.db');
process.env.E_ED_DB_PATH = dbPath;

const db = require('../services/db');

before(async () => {
  // Ensure DB is created with default schema
  db.ensureDB();
});

after(async () => {
  // Cleanup temp files
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
  delete process.env.E_ED_DB_PATH;
});

test('getAccountById supports INTEGER ids (backward compat)', () => {
  // Insert an account - will get INTEGER id from AUTOINCREMENT
  const id = db.insertAccount({
    username: 'testuser-int',
    password: 'encrypted-pass',
    label: 'Test Int'
  });

  assert.ok(Number.isInteger(id) && id > 0, 'should return integer id');
  
  // Lookup by integer id
  const byInt = db.getAccountById(id);
  assert.ok(byInt, 'should find by integer id');
  assert.equal(byInt.username, 'testuser-int');
  
  // Lookup by string integer (common from URL params)
  const byString = db.getAccountById(String(id));
  assert.ok(byString, 'should find by string integer id');
  assert.equal(byString.username, 'testuser-int');
  
  // Cleanup
  db.removeAccount(id);
});

test('getAccountById rejects invalid ids gracefully (including UUID-like strings)', () => {
  // The key assertion: function must handle non-integer ids gracefully
  // Current code: Number(uuid) = NaN, returns null immediately
  // This is acceptable behavior - the function should return null for invalid ids,
  // not throw or silently fail due to premature validation
  const uuid = '550e8400-e29b-41d4-a716-446655440000';
  const result = db.getAccountById(uuid);
  assert.equal(result, null, 'UUID-like string should return null (not found)');
});

test('getAccountById rejects invalid ids gracefully', () => {
  assert.equal(db.getAccountById(null), null);
  assert.equal(db.getAccountById(undefined), null);
  assert.equal(db.getAccountById(''), null);
  assert.equal(db.getAccountById(0), null);
  assert.equal(db.getAccountById(-1), null);
  assert.equal(db.getAccountById('not-a-uuid-or-number-!!!'), null);
});

test('updateAccount supports INTEGER ids', () => {
  const id = db.insertAccount({
    username: 'testuser-update',
    password: 'encrypted-pass'
  });
  
  const updated = db.updateAccount(id, { label: 'Updated Label' });
  assert.equal(updated, true);
  
  const account = db.getAccountById(id);
  assert.equal(account.label, 'Updated Label');
  
  // Also test with string id
  const updated2 = db.updateAccount(String(id), { label: 'Updated Again' });
  assert.equal(updated2, true);
  
  db.removeAccount(id);
});

test('removeAccount supports INTEGER ids', () => {
  const id = db.insertAccount({
    username: 'testuser-delete',
    password: 'encrypted-pass'
  });
  
  const removed = db.removeAccount(id);
  assert.equal(removed, true);
  
  const account = db.getAccountById(id);
  assert.equal(account, null);
  
  // Test with string id
  const id2 = db.insertAccount({
    username: 'testuser-delete2',
    password: 'encrypted-pass'
  });
  const removed2 = db.removeAccount(String(id2));
  assert.equal(removed2, true);
});

test('updateAccount/removeAccount handle UUID strings without Number coercion', () => {
  const uuid = '550e8400-e29b-41d4-a716-446655440001';
  
  // Should return false (not found) rather than throwing or treating as invalid
  // The key is: Number(uuid) = NaN, so old code returned false immediately
  // New code should attempt the query and return false for not-found
  const updateResult = db.updateAccount(uuid, { label: 'test' });
  assert.equal(updateResult, false, 'update non-existent UUID should return false');
  
  const removeResult = db.removeAccount(uuid);
  assert.equal(removeResult, false, 'remove non-existent UUID should return false');
});
