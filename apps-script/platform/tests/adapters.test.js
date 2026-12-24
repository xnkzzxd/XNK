'use strict';
// Phase V (T-3111): the Google-services adapter, the engine and the stores.
// Postgres part runs only when XNK_PG_URL is set (CI starts a Postgres service; locally: any empty database).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const G = require('../adapters/google.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const H = require('../../pt-scheduler/tests/harness.js');
const { seededEnv, KEY_A, ADMIN_PIN, wibSlot } = require('../../pt-scheduler/tests/fixtures.js');
const { applySchema } = require('./pg-schema.js');

const GS = gsSource();
const T = 'coach-test';

function seedData() {
  const env = seededEnv();
  const sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  return { sheets, props: Object.assign({}, env.props) };
}
const post = (eng, tenant, fn, args) => eng.handle(tenant, JSON.stringify({ fn, args: args || [] })).then(r => ({ res: JSON.parse(r.text), stats: r.stats }));

test('cells: dates, numbers, booleans and empties survive the jsonb round trip', () => {
  const d = new Date('2026-12-05T03:04:05.000Z');
  const row = ['a', 1.5, true, d, '', null, undefined, new Date(NaN)];
  const back = G.decodeRow(JSON.parse(JSON.stringify(G.encodeRow(row))));
  assert.equal(back[0], 'a'); assert.equal(back[1], 1.5); assert.equal(back[2], true);
  assert.ok(back[3] instanceof Date); assert.equal(back[3].getTime(), d.getTime());
  assert.deepEqual(back.slice(4, 7), ['', '', '']);
  assert.ok(back[7] instanceof Date && isNaN(back[7].getTime()));
  assert.deepEqual(G.trimRow(['x', '', '']), ['x']);
});

test('sheet model has every method of the test harness', () => {
  const names = cls => Object.getOwnPropertyNames(cls.prototype).filter(n => n !== 'constructor' && n[0] !== '_' && n !== 'seed');
  for (const [a, b] of [[H.Sheet, G.Sheet], [H.Spreadsheet, G.Spreadsheet]]) {
    const missing = names(a).filter(n => !(n in b.prototype));
    assert.deepEqual(missing, [], a.name + ' methods missing in adapters/google.js');
  }
  const r = new H.Sheet('x', [['a']]).getRange(1, 1);
  const missingR = Object.getOwnPropertyNames(Object.getPrototypeOf(r)).filter(n => n !== 'constructor' && n[0] !== '_' && !(n in G.Range.prototype));
  assert.deepEqual(missingR, []);
});

test('copy on write: reads share the loaded rows, the diff lists only changed rows', () => {
  const base = [['ID', 'Nama'], ['1', 'Ani'], ['2', 'Budi'], ['3', 'Citra']];
  const frozen = JSON.stringify(base);
  const g = G.makeServices({ sheets: { S: base, Other: [['x']] }, props: { A: '1' } });
  const sh = g.services.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('S');
  assert.equal(sh.getDataRange().getValues().length, 4);
  assert.equal(g.diff().dirty, false);
  sh.getRange(3, 2).setValue('Budi S');
  sh.appendRow(['4', 'Dewi']);
  g.services.PropertiesService.getScriptProperties().setProperty('B', 2).deleteProperty('A');
  const d = g.diff();
  assert.equal(JSON.stringify(base), frozen, 'loaded rows are never mutated');
  assert.deepEqual(Object.keys(d.sheets), ['S']);
  assert.deepEqual(d.sheets.S.rows, { 3: ['2', 'Budi S'], 5: ['4', 'Dewi'] });
  assert.equal(d.sheets.S.length, 5);
  assert.deepEqual(d.props, { set: { B: '2' }, del: ['A'] });
  assert.equal(d.dirty, true);
  sh.deleteRow(2);
  const d2 = g.diff();
  assert.equal(d2.sheets.S.length, 4);
  assert.deepEqual(Object.keys(d2.sheets.S.rows), ['2', '3', '4']);
});

