import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import node from '@astrojs/node';

// TC-8: domain produksi lewat env SITE_URL
const site = process.env.SITE_URL || 'http://localhost:4321';

export default defineConfig({
  site,
  trailingSlash: 'always',
  // Hosting Node.js: halaman tetap statis (prerender), hanya src/pages/api/kirim.ts yang dinamis.
  // S-02: body dibatasi 10 KiB oleh adapter, termasuk kiriman chunked tanpa Content-Length
  // (bawaan 1 GiB). Sama dengan MAKS_BODY di src/pages/api/kirim.ts.
  adapter: node({ mode: 'standalone', bodySizeLimit: 10 * 1024 }),
  // H-03 / Z-26: hanya host ini yang boleh menentukan url.origin dan memakai X-Forwarded-For
  // sebagai alamat klien. Tanpa ini limiter melihat alamat proxy dan POST dari browser tanpa
  // Sec-Fetch-Site ditolak 403 karena Origin dibandingkan dengan http://localhost.
  // Syarat deploy: edge Hostinger menimpa (bukan meneruskan) X-Forwarded-For. Lihat docs/hosting-hostinger.md.
  security: {
    allowedDomains: [
      { hostname: 'biadenrekacipta.com', protocol: 'https' },
      { hostname: 'www.biadenrekacipta.com', protocol: 'https' },
    ],
  },
  // Z-25: endpoint optimasi gambar saat request tidak dipakai (semua gambar dibuat saat build).
  image: { endpoint: { route: '/_image', entrypoint: './src/lib/tanpa-endpoint-gambar.ts' } },
  // CSP tanpa inline (TC-6): paksa CSS jadi file terpisah.
  build: { inlineStylesheets: 'never' },
  integrations: [sitemap({ filter: (page) => !page.includes('/terima-kasih/') })],
});
