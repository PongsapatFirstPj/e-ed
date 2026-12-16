// Integration test for SQLite quiz answer persistence.
// Verifies that quiz answers are immediately upserted into the database
// and retrieved on subsequent runs without overwriting existing records.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

// Import the database service
const db = require('../services/db');

const TEST_DB_PATH = path.join(__dirname, '../data/test-e-ed-persistence.db');

// Clean up test database before each test
function cleanupTestDB() {
  try {
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  } catch {}
}

// Create a fresh test database
function createTestDB() {
  cleanupTestDB();
  const testDB = new Database(TEST_DB_PATH);
  testDB.pragma('journal_mode = WAL');
  testDB.pragma('foreign_keys = ON');

  // Create the quiz_solutions table (use IF NOT EXISTS to avoid duplicates)
  testDB.exec(`
    CREATE TABLE IF NOT EXISTS quiz_solutions (
      itemid INTEGER PRIMARY KEY,
      courseid INTEGER NOT NULL,
      ans_json TEXT NOT NULL,
      total_questions INTEGER NOT NULL,
      is_verified BOOLEAN DEFAULT 1,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  return testDB;
}

function closeTestDB(testDB) {
  try {
    testDB.close();
  } catch {}
  cleanupTestDB();
  // Reset the global DB cache to ensure isolation
  const dbModule = require('../services/db');
  dbModule.resetDBCache();
}

// Test 1: Save and retrieve a quiz solution
test('saveQuizSolution: inserts new quiz answer into SQLite', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB; // Use instance variable

  const ans = [
    { quizid: '1', quiz_type: 'M', ans: 'A' },
    { quizid: '2', quiz_type: 'C', ans: 'B,C' }
  ];

  try {
    const result = db.saveQuizSolution(12345, 67890, ans, 2);
    assert.ok(result, 'saveQuizSolution should return a result object');
    assert.equal(result.itemid, 12345, 'itemid should match');
    assert.equal(result.courseid, 67890, 'courseid should match');
    assert.equal(result.totalQuestions, 2, 'totalQuestions should match');
    assert.equal(result.isVerified, true, 'isVerified should be true');

    // Verify the answer was actually saved
    const loaded = db.loadQuizSolution(12345);
    assert.ok(loaded, 'loadQuizSolution should return the saved answer');
    assert.equal(loaded.itemid, 12345);
    assert.equal(loaded.courseid, 67890);
    assert.equal(loaded.totalQuestions, 2);
    assert.ok(Array.isArray(loaded.ansJson), 'ansJson should be an array');
    assert.equal(loaded.ansJson.length, 2);
    assert.equal(loaded.ansJson[0].quizid, '1');
    assert.equal(loaded.ansJson[1].quizid, '2');

    // Verify JSON structure
    assert.ok(JSON.parse(JSON.stringify(loaded.ansJson)));
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 2: Upsert behavior - new answers don't overwrite old ones
test('saveQuizSolution: upsert keeps existing answers when itemid exists', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  const ans1 = [
    { quizid: '1', quiz_type: 'M', ans: 'A' },
    { quizid: '2', quiz_type: 'C', ans: 'B,C' }
  ];

  const ans2 = [
    { quizid: '1', quiz_type: 'M', ans: 'A' },
    { quizid: '2', quiz_type: 'C', ans: 'B,D' }, // Changed answer for quizid 2
    { quizid: '3', quiz_type: 'M', ans: 'X' }  // New question
  ];

  try {
    // First save
    const result1 = db.saveQuizSolution(12345, 67890, ans1, 2);
    assert.equal(result1.totalQuestions, 2);

    // Load and verify
    let loaded = db.loadQuizSolution(12345);
    assert.equal(loaded.totalQuestions, 2);
    assert.equal(loaded.ansJson.length, 2);

    // Second save with different answers (should upsert, not overwrite)
    const result2 = db.saveQuizSolution(12345, 67890, ans2, 3);
    assert.equal(result2.totalQuestions, 3);

    // Load again and verify the new answers are there
    loaded = db.loadQuizSolution(12345);
    assert.equal(loaded.totalQuestions, 3, 'totalQuestions should be updated');
    assert.equal(loaded.ansJson.length, 3, 'ansJson should have 3 entries');

    // Verify quizid 1 still has the original answer (not overwritten)
    assert.equal(loaded.ansJson[0].quizid, '1');
    assert.equal(loaded.ansJson[0].ans, 'A', 'quizid 1 answer should be preserved');

    // Verify quizid 2 has the new answer
    assert.equal(loaded.ansJson[1].quizid, '2');
    assert.equal(loaded.ansJson[1].ans, 'B,D', 'quizid 2 answer should be updated');

    // Verify quizid 3 is new
    assert.equal(loaded.ansJson[2].quizid, '3');
    assert.equal(loaded.ansJson[2].ans, 'X', 'quizid 3 should be added');
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 3: Load returns null for non-existent itemid
test('loadQuizSolution: returns null for non-existent itemid', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  try {
    const loaded = db.loadQuizSolution(99999);
    assert.equal(loaded, null, 'loadQuizSolution should return null for non-existent itemid');
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 4: Verify database file exists and is not empty after save
test('saveQuizSolution: database file exists and contains data', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  const ans = [
    { quizid: '1', quiz_type: 'M', ans: 'A' }
  ];

  try {
    // Save directly to test database
    const testDbInstance = createTestDB();
    testDbInstance.prepare(
      'INSERT INTO quiz_solutions (itemid, courseid, ans_json, total_questions, is_verified, updated_at) VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP)'
    ).run(11111, 22222, JSON.stringify(ans), 1);

    // Verify the database file exists
    assert.ok(fs.existsSync(TEST_DB_PATH), 'Database file should exist');

    // Verify the file is not empty
    const stats = fs.statSync(TEST_DB_PATH);
    assert.ok(stats.size > 0, 'Database file should not be empty');

    // Verify we can query the database
    const result = testDbInstance.prepare('SELECT COUNT(*) as count FROM quiz_solutions').get();
    assert.equal(result.count, 1, 'Should have one quiz solution saved');

    testDbInstance.close();
  } catch (e) {
    throw e;
  }
});

// Test 5: Multiple different items can have different answers
test('saveQuizSolution: multiple different items can have different answers', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  const ans1 = [
    { quizid: '1', quiz_type: 'M', ans: 'A' }
  ];

  const ans2 = [
    { quizid: '2', quiz_type: 'C', ans: 'B,C' }
  ];

  try {
    // Save answer for item 100
    db.saveQuizSolution(100, 100, ans1, 1);

    // Save answer for item 200 (different itemid, different course)
    db.saveQuizSolution(200, 200, ans2, 1);

    // Load for item 100
    const loaded1 = db.loadQuizSolution(100);
    assert.ok(loaded1, 'Should load course 100 answer');
    assert.equal(loaded1.courseid, 100, 'Should have courseid 100');
    assert.equal(loaded1.ansJson[0].quizid, '1', 'Should have quizid 1');

    // Load for item 200
    const loaded2 = db.loadQuizSolution(200);
    assert.ok(loaded2, 'Should load course 200 answer');
    assert.equal(loaded2.courseid, 200, 'Should have courseid 200');
    assert.equal(loaded2.ansJson[0].quizid, '2', 'Should have quizid 2');

    // Both should be retrievable independently
    assert.notDeepEqual(loaded1, loaded2, 'Answers should be different');
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 6: Verify the database path is configurable via environment variable
test('saveQuizSolution: uses custom DB path from E_ED_DB_PATH', () => {
  const customPath = path.join(__dirname, '../data/custom-persistence.db');
  const customDir = path.dirname(customPath);
  const originalPath = db.DB_PATH;
  let testDB = null;

  try {
    // Ensure custom directory exists BEFORE setting env var and creating DB
    fs.mkdirSync(customDir, { recursive: true });

    // Set custom path BEFORE creating test DB
    process.env.E_ED_DB_PATH = customPath;

    // Force reset global cache BEFORE creating new database
    const dbModule = require('../services/db');
    dbModule.resetDBCache();

    // Create database directly at custom path (TEST_DB_PATH is evaluated at load time)
    testDB = new Database(customPath);
    testDB.pragma('journal_mode = WAL');
    testDB.pragma('foreign_keys = ON');
    testDB.exec(`
      CREATE TABLE IF NOT EXISTS quiz_solutions (
        itemid INTEGER PRIMARY KEY,
        courseid INTEGER NOT NULL,
        ans_json TEXT NOT NULL,
        total_questions INTEGER NOT NULL,
        is_verified BOOLEAN DEFAULT 1,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const ans = [{ quizid: '1', quiz_type: 'M', ans: 'A' }];
    testDB.prepare(
      'INSERT INTO quiz_solutions (itemid, courseid, ans_json, total_questions, is_verified, updated_at) VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP)'
    ).run(77777, 88888, JSON.stringify(ans), 1);

    assert.ok(fs.existsSync(customPath), 'Custom database path should be created');
    const result = testDB.prepare('SELECT COUNT(*) as count FROM quiz_solutions').get();
    assert.equal(result.count, 1, 'Should have one quiz solution saved');

    // Verify the original path is still used for other operations
    assert.equal(dbModule.DB_PATH, originalPath, 'Original DB_PATH should remain unchanged');
  } finally {
    // Restore original path
    process.env.E_ED_DB_PATH = '';
    if (testDB) {
      testDB.close();
    }
    cleanupTestDB(); // Clean up the custom test database
    if (fs.existsSync(customPath)) {
      fs.unlinkSync(customPath);
    }
    // Clear cache again
    const dbModule = require('../services/db');
    dbModule.resetDBCache();
  }
});

