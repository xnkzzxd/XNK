'use strict';
// Fase AT gelombang 5 (T-3870…): tujuan harian, cek rutin, tanggapan, jarak ke sasaran.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');
const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const ok = (env, fn, args) => { const r = post(env, fn, args); assert.equal(r.ok, true, fn + ': ' + r.error); return r.data; };
const no = (env, fn, args, re) => { const r = post(env, fn, args); assert.equal(r.ok, false, fn + ' harus ditolak'); assert.match(r.error, re, fn); };
const CEK = { berat: '69,2', pinggang: 80, patuh: 4, kendala: ['lapar', 'luar', 'ngawur', 'lapar'], catatan: 'Rahasia lapar malam' };

function setup() {
  const env = seededEnv();
  env.props.DIETISIEN_ENABLED = 'true';
  env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'], ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', '', true]]);
  env.sheet('MemberData').rows.filter(r => /^PT-/.test(r[0])).forEach(r => { r[10] = 'C-1'; });
  const owner = env.adminToken(), gid = ok(env, 'saveDietitian', [owner, { name: 'Sinta Ayu', title: 'S.Gz', phone: '081299990000' }]).id;
  ok(env, 'setCoachPin', [owner, gid, '555555']); ok(env, 'setCoachPin', [owner, 'C-1', '111111']); ok(env, 'setMemberDietitian', [owner, 'PT-A', gid]);
  ok(env, 'saveNutAssessment', [owner, 'PT-A', { consent: 'lisan', done: true, data: { lahir: '1991-04-02', jk: 'P', tinggi: 160, berat: 70 } }]);
  return { env, owner, gid, today: env.call('_todayWib_'), g: ok(env, 'adminLogin', ['555555']).token, c: ok(env, 'adminLogin', ['111111']).token, m: env.memberToken(KEY_A) };
}
const add = (env, d, n) => env.call('_addDaysIso_', d, n);
const more = (env, m) => ok(env, 'getPortalMore', [m]);
const save = (env, t, part, d, id) => ok(env, 'saveNutPlan', [t, id || 'PT-A', part, d]).rencana.pantau;

test('tujuan: paling banyak tiga, angka dibatasi, ID bertahan, klien mencentang miliknya sendiri', () => {
  const { env, g, c, m, today } = setup();
  assert.equal(more(env, m).pantau, null);
  let p = save(env, g, 'tujuan', [{ j: 'air', v: 8 }, { j: 'goreng', v: 0 }, { teks: '  Sarapan   sebelum jam 9 ' }]);
  assert.deepEqual(p.tujuan.map(x => x.t), ['Minum air 8 gelas', 'Tanpa gorengan', 'Sarapan sebelum jam 9']);
  const [a, b] = p.tujuan;
  p = save(env, c, 'tujuan', [{ id: a.id, j: 'air', v: 10 }, { id: b.id, j: 'sayur', v: 3 }]);
  assert.equal(p.tujuan[0].id, a.id, 'angka berubah, tujuan sama'); assert.notEqual(p.tujuan[1].id, b.id, 'jenis lain = tujuan baru');
  no(env, 'saveNutPlan', [g, 'PT-A', 'tujuan', [{ j: 'air', v: 99 }]], /antara 1 dan 20/);
  no(env, 'saveNutPlan', [g, 'PT-A', 'tujuan', [{ teks: ' ' }]], /Tulis/);
  no(env, 'saveNutPlan', [g, 'PT-A', 'tujuan', [{ j: 'air', v: 2 }, { j: 'air', v: 3 }]], /sudah ada/);
  no(env, 'saveNutPlan', [g, 'PT-A', 'tujuan', ['air', 'sayur', 'buah', 'tidur'].map(k => ({ j: k, v: 5 }))], /paling banyak 3/);
  no(env, 'saveNutPlan', [g, 'PT-B', 'tujuan', [{ j: 'air', v: 8 }]], /./);
  no(env, 'saveNutPlan', [c, 'PT-B', 'tujuan', [{ j: 'air', v: 8 }]], /punya dietisien/);
  ok(env, 'tickMyNutGoal', [m, a.id, today, true]); ok(env, 'tickMyNutGoal', [m, a.id, today, true]); ok(env, 'tickMyNutGoal', [m, a.id, add(env, today, -1), true]);
  assert.equal(env.sheet('TujuanHarian').rows.length, 3, 'satu baris per hari dan tujuan');
  assert.deepEqual(j(more(env, m).pantau.tik), { [today]: { [a.id]: true }, [add(env, today, -1)]: { [a.id]: true } });
  ok(env, 'tickMyNutGoal', [m, a.id, today, false]);
  assert.deepEqual(j(more(env, m).pantau.tik[today]), {});
  no(env, 'tickMyNutGoal', [m, 'T-lain', today, true], /diganti/);
  no(env, 'tickMyNutGoal', [m, a.id, add(env, today, 1), true], /Tanggal/); no(env, 'tickMyNutGoal', [m, a.id, add(env, today, -7), true], /Tanggal/);
  assert.deepEqual(save(env, g, 'tujuan', []).tujuan, []);
});

