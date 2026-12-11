/**
 * Regression test: upstream 403 body text must surface through completeLesson.
 *
 * Laravel error bodies use { "message": "..." }, but postHeartbeat only read
 * body.error, so users saw a bare "e-ed ตอบกลับด้วยสถานะ 403" with no detail.
 * Stub returns 403 {"message":"ใจเย็น..."}; completeLesson must throw an
 * UpstreamError with status 403 whose message preserves the upstream text.
 */
const http = require('node:http');

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/sanctum/csrf-cookie') {
    res.writeHead(204, {
      'Set-Cookie': [
        `XSRF-TOKEN=${encodeURIComponent('ENC_BLOB=')}; Path=/; SameSite=Lax`,
        `e_ed_session=${encodeURIComponent('SESS_BLOB=')}; Path=/; HttpOnly`
      ]
    });
    return res.end();
  }
  if (req.method === 'POST' && req.url === '/heartbeat') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'ใจเย็น... กรุณารอสักครู่', code: 'PACING' }));
    });
    return;
  }
  res.writeHead(404).end();
});

async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.UPSTREAM_BASE = `http://127.0.0.1:${server.address().port}`;
  delete require.cache[require.resolve('./services/edClient')];
  const edClient = require('./services/edClient');

  const finish = (code) => server.close(() => process.exit(code));
  try {
    await edClient.completeLesson(4098753, 624733, 2205217, 383, 'test-token');
    console.log('FAIL: expected 403 to be thrown');
    return finish(1);
  } catch (error) {
    const okStatus = error.status === 403;
    const okMsg = typeof error.message === 'string' && error.message.includes('ใจเย็น');
    console.log(`caught HTTP ${error.status}: ${error.message}`);
    if (okStatus && okMsg) {
      console.log('PASS: upstream 403 message preserved');
      return finish(0);
    }
    console.log('FAIL: upstream message lost (generic fallback used)');
    return finish(1);
  }
}

main().catch((e) => { console.error('TEST ERROR', e); server.close(() => process.exit(1)); });