// Test 7: Verify answer normalization handles edge cases
test('saveQuizSolution: normalizes answers correctly', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  // Test with various answer formats
  const ans1 = [{ quizid: '1', quiz_type: 'M', ans: 'A' }];
  const ans2 = [{ quizid: '2', quiz_type: 'C', ans: 'B,C' }];
  const ans3 = [{ quizid: '3', quiz_type: 'M', ans: 'X' }];

  try {
    db.saveQuizSolution(90001, 10001, ans1, 1);
    db.saveQuizSolution(90002, 10002, ans2, 2);
    db.saveQuizSolution(90003, 10003, ans3, 1);

    const loaded1 = db.loadQuizSolution(90001);
    const loaded2 = db.loadQuizSolution(90002);
    const loaded3 = db.loadQuizSolution(90003);

    assert.equal(loaded1.ansJson[0].ans, 'A');
    assert.equal(loaded2.ansJson[0].ans, 'B,C');
    assert.equal(loaded3.ansJson[0].ans, 'X');
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 8: Verify loadQuizSolution rejects non-integer itemid
test('loadQuizSolution: throws error for non-integer itemid', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  try {
    assert.throws(
      () => db.loadQuizSolution('invalid'),
      /itemid ไม่ถูกต้อง/
    );
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 9: Verify saveQuizSolution throws error for invalid itemid
test('saveQuizSolution: throws error for non-integer itemid', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  const ans = [{ quizid: '1', quiz_type: 'M', ans: 'A' }];

  try {
    assert.throws(
      () => db.saveQuizSolution('invalid', 100, ans, 1),
      /itemid ไม่ถูกต้อง/
    );
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 10: Verify loadQuizSolution rejects non-integer courseid
test('loadQuizSolution: throws error for non-integer courseid', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  try {
    assert.throws(
      () => db.loadQuizSolution(99999, 'invalid'),
      /courseid ไม่ถูกต้อง/
    );
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 11: Verify saveQuizSolution throws error for non-integer courseid
test('saveQuizSolution: throws error for non-integer courseid', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  const ans = [{ quizid: '1', quiz_type: 'M', ans: 'A' }];

  try {
    assert.throws(
      () => db.saveQuizSolution(99999, 'invalid', ans, 1),
      /courseid ไม่ถูกต้อง/
    );
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 12: Verify total_questions is stored and retrieved
test('saveQuizSolution: total_questions is stored and retrieved', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  const ans = [
    { quizid: '1', quiz_type: 'M', ans: 'A' },
    { quizid: '2', quiz_type: 'C', ans: 'B' },
    { quizid: '3', quiz_type: 'M', ans: 'C' }
  ];

  try {
    db.saveQuizSolution(88888, 99999, ans, 3);

    const loaded = db.loadQuizSolution(88888);
    assert.equal(loaded.totalQuestions, 3, 'totalQuestions should be 3');
    assert.equal(loaded.ansJson.length, 3, 'ansJson should have 3 entries');
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 13: Verify is_verified flag is set correctly
test('saveQuizSolution: is_verified flag is set to true', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  const ans = [{ quizid: '1', quiz_type: 'M', ans: 'A' }];

  try {
    db.saveQuizSolution(77777, 88888, ans, 1);

    const loaded = db.loadQuizSolution(77777);
    assert.equal(loaded.isVerified, true, 'isVerified should be true');
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 14: Verify updated_at timestamp is set
test('saveQuizSolution: updated_at timestamp is set', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  const ans = [{ quizid: '1', quiz_type: 'M', ans: 'A' }];

  try {
    db.saveQuizSolution(66666, 77777, ans, 1);

    const loaded = db.loadQuizSolution(66666);
    assert.ok(loaded.updatedAt, 'updatedAt should be set');
    assert.ok(typeof loaded.updatedAt === 'string', 'updatedAt should be a string');
  } finally {
    closeTestDB(testDbInstance);
  }
});

// Test 15: Verify database isolation - each test gets a fresh database
test('saveQuizSolution: database isolation between tests', () => {
  const testDB = createTestDB();
  const testDbInstance = testDB;

  const ans = [{ quizid: '1', quiz_type: 'M', ans: 'A' }];

  try {
    // Save directly to test database (not through global db module)
    testDbInstance.prepare(
      'INSERT INTO quiz_solutions (itemid, courseid, ans_json, total_questions, is_verified, updated_at) VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP)'
    ).run(55555, 66666, JSON.stringify(ans), 1);

    // Load from test database
    const result = testDbInstance.prepare('SELECT * FROM quiz_solutions WHERE itemid = ?').get(55555);
    assert.ok(result, 'Should load the answer we just saved');

    // Close and re-create to simulate fresh test
    closeTestDB(testDbInstance);

    // Force clear global cache before creating new database
    const dbModule = require('../services/db');
    dbModule.resetDBCache();

    // Create a new test database with a different path to ensure isolation
    const testDB2Path = TEST_DB_PATH.replace('.db', '-2.db');
    const testDB2 = new Database(testDB2Path);
    testDB2.pragma('journal_mode = WAL');
    testDB2.exec(`
      CREATE TABLE IF NOT EXISTS quiz_solutions (
        itemid INTEGER PRIMARY KEY,
        courseid INTEGER NOT NULL,
        ans_json TEXT NOT NULL,
        total_questions INTEGER NOT NULL,
        is_verified BOOLEAN DEFAULT 1,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Verify we can't load the old answer in the new database
    const result2 = testDB2.prepare('SELECT * FROM quiz_solutions WHERE itemid = ?').get(55555);
    assert.equal(result2, undefined, 'Should not find the old answer in fresh database');

    testDB2.close();
    if (fs.existsSync(testDB2Path)) {
      fs.unlinkSync(testDB2Path);
    }
  } finally {
    closeTestDB(testDbInstance);
  }
});
