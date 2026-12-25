import type { APIRoute } from 'astro';
import nodemailer from 'nodemailer';
import { validasi, susunEmail, buatLimiter } from '../../lib/pengajuan.ts';
import { kontakLinks } from '../../lib/kontak.ts';
import daftarSite from '../../content/site.json';

// Hanya endpoint ini yang dirender saat request; semua halaman lain statis.
export const prerender = false;

// Sama dengan bodySizeLimit adapter di astro.config.mjs (S-02).
const MAKS_BODY = 10 * 1024;
const izinkan = buatLimiter();
// ponytail: plafon global di atas batas per IP. X-Forwarded-For bisa dipalsukan bila edge tidak menimpanya;
// plafon ini membatasi email yang lolos dalam kasus itu. Naikkan bila pertanyaan sah mulai tertolak.
const izinkanGlobal = buatLimiter(30);

// P3: identitas dan kontak dari site.json (satu sumber, sama dengan Kontak.astro). Tanpa isian pengguna.
const site = daftarSite[0]!;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const { wa, mail } = kontakLinks(site);
const kontak = [
  mail ? `<li><a href="${esc(mail)}">Email ${esc(site.email)}</a></li>` : '',
  wa ? `<li><a href="${esc(wa)}" rel="noopener noreferrer">WhatsApp ${esc(site.whatsapp)}</a></li>` : '',
].join('');

// tema.js sebelum CSS: pilihan tampilan pengunjung terpasang sebelum halaman digambar (CSP: skrip 'self', tanpa inline).
const halaman = (status: number, judul: string, pesan: string) =>
  new Response(
    `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${judul}</title><script src="/tema.js"></script><link rel="stylesheet" href="/galat.css"></head><body><header><a class="merek" href="/">${esc(site.nama)}</a></header><main><h1>${judul}</h1><p>${pesan}</p><p><a href="/#tanya">Kembali ke form</a></p>${kontak ? `<div class="kontak"><p>Atau hubungi kami langsung:</p><ul>${kontak}</ul></div>` : ''}</main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );

export const POST: APIRoute = async ({ request, clientAddress, redirect }) => {
  const tipe = (request.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
  if (tipe !== 'application/x-www-form-urlencoded') return halaman(415, 'Permintaan tidak didukung', 'Kirim lewat form di situs.');
  if (Number(request.headers.get('content-length') ?? 0) > MAKS_BODY) return halaman(413, 'Kiriman terlalu besar', 'Persingkat pesan Anda lalu kirim ulang.');
  // Body chunked tanpa Content-Length: adapter berhenti membaca di bodySizeLimit lalu melempar galat.
  let teks: string;
  try { teks = await request.text(); } catch { return halaman(413, 'Kiriman terlalu besar', 'Persingkat pesan Anda lalu kirim ulang.'); }
  if (teks.length > MAKS_BODY) return halaman(413, 'Kiriman terlalu besar', 'Persingkat pesan Anda lalu kirim ulang.');
  const form = new URLSearchParams(teks);

  // Honeypot: bot mengisinya. Balas seolah sukses, jangan kirim email.
  if (form.get('botcheck')) return redirect('/terima-kasih/', 303);

  // H-03: validasi dulu, baru hitung limiter. Kiriman tidak valid tidak mengirim email,
  // jadi tidak boleh menghabiskan kuota pengunjung lain.
  const hasil = validasi(form);
  if (!hasil.ok) return halaman(400, 'Isian belum lengkap', hasil.galat);

  let ip = 'tidak-diketahui';
  try { ip = clientAddress; } catch { /* tanpa alamat klien */ }
  if (!izinkan(ip) || !izinkanGlobal('semua')) return halaman(429, 'Terlalu banyak kiriman', 'Coba lagi beberapa menit lagi.');

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_TO } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !MAIL_TO) {
    console.warn('[kirim] SMTP_HOST/SMTP_USER/SMTP_PASS/MAIL_TO belum diisi: email tidak dikirim.');
    return halaman(503, 'Form belum aktif', 'Form belum dapat mengirim saat ini. Hubungi kami lewat email atau WhatsApp.');
  }
  try {
    const port = Number(SMTP_PORT) || 465;
    const pengirim = nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
    await pengirim.sendMail(susunEmail(hasil.data, SMTP_USER, MAIL_TO));
  } catch (e) {
    // Jangan bocorkan detail SMTP ke klien; log hanya kode galat.
    console.error('[kirim] gagal kirim email:', (e as { code?: string }).code ?? 'tak dikenal');
    return halaman(502, 'Pengiriman gagal', 'Pertanyaan belum terkirim. Coba lagi nanti atau hubungi kami lewat email atau WhatsApp.');
  }
  return redirect('/terima-kasih/', 303);
};

// Metode lain ditolak (GET ke endpoint tidak punya halaman).
export const ALL: APIRoute = () => new Response(null, { status: 405, headers: { Allow: 'POST' } });
