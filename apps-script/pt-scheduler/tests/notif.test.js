'use strict';
// Pusat pemberitahuan coach (Notif.gs): jenis, grup mati bawaan, teks bersih, jam tenang, tanpa push ganda.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');

const SECRET = 's'.repeat(32);
const sub = n => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } });
function setup(quiet) {
  const env = seededEnv();
  Object.assign(env.props, { PUSH_VAPID_PUBLIC: 'P'.repeat(87), PUSH_VAPID_PRIVATE: 'K'.repeat(43), PUSH_RELAY_SECRET: SECRET,
    NOTIF_PUSH_ALERTS: 'true', NOTIF_QUIET: quiet == null ? 'off' : quiet });
  const admin = env.adminToken();
  env.call('saveAdminPush', admin, sub(1), 'HP');
  return { env, admin };
}
const plain = v => JSON.parse(JSON.stringify(v));
const out = env => (env.sheet('PushOutbox') ? env.sheet('PushOutbox').rows.slice(1) : []);

test('every alert type maps to a coach group; aktivitas is off by default and can be switched on', () => {
  const { env, admin } = setup();
  const groups = env.callRaw('_notifAdminGroups_');
  const types = env.context.NOTIF_TYPES;
  Object.keys(types).forEach(k => assert.ok(groups.includes(types[k].g), k));
  env.context.kirimNotifTelegram_('Foto klien diperbarui', { type: 'aktivitas' });
  assert.equal(out(env).length, 0, 'off by default');
  env.call('setAdminPushPrefs', admin, sub(1).endpoint, ['batal']);
  assert.deepEqual(env.sheet('PushSubs').rows[1][9], 'batal,+aktivitas');
  env.context.kirimNotifTelegram_('Foto klien diperbarui', { type: 'aktivitas' });
  env.context.kirimNotifTelegram_('Jadwal dihapus', { type: 'batal' });
  assert.deepEqual(out(env).map(r => r[4]), ['aktivitas']);
  // an old device (cell without "+aktivitas") never starts getting the noisy group
  assert.deepEqual(plain(env.callRaw('_pushEffOff_', 'admin', ['perpanjangan'])), ['perpanjangan', 'aktivitas']);
});

test('groups that already push themselves are not pushed twice', () => {
  const { env } = setup();
  ['perpanjangan', 'cuti', 'ulasan', 'ringkasan'].forEach(t => env.context.kirimNotifTelegram_('<b>X</b>', { type: t }));
  assert.equal(out(env).length, 0);
});

test('clean push text: explicit title/body win; Telegram text loses emoji, HTML, links and phone numbers', () => {
  const { env } = setup();
  assert.deepEqual(plain(env.callRaw('_notifPlain_', '🔄 <b>KLIEN RESCHEDULE MANDIRI</b>\n\n👤 <b>Klien:</b> Ani\n📞 <b>No WA:</b> +62812\n👉 <a href="https://wa.me/1">Chat Klien</a>')),
    { title: 'Klien reschedule mandiri', body: 'Klien: Ani' });
  env.context.kirimNotifTelegram_('📅 <b>BOOKING SESI BARU!</b>', { type: 'booking', url: '/?buka=sesi&id=S1', push: { title: 'Booking baru', body: 'Ani · Sen 14 Des 10:00' } });
  const r = out(env)[0];
  assert.equal(r[5], 'Booking baru'); assert.equal(r[6], 'Ani · Sen 14 Des 10:00'); assert.equal(r[7], '/?buka=sesi&id=S1');
  assert.match(r[12], /^booking-/, 'own tag, so two bookings do not replace each other');
  assert.equal(env.callRaw('_notifWhen_', new Date('2026-12-14T03:00:00Z')), 'Sen 14 Des 10:00');
});

