const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');

const DATA_DIR = path.join(__dirname, '..', 'data');
const KV_STORE_PATH = path.join(DATA_DIR, 'kv-store.json');
const DB_PATH = process.env.E_ED_DB_PATH
  ? path.resolve(process.env.E_ED_DB_PATH)
  : path.join(DATA_DIR, 'e-ed.db');

let db = null;

function resetDBCache() {
  if (db) {
    try {
      db.close();
    } catch {}
    db = null;
    // Delete the database file to ensure complete isolation
    if (DB_PATH && fs.existsSync(DB_PATH)) {
      try {
        fs.unlinkSync(DB_PATH);
      } catch {}
    }
  }
}

function ensureDB() {
  if (db) return db;

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      label TEXT,
      openid TEXT,
      session_cookie TEXT,
      last_login_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS quiz_solutions (
      itemid INTEGER PRIMARY KEY,
      courseid INTEGER NOT NULL,
      ans_json TEXT NOT NULL,
      total_questions INTEGER NOT NULL,
      is_verified BOOLEAN DEFAULT 1,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sync_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      itemid INTEGER NOT NULL REFERENCES quiz_solutions(itemid),
      recid TEXT NOT NULL,
      status TEXT DEFAULT 'PENDING',
      score INTEGER,
      synced_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(account_id, itemid)
    );

    CREATE TABLE IF NOT EXISTS courses (
      courseid INTEGER PRIMARY KEY,
      course_name TEXT,
      total_items INTEGER
    );
  `);

  if (fs.existsSync(KV_STORE_PATH)) {
    try {
      const templates = JSON.parse(fs.readFileSync(KV_STORE_PATH, 'utf8'));
      const insert = db.prepare(
        'INSERT OR IGNORE INTO quiz_solutions (itemid, courseid, ans_json, total_questions, is_verified) VALUES (?, ?, ?, ?, 1)'
      );
      const importTemplates = db.transaction(() => {
        for (const [key, template] of Object.entries(templates)) {
          const itemid = Number(template?.itemid ?? key);
          const prefix = String(template?.openid ?? '').slice(0, 4);
          const courseid = Number(template?.courseid ?? (/^\\d{4}$/.test(prefix) ? prefix : ''));
          if (!Number.isSafeInteger(itemid) || itemid <= 0 || !Number.isSafeInteger(courseid) || courseid <= 0) continue;
          const answers = normalizeAnsEntries(template.ans);
          insert.run(itemid, courseid, JSON.stringify(answers), answers.length);
        }
      });
      importTemplates();
    } catch (error) {
      console.warn('KV solution import skipped:', error.message);
    }
  }

  return db;
}

function positiveInteger(value, label) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) throw new Error(`${label} ไม่ถูกต้อง`);
  return number;
}

// Strict answer-bank shape: string quizid / quiz_type / ans for every entry.
function normalizeAnsEntries(ans) {
  if (!Array.isArray(ans) || !ans.length) throw new Error('คำตอบไม่ถูกต้อง');
  return ans.map((entry) => {
    if (!entry || typeof entry !== 'object') throw new Error('คำตอบไม่ถูกต้อง');
    const quizid = String(entry.quizid ?? entry.question_id ?? entry.id ?? '').trim();
    const quizType = String(entry.quiz_type || entry.type || (entry.is_multi ? 'C' : 'M')).trim() || 'M';
    let rawAns = entry.ans ?? entry.answer ?? entry.correct_answer ?? entry.corrected_answer ?? '';
    if (Array.isArray(rawAns)) rawAns = rawAns.length === 1 ? rawAns[0] : rawAns.join(',');
    else if (rawAns && typeof rawAns === 'object') rawAns = rawAns.choice_id ?? rawAns.id ?? rawAns.no ?? rawAns.value ?? '';
    const ansString = String(rawAns ?? '').trim();
    if (!quizid || !ansString) throw new Error('คำตอบไม่ถูกต้อง');
    return { quizid, quiz_type: quizType, ans: ansString };
  });
}

// ============================================================================
// Accounts (low-level repository — passwords arrive here already encrypted)
// ============================================================================

const ACCOUNT_PUBLIC_COLUMNS = 'id, username, label, openid, session_cookie, last_login_at, created_at';

function listAccounts() {
  return ensureDB()
    .prepare(`SELECT ${ACCOUNT_PUBLIC_COLUMNS} FROM accounts ORDER BY created_at DESC, id DESC`)
    .all();
}

function getAccountById(id) {
  if (id == null || id === '') return null;
  // Support both INTEGER ids and UUID TEXT ids: pass through without Number()
  // coercion so SQLite type affinity matches either column type.
  // Integer-like strings ('123') will match INTEGER PK; UUID strings match TEXT PK.
  const accountId = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id;
  // Reject clearly invalid numeric ids (0, negative) but allow UUID strings
  if (typeof accountId === 'number' && (!Number.isInteger(accountId) || accountId <= 0)) return null;
  return ensureDB()
    .prepare('SELECT id, username, password, label, openid, session_cookie, last_login_at, created_at FROM accounts WHERE id = ?')
    .get(accountId) || null;
}

function getAccountByUsername(username) {
  if (!username) return null;
  return ensureDB()
    .prepare('SELECT id, username, password, label, openid, session_cookie, last_login_at, created_at FROM accounts WHERE username = ? COLLATE NOCASE')
    .get(String(username)) || null;
}

function getAccountBySessionCookie(token) {
  if (!token) return null;
  return ensureDB()
    .prepare(`SELECT ${ACCOUNT_PUBLIC_COLUMNS} FROM accounts WHERE session_cookie = ? ORDER BY last_login_at DESC, id DESC LIMIT 1`)
    .get(String(token)) || null;
}

function insertAccount({ username, password, label = null, openid = null, session_cookie = null, last_login_at = null }) {
  const result = ensureDB()
    .prepare('INSERT INTO accounts (username, password, label, openid, session_cookie, last_login_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(String(username), String(password), label, openid, session_cookie, last_login_at);
  // Ensure we always return a valid non-null ID (INTEGER from AUTOINCREMENT)
  const id = Number(result.lastInsertRowid);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Failed to insert account: ID generation failed');
  }
  return id;
}

function updateAccount(id, fields = {}) {
  if (id == null || id === '') return false;
  // Support both INTEGER and UUID TEXT ids (see getAccountById)
  const accountId = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id;
  if (typeof accountId === 'number' && (!Number.isInteger(accountId) || accountId <= 0)) return false;
  const allowed = {
    username: 'username',
    password: 'password',
    label: 'label',
    openid: 'openid',
    session_cookie: 'session_cookie',
    last_login_at: 'last_login_at'
  };
  const sets = [];
  const params = [];
  for (const [key, column] of Object.entries(allowed)) {
    if (!Object.prototype.hasOwnProperty.call(fields, key)) continue;
    sets.push(`${column} = ?`);
    params.push(fields[key] === undefined ? null : fields[key]);
  }
  if (!sets.length) return false;
  const result = ensureDB()
    .prepare(`UPDATE accounts SET ${sets.join(', ')} WHERE id = ?`)
    .run(...params, accountId);
  return result.changes > 0;
}

function removeAccount(id) {
  if (id == null || id === '') return false;
  // Support both INTEGER and UUID TEXT ids (see getAccountById)
  const accountId = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id;
  if (typeof accountId === 'number' && (!Number.isInteger(accountId) || accountId <= 0)) return false;
  return ensureDB().prepare('DELETE FROM accounts WHERE id = ?').run(accountId).changes > 0;
}

function markActive(id) {
  return updateAccount(id, { last_login_at: new Date().toISOString() });
}

function markActiveByUsername(username) {
  const account = getAccountByUsername(username);
  if (!account) return false;
  return updateAccount(account.id, { last_login_at: new Date().toISOString() });
}

// ============================================================================
// Quiz solutions (verified answer bank only)
// ============================================================================

function saveQuizSolution(itemId, courseid, ans, _totalQuestions) {
  const itemid = positiveInteger(itemId, 'itemid');
  const courseidNumber = positiveInteger(courseid, 'courseid');
  const normalized = normalizeAnsEntries(ans);
  ensureDB()
    .prepare(
      'INSERT INTO quiz_solutions (itemid, courseid, ans_json, total_questions, is_verified, updated_at) ' +
      'VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP) ' +
      'ON CONFLICT(itemid) DO UPDATE SET courseid = excluded.courseid, ans_json = excluded.ans_json, ' +
      'total_questions = excluded.total_questions, is_verified = 1, updated_at = CURRENT_TIMESTAMP'
    )
    .run(itemid, courseidNumber, JSON.stringify(normalized), normalized.length);
  return { itemid, courseid: courseidNumber, ansJson: normalized, totalQuestions: normalized.length, isVerified: true };
}

function loadQuizSolution(itemId, courseid) {
  const itemid = positiveInteger(itemId, 'itemid');
  if (courseid !== undefined) {
    positiveInteger(courseid, 'courseid');
  }
  const row = ensureDB()
    .prepare('SELECT itemid, courseid, ans_json, total_questions, is_verified, updated_at FROM quiz_solutions WHERE itemid = ? AND is_verified = 1')
    .get(itemid);
  if (!row) return null;
  let ansJson;
  try {
    ansJson = JSON.parse(row.ans_json);
  } catch {
    return null;
  }
  if (!Array.isArray(ansJson)) return null;
  return {
    itemid: row.itemid,
    courseid: row.courseid,
    ansJson,
    totalQuestions: row.total_questions,
    isVerified: Boolean(row.is_verified),
    updatedAt: row.updated_at
  };
}

function listQuizSolutions(limit = 1000, offset = 0) {
  return ensureDB()
    .prepare('SELECT itemid, courseid, total_questions, is_verified, updated_at FROM quiz_solutions ORDER BY itemid DESC LIMIT ? OFFSET ?')
    .all(Number(limit) || 1000, Number(offset) || 0);
}

// ============================================================================
// Sync records (per-account history)
// ============================================================================

const SYNC_STATUSES = new Set(['PENDING', 'SUCCESS', 'NEEDS_REVIEW', 'FAILED']);

function saveSyncRecord(accountId, itemId, recid, status = 'PENDING', score = null) {
  const accountIdNumber = positiveInteger(accountId, 'account_id');
  const itemid = positiveInteger(itemId, 'itemid');
  const recidString = String(recid ?? '').trim();
  if (!recidString) throw new Error('recid ไม่ถูกต้อง');
  const statusString = SYNC_STATUSES.has(String(status)) ? String(status) : 'PENDING';
  const numericScore = score == null || score === '' ? null : Number(score);
  ensureDB()
    .prepare(
      'INSERT INTO sync_records (account_id, itemid, recid, status, score) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(account_id, itemid) DO UPDATE SET recid = excluded.recid, status = excluded.status, ' +
      'score = excluded.score, synced_at = CURRENT_TIMESTAMP'
    )
    .run(accountIdNumber, itemid, recidString, statusString, Number.isFinite(numericScore) ? numericScore : null);
  return { account_id: accountIdNumber, itemid, recid: recidString, status: statusString, score: Number.isFinite(numericScore) ? numericScore : null };
}

function loadSyncRecord(accountId, itemId) {
  const accountIdNumber = Number(accountId);
  const itemid = Number(itemId);
  if (!Number.isInteger(accountIdNumber) || !Number.isInteger(itemid)) return null;
  return ensureDB()
    .prepare('SELECT id, account_id, itemid, recid, status, score, synced_at FROM sync_records WHERE account_id = ? AND itemid = ?')
    .get(accountIdNumber, itemid) || null;
}

function listSyncRecords(accountId, limit = 100, offset = 0) {
  return ensureDB()
    .prepare('SELECT id, account_id, itemid, recid, status, score, synced_at FROM sync_records WHERE account_id = ? ORDER BY synced_at DESC, id DESC LIMIT ? OFFSET ?')
    .all(Number(accountId), Number(limit) || 100, Number(offset) || 0);
}

function listAllSyncRecords(limit = 100, offset = 0) {
  return ensureDB()
    .prepare('SELECT id, account_id, itemid, recid, status, score, synced_at FROM sync_records ORDER BY synced_at DESC, id DESC LIMIT ? OFFSET ?')
    .all(Number(limit) || 100, Number(offset) || 0);
}

function updateSyncRecordStatus(recordId, status, score = null) {
  const statusString = SYNC_STATUSES.has(String(status)) ? String(status) : 'PENDING';
  const numericScore = score == null || score === '' ? null : Number(score);
  ensureDB()
    .prepare('UPDATE sync_records SET status = ?, score = ?, synced_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(statusString, Number.isFinite(numericScore) ? numericScore : null, Number(recordId));
}

// ============================================================================
// Courses
// ============================================================================

function saveCourse(courseid, courseName, totalItems) {
  const courseidNumber = positiveInteger(courseid, 'courseid');
  const total = Number(totalItems);
  ensureDB()
    .prepare(
      'INSERT INTO courses (courseid, course_name, total_items) VALUES (?, ?, ?) ' +
      'ON CONFLICT(courseid) DO UPDATE SET course_name = excluded.course_name, total_items = excluded.total_items'
    )
    .run(courseidNumber, courseName || null, Number.isFinite(total) ? Math.trunc(total) : null);
}

function loadCourse(courseid) {
  const courseidNumber = Number(courseid);
  if (!Number.isInteger(courseidNumber) || courseidNumber <= 0) return null;
  return ensureDB()
    .prepare('SELECT courseid, course_name, total_items FROM courses WHERE courseid = ?')
    .get(courseidNumber) || null;
}

function listCourses() {
  return ensureDB()
    .prepare('SELECT courseid, course_name, total_items FROM courses ORDER BY courseid')
    .all();
}

module.exports = {
  ensureDB,
  getDB: ensureDB,
  DB_PATH,
  resetDBCache,
  normalizeAnsEntries,
  // Accounts repository
  listAccounts,
  getAccountById,
  getAccountByUsername,
  getAccountBySessionCookie,
  insertAccount,
  updateAccount,
  removeAccount,
  markActive,
  markActiveByUsername,
  // Quiz solutions
  saveQuizSolution,
  loadQuizSolution,
  listQuizSolutions,
  // Sync records
  saveSyncRecord,
  loadSyncRecord,
  listSyncRecords,
  listAllSyncRecords,
  updateSyncRecordStatus,
  // Courses
  saveCourse,
  loadCourse,
  listCourses
};
