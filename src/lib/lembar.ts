// Geometri lembar hero, diturunkan dari halaman kanan logo penerbit: semua tepi berangkat dari satu titik
// punggung, naik curam, lalu rebah ke kanan. Koordinat dalam satuan viewBox (1000 x 780), sumbu y ke bawah.
type Titik = readonly [number, number];
type Busur = readonly [Titik, Titik, Titik]; // tiga titik kendali bezier kubik; titik awal selalu PUNGGUNG


const n = (v: number) => Math.round(v * 10) / 10;
const p = (t: Titik) => `${n(t[0])} ${n(t[1])}`;

interface Tepi {
  sudut: number; // tali busur dari punggung, derajat dari garis datar
  panjang: number;
  naik?: number; // selisih arah di punggung: makin besar makin curam berangkatnya
  rebah?: number; // selisih arah di ujung: makin besar makin rebah
}
interface Foto {
  x: number; // titik tengah foto
  y: number;
  lebar: number;
  putar: number;
  rasio: number; // tinggi : lebar berkas foto
}
interface RancanganLembar {
  atas: Tepi;
  bawah: Tepi;
  foto: Foto;
  mulai: string; // jarak nama dari punggung, persen panjang busur
  nama: number; // letak garis dasar nama: 0 tepi bawah, 1 tepi atas
  bidang: number[]; // letak garis dasar bidang ilmu, satu per baris
  mulaiBidang?: string;
}
interface Rancangan {
  lebar: number;
  tinggi: number;
  punggung: Titik;
  lembar: Record<string, RancanganLembar>;
  bilah: { warna: 'emas' | 'marun'; sudut: number; panjang: number; naik?: number; rebah?: number; tebal: number }[];
  sela: { atas: string; bawah: string; tebal: number; akhir: number }[]; // bilah emas tepat di tengah sela dua lembar
}

const susun = (r: Rancangan) => {
  const S = r.punggung;
  const arah = (derajat: number, jarak: number, dari: Titik = S): Titik => {
    const a = (derajat * Math.PI) / 180;
    return [dari[0] + Math.cos(a) * jarak, dari[1] - Math.sin(a) * jarak];
  };
  const busur = ({ sudut, panjang, naik = 22, rebah = 34 }: Tepi): Busur => {
    const ujung = arah(sudut, panjang);
    return [arah(sudut + naik, panjang * 0.36), arah(sudut - rebah + 180, panjang * 0.36, ujung), ujung];
  };
  const antara = (bawah: Busur, atas: Busur, f: number): Busur => {
    const t = (i: 0 | 1 | 2): Titik => [bawah[i][0] + (atas[i][0] - bawah[i][0]) * f, bawah[i][1] + (atas[i][1] - bawah[i][1]) * f];
    return [t(0), t(1), t(2)];
  };
  const garis = (b: Busur) => `M${p(S)}C${b.map(p).join(' ')}`;
  const mundur = (b: Busur) => `C${p(b[1])} ${p(b[0])} ${p(S)}Z`;

  /** Busur dari punggung sampai parameter t (de Casteljau). */
  const potong = ([a, b, c]: Busur, t: number): Busur => {
    const di = (u: Titik, v: Titik): Titik => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
    const [sa, ab, bc] = [di(S, a), di(a, b), di(b, c)];
    const [sab, abc] = [di(sa, ab), di(ab, bc)];
    return [sa, sab, di(sab, abc)];
  };
  /** Bilah dari satu busur: kedua titik kendali digeser tegak lurus tali busur, ujungnya tetap satu titik. */
  const runcing = ([a, b, c]: Busur, tebal: number): string => {
    const j = Math.hypot(c[0] - S[0], c[1] - S[1]);
    const geser = (t: Titik, d: number): Titik => [t[0] + ((c[1] - S[1]) / j) * d, t[1] - ((c[0] - S[0]) / j) * d];
    const tepi = (d: number): Busur => [geser(a, d * 0.6), geser(b, d), c];
    return garis(tepi(tebal)) + mundur(tepi(-tebal));
  };

  return {
    lebar: r.lebar,
    tinggi: r.tinggi,
    punggung: S,
    lembar: Object.fromEntries(
      Object.entries(r.lembar).map(([id, l]) => {
        const atas = busur(l.atas);
        const bawah = busur(l.bawah);
        const tinggi = l.foto.lebar * l.foto.rasio;
        return [
          id,
          {
            bentuk: `${garis(atas)}L${p(bawah[2])}${mundur(bawah)}`,
            nama: garis(antara(bawah, atas, l.nama)),
            bidang: l.bidang.map((f) => garis(antara(bawah, atas, f))),
            mulai: l.mulai,
            mulaiBidang: l.mulaiBidang ?? l.mulai,
            foto: { x: n(l.foto.x - l.foto.lebar / 2), y: n(l.foto.y - tinggi / 2), lebar: l.foto.lebar, tinggi: n(tinggi), putar: `rotate(${l.foto.putar} ${l.foto.x} ${l.foto.y})` },
          },
        ];
      }),
    ),
    // Bilah tipis di sela lembar, seperti garis emas di logo: runcing di kedua ujung.
    bilah: [
      ...r.bilah.map(({ warna, tebal, ...t }) => ({ warna, d: runcing(busur(t), tebal) })),
      ...r.sela.map((c) => {
        const tengah = antara(busur(r.lembar[c.atas]!.bawah), busur(r.lembar[c.bawah]!.atas), 0.5);
        return { warna: 'emas' as const, d: runcing(potong(tengah, c.akhir), c.tebal) };
      }),
    ],
  };
};

