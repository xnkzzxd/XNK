'use strict';
// Fase AG (T-2700+): data poster coach. docs/poster/Design.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, KEY_B } = require('./fixtures');
const HARGA = require('../../xnk-library/tools/hub-harga');

const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const today = env => env.call('_todayWib_');
const day = (env, n) => env.call('_addDaysIso_', today(env), n);
const RATING_HEADERS = ['ID', 'Schedule ID', 'Member ID', 'Tanggal', 'Bintang', 'Komentar', 'Izin Testimoni', 'Dibuat Pada'];

function setup() {
  const env = seededEnv();
  return { env, admin: env.adminToken(), ani: env.memberToken(KEY_A), budi: env.memberToken(KEY_B) };
}

test('getPosterData: coach profile, packages, free hours, results; no client phone numbers or notes', () => {
  const { env, admin } = setup();
  const d = j(env.call('getPosterData', admin, {}));
  assert.equal(d.coach.name, 'Rizky');
  assert.ok(d.packages.length >= 1 && d.packages.every(p => p.nama && p.harga >= 0));
  assert.equal(d.slots.length, 7);
  assert.ok(d.slots.every(s => Array.isArray(s.hours)));
  assert.equal(d.results.period, 'bulan');
  assert.ok(d.qrUrl.startsWith('https://'));
  const s = JSON.stringify(d);
  for (const secret of ['6281111111111', '081222222222', 'Rahasia Ani', 'Catatan Budi']) assert.ok(!s.includes(secret), secret);
  assert.deepEqual(d.stories, [], 'no client has given consent yet');
});

test('testimonials: only comments the client allowed, first name + initial', () => {
  const { env, admin } = setup();
  env.ss.seed('SessionRatings', [RATING_HEADERS,
    ['R1', 'SCH-A1', 'PT-A', day(env, -3), 5, 'Coach sabar dan jelas.', 'ya', ''],
    ['R2', 'SCH-B1', 'PT-B', day(env, -2), 4, 'Rahasia jangan dipakai', '', '']]);
  const t = j(env.call('getPosterData', admin, {})).testimonials;
  assert.equal(t.length, 1);
  assert.equal(t[0].text, 'Coach sabar dan jelas.');
  assert.equal(t[0].name, 'Ani A.');
  assert.equal(t[0].stars, 5);
});

test('results (pure): sessions, clients, rating, PRs and kg / cm down inside the range', () => {
  const { env } = setup();
  const range = { period: 'bulan', from: '2026-11-01', to: '2026-11-30' };
  const r = j(env.call('_posterResults_', {
    range, members: ['A', 'B'],
    schedules: [
      { memberId: 'A', status: 'completed', completedAt: '2026-11-05T03:00:00Z', start: '2026-11-05T03:00:00Z' },
      { memberId: 'B', status: 'completed', completedAt: '2026-11-06T03:00:00Z', start: '2026-11-06T03:00:00Z' },
      { memberId: 'B', status: 'completed', completedAt: '2026-10-06T03:00:00Z', start: '2026-10-06T03:00:00Z' },
      { memberId: 'C', status: 'completed', completedAt: '2026-11-06T03:00:00Z', start: '2026-11-06T03:00:00Z' },
      { memberId: 'A', status: 'booked', start: '2026-11-07T03:00:00Z' }],
    ratings: [{ memberId: 'A', bintang: 5, tanggal: '2026-11-05' }, { memberId: 'B', bintang: 4, tanggal: '2026-11-06' }, { memberId: 'B', bintang: 1, tanggal: '2026-10-01' }],
    workout: {},
    progress: { A: [{ tanggal: '2026-10-20', berat: 80, pinggang: 90 }, { tanggal: '2026-11-20', berat: 77.5, pinggang: 88 }], B: [{ tanggal: '2026-11-02', berat: 60, pinggang: '' }, { tanggal: '2026-11-25', berat: 61, pinggang: '' }] }
  }));
  assert.equal(r.sessions, 2);
  assert.equal(r.clients, 2);
  assert.equal(r.totalClients, 2);
  assert.equal(r.rating, 4.5);
  assert.equal(r.ratings, 2);
  assert.equal(r.kgDown, 2.5, 'only decreases count, start = last entry before the range');
  assert.equal(r.kgClients, 1);
  assert.equal(r.cmDown, 2);
});

