'use strict';
// Fase AY (T-4100): Google Calendar busy times in the slot engine, and the events a coach's calendar should hold.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');

const plain = x => JSON.parse(JSON.stringify(x));
const H = 3600000;
const day = n => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const at = (n, hm) => new Date(day(n) + 'T' + hm + ':00+07:00').toISOString();
const plus = (iso, min) => new Date(new Date(iso).getTime() + min * 60000).toISOString();

function make(o) {
  o = o || {};
  const env = seededEnv();
  env.props.BUSINESS_HOURS_JSON = JSON.stringify({ 0: [6, 21], 1: [6, 21], 2: [6, 21], 3: [6, 21], 4: [6, 21], 5: [6, 21], 6: [6, 21] });
  env.sheet('Schedules').rows.length = 1;
  if (o.on !== false) env.props.GCAL_ENABLED = 'true';
  if (o.two) { const d = env.call('saveCoach', env.adminToken(), { name: 'Dina', phone: '081234567891' }); env.dina = d.id || d.coach.id; }
  env.busy = (list, c) => env.call('_kalBusySave_', c || 'C-1', list);
  env.hours = (n, coachId) => env.call('getOpenSlots', { days: 9, coachId }).find(d => d.date === day(n)).hours;
  env.free = (n, hour, coachId) => env.hours(n, coachId).find(x => x.hour === hour).free;
  env.book = (n, hm, coachId) => env.call('clientBookSchedule', env.memberToken(KEY_A), { start: at(n, hm), end: plus(at(n, hm), 60), coachId }, { soft: true });
  env.panel = (n, hm, x) => env.call('addSchedule', env.adminToken(), Object.assign({ memberId: 'PT-B', memberName: 'Budi', phone: '0812', start: at(n, hm), end: plus(at(n, hm), 60), notes: '' }, x));
  return env;
}

test('off by default: stored busy times change nothing', () => {
  const env = make({ on: false });
  env.busy([[at(3, '10:00'), at(3, '11:00')]]);
  assert.equal(env.free(3, 10), 1);
  assert.equal(env.call('getAdminBootstrap', env.adminToken()).gcal, null);
  assert.equal(env.book(3, '10:00').status, 'success');
});

test('a busy event closes every whole hour it touches, for clients only', () => {
  const env = make();
  env.busy([[at(3, '10:30'), at(3, '12:10')]]);
  assert.deepEqual([9, 10, 11, 12, 13].map(h => env.free(3, h)), [1, 0, 0, 0, 1]);
  assert.equal(env.hours(3).find(x => x.hour === 10).leave, true, 'shown as full, not hidden');
  const res = env.book(3, '11:00');
  assert.equal(res.status, 'conflict');
  assert.equal(res.code, 'unavailable');
  assert.ok(res.alternatives.length && res.alternatives.every(a => ![10, 11, 12].includes(a.hour) || a.date !== day(3)));
  assert.doesNotMatch(JSON.stringify(res), /Google/, 'the client is not told why');
});

test('the coach may still book it, with a warning, and the session stays theirs', () => {
  const env = make({ two: true });
  env.call('setSelfCoach', env.adminToken(), 'C-1');
  env.busy([[at(3, '10:00'), at(3, '11:00')]]);
  const res = env.panel(3, '10:00');
  assert.equal(res.coachId, 'C-1');
  assert.ok(res.warnings.includes('Bertepatan dengan acara di Google Calendar.'), JSON.stringify(res.warnings));
  assert.deepEqual(plain(env.panel(4, '10:00').warnings || []), []);
});

test('two coaches: one busy calendar never closes the other coach', () => {
  const env = make({ two: true });
  env.busy([[at(3, '10:00'), at(3, '11:00')]]);
  assert.equal(env.free(3, 10, 'C-1'), 0);
  assert.equal(env.free(3, 10, env.dina), 1);
  assert.equal(env.free(3, 10), 1, 'all coaches together: one seat left');
  env.panel(3, '10:00', { coachId: 'C-1', coachName: 'Rizky' });
  assert.equal(env.free(3, 10, env.dina), 1, 'a forced session on the busy hour takes no second seat');
});

test('a coach with an own session length: exact minutes', () => {
  const env = make();
  env.call('saveCoachAvailability', env.adminToken(), 'C-1', { senin: [[6, 20]], selasa: [[6, 20]], rabu: [[6, 20]], kamis: [[6, 20]], jumat: [[6, 20]], sabtu: [[6, 20]], minggu: [[6, 20]] }, { dur: 30, gap: 0 });
  env.busy([[at(3, '10:30'), at(3, '11:00')]]);
  const f = t => env.hours(3).find(x => x.t === t).free;
  assert.deepEqual(['10:00', '10:30', '11:00'].map(f), [1, 0, 1]);
});

test('past midnight, and whole days', () => {
  const env = make();
  env.busy([[at(3, '20:00'), at(4, '07:00')]]);
  assert.deepEqual([env.free(3, 19), env.free(3, 20), env.free(4, 6), env.free(4, 7)], [1, 0, 0, 1]);
  env.busy([[at(3, '00:00'), at(4, '00:00')]]);
  assert.ok(env.hours(3).every(x => x.free === 0));
  assert.equal(env.free(4, 6), 1);
});

test('series, reschedule and the weekly reminder follow the calendar', () => {
  const env = make(), m = env.memberToken(KEY_A);
  env.busy([[at(3, '10:00'), at(3, '11:00')]]);
  const ser = env.call('clientBookRecurring', m, { startDate: day(3), time: '10:00', duration: 60 }, { weekdays: [0, 1, 2, 3, 4, 5, 6], occurrences: 2 }, { soft: true });
  assert.equal(ser.status, 'conflict');
  const s = env.book(4, '09:00');
  const mv = env.call('clientRescheduleSchedule', m, s.id, at(3, '10:00'), at(3, '11:00'), { soft: true });
  assert.equal(mv.status, 'conflict');
});

