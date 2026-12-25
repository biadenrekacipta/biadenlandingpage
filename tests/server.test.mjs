// Menjalankan dist/server/entry.mjs sungguhan (tanpa SMTP) dan memeriksa header di semua jenis respons + endpoint.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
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

// P1: www dialihkan ke apex (GET/HEAD), POST tetap dilayani. Tujuan selalu apex (konstanta), apa pun isi path.
const mentah = (path, { host = 'www.biadenrekacipta.com', method = 'GET', headers = {} } = {}) => new Promise((res, rej) => {
  const u = new URL(base);
  const req = httpRequest({ host: u.hostname, port: u.port, path, method, headers: { Host: host, ...headers } }, (r) => { r.resume(); r.on('end', () => res(r)); });
  req.on('error', rej);
  req.end();
});

test('P1: www GET/HEAD -> 301 ke apex dengan path dan query, header keamanan ikut', async () => {
  for (const method of ['GET', 'HEAD']) {
    const r = await mentah('/kebijakan-privasi/?a=1&b=2', { method });
    assert.equal(r.statusCode, 301, method);
    assert.equal(r.headers.location, 'https://biadenrekacipta.com/kebijakan-privasi/?a=1&b=2');
    assert.match(r.headers['content-security-policy'] ?? '', /default-src 'self'/);
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['x-frame-options'], 'DENY');
  }
  assert.equal((await mentah('/', { host: 'WWW.BiadenRekaCipta.com' })).headers.location, 'https://biadenrekacipta.com/');
});

test('P1: path aneh tidak pernah menghasilkan tujuan di luar apex', async () => {
  for (const path of ['//evil.com', '//evil.com/x', '/\\evil.com', '/%5Cevil.com', 'http://evil.com/x', 'https://evil.com', '*', '/a%0d%0aSet-Cookie:x=1', '///evil.com', '/..//evil.com']) {
    const r = await mentah(path).catch(() => null);
    if (!r) continue; // klien/server menolak baris permintaan itu: aman
    if (r.statusCode === 400) continue;
    assert.equal(r.statusCode, 301, path);
    const lokasi = r.headers.location;
    assert.equal(new URL(lokasi).origin, 'https://biadenrekacipta.com', `${path} -> ${lokasi}`);
    assert.ok(!/[\r\n]/.test(lokasi), path);
    assert.equal(r.headers['set-cookie'], undefined, path);
  }
});

test('P1: host lain tidak dialihkan, POST dari www tidak dialihkan', async () => {
  for (const host of ['biadenrekacipta.com', 'localhost', 'staging.biadenrekacipta.com', 'www.biadenrekacipta.com.evil.com', 'evilwww.biadenrekacipta.com']) {
    const r = await mentah('/', { host });
    assert.equal(r.statusCode, 200, host);
    assert.equal(r.headers.location, undefined, host);
  }
  const kosong = await mentah('/', { host: '' }).catch(() => null);
  if (kosong) assert.notEqual(kosong.statusCode, 301);
  const post = await new Promise((res, rej) => {
    const u = new URL(base);
    const body = 'x=1';
    const req = httpRequest({ host: u.hostname, port: u.port, path: '/api/kirim/', method: 'POST', headers: { Host: 'www.biadenrekacipta.com', 'Content-Type': 'application/json', 'Content-Length': 3 } }, (r) => { r.resume(); r.on('end', () => res(r.statusCode)); });
    req.on('error', rej); req.end(body);
  });
  assert.equal(post, 415);
});

