// Phase V (T-3125): copy a coach from Apps Script (moveExport in src/Pindah.gs) into the new engine's store.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const M = require('../adapters/move.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv, KEY_A, ADMIN_PIN } = require('../../pt-scheduler/tests/fixtures.js');

const GS = gsSource();
const SECRET = 'm'.repeat(40);
const T = 'coach-move';

function oldSystem() {
  const env = seededEnv();
  env.props.MOVE_SECRET = SECRET;
  env.props.PUSH_GH_TOKEN = 'gh-x';
  env.props.MOVE_PUSHBACK_URL = 'https://x.supabase.co/functions/v1/xnk-engine/a';
  const D = require('vm').runInContext('Date', env.context);
  env.ss.seed('Tes', [['Nama', 'Tanggal', 'Angka', 'Ya'], ['a', new D('2026-12-01T03:04:05Z'), 1.5, true], ['', new D(NaN), 0, false], ['', '', '', '']]);
  ['runReminderTick', 'sendDailyReminderEmail', 'sendDailyReminderEmail'].forEach(h => env.triggers.push({ getHandlerFunction: () => h }));
  env.context.MOVE_EXPORT_ROWS = 3;   // force several pages per sheet
  // Like doPost over the network: arguments and answers are JSON.
  const call = req => Promise.resolve(env.call('moveExport', SECRET, req));
  return { env, call };
}
const post = (eng, fn, args) => eng.handle(T, JSON.stringify({ fn, args: args || [] })).then(r => JSON.parse(r.text));

test('moveExport refuses without MOVE_SECRET, with a short or a wrong secret', () => {
  const env = seededEnv();
  assert.throws(() => env.call('moveExport', '', null), /tidak valid/);
  env.props.MOVE_SECRET = 'short';
  assert.throws(() => env.call('moveExport', 'short', null), /tidak valid/);
  env.props.MOVE_SECRET = SECRET;
  assert.throws(() => env.call('moveExport', 'n'.repeat(40), null), /tidak valid/);
  assert.equal(env.call('moveExport', SECRET, null).sheets.length > 0, true);
});

test('pull → load → verify: every sheet, row and cell, the properties (minus Telegram / GitHub / the move secret) and the triggers', async () => {
  const { env, call } = oldSystem();
  const data = await M.pull(call);
  assert.deepEqual(data.order, env.ss.sheets.map(s => s.name));
  env.ss.sheets.forEach(s => assert.equal(data.counts[s.name], s.getLastRow(), s.name));
  assert.equal(data.props.ADMIN_PIN, ADMIN_PIN);
  ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_IDS', 'PUSH_GH_TOKEN', 'MOVE_SECRET', 'MOVE_PUSHBACK_URL'].forEach(k => assert.equal(k in data.props, false, k));
  assert.deepEqual(data.triggers, [{ h: 'runReminderTick', every: 60 }, { h: 'sendDailyReminderEmail', every: 1440, at: 5 }, { h: 'sendDailyReminderEmail', every: 1440, at: 20 }]);
  const tes = data.sheets.Tes;
  assert.equal(tes[1][1] instanceof Date && tes[1][1].toISOString(), '2026-12-01T03:04:05.000Z');
  assert.equal(isNaN(tes[2][1].getTime()), true);
  assert.deepEqual([tes[1][2], tes[1][3], tes[2][3]], [1.5, true, false]);

  const store = createMemoryStore();
  await M.load(store, T, data);
  const v = await M.verify(store, T, data);
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.props.same, true);

  // The copy works: the same PIN and the same client key log in, and the clients are there.
  const eng = createEngine(GS, { store });
  const login = await post(eng, 'adminLogin', [ADMIN_PIN]);
  assert.equal(login.ok, true, JSON.stringify(login));
  const boot = await post(eng, 'getAdminBootstrap', [login.data.token]);
  const old = env.call('getAdminBootstrap', env.call('adminLogin', ADMIN_PIN).token);
  assert.deepEqual(boot.data.members.map(m => m.id).sort(), old.members.map(m => m.id).sort());
  assert.equal((await post(eng, 'memberLoginByKey', [KEY_A])).ok, true);
  assert.deepEqual((await store.load(T)).triggers.map(t => t.h || t), data.triggers.map(t => t.h));
});

test('verify notices a changed cell, a missing row and a changed property', async () => {
  const { call } = oldSystem();
  const data = await M.pull(call);
  const store = createMemoryStore();
  await M.load(store, T, data);
  // A cell differs.
  const d2 = Object.assign({}, data, { sums: Object.assign({}, data.sums, { MemberData: 'x' }) });
  assert.equal((await M.verify(store, T, d2)).ok, false);
  // A row is missing.
  const d3 = Object.assign({}, data, { counts: Object.assign({}, data.counts, { Schedules: data.counts.Schedules + 1 }) });
  const v3 = await M.verify(store, T, d3);
  assert.equal(v3.ok, false);
  assert.equal(v3.sheets.find(s => s.name === 'Schedules').same, false);
  // A property differs.
  const d4 = Object.assign({}, data, { props: Object.assign({}, data.props, { ADMIN_PIN: '000000' }) });
  assert.equal((await M.verify(store, T, d4)).props.same, false);
});

test('a page that does not move forward or loses rows stops the copy', async () => {
  const idx = { sheets: [{ name: 'A', rows: 3, cols: 1 }], props: {}, triggers: [] };
  await assert.rejects(M.pull(req => Promise.resolve(req ? { rows: [['x']], next: 1 } : idx)), /tidak maju/);
  await assert.rejects(M.pull(req => Promise.resolve(req ? { rows: [['x']], next: 0 } : idx)), /tidak cocok/);
});