test('ranges: this month, last month (year wrap), 90 days, all time', () => {
  const { env } = setup();
  assert.deepEqual(j(env.call('_posterRange_', 'bulan', '2026-11-28')), { period: 'bulan', from: '2026-11-01', to: '2026-11-28' });
  assert.deepEqual(j(env.call('_posterRange_', 'bulanLalu', '2026-01-10')), { period: 'bulanLalu', from: '2025-12-01', to: '2025-12-31' });
  assert.equal(j(env.call('_posterRange_', '3bulan', '2026-11-28')).from, '2026-08-31');
  assert.equal(j(env.call('_posterRange_', 'semua', '2026-11-28')).from, '');
  assert.equal(j(env.call('_posterRange_', 'x', '2026-11-28')).period, 'bulan');
});

test('client story: only after the client turns on consent in the portal; first name and numbers only', () => {
  const { env, admin, ani } = setup();
  env.call('saveMemberMeasurement', admin, 'PT-A', { tanggal: day(env, -40), berat: 72, pinggang: 82 });
  env.call('saveMemberMeasurement', admin, 'PT-A', { tanggal: day(env, -2), berat: 68.5, pinggang: 78 });
  assert.throws(() => env.call('getPosterStory', admin, 'PT-A'), /belum mengizinkan/);
  env.call('saveMyProfileCard', ani, { poster: true });
  const more = j(env.call('getPortalMore', ani));
  assert.equal(more.profile.poster, true);
  assert.deepEqual(j(env.call('getPosterData', admin, {})).stories, [{ id: 'PT-A', first: 'Ani' }]);
  const st = j(env.call('getPosterStory', admin, 'PT-A'));
  assert.equal(st.first, 'Ani');
  assert.equal(st.berat.change, -3.5);
  assert.equal(st.pinggang.change, -4);
  assert.ok(st.weeks >= 5);
  const s = JSON.stringify(st);
  assert.ok(!s.includes('Anggraini') && !s.includes('6281111111111'), 'no last name, no phone');
  // izin bisa dicabut
  Object.keys(env.cache).filter(k => /pf_/.test(k)).forEach(k => delete env.cache[k]);   // jeda simpan 2 detik
  env.call('saveMyProfileCard', ani, { poster: false });
  assert.throws(() => env.call('getPosterStory', admin, 'PT-A'), /belum mengizinkan/);
  assert.throws(() => env.call('getPosterStory', '', 'PT-A'), /admin|sesi|login/i);
});

test('coach login: own profile and own clients only; no XNK Coach poster', () => {
  const env = seededEnv();
  env.ss.seed('Coaches', [
    ['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif', 'Headline', 'Sertifikasi', 'Prestasi', 'Lokasi', 'Instagram', 'Foto File ID', 'Bagi Hasil Tipe', 'Bagi Hasil Nilai'],
    ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', '', true, '', '', '', '', '', '', 'persen', 50],
    ['C-2', 'Dewi', '6281112229999', 'Yoga', '', '', '', true, '', '', '', '', '', '', 'persen', 40]]);
  const md = env.sheet('MemberData');
  md.rows.find(r => r[0] === 'PT-A')[10] = 'C-1';
  md.rows.find(r => r[0] === 'PT-B')[10] = 'C-2';
  const owner = env.adminToken();
  env.call('setCoachPin', owner, 'C-2', '222222');
  env.call('saveMyProfileCard', env.memberToken(KEY_A), { poster: true });
  const tok = post(env, 'adminLogin', ['222222']).data.token;
  const d = post(env, 'getPosterData', [tok, { coachId: 'C-1' }]).data;
  assert.equal(d.coach.id, 'C-2', 'a coach can never make a poster for another coach');
  assert.deepEqual(d.stories, [], 'Ani belongs to C-1');
  assert.equal(d.xnkCoach, null);
  assert.deepEqual(d.coaches, []);
  assert.equal(post(env, 'getPosterStory', [tok, 'PT-A']).ok, false);
  const o = j(env.call('getPosterData', owner, { coachId: 'C-1' }));
  assert.equal(o.coach.id, 'C-1', 'the owner picks a coach');
  assert.deepEqual(o.coaches.map(c => c.id), ['C-1', 'C-2']);
  assert.deepEqual(o.stories.map(x => x.id), ['PT-A']);
});

test('owner on xnk.my.id gets the XNK Coach poster; prices equal the hub landing', () => {
  const { env, admin } = setup();
  const x = j(env.call('getPosterData', admin, {})).xnkCoach;
  assert.ok(x && x.url === 'https://xnk.web.id');
  assert.deepEqual(x.tiers.map(t => [t.key, t.name, t.bulanan, t.limit]), HARGA.TIERS.map(t => [t.key, t.name, t.bulanan, t.limit]));
});

