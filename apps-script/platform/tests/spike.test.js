'use strict';
// Phase V (T-3103): the engine bundle still builds from today's src/*.gs and serves the portal's
// Hari ini calls through doPost, from a fresh seed and from a saved state (what the edge function does).
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { build } = require('../spike/build-spike.js');

function load() {
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} }, Intl, TextEncoder, TextDecoder, crypto: globalThis.crypto, btoa, atob, URLSearchParams, performance });
  ctx.globalThis = ctx;
  vm.runInContext(build(), ctx, { filename: 'bundle.js' });
  return ctx.XNK_SPIKE;
}
const post = (app, fn, args) => JSON.parse(app.post(JSON.stringify({ fn, args })));

test('bundle seeds the demo data and answers the Hari ini calls', () => {
  const app = load()(null);
  assert.strictEqual(app.seeded, true);
  const login = post(app, 'memberLoginByKey', [app.demoKey]);
  assert.strictEqual(login.ok, true, login.error);
  const tok = login.data.token;
  for (const fn of ['getPortalBootstrap', 'getPortalMore']) {
    const r = post(app, fn, [tok]);
    assert.strictEqual(r.ok, true, fn + ': ' + r.error);
    assert.strictEqual(typeof r.v, 'number');
  }
});

test('a saved state boots without seeding and keeps logins valid', () => {
  const make = load();
  const first = make(null);
  const tok = post(first, 'memberLoginByKey', [first.demoKey]).data.token;
  const state = JSON.parse(JSON.stringify(first.dump()));
  const again = load()(state);
  assert.strictEqual(again.seeded, false);
  assert.strictEqual(again.dirty(), false);
  const r = post(again, 'getPortalBootstrap', [tok]);
  assert.strictEqual(r.ok, true, r.error);
});

test('unknown functions and bad bodies get the doPost error shapes', () => {
  const app = load()(null);
  const bad = post(app, 'noSuchFunction', []);
  assert.strictEqual(bad.ok, false);
  assert.strictEqual(bad.code, 'unknown_fn');
  const auth = post(app, 'getPortalMore', ['not-a-token']);
  assert.strictEqual(auth.ok, false);
  assert.strictEqual(auth.auth, true);
});
