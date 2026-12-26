'use strict';
// Fase X: Web Push (langganan, perencana, relay GitHub). docs/push/Design.md
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, KEY_B } = require('./fixtures');

const SECRET = 's'.repeat(32);
const P256 = 'B' + 'A'.repeat(86);
const AUTH = 'A'.repeat(22);
const sub = (n, host) => ({ endpoint: 'https://' + (host || 'fcm.googleapis.com') + '/fcm/send/' + n, keys: { p256dh: P256, auth: AUTH } });
const on = env => { env.props.PUSH_VAPID_PUBLIC = 'P'.repeat(87); env.props.PUSH_VAPID_PRIVATE = 'K'.repeat(43); env.props.PUSH_RELAY_SECRET = SECRET; return env; };
const setup = () => { const env = on(seededEnv()); return { env, ani: env.memberToken(KEY_A), budi: env.memberToken(KEY_B), admin: env.adminToken() }; };
const sched = (id, mid, name, start, status, coach) => [id, mid, name, '6281', start, start, '', status || 'read', 'C-1', coach || '', '', ''];
const withSchedules = rows => {
  const env = on(seededEnv());
  const s = env.sheet('Schedules');
  while (s.rows.length > 1) s.rows.pop();
  rows.forEach(r => s.rows.push(r));
  return env;
};
const outRows = env => (env.sheet('PushOutbox') ? env.sheet('PushOutbox').rows.slice(1) : []);

test('off until the key and the relay secret are set; the bootstrap key is empty then', () => {
  const env = seededEnv();
  const t = env.memberToken(KEY_A);
  assert.equal(env.call('getMyPushStatus', t, '').on, false);
  assert.throws(() => env.call('saveMyPush', t, sub(1)), /belum diaktifkan/);
  assert.equal(env.call('getPortalBootstrap', t).pushKey, '');
  env.props.PUSH_VAPID_PUBLIC = 'P'.repeat(87);
  assert.equal(env.call('getMyPushStatus', t, '').on, false, 'key alone is not enough');
  env.props.PUSH_RELAY_SECRET = 'short';
  assert.equal(env.call('getMyPushStatus', t, '').on, false, 'a short secret does not count');
  env.props.PUSH_RELAY_SECRET = SECRET;
  assert.equal(env.call('getPortalBootstrap', t).pushKey, 'P'.repeat(87));
  env.props.PUSH_ENABLED = 'false';
  assert.equal(env.call('getPortalBootstrap', t).pushKey, '');
});

test('subscribing: only real push services, well-formed keys, member from the token', () => {
  const { env, ani, budi } = setup();
  assert.throws(() => env.call('saveMyPush', ani, sub(1, 'evil.example.com')), /tidak valid/);
  assert.throws(() => env.call('saveMyPush', ani, sub(1, 'fcm.googleapis.com.evil.com')), /tidak valid/);
  assert.throws(() => env.call('saveMyPush', ani, { endpoint: 'http://fcm.googleapis.com/x', keys: { p256dh: P256, auth: AUTH } }), /tidak valid/);
  assert.throws(() => env.call('saveMyPush', ani, { endpoint: sub(1).endpoint, keys: { p256dh: 'x', auth: AUTH } }), /tidak valid/);
  assert.throws(() => env.call('saveMyPush', ani, null), /tidak valid/);
  ['updates.push.services.mozilla.com', 'web.push.apple.com', 'wns2-par02p.notify.windows.com'].forEach(h => env.call('saveMyPush', ani, sub(h, h)));
  const st = env.call('saveMyPush', ani, sub(1), 'Chrome di HP');
  assert.equal(st.on, true); assert.equal(st.current.subscribed, true);
  assert.deepEqual(st.kinds, ['sesi', 'pr', 'makan', 'tagihan']);
  const rows = env.sheet('PushSubs').rows.slice(1);
  assert.ok(rows.some(r => r[1] === 'member' && r[2] === 'PT-A' && r[6] === 'Chrome di HP'));
  // another client cannot see or remove Ani's device
  assert.equal(env.call('getMyPushStatus', budi, sub(1).endpoint).current.subscribed, false);
  assert.equal(env.call('getMyPushStatus', budi, '').devices.length, 0);
  env.call('removeMyPush', budi, sub(1).endpoint);
  assert.equal(env.call('getMyPushStatus', ani, sub(1).endpoint).current.subscribed, true);
  env.call('removeMyPush', ani, sub(1).endpoint);
  assert.equal(env.call('getMyPushStatus', ani, sub(1).endpoint).current.subscribed, false);
});

