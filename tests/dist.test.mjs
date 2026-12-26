import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
// Adapter node: aset statis ada di dist/client, server di dist/server.
const dist = process.env.DIST_DIR || join(root, 'dist', 'client');
const UMAMI_HOST = 'cloud.umami.is';

function walk(dir, ext, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}
const htmlFiles = () => walk(dist, '.html').map((p) => [p, readFileSync(p, 'utf8')]);

test('dist/ ada (jalankan npm run build dulu)', () => {
  assert.ok(existsSync(dist), `tidak ada ${dist}`);
  assert.ok(htmlFiles().length > 0);
});

test('BUG-4: setiap href="#x" punya id="x"', () => {
  for (const [p, html] of htmlFiles()) {
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const m of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(m[1]), `${p}: #${m[1]} tanpa id`);
  }
});

test('SEC-4 / GR-15: tidak ada <script src> eksternal selain Umami', () => {
  for (const [p, html] of htmlFiles()) {
    for (const m of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) {
      const src = m[1];
      if (/^(https?:)?\/\//.test(src)) assert.equal(new URL(src, 'https://x').host, UMAMI_HOST, `${p}: ${src}`);
    }
  }
});

test('SEC-10: target=_blank dan link eksternal pakai rel="noopener noreferrer"', () => {
  for (const [p, html] of htmlFiles()) {
    for (const m of html.matchAll(/<a\b[^>]*>/g)) {
      const tag = m[0];
      const blank = /target="_blank"/.test(tag);
      const ext = /href="https?:\/\//.test(tag);
      if (blank || ext) assert.match(tag, /rel="[^"]*noopener[^"]*noreferrer[^"]*"|rel="[^"]*noreferrer[^"]*noopener[^"]*"/, `${p}: ${tag}`);
    }
  }
});

test('SEC-3 / GR-14: tidak ada set:html di src/', () => {
  const files = [...walk(join(root, 'src'), '.astro'), ...walk(join(root, 'src'), '.ts')];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    if (f.replaceAll('\\', '/').endsWith('src/components/JsonLd.astro')) {
      // t22: satu pengecualian, hanya bila JSON di-escape (< jadi u003c) sebelum ditulis.
      assert.ok(src.includes("replace(/</g, '" + String.fromCharCode(92, 92) + "u003c')"), 'JsonLd.astro harus meng-escape <');
      continue;
    }

    assert.ok(!src.includes('set:html'), f);
  }
});

const SITE_URL = process.env.SITE_URL || 'http://localhost:4321';

// Header keamanan di hosting Node dipasang oleh dist/server/entry.mjs (scripts/security-headers.mjs); asersi header ada di tests/server.test.mjs.
// Tes .htaccess di bawah menjaga berkas lama yang masih disalin dari public/ (dibahas di Stage 2).
const htaccess = () => readFileSync(join(dist, '.htaccess'), 'utf8');
const htaccessLines = () => htaccess().split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const cspHeader = () => /^Header always set Content-Security-Policy "([^"]+)"$/m.exec(htaccessLines().join('\n'))[1];

const serverDir = join(dirname(dist), 'server');
test('FR-34 / SEC-7: dist/server/entry.mjs membungkus entry Astro dengan modul header keamanan', () => {
  const entry = readFileSync(join(serverDir, 'entry.mjs'), 'utf8');
  assert.match(entry, /securityHeaders\(/);
  assert.match(entry, /astro-entry\.mjs/);
  assert.ok(existsSync(join(serverDir, 'astro-entry.mjs')) && existsSync(join(serverDir, 'security-headers.mjs')));
});

test('Hostinger: .htaccess memaksa HTTPS, clean URL /x/index.html, ErrorDocument 404, cache aset, kompresi', () => {
  const h = htaccessLines().join('\n');
  assert.match(h, /^RewriteEngine On$/m);
  assert.match(h, /^RewriteCond %\{HTTPS\} !=on$/m);
  assert.match(h, /^RewriteRule \^ https:\/\/%\{HTTP_HOST\}%\{REQUEST_URI\} \[R=301,L\]$/m);
  assert.match(h, /^RewriteRule \^\(\.\*\/\)\?index\\\.html\$ \/\$1 \[R=301,L\]$/m);
  assert.match(h, /^ErrorDocument 404 \/404\.html$/m);
  assert.ok(existsSync(join(dist, '404.html')), '404.html harus ada untuk ErrorDocument');
  assert.match(h, /^RewriteRule \^_astro\/ - \[E=ASSET_IMMUTABLE:1\]$/m);
  assert.match(h, /^RewriteRule \^fonts\/ - \[E=ASSET_IMMUTABLE:1\]$/m);
  assert.match(h, /^Header set Cache-Control "public, max-age=31536000, immutable" env=ASSET_IMMUTABLE$/m);
  assert.match(h, /^AddOutputFilterByType DEFLATE .*text\/html/m);
  assert.match(h, /ftp-deploy-sync-state/);
});

test('Hostinger: tiap direktif modul dibungkus <IfModule> seimbang (tanpa itu modul hilang = HTTP 500)', () => {
  const stack = [];
  const MODULE_DIRECTIVES = {
    mod_headers: /^Header /, mod_rewrite: /^Rewrite(Engine|Cond|Rule) /, mod_deflate: /^AddOutputFilterByType /,
    mod_setenvif: /^SetEnvIf/, mod_authz_core: /^Require /, mod_autoindex: /^Options /, mod_mime: /^AddType /,
  };
  for (const l of htaccessLines()) {
    const open = /^<IfModule (!?)(mod_\w+)\.c>$/.exec(l);
    if (open) { stack.push(open[2]); continue; }
    if (/^<FilesMatch "[^"]+">$/.test(l)) { stack.push('FilesMatch'); continue; }
    if (l === '</FilesMatch>') { assert.equal(stack.pop(), 'FilesMatch', '</FilesMatch> tidak seimbang'); continue; }
    if (l === '</IfModule>') { assert.ok(stack.length && stack.pop() !== 'FilesMatch', 'penutup </IfModule> berlebih'); continue; }
    assert.ok(!/^</.test(l), `tag tak dikenal: ${l}`);
    for (const [mod, re] of Object.entries(MODULE_DIRECTIVES)) if (re.test(l)) assert.ok(stack.includes(mod), `${l} di luar <IfModule ${mod}.c>`);
  }
  assert.equal(stack.length, 0, '<IfModule> tidak ditutup');
});

test('Hostinger: tidak ada sisa _headers/_redirects Cloudflare di dist', () => {
  assert.ok(!existsSync(join(dist, '_headers')));
  assert.ok(!existsSync(join(dist, '_redirects')));
});

test('TC-6: tidak ada script inline (kecuali JSON-LD) dan tidak ada style inline', () => {
  for (const [p, html] of htmlFiles()) {
    for (const m of html.matchAll(/<script\b([^>]*)>/g)) {
      if (/\bsrc=/.test(m[1]) || /type="application\/ld\+json"/.test(m[1])) continue;
      assert.fail(`${p}: script inline ${m[0]}`);
    }
    assert.ok(!/<style\b/.test(html), `${p}: <style> inline melanggar CSP`);
  }
});

test('BUG-7 / SEO-4: semua canonical memakai host SITE_URL', () => {
  const host = new URL(SITE_URL).host;
  for (const [p, html] of htmlFiles()) {
    const m = /<link rel="canonical" href="([^"]+)"/.exec(html);
    assert.ok(m, `${p}: tidak ada canonical`);
    assert.equal(new URL(m[1]).host, host, p);
  }
});

test('SEO-3: robots.txt menunjuk sitemap-index.xml di host SITE_URL', () => {
  const r = readFileSync(join(dist, 'robots.txt'), 'utf8');
  const line = r.split(/\r?\n/).find((l) => l.startsWith('Sitemap:'));
  assert.equal(line, `Sitemap: ${new URL('sitemap-index.xml', SITE_URL).href}`);
});

test('FR-16: sitemap tidak memuat /terima-kasih/', () => {
  for (const f of walk(dist, '.xml')) assert.ok(!readFileSync(f, 'utf8').includes('terima-kasih'), f);
});

