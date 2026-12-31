'use strict';
// Fase AU: komposisi tubuh (T-3900) dan laporan awal klien (T-3901).
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, KEY_B } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
const PLAN = 'x'.repeat(40);
function setup(tier) {
  const env = seededEnv();
  if (tier) { env.props.HUB_SECRET = PLAN; env.props.XNK_PLAN = JSON.stringify({ tier }); }
  return { env, ani: env.memberToken(KEY_A), budi: env.memberToken(KEY_B), admin: env.adminToken() };
}
const today = env => env.call('_todayWib_');
const ago = (env, n) => env.call('_addDaysIso_', today(env), -n);
const nut = (env, admin, o) => env.call('saveClientNutrition', admin, 'PT-A', Object.assign({ tinggi: 170, jk: 'L', umur: 30, goal: 'turun', aktif: true }, o));
const kalOf = (env, admin) => { const t = env.call('getClientNutrition', admin, 'PT-A').target; return { kal: t.kal, bmr: t.bmr }; };

test('estimates follow the published formulas and stay empty where they do not hold', () => {
  const { env } = setup();
  const e = j(env.call('_kompEst_', { kg: 70, cm: 170, waist: 85, sex: 'L', age: 30, asia: true }));
  // RFM 64 - 20*170/85 = 24; Lee 0.244*70 + 7.8*1.7 + 6.6 - 2.94 - 1.2 - 3.3 = 29.5; Watson 2.447 - 2.8548 + 18.258 + 23.534 = 41.38 L
  assert.deepEqual(e, { lemak: 24, lemakKg: 16.8, otot: 29.5, air: 59.1, visceral: null });
  const w = j(env.call('_kompEst_', { kg: 60, cm: 160, waist: 80, sex: 'P', age: 30, asia: true }));
  assert.equal(w.lemak, 36);
  assert.equal(w.air, 49.7);
  assert.equal(env.call('_kompEst_', { kg: 95, cm: 170, waist: 105, sex: 'L', age: 30 }).otot, null, 'BMI 30 ke atas');
  for (const bad of [{ age: 17 }, { age: null }, { sex: '' }, { cm: 0 }]) {
    const r = env.call('_kompEst_', Object.assign({ kg: 70, cm: 170, waist: 85, sex: 'L', age: 30 }, bad));
    assert.ok(['lemak', 'lemakKg', 'otot', 'air', 'visceral'].every(k => r[k] === null), JSON.stringify(bad));
  }
});

test('without a scale the numbers are marked as estimates; a typed number wins and is never mixed into the chart with them', () => {
  const { env, ani, admin } = setup();
  nut(env, admin);
  let k = j(env.call('saveMyMeasurement', ani, { berat: 70, pinggang: 85 })).komposisi;
  assert.equal(k.kini.lemak.est, true);
  assert.equal(k.kini.visceral, null);
  assert.deepEqual(k.seri.lemak, []);
  k = j(env.call('saveMyMeasurement', ani, { komposisi: { alat: 'tanita', lemak: '21,5', visceral: 8 } })).komposisi;
  assert.deepEqual(k.kini.lemak, { v: 21.5, d: today(env), by: 'klien', alat: 'tanita', est: false });
  assert.equal(k.kini.lemakKg.v, 15.1, 'kg dihitung dari berat hari itu');
  assert.equal(k.kini.otot.est, true, 'yang belum diketik tetap perkiraan');
  assert.equal(k.seri.lemak[0].pts.length, 1);
  assert.equal(env.sheet('Progress').rows.length, 2, 'tanpa ukuran biasa tidak menambah baris Progress');
});

test('two scale types stay in separate lines, and a client entry never overwrites the coach entry of that day', () => {
  const { env, ani, admin } = setup();
  env.call('saveMemberMeasurement', admin, 'PT-A', { tanggal: ago(env, 30), berat: 72, komposisi: { alat: 'inbody', lemak: 25, otot: 30 } });
  env.call('saveMemberMeasurement', admin, 'PT-A', { berat: 71, komposisi: { alat: 'inbody', lemak: 24 } });
  const k = j(env.call('saveMyMeasurement', ani, { komposisi: { alat: 'omron', lemakKg: 14.2 } })).komposisi;
  assert.deepEqual(k.seri.lemak.map(s => [s.alat, s.pts.map(p => p.v)]), [['inbody', [25, 24]], ['omron', [20]]]);
  assert.equal(env.sheet('KomposisiTubuh').rows.length, 4);
  assert.deepEqual(k.riwayat.map(r => r.by).sort(), ['coach', 'coach', 'klien']);
  // Sesama hari, orang, timbangan: satu baris; lemak % baru menghitung ulang kg.
  env.call('saveMyMeasurement', ani, { komposisi: { alat: 'omron', lemak: 19 } });
  assert.equal(env.sheet('KomposisiTubuh').rows.length, 4);
  assert.equal(j(env.call('getMyProgress', ani)).komposisi.kini.lemakKg.v, 13.5);
});

