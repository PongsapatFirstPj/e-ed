/**
 * Regression test: HTTP 419 on lesson completion (POST /heartbeat).
 *
 * Root cause: edClient sent BOTH X-XSRF-TOKEN and X-CSRF-TOKEN with the
 * decoded *encrypted* XSRF cookie value. Laravel's VerifyCsrfToken reads
 * X-CSRF-TOKEN raw (plaintext session token expected) with precedence over
 * X-XSRF-TOKEN (which it decrypts), so the encrypted blob always mismatched
 * -> 419. Verified live 2026-12-10: variant with X-XSRF-TOKEN only -> 200.
 *
 * This stub emulates that exact Laravel precedence. Before the fix,
 * completeLesson() must fail with 419 (RED); after removing X-CSRF-TOKEN
 * it must succeed (GREEN).
 */
const http = require('node:http');

const PLAINTEXT = 'PLAINTEXT_SESSION_TOKEN';
const ENC_BLOB_DECODED = 'ENC_BLOB='; // what decodeURIComponent(cookie) yields

let handshakes = 0;
let heartbeatAttempts = 0;

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/sanctum/csrf-cookie') {
    handshakes++;
    res.writeHead(204, {
      'Set-Cookie': [
        `XSRF-TOKEN=${encodeURIComponent(ENC_BLOB_DECODED)}; Path=/; SameSite=Lax`,
        `e_ed_session=${encodeURIComponent('SESS_BLOB=')}; Path=/; HttpOnly`
      ]
    });
    return res.end();
  }
  if (req.method === 'POST' && req.url === '/heartbeat') {
    heartbeatAttempts++;
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      // Emulate Laravel VerifyCsrfToken::getTokenFromRequest precedence:
      // X-CSRF-TOKEN is used RAW; only X-XSRF-TOKEN is decrypted.
      let presented;
      if (req.headers['x-csrf-token'] !== undefined) {
        presented = req.headers['x-csrf-token'];
      } else if (req.headers['x-xsrf-token'] !== undefined) {
        presented = req.headers['x-xsrf-token'] === ENC_BLOB_DECODED ? PLAINTEXT : req.headers['x-xsrf-token'];
      }
      if (presented === PLAINTEXT) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, percent: 100, item_complete: 'Y' }));
      }
      res.writeHead(419, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ message: 'CSRF token mismatch.' }));
    });
    return;
  }
  res.writeHead(404).end();
});

async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  process.env.UPSTREAM_BASE = `http://127.0.0.1:${port}`;

  // Fresh module load so UPSTREAM_BASE is read from the stub env.
  delete require.cache[require.resolve('./services/edClient')];
  const edClient = require('./services/edClient');

  const finish = (code) => server.close(() => process.exit(code));
  try {
    const result = await edClient.completeLesson(4300209, 891009, 2329781, 0, 'test-token');
    if (result && result.success === true) {
      console.log(`PASS: completeLesson succeeded (handshakes=${handshakes}, heartbeatAttempts=${heartbeatAttempts})`);
      return finish(0);
    }
    console.log('FAIL: unexpected result', result);
    return finish(1);
  } catch (error) {
    console.log(`FAIL (expected before fix): completeLesson threw HTTP ${error.status}: ${error.message} (handshakes=${handshakes}, heartbeatAttempts=${heartbeatAttempts})`);
    return finish(1);
  }
}

main().catch((e) => { console.error('TEST ERROR', e); server.close(); process.exit(1); });