test('every trigger the server code installs has a schedule in TRIGGER_SPECS', () => {
  const dir = path.join(__dirname, '..', '..', 'pt-scheduler', 'src');
  const handlers = new Set();
  fs.readdirSync(dir).filter(f => f.endsWith('.gs')).forEach(f => {
    const re = /newTrigger\('([A-Za-z_]+)'\)/g;
    let m;
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    while ((m = re.exec(src))) handlers.add(m[1]);
  });
  assert.ok(handlers.size >= 5);
  handlers.forEach(h => assert.ok(Array.isArray(M.TRIGGER_SPECS[h]), h + ' has no schedule in adapters/move.js'));
  assert.deepEqual(M.triggersFor(['runPushBack']), { specs: [], unknown: [] }, 'the copy back never runs on the new engine');
  assert.deepEqual(M.triggersFor(['runWarmTick', 'oldThing', 'runWarmTick']), { specs: [{ h: 'runWarmTick', every: 15 }], unknown: ['oldThing'] });
});

// T-3126: the way back. After the move the new engine holds the data; the old project pulls it every night.
test('copy back: the old project pulls the live copy into its own Sheet (changes made on the new engine arrive, secrets and switches stay)', async () => {
  const { env, call } = oldSystem();
  const data = await M.pull(call);
  const store = createMemoryStore();
  await M.load(store, T, data);
  const eng = createEngine(GS, { store });
  // Work on the new engine: a booking by a client, a settings change.
  const mt = (await post(eng, 'memberLoginByKey', [KEY_A])).data.token;
  const s = require('../../pt-scheduler/tests/fixtures.js').wibSlot(30);
  assert.equal((await post(eng, 'clientBookSchedule', [mt, s])).ok, true);
  await store.commit(T, { sheets: {}, props: { set: { XNK_LIVE: 'true', SOME_SETTING: 'baru', MOVE_SECRET: 'x'.repeat(40) }, del: [] }, cache: { set: {}, del: [] }, files: { put: [], trash: [], share: [] } }, null);
  const snap = await store.load(T);
  const want = snap.sheets.Schedules.length;
  assert.ok(want > env.ss.getSheetByName('Schedules').getLastRow(), 'the new engine has a row the old Sheet lacks');

  // The engine's _export route, as the old project sees it (secret check + live check, then exportPage).
  const calls = [];
  const fetchExport = (url, opt) => {
    const b = JSON.parse(opt.payload);
    calls.push(b.req);
    if (b.secret !== SECRET) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: false, error: 'Permintaan tidak valid.' }) };
    if (snap.props.XNK_LIVE !== 'true') return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: false, error: 'Coach ini belum pindah.' }) };
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, data: M.exportPage(snap, b.req, { rows: 3 }) }) };
  };
  env.context.UrlFetchApp = { fetch: fetchExport };
  env.context.PUSHBACK_HOURS = Array.from({ length: 24 }, (_, i) => i);

  // Off until the owner runs setupPushBack.
  env.props.MOVE_PUSHBACK_URL = '';
  assert.equal(env.call('runPushBack').skipped, 'mati');
  assert.throws(() => env.call('setupPushBack', 'https://abc.supabase.co/functions/v1/xnk-engine/' + T), /pemilik/);
  env.activeUserEmail = env.effectiveUserEmail;   // the owner, in the editor
  assert.throws(() => env.call('setupPushBack', 'https://evil.example.com/x'), /tidak valid/);
  env.call('setupPushBack', 'https://abc.supabase.co/functions/v1/xnk-engine/' + T);
  assert.equal(env.props.MOVE_PUSHBACK_URL, 'https://abc.supabase.co/functions/v1/xnk-engine/' + T);
  env.activeUserEmail = '';

  env.props.HUB_SECRET = 'h'.repeat(40);
  env.props.XNK_READONLY = 'true';
  const r = env.call('runPushBack');
  assert.equal(r.error, undefined, JSON.stringify(r));
  assert.equal(r.left, 0);
  assert.equal(env.ss.getSheetByName('Schedules').getLastRow(), want, 'the booking made on the new engine is in the old Sheet');
  const tes = env.ss.getSheetByName('Tes').getRange(2, 1, 1, 4).getValues()[0];
  assert.equal(tes[1] instanceof Date || Object.prototype.toString.call(tes[1]) === '[object Date]', true, 'dates come back as dates');
  assert.equal(env.props.SOME_SETTING, 'baru', 'settings come back');
  assert.equal(env.props.MOVE_SECRET, SECRET, 'the old project keeps its own secret');
  assert.equal(env.props.XNK_READONLY, 'true', 'and its own read-only switch');
  assert.equal(env.props.XNK_LIVE, undefined);
  ['TELEGRAM_BOT_TOKEN'].forEach(k => assert.notEqual(env.props[k], undefined, k + ' untouched'));
  assert.ok(calls.filter(Boolean).length > 3, 'paged');
  // Done for today: the next hourly run does nothing.
  assert.equal(env.call('runPushBack').skipped, 'selesai');

  // A wrong secret or a coach not yet live (rehearsal copy) never writes.
  env.props.MOVE_PUSHBACK_STATE = '';
  snap.props.XNK_LIVE = 'false';
  const before = env.ss.getSheetByName('Schedules').getLastRow();
  assert.match(env.call('runPushBack').error, /belum pindah/);
  assert.equal(env.ss.getSheetByName('Schedules').getLastRow(), before);
});
