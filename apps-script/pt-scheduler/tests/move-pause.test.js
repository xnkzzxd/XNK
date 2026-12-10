'use strict';
// T-3133: jeda malam pindah. setMovePause dijaga MOVE_SECRET; pita muncul 2 hari sebelum jeda sampai jeda selesai
// (bootstrap panel dan portal); freeze = gerbang baca saja yang sama dengan T-2251, juga di produksi (tanpa HUB_SECRET).
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');

const SECRET = 'm'.repeat(40);
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const H = 3600000;

test('setMovePause: refused without the right MOVE_SECRET; validates time and address; empty clears', () => {
  const env = seededEnv();
  assert.throws(() => env.call('setMovePause', SECRET, { at: '2026-12-13T16:00:00Z' }), /tidak valid/);
  env.props.MOVE_SECRET = SECRET;
  assert.throws(() => env.call('setMovePause', 'x'.repeat(40), { at: '2026-12-13T16:00:00Z' }), /tidak valid/);
  assert.throws(() => env.call('setMovePause', SECRET, { at: 'besok' }), /Waktu jeda tidak valid/);
  assert.throws(() => env.call('setMovePause', SECRET, { at: '2026-12-13T16:00:00Z', to: 'http://evil.test/' }), /Alamat baru tidak valid/);
  const r = env.call('setMovePause', SECRET, { at: '2026-12-13T16:00:00Z', min: 999, to: 'https://xnkcoach.id/xnk/klien/' });
  assert.deepEqual(r, { at: '2026-12-13T16:00:00.000Z', min: 240, to: 'https://xnkcoach.id/xnk/klien/', freeze: false });
  assert.equal(env.call('setMovePause', SECRET, null), null);
  assert.equal(env.props.MOVE_PAUSE, undefined);
});

test('pause window: shown from 2 days before until the pause ends; nothing without MOVE_PAUSE', () => {
  const env = seededEnv();
  const info = (ms) => JSON.parse(JSON.stringify(env.context._movePauseInfo_(ms)));
  assert.equal(info(Date.now()), null);
  env.props.MOVE_SECRET = SECRET;
  env.call('setMovePause', SECRET, { at: '2026-12-13T16:00:00Z', min: 30, to: 'https://xnkcoach.id/xnk/klien/' });
  const at = Date.parse('2026-12-13T16:00:00Z');
  assert.equal(info(at - 49 * H), null);
  const before = info(at - 47 * H);
  assert.deepEqual(before, { at: '2026-12-13T16:00:00.000Z', until: '2026-12-13T16:30:00.000Z', to: 'https://xnkcoach.id/xnk/klien/', started: false, frozen: false });
  assert.equal(info(at + 10 * 60000).started, true);
  assert.equal(info(at + 31 * 60000), null);
});

test('bootstraps carry the pause; freeze blocks writes on production and clears again', () => {
  const env = seededEnv();
  env.props.MOVE_SECRET = SECRET;
  const tok = env.adminToken(), mtok = env.memberToken(KEY_A);
  assert.equal(env.call('getPortalBootstrap', mtok).pause, null);
  const soon = new Date(Date.now() + 24 * H).toISOString();
  env.call('setMovePause', SECRET, { at: soon, min: 30, to: 'https://xnkcoach.id/xnk/klien/' });
  assert.equal(env.call('getPortalBootstrap', mtok).pause.to, 'https://xnkcoach.id/xnk/klien/');
  assert.equal(env.call('getAdminBootstrap', tok).pause.started, false);
  assert.notEqual(post(env, 'addTask', [tok, {}]).code, 'readonly');
  // Malam pindah: beku (tanpa HUB_SECRET, seperti xnk.my.id).
  env.call('setMovePause', SECRET, { at: soon, min: 30, to: 'https://xnkcoach.id/xnk/klien/', freeze: true });
  assert.equal(post(env, 'addTask', [tok, {}]).code, 'readonly');
  assert.equal(post(env, 'logMyFood', [mtok, {}]).code, 'readonly');
  assert.deepEqual(env.call('getAdminBootstrap', tok).readonly, { on: true, note: '', move: true });
  assert.equal(env.call('getPortalBootstrap', mtok).readonly, true);
  assert.equal(post(env, 'getPortalMore', [mtok]).ok, true);
  // setMovePause itself still passes the gate (it unfreezes).
  assert.equal(post(env, 'setMovePause', [SECRET, { at: soon, min: 30, freeze: false }]).ok, true);
  assert.notEqual(post(env, 'addTask', [tok, {}]).code, 'readonly');
  post(env, 'setMovePause', [SECRET, null]);
  assert.equal(env.call('getAdminBootstrap', tok).pause, null);
});

test('movePushBack: MOVE_SECRET only, valid engine address only, works while frozen, empty switches it off', () => {
  const env = seededEnv();
  env.props.MOVE_SECRET = SECRET;
  const URL = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/xnk';
  assert.match(post(env, 'movePushBack', ['x'.repeat(40), URL]).error, /tidak valid/);
  assert.match(post(env, 'movePushBack', [SECRET, 'https://evil.test/x']).error, /Alamat mesin baru tidak valid/);
  env.call('setMovePause', SECRET, { at: '2026-12-09T15:08:00Z', min: 30, to: 'https://xnkcoach.id/xnk/klien/', freeze: true });
  const r = post(env, 'movePushBack', [SECRET, URL]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.props.MOVE_PUSHBACK_URL, URL);
  assert.equal(env.triggers.filter(t => t.getHandlerFunction() === 'runPushBack').length, 1);
  post(env, 'movePushBack', [SECRET, URL]);
  assert.equal(env.triggers.filter(t => t.getHandlerFunction() === 'runPushBack').length, 1, 'never two triggers');
  assert.equal(post(env, 'movePushBack', [SECRET, '']).ok, true);
  assert.equal(env.props.MOVE_PUSHBACK_URL, undefined);
  assert.equal(env.triggers.filter(t => t.getHandlerFunction() === 'runPushBack').length, 0);
});
