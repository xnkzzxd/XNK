'use strict';
// T-3507: breaks in the studio's opening hours and days that are closed all day (docs/coachfix/T-3507-studio-breaks.md).
// One day = [open, close], [open, close, [[from, to], …]] with breaks, or [0, 0] = closed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');

const plain = v => JSON.parse(JSON.stringify(v));
const wibDate = d => new Date(Date.now() + d * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const next = dow => { for (let d = 7; d < 14; d++) if (new Date(wibDate(d) + 'T00:00:00Z').getUTCDay() === dow) return wibDate(d); };
const MON = next(1), TUE = next(2);
const at = (date, time) => new Date(date + 'T' + time + ':00+07:00').toISOString();
const DAY = [6, 21];
const WEEK = { 0: [0, 0], 1: [6, 21, [[12, 14]]], 2: [0, 0], 3: [8, 20, [[11, 12], [15, 16]]], 4: DAY, 5: DAY, 6: DAY };

function envWith(week) {
  const env = seededEnv();
  env.sheet('Schedules').rows.length = 1;
  env.saved = env.call('updateAppSettings', env.adminToken(), { businessHours: week || WEEK });
  return env;
}
const day = (env, date) => env.call('getOpenSlots', { from: date, days: 1 })[0];
const free = (env, date) => plain(day(env, date).hours.filter(h => h.free > 0).map(h => h.t || h.hour));
const book = (env, date, from, to, opts) => env.call('clientBookSchedule', env.memberToken(KEY_A), { start: at(date, from), end: at(date, to) }, opts);
const panel = (env, date, from, to) => env.call('addSchedule', env.adminToken(), { memberId: 'PT-C', memberName: 'Citra', phone: '6283', start: at(date, from), end: at(date, to), notes: '' });

test('_studioRanges_: plain day, breaks, closed', () => {
  const env = seededEnv(), r = d => plain(env.callRaw('_studioRanges_', d));
  assert.deepEqual(r([6, 21]), [[6, 21]]);
  assert.deepEqual(r([6, 21, [[12, 14]]]), [[6, 12], [14, 21]]);
  assert.deepEqual(r([8, 20, [[11, 12], [15, 16]]]), [[8, 11], [12, 15], [16, 20]]);
  assert.deepEqual(r([0, 0]), []);
  assert.deepEqual(r(null), []);
});

test('saving: breaks and closed days are kept as sent, wrong ones are refused', () => {
  const env = envWith();
  assert.deepEqual(plain(env.saved.businessHours), plain(WEEK));
  assert.deepEqual(plain(env.call('getBusinessHours')), plain(WEEK));
  const bad = d => assert.throws(() => env.call('updateAppSettings', env.adminToken(), { businessHours: Object.assign({}, WEEK, { 1: d }) }), /Jam operasional tidak valid/, JSON.stringify(d));
  [[6, 21, [[14, 12]]], [6, 21, [[12, 12]]], [6, 21, [[5, 8]]], [6, 21, [[6, 8]]], [6, 21, [[19, 21]]], [6, 21, [[12, 14], [13, 15]]], [6, 21, [[12, 14], [14, 15]]],
    [6, 21, [[15, 16], [12, 13]]], [6, 21, [[12.5, 14]]], [6, 21, [[8, 9], [10, 11], [12, 13]]], [6, 21, 12], [6, 21, [12, 14]], [0, 0, [[1, 2]]], null, [0], [5, 5]].forEach(bad);
  assert.deepEqual(plain(env.call('getBusinessHours')), plain(WEEK), 'nothing changed');
});

test('hourly slots skip the break; a closed day has none', () => {
  const env = envWith();
  assert.deepEqual(free(env, MON), [6, 7, 8, 9, 10, 11, 14, 15, 16, 17, 18, 19, 20]);
  assert.deepEqual(plain(day(env, MON).hours.map(h => h.hour)), [6, 7, 8, 9, 10, 11, 14, 15, 16, 17, 18, 19, 20], 'break hours are not listed at all');
  assert.equal(day(env, TUE).closed, true);
  assert.deepEqual(plain(day(env, TUE).hours), []);
});

test('clients cannot book in the break, across it, or on a closed day', () => {
  const env = envWith();
  assert.throws(() => book(env, MON, '12:00', '13:00'), /di luar jam operasional/);
  assert.throws(() => book(env, MON, '11:00', '13:00'), /di luar jam operasional/);
  assert.throws(() => book(env, TUE, '10:00', '11:00'), /di luar jam operasional/);
  const soft = book(env, MON, '12:00', '13:00', { soft: true });
  assert.equal(soft.status, 'conflict');
  assert.equal(soft.code, 'closed');
  assert.ok(soft.alternatives.length && soft.alternatives.every(a => a.date !== MON || a.hour < 12 || a.hour >= 14), 'the offered hours are outside the break');
  assert.equal(book(env, MON, '14:00', '15:00').status, 'success');
});

test('the panel may still book in the break, with a warning', () => {
  const env = envWith();
  assert.match(panel(env, MON, '12:00', '13:00').warnings[0], /jam operasional/);
  assert.equal((panel(env, MON, '15:00', '16:00').warnings || []).length, 0);
});

test('session lengths restart after the break, with and without the coach\'s own hours', () => {
  const env = envWith(), t = env.adminToken();
  env.call('saveCoachAvailability', t, 'C-1', {}, { dur: 45, gap: 0 });
  const own = free(env, MON);
  assert.ok(own.includes('11:15') && own.includes('14:00') && own.includes('14:45'));
  assert.ok(!own.some(x => x > '11:15' && x < '14:00'));
  env.call('saveCoachAvailability', t, 'C-1', { senin: [[10, 16]], selasa: [[8, 11]] }, { dur: 45, gap: 0 });
  assert.deepEqual(free(env, MON), ['10:00', '10:45', '14:00', '14:45'], '10–16 minus the 12–14 break');
  assert.deepEqual(free(env, TUE), []);
  assert.equal(book(env, MON, '14:45', '15:30', { soft: true }).status, 'success');
  assert.equal(book(env, MON, '12:15', '13:00', { soft: true }).status, 'conflict');
  assert.match(panel(env, MON, '11:30', '12:15').warnings[0], /jam operasional/);
});

test('coach hours may span a studio break or sit on a closed day, but not outside the opening hours', () => {
  const env = envWith(), t = env.adminToken();
  env.call('saveCoachAvailability', t, 'C-1', { senin: [[8, 20]], selasa: [[9, 12]] });
  assert.deepEqual(free(env, MON), [8, 9, 10, 11, 14, 15, 16, 17, 18, 19]);
  assert.deepEqual(plain(env.call('getCoachAvailability', t, 'C-1').week.selasa), [[9, 12]], 'kept for when the studio opens again');
  assert.deepEqual(free(env, TUE), []);
  assert.throws(() => env.call('saveCoachAvailability', t, 'C-1', { senin: [[5, 9]] }), /jam operasional/);
  assert.throws(() => env.call('saveCoachAvailability', t, 'C-1', { selasa: [[9, 25]] }), /jam operasional/);
});

test('reminder text offers no hour inside the break', () => {
  const env = envWith();
  const now = new Date(at(MON, '10:30'));
  const s = env.callRaw('_nearestFreeSlots_', [], now, 3, env.callRaw('_businessHours_'), 7, { coaches: env.callRaw('_activeCoaches_'), rules: [], timeOff: [] });
  assert.deepEqual(plain(s.map(x => x.hour)), [11, 14, 15]);
});

test('booked sessions stay; saving says how many now fall outside', () => {
  const env = seededEnv(), t = env.adminToken();
  env.sheet('Schedules').rows.length = 1;
  panel(env, MON, '12:00', '13:00'); panel(env, TUE, '09:00', '10:00'); panel(env, MON, '16:00', '17:00');
  const res = env.call('updateAppSettings', t, { businessHours: WEEK });
  assert.equal(res.hoursLeftOut, 2);
  assert.equal(env.sheet('Schedules').rows.length, 4);
  assert.equal(env.call('updateAppSettings', t, { businessHours: WEEK }).hoursLeftOut, undefined, 'nothing new the second time');
  assert.equal(env.call('getAppSettings', t).hoursLeftOut, undefined);
});
