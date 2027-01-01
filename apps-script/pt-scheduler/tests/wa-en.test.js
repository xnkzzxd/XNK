'use strict';
// Fase AM gelombang 3 (W13): clients who chose English get the fixed English WhatsApp set; the account owner who
// chose English gets the reminder email in English. Indonesian clients and coaches see no change.
const test = require('node:test');
const assert = require('node:assert/strict');
const { runInContext } = require('node:vm');
const { seededEnv, SCHEDULE_HEADERS, KEY_A } = require('./fixtures');

const NOW_ISO = '2026-09-30T12:00:00Z';   // Wed 30 Sep 2026 19:00 WIB; tomorrow = Thu 1 Oct
const ctx = env => ({ now: runInContext("new Date('" + NOW_ISO + "')", env.context) });
const job = (env, jenis) => runInContext("_rmdCurJob_ = { jenis: '" + jenis + "', slot: 'T' }", env.context);
const buttons = env => env.fetches.map(f => JSON.parse(f.options.payload)).flatMap(m => (m.reply_markup ? m.reply_markup.inline_keyboard.map(r => r[0]) : []));
const waText = b => decodeURIComponent(new URL(b.url).searchParams.get('text'));
const sched = (id, member, name, phone, startIso) =>
  [id, member, name, phone, startIso, new Date(new Date(startIso).getTime() + 3600000).toISOString(), '', 'read', '', '', '', ''];

function twoClients() {
  const env = seededEnv();
  env.ss.seed('Schedules', [SCHEDULE_HEADERS,
    sched('S1', 'PT-A', 'Ani Anggraini', '6281111111111', '2026-09-30T23:00:00Z'),   // 06:00 WIB Thu
    sched('S2', 'PT-B', 'Budi', '081222222222', '2026-10-01T00:00:00Z'),            // 07:00
    sched('S3', 'PT-B', 'Budi', '081222222222', '2026-10-01T10:00:00Z'),            // 17:00
  ]);
  return env;
}

test('a client saves the language on the account; only en is kept, the column is made once', () => {
  const env = seededEnv();
  const ani = env.memberToken(KEY_A);
  const md = env.sheet('MemberData');
  assert.deepEqual(env.call('setMyLanguage', ani, 'id'), { status: 'success', lang: 'id' });
  assert.ok(md.rows[0].length < 53, 'Indonesian on a sheet without the column writes nothing');
  assert.deepEqual(env.call('setMyLanguage', ani, 'en'), { status: 'success', lang: 'en' });
  assert.equal(md.rows[0][52], 'Bahasa');
  assert.equal(env.memberRow('PT-A')[52], 'en');
  env.call('setMyLanguage', ani, 'fr');
  assert.equal(String(env.memberRow('PT-A')[52] || ''), '');
  assert.throws(() => env.call('setMyLanguage', 'bad', 'en'), /Sesi berakhir/);
});

test('the account owner saves the language as COACH_LANG; Indonesian removes it', () => {
  const env = seededEnv();
  const admin = env.adminToken();
  env.call('setAdminLanguage', admin, 'en');
  assert.equal(env.props.COACH_LANG, 'en');
  env.call('setAdminLanguage', admin, 'id');
  assert.equal(env.props.COACH_LANG, undefined);
  assert.throws(() => env.call('setAdminLanguage', 'bad', 'en'));
});

test('sesi-besok: the English client gets the English text, the Indonesian client is unchanged', () => {
  const before = twoClients();
  job(before, 'sesi-besok');
  before.callRaw('sendSesiBesokDigest_', ctx(before));
  const idText = buttons(before).map(waText);

  const env = twoClients();
  env.call('setMyLanguage', env.memberToken(KEY_A), 'en');
  env.fetches.length = 0;
  job(env, 'sesi-besok');
  assert.equal(env.callRaw('sendSesiBesokDigest_', ctx(env)), true);
  const bs = buttons(env);
  assert.equal(bs.length, 2);
  assert.equal(waText(bs[0]), 'Hi Ani, a quick reminder that your session is tomorrow at 06:00.\nSee you then. If anything changes, just let me know.');
  assert.ok(bs[0].url.startsWith('https://wa.me/6281111111111?text='));
  assert.equal(waText(bs[1]), idText[1], 'Budi keeps the Indonesian text');
  assert.match(waText(bs[1]), /Kak Budi/);
});

