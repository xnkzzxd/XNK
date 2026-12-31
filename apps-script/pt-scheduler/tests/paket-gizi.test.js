'use strict';
// Fase AT gelombang 6 (T-3880…): paket gizi di samping paket latihan, klien memilih dietisien.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, KEY_B } = require('./fixtures');
const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const ok = (env, fn, args) => { const r = post(env, fn, args); assert.equal(r.ok, true, fn + ': ' + r.error); return r.data; };
const no = (env, fn, args, re) => { const r = post(env, fn, args); assert.equal(r.ok, false, fn + ' harus ditolak'); assert.match(r.error, re, fn); };
const GZ = { namaPaket: 'Meal Plan', kategori: 'premium', harga: 400000, jumlahSesi: 4, durasi: '1 Bulan', deskripsi: '', benefit: ['Rencana makan'], jenis: 'gizi', aktif: true };

function setup(two) {
  const env = seededEnv();
  env.props.DIETISIEN_ENABLED = 'true';
  const owner = env.adminToken();
  const gid = ok(env, 'saveDietitian', [owner, { name: 'Sinta Ayu', title: 'S.Gz', phone: '081299990000', photo: 'https://x.test/s.jpg', photoId: 'F1', bio: 'Diabetes dan berat badan' }]).id;
  const gid2 = two ? ok(env, 'saveDietitian', [owner, { name: 'Bagas', title: 'RD' }]).id : '';
  const pkg = ok(env, 'savePackage', [owner, GZ]).id;
  return { env, owner, gid, gid2, pkg, today: env.call('_todayWib_'), m: env.memberToken(KEY_A) };
}
const add = (env, d, n) => env.call('_addDaysIso_', d, n);
const rowOf = (env, id) => env.sheet('MemberData').rows.find(r => r[0] === id);
const end = (env, id, d) => { env.sheet('PaketGizi').rows.filter(r => r[1] === id).forEach(r => { r[5] = add(env, d, -30); r[6] = d; }); };

test('masa berlaku: bulan, minggu, hari; akhir bulan tidak melompat', () => {
  const { env } = setup(), u = (a, b) => env.call('_pkzUntil_', a, b);
  assert.equal(u('2027-01-01', '1 Bulan'), '2027-01-31');
  assert.equal(u('2027-01-15', '3 bulan'), '2027-04-14');
  assert.equal(u('2027-01-31', '1 Bulan'), '2027-02-28');
  assert.equal(u('2026-12-31', '1 month'), '2027-01-30');
  assert.equal(u('2027-01-01', '2 Minggu'), '2027-01-14');
  assert.equal(u('2027-01-01', '30 hari'), '2027-01-30');
  assert.equal(u('2027-01-01', 'Fleksibel'), '2027-01-31');
});

test('fitur mati: paket gizi tidak tampil, tidak bisa dibuat atau dibeli', () => {
  const { env, owner, pkg, m } = setup();
  env.props.DIETISIEN_ENABLED = '';
  assert.ok(!ok(env, 'getPriceList', []).some(p => p.id === pkg));
  const pub = ok(env, 'getPriceListPublic', []);
  assert.equal('dietitians' in pub && !!pub.dietitians, false);
  const b = ok(env, 'getPortalBootstrap', [m]);
  assert.equal(b.dietitians, undefined); assert.equal(b.profile.gizi, undefined);
  no(env, 'savePackage', [owner, GZ], /belum aktif/);
  no(env, 'requestRenewal', [m, '', '', { packageId: pkg }], /tidak ditemukan/);
});

test('paket: jenis tersimpan, tanpa field tidak berubah, tidak bisa kelas; daftar dietisien publik tanpa nomor', () => {
  const { env, owner, pkg, gid } = setup();
  const p = ok(env, 'getPriceList', []).find(x => x.id === pkg);
  assert.equal(p.jenis, 'gizi');
  assert.ok(ok(env, 'getPriceList', []).filter(x => x.id !== pkg).every(x => !('jenis' in x)));
  const { jenis, ...rest } = GZ;
  assert.equal(ok(env, 'savePackage', [owner, { ...rest, id: pkg, harga: 450000 }]).jenis, 'gizi');
  no(env, 'savePackage', [owner, { ...GZ, tipe: 'kelas', kapasitas: 5 }], /kelas/);
  const d = ok(env, 'getPriceListPublic', []).dietitians;
  assert.deepEqual(d, [{ id: gid, name: 'Sinta Ayu', title: 'S.Gz', photo: 'https://x.test/s.jpg', bio: 'Diabetes dan berat badan' }]);
  ok(env, 'saveDietitian', [owner, { id: gid, name: 'Sinta', title: 'S.Gz' }]);
  assert.equal(ok(env, 'getPriceListPublic', []).dietitians[0].photo, 'https://x.test/s.jpg');
  ok(env, 'setDietitianActive', [owner, gid, false]);
  assert.deepEqual(ok(env, 'getPriceListPublic', []).dietitians, []);
  no(env, 'saveDietitian', [owner, { name: 'Xx', photo: 'javascript:alert(1)' }], /Foto/);
});

