# Referensi desain: "Lembar terbuka"

Sumber kebenaran UI (GR-12) sejak keputusan pemilik 2026-12-22. Referensi lama (Leon Vasari) ada di riwayat git.
Sumber gambar: `assets/Biaden Reka Cipta/Logo/Logo Penerbit.jpg` di luar repo; hasil telusurannya di `src/lib/logo.ts`.

## Penyesuaian saat dibangun (berlaku di atas teks di bawah)

- letter-spacing `h1` -0.025em; pada -0.035em huruf "T" dan "e" menempel.
- Foto lembar dipetakan ke dua warna jurnal saat persiapan aset (`scripts/make-lembar.mjs`), kontras teks putih minimal 4,6:1. BITECHNOS memakai foto `home-mission`.
- Lembar selalu keluar layar pada lebar >= 768px. Di ponsel ujungnya melengkung dan hanya memuat nama jurnal.
- Geometri lembar di `src/lib/lembar.ts`. Tepi section marun memakai satu busur (`TepiBusur.astro`), dua kali: `#profil` dan footer.
- Panel jurnal memuat satu bayangan lembar kecil di sudut kanan bawah, di luar jalur teks.
- Satu skrip sendiri, `public/tema.js`, hanya untuk mode gelap (keputusan 2026-12-23).

## Art direction

Dasar: logo penerbit (`F:\biadenrekacipta\assets\Biaden Reka Cipta\Logo\Logo Penerbit.jpg`). Buku terbuka dengan lembar melengkung yang memancar dari satu titik punggung buku, satu lembar menjadi mata pena. Situs lama tidak memakai logo maupun warnanya. Bentuk lembar melengkung itu menjadi satu-satunya motif grafis situs.

**Satu hal yang diingat:** di hero, tiga lembar raksasa memancar dari satu titik punggung seperti di logo. Tiap lembar adalah satu jurnal: warnanya, fotonya, namanya, dan bisa diklik. Hero sekaligus pemilih jurnal. Semua bagian lain tenang.

### Warna (dari logo penerbit dan tema jurnal)
| Nama | Hex | Pakai |
|---|---|---|
| Putih | `#FFFFFF` | dasar halaman. Bukan krem, bukan abu hangat |
| Marun | `#710C1D` | tombol utama, tautan, judul kecil |
| Marun tua | `#4F0713` | bidang penuh (profil, footer), teks judul besar di atas putih |
| Emas | `#D8AA55` / `#B9822F` | hanya bentuk lembar tipis, garis alur, fokus di atas marun. Bukan teks kecil di atas putih |
| Tinta | `#2A1519` | teks isi |
| Marun pucat | `#FAF1F2` | satu bidang tenang saja (form), bukan latar umum |
| Jurnal | BECONEX `#910B25`, BEDSOCART `#660277`, BITECHNOS `#062E5D` | hanya untuk hal milik jurnal itu |
BECONEX dekat dengan marun penerbit: bedakan dengan foto dan aksen emasnya `#D79B10`, dan jangan taruh lembar BECONEX di atas bidang marun.
Kontras teks minimal 4.5:1, komponen 3:1.

