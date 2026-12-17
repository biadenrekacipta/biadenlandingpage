// Menjalankan dist/server/entry.mjs sungguhan (tanpa SMTP) dan memeriksa header di semua jenis respons + endpoint.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const entry = join(root, 'dist', 'server', 'entry.mjs');
let proc, base;

const portBebas = () => new Promise((res) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

before(async () => {
  assert.ok(existsSync(entry), 'jalankan npm run build dulu');
  const port = await portBebas();
  base = `http://127.0.0.1:${port}`;
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port) };
  for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_TO']) delete env[k];
  proc = spawn(process.execPath, [entry], { env, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { await fetch(base + '/'); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  assert.fail('server tidak jalan');
});
after(() => proc?.kill());

const aset = () => '/_astro/' + readdirSync(join(root, 'dist', 'client', '_astro')).find((n) => n.endsWith('.css'));
const kirim = (data, extra = {}) => fetch(base + '/api/kirim/', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data), ...extra });
const baik = { nama: 'Budi Santoso', email: 'budi@example.com', topik: 'Biaya', pesan: 'Pesan yang cukup panjang untuk lolos.', persetujuan: 'ya' };

test('FR-34 / SEC-6: CSP, nosniff, Referrer-Policy, X-Frame-Options di halaman, aset, 404, endpoint, robots', async () => {
  for (const [path, init, status] of [['/', {}, 200], ['/kebijakan-privasi/', {}, 200], [aset(), {}, 200], ['/og.png', {}, 200], ['/robots.txt', {}, 200], ['/tidak-ada/', {}, 404], ['/api/kirim/', {}, 405], ['/api/kirim/', { method: 'POST' }, 415]]) {
    const r = await fetch(base + path, init);
    assert.equal(r.status, status, path);
    const csp = r.headers.get('content-security-policy') ?? '';
    assert.match(csp, /(^|; )default-src 'self'(;|$)/, path);
    assert.match(csp, /(^|; )form-action 'self'(;|$)/, path);
    assert.match(csp, /(^|; )frame-ancestors 'none'(;|$)/, path);
    assert.match(csp, /(^|; )script-src 'self' https:\/\/cloud\.umami\.is(;|$)/, path);
    assert.match(csp, /(^|; )connect-src 'self' https:\/\/api-gateway\.umami\.dev https:\/\/gateway\.umami\.is(;|$)/, path);
    assert.ok(!/web3forms/i.test(csp), path);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', path);
    assert.equal(r.headers.get('x-frame-options'), 'DENY', path);
    assert.ok(r.headers.get('referrer-policy'), path);
    assert.equal(r.headers.get('x-robots-tag'), null, `${path}: host lokal bukan staging`);
    await r.arrayBuffer();
  }
});

test('FR-34: noindex hanya untuk host staging; cache immutable hanya aset sukses', async () => {
  const stg = await fetch(base + '/', { headers: { Host: 'staging.example.com' } }).catch(() => null);
  // fetch (undici) melarang override Host; tes noindex dilakukan lewat modul header.
  stg?.body?.cancel();
  const { securityHeaders } = await import(new URL('../scripts/security-headers.mjs', import.meta.url));
  assert.equal(securityHeaders('staging.biadenrekacipta.com')['X-Robots-Tag'], 'noindex, nofollow');
  assert.equal(securityHeaders('abc.hostingersite.com')['X-Robots-Tag'], 'noindex, nofollow');
  assert.equal(securityHeaders('biadenrekacipta.com')['X-Robots-Tag'], undefined);
  assert.equal(securityHeaders('biadenrekacipta.com', '/fonts/a.woff2')['Cache-Control'], 'public, max-age=31536000, immutable');
  const r = await fetch(base + aset());
  assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  await r.arrayBuffer();
  const r404 = await fetch(base + '/fonts/tidak-ada.woff2');
  assert.equal(r404.status, 404);
  assert.ok(!/immutable/.test(r404.headers.get('cache-control') ?? ''));
  await r404.arrayBuffer();
});