test('cek rutin: mati sampai dinyalakan, jatuh tempo, satu kali kirim, tanggapan sampai ke klien', () => {
  const { env, owner, g, c, m, today } = setup(), todo = () => more(env, m).todo.filter(x => x.kind === 'cekgizi').length;
  no(env, 'submitMyNutCheckin', [m, CEK], /Belum waktunya/); assert.equal(todo(), 0);
  no(env, 'saveNutPlan', [g, 'PT-A', 'cek', { tiap: 3, mulai: today }], /1, 2 atau 4/); no(env, 'saveNutPlan', [g, 'PT-A', 'cek', { tiap: 2, mulai: add(env, today, -1) }], /tanggal/);
  const a = save(env, g, 'tujuan', [{ j: 'air', v: 8 }]).tujuan[0];
  let p = save(env, g, 'cek', { tiap: 2, mulai: add(env, today, 3) });
  assert.deepEqual([p.jatuh, p.next], ['', add(env, today, 3)]); assert.equal(todo(), 0);
  p = save(env, g, 'cek', { tiap: 2, mulai: today }); assert.equal(p.jatuh, today); assert.equal(todo(), 1);
  ok(env, 'tickMyNutGoal', [m, a.id, today, true]);
  no(env, 'submitMyNutCheckin', [m, { patuh: 3 }], /berat atau/); no(env, 'submitMyNutCheckin', [m, { berat: 69 }], /seberapa sering/);
  const r = ok(env, 'submitMyNutCheckin', [m, CEK]); assert.equal(r.pantau.jatuh, ''); assert.equal(r.pantau.next, add(env, today, 14)); assert.equal(todo(), 0);
  assert.equal(ok(env, 'submitMyNutCheckin', [m, CEK]).already, true); assert.equal(env.sheet('CekGizi').rows.length, 2);
  assert.equal(ok(env, 'getClientBundle', [g, 'PT-A']).progress.entries.slice(-1)[0].berat, 69.2, 'ukuran masuk Progres');
  assert.ok(!JSON.stringify(env.fetches).includes('Rahasia'), 'isinya tidak keluar');
  const hub = ok(env, 'getAdminMore', [g]).gizi; assert.ok(hub.todo.some(x => x.t === 'cek' && x.id === 'PT-A')); assert.ok(!JSON.stringify(hub).includes('Rahasia'));
  const x = ok(env, 'getClientBundle', [g, 'PT-A']).rencana.pantau.list[0];
  assert.deepEqual([x.berat, x.pinggang, x.patuh, x.kendala, x.jawab], [69.2, 80, 4, ['lapar', 'luar'], '']); assert.deepEqual(j(x.tujuan), [{ j: 'air', t: 'Minum air 8 gelas', n: 1, d: 1 }]);
  no(env, 'replyNutCheckin', [g, 'PT-A', x.id, {}], /Tulis/); no(env, 'replyNutCheckin', [g, 'PT-A', 'CG-x', { ok: true }], /tidak ditemukan/); no(env, 'replyNutCheckin', [g, 'PT-B', x.id, { ok: true }], /./);
  ok(env, 'replyNutCheckin', [g, 'PT-A', x.id, { pesan: 'Bagus, tambah protein saat sarapan.' }]);
  assert.deepEqual(j(more(env, m).pantau.balas), { tgl: today, jawab: 'pesan', pesan: 'Bagus, tambah protein saat sarapan.', name: 'Sinta Ayu' });
  assert.ok(!ok(env, 'getAdminMore', [g]).gizi.todo.some(y => y.t === 'cek'));
  no(env, 'saveNutCheckin', [owner, 'PT-A', CEK], /sudah ada/); no(env, 'saveNutCheckin', [c, 'PT-B', CEK], /./);
  assert.equal(ok(env, 'saveNutCheckin', [owner, 'PT-B', CEK]).rencana.pantau.list[0].jawab, 'ok', 'pemilik bisa untuk klien mana pun');
  assert.equal(save(env, g, 'cek', null).cek, null);
});

