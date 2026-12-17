// Validasi form Tanya CS (FR-13, BR-7, SEC-1; keputusan 2026-12-17). Aturan sama dengan atribut HTML5 di FormTanya.astro.
// Naskah tidak diajukan lewat form ini: pengajuan naskah berjalan di OJS tiap jurnal.
export const TOPIK = ['Biaya', 'Jadwal terbit', 'Memilih jurnal', 'Penerbitan buku', 'Lainnya'] as const;
// Pola atribut `pattern` di input whatsapp; dipakai ulang oleh validasi server.
export const POLA_WA = '[0-9+\\(\\)\\- ]{8,20}';
const WA = new RegExp(`^${POLA_WA}$`);

export interface Pertanyaan {
  nama: string;
  email: string;
  whatsapp: string;
  topik: string;
  pesan: string;
}

export type Hasil = { ok: true; data: Pertanyaan } | { ok: false; galat: string };

// Hapus CR/LF dan karakter kontrol: mencegah header injection di subject/nama/replyTo.
export const satuBaris = (s: string) => [...s].map((c) => { const n = c.charCodeAt(0); return n < 32 || n === 127 || n === 0x2028 || n === 0x2029 ? ' ' : c; }).join('').replace(/ +/g, ' ').trim();

const EMAIL = /^[^\s@<>",;:()\[\]\\]+@[^\s@<>",;:()\[\]\\]+\.[^\s@<>",;:()\[\]\\]+$/;

export function validasi(f: URLSearchParams): Hasil {
  const ambil = (k: string) => (f.get(k) ?? '').trim();
  const panjang = (k: string, min: number, max: number) => ambil(k).length >= min && ambil(k).length <= max;
  // Hanya field di bawah yang dibaca; field lain yang dikirim paksa tidak masuk email.
  const data: Pertanyaan = {
    nama: satuBaris(ambil('nama')),
    email: ambil('email'),
    whatsapp: ambil('whatsapp'),
    topik: ambil('topik'),
    pesan: ambil('pesan'),
  };
  if (!panjang('nama', 2, 100)) return { ok: false, galat: 'Nama harus 2 sampai 100 karakter.' };
  if (data.email.length > 254 || !EMAIL.test(data.email)) return { ok: false, galat: 'Alamat email tidak valid.' };
  if (data.whatsapp && !WA.test(data.whatsapp)) return { ok: false, galat: 'Nomor WhatsApp berisi 8 sampai 20 karakter: angka, spasi, +, -, atau tanda kurung.' };
  if (!(TOPIK as readonly string[]).includes(data.topik)) return { ok: false, galat: 'Pilih topik dari daftar.' };
  if (!panjang('pesan', 20, 1000)) return { ok: false, galat: 'Pertanyaan harus 20 sampai 1000 karakter.' };
  if (f.get('persetujuan') !== 'ya') return { ok: false, galat: 'Anda harus menyetujui kebijakan privasi.' };
  return { ok: true, data };
}

export function susunEmail(d: Pertanyaan, dari: string, ke: string) {
  return {
    from: dari,
    to: ke,
    replyTo: d.email,
    subject: satuBaris(`Tanya CS: ${d.topik} - ${d.nama}`),
    text: [
      `Nama: ${d.nama}`,
      `Email: ${d.email}`,
      `WhatsApp: ${d.whatsapp || '-'}`,
      `Topik: ${d.topik}`,
      '',
      d.pesan,
    ].join('\n'),
  };
}

// ponytail: rate limit di memori proses, per IP. Batas 5 kiriman per 10 menit.
// Hilang saat restart dan tidak dibagi antar instance; upgrade ke penyimpanan bersama bila trafik naik.
export function buatLimiter(maks = 5, jendelaMs = 10 * 60 * 1000, sekarang: () => number = Date.now) {
  const catatan = new Map<string, number[]>();
  return (kunci: string): boolean => {
    const t = sekarang();
    const baru = (catatan.get(kunci) ?? []).filter((x) => t - x < jendelaMs);
    if (baru.length >= maks) { catatan.set(kunci, baru); return false; }
    baru.push(t);
    catatan.set(kunci, baru);
    // ponytail: bersihkan kunci kedaluwarsa saat peta membesar (batas 1000 IP).
    if (catatan.size > 1000) for (const [k, v] of catatan) if (!v.some((x) => t - x < jendelaMs)) catatan.delete(k);
    return true;
  };
}