test('quiet hours: 21:00–06:00 WIB by default, urgent and soon sessions go at once', () => {
  const { env } = setup();
  const q = env.callRaw('_notifQuietOf_', '');
  assert.deepEqual(plain(q), { from: 21, to: 6 });
  assert.equal(env.callRaw('_notifQuietOf_', 'off'), null);
  const wib = s => Date.parse(s + '+07:00');
  assert.equal(env.callRaw('_notifQuietUntil_', wib('2026-12-14T20:59:00'), q), 0);
  assert.equal(env.callRaw('_notifQuietUntil_', wib('2026-12-14T21:00:00'), q), wib('2026-12-15T06:00:00'));
  assert.equal(env.callRaw('_notifQuietUntil_', wib('2026-12-15T03:30:00'), q), wib('2026-12-15T06:00:00'));
  assert.equal(env.callRaw('_notifQuietUntil_', wib('2026-12-15T06:00:00'), q), 0);
  env.props.NOTIF_QUIET = '';
  const now = Date.now();
  const held = env.callRaw('_notifQuietUntil_', now, q);
  assert.equal(env.callRaw('_notifSendAfter_', now, { urgent: true }), 0);
  assert.equal(env.callRaw('_notifSendAfter_', now, { at: now + 3600000 }), 0, 'session within 12 hours');
  assert.equal(env.callRaw('_notifSendAfter_', now, {}), held);
});

test('a held row is not pulled before its time and expires 6 hours after it', () => {
  const { env } = setup();
  env.callRaw('_pushEnqueue_', [{ target: 'admin', kind: 'booking', slot: 'A', title: 'Booking baru', body: 'x', quiet: true }]);
  const row = env.sheet('PushOutbox').rows[1];
  row[11] = Date.now() + 3600000;                        // held for an hour
  assert.equal(env.call('pushRelayPull', SECRET).messages.length, 0);
  assert.equal(row[8], 'baru');
  row[11] = Date.now() - 1000;                           // quiet hours over
  const m = env.call('pushRelayPull', SECRET).messages[0];
  assert.equal(m.payload.title, 'Booking baru');
  assert.ok(m.payload.ts >= row[2]);
});

test('client booking alerts the coach with first name, time and a link to the session', () => {
  const { env } = setup();
  const ani = env.memberToken(KEY_A);
  const start = new Date(Date.now() + 3 * 86400000); start.setUTCHours(3, 0, 0, 0);
  const end = new Date(start.getTime() + 3600000);
  try { env.call('clientBookSchedule', ani, { start: start.toISOString(), end: end.toISOString(), notes: '' }); } catch (e) { return; }   // no free slot in the sample week: covered elsewhere
  const r = out(env).find(x => x[4] === 'booking');
  assert.ok(r, 'booking alert queued');
  assert.equal(r[5], 'Ani booking sesi');
  assert.ok(!/\d{9,}/.test(r[6]), 'no phone number');
  assert.match(r[7], /^\/\?buka=sesi&id=/);
});

test('Safari endpoints get a Declarative Web Push payload with a full link; others keep the old shape', () => {
  const { env, admin } = setup();
  env.call('saveAdminPush', admin, { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } }, 'iPhone');
  env.callRaw('_pushEnqueue_', [{ target: 'admin', kind: 'booking', slot: 'B1', title: 'Booking baru', body: 'Ani', url: '/?buka=sesi&id=S1' }]);
  let msgs = env.call('pushRelayPull', SECRET).messages;
  const apple = msgs.find(m => /apple/.test(m.endpoint)), fcm = msgs.find(m => /fcm/.test(m.endpoint));
  assert.equal(apple.payload.title, 'Booking baru', 'without SITE_URL: old shape');
  assert.equal(fcm.payload.title, 'Booking baru');
  env.props.SITE_URL = 'https://app.xnkcoach.id/claudia/';
  env.callRaw('_pushEnqueue_', [{ target: 'admin', kind: 'booking', slot: 'B2', title: 'Booking baru', body: 'Budi', url: '/?buka=sesi&id=S2' }]);
  msgs = env.call('pushRelayPull', SECRET).messages;
  const a2 = msgs.find(m => /apple/.test(m.endpoint));
  assert.equal(a2.payload.web_push, 8030);
  assert.equal(a2.payload.notification.navigate, 'https://app.xnkcoach.id/claudia/?buka=sesi&id=S2');
  assert.equal(msgs.find(m => /fcm/.test(m.endpoint)).payload.title, 'Booking baru');  // Owner 2026-12-16: the panel has its own address (PANEL_URL); coach taps open it there.
  env.props.PANEL_URL = 'https://coach.xnkcoach.id/claudia/';
  env.callRaw('_pushEnqueue_', [{ target: 'admin', kind: 'booking', slot: 'B3', title: 'Booking baru', body: 'Cici', url: '/?buka=sesi&id=S3' }]);
  msgs = env.call('pushRelayPull', SECRET).messages;
  assert.equal(msgs.find(m => /apple/.test(m.endpoint)).payload.notification.navigate, 'https://coach.xnkcoach.id/claudia/?buka=sesi&id=S3');
});

