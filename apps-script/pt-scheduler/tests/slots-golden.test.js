'use strict';
// T-3503: a coach who sets no session length keeps hourly slots, byte for byte. tests/golden/slots-hourly.json was
// recorded from the code BEFORE session length existed (GOLDEN_WRITE=1 node --test tests/slots-golden.test.js);
// never record it again to make this test pass, unless the hourly behaviour itself is meant to change.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const crypto = require('crypto');
const { seededEnv, KEY_A, KEY_B, SCHEDULE_HEADERS } = require('./fixtures');

const FILE = path.join(__dirname, 'golden', 'slots-hourly.json');
const NOW = Date.parse('2030-01-07T09:20:00+07:00');   // a Monday
const MON = '2030-01-07', TUE = '2030-01-08', WED = '2030-01-09', THU = '2030-01-10';
const at = (date, time) => new Date(date + 'T' + time + ':00+07:00').toISOString();

/** Fixed clock and a repeatable Math.random, so IDs and "past" never change between runs. */
function frozen() {
  const env = seededEnv();
  env.now = NOW;
  vm.runInContext(`(function () {
    const Real = Date; let n = 0;
    Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(${NOW}); } static now() { return ${NOW}; } };
    Math.random = function () { n++; return (n % 997) / 997; };
  })();`, env.context);
  env.props.BOOKING_MAX_DAYS_AHEAD = '8';
  return env;
}

const HEAD = ['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'];
function world(coaches, tweak) {
  const env = frozen();
  env.ss.seed('Coaches', [HEAD].concat(coaches.map(id => [id, 'Coach ' + id, '62811122233' + id.slice(-1), 'Strength', '', '', '', true])));
  env.ss.seed('Schedules', [SCHEDULE_HEADERS.concat(['Kelas ID']),
    ['S-1', 'PT-A', 'Ani', '6281', at(TUE, '10:00'), at(TUE, '11:00'), '', 'read', 'C-1', 'Coach C-1', '', '', ''],
    ['S-2', 'PT-B', 'Budi', '6282', at(TUE, '13:30'), at(TUE, '14:30'), '', 'read', 'C-1', 'Coach C-1', '', '', ''],   // off the hour
    ['S-3', 'PT-B', 'Budi', '6282', at(WED, '08:00'), at(WED, '09:30'), '', 'read', '', '', '', '', ''],                 // no coach
    ['S-4', 'PT-C', 'Citra', '6283', at(WED, '15:00'), at(WED, '16:00'), '', 'read', 'C-1', 'Coach C-1', '', '', 'KLS-1'],
    ['S-5', 'PT-B', 'Budi', '6282', at(WED, '15:00'), at(WED, '16:00'), '', 'read', 'C-1', 'Coach C-1', '', '', 'KLS-1'],
    ['S-6', 'PT-B', 'Budi', '6282', at(THU, '07:00'), at(THU, '08:00'), '', 'cancelled', 'C-1', 'Coach C-1', '', '', '']]);
  if (tweak) tweak(env);
  return env;
}