### Mode gelap (keputusan 2026-12-23)
Marun sangat tua, bukan hitam netral, supaya tetap terbaca sebagai logo penerbit. Nilai lengkap ada di `src/styles/tokens.css`; komponen hanya memakai token peran.
| Peran | Terang | Gelap |
|---|---|---|
| `--latar` / `--latar-2` | `#FFFFFF` / `#FAF1F2` | `#1E0A10` / `#2C131B` |
| `--judul` / `--teks` / `--teks-2` | `#4F0713` / `#2A1519` / `#6A4F54` | `#FBEFF1` / `#EADCDF` / `#BFA9AE` |
| `--aksen` (tautan, tanda) | `#710C1D` | `#F2A3AF` |
| `--tombol` / `--tombol-teks` | `#710C1D` / `#FFFFFF` | `#D8AA55` / `#2A1519` |
| `--bidang` (Tentang, footer) | `#4F0713` | `#521324` |
| `--bentuk` (bilah, titik alur, lambang besar) | `#710C1D` | `#A92A42` |
- Lembar foto hero dan panel jurnal sama di kedua mode. Logo header memakai versi putih dan emas di mode gelap.
- Emas di mode gelap: tombol utama, fokus, dan garis lembar. Tidak dipakai untuk menghias.
- Logo mitra mendapat plat putih di mode gelap.
- Pengganti mode berbentuk sakelar (keputusan 2026-12-26) dan selalu tampak di header, tanpa membuka Menu. Kecuali di beranda di bawah 420px: tidak muat di sebelah logo, jadi menjadi baris terakhir di panel Menu.
- Blok gelap ditulis dua kali di `tokens.css`; tes gagal bila keduanya berbeda.

### Huruf
Satu keluarga: **Gantari** (Lafontype, perancang Indonesia, OFL, variable). Simpan sendiri sebagai woff2 subset latin + LICENSE; hapus berkas Newsreader dan Inter Tight. Serif hanya ada di logo.
- h1 `clamp(2.75rem, 6vw, 5.5rem)`, bobot 700, line-height 0.98, letter-spacing -0.035em, `text-wrap: balance`.
- h2 `clamp(2rem, 3.6vw, 3.25rem)`, 700, 1.05, -0.025em. h3 1.375rem/650. Isi 1.0625rem sampai 1.125rem/1.6, maksimal 62 karakter.
- Kalimat biasa di semua tempat. Tidak ada label kapital kecil di atas judul, tidak ada teks berspasi lebar, tidak ada satu kata miring/berwarna di judul, tidak ada panah di ujung tombol, tidak ada titik tengah sebagai pemisah.

### Bentuk
- Kelengkungan lembar dari logo: sisi luar busur panjang, ujung meruncing ke titik punggung. Gambar sebagai SVG path, bukan border-radius elips.
- Tepi bagian marun memakai satu busur halaman yang sama (SVG), bukan gelombang dekoratif berulang. Maksimal dua kali di halaman.
- Tombol: radius 6px, tinggi minimal 48px. Tanpa bayangan kartu, tanpa gradien hiasan, tanpa grid kartu identik.

### Tata letak (rata kiri, wadah 1280px, gutter clamp(20px, 5vw, 64px))
```
+--------------------------------------------------------------+
| [logo] PT Biaden Reka Cipta   Jurnal Alur Tentang FAQ  [Ajukan naskah] |
+--------------------------------------------------------------+
| Terbitkan riset Anda                    ___---~~~ BITECHNOS  |
| di jurnal yang tepat.              __--~ foto   ___---~~     |
| satu kalimat nilai              _-~  ___---~~~ BEDSOCART     |
| [Ajukan naskah] [Tanya CS]    /___--~  foto  ___---~~~       |
|                             //__---~~~~   BECONEX            |
|                            *punggung   (lembar keluar layar) |
+--------------------------------------------------------------+
```
1. **Header** putih, lengket. Logo asli (mark + nama), menu, satu tombol. Ponsel: menu `<details>` tanpa JS.
2. **Hero** tinggi `min(100svh, 860px)`. Teks kiri sekitar 5/12. Kipas lembar mengisi kanan dan terpotong tepi kanan/bawah layar. Tiap lembar: foto jurnal (`biacipta-bitechnos\plugins\themes\<jurnal>Theme\assets\home-hero.webp`, lisensi di README-HOME-PHOTOS.md) dipotong bentuk lembar, dilapisi warna jurnal (foto tetap terbaca, bukan bidang polos), nama jurnal besar mengikuti arah lembar, bidang ilmunya di bawahnya. Tiga lembar emas/marun tipis di sela seperti di logo. Lembar = `<a>` ke halaman submissions jurnal itu, dengan nama aksesibel jelas. Hover/fokus: lembar itu membuka sedikit (rotasi di titik punggung), yang lain merapat.
   Ponsel: teks dulu, lalu kipas tegak dari bawah selebar layar, tiga nama tetap terbaca dan area sentuh minimal 44px.
   Gerak: satu kali saat muat, kipas membuka dari tertutup (sekitar 900ms, ease-out, rotasi di titik punggung). `prefers-reduced-motion`: langsung terbuka. Isi terlihat tanpa JS dan tanpa animasi. Tidak ada animasi masuk di bagian lain.
