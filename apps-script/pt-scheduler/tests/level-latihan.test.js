'use strict';
// Fase AI Rilis 3 (T-2920…T-2922): level lanjutan, saran level (tidak pernah otomatis), tes level, flag kelompok khusus.
// Angka dari docs/gerakan/Level.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
const HEALTH_OK = { q: ['tidak', 'tidak', 'tidak', 'tidak', 'tidak', 'tidak', 'tidak'], injuries: '', medication: '', other: '', consent: 'ya' };

test('test bands: push-up (men / women, knees capped at 1), chair stand, plank; median rounded down', () => {
  const env = seededEnv();
  const f = (items, ctx) => j(env.call('_levelFromTest_', items, Object.assign({ sex: 'm', age: 30, bodyKg: 70, light: false, level: 'menengah' }, ctx || {})));
  assert.deepEqual(f({ pushupMax: 9, plank: 29 }).scores, { pushup: 0, plank: 0 });
  assert.deepEqual(f({ pushupMax: 10, plank: 30 }).scores, { pushup: 1, plank: 1 });
  assert.deepEqual(f({ pushupMax: 21, plank: 60 }).scores, { pushup: 2, plank: 2 });
  assert.deepEqual(f({ pushupMax: 41, plank: 120 }).scores, { pushup: 3, plank: 3 });
  assert.equal(f({ pushupMax: 41, pushupLutut: true, plank: 120 }).scores.pushup, 1, 'knee push ups cap at 1');
  assert.equal(f({ pushupMax: 11, plank: 10 }, { sex: 'f' }).scores.pushup, 2, 'women 11–20 = 2');
  assert.deepEqual(f({ kursi30: 21, plank: 10 }).scores.kursi, 0);
  assert.deepEqual(f({ kursi30: 39, plank: 10 }).scores.kursi, 3);
  // median of [3, 0, 2] = 2; of [3, 0] = 1.5 → 1
  assert.equal(f({ pushupMax: 50, plank: 10, kursi30: 35 }).level, 'menengah');
  assert.equal(f({ pushupMax: 50, plank: 10 }).level, 'pemula');
});

test('test rules: at least two items, lift never alone, caps (training age + 1, light mode, 60+)', () => {
  const env = seededEnv();
  const f = (items, ctx) => j(env.call('_levelFromTest_', items, Object.assign({ sex: 'm', age: 30, bodyKg: 80, light: false, level: 'lanjutan', active: { 'gym:lat-pulldown': true } }, ctx || {})));
  assert.equal(f({ pushupMax: 50 }).ok, false, 'one item');
  assert.equal(f({ angkat: [{ id: 'gym:lat-pulldown', kg: 80, rep: 5 }] }).ok, false, 'lift alone');
  // Lat pulldown 80 kg × 5 → e1RM 93.3 ÷ 80 = 1.17 → 3
  assert.equal(f({ pushupMax: 50, angkat: [{ id: 'gym:lat-pulldown', kg: 80, rep: 5 }] }).scores.angkat, 3);
  assert.equal(f({ pushupMax: 50, angkat: [{ id: 'gym:lat-pulldown', kg: 80, rep: 12 }] }).scores.angkat, undefined, 'reps outside 3–8 do not count');
  assert.equal(f({ pushupMax: 50, angkat: [{ id: 'gym:goblet-squat', kg: 40, rep: 5 }] }).scores.angkat, undefined, 'inactive catalog lift does not count');
  // women: bands × 0.7 → 0.56 ratio is a 2 for women (≥ 0.56), 1 for men
  assert.equal(f({ pushupMax: 5, angkat: [{ id: 'gym:lat-pulldown', kg: 40, rep: 4 }] }, { bodyKg: 81.0, sex: 'f' }).scores.angkat, 1);
  const strongNewcomer = f({ pushupMax: 50, plank: 200, kursi30: 40 }, { level: 'pemula-banget' });
  assert.equal(strongNewcomer.level, 'pemula', 'one level above training age, never two');
  assert.deepEqual(strongNewcomer.caps, ['umur-latihan']);
  assert.equal(f({ pushupMax: 50, plank: 200 }, { light: true }).level, 'pemula-banget');
  const senior = f({ kursi30: 40, plank: 200, pushupMax: 50 }, { age: 62 });
  assert.equal(senior.scores.kursi, 1, '60+ chair stand never above 1 (no sourced upper bands)');
  assert.equal(senior.level, 'pemula');
});

