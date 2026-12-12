'use strict';
// T-3176 (D63): bayar paket dari panel. Coach mengirim bukti; XNK HQ membaca (hubPayProof / hubStatus.payReq) dan memutus
// (hubPayDecide); paket baru tetap datang lewat hubPlan.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv } = require('./fixtures');
const harga = require('../../xnk-library/tools/hub-harga.js');

const SECRET = 'h'.repeat(40);
const IMG = 'A'.repeat(400);
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const hubEnv = () => { const env = seededEnv(); env.props.HUB_SECRET = SECRET; env.call('hubPlan', SECRET, { tier: 'free' }); return env; };

test('bayar paket: harga = hub-harga.js (dan XNK HQ lewat tes hub-harga)', () => {
  const P = seededEnv().context.PLAN_PRICES;
  const paid = harga.TIERS.filter(t => t.bulanan > 0);
  assert.deepEqual(Object.keys(P).sort(), paid.map(t => t.key).sort());
  paid.forEach(t => assert.deepEqual(JSON.parse(JSON.stringify(P[t.key])), { bulanan: t.bulanan, tahunan: t.tahunan, lifetime: t.lifetime }, t.key));
});

test('bayar paket: produksi tanpa HUB_SECRET tidak punya fitur ini', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  assert.deepEqual(env.call('getPlanPay', tok), { on: false });
  assert.throws(() => env.call('requestPlanPay', tok, { tier: 'pro', cycle: 'bulanan', base64: IMG, mime: 'image/jpeg' }), /tidak tersedia/);
});

test('bayar paket: kirim bukti, jumlah dari server, foto privat, ganti dan batal', () => {
  const env = hubEnv();
  const tok = env.adminToken();
  assert.throws(() => env.call('requestPlanPay', tok, { tier: 'free', cycle: 'bulanan', base64: IMG, mime: 'image/jpeg' }), /Pilih paket/);
  assert.throws(() => env.call('requestPlanPay', tok, { tier: 'pro', cycle: 'putus', base64: IMG, mime: 'image/jpeg' }), /bulanan, tahunan/);
  assert.throws(() => env.call('requestPlanPay', tok, { tier: 'pro', cycle: 'bulanan', base64: IMG, mime: 'image/gif' }), /JPG/);
  assert.throws(() => env.call('requestPlanPay', tok, { tier: 'pro', cycle: 'bulanan', mime: 'image/jpeg' }), /Unggah/);
  const a = env.call('requestPlanPay', tok, { tier: 'pro30', cycle: 'tahunan', base64: IMG, mime: 'image/jpeg', amount: 1 });
  assert.equal(a.req.amount, 2490000);
  assert.equal(a.req.status, 'menunggu');
  assert.equal(a.req.file, undefined, 'ID berkas tidak pernah ke browser');
  const stored = JSON.parse(env.props.PLAN_PAY_REQ);
  assert.ok(stored.file);
  const b = env.call('requestPlanPay', tok, { tier: 'starter', cycle: 'bulanan', base64: IMG, mime: 'image/png' });
  assert.notEqual(b.req.id, a.req.id);
  assert.equal(JSON.parse(env.props.PLAN_PAY_REQ).tier, 'starter');
  const view = env.call('getPlanPay', tok);
  assert.equal(view.on, true);
  assert.equal(view.req.id, b.req.id);
  assert.equal(view.prices.pro.lifetime, 14364000);
  assert.deepEqual(env.call('cancelPlanPay', tok), { req: null });
  assert.equal(env.props.PLAN_PAY_REQ, undefined);
});

test('bayar paket: HQ membaca bukti dan memutus; id lama ditolak; hubStatus membawa permintaan', () => {
  const env = hubEnv();
  const tok = env.adminToken();
  const r = env.call('requestPlanPay', tok, { tier: 'pro', cycle: 'bulanan', base64: IMG, mime: 'image/jpeg' }).req;
  assert.throws(() => env.call('hubPayProof', 'x'.repeat(40)), /tidak valid/);
  const proof = env.call('hubPayProof', SECRET);
  assert.equal(proof.req.id, r.id);
  assert.match(proof.dataUrl, /^data:image\/jpeg;base64,/);
  assert.equal(env.call('hubStatus', SECRET).payReq.id, r.id);
  assert.throws(() => env.call('hubPayDecide', SECRET, 'pp0', true), /tidak ditemukan/);
  const d = env.call('hubPayDecide', SECRET, r.id, false, 'Nominal kurang');
  assert.equal(d.req.status, 'tolak');
  assert.equal(env.call('getPlanPay', tok).req.note, 'Nominal kurang');
  assert.equal(env.call('hubPayDecide', SECRET, r.id, true).req.status, 'tolak', 'sudah diputus: tidak berubah');
});

test('bayar paket: hubPlan menyimpan info bayar dan tagihan (dibersihkan)', () => {
  const env = hubEnv();
  env.call('hubPlan', SECRET, { tier: 'pro', pay: { bank: 'BCA', account: '123-456 7890x', holder: 'XNK', qris: 'javascript:alert(1)' }, bill: { cycle: 'bulanan', due: '2027-01-12', price: 399000 } });
  const v = env.call('getPlanPay', env.adminToken());
  assert.deepEqual(JSON.parse(JSON.stringify(v.pay)), { bank: 'BCA', account: '123-456 7890', holder: 'XNK' });
  assert.deepEqual(JSON.parse(JSON.stringify(v.bill)), { cycle: 'bulanan', due: '2027-01-12', price: 399000 });
  env.call('hubPlan', SECRET, { tier: 'pro', pay: { qris: 'https://xnkcoach.id/qris.png' } });
  assert.equal(env.call('getPlanPay', env.adminToken()).pay.qris, 'https://xnkcoach.id/qris.png');
});

test('bayar paket: tetap bisa saat baca saja, tidak bila coach keluar; token coach ditolak', () => {
  const env = hubEnv();
  env.call('hubReadonly', SECRET, true, 'Langganan lewat');
  const tok = env.adminToken();
  const ok = post(env, 'requestPlanPay', [tok, { tier: 'pro', cycle: 'bulanan', base64: IMG, mime: 'image/jpeg' }]);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const ro = post(env, 'addTask', [tok, {}]);
  assert.equal(ro.code, 'readonly');
  env.call('hubReadonly', SECRET, true, 'Keluar', true);
  const left = post(env, 'requestPlanPay', [tok, { tier: 'pro', cycle: 'bulanan', base64: IMG, mime: 'image/jpeg' }]);
  assert.equal(left.ok, false);
});