test('endpoint: tolak Content-Type bukan form dan body terlalu besar', async () => {
  assert.equal((await fetch(base + '/api/kirim/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 415);
  assert.equal((await kirim({ ...baik, pesan: 'x'.repeat(20000) })).status, 413);
});

test('endpoint: validasi gagal -> 400 tanpa mengirim', async () => {
  const r = await kirim({ ...baik, email: 'salah' });
  assert.equal(r.status, 400);
  assert.match(await r.text(), /email/i);
});

test('endpoint: honeypot terisi -> 303 ke /terima-kasih/ tanpa validasi/email', async () => {
  const r = await kirim({ botcheck: 'on' });
  assert.equal(r.status, 303);
  assert.equal(new URL(r.headers.get('location'), base).pathname, '/terima-kasih/');
});

test('endpoint: SMTP kosong -> 503 tanpa detail internal, bukan sukses palsu', async () => {
  const r = await kirim(baik);
  assert.equal(r.status, 503);
  const t = await r.text();
  assert.ok(!/smtp_|nodemailer|stack/i.test(t));
});

// Z-25: endpoint gambar runtime dimatikan; tidak boleh melayani transformasi apa pun.
test('Z-25: /_image mati (404), juga dengan href valid', async () => {
  for (const p of ['/_image', '/_image/', '/_image/?href=%2Ffavicon-32.png&f=webp&w=16', '/_image?href=%2F_astro%2F..%2Fog.png&f=webp']) {
    const r = await fetch(base + p, { redirect: 'manual' });
    assert.ok(!(r.status >= 200 && r.status < 300), `${p}: ${r.status}`);
    assert.ok(!/^image\//.test(r.headers.get('content-type') ?? ''), p);
    await r.arrayBuffer();
  }
  assert.equal((await fetch(base + '/_image/?href=%2Ffavicon-32.png&f=webp&w=16')).status, 404);
});

// S-02: body chunked (tanpa Content-Length) dihentikan di batas adapter, bukan dibaca penuh.
// Aliran tidak pernah selesai: tanpa bodySizeLimit server menunggu terus dan tes habis waktu.
test('endpoint: body chunked tanpa akhir -> 413 tanpa dibaca penuh', async () => {
  const potong = new TextEncoder().encode('pesan=' + 'x'.repeat(4096));
  const henti = AbortSignal.timeout(5000);
  // Berhenti mengalir saat habis waktu supaya kegagalan tidak menggantung proses tes.
  const body = new ReadableStream({ pull: (c) => new Promise((r) => setTimeout(() => { if (henti.aborted) c.close(); else c.enqueue(potong); r(); }, 1)) });
  const r = await fetch(base + '/api/kirim/', { method: 'POST', redirect: 'manual', duplex: 'half', signal: henti, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  assert.equal(r.status, 413);
  await r.arrayBuffer();
});

// H-13: halaman galat memakai stylesheet eksternal (CSP menolak style inline), dan berkasnya tersaji.
test('endpoint: halaman galat tanpa style inline, dengan /galat.css', async () => {
  const r = await kirim({ ...baik, email: 'salah' });
  const t = await r.text();
  assert.ok(!/\sstyle=/.test(t), 'style inline');
  assert.match(t, /<link rel="stylesheet" href="\/galat\.css">/);
  const css = await fetch(base + '/galat.css');
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type') ?? '', /text\/css/);
  await css.arrayBuffer();
});

// H-03: kiriman tidak valid tidak menghabiskan kuota (limiter dihitung sesudah validasi).
test('endpoint: kiriman tidak valid tidak memicu 429', async () => {
  for (let i = 0; i < 8; i++) assert.equal((await kirim({ ...baik, email: 'salah' })).status, 400);
});

test('endpoint: rate limit per IP -> 429 setelah batas', async () => {
  let last;
  for (let i = 0; i < 8; i++) last = (await kirim(baik)).status;
  assert.equal(last, 429);
});

// H-03 / Z-26: lewat proxy (Host apex + X-Forwarded-*), browser tanpa Sec-Fetch-Site tidak lagi 403,
// lintas situs tetap 403, dan X-Forwarded-For dari host terpercaya menjadi kunci limiter.
const lewatProxy = (headers, body) => new Promise((res, rej) => {
  const u = new URL(base);
  const req = httpRequest({ host: u.hostname, port: u.port, path: '/api/kirim/', method: 'POST', headers: {
    Host: 'biadenrekacipta.com', 'X-Forwarded-Proto': 'https', 'Content-Type': 'application/x-www-form-urlencoded',
    'Content-Length': Buffer.byteLength(body), ...headers,
  } }, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); });
  req.on('error', rej);
  req.end(body);
});

test('endpoint: allowedDomains - Origin apex tanpa Sec-Fetch-Site diterima, lintas situs ditolak, IP dari X-Forwarded-For', async () => {
  const isi = new URLSearchParams(baik).toString();
  // IP 127.0.0.1 sudah kena 429 di tes sebelumnya; kunci dari X-Forwarded-For harus terpisah.
  assert.equal(await lewatProxy({ Origin: 'https://biadenrekacipta.com', 'X-Forwarded-For': '203.0.113.7' }, isi), 503);
  assert.equal(await lewatProxy({ Origin: 'https://www.biadenrekacipta.com', Host: 'www.biadenrekacipta.com', 'X-Forwarded-For': '203.0.113.8' }, isi), 503);
  assert.equal(await lewatProxy({ Origin: 'https://evil.example', 'X-Forwarded-For': '203.0.113.9' }, isi), 403);
});