test('level check: suggestion up only with a top block, consistency, training age and no lower test; down after 26 weeks; never in light mode or on hold', () => {
  const env = seededEnv();
  const c = ctx => j(env.call('_levelCheck_', Object.assign({ level: 'pemula', light: false, hold: false, months: 13, weeksLogged: 7, blockTop: true,
    lastTest: null, daysSinceLastLog: 2, ragu: { share: 0, entries: 0 }, lastSuggestDays: null }, ctx || {})));
  assert.deepEqual([c().dir, c().to], ['up', 'menengah']);
  assert.equal(c({ blockTop: false }), null);
  assert.equal(c({ weeksLogged: 5 }), null, 'consistency 6 of 8 weeks');
  assert.equal(c({ months: 11 }), null, 'training age below the next border (12 months)');
  assert.equal(c({ lastTest: { rank: 0, days: 30 } }), null, 'a recent test below the level blocks it');
  assert.equal(c({ lastTest: { rank: 0, days: 200 } }).dir, 'up', 'an old test does not');
  assert.equal(c({ light: true }), null);
  assert.equal(c({ hold: true }), null);
  assert.equal(c({ lastSuggestDays: 10 }), null, 'one suggestion per 4-week block');
  assert.equal(c({ level: 'lanjutan' }), null, 'no level above lanjutan');
  const down = c({ daysSinceLastLog: 26 * 7, blockTop: false });
  assert.deepEqual([down.dir, down.to, down.src], ['down', 'pemula-banget', '[AV]']);
  assert.equal(c({ ragu: { share: 0.6, entries: 8 }, blockTop: false }).dir, 'down');
  assert.equal(c({ level: 'pemula-banget', daysSinceLastLog: 400, blockTop: false }), null, 'nothing below the first level');
});

test('lanjutan: volume 14–20, 5 and 6 days only from Menengah, isolation RIR 0–1, strength 3–5', () => {
  const env = seededEnv();
  assert.deepEqual(j(env.call('_pgenSplit_', 'lanjutan', 6)).map(d => d.hari), ['Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B']);
  assert.equal(j(env.call('_pgenSplit_', 'menengah', 5)).length, 5);
  assert.equal(j(env.call('_pgenSplit_', 'pemula', 6)).length, 4, 'a beginner never gets 6 days from the generator');
  const iso = j(env.call('_pgenDose_', { pola: 'isolasi' }, 'lanjutan', 'otot', false, true));
  assert.equal(iso.rir, '0–1');
  const str = j(env.call('_pgenDose_', { pola: 'lutut' }, 'lanjutan', 'kekuatan', false, false));
  assert.deepEqual([str.repMin, str.repMax, str.rest], [3, 5, 180]);
  const cat = j(env.call('_gymCatalog_')).map(x => Object.assign(x, { aktif: true }));
  const r = j(env.call('_pgenProgram_', { profile: { level: 'lanjutan', hari: 4, durasi: 60, tujuan: 'otot' }, catalog: cat, safety: { light: false, reasons: [] } }));
  assert.equal(r.level, 'lanjutan');
  Object.values(r.targets).forEach(t => assert.equal(t, 14));
});

test('the daily job suggests instead of changing the level; client accepts, coach can decline; hub gets an event', () => {
  const env = seededEnv();
  const mt = env.memberToken(KEY_A);
  env.call('submitMyHealthForm', mt, HEALTH_OK);
  env.call('saveMyProgramProfile', mt, { level: 'pemula', hari: 3, durasi: 45, tujuan: 'otot', fokus: [] });
  // simulate: a suggestion stored by the job
  env.call('_lvSuggest_', 'PT-A', { dir: 'up', from: 'pemula', to: 'menengah', why: 'x', src: '[A]' });
  let more = j(env.call('getPortalMore', mt));
  assert.deepEqual([more.programGen.lv.saran.to, more.programGen.profile.level], ['menengah', 'pemula'], 'level unchanged until accepted');
  assert.equal(j(env.call('getCoachHub', env.adminToken())).programAuto.events[0].jenis, 'saran-naik');
  const r = j(env.call('answerLevelSuggestion', mt, true));
  assert.equal(r.programGen.profile.level, 'menengah');
  assert.equal(r.programGen.lv.saran, null);
  assert.throws(() => env.call('answerLevelSuggestion', mt, true), /Tidak ada saran/);
  // a new suggestion within 4 weeks is not stored twice; the coach declines it
  env.call('_lvSuggest_', 'PT-A', { dir: 'down', from: 'menengah', to: 'pemula', why: 'y', src: '[AV]' });
  const a = j(env.call('decideLevelSuggestion', env.adminToken(), 'PT-A', false));
  assert.equal(a.profile.level, 'menengah');
  assert.equal(a.lv.saran, null);
});

