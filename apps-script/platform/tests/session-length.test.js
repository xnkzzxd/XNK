'use strict';
// T-3503 on the new engine: 45-minute sessions in a zone with a half-hour offset and across a daylight saving change.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv, ADMIN_PIN, KEY_A, KEY_B } = require('../../pt-scheduler/tests/fixtures.js');

const RealDate = global.Date;
async function world(zone, now, fn) {
  const store = createMemoryStore(), env = seededEnv(), sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  sheets.Schedules.length = 1;
  await store.put('c', { sheets, props: Object.assign({}, env.props, { COACH_TZ: zone, BOOKING_MAX_DAYS_AHEAD: '30' }) });
  class FixedDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(now); }
    static now() { return now; }
  }
  global.Date = FixedDate;   // like timezone.test.js: the engine reads the real clock when it is made and used
  try {
    const eng = createEngine(gsSource(), { store, now: () => now });
    const post = (f, args) => eng.handle('c', JSON.stringify({ fn: f, args })).then(r => JSON.parse(r.text));
    const admin = (await post('adminLogin', [ADMIN_PIN])).data.token;
    const week = {};
    ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'].forEach(d => { week[d] = [[8, 11]]; });
    const saved = await post('saveCoachAvailability', [admin, 'C-1', week, { dur: 45, gap: 0 }]);
    assert.equal(saved.ok, true, JSON.stringify(saved));
    const login = async k => (await post('memberLoginByKey', [k])).data.token;
    await fn({ post, admin, a: await login(KEY_A), b: await login(KEY_B) });
  } finally { global.Date = RealDate; }
}

test('India (+05:30): starts on the coach clock, booked at the right instant, whole-hour starts of an old app refused', async () => {
  await world('Asia/Kolkata', Date.UTC(2026, 11, 14, 0, 0), async w => {
    const open = async () => (await w.post('getOpenSlots', [{ from: '2026-12-16', days: 1 }])).data[0].hours.filter(h => h.free).map(h => h.t);
    assert.deepEqual(await open(), ['08:00', '08:45', '09:30', '10:15']);
    const book = (t, from) => w.post('clientBookSchedule', [t, { start: from, end: from, notes: '' }, { soft: true }]).then(r => r.data || r);
    const r = await book(w.a, '2026-12-16T08:45:00+05:30');
    assert.equal(r.status, 'success', JSON.stringify(r));
    assert.equal(r.schedule.start, '2026-12-16T03:15:00.000Z');
    assert.equal(r.schedule.end, '2026-12-16T04:00:00.000Z');
    assert.deepEqual(await open(), ['08:00', '09:30', '10:15']);
    const c = await book(w.b, '2026-12-16T09:00:00+05:30');
    assert.equal(c.code, 'unavailable');
    assert.equal(c.alternatives[0].t, '09:30');
    assert.equal(c.alternatives[0].start, '2026-12-16T04:00:00.000Z');
  });
});

test('New York: a weekly series keeps its clock time across the daylight saving change', async () => {
  await world('America/New_York', Date.UTC(2026, 9, 26, 12, 0), async w => {
    const r = await w.post('clientBookRecurring', [w.a, { startDate: '2026-10-28', time: '08:45' }, { weekdays: [3], occurrences: 2 }, { soft: true }]);
    assert.deepEqual(r.data.items.map(x => x.start), ['2026-10-28T12:45:00.000Z', '2026-11-04T13:45:00.000Z']);
    const d = (await w.post('getOpenSlots', [{ from: '2026-11-01', days: 1 }])).data[0];   // the 25-hour day itself
    assert.deepEqual(d.hours.map(h => h.t), ['08:00', '08:45', '09:30', '10:15']);
  });
});
