'use strict';
// T-3187 (D108): monthly restore drill — moveExport reads a nightly Drive copy, adapters/drill.js runs the month.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../adapters/move.js');
const D = require('../adapters/drill.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { seededEnv } = require('../../pt-scheduler/tests/fixtures.js');

const SECRET = 'm'.repeat(40);
const URL = 'https://x.supabase.co/functions/v1/xnk-engine/xnk';

function oldSystem() {
  const env = seededEnv();
  env.props.MOVE_SECRET = SECRET;
  env.context.MOVE_EXPORT_ROWS = 2;
  return env;
}

test('moveExport {backup}: no nightly folder yet = clear error, the live Sheet is never read instead', () => {
  const env = oldSystem();
  assert.throws(() => env.call('moveExport', SECRET, { backup: 'latest' }), /Belum ada cadangan malam/);
  assert.throws(() => env.call('moveExport', SECRET, { backup: 'bad id!' }), /tidak valid/);
});

test('moveExport {backup: latest}: reads the newest copy in the Malam folder for that request only', async () => {
  const env = oldSystem();
  env.now = Date.parse('2026-12-20T20:00:00Z');
  env.call('_pushBackBackup_', URL, '2026-12-21');
  env.now += 86400000;
  env.call('_pushBackBackup_', URL, '2026-12-22');
  const newest = env.copies[1].id;
  const sh = env.context.SpreadsheetApp.openById(newest).insertSheet('Klien_Salinan');
  sh.appendRow(['Nama']); sh.appendRow(['a']); sh.appendRow(['b']);
  env.context.SpreadsheetApp.openById(env.copies[0].id).insertSheet('Lama').appendRow(['x']);

  const idx = env.call('moveExport', SECRET, { backup: 'latest' });
  assert.deepEqual(idx.sheets.map(s => s.name), ['Klien_Salinan']);
  assert.equal(idx.backup.id, newest);
  assert.equal(idx.backup.name, 'xnk 2026-12-22');
  assert.equal(env.props.MOVE_EXPORT_SRC, undefined, 'the saved source is not touched');
  assert.ok(env.call('moveExport', SECRET, null).sheets.some(s => s.name === 'Schedules'), 'plain calls still read the live Sheet');
  // A named copy must be in the coach's Malam folder.
  assert.throws(() => env.call('moveExport', SECRET, { backup: 'SOME_OTHER_SHEET_ID_0123456789' }), /tidak valid/);
  assert.throws(() => env.call('moveExport', SECRET, { backup: 'x' }), /tidak valid/);

  // The engine's pull names the copy the index chose on every page, and the restore checks out.
  const asked = [];
  const call = req => { asked.push(req); return Promise.resolve(JSON.parse(JSON.stringify(env.call('moveExport', SECRET, req)))); };
  const data = await M.pull(call, { backup: 'latest' });
  assert.equal(data.backup.id, newest);
  assert.equal(data.counts.Klien_Salinan, 3);
  assert.ok(asked.slice(1).every(r => r.backup === newest));
  const store = createMemoryStore();
  await M.load(store, D.DRILL_TENANT, data);
  assert.equal((await M.verify(store, D.DRILL_TENANT, data)).ok, true);
});

test('staged pull keeps the index apart from sheet pages when the index request carries {backup}', async () => {
  const env = oldSystem();
  env.call('_pushBackBackup_', URL, '2026-12-21');
  env.context.SpreadsheetApp.openById(env.copies[0].id).insertSheet('S').appendRow(['h']);
  const stage = {};
  const call = req => Promise.resolve(env.call('moveExport', SECRET, req));
  const staged = M.stagedCall(call, { stage, until: Infinity, save: async () => {} });
  await M.pull(staged, { backup: 'latest' });
  assert.ok(Object.prototype.hasOwnProperty.call(stage, ''), 'index under the empty key');
  assert.ok(Object.prototype.hasOwnProperty.call(stage, 'S\u00011'));
});

const AT = (s) => Date.parse(s);
function deps(over) {
  const log = { mails: [], drops: 0, imports: [] };
  const d = Object.assign({
    now: () => AT('2027-01-01T03:00:00Z'),   // 10:00 WIB
    coaches: async () => ['xnk', 'claudia', 'vinna'],
    importStep: async coach => { log.imports.push(coach); return okImport(); },
    drop: async () => { log.drops++; },
    mail: async m => { log.mails.push(m); },
  }, over || {});
  return { d, log };
}
const okImport = () => ({
  ok: true, done: true, sheets: 40, rows: 7368, clients: 65,
  backup: { id: 'B', name: 'xnk 2027-01-01', created: '2026-12-31T19:00:00Z' },
  verify: { ok: true, sheets: [{ name: 'MemberData', same: true }, { name: 'Schedules', same: true }], props: { same: true } },
});

test('drill: waits for 09:00 WIB, then restores the next coach in turn, drops the tenant and emails once', async () => {
  const early = deps({ now: () => AT('2027-01-01T01:00:00Z') });
  assert.equal((await D.run(null, early.d)).did, 'skip');

  const { d, log } = deps();
  const r = await D.run({ month: '2026-12', coach: 'claudia', done: true }, d);
  assert.equal(r.did, 'done');
  assert.deepEqual(log.imports, ['vinna'], 'after claudia comes vinna');
  assert.equal(log.drops, 1);
  assert.equal(log.mails.length, 1);
  assert.match(log.mails[0].subject, /latihan pulihkan 2027-01 · berhasil/);
  assert.match(log.mails[0].text, /40 sheet, 7,368 baris, 65 klien/);
  assert.match(log.mails[0].text, /semua sama/);
  assert.equal(r.state.ok, true);
  // Same month again: nothing.
  assert.equal((await D.run(r.state, d)).did, 'skip');
  assert.deepEqual(log.imports, ['vinna']);
  // Next month: wraps to the first coach.
  const next = deps({ now: () => AT('2027-02-01T03:00:00Z') });
  await D.run(r.state, next.d);
  assert.deepEqual(next.log.imports, ['xnk']);
});

test('drill: a staged copy continues over calls; too many calls = failure email', async () => {
  let n = 0;
  const { d, log } = deps({ importStep: async () => (++n < 3 ? { ok: true, done: false } : okImport()) });
  let r = await D.run(null, d);
  assert.equal(r.did, 'wait');
  r = await D.run(r.state, d);
  assert.equal(r.did, 'wait');
  assert.equal(log.mails.length, 0);
  r = await D.run(r.state, d);
  assert.equal(r.did, 'done');
  assert.equal(r.state.calls, 3);

  const slow = deps({ importStep: async () => ({ ok: true, done: false }) });
  let s = null;
  for (let i = 0; i < D.DRILL_MAX_CALLS; i++) s = (await D.run(s, slow.d)).state;
  assert.equal(s.done, true);
  assert.equal(s.ok, false);
  assert.match(slow.log.mails[0].text, /belum selesai/);
});

test('drill: failures are reported (mismatch, old copy, no backup, no coach) and never carry data', async () => {
  const bad = deps({ importStep: async () => Object.assign(okImport(), { ok: false, verify: { ok: false, sheets: [{ name: 'MemberData', same: false }], props: { same: true } } }) });
  const r1 = await D.run(null, bad.d);
  assert.equal(r1.state.ok, false);
  assert.match(bad.log.mails[0].text, /beda di MemberData/);

  const old = deps({ importStep: async () => Object.assign(okImport(), { backup: { id: 'B', name: 'xnk 2026-12-25', created: '2026-12-25T19:00:00Z' } }) });
  const r2 = await D.run(null, old.d);
  assert.equal(r2.state.ok, false);
  assert.match(old.log.mails[0].text, /cadangan malam berhenti/);

  const none = deps({ importStep: async () => ({ ok: false, error: 'moveExport: Belum ada cadangan malam.' }) });
  await D.run(null, none.d);
  assert.match(none.log.mails[0].subject, /GAGAL/);
  assert.match(none.log.mails[0].text, /Belum ada cadangan malam/);

  const empty = deps({ coaches: async () => [] });
  const r3 = await D.run(null, empty.d);
  assert.equal(r3.did, 'done');
  assert.match(empty.log.mails[0].text, /Vault xnk-test/);

  const crash = deps({ importStep: async () => { throw new Error('boom'); } });
  assert.equal((await D.run(null, crash.d)).state.ok, false);
});

test('drill: {force} runs again in a month that is already done', async () => {
  const { d, log } = deps({ force: true });
  const r = await D.run({ month: '2027-01', coach: 'xnk', done: true, ok: true }, d);
  assert.equal(r.did, 'done');
  assert.deepEqual(log.imports, ['claudia']);
});

test('pick: name order, wraps, unknown last = first', () => {
  assert.equal(D.pick(['b', 'a'], ''), 'a');
  assert.equal(D.pick(['b', 'a'], 'a'), 'b');
  assert.equal(D.pick(['b', 'a'], 'b'), 'a');
  assert.equal(D.pick([], 'a'), '');
});
