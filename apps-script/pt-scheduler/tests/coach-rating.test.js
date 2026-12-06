'use strict';
// Fase AK (T-3200+): rating klien di profil coach + laporan rating coach.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, inDays } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const RH = ['ID', 'Schedule ID', 'Member ID', 'Tanggal', 'Bintang', 'Komentar', 'Izin Testimoni', 'Dibuat Pada'];
const EH = ['ID', 'Member ID', 'Paket', 'Tanggal', 'Motivasi', 'Keselamatan', 'Kepuasan', 'Komunikasi', 'Profesionalisme', 'Komentar', 'Izin Testimoni', 'Dibuat Pada'];
const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** Dua coach: Ani (PT-A) milik C-1, Budi (PT-B) milik C-2. SCH-A1 = C-1, SCH-B1 = C-2. */
function twoCoaches() {
  const env = seededEnv();
  env.ss.seed('Coaches', [
    ['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'],
    ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', '', true],
    ['C-2', 'Dewi', '6281112229999', 'Yoga', '', '', '', true],
  ]);
  env.sheet('MemberData').rows.find(r => r[0] === 'PT-A')[10] = 'C-1';
  env.sheet('MemberData').rows.find(r => r[0] === 'PT-B')[10] = 'C-2';
  env.sheet('Schedules').rows.find(r => r[0] === 'SCH-B1')[8] = 'C-2';
  return env;
}

function seedReviews(env, ratings, evals) {
  env.ss.seed('SessionRatings', [RH].concat(ratings || []));
  env.ss.seed('PackageEvaluations', [EH].concat(evals || []));
}

test('pure calc: average, star bars, aspects, minimum count, consent and hidden filters', () => {
  const env = seededEnv();
  const R = (stars, o) => Object.assign({ key: 'sesi:' + Math.random(), kind: 'sesi', name: 'Ani Anggraini', stars, aspects: null, text: '', izin: false, hidden: false, date: '2026-12-01', dibuat: '' }, o || {});
  const two = env.call('_coachRatingCalc_', [R(5), R(4)], 3, 5);
  assert.equal(two.count, 2);
  assert.equal(two.avg, null, 'under the minimum: no average');
  assert.equal(two.dist, null);
  const list = [R(5, { text: 'Mantap', izin: true, date: '2026-12-03' }), R(4, { text: 'Rahasia', izin: false }), R(3, { text: 'Disembunyikan', izin: true, hidden: true }),
    R(4.6, { kind: 'paket', aspects: { motivasi: 5, keselamatan: 4, kepuasan: 5, komunikasi: 4, profesionalisme: 5 }, text: 'Bagus', izin: true, date: '2026-12-02' })];
  const c = j(env.call('_coachRatingCalc_', list, 3, 5));
  assert.equal(c.count, 4);
  assert.equal(c.avg, 4.2);
  assert.deepEqual(c.dist, [2, 1, 1, 0, 0]);   // 4.6 rounds to 5
  assert.equal(c.aspects.komunikasi, 4);
  assert.deepEqual(c.recent.map(r => r.text), ['Mantap', 'Bagus'], 'newest first, consented and not hidden only');
  assert.equal(c.recent[0].name, 'Ani A.', 'names are masked');
  assert.ok(!JSON.stringify(c).includes('Rahasia') && !JSON.stringify(c).includes('Disembunyikan'));
});

test('pure report: 12 months, 30-day drop warning and lowest aspect with a tip', () => {
  const env = seededEnv();
  const today = '2026-12-06';
  const R = (stars, date, aspects) => ({ stars, date, aspects: aspects || null });
  const asp = { motivasi: 5, keselamatan: 5, kepuasan: 5, komunikasi: 3, profesionalisme: 5 };
  const list = [R(5, '2026-10-20', asp), R(5, '2026-10-25', asp), R(5, '2026-11-01', asp), R(4, '2026-11-20'), R(4, '2026-11-25'), R(4, '2026-12-01')];
  const rep = j(env.call('_ratingReportCalc_', list, today, 3));
  assert.equal(rep.months.length, 12);
  assert.equal(rep.months[11].ym, '2026-12');
  assert.equal(rep.months[10].count, 3);
  assert.deepEqual(rep.drop, { now: 4, before: 5, delta: -1, down: true });
  assert.equal(rep.lowAspect.key, 'komunikasi');
  assert.match(rep.lowAspect.tip, /WhatsApp/);
  assert.equal(env.call('_ratingReportCalc_', list.slice(0, 2), today, 3).drop, null);
});