test('a client keeps at most 5 devices (the longest unseen goes); the same device logging in as another client moves over', () => {
  const { env, ani, budi } = setup();
  for (let i = 1; i <= 6; i++) env.call('saveMyPush', ani, sub(i), 'HP ' + i);
  const st = env.call('getMyPushStatus', ani, '');
  assert.equal(st.devices.length, 5);
  assert.equal(env.call('getMyPushStatus', ani, sub(1).endpoint).current.subscribed, false, 'oldest dropped');
  env.call('saveMyPush', budi, sub(6), 'HP 6');
  assert.equal(env.call('getMyPushStatus', ani, sub(6).endpoint).current.subscribed, false);
  assert.equal(env.call('getMyPushStatus', budi, sub(6).endpoint).current.subscribed, true);
  assert.equal(env.sheet('PushSubs').rows.slice(1).filter(r => r[3] === sub(6).endpoint).length, 1, 'one row per device');
});

test('per-device switches keep their own groups and only accept groups of that role', () => {
  const { env, ani, admin } = setup();
  env.call('saveMyPush', ani, sub(1));
  let st = env.call('setMyPushPrefs', ani, sub(1).endpoint, ['makan', 'perpanjangan', 'makan', 'bogus']);
  assert.deepEqual(st.current.off, ['makan']);
  env.call('saveMyPush', ani, sub(1));           // re-sync keeps the switches
  assert.deepEqual(env.call('getMyPushStatus', ani, sub(1).endpoint).current.off, ['makan']);
  assert.throws(() => env.call('setMyPushPrefs', ani, sub(9).endpoint, []), /belum mengaktifkan/);
  env.call('saveAdminPush', admin, sub(2), 'Laptop');
  st = env.call('setAdminPushPrefs', admin, sub(2).endpoint, ['perpanjangan', 'pr', 'aktivitas']);
  assert.deepEqual(st.kinds, ['sesi', 'booking', 'batal', 'klien', 'perpanjangan', 'cuti', 'ulasan', 'bayar', 'paket', 'kesehatan', 'data', 'keamanan', 'pengingat', 'aktivitas']);   // Notif.gs
  assert.deepEqual(st.current.off, ['perpanjangan', 'aktivitas'], 'aktivitas is off by default');
});

test('sesi besok: one short message per client (first name, times, coach) and one summary for the coach', () => {
  const env = withSchedules([
    sched('S1', 'PT-A', 'Ani Anggraini', '2026-09-30T23:00:00Z', 'read', 'Rizky Pratama'),    // 06:00 WIB 1 Okt
    sched('S2', 'PT-B', 'Budi', '2026-10-01T00:00:00Z', 'read'),
    sched('S3', 'PT-B', 'Budi', '2026-10-01T10:00:00Z', 'read'),
    sched('S4', 'PT-C', 'Citra', '2026-10-01T02:00:00Z', 'completed'),                         // not counted
    sched('S5', 'PT-C', 'Citra', '2026-10-02T02:00:00Z', 'read'),                              // day after
  ]);
  const now = new Date('2026-09-30T12:00:00Z');                                                // 19:00 WIB
  const msgs = env.callRaw('_pushPlanMessages_', now).filter(m => m.kind === 'sesi-besok');
  const byTarget = Object.fromEntries(msgs.map(m => [m.target, m]));
  assert.deepEqual(Object.keys(byTarget).sort(), ['admin', 'm:PT-A', 'm:PT-B']);
  assert.equal(byTarget['m:PT-A'].body, 'Kak Ani, besok jam 06:00 bersama Coach Rizky.');
  assert.equal(byTarget['m:PT-B'].body, 'Kak Budi, besok jam 07:00 dan 17:00.');
  assert.equal(byTarget['m:PT-A'].title, 'Sesi besok');
  assert.equal(byTarget.admin.title, '3 sesi besok');
  assert.equal(byTarget.admin.body, '06:00 Ani\n07:00 Budi\n17:00 Budi');
  assert.deepEqual(JSON.parse(JSON.stringify(byTarget.admin.data.pic)), { t: 'hari', l: [['06:00', 'Ani'], ['07:00', 'Budi'], ['17:00', 'Budi']], m: 0 });
  assert.ok(msgs.every(m => !/Anggraini|Pratama|628|08\d{6}/.test(m.body)), 'no surname, no number');
  assert.equal(byTarget['m:PT-A'].slot, '2026-09-30T19');
});

