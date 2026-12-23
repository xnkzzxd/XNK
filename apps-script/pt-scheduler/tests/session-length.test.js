'use strict';
// T-3503: session length and break per coach (docs/coachfix/T-3503-session-length-server.md). Hourly coaches are
// covered by slots-golden.test.js; a half-hour time zone by platform/tests/session-length.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, KEY_B } = require('./fixtures');

const plain = v => JSON.parse(JSON.stringify(v));
const wibDate = d => new Date(Date.now() + d * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const MON = (() => { for (let d = 7; d < 14; d++) if (new Date(wibDate(d) + 'T00:00:00Z').getUTCDay() === 1) return wibDate(d); })();
const TUE = new Date(Date.parse(MON) + 86400000).toISOString().slice(0, 10);
const at = (date, time) => new Date(date + 'T' + time + ':00+07:00').toISOString();
const SPLIT = { senin: [[8, 11], [16, 18]], selasa: [[8, 11]] };

function env45(sesi, week, coaches) {
  const env = seededEnv();
  env.sheet('Schedules').rows.length = 1;
  if (coaches === 2) env.c2 = env.call('saveCoach', env.adminToken(), { name: 'Dina', phone: '081234567891' }).id;
  env.saved = env.call('saveCoachAvailability', env.adminToken(), 'C-1', week || SPLIT, sesi || { dur: 45, gap: 0 });
  return env;
}
const day = (env, date, coachId) => env.call('getOpenSlots', { from: date, days: 1, coachId: coachId || '' })[0];
const free = (env, date, coachId) => day(env, date, coachId).hours.filter(h => h.free > 0).map(h => h.t || h.hour);
const book = (env, key, date, time, extra) => env.call('clientBookSchedule', env.memberToken(key), Object.assign({ start: at(date, time), end: new Date(Date.parse(at(date, time)) + 3600000).toISOString() }, extra), { soft: true });
const panel = (env, date, from, to, extra) => env.call('addSchedule', env.adminToken(), Object.assign({ memberId: 'PT-C', memberName: 'Citra', phone: '6283', start: at(date, from), end: at(date, to), notes: '' }, extra));

test('_slotStarts_: every length + break from the start of each range, while the session still ends inside it', () => {
  const env = seededEnv();
  const s = (r, d, g) => plain(env.callRaw('_slotStarts_', r, d, g)).map(m => Math.floor(m / 60) + '.' + ('0' + m % 60).slice(-2));
  assert.deepEqual(s([[8, 11], [16, 18]], 45, 0), ['8.00', '8.45', '9.30', '10.15', '16.00', '16.45']);
  assert.deepEqual(s([[8, 11]], 45, 15), ['8.00', '9.00', '10.00']);
  assert.deepEqual(s([[8, 11], [16, 18]], 90, 0), ['8.00', '9.30', '16.00']);
  assert.deepEqual(s([[8, 9]], 90, 0), []);
  assert.deepEqual(s([[22, 24]], 60, 0), ['22.00', '23.00']);
});

test('45/0 with split hours: slots carry t and dur, the day carries step, hour stays the hour it starts in', () => {
  const env = env45();
  const d = day(env, MON);
  assert.equal(d.step, true);
  assert.deepEqual(d.hours.map(h => h.t), ['08:00', '08:45', '09:30', '10:15', '16:00', '16:45']);
  assert.deepEqual(d.hours[1], { hour: 8, free: 1, off: false, past: false, t: '08:45', dur: 45 });
  assert.equal(day(env, new Date(Date.parse(MON) + 2 * 86400000).toISOString().slice(0, 10)).closed, true, 'no work range that day');
  assert.deepEqual(env.call('getPublicAvailability').find(x => x.date === MON).availableSlots, ['08:00', '08:45', '09:30', '10:15', '16:00', '16:45']);
});

test('45/15 and 90/0; without own hours the studio hours are the range', () => {
  assert.deepEqual(free(env45({ dur: 45, gap: 15 }), MON), ['08:00', '09:00', '10:00', '16:00', '17:00']);
  assert.deepEqual(free(env45({ dur: 90, gap: 0 }), MON), ['08:00', '09:30', '16:00']);
  assert.deepEqual(free(env45({ dur: 90, gap: 0 }, {}), MON).slice(0, 3), ['06:00', '07:30', '09:00']);
  assert.deepEqual(free(env45({ dur: 60, gap: 30 }), MON), ['08:00', '09:30', '16:00'], 'a break alone also makes a grid');
});

test('saving: empty = default, other values refused, sheet columns, coach data stays, old calls leave the setting alone', () => {
  const env = env45(), t = env.adminToken();
  const rows = env.sheet('Coaches').rows, col = n => rows[0].indexOf(n);
  assert.equal(rows[1][col('Durasi Sesi')], 45);
  assert.equal(rows[1][1], 'Rizky');
  assert.deepEqual(env.call('getCoachAvailability', t, 'C-1').sesi, { dur: 45, gap: 0 });
  assert.deepEqual(plain(env.saved), { status: 'success', count: 3, sesi: { dur: 45, gap: 0 }, offGrid: 0 });
  assert.deepEqual(env.call('saveCoachAvailability', t, 'C-1', SPLIT), { status: 'success', count: 3 });
  assert.equal(day(env, MON).step, true, 'an old app copy saves hours only');
  assert.throws(() => env.call('saveCoachAvailability', t, 'C-1', SPLIT, { dur: 50 }), /Lama sesi harus/);
  assert.throws(() => env.call('saveCoachAvailability', t, 'C-1', SPLIT, { dur: 45, gap: 7 }), /Jeda antar sesi harus/);
  env.call('saveCoachAvailability', t, 'C-1', SPLIT, { dur: '', gap: '' });
  assert.equal(rows[1][col('Durasi Sesi')] || '', '');
  assert.equal(day(env, MON).step, undefined, 'back to hourly');
  assert.ok(!JSON.stringify(env.call('getCoaches')).includes('"gap"'));
});

test('a client books a grid start; the length comes from the server; the touching starts stay open', () => {
  const env = env45();
  const r = book(env, KEY_A, MON, '08:45', { end: at(MON, '10:45') });
  assert.equal(r.status, 'success');
  assert.equal(r.schedule.start, at(MON, '08:45'));
  assert.equal(r.schedule.end, at(MON, '09:30'));
  assert.deepEqual(free(env, MON), ['08:00', '09:30', '10:15', '16:00', '16:45']);
  assert.equal(book(env, KEY_A, MON, '08:45').duplicate, true, 'a resend is the same booking');
  assert.equal(book(env, KEY_A, MON, '09:30').status, 'success', 'own back-to-back sessions do not clash');
  const c = book(env, KEY_B, MON, '08:45');
  assert.equal(c.code, 'taken');
  assert.deepEqual(c.alternatives.map(a => a.t).slice(0, 2), ['08:00', '10:15']);
  c.alternatives.forEach(a => { assert.equal(a.dur, 45); assert.equal(Date.parse(a.end) - Date.parse(a.start), 45 * 60000); });
});

test('an old app copy sends whole hours: off the grid = soft conflict with free times, never a moved booking', () => {
  const env = env45();
  const c = book(env, KEY_A, MON, '09:00');
  assert.equal(c.status, 'conflict');
  assert.equal(c.code, 'unavailable');
  assert.deepEqual(c.alternatives.map(a => a.t).slice(0, 2), ['08:45', '09:30']);
  assert.throws(() => env.call('clientBookSchedule', env.memberToken(KEY_A), { start: at(MON, '09:00'), end: at(MON, '10:00') }), /tidak tersedia/);
  assert.equal(env.sheet('Schedules').rows.length, 1, 'nothing written');
  assert.equal(book(env, KEY_A, MON, '16:00').schedule.end, at(MON, '16:45'), 'a whole hour on the grid books 45 minutes');
  assert.equal(book(env, KEY_B, MON, '22:00').code, 'closed');
});

test('two clients racing for overlapping starts: one wins, also with the break in between', () => {
  const env = env45({ dur: 45, gap: 15 });
  assert.equal(book(env, KEY_A, MON, '09:00').status, 'success');
  assert.equal(book(env, KEY_B, MON, '09:00').code, 'taken');
  assert.equal(book(env, KEY_B, MON, '10:00').status, 'success', 'break kept: 09.45 to 10.00');
  assert.equal(env.sheet('Schedules').rows.length, 3);
});

test('a panel session off the grid closes every start it touches, the break included', () => {
  const env = env45();
  assert.deepEqual(plain(panel(env, MON, '09:00', '10:00').warnings), []);
  assert.deepEqual(free(env, MON), ['08:00', '10:15', '16:00', '16:45']);
  const g = env45({ dur: 45, gap: 15 });
  panel(g, MON, '08:50', '09:50');
  assert.deepEqual(free(g, MON), ['16:00', '17:00'], '08.45 + 15 and 09.50 + 15 both reach the session');
  assert.equal(book(g, KEY_A, MON, '10:00').code, 'taken');
});

test('panel warnings: real overlap and hours only, never the grid or the break', () => {
  const env = env45({ dur: 45, gap: 15 });
  assert.deepEqual(plain(panel(env, MON, '08:20', '09:05').warnings), []);
  assert.deepEqual(plain(panel(env, MON, '09:05', '09:50').warnings), [], 'back to back');
  assert.match(panel(env, MON, '09:30', '10:15').warnings[0], /sudah ada booking/);
  assert.match(panel(env, MON, '13:00', '13:45').warnings[0], /jam kerja/);
  assert.match(panel(env, MON, '22:00', '22:45').warnings[0], /jam operasional/);
});

test('rescheduling uses the grid and frees its own time', () => {
  const env = env45();
  const id = book(env, KEY_A, MON, '08:45').id, a = env.memberToken(KEY_A);
  const move = t => env.call('clientRescheduleSchedule', a, id, at(MON, t), at(MON, '18:00'), { soft: true });
  assert.equal(move('09:00').code, 'unavailable');
  const r = move('10:15');
  assert.equal(r.status, 'success');
  assert.equal(r.newEnd, at(MON, '11:00'));
  assert.deepEqual(free(env, MON), ['08:00', '08:45', '09:30', '16:00', '16:45']);
});

test('a client series: grid time, server length, dates where the start is missing are listed', () => {
  const env = env45({ dur: 45, gap: 0 }, { senin: [[8, 11]], selasa: [[9, 11]] });
  const run = (time, o) => env.call('clientBookRecurring', env.memberToken(KEY_A), { startDate: MON, time, duration: 120 }, { weekdays: [1, 2], occurrences: 2 }, o);
  assert.throws(() => run('08:45'), /tidak tersedia/);
  const c = run('08:45', { soft: true });
  assert.deepEqual(c.conflicts, [{ start: at(TUE, '08:45'), code: 'unavailable' }]);
  const r = run('08:45', { skipTaken: true });
  assert.equal(r.count, 1);
  assert.equal(r.items[0].end, at(MON, '09:30'));
});

test('time off by the hour closes every session it touches, and the clash list sees them', () => {
  const env = env45(), t = env.adminToken();
  book(env, KEY_A, MON, '09:30');
  const off = env.call('addCoachTimeOff', t, { coachId: 'C-1', from: MON, to: MON, hourFrom: 10, hourTo: 17 });
  assert.deepEqual(off.clashes.map(c => c.start), [at(MON, '09:30')], '09.30–10.15 runs into 10.00');
  assert.deepEqual(free(env, MON), ['08:00', '08:45']);
  const h = day(env, MON).hours.find(x => x.t === '16:45');
  assert.deepEqual([h.off, h.leave, h.free], [true, true, 0]);
  assert.equal(book(env, KEY_B, MON, '16:45').code, 'unavailable');
});

test('a class at the same start shares the seat and keeps the class length, on or off the grid', () => {
  const env = env45(), admin = env.adminToken();
  const pkg = env.call('savePackage', admin, { namaPaket: 'HIIT', kategori: 'regular', harga: 300000, jumlahSesi: 8, durasi: '1 Bulan', deskripsi: '', benefit: [], aktif: true, tipe: 'kelas', kapasitas: 3, jadwal: '', privat: false });
  ['PT-A', 'PT-B'].forEach(id => { const r = env.sheet('MemberData').rows.find(x => x[0] === id); r[6] = pkg.id; r[8] = 8; r[9] = 0; });
  const one = book(env, KEY_A, MON, '08:45');
  assert.equal(one.status, 'success');
  assert.equal(book(env, KEY_B, MON, '08:45').status, 'success', 'same class, same start');
  assert.deepEqual(free(env, MON), ['08:00', '09:30', '10:15', '16:00', '16:45']);
  // The owner adds a one-hour class session at 16.10, off the grid: the second client can join it there.
  panel(env, MON, '16:10', '17:10', { memberId: 'PT-A', memberName: 'Ani', classId: one.schedule.classId });
  const joined = book(env, KEY_B, MON, '16:10');
  assert.equal(joined.status, 'success');
  assert.equal(joined.schedule.end, at(MON, '17:10'));
});

test('two coaches with different lengths: own grid each, the combined answer lists all starts', () => {
  const env = env45({ dur: 45, gap: 0 }, { senin: [[8, 11]] }, 2);
  env.call('saveCoachAvailability', env.adminToken(), env.c2, { senin: [[8, 10]] });
  assert.deepEqual(free(env, MON, 'C-1'), ['08:00', '08:45', '09:30', '10:15']);
  const hourly = day(env, MON, env.c2);
  assert.equal(hourly.step, undefined, 'the hourly coach keeps the old shape');
  assert.deepEqual(hourly.hours.filter(h => h.free).map(h => h.hour), [8, 9]);
  const both = day(env, MON);
  assert.deepEqual(both.hours.map(h => [h.t, h.free, h.dur]), [['08:00', 2, 45], ['08:45', 1, 45], ['09:00', 1, 60], ['09:30', 1, 45], ['10:15', 1, 45]]);
  assert.equal(book(env, KEY_A, MON, '08:45', { coachId: 'C-1' }).schedule.end, at(MON, '09:30'));
  assert.equal(book(env, KEY_B, MON, '08:20', { coachId: env.c2 }).schedule.start, at(MON, '08:00'), 'the hourly coach still rounds down');
  assert.deepEqual(day(env, MON).hours.map(h => h.free), [1, 0, 1, 1, 1]);
  const boot = env.call('getPortalBootstrap', env.memberToken(KEY_A));
  assert.equal(boot.openSlotsByCoach['C-1'].find(d => d.date === MON).step, true);
  assert.equal(boot.openSlotsByCoach[env.c2].find(d => d.date === MON).step, undefined);
});

test('a session without a coach takes a seat only when no other coach can take it', () => {
  const env = env45({ dur: 45, gap: 0 }, { senin: [[8, 11]] }, 2);
  env.sheet('Schedules').rows.push(['S-X', 'PT-C', 'Citra', '6283', at(MON, '08:45'), at(MON, '09:30'), '', 'read', '', '', '', '']);
  assert.ok(free(env, MON, 'C-1').includes('08:45'));
  assert.equal(book(env, KEY_A, MON, '08:00', { coachId: env.c2 }).status, 'success');   // now only C-1 is left for it
  assert.ok(!free(env, MON, 'C-1').includes('08:45'));
  assert.equal(book(env, KEY_B, MON, '08:45', { coachId: 'C-1' }).code, 'taken');
});

test('changing the length moves nothing and counts the upcoming sessions off the new grid', () => {
  const env = env45({ dur: 60, gap: 0 }), t = env.adminToken();
  book(env, KEY_A, MON, '08:00'); book(env, KEY_B, MON, '09:00');
  panel(env, MON, '16:45', '17:30');
  const before = JSON.stringify(env.sheet('Schedules').rows);
  const r = env.call('saveCoachAvailability', t, 'C-1', SPLIT, { dur: 45, gap: 0 });
  assert.equal(r.offGrid, 2, 'the two 60-minute sessions; 16.45–17.30 fits');
  assert.equal(JSON.stringify(env.sheet('Schedules').rows), before);
  assert.deepEqual(free(env, MON), ['10:15', '16:00']);
});

test('reminder, coach status and poster read the real start time', () => {
  const env = env45({ dur: 45, gap: 0 }, { senin: [[8, 10]] });
  const now = new Date(at(MON, '07:00'));
  const s = env.callRaw('_nearestFreeSlots_', [], now, 5, env.callRaw('_businessHours_'), 3, { coaches: env.callRaw('_activeCoaches_'), rules: env.callRaw('_coachRules_'), timeOff: [] });
  assert.deepEqual(plain(s).map(x => x.label.slice(-5)), ['08:00', '08:45']);
  assert.equal(new Set(plain(s).map(x => x.date)).size, 1);
  const p = env.call('getPosterData', env.adminToken(), {}).slots.filter(d => d.hours.length);
  p.forEach(d => { assert.ok(d.times.includes('08:45')); assert.deepEqual(d.hours, [8]); });
});
