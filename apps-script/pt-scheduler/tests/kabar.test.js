'use strict';
// Fase AS (docs/kabar): client notifications that come from the coach (src/KabarKlien.gs).
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, KEY_B } = require('./fixtures');

const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const sub = n => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } });
const wib = (d, hm) => new Date(new Date(Date.now() + d * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }) + 'T' + hm + ':00+07:00');
const iso = (d, hm) => wib(d, hm).toISOString();

function setup(on = true) {
  const env = seededEnv();
  Object.assign(env.props, { PUSH_VAPID_PUBLIC: 'P'.repeat(87), PUSH_VAPID_PRIVATE: 'K'.repeat(43), PUSH_RELAY_SECRET: 's'.repeat(32) });
  if (on) env.props.KABAR_KLIEN = 'true';
  env.sheet('Schedules').rows.splice(1);
  const ani = env.memberToken(KEY_A);
  env.call('saveMyPush', ani, sub(1), 'HP');
  const admin = env.adminToken();
  const facts = () => (env.sheet('KabarKlien') ? env.sheet('KabarKlien').rows.slice(1) : []);
  // Notes as if made `ms` ago, then one planning run at `at`.
  const plan = (at) => { env.callRaw('_pushPlan_', at || new Date(Date.now() + 6 * MIN)); return out(); };
  const out = () => (env.sheet('PushOutbox') ? env.sheet('PushOutbox').rows.slice(1) : []).filter(r => r[1] !== 'admin').map(r => ({ kind: r[4], title: r[5], body: r[6], url: r[7], after: r[11], x: r[13] ? JSON.parse(r[13]) : null }));
  // The same without the afternoon meal reminder, which is also due when the tests run between 16:00 and 19:00 WIB.
  const planNews = at => plan(at).filter(m => m.kind !== 'makan-sore');
  const book = (d, hm, extra) => env.call('addSchedule', admin, Object.assign({ memberId: 'PT-A', memberName: 'Ani Anggraini', phone: '0812', notes: '', start: iso(d, hm), end: new Date(wib(d, hm).getTime() + HOUR).toISOString() }, extra));
  return { env, admin, ani, facts, plan, planNews, out, book };
}

test('switch off: nothing is staged, reminders and groups stay as before', () => {
  const t = setup(false);
  t.book(3, '10:00');
  assert.equal(t.facts().length, 0);
  assert.deepEqual(t.env.call('getMyPushStatus', t.ani, '').kinds, ['sesi', 'pr', 'makan', 'tagihan']);
});

test('coach books: one message in the coach\'s voice with a picture, two buttons and the coach\'s line', () => {
  const t = setup();
  t.book(3, '10:00', { pesan: 'Bawa sepatu datar ya' });
  assert.equal(t.facts().length, 1);
  assert.equal(t.plan(new Date(Date.now() + 1 * MIN)).filter(m => m.kind === 'sesi-baru').length, 0, 'waits two minutes');
  const m = t.plan().filter(x => x.kind === 'sesi-baru');
  assert.equal(m.length, 1);
  assert.equal(m[0].title, 'Coach Rizky');
  assert.match(m[0].body, /^Sesi baru: \S+ \d+ \S+ jam 10\.00\nBawa sepatu datar ya$/);
  assert.match(m[0].url, /buka=sesi&id=SCH-/);
  assert.equal(m[0].x.pic.t, 'tiket');
  assert.equal(m[0].x.pic.j, '10.00');
  assert.deepEqual([m[0].x.pic.n, m[0].x.pic.of], [6, 10]);
  assert.match(m[0].x.kode, /^[0-9a-f]{32}$/);
  assert.equal(t.facts().length, 0, 'the note is used once');
  assert.equal(t.plan(new Date(Date.now() + 20 * MIN)).filter(x => x.kind === 'sesi-baru').length, 1, 'never twice');
});

