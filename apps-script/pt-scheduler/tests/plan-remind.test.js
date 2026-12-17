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