test('POSTER_ENABLED=false turns the poster off', () => {
  const { env, admin } = setup();
  env.props.POSTER_ENABLED = 'false';
  assert.throws(() => env.call('getPosterData', admin, {}), /dimatikan/);
  assert.equal(env.call('getAppSettings', admin).posterEnabled, false);
});

test('2026-12-18: the coach public page address (Bagikan halaman saya, poster QR) follows SITE_URL; PUBLIC_URL wins', () => {
  const env = seededEnv();
  const from = s => env.call('_publicPageFrom_', s);
  assert.equal(from('https://app.xnkcoach.id/relita'), 'https://xnkcoach.id/relita/');
  assert.equal(from('https://coach.xnkcoach.id/relita/'), 'https://xnkcoach.id/relita/');
  assert.equal(from('https://app.xnkcoach.id/xnk'), 'https://xnkbooking.my.id/');   // the owner's page
  assert.equal(from('https://xnk.web.id/vinna'), 'https://xnk.web.id/vinna/info/');
  assert.equal(from('https://coachvin.my.id'), 'https://coachvin.my.id/klien/');
  assert.equal(from(''), 'https://xnkbooking.my.id/');
  env.props.SITE_URL = 'https://app.xnkcoach.id/relita';
  assert.equal(env.call('_publicPageUrl_'), 'https://xnkcoach.id/relita/');
  assert.equal(env.call('_posterQrUrl_'), 'https://xnkcoach.id/relita/');   // was app.xnkcoach.id/relita/info/ (no page there)
  env.props.PUBLIC_URL = 'https://xnkcoach.id/vinna/';
  assert.equal(env.call('_publicPageUrl_'), 'https://xnkcoach.id/vinna/');
  env.props.PUBLIC_URL = 'javascript:alert(1)';
  assert.equal(env.call('_publicPageUrl_'), 'https://xnkcoach.id/relita/');
  assert.equal(env.call('getAdminBootstrap', env.adminToken()).pageUrl, 'https://xnkcoach.id/relita/');
});

// ── T-3505: slot kosong per hari / minggu / bulan ──
test('last poster day = end of the third month ahead, across a year end and from the last day of a month', () => {
  const { env } = setup();
  assert.equal(env.call('_posterLastDay_', '2026-12-31'), '2027-03-31');
  assert.equal(env.call('_posterLastDay_', '2026-11-30'), '2027-02-28');
  assert.equal(env.call('_posterLastDay_', '2027-01-01'), '2027-04-30');
});

test('getPosterSlots: a month far beyond the 62-day booking window, dates and hours only, clamped to the poster range', () => {
  const { env, admin } = setup();
  const last = env.call('_posterLastDay_', today(env)), from = last.slice(0, 8) + '01';
  const a = j(env.call('getPosterSlots', admin, { from: from, to: last }));
  assert.equal(a.from, from, 'not moved back to today');
  assert.equal(a.days[0].date, from);
  assert.equal(a.days[a.days.length - 1].date, last);
  assert.deepEqual(Object.keys(a.days[0]).sort(), ['closed', 'date', 'dow', 'times']);
  assert.ok(a.days.some(d => d.times.length));
  assert.deepEqual(a.pattern.map(p => p.dow), [1, 2, 3, 4, 5, 6, 0]);
  const s = JSON.stringify(a);
  for (const secret of ['Ani', 'Budi', 'PT-A', '6281111111111', '081222222222', 'Rahasia']) assert.ok(!s.includes(secret), secret);
  const past = j(env.call('getPosterSlots', admin, { from: day(env, -10), to: day(env, -5) }));
  assert.deepEqual(past.days, [], 'past days are left out');
  assert.equal(j(env.call('getPosterSlots', admin, { from: day(env, -3), to: day(env, 2) })).from, today(env));
  assert.deepEqual(j(env.call('getPosterSlots', admin, { from: day(env, 300), to: day(env, 310) })).days, []);
  assert.throws(() => env.call('getPosterSlots', admin, { from: day(env, 1), to: day(env, 33) }), /31 hari/);
  assert.throws(() => env.call('getPosterSlots', admin, { from: 'x', to: day(env, 1) }), /Tanggal/);
  assert.throws(() => env.call('getPosterSlots', '', { from: from, to: last }), /admin|sesi|login/i);
  env.props.POSTER_ENABLED = 'false';
  assert.throws(() => env.call('getPosterSlots', admin, { from: from, to: last }), /dimatikan/);
});