/** Kipas rebah ke kanan: layar lebar, lembar keluar di tepi atas, kanan, dan bawah. */
export const KIPAS_LEBAR = susun({
  lebar: 1000,
  tinggi: 780,
  punggung: [24, 772],
  lembar: {
    bitechnos: { atas: { sudut: 73, panjang: 1010 }, bawah: { sudut: 50, panjang: 880 }, foto: { x: 307, y: 211, lebar: 1125, putar: -30, rasio: 0.778 }, mulai: '28%', nama: 0.42, bidang: [0.21] },
    bedsocart: { atas: { sudut: 41, panjang: 1090 }, bawah: { sudut: 23.5, panjang: 1010 }, foto: { x: 659, y: 495, lebar: 1458, putar: -14, rasio: 0.571 }, mulai: '35%', nama: 0.42, bidang: [0.2] },
    beconex: { atas: { sudut: 16, panjang: 1230 }, bawah: { sudut: -9, panjang: 1230 }, foto: { x: 670, y: 650, lebar: 1460, putar: 0, rasio: 0.486 }, mulai: '34%', nama: 0.5, bidang: [0.32] },
  },
  bilah: [{ warna: 'marun', sudut: 87, panjang: 590, tebal: 14, naik: 18, rebah: 28 }],
  sela: [
    { atas: 'bitechnos', bawah: 'bedsocart', tebal: 9, akhir: 0.97 },
    { atas: 'bedsocart', bawah: 'beconex', tebal: 9, akhir: 0.97 },
  ],
});

/** Kipas tegak untuk ponsel: selebar layar, sudut antar lembar lebih lebar supaya nama tetap besar. */
export const KIPAS_TEGAK = susun({
  lebar: 1000,
  tinggi: 960,
  punggung: [120, 950],
  lembar: {
    bitechnos: { atas: { sudut: 94, panjang: 930, naik: 14, rebah: 24 }, bawah: { sudut: 66, panjang: 940, naik: 20, rebah: 28 }, foto: { x: 290, y: 290, lebar: 1200, putar: -45, rasio: 0.778 }, mulai: '36%', mulaiBidang: '45%', nama: 0.52, bidang: [0.31, 0.14] },
    bedsocart: { atas: { sudut: 60, panjang: 980, naik: 20, rebah: 28 }, bawah: { sudut: 37, panjang: 1080, naik: 22, rebah: 30 }, foto: { x: 670, y: 612, lebar: 1458, putar: -30, rasio: 0.571 }, mulai: '37%', mulaiBidang: '45%', nama: 0.56, bidang: [0.33, 0.15] },
    beconex: { atas: { sudut: 31.5, panjang: 1160 }, bawah: { sudut: 5, panjang: 1120 }, foto: { x: 677, y: 767, lebar: 1399, putar: -8, rasio: 0.486 }, mulai: '36%', mulaiBidang: '38%', nama: 0.54, bidang: [0.35, 0.18] },
  },
  bilah: [],
  sela: [
    { atas: 'bitechnos', bawah: 'bedsocart', tebal: 10, akhir: 0.98 },
    { atas: 'bedsocart', bawah: 'beconex', tebal: 10, akhir: 0.98 },
  ],
});

/** Satu lembar bayangan di tiap panel jurnal, dari sudut kiri bawah. */
export const LEMBAR_PANEL = susun({
  lebar: 480,
  tinggi: 580,
  punggung: [0, 580],
  lembar: { panel: { atas: { sudut: 55, panjang: 960 }, bawah: { sudut: 27, panjang: 800 }, foto: { x: 0, y: 0, lebar: 0, putar: 0, rasio: 1 }, mulai: '0%', nama: 0.5, bidang: [] } },
  bilah: [],
  sela: [],
});