test('beli gizi saja: menunggu dulu, lalu aktif tanpa menyentuh paket latihan', () => {
  const { env, owner, gid, pkg, today, m } = setup();
  const before = j(rowOf(env, 'PT-A').slice(6, 12));
  const r = ok(env, 'requestRenewal', [m, '', '', { packageId: pkg }]);
  assert.equal(r.request.packageId, ''); assert.equal(r.request.giziName, 'Meal Plan'); assert.equal(r.request.dietitianName, 'Sinta Ayu');
  assert.match(r.text, /ambil paket Meal Plan/);
  assert.equal(ok(env, 'getPortalBootstrap', [m]).profile.gizi, undefined);
  const q = ok(env, 'getRenewalRequests', [owner])[0];
  assert.deepEqual([q.packageName, q.giziName, q.dietitianName, q.hargaGizi], ['', 'Meal Plan', 'Sinta Ayu', 400000]);
  const d = ok(env, 'decideRenewal', [owner, q.id, true]);
  assert.equal(d.packageName, 'Meal Plan'); assert.equal(d.member.dietitianId, gid);
  assert.deepEqual(j(rowOf(env, 'PT-A').slice(6, 12)), before);
  const g = ok(env, 'getPortalBootstrap', [m]).profile.gizi;
  assert.deepEqual([g.status, g.mulai, g.sampai, g.konsultasi, g.terpakai, g.dietitianName], ['aktif', today, env.call('_pkzUntil_', today, '1 Bulan'), 4, 0, 'Sinta Ayu']);
  assert.equal('harga' in g, false);
  const log = env.sheet('Members').rows.filter(x => x[3] === 'Gizi');
  assert.equal(log.length, 1); assert.equal(log[0][10], 400000);
  assert.ok(!JSON.stringify(ok(env, 'getMemberTransactionLog', [owner])).includes('Meal Plan'));
  // perpanjang lebih awal: dihitung dari akhir paket yang berjalan
  ok(env, 'addGiziPackage', [owner, 'PT-A', { packageId: pkg, dietitianId: gid }]);
  const rows = env.sheet('PaketGizi').rows.slice(1);
  assert.equal(rows[1][5], add(env, rows[0][6], 1));
  assert.equal(ok(env, 'getMembers', [owner]).find(x => x.id === 'PT-A').gizi.sampai, rows[1][6]);
});

test('latihan + gizi sekaligus: satu permintaan, dua paket', () => {
  const { env, owner, pkg, m } = setup();
  const r = ok(env, 'requestRenewal', [m, 'P1', '', { packageId: pkg }]);
  assert.match(r.text, /Regular 8 \+ Meal Plan \(Rp\s?1\.200\.000\)/);
  assert.equal(ok(env, 'getRenewalRequests', [owner, { status: 'menunggu' }]).length, 1);
  const d = ok(env, 'decideRenewal', [owner, r.request.id, true]);
  assert.equal(d.packageName, 'Regular 8 + Meal Plan');
  assert.equal(rowOf(env, 'PT-A')[6], 'P1'); assert.equal(rowOf(env, 'PT-A')[8], 8);
  assert.equal(d.member.gizi.status, 'aktif');
});

test('dua dietisien: wajib pilih; paket gizi tidak bisa masuk tempat paket latihan; coach tidak menyetujui paket gizi', () => {
  const { env, owner, gid2, pkg, m } = setup(true);
  no(env, 'requestRenewal', [m, '', '', { packageId: pkg }], /Pilih dietisien/);
  no(env, 'requestRenewal', [m, pkg, ''], /Muat ulang/);
  no(env, 'requestRenewal', [m, '', ''], /Paket tidak ditemukan/);
  no(env, 'requestRenewal', [m, '', '', { packageId: 'P1', dietitianId: gid2 }], /Paket gizi tidak ditemukan/);
  no(env, 'addMember', [owner, { name: 'Baru', phone: '081211112222', goal: 'x', packageId: pkg }], /paket gizi/);
  const id = ok(env, 'requestRenewal', [m, '', '', { packageId: pkg, dietitianId: gid2 }]).request.id;
  env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'], ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', '', true]]);
  rowOf(env, 'PT-A')[10] = 'C-1';
  ok(env, 'setCoachPin', [owner, 'C-1', '111111']);
  const c = ok(env, 'adminLogin', ['111111']).token;
  no(env, 'decideRenewal', [c, id, true], /pemilik/);
  assert.equal(post(env, 'addGiziPackage', [c, 'PT-A', { packageId: pkg, dietitianId: gid2 }]).ok, false);
  // dietisien nonaktif sebelum disetujui: ditolak utuh, permintaan tetap menunggu
  ok(env, 'setDietitianActive', [owner, gid2, false]);
  no(env, 'decideRenewal', [owner, id, true], /tidak aktif/);
  assert.equal(ok(env, 'getRenewalRequests', [owner])[0].status, 'menunggu');
});

