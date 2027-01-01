'use strict';
// Fase AT gelombang 6 bagian 2 (T-3885): jam dietisien, booking konsultasi, pindah, batal, selesai, pengingat.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');
const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const ok = (env, fn, args) => { const r = post(env, fn, args); assert.equal(r.ok, true, fn + ': ' + r.error); return r.data; };
const no = (env, fn, args, re) => { const r = post(env, fn, args); assert.equal(r.ok, false, fn + ' harus ditolak'); assert.match(r.error, re, fn); };
const LINK = 'https://meet.google.com/abc-defg-hij', HARI = [['09:00', '12:00'], ['13:00', '15:00']];
const ATUR = { jam: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(k => [k, HARI])), dur: 60, jeda: 0, cara: 'keduanya', link: LINK, tempat: 'Studio XNK, lantai 2' };

function setup(kons) {
  const env = seededEnv();
  // Sesi contoh mulai tepat 48 jam dari sekarang: antara jam 8 dan 10 pagi ia menutup jam 09:00 yang dibooking di sini.
  env.sheet('Schedules').rows.splice(1);
  env.props.DIETISIEN_ENABLED = 'true';
  env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'], ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', '', true]]);
  env.sheet('MemberData').rows.filter(r => /^PT-/.test(r[0])).forEach(r => { r[10] = 'C-1'; });
  env.sheet('Schedules').rows.splice(1);   // the sample sessions sit at now + N days: between 08 and 15 WIB they would close the hours tested here
  const owner = env.adminToken(), gid = ok(env, 'saveDietitian', [owner, { name: 'Sinta Ayu', title: 'S.Gz', phone: '081299990000' }]).id;
  ok(env, 'setCoachPin', [owner, gid, '555555']); ok(env, 'setCoachPin', [owner, 'C-1', '111111']); ok(env, 'setMemberDietitian', [owner, 'PT-A', gid]);
  const today = env.call('_todayWib_'), add = n => env.call('_addDaysIso_', today, n);
  if (kons) env.ss.seed('PaketGizi', [['ID', 'Member ID', 'Paket ID', 'Nama Paket', 'Dietisien ID', 'Mulai', 'Sampai', 'Konsultasi', 'Terpakai', 'Harga', 'Transaksi ID', 'Dibuat Pada', 'Dihapus'],
    ['PGZ-1', 'PT-A', 'PKG-G', 'Meal Plan', gid, today, add(20), kons, 0, 0, '', '', '']]);
  return { env, owner, gid, today, add, at: (n, t) => new Date(env.call('_tzAt_', add(n), t)).toISOString(),
    g: ok(env, 'adminLogin', ['555555']).token, c: ok(env, 'adminLogin', ['111111']).token, m: env.memberToken(KEY_A) };
}
const jam = (r, d) => r.hari.find(x => x.d === d).jam.filter(x => x.f).map(x => x.t);
const more = (env, m) => ok(env, 'getPortalMore', [m]);

test('jam kerja: hanya miliknya, isian diperiksa, jam kosong ikut lama dan jeda', () => {
  const { env, owner, gid, g, c, today } = setup(2);
  no(env, 'saveDietitianHours', [c, gid, ATUR], /./); no(env, 'saveDietitianHours', [g, 'GIZI-lain', ATUR], /./);
  no(env, 'saveDietitianHours', [g, gid, { ...ATUR, jam: { 1: [['12:00', '09:00']] } }], /Senin tidak valid/);
  no(env, 'saveDietitianHours', [g, gid, { ...ATUR, jam: { 1: [['09:00', '12:00'], ['11:00', '13:00']] } }], /tumpang tindih/);
  no(env, 'saveDietitianHours', [g, gid, { ...ATUR, dur: 50 }], /30, 45, 60/); no(env, 'saveDietitianHours', [g, gid, { ...ATUR, jeda: 7 }], /Jeda/);
  no(env, 'saveDietitianHours', [g, gid, { ...ATUR, link: 'http://x.id' }], /https/); no(env, 'saveDietitianHours', [g, gid, { ...ATUR, link: '' }], /Google Meet/); no(env, 'saveDietitianHours', [g, gid, { ...ATUR, tempat: '' }], /tempat/);
  assert.equal(ok(env, 'getAdminMore', [g]).gizi.konsul.siap, false);
  const r = ok(env, 'saveDietitianHours', [g, gid, ATUR]); assert.equal(r.siap, true); assert.equal(r.diluar, 0);
  ok(env, 'saveDietitianHours', [owner, gid, { ...ATUR, dur: 45, jeda: 15 }]);
  const a = env.call('_giziById_', gid).atur, one = { from: today, days: 1, now: 0, books: [], busy: [] };
  assert.deepEqual(j(env.call('_kgSlots_', { ...one, atur: a })[0].jam.map(x => x.t)), ['09:00', '10:00', '11:00', '13:00', '14:00']);
  assert.equal(env.call('_kgSlots_', { ...one, atur: { ...a, libur: [{ dari: today, sampai: today }] } })[0].off, true);
  const s = env.call('_tzAt_', today, '10:30');
  assert.deepEqual(j(env.call('_kgSlots_', { ...one, atur: a, books: [{ s, e: s + 45 * 6e4 }] })[0].jam.filter(x => x.f).map(x => x.t)), ['09:00', '13:00', '14:00'], 'jeda di kedua sisi');
  assert.equal(ok(env, 'saveDietitian', [owner, { id: gid, name: 'Sinta A' }]).id, gid);
  assert.equal(env.call('_giziById_', gid).atur.dur, 45, 'ubah nama tidak menghapus jam');
});

