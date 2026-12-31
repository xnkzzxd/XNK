'use strict';
// Keuangan Gelombang 5: Analisis (tren laba, perkiraan kas, nilai klien) + uang perpanjangan.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv } = require('./fixtures');

const plain = v => JSON.parse(JSON.stringify(v));
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const ago = d => new Date(Date.now() - d * 86400000).toISOString();
function on(env) {
  const t = env.adminToken();
  env.call('updateAppSettings', t, { finance: { enabled: true } });
  return t;
}

test('calc: profit trend, 30-day cash, client value, renewal money', () => {
  const env = seededEnv();
  const calc = x => plain(env.callRaw('_finAnalysisCalc_', x));
  const bill = (id, mid, name, pkg, date, net, paid, due, lastPaid) => ({ id, memberId: mid, name, packageName: pkg, date, net, paid, remaining: net - paid, due, lastPaid: lastPaid || '', lateDays: 0, archived: false });
  const r = calc({
    m: 6, y: 2026, today: '2026-06-15',
    payments: [
      { billId: 'B1', date: '2026-05-03', amount: 1000000 },
      { billId: 'B2', date: '2026-06-02', amount: 500000 },
      { billId: '', memberId: '', date: '2026-04-10', amount: 300000 },
      { billId: 'B1', date: '2025-06-10', amount: 200000 },   // same month last year
      { billId: 'B1', date: '2026-05-04', amount: 999, archived: true }
    ],
    expenses: [{ date: '2026-05-01', amount: 400000 }, { date: '2026-04-01', amount: 200000 }, { date: '2026-03-01', amount: 300000 }],
    bills: [
      bill('B1', 'A', 'Ani', 'Regular 8', '2026-05-01', 1000000, 1000000, '2026-05-02', '2026-05-03'),   // paid late
      bill('B2', 'B', 'Budi', 'Flex', '2026-06-01', 800000, 500000, '2026-07-01'),
      bill('B3', 'B', 'Budi', 'Flex', '2026-06-10', 600000, 0, '2026-08-30')                               // due after day 30
    ],
    recurring: [{ active: true, amount: 100000 }, { active: false, amount: 999999 }],
    clients: [
      { id: 'A', name: 'Ani', packageName: 'Regular 8', left: 1, price: 800000, held: false },
      { id: 'B', name: 'Budi', packageName: 'Flex', left: 0, price: 1500000, held: false },
      { id: 'C', name: 'Citra', packageName: 'Regular 8', left: 2, price: 800000, held: true },    // held: left out
      { id: 'D', name: 'Dodi', packageName: 'Regular 8', left: 5, price: 800000, held: false },   // enough sessions
      { id: 'E', name: 'Eka', packageName: 'Flex', left: null, price: 1500000, held: false }      // no session count
    ]
  });
  assert.equal(r.trend.series.length, 12);
  assert.deepEqual([r.trend.cur.month, r.trend.cur.laba], [6, 500000]);
  assert.equal(r.trend.prev.laba, 1000000 - 400000);
  assert.equal(r.trend.lastYear.laba, 200000);
  assert.equal(r.trend.partial, true, 'June is the running month');
  assert.equal(r.trend.prev2.month, 4);
  assert.deepEqual(r.renew.list.map(c => c.memberId), ['B', 'A'], 'fewest sessions first; held and full packages left out');
  assert.equal(r.renew.total, 2300000);
  assert.equal(r.forecast.bills, 300000, 'only what is due within 30 days');
  assert.equal(r.forecast.renew, 2300000);
  assert.equal(r.forecast.costs, 300000, 'average of the 3 full months before (with costs)');
  assert.equal(r.forecast.net, 300000 + 2300000 - 300000);
  assert.equal(r.clients.total, 1000000 + 500000 + 300000, '12 months, archived left out');
  assert.deepEqual(r.clients.top.map(c => c.memberId), ['A', 'B']);
  assert.equal(r.clients.topShare, Math.round(1500000 / 1800000 * 100));
  assert.deepEqual(r.clients.packs.map(p => p.name), ['Regular 8', 'Flex']);
  assert.deepEqual(r.clients.late.map(c => [c.memberId, c.count]), [['A', 1]]);
});

test('calc: recurring costs win when they are higher; empty data gives zeros, not errors', () => {
  const env = seededEnv();
  const r = plain(env.callRaw('_finAnalysisCalc_', { m: 1, y: 2026, today: '2026-01-05', payments: [], expenses: [], bills: [], recurring: [{ active: true, amount: 450000 }], clients: [] }));
  assert.equal(r.trend.hasData, false);
  assert.equal(r.forecast.costs, 450000);
  assert.equal(r.forecast.net, -450000);
  assert.equal(r.clients.total, 0);
  assert.equal(r.renew.total, 0);
});

test('getFinancePage carries analysis with renewal money from active clients with <= 2 sessions left', () => {
  const env = seededEnv();
  const t = on(env);
  const md = env.sheet('MemberData').rows;
  md.find(r => r[0] === 'PT-A')[9] = 9;        // Ani: 10 total, 9 used → 1 left, has an upcoming session (active)
  md.find(r => r[0] === 'PT-C')[9] = 10;       // Citra: 0 left, but no sessions at all → not active
  env.sheet('Schedules').rows.push(['SCH-B0', 'PT-B', 'Budi', '', ago(5), ago(4.96), '', 'completed', 'C-1', 'Rizky', ago(5), '']);
  const [y, m] = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }).split('-').map(Number);
  const p = plain(env.call('getFinancePage', t, m, y, true));
  assert.ok(p.analysis && !p.analysis.error, JSON.stringify(p.analysis));
  assert.deepEqual(p.analysis.renew.list.map(c => [c.memberId, c.left, c.price]), [['PT-A', 1, 800000]]);
  assert.equal(p.analysis.forecast.renew, 800000);
  assert.equal(p.analysis.today, today());
  assert.doesNotMatch(JSON.stringify(p.analysis), /6281111111111/, 'no phone numbers in the analysis');
});

test('analysis is Pro 30+ only: null on Free / Starter', () => {
  const env = seededEnv();
  env.props.HUB_SECRET = 'h'.repeat(40);
  const t = on(env);
  env.call('hubPlan', 'h'.repeat(40), { tier: 'starter' });
  const [y, m] = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }).split('-').map(Number);
  assert.equal(plain(env.call('getFinancePage', t, m, y, true)).analysis, null);
});
