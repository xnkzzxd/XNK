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

// Poster texture: rings around the bottom-right corner (the whole svg grows in once).
const RINGS = Array.from({ length: 14 }, (_, k) => `<circle cx="390" cy="720" r="${60 + k * 46}" vector-effect="non-scaling-stroke"/>`).join('');

// The new address letter by letter, so each letter can rise in turn (see .to span).
function letters(t) { return Array.from(t).map((c, i) => `<span style="--i:${i}">${esc(c)}</span>`).join(''); }

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

// T-3140 (a hub coach on xnk.web.id, many coaches on one origin) — optional, the default page is unchanged:
//   prefix   this coach's storage prefix ('claudia:'): login, saves and theme are read under it; the new page stores
//            them under its own prefix (app.xnkcoach.id runs the same shim)
//   scope    only service workers whose scope starts with this path ('/claudia/') are removed
//   caches   only caches whose name starts with this ('xnk-page-claudia~') are deleted; other coaches' stay
//   brand    the coach's name instead of XNK (white label), no XNK logo, no web fonts (the hub's strict CSP)
// xnk.my.id/app/ (T-3135, the old offline app "XNK Catat") — optional:
//   catat    the new engine's address. The old app keeps its login and unsent entries in its own database (IndexedDB
//            'xnk-catat', older versions localStorage x_…), so the page sends those entries to the engine before it
//            leaves, and passes the login on as the portal's. An entry is removed from the device only after the engine
//            accepted it; anything else (an unfinished workout too) stays there and is tried again on the next visit.
function redirectPage(opts) {
  const to = String(opts && opts.to || '');
  if (!/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9/_-]*$/.test(to)) throw new Error('redirect: bad target ' + to);
  const o = opts || {};
  const prefix = String(o.prefix || ''), scope = String(o.scope || ''), cpre = String(o.caches || ''), brand = String(o.brand || '');
  if (prefix && !/^[a-z0-9-]+:$/.test(prefix)) throw new Error('redirect: bad prefix');
  if (scope && !/^\/[a-z0-9-]+\/$/.test(scope)) throw new Error('redirect: bad scope');
  if (cpre && !/^[a-z0-9~-]+$/.test(cpre)) throw new Error('redirect: bad cache prefix');
  if (brand.length > 60) throw new Error('redirect: brand too long');
  const catat = String(o.catat || '');
  if (catat && !/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9/_-]+$/.test(catat)) throw new Error('redirect: bad engine address');
  const html = pageHtml(to, o.title || (brand ? brand + ' pindah ke alamat baru' : 'XNK pindah ke xnkcoach.id'), prefix, scope, cpre, brand);
  return catat ? withCatat(html, catat) : html;
}

/** Runs in the browser: sends the old app's entries, resolves with its login ('' when there is none). */
function catatSend(EXEC, onStart) {
  var KEYS = ['x_token', 'x_failed', 'x_queue'], got = {}, db = null;
  function done(q) { return new Promise(function (res) { q.onsuccess = function () { res(q.result); }; q.onerror = function () { res(undefined); }; }); }
  function put(k) {
    var v = got[k];
    if (!db) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} return Promise.resolve(); }
    return new Promise(function (res) {
      var t = db.transaction('kv', 'readwrite'); t.oncomplete = t.onerror = t.onabort = function () { res(); };
      t.objectStore('kv').put(v, k);
    });
  }
  function read() {
    KEYS.forEach(function (k) { try { var v = localStorage.getItem(k); if (v) got[k] = JSON.parse(v); } catch (e) {} });
    return new Promise(function (res) {
      var r = indexedDB.open('xnk-catat', 1);
      r.onupgradeneeded = function () { r.transaction.abort(); };   // never used on this device: do not create it
      r.onerror = r.onblocked = function () { res(); };
      r.onsuccess = function () {
        db = r.result;
        if (!db.objectStoreNames.contains('kv')) { db = null; return res(); }
        var st = db.transaction('kv').objectStore('kv');
        Promise.all(KEYS.map(function (k) { return done(st.get(k)); })).then(function (vs) {
          vs.forEach(function (v, i) { if (v !== undefined) got[KEYS[i]] = v; }); res();
        });
      };
    });
  }
  function send(list, i) {   // one by one, oldest first; no answer = stop, a refusal = keep it and go on
    var arr = got[list] || [];
    if (i >= arr.length) return Promise.resolve(true);
    var q = arr[i];
    return fetch(EXEC, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ fn: q.fn, args: [got.x_token].concat(q.args || []), cid: 'catat-' + q.id, re: 1 }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || j.auth) return false;
        if (!j.ok) return send(list, i + 1);
        arr.splice(i, 1);
        return put(list).then(function () { return send(list, i); });
      }, function () { return false; });
  }
  return read().then(function () {
    var n = (got.x_failed || []).length + (got.x_queue || []).length;
    if (!got.x_token || !n) return;
    onStart();
    return send('x_failed', 0).then(function (go) { return go && send('x_queue', 0); });
  }).then(function () { return got.x_token || ''; }, function () { return got.x_token || ''; });
}

