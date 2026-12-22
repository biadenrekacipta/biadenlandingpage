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
  sampai?: number; // tepi diteruskan melewati ujungnya (1 = tepat di ujung), supaya lembar keluar layar
  mulai: number; // jarak awal nama dari punggung, satuan viewBox
  nama: number; // letak garis dasar nama: 0 tepi bawah, 1 tepi atas
  bidang: number[]; // letak garis dasar bidang ilmu, satu per baris
  mulaiBidang?: number;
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
  /** Ujung lembar seperti bulu di logo: runcing di tepi atas, menyatu mulus ke tepi bawah. */
  const ujung = (atas: Busur, bawah: Busur): string => {
    const [t, l] = [atas[2], bawah[2]];
    const j = Math.hypot(l[0] - t[0], l[1] - t[1]);
    const k = Math.hypot(l[0] - bawah[1][0], l[1] - bawah[1][1]);
    const c1: Titik = [t[0] + (l[0] - t[0]) * 0.3 + (l[1] - t[1]) * 0.04, t[1] + (l[1] - t[1]) * 0.3 - (l[0] - t[0]) * 0.04];
    const c2: Titik = [l[0] + ((l[0] - bawah[1][0]) / k) * j * 0.42, l[1] + ((l[1] - bawah[1][1]) / k) * j * 0.42];
    return `C${p(c1)} ${p(c2)} ${p(l)}`;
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
        const atas = potong(busur(l.atas), l.sampai ?? 1);
        const bawah = potong(busur(l.bawah), l.sampai ?? 1);
        const tinggi = l.foto.lebar * l.foto.rasio;
        return [
          id,
          {
            bentuk: `${garis(atas)}${ujung(atas, bawah)}${mundur(bawah)}`,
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

/** Kipas rebah ke kanan untuk layar >= 768px: ketiga lembar keluar di tepi atas dan kanan. */
export const KIPAS_LEBAR = susun({
  lebar: 1000,
  tinggi: 780,
  punggung: [24, 772],
  lembar: {
    bitechnos: { atas: { sudut: 73, panjang: 1010 }, bawah: { sudut: 50, panjang: 880, rebah: 24 }, sampai: 1.45, foto: { x: 158, y: 122, lebar: 1820, putar: -20, rasio: 0.5386 }, mulai: 322, nama: 0.37, bidang: [0.17] },
    bedsocart: { atas: { sudut: 41, panjang: 1090, rebah: 28 }, bawah: { sudut: 23.5, panjang: 1010, rebah: 29 }, sampai: 1.45, foto: { x: 659, y: 495, lebar: 1458, putar: -14, rasio: 0.571 }, mulai: 385, nama: 0.4, bidang: [0.18] },
    beconex: { atas: { sudut: 15.5, panjang: 1230, rebah: 35 }, bawah: { sudut: -9, panjang: 1230 }, sampai: 1.25, foto: { x: 670, y: 650, lebar: 1460, putar: 0, rasio: 0.486 }, mulai: 385, nama: 0.47, bidang: [0.29] },
  },
  bilah: [{ warna: 'marun', sudut: 87, panjang: 590, tebal: 14, naik: 18, rebah: 28 }],
  sela: [
    { atas: 'bitechnos', bawah: 'bedsocart', tebal: 12, akhir: 1.4 },
    { atas: 'bedsocart', bawah: 'beconex', tebal: 11, akhir: 1.3 },
  ],
});

/** Kipas tegak untuk ponsel: selebar layar, ujungnya terlihat dan melengkung, hanya nama jurnal. */
export const KIPAS_TEGAK = susun({
  lebar: 1000,
  tinggi: 960,
  punggung: [120, 950],
  lembar: {
    bitechnos: { atas: { sudut: 92, panjang: 950, naik: 16, rebah: 26 }, bawah: { sudut: 67, panjang: 870, naik: 20, rebah: 28 }, foto: { x: 160, y: 330, lebar: 1820, putar: -30, rasio: 0.5386 }, mulai: 262, nama: 0.33, bidang: [] },
    bedsocart: { atas: { sudut: 61, panjang: 1010, naik: 20, rebah: 28 }, bawah: { sudut: 39.5, panjang: 900, naik: 22, rebah: 28 }, foto: { x: 670, y: 612, lebar: 1458, putar: -30, rasio: 0.571 }, mulai: 330, nama: 0.32, bidang: [] },
    beconex: { atas: { sudut: 30, panjang: 1160 }, bawah: { sudut: 5, panjang: 1120 }, sampai: 1.1, foto: { x: 677, y: 767, lebar: 1399, putar: -8, rasio: 0.486 }, mulai: 360, nama: 0.34, bidang: [] },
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
  lembar: { panel: { atas: { sudut: 55, panjang: 960 }, bawah: { sudut: 27, panjang: 800 }, foto: { x: 0, y: 0, lebar: 0, putar: 0, rasio: 1 }, mulai: 0, nama: 0.5, bidang: [] } },
  bilah: [],
  sela: [],
});
