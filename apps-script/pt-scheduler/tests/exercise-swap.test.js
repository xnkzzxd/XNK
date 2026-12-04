'use strict';
// Fase AI Rilis 6 (T-2950…T-2953): tukar gerakan — peringkat, alasan, program coach / otomatis / rutinitas sendiri,
// Kembalikan dan Kunci gerakan ini dari coach, pilihan tukar ikut program (logger tanpa sinyal).
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
const rowOf = (env, id) => env.call('_memberRowOrThrow_', id).row;
const subs = (env, gerakan, reason, extra) => {
  const ctx = Object.assign(j(env.call('_tukarCtx_', rowOf(env, 'PT-A'), reason || '')), extra || {});
  return j(env.call('_exSubstitutes_', j(env.call('_tukarInfo_', { gerakan }, ctx.eligible)), ctx));
};
const COACH = [{ hari: 'Hari A', items: [{ gerakan: 'Leg Press (45°)', set: 3, rep: '10' }, { gerakan: 'Lat Pulldown (Cable)', set: 3, rep: '10' }] },
  { hari: 'Hari B', items: [{ gerakan: 'Leg Press (45°)', set: 3, rep: '12' }] }];

test('ranker: at most 5, gym catalog first, a reason line, never the same exercise', () => {
  const env = seededEnv();
  const o = subs(env, 'Leg Press (45°)');
  assert.ok(o.length > 0 && o.length <= 5);
  assert.ok(o[0].gym, 'an active catalog lift comes first');
  assert.ok(o.every(x => /^(Same pattern|Same muscles)/.test(x.why) && x.utama.length));
  assert.ok(o.every(x => x.gerakan !== 'Leg Press (45°)'));
  assert.ok(o.some(x => x.utama.includes('quads')));
});

test('ranker: "sulit" prefers machines and cables; "sakit" avoids the same joint', () => {
  const env = seededEnv();
  const hard = subs(env, 'Lat Pulldown (Cable)', 'sulit', { prof: 'full' });
  assert.ok(hard.every(x => !/^(Pull Up|Chin Up|Muscle Up)$/.test(x.gerakan)), hard.map(x => x.gerakan).join(', '));
  const knee = subs(env, 'Squat (Barbell)', 'sakit');
  assert.ok(knee.length > 0);
  assert.ok(knee.every(x => /^Easier on the knees/.test(x.why)));
  assert.ok(knee.every(x => !/Squat|Lunge|Leg Press|Leg Extension/.test(x.gerakan)), knee.map(x => x.gerakan).join(', '));
});

test('ranker: home profile (badan) offers only bodyweight / band choices', () => {
  const env = seededEnv();
  const o = subs(env, 'Barbell Bench Press', '', { prof: 'badan', eligible: [] });
  assert.ok(o.length > 0);
  assert.ok(o.every(x => !/Machine|Cable|Barbell|Dumbbell|Smith/.test(x.gerakan)), o.map(x => x.gerakan).join(', '));
});

