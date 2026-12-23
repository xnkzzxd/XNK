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
