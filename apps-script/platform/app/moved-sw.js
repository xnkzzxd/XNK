/* Owner 2026-12-16: the coach panel moved from app.xnkcoach.id/<slug>/ to coach.xnkcoach.id/<slug>/ (tools/build-app.js).
 * Phones that opened the old panel still have its service worker registered for the old scope. The browser checks that
 * worker's file (this address) when a page in the scope opens or a push arrives, and installs this file instead:
 *   - its old page caches are removed (prefix __PREFIX__), so the old panel is never served again;
 *   - opening a page: from the network, which sends it to the client portal (owner 2026-12-31: app.xnkcoach.id is for
 *     clients only); without signal straight to the portal, whose own worker has an offline copy;
 *   - push: the old subscription still receives pushes until it expires, so they are shown here and a tap opens the
 *     coach panel at its new address.
 * __TO__ and __PREFIX__ are filled in by tools/build-app.js.
 */
var TO = __TO__;
var PREFIX = __PREFIX__;
var SCOPE = self.registration.scope;

/** Old address → the same page at the new address (rest of the path, ?query and #hash kept). */
function dest(u) {
  try {
    var x = new URL(u, SCOPE);
    if (x.origin !== self.location.origin || x.href.indexOf(SCOPE) !== 0) return TO;
    return TO + x.href.slice(SCOPE.length);
  } catch (e) { return TO; }
}

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf(PREFIX) === 0; }).map(function (k) { return caches.delete(k); }));
  }).catch(function () {}).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.mode !== 'navigate' || req.method !== 'GET' || req.url.indexOf(SCOPE) !== 0) return;
  e.respondWith(fetch(req).catch(function () { return Response.redirect(SCOPE + 'klien/', 302); }));
});

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  if (d && d.web_push === 8030 && d.notification) d = { title: d.notification.title, body: d.notification.body, tag: d.notification.tag, url: d.notification.navigate };
  var opts = { body: String(d.body || '').slice(0, 200), icon: '/icon-coach-192.png', badge: '/badge-96.png', data: { url: String(d.url || '/') } };
  if (d.tag) opts.tag = String(d.tag).slice(0, 40);
  e.waitUntil(self.registration.showNotification(String(d.title || 'XNK Coach').slice(0, 80), opts));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var raw = (e.notification.data && e.notification.data.url) || '/';
  // A push link is "/?buka=…" (relative to the panel) or a full address on the old site.
  var url = /^\/\?/.test(raw) ? TO + raw.slice(1) : raw.indexOf(SCOPE) === 0 ? dest(raw) : TO;
  e.waitUntil(self.clients.openWindow(url));
});
