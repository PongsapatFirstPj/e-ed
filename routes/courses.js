const express = require('express');
const edClient = require('../services/edClient');

const router = express.Router();

router.get('/courses', async (req, res) => {
  const { username, token } = req.query;
  if (!username || !token) {
    return res.status(400).json({ error: 'กรุณาเข้าสู่ระบบใหม่เพื่อดูรายวิชา' });
  }

  try {
    const courses = await edClient.getCourses(username, token);
    return res.status(200).json(courses);
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.get('/courses/:courseId/progress', async (req, res) => {
  const token = req.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { recid } = req.query;
  if (!/^\d+$/.test(req.params.courseId) || !/^\d+$/.test(String(recid || '')) || !token) {
    return res.status(400).json({ error: 'ข้อมูลรายวิชาหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }

  try {
    const progress = await edClient.getProgressPercent(req.params.courseId, recid, token);
    return res.status(200).json(progress);
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

router.get('/courses/:courseId/items', async (req, res) => {
  const token = req.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { recid } = req.query;
  if (!/^\d+$/.test(req.params.courseId) || !/^\d+$/.test(String(recid || '')) || !token) {
    return res.status(400).json({ error: 'ข้อมูลรายวิชาหรือการเข้าสู่ระบบไม่ถูกต้อง' });
  }

  try {
    const items = await edClient.getCourseItems(req.params.courseId, recid, token);
    return res.status(200).json(items);
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message });
  }
});

module.exports = router;