test('hitungan murni: jatuh tempo dan jarak ke sasaran', () => {
  const { env } = setup(), due = (c, l, t) => j(env.call('_ptgDue_', c, l, t)), c = { tiap: 1, mulai: '2027-01-04' };
  assert.deepEqual(due(c, '', '2027-01-03'), { jatuh: '', lewat: 0, next: '2027-01-04' });
  assert.deepEqual(due(c, '', '2027-01-06'), { jatuh: '2027-01-04', lewat: 2, next: '2027-01-04' });
  assert.deepEqual(due(c, '2027-01-06', '2027-01-10'), { jatuh: '', lewat: 0, next: '2027-01-11' });
  assert.deepEqual(due(c, '2027-01-06', '2027-01-11'), { jatuh: '2027-01-11', lewat: 0, next: '2027-01-11' });
  assert.equal(due(c, '2027-01-09', '2027-01-11').jatuh, '', 'cek dua hari lebih awal dihitung');
  const w = (pts, target, today) => j(env.call('_ptgWay_', pts, target, '2027-01-01', '2027-04-11', today || '2027-02-20'));
  let r = w([['2026-12-28', 80], ['2027-02-18', 77]], 74); assert.deepEqual([r.awal, r.kini, r.pct, r.ideal, r.jalur, r.sisa], [80, 77, 50, 50, 'pas', -3]);
  assert.equal(w([['2027-01-01', 80], ['2027-02-18', 79.5]], 74).jalur, 'pelan'); assert.equal(w([['2027-01-01', 80], ['2027-02-18', 81]], 74).pct, 0);
  assert.equal(w([['2027-01-01', 60], ['2027-02-18', 65]], 64).jalur, 'sampai', 'naik berat juga'); assert.equal(w([['2027-01-01', 80]], 74).jalur, ''); assert.equal(w([], 74), null);
});

test('push: satu kali di hari jatuh tempo, tanpa isi; klien ditahan, dikunci atau fitur mati = diam', () => {
  const { env, g, owner, today } = setup(), at = h => ({ date: today, hour: h }), plan = h => j(env.call('_ptgPushPlan_', at(h)));
  save(env, g, 'cek', { tiap: 1, mulai: today });
  assert.equal(plan(8).length, 0); assert.equal(plan(12).length, 0);
  const p = plan(9); assert.equal(p.length, 1); assert.deepEqual([p[0].target, p[0].kind, p[0].slot, p[0].url], ['m:PT-A', 'makan-cek-rutin', today, '/?buka=cekgizi']);
  assert.equal(env.call('_pushGroupOf_', p[0].kind), 'makan');
  ok(env, 'setClientHold', [owner, 'PT-A', { jenis: 'cuti', mulai: today, sampai: add(env, today, 5) }]); assert.equal(plan(9).length, 0);
  delete env.props.DIETISIEN_ENABLED; assert.equal(plan(9).length, 0);
});

test('mati dan terkunci: pintunya tertutup, part kosong', () => {
  const { env, g, m, today } = setup(), a = save(env, g, 'tujuan', [{ j: 'air', v: 8 }]).tujuan[0];
  assert.equal(env.call('_lockPartOff_', 'pantau', ['makan']), true);
  delete env.props.DIETISIEN_ENABLED;
  assert.equal(more(env, m).pantau, null);
  no(env, 'tickMyNutGoal', [m, a.id, today, true], /./); no(env, 'submitMyNutCheckin', [m, CEK], /./);
});