function withCatat(html, exec) {
  const swap = (a, b) => { if (html.split(a).length !== 2) throw new Error('redirect: not found once ' + a.slice(0, 40)); html = html.replace(a, () => b); };
  html = html.replace(/<meta http-equiv="refresh"[^>]*>/, m => '<noscript>' + m + '</noscript>');   // the timer would cut the sending off
  swap(', KEYS = ' + JSON.stringify(HANDOFF_KEYS) + ';', ', KEYS = [];');   // this address also held the coach panel: its login never goes to the client app
  swap('  var url = TO + location.search;\n  if (n) {', '  var url = TO;\n  function pack() {');
  swap("    url += '#handoff=' + b64;", "    url = TO + '#handoff=' + b64;");
  swap('    var jobs = [];', `    var say = function () { var c = document.getElementById('cap2'); if (c) c.textContent = 'Mengirim catatan…'; };
    var jobs = [Promise.race([(${catatSend.toString().replace(/\n/g, '\n    ')})(${JSON.stringify(exec)}, function () { busy = true; say(); }), new Promise(function (res) { setTimeout(res, 20000); })]).then(function (t) {
      if (t && !data.xnk_member_token) { data.xnk_member_token = t; n++; }
      if (n) pack();
    })];`);
  swap('    setTimeout(go, Math.max(MIN, 1500));', '    setTimeout(function () { if (!busy) go(); }, Math.max(MIN, 4000));');
  swap('left = false;', 'left = false, busy = false;');
  swap('<span>Login ikut pindah</span>', '<span id="cap2">Login ikut pindah</span>');
  return html;
}

