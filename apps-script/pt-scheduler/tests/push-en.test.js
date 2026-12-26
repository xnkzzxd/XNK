'use strict';
// Fase AM gelombang 3: push in English for devices that chose English (src/TeksEn.gs, PushSubs column "Bahasa").
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { seededEnv, KEY_A } = require('./fixtures');

const ROOT = path.join(__dirname, '..');
const SECRET = 's'.repeat(32);
const sub = n => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } });
const on = env => { env.props.PUSH_VAPID_PUBLIC = 'P'.repeat(87); env.props.PUSH_VAPID_PRIVATE = 'K'.repeat(43); env.props.PUSH_RELAY_SECRET = SECRET; return env; };

test('push text in English: client and coach messages, days and months', () => {
  const env = seededEnv();
  const en = s => env.callRaw('_teksEn_', [s]);
  const cases = {
    'Kak Ani, besok jam 06:00 bersama Coach Rizky.': 'Hi Ani, tomorrow at 06:00 with Coach Rizky.',
    'Kak Budi, hari ini jam 07:00 dan 17:00.': 'Hi Budi, today at 07:00 and 17:00.',
    'Kak Ani, PR kamu: 1 terlambat, 2 hari ini.': 'Hi Ani, your tasks: 1 overdue, 2 due today.',
    'Kak Ani, waktunya makan sore. Catat makananmu di Latihan → Makan.': "Hi Ani, it's time for dinner. Log your meal in Training → Meals.",
    'Sesi besok': 'Session tomorrow',
    '2 klien: Ani 06:00, Budi 07:00 (+1)': '2 clients: Ani 06:00, Budi 07:00 (+1)',
    'Ani · Sen 14 Des 10:00 ke Sel 15 Des 11:00': 'Ani · Mon 14 Dec 10:00 to Tue 15 Dec 11:00',
    'Kak Ani, tagihan Regular 8 Rp500.000. Jatuh tempo Senin 21 Des.': 'Hi Ani, bill for Regular 8: Rp500.000. Due Monday 21 Dec.',
    'Kak Ani, sisa Regular 8 Rp200.000, lewat 3 hari. Bayar di aplikasi.': 'Hi Ani, Regular 8: Rp200.000 left, 3 days overdue. Pay in the app.',
    'Ani · 1 sesi': 'Ani · 1 session',
    '5 kali PIN salah. Dikunci 10 menit.': 'Wrong PIN 5 times. Locked for 10 minutes.',
    'Booking baru': 'New booking',
    'Sari booking sesi': 'Sari booked a session',
    'Sari booking 4 sesi': 'Sari booked 4 sessions',
    'Sari pindah jadwal': 'Sari moved a session',
    'Sari: sesi dihapus': 'Sari: session deleted',
    'Sari: 3 sesi dihapus': 'Sari: 3 sessions deleted',
    'Sari minta cuti': 'Sari asks for a break',
    'Sari mengirim bukti bayar': 'Sari sent a payment proof',
    '5 sesi hari ini': '5 sessions today',
    '1 sesi besok': '1 session tomorrow',
    '4,5 dari 5 bintang.': '4,5 out of 5 stars.',
  };
  for (const [id, want] of Object.entries(cases)) assert.equal(en(id), want, id);
  assert.equal(en('Teks yang belum dikenal'), 'Teks yang belum dikenal', 'unknown text stays as it is, never empty');
});

test('every push title and body the server writes has an English line', () => {
  const S = require('../tools/i18n-server.js');
  const cat = Object.assign({}, require('../i18n/server-en.json'), require('../i18n/push-en.json'));
  // Joined with a choice inside; the concrete sentences are in push-en.json.
  const viaChoice = new Set(['Kak {}, sisa {} Rp{} Bayar di aplikasi.', 'Kak {}, sisa {} {} Bayar di aplikasi.', 'Kak {}, waktunya makan {}. Catat makananmu di Latihan → Makan.']);
  const r = S.segments({ push: true });
  const missing = [...r.exact.keys(), ...r.tpl.keys()].filter(k => !cat[k] && !viaChoice.has(k));
  assert.deepEqual(missing, [], 'add these to i18n/push-en.json, then run tools/i18n-extract.js');
});

test('src/TeksEnData.gs is generated from the catalogs', () => {
  const S = require('../tools/i18n-server.js');
  const want = S.gsData(require('../i18n/server-en.json'), require('../i18n/push-en.json'));
  assert.equal(fs.readFileSync(path.join(ROOT, 'src', 'TeksEnData.gs'), 'utf8'), want, 'run node apps-script/pt-scheduler/tools/i18n-extract.js');
});

test('a device that chose English gets English rows; others and old callers are unchanged', () => {
  const env = on(seededEnv());
  const ani = env.memberToken(KEY_A), admin = env.adminToken();
  env.call('saveMyPush', ani, sub(1), 'Chrome');                   // old page: no language sent
  env.call('saveAdminPush', admin, sub(2), 'Chrome', 'en');
  const subs = env.sheet('PushSubs');
  assert.equal(subs.rows[0][11], 'Bahasa');
  assert.equal(String(subs.rows[1][11] || ''), '');
  assert.equal(subs.rows[2][11], 'en');
  assert.equal(env.call('getAdminPushStatus', admin, sub(2).endpoint).current.lang, 'en');
  env.callRaw('_pushEnqueue_', [{ target: 'admin', kind: 'booking', slot: 'A', title: 'Booking baru', body: 'Ani · Sen 14 Des 10:00' }]);
  env.callRaw('_pushEnqueue_', [{ target: 'm:' + subs.rows[1][2], kind: 'makan-pagi', slot: 'B', title: 'Makan pagi', body: 'Kak Ani, waktunya makan pagi. Catat makananmu di Latihan → Makan.' }]);
  const out = env.sheet('PushOutbox').rows.slice(1);
  assert.deepEqual([out[0][5], out[0][6]], ['New booking', 'Ani · Mon 14 Dec 10:00']);
  assert.deepEqual([out[1][5], out[1][6]], ['Makan pagi', 'Kak Ani, waktunya makan pagi. Catat makananmu di Latihan → Makan.']);
  // Switching back to Indonesian on the same device clears it; saving without a language keeps the choice.
  env.call('saveAdminPush', admin, sub(2), 'Chrome');
  assert.equal(subs.rows[2][11], 'en');
  env.call('saveAdminPush', admin, sub(2), 'Chrome', '');
  assert.equal(subs.rows[2][11], '');
  env.call('saveMyPush', ani, sub(3), 'Safari', 'fr');
  assert.equal(String(subs.rows[3][11] || ''), '', 'only en is known');
});