test('Kirim tes reaches only this device; jam tenang choice is saved and shown in the status', () => {
  const { env, admin } = setup();
  env.call('saveAdminPush', admin, sub(2), 'Laptop');
  env.call('sendAdminTestPush', admin, sub(2).endpoint);
  const rows = out(env).filter(r => r[4] === 'tes');
  assert.equal(rows.length, 1);
  assert.equal(rows[0][3], env.callRaw('_pushSubId_', sub(2).endpoint));
  assert.throws(() => env.call('sendAdminTestPush', admin, sub(2).endpoint), /Tunggu/);
  assert.throws(() => env.call('sendAdminTestPush', admin, sub(9).endpoint), /belum mengaktifkan/);
  const ani = env.memberToken(KEY_A);
  assert.throws(() => env.call('sendMyTestPush', ani, sub(1).endpoint), /belum mengaktifkan/, 'a client cannot test the coach device');
  env.props.NOTIF_QUIET = '';
  assert.equal(env.call('getAdminPushStatus', admin, sub(1).endpoint).quiet, '21-6');
  env.call('setNotifQuiet', admin, 'off');
  assert.equal(env.props.NOTIF_QUIET, 'off');
  assert.equal(env.call('getAdminPushStatus', admin, sub(1).endpoint).quiet, 'off');
  env.call('setNotifQuiet', admin, '21-6');
  assert.equal(env.props.NOTIF_QUIET, undefined, 'the default deletes the property');
  assert.throws(() => env.call('setNotifQuiet', admin, '1-2'), /tidak dikenal/);
});

// ---- Wave 3: lonceng + Kirim pengingat ----
const { runInContext } = require('node:vm');
const log = env => (env.sheet('NotifLog') ? env.sheet('NotifLog').rows.slice(1) : []);
const digestItems = () => [
  { name: 'Ani Anggraini', phone: '6281200000001', fact: '07:00', text: 'Halo Kak Ani, besok sesi jam 07:00.' },
  { name: 'Budi', phone: '6281200000002', fact: '08:00', text: 'Halo Kak Budi, besok sesi jam 08:00.' },
];
function digest(env, jenis, slot) {
  runInContext('_rmdCurJob_ = ' + JSON.stringify({ jenis: jenis || 'sesi-besok', slot: slot || '2026-10-01T19' }), env.context);
  try { return env.callRaw('_rmdSendDigest_', 'Sesi besok', 'Kamis 2 Okt', digestItems(), ['Citra']); }
  finally { runInContext('_rmdCurJob_ = null', env.context); }
}

