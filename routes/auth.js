const express = require('express');
const edClient = require('../services/edClient');
const accountsStore = require('../services/accountsStore');

const router = express.Router();

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน' });
  }

  try {
    const result = await edClient.login(username, password);
    try { accountsStore.markActiveByUsername(result.username); }
    catch (error) { console.warn('Could not update saved account activity:', error.message); }
    return res.status(200).json(result);
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

module.exports = router;
