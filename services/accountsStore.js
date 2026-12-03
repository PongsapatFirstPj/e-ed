const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const FILE_PATH = path.join(DATA_DIR, 'accounts.json');
let cachedVaultKey;
// shortcut: derive the vault key from SITE_PASSWORD when no dedicated key is set; rotate/re-encrypt after changing that secret.
function vaultKey() {
  if (cachedVaultKey) return cachedVaultKey;
  const secret = process.env.ACCOUNTS_ENCRYPTION_KEY || process.env.SITE_PASSWORD;
  if (!secret) throw new Error('SITE_PASSWORD or ACCOUNTS_ENCRYPTION_KEY must be configured');
  cachedVaultKey = crypto.scryptSync(secret, 'e-ed-account-vault-v1', 32);
  return cachedVaultKey;
}

function readAccounts() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(FILE_PATH)) fs.writeFileSync(FILE_PATH, '[]', { encoding: 'utf8', mode: 0o600 });
  const accounts = JSON.parse(fs.readFileSync(FILE_PATH, 'utf8'));
  if (!Array.isArray(accounts)) throw new Error('accounts.json must contain a JSON array');
  return accounts;
}

function writeAccounts(accounts) {
  const temporaryPath = `${FILE_PATH}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(accounts, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(temporaryPath, FILE_PATH);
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

function listAccounts(activeUsername = '') {
  return readAccounts().map(({ id, label, username, lastActiveAt }) => ({
    id,
    label,
    username,
    maskedPassword: '••••••',
    active: Boolean(activeUsername) && username.toLowerCase() === activeUsername.toLowerCase(),
    lastActiveAt: lastActiveAt || null
  }));
}

function saveAccounts(incoming, activeUsername = '') {
  const accounts = readAccounts();
  let added = 0;
  let updated = 0;
  for (const entry of incoming) {
    const username = String(entry.username || '').trim();
    const password = String(entry.password ?? '');
    const label = String(entry.label || username).trim().slice(0, 100) || username;
    if (!username || username.length > 128 || !password || password.length > 512) {
      throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    }
    const existing = accounts.find((account) => account.username.toLowerCase() === username.toLowerCase());
    if (existing) {
      existing.label = label;
      existing.encryptedPassword = encryptPassword(password);
      if (username.toLowerCase() === activeUsername.toLowerCase()) existing.lastActiveAt = new Date().toISOString();
      updated++;
    } else {
      accounts.push({
        id: crypto.randomUUID(),
        label,
        username,
        encryptedPassword: encryptPassword(password),
        lastActiveAt: username.toLowerCase() === activeUsername.toLowerCase() ? new Date().toISOString() : null
      });
      added++;
    }
  }
  writeAccounts(accounts);
  return { added, updated };
}

function getCredentials(id) {
  const account = readAccounts().find((entry) => entry.id === id);
  if (!account) return null;
  return { username: account.username, password: decryptPassword(account.encryptedPassword) };
}

function markActive(id) {
  const accounts = readAccounts();
  const account = accounts.find((entry) => entry.id === id);
  if (!account) return false;
  account.lastActiveAt = new Date().toISOString();
  writeAccounts(accounts);
  return true;
}

function markActiveByUsername(username) {
  const accounts = readAccounts();
  const account = accounts.find((entry) => entry.username.toLowerCase() === String(username).toLowerCase());
  if (!account) return false;
  account.lastActiveAt = new Date().toISOString();
  writeAccounts(accounts);
  return true;
}

function removeAccount(id) {
  const accounts = readAccounts();
  const remaining = accounts.filter((entry) => entry.id !== id);
  if (remaining.length === accounts.length) return false;
  writeAccounts(remaining);
  return true;
}

module.exports = { listAccounts, saveAccounts, getCredentials, markActive, markActiveByUsername, removeAccount };