test('booking klien: hanya dengan sisa, jam terisi = bentrok, pindah, dua kali tekan = satu baris', () => {
  const { env, owner, gid, g, m, add, at } = setup(2);
  ok(env, 'saveDietitianHours', [g, gid, ATUR]);
  let s = ok(env, 'getMyConsultSlots', [m]);
  assert.equal(s.hari.length, 21, 'sampai akhir paket'); assert.deepEqual(jam(s, add(2)), ['09:00', '10:00', '11:00', '13:00', '14:00']);
  assert.ok(!JSON.stringify(s).includes('meet.google'), 'link tidak ikut jam kosong');
  no(env, 'bookMyConsult', [m, at(25, '09:00'), 'online'], /habis|berakhir/); no(env, 'bookMyConsult', [m, at(-1, '09:00'), 'online'], /lewat/); no(env, 'bookMyConsult', [m, '', 'online'], /Pilih/);
  let r = ok(env, 'bookMyConsult', [m, at(2, '09:00'), 'online']); const id = r.id;
  assert.equal(r.konsul.sisa, 1); assert.equal(r.konsul.list[0].link, LINK); assert.equal(r.konsul.list[0].gizi, 'Sinta Ayu');
  assert.equal(ok(env, 'bookMyConsult', [m, at(2, '09:00'), 'online']).id, id); assert.equal(env.sheet('KonsulGizi').rows.length, 2);
  assert.equal(ok(env, 'bookMyConsult', [m, at(2, '09:30'), 'online']).status, 'conflict', 'bukan jam mulai');
  r = ok(env, 'moveMyConsult', [m, id, at(3, '10:00'), 'tatap']); assert.equal(r.konsul.list[0].tempat, ATUR.tempat); assert.equal(r.konsul.list[0].link, undefined); assert.equal(r.konsul.sisa, 1);
  ok(env, 'bookMyConsult', [m, at(4, '09:00'), 'online']); no(env, 'bookMyConsult', [m, at(5, '09:00'), 'online'], /habis/);
  assert.equal(jam(ok(env, 'getMyConsultSlots', [m]), add(6)).length, 0, 'sisa habis: tidak ada jam kosong');
  assert.ok(jam(ok(env, 'getMyConsultSlots', [m, id]), add(3)).includes('10:00'), 'saat pindah, jam sendiri tetap kosong');
  ok(env, 'setMemberDietitian', [owner, 'PT-B', gid]);
  no(env, 'saveConsult', [owner, 'PT-B', { start: at(4, '09:00') }], /Sudah ada/); no(env, 'saveConsult', [owner, 'PT-B', { id, start: at(5, '09:00') }], /tidak ditemukan/);
  const b = ok(env, 'saveConsult', [g, 'PT-B', { start: at(4, '10:15'), cara: 'online' }]).konsul; assert.equal(b.list[0].hitung, false, 'tanpa paket: dicatat, tidak dihitung');
  assert.equal(ok(env, 'moveMyConsult', [m, id, at(4, '11:00'), 'online']).status, 'conflict');
});

test('tanpa paket klien tidak bisa booking; sesi latihan menutup jam; coach hanya melihat', () => {
  const { env, gid, g, c, m, add, at } = setup(0);
  ok(env, 'saveDietitianHours', [g, gid, ATUR]);
  no(env, 'bookMyConsult', [m, at(2, '09:00'), 'online'], /habis/); assert.equal(more(env, m).konsul.sisa, 0);
  env.call('addSchedule', env.adminToken(), { memberId: 'PT-A', title: 'A', phone: '', start: at(2, '09:30'), end: at(2, '10:30'), coachId: 'C-1' });
  assert.deepEqual(jam(ok(env, 'getConsultSlots', [g, 'PT-A']), add(2)), ['11:00', '13:00', '14:00']); no(env, 'saveConsult', [g, 'PT-A', { start: at(2, '10:00') }], /sesi latihan/);
  no(env, 'saveConsult', [c, 'PT-A', { start: at(2, '11:00') }], /./); no(env, 'getConsultSlots', [c, 'PT-A'], /./);
  assert.equal(ok(env, 'getClientBundle', [c, 'PT-A']).rencana.konsul.boleh, false);
  no(env, 'saveConsult', [g, 'PT-B', { start: at(2, '11:00') }], /./);
});

