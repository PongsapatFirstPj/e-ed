// Backend sync job queue tests
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const crypto = require('node:crypto');

let server;
let baseUrl;
const syncRouter = require('../routes/sync');
const siteUsername = 'test-user';
const sitePassword = 'test-pass';
const testAuth = 'Basic ' + Buffer.from(`${siteUsername}:${sitePassword}`).toString('base64');

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api', syncRouter);

  // Add health endpoint for testing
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

test('POST /api/sync/jobs/start validates videoTargetPercent (must be 60 or 100)', async () => {
  const invalidValues = [0, 30, 45, 70, 80, 90, 150];
  for (const value of invalidValues) {
    const res = await fetch(`${baseUrl}/api/sync/jobs/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': testAuth },
      body: JSON.stringify({ courses: [], videoTargetPercent: value })
    });
    assert.strictEqual(res.status, 400, `Should reject videoTargetPercent ${value}`);
  }
});

test('POST /api/sync/jobs/start accepts videoTargetPercent 60 or 100', async () => {
  const validValues = [60, 100];
  for (const value of validValues) {
    const res = await fetch(`${baseUrl}/api/sync/jobs/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': testAuth },
      body: JSON.stringify({ courses: [], videoTargetPercent: value })
    });
    assert.strictEqual(res.status, 202, `Should accept videoTargetPercent ${value}`);
    const data = await res.json();
    assert.ok(data.jobId, 'Should return jobId');
    assert.strictEqual(data.status, 'running');
  }
});

test('POST /api/sync/jobs/start returns 202 immediately with jobId', async () => {
  const res = await fetch(`${baseUrl}/api/sync/jobs/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': testAuth },
    body: JSON.stringify({ courses: [], videoTargetPercent: 100 })
  });

  assert.strictEqual(res.status, 202);
  const data = await res.json();
  assert.ok(typeof data.jobId === 'string');
  assert.ok(data.jobId.length > 0);
  assert.strictEqual(data.status, 'running');
});

test('GET /api/sync/jobs/:jobId returns job status', async () => {
  // Start a job
  const startRes = await fetch(`${baseUrl}/api/sync/jobs/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': testAuth },
    body: JSON.stringify({ courses: [], videoTargetPercent: 100 })
  });
  const startData = await startRes.json();
  const jobId = startData.jobId;

  // Get job status
  const res = await fetch(`${baseUrl}/api/sync/jobs/${jobId}`, {
    headers: { 'Authorization': testAuth }
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.jobId, jobId);
  assert.ok(['running', 'completed', 'stopped', 'failed'].includes(data.status));
});

test('POST /api/sync/jobs/:jobId/stop stops the job', async () => {
  // Start a job
  const startRes = await fetch(`${baseUrl}/api/sync/jobs/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': testAuth },
    body: JSON.stringify({ courses: [], videoTargetPercent: 100 })
  });
  const startData = await startRes.json();
  const jobId = startData.jobId;

  // Stop the job
  const stopRes = await fetch(`${baseUrl}/api/sync/jobs/${jobId}/stop`, {
    method: 'POST',
    headers: { 'Authorization': testAuth }
  });
  assert.strictEqual(stopRes.status, 200);
  const stopData = await stopRes.json();
  assert.strictEqual(stopData.status, 'stopped');

  // Verify job is stopped
  const getRes = await fetch(`${baseUrl}/api/sync/jobs/${jobId}`, {
    headers: { 'Authorization': testAuth }
  });
  const getData = await getRes.json();
  assert.strictEqual(getData.status, 'stopped');
});