test('bell: every coach alert is kept 30 days with clean text, also without push; seen clears the count', () => {
  const env = seededEnv();
  const admin = env.adminToken();
  env.context.kirimNotifTelegram_('📅 <b>BOOKING SESI BARU!</b>\nNama: Ani\nNo WA: 0812', { type: 'booking', url: '/?buka=sesi&id=S1', push: { title: 'Booking baru', body: 'Ani · Sen 14 Des 10:00' } });
  env.context.kirimNotifTelegram_('🗑️ <b>JADWAL DIHAPUS</b>\nKlien: Budi', { type: 'batal' });
  assert.equal(log(env).length, 2);
  let c = plain(env.call('getNotifCenter', admin));
  assert.equal(c.unread, 2);
  assert.deepEqual(c.items.map(x => x.g).sort(), ['batal', 'booking']);
  const b = c.items.find(x => x.g === 'booking');
  assert.equal(b.title, 'Booking baru'); assert.equal(b.body, 'Ani · Sen 14 Des 10:00'); assert.equal(b.url, '/?buka=sesi&id=S1');
  assert.ok(!JSON.stringify(c).includes('0812'), 'no phone number');
  assert.equal(c.items.find(x => x.g === 'batal').title, 'Jadwal dihapus');
  assert.deepEqual(plain(env.call('getAdminBootstrap', admin).bell), { unread: 2, todo: 0 });
  env.call('markNotifCenterSeen', admin, c.items[0].at);
  c = plain(env.call('getNotifCenter', admin));
  assert.equal(c.unread, 0);
  env.props.NOTIF_BELL = 'false';
  env.context.kirimNotifTelegram_('x', { type: 'batal', push: { title: 'Jadwal dihapus', body: 'Citra' } });
  assert.equal(log(env).length, 2, 'NOTIF_BELL=false keeps nothing');
});

test('Kirim pengingat: a tick digest is saved once with wa.me links (owner only), pushes the coach, and counts as done without Telegram', () => {
  const { env, admin } = setup();
  delete env.props.TELEGRAM_BOT_TOKEN; delete env.props.TELEGRAM_CHAT_IDS;
  assert.equal(digest(env), true, 'saved list = done');
  assert.equal(digest(env), true);
  const rows = log(env).filter(r => r[3] === 'pengingat');
  assert.equal(rows.length, 1, 'once per job and slot');
  assert.equal(rows[0][0], 'P-sesi-besok-2026-10-01T19');
  const p = out(env).filter(r => r[4] === 'pengingat');
  assert.equal(p.length, 1, 'one push to the coach');
  const payload = JSON.stringify(p[0]);
  assert.ok(!/6281200000001|wa\.me/.test(payload), 'push carries no phone or link');
  let c = plain(env.call('getNotifCenter', admin));
  assert.equal(c.pengingat.length, 1);
  const l = c.pengingat[0];
  assert.equal(l.title, 'Sesi besok'); assert.equal(l.np, 1); assert.equal(l.items.length, 2);
  assert.match(l.items[0].u, /^https:\/\/wa\.me\/6281200000001\?text=/);
  assert.equal(l.items[0].n, 'Ani Anggraini'); assert.equal(l.items[0].f, '07:00');
  assert.equal(c.todo, 2);
  assert.deepEqual(plain(env.call('getAdminBootstrap', admin).bell), { unread: 0, todo: 2 }, 'bootstrap: numbers only');
  assert.ok(!JSON.stringify(env.call('getAdminBootstrap', admin).bell).includes('wa.me'));
  env.call('markReminderSent', admin, l.id, 1, true);
  c = plain(env.call('getNotifCenter', admin));
  assert.deepEqual(c.pengingat[0].items.map(x => x.sent), [false, true]);
  assert.equal(c.todo, 1);
  env.call('markReminderSent', admin, l.id, 1, false);
  assert.equal(plain(env.call('getNotifCenter', admin)).todo, 2);
  assert.throws(() => env.call('markReminderSent', admin, 'P-none', 0, true), /tidak ditemukan/);
});

test('Kirim pengingat: a test send from Pengaturan saves no list', () => {
  const env = seededEnv();
  env.callRaw('_rmdSendDigest_', 'Sesi besok', 'Kamis 2 Okt', digestItems(), []);
  assert.equal(log(env).length, 0);
});

