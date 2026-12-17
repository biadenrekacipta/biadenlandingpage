import type { APIRoute } from 'astro';
// Z-25 (GHSA-r3h5-4585-7x3w): semua gambar dioptimasi saat build, jadi endpoint `/_image` runtime tidak dipakai dan dimatikan.
// ponytail: berlaku selama tidak ada halaman non-prerender yang memakai <Image>. Hapus bila astro sudah >= 7.4.7 dan endpoint dibutuhkan.
export const prerender = false;
export const GET: APIRoute = () => new Response('Not found', { status: 404 });
