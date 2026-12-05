'use strict';
// Phase V (T-3112): the Edge Function bundle runs the demo data on its own.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { bundle } = require('../tools/build-worker.js');

const OUT = path.join(__dirname, '..', 'out');

// out/worker.js is committed only for the deployed function (fetched at a pinned commit). It is not checked for
// staleness here, so a change in pt-scheduler/src never turns this job red; the test builds a fresh bundle instead.
test('the bundle runs alone: demo seed, demo PIN login, bootstrap, a write that persists', async () => {
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} }, Intl, TextEncoder, TextDecoder, crypto: globalThis.crypto, btoa, atob, URLSearchParams, performance, Promise });
  vm.runInContext(bundle(), ctx);
  const W = ctx.XNK_WORKER;
  const seed = JSON.parse(fs.readFileSync(path.join(OUT, 'demo-seed.json'), 'utf8'));
  assert.equal(seed.props.SESSION_SECRET, undefined, 'no session secret committed');
  const store = W.createMemoryStore();
  const sheets = {};
  Object.keys(seed.sheets).forEach(n => { sheets[n] = seed.sheets[n].map(r => W.G.decodeRow(r)); });
  store.put('demo', { sheets, props: seed.props });
  const eng = W.createEngine(W.GS, { store });
  const call = async (fn, args) => JSON.parse((await eng.handle('demo', JSON.stringify({ fn, args }))).text);
  const login = await call('adminLogin', ['123456']);
  assert.equal(login.ok, true, JSON.stringify(login));
  const boot = await call('getAdminBootstrap', [login.data.token]);
  assert.equal(boot.ok, true);
  assert.ok(boot.data.members.length >= 3);
  const before = (await store.load('demo')).props;
  assert.ok(before.SESSION_SECRET, 'session secret made on first login and saved');
});
