'use strict';
// Nightly backup of coaches that live only on the engine (adapters/night.js, move.backupDump). The helper side
// (runPusatNight / pusatNight in xnk-pusat/src/Pusat.gs) and the full backup → restore round trip are tested in
// xnk-pusat/tests/pusat.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');
const N = require('../adapters/night.js');
const M = require('../adapters/move.js');
const { createMemoryStore } = require('../adapters/memory-store.js');

const EXEC = 'https://script.google.com/macros/s/AKfycb' + 'x'.repeat(30) + '/exec';
const S = 's'.repeat(64);

test('who is backed up: engine-only coaches; not demo, restore-test, rehearsal copies or coaches with their own old project', () => {
  const ts = [{ id: 'xnk' }, { id: 'budi' }, { id: 'demo' }, { id: 'demo-2' }, { id: 'restore-test' }, { id: 'claudia', rehearsal: true }, { id: 'ana' }, { id: 'Bad_Name' }, { id: 'budi' }];
  assert.deepEqual(N.coaches(ts, ['xnk', 'vinna'], 'restore-test'), ['ana', 'budi']);
  assert.deepEqual(N.coaches([], []), []);
});

test('secret and Vault config: constant length, min 32, only script.google.com', () => {
  assert.equal(N.secretOk(S, S), true);
  assert.equal(N.secretOk(S, S.slice(1) + 'x'), false);
  assert.equal(N.secretOk(S, ''), false);
  assert.equal(N.secretOk('short', 'short'), false);
  assert.equal(N.secretOk('', ''), false);
  assert.deepEqual(N.config(JSON.stringify({ exec: EXEC, secret: S })), { exec: EXEC, secret: S });
  assert.equal(N.config(JSON.stringify({ exec: 'https://evil.example.com/', secret: S })), null);
  assert.equal(N.config(JSON.stringify({ exec: EXEC, secret: 'x' })), null);
  assert.equal(N.config('not json'), null);
  assert.equal(N.config(''), null);
});

test('restore source: own old project first (moveExport); else the helper (pusatNight, coach named, nightly copy only)', () => {
  const own = N.source('xnk', JSON.stringify({ exec: EXEC, secret: S }), JSON.stringify({ exec: EXEC.replace('x', 'y'), secret: 'h'.repeat(40) }), '');
  assert.equal(own.fn, 'moveExport');
  assert.deepEqual(own.args({ sheet: 'A', from: 1 }), [S, { sheet: 'A', from: 1 }]);
  const night = N.source('budi', undefined, JSON.stringify({ exec: EXEC, secret: S }), 'latest');
  assert.equal(night.fn, 'pusatNight');
  assert.deepEqual(night.args(null), [S, { coach: 'budi' }]);
  assert.deepEqual(night.args({ backup: 'latest' }), [S, { coach: 'budi', backup: 'latest' }]);
  assert.match(N.source('budi', undefined, JSON.stringify({ exec: EXEC, secret: S }), '').error, /cadangan malam/);
  assert.match(N.source('budi', undefined, undefined, 'latest').error, /Belum ada xnk_move_budi/);
  assert.match(N.source('xnk', '{bad', undefined, '').error, /tidak valid/);
});

test('backupDump: every sheet (other spreadsheets too), every property, trigger names; gzip round trip keeps the store', async () => {
  const store = createMemoryStore();
  store.put('budi', {
    sheets: { MemberData: [['ID', 'Nama', 'Tgl'], ['m1', 'Ana', new Date('2026-01-02T03:04:05Z')], ['m2', '', '', '']], '_xnk_ext:abc': [['x']], Kosong: [] },
    props: { XNK_LIVE: 'true', MOVE_SECRET: 'm'.repeat(40), ADMIN_PIN: '1' },
    triggers: [{ h: 'runReminderTick', every: 60 }, { h: 'sendDailyReminderEmail', every: 1440, at: 5 }, { h: 'sendDailyReminderEmail', every: 1440, at: 20 }],
  });
  const snap = await store.load('budi');
  const d = M.backupDump(snap, 'budi', Date.parse('2026-12-12T19:00:00Z'));
  assert.equal(d.v, 1);
  assert.equal(d.coach, 'budi');
  assert.deepEqual(d.order, ['MemberData', '_xnk_ext:abc', 'Kosong']);
  assert.deepEqual(d.counts, { MemberData: 3, '_xnk_ext:abc': 1, Kosong: 0 });
  assert.equal(d.rows, 4);
  assert.deepEqual(Object.keys(d.props), ['ADMIN_PIN', 'MOVE_SECRET', 'XNK_LIVE'], 'nothing left out (unlike exportPage)');
  assert.deepEqual(d.triggers, ['runReminderTick', 'sendDailyReminderEmail']);
  assert.deepEqual(d.sheets.MemberData[1][2], { $d: '2026-01-02T03:04:05.000Z' });
  assert.deepEqual(d.sheets.MemberData[2], ['m2'], 'trailing empty cells trimmed like the database');
  const gz = await N.gzipJson(d);
  assert.ok(gz.bytes.length < gz.size);
  const back = JSON.parse(zlib.gunzipSync(Buffer.from(gz.bytes)).toString('utf8'));
  assert.deepEqual(back, JSON.parse(JSON.stringify(d)));
  Object.keys(d.sums).forEach(n => assert.equal(d.sums[n], M.checksum(snap.sheets[n])));
  // The triggers come back with their schedules on restore.
  assert.equal(M.triggersFor(d.triggers).specs.length, 3);
});

test('engine: routes and import source are wired (worker/index.ts, build-worker.js)', () => {
  const ts = fs.readFileSync(path.join(__dirname, '..', 'worker', 'index.ts'), 'utf8');
  assert.match(ts, /parts\[i \+ 1\] === '_backup'\) return backupRoute\(req, ''\)/);
  assert.match(ts, /parts\[i \+ 2\] === '_backup'\) return backupRoute\(req, tenant\)/);
  assert.match(ts, /W\.night\.source\(src, vk\['xnk_move_' \+ src\], vk\.xnk_backup, opts\.backup/);
  assert.match(ts, /fn: 'pusatNight', args: \[b\.secret, \{ list: true \}\]/);
  assert.ok(!/backupRoute[\s\S]{0,400}cronOk/.test(ts), 'own secret, not the cron secret');
  const out = fs.readFileSync(path.join(__dirname, '..', 'out', 'worker.js'), 'utf8');
  assert.match(out, /night: req\("\.\/night\.js"\)/, 'out/worker.js rebuilt');
  assert.match(out, /function backupDump/);
});