test('sesi hari ini: only sessions still ahead, in the morning window; nothing outside the window', () => {
  const env = withSchedules([
    sched('S1', 'PT-A', 'Ani', '2026-09-30T20:00:00Z', 'read'),    // 03:00 WIB: already past at 06:00
    sched('S2', 'PT-B', 'Budi', '2026-10-01T00:00:00Z', 'read'),   // 07:00 WIB
  ]);
  const msgs = env.callRaw('_pushPlanMessages_', new Date('2026-09-30T23:00:00Z')).filter(m => m.kind === 'sesi-hari-ini');   // 06:00 WIB
  assert.deepEqual(Array.from(msgs.map(m => m.target).sort()), ['admin', 'm:PT-B']);
  assert.equal(msgs.find(m => m.target === 'm:PT-B').body, 'Kak Budi, hari ini jam 07:00.');
  assert.equal(env.callRaw('_pushPlanMessages_', new Date('2026-10-01T03:00:00Z')).filter(m => m.kind.indexOf('sesi') === 0).length, 0, '10:00 WIB: too late');
  assert.equal(env.callRaw('_pushPlanMessages_', new Date('2026-10-01T05:00:00Z')).filter(m => m.kind.indexOf('sesi') === 0).length, 0, '12:00 WIB: no session reminder');
  env.props.PUSH_HOUR_SESI_HARI_INI = '9';
  assert.equal(env.callRaw('_pushPlanMessages_', new Date('2026-09-30T23:00:00Z')).filter(m => m.kind === 'sesi-hari-ini').length, 0, 'hour is configurable');
});

test('a client who turned the session reminder off gets no session push, but the coach summary stays', () => {
  const env = withSchedules([sched('S1', 'PT-A', 'Ani', '2026-10-01T00:00:00Z', 'read')]);
  env.call('setMemberReminderPrefs', env.adminToken(), 'PT-A', { off: ['sesi-besok'] });
  const msgs = env.callRaw('_pushPlanMessages_', new Date('2026-09-30T12:00:00Z')).filter(m => m.kind === 'sesi-besok');
  assert.deepEqual(Array.from(msgs.map(m => m.target)), ['admin']);
});

test('PR and makan: counts only, and they follow the WhatsApp hours and the client switches', () => {
  const env = withSchedules([]);
  const list = [{ client: { id: 'PT-A', name: 'Ani Anggraini' }, late: [1], today: [2, 3], tomorrow: [] }, { client: { id: 'PT-B', name: 'Budi' }, late: [], today: [], tomorrow: [] }];
  const pr = env.callRaw('_pushPrMessages_', list, '2026-10-01T08');
  assert.equal(pr.length, 1);
  assert.equal(pr[0].body, 'Kak Ani, PR kamu: 1 terlambat, 2 hari ini.');
  const makan = env.callRaw('_pushMakanMessages_', 'pagi', [{ id: 'PT-A', name: 'Ani Anggraini', off: [], mealOn: true }, { id: 'PT-B', name: 'Budi', off: ['makan-pagi'] }, { id: 'PT-C', name: 'Citra', off: [], mealOn: false }], '2026-10-01T06');
  assert.deepEqual(Array.from(makan.map(m => m.target)), ['m:PT-A']);
  assert.equal(makan[0].title, 'Makan pagi');
  assert.match(makan[0].body, /^Kak Ani, waktunya makan pagi\./);
  const parts = { date: '2026-10-01', hour: 6, day: 4 };
  assert.equal(env.callRaw('_pushHour_', 'pr', parts), 8);
  assert.equal(env.callRaw('_pushHour_', 'makan-pagi', parts), 6);
  assert.equal(env.callRaw('_pushHour_', 'makan-sore', parts), 16);
  env.props.RMD_PR_HOUR = '10';
  assert.equal(env.callRaw('_pushHour_', 'pr', parts), 10);
  // the PR plan reads the real tasks sheet
  assert.equal(env.callRaw('_pushDue_', { hour: 8 }, 8), true);
  assert.equal(env.callRaw('_pushDue_', { hour: 10 }, 8), true);
  assert.equal(env.callRaw('_pushDue_', { hour: 11 }, 8), false);
  assert.equal(env.callRaw('_pushDue_', { hour: 7 }, 8), false);
});

