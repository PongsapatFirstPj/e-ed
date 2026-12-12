const express = require('express');
const accountsStore = require('../services/accountsStore');
const edClient = require('../services/edClient');

const router = express.Router();

function parseImportLine(line) {
  if (line.includes('|')) {
    const [username, password, ...labelParts] = line.split('|');
    return { username: username.trim(), password: password.trim(), label: labelParts.join('|').trim() };
  }
  const separator = line.indexOf(':');
  if (separator > 0) {
    const username = line.slice(0, separator).trim();
    return { username, password: line.slice(separator + 1).trim(), label: username };
  }
  const match = line.match(/^(\S+)\s+(.+)$/);
  if (match) return { username: match[1], password: match[2].trim(), label: match[1] };
  throw new Error('รูปแบบบรรทัดไม่ถูกต้อง');
}

function getIncomingAccounts(body) {
  if (typeof body === 'string') return body.split(/\r?\n/).filter((line) => line.trim()).map(parseImportLine);
  const text = body?.bulkText ?? body?.importText ?? body?.text;
  if (typeof text === 'string') return text.split(/\r?\n/).filter((line) => line.trim()).map(parseImportLine);
  if (Array.isArray(body?.accounts)) return body.accounts;
  return [body || {}];
}

router.get('/accounts', (req, res) => {
  try {
    return res.json({ accounts: accountsStore.listAccounts(String(req.query.activeUsername || '')) });
  } catch (error) {
    console.error('Accounts read error:', error);
    return res.status(500).json({ error: 'อ่านรายการบัญชีไม่สำเร็จ' });
  }
});

router.post('/accounts/bulk', (req, res) => {
  try {
    const incoming = getIncomingAccounts(req.body);
    if (!incoming.length || incoming.length > 200) {
      return res.status(400).json({ error: 'เพิ่มได้ครั้งละ 1–200 บัญชี' });
    }
    const counts = accountsStore.saveAccounts(incoming, String(req.body?.activeUsername || ''));
    // Return accounts list so frontend can immediately update UI without extra fetch
    const accounts = accountsStore.listAccounts(String(req.body?.activeUsername || ''));
    return res.status(200).json({ ...counts, accounts });
  } catch (error) {
    return res.status(400).json({ error: error.message || 'บันทึกบัญชีไม่สำเร็จ' });
  }
});

router.post('/accounts/:id/login', async (req, res) => {
  try {
    const credentials = accountsStore.getCredentials(req.params.id);
    if (!credentials) return res.status(404).json({ error: 'ไม่พบบัญชีที่บันทึกไว้' });
    const session = await edClient.login(credentials.username, credentials.password);
    try { accountsStore.markActive(req.params.id); }
    catch (error) { console.warn('Could not update saved account activity:', error.message); }
    return res.status(200).json(session);
  } catch (error) {
    console.error('Saved account login error:', error);
    return res.status(error.status || 502).json({ error: error.message || 'เข้าสู่ระบบไม่สำเร็จ' });
  }
});

router.delete('/accounts/:id', (req, res) => {
  try {
    if (!accountsStore.removeAccount(req.params.id)) return res.status(404).json({ error: 'ไม่พบบัญชีที่บันทึกไว้' });
    return res.status(204).end();
  } catch (error) {
    console.error('Accounts delete error:', error);
    return res.status(500).json({ error: 'ลบบัญชีไม่สำเร็จ' });
  }
});

module.exports = router;