test('FR-1 / SEO-6 (2026-12-22): beranda punya tepat satu h1 = judul, CTA utama dan Tanya CS di hero, badge hero maks 3', () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)[1], esc(loadJson('site')[0].judul));
  const hero = /<section class="hero"[\s\S]*?<\/section>/.exec(html)[0];
  assert.match(hero, /<a [^>]*href="#ajukan"[^>]*data-umami-event="cta-ajukan"[^>]*>Ajukan naskah<\/a>/);
  assert.match(hero, /<a [^>]*href="#tanya"[^>]*>Tanya CS<\/a>/);
  const badge = /<ul class="badges"[\s\S]*?<\/ul>/.exec(hero)?.[0] ?? '';
  assert.ok((badge.match(/<li\b/g) || []).length <= 3);
});

test('FR-2 / BUG-4: nav hanya berisi anchor ke section yang ada, menu mobile <details>, tanpa script', () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const nav = /<header class="nav"[\s\S]*?<\/header>/.exec(html)?.[0];
  assert.ok(nav, 'header nav tidak ada');
  assert.match(nav, /<details class="nav-mobile"/);
  assert.ok(!/<script/.test(nav), 'nav tidak boleh berisi script');
  const ids = new Set([...html.matchAll(/<section[^>]*\sid="([^"]+)"/g)].map((m) => m[1]));
  const links = [...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  assert.ok(links.length > 0);
  // Keputusan 2026-12-17: tombol header menuju pilihan jurnal.
  assert.match(nav, /<a [^>]*class="tombol nav-cta"[^>]*href="#ajukan"[^>]*>Ajukan naskah<\/a>/);
  for (const id of links) assert.ok(ids.has(id), `nav menaut ke #${id} yang tidak ada`);
  // tiap section tampil punya link di nav
  for (const id of ids) assert.ok(links.includes(id), `section #${id} tidak ada di nav`);
});

test('BUG-3: semua section[id] mendapat scroll-margin-top setinggi header', () => {
  const cssFile = walk(join(dist, '_astro'), '.css').map((f) => readFileSync(f, 'utf8')).join('\n');
  assert.match(cssFile, /section\[id\][^{]*\{[^}]*scroll-margin-top:\s*var\(--header-h\)/);
});

const loadJson = (f) => JSON.parse(readFileSync(join(root, 'src/content', `${f}.json`), 'utf8'));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

test('FR-5: paragraf pembuka profil sama persis dengan site.profil', () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const profil = /<section id="profil"[\s\S]*?<\/section>/.exec(html)?.[0];
  assert.ok(profil, 'section profil tidak ada');
  const lead = /<p class="profil-lead"[^>]*>([\s\S]*?)<\/p>/.exec(profil)?.[1];
  assert.equal(lead, esc(loadJson('site')[0].profil));
});

test('FR-7 / GEO-5 (2026-12-22): kontak di #tanya dan footer identik (satu sumber site.json)', () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const kontak = [...html.matchAll(/<address class="kontak[^"]*"[^>]*>([\s\S]*?)<\/address>/g)].map((m) => m[1]);
  assert.equal(kontak.length, 2, 'harus ada di tanya dan footer');
  assert.equal(kontak[0], kontak[1]);
  const s = loadJson('site')[0];
  for (const v of [s.email, s.whatsapp, s.lokasi].filter(Boolean)) assert.ok(kontak[0].includes(esc(v)), v);
});

test('FR-8 / BR-3: setiap klaim angka tampil bersama sumbernya', () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const klaim = loadJson('site')[0].klaimAngka;
  assert.equal((html.match(/class="klaim-item"/g) || []).length, klaim.length);
  for (const k of klaim) assert.ok(html.includes(`Sumber: ${esc(k.sumber)}`), k.label);
});

test('FR-6 / SEC-9: dist hanya memuat legalitas terverifikasi, link bukti pakai rel aman', () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const items = loadJson('legalitas');
  const ok = items.filter((i) => i.terverifikasi === true && i.nilai.trim() !== '');
  const blok = /<div class="legal"[\s\S]*?<\/ul>/.exec(html)?.[0] ?? '';
  assert.equal((blok.match(/class="legal-item"/g) || []).length, ok.length);
  for (const i of items.filter((x) => !ok.includes(x))) {
    if (i.nilai.trim() === '' || ok.some((o) => o.nilai === i.nilai)) continue;
    assert.ok(!blok.includes(esc(i.nilai)), `legalitas tak terverifikasi bocor: ${i.label}`);
  }
  for (const m of blok.matchAll(/<a [^>]*>/g)) assert.match(m[0], /rel="noopener noreferrer"/);
});

test('FR-9 (2026-11-17): alur punya satu <li> per tahap tanpa durasi/biaya, CTA ke CS', () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const sec = /<section id="alur"[\s\S]*?<\/section>/.exec(html)?.[0];
  assert.ok(sec, 'section alur tidak ada');
  const alur = loadJson('alur');
  const items = sec.match(/<li class="alur-item"[\s\S]*?<\/li>/g) || [];
  assert.equal(items.length, alur.length);
  for (const li of items) assert.ok(!/<dt[^>]*>(Durasi|Biaya)<\/dt>/.test(li));
  assert.ok(sec.includes(`Prosesnya jelas dalam ${alur.length} langkah.`));
  assert.match(sec, /<a [^>]*href="https:\/\/wa\.me\/\d+[^"]*"[^>]*>Tanya CS di WhatsApp/);
});

test('FR-10 / FR-11: grup syarat (hanya yang berdata) sebagai h3 + ul tanpa script, CTA penutup ke #ajukan', () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const sec = /<section id="alur"[\s\S]*?<\/section>/.exec(html)?.[0];
  const syarat = /<div class="syarat"[\s\S]*<\/section>/.exec(sec)?.[0] ?? '';
  assert.equal((syarat.match(/<h3[^>]*>[^<]+<\/h3>\s*<ul/g) || []).length, new Set(loadJson('syarat').map((x) => x.jenis)).size);
  assert.ok(!/<script/.test(syarat));
  assert.match(syarat, /<a [^>]*class="tombol"[^>]*href="#ajukan"/);
  // Keputusan 2026-12-22: syarat terbuka, semua butir terbaca tanpa klik.
  assert.ok(!/<details/.test(syarat));
  for (const b of loadJson('syarat').flatMap((x) => x.butir)) assert.ok(syarat.includes(esc(b)), b);
});

// BR-12: SLA mengikuti site.json yang sedang dibangun (jalankan build dengan kedua kondisi untuk bukti penuh).
test('FR-12 / BR-12: teks "hari kerja" ada hanya bila slaBalasanHariKerja terisi', () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const sla = loadJson('site')[0].slaBalasanHariKerja;
  if (sla) assert.ok(html.includes(`dibalas dalam ${sla} hari kerja`));
  else assert.ok(!html.includes('hari kerja'), 'teks SLA tidak boleh dirender saat null');
});

// t15 / BR-7 / SEC-2 (keputusan 2026-12-17): atribut tiap field form Tanya CS, persetujuan, jalur kontak.
const formHtml = () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const sec = /<section id="tanya"[\s\S]*?<\/section>/.exec(html)?.[0];
  assert.ok(sec, 'section tanya tidak ada');
  return sec;
};
const tagOf = (sec, name) => new RegExp(String.raw`<(input|select|textarea)\b[^>]*\bname="${name}"[^>]*>`).exec(sec)?.[0];
const attr = (tag, a) => new RegExp(String.raw`\s${a}(?:="([^"]*)")?(?=[\s>/])`).exec(tag)?.[1] ?? (new RegExp(String.raw`\s${a}(?=[\s>/])`).test(tag) ? '' : undefined);

