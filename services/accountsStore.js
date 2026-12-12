const crypto = require('node:crypto');
const db = require('./db');

let cachedVaultKey;
// shortcut: derive the vault key from SITE_PASSWORD when no dedicated key is set; rotate/re-encrypt after changing that secret.
function vaultKey() {
  if (cachedVaultKey) return cachedVaultKey;
  const secret = process.env.ACCOUNTS_ENCRYPTION_KEY || process.env.SITE_PASSWORD;
  if (!secret) throw new Error('SITE_PASSWORD or ACCOUNTS_ENCRYPTION_KEY must be configured');
  cachedVaultKey = crypto.scryptSync(secret, 'e-ed-account-vault-v1', 32);
  return cachedVaultKey;
}

function encryptPassword(password) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', vaultKey(), iv);
  const encrypted = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: encrypted.toString('base64') };
}

function decryptPassword(encrypted) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', vaultKey(), Buffer.from(encrypted.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(encrypted.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted.data, 'base64')),
    decipher.final()
  ]).toString('utf8');
}

// Stored form in accounts.password: JSON string of the AES-GCM envelope.
function encodePassword(plaintext) {
  return JSON.stringify(encryptPassword(String(plaintext)));
}

function decodePassword(stored) {
  if (stored == null) return '';
  if (typeof stored === 'object') return decryptPassword(stored);
  const text = String(stored);
  if (text.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.iv && parsed.tag && parsed.data) return decryptPassword(parsed);
    } catch {
      // Fall through: treat as legacy plaintext.
    }
  }
  return text;
}

function toPublicAccount(row, activeUsername = '') {
  if (!row) return null;
  return {
    // Normalize id to string to handle both INTEGER and UUID TEXT ids consistently
    id: row.id != null ? String(row.id) : null,
    label: row.label || row.username,
    username: row.username,
    maskedPassword: '••••••',
    active: Boolean(activeUsername) && row.username.toLowerCase() === String(activeUsername).toLowerCase(),
    lastActiveAt: row.last_login_at || null,
    openid: row.openid || null
  };
}

function listAccounts(activeUsername = '') {
  return db.listAccounts().map((row) => toPublicAccount(row, activeUsername));
}

function getAccount(id, activeUsername = '') {
  return toPublicAccount(db.getAccountById(id), activeUsername);
}

function assertValidUsername(username) {
  if (!username || username.length > 128) throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
}

function saveAccounts(incoming, activeUsername = '') {
  if (!Array.isArray(incoming)) throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  let added = 0;
  let updated = 0;
  const createdIds = [];
  const now = new Date().toISOString();

  for (const entry of incoming) {
    const username = String(entry?.username || '').trim();
    const password = entry?.password == null ? '' : String(entry.password);
    const label = String(entry?.label || username).trim().slice(0, 100) || username;
    assertValidUsername(username);
    if (password.length > 512) throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');

    let existing = null;
    if (entry?.id != null && entry.id !== '' && entry.id !== 'null' && entry.id !== 'undefined') {
      existing = db.getAccountById(entry.id);
      // Fallback to username lookup if ID not found (handles stale client state)
      if (!existing) {
        existing = db.getAccountByUsername(username);
      }
    } else {
      existing = db.getAccountByUsername(username);
    }

    const duplicate = db.getAccountByUsername(username);
    if (duplicate && (!existing || String(duplicate.id) !== String(existing.id))) {
      throw new Error('ชื่อผู้ใช้นี้ถูกใช้แล้ว');
    }

    if (existing) {
      const fields = { label };
      if (username !== existing.username) fields.username = username;
      if (password) fields.password = encodePassword(password);
      if (entry.openid != null) fields.openid = entry.openid ? String(entry.openid) : null;
      if (entry.session_cookie != null) fields.session_cookie = entry.session_cookie ? String(entry.session_cookie) : null;
      if (entry.last_login_at) fields.last_login_at = entry.last_login_at;
      else if (activeUsername && username.toLowerCase() === String(activeUsername).toLowerCase()) fields.last_login_at = now;
      db.updateAccount(existing.id, fields);
      updated++;
      createdIds.push(String(existing.id));
    } else {
      if (!password) throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      const newId = db.insertAccount({
        username,
        password: encodePassword(password),
        label,
        openid: entry.openid ? String(entry.openid) : null,
        session_cookie: entry.session_cookie ? String(entry.session_cookie) : null,
        last_login_at: entry.last_login_at || (activeUsername && username.toLowerCase() === String(activeUsername).toLowerCase() ? now : null)
      });
      added++;
      createdIds.push(String(newId));
    }
  }
  return { added, updated, ids: createdIds };
}

function updateAccount(id, patch = {}) {
  const existing = db.getAccountById(id);
  if (!existing) return null;
  const fields = {};

  if (patch.username != null) {
    const username = String(patch.username).trim();
    assertValidUsername(username);
    const duplicate = db.getAccountByUsername(username);
    if (duplicate && duplicate.id !== existing.id) throw new Error('ชื่อผู้ใช้นี้ถูกใช้แล้ว');
    fields.username = username;
  }
  if (patch.label != null) fields.label = String(patch.label).trim().slice(0, 100);
  if (patch.password) {
    const password = String(patch.password);
    if (password.length > 512) throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    fields.password = encodePassword(password);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'openid')) fields.openid = patch.openid ? String(patch.openid) : null;
  if (Object.prototype.hasOwnProperty.call(patch, 'session_cookie')) {
    fields.session_cookie = patch.session_cookie ? String(patch.session_cookie) : null;
  }

  db.updateAccount(existing.id, fields);
  return getAccount(existing.id);
}

function getCredentials(id) {
  const row = db.getAccountById(id);
  if (!row) return null;
  return { username: row.username, password: decodePassword(row.password) };
}

function markActive(id) {
  return db.markActive(id);
}

function markActiveByUsername(username) {
  return db.markActiveByUsername(username);
}

function recordLoginById(id, session = {}) {
  const fields = { last_login_at: new Date().toISOString() };
  const token = session.token || session.session_cookie;
  if (token) fields.session_cookie = String(token);
  const openid = session.openid || session.open_id;
  if (openid) fields.openid = String(openid);
  // Return id as-is (may be INTEGER or UUID TEXT); don't coerce via Number()
  return db.updateAccount(id, fields) ? id : null;
}

function recordLoginByUsername(username, session = {}) {
  const account = db.getAccountByUsername(username);
  if (!account) return null;
  return recordLoginById(account.id, session);
}

function findAccountIdByToken(token) {
  const account = db.getAccountBySessionCookie(token);
  return account ? account.id : null;
}

function removeAccount(id) {
  return db.removeAccount(id);
}

module.exports = {
  listAccounts,
  getAccount,
  saveAccounts,
  updateAccount,
  getCredentials,
  markActive,
  markActiveByUsername,
  recordLoginById,
  recordLoginByUsername,
  findAccountIdByToken,
  removeAccount,
  encodePassword,
  decodePassword
};