test('enqueue: one row per device, groups switched off are skipped, the same message is never queued twice', () => {
  const { env, ani, admin } = setup();
  env.call('saveMyPush', ani, sub(1)); env.call('saveMyPush', ani, sub(2));
  env.call('saveAdminPush', admin, sub(3));
  env.call('setMyPushPrefs', ani, sub(2).endpoint, ['makan']);
  const msgs = [
    { target: 'm:PT-A', kind: 'makan-pagi', slot: '2026-10-01T06', title: 'Makan pagi', body: 'x' },
    { target: 'admin', kind: 'sesi-besok', slot: '2026-10-01T19', title: 'Sesi besok', body: 'y' },
  ];
  assert.equal(env.callRaw('_pushEnqueue_', msgs), 2);       // Ani device 1 + the coach device
  assert.equal(env.callRaw('_pushEnqueue_', msgs), 0);       // again: nothing new
  const rows = outRows(env);
  assert.deepEqual(rows.map(r => r[4]).sort(), ['makan-pagi', 'sesi-besok']);
  assert.ok(rows.every(r => r[8] === 'baru' && r[9] === 0));
});

test('the relay needs the secret; pull plans, leases and returns what the sender needs', () => {
  const { env, admin } = setup();
  env.call('saveAdminPush', admin, sub(3), 'Laptop');
  assert.throws(() => env.call('pushRelayPull', ''), /tidak valid/);
  assert.throws(() => env.call('pushRelayPull', 'x'.repeat(32)), /tidak valid/);
  assert.throws(() => env.call('pushRelayAck', 'x', []), /tidak valid/);
  env.props.PUSH_ENABLED = 'false';
  assert.deepEqual(env.call('pushRelayPull', SECRET), { messages: [], key: '', privateKey: '' }, 'switched off: an empty answer, no error, no keys');
  assert.throws(() => env.call('pushRelayPull', 'x'.repeat(32)), /tidak valid/, 'still guarded when off');
  delete env.props.PUSH_ENABLED;
  env.callRaw('_pushEnqueue_', [{ target: 'admin', kind: 'perpanjangan', slot: 'REN-1', title: 'Minta perpanjang paket', body: 'Ani minta perpanjang: Regular 8.' }]);
  const a = env.call('pushRelayPull', SECRET);
  assert.equal(a.key, 'P'.repeat(87));
  assert.equal(a.privateKey, 'K'.repeat(43), 'the sender gets the private key only through the secret-guarded answer');
  const m = a.messages.find(x => x.payload.kind === 'perpanjangan');
  assert.ok(m);
  assert.equal(m.endpoint, sub(3).endpoint); assert.equal(m.p256dh, P256); assert.equal(m.auth, AUTH);
  assert.deepEqual(Object.keys(m.payload).sort(), ['body', 'kind', 'tag', 'title', 'ts', 'url']);
  const leased = outRows(env).find(r => r[0] === m.id);
  assert.equal(leased[8], 'diambil'); assert.equal(leased[9], 1);
  // a second pull right away does not hand the same row out again
  assert.equal(env.call('pushRelayPull', SECRET).messages.filter(x => x.id === m.id).length, 0);
  assert.deepEqual(env.call('pushRelayAck', SECRET, [{ id: m.id, s: 'ok' }]), { ok: 1, removed: 0 });
  assert.equal(outRows(env).find(r => r[0] === m.id)[8], 'terkirim');
});

