'use strict';
// Fase AT gelombang 3 (T-3846…): rencana makan tertulis, draf dari aplikasi, template, data serat / natrium / gula.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { seededEnv, KEY_A } = require('./fixtures');
const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const ok = (env, fn, args) => { const r = post(env, fn, args); assert.equal(r.ok, true, fn + ': ' + r.error); return r.data; };
const no = (env, fn, args, re) => { const r = post(env, fn, args); assert.equal(r.ok, false, fn + ' harus ditolak'); assert.match(r.error, re, fn); };
const W = [{ k: 'w1', n: 'Sarapan', j: '07:00', kal: 400 }, { k: 'w2', n: 'Makan siang', j: '12:30', kal: 550 }, { k: 'w3', n: 'Snack sore', j: '16:00', kal: 150 }, { k: 'w4', n: 'Makan malam', j: '19:00', kal: 400 }];
const day = (id, g) => ({ w1: { it: [[id || 'AP001', g == null ? 150 : g], ['FP029', 80]], alt: [[['AP002', 200]]], cat: 'Boleh ditambah lalap' }, w3: { it: [['ER097', 100]], alt: [], cat: '' } });
const plan = (n, d) => ({ waktu: W, hari: Array.from({ length: n || 1 }, () => d || day()), cat: 'Minum 8 gelas' });

function setup() {
  const env = seededEnv();
  env.props.DIETISIEN_ENABLED = 'true';
  env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'], ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', '', true]]);
  env.sheet('MemberData').rows.filter(r => /^PT-/.test(r[0])).forEach(r => { r[10] = 'C-1'; });
  const owner = env.adminToken(), gid = ok(env, 'saveDietitian', [owner, { name: 'Sinta Ayu', title: 'S.Gz' }]).id;
  ok(env, 'setCoachPin', [owner, gid, '555555']); ok(env, 'setCoachPin', [owner, 'C-1', '111111']); ok(env, 'setMemberDietitian', [owner, 'PT-A', gid]);
  for (const id of ['PT-A', 'PT-B']) {
    ok(env, 'saveNutAssessment', [owner, id, { consent: 'lisan', done: true, data: { lahir: '1991-04-02', jk: 'P', tinggi: 160, berat: 70, alergi: id === 'PT-A' ? ['telur'] : [], hindari: 'Jeroan' } }]);
    ok(env, 'saveClientNutrition', [owner, id, Object.assign({ goal: 'turun', jk: 'P', tinggi: 160 }, id === 'PT-A' ? { pantangan: ['telur'] } : {})]);
  }
  return { env, owner, g: ok(env, 'adminLogin', ['555555']).token, c: ok(env, 'adminLogin', ['111111']).token, m: env.memberToken(KEY_A) };
}

