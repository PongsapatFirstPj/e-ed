const PORTAL = 'owner:rinrising';
const basic = 'Basic ' + Buffer.from(PORTAL).toString('base64');
const STUDENT_USER = '6811678174897';
const STUDENT_PASS = 'ch144545';

function shapeKeys(v, depth = 0) {
  if (depth > 2) return typeof v;
  if (Array.isArray(v)) return { type: 'array', length: v.length, firstKeys: v[0] ? shapeKeys(v[0], depth + 1) : null };
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v)) out[k] = shapeKeys(v[k], depth + 1);
    return out;
  }
  return typeof v;
}
function findNameKeys(v, path = '', hits = []) {
  if (Array.isArray(v)) { v.slice(0, 1).forEach((x, i) => findNameKeys(x, `${path}[${i}]`, hits)); return hits; }
  if (v && typeof v === 'object') {
    for (const [k, val] of Object.entries(v)) {
      if (/full.?name|display.?name|student|user/i.test(k)) hits.push(`${path}.${k} : ${typeof val}${typeof val === 'string' ? ` (len ${val.length})` : ''}`);
      if (val && typeof val === 'object') findNameKeys(val, `${path}.${k}`, hits);
    }
  }
  return hits;
}
async function probe(label, url, opts = {}) {
  try {
    const r = await fetch(url, { ...opts, headers: { Authorization: basic, ...(opts.headers || {}) } });
    const text = await r.text();
    let body; try { body = JSON.parse(text); } catch { body = text.slice(0, 200); }
    console.log(`\n=== ${label} ===`);
    console.log('status:', r.status);
    console.log('shape:', JSON.stringify(shapeKeys(body)).slice(0, 1500));
    if (body && typeof body === 'object') console.log('nameish keys:', findNameKeys(body).join(' | ') || '(none)');
    if (body && body.error) console.log('error:', String(body.error).slice(0, 200));
    return { status: r.status, body };
  } catch (e) { console.log(`\n=== ${label} === ERROR ${e.message}`); return { status: 0, body: null }; }
}
(async () => {
  await probe('supplied pattern: username only, no token', `https://e-ed.onrender.com/api/courses?username=${STUDENT_USER}`);
  await probe('empty username', `https://e-ed.onrender.com/api/courses?username=`);
  await probe('no params', `https://e-ed.onrender.com/api/courses`);
  // login via proxy (password in JSON body only; token never logged)
  const login = await probe('POST /api/login (keys only)', 'https://e-ed.onrender.com/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: STUDENT_USER, password: STUDENT_PASS }) });
  const token = login.body && login.body.token;
  if (token) {
    await probe('courses with Bearer header, username only (no token in URL)', `https://e-ed.onrender.com/api/courses?username=${STUDENT_USER}`, { headers: { Authorization: `Bearer ${token}` } });
    console.log('\n=== courses with ?username + ?token (existing contract, token redacted) ===');
    const u = `https://e-ed.onrender.com/api/courses?${new URLSearchParams({ username: STUDENT_USER, token })}`;
    const r = await fetch(u, { headers: { Authorization: basic } });
    const body = await r.json().catch(() => null);
    console.log('status:', r.status);
    console.log('shape:', JSON.stringify(shapeKeys(body)).slice(0, 1500));
    if (body) console.log('nameish keys:', findNameKeys(body).join(' | ') || '(none)');
  } else console.log('\nlogin did not return token; stopping');
})();