function pageHtml(to, title, prefix, scope, cpre, brand) {
  let html = `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<meta http-equiv="refresh" content="3;url=${esc(to)}">
<link rel="canonical" href="${esc(to)}">
<script>try{var t=localStorage.getItem(${JSON.stringify(prefix + 'xnk_theme').replace(/"/g, "'")});if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}</script>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@500;700;800&display=swap">
<style>:root{--bg:#fafaf9;--fg:#0b0b0b;--muted:#676764;--line:rgba(11,11,11,.09);--ink:#0b0b0b;--on-ink:#fff;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#0a0a0a;--fg:#f4f4f2;--muted:#9b9b97;--line:rgba(244,244,242,.09);--ink:#f4f4f2;--on-ink:#0b0b0b}}
:root[data-theme="dark"]{--bg:#0a0a0a;--fg:#f4f4f2;--muted:#9b9b97;--line:rgba(244,244,242,.09);--ink:#f4f4f2;--on-ink:#0b0b0b}
*{box-sizing:border-box}html,body{margin:0;height:100%;background:var(--bg);color:var(--fg);font:16px/1.4 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
main{position:relative;isolation:isolate;height:100%;min-height:100dvh;max-width:560px;margin:0 auto;display:flex;flex-direction:column;padding:max(20px,env(safe-area-inset-top)) 20px max(20px,env(safe-area-inset-bottom))}
svg.bg{position:fixed;inset:0;width:100%;height:100%;z-index:-1;color:var(--fg);opacity:.12}
header,.cap{display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:800;letter-spacing:.22em;text-transform:uppercase}
header span:first-child{display:flex;align-items:center;gap:10px}
i{display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:12px;background:var(--ink);color:var(--on-ink)}
i::before{content:"";width:20px;height:19px;background:currentColor;-webkit-mask:${LOGO} center/contain no-repeat;mask:${LOGO} center/contain no-repeat}
h1{flex:1;display:flex;flex-direction:column;justify-content:center;margin:0;font:400 min(34vw,17dvh,190px)/.86 Anton,Impact,"Arial Narrow",sans-serif;text-transform:uppercase;letter-spacing:-.01em}
h1 em{font-style:normal;-webkit-text-stroke:2px var(--fg);color:transparent}
.cap{border-top:2px solid var(--fg);padding-top:12px;color:var(--muted)}
.to{display:block;margin:6px 0 16px;font:400 min(12vw,66px)/1 Anton,Impact,sans-serif;text-transform:lowercase;word-break:break-all}.to.long{font-size:min(9.4vw,52px)}
a{display:flex;align-items:center;justify-content:space-between;min-height:56px;padding:0 20px;border-radius:8px;background:var(--ink);color:var(--on-ink);font-weight:800;letter-spacing:.14em;text-transform:uppercase;font-size:14px;text-decoration:none}
a b{font-size:22px;letter-spacing:0}
.bar{height:3px;margin-top:12px;background:var(--line);overflow:hidden}.bar::after{content:"";display:block;height:100%;background:var(--fg);transform-origin:0 50%;animation:bar 1.9s cubic-bezier(.4,0,.2,1) both}
h1 .ln{display:block;overflow:hidden;position:relative;padding:.08em 0;margin:-.08em 0}
h1 .ln>*{display:block;animation:rise .9s cubic-bezier(.16,1,.3,1) both}
h1 .ln:nth-child(2)>em{animation:rise .9s .1s cubic-bezier(.16,1,.3,1) both,slide .8s .1s cubic-bezier(.16,1,.3,1) both}
h1 .ln:nth-child(3)>*{animation-delay:.2s}
h1 .fill{position:absolute;inset:.08em 0;font-weight:inherit;overflow:hidden;color:var(--fg);animation:wipe 1.1s .7s cubic-bezier(.65,0,.35,1) both}
h1 .fill>span{display:block;animation:unwipe 1.1s .7s cubic-bezier(.65,0,.35,1) both}
header i{animation:pop .7s cubic-bezier(.34,1.56,.64,1) both}
header span:first-child{animation:inl .6s .1s cubic-bezier(.16,1,.3,1) both}header span:last-child{animation:inr .6s .15s cubic-bezier(.16,1,.3,1) both}
.go{animation:rise .8s .45s cubic-bezier(.16,1,.3,1) both}.cap{transform-origin:0 0}
.to span{display:inline-block;animation:chr .45s calc(.6s + var(--i) * .025s) cubic-bezier(.16,1,.3,1) both}
a b{display:inline-block;animation:nudge .5s 1.15s ease-in-out 3 both}
svg.bg{transform-origin:100% 85%;animation:ring 1.8s cubic-bezier(.16,1,.3,1) both}
@keyframes rise{from{transform:translateY(105%)}to{transform:none}}
@keyframes slide{from{translate:35% 0}to{translate:0 0}}
@keyframes wipe{0%{transform:translateX(-101%)}45%,55%{transform:none}100%{transform:translateX(101%)}}
@keyframes unwipe{0%{transform:translateX(101%)}45%,55%{transform:none}100%{transform:translateX(-101%)}}
@keyframes pop{from{opacity:0;transform:scale(.3) rotate(-90deg)}to{opacity:1;transform:none}}
@keyframes inl{from{opacity:0;transform:translateX(-24px)}to{opacity:1;transform:none}}
@keyframes inr{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}
@keyframes chr{from{opacity:0;transform:translateY(60%) rotate(8deg)}to{opacity:1;transform:none}}
@keyframes nudge{50%{transform:translateX(6px)}}
@keyframes ring{from{opacity:0;transform:scale(.45) rotate(-25deg)}to{opacity:.12;transform:none}}
@keyframes bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@media (min-width:900px){main{max-width:1280px;padding:40px 56px;display:grid;grid-template-columns:1fr 380px;grid-template-rows:auto 1fr;column-gap:56px}
header{grid-column:1/-1}h1 .ln>*{white-space:nowrap}h1{font-size:min(23dvh,15vw,240px);justify-content:flex-end}.go{align-self:end}.to{font-size:44px}.to.long{font-size:36px}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}svg.bg{opacity:.12}}</style>
<script>
(function () {
  var TO = ${JSON.stringify(to)}, KEYS = ${JSON.stringify(HANDOFF_KEYS)};
  var data = {}, n = 0;
  try { KEYS.forEach(function (k) { var v = localStorage.getItem(${prefix ? JSON.stringify(prefix) + ' + k' : 'k'}); if (v) { data[k] = v; n++; } }); } catch (e) {}
  var url = TO + location.search;
  if (n) {
    var b64 = btoa(unescape(encodeURIComponent(JSON.stringify(data)))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
    url += '#handoff=' + b64;
  }
  // Let the opening motion finish (~1.9 s) before leaving; no wait for reduced motion.
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var MIN = still ? 0 : 1900, t0 = Date.now(), left = false;
  function go() { if (left) return; var w = MIN - (Date.now() - t0); if (w > 0) { setTimeout(go, w); return; } left = true; location.replace(url); }
  try {
    var jobs = [];
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs${scope ? `.filter(function (r) { return r.scope.indexOf(location.origin + ${JSON.stringify(scope)}) === 0; })` : ''}.map(function (r) { return r.unregister(); })); }));
    }
    if (window.caches && caches.keys) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks${cpre ? `.filter(function (k) { return k.indexOf(${JSON.stringify(cpre)}) === 0; })` : ''}.map(function (k) { return caches.delete(k); })); }));
    Promise.all(jobs).then(go, go);
    setTimeout(go, Math.max(MIN, 1500));
  } catch (e) { go(); }
})();
</script></head>
<body><main><svg class="bg" aria-hidden="true" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="currentColor" stroke-width="1.5">${RINGS}</g></svg>
<header><span><i role="img" aria-label="XNK"></i>XNK</span><span>Alamat baru</span></header>
<h1 aria-label="XNK pindah ke alamat baru"><span class="ln"><span>Kami</span></span><span class="ln"><em>pindah</em><b class="fill" aria-hidden="true"><span>pindah</span></b></span><span class="ln"><span>ke sini.</span></span></h1>
<div class="go"><div class="cap"><span>Buka di</span><span>Login ikut pindah</span></div>
<span class="to${to.length > 26 ? ' long' : ''}">${letters(to.replace(/^https:\/\//, '').replace(/\/$/, ''))}</span>
<a href="${esc(to)}">Buka sekarang<b>&rarr;</b></a><div class="bar"></div></div></main></body></html>
`;
  if (brand) {
    const swap = (a, b) => { if (!html.includes(a)) throw new Error('redirect: not found ' + a.slice(0, 40)); html = html.split(a).join(b); };
    swap('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n', '');
    swap('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@500;700;800&display=swap">\n', '');
    swap('<header><span><i role="img" aria-label="XNK"></i>XNK</span>', '<header><span>' + esc(brand) + '</span>');
    swap('aria-label="XNK pindah ke alamat baru"', 'aria-label="' + esc(brand) + ' pindah ke alamat baru"');
  }
  return html;
}

// cpre (T-3140): delete only caches whose name starts with it (one hub coach's), never the other coaches' caches.
function killWorker(cpre) {
  if (cpre && !/^[a-z0-9~-]+$/.test(cpre)) throw new Error('redirect: bad cache prefix');
  return `// Phase V (T-3131): this address moved. Clear this worker's caches and remove it, so the redirect page loads.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks${cpre ? `.filter(function (k) { return k.indexOf(${JSON.stringify(cpre)}) === 0; })` : ''}.map(function (k) { return caches.delete(k); })); })
    .then(function () { return self.registration.unregister(); })
    .then(function () { return self.clients.matchAll({ type: 'window' }); })
    .then(function (cs) { cs.forEach(function (c) { try { c.navigate(c.url); } catch (e) {} }); }));
});
`;
}

module.exports = { redirectPage, killWorker, HANDOFF_KEYS };
