// "Aplikasi Android" update card for the pages outside the coach panel and portal (XNK HQ, XNK Konten; T-3550). The
// panel and portal have their own copy of this card (pt-scheduler part 42). Inside the Android app window.XNKApp
// (android XnkUpdate) checks the app-latest release and installs a newer APK; anywhere else this draws nothing.
//   xnkAppCard.html({ wrap: fn(title, sub, buttonHtml), primary: 'btn primary', plain: 'btn ghost' }) → markup
// The card redraws itself in place and handles its own buttons, so a page only puts the markup where it wants it.
(function () {
  'use strict';
  var st = { info: null, latest: 0, checked: 0, pct: -1, err: '', perm: false, install: false, opts: null };
  function bridge() { try { return window.XNKApp && window.XNKApp.info && window.XNKApp.info() ? window.XNKApp : null; } catch (e) { return null; } }
  function info() {
    if (st.info) return st.info;
    var b = bridge(); if (!b) return null;
    try { st.info = JSON.parse(b.info()); } catch (e) { st.info = null; }
    return st.info;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function inner() {
    var i = info(), o = st.opts;
    var newer = st.latest > (Number(i.code) || 0), v = 'Versi ' + (i.name || i.code), sub, act = '', label = '', cls = o.plain;
    if (st.pct >= 0) sub = 'Mengunduh… ' + st.pct + '%';
    else if (st.perm) sub = 'Izinkan "Pasang aplikasi tak dikenal", lalu kembali dan ketuk Perbarui.';
    else if (st.install) sub = 'Ketuk Perbarui / Pasang di layar Android.';
    else if (st.err) sub = st.err;
    else if (!st.latest) sub = v + ' · memeriksa…';
    else sub = v + (newer ? ' · versi baru tersedia' : ' · sudah terbaru');
    if (st.pct >= 0) label = st.pct + '%';
    else if (newer || st.perm || st.install || (st.err && st.latest)) { act = 'go'; label = 'Perbarui'; if (newer) cls = o.primary; }
    else { act = 'check'; label = 'Cek'; }
    var btn = '<button type="button" class="' + cls + '"' + (act ? ' data-xac="' + act + '"' : ' disabled') + ' style="min-height:44px">' + label + '</button>';
    return o.wrap('Aplikasi Android', esc(sub), btn);
  }
  function redraw() {
    var els = document.querySelectorAll('[data-xac-card]');
    for (var i = 0; i < els.length; i++) els[i].innerHTML = inner();
  }
  function check(force) {
    var b = bridge(); if (!b) return;
    if (!force && st.checked && Date.now() - st.checked < 10 * 60000) return;
    st.checked = Date.now();
    try { b.check(); } catch (e) { /* older app */ }
  }
  window.xnkAppCb = function (o) {
    o = o || {};
    if (o.latest != null) { st.latest = Number(o.latest) || 0; st.checked = Date.now(); st.err = ''; }
    if (o.pct != null) { st.pct = o.pct; st.err = ''; }
    if (o.perm) { st.perm = true; st.pct = -1; }
    if (o.install) { st.install = true; st.pct = -1; }
    if (o.error) { st.err = st.pct >= 0 ? 'Unduhan terputus. Coba lagi.' : 'Belum bisa cek versi. Coba lagi nanti.'; st.pct = -1; }
    redraw();
  };
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest && ev.target.closest('[data-xac]');
    var b = bridge();
    if (!el || !b) return;
    st.err = '';
    if (el.getAttribute('data-xac') === 'check') { st.latest = 0; check(true); redraw(); return; }
    if (st.pct >= 0) return;
    st.install = false;
    if (!st.perm) st.pct = 0;
    st.perm = false;
    try { b.update(); } catch (e) { st.pct = -1; st.err = 'Unduhan gagal. Coba lagi.'; }
    redraw();
  });
  window.xnkAppCard = {
    html: function (opts) {
      var i = info();
      if (!i || !i.apk) return '';
      st.opts = opts;
      setTimeout(function () { check(false); }, 0);
      return '<div data-xac-card>' + inner() + '</div>';
    },
  };
})();

/*
 * "Versi baru siap" (T-3550). A page that stays open (desktop app in the tray, Home Screen app, Android app in the
 * background) keeps its old code until it is reloaded. When the person comes back to it, download this page again and
 * compare (at most every 10 minutes, about 20 KB; the live sites send no ETag, so the content is compared) and offer to
 * reload. Panel and portal: build-static.js ships it with host-local.js; XNK HQ: build-hq.js; XNK Konten: build-konten.js.
 */
(function () {
  'use strict';
  if (!window.fetch || !/^https?:$/.test(location.protocol)) return;
  var first = null, last = Date.now(), quietUntil = 0, box = null, wait = 0;

  function stamp() {
    return fetch(location.pathname, { cache: 'no-store' }).then(function (r) {
      return r.ok ? r.text() : '';
    }).then(function (t) {
      if (!t) return null;
      var h = 5381;
      for (var i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0;
      return t.length + ':' + h;
    }).catch(function () { return null; });
  }
  function button(label, solid, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'min-height:44px;padding:0 14px;border:0;border-radius:8px;cursor:pointer;font:inherit;' +
      (solid ? 'background:var(--bg,#fff);color:var(--fg,#111)' : 'background:transparent;color:inherit');
    b.addEventListener('click', onClick);
    return b;
  }
  function close() { if (box) box.remove(); box = null; }
  // A sheet, the workout logger or the booking screen is open: don't cover it, ask again when it is closed.
  function busy() {
    return Array.prototype.some.call(document.querySelectorAll('[aria-modal="true"]'), function (el) {
      return el.checkVisibility ? el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true }) : el.getClientRects().length > 0;
    });
  }
  function show() {
    if (box) return;
    if (busy()) { clearTimeout(wait); wait = setTimeout(show, 3000); return; }
    box = document.createElement('div');
    box.id = 'xnk-newver';
    box.setAttribute('role', 'status');
    var bar = document.querySelector('.tabbar'), r = bar && bar.getBoundingClientRect();
    box.style.cssText = 'position:fixed;left:12px;right:12px;max-width:420px;margin:0 auto;z-index:100000;display:flex;align-items:center;gap:4px;' +
      'padding:8px 8px 8px 14px;border-radius:12px;background:var(--fg,#111);color:var(--bg,#fff);box-shadow:0 8px 28px rgba(0,0,0,.3);font-size:.875rem;font-weight:600';
    box.style.bottom = r && r.height ? (window.innerHeight - r.top + 8) + 'px' : 'calc(12px + var(--sa-b, 0px))';
    var text = document.createElement('span');
    text.style.flex = '1';
    text.textContent = 'Versi baru siap.';
    box.appendChild(text);
    box.appendChild(button('Nanti', false, function () { quietUntil = Date.now() + 6 * 3600000; close(); }));
    box.appendChild(button('Perbarui', true, function () { location.reload(); }));
    document.body.appendChild(box);
  }
  function look() {
    if (document.hidden || box || Date.now() < quietUntil || Date.now() - last < 10 * 60000) return;
    last = Date.now();
    stamp().then(function (v) {
      if (!v) return;
      if (!first) first = v;
      else if (v !== first) show();
    });
  }
  stamp().then(function (v) { first = v; });
  document.addEventListener('visibilitychange', look);
  window.addEventListener('focus', look);
  setInterval(look, 30 * 60000);
})();

/* New XNK HQ page (docs/platform/HQ2.md, wave 2). Talks only to the engine route …/xnk-engine/hq with {fn, args} →
   {ok, data}: pusatLogin for the PIN (same token as the old HQ), hq* for everything else (adapters/hq2.js),
   pusatPayInfoSave for the bank details. No library, no build step beyond the two placeholders below.
   Rules: every dynamic text through esc(); saves change the screen first and the server answer replaces it; a refused
   save puts the old screen back and opens the sheet again with what was typed. */
