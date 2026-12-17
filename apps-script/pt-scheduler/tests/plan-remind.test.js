'use strict';
// Pengingat bayar paket di panel: _planInfo_ membawa `due` (jatuh tempo paket berbayar) dan `ended` (paket baru turun ke
// Free: masa coba lewat atau langganan lewat tenggang). HQ hanya mengirim {tier:'free'}; tanggalnya diambil dari paket lama.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv } = require('./fixtures');

const SECRET = 'h'.repeat(40);
const hubEnv = () => { const env = seededEnv(); env.props.HUB_SECRET = SECRET; return env; };
const day = (env, n) => { const t = env.call('_todayWib_'); return new Date(Date.parse(t + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); };
const info = env => JSON.parse(JSON.stringify(env.call('_planInfo_', false)));

test('pengingat paket: jatuh tempo paket berbayar ikut ke panel', () => {
  const env = hubEnv();
  env.call('hubPlan', SECRET, { tier: 'pro', bill: { cycle: 'bulanan', due: day(env, 5), price: 399000 } });
  assert.equal(info(env).due, day(env, 5));
  assert.equal(info(env).ended, undefined);
  env.call('hubPlan', SECRET, { tier: 'pro', bill: { cycle: 'lifetime', due: '', price: 1 } });
  assert.equal(info(env).due, undefined, 'lifetime tanpa jatuh tempo');
});

test('pengingat paket: langganan lewat tenggang → Free dengan tanggal berakhir', () => {
  const env = hubEnv();
  const due = day(env, -8);
  env.call('hubPlan', SECRET, { tier: 'pro', bill: { cycle: 'bulanan', due, price: 399000 } });
  env.call('hubPlan', SECRET, { tier: 'free' });
  assert.deepEqual(info(env).ended, { kind: 'bill', at: due });
  env.call('hubPlan', SECRET, { tier: 'free', upgradeWa: '62812' });   // sinkron harian HQ: tanda tetap
  assert.deepEqual(info(env).ended, { kind: 'bill', at: due });
  env.call('hubPlan', SECRET, { tier: 'pro', bill: { cycle: 'bulanan', due: day(env, 30), price: 399000 } });   // bayar
  assert.equal(info(env).ended, undefined);
});

test('pengingat paket: masa coba lewat → Free dengan tanggal berakhir; diakhiri lebih awal = tanpa pita', () => {
  const env = hubEnv();
  const until = day(env, -1);
  env.call('hubPlan', SECRET, { tier: 'pro', trialUntil: until, after: 'free' });
  assert.deepEqual(info(env).ended, { kind: 'trial', at: until }, 'turun sendiri sebelum HQ menyinkron');
  env.call('hubPlan', SECRET, { tier: 'free' });
  assert.deepEqual(info(env).ended, { kind: 'trial', at: until }, 'setelah HQ mengirim Free');
  const env2 = hubEnv();
  env2.call('hubPlan', SECRET, { tier: 'pro', trialUntil: day(env2, 4), after: 'free' });
  assert.equal(info(env2).trialUntil, day(env2, 4));
  env2.call('hubPlan', SECRET, { tier: 'free' });
  assert.equal(info(env2).ended, undefined);
});

test('pengingat paket: pengelola menurunkan paket sebelum jatuh tempo = tanpa pita; pita hilang setelah 30 hari', () => {
  const env = hubEnv();
  env.call('hubPlan', SECRET, { tier: 'pro', bill: { cycle: 'bulanan', due: day(env, 10), price: 399000 } });
  env.call('hubPlan', SECRET, { tier: 'free' });
  assert.equal(info(env).ended, undefined);
  const env2 = hubEnv();
  env2.call('hubPlan', SECRET, { tier: 'pro', bill: { cycle: 'bulanan', due: day(env2, -40), price: 399000 } });
  env2.call('hubPlan', SECRET, { tier: 'free' });
  assert.equal(info(env2).ended, undefined);
});

test('pengingat paket push: pesan H-7 / H-1 / hari H, masa coba H-3 / H-1, turun ke Free sekali', () => {
  const env = hubEnv(), t = env.call('_todayWib_'), of = (i) => { const m = env.call('_planRemindOf_', i, t); return m ? m.title : null; };
  assert.equal(of({ name: 'Pro', due: day(env, 7) }), 'Paket Pro jatuh tempo 7 hari lagi');
  assert.equal(of({ name: 'Pro', due: day(env, 1) }), 'Paket Pro jatuh tempo besok');
  assert.equal(of({ name: 'Pro', due: t }), 'Paket Pro jatuh tempo hari ini');
  assert.equal(of({ name: 'Pro', due: day(env, 3) }), null);
  assert.equal(of({ name: 'Pro', trialUntil: day(env, 3) }), 'Masa coba Pro selesai 3 hari lagi');
  assert.equal(of({ name: 'Pro', trialUntil: day(env, 2) }), null);
  assert.equal(of({ name: 'Free', ended: { kind: 'bill', at: day(env, -1) } }), 'Paket sekarang Free');
  assert.equal(of({ name: 'Free', ended: { kind: 'bill', at: t } }), null, 'hari turun: pita saja');
  assert.equal(of(null), null);
});

test('pengingat paket push: satu kali per kunci, lewat grup paket, tidak saat bukti menunggu', () => {
  const env = hubEnv(), t = env.call('_todayWib_'), sent = [];
  env.context._pushEvent_ = (e) => { sent.push(e); return 1; };
  env.call('hubPlan', SECRET, { tier: 'pro', bill: { cycle: 'bulanan', due: day(env, 1), price: 399000 } });
  assert.ok(env.call('runPlanRemindJob_', t));
  assert.equal(env.call('runPlanRemindJob_', t), '', 'tidak dua kali');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'paket'); assert.equal(sent[0].target, 'admin'); assert.equal(sent[0].url, '/?buka=paket');
  const env2 = hubEnv(), sent2 = [];
  env2.context._pushEvent_ = (e) => { sent2.push(e); return 1; };
  env2.call('hubPlan', SECRET, { tier: 'pro', bill: { cycle: 'bulanan', due: day(env2, 1), price: 399000 } });
  env2.props.PLAN_PAY_REQ = JSON.stringify({ id: 'pp1', tier: 'pro', cycle: 'bulanan', amount: 1, status: 'menunggu' });
  assert.equal(env2.call('runPlanRemindJob_', env2.call('_todayWib_')), '');
  assert.equal(sent2.length, 0);
});

