'use strict';
// Fase AT gelombang 6 (T-3888): bagian dietisien, dibayar setelah klien lunas; paket gabungan latihan + gizi.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const ok = (env, fn, args) => { const r = post(env, fn, args); assert.equal(r.ok, true, fn + ': ' + r.error); return r.data; };
const no = (env, fn, args, re) => { const r = post(env, fn, args); assert.equal(r.ok, false, fn + ' harus ditolak'); assert.match(r.error, re, fn); };
const GZ = { namaPaket: 'Meal Plan', kategori: 'premium', harga: 400000, jumlahSesi: 4, durasi: '1 Bulan', deskripsi: '', benefit: [], jenis: 'gizi', bagian: 250000, aktif: true };
const DUO = { ...GZ, namaPaket: 'PT + Gizi', harga: 2000000, jumlahSesi: 12, jenis: 'keduanya', konsultasi: 2, bagian: 500000 };

const login = (env, owner, id, pin) => { ok(env, 'setCoachPin', [owner, id, pin]); return ok(env, 'adminLogin', [pin]).token; };
function setup() {
  const env = seededEnv();
  env.props.DIETISIEN_ENABLED = 'true'; env.props.FIN_ENABLED = 'true';
  const owner = env.adminToken(), today = env.call('_todayWib_'), [y, mo] = today.split('-').map(Number);
  const gid = ok(env, 'saveDietitian', [owner, { name: 'Sinta Ayu', title: 'S.Gz' }]).id;
  const gizi = ok(env, 'savePackage', [owner, GZ]).id, duo = ok(env, 'savePackage', [owner, DUO]).id;
  const page = () => ok(env, 'getFinancePage', [owner, mo, y, true]);
  const pay = (row, amount) => ok(env, 'savePayment', [owner, { billId: row.billId, amount, date: today, method: 'Transfer bank' }]);
  return { env, owner, today, gid, gizi, duo, page, pay, m: env.memberToken(KEY_A), me: login(env, owner, gid, '555555') };
}

test('paket: bagian hanya untuk pemilik, tidak lebih dari harga; paket gabungan menyimpan konsultasi', () => {
  const { env, owner, duo, gizi } = setup();
  const pub = JSON.stringify([ok(env, 'getPriceList', []), ok(env, 'getPriceListPublic', [])]);
  assert.doesNotMatch(pub, /bagian/i);
  const p = ok(env, 'getPriceList', []).find(x => x.id === duo);
  assert.deepEqual([p.jenis, p.jumlahSesi, p.konsultasi], ['keduanya', 12, 2]);
  no(env, 'savePackage', [owner, { ...GZ, bagian: 500000 }], /lebih dari harga/);
  no(env, 'savePackage', [owner, { ...DUO, tipe: 'kelas', kapasitas: 5 }], /kelas/);
  const { bagian, ...rest } = GZ;
  assert.equal(ok(env, 'savePackage', [owner, { ...rest, id: gizi }]).bagian, 250000);   // tanpa field = tidak berubah
  assert.equal(ok(env, 'savePackage', [owner, { ...GZ, id: gizi, jenis: '' }]).bagian, 0);
  env.props.DIETISIEN_ENABLED = '';
  assert.ok(!ok(env, 'getPriceList', []).some(x => x.id === duo));
});

test('bagian: menunggu, siap setelah lunas, dibayar jadi satu pengeluaran, terbuka lagi bila diarsipkan', () => {
  const { env, owner, today, gid, gizi, page, pay, me } = setup();
  ok(env, 'addGiziPackage', [owner, 'PT-A', { packageId: gizi, dietitianId: gid }]);
  ok(env, 'savePackage', [owner, { ...GZ, id: gizi, bagian: 100000 }]);   // pembelian lama tidak ikut berubah
  let r = page().dietPay[0];
  assert.deepEqual([r.status, r.amount, r.dietitianName], ['tunggu', 250000, 'Sinta Ayu']);
  no(env, 'payDietitian', [owner, { ids: [r.id], date: today, method: 'Transfer bank' }], /belum lunas/);
  pay(r, 100000); assert.equal(page().dietPay[0].status, 'tunggu');
  pay(r, 300000); r = page().dietPay[0];
  assert.deepEqual([r.status, r.lunas], ['siap', today]);
  const mine = ok(env, 'getDietitianPay', [me]).rows;
  assert.deepEqual(Object.keys(mine[0]).sort(), ['amount', 'client', 'id', 'lunas', 'packageName', 'status', 'tanggal']);
  assert.doesNotMatch(JSON.stringify(mine), /400000/);
  const laba = page().overview.laba;
  ok(env, 'payDietitian', [owner, { ids: [r.id], date: today, method: 'Transfer bank' }]);
  let pg = page();
  assert.equal(pg.dietPay[0].status, 'dibayar'); assert.equal(pg.overview.laba, laba - 250000);
  const e = pg.expenses.find(x => x.category === 'Dietisien'); assert.equal(e.amount, 250000);
  no(env, 'payDietitian', [owner, { ids: [r.id], date: today, method: 'Transfer bank' }], /sudah dibayar/);
  no(env, 'setDietitianCut', [owner, r.id, 1000], /Sudah dibayar/);
  assert.equal(ok(env, 'getDietitianPay', [me]).rows[0].status, 'dibayar');
  env.call('_finArchive_', 'expense', e.id, true);
  assert.equal(page().dietPay[0].status, 'siap');
  assert.equal(ok(env, 'setDietitianCut', [owner, r.id, 300000]).amount, 300000);
  no(env, 'setDietitianCut', [owner, r.id, 500000], /lebih dari harga/);
});