test('coach program: a client swap changes that day only, the coach sees it and can undo or lock it', () => {
  const env = seededEnv();
  const tok = env.adminToken(), mt = env.memberToken(KEY_A);
  env.call('_programWrite_', 'PT-A', null, COACH);
  const opts = j(env.call('getMySwapOptions', mt, { gerakan: 'Leg Press (45°)' }, 'suka')).options;
  const pick = opts[1];
  const r = j(env.call('swapMyExercise', mt, { hari: 'Hari A' }, { gerakan: 'Leg Press (45°)' }, pick, 'suka'));
  assert.equal(r.kind, 'coach');
  assert.equal(r.program.days[0].items[0].gerakan, pick.gerakan);
  assert.equal(r.program.days[1].items[0].gerakan, 'Leg Press (45°)', 'other day untouched');
  const pre = r.program.swaps.options['ex:0150']; // Rilis 2a: 2330 is a hidden duplicate of Hevy's 0150
  assert.ok(pre && pre.o.length && pre.pin === false, 'swap options travel with the program, keyed as the browser sees the item');
  // Not one of the server's choices → refused.
  env.now = Date.now() + 10000;
  assert.throws(() => env.call('swapMyExercise', mt, { hari: 'Hari B' }, { gerakan: 'Leg Press (45°)' }, { gerakan: 'Handstand Push Up' }, ''), /tidak tersedia/);
  const b = j(env.call('getClientBundle', tok, 'PT-A'));
  assert.equal(b.swaps.list.length, 1);
  assert.equal(b.swaps.list[0].to.gerakan, pick.gerakan);
  assert.equal(b.swaps.list[0].reason, 'suka');
  const u = j(env.call('undoClientSwap', tok, 'PT-A', b.swaps.list[0].id));
  assert.equal(u.swaps.list[0].status, 'kembali');
  assert.equal(j(env.call('_programDays_', 'PT-A')).days[0].items[0].gerakan, 'Leg Press (45°)');
  const key = j(env.call('_exKeyOf_', '', 'Leg Press (45°)'));
  const l = j(env.call('setExerciseSwapLock', tok, 'PT-A', key, true));
  assert.deepEqual(l.swaps.pinned, [key]);
  env.now = Date.now() + 20000;
  assert.throws(() => env.call('swapMyExercise', mt, { hari: 'Hari A' }, { gerakan: 'Leg Press (45°)' }, pick, ''), /dikunci coach/);
  assert.throws(() => env.call('setExerciseSwapLock', tok, 'PT-A', 'bukan kunci', true), /tidak valid/);
  assert.equal(j(env.call('getMyProgram', mt)).swaps.options['ex:0739'].pin, true, 'the lock reaches the logger');
});

test('"sakit" adds the joint to the client\'s Pantangan Gerakan', () => {
  const env = seededEnv();
  const mt = env.memberToken(KEY_A);
  env.call('_programWrite_', 'PT-A', null, COACH);
  const opts = j(env.call('getMySwapOptions', mt, { gerakan: 'Leg Press (45°)' }, 'sakit')).options;
  const r = j(env.call('swapMyExercise', mt, { hari: 'Hari A' }, { gerakan: 'Leg Press (45°)' }, opts[0], 'sakit'));
  assert.equal(r.joint, 'lutut');
  assert.ok(j(env.call('_pgProfileFrom_', rowOf(env, 'PT-A'))).pantangan.includes('lutut'));
});

test('own routine: rewritten at once, nothing recorded for the coach', () => {
  const env = seededEnv();
  const tok = env.adminToken(), mt = env.memberToken(KEY_A);
  env.call('_programWrite_', 'PT-A', null, [{ hari: 'Rutin Saya', items: [{ gerakan: 'Lat Pulldown (Cable)', set: 3, rep: '10' }] }], { own: true });
  const opts = j(env.call('getMySwapOptions', mt, { gerakan: 'Lat Pulldown (Cable)' })).options;
  const r = j(env.call('swapMyExercise', mt, { hari: 'Rutin Saya', own: true }, { gerakan: 'Lat Pulldown (Cable)' }, opts[0], ''));
  assert.equal(r.kind, 'own');
  assert.equal(r.program.own[0].items[0].gerakan, opts[0].gerakan);
  assert.equal(j(env.call('getClientBundle', tok, 'PT-A')).swaps.list.length, 0);
});

test('auto program: the swap lasts when the program is rebuilt', () => {
  const env = seededEnv();
  const mt = env.memberToken(KEY_A);
  const prof = { level: 'pemula', hari: 3, durasi: 60, tujuan: 'otot', auto: true };
  const r0 = j(env.call('saveMyProgramProfile', mt, prof));
  const it = r0.program.days[0].items.find(x => x.jenis !== 'waktu');
  const opts = j(env.call('getMySwapOptions', mt, it)).options;
  const pick = opts.find(o => !r0.program.days.some(d => d.items.some(x => x.gerakan === o.gerakan)));
  const r = j(env.call('swapMyExercise', mt, { hari: r0.program.days[0].hari }, it, pick, 'alat'));
  assert.equal(r.kind, 'auto');
  const has = p => p.days.some(d => d.items.some(x => x.gerakan === pick.gerakan));
  assert.ok(has(r.program));
  assert.ok(r.program.days.every(d => d.items.every(x => x.gerakan !== it.gerakan)), 'every day with it');
  env.now = Date.now() + 10000;
  const again = j(env.call('saveMyProgramProfile', mt, prof));
  assert.ok(has(again.program), 'kept after a rebuild');
});