test('attribution: a session rating goes to the coach of that session, a package evaluation to the client coach', () => {
  const env = twoCoaches();
  seedReviews(env, [
    ['RTG-1', 'SCH-A1', 'PT-A', day(-3), 5, 'Rizky hebat', 'ya', inDays(-3)],
    ['RTG-2', 'SCH-B1', 'PT-A', day(-2), 2, 'Sesi dengan Dewi', 'ya', inDays(-2)],   // Ani once trained with Dewi
    ['RTG-3', 'SCH-A1', 'PT-A', day(-1), 4, '', '', inDays(-1)],
  ], [
    ['EVL-1', 'PT-B', 'Regular 8', day(-1), 5, 5, 5, 5, 5, 'Paket Budi', 'ya', inDays(-1)],
  ]);
  const list = env.call('getCoaches');
  const r1 = list.find(c => c.id === 'C-1').rating, r2 = list.find(c => c.id === 'C-2').rating;
  assert.equal(r1.count, 2);
  assert.equal(r2.count, 2);
  assert.ok(r2.recent.some(x => x.text === 'Sesi dengan Dewi'));
  assert.ok(r2.recent.some(x => x.text === 'Paket Budi' && x.src === 'paket'));
  assert.ok(!r1.recent.some(x => x.text === 'Sesi dengan Dewi'));
});

test('profile page: own rating, own comments, stats.rating from the app; the switch off gives the old answer', () => {
  const env = seededEnv();
  const mt = env.memberToken(KEY_A);
  seedReviews(env, [
    ['RTG-1', 'SCH-A1', 'PT-A', day(-3), 5, 'Hebat', 'ya', inDays(-3)],
    ['RTG-2', 'SCH-A1', 'PT-A', day(-2), 4, 'Tanpa izin', '', inDays(-2)],
    ['RTG-3', 'SCH-B1', 'PT-B', day(-1), 3, '', '', inDays(-1)],
  ]);
  const p = j(env.call('getMyCoach', mt));
  assert.equal(p.rating.count, 3);
  assert.equal(p.rating.avg, 4);
  assert.equal(p.stats.rating, 4);
  assert.deepEqual(p.testimonials.map(t => t.text), ['Hebat']);
  assert.ok(!JSON.stringify(p).includes('Tanpa izin'));
  assert.ok(!JSON.stringify(p).includes('PT-A'));
  env.call('updateAppSettings', env.adminToken(), { coachRatingPublic: false });
  const off = j(env.call('getMyCoach', mt));
  assert.equal(off.rating, undefined);
  assert.equal(env.call('getCoaches')[0].rating, undefined);
  assert.deepEqual(Object.keys(off).sort(), ['coach', 'rescheduleCutoffHours', 'solo', 'stats', 'status', 'testimonials']);
});

test('getCoachReviews: public, consented and not hidden only, 20 per page, newest first', () => {
  const env = seededEnv();
  const rows = [];
  for (let i = 0; i < 25; i++) rows.push(['RTG-' + i, 'SCH-A1', 'PT-A', day(-30 + i), 5, 'Komentar ' + i, 'ya', inDays(-30 + i)]);
  rows.push(['RTG-X', 'SCH-A1', 'PT-A', day(0), 1, 'Rahasia', '', inDays(0)]);
  seedReviews(env, rows);
  const p0 = j(env.call('getCoachReviews', 'C-1', 0));
  assert.equal(p0.items.length, 20);
  assert.equal(p0.items[0].text, 'Komentar 24');
  assert.equal(p0.more, true);
  assert.equal(p0.total, 25);
  assert.equal(p0.summary.count, 26, 'stars of unconsented reviews still count');
  const p1 = j(env.call('getCoachReviews', 'C-1', 1));
  assert.equal(p1.items.length, 5);
  assert.equal(p1.more, false);
  assert.ok(!JSON.stringify(p0).includes('Rahasia') && !JSON.stringify(p0).includes('PT-A'));
  assert.equal(post(env, 'getCoachReviews', ['C-1', 0]).ok, true, 'reachable without a token');
});