test('ack: failures retry up to 4 times, 404/410 removes the device, a row older than 6 hours is dropped', () => {
  const { env, ani } = setup();
  env.call('saveMyPush', ani, sub(1));
  const q = n => env.callRaw('_pushEnqueue_', [{ target: 'm:PT-A', kind: 'pr', slot: 'slot' + n, title: 't', body: 'b' }]);
  q(1);
  // The planner inside a pull also runs on the real clock (WIB meal hours), so find my rows by their key, never by position.
  const rowBy = n => outRows(env).find(r => String(r[1]).indexOf('pr|slot' + n + '|') === 0);
  const id = () => rowBy(1)[0];
  for (let i = 1; i <= 4; i++) {
    const got = env.call('pushRelayPull', SECRET).messages.find(x => x.id === id());
    assert.ok(got, 'try ' + i);
    env.call('pushRelayAck', SECRET, [{ id: id(), s: 'fail' }]);
  }
  assert.equal(rowBy(1)[8], 'gagal');
  assert.equal(env.call('pushRelayPull', SECRET).messages.filter(x => x.id === id()).length, 0);
  assert.equal(env.sheet('PushSubs').rows[1][10], 4, 'device failure count kept');
  // gone
  q(2);
  const row2 = rowBy(2);
  env.call('pushRelayPull', SECRET);
  assert.deepEqual(env.call('pushRelayAck', SECRET, [{ id: row2[0], s: 'gone' }]), { ok: 1, removed: 1 });
  assert.equal(env.call('getMyPushStatus', ani, sub(1).endpoint).current.subscribed, false);
  // stale
  env.call('saveMyPush', ani, sub(1));
  q(3);
  const row3 = rowBy(3);
  row3[2] = Date.now() - 7 * 3600000;
  assert.equal(env.call('pushRelayPull', SECRET).messages.filter(x => x.id === row3[0]).length, 0);
  assert.equal(row3[8], 'gagal');
});

test('a renewal request notifies the coach devices at once, and asks GitHub to send when a token is set', () => {
  const { env, ani, admin } = setup();
  env.call('saveAdminPush', admin, sub(3), 'Laptop');
  env.call('requestRenewal', ani, 'P1');
  const row = outRows(env).find(r => r[4] === 'perpanjangan');
  assert.ok(row, 'queued');
  assert.equal(row[5], 'Ani minta perpanjang');
  assert.equal(row[6], 'Regular 8. Setujui di Dashboard.');
  assert.ok(!env.fetches.some(f => /api\.github\.com/.test(f.url)), 'no token, no call');
  env.props.PUSH_GH_TOKEN = 'ghp_test';
  const b = env.call('requestRenewal', env.memberToken(KEY_B), 'P1');
  assert.ok(b.request);
  const kick = env.fetches.find(f => /api\.github\.com\/repos\/xnkzzxd\/xnk\/dispatches/.test(f.url));
  assert.ok(kick, 'repository_dispatch sent');
  assert.equal(JSON.parse(kick.options.payload).event_type, 'push-now');
  assert.equal(kick.options.headers.Authorization, 'Bearer ghp_test');
});

test('with push off, a renewal request works as before and queues nothing', () => {
  const env = seededEnv();
  env.call('requestRenewal', env.memberToken(KEY_A), 'P1');
  assert.equal(env.sheet('PushOutbox'), null);
});

