// Sekali jalan: membuat public/og.png (1200x630) dengan logo, judul, dan kipas hero. Hasil PNG di-commit.
// Pakai: node --experimental-strip-types scripts/make-og.mjs   (CHROME_PATH bila Chrome tidak di lokasi bawaan)
// Dirender Chrome headless karena librsvg tidak mendukung woff2 dan teks di atas path. Tanpa dependensi npm.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { KIPAS_LEBAR as K } from '../src/lib/lembar.ts';
import { LAMBANG, TULISAN } from '../src/lib/logo.ts';

const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
if (!chrome) throw new Error('Chrome tidak ditemukan; isi CHROME_PATH.');
const akar = new URL('..', import.meta.url);
const baca = (f) => JSON.parse(readFileSync(new URL(`src/content/${f}.json`, akar), 'utf8'));
const site = baca('site')[0];
const WARNA = { beconex: '#910b25', bedsocart: '#660277', bitechnos: '#062e5d' };
const url = (p) => new URL(p, akar).href;
const isi = baca('jurnal').filter((j) => K.lembar[j.id]).map((j) => ({ id: j.id, ...K.lembar[j.id], singkat: j.nama.split(':')[0] }));

const html = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: G; font-weight: 100 900; src: url('${url('public/fonts/gantari-latin.woff2')}'); }
* { margin: 0; box-sizing: border-box; } body { width: 1200px; height: 630px; overflow: hidden; position: relative; background: #fff; font-family: G; }
.logo { position: absolute; left: 60px; top: 52px; display: flex; gap: 14px; align-items: center; }
h1 { position: absolute; left: 60px; bottom: 56px; width: 390px; font-size: 72px; font-weight: 700; line-height: .98; letter-spacing: -.025em; color: #4f0713; }
.k { position: absolute; left: 490px; bottom: 4px; width: 770px; overflow: visible; }
text { fill: #fff; font: 750 92px G; letter-spacing: -.03em; }
</style>
<div class="logo"><svg viewBox="${LAMBANG.viewBox}" height="64"><path fill="#710C1D" fill-rule="evenodd" d="${LAMBANG.marun}"/><path fill="#B9822F" d="${LAMBANG.emas}"/></svg>
<svg viewBox="${TULISAN.viewBox}" height="44"><path fill="#710C1D" fill-rule="evenodd" d="${TULISAN.marun}"/><path fill="#B9822F" fill-rule="evenodd" d="${TULISAN.emas}"/></svg></div>
<h1>${site.judul}</h1>
<svg class="k" viewBox="0 0 ${K.lebar} ${K.tinggi}">
${K.bilah.map((b) => `<path fill="${b.warna === 'emas' ? '#d8aa55' : '#710c1d'}" d="${b.d}"/>`).join('')}
${isi.map((l) => `<clipPath id="c-${l.id}"><path d="${l.bentuk}"/></clipPath><path id="n-${l.id}" d="${l.nama}" fill="none"/>
<radialGradient id="g-${l.id}" gradientUnits="userSpaceOnUse" cx="${K.punggung[0]}" cy="${K.punggung[1]}" r="640"><stop offset=".36" stop-color="${WARNA[l.id]}"/><stop offset="1" stop-color="${WARNA[l.id]}" stop-opacity="0"/></radialGradient>
<g clip-path="url(#c-${l.id})"><path fill="${WARNA[l.id]}" d="${l.bentuk}"/><image href="${url(`src/assets/lembar/${l.id}.webp`)}" x="${l.foto.x}" y="${l.foto.y}" width="${l.foto.lebar}" height="${l.foto.tinggi}" preserveAspectRatio="xMidYMid slice" transform="${l.foto.putar}"/><path fill="url(#g-${l.id})" d="${l.bentuk}"/></g>
<text><textPath href="#n-${l.id}" startOffset="${l.mulai}">${l.singkat}</textPath></text>`).join('')}
</svg>`;
const dir = mkdtempSync(join(tmpdir(), 'og-'));
writeFileSync(join(dir, 'og.html'), html);
execFileSync(chrome, ['--headless=new', '--allow-file-access-from-files', '--hide-scrollbars', '--window-size=1200,630', '--virtual-time-budget=3000', `--user-data-dir=${join(dir, 'p')}`, `--screenshot=${join(dir, 'og.png')}`, pathToFileURL(join(dir, 'og.html')).href], { stdio: 'ignore' });
const out = await sharp(join(dir, 'og.png')).resize(1200, 630, { fit: 'cover', position: 'top' }).png({ palette: true, quality: 90, compressionLevel: 9 }).toBuffer();
writeFileSync(new URL('public/og.png', akar), out);
console.log(`public/og.png ${out.length} bytes`);