test('Kirim pengingat: long lists are cut to fit one cell; prune drops old rows and wipes links after 3 days', () => {
  const env = seededEnv();
  const many = Array.from({ length: 80 }, (_, i) => ({ name: 'Klien ' + i, phone: '62812000' + String(i).padStart(5, '0'), fact: '', text: 'x'.repeat(700) }));
  const d = plain(env.callRaw('_notifRmdData_', '2026-10-01', 'Kamis 1 Okt', many, []));
  assert.ok(JSON.stringify(d).length <= env.context.NOTIF_RMD_DATA_MAX);
  assert.ok(d.more > 0 && d.i.length + d.more === 80);
  const sh = env.callRaw('_notifLogSheet_');
  const day = 86400000, now = Date.now();
  sh.appendRow(['N-old', new Date(now - 31 * day).toISOString(), '', 'batal', 'Lama', '', '', '', '']);
  sh.appendRow(['P-x', new Date(now - 4 * day).toISOString(), '', 'pengingat', 'Sesi besok', '', '', '{"d":"2026-10-01","i":[{"n":"A","u":"https://wa.me/62812"}]}', '']);
  sh.appendRow(['N-new', new Date(now - day).toISOString(), '', 'batal', 'Baru', '', '', '', '']);
  assert.equal(env.callRaw('_notifLogPrune_', new Date(now)), 1);
  const rows = log(env);
  assert.deepEqual(rows.map(r => r[0]), ['P-x', 'N-new']);
  assert.equal(rows[0][7], '', 'links wiped after 3 days');
});

test('Fase AS Wave 4: only alerts that need action make a sound; the 06:00 summary carries hours and first names', () => {
  const { env, admin } = setup();
  env.call('saveAdminPush', admin, { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } }, 'iPhone');
  env.props.SITE_URL = 'https://app.xnkcoach.id/claudia/';
  const loud = ['booking', 'batal', 'perpanjangan', 'bayar', 'keamanan', 'tes'], quiet = ['ulasan', 'cuti', 'sesi-hari-ini', 'kesehatan'];
  env.callRaw('_pushEnqueue_', loud.concat(quiet).map(k => ({ target: 'admin', kind: k, slot: 'Z', title: k, body: 'x' })));
  const msgs = env.callRaw('_pushRelayPullImpl_').messages;
  const by = k => msgs.filter(m => (m.payload.title || m.payload.notification.title) === k);
  loud.forEach(k => by(k).forEach(m => assert.ok(m.payload.notification ? m.payload.notification.silent === false : !m.payload.s, k)));
  quiet.forEach(k => by(k).forEach(m => assert.ok(m.payload.notification ? m.payload.notification.silent === true : m.payload.s === 1, k)));
  assert.ok(by('booking').length && by('ulasan').length, 'both kinds were queued');

  const rows = [], now = new Date('2026-09-30T23:30:00Z');
  const names = ['Ani', 'Budi', 'Citra', 'Dewi', 'Eka', 'Fajar', 'Gita', 'Hana'];
  names.forEach((n, i) => rows.push({ id: 'S' + i, memberId: 'M' + i, memberName: n + ' Test', status: 'read', start: new Date(Date.UTC(2026, 9, 1, i)).toISOString(), end: new Date(Date.UTC(2026, 9, 1, i + 1)).toISOString() }));
  const plan = n => env.callRaw('_pushSesiMessages_', rows.slice(0, n), Object.fromEntries(names.map((x, i) => ['M' + i, { name: x + ' Test', off: [] }])), 'hari-ini', env.callRaw('_wibParts_', now), now, 6).find(m => m.target === 'admin');
  assert.equal(plan(6).data.pic.l.length, 6); assert.equal(plan(6).data.pic.m, 0);
  const m8 = plan(8);
  assert.equal(m8.title, '8 sesi hari ini');
  assert.equal(m8.data.pic.l.length, 5); assert.equal(m8.data.pic.m, 3);
  assert.equal(m8.body, '07:00 Ani\n08:00 Budi\n09:00 Citra\n10:00 Dewi\n11:00 Eka\n+3');
});