test('the coach\'s line: no links, no phone numbers, short', () => {
  const t = setup();
  for (const pesan of ['lihat https://a.id', 'WA 0812 3456 7890', 'x'.repeat(81)]) assert.throws(() => t.book(3, '10:00', { pesan }), /Pesan untuk klien/);
});

test('booked then deleted at once: silence; an old session deleted: cancelled; moved twice: one message with the last time', () => {
  const t = setup();
  const a = t.book(3, '10:00');
  t.env.call('deleteSchedule', t.admin, a.id);
  assert.equal(t.planNews().length, 0);

  const b = t.book(4, '10:00');
  t.planNews(); t.env.sheet('PushOutbox').rows.splice(1);
  const row = t.env.sheet('Schedules').rows.find(r => r[0] === b.id);
  const move = hm => t.env.call('updateScheduleData', t.admin, { id: b.id, memberId: 'PT-A', memberName: 'Ani', title: 'Ani', phone: '0812', notes: '', coachId: row[8], start: iso(4, hm), end: new Date(wib(4, hm).getTime() + HOUR).toISOString() });
  move('11:00'); move('13:00');
  let m = t.planNews();
  assert.deepEqual(m.map(x => x.kind), ['sesi-pindah']);
  assert.match(m[0].body, /jam 13\.00$/);

  t.env.sheet('PushOutbox').rows.splice(1);
  t.env.call('deleteSchedule', t.admin, b.id);
  m = t.planNews();
  assert.deepEqual(m.map(x => x.kind), ['sesi-batal']);
  assert.match(m[0].body, /^Sesi .* 13\.00 saya batalkan$/);
});

test('several new sessions are one message; a client\'s own booking sends nothing', () => {
  const t = setup();
  t.book(3, '10:00'); t.book(5, '10:00'); t.book(7, '10:00');
  const m = t.planNews();
  assert.equal(m.length, 1);
  assert.match(m[0].body, /^3 sesi baru, mulai /);
  t.env.call('clientBookSchedule', t.ani, { start: iso(6, '08:00'), end: iso(6, '09:00'), coachId: 'C-1' });
  assert.equal(t.facts().length, 0);
});

test('the client bell holds the coach\'s messages, also for a client without a device, and only their own', () => {
  const t = setup();
  t.env.call('addSchedule', t.admin, { memberId: 'PT-B', memberName: 'Budi', phone: '0812', notes: '', start: iso(3, '15:00'), end: iso(3, '16:00'), pesan: 'Bawa handuk ya' });
  t.book(4, '10:00');
  assert.deepEqual(t.planNews().map(m => m.kind), ['sesi-baru'], 'only Ani has a device');
  const bell = tok => t.env.call('getPortalMore', tok).notif.items.filter(x => x.kind === 'kabar');
  const b = bell(t.env.memberToken(KEY_B));
  assert.equal(b.length, 1);
  assert.match(b[0].title, /^Sesi baru: .* jam 15\.00$/);
  assert.equal(b[0].sub, 'Bawa handuk ya');
  assert.match(b[0].url, /buka=sesi/);
  assert.equal(b[0].fresh, true);
  assert.equal(bell(t.ani)[0].sub, 'Coach Rizky');
  // No device at all: the notes still reach the bell and nothing waits forever.
  t.env.sheet('PushSubs').rows.splice(1);
  t.book(5, '10:00');
  t.plan(new Date(Date.now() + 10 * MIN));
  assert.equal(t.facts().length, 0);
  assert.equal(bell(t.ani).length, 2);
});

