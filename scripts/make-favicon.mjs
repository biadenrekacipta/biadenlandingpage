// Sekali jalan: membuat favicon dari logo penerbit (H-10). Hasil di public/ di-commit.
// Pakai: node scripts/make-favicon.mjs   (sharp sudah terpasang)
// Sumber: scripts/aset/logo-penerbit.png, salinan logo-penerbit.png yang dipakai tema OJS tiga jurnal.
// Hanya lambang buku+pena (tanpa teks "PT BIADEN REKA CIPTA"): teks tidak terbaca di 16-32 px.
// ponytail: .ico berisi satu PNG 48 px (format PNG-in-ICO, didukung semua browser modern). Upgrade: ikon SVG bila pemilik memberi logo vektor.
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const src = new URL('./aset/logo-penerbit.png', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const out = (n) => new URL(`../public/${n}`, import.meta.url);
const PAPER = '#edebe6';

// Lambang: potong di atas baris teks (y < 188), buang tepi transparan.
const lambang = await sharp(src).extract({ left: 0, top: 0, width: 275, height: 188 }).trim().toBuffer();
// sharp menjalankan flatten sebelum resize, jadi latar diisi lewat background resize/extend.
const persegi = (px, pad, latar = { r: 0, g: 0, b: 0, alpha: 0 }) =>
  sharp(lambang)
    .resize(px - pad * 2, px - pad * 2, { fit: 'contain', background: latar })
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: latar })
    .png({ compressionLevel: 9 })
    .toBuffer()
    .then((b) => (typeof latar === 'string' ? sharp(b).flatten({ background: latar }).png({ compressionLevel: 9 }).toBuffer() : b));

const ico = (png) => {
  const h = Buffer.alloc(22);
  h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); // ICONDIR: tipe ikon, 1 gambar
  h.writeUInt8(48, 6); h.writeUInt8(48, 7); h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); // 48x48, 32 bpp
  h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
};

const p32 = await persegi(32, 1);
const p48 = await persegi(48, 2);
const p180 = await persegi(180, 18, PAPER); // iOS tidak memakai transparansi
for (const [n, b] of [['favicon-32.png', p32], ['favicon.ico', ico(p48)], ['apple-touch-icon.png', p180]]) {
  writeFileSync(out(n), b);
  console.log(`public/${n} ${b.length} bytes`);
}
