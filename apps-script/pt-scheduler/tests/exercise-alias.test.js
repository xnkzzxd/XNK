'use strict';
// Fase U (T-1603): manual exercise names → library merge (exact only), coach aliases, muscle guesses. Read-time only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
const set = (berat, rep) => ({ berat, rep });

// Tanggal relatif: catatan latihan hanya boleh sampai 90 hari ke belakang.
const hariLalu = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), HARI1 = hariLalu(30), HARI4 = hariLalu(27);

test('norm: case, punctuation, equipment synonyms and word order do not matter', () => {
  const env = seededEnv();
  const n = x => env.call('_exNorm_', x);
  assert.equal(n('Seated Cable Row'), n('cable seated row'));
  assert.equal(n('Lat Pull Down (kabel)'), n('cable lat pulldown'));
  assert.equal(n('Push-ups'), n('push up'));
  assert.equal(n('Leg Press 45в°'), n('Leg Press (45°)'));
  assert.notEqual(n('lat pulldown'), n('cable lat pulldown'), 'a missing equipment word is not the same exercise');
  assert.equal(n('  '), '');
});

test('guess: the gym list and common manual names get a muscle; unknown names get none', () => {
  const env = seededEnv();
  const g = x => { const r = env.call('_exGuessMuscles_', x); return r ? r.target + '/' + r.bodyPart : null; };
  assert.equal(g('Chest fly machine'), 'pectorals/chest');
  assert.equal(g('Incline push up'), 'pectorals/chest');
  assert.equal(g('Lat pulldown'), 'lats/back');
  assert.equal(g('Seated cable row'), 'upper back/back');
  assert.equal(g('Squat machine'), 'quads/upper legs');
  assert.equal(g('Leg press 45'), 'quads/upper legs');
  assert.equal(g('Hip thrust machine'), 'glutes/upper legs');
  assert.equal(g('Leg extension'), 'quads/upper legs');
  assert.equal(g('Leg curl'), 'hamstrings/upper legs');
  assert.equal(g('Triceps pushdown'), 'triceps/upper arms');
  assert.equal(g('Hammer curl'), 'biceps/upper arms');
  assert.equal(g('Rear delt fly'), 'delts/shoulders');
  assert.equal(g('Treadmill'), 'cardiovascular system/cardio');
  assert.equal(g('Calf raise'), 'calves/lower legs');
  assert.equal(g('Plank'), 'abs/waist');
  assert.equal(g('Zumba sesi'), null);
});

test('resolve: exact library name merges to its Exercise ID; a guess only fills muscles', () => {
  const env = seededEnv();
  const merged = j(env.call('_exResolve_', '', 'seated cable row', '', ''));
  assert.deepEqual([merged.exId, merged.bodyPart, merged.target, merged.src], ['0861', 'back', 'upper back', 'pustaka']);
  // T-2961: an unsure near match fills muscles from the best library match but never merges.
  const near = j(env.call('_exResolve_', '', 'Lat pulldown', '', ''));
  assert.deepEqual([near.exId, near.bodyPart, near.target, near.src], ['', 'back', 'lats', 'mirip']);
  assert.ok(near.like, 'the best match is named');
  const kept = j(env.call('_exResolve_', '', 'Lat pulldown', 'shoulders', ''));
  assert.equal(kept.bodyPart, 'shoulders', 'a body part the user chose is never replaced');
});

test('workout reads: manual rows count under their muscle, merged rows share history with the library exercise', () => {
  const env = seededEnv();
  const t = env.adminToken();
  env.call('saveWorkoutLog', t, 'PT-A', HARI1, '', [{ gerakan: 'Seated cable row', sets: [set(30, 12)] }, { gerakan: 'Lat pulldown', sets: [set(35, 10)] }]);
  env.call('saveWorkoutLog', t, 'PT-A', HARI4, '', [{ exId: '0861', gerakan: 'Seated Cable Row', sets: [set(32.5, 12)] }]);
  const r = j(env.call('getWorkoutLog', t, 'PT-A'));
  const items = r.days.flatMap(d => d.items);
  const row = items.filter(i => i.key === 'ex:0861');
  assert.equal(row.length, 2, 'both days are one exercise');
  assert.equal(r.last['ex:0861'].sets[0].berat, 32.5);
  const lat = items.find(i => i.gerakan === 'Lat pulldown');
  assert.equal(lat.bodyPart, 'back');
  assert.equal(lat.target, 'lats');
  assert.equal(env.sheet('WorkoutLog').rows[1][6], '', 'the sheet keeps the manual row as it was');
});

