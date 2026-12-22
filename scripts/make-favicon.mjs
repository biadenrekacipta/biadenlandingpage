// Sekali jalan: membuat favicon dari lambang logo penerbit (H-10). Hasil di public/ di-commit.
// Pakai: node --experimental-strip-types scripts/make-favicon.mjs   (sharp sudah terpasang)
// Hanya lambang buku+pena: tulisan logo tidak terbaca di 16-32 px.
// ponytail: .ico berisi satu PNG 48 px (PNG-in-ICO, didukung semua browser modern).
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
import { LAMBANG } from '../src/lib/logo.ts';

const persegi = (px, pad, latar) => {
  const [x, y, w, h] = LAMBANG.viewBox.split(' ').map(Number);
  const s = w / (1 - (2 * pad) / px); // sisi kanvas dalam satuan logo; lambang lebih lebar daripada tinggi
  const vb = [x - (s - w) / 2, y - (s - h) / 2, s, s].join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${vb}">
    ${latar ? `<rect x="${x - s}" y="${y - s}" width="${3 * s}" height="${3 * s}" fill="${latar}"/>` : ''}
    <path fill="#710C1D" fill-rule="evenodd" d="${LAMBANG.marun}"/><path fill="#D8AA55" d="${LAMBANG.emas}"/></svg>`;
  return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
};
const ico = (png) => {
  const h = Buffer.alloc(22);
  h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); // ICONDIR: tipe ikon, 1 gambar
  h.writeUInt8(48, 6); h.writeUInt8(48, 7); h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); // 48x48, 32 bpp
  h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
};
for (const [n, b] of [
  ['favicon-32.png', await persegi(32, 0.5)],
  ['favicon.ico', ico(await persegi(48, 1))],
  ['apple-touch-icon.png', await persegi(180, 20, '#FFFFFF')], // iOS tidak memakai transparansi
]) {
  writeFileSync(new URL(`../public/${n}`, import.meta.url), b);
  console.log(`public/${n} ${b.length} bytes`);
}
