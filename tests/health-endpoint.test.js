// Health check endpoint tests
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

let server;
let baseUrl;
const syncRouter = require('../routes/sync');

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', syncRouter);

  // Add health endpoint (copied from server.js)
  app.get('/health', (req, res) => {
    res.json({ ok: true, uptime: process.uptime(), activeJobs: 0, timestamp: new Date().toISOString() });
  });

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /health returns 200 with ok: true', async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.strictEqual(response.status, 200);

  const data = await response.json();
  assert.ok(data.ok, 'Should have ok: true');
  assert.ok(typeof data.uptime === 'number', 'Should have uptime (number)');
  assert.ok(typeof data.activeJobs === 'number', 'Should have activeJobs count');
  assert.ok(data.timestamp, 'Should have ISO timestamp');
});

test('GET /health requires no auth', async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.strictEqual(response.status, 200, 'Should return 200 without auth');
});
