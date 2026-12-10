// Phase V (T-3188): one engine, two server builds. A coach with prop XNK_BUILD=lib runs the hub coaches' Library build
// (brand, address and plan rules of the hub), every other coach the owner's plain src. The Library is compiled only
// when such a coach is first called.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { libSource } = require('../tools/build-worker.js');
const { seededEnv, ADMIN_PIN } = require('../../pt-scheduler/tests/fixtures.js');

async function seed(store, tenant, extra) {
  const env = seededEnv();
  const sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  await store.put(tenant, { sheets, props: Object.assign({}, env.props, extra || {}) });
}

test('variants: XNK_BUILD=lib runs the Library build, others the plain build, loaded once and only when needed', async () => {
  const store = createMemoryStore();
  await seed(store, 'own');
  await seed(store, 'hub', { XNK_BUILD: 'lib' });
  const lib = libSource();
  let loads = 0;
  const eng = createEngine(gsSource(), { store, variants: { lib: async () => { loads++; return lib.gs; } } });
  const post = (t, fn, args) => eng.handle(t, JSON.stringify({ fn, args: args || [] })).then(r => JSON.parse(r.text));

  const own = await post('own', 'getServerInfo');
  assert.equal(own.data.lib, null);
  assert.equal(loads, 0, 'the owner never loads the Library');

  const hub = await post('hub', 'getServerInfo');
  assert.equal(hub.data.lib.hash, lib.hash);
  assert.equal(loads, 1);

  // Library swap visible in an answer: client feature lock is on by default for hub coaches (LOCK_DEFAULT_ON).
  const tOwn = (await post('own', 'adminLogin', [ADMIN_PIN])).data.token;
  const tHub = (await post('hub', 'adminLogin', [ADMIN_PIN])).data.token;
  assert.equal((await post('own', 'getAdminBootstrap', [tOwn])).data.lockOn, false);
  assert.equal((await post('hub', 'getAdminBootstrap', [tHub])).data.lockOn, true);

  // Writes and triggers run in the Library build too, with the coach's own props.
  assert.equal((await post('hub', 'updateAppSettings', [tHub, { warmEnabled: true }])).ok, true);
  assert.deepEqual((await store.load('hub')).triggers, [{ h: 'runWarmTick', every: 15 }]);
  const r = await eng.tick('hub');
  assert.deepEqual(r.ran.map(x => x.h), ['runWarmTick']);
  assert.ok(!r.ran[0].error, r.ran[0].error);
  assert.equal(loads, 1);
});

test('variants: an unknown XNK_BUILD falls back to the plain build', async () => {
  const store = createMemoryStore();
  await seed(store, 'x', { XNK_BUILD: 'nope' });
  const eng = createEngine(gsSource(), { store, variants: {} });
  const r = JSON.parse((await eng.handle('x', JSON.stringify({ fn: 'getServerInfo', args: [] }))).text);
  assert.equal(r.data.lib, null);
});
