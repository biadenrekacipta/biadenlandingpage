// Foto lembar hero: foto beranda tema OJS tiap jurnal, dipetakan ke warna jurnalnya.
// Pakai: node scripts/make-lembar.mjs <folder plugins/themes repo OJS>. Hasil di-commit di src/assets/lembar/.
// Sorotan dibatasi supaya teks putih di atasnya tetap >= 4,5:1 (diuji di akhir skrip).
import sharp from 'sharp';
import { join } from 'node:path';

const sumber = process.argv[2];
if (!sumber) throw new Error('Beri path folder plugins/themes (repo biacipta-bitechnos).');

// `cermin` = piksel yang disambung di tepi foto dengan pantulannya, supaya foto menutup seluruh lembar tanpa diperbesar.
// gelap -> tengah -> terang; `asli` = porsi warna foto asli yang dipertahankan.
const JURNAL = {
  beconex: { gelap: [38, 3, 10], tengah: [145, 11, 37], terang: [214, 92, 88], asli: 0.12, gamma: 1.25, cermin: { left: 260 }, potong: { left: 0, top: 120, width: 1600, height: 947 } },
  bedsocart: { gelap: [28, 0, 36], tengah: [102, 2, 119], terang: [190, 92, 196], asli: 0.16, gamma: 0.95, cermin: { left: 200 } },
  bitechnos: { berkas: 'home-mission.webp', gelap: [2, 14, 32], tengah: [6, 46, 93], terang: [76, 138, 192], asli: 0.12, gamma: 1.7 },
};
const L = 1400;
const lum = (r, g, b) => {
  const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const MAKS = 1.05 / 4.6 - 0.05; // kontras putih 4,6:1

for (const [id, j] of Object.entries(JURNAL)) {
  let s = sharp(join(sumber, `${id}Theme`, 'assets', j.berkas ?? 'home-hero.webp'));
  if (j.potong) s = s.extract(j.potong);
  s = sharp(await s.resize({ width: L, withoutEnlargement: true }).png().toBuffer());
  if (j.cermin) s = s.extend({ ...j.cermin, extendWith: 'mirror' });
  const { data, info } = await s.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  // Rentang tonal foto (persentil 1 dan 99) ditarik penuh.
  const abu = new Float32Array(info.width * info.height);
  for (let i = 0; i < abu.length; i++) abu[i] = 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
  const urut = Float32Array.from(abu).sort();
  const lo = urut[Math.floor(urut.length * 0.01)];
  const hi = urut[Math.floor(urut.length * 0.99)];
  let puncak = 0;
  for (let i = 0; i < abu.length; i++) {
    const t = Math.min(1, Math.max(0, (abu[i] - lo) / (hi - lo))) ** j.gamma;
    const [a, b, k] = t < 0.5 ? [j.gelap, j.tengah, t * 2] : [j.tengah, j.terang, t * 2 - 1];
    let c = [0, 1, 2].map((n) => (a[n] + (b[n] - a[n]) * k) * (1 - j.asli) + data[i * 3 + n] * j.asli);
    for (let y = lum(...c); y > MAKS; y = lum(...c)) c = c.map((v) => v * 0.98);
    puncak = Math.max(puncak, lum(...c));
    for (let n = 0; n < 3; n++) data[i * 3 + n] = Math.round(c[n]);
  }
  const keluar = `src/assets/lembar/${id}.webp`;
  const hasil = await sharp(data, { raw: info }).resize({ width: 1400, withoutEnlargement: true }).webp({ quality: 62 }).toFile(keluar);
  console.log(keluar, `${hasil.width}x${hasil.height}`, `${Math.round(hasil.size / 1024)} KB`, `kontras putih terendah ${(1.05 / (puncak + 0.05)).toFixed(2)}`);
}