test('wrong composition input is refused before anything is written', () => {
  const { env, ani } = setup();
  assert.throws(() => env.call('saveMyMeasurement', ani, { berat: 70, komposisi: { lemak: 20 } }), /jenis timbangan/);
  assert.throws(() => env.call('saveMyMeasurement', ani, { berat: 70, komposisi: { alat: 'omron', visceral: 45 } }), /visceral/);
  assert.throws(() => env.call('saveMyMeasurement', ani, { berat: 70, komposisi: { alat: 'lain', lemakKg: 60 } }), /tidak cocok/);
  assert.throws(() => env.call('saveMyMeasurement', ani, { komposisi: { alat: 'lain' } }), /minimal satu/);
  assert.ok(!env.sheet('Progress') || env.sheet('Progress').rows.length < 2);
});

test('only body fat from the coach moves the calorie target; estimates and client numbers do not', () => {
  const { env, ani, admin } = setup();
  nut(env, admin);
  env.call('saveMemberMeasurement', admin, 'PT-A', { berat: 80, pinggang: 95 });
  const before = kalOf(env, admin);
  env.call('saveMyMeasurement', ani, { komposisi: { alat: 'lain', lemak: 12 } });
  assert.deepEqual(kalOf(env, admin), before);
  env.call('saveMemberMeasurement', admin, 'PT-A', { komposisi: { alat: 'inbody', lemak: 30 } });
  const after = kalOf(env, admin);
  assert.notEqual(after.bmr, before.bmr);
  assert.equal(env.call('_nutBulkCalories_')['PT-A'], after.kal, 'pengingat makan memakai angka yang sama');
});

test('clients delete only their own numbers; coaches delete any', () => {
  const { env, ani, budi, admin } = setup();
  const mine = j(env.call('saveMyMeasurement', ani, { komposisi: { alat: 'lain', lemak: 20 } })).komposisi.riwayat[0].id;
  assert.throws(() => env.call('deleteMyComposition', budi, mine), /tidak ditemukan/);
  const c = j(env.call('saveMemberMeasurement', admin, 'PT-A', { komposisi: { alat: 'inbody', lemak: 22 } })).komposisi.riwayat.find(r => r.by === 'coach').id;
  assert.throws(() => env.call('deleteMyComposition', ani, c), /coach/);
  env.call('deleteMyComposition', ani, mine);
  assert.deepEqual(j(env.call('deleteMemberComposition', admin, c)).komposisi.riwayat, []);
});

test('Free and Starter get no composition; weight keeps working', () => {
  for (const tier of ['free', 'starter']) {
    const { env, ani } = setup(tier);
    assert.equal(env.call('saveMyMeasurement', ani, { berat: 70 }).komposisi, null);
    assert.throws(() => env.call('saveMyMeasurement', ani, { komposisi: { alat: 'lain', lemak: 20 } }), /paket coach/);
  }
});

// ── Laporan awal ─────────────────────────────────────────────────────────────

function filled() {
  const x = setup(), { env, admin } = x;
  nut(env, admin, { kondisi: [] });
  env.call('saveMemberMeasurement', admin, 'PT-A', { tanggal: ago(env, 60), berat: 80, pinggang: 95 });
  env.call('saveAssessment', admin, 'PT-A', { goal: 'Lebih bugar', coachNotes: 'RAHASIA COACH', bodyFat: 27 });
  env.call('saveMemberMeasurement', admin, 'PT-A', { tanggal: ago(env, 5), berat: 76, pinggang: 90, dada: 100 });
  env.call('saveFitnessTests', admin, 'PT-A', { tanggal: ago(env, 20), values: { pushup: 12 } });
  env.call('saveFitnessTests', admin, 'PT-A', { tanggal: ago(env, 2), values: { pushup: 20 } });
  return x;
}
const uk = (r, k) => r.ukuran.find(u => u.key === k);