test('setReviewHidden: owner hides and shows a comment, stars still count, cache is busted', () => {
  const env = seededEnv(), t = env.adminToken();
  seedReviews(env, [
    ['RTG-1', 'SCH-A1', 'PT-A', day(-3), 5, 'Hebat', 'ya', inDays(-3)],
    ['RTG-2', 'SCH-A1', 'PT-A', day(-2), 5, 'Kata kasar', 'ya', inDays(-2)],
    ['RTG-3', 'SCH-A1', 'PT-A', day(-1), 2, '', '', inDays(-1)],
  ]);
  assert.equal(env.call('getCoaches')[0].rating.recent.length, 2);
  assert.equal(env.call('setReviewHidden', t, 'sesi:RTG-2', true).hidden, true);
  const sh = env.sheet('SessionRatings').rows;
  assert.equal(sh[0][8], 'Disembunyikan');
  assert.equal(sh.find(r => r[0] === 'RTG-2')[8], 'ya');
  const r = env.call('getCoaches')[0].rating;
  assert.deepEqual(r.recent.map(x => x.text), ['Hebat']);
  assert.equal(r.count, 3);
  assert.equal(r.avg, 4);
  assert.deepEqual(j(env.call('previewCoachProfile', t)).rating.hidden.map(x => x.text), ['Kata kasar']);
  env.call('setReviewHidden', t, 'sesi:RTG-2', false);
  assert.equal(env.call('getCoaches')[0].rating.recent.length, 2);
  assert.throws(() => env.call('setReviewHidden', t, 'sesi:NOPE', true), /Ulasan tidak ditemukan/);
  assert.throws(() => env.call('setReviewHidden', t, 'x:1', true), /Ulasan tidak ditemukan/);
  assert.throws(() => env.call('setReviewHidden', null, 'sesi:RTG-1', true), /AUTH_REQUIRED/);
});

test('rateSession busts the shared cache so a new rating shows on the profile, and queues a push group "ulasan"', () => {
  const env = seededEnv();
  seedReviews(env, [['RTG-1', 'SCH-A1', 'PT-A', day(-3), 5, '', '', inDays(-3)], ['RTG-2', 'SCH-A1', 'PT-A', day(-3), 5, '', '', inDays(-3)]]);
  const row = env.sheet('Schedules').rows.find(r => r[0] === 'SCH-B1');
  row[4] = inDays(-1); row[5] = inDays(-0.96); row[7] = 'completed'; row[10] = inDays(-0.96);
  assert.equal(env.call('getCoaches')[0].rating.avg, null);
  env.call('rateSession', env.memberToken(require('./fixtures').KEY_B), 'SCH-B1', 2, 'Kurang', true);
  const r = env.call('getCoaches')[0].rating;
  assert.equal(r.count, 3);
  assert.equal(r.avg, 4);
  assert.equal(env.call('_pushGroupOf_', 'ulasan'), 'ulasan');
});

test('coach scope: a coach reads and hides only its own reviews; the owner gets the comparison table', () => {
  const env = twoCoaches();
  seedReviews(env, [
    ['RTG-1', 'SCH-A1', 'PT-A', day(-3), 5, 'Untuk Rizky', '', inDays(-3)],
    ['RTG-2', 'SCH-B1', 'PT-B', day(-2), 3, 'Untuk Dewi', 'ya', inDays(-2)],
  ]);
  const owner = env.adminToken();
  env.call('setCoachPin', owner, 'C-1', '111111');
  const tokA = post(env, 'adminLogin', ['111111']).data.token;
  const rep = post(env, 'getRatingReport', [tokA, 'C-2']);
  assert.equal(rep.ok, true);
  assert.equal(rep.data.coachId, 'C-1', 'a coach always gets its own report');
  assert.deepEqual(rep.data.reviews.map(r => r.text), ['Untuk Rizky'], 'unconsented comments are visible to the coach itself');
  assert.deepEqual(rep.data.coaches, []);
  const no = post(env, 'setReviewHidden', [tokA, 'sesi:RTG-2', true]);
  assert.equal(no.ok, false);
  assert.match(no.error, /Ulasan tidak ditemukan/);
  assert.equal(post(env, 'setReviewHidden', [tokA, 'sesi:RTG-1', true]).ok, true);
  const all = j(env.call('getRatingReport', owner, 'C-2'));
  assert.equal(all.coachId, 'C-2');
  assert.deepEqual(all.coaches.map(c => [c.id, c.count]), [['C-1', 1], ['C-2', 1]]);
  assert.throws(() => env.call('getRatingReport', owner, 'NOPE'), /Coach tidak ditemukan/);
});

