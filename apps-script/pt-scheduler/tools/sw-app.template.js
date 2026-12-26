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
  'https://xnk.my.id/figure/figure.min.json', 'https://xnk.my.id/figure/rig.min.json',
  'https://xnk.my.id/figure/anton.woff2', 'https://xnk.my.id/figure/inter.woff2'];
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
    return { title: n.title, body: n.body, url: n.navigate, tag: n.tag, kind: (n.data && n.data.kind) || '', s: n.silent ? 1 : 0, ts: n.timestamp || 0, badge: n.app_badge };
  }
  return d || {};
}
function notifCountBadge() {
  if (!self.navigator || !self.navigator.setAppBadge || !self.registration.getNotifications) return Promise.resolve();
  return self.registration.getNotifications().then(function (list) {
    return list.length ? self.navigator.setAppBadge(list.length) : self.navigator.clearAppBadge();
  }).catch(function () {});
}
// ── Fase AS (docs/kabar): foto coach, gambar, dan tombol. Data di d.x (KabarKlien.gs); gambarnya digambar di HP ini. ──
/*__GAMBAR_KABAR__*/
function kabarLib(name) {   // salinan yang disimpan saat pemasangan; belum ada = ambil dari jaringan
  var u = LIBS.filter(function (x) { return x.slice(-name.length) === name; })[0];
  return caches.match(u).then(function (hit) { return hit || fetch(u); }).then(function (r) { if (!r.ok) throw new Error(name); return r; });
}
var kabarFonts = null;
function kabarFont(name, file, desc) {
  return kabarLib(file).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return new FontFace(name, b, desc).load(); })
    .then(function (f) { self.fonts.add(f); }).catch(function () {});   // tanpa huruf ini: huruf bawaan HP
}
function kabarUrl(blob) {
  return new Promise(function (ok, no) { var f = new FileReader(); f.onload = function () { ok(f.result); }; f.onerror = no; f.readAsDataURL(blob); });
}
function kabarPic(p) {
  if (!p || typeof OffscreenCanvas !== 'function' || typeof kabarGambar !== 'function' || !('image' in Notification.prototype)) return Promise.resolve('');
  if (!kabarFonts) kabarFonts = typeof FontFace === 'function' && self.fonts
    ? Promise.all([kabarFont('KabarAnton', 'anton.woff2', {}), kabarFont('KabarInter', 'inter.woff2', { weight: '100 900' })]) : Promise.resolve();
  var fig = p.t === 'latihan' ? kabarLib('figure.min.json').then(function (r) { return r.json(); }).catch(function () { return null; }) : Promise.resolve(null);
  return Promise.all([fig, kabarFonts]).then(function (a) {
    var c = new OffscreenCanvas(1024, 512);
    kabarGambar(c.getContext('2d'), p, { fig: a[0], en: p.en });
    return c.convertToBlob({ type: 'image/png' });
  }).then(kabarUrl);
}
// Foto coach dibulatkan. Situs fotonya melarang dibaca (CORS) = alamatnya langsung dipakai HP; foto hilang = ikon aplikasi.
function kabarFace(u) {
  if (!/^https:\/\//.test(String(u || '')) || typeof OffscreenCanvas !== 'function') return Promise.resolve('');
  return fetch(u).then(function (r) { if (!r.ok) throw new Error('foto'); return r.blob(); }).then(function (b) { return createImageBitmap(b); }).then(function (im) {
    var c = new OffscreenCanvas(192, 192), g = c.getContext('2d'), k = Math.min(im.width, im.height);
    g.beginPath(); g.arc(96, 96, 96, 0, 7); g.clip();
    g.drawImage(im, (im.width - k) / 2, (im.height - k) / 2, k, k, 0, 0, 192, 192);
    return c.convertToBlob({ type: 'image/png' });
  }).then(kabarUrl).catch(function (e) { return e instanceof TypeError ? u : ''; });
}
/** Gambar dan foto paling lama 5 detik; tidak jadi = notifikasinya tetap muncul tanpa itu. */
function kabarDress(opts, x) {
  if (!x) return Promise.resolve(opts);
  var soon = function (p) { return Promise.race([p.catch(function () { return ''; }), new Promise(function (ok) { setTimeout(function () { ok(''); }, 5000); })]); };
  return Promise.all([soon(kabarPic(x.pic)), soon(kabarFace(x.ikon))]).then(function (a) {
    if (a[0]) opts.image = a[0];
    if (a[1]) opts.icon = a[1];
    if (x.sesi && x.kode) {
      opts.actions = [{ action: 'datang', title: x.en ? "I'll be there" : 'Saya datang' }, { action: 'ubah', title: x.en ? 'Reschedule' : 'Ubah jadwal' }];
      opts.data.sesi = String(x.sesi); opts.data.kode = String(x.kode);
    }
    opts.data.en = !!x.en;
    return opts;
  });
}
/** "Saya datang": langsung ke server dengan kode sesi ini, tanpa membuka aplikasi. */
function kabarDatang(n) {
  var d = n.data, en = d.en, cfg = ASSET_URLS.filter(function (u) { return /\/config\.js$/.test(u); })[0];
  return caches.match(cfg).then(function (hit) { return hit || fetch(cfg); }).then(function (r) { return r.text(); }).then(function (t) {
    var m = /"exec":("[^"]+")/.exec(t);
    if (!m) throw new Error('alamat');
    return fetch(JSON.parse(m[1]), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ fn: 'confirmSessionCode', args: [d.sesi, d.kode] }), credentials: 'omit' });
  }).then(function (r) { return r.json(); }).then(function (j) {
    if (!j || !j.ok) return { bad: j && j.error ? String(j.error).slice(0, 160) : '' };
    return {};
  }, function () { return { bad: en ? 'No connection. Tap to open the app.' : 'Belum terkirim. Ketuk untuk membuka aplikasi.' }; }).then(function (r) {
    return self.registration.showNotification(n.title, { body: r.bad == null ? (en ? 'Great, see you there.' : 'Siap, sampai jumpa.') : (r.bad || (en ? 'This session changed. Tap to see it.' : 'Sesi ini sudah berubah. Ketuk untuk melihatnya.')),
      icon: n.icon || NOTIF_ICON, badge: NOTIF_BADGE, tag: n.tag, silent: true, data: { url: d.url, kind: d.kind, body: '' } });
  });
}
/**
 * Fase AS Wave 2: aplikasi klien yang sedang terbuka menampilkan pesan sebagai spanduknya sendiri (part 54) dan menjawab 'ok'
 * di port; notifikasi sistem lalu dilewati. Tanpa jawaban (panel coach, versi lama, halaman sibuk) notifikasi tampil seperti
 * biasa. Safari mewajibkan notifikasi untuk setiap push, jadi di sana tidak bertanya.
 */
