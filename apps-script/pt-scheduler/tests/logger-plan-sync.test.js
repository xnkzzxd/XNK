'use strict';
// Program diubah di tengah latihan (2026-12-24): coach mengecilkan logger, menambah gerakan di editor program, lalu
// melanjutkan. Gerakan baru di hari itu harus masuk ke latihan. Kode diambil apa adanya dari part 08, dijalankan di vm.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PART = fs.readFileSync(path.join(__dirname, '..', 'parts', 'app', '08-buka-tutup.part'), 'utf8');
const a = PART.indexOf('  function wlPlanKeys('), b = PART.indexOf('  function wlProgramDays()', a);
assert.ok(a > 0 && b > a);

const it = n => ({ gerakan: n });
const entry = (n, done) => ({ key: n, hari: 'A', sets: [{ done: !!done }] });
const day = (hari, names) => ({ hari, items: names.map(it) });

function load(wl, draft) {
  const toasts = [], store = { 'xnk_wl_adm:1': draft ? JSON.stringify(draft) : null };
  const ctx = { wl, wlRt: { data: {} }, window: { showToast: t => toasts.push(t) }, wkToday: () => '2026-12-24', wkKeyOf: e => e.gerakan,
    wlFromPlan: (x, hari) => ({ key: x.gerakan, hari, sets: [{ done: false }] }), wlWarmApply: () => {},
    wlScopeOf: (m, id) => 'adm:' + id, wlKey: s => 'xnk_wl_' + s, wlLoadDraft: s => JSON.parse(store['xnk_wl_' + s] || 'null'), _lsSet: (k, v) => { store[k] = v; } };
  vm.createContext(ctx);
  vm.runInContext(PART.slice(a, b), ctx);
  return { ctx, toasts, store, keys: () => Array.from(ctx.wl.entries, e => e.key) };
}
const wlOf = (over) => Object.assign({ date: '2026-12-24', hari: 'A', open: 0, plan: ['x', 'y'], entries: [entry('x', true), entry('y')] }, over);

test('gerakan baru di hari yang sama masuk di akhir, set yang sudah dicentang tetap', () => {
  const t = load(wlOf());
  t.ctx.wlPlanSync([day('A', ['x', 'new', 'y']), day('B', ['z'])]);
  assert.deepStrictEqual(t.keys(), ['x', 'y', 'new']);
  assert.strictEqual(t.ctx.wl.entries[0].sets[0].done, true);
  assert.strictEqual(t.ctx.wl.open, 0 + (t.ctx.wl.entries[0].sets[0].done ? 2 : 0));
  assert.strictEqual(t.toasts.length, 1);
  t.ctx.wlPlanSync([day('A', ['x', 'new', 'y'])]);
  assert.strictEqual(t.keys().length, 3, 'lanjut lagi tidak menggandakan');
});

test('gerakan program yang dihapus dari latihan tidak muncul lagi', () => {
  const t = load(wlOf({ entries: [entry('x')] }));
  t.ctx.wlPlanSync([day('A', ['x', 'y'])]);
  assert.deepStrictEqual(t.keys(), ['x']);
  assert.strictEqual(t.toasts.length, 0);
});

test('draf lama tanpa daftar program juga mendapat gerakan baru; tanggal lampau dan hari lain tidak', () => {
  const t = load(wlOf({ plan: undefined }));
  t.ctx.wlPlanSync([day('A', ['x', 'y', 'new'])]);
  assert.deepStrictEqual(t.keys(), ['x', 'y', 'new']);
  const old = load(wlOf({ date: '2026-12-20' }));
  old.ctx.wlPlanSync([day('A', ['x', 'y', 'new'])]);
  assert.strictEqual(old.keys().length, 2);
  const other = load(wlOf());
  other.ctx.wlPlanSync([day('B', ['new'])]);
  assert.strictEqual(other.keys().length, 2);
});

test('paling banyak 20 gerakan', () => {
  const names = Array.from({ length: 19 }, (_, i) => 'g' + i);
  const t = load(wlOf({ plan: names, entries: names.map(n => entry(n)) }));
  t.ctx.wlPlanSync([day('A', names.concat(['n1', 'n2', 'n3']))]);
  assert.strictEqual(t.keys().length, 20);
});

test('nama hari diganti saat program disimpan: latihan yang belum selesai mengikuti hari di urutan yang sama', () => {
  const t = load(null, { hari: 'A', entries: [] });
  t.ctx.wlPlanMoved('1', { days: [day('A', ['x'])] }, { days: [day('Lower', ['x', 'new'])] });
  assert.strictEqual(JSON.parse(t.store['xnk_wl_adm:1']).hari, 'Lower');
  t.ctx.wlPlanMoved('1', { days: [day('Lower', ['x'])] }, { days: [] });
  assert.strictEqual(JSON.parse(t.store['xnk_wl_adm:1']).hari, 'Lower');
});
