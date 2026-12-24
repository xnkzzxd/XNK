/*
 * XNK — service worker halaman statis (Phase AAA). Dibuat oleh tools/build-static.js dari templat ini; jangan ubah hasilnya.
 * Menyimpan halaman, berkas berhash (tema, skrip, layar "Catat offline"), config.js, dan pustaka statis (gerakan, makanan,
 * peta otot, animasi gerakan) supaya halaman bisa dibuka tanpa sinyal. Aplikasi Apps Script (doPost) tidak disentuh.
 * Cakupan = folder tempat berkas ini berada; sw.js di akar (pembungkus lama) tetap terpisah dan tidak berubah.
 * Penyimpanan cache itu satu per origin dan dipakai bersama service worker lain (app/sw.js: 'xnk-app-v…', pembungkus lama:
 * 'xnk-off-…', salinan lain berkas ini di cakupan lain), jadi tiap worker hanya menghapus awalannya sendiri.
 */
var HASH = '__HASH__';
// Awalan cache mengikuti cakupan worker (akar dan /next/ menjalankan berkas ini bersamaan di origin yang sama dan tidak boleh
// saling menghapus cache): 'xnk-page-root-…', 'xnk-page-next-…'.
var PREFIX = 'xnk-page-' + (new URL(self.registration.scope).pathname.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'root') + '-';
var CACHE = PREFIX + HASH;
var ASSETS = __ASSETS__;   // alamat relatif terhadap berkas ini
var PAGES = [];   // Fase AM: folder halaman lain yang juga dilayani worker ini (salinan bahasa 'en/'), diisi build-app.js
var LIBS = ['https://xnk.my.id/exercises/exercises.min.json', 'https://xnk.my.id/foods/foods.min.json',
  'https://xnk.my.id/figure/figure.min.json', 'https://xnk.my.id/figure/rig.min.json'];
var GIF_BASE = 'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/videos/', GIF_CACHE = 'xnk-gif-v1', GIF_MAX = 300;
// Fase AI Rilis 2a: poster gerakan milik kita (.jpg) ikut cache GIF; video (.mp4) tidak disimpan (permintaan Range / Safari),
// tanpa sinyal aplikasi menampilkan posternya. Langkah cara gerak dimuat saat dibutuhkan lalu disimpan (bukan saat pasang).
var MEDIA_BASE = 'https://xnk.my.id/exercises/media/', HOWTO = 'https://xnk.my.id/exercises/howto.min.json', LANGKAH = 'https://xnk.my.id/exercises/langkah.min.json';
var SCOPE = self.registration.scope;                       // mis. https://xnk.my.id/next/
function abs(u) { return new URL(u, SCOPE).href; }
var ASSET_URLS = ASSETS.map(abs);
var PAGE_URLS = [SCOPE].concat(PAGES.map(abs));

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // Satu berkas gagal tidak menggagalkan pemasangan.
    return Promise.all(PAGE_URLS.concat(ASSET_URLS, LIBS).map(function (u) { return c.add(u).catch(function () {}); }));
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
  var home = /\/index\.html$/.test(page) ? page.slice(0, -10) : page;
  if (req.mode === 'navigate' && url.origin === self.location.origin && PAGE_URLS.indexOf(home) !== -1) {
    e.respondWith(fetch(req).then(function (res) {
      if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(home, copy); }); }
      return res;
    }).catch(function () { return caches.match(home); }));
    return;
  }
  if (ASSET_URLS.indexOf(page) !== -1) {
    // Berkas berhash tak pernah berubah isinya: salinan dulu. config.js (alamat server) diperbarui di belakang.
    if (/\/config\.js$/.test(page)) { e.respondWith(swr(req)); return; }
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || fetch(req); }));
    return;
  }
  if (LIBS.indexOf(page) !== -1 || page === HOWTO || page === LANGKAH) { e.respondWith(swr(req)); return; }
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

