const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// Grafik jaring "Bentuk tubuh" (halaman klien): perhitungan murni cpRadarCalc dari kode part yang asli.
const src = fs.readFileSync(path.join(__dirname, '../parts/app/20-halaman-klien-fase-ac.part'), 'utf8');
const code = src.slice(src.indexOf('  const CP_RADAR = ['), src.indexOf('  function cpRadarHtml('));
const { calc, axes } = new Function(code + '; return { calc: cpRadarCalc, axes: CP_RADAR };')();
const one = v => ({ count: 1, first: { nilai: v }, last: { nilai: v } });
const at = (c, k) => c.ax.find(x => x.key === k);

test('sumbu kiri dan kanan bercermin dengan acuan yang sama', () => {
  assert.equal(axes.length, 8);
  for (let i = 1; i < 4; i++) assert.deepEqual(axes[i].slice(2), axes[8 - i].slice(2));
});

test('orang yang persis acuan = 1 di setiap sumbu', () => {
  const s = {};
  axes.forEach(a => { s[a[0]] = one(170 * a[3]); });
  const c = calc(s, 'f', 170);
  assert.equal(c.real, 8);
  c.ax.forEach(x => { assert.ok(Math.abs(x.rb - 1) < 1e-9); assert.equal(x.est, false); });
});

test('yang belum diukur diperkirakan dari pasangannya, lalu dari rata-rata, dan ditandai', () => {
  const s = { dada: one(100), pinggang: { count: 2, first: { nilai: 90 }, last: { nilai: 85 } }, lenganKanan: one(30) };
  const c = calc(s, 'm', 170);
  assert.equal(c.real, 3);
  assert.equal(c.two, true);
  assert.ok(at(c, 'lenganKiri').est && at(c, 'lenganKiri').rb === at(c, 'lenganKanan').rb);
  assert.ok(at(c, 'perut').rb === at(c, 'pinggang').rb && at(c, 'perut').ra === at(c, 'pinggang').ra);
  const mean = (at(c, 'dada').rb + at(c, 'pinggang').rb + at(c, 'lenganKanan').rb) / 3;
  assert.ok(Math.abs(at(c, 'pinggul').rb - mean) < 1e-9 && at(c, 'pinggul').est);
  assert.deepEqual(Object.keys(s), ['dada', 'pinggang', 'lenganKanan'], 'data klien tidak diubah');
});

test('tanpa tinggi memakai rata-rata ANSUR II; tanpa ukuran tidak ada angka', () => {
  assert.ok(Math.abs(at(calc({ dada: one(175.6 * .603) }, 'm', 0), 'dada').rb - 1) < 1e-9);
  assert.equal(calc({}, 'm', 170).real, 0);
});