test('paket custom: panel memperpanjang paket custom dengan harga dan siklus tagihannya', () => {
  const env = hubEnv(), tok = env.adminToken();
  env.call('hubPlan', SECRET, { tier: 'pro', features: [], custom: { name: 'Paket Gym Andi' }, bill: { cycle: 'bulanan', due: day(env, 7), price: 150000 },
    pay: { bank: 'BCA', account: '123', holder: 'XNK' } });
  const i = info(env);
  assert.equal(i.name, 'Paket Gym Andi'); assert.equal(i.custom, true); assert.equal(i.due, day(env, 7));
  const pp = JSON.parse(JSON.stringify(env.call('getPlanPay', tok)));
  assert.deepEqual(pp.custom, { name: 'Paket Gym Andi', cycle: 'bulanan', price: 150000 });
  const IMG = 'A'.repeat(400);
  assert.throws(() => env.call('requestPlanPay', tok, { tier: 'custom', cycle: 'tahunan', base64: IMG, mime: 'image/jpeg' }), /Pilih bulanan/);
  const r = env.call('requestPlanPay', tok, { tier: 'custom', cycle: 'bulanan', base64: IMG, mime: 'image/jpeg' }).req;
  assert.equal(r.amount, 150000); assert.equal(r.name, 'Paket Gym Andi'); assert.equal(r.tier, 'custom');
  const env2 = hubEnv();   // tanpa paket custom: tier custom ditolak
  env2.call('hubPlan', SECRET, { tier: 'pro', bill: { cycle: 'bulanan', due: day(env2, 7), price: 399000 } });
  assert.throws(() => env2.call('requestPlanPay', env2.adminToken(), { tier: 'custom', cycle: 'bulanan', base64: IMG, mime: 'image/jpeg' }), /Pilih paket/);
});

test('pengingat paket push: berjalan dari runPushTick, juga tanpa PUSH_GH_TOKEN, mulai 09:00 WIB', () => {
  const env = hubEnv(), runs = [];
  env.props.PUSH_VAPID_PUBLIC = 'B'.repeat(80); env.props.PUSH_RELAY_SECRET = 's'.repeat(32);
  env.context.runPlanRemindJob_ = (d) => { runs.push(d); return 'due|x'; };
  const at = h => new Date(Date.parse(env.call('_todayWib_') + 'T00:00:00Z') + (h - 7) * 36e5);
  assert.equal(env.call('_pushTickRun_', at(8)).plan, undefined, 'sebelum 09:00');
  const r = env.call('_pushTickRun_', at(10));
  assert.equal(r.plan, 'due|x'); assert.equal(r.skipped, 'tanpa-token');
  assert.equal(runs.length, 1);
});