test('cache: TTL, remove and a cache-only change do not dirty the data', () => {
  let now = 1000000;
  const g = G.makeServices({ sheets: {}, cache: { old: { value: 'x', expires: now - 1 } }, now: () => now });
  const c = g.services.CacheService.getScriptCache();
  assert.equal(c.get('old'), null);
  c.put('k', 'v', 60);
  assert.equal(c.get('k'), 'v');
  now += 61000;
  assert.equal(c.get('k'), null);
  c.put('k2', 'v2', 999999);
  assert.equal(g.diff().cache.set.k2.expires, now + 21600 * 1000);
  c.remove('k2');
  const d = g.diff();
  assert.deepEqual(d.cache.del, ['k2']);
  assert.equal(d.dirty, false);
});

function engineSuite(name, makeStore) {
  test(name + ': login, bootstrap and a booking give the same answers as Apps Script and persist', async t => {
    const store = await makeStore();
    const data = seedData();
    await store.put(T, data);
    const eng = createEngine(GS, { store });

    const env = seededEnv();   // the old system (test harness) side by side
    const login = await post(eng, T, 'adminLogin', [ADMIN_PIN]);
    assert.equal(login.res.ok, true, JSON.stringify(login.res));
    assert.equal(login.stats.write, false);
    const tok = login.res.data.token;
    const boot = await post(eng, T, 'getAdminBootstrap', [tok]);
    assert.equal(boot.res.ok, true, JSON.stringify(boot.res).slice(0, 300));
    const oldBoot = env.call('getAdminBootstrap', env.adminToken());
    assert.deepEqual(boot.res.data.members.map(m => m.id), oldBoot.members.map(m => m.id));
    assert.deepEqual(boot.res.data.schedules.map(s => s.id), oldBoot.schedules.map(s => s.id));

    const mt = (await post(eng, T, 'memberLoginByKey', [KEY_A])).res.data.token;
    const slot = wibSlot(5);
    const book = await post(eng, T, 'clientBookSchedule', [mt, slot]);
    assert.equal(book.res.ok, true, JSON.stringify(book.res));
    assert.equal(book.stats.write, true);
    assert.equal(book.stats.saved, true);

    // A fresh engine (another isolate) sees the booking: it is in the store, not only in memory.
    const eng2 = createEngine(GS, { store });
    const boot2 = await post(eng2, T, 'getAdminBootstrap', [tok]);
    const ids = boot2.res.data.schedules.map(s => s.id);
    assert.equal(ids.length, oldBoot.schedules.length + 1);
    const snap = await store.load(T);
    const row = snap.sheets.Schedules.find(r => r[1] === 'PT-A' && r[0] !== 'SCH-A1');
    assert.ok(row, 'booking row stored');
  });

  test(name + ': parallel writes run one at a time and none is lost', async () => {
    const store = await makeStore();
    await store.put(T, seedData());
    const eng = createEngine(GS, { store });
    const mt = (await post(eng, T, 'memberLoginByKey', [KEY_A])).res.data.token;
    const slots = [6, 7, 8, 9].map(wibSlot);
    const res = await Promise.all(slots.map(s => post(createEngine(GS, { store }), T, 'clientBookSchedule', [mt, s])));
    res.forEach(r => assert.equal(r.res.ok, true, JSON.stringify(r.res)));
    const snap = await store.load(T);
    const mine = snap.sheets.Schedules.filter(r => r[1] === 'PT-A' && r[0] !== 'SCH-A1');
    assert.equal(mine.length, 4);
    assert.equal(new Set(mine.map(r => r[0])).size, 4, 'unique ids');
  });

  test(name + ': errors keep the doPost shapes', async () => {
    const store = await makeStore();
    await store.put(T, seedData());
    const eng = createEngine(GS, { store });
    assert.equal((await post(eng, T, 'noSuchFn')).res.code, 'unknown_fn');
    const bad = (await post(eng, T, 'getPortalMore', ['x.y'])).res;
    assert.equal(bad.ok, false); assert.equal(bad.auth, true);
  });
}

engineSuite('memory store', async () => createMemoryStore());

