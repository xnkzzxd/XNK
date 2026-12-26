// Fase AS: menyalakan notifikasi di HP klien (part 15 dan 53): izin yang sudah diberikan, saklar mati, tawaran dari coach.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const part = n => fs.readFileSync(path.join(__dirname, '..', 'parts', 'app', n), 'utf8');
const SRC = part('15-notifikasi-web-push-fase-x.part') + '\n' + part('53-kabar-klien.part').replace(/\}\)\(\);\s*<\/script>\s*$/, '');
const tick = () => new Promise(r => setTimeout(r, 5));

function phone({ perm = 'default', store = {}, sub = null, ios = false, answer = 'granted' } = {}) {
  const log = { saved: 0, subs: 0, asked: 0, sheets: [], cal: 0 };
  const mk = () => ({ endpoint: 'https://push.test/1', toJSON: () => ({ endpoint: 'https://push.test/1' }), unsubscribe: () => { cur = null; return Promise.resolve(true); } });
  let cur = sub ? mk() : null;
  const Notification = { permission: perm, requestPermission: () => { log.asked++; Notification.permission = answer; return Promise.resolve(answer); } };
  const reg = { pushManager: { getSubscription: () => Promise.resolve(cur), subscribe: () => { log.subs++; cur = mk(); return Promise.resolve(cur); } } };
  const window = { PushManager: {}, Notification, XNK_CONFIG: { sw: 'sw-app.js' }, publicLoggedMember: { id: 'PT-A', preferredCoachId: 'C-1' }, kabarOn: true, currentView: 'public-dashboard',
    coaches: [{ id: 'C-1', name: 'Rizky', photo: '' }], schedules: [{ id: 'S1', start: new Date(Date.now() + 864e5).toISOString() }], isPublicView: true,
    isSoloCoach: () => true, coachLabel: n => 'Coach ' + n, showToast: () => {}, closeModal: () => {}, renderPublicDashboard: () => {}, iosInstall: () => { log.ios = true; } };
  const ctx = { window, Notification, console, setTimeout, clearTimeout, Promise, Date, URL, atob: s => Buffer.from(s, 'base64').toString('binary'), Uint8Array,
    navigator: { userAgent: 'x', serviceWorker: { ready: Promise.resolve(reg), addEventListener: () => {} } }, location: { origin: 'https://a.test', pathname: '/', search: '', href: 'https://a.test/' },
    document: { querySelectorAll: () => [], addEventListener: () => {}, visibilityState: 'visible' }, ui: { mode: 'public', sheetOn: true }, host: { ios, standalone: false },
    icon: () => '', h: String, setHTML: () => {}, paintIcons: () => {}, avatar: () => '', byStart: () => 0, isDone: () => false, fmtDate: () => 'Rabu', fmtTime: () => '10.00',
    schedById: id => window.schedules.find(s => s.id === id), wlSheet: (t, b) => log.sheets.push(b), waitErr: String, _lsGet: k => (k in store ? store[k] : null),
    _lsSet: (k, v) => { if (v == null) delete store[k]; else store[k] = String(v); }, adminCall: () => Promise.resolve({}), memberCall: fn => { if (fn === 'saveMyPush') log.saved++; return Promise.resolve({ kinds: [], current: { off: [] } }); } };
  vm.runInNewContext(SRC, Object.assign(ctx, { 'self': window }));
  return { window, log, store, Notification };
}

test('permission already given but never subscribed (Android app): switched on by itself', async () => {
  const p = phone({ perm: 'granted' });
  p.window.pushOnBootstrap('QUJD'); await tick();
  assert.deepEqual([p.log.subs, p.log.saved, p.log.asked], [1, 1, 0]);
  p.window.pushOnBootstrap('QUJD'); await tick();
  assert.equal(p.log.saved, 1);   // synced: not again for 3 days
  p.window.pushOnBootstrap('REVG'); await tick();   // the server key changed
  assert.deepEqual([p.log.subs, p.log.saved], [2, 2]);
});

test('master switch off: a client who already allowed is not signed up by itself', async () => {
  const p = phone({ perm: 'granted' });
  p.window.kabarOn = false;
  p.window.pushOnBootstrap('QUJD'); await tick();
  assert.deepEqual([p.log.subs, p.log.saved], [0, 0]);
  p.window.kabarOn = true;
  p.window.pushOnBootstrap('QUJD'); await tick();
  assert.deepEqual([p.log.subs, p.log.saved], [1, 1]);
});

test('switched off on purpose stays off, and is never asked again', async () => {
  const p = phone({ perm: 'granted' });
  p.window.pushOnBootstrap('QUJD'); await tick();
  p.window.pushToggle({ checked: false }); await tick();
  p.window.pushOnBootstrap('QUJD'); await tick();
  assert.equal(p.log.subs, 1);
  p.Notification.permission = 'default';
  assert.equal(p.window.pushCanAsk(), '');
  p.window.pushToggle({ checked: true }); await tick();
  assert.equal(p.store.xnk_push_off, undefined);
});

test('after a booking the coach asks once; Nanti is quiet for two weeks; the phone is only asked after Ya', async () => {
  let p = phone();
  p.window.pushOnBootstrap('QUJD'); await tick();
  assert.equal(p.log.asked, 0);
  assert.match(p.window.kabarCardHtml(), /Mau saya ingatkan/);
  assert.equal(p.window.kabarAsk(['S1']), true);
  assert.match(p.log.sheets[0], /Sesi Rabu jam 10\.00 sudah masuk/);
  p.window.kabarLater();
  assert.equal(p.window.kabarAsk(['S1']), false);
  assert.equal(p.window.kabarCardHtml(), '');
  p.store.xnk_kabar_nanti = String(Date.now() - 15 * 86400000);
  assert.equal(p.window.kabarAsk(['S1']), true);
  p.window.kabarYes(); await tick();
  assert.deepEqual([p.log.asked, p.log.subs, p.log.saved], [1, 1, 1]);
  assert.equal(p.window.kabarCardHtml(), '');
  p = phone(); p.window.kabarOn = false; p.window.pushOnBootstrap('QUJD');
  assert.equal(p.window.kabarAsk(['S1']), false);   // master switch off
});

test('iPhone in the browser: Ya shows the Home Screen steps instead of a permission that cannot work', async () => {
  const p = phone({ ios: true });
  p.window.pushOnBootstrap('QUJD'); await tick();
  assert.equal(p.window.pushCanAsk(), 'rumah');
  p.window.kabarYes(); await new Promise(r => setTimeout(r, 500));
  assert.equal(p.log.asked, 0);
  assert.equal(p.log.ios, true);
});
