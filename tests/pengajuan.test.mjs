import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validasi, susunEmail, satuBaris, buatLimiter } from '../src/lib/pengajuan.ts';

// Keputusan 2026-12-17 (PRD, BR-7): form Tanya CS.
const baik = () => new URLSearchParams({
  nama: 'Budi Santoso', email: 'budi@example.com', whatsapp: '', topik: 'Biaya',
  pesan: 'Pesan yang cukup panjang untuk lolos.', persetujuan: 'ya',
});
const tolak = (ubah) => { const f = baik(); ubah(f); const r = validasi(f); assert.equal(r.ok, false); return r.galat; };

test('validasi: isian benar lolos, tiap topik diterima', () => {
  for (const t of ['Biaya', 'Jadwal terbit', 'Memilih jurnal', 'Penerbitan buku', 'Lainnya']) {
    const f = baik(); f.set('topik', t); assert.equal(validasi(f).ok, true, t);
  }
});
test('validasi: nama, email, enum, pesan, persetujuan', () => {
  tolak((f) => f.set('nama', 'A'));
  tolak((f) => f.set('nama', 'x'.repeat(101)));
  tolak((f) => f.delete('nama'));
  tolak((f) => f.set('email', 'bukan-email'));
  tolak((f) => f.set('email', 'a@b'));
  tolak((f) => f.delete('email'));
  tolak((f) => f.set('topik', 'Hacker'));
  tolak((f) => f.delete('topik'));
  tolak((f) => f.set('pesan', 'terlalu pendek'));
  tolak((f) => f.set('pesan', 'x'.repeat(1001)));
  tolak((f) => f.delete('persetujuan'));
  tolak((f) => f.set('persetujuan', 'on'));
});
test('validasi: whatsapp opsional; bila diisi hanya angka, spasi, +, -, kurung, 8-20 karakter', () => {
  const tanpa = baik(); tanpa.delete('whatsapp'); assert.equal(validasi(tanpa).ok, true);
  for (const v of ['081234567890', '+62 859-3454-2215', '(021) 5551234']) {
    const f = baik(); f.set('whatsapp', v); assert.equal(validasi(f).ok, true, v);
  }
  for (const v of ['1234567', '1'.repeat(21), 'javascript:alert(1)', 'https://evil.test', '0812\r\nBcc: x@evil.test', 'nomor saya']) {
    tolak((f) => f.set('whatsapp', v));
  }
});
test('SEC-2: tautan naskah atau field lain yang dikirim paksa tidak masuk email', () => {
  const f = baik();
  f.set('link_naskah', 'https://phishing.example/naskah');
  f.set('institusi', 'Universitas Palsu');
  const r = validasi(f); assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.data).sort(), ['email', 'nama', 'pesan', 'topik', 'whatsapp']);
  const m = susunEmail(r.data, 'dari@example.com', 'ke@example.com');
  assert.ok(!m.text.includes('phishing.example') && !m.text.includes('Universitas Palsu'));
});
test('header injection: CR/LF dibersihkan dari nama dan subject; email dengan CRLF ditolak', () => {
  const f = baik(); f.set('nama', 'Budi\r\nBcc: x@evil.test');
  const r = validasi(f); assert.equal(r.ok, true);
  assert.ok(!/[\r\n]/.test(r.data.nama));
  const m = susunEmail(r.data, 'dari@example.com', 'ke@example.com');
  assert.ok(!/[\r\n]/.test(m.subject));
  assert.match(m.subject, /^Tanya CS: Biaya - /);
  assert.equal(m.replyTo, 'budi@example.com');
  assert.equal(satuBaris('a\r\nb c'), 'a b c');
  tolak((g) => g.set('email', 'a@example.com\r\nBcc: x@evil.test'));
});
test('rate limit: batas per kunci dan jendela waktu', () => {
  let t = 0;
  const izin = buatLimiter(2, 1000, () => t);
  assert.ok(izin('ip1') && izin('ip1'));
  assert.equal(izin('ip1'), false);
  assert.ok(izin('ip2'));
  t = 1001;
  assert.ok(izin('ip1'));
});