test('the keys are installed from the Drive config file; a bad value is skipped and does not stop the others', () => {
  const { createEnv } = require('./harness');
  const env = createEnv();
  const file = { name: 'xnk-pt-config.json', owner: 'owner@example.com', trashed: false,
    content: JSON.stringify({ PUSH_VAPID_PUBLIC: 'P'.repeat(87), PUSH_VAPID_PRIVATE: 'K'.repeat(43), PUSH_RELAY_SECRET: 'short' }) };
  env.driveFiles.push(file);
  env.call('doGet', { parameter: {} });
  assert.equal(env.props.PUSH_VAPID_PUBLIC, 'P'.repeat(87));
  assert.equal(env.props.PUSH_VAPID_PRIVATE, 'K'.repeat(43));
  assert.equal(env.props.PUSH_RELAY_SECRET, undefined, 'a too short secret is skipped');
  assert.equal(file.trashed, true);
  assert.ok(!env.logs.some(l => l.includes('K'.repeat(43))), 'the log names keys, never values');
  const other = { name: 'xnk-pt-config.json', owner: 'owner@example.com', trashed: false, content: JSON.stringify({ PUSH_VAPID_PUBLIC: 'bad' }) };
  env.driveFiles.push(other);
  env.call('getPortalBootstrap', '');
  assert.equal(env.props.PUSH_VAPID_PUBLIC, 'P'.repeat(87), 'a bad public key does not replace the good one');
});

test('sesi besok: a coach already named "Coach Vinna" is not doubled', () => {
  const env = withSchedules([sched('S1', 'PT-A', 'Ani Anggraini', '2026-09-30T23:00:00Z', 'read', 'Coach Vinna')]);
  const msgs = env.callRaw('_pushPlanMessages_', new Date('2026-09-30T12:00:00Z')).filter(m => m.kind === 'sesi-besok' && m.target === 'm:PT-A');
  assert.equal(msgs[0].body, 'Kak Ani, besok jam 06:00 bersama Coach Vinna.');
});

// GitHub starts the '*/5' schedule only every few hours, so Apps Script wakes the workflow itself (runPushTick).
const wib = h => new Date(Date.UTC(2026, 10, 28, h, 30) - 7 * 3600000);   // h:30 WIB
const kicks = env => env.fetches.filter(f => /api\.github\.com\/repos\/xnkzzxd\/xnk\/dispatches/.test(f.url)).length;
const queueOne = env => {
  const s = env.sheet('PushOutbox') || (env.call('_pushOutSheet_'), env.sheet('PushOutbox'));
  s.rows.push(['PO-t', 'pr|x|S-1', Date.now(), 'S-1', 'pr', 'PR', 'Isi', '/', 'baru', 0, 0]);
};

test('runPushTick: nothing without push or a GitHub token, and nothing at night', () => {
  const plain = seededEnv();
  assert.equal(plain.call('_pushTickRun_', wib(12)).skipped, 'nonaktif');
  const { env } = setup();
  assert.equal(env.call('_pushTickRun_', wib(12)).skipped, 'tanpa-token');
  env.props.PUSH_GH_TOKEN = 'ghp_test';
  queueOne(env);
  assert.equal(env.call('_pushTickRun_', wib(2)).skipped, 'malam');
  assert.equal(kicks(env), 0);
});

test('runPushTick: wakes the workflow only when a row is ready to send', () => {
  const { env } = setup();
  env.props.PUSH_GH_TOKEN = 'ghp_test';
  const empty = env.call('_pushTickRun_', wib(12));
  assert.equal(empty.ready, 0); assert.equal(empty.kicked, false); assert.equal(kicks(env), 0);
  queueOne(env);
  const r = env.call('_pushTickRun_', wib(12));
  assert.equal(r.ready, 1); assert.equal(r.kicked, true); assert.equal(kicks(env), 1);
  // a sent, failed or stale row does not count
  const row = env.sheet('PushOutbox').rows.find(x => x[0] === 'PO-t');
  row[8] = 'terkirim';
  assert.equal(env.call('_pushReadyCount_', Date.now()), 0);
  row[8] = 'baru'; row[2] = Date.now() - 7 * 3600000;
  assert.equal(env.call('_pushReadyCount_', Date.now()), 0);
});

test('pushRelayPull installs one runPushTick trigger once a GitHub token exists; setupPushTrigger is owner-only', () => {
  const { env } = setup();
  env.call('pushRelayPull', SECRET);
  assert.equal(env.triggers.filter(t => t.getHandlerFunction() === 'runPushTick').length, 0, 'no token, no trigger');
  env.props.PUSH_GH_TOKEN = 'ghp_test';
  env.cache && env.cache.clear && env.cache.clear();
  env.call('_pushEnsureTrigger_');
  env.call('_pushEnsureTrigger_');
  assert.equal(env.triggers.filter(t => t.getHandlerFunction() === 'runPushTick').length, 1);
});

