'use strict';
// Fase AN (T-3502): layar "Susun program" (parts/app/43-susun-program.part). Bagian tanpa DOM dijalankan apa adanya di vm,
// lalu hasilnya disimpan lewat server yang sebenarnya: program yang tidak diubah harus kembali persis sama.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { seededEnv } = require('./fixtures');

const PART = fs.readFileSync(path.join(__dirname, '..', 'parts', 'app', '43-susun-program.part'), 'utf8');
const cut = (from, to) => { const a = PART.indexOf(from), b = PART.indexOf(to, a); assert.ok(a >= 0 && b > a, 'blok tidak ditemukan: ' + from); return PART.slice(a, b); };
const CODE = cut('  const PF_KINDS', '  // ── Draf di perangkat');
const j = x => JSON.parse(JSON.stringify(x));

function editor(unit) {
  const num = v => (v === '' || v == null ? '' : Number(String(v).replace(',', '.')));
  const LB = 0.45359237;
  const ctx = {
    window: { members: [] }, wU: () => unit || 'kg',
    wOut: v => (v == null || v === '' ? '' : (unit === 'lb' ? Math.round(num(v) / LB * 10) / 10 : num(v))),
    wIn: v => (v === '' ? '' : (unit === 'lb' ? Math.round(num(v) * LB * 100) / 100 : num(v))),
    exNm: o => o.gerakan, exItem: id => ({ '0043': { p: 'squat' }, '0025': { p: 'h-press' } }[id] || null),
    wkKeyOf: o => (o.exId ? 'ex:' + o.exId : 'nm:' + String(o.gerakan).toLowerCase()),
    wkInfo: () => null, wlKindGuess: () => 'beban', wlLastOf: (it, data) => data.last[it.gerakan] || null,
    progAdmin: {}, progMember: 'PT-A', wkAdmin: {}, pgAdminGen: {}, pfSync() {}, pfRender() {}, Map,
  };
  vm.createContext(ctx);
  vm.runInContext(CODE + '\nthis.t = { pf, pfFrom, pfOut, pfStart, pbNoLoad, pbAvoidText, PB_JOINT };', ctx);
  return ctx;
}
// Baris ProgramItems tanpa ID (kolom 1) dan waktu simpan (kolom 11).
const rowsOf = env => j(env.sheet('ProgramItems').rows.slice(1).filter(r => r[1] === 'PT-A').map(r => r.filter((x, k) => k !== 0 && k !== 10)));

const FULL = [
  { hari: 'Hari A', items: [
    { gerakan: 'Bench Press (Barbell)', exId: '0025', set: 4, jenis: 'beban', repMin: 8, repMax: 12, kg: 60, rest: 90, ss: 'B', catatan: 'Turun pelan', video: 'https://youtu.be/abc' },
    { gerakan: 'Row', exId: '0292', set: 4, jenis: 'beban', repMin: 10, repMax: '', kg: 42.5, rest: '', ss: 'B' },
    { gerakan: 'Plank', exId: '0463', set: 3, jenis: 'waktu', repMin: 45, repMax: '', kg: '', rest: 30 } ] },
  { hari: 'Hari B', items: [
    { gerakan: 'Squat', exId: '0043', set: 3, jenis: 'beban', rest: 120, skema: [{ rep: 10, kg: 40, w: 1 }, { rep: 5, kg: 80, w: 0 }, { rep: 5, kg: 82.5, w: 0 }] },
    { gerakan: 'Push Up', exId: '0662', set: 3, jenis: 'badan', repMin: 8, repMax: 15, kg: '', rest: 60, ss: 'C' },
    { gerakan: 'Kursi dinding coach', set: 1, jenis: 'jarak', repMin: 1000, repMax: '', kg: '', rest: '', ss: 'C' } ] } ];

for (const unit of ['kg', 'lb']) {
  test('program yang tidak diubah tersimpan persis sama (' + unit + ')', () => {
    const env = seededEnv(), t = env.adminToken();
    env.call('saveMemberProgram', t, 'PT-A', FULL);
    const before = rowsOf(env), e = editor(unit);
    assert.equal(before.length, 6);
    e.t.pf.days = e.t.pfFrom(j(env.call('getMemberProgram', t, 'PT-A').days));
    env.call('saveMemberProgram', t, 'PT-A', j(e.t.pfOut(e.t.pf.days)));
    assert.deepEqual(rowsOf(env), before);
  });
}