// ── Web Push (Fase X, docs/push; Fase AL docs/notif) ───────────────────────────
// Isi push dibuat server (Push.gs / Notif.gs): judul dan isi pendek, hanya nama depan. Tidak ada data lain di dalamnya.
// iPhone (Safari 18.4+) bisa menerima bentuk "Declarative Web Push" ({web_push: 8030, notification: {...}}); bentuk itu
// dibaca juga di sini, jadi satu worker melayani keduanya.
var NOTIF_ICON = '/icon-192.png', NOTIF_BADGE = '/badge-96.png';   // badge: lambang putih polos untuk bilah status Android
// Beberapa pemberitahuan sejenis yang masih terbuka digabung jadi satu ringkasan ("3 booking baru").
var NOTIF_GROUP = { booking: 'booking baru', batal: 'sesi dihapus', klien: 'klien baru', ulasan: 'ulasan baru', kesehatan: 'form kesehatan', cuti: 'permintaan cuti', pengingat: 'daftar pengingat' };
function notifRead(e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  if (d && d.web_push === 8030 && d.notification) {
    var n = d.notification;
    return { title: n.title, body: n.body, url: n.navigate, tag: n.tag, kind: (n.data && n.data.kind) || '', ts: n.timestamp || 0, badge: n.app_badge };
  }
  return d || {};
}
function notifCountBadge() {
  if (!self.navigator || !self.navigator.setAppBadge || !self.registration.getNotifications) return Promise.resolve();
  return self.registration.getNotifications().then(function (list) {
    return list.length ? self.navigator.setAppBadge(list.length) : self.navigator.clearAppBadge();
  }).catch(function () {});
}
self.addEventListener('push', function (e) {
  var d = notifRead(e);
  var title = String(d.title || 'XNK').slice(0, 80);
  var kind = String(d.kind || '').slice(0, 30);
  var opts = { body: String(d.body || '').slice(0, 200), icon: NOTIF_ICON, badge: NOTIF_BADGE,
    data: { url: String(d.url || '/'), kind: kind, body: String(d.body || '').slice(0, 200) } };
  if (d.ts) opts.timestamp = Number(d.ts) || Date.now();
  if (d.tag) { opts.tag = String(d.tag).slice(0, 60); opts.renotify = true; }
  var openNow = self.registration.getNotifications ? self.registration.getNotifications().catch(function () { return []; }) : Promise.resolve([]);
  var show = openNow.then(function (open) {
    var same = NOTIF_GROUP[kind] ? open.filter(function (n) { return n.data && n.data.kind === kind; }) : [];
    if (same.length) {
      // Gabung: tutup yang lama, tampilkan satu ringkasan dengan isi terbaru di atas.
      var bodies = [opts.body].concat(same.map(function (n) { return n.data.body || n.body; }));
      same.forEach(function (n) { n.close(); });
      title = bodies.length + ' ' + NOTIF_GROUP[kind];
      opts.body = bodies.slice(0, 4).join('\n');
      opts.tag = 'grup-' + kind; opts.renotify = true;
      opts.data.url = '/';
      opts.data.body = opts.body;
    }
    return self.registration.showNotification(title, opts);
  }).then(notifCountBadge);
  e.waitUntil(show);
});
self.addEventListener('notificationclose', function (e) { e.waitUntil(notifCountBadge()); });
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = SCOPE;
  try {
    // '/' = halaman cakupan ini (di hub xnk.web.id: /<slug>/ atau /<slug>/klien/, bukan halaman depan hub).
    // '/?buka=…' = layar tertentu di cakupan ini (Notif.gs _notifUrl_).
    var raw = (e.notification.data && e.notification.data.url) || '/';
    var u = new URL(raw.charAt(0) === '/' ? SCOPE + raw.slice(1) : raw, SCOPE);
    if (u.origin === self.location.origin) url = u.href;   // hanya alamat di situs ini
  } catch (x) {}
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      // Jendela portal (<cakupan>/klien/) bukan milik worker panel di atasnya.
      if (list[i].url.indexOf(SCOPE) === 0 && list[i].url.indexOf(SCOPE + 'klien/') !== 0 && 'focus' in list[i]) {
        try { list[i].postMessage({ xnk: 'buka', url: url }); } catch (x) {}
        return list[i].focus();
      }
    }
    return self.clients.openWindow(url);
  }).then(notifCountBadge));
});
