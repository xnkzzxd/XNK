'use strict';
// worker/index.ts hqBridge: what a coach's panel may ask XNK HQ (T-4207). The function runs as written, types stripped.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

/** The few kinds of type notes this function has (Node 20 in CI cannot strip types itself); a new kind fails as a syntax error. */
const strip = ts => ts.replace(/^async function hqBridge\([^)]*\)[^\n]*\{$/m, 'async function hqBridge(tenant, body) {')
  .replace(/let q: \{[^}]*\} = /, 'let q = ').replace(/ as \{[^}]*\};/g, ';').replace(/ as (Error|Record<string, unknown>)/g, '').replace(/\((\w+): string\) =>/g, '($1) =>');

function bridge(opt) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'worker', 'index.ts'), 'utf8');
  const a = src.indexOf('async function hqBridge('), ts = src.slice(a, src.indexOf('\n}\n', a) + 2);
  const seen = [];
  const engine = { handle: async (t, b) => { const q = JSON.parse(b); seen.push(q); return { text: JSON.stringify(q.args[0] === 'tok' ? { ok: true, data: { on: false } } : { ok: false, auth: true }), stats: {} }; } };
  const pay = { order: async (slug, p) => { if (p.code === 'X') throw new Error('Kode promo tidak dikenal.'); return { id: 'o1', slug, tier: p.tier }; }, orderStatus: async (slug, id) => (id === 'o1' ? { id, slug, status: 'paid' } : null), orderAmount: async (slug, id) => (id === 'o1' ? 248963 : 0) };
  const hqGet = async () => ({ coach: { pay, quote: async () => ({ price: 249000, normal: 249000, months: 0 }), info: async () => ({ on: true }) } });
  const fn = new Function('engine', 'hq2Live', 'hqGet', 'bannerMemo', strip(ts) + '\nreturn hqBridge;')(engine, async () => !opt || opt.live !== false, hqGet, new Map());
  return { seen, ask: async (f, ...args) => JSON.parse((await fn('ani', JSON.stringify({ fn: f, args }))).text) };
}

test('bridge: the coach gets an order and its status only with a valid login, always for the own account', async () => {
  const b = bridge();
  assert.deepEqual((await b.ask('getHqInfo', 'tok', { pay: { tier: 'pro30', cycle: 'bulanan', slug: 'budi' } })).data, { on: true, order: { id: 'o1', slug: 'ani', tier: 'pro30' } });
  assert.equal((await b.ask('getHqInfo', 'tok', { payId: 'o1' })).data.order.status, 'paid');
  assert.equal((await b.ask('getHqInfo', 'tok', { payId: 'lain' })).data.order, null);
  assert.deepEqual(await b.ask('getHqInfo', 'tok', { pay: { code: 'X' } }), { ok: false, error: 'Kode promo tidak dikenal.' });
  assert.equal((await b.ask('getHqInfo', 'salah', { payId: 'o1' })).ok, false);
  assert.equal((await bridge({ live: false }).ask('getHqInfo', 'tok', { payId: 'o1' })).data.order, undefined);
});

test('bridge: a proof asks for the amount of the QR; the browser cannot choose the price', async () => {
  const b = bridge(), last = () => b.seen[b.seen.length - 1].args[1];
  await b.ask('requestPlanPay', 'tok', { tier: 'pro30', cycle: 'bulanan', quoted: 1, order: 'o1' });
  assert.deepEqual(last(), { tier: 'pro30', cycle: 'bulanan', quoted: 248963 });
  await b.ask('requestPlanPay', 'tok', { tier: 'pro30', cycle: 'bulanan', quoted: 1, order: 'palsu' });
  assert.equal(last().quoted, 249000);
});
