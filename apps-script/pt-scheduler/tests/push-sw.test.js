'use strict';
// Fase X: pengendali push dan klik di service worker halaman statis (tools/sw-app.template.js), dijalankan di sandbox.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'tools', 'sw-app.template.js'), 'utf8').replace("'__HASH__'", '"t"').replace('__ASSETS__', '["config.js"]');

function load(scope, extra) {
  const handlers = {}, shown = [], opened = [], focused = [];
  let clientList = [];
  const self = {
    registration: { scope, showNotification: (title, opts) => { shown.push({ title, opts }); return Promise.resolve(); } },
    location: { origin: new URL(scope).origin },
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: () => Promise.resolve(),
    clients: {
      claim: () => Promise.resolve(),
      matchAll: () => Promise.resolve(clientList),
      openWindow: url => { opened.push(url); return Promise.resolve(); },
    },
  };
  if (extra && extra.ua) self.navigator = { userAgent: extra.ua };
  vm.runInNewContext(SRC, Object.assign({ self, URL, caches: {}, fetch: () => Promise.reject(new Error('no network')) }, extra && extra.g));
  return { handlers, shown, opened, focused, setClients: l => { clientList = l; } };
}
const pushEvent = data => { const waits = []; return { data: data === undefined ? null : { json: () => JSON.parse(data), text: () => data }, waitUntil: p => waits.push(p), waits }; };
const clickEvent = url => { const waits = []; const e = { notification: { closed: false, close() { this.closed = true; }, data: url === undefined ? null : { url } }, waitUntil: p => waits.push(p), waits }; return e; };

test('a push message becomes a notification with its title, body and tag', async () => {
  const w = load('https://xnk.my.id/');
  const e = pushEvent(JSON.stringify({ title: 'Sesi besok', body: 'Kak Ani, besok jam 07:00.', tag: 'sesi-besok', url: '/' }));
  w.handlers.push(e);
  await Promise.all(e.waits);
  assert.equal(w.shown.length, 1);
  assert.equal(w.shown[0].title, 'Sesi besok');
  assert.equal(w.shown[0].opts.body, 'Kak Ani, besok jam 07:00.');
  assert.equal(w.shown[0].opts.tag, 'sesi-besok');
  assert.equal(w.shown[0].opts.data.url, '/');
  assert.equal(w.shown[0].opts.icon, '/icon-192.png');
});

test('long text is cut, plain text and an empty push still show something', async () => {
  const w = load('https://xnk.my.id/');
  let e = pushEvent(JSON.stringify({ title: 'x'.repeat(300), body: 'y'.repeat(900), tag: 't'.repeat(100) }));
  w.handlers.push(e); await Promise.all(e.waits);
  assert.equal(w.shown[0].title.length, 80); assert.equal(w.shown[0].opts.body.length, 200); assert.equal(w.shown[0].opts.tag.length, 60);
  e = pushEvent('bukan json'); w.handlers.push(e); await Promise.all(e.waits);
  assert.deepEqual([w.shown[1].title, w.shown[1].opts.body], ['XNK', 'bukan json']);
  e = pushEvent(); w.handlers.push(e); await Promise.all(e.waits);
  assert.equal(w.shown[2].title, 'XNK');
});

test('a click focuses the open app window, or opens one; only addresses on this site are followed', async () => {
  const w = load('https://xnk.my.id/');
  let e = clickEvent('/');
  w.handlers.notificationclick(e); await Promise.all(e.waits);
  assert.equal(e.notification.closed, true);
  assert.deepEqual(w.opened, ['https://xnk.my.id/']);
  e = clickEvent('https://evil.example/phish');
  w.handlers.notificationclick(e); await Promise.all(e.waits);
  assert.equal(w.opened[1], 'https://xnk.my.id/', 'another site is replaced by the app');
  e = clickEvent();
  w.handlers.notificationclick(e); await Promise.all(e.waits);
  assert.equal(w.opened[2], 'https://xnk.my.id/');
  let focused = 0;
  w.setClients([{ url: 'https://other.example/', focus: () => { focused += 100; } }, { url: 'https://xnk.my.id/?view=public', focus: () => { focused++; return Promise.resolve(); } }]);
  e = clickEvent('/');
  w.handlers.notificationclick(e); await Promise.all(e.waits);
  assert.equal(focused, 1); assert.equal(w.opened.length, 3, 'no new window while the app is open');
});

