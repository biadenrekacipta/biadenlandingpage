// Header keamanan untuk SEMUA respons server Node (FR-34, TC-6, SEC-4, SEC-6, SEC-7).
// Disalin ke dist/server/ oleh scripts/wrap-entry.mjs.
export const CSP = [
  "default-src 'self'",
  "script-src 'self' https://cloud.umami.is",
  "connect-src 'self' https://api-gateway.umami.dev https://gateway.umami.is",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const APEX = 'biadenrekacipta.com';
const ASAL = `https://${APEX}`;
const PRODUKSI = /^(www\.)?biadenrekacipta\.com$/i;
const WWW = /^www\.biadenrekacipta\.com$/i;

// P1: tujuan 301 dari www. Asal tujuan konstanta, bukan dari header Host. Path dinormalkan supaya
// "//evil.com", "/\\evil.com", URL absolut, dan CR/LF tidak pernah bisa menggeser host tujuan.
export function alihkanWww(host = '', method = 'GET', url = '/') {
  if (!WWW.test(host) || (method !== 'GET' && method !== 'HEAD')) return null;
  let path = String(url);
  if (!path.startsWith('/')) path = '/'; // URL absolut, "*", dan sejenisnya
  path = '/' + path.replace(/^\/+/, '');
  path = path.replace(/[\\\x00-\x20\x7f]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
  try { if (new URL(ASAL + path).origin !== ASAL) path = '/'; } catch { path = '/'; }
  return ASAL + path;
}

const STAGING = /^(staging|stg|dev|test|preview)\.|\.hostingersite\.com(:\d+)?$/i;

export function securityHeaders(host = '', url = '/') {
  const h = {
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
  };
  // P2: 30 hari, hanya apex dan www. Tanpa includeSubDomains dan preload: subdomain jurnal diatur sendiri.
  if (PRODUKSI.test(host)) h['Strict-Transport-Security'] = 'max-age=2592000';
  if (STAGING.test(host)) h['X-Robots-Tag'] = 'noindex, nofollow';
  if (url.startsWith('/_astro/') || url.startsWith('/fonts/')) h['Cache-Control'] = 'public, max-age=31536000, immutable';
  return h;
}