function flows(env, two) {
  const out = {}, t = env.adminToken(), a = env.memberToken(KEY_A), b = env.memberToken(KEY_B);
  const step = (name, fn) => { let v; try { v = fn(); } catch (e) { v = { threw: e.message }; } out[name] = v; };
  const pick = two ? { coachId: 'C-1' } : {};
  const soft = { soft: true };
  step('open', () => env.call('getOpenSlots', { days: 9 }));
  step('openCoach', () => env.call('getOpenSlots', { days: 9, coachId: 'C-1' }));
  step('boot', () => { const p = env.call('getPortalBootstrap', a); return { openSlots: p.openSlots, by: p.openSlotsByCoach }; });
  step('status', () => env.call('getCoachStatus'));
  step('publicAvailability', () => env.call('getPublicAvailability'));
  const book = (tok, date, from, to, o) => env.call('clientBookSchedule', tok, Object.assign({ start: at(date, from), end: at(date, to), notes: 'x' }, pick), o);
  step('taken', () => book(b, TUE, '10:00', '11:00', soft));
  step('takenHard', () => book(b, TUE, '10:00', '11:00'));
  step('offHourTaken', () => book(a, TUE, '14:10', '15:10', soft));
  step('past', () => book(a, MON, '09:00', '10:00', soft));
  step('closed', () => book(a, TUE, '22:00', '23:00', soft));
  step('mine', () => book(a, TUE, '10:00', '11:30', soft));
  step('snapped', () => book(a, THU, '10:20', '11:20', soft));
  step('duplicate', () => book(a, THU, '10:00', '11:00', soft));
  step('ninety', () => book(b, THU, '12:00', '13:30', soft));
  step('beside90', () => book(a, THU, '13:00', '14:00', soft));
  step('move', () => env.call('clientRescheduleSchedule', a, 'S-1', at(THU, '16:45'), at(THU, '17:45'), soft));
  step('moveTaken', () => env.call('clientRescheduleSchedule', a, 'S-1', at(THU, '12:00'), at(THU, '13:00'), soft));
  const series = o => env.call('clientBookRecurring', b, Object.assign({ startDate: TUE, time: '10:30', duration: 60, notes: '' }, pick), { weekdays: [2, 3, 4], occurrences: 3 }, o);
  step('series', () => series(soft));
  step('seriesSkip', () => series({ skipTaken: true }));
  step('panelWarn', () => env.call('addSchedule', t, { memberId: 'PT-C', memberName: 'Citra', phone: '6283', start: at(TUE, '13:00'), end: at(TUE, '14:00'), notes: '' }));
  step('panelSeries', () => env.call('addRecurringSchedule', t, { memberId: 'PT-C', memberName: 'Citra', phone: '6283', notes: '', startDate: WED, time: '18:15', duration: 45 }, { weekdays: [3], occurrences: 2 }));
  step('timeOff', () => env.call('addCoachTimeOff', t, { coachId: 'C-1', from: THU, to: THU, hourFrom: 10, hourTo: 13 }));
  step('hours', () => env.call('saveCoachAvailability', t, 'C-1', { senin: [[8, 11], [16, 18]], selasa: [[8, 11]], rabu: [[8, 20]], kamis: [[8, 20]] }));
  step('openAfter', () => env.call('getOpenSlots', { days: 9 }));
  step('openCoachAfter', () => env.call('getOpenSlots', { days: 9, coachId: 'C-1' }));
  step('publicAfter', () => env.call('getPublicAvailability'));
  step('poster', () => env.call('getPosterData', t, {}).slots);
  step('digestSlots', () => env.callRaw('_nearestFreeSlots_', env.callRaw('_getSchedulesAll_'), vm.runInContext('new Date()', env.context), 5, env.callRaw('_businessHours_'), 7,
    { coaches: env.callRaw('_activeCoaches_'), rules: env.callRaw('_coachRules_'), timeOff: env.callRaw('_coachTimeOff_', false) }));
  step('rows', () => env.sheet('Schedules').rows.map(r => Array.from(r)));
  return out;
}

const BIG = ['openSlots', 'openSlotsByCoach', 'by'];
/** What the file keeps: the readable part of each answer plus a hash of the whole answer. */
function digest(o) {
  const out = {};
  Object.keys(o).forEach(k => {
    const text = JSON.stringify(o[k]) || 'null', v = JSON.parse(text);
    let show = v;
    if (Array.isArray(v) && v[0] && v[0].hours && typeof v[0].hours[0] === 'object') show = '(slots)';
    else if (v && typeof v === 'object' && !Array.isArray(v)) { show = Object.assign({}, v); BIG.forEach(x => delete show[x]); }
    out[k] = { sha: crypto.createHash('sha256').update(text).digest('hex').slice(0, 24), show };
  });
  return out;
}

const cases = {
  solo: () => flows(world(['C-1']), false),
  noCoach: () => flows(world([]), false),
  twoCoaches: () => flows(world(['C-1', 'C-2']), true),
  soloWithHours: () => flows(world(['C-1'], env => env.call('saveCoachAvailability', env.adminToken(), 'C-1', { selasa: [[6, 12], [13, 16]], rabu: [[8, 12]], kamis: [[6, 21]] })), false)
};

test('hourly coaches: slots, bookings, moves, series and warnings are identical to before T-3503', () => {
  const got = {};
  Object.keys(cases).forEach(k => { got[k] = digest(cases[k]()); });
  if (process.env.GOLDEN_WRITE) { fs.writeFileSync(FILE, JSON.stringify(got, null, 1) + '\n'); return; }
  const want = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  Object.keys(want).forEach(c => {
    assert.deepEqual(Object.keys(got[c]), Object.keys(want[c]));
    Object.keys(want[c]).forEach(s => assert.deepEqual(got[c][s], want[c][s], c + ' / ' + s));
  });
});