test('the worker in a sub-folder opens that folder', async () => {
  const w = load('https://xnk.my.id/next/');
  const e = clickEvent('/');
  w.handlers.notificationclick(e); await Promise.all(e.waits);
  assert.equal(w.opened[0], 'https://xnk.my.id/next/', 'url "/" = this worker\'s scope (T-2240: on the hub, /<slug>/ not the hub landing)');
});

test('hub (T-2240): the panel worker opens /<slug>/ and does not take over a client portal window', async () => {
  const w = load('https://xnk.web.id/claudia/');
  let focused = 0;
  w.setClients([{ url: 'https://xnk.web.id/claudia/klien/', focus: () => { focused++; } }]);
  const e = clickEvent('/');
  w.handlers.notificationclick(e); await Promise.all(e.waits);
  assert.equal(focused, 0);
  assert.equal(w.opened[0], 'https://xnk.web.id/claudia/');
  const k = load('https://xnk.web.id/claudia/klien/');
  const e2 = clickEvent('/');
  k.handlers.notificationclick(e2); await Promise.all(e2.waits);
  assert.equal(k.opened[0], 'https://xnk.web.id/claudia/klien/');
});

test('Fase AL: badge, time, deep link, declarative payload, grouping and the app icon count', async () => {
  const open = [];
  let badge = -1;
  const handlers = {}, shown = [], opened = [], posted = [];
  const sw = {
    registration: { scope: 'https://app.xnkcoach.id/claudia/',
      showNotification: (title, opts) => { const n = { title, body: opts.body, data: opts.data, tag: opts.tag, close() { open.splice(open.indexOf(n), 1); } }; open.push(n); shown.push({ title, opts }); return Promise.resolve(); },
      getNotifications: () => Promise.resolve(open.slice()) },
    navigator: { setAppBadge: n => { badge = n; return Promise.resolve(); }, clearAppBadge: () => { badge = 0; return Promise.resolve(); } },
    location: { origin: 'https://app.xnkcoach.id' },
    addEventListener: (t, fn) => { handlers[t] = fn; }, skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve([{ url: 'https://app.xnkcoach.id/claudia/', focus: () => Promise.resolve(), postMessage: m => posted.push(m) }]), openWindow: u => { opened.push(u); return Promise.resolve(); } },
  };
  vm.runInNewContext(SRC, { self: sw, URL, caches: {}, fetch: () => Promise.reject(new Error('no network')) });
  let e = pushEvent(JSON.stringify({ title: 'Ani booking sesi', body: 'Sen 14 Des 10:00', kind: 'booking', tag: 'booking-S1', url: '/?buka=sesi&id=S1', ts: 1765684800000 }));
  handlers.push(e); await Promise.all(e.waits);
  assert.equal(shown[0].opts.badge, '/badge-96.png');
  assert.equal(shown[0].opts.timestamp, 1765684800000);
  assert.equal(shown[0].opts.renotify, true);
  assert.equal(badge, 1);
  e = pushEvent(JSON.stringify({ web_push: 8030, notification: { title: 'Budi booking sesi', body: 'Sel 15 Des 08:00', navigate: 'https://app.xnkcoach.id/claudia/?buka=sesi&id=S2', tag: 'booking-S2', data: { kind: 'booking' } } }));
  handlers.push(e); await Promise.all(e.waits);
  assert.equal(open.length, 1, 'two bookings become one summary');
  assert.equal(open[0].title, '2 booking baru');
  assert.equal(open[0].body, 'Budi booking sesi · Sel 15 Des 08:00\nAni booking sesi · Sen 14 Des 10:00');
  assert.equal(open[0].data.url, '/?buka=lonceng', 'the summary opens the list');
  assert.equal(badge, 1);
  // a click on a deep link tells the open window which screen to show
  const c = clickEvent('/?buka=sesi&id=S1');
  handlers.notificationclick(c); await Promise.all(c.waits);
  assert.deepEqual(JSON.parse(JSON.stringify(posted[0])), { xnk: 'buka', url: 'https://app.xnkcoach.id/claudia/?buka=sesi&id=S1' });
  assert.equal(opened.length, 0);
});

