/*
 * XNK — service worker halaman statis (Phase AAA). Dibuat oleh tools/build-static.js dari templat ini; jangan ubah hasilnya.
 * Menyimpan halaman, berkas berhash (tema, skrip, layar "Catat offline"), config.js, dan pustaka statis (gerakan, makanan,
 * peta otot, animasi gerakan) supaya halaman bisa dibuka tanpa sinyal. Aplikasi Apps Script (doPost) tidak disentuh.
 * Cakupan = folder tempat berkas ini berada; sw.js di akar (pembungkus lama) tetap terpisah dan tidak berubah.
 * Penyimpanan cache itu satu per origin dan dipakai bersama service worker lain (app/sw.js: 'xnk-app-v…', pembungkus lama:
 * 'xnk-off-…', salinan lain berkas ini di cakupan lain), jadi tiap worker hanya menghapus awalannya sendiri.
 */
var HASH = "88ae37a599";
// Awalan cache mengikuti cakupan worker (akar dan /next/ menjalankan berkas ini bersamaan di origin yang sama dan tidak boleh
// saling menghapus cache): 'xnk-page-root-…', 'xnk-page-next-…'.
var PREFIX = 'xnk-page-' + (new URL(self.registration.scope).pathname.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'root') + '-';
var CACHE = PREFIX + HASH;
var ASSETS = ["app.b674fd90cb.js","bagikan.e0014013af.js","config.js","host-local.dfbefc8b59.js","offline.b44e4c2f5c.css","offline.e4a82eccac.js","scripts.4a453b5d42.js","theme.3af39a4722.css"];   // alamat relatif terhadap berkas ini
var LIBS = ['https://xnk.my.id/exercises/exercises.min.json', 'https://xnk.my.id/foods/foods.min.json',
  'https://xnk.my.id/figure/figure.min.json', 'https://xnk.my.id/figure/rig.min.json'];
var GIF_BASE = 'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/videos/', GIF_CACHE = 'xnk-gif-v1', GIF_MAX = 300;
// Fase AI Rilis 2a: poster gerakan milik kita (.jpg) ikut cache GIF; video (.mp4) tidak disimpan (permintaan Range / Safari),
// tanpa sinyal aplikasi menampilkan posternya. Langkah cara gerak dimuat saat dibutuhkan lalu disimpan (bukan saat pasang).
var MEDIA_BASE = 'https://xnk.my.id/exercises/media/', HOWTO = 'https://xnk.my.id/exercises/howto.min.json';
var SCOPE = self.registration.scope;                       // mis. https://xnk.my.id/next/
function abs(u) { return new URL(u, SCOPE).href; }
var ASSET_URLS = ASSETS.map(abs);

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // Satu berkas gagal tidak menggagalkan pemasangan.
    return Promise.all([SCOPE].concat(ASSET_URLS, LIBS).map(function (u) { return c.add(u).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf(PREFIX) === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function swr(req, key) {
  return caches.match(key || req, { ignoreSearch: true }).then(function (hit) {
    var net = fetch(req).then(function (res) { if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(key || req, copy); }); } return res; });
    if (hit) { net.catch(function () {}); return hit; }
    return net;
  });
}
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var page = url.origin + url.pathname;
  // Halaman: jaringan dulu (selalu versi terbaru), tanpa sinyal pakai salinan (parameter ?view=... tidak membedakan salinan).
  if (req.mode === 'navigate' && url.origin === self.location.origin && (page === SCOPE || page === SCOPE + 'index.html')) {
    e.respondWith(fetch(req).then(function (res) {
      if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(SCOPE, copy); }); }
      return res;
    }).catch(function () { return caches.match(SCOPE); }));
    return;
  }
  if (ASSET_URLS.indexOf(page) !== -1) {
    // Berkas berhash tak pernah berubah isinya: salinan dulu. config.js (alamat server) diperbarui di belakang.
    if (/\/config\.js$/.test(page)) { e.respondWith(swr(req)); return; }
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || fetch(req); }));
    return;
  }
  if (LIBS.indexOf(page) !== -1 || page === HOWTO) { e.respondWith(swr(req)); return; }
  // GIF contoh gerakan (ditautkan dari dataset pustaka): disimpan saat pertama dilihat supaya tampil tanpa sinyal.
  // Cache sendiri ('xnk-gif-v1', tidak ikut terhapus saat versi halaman berganti), paling banyak GIF_MAX berkas.
  if (req.url.indexOf(GIF_BASE) === 0 || (req.url.indexOf(MEDIA_BASE) === 0 && /\.jpg$/.test(page))) {
    e.respondWith(caches.open(GIF_CACHE).then(function (c) {
      return c.match(req.url).then(function (hit) {
        return hit || fetch(req).then(function (res) {
          if (res.ok || res.type === 'opaque') {
            c.put(req.url, res.clone()).then(function () { return c.keys(); }).then(function (keys) {
              if (keys.length > GIF_MAX) return Promise.all(keys.slice(0, keys.length - GIF_MAX).map(function (k) { return c.delete(k); }));
            }).catch(function () {});
          }
          return res;
        });
      });
    }));
  }
});

// ── Web Push (Fase X, docs/push) ──────────────────────────────────────────────
// Isi push dibuat server (Push.gs): judul dan isi pendek, hanya nama depan. Tidak ada data lain di dalamnya.
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  var title = String(d.title || 'XNK').slice(0, 80);
  var opts = { body: String(d.body || '').slice(0, 200), icon: '/icon-192.png', badge: '/icon-192.png', data: { url: String(d.url || '/') } };
  if (d.tag) opts.tag = String(d.tag).slice(0, 40);
  e.waitUntil(self.registration.showNotification(title, opts));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = SCOPE;
  try {
    // '/' = halaman cakupan ini (di hub xnk.web.id: /<slug>/ atau /<slug>/klien/, bukan halaman depan hub).
    var raw = (e.notification.data && e.notification.data.url) || '/';
    var u = new URL(raw === '/' ? SCOPE : raw, SCOPE);
    if (u.origin === self.location.origin) url = u.href;   // hanya alamat di situs ini
  } catch (x) {}
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      // Jendela portal (<cakupan>/klien/) bukan milik worker panel di atasnya.
      if (list[i].url.indexOf(SCOPE) === 0 && list[i].url.indexOf(SCOPE + 'klien/') !== 0 && 'focus' in list[i]) return list[i].focus();
    }
    return self.clients.openWindow(url);
  }));
});
