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
