'use strict';
// Kolom SEBELUMNYA di logger (2026-12-06): wlLastOf mencari catatan terakhir gerakan dengan kunci persis, lalu nama tampil
// yang sama (baris lama dengan ID / nama lain). Kode diambil apa adanya dari part 07 lalu dijalankan di vm.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PART = fs.readFileSync(path.join(__dirname, '..', 'parts', 'app', '07-beranda-coach-e3-hari-ini-target-statist.part'), 'utf8');
const cut = (from, to) => { const a = PART.indexOf(from), b = PART.indexOf(to, a); assert.ok(a > 0 && b > a, 'block not found: ' + from); return PART.slice(a, b + to.length); };
const EXNM = cut('  function exNm(o) {', "return x ? x.n : String(o.gerakan || '');\n  }");
const LAST = cut('  function exCanon(id)', 'window.wlLastOf = wlLastOf;');

const LIB = { items: [
  { id: '0085', n: 'Romanian Deadlift (Barbell)' },
  { id: '0700', n: 'Romanian Deadlift (Barbell)', h: '0085' },   // duplikat tersembunyi: nama utama
  { id: '0585', n: 'Leg Extension (Machine)' },
  { id: '0597', n: 'Hip Abduction (Machine)' }
] };

function load(lib) {
  const ctx = { window: {}, String, Object, Array, exLib: lib, exById: null };
  ctx.exLibSync = () => ctx.exLib;
  vm.createContext(ctx);
  vm.runInContext('var exById = null; ' + EXNM + '\n' + LAST, ctx);
  return function () { const r = ctx.window.wlLastOf.apply(null, arguments); return r == null ? r : JSON.parse(JSON.stringify(r)); };
}
const set = (berat, rep) => ({ berat, rep, durasi: '', jarak: '', rpe: '', jenis: '' });
const day = (tanggal, items) => ({ tanggal, items });
const item = (key, exId, gerakan, sets) => ({ key, exId, gerakan, sets });

test('kunci persis: catatan terakhir dari data.last', () => {
  const f = load(LIB);
  const data = { last: { 'ex:0085': { tanggal: '2026-12-01', sets: [set(15, 12)] } }, days: [] };
  assert.deepStrictEqual(f({ exId: '0085', gerakan: 'Romanian Deadlift (Barbell)' }, data, '2026-12-06'), { tanggal: '2026-12-01', sets: [set(15, 12)] });
});

test('ID lain dengan nama tampil sama: dicari di hari-hari riwayat, terbaru dulu', () => {
  const f = load(LIB);
  const data = { last: {}, days: [
    day('2026-11-20', [item('nm:rdl', '', 'Romanian Deadlift (Barbell)', [set(10, 12)])]),
    day('2026-12-02', [item('ex:9999', '9999', 'romanian  deadlift (barbell)', [set(15, 12)])])
  ] };
  const r = f({ exId: '0085', gerakan: 'Romanian Deadlift (Barbell)' }, data, '2026-12-06');
  assert.strictEqual(r.tanggal, '2026-12-02');
  assert.deepStrictEqual(r.sets, [set(15, 12)]);
});

test('duplikat tersembunyi memakai kunci gerakan utama', () => {
  const f = load(LIB);
  const data = { last: { 'ex:0085': { tanggal: '2026-12-03', sets: [set(20, 10)] } }, days: [] };
  assert.strictEqual(f({ exId: '0700', gerakan: 'RDL' }, data, '2026-12-06').tanggal, '2026-12-03');
});

test('nama ketikan sendiri cocok dengan nama ketikan lama', () => {
  const f = load(LIB);
  const data = { last: {}, days: [day('2026-12-04', [item('nm:squat kursi', '', 'Squat Kursi', [set('', 15)])])] };
  assert.strictEqual(f({ exId: '', gerakan: 'squat kursi ' }, data, '2026-12-06').tanggal, '2026-12-04');
});

test('hari yang sedang dicatat dilewati; tanpa riwayat = null', () => {
  const f = load(LIB);
  const data = { last: { 'ex:0585': { tanggal: '2026-12-06', sets: [set(30, 10)] } }, days: [
    day('2026-12-06', [item('ex:0585', '0585', 'Leg Extension (Machine)', [set(30, 10)])]),
    day('2026-11-29', [item('ex:0585', '0585', 'Leg Extension (Machine)', [set(25, 10)])])
  ] };
  assert.strictEqual(f({ exId: '0585', gerakan: 'Leg Extension (Machine)' }, data, '2026-12-06').tanggal, '2026-11-29');
  assert.strictEqual(f({ exId: '0597', gerakan: 'Hip Abduction (Machine)' }, data, '2026-12-06'), null);
  assert.strictEqual(f({ exId: '0597', gerakan: 'x' }, null, '2026-12-06'), null);
});

test('tanpa pustaka (belum dimuat): kunci dan nama tersimpan tetap bekerja', () => {
  const f = load(null);
  const data = { last: {}, days: [day('2026-12-01', [item('ex:0085', '0085', 'Romanian Deadlift (Barbell)', [set(15, 12)])])] };
  assert.strictEqual(f({ exId: '0085', gerakan: 'Romanian Deadlift (Barbell)' }, data, '2026-12-06').tanggal, '2026-12-01');
});