test('klien melihat rencana hanya setelah dikirim, dan menu otomatis kembali saat ditarik', () => {
  const { env, g, m } = setup();
  const auto = ok(env, 'getMyNutrition', [m]);
  assert.equal(auto.rencana, undefined); assert.ok(auto.menu.meals.length >= 3);
  let r = ok(env, 'saveNutPlan', [g, 'PT-A', 'menu', plan(2)]).rencana.menu;
  assert.equal(r.kirim, null); assert.equal(r.draf.hari.length, 2); assert.equal(r.hindari, 'Jeroan'); assert.deepEqual(r.pantangan, ['telur']);
  assert.equal(ok(env, 'getMyNutrition', [m]).rencana, undefined, 'draf tidak terlihat klien');
  r = ok(env, 'saveNutPlan', [g, 'PT-A', 'menu-kirim', { isi: plan(2) }]).rencana.menu;
  assert.equal(r.kirim.sama, true); assert.match(r.kirim.name, /Sinta/);
  const n = ok(env, 'getMyNutrition', [m]);
  assert.match(n.rencana.oleh, /Sinta/); assert.equal(n.rencana.hariIni, 0); assert.equal(n.menu.rencana, true);
  assert.deepEqual(n.menu.meals.map(x => [x.key, x.label, x.jam]), [['sarapan', 'Sarapan', '07:00'], ['camilan', 'Snack sore', '16:00']]);
  assert.equal(n.menu.meals[0].cat, 'Boleh ditambah lalap'); assert.equal(n.menu.meals[0].alt[0].items[0].id, 'AP002');
  assert.equal(n.menu.totals.kal, n.menu.meals.reduce((s, x) => s + x.totals.kal, 0));
  assert.ok(ok(env, 'getMyShopping', [m]).groups.length);
  r = ok(env, 'saveNutPlan', [g, 'PT-A', 'menu', plan(1)]).rencana.menu;
  assert.equal(r.kirim.sama, false, 'draf berubah, klien masih memakai yang lama');
  assert.equal(ok(env, 'getMyNutrition', [m]).rencana.hari.length, 2);
  ok(env, 'saveNutPlan', [g, 'PT-A', 'menu-kirim', null]);
  assert.equal(ok(env, 'getMyNutrition', [m]).rencana, undefined);
  delete env.props.DIETISIEN_ENABLED; env.call('_bumpMember_', '*');
  assert.deepEqual(ok(env, 'getMyNutrition', [m]).menu.meals.map(x => x.key), auto.menu.meals.map(x => x.key));
});

test('mati: rencana yang sudah dikirim tidak lagi menggantikan menu otomatis', () => {
  const { env, g, m } = setup();
  ok(env, 'saveNutPlan', [g, 'PT-A', 'menu-kirim', { isi: plan(1) }]);
  delete env.props.DIETISIEN_ENABLED; env.call('_bumpMember_', '*');
  const n = ok(env, 'getMyNutrition', [m]);
  assert.equal(n.rencana, undefined); assert.equal(n.menu.rencana, undefined);
});

test('hak menulis: coach hanya untuk klien yang punya dietisien, dietisien hanya kliennya, pemilik semua', () => {
  const { env, owner, g, c } = setup();
  ok(env, 'saveNutPlan', [c, 'PT-A', 'menu', plan()]);
  no(env, 'saveNutPlan', [c, 'PT-B', 'menu', plan()], /punya dietisien/);
  no(env, 'previewNutMenu', [c, 'PT-B', { waktu: W, n: 1 }], /punya dietisien/);
  assert.equal(post(env, 'saveNutPlan', [g, 'PT-B', 'menu', plan()]).ok, false);
  assert.equal(post(env, 'previewNutMenu', [g, 'PT-B', { waktu: W, n: 1 }]).ok, false);
  ok(env, 'saveNutPlan', [owner, 'PT-B', 'menu', plan()]);
});

test('pantangan harus disadari, isi yang salah ditolak', () => {
  const { env, g } = setup();
  no(env, 'saveNutPlan', [g, 'PT-A', 'menu-kirim', { isi: plan(1, day('HP001', 55)) }], /pantangan klien/);
  ok(env, 'saveNutPlan', [g, 'PT-A', 'menu-kirim', { isi: plan(1, day('HP001', 55)), sadar: true }]);
  const bad = (f, re) => { const p = plan(1); f(p); no(env, 'saveNutPlan', [g, 'PT-A', 'menu', j(p)], re); };
  bad(p => { p.hari = []; }, /1 sampai 7 hari/);
  bad(p => { p.hari = Array(8).fill({}); }, /1 sampai 7 hari/);
  bad(p => { p.hari = [day('toString', 10)]; }, /tidak dikenal/);
  bad(p => { p.hari = [day('AP001', 0)]; }, /Porsi/);
  bad(p => { p.waktu = [Object.assign({}, W[0], { j: '25:00' })]; }, /Isi jam/);
  bad(p => { p.waktu = [W[0], W[0]]; }, /tidak valid/);
  no(env, 'saveNutPlan', [g, 'PT-A', 'menu-kirim', { isi: plan(2, {}) }], /Hari 1 masih kosong/);
});