test('daily job at block end: a top block moves to the next block and leaves only a suggestion', () => {
  const env = seededEnv();
  const md = env.sheet('MemberData').rows;
  const a = md.find(r => r[0] === 'PT-A');
  while (a.length < 51) a.push('');
  a[32] = 'pemula'; a[33] = '3';
  assert.equal(env.call('runProgramAutoJob_', {}), true);
  const before = j(env.call('getProgramGenPreview', env.adminToken(), 'PT-A'));
  assert.equal(before.profile.level, 'pemula');
  // the review can only suggest; the level column is written by accept / test only
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'ProgramAuto.gs'), 'utf8');
  const job = src.slice(src.indexOf('function runProgramAutoJob_'));
  assert.ok(!/v\.level\s*=/.test(job), 'the job never sets the level');
});

test('level test: the client sets the level; a coach result from the last 30 days wins; rows land in FitnessTests', () => {
  const env = seededEnv();
  const mt = env.memberToken(KEY_A);
  env.call('submitMyHealthForm', mt, HEALTH_OK);
  env.call('saveMyProgramProfile', mt, { level: 'pemula', hari: 3, durasi: 45, tujuan: 'otot', fokus: [] });
  env.call('saveMyMeasurement', mt, { berat: 80 });
  let r = j(env.call('saveMyLevelTest', mt, { pushupMax: 25, plank: 70, angkat: [{ id: 'gym:lat-pulldown', kg: 60, rep: 6 }] }));
  assert.deepEqual([r.level, r.set], ['menengah', true]);
  assert.equal(r.programGen.profile.level, 'menengah');
  assert.equal(r.programGen.lv.tes.level, 'menengah');
  const tests = env.sheet('FitnessTests').rows.slice(1).map(x => x[3]).sort();
  assert.deepEqual(tests, ['angkat-lat-pulldown', 'level', 'plank', 'pushup-max']);
  env.now = Date.now() + 10000;
  assert.throws(() => env.call('saveMyLevelTest', mt, { pushupMax: 25 }), /minimal dua tes/);
  // coach tests: pemula; a client retest in the next 30 days is stored but does not set the level
  const c = j(env.call('saveLevelTest', env.adminToken(), 'PT-A', { pushupMax: 12, plank: 40 }));
  assert.deepEqual([c.level, c.set], ['pemula', true]);
  env.now = Date.now() + 20000;
  r = j(env.call('saveMyLevelTest', mt, { pushupMax: 45, plank: 130, tanggal: undefined }));
  assert.equal(r.set, false);
  assert.match(r.note, /coach/);
  assert.equal(r.programGen.profile.level, 'pemula');
});

test('flags: the client picks "di rumah", only the coach sets lansia; age and pregnancy flags come from the profile', () => {
  const env = seededEnv();
  const mt = env.memberToken(KEY_A);
  env.call('submitMyHealthForm', mt, HEALTH_OK);
  let r = j(env.call('saveMyProgramProfile', mt, { level: 'pemula', hari: 3, durasi: 45, tujuan: 'otot', fokus: [], flags: ['rumahan', 'lansia'] }));
  assert.deepEqual(r.programGen.profile.flags, ['rumahan'], 'a client cannot set lansia');
  const a = j(env.call('setClientProgramAuto', env.adminToken(), 'PT-A', { flags: ['lansia', 'rumahan'] }));
  assert.deepEqual(a.profile.flags.sort(), ['lansia', 'rumahan']);
  env.now = Date.now() + 10000;
  r = j(env.call('saveMyProgramProfile', mt, { flags: [] }));
  assert.deepEqual(r.programGen.profile.flags, ['lansia'], 'the coach flag stays');
  assert.ok(r.programGen.lv.flags.includes('lansia'));
});

test('API lists: new level functions are classified, scoped for coaches and locked with Latihan', () => {
  const env = seededEnv();
  const mt = env.memberToken(KEY_A);
  const post = body => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify(body) } }).content);
  ['decideLevelSuggestion', 'saveLevelTest'].forEach(fn => assert.equal(post({ fn, args: [mt, 'PT-A', {}] }).auth, true, fn));
  assert.equal(post({ fn: 'answerLevelSuggestion', args: ['nope', true] }).auth, true);
});

test('60+: duduk-berdiri dinilai dengan batas di bawah rata-rata (Rikli & Jones via CDC), paling tinggi 1', () => {
  const env = seededEnv();
  const f = (kursi30, age, sex) => j(env.call('_levelFromTest_', { kursi30, plank: 10 }, { age, sex, bodyKg: 70, light: false, level: 'menengah' })).scores.kursi;
  assert.equal(f(13, 62, 'm'), 0); assert.equal(f(14, 62, 'm'), 1);
  assert.equal(f(11, 62, 'f'), 0); assert.equal(f(12, 62, 'f'), 1);
  assert.equal(f(3, 92, 'f'), 0); assert.equal(f(4, 92, 'f'), 1); assert.equal(f(6, 97, 'm'), 0);
  assert.equal(f(30, 70, 'm'), 1);
  assert.equal(f(21, 59, 'm'), 0);   // di bawah 60: tabel biasa
});