test('hak: coach dan dietisien tidak bisa membayar; dietisien lain tidak melihat; coach tidak dapat daftarnya', () => {
  const { env, owner, today, gid, gizi, page, me } = setup();
  ok(env, 'addGiziPackage', [owner, 'PT-A', { packageId: gizi, dietitianId: gid }]);
  const id = page().dietPay[0].id, gid2 = ok(env, 'saveDietitian', [owner, { name: 'Bagas', title: 'RD' }]).id;
  assert.deepEqual(ok(env, 'getDietitianPay', [login(env, owner, gid2, '666666')]).rows, []);
  no(env, 'getDietitianPay', [owner], /hanya untuk dietisien/);
  const coach = login(env, owner, 'C-1', '111111');
  [me, coach].forEach(t => { no(env, 'payDietitian', [t, { ids: [id], date: today, method: 'Transfer bank' }], /./); no(env, 'setDietitianCut', [t, id, 1], /./); });
  no(env, 'getDietitianPay', [coach], /./);
});

test('paket gabungan: satu harga, satu tagihan, dua paket; persen coach dari sisanya', () => {
  const { env, owner, today, gid, duo, page, pay, m } = setup();
  ok(env, 'setMemberCoach', [owner, 'PT-A', 'C-1']);
  const bills = page().bills.length;
  const q = ok(env, 'requestRenewal', [m, '', '', { packageId: duo, dietitianId: gid }]);   // bagian gizi saja tidak bisa diminta gratis
  assert.deepEqual([q.request.packageId, q.request.harga, q.request.hargaGizi], [duo, 2000000, 0]);
  assert.match(q.text, /PT \+ Gizi \(Rp/); assert.doesNotMatch(q.text, /Gizi \+/);
  const d = ok(env, 'decideRenewal', [owner, q.request.id, true]);
  assert.equal(d.packageName, 'PT + Gizi'); assert.equal(d.totalSessions, 12);
  assert.deepEqual([d.member.gizi.konsultasi, d.member.gizi.packageName], [2, 'PT + Gizi']);
  let pg = page(); assert.equal(pg.bills.length, bills + 1);
  const r = pg.dietPay[0]; assert.deepEqual([r.amount, r.status], [500000, 'tunggu']);
  const b = pg.bills.find(x => x.id === r.billId), cid = b.coachId;
  assert.ok(cid); ok(env, 'saveCoachShare', [owner, cid, 'persen', 50]);
  pay(r, 2000000); pg = page();
  assert.equal(pg.overview.coachShare.find(x => x.coachId === cid).amount, 750000);
  assert.equal(pg.dietPay[0].status, 'siap');
});

test('paket gabungan: daftar baru dan tambah klien dari panel', () => {
  const { env, owner, gid, duo, page } = setup();
  const r = ok(env, 'registerNewClient', [{ name: 'Klien Baru', phone: '081255551111', goal: 'x', packageId: duo, coachId: 'C-1' }]);
  const w = () => ok(env, 'getRenewalRequests', [owner, { status: 'menunggu' }]);
  assert.deepEqual([w().length, w()[0].giziId, w()[0].hargaGizi], [1, duo, 0]);
  const t = r.token; ok(env, 'requestRenewal', [t, ok(env, 'getPriceList', []).find(p => !p.jenis).id, 'C-1']);
  assert.equal(w().length, 2);   // sisa gizi yang sudah ditagih tidak ikut dibatalkan
  const n = page().bills.length, rest = w().find(x => x.giziId === duo);
  ok(env, 'decideRenewal', [owner, rest.id, true]);
  assert.equal(page().bills.length, n); assert.equal(page().dietPay.length, 1);
  const a = ok(env, 'addMember', [owner, { name: 'Dari Panel', phone: '081255552222', goal: '', packageId: duo, coachId: 'C-1', dietitianId: gid }]);
  assert.equal(env.call('_pkzOf_', a.id).konsultasi, 2); assert.equal(page().dietPay.length, 2);
  no(env, 'addGiziPackage', [owner, 'PT-A', { packageId: duo, dietitianId: gid }], /Perpanjang/);
});