test('hari berputar: 7 hari ikut Senin–Minggu, kurang dari 7 mulai dari tanggal kirim', () => {
  const env = seededEnv(), ix = (n, mulai, iso) => env.call('_mgIndex_', { hari: Array(n).fill({}), mulai }, iso);
  assert.equal(ix(7, '2026-12-30', '2026-12-28'), 0); assert.equal(ix(7, '2026-12-30', '2027-01-03'), 6);
  assert.equal(ix(3, '2026-12-30', '2026-12-30'), 0); assert.equal(ix(3, '2026-12-30', '2027-01-03'), 1); assert.equal(ix(3, '2026-12-30', '2026-12-29'), 2);
});

test('draf dari aplikasi: kalori tiap waktu dekat, pantangan dihindari, tidak menyimpan', () => {
  const { env, g } = setup();
  const r = ok(env, 'previewNutMenu', [g, 'PT-A', { waktu: W, n: 7 }]);
  assert.equal(r.hari.length, 7);
  const p = { waktu: W, hari: r.hari, mulai: '2026-01-05' };
  assert.equal(env.call('_mgRisk_', p, ['telur']).length, 0);
  for (let i = 0; i < 7; i++) {
    const d = j(env.call('_mgDay_', p, env.call('_addDaysIso_', '2026-01-05', i)));
    assert.equal(d.meals.length, 4, 'hari ' + i);
    assert.ok(Math.abs(d.totals.kal - 1500) <= 1500 * 0.15, 'hari ' + i + ': ' + d.totals.kal);
  }
  assert.ok(new Set(r.hari.map(d => JSON.stringify(d.w2.it))).size >= 4, 'makan siang bervariasi');
  assert.equal((env.sheet('RencanaGizi') || { rows: [] }).rows.length, 0);
});

test('template: simpan, pakai bersama, hanya pembuat atau pemilik yang menghapus', () => {
  const { env, owner, g, c } = setup();
  const t = ok(env, 'saveNutMenuTemplate', [g, '', '1.500 kkal, 3 hari', plan(3)]);
  assert.equal(t.length, 1); assert.equal(t[0].isi.hari.length, 3);
  assert.equal(ok(env, 'getNutMenuTemplates', [c])[0].milik, false);
  no(env, 'saveNutMenuTemplate', [c, t[0].id, '', null], /orang lain/);
  no(env, 'saveNutMenuTemplate', [g, '', '', plan(1)], /nama template/);
  assert.equal(ok(env, 'saveNutMenuTemplate', [owner, t[0].id, '', null]).length, 0);
});

test('slide rencana diet memuat contoh menu hari pertama', () => {
  const { env, g } = setup();
  assert.equal(ok(env, 'getClientBundle', [g, 'PT-A']).rencana.slides.rencana.menu, null);
  const s = ok(env, 'saveNutPlan', [g, 'PT-A', 'menu', plan(1)]).rencana.slides.rencana.menu;
  assert.equal(s.meals.length, 2); assert.equal(s.meals[0].n, 'Sarapan');
});

test('data serat, natrium, gula: tidak pernah nol palsu, hasil build tetap sama', () => {
  const root = path.join(__dirname, '..'), { micro } = require('../tools/build-mikro.js');
  const lib = JSON.parse(fs.readFileSync(path.join(root, '../../foods/foods.min.json'), 'utf8')), map = require('../tools/foods-gizi.json'), cur = require('../tools/foods-curated.json');
  assert.equal(lib.v, 4);
  for (const f of lib.foods || lib.items) {
    if (f.gt != null && f.gu != null) assert.ok(f.gt <= f.gu + 0.11, f.n);
    if (f.gu != null) assert.ok(f.gu <= f.k + 1.5, f.n + ' ' + f.gu + ' > ' + f.k);
  }
  assert.deepEqual(micro(j(lib), map, cur), lib);
  const bad = j(map); bad.peta.ZZ999 = Object.values(map.peta)[0];
  assert.throws(() => micro(j(lib), bad, cur), /unknown food/);
});
