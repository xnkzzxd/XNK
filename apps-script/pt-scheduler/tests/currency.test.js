'use strict';
// Fase AM gelombang 4a (W4): one currency per coach account, money stored as whole minor units (Zan 2026-12-17:
// whole cents). IDR keeps every text exactly as before.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { seededEnv, KEY_A } = require('./fixtures');

const LOG_HEADERS = ['Transaksi ID', 'Member ID', 'Tanggal', 'Jenis Transaksi', 'Paket ID', 'Nama Paket', 'Jumlah Sesi', 'Coach ID', 'Nama Coach', 'Catatan', 'Harga'];

test('server formatter: symbol, thousands, cents, negatives, zero-decimal currencies', () => {
  const env = seededEnv();
  const f = (n, c) => env.callRaw('_fmtCur_', n, c);
  assert.equal(f(1250, 'USD'), '$12.50');
  assert.equal(f(123456789, 'EUR'), '€1,234,567.89');
  assert.equal(f(-500, 'GBP'), '−£5.00');
  assert.equal(f(5, 'USD'), '$0.05');
  assert.equal(f(1500, 'JPY'), '¥1,500');
  assert.equal(f(1000, 'MYR'), 'RM10.00');
});

test('IDR is the default and every caller keeps its own old text', () => {
  const env = seededEnv();
  assert.equal(env.callRaw('_coachCur_'), 'IDR');
  assert.equal(env.callRaw('_money_', 150000, 'Rp150.000'), 'Rp150.000');
  assert.equal(env.callRaw('_formatRupiah_', 1500000), 'Rp 1.500.000');
  assert.equal(env.callRaw('_locInfo_'), null);
  assert.equal(env.call('getAdminBootstrap', env.adminToken()).loc, null);
  assert.equal(env.call('getPortalBootstrap', env.memberToken(KEY_A)).loc, null);
});

test('the owner picks a currency; bootstraps carry it; money texts follow it', () => {
  const env = seededEnv();
  const t = env.adminToken();
  assert.deepEqual(JSON.parse(JSON.stringify(env.call('setCoachCurrency', t, 'usd'))), { status: 'success', cur: 'USD' });
  assert.equal(env.props.COACH_CURRENCY, 'USD');
  assert.deepEqual(JSON.parse(JSON.stringify(env.call('getAdminBootstrap', t).loc)), { cur: 'USD' });
  assert.deepEqual(JSON.parse(JSON.stringify(env.call('getPortalBootstrap', env.memberToken(KEY_A)).loc)), { cur: 'USD' });
  assert.equal(env.callRaw('_formatRupiah_', 4999), '$49.99');
  assert.equal(env.callRaw('_money_', 4999, 'Rp4.999'), '$49.99');
  env.call('setCoachCurrency', t, 'IDR');
  assert.equal(env.props.COACH_CURRENCY, undefined, 'IDR removes the property');
  assert.throws(() => env.call('setCoachCurrency', t, 'XYZ'), /tidak dikenal/);
  assert.throws(() => env.call('setCoachCurrency', 'bad', 'USD'));
});

test('the currency cannot change once there are finance records', () => {
  const env = seededEnv();
  env.ss.seed('Members', [LOG_HEADERS, ['T1', 'PT-A', '3/9/2026', 'Baru', 'P1', 'Regular 8', 8, '', '', '', 800000]]);
  const t = env.adminToken();
  env.call('updateAppSettings', t, { finance: { enabled: true } });
  assert.ok(env.call('getBills', t, {}).length >= 1);
  assert.throws(() => env.call('setCoachCurrency', t, 'USD'), /sudah ada catatan keuangan/);
  assert.equal(env.props.COACH_CURRENCY, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(env.call('setCoachCurrency', t, 'IDR'))), { status: 'success', cur: 'IDR' }, 'the same currency is fine');
});

// ── browser helpers in Scripts.html ──
function browser(cur) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'Scripts.html'), 'utf8');
  const code = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  const store = cur ? { xnk_cur: cur } : {};
  const ctx = { window: {}, localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    document: { querySelectorAll: () => [] }, Intl, store };
  vm.createContext(ctx);
  vm.runInContext(code + '\n;this.api = { formatRp, fmtCur, fmtCurShort, moneyIn, moneyEdit, curIdr, setCurFrom, curCode };', ctx);
  return ctx;
}

test('browser: IDR output is unchanged; USD formats and parses cents', () => {
  const id = browser().api;
  assert.equal(id.curIdr(), true);
  assert.equal(id.moneyIn('150.000'), 150000);
  assert.equal(id.moneyEdit(150000), '150.000');
  assert.equal(id.formatRp(150000), new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(150000));

  const us = browser('USD').api;
  assert.equal(us.formatRp(1250), '$12.50');
  assert.equal(us.fmtCurShort(1234500), '$12.3k');
  assert.equal(us.fmtCurShort(250000000), '$2.5M');
  assert.equal(us.moneyIn('12.50'), 1250);
  assert.equal(us.moneyIn('12,5'), 1250);
  assert.equal(us.moneyIn('1,234.56'), 123456);
  assert.equal(us.moneyIn('1,234'), 123400, 'three digits after a comma = thousands');
  assert.equal(us.moneyIn('$ 40'), 4000);
  assert.equal(us.moneyIn(''), 0);
  assert.equal(us.moneyEdit(1250), '12.50');
  assert.equal(us.moneyIn(us.moneyEdit(987654)), 987654, 'edit → parse round trip');
});

test('browser: the bootstrap currency is stored on the device; IDR clears it', () => {
  const b = browser();
  b.api.setCurFrom({ cur: 'EUR' });
  assert.equal(b.api.curCode(), 'EUR');
  assert.equal(b.store.xnk_cur, 'EUR');
  b.api.setCurFrom(null);
  assert.equal(b.api.curCode(), 'IDR');
  assert.equal(b.store.xnk_cur, undefined);
});