function appAsk(title, opts) {
  var ua = (self.navigator && self.navigator.userAgent) || '';
  if (typeof MessageChannel === 'undefined' || !ua || /iPhone|iPad|Macintosh(?!.*(Chrome|Firefox))/.test(ua)) return Promise.resolve(false);
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    var c = list.filter(function (x) { return x.visibilityState === 'visible' && x.url.indexOf(SCOPE) === 0; })[0];
    if (!c) return false;
    return new Promise(function (done) {
      var ch = new MessageChannel(), t = setTimeout(function () { ch.port1.close(); done(false); }, 1200);
      ch.port1.onmessage = function (ev) { clearTimeout(t); done(ev.data === 'ok'); };
      c.postMessage({ xnk: 'kabar', title: title, body: opts.body, url: opts.data.url, kind: opts.data.kind, senyap: !!opts.silent }, [ch.port2]);
    });
  }).catch(function () { return false; });
}
self.addEventListener('push', function (e) {
  var d = notifRead(e);
  var title = String(d.title || 'XNK').slice(0, 80);
  var kind = String(d.kind || '').slice(0, 30);
  var opts = { body: String(d.body || '').slice(0, 200), icon: NOTIF_ICON, badge: NOTIF_BADGE,
    data: { url: String(d.url || '/'), kind: kind, body: String(d.body || '').slice(0, 200), title: title } };
  if (d.s) opts.silent = true;   // pemberitahuan coach yang tidak perlu ditindak (Notif.gs NOTIF_LOUD)
  if (d.ts) opts.timestamp = Number(d.ts) || Date.now();
  if (d.tag) { opts.tag = String(d.tag).slice(0, 60); opts.renotify = true; }
  var openNow = self.registration.getNotifications ? self.registration.getNotifications().catch(function () { return []; }) : Promise.resolve([]);
  var show = appAsk(title, opts).then(function (ok) { return ok ? null : openNow.then(function (open) {
    var same = NOTIF_GROUP[kind] ? open.filter(function (n) { return n.data && n.data.kind === kind; }) : [];
    if (same.length) {
      // Gabung: tutup yang lama, tampilkan satu ringkasan dengan isi terbaru di atas.
      // Judulnya menyebut klien, jadi satu baris = judul + isi. Ringkasan lama membawa barisnya sendiri.
      var line = kind === 'pengingat' ? opts.body : title + (opts.body ? ' · ' + opts.body : '');
      var bodies = [line].concat.apply([line], same.map(function (n) { return n.data.lines || [n.data.title && kind !== 'pengingat' ? n.data.title + (n.data.body ? ' · ' + n.data.body : '') : n.data.body || n.body]; }));
      same.forEach(function (n) { n.close(); });
      title = bodies.length + ' ' + NOTIF_GROUP[kind];
      opts.body = bodies.slice(0, 4).join('\n');
      opts.tag = 'grup-' + kind; opts.renotify = true;
      opts.data.url = '/?buka=lonceng';   // daftarnya: tiap baris membuka klien atau sesinya
      opts.data.lines = bodies.slice(0, 20);
      opts.data.body = opts.body;
    }
    return kabarDress(opts, d.x).then(function (o) { return self.registration.showNotification(title, o); });
  }); }).then(notifCountBadge);
  e.waitUntil(show);
});
self.addEventListener('notificationclose', function (e) { e.waitUntil(notifCountBadge()); });
// Fase AS Wave 3: timer istirahat di layar kunci (part 55). Tombolnya dijawab di sini, karena halamannya bisa sedang tidur.
function restTap(e) {
  var n = e.notification, d = n.data, add = e.action === 'tambah';
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    var c = list.filter(function (x) { return x.url.indexOf(SCOPE) === 0; });
    if (e.action) c.forEach(function (x) { x.postMessage({ xnk: 'istirahat', op: e.action }); });
    if (!add) { n.close(); return e.action ? null : c[0] ? c[0].focus() : self.clients.openWindow(SCOPE); }
    var end = Number(d.akhir) + 15000;
    return self.registration.showNotification(String(d.judul).replace('{}', restClock(end)), { body: n.body, icon: NOTIF_ICON, badge: NOTIF_BADGE, tag: n.tag, silent: true,
      timestamp: end, actions: d.tombol, data: Object.assign({}, d, { akhir: end }) });
  });
}
function restClock(t) { var x = new Date(t); return ('0' + x.getHours()).slice(-2) + '.' + ('0' + x.getMinutes()).slice(-2); }
self.addEventListener('notificationclick', function (e) {
  if (e.notification.data && e.notification.data.akhir) { e.waitUntil(restTap(e)); return; }
  e.notification.close();
  if (e.action === 'datang' && e.notification.data && e.notification.data.kode) { e.waitUntil(kabarDatang(e.notification).then(notifCountBadge)); return; }
  var url = SCOPE;
  try {
    // '/' = halaman cakupan ini (di hub xnk.web.id: /<slug>/ atau /<slug>/klien/, bukan halaman depan hub).
    // '/?buka=…' = layar tertentu di cakupan ini (Notif.gs _notifUrl_).
    var raw = (e.notification.data && e.notification.data.url) || '/';
    if (e.action === 'ubah') raw = '/?buka=ubah&id=' + encodeURIComponent(e.notification.data.sesi || '');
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