test('selesai menghitung sekali, bisa diurungkan, batal mengembalikan sisa', () => {
  const { env, gid, g, m, today, at } = setup(2), pakai = () => env.sheet('PaketGizi').rows[1][8];
  ok(env, 'saveDietitianHours', [g, gid, ATUR]);
  const id = ok(env, 'bookMyConsult', [m, at(2, '09:00'), 'online']).id;
  no(env, 'setConsultStatus', [g, 'PT-A', id, 'selesai'], /belum berlangsung/); no(env, 'setConsultStatus', [m, 'PT-A', id, 'batal'], /./);
  const row = env.sheet('KonsulGizi').rows[1]; row[3] = env.call('_tzAt_', today, '00:00'); row[3] = new Date(row[3]).toISOString(); row[4] = new Date(Date.parse(row[3]) + 36e5).toISOString();
  const r = ok(env, 'setConsultStatus', [g, 'PT-A', id, 'selesai']); assert.equal(pakai(), 1); assert.equal(r.gizi.terpakai, 1); assert.equal(r.konsul.sisa, 1); assert.equal(r.hub.list[0].status, 'selesai');
  ok(env, 'setConsultStatus', [g, 'PT-A', id, 'selesai']); assert.equal(pakai(), 1, 'dua kali = sekali');
  no(env, 'setConsultStatus', [g, 'PT-A', id, 'batal'], /sudah selesai/);
  ok(env, 'setConsultStatus', [g, 'PT-A', id, 'booking']); assert.equal(pakai(), 0);
  assert.equal(ok(env, 'setConsultStatus', [g, 'PT-A', id, 'batal']).konsul.sisa, 2); assert.equal(more(env, m).konsul.list.length, 0);
});

test('push: dietisien punya perangkat sendiri; sehari sebelum dan 1 jam sebelum; pindah jam diingatkan lagi', () => {
  const { env, owner, gid, g, m, today, add, at } = setup(3);
  Object.assign(env.props, { PUSH_VAPID_PUBLIC: 'B' + 'A'.repeat(86), PUSH_VAPID_PRIVATE: 'p'.repeat(43), PUSH_RELAY_SECRET: 's'.repeat(40), PUSH_ENABLED: 'true' });
  const sub = n => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: 'B' + 'p'.repeat(86), auth: 'a'.repeat(22) } });
  ok(env, 'saveAdminPush', [owner, sub('o'), 'HP']); const st = ok(env, 'saveAdminPush', [g, sub('g'), 'HP']); ok(env, 'saveMyPush', [m, sub('m'), 'HP']);
  assert.deepEqual(st.kinds, ['sesi']); assert.equal(st.devices.length, 1); assert.equal(ok(env, 'getAdminPushStatus', [owner, sub('o').endpoint]).devices.length, 1);
  ok(env, 'saveDietitianHours', [g, gid, ATUR]);
  const id = ok(env, 'bookMyConsult', [m, at(2, '09:00'), 'online']).id, out = () => env.sheet('PushOutbox').rows.slice(1), role = r => env.sheet('PushSubs').rows.find(x => x[0] === r[3])[1];
  assert.deepEqual(out().map(role), ['gizi'], 'booking klien: hanya dietisien'); assert.ok(!JSON.stringify(out()).includes('meet.google'));
  const plan = (n, t) => { const now = new Date(Date.parse(at(n, t))); return j(env.call('_kgPushPlan_', now, env.call('_wibParts_', now))).map(x => [x.target.slice(0, 2), x.kind]); };
  assert.deepEqual(plan(1, '19:05'), [['m:', 'konsul-besok'], ['g:', 'konsul-besok']]); assert.deepEqual(plan(1, '12:00'), []);
  assert.deepEqual(plan(2, '08:05'), [['m:', 'konsul-jam'], ['g:', 'konsul-jam']]); assert.deepEqual(plan(2, '07:30'), []); assert.deepEqual(plan(2, '08:55'), []);
  const slot = () => { const now = new Date(Date.parse(at(2, '08:05'))); return env.call('_kgPushPlan_', now, env.call('_wibParts_', now)).map(x => x.slot)[0]; }, a = slot();
  ok(env, 'moveMyConsult', [m, id, at(3, '09:00'), 'online']); assert.equal(slot(), undefined); assert.ok(a.startsWith(id));
  const n = out().length; ok(env, 'setConsultStatus', [g, 'PT-A', id, 'batal']); assert.equal(role(out()[n]), 'member'); assert.match(out()[n][5], /dibatalkan/);
});

test('fitur mati: tidak ada bagian, tidak ada panggilan', () => {
  const env = seededEnv(), m = env.memberToken(KEY_A);
  assert.equal(more(env, m).konsul, null); no(env, 'getMyConsultSlots', [m], /belum menyala/);
  assert.deepEqual(j(env.call('_kgPushPlan_', new Date(), env.call('_wibParts_', new Date()))), []);
});
