// Mode gelap. Dimuat biasa (tanpa defer) di <head> sebelum CSS, supaya pilihan pengunjung terpasang sebelum
// halaman digambar. Tanpa pilihan, warna mengikuti perangkat lewat CSS (src/styles/tokens.css).
(function () {
  var KUNCI = 'biaden-tema';
  var akar = document.documentElement;
  var perangkat = window.matchMedia('(prefers-color-scheme: dark)');
  var pilihan = null;

  // Penyimpanan bisa diblokir peramban; pilihan lalu berlaku untuk halaman ini saja.
  function baca() {
    try {
      var v = localStorage.getItem(KUNCI);
      pilihan = v === 'light' || v === 'dark' ? v : null;
    } catch (e) { /* pakai pilihan di memori */ }
  }
  function pasang() {
    if (pilihan) akar.setAttribute('data-theme', pilihan);
    else akar.removeAttribute('data-theme');
    var gelap = pilihan ? pilihan === 'dark' : perangkat.matches;
    document.querySelectorAll('meta[data-warna]').forEach(function (m) {
      m.content = m.getAttribute('data-warna').split(' ')[(pilihan ? gelap : /dark/.test(m.getAttribute('media'))) ? 1 : 0];
    });
    document.querySelectorAll('[data-tema]').forEach(function (b) { b.setAttribute('aria-checked', String(gelap)); });
  }
  function muatUlang() { baca(); pasang(); }

  akar.classList.add('js');
  muatUlang();
  document.addEventListener('DOMContentLoaded', pasang);
  perangkat.addEventListener('change', pasang);
  // Tab lain mengganti pilihan, atau halaman kembali dari cache tombol Kembali.
  window.addEventListener('storage', muatUlang);
  window.addEventListener('pageshow', function (e) { if (e.persisted) muatUlang(); });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-tema]')) return;
    pilihan = (pilihan ? pilihan === 'dark' : perangkat.matches) ? 'light' : 'dark';
    try { localStorage.setItem(KUNCI, pilihan); } catch (x) { /* tidak tersimpan, tetap berlaku di halaman ini */ }
    pasang();
  });
})();
