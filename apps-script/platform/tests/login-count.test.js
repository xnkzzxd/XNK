'use strict';
// Logins run one at a time.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const G = require('../adapters/google.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');

const seed = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'out', 'demo-seed.json'), 'utf8'));
function make(props) {
  const store = createMemoryStore(), sheets = {};
  Object.keys(seed.sheets).forEach(n => { sheets[n] = seed.sheets[n].map(r => G.decodeRow(r)); });
  store.put('demo', { sheets, props: Object.assign({}, seed.props, props) });
  const eng = createEngine(gsSource(), { store });
  return async (fn, args) => { const r = await eng.handle('demo', JSON.stringify({ fn, args })); return Object.assign(JSON.parse(r.text), { stats: r.stats }); };
}
const count = (list, re) => list.filter(r => re.test(r.error || '')).length;

test('admin login count', async () => {
  const call = make();
  const r = await Promise.all(Array.from({ length: 40 }, (_, i) => call('adminLogin', [String(900000 + i)])));
  assert.equal(count(r, /^PIN salah\.$/), 10);
  assert.equal(count(r, /^Terlalu banyak percobaan/), 30);
  assert.equal((await call('adminLogin', ['123456'])).ok, false);
});

test('client login count', async () => {
  const call = make();
  const r = await Promise.all(Array.from({ length: 60 }, (_, i) => call('memberLoginByPhone', ['08120000' + (1000 + i)])));
  const tried = count(r, /tidak ditemukan/);
  assert.ok(tried > 0 && tried < 60, 'tried ' + tried);
  assert.equal(count(r, /^Terlalu banyak percobaan/), 60 - tried);
});

test('login still works in read-only mode and is not listed as a write', async () => {
  const call = make({ HUB_SECRET: 's'.repeat(40), XNK_READONLY: 'true' });
  const r = await call('adminLogin', ['123456']);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.stats.write, false);
  assert.equal(r.stats.locked, true);
});