test('saving a day again replaces merged manual rows instead of doubling them', () => {
  const env = seededEnv();
  const t = env.adminToken();
  env.call('saveWorkoutLog', t, 'PT-A', HARI1, '', [{ gerakan: 'Seated cable row', sets: [set(30, 12), set(30, 12)] }]);
  env.call('saveWorkoutLog', t, 'PT-A', HARI1, '', [{ exId: '0861', gerakan: 'Seated Cable Row', sets: [set(30, 12)] }]);
  assert.equal(env.sheet('WorkoutLog').rows.length, 2, 'header + one set');
});

test('T-1638: a hidden duplicate ID shares history, records and day rewrites with its main exercise', () => {
  const env = seededEnv();
  const t = env.adminToken();
  // 1463 = second GIF of Leg Press (45°), main ID 0739 (tools/exercise-dupes.json)
  assert.equal(j(env.call('_exResolve_', '1463', 'Leg Press 2 (45°)', '', '')).exId, '0739');
  assert.equal(env.call('_exKeyOf_', '1463', 'x'), env.call('_exKeyOf_', '0739', 'x'));
  assert.equal(j(env.call('_exResolve_', '0739', 'Leg Press (45°)', '', '')).exId, '0739', 'a main ID is untouched');
  assert.equal(j(env.call('_exResolve_', '0861', 'Seated Cable Row', '', '')).exId, '0861');
  env.call('saveWorkoutLog', t, 'PT-A', HARI1, '', [{ exId: '1463', gerakan: 'Leg Press 2 (45°)', bodyPart: 'upper legs', target: 'glutes', sets: [set(80, 10)] }]);
  env.call('saveWorkoutLog', t, 'PT-A', HARI4, '', [{ exId: '0739', gerakan: 'Leg Press (45°)', sets: [set(90, 10)] }]);
  const r = j(env.call('getWorkoutLog', t, 'PT-A'));
  const items = r.days.flatMap(d => d.items);
  assert.equal(items.filter(i => i.key === 'ex:0739').length, 2, 'both days are one exercise');
  assert.ok(!items.some(i => i.key === 'ex:1463'));
  assert.equal(r.last['ex:0739'].sets[0].berat, 90);
  assert.equal(String(env.sheet('WorkoutLog').rows[1][6]), '1463', 'the sheet keeps the original ID');
  // saving the first day again with the main ID replaces the duplicate-ID row
  const before = env.sheet('WorkoutLog').rows.length;
  env.call('saveWorkoutLog', t, 'PT-A', HARI1, '', [{ exId: '0739', gerakan: 'Leg Press (45°)', sets: [set(82.5, 10)] }]);
  assert.equal(env.sheet('WorkoutLog').rows.length, before, 'no doubled rows');
});

test('aliases: coach maps a manual name to a library exercise or a muscle; delete removes it; validation', () => {
  const env = seededEnv();
  const t = env.adminToken();
  env.call('saveWorkoutLog', t, 'PT-A', HARI1, '', [{ gerakan: 'Lat pulldown', sets: [set(35, 10)] }, { gerakan: 'Zumba sesi', sets: [{ durasi: 1800 }] }]);
  let m = j(env.call('getManualExercises', t));
  assert.deepEqual(m.items.map(i => [i.nama, i.src]).sort(), [['Lat pulldown', 'mirip'], ['Zumba sesi', '']]);
  assert.ok(m.targets.includes('lats'));
  m = j(env.call('saveExerciseAlias', t, [{ nama: 'Lat pulldown', exId: '0150' }, { nama: 'Zumba sesi', target: 'cardiovascular system' }]));
  const lat = m.items.find(i => i.nama === 'Lat pulldown');
  assert.deepEqual([lat.exId, lat.src], ['0150', 'alias']);
  assert.equal(m.items.find(i => i.nama === 'Zumba sesi').bodyPart, 'cardio');
  const r = j(env.call('getWorkoutLog', t, 'PT-A'));
  assert.ok(r.last['ex:0150'], 'aliased rows join the library exercise history');
  m = j(env.call('saveExerciseAlias', t, [{ nama: 'lat PULLDOWN', hapus: true }]));
  assert.equal(m.items.find(i => i.nama === 'Lat pulldown').src, 'mirip');
  assert.equal(env.sheet('ExerciseAlias').rows.length, 2);
  assert.throws(() => env.call('saveExerciseAlias', t, [{ nama: 'X', exId: 'nope' }]), /tidak ditemukan/);
  assert.throws(() => env.call('saveExerciseAlias', t, [{ nama: 'X', target: 'jantung' }]), /tidak dikenal/);
  assert.throws(() => env.call('saveExerciseAlias', t, [{ nama: 'X' }]), /Pilih gerakan pustaka atau otot/);
  assert.throws(() => env.call('saveExerciseAlias', t, []), /tidak valid/);
});