// ── Fase AS: tombol di pengingat sesi dan "Saya datang" tanpa membuka aplikasi ──
function loadKabar(answer) {
  const handlers = {}, shown = [], posts = [], opened = [];
  const self = {
    registration: { scope: 'https://xnk.my.id/', showNotification: (title, opts) => { shown.push({ title, opts }); return Promise.resolve(); } },
    location: { origin: 'https://xnk.my.id' }, addEventListener: (type, fn) => { handlers[type] = fn; }, skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve([]), openWindow: url => { opened.push(url); return Promise.resolve(); } },
  };
  const fetch = (u, o) => {
    if (o && o.method === 'POST') { posts.push({ u, body: JSON.parse(o.body) }); return answer ? Promise.resolve({ json: () => Promise.resolve(answer) }) : Promise.reject(new Error('offline')); }
    return Promise.resolve({ ok: true, text: () => Promise.resolve('window.XNK_CONFIG = {"exec":"https://mesin.test/xnk"};') });
  };
  vm.runInNewContext(SRC, { self, URL, Notification: function () {}, setTimeout, caches: { match: () => Promise.resolve(undefined) }, fetch });
  return { handlers, shown, posts, opened };
}
const REMIND = { title: 'Coach Zan', body: 'Besok jam 10.00 ya, Kak Ani', tag: 'sesi-SCH-1', url: '/?buka=sesi&id=SCH-1', x: { sesi: 'SCH-1', kode: 'a'.repeat(32) } };
const tap = (w, action) => {
  const waits = [], n = { title: w.shown[0].title, icon: '', tag: w.shown[0].opts.tag, data: w.shown[0].opts.data, close() {} };
  w.handlers.notificationclick({ action, notification: n, waitUntil: p => waits.push(p) });
  return Promise.all(waits);
};

test('a session reminder has two buttons; Saya datang answers the server and confirms quietly', async () => {
  const w = loadKabar({ ok: true, data: { status: 'success' } }), e = pushEvent(JSON.stringify(REMIND));
  w.handlers.push(e); await Promise.all(e.waits);
  assert.equal(w.shown[0].opts.actions.map(a => a.action).join(), 'datang,ubah');
  await tap(w, 'datang');
  assert.equal(w.posts.length, 1);
  assert.equal(w.posts[0].u, 'https://mesin.test/xnk');
  assert.equal(JSON.stringify(w.posts[0].body), JSON.stringify({ fn: 'confirmSessionCode', args: ['SCH-1', 'a'.repeat(32)] }));
  assert.equal(w.shown[1].opts.body, 'Siap, sampai jumpa.');
  assert.equal(w.shown[1].opts.silent, true);
  assert.equal(w.shown[1].opts.tag, 'sesi-SCH-1');
  assert.deepEqual(w.opened, []);
});

test('Saya datang never claims success when it failed; Ubah jadwal opens that session', async () => {
  for (const [answer, text] of [[null, /Belum terkirim/], [{ ok: false, error: 'Sesi ini sudah berubah.' }, /sudah berubah/]]) {
    const w = loadKabar(answer), e = pushEvent(JSON.stringify(REMIND));
    w.handlers.push(e); await Promise.all(e.waits);
    await tap(w, 'datang');
    assert.match(w.shown[1].opts.body, text);
  }
  const w = loadKabar(null), e = pushEvent(JSON.stringify(REMIND));
  w.handlers.push(e); await Promise.all(e.waits);
  await tap(w, 'ubah');
  assert.deepEqual(w.opened, ['https://xnk.my.id/?buka=ubah&id=SCH-1']);
});