test('English texts: every type fills its values, no raw placeholder is left, at most one emoji', () => {
  const env = seededEnv();
  const t = (j, it) => env.callRaw('_rmdEnText_', j, it);
  assert.equal(t('pr', { name: 'Ani Anggraini', enV: { n: 3 } }), 'Hi Ani, a friendly reminder about the tasks I set for you (3).\nYou can see and tick them off in the app.');
  assert.match(t('booking-minggu', { name: 'Ani', enJ: 'booking-habis' }), /package has been used up/);
  assert.match(t('rekap-bulanan', { name: 'Ani', enV: { bulan: env.callRaw('_enMonthLabel_', 'Desember 2026'), sesi: 8 } }), /summary for December 2026: 8 sessions/);
  assert.match(t('tagihan', { name: 'Ani', enV: { paket: 'Regular 8', sisa: 'Rp200,000' } }), /Rp200,000 is still open for Regular 8/);
  assert.equal(t('ringkasan-owner', { name: 'Ani' }), '', 'owner-only types have no client text');
  const all = [...runInContext('Object.keys(RMD_EN_)', env.context)];
  for (const j of all) {
    const s = t(j, { name: 'Ani', enV: { jam: '06:00', n: 1, bulan: 'May 2026', sesi: 4, paket: 'P', sisa: '1' } });
    assert.ok(s.startsWith('Hi Ani') || s.includes('Ani'), j + ': ' + s);
    assert.ok(!/[{}]/.test(s), j + ': ' + s);
    assert.ok((s.match(/\p{Extended_Pictographic}/gu) || []).length <= 1, j);
    assert.ok(s.split('\n').length <= 4, j);
  }
});

test('no English client: the items are the same objects (Indonesian coaches see no change)', () => {
  const env = seededEnv();
  const items = [{ name: 'Ani', phone: '6281111111111', text: 'Kak Ani' }];
  assert.equal(env.callRaw('_rmdEnItems_', 'pr', items), items);
});

test('reminder email in English when the account owner chose English', () => {
  const env = seededEnv();
  const teks = '🔔 <b>Sesi besok</b> · Kamis 1 Okt · 2 klien\nTekan nama → WhatsApp terbuka dengan pesan siap kirim.\n📵 Tanpa nomor: Citra';
  const btns = [{ text: 'Ani · 06:00', url: 'https://wa.me/6281111111111?text=Hi' }];
  const id = env.callRaw('_rmdEmailFromDigest_', teks, btns, 'Sesi besok', 2);
  assert.equal(id.subject, 'Pengingat: sesi besok (2 klien)');
  const en = env.callRaw('_rmdEmailFromDigest_', teks, btns, 'Sesi besok', 2, 'en');
  assert.equal(en.subject, 'Reminder: sessions tomorrow (2 clients)');
  assert.match(en.html, /<b>Sessions tomorrow<\/b> · Thu 1 Oct · 2 clients/);
  assert.match(en.html, /No number: Citra/);
  assert.match(en.html, /Change it in Settings/);
  assert.ok(!/Tekan|klien|Pengaturan/.test(en.html), en.html);
});

test('own message goes as written to English clients too; the used-up package invitation stays built-in English (T-3508)', () => {
  const env = twoClients();
  env.call('setMyLanguage', env.memberToken(KEY_A), 'en');
  env.props.RMD_TPL_SESI_BESOK = 'Dear {nama}, see you at {jam}.';
  env.props.RMD_TPL_BOOKING_MINGGU = 'Book now {nama}: {slot}';
  env.fetches.length = 0;
  job(env, 'sesi-besok');
  env.callRaw('sendSesiBesokDigest_', ctx(env));
  assert.equal(waText(buttons(env)[0]), 'Dear Ani, see you at 06:00.');
  const it = [{ name: 'Ani', phone: '6281111111111', text: 'own' }, { name: 'Ani', phone: '6281111111111', text: 'habis', enJ: 'booking-habis' }];
  const r = env.callRaw('_rmdEnItems_', 'booking-minggu', it);
  assert.equal(r[0].text, 'own');
  assert.match(r[1].text, /used up/);
});