test('program items: a manual name identical to the library gets its Exercise ID on read', () => {
  const env = seededEnv();
  const t = env.adminToken();
  env.call('saveMemberProgram', t, 'PT-A', '# Hari A\nSeated cable row | 3x12\nLat pulldown | 3x10');
  const p = j(env.call('getMemberProgram', t, 'PT-A'));
  assert.deepEqual(p.days[0].items.map(i => i.exId), ['0861', '']);
});

// Fase AI (T-2960/T-2961): smart matcher for own exercise names.
test('matcher: typos, Indonesian words, word order and abbreviations reach the right library exercise', () => {
  const env = seededEnv();
  const m = x => j(env.call('_exMatch_', x));
  const sure = { 'Seated cabel row': '0861', 'row cable seated': '0861', 'Leg pres': '0739', 'leg press mesin': '0739', 'angkat panggul barbell': '1060',
    'Push up lutut': '3211', 'Leg curl duduk': '0599', 'RDL dumbbell': '1459', 'Bench press dumbel': '0289', 'Bulgarian split squat dumbbell': '0410', 'face pull': '7744' };
  Object.keys(sure).forEach(k => { const r = m(k); assert.equal(r.id, sure[k], k); assert.equal(r.sure, true, k + ' is sure'); });
  assert.equal(m('Zumba sesi').id, '', 'nothing similar');
});

test('matcher: never sure across equipment or when two exercises tie', () => {
  const env = seededEnv();
  const m = x => j(env.call('_exMatch_', x));
  const sq = m('Squat');
  assert.equal(sq.sure, false, 'Squat (Barbell) and Bodyweight Squat tie');
  const hip = m('Hip thrust');
  assert.equal(hip.sure, false, 'barbell or dumbbell is unknown');
  const kb = m('kettlebell bench press');
  assert.equal(kb.sure, false, 'no kettlebell bench press: never merged into another equipment');
});

test('resolve: sure match merges (history joins), unsure fills muscles without merging; every resolved own name has a muscle', () => {
  const env = seededEnv();
  const t = env.adminToken();
  const r1 = j(env.call('_exResolve_', '', 'Seated cabel row', '', ''));
  assert.deepEqual([r1.exId, r1.src], ['0861', 'cocok']);
  const r2 = j(env.call('_exResolve_', '', 'Lat pulldown', '', ''));
  assert.deepEqual([r2.exId, r2.src, r2.target], ['', 'mirip', 'lats']);
  env.call('saveWorkoutLog', t, 'PT-A', HARI1, '', [{ gerakan: 'Seated cabel row', sets: [set(30, 12)] }]);
  env.call('saveWorkoutLog', t, 'PT-A', HARI4, '', [{ exId: '0861', gerakan: 'Seated Cable Row', sets: [set(32.5, 12)] }]);
  const r = j(env.call('getWorkoutLog', t, 'PT-A'));
  assert.equal(r.days.flatMap(d => d.items).filter(i => i.key === 'ex:0861').length, 2, 'the typo joins the library history');
  ['Squat', 'Hip thrust', 'jongkok', 'bicep curl', 'chest fly', 'Treadmill', 'Leg pres'].forEach(n => {
    const x = j(env.call('_exResolve_', '', n, '', ''));
    assert.ok(x.target, n + ' has a muscle');
  });
});

test('library muscles: _exMuscles_ gives main and helper muscles, duplicates use their main exercise', () => {
  const env = seededEnv();
  const lp = j(env.call('_exMuscles_', '2330'));
  assert.deepEqual(lp.utama, ['lats']);
  assert.ok(lp.pendukung.includes('biceps'));
  assert.deepEqual(j(env.call('_exMuscles_', '1463')), j(env.call('_exMuscles_', '0739')));
  assert.equal(env.call('_exMuscles_', 'nope'), null);
});