test('getPosterSlots: a 45-minute coach gets the real start times', () => {
  const { env, admin } = setup();
  env.sheet('Schedules').rows.length = 1; // the sample sessions are "in 2 / 3 days" and would take a Monday hour on some weekdays
  env.call('saveCoachAvailability', admin, 'C-1', { senin: [[8, 11]] }, { dur: 45, gap: 0 });
  const a = j(env.call('getPosterSlots', admin, { from: day(env, 1), to: day(env, 14) }));
  assert.deepEqual(a.sesi, { dur: 45, gap: 0 });
  assert.deepEqual(a.days.find(d => d.dow === 1 && d.times.length).times, ['08:00', '08:45', '09:30', '10:15']);
  assert.deepEqual(j(env.call('getPosterData', admin, {})).sesi, { dur: 45, gap: 0 });
});

test('weekly pattern (pure): free on only some dates is marked, past hours of today do not count, a closed weekday is Libur', () => {
  const { env } = setup();
  const d = (date, dow, times, extra) => Object.assign({ date, dow, closed: false, times, past: [] }, extra);
  const p = j(env.call('_posterPattern_', [
    d('2027-01-04', 1, ['08:00', '09:00']), d('2027-01-11', 1, ['08:00']),
    d('2027-01-05', 2, ['16:00'], { past: ['08:00'] }), d('2027-01-12', 2, ['08:00', '16:00']),
    d('2027-01-06', 3, [], { closed: true })]));
  assert.deepEqual(p, [
    { dow: 1, closed: false, times: [{ t: '08:00', some: false }, { t: '09:00', some: true }] },
    { dow: 2, closed: false, times: [{ t: '08:00', some: false }, { t: '16:00', some: false }] },
    { dow: 3, closed: true, times: [] }]);
});

test('getPosterSlots: a coach login only ever gets their own hours', () => {
  const env = seededEnv();
  env.sheet('Schedules').rows.length = 1;
  const owner = env.adminToken();
  const c2 = env.call('saveCoach', owner, { name: 'Dina', phone: '081234567891' }).id;
  env.call('saveCoachAvailability', owner, 'C-1', { senin: [[8, 10]] });
  env.call('saveCoachAvailability', owner, c2, { senin: [[16, 18]] });
  env.call('setCoachPin', owner, c2, '222222');
  const tok = post(env, 'adminLogin', ['222222']).data.token;
  const req = { from: day(env, 1), to: day(env, 8), coachId: 'C-1' };
  const mine = post(env, 'getPosterSlots', [tok, req]).data;
  assert.deepEqual(mine.days.find(d => d.dow === 1).times, ['16:00', '17:00']);
  assert.deepEqual(j(env.call('getPosterSlots', owner, req)).days.find(d => d.dow === 1).times, ['08:00', '09:00']);
});

// ── T-3685: Kirim aplikasi klien ──
test('client app links and message follow the coach address; the new-client message is the same text', () => {
  const env = seededEnv();
  const from = s => JSON.parse(JSON.stringify(env.call('_clientAppFrom_', s)));
  assert.deepEqual(from('https://app.xnkcoach.id/claudia'), { open: 'https://app.xnkcoach.id/claudia', install: 'https://xnkcoach.id/claudia/pasang' });
  assert.deepEqual(from('https://coach.xnkcoach.id/xnk/'), { open: 'https://app.xnkcoach.id/xnk', install: 'https://xnkcoach.id/xnk/pasang' });
  assert.deepEqual(from('https://coachvin.my.id'), { open: 'https://coachvin.my.id/klien/', install: 'https://coachvin.my.id/pasang' });
  assert.equal(env.call('_clientAppFrom_', ''), null);
  env.props.PANEL_URL = 'https://coach.xnkcoach.id/xnk/';   // the owner has no SITE_URL
  assert.equal(env.call('_clientApp_').open, 'https://app.xnkcoach.id/xnk');
  env.props.SITE_URL = 'https://app.xnkcoach.id/claudia';
  const a = env.call('getAdminBootstrap', env.adminToken()).clientApp;
  const want = n => 'Halo Kak' + n + ', ini aplikasi untuk latihan bersama saya.\nBuka dan booking: https://app.xnkcoach.id/claudia\nPasang di HP: https://xnkcoach.id/claudia/pasang\nMasuk cukup dengan nomor WhatsApp ini, tanpa kata sandi.';
  assert.equal(env.call('_clientAppFill_', a.text, 'Sari Dewi'), want(' Sari'));
  assert.equal(env.call('_clientAppFill_', a.text, ''), want(''));
  const add = { name: 'Rina Putri', phone: '081299998888', totalSessions: 4, usedSessions: 0 };
  const text = r => decodeURIComponent(r.waLink.split('?text=')[1]);
  assert.equal(text(env.call('addMember', env.adminToken(), add)), want(' Rina'));
  assert.match(text(env.call('addMember', env.adminToken(), add)), /sudah diperpanjang/);
});
