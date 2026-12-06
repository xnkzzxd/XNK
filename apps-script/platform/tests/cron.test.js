// Phase V (T-3121): timed jobs. cron.js decides which trigger is due; engine.tick runs them and remembers when.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { due, keyOf } = require('../adapters/cron.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv, ADMIN_PIN } = require('../../pt-scheduler/tests/fixtures.js');

const MIN = 60000;
const at = iso => Date.parse(iso + '+07:00');   // WIB wall time
const hs = list => list.map(x => x.h);

test('every-N-minute triggers: first tick runs, then once per interval (1 minute slack)', () => {
  const t = [{ h: 'runWarmTick', every: 15 }];
  const k = keyOf(t[0]);
  const t0 = at('2026-12-07T10:00:00');
  assert.deepEqual(hs(due(t, {}, t0)), ['runWarmTick']);
  assert.deepEqual(hs(due(t, { [k]: t0 }, t0 + 5 * MIN)), []);
  assert.deepEqual(hs(due(t, { [k]: t0 }, t0 + 10 * MIN)), []);
  assert.deepEqual(hs(due(t, { [k]: t0 }, t0 + 14 * MIN + 10000)), ['runWarmTick']);
  // older saves hold only the handler name: hourly
  assert.deepEqual(hs(due(['runReminderTick'], { 'runReminderTick@': t0 }, t0 + 30 * MIN)), []);
  assert.deepEqual(hs(due(['runReminderTick'], { 'runReminderTick@': t0 }, t0 + 60 * MIN)), ['runReminderTick']);
});

test('at-hour triggers run once a day in their WIB hour; weekly ones only on their day', () => {
  const daily = [{ h: 'sendDailyReminderEmail', every: 1440, at: 5 }, { h: 'sendDailyReminderEmail', every: 1440, at: 20 }];
  const k5 = keyOf(daily[0]), k20 = keyOf(daily[1]);
  assert.notEqual(k5, k20, 'the 05:00 and 20:00 copies are separate');
  assert.deepEqual(hs(due(daily, {}, at('2026-12-07T04:55:00'))), []);
  assert.deepEqual(hs(due(daily, {}, at('2026-12-07T05:00:00'))), ['sendDailyReminderEmail']);
  assert.deepEqual(hs(due(daily, { [k5]: at('2026-12-07T05:00:00') }, at('2026-12-07T05:05:00'))), []);
  assert.deepEqual(hs(due(daily, { [k5]: at('2026-12-06T05:00:00') }, at('2026-12-07T07:30:00'))), ['sendDailyReminderEmail'], 'missed during an outage: still within 3 h');
  assert.deepEqual(hs(due(daily, { [k5]: at('2026-12-06T05:00:00') }, at('2026-12-07T08:00:00'))), [], 'too late: wait for tomorrow');
  assert.deepEqual(hs(due(daily, { [k5]: at('2026-12-07T05:00:00') }, at('2026-12-07T20:01:00'))), ['sendDailyReminderEmail']);
  const weekly = [{ h: 'sendWeeklyReportEmail', every: 10080, at: 7, day: 'MONDAY' }];
  assert.deepEqual(hs(due(weekly, {}, at('2026-12-06T07:00:00'))), [], 'Sunday');
  assert.deepEqual(hs(due(weekly, {}, at('2026-12-07T07:00:00'))), ['sendWeeklyReportEmail'], 'Monday');
  assert.deepEqual(hs(due([{ h: 'bad name()' }], {}, at('2026-12-07T07:00:00'))), [], 'only plain function names');
});

async function installAndTick(store) {
  const env = seededEnv();
  const sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  await store.put('c1', { sheets, props: Object.assign({}, env.props) });
  let now = at('2026-12-07T10:00:00');
  const eng = createEngine(gsSource(), { store, now: () => now });
  const post = (fn, args) => eng.handle('c1', JSON.stringify({ fn, args })).then(r => JSON.parse(r.text));
  const tok = (await post('adminLogin', [ADMIN_PIN])).data.token;
  assert.equal((await post('updateAppSettings', [tok, { warmEnabled: true }])).ok, true);
  const snap = await store.load('c1');
  assert.deepEqual(snap.triggers, [{ h: 'runWarmTick', every: 15 }]);
  assert.deepEqual(await store.tenantsWithTriggers(), ['c1']);

  const r1 = await eng.tick('c1');
  assert.deepEqual(r1.ran.map(x => x.h), ['runWarmTick']);
  assert.equal(r1.ran[0].error, undefined, JSON.stringify(r1));
  assert.equal((await store.load('c1')).triggerLast['runWarmTick@15'], now);
  now += 5 * MIN;
  assert.deepEqual((await eng.tick('c1')).ran, []);
  now += 10 * MIN;
  assert.deepEqual((await eng.tick('c1')).ran.map(x => x.h), ['runWarmTick']);

  // switching it off removes the trigger; ticks then do nothing
  assert.equal((await post('updateAppSettings', [tok, { warmEnabled: false }])).ok, true);
  now += 60 * MIN;
  assert.deepEqual((await eng.tick('c1')).ran, []);
  assert.deepEqual(await store.tenantsWithTriggers(), []);
}
test('engine: the code installs a trigger with its schedule, ticks run it on time and remember it', () => installAndTick(createMemoryStore()));

if (process.env.XNK_PG_URL) {
  const fs = require('fs');
  const path = require('path');
  const postgres = require('postgres');
  const { createPgStore } = require('../adapters/pg-store.js');
  const sql = postgres(process.env.XNK_PG_URL, { max: 4, onnotice: () => {} });
  test('engine on Postgres: trigger schedule and last run are saved (last run without a data version bump)', async () => {
    await sql.unsafe(fs.readFileSync(path.join(__dirname, '..', 'adapters', 'schema.sql'), 'utf8'));
    const store = createPgStore(sql);
    await store.drop('c1');
    await installAndTick(store);
    const v = (await store.load('c1')).version;
    await store.commit('c1', { triggerLast: { x: 1 }, onlyTriggerLast: true }, null);
    const after = await store.load('c1');
    assert.equal(after.version, v);
    assert.equal(after.triggerLast.x, 1);
    await store.drop('c1');
  });
  test.after(() => sql.end());
}

test('engine: a failing trigger is reported and waits for its next turn', async () => {
  const store = createMemoryStore();
  await store.put('c2', { sheets: {}, props: {}, triggers: [{ h: 'noSuchHandler', every: 10 }] });
  let now = at('2026-12-07T10:00:00');
  const eng = createEngine(gsSource(), { store, now: () => now });
  const r = await eng.tick('c2');
  assert.match(r.ran[0].error, /Trigger tidak dikenal/);
  now += 5 * MIN;
  assert.deepEqual((await eng.tick('c2')).ran, []);
});
