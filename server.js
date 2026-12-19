require('dotenv').config({ override: true });

const express = require('express');
const compression = require('compression');
const crypto = require('node:crypto');
const path = require('node:path');
const authRoutes = require('./routes/auth');
const accountsRoutes = require('./routes/accounts');
const courseRoutes = require('./routes/courses');
const syncRoutes = require('./routes/sync');
const edClient = require('./services/edClient');

const app = express();
const siteUsername = process.env.SITE_USERNAME;
const sitePassword = process.env.SITE_PASSWORD;

if (!siteUsername || !sitePassword) {
  throw new Error('SITE_USERNAME and SITE_PASSWORD must be configured');
}

const expectedCredentials = Buffer.from(`${siteUsername}:${sitePassword}`);
const siteSessionCookie = 'eed_site_session';
const siteSessionToken = crypto.createHmac('sha256', expectedCredentials).update('e-ed-site-session').digest('hex');
app.use((req, res, next) => {
  const session = req.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${siteSessionCookie}=`))?.slice(siteSessionCookie.length + 1);
  const sessionBuffer = Buffer.from(session || '');
  if (sessionBuffer.length === siteSessionToken.length && crypto.timingSafeEqual(sessionBuffer, Buffer.from(siteSessionToken))) {
    return next();
  }

  const encoded = req.get('authorization')?.match(/^Basic\s+(.+)$/i)?.[1];
  const supplied = encoded ? Buffer.from(encoded, 'base64') : Buffer.alloc(0);
  if (supplied.length === expectedCredentials.length && crypto.timingSafeEqual(supplied, expectedCredentials)) {
    const secure = req.get('x-forwarded-proto') === 'https' ? '; Secure' : '';
    res.set('Set-Cookie', `${siteSessionCookie}=${siteSessionToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`);
    return next();
  }

  res.set('WWW-Authenticate', 'Basic realm="e-ed", charset="UTF-8"').sendStatus(401);
});

app.use(compression());
app.use(express.json());
app.use('/api', authRoutes);
app.use('/api', accountsRoutes);
app.use('/api', courseRoutes);
app.use('/api', syncRoutes);

// Health check endpoint - no auth required for UptimeRobot
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    uptime: process.uptime(),
    activeJobs: 0, // Will be updated by job manager
    timestamp: new Date().toISOString()
  });
});

app.use(express.static(path.join(__dirname, 'public')));

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`http://localhost:${port}`);
  console.log(`Gemini model: ${edClient.GEMINI_MODEL}`);
  console.log(`Gemini API key: ${process.env.GEMINI_API_KEY ? 'configured' : 'missing'}`);
});