test('FR-13 / BR-7: atribut required/minlength/maxlength tiap field, tanpa field lain', () => {
  const sec = formHtml();
  const spek = {
    nama: { required: true, minlength: '2', maxlength: '100' },
    email: { required: true, type: 'email' },
    whatsapp: { required: false, maxlength: '20', type: 'tel' },
    topik: { required: true },
    pesan: { required: true, minlength: '20', maxlength: '1000' },
    persetujuan: { required: true, type: 'checkbox' },
  };
  for (const [name, s] of Object.entries(spek)) {
    const tag = tagOf(sec, name);
    assert.ok(tag, `field ${name} tidak ada`);
    assert.equal(attr(tag, 'required') !== undefined, s.required, `${name} required`);
    for (const k of ['minlength', 'maxlength', 'type']) if (s[k]) assert.equal(attr(tag, k), s[k], `${name} ${k}`);
    assert.ok(new RegExp(String.raw`<label[^>]*\bfor="${name}"`).test(sec), `${name} tanpa label`);
  }
  const nama = [...sec.matchAll(/<(?:input|select|textarea)\b[^>]*\bname="([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(nama, ['botcheck', ...Object.keys(spek)].sort());
  const sel = /<select[^>]*name="topik"[\s\S]*?<\/select>/.exec(sec)[0];
  const vals = [...sel.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(vals, ['Biaya', 'Jadwal terbit', 'Memilih jurnal', 'Penerbitan buku', 'Lainnya']);
  assert.ok(!/<script/.test(sec), 'form tanpa JavaScript');
});

test('SEC-2 / BR-8: form tidak meminta tautan atau berkas; pattern whatsapp menolak tautan', () => {
  const sec = formHtml();
  for (const n of ['link_naskah', 'link', 'url', 'naskah']) assert.ok(!tagOf(sec, n), `tidak boleh ada field ${n}`);
  assert.ok(!/type="(url|file)"/.test(sec));
  const pat = attr(tagOf(sec, 'whatsapp'), 'pattern');
  assert.equal(pat, String.raw`[0-9+\(\)\- ]{8,20}`);
  const re = new RegExp(String.raw`^(?:${pat})$`, 'v'); // pattern HTML dianchor penuh, flag v
  assert.ok(!re.test('javascript:alert(1)'));
  assert.ok(!re.test('https://x.id/a'));
  assert.ok(re.test('+62 859-3454-2215'));
  assert.ok(re.test('(021) 5551234'));
});

test('FR-17 / SEC-6: persetujuan menaut ke /kebijakan-privasi/', () => {
  const sec = formHtml();
  assert.match(sec, /<label[^>]*for="persetujuan"[^>]*>[\s\S]*?<a href="\/kebijakan-privasi\/"/);
});

test('FR-18: link email dan WhatsApp tampil di samping form', () => {
  const sec = formHtml();
  const site = loadJson('site')[0];
  assert.ok(/<aside\b/.test(sec) && sec.includes(site.email));
  assert.ok(sec.includes(site.whatsapp));
});

// t16 / FR-14 / SEC-1 / SEC-6: form POST ke endpoint situs sendiri.
test('FR-14: form POST ke /api/kirim/ tanpa hidden field access_key/redirect', () => {
  const sec = formHtml();
  const form = /<form [^>]*>/.exec(sec)[0];
  assert.match(form, /action="\/api\/kirim\/"/);
  assert.match(form, /method="POST"/i);
  for (const n of ['access_key', 'redirect', 'subject', 'from_name']) assert.ok(!tagOf(sec, n), `tidak boleh ada field ${n}`);
  assert.ok(!/web3forms/i.test(sec));
});

test('SEC-1: honeypot botcheck tersembunyi dari pengguna dan teknologi bantu', () => {
  const tag = tagOf(formHtml(), 'botcheck');
  assert.ok(tag);
  assert.equal(attr(tag, 'tabindex'), '-1');
  assert.equal(attr(tag, 'autocomplete'), 'off');
  assert.equal(attr(tag, 'aria-hidden'), 'true');
  assert.ok(!/\brequired\b/.test(tag));
});

test('SEC-6: semua <form> memakai action /api/kirim/ (CSP form-action dites di server.test.mjs)', () => {
  for (const [p, html] of htmlFiles()) for (const m of html.matchAll(/<form\b[^>]*\baction="([^"]+)"/g)) assert.equal(m[1], '/api/kirim/', p);
});

// t17 / FR-15 / FR-16 / BR-12: halaman terima kasih.
const tkHtml = () => readFileSync(join(dist, 'terima-kasih', 'index.html'), 'utf8');
test('FR-16: /terima-kasih/ noindex dan tidak ada di sitemap', () => {
  assert.match(tkHtml(), /<meta name="robots" content="noindex"\s*\/?>/);
  for (const f of readdirSync(dist).filter((n) => /^sitemap.*\.xml$/.test(n))) assert.ok(!readFileSync(join(dist, f), 'utf8').includes('terima-kasih'), f);
});
test('FR-15 (2026-12-17): /terima-kasih/ menyatakan naskah belum diajukan, menaut ke pilihan jurnal dan beranda', () => {
  const html = tkHtml();
  assert.ok(html.includes('Pertanyaan Anda sudah terkirim.'));
  assert.ok(html.includes('Naskah Anda belum diajukan'));
  for (const t of loadJson('alur')) assert.ok(!html.includes(t.deskripsi), 'tidak boleh menjanjikan tahap proses naskah');
  assert.match(html, /<a [^>]*href="\/#ajukan"/);
  assert.match(html, /<a [^>]*href="\/"/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
});
test('BR-12: SLA di /terima-kasih/ hanya bila terisi', () => {
  const sla = loadJson('site')[0].slaBalasanHariKerja;
  const html = tkHtml();
  if (sla) assert.ok(html.includes(`dalam ${sla} hari kerja`));
  else assert.ok(!html.includes('hari kerja'));
});

// t18 / SEC-6 / BR-16: kebijakan privasi.
const kpHtml = () => readFileSync(join(dist, 'kebijakan-privasi', 'index.html'), 'utf8');
test('t18: kebijakan privasi punya satu h1, title <=60, description <=155', () => {
  const html = kpHtml();
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.ok(/<title>([^<]+)<\/title>/.exec(html)[1].length <= 60);
  assert.ok(/<meta name="description" content="([^"]+)"/.exec(html)[1].length <= 155);
});
test('t18: teks menyebut retensi 12 bulan, Hostinger, dan Umami', () => {
  const html = kpHtml();
  assert.ok(html.includes('12 bulan') && html.includes('Hostinger') && !/web3forms/i.test(html) && html.includes('Umami'));
});
// Keputusan 2026-11-17: tidak ada placeholder yang tampil ke pengunjung di halaman mana pun.
test('GR-11 / 2026-11-17: dist tidak memuat [verify] sama sekali', () => {
  const daftar = [];
  const jalan = (dir) => {
    for (const n of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, n.name);
      if (n.isDirectory()) jalan(p);
      else if (/\.(html|txt|xml|json|js|css|svg)$/.test(n.name) && readFileSync(p, 'utf8').includes('[verify]')) daftar.push(p);
    }
  };
  jalan(dist);
  assert.deepEqual(daftar, []);
});
test('t18: footer dan form menaut ke /kebijakan-privasi/, halaman masuk sitemap', () => {
  const idx = readFileSync(join(dist, 'index.html'), 'utf8');
  assert.match(/<footer[\s\S]*<\/footer>/.exec(idx)[0], /href="\/kebijakan-privasi\/"/);
  assert.match(formHtml(), /href="\/kebijakan-privasi\/"/);
  const sm = readdirSync(dist).filter((n) => /^sitemap-\d+\.xml$/.test(n)).map((n) => readFileSync(join(dist, n), 'utf8')).join('');
  assert.ok(sm.includes('/kebijakan-privasi/'));
});

// FR-19..22, BR-6, BUG-4, BUG-5 (keputusan 2026-12-17): buku di #katalog, jurnal di #ajukan. Kondisional terhadap data yang sedang dibangun.
const katBuku = loadJson('buku').filter((i) => i.unggulan && i.status !== 'diarsipkan');
const katJurnal = loadJson('jurnal').filter((i) => i.unggulan && i.status !== 'diarsipkan');
const indexHtml = () => readFileSync(join(dist, 'index.html'), 'utf8');

test('BR-6 / BUG-4: buku kosong → tanpa #katalog dan tanpa link nav ke #katalog', { skip: katBuku.length > 0 }, () => {
  const html = indexHtml();
  assert.ok(!html.includes('id="katalog"'));
  assert.ok(!html.includes('href="#katalog"'));
});

test('FR-19..22 / BUG-5 / SEC-10: kartu buku sesuai data, sampul berdimensi, lencana, rel', { skip: katBuku.length === 0 }, () => {
  const html = indexHtml();
  const sec = html.match(/<section[^>]*id="katalog"[\s\S]*?<\/section>/)?.[0];
  assert.ok(sec, 'section #katalog tidak ada');
  assert.equal((sec.match(/class="[^"]*kartu-buku/g) || []).length, katBuku.length);
  const imgs = [...sec.matchAll(/<img[^>]*>/g)].map((m) => m[0]);
  assert.equal(imgs.length, katBuku.length, 'jumlah img');
  for (const t of imgs) {
    assert.match(t, /\swidth="\d+"/, t);
    assert.match(t, /\sheight="\d+"/, t);
    assert.match(t, /\salt="[^"]+"/, t);
  }
  const segera = katBuku.filter((i) => i.status === 'segera-terbit').length;
  assert.equal((sec.match(/Segera terbit/g) || []).length, segera, 'lencana');
  for (const m of sec.matchAll(/<a[^>]*target="_blank"[^>]*>/g)) assert.match(m[0], /rel="noopener noreferrer"/);
  assert.match(html, /href="#katalog"/);
});

test('FR-20..22 / BUG-5 / SEC-10 (2026-12-17): kartu jurnal di #ajukan sesuai data, urutan, logo, tautan submissions OJS', { skip: katJurnal.length === 0 }, () => {
  const html = indexHtml();
  const sec = html.match(/<section[^>]*id="ajukan"[\s\S]*?<\/section>/)?.[0];
  assert.ok(sec, 'section #ajukan tidak ada');
  const kartu = sec.match(/<li class="kartu-jurnal [\s\S]*?<\/li>/g) || [];
  const urut = [...katJurnal].sort((a, b) => a.urutan - b.urutan);
  assert.equal(kartu.length, urut.length);
  urut.forEach((j, i) => {
    const k = kartu[i];
    assert.ok(k.includes(`p-${j.id}"`), `urutan panel ${i}: ${j.id}`);
    assert.ok(k.includes(esc(j.ringkasan)), `${j.id}: cakupan`);
    // Keputusan 2026-12-22: bidang tampil di lembar hero dan di nama aksesibelnya.
    assert.ok(new RegExp(`<a class="lembar l-${j.id}"[^>]*aria-label="[^"]*${esc(j.bidang)}`).test(html), `${j.id}: bidang di lembar`);
    if (j.template) assert.ok(k.includes(`href="${j.template}"`), `${j.id}: tautan template`);
    const ajukan = k.match(/<a [^>]*class="ajukan"[^>]*>/)?.[0] ?? '';
    assert.ok(ajukan.includes(`href="${j.link}about/submissions"`), `${j.id}: tautan submissions`);
    assert.match(ajukan, /rel="noopener noreferrer"/);
    assert.ok(k.includes(`href="${j.link}"`), `${j.id}: tautan situs jurnal`);
    if (j.logo) {
      const img = k.match(/<img[^>]*>/)?.[0] ?? '';
      assert.match(img, /\swidth="\d+"/);
      assert.match(img, /\sheight="\d+"/);
      assert.match(img, /\salt="Logo [^"]+"/);
    }
  });
  assert.match(html, /href="#ajukan"/);
});

function jsonLdNodes() {
  const html = indexHtml();
  const nodes = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    const d = JSON.parse(m[1]); // valid JSON, tidak ada </script> mentah di dalamnya
    nodes.push(...(d['@graph'] || [d]));
  }
  return nodes;
}

test('FR-23 / SEC-3: JSON-LD Book/Periodical sama dengan jumlah kartu, valid JSON, tanpa </script> mentah', () => {
  const nodes = jsonLdNodes();
  assert.equal(nodes.filter((n) => n['@type'] === 'Book').length, katBuku.length);
  assert.equal(nodes.filter((n) => n['@type'] === 'Periodical').length, katJurnal.length);
  const html = indexHtml();
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) assert.ok(!m[1].includes('<'));
  const kartu = (html.match(/class="(kartu kartu-buku|kartu-jurnal )/g) || []).length;
  assert.equal(nodes.filter((n) => n['@type'] === 'Book' || n['@type'] === 'Periodical').length, kartu);
});

// FR-24 / FR-26 / BR-2 / SEC-9 / SEC-3: testimoni. Kondisional terhadap testimoni.json yang sedang dibangun.
const testiAll = loadJson('testimoni');
const testiOk = testiAll.filter((t) => t.izin === true && !!t.tanggalIzin);

const mitraAll = loadJson('mitra');

test('FR-26 / BUG-4: testimoni dan mitra kosong → tanpa #testimoni dan tanpa link nav', { skip: testiOk.length > 0 || mitraAll.length > 0 }, () => {
  const html = indexHtml();
  assert.ok(!html.includes('id="testimoni"'));
  assert.ok(!html.includes('href="#testimoni"'));
});

test('FR-24 / SEC-9 / SEC-3: hanya testimoni berizin tampil, kutipan ter-escape, foto beralt', { skip: testiOk.length === 0 }, () => {
  const html = indexHtml();
  const sec = html.match(/<section[^>]*id="testimoni"[\s\S]*?<\/section>/)?.[0];
  assert.ok(sec, 'section #testimoni tidak ada');
  assert.equal((sec.match(/<blockquote/g) || []).length, testiOk.length);
  for (const t of testiAll.filter((x) => !testiOk.includes(x))) assert.ok(!html.includes(esc(t.kutipan)), `tampil tanpa izin: ${t.nama}`);
  for (const t of testiOk) assert.ok(sec.includes(esc(t.kutipan)), `kutipan verbatim hilang: ${t.nama}`);
  assert.ok(!/<script(?![^>]*ld\+json)[^>]*>\s*alert/.test(html));
  for (const m of sec.matchAll(/<img[^>]*>/g)) assert.match(m[0], /\salt="[^"]+"/);
  assert.match(html, /href="#testimoni"/);
});

// FR-25 / SEC-10 / BUG-5: strip logo mitra. Kondisional terhadap mitra.json yang sedang dibangun.
test('FR-25: mitra kosong → tanpa strip logo', { skip: mitraAll.length > 0 }, () => {
  assert.ok(!indexHtml().includes('class="mitra"'));
});

test('FR-25 / SEC-10: logo mitra beralt, berukuran, link eksternal ber-rel', { skip: mitraAll.length === 0 }, () => {
  const html = indexHtml();
  const sec = html.match(/<section[^>]*id="testimoni"[\s\S]*?<\/section>/)?.[0];
  assert.ok(sec, 'section #testimoni tidak ada');
  assert.match(html, /href="#testimoni"/);
  const strip = sec.match(/<ul[^>]*class="[^"]*mitra[^"]*"[\s\S]*?<\/ul>/)?.[0];
  assert.ok(strip, 'strip mitra tidak ada');
  const imgs = [...strip.matchAll(/<img[^>]*>/g)].map((m) => m[0]);
  assert.equal(imgs.length, mitraAll.length);
  for (const i of imgs) {
    assert.match(i, /\salt="[^"]+"/);
    assert.match(i, /\swidth="\d+"/);
    assert.match(i, /\sheight="\d+"/);
  }
  for (const m of strip.matchAll(/<a[^>]*target="_blank"[^>]*>/g)) assert.match(m[0], /rel="noopener noreferrer"/);
});

// FR-27 / FR-28 / SEC-3: FAQ. Kondisional terhadap faq.json yang sedang dibangun.
const faqAll = loadJson('faq');
const faqSec = () => indexHtml().match(/<section[^>]*id="faq"[\s\S]*?<\/section>/)?.[0];

test('BR-6 / BUG-4: FAQ kosong → tanpa #faq dan tanpa link nav', { skip: faqAll.length > 0 }, () => {
  assert.ok(!indexHtml().includes('id="faq"'));
  assert.ok(!indexHtml().includes('href="#faq"'));
});

test('FR-27 / SEC-3: tiap item FAQ jadi <details><summary>, teks ter-escape, tanpa script', { skip: faqAll.length === 0 }, () => {
  const sec = faqSec();
  assert.ok(sec, 'section #faq tidak ada');
  assert.match(indexHtml(), /href="#faq"/);
  assert.equal((sec.match(/<details/g) || []).length, faqAll.length);
  assert.equal((sec.match(/<summary/g) || []).length, faqAll.length);
  for (const f of faqAll) {
    assert.ok(sec.includes(esc(f.pertanyaan)), `pertanyaan hilang: ${f.pertanyaan}`);
    assert.ok(sec.includes(esc(f.jawaban)), `jawaban hilang: ${f.id}`);
  }
  assert.ok(!/<script(?![^>]*ld\+json)/.test(sec), 'script di dalam FAQ');
});

// FR-29 / BUG-6 / GEO-4: JSON-LD FAQPage dari data yang sama dengan <details>.
const faqLd = () =>
  [...indexHtml().matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => JSON.parse(m[1]))
    .flatMap((j) => (j['@graph'] ? j['@graph'] : [j]))
    .filter((n) => n['@type'] === 'FAQPage');

test('FR-29: FAQ kosong → tanpa FAQPage', { skip: faqAll.length > 0 }, () => {
  assert.equal(faqLd().length, 0);
});

test('FR-29 / BUG-6: jumlah Question = jumlah <details> FAQ, teks identik dengan <summary>', { skip: faqAll.length === 0 }, () => {
  const nodes = faqLd();
  assert.equal(nodes.length, 1);
  const qs = nodes[0].mainEntity.filter((q) => q['@type'] === 'Question');
  const sec = faqSec();
  assert.equal(qs.length, (sec.match(/<details/g) || []).length);
  const sums = [...sec.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)].map((m) => m[1]);
  assert.deepEqual(qs.map((q) => esc(q.name)), sums);
  for (const q of qs) assert.equal(q.acceptedAnswer['@type'], 'Answer');
  for (const m of indexHtml().matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) assert.ok(!m[1].includes('<'));
});

// FR-30 / SEO-1 / SEO-2 / SEO-4 / BUG-7 / BUG-8: Open Graph, Twitter card, gambar OG, title unik.
const meta = (html, attr, key) => html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`))?.[1];
const SITE = (process.env.SITE_URL || '').replace(/\/$/, '');

test('FR-30: tiap halaman punya og:title/description/image dan twitter:card', () => {
  for (const [p, html] of htmlFiles()) {
    for (const k of ['og:title', 'og:description', 'og:image', 'og:url']) assert.ok(meta(html, 'property', k), `${p}: ${k}`);
    assert.equal(meta(html, 'name', 'twitter:card'), 'summary_large_image', p);
    assert.ok(meta(html, 'name', 'twitter:image'), `${p}: twitter:image`);
    assert.equal(meta(html, 'property', 'og:title'), html.match(/<title>([^<]*)<\/title>/)[1], `${p}: og:title ≠ title`);
  }
});

test('SEO-4 / BUG-7: og:image menunjuk og.png 1200x630 di host SITE_URL', () => {
  const png = join(dist, 'og.png');
  assert.ok(existsSync(png), 'dist/og.png tidak ada');
  const b = readFileSync(png);
  assert.equal(b.readUInt32BE(16), 1200);
  assert.equal(b.readUInt32BE(20), 630);
  assert.ok(statSync(png).size <= 1024 * 1024, 'og.png > 1 MB');
  for (const [p, html] of htmlFiles()) {
    const img = meta(html, 'property', 'og:image');
    assert.equal(new URL(img).pathname, '/og.png', p);
    assert.equal(img, meta(html, 'name', 'twitter:image'), p);
    if (SITE) assert.equal(new URL(img).host, new URL(SITE).host, `${p}: host og:image`);
    const url = meta(html, 'property', 'og:url');
    assert.equal(url, html.match(/<link rel="canonical" href="([^"]+)"/)[1], `${p}: og:url ≠ canonical`);
  }
});

test('SEO-1 / BUG-8: title unik ≤60 dan description ≤155 di semua halaman', () => {
  const titles = new Map();
  for (const [p, html] of htmlFiles()) {
    const t = html.match(/<title>([^<]*)<\/title>/)?.[1];
    const d = meta(html, 'name', 'description');
    assert.ok(t && t.length <= 60, `${p}: title`);
    assert.ok(d && d.length <= 155, `${p}: description`);
    assert.ok(!titles.has(t), `title kembar: ${t} (${titles.get(t)} dan ${p})`);
    titles.set(t, p);
  }
});

// FR-32 / SEO-5 / GEO-5: Organization + WebSite di `/`, BreadcrumbList hanya di /kebijakan-privasi/. Data dari site.json.
const readDist = (rel) => readFileSync(join(dist, rel), 'utf8');
const ldNodes = (html) => {
  const out = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    const d = JSON.parse(m[1]);
    out.push(...(d['@graph'] || [d]));
  }
  return out;
};
const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

test('FR-32: `/` memuat Organization dan WebSite, tanpa BreadcrumbList; privasi memuat BreadcrumbList', () => {
  const home = ldNodes(readDist('index.html')).map((n) => n['@type']);
  assert.equal(home.filter((t) => t === 'Organization').length, 1);
  assert.equal(home.filter((t) => t === 'WebSite').length, 1);
  assert.ok(!home.includes('BreadcrumbList'));
  const kp = ldNodes(readDist('kebijakan-privasi/index.html'));
  const bc = kp.filter((n) => n['@type'] === 'BreadcrumbList');
  assert.equal(bc.length, 1);
  assert.equal(bc[0].itemListElement.length, 2);
  assert.ok(bc[0].itemListElement[1].item.endsWith('/kebijakan-privasi/'));
  assert.ok(!kp.some((n) => n['@type'] === 'Organization'));
});

test('GEO-5 / FR-32: nama, email, lokasi, sameAs di hero/profil, footer, dan JSON-LD sama dengan site.json', () => {
  const s = loadJson('site')[0];
  const html = readDist('index.html');
  const org = ldNodes(html).find((n) => n['@type'] === 'Organization');
  assert.equal(org.name, s.nama);
  assert.equal(org.email, s.email);
  assert.equal(org.address, s.lokasi); // lokasi opsional: tanpa lokasi, address tidak ada
  assert.deepEqual(org.sameAs ?? [], s.sameAs);
  const web = ldNodes(html).find((n) => n['@type'] === 'WebSite');
  assert.equal(web.name, s.nama);
  const foot = html.slice(html.indexOf('<footer'));
  for (const v of [s.nama, s.email, s.lokasi].filter(Boolean)) {
    assert.ok(foot.includes(escHtml(v)), `footer tanpa "${v}"`);
    assert.ok(html.slice(0, html.indexOf('<footer')).includes(escHtml(v)), `konten (profil/kontak) tanpa "${v}"`);
  }
});

// FR-31 / GEO-1 / GEO-2 / GEO-7 / SEO-3: llms.txt dan robots.txt AI. Kondisional terhadap data yang sedang dibangun.
test('FR-31 / GEO-5: llms.txt memuat nama, email, lokasi dari site.json dan tanpa legalitas terverifikasi:false', () => {
  const s = loadJson('site')[0];
  const t = readFileSync(join(dist, 'llms.txt'), 'utf8');
  for (const v of [s.nama, s.email, s.lokasi].filter(Boolean)) assert.ok(t.includes(v), `llms.txt tanpa "${v}"`);
  assert.ok(t.startsWith(`# ${s.nama}`));
  for (const l of loadJson('legalitas')) {
    if (l.terverifikasi !== true || l.nilai.trim() === '') {
      assert.ok(!t.includes(`${l.label}: ${l.nilai}`), `llms.txt memuat legalitas tak terverifikasi: ${l.label}`);
    }
  }
  assert.ok(!t.includes('## Legalitas terverifikasi') || loadJson('legalitas').some((l) => l.terverifikasi === true && l.nilai.trim() !== ''));
  // Link anchor hanya ke section yang ada di HTML (BUG-4).
  const ids = new Set([...readFileSync(join(dist, 'index.html'), 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of t.matchAll(/\]\([^)]*#([a-z]+)\)/g)) assert.ok(ids.has(m[1]), `llms.txt: #${m[1]} tanpa id`);
});

test('GEO-2: robots.txt mengizinkan kelima crawler AI dan memuat Sitemap', () => {
  const r = readFileSync(join(dist, 'robots.txt'), 'utf8');
  for (const b of ['GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) {
    assert.match(r, new RegExp(`User-agent: ${b}\nAllow: /\n`), b);
  }
  assert.match(r, /^Sitemap: https?:\/\/\S+\/sitemap-index\.xml$/m);
});

test('SEO-3: sitemap memuat `/` dan /kebijakan-privasi/', () => {
  const sm = walk(dist, '.xml').filter((p) => /sitemap-\d/.test(p)).map((p) => readFileSync(p, 'utf8')).join('');
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  assert.ok(locs.includes('/'));
  assert.ok(locs.includes('/kebijakan-privasi/'));
});

// FR-33 / SEC-4 / SEC-6 / GR-15: Umami. Kondisional terhadap PUBLIC_UMAMI_ID saat build.
const UMAMI_ID = process.env.PUBLIC_UMAMI_ID;
test('FR-33: script Umami hanya ada bila PUBLIC_UMAMI_ID terisi, tepat satu, defer, tanpa inline', () => {
  for (const [p, html] of htmlFiles()) {
    const tags = [...html.matchAll(/<script\b[^>]*\bsrc="https:\/\/cloud\.umami\.is\/[^"]*"[^>]*>/g)].map((m) => m[0]);
    if (!UMAMI_ID) {
      assert.equal(tags.length, 0, `${p}: script Umami muncul tanpa PUBLIC_UMAMI_ID`);
      assert.ok(!html.includes('data-website-id'), p);
    } else {
      assert.equal(tags.length, 1, p);
      assert.match(tags[0], /\bdefer\b/);
      assert.ok(tags[0].includes(`data-website-id="${UMAMI_ID}"`), p);
      // H-12: hanya domain produksi yang dihitung.
      assert.ok(tags[0].includes('data-domains="biadenrekacipta.com,www.biadenrekacipta.com"'), p);
    }
  }
});

test('FR-33 / SEC-6: CTA Ajukan naskah punya data-umami-event="cta-ajukan"; event tidak membawa data pengguna', () => {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  assert.match(html, /<a\b[^>]*href="#ajukan"[^>]*data-umami-event="cta-ajukan"[^>]*>\s*Ajukan naskah/);
  for (const [p, h] of htmlFiles()) {
    assert.ok(!/data-umami-event-/.test(h), `${p}: data-umami-event-* bisa membawa PII`);
    for (const m of h.matchAll(/data-umami-event="([^"]+)"/g)) assert.equal(m[1], 'cta-ajukan', p);
  }
});

test('FR-33 / TC-6: CSP script-src hanya self dan cloud.umami.is, connect-src ke api-gateway.umami.dev, tanpa unsafe-inline', () => {
  const csp = cspHeader();
  assert.equal(/script-src ([^;]+)/.exec(csp)[1].trim(), "'self' https://cloud.umami.is");
  assert.deepEqual(/connect-src ([^;]+)/.exec(csp)[1].trim().split(/\s+/), ["'self'", 'https://api-gateway.umami.dev', 'https://gateway.umami.is']);
  assert.ok(!csp.includes('unsafe-inline') && !csp.includes('unsafe-eval'));
});

// FR-35 / SEO-9 / BUG-5 / TC-9: pipeline gambar. Berlaku untuk gambar yang ada; tanpa gambar, tes lulus kosong.
const imgTags = () => htmlFiles().flatMap(([p, html]) => [...html.matchAll(/<img\b[^>]*>/g)].map((m) => [p, m[0]]));
const imgAttr = (tag, name) => new RegExp(String.raw`\s${name}="([^"]*)"`).exec(tag)?.[1];

test('BUG-5 / FR-35: semua <img> punya width, height, alt tidak kosong, dan loading lazy (tidak ada gambar LCP)', () => {
  for (const [p, tag] of imgTags()) {
    assert.ok(/^\d+$/.test(imgAttr(tag, 'width') ?? ''), `${p}: width ${tag}`);
    assert.ok(/^\d+$/.test(imgAttr(tag, 'height') ?? ''), `${p}: height ${tag}`);
    assert.ok((imgAttr(tag, 'alt') ?? '').trim() !== '', `${p}: alt ${tag}`);
    assert.equal(imgAttr(tag, 'loading'), 'lazy', `${p}: gambar di bawah fold harus lazy: ${tag}`);
  }
});

test('FR-35: format keluaran <img> WebP/AVIF dan berkasnya ada di dist', () => {
  for (const [p, tag] of imgTags()) {
    const src = imgAttr(tag, 'src');
    assert.match(src, /\.(webp|avif)(\?|$)/, `${p}: ${src}`);
    assert.ok(existsSync(join(dist, src.split('?')[0].replace(/^\//, ''))), `${p}: ${src} tidak ada di dist`);
  }
});

test('TC-9: sumber gambar di src/assets ≤ 1 MB dan hasil optimasi di dist/_astro ≤ 200 KB', () => {
  const srcDir = join(root, 'src', 'assets');
  const sumber = existsSync(srcDir) ? walk(srcDir, '').filter((p) => /\.(png|jpe?g|webp|avif)$/i.test(p)) : [];
  for (const f of sumber) assert.ok(statSync(f).size <= 1024 * 1024, `${f}: sumber > 1 MB`);
  const astroDir = join(dist, '_astro');
  const hasil = existsSync(astroDir) ? walk(astroDir, '').filter((p) => /\.(png|jpe?g|webp|avif)$/i.test(p)) : [];
  for (const f of hasil) {
    assert.match(f, /\.(webp|avif)$/, `${f}: bukan WebP/AVIF`);
    assert.ok(statSync(f).size <= 200 * 1024, `${f}: hasil optimasi > 200 KB`);
  }
});

// ---- t32: SEO/GEO ----
const stripTags = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const readJson = (n) => JSON.parse(readFileSync(join(root, 'src', 'content', `${n}.json`), 'utf8'));

test('SEO-6: tepat satu <h1> per halaman dan urutan heading tidak melompat', () => {
  for (const [p, html] of htmlFiles()) {
    const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    assert.equal(levels.filter((l) => l === 1).length, 1, `${p}: jumlah h1`);
    assert.equal(levels[0], 1, `${p}: heading pertama bukan h1`);
    for (let i = 1; i < levels.length; i++) assert.ok(levels[i] - levels[i - 1] <= 1, `${p}: heading melompat h${levels[i - 1]} ke h${levels[i]}`);
  }
});

test('SEO-6: teks link deskriptif (bukan "klik di sini") dan tidak kosong', () => {
  const buruk = /^(klik di sini|klik disini|di sini|disini|klik|link|tautan|selengkapnya|baca selengkapnya|click here|here)$/i;
  for (const [p, html] of htmlFiles()) {
    for (const m of html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
      const teks = decode(stripTags(m[1].replace(/<span class="sr">[\s\S]*?<\/span>/g, (s) => s)));
      assert.ok(teks !== '', `${p}: link tanpa teks ${m[0]}`);
      assert.ok(!buruk.test(teks), `${p}: teks link tidak deskriptif "${teks}"`);
    }
  }
});

test('SEO-7: teks hero, alur, dan katalog ada di HTML hasil build (tanpa JS)', () => {
  const html = decode(indexHtml());
  const teks = decode(stripTags(html));
  const site = readJson('site')[0];
  assert.ok(teks.includes(site.judul), 'judul hero tidak ada di HTML');
  assert.ok(teks.includes(site.tagline), 'tagline tidak ada di HTML');
  for (const v of [site.visi, ...site.misi, ...site.komitmen]) assert.ok(teks.includes(v), `profil tanpa "${v}"`);
  assert.ok(teks.includes(site.ringkasan), 'ringkasan hero tidak ada di HTML');
  for (const t of readJson('alur')) {
    assert.ok(teks.includes(t.judul), `judul tahap alur "${t.judul}" tidak ada di HTML`);
    assert.ok(teks.includes(t.deskripsi), `deskripsi tahap "${t.judul}" tidak ada`);
  }
  const buku = readJson('buku').filter((b) => b.unggulan && b.status !== 'diarsipkan');
  const jurnal = readJson('jurnal').filter((j) => j.unggulan && j.status !== 'diarsipkan');
  for (const b of buku) assert.ok(teks.includes(b.judul), `judul buku "${b.judul}" tidak ada di HTML`);
  for (const j of jurnal) assert.ok(teks.includes(j.nama), `nama jurnal "${j.nama}" tidak ada di HTML`);
  // Tidak ada hasil render sisi klien: konten tidak boleh bergantung pada <script> non-JSON-LD, kecuali Umami.
  for (const m of html.matchAll(/<script\b([^>]*)>/g)) {
    // Keputusan 2026-12-23: satu-satunya skrip sendiri adalah /tema.js (mode gelap), yang tidak menulis konten.
    assert.ok(/application\/ld\+json/.test(m[1]) || /cloud\.umami\.is/.test(m[1]) || m[1] === ' src="/tema.js"', `script tak terduga: ${m[0]}`);
  }
});

test('GEO-3: paragraf pembuka tiap section kunci ada (hero, profil, alur, katalog bila tampil)', () => {
  const html = indexHtml();
  const ada = (cls) => new RegExp(String.raw`<p class="${cls}"[^>]*>\s*\S`).test(html);
  assert.ok(ada('hero-sum'), 'paragraf pembuka hero');
  assert.ok(ada('profil-lead'), 'paragraf pembuka profil');
  assert.ok(ada('alur-lead'), 'paragraf pembuka alur');
  if (/<section[^>]*\bid="katalog"/.test(html)) assert.ok(ada('katalog-lead'), 'paragraf pembuka katalog');
  if (katJurnal.length) assert.ok(ada('ajukan-lead'), 'paragraf pembuka ajukan');
});

test('GEO-6 / BR-17: footer memuat "Terakhir diperbarui" dengan tanggal dari site.json', () => {
  const site = readJson('site')[0];
  for (const [p, html] of htmlFiles()) {
    const foot = /<footer[\s\S]*?<\/footer>/.exec(html)?.[0];
    assert.ok(foot, `${p}: tidak ada footer`);
    assert.match(foot, /Terakhir diperbarui/, p);
    assert.ok(foot.includes(`datetime="${site.lastUpdated}"`), `${p}: datetime`);
  }
});

test('GEO-6: tiap kartu buku menampilkan penulis (jurnal belum punya field editor di Model Data)', () => {
  const html = decode(indexHtml());
  for (const b of readJson('buku').filter((x) => x.unggulan && x.status !== 'diarsipkan')) {
    const kartu = html.split('<li class="kartu kartu-buku"').slice(1).find((k) => k.includes(b.judul));
    assert.ok(kartu, `kartu buku "${b.judul}" tidak ada`);
    assert.ok(kartu.includes(b.penulis), `penulis "${b.penulis}" tidak tampil di kartu "${b.judul}"`);
  }
});

// H-01 / keputusan 2026-12-22: tiap jurnal yang tampil menaut ke halaman submissions OJS-nya dari lembar hero, panel, dan llms.txt.
test('H-01: tautan jurnal di #ajukan dan llms.txt, tautan ajukan juga di lembar hero (kipas lebar dan tegak)', { skip: katJurnal.length === 0 }, () => {
  const html = indexHtml();
  const llms = readFileSync(join(dist, 'llms.txt'), 'utf8');
  assert.ok(!llms.includes('(undefined)'), 'llms.txt mencetak (undefined)');
  const lembar = html.match(/<a class="lembar [^>]*>/g) || [];
  assert.equal(lembar.length, katJurnal.length * 2, 'satu lembar per jurnal di tiap kipas');
  const pilih = html.match(/<section[^>]*id="ajukan"[\s\S]*?<\/section>/)?.[0] ?? '';
  for (const j of katJurnal) {
    assert.match(j.link ?? '', /^https:\/\/\S+\/$/, `${j.id}: link https berakhiran / wajib bila unggulan`);
    for (const href of [`href="${j.link}"`, `href="${j.link}about/submissions"`]) {
      assert.ok(pilih.includes(href), `${j.id}: ${href} di #ajukan`);
    }
    const milik = lembar.filter((a) => a.includes(`href="${j.link}about/submissions"`));
    assert.equal(milik.length, 2, `${j.id}: tautan ajukan di lembar`);
    for (const a of milik) {
      assert.match(a, /rel="noopener noreferrer"/);
      assert.ok(a.includes(`aria-label="${j.nama.split(':')[0]} `), `${j.id}: nama aksesibel lembar`);
    }
    assert.ok(llms.includes(`(${j.link})`), `${j.id}: tautan di llms.txt`);
    assert.ok(llms.includes(`${j.link}about/submissions`), `${j.id}: tautan ajukan di llms.txt`);
  }
});

test('2026-12-22: CTA Ajukan menuju #ajukan (header, hero, alur); Tanya CS menuju #tanya (hero, panel jurnal)', () => {
  const html = indexHtml();
  const bagian = (re) => re.exec(html)?.[0] ?? '';
  assert.match(bagian(/<header class="nav"[\s\S]*?<\/header>/), /href="#ajukan"/);
  assert.match(bagian(/<section class="hero"[\s\S]*?<\/section>/), /href="#ajukan"[\s\S]*href="#tanya"/);
  assert.match(bagian(/<section id="alur"[\s\S]*?<\/section>/), /href="#ajukan"/);
  assert.match(bagian(/<section id="ajukan"[\s\S]*?<\/section>/), /href="#tanya"/);
  assert.ok((html.match(/href="#ajukan"/g) || []).length >= 4);
});

test('FR-4 / Z-50 / Z-73 (2026-12-22): urutan section di DOM sama dengan urutan menu, CTA hero mendahului kipas, CSS tanpa order', () => {
  const html = indexHtml();
  const posisi = ['class="hero"', 'id="ajukan"', 'id="alur"', 'id="profil"', 'id="faq"', 'id="tanya"'].map((s) => html.indexOf(`<section ${s}`));
  assert.ok(posisi.every((p) => p > 0), `section hilang: ${posisi}`);
  assert.deepEqual(posisi, [...posisi].sort((a, b) => a - b));
  const hero = /<section class="hero"[\s\S]*?<\/section>/.exec(html)[0];
  assert.ok(hero.indexOf('href="#ajukan"') < hero.indexOf('<svg'), 'CTA hero sebelum kipas');
  const css = walk(join(dist, '_astro'), '.css').map((f) => readFileSync(f, 'utf8')).join('\n');
  assert.ok(!/[{;]\s*order:/.test(css), 'urutan tampilan harus sama dengan urutan DOM');
});

test('2026-12-17 / 2026-12-22: tanpa klaim hak cipta, tanpa NIB dan AHU, tanpa sisa rak, judul tetap menyebut buku', () => {
  for (const [p, html] of htmlFiles()) assert.ok(!/hak cipta naskah tetap/i.test(html), p);
  assert.ok(!/hak cipta naskah tetap/i.test(readFileSync(join(dist, 'llms.txt'), 'utf8')));
  const html = indexHtml();
  assert.ok(!/class="rak"|d-meta/.test(html));
  for (const [p, h] of [...htmlFiles(), ['llms.txt', readFileSync(join(dist, 'llms.txt'), 'utf8')]]) {
    assert.ok(!/1507266078401|AHU-A?\d|nomor induk berusaha/i.test(h), `${p}: NIB/AHU menunggu konfirmasi pemilik`);
  }
  assert.match(html, /<title>[^<]*Penerbit Buku dan Jurnal Akademik<\/title>/);
});

// H-10: favicon, ikon PNG, dan apple-touch-icon dirujuk tiap halaman dan berkasnya ada.
test('H-10: favicon dirujuk dan ada di dist', () => {
  for (const n of ['favicon.ico', 'favicon-32.png', 'apple-touch-icon.png']) assert.ok(existsSync(join(dist, n)), `${n} tidak ada`);
  for (const [p, html] of htmlFiles()) {
    assert.match(html, /<link rel="icon" href="\/favicon\.ico"/, p);
    assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png"/, p);
  }
});

// H-14: nama aksesibel tautan merek memuat teks yang terlihat (axe label-content-name-mismatch).
test('H-14: aria-label nav-brand memuat teks terlihat', () => {
  const html = indexHtml();
  const a = html.match(/<a class="nav-brand"[\s\S]*?<\/a>/)?.[0];
  assert.ok(a, 'nav-brand tidak ada');
  const label = a.match(/aria-label="([^"]+)"/)?.[1] ?? '';
  const terlihat = a.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.ok(label.toLowerCase().includes(terlihat.toLowerCase()), `"${label}" tidak memuat "${terlihat}"`);
});

// Mode gelap (keputusan 2026-12-23).
const semuaCss = () => walk(join(dist, '_astro'), '.css').map((f) => readFileSync(f, 'utf8')).join('\n');
const deklarasi = (isi) => isi.split(';').map((d) => d.trim()).filter(Boolean);

test('mode gelap: blok pilihan pengunjung dan blok setelan perangkat sama persis, dan tiap tokennya ada di mode terang', () => {
  const css = readFileSync(join(root, 'src/styles/tokens.css'), 'utf8');
  const pilihan = /@media screen \{\s*:root\[data-theme='dark'\] \{([^}]*)\}/.exec(css);
  const perangkat = /@media screen and \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme='light'\]\) \{([^}]*)\}/.exec(css);
  assert.ok(pilihan && perangkat, 'salah satu blok gelap tidak ada');
  assert.deepEqual(deklarasi(pilihan[1]), deklarasi(perangkat[1]));
  const nama = (isi) => deklarasi(isi.replace(/\/\*[\s\S]*?\*\//g, '')).map((d) => d.split(':')[0].trim());
  const terang = /Warna menurut peran[\s\S]*?\*\/([\s\S]*?)--huruf/.exec(css)[1];
  assert.deepEqual(nama(pilihan[1]), nama(terang), 'token peran terang dan gelap tidak berpasangan');
});

test('mode gelap: tidak ada warna tetap di komponen dan halaman, semua lewat token', () => {
  for (const f of walk(join(root, 'src'), '.astro')) {
    const isi = readFileSync(f, 'utf8').replace(/<meta name="theme-color"[^>]*>/g, '');
    const gaya = (/<style>([\s\S]*?)<\/style>/.exec(isi)?.[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(gaya), `${f}: warna tetap di <style>`);
    assert.ok(!/\b(fill|stroke|stop-color)="#/i.test(isi), `${f}: warna tetap di SVG`);
  }
});

test('mode gelap: tiap token warna yang dipakai memang ada', () => {
  const css = semuaCss() + readFileSync(join(dist, 'galat.css'), 'utf8');
  const ada = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  for (const m of css.matchAll(/var\((--[\w-]+)/g)) assert.ok(ada.has(m[1]), `${m[1]} tidak pernah ditetapkan`);
});

test('mode gelap: tema.js dimuat biasa di <head> sebelum CSS, theme-color cocok dengan latar kedua mode', () => {
  const css = readFileSync(join(root, 'src/styles/tokens.css'), 'utf8');
  const [terang, gelap] = [...css.matchAll(/--latar: (#[0-9a-f]{6});/g)].map((m) => m[1]);
  for (const [p, html] of htmlFiles()) {
    const head = /<head>[\s\S]*?<\/head>/.exec(html)[0];
    const skrip = head.indexOf('<script src="/tema.js"></script>');
    assert.ok(skrip > 0, `${p}: tema.js tidak ada, atau memakai defer/async/module`);
    assert.ok(skrip < head.indexOf('rel="stylesheet"'), `${p}: tema.js harus sebelum CSS`);
    const meta = [...head.matchAll(/<meta name="theme-color" media="\(prefers-color-scheme: (\w+)\)" content="([^"]+)" data-warna="([^"]+)">/g)].map((m) => m.slice(1));
    assert.deepEqual(meta, [['light', terang, `${terang} ${gelap}`], ['dark', gelap, `${terang} ${gelap}`]], p);
    assert.ok(head.indexOf('name="theme-color"') < skrip, `${p}: theme-color harus sebelum tema.js`);
  }
});

test('mode gelap: dua sakelar di beranda (header dan baris menu ponsel), satu di halaman lain, bernama tetap "Mode gelap"', () => {
  for (const [p, html] of htmlFiles()) {
    const tombol = [...html.matchAll(/<button\b[^>]*\bdata-tema\b[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]);
    assert.equal(tombol.length, p.endsWith(join('client', 'index.html')) ? 2 : 1, p);
    for (const t of tombol) {
      assert.match(t, /type="button"/);
      assert.match(t, /role="switch"/);
      assert.match(t, /aria-checked="false"/);
      assert.match(t, /class="kenop"/);
      assert.equal(t.replace(/<[^>]+>/g, '').trim(), 'Mode gelap');
    }
  }
});

// Peramban tiruan secukupnya untuk public/tema.js; perilaku di peramban asli diuji manual (docs/release-checklist.md bagian 7).
const jalankanTema = ({ gelap = false, simpan = {}, blokir = false } = {}) => {
  const dengar = {};
  const pasang = (n) => (j, f) => (dengar[`${n}:${j}`] = f);
  const elemen = (atribut) => ({ atribut, getAttribute: (k) => atribut[k] ?? null, setAttribute: (k, v) => (atribut[k] = v), removeAttribute: (k) => delete atribut[k] });
  const akar = { ...elemen({}), classList: { add() {} } };
  const tombol = [elemen({}), elemen({})];
  const meta = ['light', 'dark'].map((m) => elemen({ media: `(prefers-color-scheme: ${m})`, 'data-warna': 'T G' }));
  const perangkat = { matches: gelap, addEventListener: pasang('perangkat') };
  const tolak = () => { throw new Error('SecurityError'); };
  const localStorage = blokir ? { getItem: tolak, setItem: tolak } : { getItem: (k) => simpan[k] ?? null, setItem: (k, v) => (simpan[k] = v) };
  const window = { matchMedia: () => perangkat, addEventListener: pasang('window') };
  const document = { documentElement: akar, addEventListener: pasang('document'), querySelectorAll: (s) => (s === '[data-tema]' ? tombol : meta) };
  new Function('window', 'document', 'localStorage', readFileSync(join(root, 'public/tema.js'), 'utf8'))(window, document, localStorage);
  return {
    simpan, perangkat,
    klik: () => dengar['document:click']({ target: { closest: () => tombol[0] } }),
    picu: (n, e = {}) => dengar[n](e),
    keadaan: () => [akar.atribut['data-theme'] ?? null, tombol.map((t) => t.atribut['aria-checked']).join(), meta.map((m) => m.content).join('')],
  };
};

test('mode gelap: tanpa pilihan ikut perangkat, juga saat setelan perangkat berubah', () => {
  const t = jalankanTema();
  assert.deepEqual(t.keadaan(), [null, 'false,false', 'TG']);
  t.perangkat.matches = true;
  t.picu('perangkat:change');
  assert.deepEqual(t.keadaan(), [null, 'true,true', 'TG']);
  assert.deepEqual(t.simpan, {});
});

test('mode gelap: pilihan menang atas perangkat, tersimpan, dan nilai asing diabaikan', () => {
  const t = jalankanTema({ gelap: true });
  t.klik();
  assert.deepEqual(t.keadaan(), ['light', 'false,false', 'TT']);
  assert.deepEqual(t.simpan, { 'biaden-tema': 'light' });
  t.picu('perangkat:change');
  assert.deepEqual(t.keadaan(), ['light', 'false,false', 'TT']);
  assert.deepEqual(jalankanTema({ simpan: { 'biaden-tema': 'dark' } }).keadaan(), ['dark', 'true,true', 'GG']);
  assert.deepEqual(jalankanTema({ simpan: { 'biaden-tema': 'ungu' } }).keadaan(), [null, 'false,false', 'TG']);
});

test('mode gelap: penyimpanan diblokir tidak memunculkan galat dan tombol tetap bekerja', () => {
  const t = jalankanTema({ blokir: true });
  t.klik();
  t.picu('window:pageshow', { persisted: true });
  assert.deepEqual(t.keadaan(), ['dark', 'true,true', 'GG']);
  t.klik();
  assert.deepEqual(t.keadaan(), ['light', 'false,false', 'TT']);
});