test('the report uses the first value of each item, fills gaps with later ones, and follows a new start date', () => {
  const { env, admin } = filled();
  let r = j(env.call('getMemberBaseline', admin, 'PT-A'));
  assert.equal(uk(r, 'berat').v, 80);
  assert.equal(r.tanggal, ago(env, 60));
  assert.equal(uk(r, 'dada').v, 100);
  assert.equal(uk(r, 'dada').d, ago(env, 5));
  assert.equal(uk(r, 'lemak').v, 27);
  assert.ok(!uk(r, 'lemak').est);
  assert.equal(uk(r, 'otot').est, true);
  assert.equal(uk(r, 'visceral'), undefined);
  assert.equal(r.tes[0].v, 12);
  assert.equal(r.tubuh.target.berat, 76, '5 % dari berat awal');
  assert.equal(r.tubuh.targetPinggang, 84);
  r = j(env.call('saveMemberBaseline', admin, 'PT-A', { mulai: ago(env, 10) }));
  assert.equal(uk(r, 'berat').v, 76);
  assert.equal(r.tes[0].v, 20);
  assert.throws(() => env.call('saveMemberBaseline', admin, 'PT-A', { mulai: env.call('_addDaysIso_', today(env), 1) }), /masa depan/);
});

test('the client opens it only after the coach shares it, and never gets private notes, the phone or the coach list', () => {
  const { env, admin, ani, budi } = filled();
  assert.throws(() => env.call('getMyBaseline', ani), /belum tersedia/);
  assert.equal(j(env.call('getPortalMore', ani)).baseline, null);
  env.call('saveMemberBaseline', admin, 'PT-A', { siap: true, pesan: 'Selamat datang.' });
  assert.deepEqual(j(env.call('getPortalMore', ani)).baseline, { siap: true });
  const r = j(env.call('getMyBaseline', ani)), s = JSON.stringify(r);
  assert.equal(r.pesan, 'Selamat datang.');
  assert.ok(!('kurang' in r) && !('atur' in r) && !('dasar' in r));
  assert.ok(!/RAHASIA/.test(s));
  const phone = String(env.sheet('MemberData').rows.find(x => x[0] === 'PT-A')[2]).replace(/\D/g, '').slice(-8);
  assert.ok(phone && !s.includes(phone));
  assert.throws(() => env.call('getMyBaseline', budi), /belum tersedia/);
  env.call('saveMemberBaseline', admin, 'PT-A', { siap: false });
  assert.throws(() => env.call('getMyBaseline', ani), /belum tersedia/);
});

test('Free and Starter: the report holds goal, weight, measurements and program only', () => {
  const x = filled(), { env, admin } = x;
  env.props.HUB_SECRET = PLAN; env.call('hubPlan', PLAN, { tier: 'free' });
  const r = j(env.call('getMemberBaseline', admin, 'PT-A'));
  assert.equal(r.dasar, true);
  assert.equal(uk(r, 'berat').v, 80);
  assert.ok(!uk(r, 'lemak') && !r.tes.length && !r.soal.length && !r.gizi && !r.foto.length);
});

test('under 18 or with a caution tag there is no adult category or weight target', () => {
  const { env } = setup();
  for (const v of [{ umur: 16 }, { risiko: true }]) {
    const b = j(env.call('_laBody_', Object.assign({ berat: 80, pinggang: 95, tinggi: 170, umur: 30, goal: 'turun' }, v)));
    assert.deepEqual(b, { bmi: null, whtr: null, rentang: null, target: null, targetPinggang: null });
  }
});

test('fat mass comes from the same entry as body fat %, so the two numbers always agree', () => {
  const { env, admin } = setup();
  nut(env, admin);
  env.call('saveMemberMeasurement', admin, 'PT-A', { tanggal: ago(env, 60), komposisi: { alat: 'inbody', lemak: 30 } });
  env.call('saveMemberMeasurement', admin, 'PT-A', { tanggal: ago(env, 40), berat: 80 });
  env.call('saveMemberMeasurement', admin, 'PT-A', { tanggal: ago(env, 20), berat: 76, komposisi: { alat: 'inbody', lemak: 28 } });
  const u = {};
  j(env.call('getMemberBaseline', admin, 'PT-A')).ukuran.forEach(x => { u[x.key] = x; });
  assert.deepEqual([u.lemak.v, u.lemakKg.v, u.lemakKg.d, u.lemakKg.alat], [30, 24, ago(env, 60), 'InBody']);
});