test('saving: merged, sorted, written only when something changed, other coaches kept', () => {
  const env = make({ two: true });
  assert.equal(env.busy([[at(4, '10:00'), at(4, '11:00')], [at(3, '10:00'), at(3, '11:00')], [at(3, '10:30'), at(3, '12:00')]]).changed, true);
  env.busy([[at(5, '10:00'), at(5, '11:00')]], env.dina);
  const rows = () => plain(env.sheet('KalenderSibuk').rows.slice(1).filter(r => r[0]));
  assert.deepEqual(rows().filter(r => r[0] === 'C-1'), [['C-1', at(3, '10:00'), at(3, '12:00')], ['C-1', at(4, '10:00'), at(4, '11:00')]]);
  assert.equal(rows().length, 3);
  assert.equal(env.busy([[at(3, '10:00'), at(3, '12:00')], [at(4, '10:00'), at(4, '11:00')]]).changed, false);
  const past = new Date(Date.now() - 5 * H).toISOString();
  assert.equal(env.busy([[past, plus(past, 60)], [at(3, '10:00'), at(3, '12:00')], [at(4, '10:00'), at(4, '11:00')]]).changed, false, 'events already over do not matter');
  assert.equal(env.busy([]).changed, true);
  assert.deepEqual(rows(), [[env.dina, at(5, '10:00'), at(5, '11:00')]]);
});

test('events: number stays the same after Selesai, unlimited package and extra sessions without a number', () => {
  const env = make(), t = env.adminToken();
  const add = (id, n, hm, x) => env.sheet('Schedules').rows.push([id, 'PT-A', 'Ani Anggraini', '6281111111111', at(n, hm), plus(at(n, hm), 60), 'Lutut kiri', 'read', 'C-1', 'Rizky', '', '', ''].map((v, i) => (x && i in x ? x[i] : v)));
  add('S2', 3, '10:00'); add('S1', 1, '10:00'); add('S3', 70, '10:00'); add('SX', 2, '10:00', { 7: 'cancelled' });
  add('SC', 2, '11:00', { 1: 'PT-C', 2: 'Citra' });
  env.memberRow('PT-C')[8] = '';
  const ev = () => Object.fromEntries(plain(env.call('_kalEvents_', 'C-1')).map(e => [e.key, e]));
  const a = ev();
  assert.equal(a['s|S1'].title, 'Ani Anggraini · sesi 6 dari 10');
  assert.equal(a['s|S2'].title, 'Ani Anggraini · sesi 7 dari 10');
  assert.equal(a['s|SC'].title, 'Citra');
  assert.deepEqual(Object.keys(a).sort(), ['s|S1', 's|S2', 's|SC'], 'no cancelled session, nothing past 60 days');
  assert.doesNotMatch(JSON.stringify(a), /Lutut|628/, 'no notes, no phone number');
  env.call('completeSession', t, 'S1');
  assert.equal(ev()['s|S1'].title, 'Ani Anggraini · sesi 6 dari 10');
  assert.equal(ev()['s|S2'].title, 'Ani Anggraini · sesi 7 dari 10');
  env.memberRow('PT-A')[9] = 10;
  assert.equal(ev()['s|S2'].title, 'Ani Anggraini', 'past the package: name only');
  env.props.COACH_LANG = 'en'; env.memberRow('PT-A')[9] = 6;
  assert.equal(ev()['s|S2'].title, 'Ani Anggraini · session 7 of 10');
});

test('events: one per class, without names; only this coach\'s own sessions', () => {
  const env = make({ two: true });
  const row = (id, m, name, c, cls) => [id, m, name, '', at(2, '10:00'), plus(at(2, '10:00'), 60), '', 'read', c, '', '', '', cls || ''];
  env.sheet('Schedules').rows.push(row('K1', 'PT-A', 'Ani', 'C-1', 'P1'), row('K2', 'PT-B', 'Budi', 'C-1', 'P1'), row('D1', 'PT-B', 'Budi', env.dina), row('N1', 'PT-B', 'Budi', ''));
  const ev = plain(env.call('_kalEvents_', 'C-1'));
  assert.deepEqual(ev.map(e => e.title), ['Regular 8 · 2 orang']);
  assert.equal(env.call('_kalEvents_', env.dina).length, 1);
});

test('who may use it: owner = "Ini saya", a coach login = itself; switch and plan', () => {
  const env = make({ two: true }), t = env.adminToken();
  env.call('setSelfCoach', t, env.dina);
  assert.equal(env.call('getCalendarSync', t).coachId, env.dina);
  assert.deepEqual(plain(env.call('getAdminBootstrap', t).gcal), { coachId: env.dina });
  assert.throws(() => env.call('getCalendarSync', 'x'));
  env.busy([[at(3, '10:00'), at(3, '11:00')]]);
  env.props.HUB_SECRET = 'h'.repeat(40);
  env.call('hubPlan', env.props.HUB_SECRET, { tier: 'starter' });
  env.call('_bustSlots_');
  assert.equal(env.free(3, 10, 'C-1'), 1, 'a smaller plan ignores busy times');
  assert.throws(() => env.call('getCalendarSync', t), /belum aktif/);
  env.call('hubPlan', env.props.HUB_SECRET, { tier: 'pro30' });
  assert.equal(env.call('getCalendarSync', t).coachId, env.dina);
  env.props.GCAL_ENABLED = '';
  assert.throws(() => env.call('getCalendarSync', t), /belum aktif/);
});
