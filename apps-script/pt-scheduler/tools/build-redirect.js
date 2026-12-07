'use strict';
// Phase V (T-3131): the old addresses become redirect pages, for good (D45). Browser storage belongs to each address,
// so the page reads this device's login and unsent saves (HANDOFF_KEYS) and passes them to the new address in the URL
// fragment (#handoff=…), which browsers never send to a server; the new page (src/Scripts.html) stores them under the
// same keys and drops the fragment at once. Device caches are not carried: they refill on the first open.
// The page also removes the old address's service workers and their caches, so an installed icon cannot keep opening
// the old app. Without JavaScript a plain link and a meta refresh still lead to the new address (no login carried).
//   redirectPage({ to })   → HTML of one redirect page; `to` = the new page's address (path and query of the old
//                            address are kept after it: ?view=public, ?k=… still work)
//   killWorker()           → a service worker that clears its caches and unregisters itself
const HANDOFF_KEYS = ['xnk_admin_token', 'xnk_member_token', 'xnk_admin_me', 'xnk_sync', 'xnk_wl_queue', 'xnk_food_queue'];

// The app's own logo mask (parts/theme/01-awal.part --logo-mask), so the page needs no extra file.
const LOGO = (function () {
  const css = require('fs').readFileSync(require('path').join(__dirname, '../parts/theme/01-awal.part'), 'utf8');
  const m = css.match(/--logo-mask:\s*(url\("data:image\/png;base64,[A-Za-z0-9+\/=]+"\))/);
  if (!m) throw new Error('redirect: --logo-mask not found');
  return m[1];
})();

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

function redirectPage(opts) {
  const to = String(opts && opts.to || '');
  if (!/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9/_-]*$/.test(to)) throw new Error('redirect: bad target ' + to);
  const title = (opts && opts.title) || 'XNK pindah ke xnkcoach.id';
  return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<meta http-equiv="refresh" content="3;url=${esc(to)}">
<link rel="canonical" href="${esc(to)}">
<script>try{var t=localStorage.getItem('xnk_theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}</script>
<style>:root{--bg:#fafaf9;--fg:#0b0b0b;--muted:#676764;--ink:#0b0b0b;--on-ink:#fff;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#0a0a0a;--fg:#f4f4f2;--muted:#9b9b97;--ink:#f4f4f2;--on-ink:#0b0b0b}}
:root[data-theme="dark"]{--bg:#0a0a0a;--fg:#f4f4f2;--muted:#9b9b97;--ink:#f4f4f2;--on-ink:#0b0b0b}
html,body{margin:0;height:100%;background:var(--bg);color:var(--fg);font:16px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
main{box-sizing:border-box;min-height:100%;display:flex;flex-direction:column;justify-content:center;gap:16px;padding:24px;max-width:480px;margin:0 auto}
i{display:flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:18px;background:var(--ink);color:var(--on-ink);margin-bottom:8px}
i::before{content:"";width:28px;height:27px;background:currentColor;-webkit-mask:${LOGO} center/contain no-repeat;mask:${LOGO} center/contain no-repeat}
h1{margin:0;font-size:32px;line-height:1.15;letter-spacing:-.02em}p{margin:0;color:var(--muted)}
a{display:flex;align-items:center;justify-content:center;min-height:52px;border-radius:8px;background:var(--ink);color:var(--on-ink);font-weight:700;text-decoration:none}</style>
<script>
(function () {
  var TO = ${JSON.stringify(to)}, KEYS = ${JSON.stringify(HANDOFF_KEYS)};
  var data = {}, n = 0;
  try { KEYS.forEach(function (k) { var v = localStorage.getItem(k); if (v) { data[k] = v; n++; } }); } catch (e) {}
  var url = TO + location.search;
  if (n) {
    var b64 = btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
    url += '#handoff=' + b64;
  }
  function go() { location.replace(url); }
  try {
    var jobs = [];
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
    }
    if (window.caches && caches.keys) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
    Promise.all(jobs).then(go, go);
    setTimeout(go, 1500);
  } catch (e) { go(); }
})();
</script></head>
<body><main><i role="img" aria-label="XNK"></i><h1>XNK pindah ke alamat baru</h1><p>Membuka ${esc(to.replace(/^https:\/\//, '').replace(/\/$/, ''))}…</p><a href="${esc(to)}">Buka sekarang</a></main></body></html>
`;
}

function killWorker() {
  return `// Phase V (T-3131): this address moved. Clear this worker's caches and remove it, so the redirect page loads.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); })
    .then(function () { return self.registration.unregister(); })
    .then(function () { return self.clients.matchAll({ type: 'window' }); })
    .then(function (cs) { cs.forEach(function (c) { try { c.navigate(c.url); } catch (e) {} }); }));
});
`;
}

module.exports = { redirectPage, killWorker, HANDOFF_KEYS };