test('the open client app shows the message itself: no system notification; no answer, a panel or Safari = notification as usual', async () => {
  const CHROME = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  const run = async (ua, answer, state) => {
    const asked = [];
    const fast = (fn, ms) => setTimeout(fn, Math.min(ms, 200));
    const w = load('https://app.xnkcoach.id/xnk/klien/', { ua, g: { MessageChannel, setTimeout: fast, clearTimeout } });
    w.setClients([{ url: 'https://app.xnkcoach.id/xnk/klien/', visibilityState: state || 'visible', postMessage: (m, ports) => { asked.push(m); if (answer) ports[0].postMessage('ok'); ports[0].close(); } }]);
    const e = pushEvent(JSON.stringify({ title: 'Coach Zan', body: 'Sesi baru', url: '/?buka=sesi&id=1' }));
    w.handlers.push(e); await Promise.all(e.waits);
    return [asked.length, w.shown.length, asked[0]];
  };
  const [n, shown, m] = await run(CHROME, true);
  assert.deepEqual([n, shown], [1, 0]);
  assert.deepEqual([m.xnk, m.title, m.body, m.url], ['kabar', 'Coach Zan', 'Sesi baru', '/?buka=sesi&id=1']);
  assert.deepEqual((await run(CHROME, false)).slice(0, 2), [1, 1], 'no answer');
  assert.deepEqual((await run(CHROME, true, 'hidden')).slice(0, 2), [0, 1], 'app in the background');
  assert.deepEqual((await run('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18 Mobile Safari/604', true)).slice(0, 2), [0, 1], 'Safari must always show it');
});

test('Fase AS: a silent alert stays silent; the rest timer buttons work without the page', async () => {
  const w = load('https://xnk.my.id/');
  const p = pushEvent(JSON.stringify({ title: 'Sari memberi ulasan', body: '5 dari 5 bintang.', kind: 'ulasan', s: 1 }));
  w.handlers.push(p); await Promise.all(p.waits);
  assert.equal(w.shown[0].opts.silent, true);
  const posted = [];
  let focused = 0;
  w.setClients([{ url: 'https://xnk.my.id/', postMessage: m => posted.push(JSON.parse(JSON.stringify(m))), focus: () => { focused++; return Promise.resolve(); } }]);
  const end = new Date(2026, 11, 26, 10, 41, 50).getTime(), tombol = [{ action: 'tambah', title: '+15 detik' }, { action: 'lewati', title: 'Lewati' }];
  const tap = async action => {
    const waits = [], n = { closed: false, close() { this.closed = true; }, tag: 'xnk-istirahat', body: 'Bench Press · set 3', data: { akhir: end, judul: 'Istirahat · {}', tombol } };
    w.handlers.notificationclick({ action, notification: n, waitUntil: x => waits.push(x) });
    await Promise.all(waits);
    return n;
  };
  await tap('tambah');
  const again = w.shown[1];
  assert.equal(again.title, 'Istirahat · 10.42');
  assert.equal(again.opts.timestamp, end + 15000); assert.equal(again.opts.data.akhir, end + 15000);
  assert.equal(again.opts.silent, true); assert.equal(again.opts.tag, 'xnk-istirahat'); assert.equal(again.opts.actions.length, 2);
  assert.equal((await tap('lewati')).closed, true);
  assert.deepEqual(posted, [{ xnk: 'istirahat', op: 'tambah' }, { xnk: 'istirahat', op: 'lewati' }]);
  assert.equal(focused, 0);
  await tap('');
  assert.equal(focused, 1, 'a tap on the timer opens the app'); assert.equal(posted.length, 2, 'without moving to another screen');
});
