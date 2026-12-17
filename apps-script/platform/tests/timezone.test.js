// Phase AM (Wave 4b): a coach's own time zone (Script Property COACH_TZ). The engine hands that coach a Date in the
// zone (daylight saving included), Session.getScriptTimeZone() returns it, and cron runs "at hour" triggers on the
// coach's clock. Coaches without COACH_TZ keep the fixed Jakarta path.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../adapters/google.js');
const C = require('../adapters/cron.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv, ADMIN_PIN } = require('../../pt-scheduler/tests/fixtures.js');

test('zone Date: local fields, daylight saving gap and overlap, setters across a change', () => {
  const D = G.makeLocalDate(Date, 'America/New_York');
  const w = new D(2026, 0, 15, 9, 30);
  assert.equal(w.toISOString(), '2026-01-15T14:30:00.000Z');
  assert.equal(w.getHours(), 9);
  assert.equal(w.getTimezoneOffset(), 300);
  const s = new D(2026, 6, 1, 9, 0);
  assert.equal(s.toISOString(), '2026-07-01T13:00:00.000Z');
  assert.equal(new D('2026-07-01T09:00').toISOString(), '2026-07-01T13:00:00.000Z');
  assert.equal(new D(2026, 2, 8, 2, 30).getHours(), 3, 'a missing hour moves forward, like a JS Date');
  assert.equal(new D(2026, 10, 1, 1, 30).toISOString(), '2026-11-01T05:30:00.000Z', 'a repeated hour takes the first');
  const x = new D(2026, 2, 7, 10, 0);
  x.setDate(x.getDate() + 1);
  assert.equal(x.getHours(), 10);
  assert.equal(x.toISOString(), '2026-03-08T14:00:00.000Z');
  const J = G.makeLocalDate(Date, 'Asia/Jakarta');
  assert.equal(new J(2026, 0, 1, 7).toISOString(), '2026-01-01T00:00:00.000Z');
  const half = G.makeLocalDate(Date, 'Asia/Kolkata');
  assert.equal(new half(2026, 0, 1, 9).toISOString(), '2026-01-01T03:30:00.000Z');
});

test('cron: "at hour" triggers follow the coach zone', () => {
  const at = [{ h: 'sendDailyReminderEmail', at: 5 }];
  const now = Date.UTC(2026, 11, 17, 10, 30);   // 05:30 in New York, 17:30 in Jakarta
  assert.equal(C.due(at, {}, now, 'America/New_York').length, 1);
  assert.equal(C.due(at, {}, now).length, 0);
  assert.deepEqual(C.wib(now, 'America/New_York'), { day: '2026-12-17', hour: 5, weekday: 'THURSDAY' });
});

async function seed(store, tenant, extra) {
  const env = seededEnv();
  const sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  await store.put(tenant, { sheets, props: Object.assign({}, env.props, extra || {}) });
}

test('engine: open hours, bootstrap loc and setCoachTimeZone per coach', async () => {
  const store = createMemoryStore();
  await seed(store, 'jkt');
  await seed(store, 'ny', { COACH_TZ: 'America/New_York' });
  const now = Date.UTC(2026, 11, 17, 13, 5);   // 08:05 New York, 20:05 Jakarta
  // The engine's Date classes read the real clock, so pin it while the engine is made and used (this test failed
  // whenever it ran after 9:00 New York time).
  const RealDate = global.Date;
  class FixedDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(now); }
    static now() { return now; }
  }
  global.Date = FixedDate;
  try {
  const eng = createEngine(gsSource(), { store, now: () => now });
  const post = (t, fn, args) => eng.handle(t, JSON.stringify({ fn, args: args || [] })).then(r => JSON.parse(r.text));

  const firstFree = async t => {
    const days = (await post(t, 'getOpenSlots', [{ days: 2 }])).data;
    const d = days.find(x => x.hours.some(h => !h.past && h.free > 0));
    return d.date + ' ' + d.hours.find(h => !h.past && h.free > 0).hour;
  };
  assert.equal(await firstFree('ny'), '2026-12-17 9', 'New York: the coach morning is still ahead');
  assert.equal((await firstFree('jkt')).slice(0, 10), '2026-12-18', 'Jakarta: today is over');

  const tJ = (await post('jkt', 'adminLogin', [ADMIN_PIN])).data.token;
  const tN = (await post('ny', 'adminLogin', [ADMIN_PIN])).data.token;
  assert.equal((await post('jkt', 'getAdminBootstrap', [tJ])).data.loc, null, 'Jakarta + rupiah: nothing changes');
  assert.deepEqual((await post('ny', 'getAdminBootstrap', [tN])).data.loc, { cur: 'IDR', tz: 'America/New_York' });

  const bad = await post('jkt', 'setCoachTimeZone', [tJ, 'Mars/Olympus']);
  assert.equal(bad.ok, false);
  assert.equal((await post('jkt', 'setCoachTimeZone', [tJ, 'Europe/London'])).ok, true);
  assert.equal((await store.load('jkt')).props.COACH_TZ, 'Europe/London');
  assert.deepEqual((await post('jkt', 'getAdminBootstrap', [tJ])).data.loc, { cur: 'IDR', tz: 'Europe/London', tzSet: 'manual' });
  assert.equal((await post('jkt', 'setCoachTimeZone', [tJ, 'Asia/Jakarta'])).ok, true);
  assert.equal((await store.load('jkt')).props.COACH_TZ, undefined);
  } finally { global.Date = RealDate; }
});
