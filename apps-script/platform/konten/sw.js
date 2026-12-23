/* XNK Konten service worker: only the reminder ("Waktunya posting"). It stores nothing; the page always comes from the
   network. The address in a push is relative to this app: "/?buka=<post id>". */
var SCOPE = self.registration.scope;
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = {}; }
  if (d && d.web_push === 8030 && d.notification) d = { title: d.notification.title, body: d.notification.body, url: d.notification.navigate, tag: d.notification.tag };
  var o = { body: String(d.body || '').slice(0, 200), icon: 'icon-192.png', badge: 'badge-96.png', data: { url: String(d.url || '/') } };
  if (d.tag) { o.tag = String(d.tag).slice(0, 60); o.renotify = true; }
  e.waitUntil(self.registration.showNotification(String(d.title || 'XNK Konten').slice(0, 80), o));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = SCOPE, raw = String((e.notification.data && e.notification.data.url) || '/');
  try { var u = new URL(raw.charAt(0) === '/' ? SCOPE + raw.slice(1) : raw, SCOPE); if (u.href.indexOf(SCOPE) === 0) url = u.href; } catch (x) { /* open the start */ }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) if (list[i].url.indexOf(SCOPE) === 0 && 'focus' in list[i]) { list[i].postMessage({ xnk: 'buka', url: url }); return list[i].focus(); }
    return self.clients.openWindow(url);
  }));
});