if (process.env.XNK_PG_URL) {
  const postgres = require('postgres');
  const { createPgStore } = require('../adapters/pg-store.js');
  const sql = postgres(process.env.XNK_PG_URL, { max: 8, onnotice: () => {} });
  let ready = null;
  const schema = () => ready || (ready = applySchema(sql));
  engineSuite('postgres store', async () => { await schema(); const s = createPgStore(sql); await s.drop(T); return s; });

  test('postgres store: a warm load reads no sheet again, a commit reloads only that sheet', async () => {
    await schema();
    const store = createPgStore(sql);
    await store.drop(T);
    await store.put(T, seedData());
    const eng = createEngine(GS, { store });
    const tok = (await post(eng, T, 'adminLogin', [ADMIN_PIN])).res.data.token;
    await post(eng, T, 'getAdminBootstrap', [tok]);
    const before = store.stats.sheetLoads;
    await store.load(T);
    assert.equal(store.stats.sheetLoads, before, 'nothing changed: no sheet read');
    const mt = (await post(eng, T, 'memberLoginByKey', [KEY_A])).res.data.token;
    const s = wibSlot(10);
    await post(eng, T, 'clientBookSchedule', [mt, s]);
    const mid = store.stats.sheetLoads;
    await store.load(T);
    assert.ok(store.stats.sheetLoads - mid >= 1 && store.stats.sheetLoads - mid <= 4, 'only changed sheets reloaded');
  });

  test.after(() => sql.end());
}

test('a read that writes reruns under the lock when another save came first', async () => {
  const store = createMemoryStore();
  await store.put(T, seedData());
  let first = true;
  const racy = Object.assign({}, store, {
    commit: (t, d, v) => { if (first && v != null) { first = false; return Promise.resolve(false); } return store.commit(t, d, v); },
  });
  const eng = createEngine(GS, { store: racy });
  const tok = (await post(eng, T, 'adminLogin', [ADMIN_PIN])).res.data.token;   // logins run under the lock (LOGIN_FNS)
  assert.equal(first, true);
  // getAdminMore is not a write function but runs one-time migrations: the first save "loses", the request runs again.
  const r = await post(eng, T, 'getAdminMore', [tok]);
  assert.equal(r.res.ok, true);
  assert.equal(first, false, 'the optimistic save was tried');
  assert.equal(r.stats.reran, true);
  assert.equal(r.stats.saved, true);
  assert.equal((await post(eng, T, 'getAdminBootstrap', [tok])).res.ok, true);
});

test('local time is Jakarta inside the engine, whatever the machine zone (Supabase runs in UTC)', () => {
  const L = G.makeLocalDate(Date);
  const a = new L(2026, 0, 3, 9, 30);
  assert.equal(a.toISOString(), '2026-01-03T02:30:00.000Z');
  assert.deepEqual([a.getFullYear(), a.getMonth(), a.getDate(), a.getDay(), a.getHours(), a.getMinutes()], [2026, 0, 3, 6, 9, 30]);
  assert.equal(new L('2026-01-03T09:30:00').getTime(), a.getTime(), 'ISO without a zone = local');
  assert.equal(new L('2026-01-03').toISOString(), '2026-01-03T00:00:00.000Z', 'date-only ISO = UTC, as in JS');
  assert.equal(new L('2026-01-03T09:30:00+07:00').getTime(), a.getTime());
  const b = new L(a); b.setHours(23, 59, 59); assert.equal(b.toISOString(), '2026-01-03T16:59:59.000Z');
  b.setDate(b.getDate() + 1); assert.equal(b.getDate(), 4);
  assert.equal(a.getTimezoneOffset(), -420);
  assert.equal(a.toLocaleDateString('en-CA'), '2026-01-03');
  assert.ok(String(a).startsWith('Sat Jan 03 2026 09:30:00 GMT+0700'));
  assert.ok(a instanceof Date);
  // Inside the server code (engine instance): new Date(y, m, d) is Jakarta midnight.
  const eng = createEngine(GS, { store: createMemoryStore() });
  const inst = eng.instance({ tenant: 't', sheets: {}, props: {}, cache: {} });
  assert.equal(inst.lookup('new Date(2026, 0, 1).toISOString()'), '2025-12-31T17:00:00.000Z');
  assert.equal(inst.lookup('new Date(Date.UTC(2026, 0, 1, 17)).getHours()'), 0);
});