(function () {
  'use strict';
  var ENGINE = (document.querySelector('meta[name="hq-engine"]') || {}).content || '';
  var PLANS = {"order":["free","starter","pro30","pro","studio"],"tiers":{"free":{"name":"Free","bulanan":0,"tahunan":0,"lifetime":0},"starter":{"name":"Starter","bulanan":99000,"tahunan":990000,"lifetime":3564000},"pro30":{"name":"Pro 30","bulanan":249000,"tahunan":2490000,"lifetime":8964000},"pro":{"name":"Pro Unlimited","bulanan":399000,"tahunan":3990000,"lifetime":14364000},"studio":{"name":"Studio","bulanan":699000,"tahunan":6990000,"lifetime":25164000}},"limits":{"free":{"clients":3,"coaches":1,"features":["financeBasic"]},"starter":{"clients":10,"coaches":1,"features":["financeBasic"]},"pro30":{"clients":30,"coaches":1,"features":["finance","nutrition","care","photos","report","share","content","programAuto","telegramFull","templates","financeBasic","calendarSync"]},"pro":{"clients":0,"coaches":1,"features":["finance","nutrition","care","photos","report","share","content","programAuto","telegramFull","templates","financeBasic","calendarSync"]},"studio":{"clients":0,"coaches":5,"features":["finance","nutrition","care","photos","report","share","content","programAuto","telegramFull","templates","classes","coachShare","multiCoach","financeBasic","calendarSync"]}},"features":["finance","nutrition","care","photos","report","share","content","programAuto","telegramFull","templates","classes","coachShare","multiCoach","financeBasic","calendarSync"],"labels":{"finance":"Keuangan lengkap","financeBasic":"Keuangan dasar","nutrition":"Gizi","care":"Asesmen & catatan sesi","photos":"Foto progres","report":"Laporan PDF","share":"Kartu bagikan","content":"Info & tips","programAuto":"Program otomatis","telegramFull":"Semua pengingat WA","templates":"Template program","classes":"Kelas grup","coachShare":"Bagi hasil coach","multiCoach":"Banyak coach","calendarSync":"Google Calendar"}};   // {tiers, order, features, labels, limits}: from Pusat.gs at build time
  var APPS = [{"name":"XNK HQ","files":[["Android","https://github.com/xnkzzxd/XNK/releases/download/app-latest/XNK-HQ-Android.apk"],["Windows","https://github.com/xnkzzxd/XNK/releases/download/app-latest/XNK-HQ-Windows.msi"],["Mac","https://github.com/xnkzzxd/XNK/releases/download/app-latest/XNK-HQ-macOS.dmg"]]},{"name":"XNK Konten","files":[["Android","https://github.com/xnkzzxd/XNK/releases/download/app-latest/XNK-Konten-Android.apk"],["Windows","https://github.com/xnkzzxd/XNK/releases/download/app-latest/XNK-Konten-Windows.msi"],["Mac","https://github.com/xnkzzxd/XNK/releases/download/app-latest/XNK-Konten-macOS.dmg"]]}];     // T-3551: the owner's apps (android/apps.json), at build time
  var KEY = 'xnkhq:token';
  var BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  var TAG = { aktif: 'Aktif', trial: 'Trial', free: 'Free', gratis: 'Gratis', telat: 'Telat', penuh: 'Penuh', nonaktif: 'Nonaktif', keluar: 'Keluar', komplimen: 'Komplimen' };
  var CYCLE = { bulanan: 'Bulanan', tahunan: 'Tahunan', lifetime: 'Lifetime', putus: 'Sekali bayar' };
  var METHOD = { transfer: 'Transfer', qris: 'QRIS', tunai: 'Tunai' };
  var KIND = { langganan: 'Langganan', setup: 'Biaya setup', lifetime: 'Lifetime', putus: 'Sekali bayar' };

  var S = { tab: 'home', coach: '', page: '', seg: 'wait', q: '', filter: 'all', sort: 'new', home: null, coaches: null, chat: [], bits: [], sel: '', open: {}, detail: {}, money: null, sys: null, health: null, err: {} };

  // ── Small helpers ──────────────────────────────────────────────────────────────────────────────────────────────
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // Phase AM (T-3406): a foreign coach pays in whole US cents (cur 'USD'); totals stay apart, nothing is converted.
  function usd(n) { n = Math.round(Number(n) || 0); return '$' + (n % 100 ? (n / 100).toFixed(2) : String(n / 100).replace(/\B(?=(\d{3})+(?!\d))/g, ',')); }
  function rp(n, cur) { return cur === 'USD' ? usd(n) : 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }
  function rpShort(n, cur) {
    if (cur === 'USD') return usd(n);
    n = Math.round(Number(n) || 0);
    if (Math.abs(n) >= 1e6) return 'Rp ' + (Math.round(n / 1e5) / 10).toLocaleString('id-ID') + ' jt';
    if (Math.abs(n) >= 1e3) return 'Rp ' + Math.round(n / 1e3).toLocaleString('id-ID') + 'rb';
    return 'Rp ' + n;
  }
  function todayWib() { return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); }
  function dShort(ymd) { var p = String(ymd || '').split('-'); return p.length === 3 ? Number(p[2]) + ' ' + BLN[Number(p[1]) - 1] : String(ymd || ''); }
  function dLong(ymd) { var p = String(ymd || '').split('-'); return p.length === 3 ? Number(p[2]) + ' ' + BLN[Number(p[1]) - 1] + ' ' + p[0] : String(ymd || ''); }
  function monthOf(iso) { var d = new Date(iso); return isNaN(d) ? '-' : BLN[d.getMonth()] + ' ' + d.getFullYear(); }
  function rel(iso) {
    if (!iso) return '-';
    var t = new Date(iso).getTime(); if (isNaN(t)) return '-';
    var m = Math.round((Date.now() - t) / 60000);
    if (m < 60) return m < 2 ? 'Baru saja' : m + ' mnt lalu';
    var h = Math.round(m / 60); if (h < 24) return h + ' jam lalu';
    var d = Math.round(h / 24); return d === 1 ? 'Kemarin' : d < 30 ? d + ' hari lalu' : dLong(new Date(t + 7 * 3600e3).toISOString().slice(0, 10));
  }
  function ini(name) { var w = String(name || '?').trim().split(/\s+/); return ((w[0] || '?')[0] + (w[1] ? w[1][0] : (w[0] || '').slice(1, 2))).toUpperCase(); }
  function bytes(n) { n = Number(n) || 0; return n >= 1073741824 ? (Math.round(n / 107374182.4) / 10).toLocaleString('id-ID') + ' GB' : Math.round(n / 1048576).toLocaleString('id-ID') + ' MB'; }
  function count(n) { n = Number(n) || 0; return n >= 1e6 ? (Math.round(n / 1e5) / 10).toLocaleString('id-ID') + ' jt' : n >= 1e3 ? Math.round(n / 1e3).toLocaleString('id-ID') + 'rb' : String(n); }
  function tierName(t) { return t === 'custom' || t === 'lain' ? 'Custom' : t === 'gratis' ? 'Komplimen' : (PLANS.tiers[t] || {}).name || t; }
  function nameOf(slug) { var r = (S.coaches || []).filter(function (c) { return c.slug === slug; })[0]; return r ? r.name : slug; }
  function rowOf(slug) { return (S.coaches || []).filter(function (c) { return c.slug === slug; })[0] || null; }
  function clientsTxt(c) { var u = c.clients && c.clients.used, m = c.clients && c.clients.max; return (u == null ? '–' : u) + (m ? '/' + m : ''); }
  function tagHtml(tag) { var bad = tag === 'telat' || tag === 'penuh' || tag === 'nonaktif' || tag === 'keluar', mut = tag === 'trial' || tag === 'free'; return '<span class="tag' + (bad ? ' bad' : mut ? ' mut' : '') + '">' + esc(TAG[tag] || tag) + '</span>'; }
  function discTxt(d) { return d ? (d.kind === 'pct' ? d.value + '%' : rp(d.value)) + (d.bills == null ? ' · semua tagihan' : ' · ' + (d.left == null ? d.bills : d.left) + ' tagihan lagi') : ''; }
  function dueTxt(c) {
    if (c.out) return 'Sudah keluar';
    if (c.free) return 'Gratis ' + c.free.name + (c.free.until ? ' sampai ' + dLong(c.free.until) : ' selamanya');
    if (c.trial) return 'Trial habis ' + dLong(c.trial);
    if (c.tier === 'free' || c.tier === 'gratis') return 'Tanpa tagihan';
    if (c.cycle === 'lifetime' || c.cycle === 'putus') return 'Lifetime, lunas';
    if (!c.due) return 'Belum ada jatuh tempo';
    if (c.days != null && c.days < 0) return 'Telat ' + (-c.days) + ' hari · ' + dLong(c.due);
    return (c.state === 'lunas' || c.days > 7 ? 'Lunas sampai ' : 'Jatuh tempo ') + dLong(c.due);
  }
  function billTxt(c) {
    if (c.out) return 'Keluar';
    if (c.free) return 'Gratis' + (c.free.until ? ' s/d ' + dShort(c.free.until) : '');
    if (c.trial) return 'Trial s/d ' + dShort(c.trial);
    if (c.tier === 'free' || c.tier === 'gratis' || !c.due) return '–';
    return dShort(c.due) + ' · ' + rpShort(c.bill);
  }
  function ageTxt(ms) {
    var m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    return m < 60 ? m + ' mnt' : m < 2880 ? Math.floor(m / 60) + ' jam' : Math.floor(m / 1440) + ' hari';
  }
  function agoTxt(ms) { return ms ? rel(new Date(ms).toISOString()) : 'Belum pernah'; }
  function dayOf(ms) { return dShort(new Date(ms + 7 * 3600e3).toISOString().slice(0, 10)); }
  function daysTag(days) {
    if (days == null) return '';
    if (days < 0) return '<span class="tag bad">Telat ' + (-days) + ' hr</span>';
    if (days === 0) return '<span class="tag bad">Hari ini</span>';
    return '<span class="tag' + (days <= 3 ? ' bad' : ' mut') + '">' + days + ' hari</span>';
  }

  // Lucide-style line icons, drawn inline (no library on this page).
  var IC = {
    download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
    home: 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
    users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
    wallet: 'M3 7h15a3 3 0 0 1 3 3v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-4v4M16 14h.01',
    server: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',
    plus: 'M12 5v14M5 12h14', bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
    back: 'M15 18l-6-6 6-6', chev: 'M9 18l6-6-6-6', x: 'M18 6L6 18M6 6l12 12', search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
    receipt: 'M4 2v20l3-2 3 2 3-2 3 2 3-2 3 2V2l-3 2-3-2-3 2-3-2-3 2zM8 9h8M8 13h6',
    calendar: 'M3 5h18v16H3zM16 3v4M8 3v4M3 10h18', calPlus: 'M3 5h18v16H3zM16 3v4M8 3v4M3 10h18M12 13v5M9.5 15.5h5',
    alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
    gift: 'M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z',
    percent: 'M19 5L5 19M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
    eyeOff: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M6.6 6.6A13 13 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 5.1A10 10 0 0 1 12 5c7 0 10 7 10 7a13 13 0 0 1-1.7 2.7',
    power: 'M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0', key: 'M15.5 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM12 11v11M12 18h4M12 15h3',
    edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z', userX: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M17 8l5 5M22 8l-5 5',
    ticket: 'M2 9a3 3 0 0 0 0 6v3a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3a3 3 0 0 0 0-6V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2zM13 5v2M13 17v2M13 11v2',
    megaphone: 'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
    bank: 'M3 21h18M5 21V10M9 21V10M15 21V10M19 21V10M2 10l10-6 10 6z', mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
    phones: 'M2 5h14v4M2 5v11h9M1 19h10M14 11h8v11h-8zM17 19h2',
    logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9', userPlus: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M16 11h6',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7', history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
    more: 'M5 12h.01M12 12h.01M19 12h.01', down: 'M6 9l6 6 6-6',
    chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', check: 'M20 6L9 17l-5-5',
    note: 'M4 4h16v11l-5 5H4zM20 15h-5v5M8 9h8M8 13h4', moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
    pulse: 'M22 12h-4l-3 9L9 3l-3 9H2',
  };
  function icon(n, size, sw) { return '<svg width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (sw || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + IC[n] + '"/></svg>'; }
  var RING = '<svg class="ring" width="220" height="220" viewBox="0 0 220 220" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="110" cy="110" r="40"/><circle cx="110" cy="110" r="64"/><circle cx="110" cy="110" r="88"/><circle cx="110" cy="110" r="108"/></svg>';
  function chev() { return '<span class="chev">' + icon('chev') + '</span>'; }
  function tile(n, red) { return '<span class="tile' + (red ? ' red' : '') + '">' + icon(n) + '</span>'; }
  function sw(on, act, label, extra) { return '<button type="button" class="sw" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + esc(label) + '" data-act="' + act + '"' + (extra || '') + '></button>'; }
  function fld(label, inner) { return '<label class="fld"><span>' + label + '</span>' + inner + '</label>'; }
  function opts(list, cur) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }

  // ── Server ─────────────────────────────────────────────────────────────────────────────────────────────────────
  // The login stays on this device: 90 days from the last visit, renewed by the server (Zan, 2026-12-25).
  function tok() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function setTok(v) { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* private mode */ } }
  function rpc0(fn, args) {
    var used = args && args[0];
    return fetch(ENGINE, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ fn: fn, args: args || [] }), credentials: 'omit' })
      .then(function (r) { return r.json(); }, function () { throw new Error('Tidak tersambung. Coba lagi sebentar.'); })
      .then(function (j) {
        var same = used && used === tok();   // a late answer must not undo a logout or a newer login
        if (j && j.ok) { if (j.token && same) setTok(j.token); return j.data; }
        if (j && j.auth && (same || !tok())) { setTok(''); show(); }
        throw new Error((j && j.error) || 'Terjadi kesalahan.');
      });
  }
  function call(fn) { return rpc0(fn, [tok()].concat([].slice.call(arguments, 1))); }

  // ── Loading ────────────────────────────────────────────────────────────────────────────────────────────────────
  var inflight = {};
  function load(what, quiet) {
    if (inflight[what]) return inflight[what];
    var p;
    if (what === 'home') p = call('hqHome').then(function (d) { S.home = d; });
    else if (what === 'coaches') p = call('hqCoaches').then(function (d) { S.coaches = d.coaches || []; S.chat = d.chat || []; S.bits = d.bits || []; });
    else if (what === 'money') p = call('hqMoney').then(function (d) { S.money = d; });
    else if (what === 'sys') p = call('hqSystem').then(function (d) { S.sys = d; });
    else if (what === 'health') p = call('hqHealth').then(function (d) { S.health = d; });
    else if (what.indexOf('coach:') === 0) { var slug = what.slice(6); p = call('hqCoach', slug).then(function (d) { S.detail[slug] = d; }); }
    p = p.then(function () { delete S.err[what]; }, function (e) { S.err[what] = e.message; if (!quiet) toast(e.message, 'bad'); })
      .then(function () { delete inflight[what]; render(); });
    inflight[what] = p;
    return p;
  }
  /** After a save: everything the change may touch is read again in the background (the screen already shows it). */
  function refreshAll() { ['home', 'coaches', 'money'].forEach(function (k) { load(k, true); }); if (S.sys) load('sys', true); if (S.health) load('health', true); }

  // ── Frame ──────────────────────────────────────────────────────────────────────────────────────────────────────
  var TABS = [['home', 'Beranda', 'home'], ['coach', 'Coach', 'users'], ['money', 'Uang', 'wallet'], ['sys', 'Sistem', 'server']];
  function todoN() { return S.home && S.home.todo ? S.home.todo.length : 0; }
  function autoIn() { return (S.money && S.money.auto && S.money.auto.in) || []; }
  function waitN() { return S.money ? (S.money.proofs || []).length + autoIn().length : S.home ? S.home.money.waitingN : 0; }
  function frame() {
    var badge = function (k) { var n = k === 'home' ? todoN() : k === 'money' ? waitN() : 0; return n ? '<span class="badge">' + n + '</span>' : ''; };
    var tabBtn = function (t) { return '<button type="button" data-act="tab" data-tab="' + t[0] + '"' + (S.tab === t[0] ? ' aria-current="page"' : '') + '>' + icon(t[2], 22) + '<span>' + t[1] + '</span>' + badge(t[0]) + '</button>'; };
    $('tabbar').innerHTML = tabBtn(TABS[0]) + tabBtn(TABS[1]) + '<button type="button" class="fab" data-act="plus" aria-label="Tambah">' + icon('plus', 24, 2.4) + '</button>' + tabBtn(TABS[2]) + tabBtn(TABS[3]);
    $('side-nav').innerHTML = TABS.map(function (t) { return '<button type="button" data-act="tab" data-tab="' + t[0] + '"' + (S.tab === t[0] ? ' aria-current="page"' : '') + '>' + icon(t[2], 20) + t[1] + badge(t[0]) + '</button>'; }).join('');
    var d = new Date(Date.now() + 7 * 3600e3), cur = S.coach && (S.detail[S.coach] || rowOf(S.coach));
    var k = '', t = '';
    if (S.tab === 'home') { k = HARI[d.getUTCDay()] + ', ' + d.getUTCDate() + ' ' + BLN[d.getUTCMonth()]; t = 'XNK HQ'; }
    else if (S.tab === 'coach' && S.coach) { k = 'Coach'; t = cur ? cur.name : S.coach; }
    else if (S.tab === 'coach') { k = S.coaches ? S.coaches.filter(function (c) { return !c.out; }).length + ' coach' : 'Coach'; t = 'Coach'; }
    else if (S.tab === 'money') { k = BULAN[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); t = 'Uang'; }
    else if (S.page === 'health') { k = 'Sistem'; t = 'Kesehatan'; }
    else { k = 'Supabase · email'; t = 'Sistem'; }
    $('kicker').textContent = k; $('title').textContent = t;
    document.title = (t === 'XNK HQ' ? '' : t + ' · ') + 'XNK HQ';
    $('back').hidden = !((S.tab === 'coach' && S.coach) || (S.tab === 'sys' && S.page));
    $('back').innerHTML = icon('back', 24, 2.2);
    $('bell').innerHTML = icon('bell', 20) + (todoN() ? '<span class="dot"></span>' : '');
    $('plus-pc').innerHTML = icon('plus', 18, 2.4) + 'Tambah';
    document.querySelector('[data-act="logout"]').innerHTML = icon('logout', 18);
    document.querySelectorAll('.sheet-head .icon-btn').forEach(function (b) { b.innerHTML = icon('x', 20); });
  }

  function skel(n, hero) { var h = hero ? '<div class="skel hero-s"></div>' : ''; for (var i = 0; i < (n || 3); i++) h += '<div class="skel"></div>'; return h; }
  function errBox(what) { return '<div class="card"><div class="empty">' + esc(S.err[what]) + '</div><button type="button" class="row" data-act="retry" data-what="' + esc(what) + '"><span class="grow t">Coba lagi</span></button></div>'; }

  // ── Beranda ────────────────────────────────────────────────────────────────────────────────────────────────────
  function moneyHero(h) {
    var m = h.money, mi = Number(String(m.month).slice(5, 7)) - 1;
    return '<div class="hero slim">' + RING + '<div class="slim-r"><div><div class="lbl">Masuk ' + esc(BULAN[mi] || '') + '</div><div class="soft" style="margin-top:4px">' + (m.waitingN ? '+' + esc(m.waiting ? rpShort(m.waiting) : usd(m.usd && m.usd.waiting)) + ' menunggu konfirmasi' : 'Bulan lalu ' + esc(rpShort(m.lastMonth))) + '</div>' + usdLine(m) + '</div><span class="big num">' + esc(rpShort(m.in)) + '</span></div></div>';
  }
  function usdLine(m) {
    var u = m.usd;
    if (!u || !(u.in || u.lastMonth || u.next30 || u.waiting)) return '';
    return '<div class="soft num" style="margin-top:4px">Dolar: ' + esc(usd(u.in)) + ' masuk' + (u.lastMonth ? ' · bulan lalu ' + esc(usd(u.lastMonth)) : '') + (u.next30 ? ' · 30 hari ' + esc(usd(u.next30)) : '') + '</div>';
  }
  // T-4201 (docs/hq/README.md): one line per coach with the reason, Chat and the one button that fits. [label, data-act, chat template]
  var NEXT = { sehat: ['Lihat', 'health'], uang: ['Pilih coach', 'money-wait'], bukti: ['Periksa', 'proof'], telat: ['Catat bayar', 'pay-new', 'telat'], siap: ['Beri diskon', 'disc', 'siap'], penuh: ['Ubah paket', 'plan', 'penuh'],
    trial: ['Tambah hari', 'trial', 'trial'], gratis: ['Tambah hari', 'free', 'trial'], ikuti: ['Selesai', 'follow-done', ''], kosong: ['Lihat', 'coach', 'halo'], sesi: ['Lihat', 'coach', 'sesi'], sepi: ['Lihat', 'coach', 'sepi'], tempo: ['Lihat', 'coach', 'tempo'] };
  function nextBtns(t, page) {
    var n = NEXT[t.kind], d = ' data-slug="' + esc(t.slug) + '"' + (t.id != null ? ' data-id="' + esc(t.id) + '"' : ''), one = page && n[1] === 'coach' ? '' : '<button type="button" class="btn line" data-act="' + n[1] + '"' + d + '>' + n[0] + '</button>';
    var chat = n[2] == null ? '' : '<button type="button" class="btn solid" data-act="chat" data-tpl="' + n[2] + '"' + d + '>Chat</button>';
    return chat + one;
  }
  function todoRow(t) {
    var go = t.kind === 'sehat' ? 'health' : t.kind === 'uang' ? 'money-wait' : 'coach';
    return '<div class="next"><div class="next-h"><button type="button" class="next-t" data-act="' + go + '" data-slug="' + esc(t.slug) + '"><span class="t ell">' + esc(t.name || nameOf(t.slug)) + '</span><span class="why' + (t.kind === 'telat' || t.kind === 'sehat' ? ' bad' : '') + '">' + esc(t.why) + '</span></button>' +
      (t.slug ? '<button type="button" class="icon-btn" data-act="next-more" data-slug="' + esc(t.slug) + '" data-kind="' + t.kind + '" aria-label="Lainnya, ' + esc(t.name) + '">' + icon('more', 20, 3) + '</button>' : '') + '</div><div class="next-b">' + nextBtns(t) + '</div></div>';
  }
  /** ⋯ on a line: the other common jobs, one tap further, and Nanti. */
  function sheetNext(slug, kind) {
    var c = rowOf(slug) || {};
    openSheet('next', c.name || slug, '<div class="card">' + planRows(c, slug) + '</div>' +
      (kind === 'bukti' ? '' : '<div class="card"><button type="button" class="row" data-act="later" data-slug="' + esc(slug) + '" data-kind="' + esc(kind) + '">' + tile('clock') + '<span class="grow"><span class="t6">Nanti</span><span class="sub">Sembunyikan 7 hari</span></span></button></div>'));
  }
  var STEP = [['daftar', 'Daftar'], ['klien', 'Ada klien'], ['mulai', 'Mulai'], ['bayar', 'Bayar']];
  function pathCard(p) {
    return '<div class="h2">Perjalanan coach</div><div class="card path">' + STEP.map(function (x) {
      return '<button type="button" data-act="step" data-k="' + x[0] + '"><span class="big num">' + (p[x[0]] || 0) + '</span><span class="sub">' + x[1] + '</span></button>';
    }).join('') + '</div>';
  }
  function names(l) { return l.map(function (x) { return x.name; }).join(', '); }
  /** The last 7 days in numbers and names (T-4210: fixed rules, no AI). */
  function weekLines(w) {
    var line = function (label, list) { return '<div class="row"><span class="grow"><span class="t6">' + label + '</span>' + (list.length ? '<span class="sub">' + esc(names(list)) + '</span>' : '') + '</span><span class="big count num">' + list.length + '</span></div>'; };
    var d = w.sessions - w.before;
    return '<div class="card"><div class="row"><span class="grow"><span class="t6">Sesi selesai</span><span class="sub">' + (d === 0 ? 'Sama seperti 7 hari sebelumnya' : (d > 0 ? 'Naik' : 'Turun') + ' dari ' + w.before) + '</span></span><span class="big count num">' + w.sessions + '</span></div>' +
      line('Coach baru', w.new) + line('Mulai', w.started) + line('Bayar', w.paid) + line('Berhenti membuka panel', w.quiet) + '</div>' +
      (w.first ? '<div class="h2">Dahulukan</div><div class="card"><button type="button" class="row" data-act="coach" data-slug="' + esc(w.first.slug) + '"><span class="grow"><span class="t">' + esc(w.first.name) + '</span><span class="sub">' + esc(w.first.why) + '</span></span>' + chev() + '</button></div>' : '');
  }
  function sheetWeek() { if (S.home) openSheet('week', 'Ringkasan 7 hari', weekLines(S.home.week) + '<div class="h2">Pendaftaran</div>' + growthCard(S.home.growth)); }
  /** A to-do row with a chat button beside it (its own button, so the row still opens the coach). */
  function withChat(slug, tpl, row) {
    return '<div class="row-w">' + row + '<button type="button" class="icon-btn" data-act="chat" data-slug="' + esc(slug) + '" data-tpl="' + tpl + '" aria-label="Chat ' + esc(nameOf(slug)) + '">' + icon('chat', 20) + '</button></div>';
  }
  function growthCard(g) {
    var max = Math.max(1, Math.max.apply(null, g.weeks)), bars = g.weeks.map(function (v, i) {
      var h = Math.max(3, Math.round(v / max * 80));
      return '<rect x="' + (4 + i * 40) + '" y="' + (88 - h) + '" width="30" height="' + h + '" rx="3"' + (i === 7 ? ' class="now"' : '') + '><title>' + v + ' coach</title></rect>';
    }).join('');
    return '<div class="card pad"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><span class="lbl" style="color:var(--muted)">Daftar per minggu</span><span class="sub">8 minggu</span></div>' +
      '<svg class="chart" width="100%" height="96" viewBox="0 0 320 92" preserveAspectRatio="none" role="img" aria-label="Pendaftaran coach per minggu, 8 minggu terakhir" style="margin-top:12px">' + bars + '</svg>' +
      '<div class="cells c4" style="margin:14px -16px -16px;border-top:1px solid var(--line)">' + [[g.active, 'Aktif 7 hari'], [g.thisWeek, 'Daftar minggu ini'], [g.freeToPaid, 'Free → bayar'], [g.viaInvite, 'Lewat undangan']].map(function (x) { return '<div><div class="big num" style="font-size:1.5rem">' + (x[0] || 0) + '</div><div class="sub">' + x[1] + '</div></div>'; }).join('') + '</div></div>';
  }
  function meters(cap) {
    if (!cap) return '<div class="empty">Angka pemakaian belum tersedia.</div>';
    if (cap.error) return '<div class="empty">' + esc(cap.error) + '</div>';
    return cap.map(function (m) {
      var val = m.key === 'calls' ? count(m.used) + ' / ' + count(m.limit) : bytes(m.used) + ' / ' + bytes(m.limit);
      return '<div class="meter"><div class="mh"><span>' + esc(m.name) + '</span><span class="sub num">' + esc(val) + '</span></div><div class="bar"><i' + (m.pct >= 90 ? ' class="red"' : '') + ' style="width:' + Math.min(100, Math.max(1, m.pct)) + '%"></i></div></div>';
    }).join('');
  }
  function payRows(list, withName) {
    if (!list || !list.length) return '<div class="empty">Belum ada pembayaran.</div>';
    return list.map(function (p) {
      var what = (KIND[p.kind] || p.kind) + (p.method ? ' · ' + (METHOD[p.method] || p.method) : '') + (p.code ? ' · ' + p.code : '');
      return '<button type="button" class="row" data-act="pay-edit" data-slug="' + esc(p.slug || S.coach) + '" data-at="' + esc(p.at) + '"><span class="grow"><span class="t num">' + esc((withName ? (p.name || nameOf(p.slug)) + ' · ' : '') + rp(p.amount, p.cur)) + '</span><span class="sub">' + esc(dShort(p.date) + ' · ' + what) + '</span></span>' + chev() + '</button>';
    }).join('');
  }
  function codeRows(list) {
    var rows = (list || []).map(function (k) {
      var what = (k.kind === 'pct' ? k.value + '%' : k.kind === 'rp' ? rpShort(k.value) : k.value + ' bulan gratis') + (k.kind !== 'months' ? ' · ' + (k.bills ? k.bills + ' tagihan' : 'semua tagihan') : '') + ' · ' + k.uses + (k.maxUses ? '/' + k.maxUses : '') + ' dipakai';
      return '<button type="button" class="row" data-act="code" data-code="' + esc(k.code) + '"><span class="grow"><span class="t" style="font-weight:800;letter-spacing:.04em">' + esc(k.code) + '</span><span class="sub">' + esc(what) + '</span></span><span class="tag' + (k.on ? '' : ' mut') + '">' + (k.on ? 'Aktif' : 'Mati') + '</span></button>';
    }).join('');
    return rows + '<button type="button" class="row" data-act="code">' + tile('plus') + '<span class="grow t">Buat kode</span></button>';
  }
  function viewHome() {
    var h = S.home;
    if (!h) return S.err.home ? errBox('home') : skel(3, true);
    var n = h.todo.length, list = S.allTodo ? h.todo : h.todo.slice(0, 5);
    var todo = n ? list.map(todoRow).join('') + (n > list.length ? '<button type="button" class="row" data-act="todo-all"><span class="grow t">Lihat semua</span><span class="val num">' + n + '</span>' + chev() + '</button>' : '') : '<div class="empty">Semua beres.</div>';
    return '<div class="cols"><div class="col">' + moneyHero(h) + '<div class="h2" id="todo">Hari ini' + (n ? ' · ' + n : '') + '</div><div class="card">' + todo + '</div>' +
      pathCard(h.path) + '<div class="card" style="margin-top:12px"><button type="button" class="row" data-act="week">' + tile('pulse') + '<span class="grow"><span class="t">Ringkasan 7 hari</span><span class="sub">' + h.week.sessions + ' sesi · ' + h.week.new.length + ' coach baru</span></span>' + chev() + '</button></div></div>' +
      '<div class="col only-pc-b">' + growthCard(h.growth) + '<div class="h2">Kapasitas</div><button type="button" class="card pad" data-act="tab" data-tab="sys" style="display:block;width:100%">' + meters(h.capacity) + '</button>' +
      '<div class="h2">Pembayaran terbaru</div><div class="card">' + payRows(h.payments, true) + '</div><div class="h2">Kode promo</div><div class="card">' + codeRows(h.codes) + '</div></div></div>';
  }

  // ── Coach list ─────────────────────────────────────────────────────────────────────────────────────────────────
  var FILTERS = [['all', 'Semua'], ['bayar', 'Bayar'], ['trial', 'Trial'], ['free', 'Free'], ['gratis', 'Gratis'], ['diskon', 'Diskon'], ['telat', 'Telat'], ['nonaktif', 'Nonaktif'], ['keluar', 'Keluar'], ['s:daftar', 'Langkah: Daftar'], ['s:klien', 'Langkah: Ada klien'], ['s:mulai', 'Langkah: Mulai'], ['s:bayar', 'Langkah: Bayar']];
  var SORTS = [['new', 'Terbaru'], ['due', 'Jatuh tempo'], ['clients', 'Klien terbanyak'], ['name', 'Nama']];
  function inFilter(c, f) { if (f.slice(0, 2) === 's:') return !!c.path && c.path.step === f.slice(2); return f === 'keluar' ? c.out : !c.out && (f === 'all' || c.groups.indexOf(f) !== -1); }
  function listed() {
    var q = S.q.trim().toLowerCase();
    var list = (S.coaches || []).filter(function (c) { return inFilter(c, S.filter) && (!q || (c.name + ' ' + c.slug + ' ' + c.email).toLowerCase().indexOf(q) !== -1); });
    var by = {
      new: function (a, b) { return a.since < b.since ? 1 : -1; },
      due: function (a, b) { return (a.due || '9') < (b.due || '9') ? -1 : 1; },
      clients: function (a, b) { return ((b.clients || {}).used || 0) - ((a.clients || {}).used || 0); },
      name: function (a, b) { return a.name.localeCompare(b.name, 'id'); },
    };
    return list.sort(by[S.sort] || by.new);
  }
  function viewCoaches() {
    if (!S.coaches) return S.err.coaches ? errBox('coaches') : skel(5);
    var all = S.coaches, list = listed();
    var fOpts = FILTERS.map(function (f) { return [f[0], f[1] + ' (' + all.filter(function (c) { return inFilter(c, f[0]); }).length + ')']; });
    var tools = '<div class="card tools"><label class="search"><span class="sr">Cari coach</span>' + icon('search') + '<input class="in" id="q" type="search" placeholder="Cari nama atau alamat" value="' + esc(S.q) + '" autocomplete="off"></label>' +
      '<label><span class="sr">Saring</span><select class="in" id="filter">' + opts(fOpts, S.filter) + '</select></label>' +
      '<label class="only-pc"><span class="sr">Urut</span><select class="in" id="sort">' + opts(SORTS, S.sort) + '</select></label></div>';
    if (!list.length) return tools + '<div class="card" style="margin-top:12px"><div class="empty">Tidak ada coach di sini.</div></div>';
    var phone = list.map(function (c) {
      return '<button type="button" class="row" data-act="coach" data-slug="' + esc(c.slug) + '"><span class="ava">' + esc(ini(c.name)) + '</span><span class="grow"><span class="t ell">' + esc(c.name) + '</span><span class="sub">' + esc(c.plan + ' · ' + clientsTxt(c) + ' klien') + '</span></span>' + tagHtml(c.tag) + '</button>';
    }).join('');
    var pc = '<div class="tbl-h"><span class="lbl">Coach</span><span class="lbl">Paket</span><span class="lbl">Klien</span><span class="lbl">Tagihan</span><span class="lbl">Status</span></div>' + list.map(function (c) {
      return '<button type="button" class="tbl-r" data-act="coach" data-slug="' + esc(c.slug) + '"><span class="who-c"><span class="ava" style="width:38px;height:38px;font-size:.8125rem">' + esc(ini(c.name)) + '</span><span style="min-width:0"><span class="t ell" style="display:block;font-weight:700">' + esc(c.name) + '</span><span class="sub ell" style="display:block">app.xnkcoach.id/' + esc(c.slug) + '</span></span></span>' +
        '<span class="b" style="font-weight:600">' + esc(c.plan) + '</span><span class="big num">' + esc(clientsTxt(c)) + '</span><span class="sub num">' + esc(billTxt(c)) + '</span><span>' + tagHtml(c.tag) + '</span></button>';
    }).join('');
    return tools + '<div class="card only-phone" style="margin-top:12px">' + phone + '</div><div class="card only-pc-b" style="margin-top:16px">' + pc + '</div>';
  }

  // ── Coach detail ───────────────────────────────────────────────────────────────────────────────────────────────
  function viewCoach() {
    var c = S.detail[S.coach], r = rowOf(S.coach);
    if (!c && !r) return S.err['coach:' + S.coach] ? errBox('coach:' + S.coach) : skel(4, true);
    c = c || r;
    var full = !!S.detail[S.coach], perks = [];
    if (c.free) perks.push('Akses gratis');
    if (c.discount) perks.push('Diskon ' + (c.discount.kind === 'pct' ? c.discount.value + '%' : rpShort(c.discount.value)));
    if (c.inactive) perks.push('Nonaktif');
    var p = c.path || {}, at = STEP.map(function (x) { return x[0]; }).indexOf(p.step);
    var hero = '<div class="hero">' + RING + '<div class="who"><span class="ava">' + esc(ini(c.name)) + '</span><span class="grow" style="flex:1;min-width:0"><span class="ell" style="display:block;font-weight:800;font-size:1.125rem">' + esc(c.name) + '</span><span class="soft ell" style="display:block">app.xnkcoach.id/' + esc(c.slug) + '</span></span>' + tagHtml(c.tag) + '</div>' +
      '<div class="big plan" style="margin-top:20px">' + esc(c.plan) + '</div><div class="soft" style="margin-top:6px">' + esc(dueTxt(c)) + (c.bill != null && c.bill !== c.price && c.price ? ' · bayar ' + esc(rp(c.bill)) : '') + '</div>' +
      (perks.length ? '<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">' + perks.map(function (k) { return '<span class="tag">' + esc(k) + '</span>'; }).join('') + '</div>' : '') +
      (at === -1 ? '' : '<ol class="steps" aria-label="Langkah coach">' + STEP.map(function (x, i) { return '<li' + (i <= at ? ' class="on"' : '') + (i === at ? ' aria-current="step"' : '') + '>' + x[1] + '</li>'; }).join('') + '</ol>') +
      (c.out ? '' : '<div class="acts"><button type="button" class="btn light" data-act="chat" data-slug="' + esc(c.slug) + '">Chat</button><button type="button" class="btn dim" data-act="pack">Paket</button></div>') + '</div>';
    if (c.out) return '<div class="cols"><div class="col">' + hero + '<div class="card" style="margin-top:12px"><div class="empty">Coach ini sudah keluar. Data dihapus otomatis pada hari ke-30.</div></div></div><div class="col">' + (full ? folds(c) : '') + '</div></div>';
    var nx = c.next, next = nx ? '<div class="h2">Langkah berikutnya</div><div class="card"><div class="next"><div class="next-h"><div class="next-t"><span class="t">' + esc(nx.why) + '</span>' + (nx.more ? '<span class="why">+' + nx.more + ' hal lain</span>' : '') + '</div></div><div class="next-b">' + nextBtns(nx, true) + '</div></div></div>' : '';
    var stats = '<div class="h2">Ringkasan</div><div class="card"><div class="cells c3"><div><div class="big num">' + esc(clientsTxt(c)) + '</div><div class="sub">Klien</div></div><div><div class="big num">' + (p.sessions || 0) + '</div><div class="sub">Sesi selesai</div></div><div><div class="v" style="margin-top:10px">' + esc(c.quiet == null ? '–' : c.quiet === 0 ? 'Hari ini' : c.quiet + ' hari lalu') + '</div><div class="sub" style="margin-top:2px">Buka panel</div></div></div>' +
      (c.sum && c.sum.length ? '<ul class="sum">' + c.sum.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
    var bad = c.synced && c.synced.error ? '<div class="card" style="margin-top:12px"><div class="row"><span class="grow"><span class="t6 bad">Belum terkirim ke coach</span><span class="sub">' + esc(c.synced.error) + '</span></span></div></div>' : '';
    var right = full ? folds(c) : S.err['coach:' + S.coach] ? errBox('coach:' + S.coach) : skel(3);
    return '<div class="cols"><div class="col">' + hero + next + stats + bad + '</div><div class="col fold-col">' + right + '</div></div>';
  }
  /** Closed rows of the coach page; notes and usage start open on a PC. Nothing is remembered for the next coach. */
  function fold(key, title, val, inner) {
    var on = key in S.open ? S.open[key] : (key === 'note' || key === 'use') && window.matchMedia('(min-width: 900px)').matches;
    return '<div class="card fold"><button type="button" class="row" data-act="fold" data-k="' + key + '" aria-expanded="' + on + '"><span class="grow t">' + title + '</span><span class="val">' + esc(val) + '</span><span class="chev">' + icon('down') + '</span></button>' + (on ? '<div class="fold-b">' + inner + '</div>' : '') + '</div>';
  }
  function folds(c) {
    var inv = c.invite, open = (c.notes || []).filter(function (n) { return n.follow && !n.done; }).length;
    return fold('note', 'Catatan', open ? open + ' perlu tindak lanjut' : (c.notes || []).length || '', noteRows(c)) +
      (c.act ? fold('use', 'Pemakaian', c.act.weeks[7].ses + ' sesi, 7 hari', actRows(c.act)) : '') +
      fold('pay', 'Pembayaran', c.pays.length || '', payRows(c.pays.map(function (p) { return Object.assign({ slug: c.slug }, p); }), false)) +
      fold('inv', 'Undangan', inv.invited || '', '<div class="row"><span class="grow"><span class="t6">Link undangan</span><span class="sub ell" style="display:block">' + esc(inv.link.replace(/^https:\/\//, '')) + '</span></span><button type="button" class="btn" style="min-height:44px;padding:0 6px" data-act="copy" data-text="' + esc(inv.link) + '">Salin</button></div>' +
        '<div class="cells c3" style="border-top:1px solid var(--line)"><div><div class="big num">' + inv.invited + '</div><div class="sub">Diundang</div></div><div><div class="big num">' + inv.paid + '</div><div class="sub">Bayar</div></div><div><div class="big num">' + inv.free + '</div><div class="sub">Bln gratis</div></div></div>' +
        (c.invitedBy ? '<div class="row"><span class="grow sub">Diundang oleh</span><b>' + esc(nameOf(c.invitedBy)) + '</b></div>' : '')) +
      fold('log', 'Riwayat', '', c.log.length ? c.log.slice(0, 12).map(function (l) {
        return '<div class="row" style="align-items:flex-start"><span class="sub num" style="width:52px;flex:none;padding-top:1px">' + esc(dShort(new Date(new Date(l.at).getTime() + 7 * 3600e3).toISOString().slice(0, 10))) + '</span><span class="grow"><span class="t6" style="font-size:.875rem">' + esc(l.what) + '</span><span class="sub">' + esc((l.by === 'sistem' ? 'Otomatis' : 'Pemilik') + (l.notified ? ' · coach diberi tahu' : '')) + '</span></span></div>';
      }).join('') : '<div class="empty">Belum ada perubahan.</div>') +
      (c.out ? '' : fold('more', 'Lainnya', '', moreRows(c)));
  }
  function subTxt(t) { return '<span class="sub">' + esc(t) + '</span>'; }
  function moreRows(c) {
    return '<div class="row"><span class="grow"><span class="t6 ell">' + esc(c.email || 'Email belum ada') + '</span>' + subTxt('Daftar ' + monthOf(c.since)) + '</span></div>' +
      '<div class="row">' + tile('eyeOff') + '<span class="grow"><span class="t6">Sembunyikan dari cari</span>' + subTxt(c.hidden ? 'Tidak tampil di xnkcoach.id' : 'Tampil di xnkcoach.id') + '</span>' + sw(c.hidden, 'hidden', 'Sembunyikan dari cari') + '</div>' +
      '<div class="row">' + tile('power') + '<span class="grow"><span class="t6">Akun aktif</span>' + subTxt(c.inactive ? 'Nonaktif · panel baca saja' : 'Panel dan klien jalan') + '</span>' + sw(!c.inactive, 'active', 'Akun aktif') + '</div>' +
      '<button type="button" class="row" data-act="pin">' + tile('key') + '<span class="grow t6">Reset PIN</span>' + chev() + '</button>' +
      '<button type="button" class="row" data-act="edit">' + tile('edit') + '<span class="grow t6">Ubah data coach</span>' + chev() + '</button>' +
      '<button type="button" class="row red" data-act="close-acc">' + tile('userX', true) + '<span class="grow t6" style="font-weight:700">Tutup akun</span></button>';
  }
  /** Everything about the plan in one list: the Paket sheet and the ⋯ of a line on the first screen. */
  function planRows(c, slug) {
    var d = ' data-slug="' + esc(slug) + '"', codes = (S.detail[slug] || {}).codes || [];
    var one = function (act, ic, name, val) { return '<button type="button" class="row" data-act="' + act + '"' + d + '>' + tile(ic) + '<span class="grow"><span class="t6">' + name + '</span>' + (val ? subTxt(val) : '') + '</span>' + chev() + '</button>'; };
    return one('plan', 'edit', 'Ubah paket', c.plan) + one('free', 'gift', 'Akses gratis', c.free ? c.free.name + (c.free.until ? ' · sampai ' + dLong(c.free.until) : ' · selamanya') : '') +
      one('disc', 'percent', 'Diskon', c.discount ? discTxt(c.discount) : '') + one('code-apply', 'ticket', 'Kode promo', codes.map(function (k) { return k.code; }).join(', ')) +
      (c.tier === 'free' ? one('trial', 'clock', 'Trial', c.trial ? 'Pro · habis ' + dLong(c.trial) : '') : '') +
      ((c.cycle === 'bulanan' || c.cycle === 'tahunan') && c.tier !== 'free' && c.tier !== 'gratis' ? one('extend', 'calPlus', 'Perpanjang ' + (c.cycle === 'tahunan' ? '1 tahun' : '1 bulan'), '') : '') +
      one('pay-new', 'receipt', 'Catat bayar', '');
  }
  function sheetPack() { var c = cur(); openSheet('pack', 'Paket ' + c.name, '<div class="card">' + planRows(c, c.slug) + '</div>'); }

  /** Uang → Grafik (T-3672): 12 months (tap a bar), next month, per plan, who stopped. */
  function statsView(x) {
    var cur = S.mon == null ? 11 : S.mon, max = Math.max.apply(null, x.months.map(function (m) { return m.in; }).concat(1));
    var name = function (ym, y) { return BULAN[Number(ym.slice(5, 7)) - 1] + (y ? ' ' + ym.slice(0, 4) : ''); };
    var both = function (a, u) { return a || !u ? rp(a) + (u ? ' + ' + usd(u) : '') : usd(u); }, s = x.months[cur];
    var bars = x.months.map(function (m, i) {
      return '<button type="button" data-act="mon" data-i="' + i + '" aria-pressed="' + (i === cur) + '" aria-label="' + esc(name(m.m, true) + ' ' + both(m.in, m.usd)) + '"><i style="height:' + Math.max(3, Math.round(m.in / max * 96)) + 'px"></i><span>' + esc(name(m.m).slice(0, 1)) + '</span></button>';
    }).join('');
    return '<div class="card pad" style="margin-top:12px"><div class="mh2" style="margin:0"><span class="t6">' + esc(name(s.m, true)) + '</span><span class="big num">' + esc(both(s.in, s.usd)) + '</span></div><div class="months">' + bars + '</div></div>' +
      '<div class="card" style="margin-top:12px"><div class="row"><span class="grow"><span class="t">Perkiraan ' + esc(name(x.next.month)) + '</span><span class="sub">' + x.next.n + ' tagihan</span></span><span class="big num" style="font-size:1.25rem">' + esc(both(x.next.in, x.next.usd)) + '</span>' + help('Tagihan yang jatuh di bulan depan, kalau semua bayar. Yang sedang telat, trial, dan gratis tidak dihitung.') + '</div></div>' +
      '<div class="only-phone">' + statsMore(x) + '</div>';
  }
  /** Under the chart on a phone, under the black card on a PC. */
  function statsMore(x) {
    var top = Math.max.apply(null, x.plans.map(function (p) { return p.cur === 'USD' ? 0 : p.month; }).concat(1));
    return '<div class="h2">Per paket, per bulan</div><div class="card' + (x.plans.length ? ' pad' : '') + '">' + (x.plans.length ? x.plans.map(function (p) {
        return '<div class="meter"><div class="mh"><span>' + esc(p.name + ' · ' + p.n + ' coach') + '</span><span class="num">' + esc(rp(p.month, p.cur)) + '</span></div>' + (p.cur === 'USD' ? '' : '<div class="bar"><i style="width:' + Math.max(1, Math.round(p.month / top * 100)) + '%"></i></div>') + '</div>';
      }).join('') : '<div class="empty">Belum ada yang bayar.</div>') + '</div>' +
      '<div class="h2">Berhenti bayar</div><div class="card">' + (x.stopped.length ? x.stopped.map(function (c) {
        return withChat(c.slug, 'telat', '<button type="button" class="row" data-act="coach" data-slug="' + esc(c.slug) + '"><span class="grow"><span class="t">' + esc(c.name) + '</span><span class="sub">' + esc((c.last ? 'Terakhir bayar ' + dShort(c.last) : 'Belum pernah bayar') + (c.since ? ' · tempo ' + dShort(c.since) : '')) + '</span></span></button>');
      }).join('') : '<div class="empty">Tidak ada.</div>') + '</div>';
  }

  // ── Uang ───────────────────────────────────────────────────────────────────────────────────────────────────────
  function viewMoney() {
    var m = S.money;
    if (!m) return S.err.money ? errBox('money') : skel(4);
    var segs = [['wait', 'Tunggu' + (waitN() ? ' ' + waitN() : '')], ['paid', 'Lunas'], ['due', 'Tempo'], ['code', 'Kode']];
    if (m.stats) segs.push(['stat', 'Grafik']);
    var bar = '<div class="seg" role="tablist" aria-label="Uang">' + segs.map(function (s) { return '<button type="button" role="tab" data-act="seg" data-seg="' + s[0] + '" aria-selected="' + (S.seg === s[0]) + '">' + esc(s[1]) + '</button>'; }).join('') + '</div>';
    var body = '';
    if (S.seg === 'stat' && m.stats) body = statsView(m.stats);
    else if (S.seg === 'wait' || S.seg === 'stat') {
      body = autoRows(m.auto) + '<div class="h2">Bukti menunggu</div><div class="card">' + ((m.proofs || []).length ? m.proofs.map(function (p) {
        return '<button type="button" class="row" data-act="proof" data-slug="' + esc(p.slug) + '" data-id="' + esc(p.id) + '"><span class="tile" style="background:var(--line);color:var(--muted)">' + icon('receipt') + '</span><span class="grow"><span class="t num">' + esc(nameOf(p.slug) + ' · ' + rp(p.amount, p.cur)) + '</span><span class="sub">' + esc(p.name + ' ' + (CYCLE[p.cycle] || p.cycle).toLowerCase() + ' · ' + dShort(String(p.at).slice(0, 10)) + (p.paid ? ' · QRIS sudah lunas' : '')) + '</span></span><span class="tag">Cek</span></button>';
      }).join('') : '<div class="empty">Tidak ada yang menunggu.</div>') + '</div>' + autoDone(m.auto);
    } else if (S.seg === 'paid') {
      var by = {}, order = [];
      (m.payments || []).forEach(function (p) { var k = String(p.date).slice(0, 7); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(p); });
      body = order.length ? order.map(function (k) { return '<div class="h2">' + esc(BULAN[Number(k.slice(5, 7)) - 1] + ' ' + k.slice(0, 4)) + '</div><div class="card">' + payRows(by[k], true) + '</div>'; }).join('') : '<div class="h2">Lunas</div><div class="card"><div class="empty">Belum ada pembayaran.</div></div>';
    } else if (S.seg === 'due') {
      body = '<div class="h2">Jatuh tempo 30 hari</div><div class="card">' + ((m.due || []).length ? m.due.map(function (d) {
        var t = d.kind === 'tagihan' ? d.name + ' · ' + rp(d.amount, d.cur) : d.name + (d.kind === 'trial' ? ' · trial habis' : ' · gratis habis');
        var s = d.kind === 'tagihan' ? d.plan + ' ' + (CYCLE[d.cycle] || '').toLowerCase() + ' · ' + dShort(d.date) : dShort(d.date);
        return '<button type="button" class="row" data-act="coach" data-slug="' + esc(d.slug) + '"><span class="grow"><span class="t num">' + esc(t) + '</span><span class="sub">' + esc(s) + '</span></span>' + daysTag(d.days) + '</button>';
      }).join('') : '<div class="empty">Tidak ada tagihan 30 hari ke depan.</div>') + '</div>';
    } else body = '<div class="h2">Kode promo</div><div class="card">' + codeRows(m.codes) + '</div>';
    var mi = Number(String(m.month).slice(5, 7)) - 1;
    var side = '<div class="hero">' + RING + '<div class="lbl">Masuk ' + esc(BULAN[mi] || '') + '</div><div class="big amount num" style="font-size:3rem">' + esc(rpShort(m.in)) + '</div>' +
      '<div class="stats" style="--n:2"><div><div class="lbl">Bulan lalu</div><div class="big num" style="font-size:1.5rem">' + esc(rpShort(m.lastMonth)) + '</div></div><div><div class="lbl">30 hari ke depan</div><div class="big num" style="font-size:1.5rem">' + esc(rpShort(m.next30)) + '</div></div></div>' + usdLine(m) + '</div>' + (S.seg === 'stat' && m.stats ? statsMore(m.stats) : '');
    return '<div class="cols"><div class="col">' + bar + body + '</div><div class="col only-pc-b">' + side + '</div></div>';
  }

  // ── Payments that turn a plan on by themselves (T-4207, T-4208, docs/hq/README.md §5) ──────────────────────────────
  function clock(ms) { return new Date(ms + 7 * 3600e3).toISOString().slice(11, 16); }
  function whenTxt(ms) { var d = new Date(ms + 7 * 3600e3).toISOString().slice(0, 10); return (d === todayWib() ? 'Hari ini' : dShort(d)) + ' ' + clock(ms); }
  function lowFirst(t) { return t.charAt(0).toLowerCase() + t.slice(1); }
  function planTxt(x) { return x.name + ' ' + (CYCLE[x.cycle] || x.cycle).toLowerCase(); }
  function autoRows(a) {
    if (!a) return '';
    var miss = (a.in || []).map(function (i) {
      return '<button type="button" class="row" data-act="money-in" data-id="' + i.id + '"><span class="tile red">' + icon('alert') + '</span><span class="grow"><span class="t num">' + esc(rp(i.amount)) + '</span><span class="sub">' + esc(whenTxt(i.at) + (i.note === 'Dibatalkan' ? ' · dibatalkan' : '')) + '</span></span><span class="tag">Pilih coach</span></button>';
    }).join('');
    var open = (a.open || []).map(function (x) {
      return '<button type="button" class="row" data-act="coach" data-slug="' + esc(x.slug) + '"><span class="grow"><span class="t num">' + esc(nameOf(x.slug) + ' · ' + rp(x.amount)) + '</span><span class="sub">' + esc(planTxt(x) + ' · QR sampai ' + lowFirst(whenTxt(x.until))) + '</span></span>' + chev() + '</button>';
    }).join('');
    return (miss ? '<div class="h2">Uang masuk belum cocok</div><div class="card">' + miss + '</div>' : '') + (open ? '<div class="h2">Sedang membayar</div><div class="card">' + open + '</div>' : '');
  }
  function autoDone(a) {
    if (!a || !(a.done || []).length) return '';
    return '<div class="h2">Lunas otomatis, 7 hari</div><div class="card">' + a.done.map(function (x) {
      return '<button type="button" class="row" data-act="auto-done" data-id="' + esc(x.id) + '"><span class="tile">' + icon('check') + '</span><span class="grow"><span class="t num">' + esc(nameOf(x.slug) + ' · ' + rp(x.amount)) + '</span><span class="sub">' + esc(planTxt(x) + ' · ' + whenTxt(x.at)) + '</span></span>' + chev() + '</button>';
    }).join('') + '</div>';
  }
  function kvRow(k, val) { return '<div class="row"><span class="grow sub">' + esc(k) + '</span><b class="num">' + esc(val) + '</b></div>'; }
  function sheetAutoDone(id) {
    var x = ((S.money && S.money.auto && S.money.auto.done) || []).filter(function (d) { return d.id === id; })[0];
    if (!x) return toast('Muat ulang dulu.', 'bad');
    openSheet('auto-done', 'Lunas otomatis', '<div class="card kv">' + kvRow('Coach', nameOf(x.slug)) + kvRow('Paket', planTxt(x)) + kvRow('Jumlah', rp(x.amount)) + kvRow('Masuk', whenTxt(x.at)) + (x.due ? kvRow('Aktif sampai', dLong(x.due)) : '') + '</div>' +
      '<div class="card pad" style="margin-top:12px;font-size:.9375rem;line-height:1.5">Batalkan bila uang ini bukan dari ' + esc(nameOf(x.slug)) + '. Paket kembali seperti sebelumnya dan coach diberi tahu.</div>' +
      '<div class="btns"><button type="button" class="btn danger" data-act="auto-undo" data-id="' + esc(x.id) + '">Batalkan</button><button type="button" class="btn primary" data-act="close">Sudah benar</button></div>');
  }
  function setAuto(d) { if (d && d.auto && S.money) S.money = Object.assign({}, S.money, { auto: d.auto }); }
  function autoPatch(fn) { return function () { if (S.money && S.money.auto) S.money = Object.assign({}, S.money, { auto: Object.assign({}, S.money.auto, fn(S.money.auto)) }); }; }
  var inCur = null;
  function sheetMoneyIn(id) {
    var i = inCur = autoIn().filter(function (x) { return x.id === id; })[0];
    if (!i) return toast('Muat ulang dulu.', 'bad');
    var coaches = (S.coaches || []).filter(function (r) { return !r.out && r.cur !== 'USD'; }).map(function (r) { return [r.slug, r.name]; });
    openSheet('money-in', rp(i.amount), (i.guess.length ? '<div class="h2 first">Mungkin dari</div><div class="card">' + i.guess.map(function (g) {
      return '<button type="button" class="row" data-act="money-pick" data-order="' + esc(g.id) + '" data-slug="' + esc(g.slug) + '"><span class="grow"><span class="t">' + esc(nameOf(g.slug)) + '</span><span class="sub num">' + esc(planTxt(g) + ' · diminta ' + rp(g.amount)) + '</span></span><span class="tag">Pilih</span></button>';
    }).join('') + '</div>' : '') + '<div class="h2' + (i.guess.length ? '' : ' first') + '">' + (i.guess.length ? 'Coach lain' : 'Dari coach') + '</div><div class="form">' +
      fld('Coach', '<select class="in" id="mi-slug">' + opts([['', 'Pilih coach']].concat(coaches), '') + '</select>') +
      '<div class="grid2">' + fld('Paket', '<select class="in" id="mi-tier">' + opts(PLANS.order.filter(function (t) { return t !== 'free'; }).map(function (t) { return [t, tierName(t)]; }), 'pro30') + '</select>') +
      fld('Lama', '<select class="in" id="mi-cycle">' + opts([['bulanan', 'Bulanan'], ['tahunan', 'Tahunan'], ['lifetime', 'Lifetime']], 'bulanan') + '</select>') + '</div></div>' +
      acts(['money-give', 'Nyalakan paket'], '<button type="button" class="btn ghost" data-act="money-hide">Abaikan</button>'));
  }
  function moneyGive(pick, slug) {
    var i = inCur;
    save('hqPayAssign', [i.id, pick], { patch: autoPatch(function (a) { return { in: a.in.filter(function (x) { return x.id !== i.id; }) }; }), then: setAuto, ok: 'Lunas. Paket ' + nameOf(slug) + ' menyala.' });
  }
  /** Inside the HQ Android app: window.XNKDana = the notification reader (android/app/src/hq). */
  function dana() { try { return window.XNKDana ? JSON.parse(window.XNKDana.state()) : null; } catch (e) { return null; } }
  function payVal(p) { return !p ? '' : p.auto ? 'Nyala' : p.on ? 'HP diam' : 'Mati'; }
  function sheetAuto() {
    var p = S.sys && S.sys.pay, d = dana(), r = p && p.reader;
    if (!p) return toast('Muat ulang dulu.', 'bad');
    var reader = r ? '<div class="row">' + tile('phones', !r.live) + '<span class="grow"><span class="t">' + (r.live ? 'HP tersambung' : r.ok ? 'HP diam' : 'HP belum mengabari') + '</span><span class="sub">' + esc(r.ok ? 'Kabar terakhir ' + lowFirst(whenTxt(r.ok)) : 'Buka aplikasi XNK HQ di HP') + '</span></span></div>' +
        (r.last ? line('Uang terakhir', val(rp(r.last.amount)), whenTxt(r.last.at)) : '') +
        (r.odd ? line('Notifikasi DANA tak terbaca', val(String(r.odd)), 'Bentuknya berubah. Kabari Claude.') : '')
      : '<div class="empty">Belum ada HP yang membaca DANA.</div>';
    var here = !d ? r && r.live ? '' : '<div class="empty">Sambungkan dari aplikasi XNK HQ di HP Android yang punya DANA.</div>'
      : d.mine && r ? (d.allowed ? '' : '<button type="button" class="row" data-act="dana-allow">' + tile('bell', true) + '<span class="grow"><span class="t">Izinkan baca notifikasi</span><span class="sub">Pilih XNK HQ, lalu nyalakan</span></span>' + chev() + '</button>')
        : '<button type="button" class="row" data-act="dana-on">' + tile('link') + '<span class="grow"><span class="t">Sambungkan HP ini</span><span class="sub">Hanya notifikasi DANA yang dibaca</span></span>' + chev() + '</button>';
    openSheet('auto', 'Bayar otomatis', '<div class="card"><div class="row"><span class="grow"><span class="t">Coach bayar lewat QR</span><span class="sub">Jumlah terisi, paket menyala sendiri</span></span>' + sw(p.on, 'auto-on', 'Coach bayar lewat QR') + '</div></div>' +
      '<div class="h2">HP</div><div class="card">' + reader + here + (r ? '<button type="button" class="row red" data-act="dana-off">' + tile('x', true) + '<span class="grow t6">Lepas HP</span></button>' : '') + '</div>' +
      '<div class="h2">QRIS</div><div class="card">' + (p.merchant ? '<div class="row">' + tile('check') + '<span class="grow t">' + esc(p.merchant) + '</span></div>' : '') +
      '<button type="button" class="row" data-act="qris">' + tile('receipt') + '<span class="grow t">' + (p.merchant ? 'Ganti QRIS' : 'Isi QRIS') + '</span>' + chev() + '</button></div>');
  }
  function setPay(d) { if (d && d.pay && S.sys) S.sys = Object.assign({}, S.sys, { pay: d.pay }); }
  function danaOn() {
    return call('hqPayReader', true).then(function (d) {
      setPay(d);
      if (!window.XNKDana.connect(d.key, ENGINE)) { toast('Aplikasi belum bisa menyimpan kuncinya. Perbarui aplikasi.', 'bad'); return; }
      sheetAuto();
      if (!dana().allowed) window.XNKDana.allow(); else toast('HP tersambung.');
    }, function (e) { toast(e.message, 'bad'); });
  }
  /** The app calls this after the permission screen and after each report. */
  window.xnkDanaCb = function () { load('sys', true).then(function () { if (sheetOpen && sheetKind === 'auto') sheetAuto(); }); if (S.money) load('money', true); load('home', true); };
  function sheetQris() {
    openSheet('qris', 'QRIS', '<div class="form">' + fld('Isi QRIS', '<textarea class="in" id="qr-text" rows="5" maxlength="700" spellcheck="false" autocapitalize="none" placeholder="000201…"></textarea>') + '</div>' +
      '<p class="sub" style="margin:10px 4px 0">Teks di dalam gambar QRIS, bukan gambarnya. Google Lens bisa menyalinnya.</p>' + acts(['qris-save', 'Simpan']));
  }

  // ── Sistem ─────────────────────────────────────────────────────────────────────────────────────────────────────
  function viewSys() {
    var s = S.sys;
    if (!s) return S.err.sys ? errBox('sys') : skel(3);
    var b = (s.banners || [])[0], TG = { all: 'Semua coach', free: 'Free', trial: 'Trial', paid: 'Bayar' }, pi = s.payInfo || {};
    var banner = '<div class="card">' + (b ? '<div class="row"><span class="grow"><span class="t">' + esc(b.text) + '</span><span class="sub">' + esc((TG[b.target] || b.target) + (b.until ? ' · sampai ' + dShort(b.until) : '')) + '</span></span><button type="button" class="btn bad" style="min-height:44px;padding:0 6px" data-act="banner-stop" data-id="' + esc(b.id) + '">Hentikan</button></div>' : '') +
      '<button type="button" class="row" data-act="banner">' + tile('megaphone') + '<span class="grow t">' + (b ? 'Ganti banner' : 'Tulis banner') + '</span>' + chev() + '</button></div>';
    var set = '<div class="card"><button type="button" class="row" data-act="payinfo">' + tile('bank') + '<span class="grow t6">Rekening &amp; QRIS</span><span class="val">' + esc(pi.bank || 'Belum diisi') + '</span>' + chev() + '</button>' +
      (s.pay ? '<button type="button" class="row" data-act="auto">' + tile('wallet', s.pay.on && !s.pay.auto) + '<span class="grow t6">Bayar otomatis</span><span class="val' + (s.pay.on && !s.pay.auto ? ' bad' : '') + '">' + payVal(s.pay) + '</span>' + chev() + '</button>' : '') +
      '<button type="button" class="row" data-act="tpls">' + tile('chat') + '<span class="grow t6">Template chat</span>' + chev() + '</button>' +
      '<div class="row">' + tile('mail') + '<span class="grow t6">Email laporan</span><span class="val ell" style="max-width:55%">' + esc(s.email || '-') + '</span></div>' +
      '<div class="row">' + tile('history') + '<span class="grow t6">Cek harian</span><span class="val">' + esc(s.daily && s.daily.hq ? dShort(s.daily.hq) + ' · 06:00' : 'Belum jalan') + '</span></div>' +
      '<a class="row" href="https://xnk.web.id/adminxnk/" target="_blank" rel="noopener" style="text-decoration:none">' + tile('link') + '<span class="grow t6">HQ lama</span>' + chev() + '</a>' +
      '<button type="button" class="row" data-act="logout">' + tile('logout') + '<span class="grow t6">Keluar</span></button>' +
      '<button type="button" class="row red" data-act="logout-all">' + tile('phones', true) + '<span class="grow t6">Keluar di semua perangkat</span></button></div>';
    // Inside the Android app only (T-3550): check for and install a newer APK.
    var app = window.xnkAppCard ? window.xnkAppCard.html({ primary: 'btn primary', plain: 'btn ghost', wrap: function (title, sub, btn) {
      return '<div class="card" style="margin-top:12px"><div class="row">' + tile('download') + '<span class="grow"><span class="t6">' + title + '</span><span class="sub" role="status">' + sub + '</span></span>' + btn + '</div></div>';
    } }) : '';
    var sick = s.problems || 0;
    var entry = s.problems == null ? '' : '<div class="card health-go"><button type="button" class="row" data-act="health">' + tile('pulse', sick > 0) + '<span class="grow"><span class="t">Kesehatan</span><span class="sub' + (sick ? ' bad' : '') + '">' + (sick ? sick + ' perlu dilihat' : 'Semua beres') + '</span></span>' + chev() + '</button></div>';
    return '<div class="cols"><div class="col">' + entry + '<div class="card pad"><div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px"><span class="b" style="font-weight:800">Supabase Free</span><span class="sub">bulan ini</span></div>' + meters(s.capacity) + '</div></div>' +
      '<div class="col"><div class="h2 first">Banner</div>' + banner + '<div class="h2">Pengaturan</div>' + set + app + '</div></div>';
  }

  // ── Kesehatan (docs/apps/T-3552) ───────────────────────────────────────────────────────────────────────────────
  var PLACE = { request: 'Permintaan', tick: 'Tugas 5 menit', 'tick-stopped': 'Tugas terputus', 'tick-all': 'Tugas 5 menit', backup: 'Cadangan', signup: 'Daftar', hq: 'HQ', 'hq-tick': 'Cek HQ', files: 'Salin berkas', 'import': 'Salin data', cutover: 'Pindah', drill: 'Latihan pulihkan' };
  function placeTxt(w) { return String(w).indexOf('fn:') === 0 ? String(w).slice(3) : PLACE[w] || w; }
  function coachTxt(slug) { return !slug || slug === 'hq' ? 'Server' : nameOf(slug); }
  function help(tip) { return '<button type="button" class="help" data-act="help" data-tip="' + esc(tip) + '" aria-label="Penjelasan">?</button>'; }
  function line(label, value, small) { return '<div class="row"><span class="grow"><span class="t6">' + esc(label) + '</span>' + (small ? '<span class="sub">' + esc(small) + '</span>' : '') + '</span>' + value + '</div>'; }
  function val(t) { return '<span class="val num">' + esc(t) + '</span>'; }
  function tag(t, cls) { return '<span class="tag' + (cls ? ' ' + cls : '') + '">' + esc(t) + '</span>'; }
  function healthHero(h) {
    var sick = h.problems.length;
    var oldest = h.backups.filter(function (b) { return !b.fresh; }).reduce(function (m, b) { return Math.min(m, b.at); }, Infinity);
    var bad = h.backups.some(function (b) { return b.bad; });
    var v = h.versions, waits = v ? waiting(v) : null;
    var stat = function (label, value, red) { return '<div><div class="lbl">' + label + '</div><div class="big num' + (red ? ' red-on-hero' : '') + '">' + esc(value) + '</div></div>'; };
    return '<div class="hero">' + RING + '<div class="lbl">Status</div><div class="big plan' + (sick ? ' red-on-hero' : '') + '">' + (sick ? sick + ' perlu dilihat' : 'Semua beres') + '</div>' +
      (sick ? '<ul class="issues">' + h.problems.map(function (p) { return '<li>' + esc(p.text) + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="stats" style="--n:4">' + stat('Detak', h.clock.last ? ageTxt(h.clock.last) : '–', h.clock.stopped) +
      stat('Cadangan', oldest === Infinity || !oldest ? '–' : ageTxt(oldest), bad) +
      stat('Salah 24j', h.errors.d1, h.errors.jumped) +
      stat('Tunggu', waits == null ? '–' : waits.length, false) + '</div></div>';
  }
  /** What main has that is not live yet; null when it could not be checked. */
  function waiting(v) {
    if (v.server.waits == null && v.sites.every(function (s) { return s.waits == null; })) return null;
    var out = [];
    if (v.server.waits) out.push('Server');
    v.sites.forEach(function (s) { if (s.waits) out.push('Situs ' + s.key); });
    return out;
  }
  function versionCard(v) {
    if (!v) return '<div class="card"><div class="empty">Tidak bisa dicek.</div></div>';
    var state = function (w) { return w == null ? tag('?', 'mut') : w ? tag('Belum tayang') : tag('Terbaru', 'mut'); };
    var w = waiting(v);
    return '<div class="card kv">' + line('Server', state(v.server.waits), v.server.sha || 'tidak diketahui') +
      v.sites.map(function (s) { return line('Situs ' + s.key, state(s.waits), s.sha ? s.sha + ' · ' + agoTxt(s.at) : 'belum ada stempel'); }).join('') +
      line('Aplikasi Android', v.android ? val('build ' + v.android.code) : tag('?', 'mut'), v.android && v.android.at ? dayOf(v.android.at) : '') +
      line('Menunggu tayang', val(w == null ? 'tidak bisa dicek' : w.length ? w.join(', ') : 'Tidak ada')) + '</div>';
  }
  function useCard(h) {
    var days = h.requests, max = Math.max(1, Math.max.apply(null, days.map(function (d) { return d.calls; })));
    var bars = days.map(function (d, i) {
      var y = Math.max(3, Math.round(d.calls / max * 56));
      return '<rect x="' + (4 + i * 46) + '" y="' + (60 - y) + '" width="36" height="' + y + '" rx="3"' + (i === days.length - 1 ? ' class="now"' : '') + '><title>' + esc(dShort(d.day) + ': ' + d.calls) + '</title></rect>';
    }).join('');
    return '<div class="card pad"><div class="mh2"><span class="b">Permintaan hari ini</span><span class="big num">' + esc(days[days.length - 1].calls.toLocaleString('id-ID')) + '</span></div>' +
      '<svg class="chart" width="100%" height="64" viewBox="0 0 320 60" preserveAspectRatio="none" role="img" aria-label="Permintaan per hari, 7 hari">' + bars + '</svg>' +
      '<div class="split">' + meters(h.capacity) + '</div></div>';
  }
  function appsCard() {
    return '<div class="card kv">' + APPS.map(function (a) {
      return line(a.name, '<span class="dl">' + a.files.map(function (f) { return '<a href="' + esc(f[1]) + '" rel="noopener">' + f[0] + '</a>'; }).join('') + '</span>');
    }).join('') + '</div>';
  }
  function viewHealth() {
    var h = S.health;
    if (!h) return S.err.health ? errBox('health') : skel(4, true);
    var errs = h.errors.rows.length ? h.errors.rows.map(function (r) {
      return line(placeTxt(r.where), '<span class="big num count">' + r.d7 + '</span>', coachTxt(r.tenant) + ' · ' + agoTxt(r.last));
    }).join('') : '<div class="empty">Tidak ada kesalahan.</div>';
    var backups = h.backups.length ? h.backups.map(function (b) {
      return line(coachTxt(b.slug), b.fresh ? val('Baru daftar') : b.bad ? tag(b.at ? ageTxt(b.at) : 'Belum ada', 'bad') : val(agoTxt(b.at)));
    }).join('') : '<div class="empty">Belum ada coach.</div>';
    var clock = line('Tugas 5 menit', h.clock.stopped ? tag('Berhenti', 'bad') : val(agoTxt(h.clock.last))) +
      h.clock.daily.map(function (d) { return line(d.name, d.late ? tag(dShort(d.day), 'bad') : val(dShort(d.day))); }).join('');
    var p = h.push;
    var push = '<div class="card"><div class="cells c3">' + [[p.total.devices, 'Perangkat'], [p.total.sent, 'Terkirim 7 hr'], [p.total.failed, 'Gagal 7 hr']].map(function (x) { return '<div><div class="big num">' + x[0] + '</div><div class="sub">' + x[1] + '</div></div>'; }).join('') + '</div>' +
      p.coaches.map(function (c) { return line(coachTxt(c.slug), c.bad ? tag(c.failed + ' gagal', 'bad') : val(c.sent + ' terkirim' + (c.failed ? ' · ' + c.failed + ' gagal' : '')), c.devices + ' perangkat'); }).join('') + '</div>';
    var alert = '<div class="card"><div class="row">' + tile('mail') + '<span class="grow"><span class="t6">Email peringatan</span><span class="sub ell" style="display:block">' + esc(h.alert.to || 'Email belum diisi') + '</span></span>' +
      help('Satu email bila server berhenti 20 menit, cadangan lebih dari 48 jam, atau kesalahan melonjak.') + sw(h.alert.on, 'health-alert', 'Email peringatan') + '</div></div>';
    return '<div class="cols"><div class="col">' + healthHero(h) + '<div class="h2">Kesalahan 7 hari</div><div class="card kv">' + errs + '</div>' +
      '<div class="h2">Cadangan</div><div class="card kv">' + backups + '</div><div class="h2">Notifikasi</div>' + push + '</div>' +
      '<div class="col"><div class="h2 first">Tugas otomatis</div><div class="card kv">' + clock + '</div><div class="h2">Versi</div>' + versionCard(h.versions) +
      '<div class="h2">Pakai</div>' + useCard(h) + '<div class="h2">Peringatan</div>' + alert + '<div class="h2">Aplikasi saya</div>' + appsCard() + '</div></div>';
  }

  // ── Render ─────────────────────────────────────────────────────────────────────────────────────────────────────
  var lastKey = '';
  function render() {
    if (!tok()) return;
    var active = document.activeElement, aid = active && active.id, caret = aid === 'q' ? active.selectionStart : null;
    frame();
    var html = S.tab === 'home' ? viewHome() : S.tab === 'coach' ? (S.coach ? viewCoach() : viewCoaches()) : S.tab === 'money' ? viewMoney() : S.page === 'health' ? viewHealth() : viewSys();
    var key = S.tab + '|' + S.coach + '|' + S.page;
    $('view').innerHTML = html;
    if (key !== lastKey) { $('main').scrollTop = 0; window.scrollTo(0, 0); lastKey = key; }
    if (aid === 'q' && $('q')) { $('q').focus(); try { $('q').setSelectionRange(caret, caret); } catch (e) { /* type=search */ } }
  }
  function show() {
    var on = !!tok();
    $('login').classList.toggle('hide', on); $('app').classList.toggle('hide', !on);
    if (!on) { closeSheet(true); S.home = S.coaches = S.money = S.sys = S.health = null; S.detail = {}; setTimeout(function () { $('pin').focus(); }, 0); return; }
    render();
  }
  function go(tab, coach, replace, page) {
    S.tab = tab; S.coach = coach || ''; S.page = page || ''; S.sel = ''; S.open = {}; S.allTodo = false;
    var st = { hq: 1, tab: S.tab, coach: S.coach, page: S.page };
    try { if (replace) history.replaceState(st, ''); else history.pushState(st, ''); } catch (e) { /* file:// */ }
    render(); want();
  }
  /** Read what the open screen needs; a copy in memory is shown at once and refreshed in the background. */
  function want() {
    if (S.tab === 'home') { load('home', !!S.home); if (!S.coaches) load('coaches', true); }
    else if (S.tab === 'coach') { if (S.coach) load('coach:' + S.coach, !!S.detail[S.coach]); load('coaches', !!S.coaches); }
    else if (S.tab === 'money') { load('money', !!S.money); if (!S.coaches) load('coaches', true); }
    else if (S.page === 'health') { load('health', !!S.health); if (!S.coaches) load('coaches', true); }
    else { load('sys', !!S.sys); if (!S.coaches) load('coaches', true); }
  }

  // ── Toast ──────────────────────────────────────────────────────────────────────────────────────────────────────
  var tT = 0;
  function toast(t, kind, ms) {
    var el = $('toast'); clearTimeout(tT);
    el.textContent = t; el.className = 'toast show' + (kind ? ' ' + kind : '');
    tT = setTimeout(function () { el.className = 'toast'; }, ms || (kind === 'bad' ? 6000 : 2600));
  }

  // ── Sheet ──────────────────────────────────────────────────────────────────────────────────────────────────────
  var sheetOpen = false, sheetPushed = false, sheetKind = '';
  function openSheet(kind, title, body, after) {
    sheetKind = kind;
    $('sheet-title').textContent = title;
    $('sheet-body').innerHTML = body;
    $('sheet').classList.remove('hide');
    if (!sheetOpen) { sheetOpen = true; try { history.pushState({ hq: 1, tab: S.tab, coach: S.coach, page: S.page, sheet: 1 }, ''); sheetPushed = true; } catch (e) { sheetPushed = false; } }
    if (after) after();
    var f = $('sheet-body').querySelector('input:not([type=hidden]):not([disabled]), select, textarea');
    if (f && window.matchMedia('(min-width: 900px)').matches) f.focus();
  }
  function closeSheet(quiet) {
    if (!sheetOpen) return;
    sheetOpen = false; $('sheet').classList.add('hide');
    if (sheetPushed && !quiet) { sheetPushed = false; try { history.back(); } catch (e) { /* ignore */ } }
    sheetPushed = false;
  }
  /** A refused save opens the same sheet again with what was typed (the DOM was only hidden). */
  function reopenSheet() { if (sheetOpen) return; $('sheet').classList.remove('hide'); sheetOpen = true; try { history.pushState({ hq: 1, tab: S.tab, coach: S.coach, page: S.page, sheet: 1 }, ''); sheetPushed = true; } catch (e) { /* ignore */ } }
  function v(id) { var el = $(id); return el ? el.value.trim() : ''; }
  function on(id) { var el = $(id); return !!el && el.getAttribute('aria-checked') === 'true'; }
  function notifyRow() { return '<div class="card"><div class="row"><span class="grow t6">Beri tahu coach</span>' + sw(true, 'toggle', 'Beri tahu coach', ' id="f-notify"') + '</div></div>'; }
  function acts(main, side) { return '<div class="btns">' + (side || '') + '<button type="button" class="btn primary" data-act="' + main[0] + '">' + esc(main[1]) + '</button></div>'; }

  /** Optimistic save: patch the screen, close the sheet, send; the answer replaces the patch, a refusal undoes it. */
  function save(fn, args, o) {
    o = o || {};
    var snap = { home: S.home, coaches: S.coaches && S.coaches.map(function (c) { return Object.assign({}, c); }), detail: Object.assign({}, S.detail), money: S.money, sys: S.sys, health: S.health };
    var fromSheet = sheetOpen;
    if (o.patch) { try { o.patch(); } catch (e) { /* the server answer fixes it */ } }
    if (fromSheet) closeSheet();
    render();
    if (o.busy) toast(o.busy);
    return call.apply(null, [fn].concat(args)).then(function (d) {
      if (d && d.coach) { var was = S.detail[d.coach.slug]; if (was && was.act && !d.coach.act) { d.coach.act = was.act; d.coach.sum = was.sum; } S.detail[d.coach.slug] = d.coach; mergeRow(d.coach); }
      if (d && d.codes && S.money) S.money.codes = d.codes;
      if (d && d.banners && S.sys) S.sys.banners = d.banners;
      if (o.then) o.then(d);
      render();
      toast(d && d.notice ? d.notice : o.ok || 'Tersimpan.', d && d.notice ? 'bad' : '', d && d.pin ? 20000 : 0);
      refreshAll();
      return d;
    }, function (e) {
      S.home = snap.home; S.coaches = snap.coaches; S.detail = snap.detail; S.money = snap.money; S.sys = snap.sys; S.health = snap.health;
      render();
      if (fromSheet) reopenSheet();
      toast(e.message, 'bad');
      throw e;
    });
  }
  function mergeRow(c) {
    if (!S.coaches) return;
    var i = -1; S.coaches.forEach(function (r, j) { if (r.slug === c.slug) i = j; });
    var keep = {}; ['slug', 'name', 'email', 'source', 'panel', 'tier', 'plan', 'cycle', 'price', 'bill', 'due', 'state', 'days', 'trial', 'free', 'discount', 'clients', 'last', 'since', 'inactive', 'hidden', 'out', 'tag', 'groups', 'cur', 'chat', 'quiet', 'path', 'reward'].forEach(function (k) { keep[k] = c[k]; });
    if (i === -1) S.coaches.push(keep); else S.coaches[i] = keep;
  }
  function todoDrop(slug) { if (S.home) S.home = Object.assign({}, S.home, { todo: S.home.todo.filter(function (t) { return t.slug !== slug; }) }); }
  function patchCoach(slug, fields) {
    if (S.detail[slug]) S.detail[slug] = Object.assign({}, S.detail[slug], fields);
    if (S.coaches) S.coaches = S.coaches.map(function (r) { return r.slug === slug ? Object.assign({}, r, fields) : r; });
  }
  function cur() { var s = S.sel || S.coach; return S.detail[s] || rowOf(s); }
  /** Plan sheets opened from the first screen: the coach's details are read first (a custom plan must not open empty). */
  function pick(slug, fn) {
    if (slug) S.sel = slug;
    var s = S.sel || S.coach;
    if (S.detail[s]) return fn();
    load('coach:' + s).then(function () { if (S.detail[s] && (S.sel || S.coach) === s) fn(); });
  }

  // ── Sheets: forms ──────────────────────────────────────────────────────────────────────────────────────────────
  function sheetPlus() {
    openSheet('plus', 'Tambah', '<div class="card">' +
      '<button type="button" class="row" data-act="add">' + tile('userPlus') + '<span class="grow t">Tambah coach</span>' + chev() + '</button>' +
      '<button type="button" class="row" data-act="bulk">' + tile('chat') + '<span class="grow t">Chat banyak coach</span>' + chev() + '</button>' +
      '<button type="button" class="row" data-act="pay-new">' + tile('receipt') + '<span class="grow t">Catat bayar</span>' + chev() + '</button>' +
      '<button type="button" class="row" data-act="banner">' + tile('megaphone') + '<span class="grow t">Kirim banner</span>' + chev() + '</button>' +
      '<button type="button" class="row" data-act="code">' + tile('ticket') + '<span class="grow t">Buat kode promo</span>' + chev() + '</button></div>');
  }

  function planNote(t) {
    var L = PLANS.limits[t] || {}, p = PLANS.tiers[t] || {};
    var lim = t === 'studio' ? L.coaches + ' coach' : L.clients ? L.clients + ' klien' : 'Tanpa batas';
    return lim + ' · ' + (p.bulanan ? rpShort(p.bulanan) : 'gratis');
  }
  function sheetPlan() {
    var c = cur(), t0 = c.tier === 'lain' ? 'custom' : c.tier, cu = (S.detail[c.slug] || {}).custom || {};
    var tiers = PLANS.order.concat(['custom']);
    var rows = tiers.map(function (t) {
      return '<button type="button" class="row" role="radio" data-act="pick-tier" data-tier="' + t + '" aria-checked="' + (t === t0) + '"><span class="grow"><span class="t">' + esc(t === 'custom' ? 'Custom' : tierName(t)) + '</span><span class="sub">' + esc(t === 'custom' ? 'Atur batas, fitur, harga' : planNote(t)) + '</span></span><span class="radio"></span></button>';
    }).join('');
    var feats = PLANS.features.filter(function (f) { return f !== 'financeBasic'; }).map(function (f) {
      var onF = (cu.features || PLANS.limits.pro.features).indexOf(f) !== -1;
      return '<div class="row"><span class="grow t6">' + esc(PLANS.labels[f] || f) + '</span>' + sw(onF, 'toggle', PLANS.labels[f] || f, ' data-feat="' + f + '"') + '</div>';
    }).join('');
    var body = '<div class="card" role="radiogroup" aria-label="Paket">' + rows + '</div>' +
      '<div id="pl-custom"' + (t0 === 'custom' ? '' : ' hidden') + '><div class="h2">Paket custom</div><div class="form">' + fld('Nama paket', '<input class="in" id="pl-cname" maxlength="40" value="' + esc(cu.name || '') + '" placeholder="Mis. Gym Wellness">') +
      '<div class="grid3">' + fld('Klien', '<input class="in" id="pl-ccl" inputmode="numeric" value="' + esc(cu.clients != null ? cu.clients : '') + '" placeholder="0 = bebas">') + fld('Coach', '<input class="in" id="pl-cco" inputmode="numeric" value="' + esc(cu.coaches || 1) + '">') + fld('Harga', '<input class="in" id="pl-cpr" inputmode="numeric" value="' + esc(cu.price != null ? cu.price : '') + '">') + '</div></div>' +
      '<div class="card" style="margin-top:12px" id="pl-feats">' + feats + '</div></div>' +
      '<div class="form" style="margin-top:14px" id="pl-more"><div class="grid2">' + fld('Siklus', '<select class="in" id="pl-cycle">' + opts([['bulanan', 'Bulanan'], ['tahunan', 'Tahunan (10×)'], ['lifetime', 'Lifetime (36×)']], c.cycle === 'putus' ? 'lifetime' : c.cycle || 'bulanan') + '</select>') +
      fld('Harga', '<input class="in" id="pl-price" inputmode="numeric" placeholder="Harga normal">') + '</div>' + fld('Jatuh tempo', '<input class="in" id="pl-due" type="date" value="' + esc(c.due || '') + '">') + '</div>' +
      '<div style="margin-top:12px">' + notifyRow() + '</div>' + acts(['plan-save', 'Simpan paket']);
    openSheet('plan', 'Ubah paket', body, planSync);
  }
  function planTier() { var b = $('sheet-body').querySelector('[data-act="pick-tier"][aria-checked="true"]'); return b ? b.getAttribute('data-tier') : ''; }
  function planSync() {
    var t = planTier(), cy = v('pl-cycle');
    $('pl-custom').hidden = t !== 'custom';
    $('pl-more').hidden = t === 'free';
    $('pl-price').closest('.fld').hidden = t === 'custom';
    $('pl-due').closest('.fld').hidden = cy === 'lifetime' || t === 'free';
    var p = PLANS.tiers[t];
    $('pl-price').placeholder = p && p[cy] != null ? rp(p[cy]) : 'Harga normal';
  }
  function planSave() {
    var c = cur(), t = planTier();
    if (!t) return toast('Pilih paket.', 'bad');
    var data = { tier: t, cycle: v('pl-cycle') || 'bulanan', price: v('pl-price').replace(/\D/g, ''), due: v('pl-due') };
    if (t === 'custom') {
      data.custom = { name: v('pl-cname'), clients: v('pl-ccl') || '0', coaches: v('pl-cco') || '1', price: v('pl-cpr').replace(/\D/g, ''), features: [].slice.call(document.querySelectorAll('#pl-feats [data-feat]')).filter(function (b) { return b.getAttribute('aria-checked') === 'true'; }).map(function (b) { return b.getAttribute('data-feat'); }) };
      data.price = data.custom.price;
    }
    if (t === 'free' || data.cycle === 'lifetime') data.due = '';
    var name = t === 'custom' ? data.custom.name || 'Custom' : tierName(t);
    save('hqPlanSave', [c.slug, data, on('f-notify')], { patch: function () { patchCoach(c.slug, { plan: name, tier: t === 'custom' ? 'lain' : t, cycle: data.cycle }); }, ok: 'Paket ' + name + ' disimpan.' });
  }

  function sheetPay(slug, at) {
    var c = slug ? (S.detail[slug] || rowOf(slug)) : null, p = null;
    if (at) {
      var src = (S.detail[slug] && S.detail[slug].pays) || [];
      p = src.filter(function (x) { return x.at === at; })[0] || ((S.money && S.money.payments) || []).concat((S.home && S.home.payments) || []).filter(function (x) { return x.at === at && x.slug === slug; })[0];
      if (!p) return toast('Pembayaran tidak ditemukan. Muat ulang.', 'bad');
    }
    var coaches = (S.coaches || []).filter(function (r) { return !r.out; }).map(function (r) { return [r.slug, r.name]; });
    if (!coaches.length && slug) coaches = [[slug, c ? c.name : slug]];
    var amount = p ? p.amount : c && c.bill ? c.bill : '';
    var body = '<div class="form">' + fld('Coach', '<select class="in" id="py-slug"' + (p ? ' disabled' : '') + '>' + (slug ? '' : '<option value="">Pilih coach</option>') + opts(coaches, slug || '') + '</select>') +
      fld('Jumlah', '<input class="in num" id="py-amount" inputmode="numeric" value="' + esc(amount ? Number(amount).toLocaleString('id-ID') : '') + '" placeholder="Rp">') +
      '<div class="grid2">' + fld('Tanggal', '<input class="in" id="py-date" type="date" value="' + esc(p ? p.date : todayWib()) + '">') + fld('Cara', '<select class="in" id="py-method">' + opts([['transfer', 'Transfer'], ['qris', 'QRIS'], ['tunai', 'Tunai']], p ? p.method || 'transfer' : 'transfer') + '</select>') + '</div>' +
      (p ? '' : '<div class="grid2">' + fld('Jenis', '<select class="in" id="py-kind">' + opts([['langganan', 'Langganan'], ['setup', 'Biaya setup'], ['lifetime', 'Lifetime']], 'langganan') + '</select>') + fld('Kode promo', '<input class="in" id="py-code" maxlength="20" autocapitalize="characters" placeholder="Opsional">') + '</div>') +
      fld('Catatan', '<input class="in" id="py-note" maxlength="120" value="' + esc(p ? p.note || '' : '') + '" placeholder="Opsional">') + '</div>' +
      (p ? '' : '<div style="margin-top:12px">' + notifyRow() + '</div>') +
      acts(['pay-save', 'Simpan'], p ? '<button type="button" class="btn danger" data-act="pay-del">Hapus</button>' : '');
    openSheet('pay', p ? 'Ubah pembayaran' : 'Catat bayar', body + '<input type="hidden" id="py-at" value="' + esc(p ? p.at : '') + '"><input type="hidden" id="py-slug0" value="' + esc(slug || '') + '">');
  }
  function paySave() {
    var slug = v('py-slug') || v('py-slug0'), at = v('py-at');
    if (!slug) return toast('Pilih coach.', 'bad');
    var amount = Number(v('py-amount').replace(/\D/g, '')) || 0;
    var data = { amount: amount, date: v('py-date'), method: v('py-method'), note: v('py-note') };
    if (at) data.at = at; else { data.kind = v('py-kind') || 'langganan'; data.code = v('py-code').toUpperCase(); }
    var row = { slug: slug, name: nameOf(slug), at: at || 'tmp-' + Date.now(), date: data.date, amount: amount, kind: data.kind || 'langganan', method: data.method, note: data.note };
    save('hqPaySave', [slug, data, !at && on('f-notify')], {
      patch: function () {
        if (S.detail[slug]) { var d = Object.assign({}, S.detail[slug]); d.pays = at ? d.pays.map(function (x) { return x.at === at ? Object.assign({}, x, row) : x; }) : [row].concat(d.pays); S.detail[slug] = d; }
        if (S.money && !at) S.money = Object.assign({}, S.money, { payments: [row].concat(S.money.payments), in: S.money.in + (String(data.date).slice(0, 7) === S.money.month ? amount : 0) });
      },
      ok: at ? 'Pembayaran diubah.' : 'Bayar ' + rp(amount) + ' dicatat.',
    });
  }
  function payDel() {
    var slug = v('py-slug0') || v('py-slug'), at = v('py-at');
    save('hqPayDelete', [slug, at], {
      patch: function () {
        if (S.detail[slug]) S.detail[slug] = Object.assign({}, S.detail[slug], { pays: S.detail[slug].pays.filter(function (x) { return x.at !== at; }) });
        if (S.money) S.money = Object.assign({}, S.money, { payments: S.money.payments.filter(function (x) { return x.at !== at; }) });
      }, ok: 'Pembayaran dihapus.',
    });
  }

  var proofCur = null;
  function sheetProof(slug, id) {
    var list = (S.money && S.money.proofs) || (S.home ? S.home.todo.filter(function (t) { return t.kind === 'bukti'; }).map(function (t) { return { slug: t.slug, id: t.id, tier: t.tier, cycle: t.cycle, amount: t.amount, at: t.at, name: tierName(t.tier) }; }) : []);
    var r = list.filter(function (x) { return x.slug === slug && String(x.id) === String(id); })[0];
    if (!r) return toast('Bukti ini sudah diputus. Muat ulang.', 'bad');
    proofCur = r;
    var kv = function (k, val) { return '<div class="row"><span class="grow sub">' + esc(k) + '</span><b class="num">' + esc(val) + '</b></div>'; };
    openSheet('proof', 'Bukti bayar', '<div id="pf-img"><div class="proof-ph">Memuat foto…</div></div><div class="card kv" style="margin-top:12px">' + kv('Coach', nameOf(r.slug)) + kv('Paket', (r.name || tierName(r.tier)) + ' · ' + (CYCLE[r.cycle] || r.cycle).toLowerCase()) + kv('Jumlah', rp(r.amount, r.cur)) + kv('Dikirim', dLong(String(r.at).slice(0, 10))) + '</div>' +
      '<div class="form" style="margin-top:12px">' + fld('Alasan bila ditolak', '<input class="in" id="pf-note" maxlength="200" placeholder="Mis. nominal kurang">') + '</div>' +
      '<div class="btns"><button type="button" class="btn ghost" data-act="proof-no">Tolak</button><button type="button" class="btn primary" data-act="proof-ok">Konfirmasi</button></div>');
    call('hqProof', slug).then(function (p) {
      if (proofCur !== r || !$('pf-img')) return;
      var ok = p && p.dataUrl && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.dataUrl);
      $('pf-img').innerHTML = ok ? '<img class="proof-img" alt="Foto bukti bayar" src="' + p.dataUrl + '">' : '<div class="proof-ph">' + esc((p && p.error) || 'Foto bukti tidak ada.') + '</div>';
    }, function (e) { if (proofCur === r && $('pf-img')) $('pf-img').innerHTML = '<div class="proof-ph bad">' + esc(e.message) + '</div>'; });
  }
  function proofDecide(ok) {
    var r = proofCur, note = v('pf-note');
    if (!r) return;
    if (!ok && !note) { toast('Tulis alasan penolakan.', 'bad'); $('pf-note').focus(); return; }
    var drop = function () {
      if (S.money) S.money = Object.assign({}, S.money, { proofs: S.money.proofs.filter(function (x) { return x !== r && !(x.slug === r.slug && x.id === r.id); }) });
      if (S.home) S.home = Object.assign({}, S.home, { todo: S.home.todo.filter(function (t) { return !(t.kind === 'bukti' && t.slug === r.slug && String(t.id) === String(r.id)); }) });
    };
    save('hqProofDecide', [r.slug, r.id, ok, note, false], { patch: drop, ok: ok ? 'Lunas. Paket dikirim ke coach.' : 'Bukti ditolak. Coach melihat alasannya.' });
  }

  function sheetBanner() {
    var TG = [['all', 'Semua coach'], ['free', 'Free'], ['trial', 'Trial'], ['paid', 'Bayar']];
    openSheet('banner', 'Banner', '<div class="form">' + fld('Untuk', '<select class="in" id="bn-target">' + opts(TG, 'all') + '</select>') +
      fld('Pesan', '<textarea class="in" id="bn-text" rows="3" maxlength="160" placeholder="Mis. Malam ini 22:00 ada perawatan 15 menit."></textarea>') +
      fld('Tampil sampai', '<input class="in" id="bn-until" type="date" min="' + todayWib() + '">') + '</div>' +
      '<div class="preview" id="bn-prev" hidden></div>' + acts(['banner-save', 'Kirim banner']));
  }
  function bannerSave() {
    var data = { text: v('bn-text'), target: v('bn-target'), until: v('bn-until') };
    if (!data.text) return toast('Tulis pesan banner.', 'bad');
    save('hqBannerSave', [data], { patch: function () { if (S.sys) S.sys = Object.assign({}, S.sys, { banners: [{ id: 0, text: data.text, target: data.target, until: data.until }] }); }, ok: 'Banner tampil di panel coach.' });
  }

  function slugify(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/--+/g, '-').slice(0, 30); }
  function sheetAdd() {
    var starts = [['trial', 'Pro trial 14 hari']].concat(PLANS.order.map(function (t) { return [t, tierName(t)]; }));
    openSheet('add', 'Tambah coach', '<div class="form">' + fld('Nama', '<input class="in" id="ad-name" maxlength="60" placeholder="Nama coach atau usaha" autocomplete="off">') +
      fld('Alamat', '<div class="prefix"><span>app.xnkcoach.id/</span><input id="ad-slug" maxlength="30" autocapitalize="none" autocomplete="off" spellcheck="false" aria-label="Alamat"></div>') +
      fld('Email', '<input class="in" id="ad-email" type="email" maxlength="120" placeholder="coach@email.com" autocomplete="off">') +
      fld('Paket awal', '<select class="in" id="ad-start">' + opts(starts, 'trial') + '</select>') + '</div>' + acts(['add-save', 'Buat akun']));
  }
  function addSave() {
    var data = { name: v('ad-name'), slug: v('ad-slug').toLowerCase(), email: v('ad-email'), start: v('ad-start') };
    if (!data.name || !data.slug || !data.email) return toast('Isi nama, alamat dan email.', 'bad');
    save('hqCoachAdd', [data], {
      busy: 'Membuat akun ' + data.name + '…',
      patch: function () { if (S.coaches) S.coaches = S.coaches.concat([{ slug: data.slug, name: data.name, email: data.email, plan: data.start === 'trial' ? 'Pro trial' : tierName(data.start), tier: data.start === 'trial' ? 'free' : data.start, clients: { used: 0, max: 0 }, since: new Date().toISOString(), tag: data.start === 'trial' ? 'trial' : 'aktif', groups: [], last: '' }]); },
      then: function (d) { if (d && d.coach) go('coach', d.coach.slug); },
      ok: 'Akun dibuat. PIN dikirim ke email coach.',
    });
  }
  function sheetEdit() {
    var c = cur();
    openSheet('edit', 'Ubah data coach', '<div class="form">' + fld('Nama', '<input class="in" id="ed-name" maxlength="60" value="' + esc(c.name) + '">') + fld('Email', '<input class="in" id="ed-email" type="email" maxlength="120" value="' + esc(c.email) + '">') + '</div>' + acts(['edit-save', 'Simpan']));
  }
  function editSave() {
    var c = cur(), data = { name: v('ed-name'), email: v('ed-email') };
    save('hqCoachEdit', [c.slug, data], { patch: function () { patchCoach(c.slug, data); }, ok: 'Data coach disimpan.' });
  }

  function sheetFree() {
    var c = cur(), d = S.detail[c.slug] || {}, f = c.free;
    var tiers = PLANS.order.filter(function (t) { return t !== 'free'; }).map(function (t) { return [t, tierName(t)]; });
    if (d.custom) tiers.push(['custom', d.custom.name || 'Custom']);
    var t0 = f ? f.tier : c.tier === 'lain' ? 'custom' : PLANS.tiers[c.tier] && c.tier !== 'free' ? c.tier : 'pro30';
    var body = '<div class="form">' + fld('Paket gratis', '<select class="in" id="fr-tier">' + opts(tiers, t0) + '</select>') +
      fld('Lama', '<select class="in" id="fr-months">' + opts([['1', '1 bulan'], ['3', '3 bulan'], ['6', '6 bulan'], ['12', '1 tahun'], ['0', 'Selamanya']], '3') + '</select>') +
      fld('Setelah habis', '<select class="in" id="fr-after">' + opts([['free', 'Kembali ke Free'], ['bill', 'Tagih paket ini'], ['tier', 'Ganti ke paket lain']], f ? f.after : 'free') + '</select>') +
      '<div id="fr-at-wrap" hidden>' + fld('Paket sesudahnya', '<select class="in" id="fr-at">' + opts(tiers, f && f.afterTier || 'starter') + '</select>') + '</div>' +
      fld('Alasan', '<input class="in" id="fr-reason" maxlength="120" placeholder="Opsional, hanya terlihat di HQ">') + '</div>' +
      '<div style="margin-top:12px">' + notifyRow() + '</div>' +
      acts(['free-save', f ? 'Ganti akses gratis' : 'Beri akses gratis'], f ? '<button type="button" class="btn danger" data-act="free-stop">Cabut</button>' : '');
    openSheet('free', 'Akses gratis', body, freeSync);
  }
  function freeSync() { var m = v('fr-months'); $('fr-after').closest('.fld').hidden = m === '0'; $('fr-at-wrap').hidden = m === '0' || v('fr-after') !== 'tier'; }
  function freeSave() {
    var c = cur(), data = { tier: v('fr-tier'), months: Number(v('fr-months')), after: v('fr-after'), afterTier: v('fr-at'), reason: v('fr-reason') };
    var name = data.tier === 'custom' ? 'Custom' : tierName(data.tier);
    save('hqFreeSave', [c.slug, data, on('f-notify')], { patch: function () { patchCoach(c.slug, { free: { tier: data.tier, name: name, until: '', after: data.after }, tag: 'gratis' }); }, ok: 'Akses gratis ' + name + ' diberikan.' });
  }
  function freeStop() { var c = cur(); save('hqFreeStop', [c.slug, on('f-notify')], { patch: function () { patchCoach(c.slug, { free: null }); }, ok: 'Akses gratis dicabut.' }); }

  function sheetDisc() {
    var c = cur(), d = c.discount, base = discBase(c);
    var body = '<div class="form"><div class="grid2">' + fld('Jenis', '<select class="in" id="ds-kind">' + opts([['pct', 'Persen'], ['rp', 'Rupiah']], d ? d.kind : 'pct') + '</select>') +
      fld('Nilai', '<input class="in num" id="ds-value" inputmode="numeric" value="' + esc(d ? d.value : '') + '" placeholder="20">') + '</div>' +
      fld('Berlaku', '<select class="in" id="ds-bills">' + opts([['1', '1 tagihan'], ['3', '3 tagihan'], ['6', '6 tagihan'], ['12', '12 tagihan'], ['', 'Selamanya']], d ? (d.bills == null ? '' : d.bills) : '3') + '</select>') + '</div>' +
      '<div class="card kv" style="margin-top:12px"><div class="row"><span class="grow sub">' + (c.price ? 'Harga normal' : 'Contoh, ' + esc(tierName('pro30'))) + '</span><span class="num" style="text-decoration:line-through;color:var(--muted)">' + esc(rp(base)) + '</span></div><div class="row"><span class="grow sub">Bayar</span><b class="big num" style="font-size:1.375rem" id="ds-out">' + esc(rp(base)) + '</b></div></div>' +
      '<div style="margin-top:12px">' + notifyRow() + '</div>' +
      acts(['disc-save', 'Simpan diskon'], d ? '<button type="button" class="btn danger" data-act="disc-stop">Hapus</button>' : '');
    openSheet('disc', 'Diskon', body, discSync);
  }
  /** A Free coach has no price yet: show the discount on Pro 30. */
  function discBase(c) { return Number(c.price) || (PLANS.tiers.pro30 || {}).bulanan || 0; }
  function discSync() {
    var c = cur(), k = v('ds-kind'), val = Number(v('ds-value').replace(/\D/g, '')) || 0, p = discBase(c);
    var cut = Math.min(p, k === 'pct' ? Math.round(p * Math.min(100, val) / 100) : val);
    if ($('ds-out')) $('ds-out').textContent = rp(Math.max(0, p - cut));
  }
  function discSave() {
    var c = cur(), data = { kind: v('ds-kind'), value: v('ds-value').replace(/\D/g, ''), bills: v('ds-bills') ? Number(v('ds-bills')) : null };
    save('hqDiscSave', [c.slug, data, on('f-notify')], { patch: function () { patchCoach(c.slug, { discount: { kind: data.kind, value: Number(data.value), bills: data.bills, left: data.bills } }); }, ok: 'Diskon disimpan.' });
  }
  function discStop() { var c = cur(); save('hqDiscStop', [c.slug, on('f-notify')], { patch: function () { patchCoach(c.slug, { discount: null }); }, ok: 'Diskon dihapus.' }); }

  function sheetTrial() {
    var c = cur(), ch = [['7', 'Tambah 7 hari'], ['14', 'Tambah 14 hari'], ['30', 'Tambah 30 hari']];
    if (c.trial) ch.push(['end', 'Akhiri sekarang']);
    openSheet('trial', 'Trial', '<div class="card kv"><div class="row"><span class="grow sub">Sekarang</span><b>' + esc(c.trial ? 'Pro · habis ' + dLong(c.trial) : 'Tidak ada trial') + '</b></div></div>' +
      '<div class="form" style="margin-top:12px">' + fld('Ubah', '<select class="in" id="tr-do">' + opts(ch, '7') + '</select>') + '</div><div style="margin-top:12px">' + notifyRow() + '</div>' + acts(['trial-save', 'Simpan trial']));
  }
  function trialSave() {
    var c = cur(), d = v('tr-do'), data = d === 'end' ? { end: true } : { add: Number(d) };
    save('hqTrialSave', [c.slug, data, on('f-notify')], { patch: function () { if (d === 'end') patchCoach(c.slug, { trial: '', tag: 'free', plan: 'Free' }); }, ok: d === 'end' ? 'Trial diakhiri.' : 'Trial ditambah ' + d + ' hari.' });
  }

  function sheetCode(code) {
    var list = (S.money && S.money.codes) || (S.home && S.home.codes) || [], k = code ? list.filter(function (x) { return x.code === code; })[0] : null;
    var pl = [['', 'Semua berbayar']].concat(['starter', 'pro30', 'pro', 'studio'].map(function (t) { return [t, tierName(t)]; })).concat([['custom', 'Custom']]);
    var body = '<div class="form">' + fld('Kode', '<input class="in" id="cd-code" maxlength="20" autocapitalize="characters" autocomplete="off" spellcheck="false" style="text-transform:uppercase;font-weight:700;letter-spacing:.04em" value="' + esc(k ? k.code : '') + '"' + (k ? ' readonly' : '') + ' placeholder="FOUNDING20">') +
      '<div class="grid2">' + fld('Jenis', '<select class="in" id="cd-kind">' + opts([['pct', 'Persen'], ['rp', 'Rupiah'], ['months', 'Bulan gratis']], k ? k.kind : 'pct') + '</select>') + fld('Nilai', '<input class="in num" id="cd-value" inputmode="numeric" value="' + esc(k ? k.value : '') + '" placeholder="20">') + '</div>' +
      '<div class="grid2">' + fld('Berlaku', '<select class="in" id="cd-bills">' + opts([['1', '1 tagihan'], ['3', '3 tagihan'], ['6', '6 tagihan'], ['', 'Selamanya']], k ? (k.bills == null ? '' : k.bills) : '1') + '</select>') + fld('Batas pakai', '<input class="in num" id="cd-max" inputmode="numeric" value="' + esc(k && k.maxUses ? k.maxUses : '') + '" placeholder="Bebas">') + '</div>' +
      '<div class="grid2">' + fld('Paket', '<select class="in" id="cd-plan">' + opts(pl, k && k.plans.length === 1 ? k.plans[0] : '') + '</select>') + fld('Sampai', '<input class="in" id="cd-until" type="date" value="' + esc(k ? k.until : '') + '">') + '</div></div>' +
      '<div class="card" style="margin-top:12px"><div class="row"><span class="grow t6">Kode aktif</span>' + sw(k ? k.on : true, 'toggle', 'Kode aktif', ' id="cd-on"') + '</div></div>' +
      acts(['code-save', 'Simpan kode'], k ? '<button type="button" class="btn danger" data-act="code-del" data-code="' + esc(k.code) + '">Hapus</button>' : '');
    openSheet('code', 'Kode promo', body, codeSync);
  }
  function codeSync() { if ($('cd-bills')) $('cd-bills').closest('.fld').hidden = v('cd-kind') === 'months'; }
  function codeSave() {
    var data = { code: v('cd-code').toUpperCase(), kind: v('cd-kind'), value: v('cd-value').replace(/\D/g, ''), bills: v('cd-bills') ? Number(v('cd-bills')) : null, maxUses: v('cd-max') ? Number(v('cd-max').replace(/\D/g, '')) : null, plans: v('cd-plan') ? [v('cd-plan')] : [], until: v('cd-until'), on: on('cd-on') };
    var row = { code: data.code, kind: data.kind, value: Number(data.value), bills: data.bills, maxUses: data.maxUses, plans: data.plans, until: data.until, on: data.on, uses: 0 };
    var put = function (list) { var had = false; list = (list || []).map(function (x) { if (x.code === row.code) { had = true; return Object.assign({}, x, row, { uses: x.uses }); } return x; }); return had ? list : [row].concat(list); };
    save('hqCodeSave', [data], { patch: function () { if (S.money) S.money = Object.assign({}, S.money, { codes: put(S.money.codes) }); if (S.home) S.home = Object.assign({}, S.home, { codes: put(S.home.codes) }); }, ok: 'Kode ' + data.code + ' disimpan.' });
  }
  function codeDel(code) {
    save('hqCodeDelete', [code], { patch: function () { var drop = function (l) { return (l || []).filter(function (x) { return x.code !== code; }); }; if (S.money) S.money = Object.assign({}, S.money, { codes: drop(S.money.codes) }); if (S.home) S.home = Object.assign({}, S.home, { codes: drop(S.home.codes) }); }, ok: 'Kode ' + code + ' dihapus.' });
  }
  function sheetCodeApply() {
    openSheet('code-apply', 'Pakai kode promo', '<div class="form">' + fld('Kode', '<input class="in" id="ca-code" maxlength="20" autocapitalize="characters" autocomplete="off" spellcheck="false" style="text-transform:uppercase;font-weight:700;letter-spacing:.04em" placeholder="FOUNDING20">') + '</div>' +
      '<div style="margin-top:12px">' + notifyRow() + '</div>' + acts(['code-apply-save', 'Pakai kode']));
  }
  function codeApplySave() { var c = cur(), code = v('ca-code').toUpperCase(); if (!code) return toast('Isi kode.', 'bad'); save('hqCodeApply', [c.slug, code, on('f-notify')], { ok: 'Kode ' + code + ' dipakai.' }); }

  function sheetConfirm(kind, title, text, btn, danger) {
    openSheet(kind, title, '<div class="card pad" style="font-size:.9375rem;line-height:1.5">' + esc(text) + '</div>' + (kind === 'pin' ? '' : '<div style="margin-top:12px">' + notifyRow() + '</div>') +
      '<div class="btns"><button type="button" class="btn ' + (danger ? 'danger-fill' : 'primary') + '" data-act="' + kind + '-go">' + esc(btn) + '</button></div>');
  }
  function sheetLogoutAll() {
    openSheet('logout-all', 'Keluar di semua perangkat', '<div class="card pad" style="font-size:.9375rem;line-height:1.5">HQ dan Konten keluar di semua HP dan laptop, termasuk perangkat ini. Masuk lagi dengan PIN.</div>' +
      '<div class="btns"><button type="button" class="btn danger-fill" data-act="logout-all-go">Keluar semua</button></div>');
  }
  function sheetClose() {
    var c = cur();
    openSheet('close-acc', 'Tutup akun', '<div class="card pad" style="font-size:.9375rem;line-height:1.5">Akun jadi baca saja, backup akhir dibuat. Data dihapus otomatis hari ke-30.</div>' +
      '<div class="form" style="margin-top:12px">' + fld('Ketik <b>' + esc(c.slug) + '</b> untuk lanjut', '<input class="in" id="cl-confirm" autocomplete="off" autocapitalize="none" spellcheck="false">') + '</div>' +
      '<div class="btns"><button type="button" class="btn danger-fill" data-act="close-go" disabled id="cl-go">Tutup akun ' + esc(c.name) + '</button></div>');
  }
  function sheetPayInfo() {
    var pi = (S.sys && S.sys.payInfo) || {}, pu = (S.sys && S.sys.payUsd) || {};
    openSheet('payinfo', 'Rekening & QRIS', '<div class="form"><div class="grid2">' + fld('Bank', '<input class="in" id="pi-bank" maxlength="40" value="' + esc(pi.bank || '') + '" placeholder="BRI">') + fld('Nomor rekening', '<input class="in num" id="pi-acc" inputmode="numeric" maxlength="40" value="' + esc(pi.account || '') + '">') + '</div>' +
      fld('Atas nama', '<input class="in" id="pi-holder" maxlength="80" value="' + esc(pi.holder || '') + '">') + fld('Link gambar QRIS', '<input class="in" id="pi-qris" type="url" maxlength="400" value="' + esc(pi.qris || '') + '" placeholder="https://… (opsional)">') +
      // Phase AM: coaches abroad pay in dollars to the same account by international transfer (Zan 25 Dec: SWIFT, no PayPal/Wise).
      fld('Kode SWIFT (coach luar negeri)', '<input class="in" id="pi-swift" maxlength="11" autocapitalize="characters" spellcheck="false" value="' + esc(pu.swift || '') + '" placeholder="BRINIDJA">') + '</div>' + acts(['payinfo-save', 'Simpan']));
  }
  function payInfoSave() {
    var pu = (S.sys && S.sys.payUsd) || {};
    var data = { bank: v('pi-bank'), account: v('pi-acc'), holder: v('pi-holder'), qris: v('pi-qris'), paypal: pu.paypal || '', wise: pu.wise || '', swift: v('pi-swift').toUpperCase() };
    save('pusatPayInfoSave', [data], { patch: function () { if (S.sys) S.sys = Object.assign({}, S.sys, { payInfo: data, payUsd: { paypal: data.paypal, wise: data.wise, swift: data.swift } }); }, then: function () { load('sys', true); }, ok: 'Rekening disimpan dan dikirim ke coach.' });
  }

  // ── Chat with coaches (T-3670): the text is filled here, WhatsApp opens through a wa.me link, the owner sends it ─
  var OWN = 'Halo Coach {nama}, saya Zan dari XNK.\n';
  var DATA = [['nama', 'Nama coach'], ['paket', 'Paket'], ['tanggal', 'Tanggal habis / jatuh tempo'], ['jumlah', 'Jumlah tagihan'], ['klien', 'Klien latihan'], ['batas', 'Batas klien'], ['alamat', 'Alamat panel'], ['sesi', 'Sesi selesai'], ['kabar', 'Kabar (diisi saat kirim)']];
  function tplOf(key) { return S.chat.filter(function (t) { return t.key === key; })[0] || null; }
  function tplOpts(sel) { return opts([['', 'Tulis sendiri']].concat(S.chat.map(function (t) { return [t.key, t.name]; })), sel); }
  function quietDays(c) { return c.quiet == null ? null : c.quiet; }
  function chatVals(c, key) {
    var k = c.chat || {}, cl = c.clients || {}, first = String(k.name || c.name || '').replace(/^\s*coach\s+/i, '').trim().split(/\s+/)[0] || '';
    var free = c.free ? c.free.until : c.trial, due = c.free || c.trial || !c.bill ? '' : c.due;
    var date = key === 'trial' ? free : key === 'tempo' || key === 'telat' ? due : free || due;   // never call a bill date a trial end
    return { nama: first, paket: String(c.plan || '').replace(/ trial$/i, ''), tanggal: date ? dShort(date) : '', jumlah: due ? rp(c.bill, c.cur) : '', klien: cl.used == null ? '' : String(cl.used), batas: cl.max ? String(cl.max) : '', alamat: k.url || '', sesi: c.path && c.path.sessions ? String(c.path.sessions) : '' };
  }
  /** Fills {…}; a line that needs a value this coach does not have is left out. {kabar} stays: it is typed by hand. */
  function fillTpl(text, c, key) {
    var val = chatVals(c, key);
    return String(text).split('\n').map(function (line) {
      var miss = false, out = line.replace(/\{([a-z]+)\}/g, function (m, f) { if (!(f in val)) return m; if (!val[f]) miss = true; return val[f]; });
      return miss ? null : out;
    }).filter(function (l) { return l !== null; }).join('\n').trim();
  }
  function waUrl(c, text) { return 'https://wa.me/' + c.chat.wa + '?text=' + encodeURIComponent(text); }
  function gaps(text) { return /\{[^{}]*\}/.test(text); }
  /** Values only the builder needs: unused features, the next plan up, discount and invite link. '' = the sentence is not offered. */
  function bitVals(c) {
    var d = S.detail[c.slug] || {}, un = d.act ? d.act.use.filter(function (u) { return !u.days; }).slice(0, 2).map(function (u) { return u.name; }) : [];
    var i = PLANS.order.indexOf(c.tier), up = c.cur !== 'USD' && !c.free && i !== -1 && i < 3 ? (c.tier === 'free' ? 'pro30' : PLANS.order[i + 1]) : '', L = PLANS.limits[up] || {}, D = c.discount;
    return { fitur: un.join(' dan '), saran: up ? tierName(up) : '', harga: up ? rp(PLANS.tiers[up].bulanan) : '', isi: !up ? '' : L.clients ? 'sampai ' + L.clients + ' klien' : 'klien tanpa batas',
      diskon: D ? (D.kind === 'pct' ? D.value + '%' : rp(D.value)) + (D.bills == null ? '' : ' untuk ' + (D.left == null ? D.bills : D.left) + ' tagihan') : '', undangan: c.reward ? 'https://xnkcoach.id/daftar?ajak=' + c.slug : '' };
  }
  function bitText(b, c) {
    var val = Object.assign(chatVals(c, ''), bitVals(c)), miss = false;
    var out = b.text.replace(/\{([a-z]+)\}/g, function (m, f) { if (!val[f]) miss = true; return val[f]; });
    return miss ? '' : out;
  }
  function bitsHtml(c) {
    var text = $('ch-text').value;
    return S.bits.map(function (b) { var t = bitText(b, c); return t ? '<div class="row"><span class="grow t6">' + esc(b.name) + '</span>' + sw(text.indexOf(t) !== -1, 'bit', b.name, ' data-k="' + esc(b.key) + '"') + '</div>' : ''; }).join('');
  }
  /** On = the sentence goes in above the last line (the friendly close); off = it is taken out again. Typed text stays. */
  function bitToggle(key) {
    var c = rowOf(chatSlug), b = S.bits.filter(function (x) { return x.key === key; })[0], t = b && c && bitText(b, c), el = $('ch-text');
    if (!t) return;
    var lines = el.value.replace(/\s+$/, '').split('\n'), i = lines.indexOf(t);
    if (i !== -1) lines.splice(i, 1);
    else if (el.value.indexOf(t) !== -1) lines = el.value.replace(t, '').replace(/ {2,}/g, ' ').split('\n');
    else lines.splice(lines.length > 2 ? lines.length - 1 : lines.length, 0, t);
    el.value = lines.join('\n'); chatSync();
    var nb = $('ch-bits').querySelector('[data-k="' + key + '"]'); if (nb) nb.focus({ preventScroll: true });
  }
  function pickTpl(c) {
    var q = quietDays(c), age = (Date.now() - new Date(c.since).getTime()) / 864e5;
    return c.tag === 'telat' ? 'telat' : c.tag === 'penuh' ? 'penuh' : age <= 3 ? 'halo' : c.path && c.path.step === 'mulai' && c.tier === 'free' && !c.free ? 'siap' : c.trial ? 'trial' : c.due && c.days != null && c.days <= 7 ? 'tempo' : q != null && q >= 7 ? 'sepi' : '';
  }
  var chatSlug = '';
  function sheetChat(slug, key) {
    var c = rowOf(slug) || S.detail[slug];
    if (!c || !S.coaches) return toast('Data coach belum siap. Coba lagi sebentar.', 'bad');
    if (key == null) key = pickTpl(c);
    chatSlug = slug;
    var wa = c.chat && c.chat.wa;
    openSheet('chat', 'Chat ' + c.name, '<div class="form">' + fld('Template', '<select class="in" id="ch-tpl">' + tplOpts(key) + '</select>') +
      fld('Pesan', '<textarea class="in msg" id="ch-text" maxlength="1500"></textarea>') + '</div><p class="err" id="ch-err"></p><div class="h2">Tambah kalimat</div><div class="card tight" id="ch-bits"></div>' +
      '<div class="btns stick"><a class="btn primary" id="ch-go" data-act="chat-go" target="_blank" rel="noopener">' + icon('chat') + 'Buka WhatsApp</a></div>' + (wa ? '' : '<p class="err">Nomor WhatsApp coach ini belum ada.</p>'), chatFill);
    if (!S.detail[slug]) load('coach:' + slug, true).then(function () { if (sheetOpen && sheetKind === 'chat' && chatSlug === slug) $('ch-bits').innerHTML = bitsHtml(rowOf(slug)); });   // the unused features
  }
  function chatFill() {
    var c = rowOf(chatSlug), t = tplOf(v('ch-tpl'));
    $('ch-text').value = fillTpl(t ? t.text : OWN, c, t && t.key); chatSync();
  }
  function chatSync() {
    var c = rowOf(chatSlug), text = $('ch-text').value, bad = gaps(text), ok = !!(c && c.chat && c.chat.wa && text.trim()) && !bad, a = $('ch-go');
    $('ch-bits').innerHTML = c ? bitsHtml(c) : '';
    $('ch-err').textContent = bad ? 'Isi dulu bagian ' + text.match(/\{[^{}]*\}/)[0] : '';
    a.classList.toggle('off', !ok); a.setAttribute('aria-disabled', String(!ok));
    if (ok) a.href = waUrl(c, text); else a.removeAttribute('href');
  }
  function logChat(slug, key) {
    var t = tplOf(key);
    call('hqChatLog', slug, t ? t.name : '').then(function () { if (S.detail[slug]) load('coach:' + slug, true); }, function () { /* the chat itself still opened */ });
  }

  // Private notes (never shown to the coach); a note with a day comes back in "Perlu tindakan" on that day.
  /** Pemakaian (T-3673): 8 weeks of one number, picked above; then the features. */
  var ACT = [['ses', 'Sesi selesai'], ['lat', 'Latihan'], ['klien', 'Klien latihan']];
  function actRows(a) {
    var k = S.act || 'ses', max = Math.max.apply(null, a.weeks.map(function (w) { return w[k]; }).concat(1)), last = a.weeks[7];
    var bars = a.weeks.map(function (w, i) {
      return '<div' + (i === 7 ? ' class="now"' : '') + '><b class="num">' + w[k] + '</b><i style="height:' + Math.max(3, Math.round(w[k] / max * 72)) + 'px"></i><span>' + esc(dShort(w.from).split(' ')[0]) + '</span></div>';
    }).join('');
    return '<div class="cells c3 pick" role="group" aria-label="Pemakaian 7 hari terakhir">' + ACT.map(function (x) {
      return '<button type="button" data-act="act" data-k="' + x[0] + '" aria-pressed="' + (x[0] === k) + '"><span class="big num">' + last[x[0]] + '</span><span class="sub">' + x[1] + '</span></button>';
    }).join('') + '</div><div class="weeks" aria-label="8 minggu">' + bars + '</div>' +
      '<div class="row feats-h"><span class="sub">Fitur, ' + (a.since ? 'sejak ' + esc(dShort(a.since)) : '30 hari') + '</span></div><div class="feats">' + a.use.map(function (u) {
        return '<div><span>' + esc(u.name) + '</span><span class="' + (u.days ? 'num b' : 'sub') + '">' + (u.days ? u.days + ' hari' : 'Belum') + '</span></div>';
      }).join('') + '</div>';
  }
  function noteRows(c) {
    var t = todayWib();
    return (c.notes || []).map(function (n) {
      var due = n.follow && !n.done;
      return '<button type="button" class="row" data-act="note" data-slug="' + esc(c.slug) + '" data-id="' + n.id + '"><span class="grow"><span class="t6" style="white-space:pre-line;overflow-wrap:anywhere">' + esc(n.text) + '</span><span class="sub">' + esc(dShort(new Date(new Date(n.at).getTime() + 7 * 3600e3).toISOString().slice(0, 10))) + '</span></span>' + (due ? '<span class="tag' + (n.follow < t ? ' bad' : '') + '">' + esc(n.follow === t ? 'Hari ini' : dShort(n.follow)) + '</span>' : '') + chev() + '</button>';
    }).join('') + '<button type="button" class="row" data-act="note" data-slug="' + esc(c.slug) + '">' + tile('plus') + '<span class="grow t">Tulis catatan</span></button>';
  }
  function sheetNote(slug, id) {
    var n = id ? ((S.detail[slug] && S.detail[slug].notes) || []).concat((S.home && S.home.todo || []).filter(function (t) { return t.kind === 'ikuti'; })).filter(function (x) { return String(x.id) === String(id); })[0] : null;
    if (id && !n) return toast('Catatan tidak ditemukan. Muat ulang.', 'bad');
    n = n || { text: '', follow: '' };
    openSheet('note', 'Catatan ' + nameOf(slug), '<input type="hidden" id="nt-slug" value="' + esc(slug) + '"><input type="hidden" id="nt-id" value="' + esc(id || '') + '"><div class="form">' +
      fld('Catatan', '<textarea class="in" id="nt-text" maxlength="1000">' + esc(n.text) + '</textarea>') + fld('Ingatkan saya', '<input class="in" id="nt-follow" type="date" value="' + esc(n.follow || '') + '">') + '</div>' +
      (id && n.follow && !n.done ? '<div class="btns"><button type="button" class="btn ghost" data-act="note-done">Selesai</button></div>' : '') +
      acts(['note-save', 'Simpan'], id ? '<button type="button" class="btn danger" data-act="note-del">Hapus</button>' : ''));
  }
  function noteSave() {
    var slug = v('nt-slug'), id = Number(v('nt-id')) || 0, d = { id: id, text: v('nt-text'), follow: v('nt-follow') };
    if (!d.text) return toast('Isi catatan.', 'bad');
    save('hqNoteSave', [slug, d], { patch: function () {
      var c = S.detail[slug]; if (!c) return;
      var list = c.notes || [];
      patchCoach(slug, { notes: id ? list.map(function (n) { return n.id === id ? Object.assign({}, n, { text: d.text, follow: d.follow }) : n; }) : [{ id: 0, text: d.text, follow: d.follow, done: false, at: new Date().toISOString() }].concat(list) });
    }, ok: 'Catatan disimpan.' });
  }
  function noteGone(fn, ok) {
    var slug = v('nt-slug'), id = Number(v('nt-id'));
    save(fn, [slug, id], { patch: function () {
      if (S.home) S.home = Object.assign({}, S.home, { todo: S.home.todo.filter(function (t) { return !(t.kind === 'ikuti' && t.id === id); }) });
      if (fn === 'hqNoteDelete' && S.detail[slug]) patchCoach(slug, { notes: (S.detail[slug].notes || []).filter(function (n) { return n.id !== id; }) });
    }, ok: ok });
  }

  // Many coaches: one tap per coach, because WhatsApp opens one chat at a time. The marks survive a reload of the tab.
  var GROUPS = [['all', 'Semua coach'], ['bayar', 'Bayar'], ['trial', 'Trial'], ['free', 'Free'], ['gratis', 'Gratis'], ['telat', 'Telat bayar'], ['penuh', 'Klien penuh'], ['sepi', '7 hari tidak aktif']];
  var TPL_GROUP = { trial: 'trial', telat: 'telat', penuh: 'penuh', sepi: 'sepi', tempo: 'bayar' };
  var SENT = 'xnkhq:chat';
  function inGroup(c, g) { if (c.out) return false; return g === 'all' || (g === 'penuh' ? c.tag === 'penuh' : g === 'sepi' ? quietDays(c) >= 7 : c.groups.indexOf(g) !== -1); }
  function sentNow() { try { var o = JSON.parse(sessionStorage.getItem(SENT) || '{}'); return o.tpl === v('bk-tpl') ? o.list || [] : []; } catch (e) { return []; } }
  function sentAdd(slug) { try { sessionStorage.setItem(SENT, JSON.stringify({ tpl: v('bk-tpl'), list: sentNow().concat([slug]) })); } catch (e) { /* private mode */ } }
  function sheetBulk() {
    if (!S.coaches) return toast('Data coach belum siap. Coba lagi sebentar.', 'bad');
    openSheet('bulk', 'Chat banyak coach', '<div class="form"><div class="grid2">' + fld('Template', '<select class="in" id="bk-tpl">' + tplOpts('kabar') + '</select>') + fld('Kirim ke', '<select class="in" id="bk-group">' +
      opts(GROUPS.map(function (g) { return [g[0], g[1] + ' (' + S.coaches.filter(function (c) { return inGroup(c, g[0]); }).length + ')']; }), 'all') + '</select>') + '</div>' +
      '<label class="fld" id="bk-newsf"><span>Kabar</span><input class="in" id="bk-news" maxlength="300"></label>' +
      fld('Pesan', '<textarea class="in msg" id="bk-text" maxlength="1500"></textarea>') + '</div><div class="card" style="margin-top:12px" id="bk-list"></div>', bulkFill);
  }
  function bulkFill() { var t = tplOf(v('bk-tpl')); $('bk-text').value = t ? t.text : OWN; bulkList(); }
  function bulkText() { var n = v('bk-news'); return $('bk-text').value.replace(/\{kabar\}/g, function (m) { return n || m; }); }
  function bulkList() {
    var raw = $('bk-text').value, text = bulkText(), key = v('bk-tpl'), done = sentNow(), list = S.coaches.filter(function (c) { return inGroup(c, v('bk-group')); });
    $('bk-newsf').hidden = raw.indexOf('{kabar}') === -1;
    $('bk-list').innerHTML = list.length ? list.map(function (c) {
      var msg = fillTpl(text, c, key), wa = c.chat && c.chat.wa, ok = wa && msg && !gaps(msg), was = done.indexOf(c.slug) !== -1;
      var why = !wa ? 'Belum ada nomor' : was ? 'Sudah dibuka' : c.plan;
      return '<a class="row' + (ok ? '' : ' off') + '" data-act="bulk-go" data-slug="' + esc(c.slug) + '" target="_blank" rel="noopener"' + (ok ? ' href="' + esc(waUrl(c, msg)) + '"' : ' aria-disabled="true"') + '><span class="ava">' + esc(ini(c.name)) + '</span><span class="grow"><span class="t ell">' + esc(c.name) + '</span><span class="sub">' + esc(why) + '</span></span><span class="' + (was ? 'chev' : '') + '">' + icon(was ? 'check' : 'chat', 20) + '</span></a>';
    }).join('') : '<div class="empty">Tidak ada coach di grup ini.</div>';
  }

  // Templates: the built-in ones can be changed and put back, own ones added and deleted.
  function sheetTpls() {
    openSheet('tpls', 'Template chat', '<div class="card">' + S.chat.map(function (t) { return '<button type="button" class="row" data-act="tpl" data-key="' + esc(t.key) + '"><span class="grow t">' + esc(t.name) + '</span>' + (t.changed ? '<span class="val">Diubah</span>' : '') + chev() + '</button>'; }).join('') +
      '<button type="button" class="row" data-act="tpl" data-key="">' + tile('plus') + '<span class="grow t">Buat template</span></button></div>');
  }
  function sheetTpl(key) {
    var t = tplOf(key) || { key: '', name: '', text: OWN };
    openSheet('tpl', t.key ? 'Ubah template' : 'Template baru', '<input type="hidden" id="tp-key" value="' + esc(t.key) + '"><div class="form">' + fld('Nama', '<input class="in" id="tp-name" maxlength="40" value="' + esc(t.name) + '">') +
      fld('Pesan', '<textarea class="in msg" id="tp-text" maxlength="1000">' + esc(t.text) + '</textarea>') +
      fld('Sisipkan data', '<select class="in" id="tp-ins">' + opts([['', 'Pilih data']].concat(DATA), '') + '</select>') + '</div><div class="preview msgp" id="tp-prev"></div>' +
      acts(['tpl-save', 'Simpan'], t.own ? '<button type="button" class="btn danger" data-act="tpl-del">Hapus</button>' : t.changed ? '<button type="button" class="btn ghost" data-act="tpl-del">Teks awal</button>' : ''), function () { var el = $('tp-text'), n = el.value.length; el.setSelectionRange(n, n); tplPrev(); });
  }
  function tplPrev() {
    var key = v('tp-key'), list = (S.coaches || []).filter(function (c) { return !c.out && c.chat; });
    var c = list.filter(function (x) { return inGroup(x, TPL_GROUP[key] || 'all'); })[0] || list[0];
    $('tp-prev').textContent = c ? fillTpl($('tp-text').value, c, key) : $('tp-text').value;
  }
  function tplInsert(f) {
    var el = $('tp-text'), a = el.selectionStart, t = '{' + f + '}';
    el.value = el.value.slice(0, a) + t + el.value.slice(el.selectionEnd); $('tp-ins').value = '';
    el.focus(); el.setSelectionRange(a + t.length, a + t.length); tplPrev();
  }
  function tplSave() {
    var d = { key: v('tp-key'), name: v('tp-name'), text: v('tp-text') };
    if (!d.name || !d.text) return toast('Isi nama dan pesan.', 'bad');
    save('hqChatSave', [d], { then: function (r) { S.chat = r.chat; }, ok: 'Template disimpan.' });
  }
  function tplDel() { save('hqChatDelete', [v('tp-key')], { then: function (r) { S.chat = r.chat; }, ok: 'Selesai.' }); }

  // ── Events ─────────────────────────────────────────────────────────────────────────────────────────────────────
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    var a = el.getAttribute('data-act'), slug = el.getAttribute('data-slug'), c = (S.sel || S.coach) && cur();
    switch (a) {
      case 'tab': closeSheet(true); go(el.getAttribute('data-tab')); break;
      case 'back': history.back(); break;
      case 'bell': if (S.tab !== 'home') go('home'); setTimeout(function () { var t = $('todo'); if (t) t.scrollIntoView({ block: 'start' }); }, 50); break;
      case 'plus': sheetPlus(); break;
      case 'close': closeSheet(); break;
      case 'retry': load(el.getAttribute('data-what')); render(); break;
      case 'logout': setTok(''); show(); break;
      case 'logout-all': sheetLogoutAll(); break;
      case 'logout-all-go': el.disabled = true; call('hqLogoutAll').then(function () { setTok(''); show(); toast('Semua perangkat sudah keluar.'); }, function (e) { el.disabled = false; toast(e.message, 'bad'); }); break;
      case 'coach': closeSheet(true); go('coach', slug); break;
      case 'act': S.act = el.getAttribute('data-k'); render(); break;
      case 'mon': S.mon = Number(el.getAttribute('data-i')); render(); break;
      case 'seg': S.seg = el.getAttribute('data-seg'); render(); break;
      case 'copy': (navigator.clipboard ? navigator.clipboard.writeText(el.getAttribute('data-text')) : Promise.reject()).then(function () { toast('Link disalin.'); }, function () { toast(el.getAttribute('data-text')); }); break;
      case 'toggle': el.setAttribute('aria-checked', el.getAttribute('aria-checked') === 'true' ? 'false' : 'true'); break;
      case 'pick-tier': [].forEach.call($('sheet-body').querySelectorAll('[data-act="pick-tier"]'), function (b) { b.setAttribute('aria-checked', String(b === el)); }); planSync(); break;
      case 'pack': S.sel = ''; pick('', sheetPack); break;
      case 'fold': { var fk = el.getAttribute('data-k'); S.open[fk] = el.getAttribute('aria-expanded') !== 'true'; render(); var fb = document.querySelector('[data-act="fold"][data-k="' + fk + '"]'); if (fb) fb.focus({ preventScroll: true }); break; }
      case 'next-more': sheetNext(slug, el.getAttribute('data-kind')); break;
      case 'later': save('hqLater', [slug, el.getAttribute('data-kind')], { patch: function () { todoDrop(slug); }, ok: 'Muncul lagi 7 hari lagi.' }); break;
      case 'follow-done': { var nid = Number(el.getAttribute('data-id')); save('hqNoteDone', [slug, nid], { patch: function () { todoDrop(slug); if (S.detail[slug]) patchCoach(slug, { next: null, notes: (S.detail[slug].notes || []).map(function (n) { return n.id === nid ? Object.assign({}, n, { done: true }) : n; }) }); }, ok: 'Selesai.' }); break; }
      case 'todo-all': S.allTodo = true; render(); break;
      case 'step': S.filter = 's:' + el.getAttribute('data-k'); S.q = ''; go('coach'); break;
      case 'week': sheetWeek(); break;
      case 'hidden': { var hid = el.getAttribute('aria-checked') !== 'true'; save('hqHidden', [c.slug, hid], { patch: function () { patchCoach(c.slug, { hidden: hid }); }, ok: hid ? 'Disembunyikan dari cari coach.' : 'Tampil lagi di cari coach.' }); break; }
      case 'active': { var act = el.getAttribute('aria-checked') !== 'true'; if (!act) sheetConfirm('inactive', 'Nonaktifkan akun', 'Panel ' + c.name + ' jadi baca saja. Klien tetap bisa memakai aplikasi.', 'Nonaktifkan', true); else save('hqActive', [c.slug, true, true], { patch: function () { patchCoach(c.slug, { inactive: false }); }, ok: 'Akun aktif lagi.' }); break; }
      case 'inactive-go': save('hqActive', [c.slug, false, on('f-notify')], { patch: function () { patchCoach(c.slug, { inactive: true, tag: 'nonaktif' }); }, ok: 'Nonaktif: panel baca saja.' }); break;
      case 'plan': pick(slug, sheetPlan); break;
      case 'plan-save': planSave(); break;
      case 'pay-new': sheetPay(slug || S.coach || ''); break;
      case 'pay-edit': sheetPay(slug, el.getAttribute('data-at')); break;
      case 'pay-save': paySave(); break;
      case 'pay-del': payDel(); break;
      case 'money-wait': closeSheet(true); S.seg = 'wait'; go('money'); break;
      case 'money-in': sheetMoneyIn(Number(el.getAttribute('data-id'))); break;
      case 'money-pick': moneyGive({ order: el.getAttribute('data-order') }, slug); break;
      case 'money-give': if (!v('mi-slug')) { toast('Pilih coach.', 'bad'); break; } moneyGive({ slug: v('mi-slug'), tier: v('mi-tier'), cycle: v('mi-cycle') }, v('mi-slug')); break;
      case 'money-hide': { var hi = inCur.id; save('hqPayHide', [hi], { patch: autoPatch(function (x) { return { in: x.in.filter(function (q) { return q.id !== hi; }) }; }), then: setAuto, ok: 'Disembunyikan.' }); break; }
      case 'auto-done': sheetAutoDone(el.getAttribute('data-id')); break;
      case 'auto-undo': { var ud = el.getAttribute('data-id'); save('hqPayUndo', [ud], { busy: 'Membatalkan…', patch: autoPatch(function (x) { return { done: x.done.filter(function (q) { return q.id !== ud; }) }; }), then: setAuto, ok: 'Dibatalkan. Paket kembali seperti sebelumnya.' }); break; }
      case 'auto': sheetAuto(); break;
      case 'auto-on': { var ao = el.getAttribute('aria-checked') !== 'true'; el.disabled = true;
        call('hqPaySet', { on: ao }).then(function (d) { setPay(d); render(); sheetAuto(); toast(ao ? 'Nyala untuk semua coach.' : 'Mati. Coach mengirim foto bukti.'); }, function (e) { el.disabled = false; toast(e.message, 'bad'); }); break; }
      case 'dana-on': el.disabled = true; danaOn(); break;
      case 'dana-allow': window.XNKDana.allow(); break;
      case 'dana-off': sheetConfirm('dana-off', 'Lepas HP', 'HP ini berhenti membaca notifikasi DANA. Coach mengirim foto bukti lagi.', 'Lepas HP'); break;
      case 'dana-off-go': if (window.XNKDana) window.XNKDana.forget(); save('hqPayReader', [false], { then: setPay, ok: 'HP dilepas.' }); break;
      case 'qris': sheetQris(); break;
      case 'qris-save': if (!v('qr-text')) { toast('Tempel isi QRIS.', 'bad'); break; } save('hqPaySet', [{ qris: v('qr-text') }], { then: setPay, ok: 'QRIS disimpan.' }); break;
      case 'proof': sheetProof(slug, el.getAttribute('data-id')); break;
      case 'proof-ok': proofDecide(true); break;
      case 'proof-no': proofDecide(false); break;
      case 'banner': sheetBanner(); break;
      case 'banner-save': bannerSave(); break;
      case 'banner-stop': { var id = el.getAttribute('data-id'); save('hqBannerStop', [Number(id)], { patch: function () { if (S.sys) S.sys = Object.assign({}, S.sys, { banners: [] }); }, ok: 'Banner dihentikan.' }); break; }
      case 'add': sheetAdd(); break;
      case 'add-save': addSave(); break;
      case 'edit': sheetEdit(); break;
      case 'edit-save': editSave(); break;
      case 'free': pick(slug, sheetFree); break;
      case 'free-save': freeSave(); break;
      case 'free-stop': freeStop(); break;
      case 'disc': pick(slug, sheetDisc); break;
      case 'disc-save': discSave(); break;
      case 'disc-stop': discStop(); break;
      case 'trial': pick(slug, sheetTrial); break;
      case 'trial-save': trialSave(); break;
      case 'code': sheetCode(el.getAttribute('data-code')); break;
      case 'code-save': codeSave(); break;
      case 'code-del': codeDel(el.getAttribute('data-code')); break;
      case 'code-apply': pick(slug, sheetCodeApply); break;
      case 'code-apply-save': codeApplySave(); break;
      case 'extend': pick(slug, function () { var c = cur(); sheetConfirm('extend', 'Perpanjang', 'Paket ' + c.name + ' diperpanjang ' + (c.cycle === 'tahunan' ? '1 tahun' : '1 bulan') + ' tanpa biaya.', 'Perpanjang'); }); break;
      case 'extend-go': save('hqExtend', [c.slug, on('f-notify')], { ok: 'Diperpanjang.' }); break;
      case 'pin': sheetConfirm('pin', 'Reset PIN', 'PIN baru dibuat dan dikirim ke email ' + (c.email || 'coach') + '.', 'Reset PIN'); break;
      case 'pin-go': save('hqResetPin', [c.slug], { busy: 'Membuat PIN baru…', ok: 'PIN baru dikirim ke email coach.' }); break;
      case 'close-acc': sheetClose(); break;
      case 'close-go': save('hqClose', [c.slug, v('cl-confirm')], { busy: 'Menutup akun…', patch: function () { patchCoach(c.slug, { out: true, tag: 'keluar' }); }, ok: 'Akun ditutup. Data dihapus hari ke-30.' }); break;
      case 'chat': sheetChat(slug, el.getAttribute('data-tpl')); break;
      case 'bit': bitToggle(el.getAttribute('data-k')); break;
      case 'chat-go': if (el.getAttribute('href')) logChat(chatSlug, v('ch-tpl')); else toast(v('ch-text') && gaps(v('ch-text')) ? $('ch-err').textContent : 'Belum bisa dikirim.', 'bad'); break;
      case 'note': sheetNote(slug, el.getAttribute('data-id')); break;
      case 'note-save': noteSave(); break;
      case 'note-done': noteGone('hqNoteDone', 'Selesai.'); break;
      case 'note-del': noteGone('hqNoteDelete', 'Catatan dihapus.'); break;
      case 'bulk': sheetBulk(); break;
      case 'bulk-go': if (!el.getAttribute('href')) { toast(gaps(bulkText()) ? 'Isi dulu bagian yang kosong.' : 'Belum ada nomor WhatsApp.', 'bad'); break; }
        logChat(slug, v('bk-tpl')); setTimeout(function () { if ($('bk-list')) { sentAdd(slug); bulkList(); } }, 0); break;   // after the link opened
      case 'tpls': sheetTpls(); break;
      case 'tpl': sheetTpl(el.getAttribute('data-key')); break;
      case 'tpl-save': tplSave(); break;
      case 'tpl-del': tplDel(); break;
      case 'payinfo': sheetPayInfo(); break;
      case 'payinfo-save': payInfoSave(); break;
      case 'health': closeSheet(true); go('sys', '', false, 'health'); break;
      case 'help': toast(el.getAttribute('data-tip'), '', 7000); break;
      case 'health-alert': {
        var al = el.getAttribute('aria-checked') !== 'true';
        save('hqHealthAlert', [al], { patch: function () { if (S.health) S.health = Object.assign({}, S.health, { alert: Object.assign({}, S.health.alert, { on: al }) }); }, ok: al ? 'Peringatan email menyala.' : 'Peringatan email mati.' });
        break;
      }
    }
  });
  document.addEventListener('input', function (ev) {
    var id = ev.target.id;
    if (id === 'q') { S.q = ev.target.value; render(); }
    else if (id === 'ds-value' || id === 'ds-kind') discSync();
    else if (id === 'ch-text') chatSync();
    else if (id === 'bk-text' || id === 'bk-news') bulkList();
    else if (id === 'tp-text') tplPrev();
    else if (id === 'bn-text') { var p = $('bn-prev'); p.hidden = !ev.target.value.trim(); p.textContent = ev.target.value; }
    else if (id === 'ad-name' && !$('ad-slug').dataset.typed) $('ad-slug').value = slugify(ev.target.value);
    else if (id === 'ad-slug') { ev.target.dataset.typed = '1'; }
    else if (id === 'cl-confirm') $('cl-go').disabled = ev.target.value.trim() !== (cur() || {}).slug;
    else if (id === 'py-amount') { var n = ev.target.value.replace(/\D/g, ''); ev.target.value = n ? Number(n).toLocaleString('id-ID') : ''; }
  });
  document.addEventListener('change', function (ev) {
    var id = ev.target.id;
    if (id === 'filter') { S.filter = ev.target.value; render(); }
    else if (id === 'sort') { S.sort = ev.target.value; render(); }
    else if (id === 'ch-tpl') chatFill();
    else if (id === 'bk-tpl') { $('bk-group').value = TPL_GROUP[v('bk-tpl')] || 'all'; bulkFill(); }
    else if (id === 'bk-group') bulkList();
    else if (id === 'tp-ins') { if (ev.target.value) tplInsert(ev.target.value); }
    else if (id === 'pl-cycle') planSync();
    else if (id === 'fr-months' || id === 'fr-after') freeSync();
    else if (id === 'ds-kind') discSync();
    else if (id === 'cd-kind') codeSync();
    else if (id === 'py-slug') { var r = rowOf(ev.target.value); if (r && r.bill && !v('py-amount')) $('py-amount').value = Number(r.bill).toLocaleString('id-ID'); }
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && sheetOpen) closeSheet(); });
  window.addEventListener('popstate', function (ev) {
    if (sheetOpen) { sheetPushed = false; closeSheet(true); return; }
    var st = ev.state || {};
    if ((st.coach || '') !== S.coach || (st.tab || 'home') !== S.tab) { S.sel = ''; S.open = {}; }   // not when a sheet closed
    S.tab = st.tab || 'home'; S.coach = st.coach || ''; S.page = st.page || '';
    render(); want();
  });
  window.addEventListener('pageshow', function () { if (tok() && S.home) refreshAll(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && tok() && S.home) want(); });

  $('login-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var pin = $('pin').value, b = $('login-go');
    if (!pin) { $('login-err').textContent = 'Isi PIN.'; return; }
    b.disabled = true; b.textContent = 'Masuk…'; $('login-err').textContent = '';
    rpc0('pusatLogin', [pin]).then(function (d) {
      setTok(d.token); $('pin').value = ''; show(); go('home', '', true);
    }, function (e) { $('login-err').textContent = e.message; }).then(function () { b.disabled = false; b.textContent = 'Masuk'; });
  });

  // A tapped payment notification opens …/adminxnk/#uang.
  function fromHash() {
    if (location.hash !== '#uang') return false;
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    S.seg = 'wait'; return true;
  }
  window.addEventListener('hashchange', function () { if (fromHash() && tok()) { closeSheet(true); go('money'); load('money', true); } });

  // ── Start ──────────────────────────────────────────────────────────────────────────────────────────────────────
  var st0 = history.state || {};
  if (st0.hq) { S.tab = st0.tab || 'home'; S.coach = st0.coach || ''; S.page = st0.page || ''; }
  if (fromHash()) { S.tab = 'money'; S.coach = ''; S.page = ''; }
  show();
  if (tok()) { try { history.replaceState({ hq: 1, tab: S.tab, coach: S.coach, page: S.page }, ''); } catch (e) { /* ignore */ } want(); }
})();