test('own workout: the answer carries the receipt and the record; more reps only = no weight jump', () => {
  const t = setup();
  const day = n => new Date(Date.now() - n * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const log = (n, name, kg, rep) => t.env.call('logMyWorkout', t.ani, day(n), [{ gerakan: name, sets: [{ berat: kg, rep }] }], { cid: 'c' + n + name.length });
  let r = log(3, 'Bench Press (Barbell)', 60, 8);
  assert.equal(r.struk.t, 'struk'); assert.equal(r.rekor, null);
  r = log(1, 'Bench Press (Barbell)', 65, 8);
  assert.deepEqual([r.rekor.kg, r.rekor.dari, r.rekor.bar, r.rekor.n], [65, 60, true, 1]);
  log(3, 'Leg Press (45°)', 100, 8);
  r = log(1, 'Leg Press (45°)', 100, 10);
  assert.ok(r.prs.length);
  const rk = t.env.callRaw('_kabarRekor_', t.env.callRaw('_workoutRowsOf_', 'PT-A'), r.prs, day(1));
  assert.deepEqual([rk.dari, rk.bar], [0, false]);
  t.env.props.KABAR_KLIEN = '';
  assert.equal(log(0, 'Push Up', 10, 8).struk, undefined);
});

test('quiet hours: news waits for 06:00, a change to a session within 12 hours does not', () => {
  const t = setup();
  const night = wib(1, '22:00').getTime();
  const q = t.env.callRaw('_notifSendAfter_', night, { at: night + 40 * HOUR }, { from: 21, to: 6 });
  assert.equal(new Date(q).toISOString(), wib(2, '06:00').toISOString());
  assert.equal(t.env.callRaw('_notifSendAfter_', night, { at: night + 8 * HOUR }, { from: 21, to: 6 }), 0);
});

test('reminders: 19:00 the day before and two hours before, never before 06:00', () => {
  const t = setup();
  const put = (id, d, hm) => t.env.sheet('Schedules').rows.push([id, 'PT-A', 'Ani', '', iso(d, hm), new Date(wib(d, hm).getTime() + HOUR).toISOString(), '', 'read', 'C-1', 'Rizky', '', '']);
  put('SCH-OLD-1', 2, '18:00'); put('SCH-OLD-2', 3, '07:00');
  const at = (d, hm) => { t.env.sheet('PushOutbox') && t.env.sheet('PushOutbox').rows.splice(1); return t.plan(wib(d, hm)).filter(m => m.kind.startsWith('sesi-')).map(m => [m.kind, m.body]); };
  assert.deepEqual(at(1, '19:05'), [['sesi-besok', 'Besok jam 18.00 ya, Kak Ani']]);
  assert.deepEqual(at(2, '06:05'), [], 'no 06:00 message for an 18:00 session');
  assert.deepEqual(at(2, '15:50'), []);
  assert.deepEqual(at(2, '16:05'), [['sesi-2jam', 'Sampai jumpa jam 18.00, Kak Ani']]);
  assert.deepEqual(at(3, '05:30'), []);
  assert.deepEqual(at(3, '06:05'), [['sesi-2jam', 'Sampai jumpa jam 07.00, Kak Ani']]);
});

test('Saya datang: the code answers only this session at this time; moving it asks again', () => {
  const t = setup();
  const s = t.book(3, '10:00');
  const code = t.plan().find(m => m.x && m.x.kode).x.kode;
  assert.throws(() => t.env.call('confirmSessionCode', s.id, 'f'.repeat(32)), /sudah berubah/);
  assert.throws(() => t.env.call('confirmSessionCode', s.id, ''), /tidak valid/);
  const r = t.env.call('confirmSessionCode', s.id, code);
  assert.deepEqual(Object.keys(r).sort(), ['hadir', 'id', 'status']);
  const hadir = () => t.env.callRaw('_getSchedulesAll_').find(x => x.id === s.id).hadir;
  assert.equal(hadir(), 'ya');
  const other = t.book(5, '10:00');
  assert.throws(() => t.env.call('confirmSessionCode', other.id, code), /sudah berubah/);
  assert.throws(() => t.env.call('confirmMySession', t.env.memberToken(KEY_B), s.id), /sudah berubah/);
  assert.equal(t.env.call('confirmMySession', t.ani, other.id).hadir, 'ya');
  t.env.call('updateScheduleData', t.admin, { id: s.id, memberId: 'PT-A', memberName: 'Ani', title: 'Ani', phone: '0812', notes: '', coachId: 'C-1', start: iso(3, '12:00'), end: iso(3, '13:00') });
  assert.equal(hadir(), undefined);
  assert.throws(() => t.env.call('confirmSessionCode', s.id, code), /sudah berubah/);
});

test('a reminder that was really sent marks the session as asked', () => {
  const t = setup();
  t.env.sheet('Schedules').rows.push(['SCH-OLD-1', 'PT-A', 'Ani', '', iso(2, '10:00'), iso(2, '11:00'), '', 'read', 'C-1', 'Rizky', '', '']);
  t.env.sheet('Schedules').rows.push(['SCH-OLD-2', 'PT-B', 'Budi', '', iso(2, '10:00'), iso(2, '11:00'), '', 'read', 'C-1', 'Rizky', '', '']);
  t.plan(wib(1, '19:05'));
  const all = t.env.callRaw('_getSchedulesAll_');
  assert.equal(all.find(x => x.id === 'SCH-OLD-1').hadir, 'tanya');
  assert.equal(all.find(x => x.id === 'SCH-OLD-2').hadir, undefined, 'no device: never marked');
});

function done(t, log) {
  const start = new Date(Date.now() - 2 * HOUR);
  t.env.sheet('Schedules').rows.push(['SCH-DONE', 'PT-A', 'Ani', '', start.toISOString(), new Date(start.getTime() + HOUR).toISOString(), '', 'read', 'C-1', 'Rizky', '', '']);
  const day = start.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  if (log) t.env.call('saveWorkoutLog', t.admin, 'PT-A', day, '', [{ gerakan: 'Bench Press (Barbell)', sets: [{ berat: 40, rep: 10, jenis: 'w' }, { berat: 60, rep: 8 }, { berat: 60, rep: 8 }] }], { mulai: new Date(Date.now() - 3600000).toISOString(), selesai: new Date(Date.now() - 600000).toISOString() });
  t.env.call('completeSession', t.admin, 'SCH-DONE');
}

test('finished: receipt when the workout is logged, package blocks when not, and hidden when the client switched details off', () => {
  let t = setup();
  done(t, true);
  let m = t.plan().find(x => x.kind === 'selesai');
  assert.equal(m.body, 'Sesi ke-6 selesai, Kak Ani');
  assert.equal(m.x.pic.t, 'struk');
  assert.deepEqual(m.x.pic.i, [['Bench Press (Barbell)', '2 × 60 kg']]);
  assert.equal(m.x.pic.v, 960);
  assert.equal(m.x.pic.m, 50);   // the sheet keeps seconds, the receipt shows minutes

  t = setup();
  t.env.call('setMyPushPrefs', t.ani, sub(1).endpoint, ['struk']);
  done(t, true);
  m = t.plan().find(x => x.kind === 'selesai');
  assert.equal(m.x.pic.t, 'balok');
  assert.ok(!JSON.stringify(m).includes('Bench'));

  t = setup();
  done(t, false);
  assert.deepEqual(t.plan().find(x => x.kind === 'selesai').x.pic.t, 'balok');
});

test('the app gets the same picture as the notification, only for the client\'s own session', () => {
  const t = setup();
  const s = t.book(3, '10:00');
  assert.equal(t.env.call('getMySessionPicture', t.ani, s.id).pic.t, 'tiket');
  assert.throws(() => t.env.call('getMySessionPicture', t.env.memberToken(KEY_B), s.id), /tidak ditemukan/);
  done(t, true);
  assert.equal(t.env.call('getMySessionPicture', t.ani, 'SCH-DONE').pic.t, 'struk');
  t.env.props.CLIENT_LOCK_ENABLED = 'true';
  t.env.call('setMemberLocks', t.admin, 'PT-A', ['latihan']);
  assert.equal(t.env.call('getMySessionPicture', t.ani, 'SCH-DONE').pic.t, 'balok');
});

test('last session of the package: the receipt covers the whole package', () => {
  const t = setup();
  t.env.memberRow('PT-A')[9] = 9;
  done(t, true);
  const m = t.plan().find(x => x.kind === 'selesai');
  assert.equal(m.body, 'Paket 10 sesi selesai, Kak Ani');
  assert.equal(m.x.pic.t, 'paket');
  // Kunci menyala + paket habis = klien "terkunci", tetapi struk paketnya tetap ada; kunci dari coach tetap menang.
  t.env.props.CLIENT_LOCK_ENABLED = 'true';
  t.env.memberRow('PT-A')[48] = 'k1';
  assert.equal(t.env.call('getMySessionPicture', t.ani, 'SCH-DONE').pic.t, 'paket');
  t.env.memberRow('PT-A')[48] = 'k1,latihan';
  assert.equal(t.env.call('getMySessionPicture', t.ani, 'SCH-DONE').pic.t, 'balok');
  assert.equal(m.x.pic.v, 960);
  assert.ok(m.x.pic.w >= 1);
  assert.match(m.url, /paketsaya/);
});

test('new program: only a really different one; the next session then shows its muscles', () => {
  const t = setup();
  const day = names => '# Upper\n' + names.map(n => n + ' | 3x10').join('\n');
  t.env.call('saveMemberProgram', t.admin, 'PT-A', day(['Bench Press (Barbell)', 'Lat Pulldown (Cable)']));
  assert.equal(t.plan(new Date(Date.now() + 6 * MIN)).filter(m => m.kind === 'program').length, 1);
  t.env.call('saveMemberProgram', t.admin, 'PT-A', day(['Bench Press (Barbell)', 'Lat Pulldown (Cable)', 'Push Up']));
  assert.equal(t.facts().length, 0, 'a small edit is not news');
  t.book(3, '10:00');
  const pic = t.plan().find(m => m.kind === 'sesi-baru').x.pic;
  assert.equal(pic.t, 'latihan');
  assert.equal(pic.h, 'Upper');
  assert.ok(pic.u.includes('pectorals'), JSON.stringify(pic));
});

test('PR and renewal', () => {
  const t = setup();
  t.env.call('addTask', t.admin, { memberId: 'PT-A', title: 'Jalan 20 menit', category: 'aktivitas', description: '', dueDate: '', repeat: 'none' });
  assert.equal(t.plan().filter(m => m.kind === 'pr').map(m => m.body)[0], 'Ada PR baru, Kak Ani');
  t.env.call('requestRenewal', t.ani, 'P1', '', 'C-1');
  const id = t.env.sheet('RenewalRequests').rows[1][0];
  t.env.call('decideRenewal', t.admin, id, true);
  assert.equal(t.out().find(m => m.kind === 'perpanjangan').body, 'Paket 8 sesi sudah aktif, Kak Ani');
});

test('meals: one message in the afternoon, only for clients who logged nothing today', () => {
  const t = setup();
  const meals = d => { t.env.sheet('PushOutbox') && t.env.sheet('PushOutbox').rows.splice(1); return ['07', '08', '16', '17', '18'].map(h => t.plan(wib(d, h + ':05')).filter(m => m.kind.startsWith('makan')).length).pop(); };
  assert.equal(meals(1), 1);
  const mk = t.env.callRaw('_kabarMakan_', [{ id: 'PT-A', name: 'Ani', off: [] }], { 'PT-A': true }, 's');
  assert.equal(mk.length, 0);
});

test('payload to the phone carries the picture and stays under the push limit; no phone number anywhere', () => {
  const t = setup();
  t.book(3, '10:00');
  t.plan();
  t.env.sheet('PushOutbox').rows.slice(1).forEach(r => { r[11] = ''; });
  const res = t.env.call('pushRelayPull', 's'.repeat(32));
  const items = res.messages;
  const s = JSON.stringify(items);
  assert.ok(s.includes('tiket'), s.slice(0, 300));
  assert.ok(!/62811|0812/.test(s));
  items.forEach(i => assert.ok(Buffer.byteLength(typeof i.payload === 'string' ? i.payload : JSON.stringify(i.payload)) < 3500));
});
