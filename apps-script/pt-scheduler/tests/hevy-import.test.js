'use strict';
// Impor latihan dari Hevy (2026-12-15): workouts.csv → WorkoutLog + WorkoutSessions untuk satu klien.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
const HEAD = '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"';
const row = (title, start, end, ex, i, type, kg, reps, extra) => [title, start, end, '', ex, '', (extra && extra.note) || '', i, type, kg, reps, '', (extra && extra.sec) || '', (extra && extra.rpe) || '']
  .map(v => typeof v === 'number' ? String(v) : '"' + String(v).replace(/"/g, '""') + '"').join(',');
function csv(env) {
  const d1 = 'Aug 11, 2026, 7:11 AM', e1 = 'Aug 11, 2026, 8:20 AM';
  const d2 = 'Dec 1, 2026, 6:05 PM', e2 = 'Dec 1, 2026, 7:00 PM';
  return [HEAD,
    row('Upper', d1, e1, 'Bench Press (Barbell)', 0, 'warmup', 20, 10),
    row('Upper', d1, e1, 'Bench Press (Barbell)', 1, 'normal', 40, 8, { note: 'Grip "lebar", siku aman', rpe: 7.5 }),
    row('Upper', d1, e1, 'Bench Press (Barbell)', 2, 'failure', 40, 6),
    row('Upper', d1, e1, 'Wall Sit', 0, 'normal', '', '', { sec: 30 }),
    row('Upper', d1, e1, 'Gerakan Rahasia Coach', 0, 'normal', 5, 12),
    row('Lower', d2, e2, 'Leg Press (Machine)', 0, 'dropset', 100, 10),
    row('Lower', d2, e2, 'Leg Press (Machine)', 1, 'normal', '', ''),
  ].join('\r\n') + '\r\n';
}

test('Hevy CSV: parse days, times, set kinds, quoted notes', () => {
  const env = seededEnv();
  const p = j(env.call('_hevyParse_', csv(env)));
  assert.equal(p.days.length, 2);
  const a = p.days[0];
  assert.equal(a.tanggal, '2026-08-11');
  assert.equal(a.mulai, '2026-08-11T07:11:00+07:00');
  assert.equal(a.judul, 'Upper');
  const bench = a.entries[0];
  assert.deepEqual(bench.sets.map(s => s.jenis), ['w', '', 'gagal']);
  assert.equal(bench.sets[1].rpe, 8);
  assert.equal(bench.catatan, 'Grip "lebar", siku aman');
  assert.equal(a.entries[1].sets[0].durasi, 30);
  assert.equal(p.days[1].mulai, '2026-12-01T18:05:00+07:00');
  assert.equal(p.days[1].entries[0].sets.length, 1, 'an empty set is dropped');
  assert.deepEqual(j(env.call('_hevyTime_', '15 Dec 2026, 07:10')), { tanggal: '2026-12-15', jam: '07:10' });
  assert.deepEqual(j(env.call('_hevyTime_', '2026-12-15 19:10:00')), { tanggal: '2026-12-15', jam: '19:10' });
  assert.throws(() => env.call('_hevyParse_', 'a,b\n1,2\n'), /bukan file workouts\.csv/);
});

test('import: dry run counts, write adds logs + sessions, matched names get an Exercise ID, re-import adds nothing', () => {
  const env = seededEnv(), admin = env.adminToken();
  const before = env.sheet('WorkoutLog') ? env.sheet('WorkoutLog').rows.length : 0;
  const dry = j(env.call('importHevyWorkouts', admin, 'PT-A', csv(env), { dry: true }));
  assert.equal(dry.baru, 2);
  assert.equal(dry.sets, 6);
  assert.deepEqual(dry.tidakDikenal, ['Gerakan Rahasia Coach']);
  assert.equal((env.sheet('WorkoutLog') ? env.sheet('WorkoutLog').rows.length : 0), before, 'dry run writes nothing');
  const r = j(env.call('importHevyWorkouts', admin, 'PT-A', csv(env), {}));
  assert.equal(r.baru, 2);
  const rows = env.sheet('WorkoutLog').rows.filter(x => x[1] === 'PT-A');
  assert.equal(rows.length, 6);
  const bench = rows.find(x => x[7] === 'Bench Press (Barbell)');
  assert.ok(bench[6], 'library name gets an Exercise ID');
  assert.equal(bench[17], 'hevy');
  assert.ok(r.workout && r.workout.sessions.some(s => s.tanggal === '2026-12-01'));
  const ses = env.sheet('WorkoutSessions').rows.filter(x => x[1] === 'PT-A');
  assert.equal(ses.length, 2);
  assert.equal(ses.find(x => x[2] === '2026-08-11')[7], 69 * 60, 'duration from start → end');
  const again = j(env.call('importHevyWorkouts', admin, 'PT-A', csv(env), {}));
  assert.equal(again.baru, 0);
  assert.equal(again.ada, 2);
  assert.equal(env.sheet('WorkoutLog').rows.filter(x => x[1] === 'PT-A').length, 6);
});

test('import: a day the client already logged is never overwritten; guarded by admin token', () => {
  const env = seededEnv(), admin = env.adminToken();
  env.call('saveWorkoutLog', admin, 'PT-A', env.call('_todayWib_'), '', [{ gerakan: 'Leg press', sets: [{ berat: 80, rep: 10 }] }]);
  const t = env.call('_todayWib_');
  const [y, m, d] = t.split('-').map(Number);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
  const text = [HEAD, row('Hari ini', `${mon} ${d}, ${y}, 7:00 AM`, `${mon} ${d}, ${y}, 8:00 AM`, 'Squat (Barbell)', 0, 'normal', 60, 5)].join('\n');
  const r = j(env.call('importHevyWorkouts', admin, 'PT-A', text, {}));
  assert.equal(r.baru, 0);
  assert.equal(r.ada, 1);
  assert.ok(!env.sheet('WorkoutLog').rows.some(x => x[7] === 'Squat (Barbell)'));
  assert.throws(() => env.call('importHevyWorkouts', '', 'PT-A', text, {}), /admin|sesi|login/i);
  assert.throws(() => env.call('importHevyWorkouts', admin, 'PT-A', HEAD + '\n', {}), /kosong|Tidak ada/);
  void KEY_A;
});