test('PUSH_GH_TOKEN can come from the Drive config file; a malformed one is skipped', () => {
  const { createEnv } = require('./harness');
  const env = createEnv();
  env.driveFiles.push({ name: 'xnk-pt-config.json', owner: 'owner@example.com', trashed: false, content: JSON.stringify({ PUSH_GH_TOKEN: 'not-a-token' }) });
  env.call('doGet', { parameter: {} });
  assert.equal(env.props.PUSH_GH_TOKEN, undefined);
  const good = 'github_pat_' + 'A1'.repeat(20);
  const env2 = createEnv();
  env2.driveFiles.push({ name: 'xnk-pt-config.json', owner: 'owner@example.com', trashed: false, content: JSON.stringify({ PUSH_GH_TOKEN: good }) });
  env2.call('doGet', { parameter: {} });
  assert.equal(env2.props.PUSH_GH_TOKEN, good);
  assert.ok(!env2.logs.some(l => l.includes(good)), 'never logged');
});

test('Phase V (D13): NOTIF_PUSH_ALERTS sends the owner alert as a coach push too; off = unchanged', () => {
  const { seededEnv } = require('./fixtures');
  for (const on of [false, true]) {
    const env = seededEnv();
    Object.assign(env.props, { PUSH_VAPID_PUBLIC: 'B' + 'x'.repeat(86), PUSH_RELAY_SECRET: 'r'.repeat(32), NOTIF_QUIET: 'off' });
    if (on) env.props.NOTIF_PUSH_ALERTS = 'true';
    const tok = env.call('adminLogin', require('./fixtures').ADMIN_PIN).token;
    env.call('saveAdminPush', tok, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'B' + 'p'.repeat(86), auth: 'a'.repeat(22) } }, 'HP');
    env.context.kirimNotifTelegram_('🚨 <b>MEMBER BARU DITAMBAHKAN!</b> 🚨\n\n👤 <b>Nama:</b> Sari &amp; Co\n📞 <b>No WA:</b> +6281\n👉 <a href="https://wa.me/6281">Chat</a>', { type: 'klien-baru' });
    const out = env.ss.getSheetByName('PushOutbox');
    const rows = out ? out.getDataRange().getValues().slice(1).filter(r => r[4] === 'klien') : [];
    if (!on) { assert.equal(rows.length, 0); continue; }
    assert.equal(rows.length, 1);
    assert.equal(rows[0][5], 'Member baru ditambahkan', 'no emoji, sentence case');
    assert.equal(rows[0][6], 'Nama: Sari & Co', 'no phone number, no link');
  }
});

test('Wave 4b: an Android app without a TWA browser subscribes with an FCM token', () => {
  const { env, ani } = setup();
  const tok = 'dQw4w9WgXcQ:APA91b' + 'x'.repeat(140);
  const st = env.call('saveMyPush', ani, { fcm: tok }, 'Aplikasi Android');
  assert.equal(st.current.subscribed, true);
  const row = env.sheet('PushSubs').rows[1];
  assert.equal(row[3], 'fcm:' + tok);
  assert.equal(row[4], '');
  assert.equal(env.call('getMyPushStatus', ani, 'fcm:' + tok).current.subscribed, true);
  ['short', 'x'.repeat(400), 'bad token with spaces ' + 'x'.repeat(100), '<script>' + 'x'.repeat(100)].forEach(t =>
    assert.throws(() => env.call('saveMyPush', ani, { fcm: t }), /tidak valid/));
  // Fase AS Wave 3: the updated app draws its own notifications; the same row is saved again with v 2.
  env.call('saveMyPush', ani, { fcm: tok, v: 2 }, 'Aplikasi Android');
  assert.equal(env.sheet('PushSubs').rows.length, 2);
  assert.equal(env.sheet('PushSubs').rows[1][4], 'v2');
  env.call('removeMyPush', ani, 'fcm:' + tok);
  assert.equal(env.call('getMyPushStatus', ani, 'fcm:' + tok).current.subscribed, false);
});