test('gizi gagal sesudah latihan masuk: sisa permintaan hanya gizi, latihan tidak tercatat dua kali', () => {
  const { env, owner, pkg, m } = setup();
  const id = ok(env, 'requestRenewal', [m, 'P1', '', { packageId: pkg }]).request.id;
  const real = env.context ? env.context._pkzBuy_ : null;
  if (!real) return;
  env.context._pkzBuy_ = () => { throw new Error('Server sedang sibuk.'); };
  no(env, 'decideRenewal', [owner, id, true], /sibuk/);
  env.context._pkzBuy_ = real;
  const q = ok(env, 'getRenewalRequests', [owner])[0];
  assert.deepEqual([q.status, q.packageId, q.giziId], ['menunggu', '', pkg]);
});

test('daftar dengan gizi saja: akun jadi, total sesi 0, booking ditolak, permintaan menunggu', () => {
  const { env, owner, pkg, gid } = setup();
  const r = ok(env, 'registerNewClient', [{ name: 'Rani Baru', phone: '081255556666', goal: 'Turun', gizi: { packageId: pkg, dietitianId: gid } }]);
  assert.equal(r.status, 'success');
  assert.deepEqual([r.member.totalSessions, r.member.giziOnly, r.member.packageId], [0, true, '']);
  const row = rowOf(env, r.id);
  assert.equal(env.call('_memberQuotaLeft_', row), 0);
  assert.throws(() => env.call('_assertQuota_', row, 1), /khusus gizi/);
  const q = ok(env, 'getRenewalRequests', [owner])[0];
  assert.deepEqual([q.memberId, q.packageId, q.giziId, q.status], [r.id, '', pkg, 'menunggu']);
  assert.equal(env.sheet('Members').rows.filter(x => x[1] === r.id).length, 0);
  assert.equal(ok(env, 'decideRenewal', [owner, q.id, true]).member.gizi.status, 'aktif');
  assert.equal(ok(env, 'getPortalBootstrap', [r.token]).profile.gizi.status, 'aktif');
  const pools = env.call('_loadClientPools_'), c = pools.all.find(x => x.id === r.id);
  assert.equal(env.call('_rmdIsOff_', c, 'booking-minggu'), true);
  assert.equal(pools.bookable.some(x => x.id === r.id), false);
  no(env, 'registerNewClient', [{ name: 'Tanpa Paket', phone: '081255557777', goal: 'x' }], /Paket tidak ditemukan/);
});

test('berakhir: rencana makan 7 hari lagi, lalu menu otomatis; kembali saat diperpanjang', () => {
  const { env, owner, gid, pkg, today } = setup();
  const s = d => { end(env, 'PT-A', d); return env.call('_pkzOf_', 'PT-A'); };
  assert.equal(env.call('_pkzOver_', 'PT-A'), false);   // belum pernah punya paket gizi: berjalan seperti dulu
  ok(env, 'addGiziPackage', [owner, 'PT-A', { packageId: pkg, dietitianId: gid }]);
  env.context && (env.context._rgOf_ = () => ({ 'menu-kirim': { isi: { hari: [] }, tgl: today, by: '' } }));
  const sent = () => env.context ? !!env.call('_mgSent_', 'PT-A') : null;
  assert.deepEqual([s(today).status, sent()], ['aktif', env.context ? true : null]);
  assert.deepEqual([s(add(env, today, -7)).status, sent()], ['tenggang', env.context ? true : null]);
  assert.deepEqual([s(add(env, today, -8)).status, sent()], ['habis', env.context ? false : null]);
  ok(env, 'addGiziPackage', [owner, 'PT-A', { packageId: pkg, dietitianId: gid }]);
  const g = env.call('_pkzOf_', 'PT-A');
  assert.deepEqual([g.status, g.mulai, sent()], ['aktif', today, env.context ? true : null]);
});

test('pemilik mengubah: tanggal, konsultasi, hapus; angka diperiksa', () => {
  const { env, owner, gid, pkg, today } = setup();
  const id = ok(env, 'addGiziPackage', [owner, 'PT-A', { packageId: pkg, dietitianId: gid }]).gizi.id;
  const up = p => ok(env, 'updateGiziPackage', [owner, 'PT-A', id, p]).gizi;
  assert.equal(up({ sampai: add(env, today, 40) }).sampai, add(env, today, 40));
  assert.deepEqual([up({ terpakai: 2 }).terpakai, up({ konsultasi: 6 }).konsultasi], [2, 6]);
  no(env, 'updateGiziPackage', [owner, 'PT-A', id, { terpakai: 9 }], /tidak boleh lebih/);
  no(env, 'updateGiziPackage', [owner, 'PT-A', id, { sampai: add(env, today, -1) }], /sebelum/);
  no(env, 'updateGiziPackage', [owner, 'PT-B', id, { terpakai: 1 }], /tidak ditemukan/);
  assert.equal(up({ hapus: true }), null);
});