// P2: HSTS 30 hari, hanya apex dan www produksi, tanpa includeSubDomains/preload.
test('P2: HSTS hanya untuk host produksi, 30 hari, tanpa includeSubDomains dan preload', async () => {
  const { securityHeaders } = await import(new URL('../scripts/security-headers.mjs', import.meta.url));
  for (const host of ['biadenrekacipta.com', 'www.biadenrekacipta.com', 'BiadenRekaCipta.com']) {
    assert.equal(securityHeaders(host)['Strict-Transport-Security'], 'max-age=2592000', host);
  }
  for (const host of ['', 'localhost', '127.0.0.1:3000', 'staging.biadenrekacipta.com', 'bitechnos.biadenrekacipta.com', 'abc.hostingersite.com', 'biadenrekacipta.com.evil.com', 'xbiadenrekacipta.com']) {
    assert.equal(securityHeaders(host)['Strict-Transport-Security'], undefined, host);
  }
  const prod = await mentah('/', { host: 'biadenrekacipta.com' });
  assert.equal(prod.headers['strict-transport-security'], 'max-age=2592000');
  assert.ok(!/includeSubDomains|preload/i.test(prod.headers['strict-transport-security']));
  const lokal = await fetch(base + '/');
  assert.equal(lokal.headers.get('strict-transport-security'), null);
  await lokal.arrayBuffer();
  assert.equal((await mentah('/x/', { host: 'www.biadenrekacipta.com' })).headers['strict-transport-security'], 'max-age=2592000', 'redirect www juga membawa HSTS');
});

// P3: halaman galat form punya <main>, identitas penerbit, tautan kontak dari site.json, tema.js, tanpa isian pengguna.
test('P3: halaman galat -> main, nama penerbit ke beranda, email dan WhatsApp dari site.json, tema.js sebelum CSS', async () => {
  const site = JSON.parse(readFileSync(join(root, 'src/content/site.json'), 'utf8'))[0];
  const r = await kirim({ ...baik, email: 'salah', nama: 'ZZ-<b>unik</b>' });
  assert.equal(r.status, 400);
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  const t = await r.text();
  assert.match(t, /<meta name="robots" content="noindex">/);
  assert.match(t, /<main[ >]/);
  assert.match(t, new RegExp(`<a[^>]*href="/"[^>]*>[^<]*${site.nama}`));
  assert.ok(t.includes(`href="mailto:${site.email}`), 'tautan email');
  assert.ok(t.includes(`href="https://wa.me/${site.whatsapp.replace(/[\s()+-]/g, '')}`), 'tautan WhatsApp');
  const skrip = t.indexOf('<script src="/tema.js"></script>');
  assert.ok(skrip > 0 && skrip < t.indexOf('rel="stylesheet"'), 'tema.js sebelum CSS');
  assert.ok(!/\s(style|on\w+)=|<script(?![^>]*src=)/i.test(t), 'tanpa inline');
  assert.ok(!t.includes('ZZ-') && !t.includes('budi@example.com'), 'tidak memuat isian pengguna');
  const tema = await fetch(base + '/tema.js');
  assert.equal(tema.status, 200);
  await tema.arrayBuffer();
  // 415, dan 429/503 (tergantung kuota IP lokal yang sudah dipakai tes sebelumnya): semua lewat halaman yang sama.
  for (const x of [await fetch(base + '/api/kirim/', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' }), await kirim(baik)]) {
    assert.ok([415, 429, 503].includes(x.status), String(x.status));
    assert.match(await x.text(), /<main[ >][\s\S]*mailto:/);
  }
});

test('P3: galat.css mengikuti data-theme dan perangkat dengan nilai yang sama', () => {
  const css = readFileSync(join(root, 'public/galat.css'), 'utf8');
  const blok = (re) => (re.exec(css)?.[1] ?? '').replace(/\s+/g, ' ').trim();
  const pilihan = blok(/:root\[data-theme='dark'\] \{([^}]*)\}/);
  const perangkat = blok(/prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme='light'\]\) \{([^}]*)\}/);
  assert.ok(pilihan && perangkat, 'blok gelap tidak lengkap');
  assert.equal(pilihan, perangkat);
  assert.match(css, /:root\[data-theme='light'\]|:root \{ color-scheme: light/);
});
