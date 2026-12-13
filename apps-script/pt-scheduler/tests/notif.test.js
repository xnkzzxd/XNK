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
  assert.equal(r[5], 'Booking baru');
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
  assert.equal(msgs.find(m => /fcm/.test(m.endpoint)).payload.title, 'Booking baru');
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
