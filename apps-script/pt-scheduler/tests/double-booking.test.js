'use strict';
// Bug 2026-12-15: the owner made a session at 13:00 in the panel, and a client could still book 13:00.
// With two or more active coaches a panel session without a coach was left unassigned, so the slot engine let a
// client book any coach at that hour (the unassigned session was "given" to another coach). Client series were
// checked against all coaches together and then auto-assigned to the client's favourite coach, who could be busy.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, KEY_B } = require('./fixtures');

const FUT = (daysAhead, hour) => {
  const day = new Date(Date.now() + daysAhead * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  return new Date(day + 'T' + ('0' + hour).slice(-2) + ':00:00+07:00').toISOString();
};
const plus1h = iso => new Date(new Date(iso).getTime() + 3600000).toISOString();
const twoCoaches = () => {
  const env = seededEnv();
  env.props.BUSINESS_HOURS_JSON = JSON.stringify({ 0: [6, 21], 1: [6, 21], 2: [6, 21], 3: [6, 21], 4: [6, 21], 5: [6, 21], 6: [6, 21] });
  env.sheet('Schedules').rows.length = 1;
  const d = env.call('saveCoach', env.adminToken(), { name: 'Dina', phone: '081234567891' });
  env.dinaId = d.id || (d.coach && d.coach.id);
  return env;
};
const panelAdd = (env, start) => env.call('addSchedule', env.adminToken(),
  { memberId: 'PT-B', memberName: 'Budi', phone: '081222222222', start, end: plus1h(start), notes: '' });
const clientBook = (env, start, coachId) => env.call('clientBookSchedule', env.memberToken(KEY_A), { start, end: plus1h(start), coachId });

test('a panel session is the owner\'s, so clients cannot book the owner at that hour', () => {
  const env = twoCoaches();
  env.call('setSelfCoach', env.adminToken(), 'C-1');
  const res = panelAdd(env, FUT(4, 13));
  assert.equal(res.coachId, 'C-1');
  assert.throws(() => clientBook(env, FUT(4, 13), 'C-1'), /sudah dibooking/);
  assert.equal(clientBook(env, FUT(4, 13), env.dinaId).status, 'success', 'the other coach is still free');
  const day = new Date(FUT(4, 13)).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const h13 = env.call('getOpenSlots', { days: 7, coachId: 'C-1' }).find(d => d.date === day).hours.find(h => h.hour === 13);
  assert.equal(h13.free, 0, 'the portal shows 13:00 full for the owner');
});

test('a panel session is always the maker\'s, even when the client has another favourite coach', () => {
  const env = twoCoaches();
  env.sheet('MemberData').rows.find(r => r[0] === 'PT-B')[10] = env.dinaId;
  assert.equal(panelAdd(env, FUT(4, 10)).coachId, 'C-1', 'no "Ini saya": the first active coach (the owner)');
  env.call('setSelfCoach', env.adminToken(), env.dinaId);
  assert.equal(panelAdd(env, FUT(4, 11)).coachId, env.dinaId, '"Ini saya" wins');
  assert.equal(env.call('addSchedule', env.adminToken(), { memberId: 'PT-B', memberName: 'Budi', phone: '0812', start: FUT(4, 12), end: plus1h(FUT(4, 12)), notes: '', coachId: 'C-1', coachName: 'Rizky' }).coachId, 'C-1', 'an explicit coach stays');
});

test('a client series is checked against the picked coach and cannot land on that coach\'s booked hour', () => {
  const env = twoCoaches();
  env.sheet('Schedules').rows.push(['S-BUDI', 'PT-B', 'Budi', '081222222222', FUT(5, 13), plus1h(FUT(5, 13)), '', 'read', 'C-1', 'Rizky', '', '']);
  const w = new Date(new Date(FUT(4, 13)).getTime() + 7 * 3600000).toISOString();
  const base = { startDate: w.slice(0, 10), time: '13:00', duration: 60, coachId: 'C-1' };
  const res = env.call('clientBookRecurring', env.memberToken(KEY_A), base, { weekdays: [0, 1, 2, 3, 4, 5, 6], occurrences: 3 }, { soft: true });
  assert.equal(res.status, 'conflict');
  assert.deepEqual(JSON.parse(JSON.stringify(res.conflicts)), [{ start: FUT(5, 13), code: 'taken' }]);
  // Without a pick, the client's favourite coach is used for the check.
  env.sheet('MemberData').rows.find(r => r[0] === 'PT-A')[10] = 'C-1';
  delete base.coachId;
  assert.equal(env.call('clientBookRecurring', env.memberToken(KEY_A), base, { weekdays: [0, 1, 2, 3, 4, 5, 6], occurrences: 3 }, { soft: true }).status, 'conflict');
  // Own coach set: another coach is refused (GantiCoach.gs). Without one, the other coach is free every day.
  assert.throws(() => env.call('clientBookRecurring', env.memberToken(KEY_A), Object.assign({}, base, { coachId: env.dinaId }), { weekdays: [1], occurrences: 1 }, { soft: true }), /Satu paket untuk satu coach/);
  env.sheet('MemberData').rows.find(r => r[0] === 'PT-A')[10] = '';
  base.coachId = env.dinaId;
  const ok = env.call('clientBookRecurring', env.memberToken(KEY_A), base, { weekdays: [0, 1, 2, 3, 4, 5, 6], occurrences: 3 }, { soft: true });
  assert.equal(ok.status, 'success');
  assert.ok(Array.from(ok.items).every(x => x.coachId === env.dinaId));
});