test('program dari teks lama (tanpa target) tetap sama setelah disimpan dua kali', () => {
  const env = seededEnv(), t = env.adminToken(), e = editor();
  env.call('saveMemberProgram', t, 'PT-A', '# Hari A\nBench press | 3x10 | pelan\nPlank | 3x30 dtk');
  const save = () => env.call('saveMemberProgram', t, 'PT-A', j(e.t.pfOut(e.t.pfFrom(j(env.call('getMemberProgram', t, 'PT-A').days)))));
  const seen = () => j(env.call('getMemberProgram', t, 'PT-A').days);
  const first = seen(); save();
  assert.deepEqual(seen(), first, 'klien melihat program yang sama');
  const rows = rowsOf(env); save();
  assert.deepEqual(rowsOf(env), rows);
});

test('superset baru mendapat huruf yang belum dipakai', () => {
  const e = editor(), days = e.t.pfFrom(j(FULL));
  days[0].items[2].join = false;
  days[1].items[1].join = true;   // Squat + Push Up + Lari
  assert.deepEqual(j(e.t.pfOut(days)).map(d => d.items.map(x => x.ss)), [['B', 'B', ''], ['A', 'A', 'A']]);
});

test('salin ke klien lain: gerakan, set, rep, istirahat dan catatan ikut; beban tidak', () => {
  const e = editor(), out = j(e.t.pfOut(e.t.pbNoLoad(e.t.pfFrom(j(FULL)))));
  const all = out[0].items.concat(out[1].items);
  assert.ok(all.every(x => x.kg === '' && x.skema.every(s => s.kg === '')));
  assert.deepEqual([all[0].gerakan, all[0].exId, all[0].set, all[0].repMin, all[0].repMax, all[0].rest, all[0].catatan], ['Bench Press (Barbell)', '0025', 4, 8, 12, 90, 'Turun pelan']);
  assert.deepEqual(all[3].skema.map(s => [s.rep, s.w]), [[10, 1], [5, 0], [5, 0]]);
  const env = seededEnv(), t = env.adminToken();
  assert.doesNotThrow(() => env.call('saveMemberProgram', t, 'PT-B', out));
});

test('nilai awal: program klien ini, lalu catatan latihan, lalu 3 × 8–12 istirahat 90', () => {
  const e = editor();
  const v = it => [it.set, it.repMin, it.repMax, it.rest, it.kg];
  e.progAdmin['PT-A'] = { days: j(FULL) };
  e.wkAdmin['PT-A'] = { last: { Deadlift: { sets: [{ rep: 10, jenis: 'w' }, { rep: 6 }, { rep: 5 }, { rep: 6 }, { rep: 6 }] } } };
  assert.deepEqual(v(e.t.pfStart('Bench Press (Barbell)', '0025', '')), [4, 8, 12, 90, '']);
  assert.deepEqual(v(e.t.pfStart('Deadlift', '', '')), [4, 5, 6, 90, ''], 'set pemanasan tidak dihitung');
  assert.deepEqual(v(e.t.pfStart('Curl', '', '')), [3, 8, 12, 90, '']);
});

test('pantangan penerima: daftar sendi sama dengan server, dan gerakannya disebut', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'GerakanTukar.gs'), 'utf8');
  const server = vm.runInNewContext('(' + /const TUKAR_JOINT = (\{[\s\S]*?\n\});/.exec(src)[1] + ')');
  const e = editor();
  assert.deepEqual(j(e.t.PB_JOINT), j(server));
  const days = e.t.pfFrom(j(FULL));
  assert.equal(e.t.pbAvoidText(days, ['lutut'], []), 'Pantangan lutut: Squat.');
  assert.equal(e.t.pbAvoidText(days, ['punggung-bawah'], []), '');
  assert.match(e.t.pbAvoidText(days, [], ['hamil']), /hamil/);
});
