require('dotenv').config({ override: true });

const express = require('express');
const path = require('node:path');
const authRoutes = require('./routes/auth');
const courseRoutes = require('./routes/courses');
const syncRoutes = require('./routes/sync');
const edClient = require('./services/edClient');

const app = express();
app.use(express.json());
app.use('/api', authRoutes);
app.use('/api', courseRoutes);
app.use('/api', syncRoutes);
app.use(express.static(path.join(__dirname, 'public')));

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`http://localhost:${port}`);
  console.log(`Gemini model: ${edClient.GEMINI_MODEL}`);
  console.log(`Gemini API key: ${process.env.GEMINI_API_KEY ? 'configured' : 'missing'}`);
});