test('coach hub: reviews card with unseen count; markReviewsSeen clears it', () => {
  const env = seededEnv(), t = env.adminToken();
  seedReviews(env, [['RTG-1', 'SCH-A1', 'PT-A', day(-1), 5, 'Hebat', '', inDays(-1)]]);
  let hub = j(env.call('getCoachHub', t));
  assert.equal(hub.reviews.count, 1);
  assert.equal(hub.reviews.unseen, 1);
  assert.equal(hub.reviews.recent[0].name, 'Ani Anggraini');
  env.call('markReviewsSeen', t);
  hub = j(env.call('getCoachHub', t));
  assert.equal(hub.reviews.unseen, 0);
});

test('landing stats use the merged rating once there are enough reviews', () => {
  const env = seededEnv();
  seedReviews(env, [
    ['RTG-1', 'SCH-A1', 'PT-A', day(-3), 5, '', '', inDays(-3)],
    ['RTG-2', 'SCH-A1', 'PT-A', day(-2), 4, '', '', inDays(-2)],
    ['RTG-3', 'SCH-A1', 'PT-A', day(-1), 3, '', '', inDays(-1)],
  ]);
  const st = env.call('getLandingStats');
  assert.equal(st.avgRating, 4);
  assert.equal(st.reviewCount, 3);
  assert.equal(st.satisfactionPct, 80);
});

test('old Google Form: merged only into the owner\'s own coach, form comments can be hidden by the owner only', () => {
  const env = twoCoaches();
  env.props.COACH_SELF_ID = 'C-1';
  try { env.call('_readEvaluasiRows_'); } catch (e) { /* opens the external sheet */ }
  const id = Object.keys(env.external)[0];
  const form = new Date('2026-11-01T03:00:00Z');
  env.external[id].seed('Form', [
    ['Waktu', 'Email', 'Nama Lengkap', 'Sesi', 'M', 'K', 'P', 'Kom', 'Pro', '', '', '', '', '', 'Cerita', 'Consent'],
    [form, '', 'Sari Lestari', '12', 5, 5, 5, 4, 5, '', '', '', '', '', 'Coach Rizky sabar', 'Ya, boleh'],
    [form, '', 'Tono', '8', 4, 4, 4, 4, 4, '', '', '', '', '', 'Tanpa izin', 'Tidak'],
  ]);
  const list = env.call('getCoaches');
  const r1 = list.find(c => c.id === 'C-1').rating, r2 = list.find(c => c.id === 'C-2').rating;
  assert.equal(r1.count, 2);
  assert.equal(r2.count, 0);
  assert.deepEqual(r1.recent.map(x => [x.name, x.text, x.src]), [['Sari L.', 'Coach Rizky sabar', 'form']]);
  const owner = env.adminToken();
  const key = r1.recent[0].key;
  assert.match(key, /^form:[0-9a-f]{16}$/);
  env.call('setCoachPin', owner, 'C-1', '111111');
  const tokA = post(env, 'adminLogin', ['111111']).data.token;
  assert.equal(post(env, 'setReviewHidden', [tokA, key, true]).ok, false, 'a coach cannot hide old form rows');
  env.call('setReviewHidden', owner, key, true);
  assert.deepEqual(env.call('getCoaches').find(c => c.id === 'C-1').rating.recent, []);
  assert.ok(env.props.RATING_FORM_HIDDEN.includes(key.slice(5)));
});
