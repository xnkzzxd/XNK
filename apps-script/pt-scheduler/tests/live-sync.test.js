'use strict';
// Sinkron latihan coach ↔ klien (T-3000…T-3004, docs/sinkron/): cek versi ringan, latihan di detail sesi,
// simpan terakhir menang, dan baris sesi yang tanggalnya sudah jadi tanggal sungguhan.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const bench = sets => ({ exId: '0025', gerakan: 'Bench press', bodyPart: 'chest', target: 'pectorals', sets });
const s = (berat, rep) => ({ berat, rep });

test('version check: a coach save changes the client version; the client and the coach see the same version', () => {
  const env = seededEnv();
  const t = env.adminToken(), a = env.memberToken(KEY_A);
  const v1 = env.call('getMyDataVer', a);
  assert.ok(v1.ver && v1.day);
  assert.equal(env.call('getMemberDataVer', t, 'PT-A').ver, v1.ver);
  env.call('saveWorkoutLog', t, 'PT-A', env.call('_todayWib_'), '', [bench([s(60, 10)])]);
  const v2 = env.call('getMyDataVer', a);
  assert.notEqual(v2.ver, v1.ver, 'coach save bumps the version the portal polls');
  assert.equal(env.call('getMemberDataVer', t, 'PT-A').ver, v2.ver);
  assert.equal(j(env.call('getPortalMore', a)).ver, v2.ver, 'same version as getPortalMore');
});

test('version check: the member function needs a member token, the admin one an admin token', () => {
  const env = seededEnv();
  assert.throws(() => env.call('getMyDataVer', env.adminToken()), /AUTH_REQUIRED|Sesi berakhir/);
  assert.throws(() => env.call('getMemberDataVer', env.memberToken(KEY_A), 'PT-A'), /AUTH_REQUIRED|Sesi admin/);
  assert.throws(() => env.call('getMemberDataVer', env.adminToken(), 'PT-X'), /Klien tidak ditemukan/);
  const r = post(env, 'getMyDataVer', [env.memberToken(KEY_A)]);
  assert.equal(r.ok, true, 'reachable through doPost');
});

test('session briefing carries the day\'s workout (client-logged, no Schedule ID) and this session\'s own note', () => {
  const env = seededEnv();
  const t = env.adminToken(), a = env.memberToken(KEY_A);
  const today = env.call('_todayWib_');
  const sc = env.sheet('Schedules');
  const row = sc.rows.find(r => r[0] === 'SCH-A1');
  row[4] = new Date().toISOString(); row[5] = new Date(Date.now() + 3600000).toISOString();
  let b = env.call('getSessionBriefing', t, 'SCH-A1');
  assert.equal(b.workout, null, 'nothing logged yet');
  assert.equal(b.note, null);
  env.call('logMyWorkout', a, today, [bench([s(40, 10), s(40, 8)])], { cid: 'wl-x', rasa: 4, catatan: 'Enak' });
  env.call('saveSessionNote', t, 'SCH-A1', { dilatih: 'Dada', fokus: 'Tempo' });
  b = j(env.call('getSessionBriefing', t, 'SCH-A1'));
  assert.equal(b.workout.tanggal, today);
  assert.equal(b.workout.items.length, 1);
  assert.equal(b.workout.items[0].sets.length, 2);
  assert.equal(b.workout.items[0].oleh, 'klien');
  assert.equal(b.workout.session.rasa, 4);
  assert.deepEqual(b.note, { dilatih: 'Dada', fokus: 'Tempo', rpe: '' });
});

test('latest save wins both ways: coach edit replaces client sets, client edit replaces coach sets', () => {
  const env = seededEnv();
  const t = env.adminToken(), a = env.memberToken(KEY_A);
  const today = env.call('_todayWib_');
  env.call('logMyWorkout', a, today, [bench([s(40, 10), s(40, 10), s(40, 10), s(40, 10)])]);
  env.call('saveWorkoutLog', t, 'PT-A', today, '', [bench([s(40, 10), s(40, 10)])]);
  assert.equal(env.call('getWorkoutLog', t, 'PT-A').days[0].items[0].sets.length, 2);
  env.context.CacheService.getScriptCache().remove('throttle_wk_PT-A');
  env.call('logMyWorkout', a, today, [bench([s(40, 10)])]);
  assert.equal(env.call('getMyWorkout', a).days[0].items[0].sets.length, 1);
  assert.equal(env.sheet('WorkoutLog').rows.length - 1, 1);
});

test('a session row whose date cell became a real date is updated, not duplicated', () => {
  const env = seededEnv();
  const t = env.adminToken();
  const today = env.call('_todayWib_');
  env.call('saveWorkoutLog', t, 'PT-A', today, '', [bench([s(60, 10)])], { rasa: 3, catatan: 'a' });
  const ws = env.sheet('WorkoutSessions');
  assert.equal(ws.rows.length - 1, 1);
  ws.rows[1][2] = new Date(today + 'T00:00:00+07:00');   // Sheets mengubah teks jadi tanggal
  env.call('saveWorkoutLog', t, 'PT-A', today, '', [bench([s(60, 8)])], { rasa: 5, catatan: 'b' });
  assert.equal(ws.rows.length - 1, 1, 'one row per client and day');
  assert.equal(env.call('getWorkoutLog', t, 'PT-A').sessions[0].rasa, 5);
});