3. **Jurnal** (`#ajukan`): tiga panel berdampingan selebar layar, menempel tanpa celah, warna jurnal penuh, tinggi sekitar 520px. Isi: logo jurnal di plat putih, nama lengkap, cakupan, tombol "Ajukan ke BECONEX", tautan "Kunjungi situs jurnal" dan "Unduh template naskah (.docx)" (pakai URL template di host jurnal; cek 200, kalau tidak ada jangan tampilkan). Hover/fokus desktop: panel melebar sedikit. Ponsel: bertumpuk. Penutup kecil: "Belum yakin jurnal mana yang cocok? Tanya CS."
4. **Alur** (`#alur`): lima langkah memang berurutan, jadi nomor sah. Desktop: satu busur emas panjang (tepi lembar) melintasi lebar, lima titik di busur, teks menggantung di bawah tiap titik sehingga barisnya naik mengikuti busur. Ponsel: garis tegak di kiri. Di bawahnya: syarat artikel (konten `syarat.json`) terbuka sebagai daftar periksa dua kolom, dan satu baris biaya/jadwal ke CS WhatsApp.
5. **Tentang** (`#profil`): bidang penuh marun tua dengan tepi atas busur halaman. Kiri: paragraf profil, tagline resmi "Advancing Knowledge, Connecting Disciplines, Inspiring Innovation". Kanan: visi dan empat misi (terjemahan setia dari `Visi Misi PT Biaden Reka Cipta_.png`), dan empat komitmen dari konten yang ada (double-blind, minimal dua reviewer, terbit Juni dan Desember, pedoman COPE) sebagai kalimat, bukan angka raksasa. Mark logo versi putih/emas besar terpotong di tepi sebagai satu-satunya hiasan.
6. **FAQ** (`#faq`): judul di kolom kiri, daftar `<details>` di kolom kanan lebar penuh. Butir pertama terbuka.
7. **Tanya CS** (`#tanya`): bidang marun pucat. Kiri judul, WhatsApp dan email sebagai dua tautan besar; kanan formulir. Tidak ada bagian CTA penutup terpisah.
8. **Footer** marun tua: logo putih, tiga jurnal, kontak, privasi.
Halaman `/terima-kasih/`, `/kebijakan-privasi/`, 404, `galat.css`, `og.png` (buat ulang dengan logo dan kipas), favicon (dari mark logo penerbit), theme-color ikut arah baru. Komponen bersyarat yang belum tampil (Katalog, Testimoni, Mitra) ikut ditata ulang ringkas, jangan dihapus (GR-9).

### Kalimat
- h1: "Terbitkan riset Anda di jurnal yang tepat". Pendukung: "PT Biaden Reka Cipta menerbitkan tiga jurnal ilmiah: bisnis dan ekonomi, pendidikan dan sosial humaniora, serta sains dan teknik."
- Tombol punya nama yang sama di seluruh alur: "Ajukan naskah", "Tanya CS".
- Title/meta tetap menyebut "Penerbit Buku dan Jurnal Akademik" (keputusan 2026-12-17). Nama tampil: "PT Biaden Reka Cipta".
- Konten lain dari JSON yang ada; rapikan nada, jangan tambah klaim. Lolos `no-ai-slop`.
