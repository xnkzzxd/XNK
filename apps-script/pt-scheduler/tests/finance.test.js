'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, KEY_B } = require('./fixtures');

const LOG_HEADERS = ['Transaksi ID', 'Member ID', 'Tanggal', 'Jenis Transaksi', 'Paket ID', 'Nama Paket', 'Jumlah Sesi', 'Coach ID', 'Nama Coach', 'Catatan', 'Harga'];
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const plain = v => JSON.parse(JSON.stringify(v));

function on(env) {
  const t = env.adminToken();
  env.call('updateAppSettings', t, { finance: { enabled: true } });
  return t;
}
function addClient(env, t, phone) {
  env.call('addMember', t, { name: 'Budi', phone: phone || '081300000001', goal: 'Fit', packageId: 'P1' });
}

test('finance is off by default: calls are refused and no sheet is created', () => {
  const env = seededEnv();
  const t = env.adminToken();
  assert.equal(env.call('getAppSettings', t).finance.enabled, false);
  assert.throws(() => env.call('getBills', t, {}), /belum aktif/);
  assert.throws(() => env.call('savePayment', t, {}), /belum aktif/);
  assert.equal(env.ss.getSheetByName('Tagihan'), null);
  assert.deepEqual(plain(env.call('getMyBills', env.memberToken(KEY_A))), []);
});

test('turning it on migrates old transactions as Lunas, once', () => {
  const env = seededEnv();
  env.ss.seed('Members', [LOG_HEADERS, ['T1', 'PT-A', '3/9/2026', 'Baru', 'P1', 'Regular 8', 8, '', '', '', 800000], ['T2', 'PT-B', '5/9/2026', 'Baru', 'P2', 'Flex', 1, '', '', '', '']]);
  const t = on(env);
  const bills = env.call('getBills', t, {});
  assert.equal(bills.length, 2);
  assert.ok(bills.every(b => b.status === 'Lunas' && b.remaining === 0));
  assert.equal(bills.find(b => b.trxId === 'T1').total, 800000);
  assert.equal(bills.find(b => b.trxId === 'T2').total, 1500000);   // empty price falls back to the PriceList
  assert.deepEqual(plain(env.call('syncFinanceTransactions', t)), { created: 0, skipped: 2 });
});

test('a new transaction creates one bill; status follows payments, discount and overpayment', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t);
  const [bill] = env.call('getBills', t, {});
  assert.equal(bill.status, 'Belum bayar');
  assert.equal(bill.total, 800000);
  const pay = (amount, extra) => env.call('savePayment', t, Object.assign({ billId: bill.id, amount, date: today(), method: 'Tunai' }, extra));
  const { id } = pay(300000);
  assert.equal(env.call('getBillDetail', t, bill.id).bill.status, 'DP');
  assert.throws(() => pay(600000), /melebihi sisa tagihan Rp500000/);
  env.call('saveBillAdjust', t, bill.id, { diskon: 100000 });
  assert.equal(env.call('getBillDetail', t, bill.id).bill.remaining, 400000);
  pay(400000);
  assert.equal(env.call('getBillDetail', t, bill.id).bill.status, 'Lunas');
  env.call('archiveFinanceItem', t, 'payment', id);
  assert.equal(env.call('getBillDetail', t, bill.id).bill.status, 'DP');
  env.call('restoreFinanceItem', t, 'payment', id);
  assert.equal(env.call('getBillDetail', t, bill.id).bill.status, 'Lunas');
});

test('total change needs a reason; validation errors are Indonesian', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t);
  const [bill] = env.call('getBills', t, {});
  assert.throws(() => env.call('saveBillAdjust', t, bill.id, { total: 700000 }), /alasan/);
  env.call('saveBillAdjust', t, bill.id, { total: 700000, alasan: 'promo' });
  assert.equal(env.call('getBillDetail', t, bill.id).bill.total, 700000);
  assert.throws(() => env.call('savePayment', t, { billId: bill.id, amount: 0, date: today(), method: 'Tunai' }), /Jumlah/);
  assert.throws(() => env.call('savePayment', t, { billId: bill.id, amount: 1000, date: 'besok', method: 'Tunai' }), /Tanggal/);
  assert.throws(() => env.call('savePayment', t, { billId: bill.id, amount: 1000, date: today(), method: 'Kripto' }), /Metode/);
});

test('expenses, categories, and income without a bill', () => {
  const env = seededEnv();
  const t = on(env);
  const { id } = env.call('saveExpense', t, { amount: 250000, date: today(), category: 'Sewa tempat', method: 'Tunai' });
  assert.equal(env.call('getExpenses', t, {}).length, 1);
  assert.throws(() => env.call('saveExpense', t, { amount: 1, date: today(), category: 'Tidak ada', method: 'Tunai' }), /Kategori/);
  assert.throws(() => env.call('deleteFinanceCategory', t, env.call('getFinanceCategories', t).find(c => c.name === 'Sewa tempat').id), /sudah dipakai/);
  const free = env.call('getFinanceCategories', t).find(c => c.name === 'Iklan');
  assert.deepEqual(plain(env.call('deleteFinanceCategory', t, free.id)), { ok: true });
  env.call('savePayment', t, { amount: 50000, date: today(), method: 'Tunai', category: 'Sesi satuan' });
  const [y, m] = today().split('-').map(Number);
  const s = env.call('getFinanceOverview', t, m, y);
  assert.equal(s.masuk, 50000);
  assert.equal(s.keluar, 250000);
  assert.equal(s.laba, -200000);
  env.call('archiveFinanceItem', t, 'expense', id);
  assert.equal(env.call('getFinanceOverview', t, m, y).keluar, 0);
  assert.equal(env.call('getExpenses', t, { archived: true }).length, 1);
});

test('summary: tunggakan, 6-month series and coach share (persen default 65, per sesi)', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t);
  const [bill] = env.call('getBills', t, {});
  const [y, m] = today().split('-').map(Number);
  assert.equal(env.call('getFinanceOverview', t, m, y).tunggakan, 800000);
  env.call('savePayment', t, { billId: bill.id, amount: 800000, date: today(), method: 'Transfer bank' });
  const s = env.call('getFinanceOverview', t, m, y);
  assert.equal(s.tunggakan, 0);
  assert.equal(s.series.length, 6);
  assert.equal(s.series[5].masuk, 800000);
  assert.throws(() => env.call('saveCoachShare', t, 'C-1', 'persen', 120), /0–100/);
  assert.throws(() => env.call('saveCoachShare', t, 'C-1', 'lain', 5), /persen atau per sesi/);
  env.call('saveCoachShare', t, 'C-1', 'sesi', 50000);
  assert.equal(env.call('getCoachesAdmin', t).coaches.find(c => c.id === 'C-1').shareType, 'sesi');
});

test('CSV: BOM, semicolons, quoting; range validated', () => {
  const env = seededEnv();
  const t = on(env);
  env.call('saveExpense', t, { amount: 1500, date: today(), category: 'Alat', method: 'Tunai', note: 'tali; "tebal"' });
  const r = env.call('exportFinanceCsv', t, 'pengeluaran', today(), today());
  assert.equal(r.csv.charCodeAt(0), 0xFEFF);
  assert.match(r.csv, /Tanggal;Kategori;Jumlah;Metode;Catatan/);
  assert.match(r.csv, /"tali; ""tebal"""/);
  assert.equal(r.count, 1);
  assert.throws(() => env.call('exportFinanceCsv', t, 'pengeluaran', '2026-10-05', '2026-10-01'), /sebelum/);
  assert.throws(() => env.call('exportFinanceCsv', t, 'x', today(), today()), /jenis ekspor/);
});

test('proof photos are private and replaced photos are trashed', () => {
  const env = seededEnv();
  const t = on(env);
  const { id } = env.call('saveExpense', t, { amount: 1000, date: today(), category: 'Alat', method: 'Tunai' });
  assert.throws(() => env.call('uploadFinanceProof', t, 'expense', id, 'AAAA', 'text/plain'), /JPG/);
  env.call('uploadFinanceProof', t, 'expense', id, Buffer.from('x').toString('base64'), 'image/jpeg');
  assert.equal(env.call('getExpenses', t, {})[0].hasProof, true);
  assert.match(env.call('getFinanceProof', t, 'expense', id).dataUrl, /^data:/);
});

test('portal: getMyBills is empty unless the owner allows it, and reads the member from the token', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t, '081300000009');
  const bill = env.call('getBills', t, {})[0];
  const memberKey = env.sheet('MemberData').rows.find(r => r[0] === bill.memberId)[13];
  const tok = env.memberToken(memberKey);
  assert.deepEqual(plain(env.call('getMyBills', tok)), []);
  env.call('updateAppSettings', t, { finance: { portalVisible: true } });
  const mine = env.call('getMyBills', tok);
  assert.equal(mine.length, 1);
  assert.deepEqual(Object.keys(mine[0]).sort(), ['canPay', 'coach', 'discount', 'doc', 'due', 'gross', 'id', 'lastPaid', 'lateDays', 'no', 'paid', 'paket', 'pays', 'remaining', 'status', 'tanggal', 'total']);
  assert.deepEqual(plain(env.call('getMyBills', env.memberToken(KEY_A), bill.memberId)), []);   // another ID in the arguments is ignored
});

test('methods setting is validated and empty reverts to the default', () => {
  const env = seededEnv();
  const t = env.adminToken();
  assert.throws(() => env.call('updateAppSettings', t, { finance: { methods: ['a,b'] } }), /koma/);
  assert.deepEqual(plain(env.call('updateAppSettings', t, { finance: { methods: ['Tunai', 'DANA'] } }).finance.methods), ['Tunai', 'DANA']);
  assert.deepEqual(plain(env.call('updateAppSettings', t, { finance: { methods: [] } }).finance.methods), ['Tunai', 'Transfer bank', 'QRIS / e-wallet']);
});

test('tagihan reminder: quiet while finance is off; one button for a bill past its due date; none for a fresh or paid one', () => {
  const env = seededEnv();
  const t = env.adminToken();
  env.props.TELEGRAM_BOT_TOKEN = 'x:y'; env.props.TELEGRAM_CHAT_IDS = '1'; env.props.TELEGRAM_ENABLED = 'true';
  assert.equal(env.callRaw('sendTagihanDigest_', {}), true);
  assert.equal(env.fetches.length, 0);
  on(env);
  addClient(env, t);
  env.fetches.length = 0;   // adding a client notifies the owner; only the digest matters here
  assert.equal(env.callRaw('sendTagihanDigest_', {}), true);   // fresh bill: nothing yet
  assert.equal(env.fetches.length, 0);
  env.sheet('Tagihan').rows[1][7] = '2026-01-01';               // Tanggal, long overdue
  env.sheet('Tagihan').rows[1][16] = '2026-01-04';              // Jatuh Tempo (Gelombang 4: telat dihitung dari jatuh tempo)
  assert.equal(env.callRaw('sendTagihanDigest_', {}), true);
  const body = JSON.parse(env.fetches[env.fetches.length - 1].options.payload);
  assert.match(JSON.stringify(body), /wa\.me\/6281300000001/);
  assert.match(JSON.stringify(body), /Rp800\.000/);
});

test('previewReminderText tagihan fills the placeholders', () => {
  const env = seededEnv();
  assert.match(env.call('previewReminderText', env.adminToken(), 'tagihan', '').text, /Rp300\.000/);
});

// ── Halaman Keuangan cepat (2026-11): satu panggilan, baca sekali, simpan ringan ─────────────────────────────

test('getFinancePage: one call carries overview, bills, their payments, expenses, categories and methods', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t);
  const [bill] = env.call('getBills', t, {});
  env.call('savePayment', t, { billId: bill.id, amount: 300000, date: today(), method: 'Tunai' });
  env.call('saveExpense', t, { amount: 50000, date: today(), category: 'Alat', method: 'Tunai' });
  const [y, m] = today().split('-').map(Number);
  const p = plain(env.call('getFinancePage', t, m, y));
  assert.deepEqual(p.overview, plain(env.call('getFinanceOverview', t, m, y)));
  assert.deepEqual(p.bills, plain(env.call('getBills', t, {})));
  assert.equal(p.payments.length, 1);
  assert.equal(p.payments[0].billId, bill.id);
  assert.deepEqual(p.payments, plain(env.call('getBillDetail', t, bill.id).payments));
  assert.equal(p.expenses.length, 1);
  assert.deepEqual(p.cats, plain(env.call('getFinanceCategories', t)));
  assert.deepEqual(p.methods, ['Tunai', 'Transfer bank', 'QRIS / e-wallet']);
  assert.ok(p.ver && p.day && p.from);
  assert.throws(() => env.call('getFinancePage', t, 13, y), /Bulan/);
});

test('getFinancePage reads each finance sheet once and Schedules at most once; a repeat is a cache hit', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t);
  env.call('saveCoachShare', t, 'C-1', 'sesi', 50000);   // per-session share: Schedules is needed
  const [y, m] = today().split('-').map(Number);
  env.resetReads();
  const a = plain(env.call('getFinancePage', t, m, y, true));
  const r = env.reads().bySheet;
  ['Tagihan', 'Pembayaran', 'Pengeluaran', 'KategoriKeuangan'].forEach(n => assert.ok((r[n] || 0) <= 1, n + ' read ' + r[n] + ' times'));
  assert.ok((r.Schedules || 0) <= 1, 'Schedules read ' + r.Schedules + ' times');
  env.resetReads();
  const b = plain(env.call('getFinancePage', t, m, y));
  assert.equal(env.reads().bySheet.Tagihan || 0, 0, 'second call comes from the cache');
  assert.equal(b.ver, a.ver);
  env.call('saveExpense', t, { amount: 1000, date: today(), category: 'Alat', method: 'Tunai' });
  const c = plain(env.call('getFinancePage', t, m, y));
  assert.notEqual(c.ver, a.ver, 'a write moves the finance version');
  assert.equal(c.expenses.length, 1, 'and the next page is fresh');
});

test('getFinancePage keeps open and archived bills of any age, and paid bills of the last 12 months only', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t, '081300000001');
  addClient(env, t, '081300000002');
  addClient(env, t, '081300000003');
  const rows = env.sheet('Tagihan').rows;
  const ids = rows.slice(1).map(r => r[0]);
  rows.slice(1).forEach(r => { r[7] = '2024-01-05'; });    // all three bills are old
  env.call('savePayment', t, { billId: ids[0], amount: 800000, date: '2024-01-06', method: 'Tunai' });   // old and paid
  env.call('archiveFinanceItem', t, 'bill', ids[1]);                                                    // old and archived
  const [y, m] = today().split('-').map(Number);
  const p = plain(env.call('getFinancePage', t, m, y, true));
  const got = p.bills.map(b => b.id).sort();
  assert.deepEqual(got, [ids[1], ids[2]].sort());
  assert.equal(p.payments.length, 0, 'payments of a bill that is left out are left out too');
  assert.equal(plain(env.call('getFinancePage', t, 1, 2024, true)).bills.length, 3, 'picking that old month brings it back');
});

test('savePayment returns the new bill totals, writes the status once and bumps only that client', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t, '081300000009');
  const [bill] = env.call('getBills', t, {});
  const vers = () => plain(env.call('getAdminMore', t, 1, 2026)).memberVers;
  const v0 = vers();
  env.resetReads();
  const r = plain(env.call('savePayment', t, { billId: bill.id, amount: 800000, date: today(), method: 'Tunai' }));
  // Dulu 19 pembacaan (cek skema di setiap simpan, Tagihan dan Pembayaran dibaca dua kali). Sekarang: data + header + baca
  // balik _appendRow_ untuk Pembayaran, data + header untuk Tagihan.
  assert.ok(env.reads().total <= 6, 'reads: ' + JSON.stringify(env.reads()));
  assert.equal(env.reads().bySheet.KategoriKeuangan || 0, 0, 'no schema check on every save');
  assert.deepEqual(r.bill, { id: bill.id, net: 800000, paid: 800000, remaining: 0, status: 'Lunas', lastPaid: today() });
  assert.equal(env.sheet('Tagihan').rows[1][10], 'Lunas');
  const v1 = vers();
  assert.notEqual(v1[bill.memberId], v0[bill.memberId], 'the bill owner is bumped');
  assert.equal(v1['*'], v0['*'], 'not everyone');
  const other = Object.keys(v0).find(k => k !== bill.memberId && k !== '*');
  if (other) assert.equal(v1[other], v0[other]);
  const free = plain(env.call('savePayment', t, { amount: 1000, date: today(), method: 'Tunai', category: 'Lainnya' }));
  assert.equal(free.bill, undefined, 'income without a bill has no bill totals');
  assert.deepEqual(vers(), v1, 'and bumps no client');
});

test('moving a payment to another bill updates the status of the old bill too', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t, '081300000001');
  addClient(env, t, '081300000002');
  const [b1, b2] = env.call('getBills', t, {});
  const { id } = env.call('savePayment', t, { billId: b1.id, amount: 800000, date: today(), method: 'Tunai' });
  assert.equal(env.call('getBillDetail', t, b1.id).bill.status, 'Lunas');
  env.call('savePayment', t, { id, billId: b2.id, amount: 300000, date: today(), method: 'Tunai' });
  const st = id2 => env.sheet('Tagihan').rows.find(r => r[0] === id2)[10];
  assert.equal(st(b1.id), 'Belum bayar');
  assert.equal(st(b2.id), 'DP');
});

test('every public finance writer moves the finance version (device copies and the page cache follow it)', () => {
  const fs = require('fs'), path = require('path');
  const src = fs.readFileSync(path.join(__dirname, '../src/Keuangan.gs'), 'utf8');
  const { WRITE } = require('./api-lists');
  const fns = {};
  src.split('\nfunction ').slice(1).forEach(chunk => { fns[chunk.match(/^(\w+)/)[1]] = chunk; });
  const writers = Object.keys(fns).filter(n => !n.endsWith('_') && WRITE.indexOf(n) !== -1);
  assert.ok(writers.length >= 10, 'found the writers');
  const missing = writers.filter(n => !/_finLocked_\(|_finArchive_\(|_finMigrate_\(|_bustFin_\(/.test(fns[n]));
  assert.deepEqual(missing, []);
});

// ── Keuangan Gelombang 1 (2026-12-13): jatuh tempo, info bayar coach, QRIS ──
const addDays = (d, n) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);

test('jatuh tempo: tagihan baru = tanggal + 3 hari (bawaan), bisa diubah per tagihan dan lewat pengaturan; telat dihitung dari jatuh tempo', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t);
  let b = env.call('getBills', t, { status: 'open' })[0];
  assert.equal(b.due, addDays(b.date, 3));
  assert.equal(b.dueSet, true);
  assert.equal(b.lateDays, 0);
  const row = env.sheet('Tagihan').rows[0];
  assert.equal(row[16], 'Jatuh Tempo', 'kolom ditambah di ujung');
  assert.throws(() => env.call('saveBillAdjust', t, b.id, { jatuhTempo: addDays(b.date, -1) }), /sebelum tanggal tagihan/);
  assert.throws(() => env.call('saveBillAdjust', t, b.id, { jatuhTempo: 'besok' }), /Tanggal tidak valid/);
  env.call('saveBillAdjust', t, b.id, { jatuhTempo: b.date });
  b = env.call('getBills', t, { status: 'open' })[0];
  assert.equal(b.due, b.date);
  // Tagihan lama tanpa kolom: jatuh tempo dari pengaturan (hari), telat = hari lewat jatuh tempo.
  env.call('saveBillAdjust', t, b.id, { jatuhTempo: '' });
  const sh = env.sheet('Tagihan'), r = sh.rows.findIndex(x => x[0] === b.id), dc = sh.rows[0].indexOf('Tanggal');
  sh.rows[r][dc] = addDays(today(), -10);
  env.call('_bustFin_');
  assert.throws(() => env.call('updateAppSettings', t, { finance: { dueDays: '99' } }), /0 sampai 60/);
  env.call('updateAppSettings', t, { finance: { dueDays: '5' } });
  b = env.call('getBills', t, { status: 'open' })[0];
  assert.equal(b.dueSet, false);
  assert.equal(b.due, addDays(today(), -5));
  assert.equal(b.lateDays, 5);
  assert.equal(env.call('getAppSettings', t).finance.dueDays, 5);
});

test('info bayar coach: bank, nomor, atas nama divalidasi; QRIS privat (tanpa link), ganti = file lama dibuang', () => {
  const env = seededEnv();
  const t = on(env);
  assert.deepEqual(plain(env.call('getAppSettings', t).finance.pay), { bank: '', number: '', name: '', qris: false });
  assert.throws(() => env.call('updateAppSettings', t, { finance: { payNumber: 'abc' } }), /hanya angka/);
  env.call('updateAppSettings', t, { finance: { payBank: 'BCA', payNumber: '123 456 7890', payName: 'Coach Demo' } });
  assert.deepEqual(plain(env.call('getAppSettings', t).finance.pay), { bank: 'BCA', number: '123 456 7890', name: 'Coach Demo', qris: false });
  assert.equal(env.call('getFinancePage', t, 1, 2026).payReady, true);
  assert.throws(() => env.call('uploadPayQris', t, 'AAAA', 'text/plain'), /JPG/);
  assert.equal(env.call('getPayQris', t).dataUrl, '');
  const r = env.call('uploadPayQris', t, Buffer.from('q1').toString('base64'), 'image/png');
  assert.equal(r.pay.qris, true);
  const first = env.props.FIN_PAY_QRIS;
  assert.match(env.call('getPayQris', t).dataUrl, /^data:/);
  env.call('uploadPayQris', t, Buffer.from('q2').toString('base64'), 'image/jpeg');
  assert.notEqual(env.props.FIN_PAY_QRIS, first);
  assert.equal(env.call('deletePayQris', t).pay.qris, false);
  assert.equal(env.props.FIN_PAY_QRIS, undefined);
  assert.throws(() => env.call('getPayQris', 'bukan-token'), /./);
  // Kosong = hapus properti (kembali kosong).
  env.call('updateAppSettings', t, { finance: { payBank: '', payNumber: '', payName: '' } });
  assert.equal(env.call('getFinancePage', t, 1, 2026).payReady, false);
});

// ── Keuangan Gelombang 2 (2026-12-14): tagihan manual, aksi massal, pengeluaran rutin ──
test('tagihan manual: buat untuk klien, ubah penuh, hapus hanya tanpa pembayaran; tagihan paket tidak bisa dihapus', () => {
  const env = seededEnv();
  const t = on(env);
  const d = today();
  assert.throws(() => env.call('saveManualBill', t, { memberId: 'PT-A', title: '', amount: 50000, date: d }), /nama tagihan/);
  assert.throws(() => env.call('saveManualBill', t, { memberId: 'NOPE', title: 'Sesi', amount: 50000, date: d }), /Klien tidak ditemukan/);
  const r = env.call('saveManualBill', t, { memberId: 'PT-A', title: 'Sesi satuan', amount: 150000, date: d });
  assert.equal(r.bill.manual, true);
  assert.equal(r.bill.packageName, 'Sesi satuan');
  assert.equal(r.bill.due, addDays(d, 3), 'due = date + default days');
  assert.equal(r.bill.status, 'Belum bayar');
  const e = env.call('saveManualBill', t, { id: r.id, memberId: 'PT-B', title: 'Kaos XNK', amount: 120000, date: d, due: addDays(d, 7), note: 'Ukuran M' });
  assert.equal(e.bill.memberId, 'PT-B');
  assert.equal(e.bill.total, 120000);
  assert.equal(e.bill.due, addDays(d, 7));
  env.call('savePayment', t, { billId: r.id, amount: 20000, date: d, method: 'Tunai' });
  assert.throws(() => env.call('saveManualBill', t, { id: r.id, memberId: 'PT-A', title: 'Kaos', amount: 120000, date: d }), /Klien tidak bisa diganti/);
  assert.throws(() => env.call('saveManualBill', t, { id: r.id, memberId: 'PT-B', title: 'Kaos', amount: 10000, date: d }), /kurang dari yang sudah dibayar/);
  assert.throws(() => env.call('deleteBill', t, r.id), /sudah ada pembayarannya/);
  const r2 = env.call('saveManualBill', t, { memberId: 'PT-A', title: 'Tambahan', amount: 50000, date: d });
  env.call('deleteBill', t, r2.id);
  assert.ok(!env.call('getBills', t, {}).some(b => b.id === r2.id));
  addClient(env, t);
  const pkg = env.call('getBills', t, {}).find(b => !b.manual);
  assert.throws(() => env.call('deleteBill', t, pkg.id), /dari paket/);
  assert.throws(() => env.call('saveManualBill', t, { id: pkg.id, memberId: 'PT-A', title: 'X', amount: 1, date: d }), /dari paket/);
});

test('aksi massal: lunasi beberapa tagihan sekaligus (sisa masing-masing), lewati yang sudah lunas; arsip ikut pembayarannya', () => {
  const env = seededEnv();
  const t = on(env);
  const d = today();
  const a = env.call('saveManualBill', t, { memberId: 'PT-A', title: 'A', amount: 100000, date: d }).id;
  const b = env.call('saveManualBill', t, { memberId: 'PT-B', title: 'B', amount: 200000, date: d }).id;
  const c = env.call('saveManualBill', t, { memberId: 'PT-A', title: 'C', amount: 300000, date: d }).id;
  env.call('savePayment', t, { billId: b, amount: 50000, date: d, method: 'Tunai' });
  env.call('savePayment', t, { billId: c, amount: 300000, date: d, method: 'Tunai' });
  assert.throws(() => env.call('bulkFinanceBills', t, 'lunas', [a], {}), /metode/);
  assert.throws(() => env.call('bulkFinanceBills', t, 'hapus', [a]), /tidak dikenal/);
  const r = env.call('bulkFinanceBills', t, 'lunas', [a, b, c, 'NOPE'], { method: 'Tunai', date: d });
  assert.equal(r.done.length, 2);
  assert.equal(r.skipped, 2);
  assert.equal(r.done.find(x => x.id === b).amount, 150000);
  const bills = env.call('getBills', t, {});
  assert.ok([a, b, c].every(id => bills.find(x => x.id === id).status === 'Lunas'));
  const ar = env.call('bulkFinanceBills', t, 'arsip', [a, b]);
  assert.equal(ar.done.length, 2);
  assert.equal(env.call('getBills', t, { archived: true }).length, 2);
  const pays = env.call('_finReadRaw_', 'Pembayaran').filter(p => p['ID Tagihan'] === b);
  assert.ok(pays.length === 2 && pays.every(p => p['Diarsipkan Pada']), 'payments archived with the bill');
});

test('pengeluaran rutin: tercatat sekali per bulan pada tanggalnya, kejar paling banyak 3 bulan, arsip tidak memunculkan lagi', () => {
  const env = seededEnv();
  const t = on(env);
  const due = env.context._finRecurDue_;
  const rule = { active: true, start: '2026-01', day: 10 };
  assert.deepEqual(plain(due(rule, '2026-03-09')), ['2026-01', '2026-02']);
  assert.deepEqual(plain(due(rule, '2026-03-10')), ['2026-01', '2026-02', '2026-03']);
  assert.deepEqual(plain(due(rule, '2026-12-10')), ['2026-10', '2026-11', '2026-12']);
  assert.deepEqual(plain(due(Object.assign({}, rule, { start: '2027-01' }), '2026-12-31')), []);
  assert.deepEqual(plain(due(Object.assign({}, rule, { active: false }), '2026-12-31')), []);
  assert.throws(() => env.call('saveRecurringExpense', t, { amount: 1, category: 'Alat', method: 'Tunai', day: 31 }), /1 sampai 28/);
  const d = today();
  const r = env.call('saveRecurringExpense', t, { amount: 1500000, category: 'Sewa tempat', method: 'Transfer bank', day: 1, note: 'Sewa studio' });
  assert.equal(r.made, 1, 'this month is recorded at once');
  const rows = () => env.call('_finReadRaw_', 'Pengeluaran').filter(e => e['Rutin ID'] === r.id);
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].Tanggal, d.slice(0, 7) + '-01');
  assert.equal(env.call('runFinRecurJob_', d), 0, 'idempotent');
  env.call('archiveFinanceItem', t, 'expense', rows()[0]['ID Keluar']);
  assert.equal(env.call('runFinRecurJob_', d), 0, 'an archived month is not made again');
  const list = env.call('getRecurringExpenses', t);
  assert.equal(list.length, 1);
  assert.equal(list[0].category, 'Sewa tempat');
  const [y, m] = today().split('-').map(Number);
  assert.equal(env.call('getFinancePage', t, m, y, true).recurring.length, 1);
  env.call('deleteRecurringExpense', t, r.id);
  assert.equal(env.call('getRecurringExpenses', t).length, 0);
  assert.equal(rows().length, 1, 'recorded rows stay');
});

// ── Keuangan Gelombang 3 (2026-12-14): klien bayar dari portal ──
test('klien bayar: info bayar membuka portal; bukti menunggu, Terima = pembayaran (bukti ikut), Tolak = alasan + push; milik sendiri saja', () => {
  const env = seededEnv();
  const t = on(env);
  Object.assign(env.props, { PUSH_VAPID_PUBLIC: 'P'.repeat(87), PUSH_VAPID_PRIVATE: 'K'.repeat(43), PUSH_RELAY_SECRET: 's'.repeat(32) });
  addClient(env, t, '081300000009');
  const bill = env.call('getBills', t, {})[0];
  const memberKey = env.sheet('MemberData').rows.find(r => r[0] === bill.memberId)[13];
  const tok = env.memberToken(memberKey);
  const img = Buffer.from('bukti').toString('base64');
  // Tanpa info bayar dan tanpa izin pemilik: portal tidak melihat apa-apa, kirim bukti ditolak.
  assert.deepEqual(plain(env.call('getMyBills', tok)), []);
  assert.equal(env.call('getMyPayInfo', tok).ready, false);
  assert.throws(() => env.call('submitMyPayProof', tok, bill.id, 1000, img, 'image/jpeg'), /belum aktif/);
  // Info bayar terisi = portal menyala sendiri (Gelombang 3).
  env.call('updateAppSettings', t, { finance: { payBank: 'BCA', payNumber: '1234567890', payName: 'Coach Demo' } });
  env.call('uploadPayQris', t, Buffer.from('qr').toString('base64'), 'image/png');
  const mine = env.call('getMyBills', tok);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].id, bill.id);
  assert.equal(mine[0].canPay, true);
  const info = env.call('getMyPayInfo', tok);
  assert.equal(info.ready, true);
  assert.equal(info.bank, 'BCA');
  assert.match(info.qris, /^data:/);
  // Validasi: foto, jumlah, tagihan orang lain.
  assert.throws(() => env.call('submitMyPayProof', tok, bill.id, 1000, 'AAAA', 'text/plain'), /JPG/);
  assert.throws(() => env.call('submitMyPayProof', tok, bill.id, bill.remaining + 1, img, 'image/jpeg'), /melebihi/);
  assert.throws(() => env.call('submitMyPayProof', env.memberToken(KEY_A), bill.id, 1000, img, 'image/jpeg'), /tidak ditemukan/);
  // Kirim bukti: menunggu, tagihan belum berubah, coach melihatnya di getFinancePage.
  const r = env.call('submitMyPayProof', tok, bill.id, 100000, img, 'image/jpeg');
  assert.equal(r.status, 'success');
  assert.equal(r.bills[0].claim.status, 'menunggu');
  assert.equal(r.bills[0].remaining, bill.remaining, 'bukti saja tidak pernah melunasi');
  const file1 = env.files[env.files.length - 1];
  assert.equal(file1.sharing, null, 'foto bukti privat');
  let page = env.call('getFinancePage', t, 1, 2026, true);
  assert.equal(page.claims.length, 1);
  assert.equal(page.claims[0].amount, 100000);
  assert.equal(page.claims[0].name, 'Budi');
  assert.match(env.call('getPayClaimProof', t, page.claims[0].id).dataUrl, /^data:/);
  // Kirim lagi untuk tagihan yang sama = mengganti bukti yang menunggu (satu baris, file lama dibuang).
  const again = () => { delete env.cache['throttle_bukti-bayar-' + bill.memberId]; return env.call('submitMyPayProof', tok, bill.id, 150000, img, 'image/jpeg'); };
  again();
  assert.equal(env.sheet('BuktiBayar').rows.length, 2);
  assert.equal(file1.trashed, true);
  page = env.call('getFinancePage', t, 1, 2026, true);
  const claim = page.claims[0];
  // Tolak: alasan wajib; foto dibuang; klien melihat alasannya; push grup tagihan.
  env.call('saveMyPush', tok, { endpoint: 'https://fcm.googleapis.com/fcm/send/z', keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } });
  assert.throws(() => env.call('decidePayClaim', t, claim.id, 'tolak', { reason: '' }), /alasan/);
  const rej = env.call('decidePayClaim', t, claim.id, 'tolak', { reason: 'Nominal tidak terbaca' });
  assert.equal(rej.claim.status, 'ditolak');
  const b2 = env.call('getMyBills', tok)[0];
  assert.equal(b2.claim.status, 'ditolak');
  assert.equal(b2.claim.reason, 'Nominal tidak terbaca');
  const out = env.sheet('PushOutbox').rows.slice(1);
  assert.ok(out.some(x => x[4] === 'tagihan' && /belum diterima/.test(x[5])), 'push ke klien');
  assert.equal(env.call('getFinancePage', t, 1, 2026, true).claims.length, 0);
  // Kirim baru, lalu Terima: pembayaran tercatat dengan foto bukti, tagihan DP, klien tidak lagi melihat bukti.
  again();
  const c2 = env.call('getFinancePage', t, 1, 2026, true).claims[0];
  assert.throws(() => env.call('decidePayClaim', t, c2.id, 'terima', { method: 'Bitcoin' }), /tidak dikenal/);
  const ok = env.call('decidePayClaim', t, c2.id, 'terima', { method: 'Transfer bank' });
  assert.equal(ok.bill.paid, 150000);
  assert.equal(ok.payment.hasProof, true);
  assert.equal(ok.payment.method, 'Transfer bank');
  assert.equal(env.call('decidePayClaim', t, c2.id, 'terima', { method: 'Transfer bank' }).already, true, 'dua kali = sekali');
  assert.equal(env.call('getBills', t, {})[0].paid, 150000);
  assert.equal(env.call('getMyBills', tok)[0].claim, undefined);
  assert.ok(env.sheet('PushOutbox').rows.some(x => x[4] === 'tagihan' && /diterima/.test(x[5])));
});

// ── Keuangan Gelombang 4 (2026-12-14): nomor invoice, data dokumen di portal, push pengingat tagihan ──
test('nomor invoice: INV-<tahun>-0001 per akun, urut saat dibuat; tagihan lama diberi nomor sekali menurut tanggal', () => {
  const env = seededEnv();
  env.ss.seed('Members', [LOG_HEADERS, ['T1', 'PT-A', '3/9/2025', 'Baru', 'P1', 'Regular 8', 8, '', '', '', 800000], ['T2', 'PT-B', '5/9/2026', 'Baru', 'P2', 'Flex', 1, '', '', '', 100000]]);
  const t = on(env);
  const byTrx = id => env.call('getBills', t, {}).find(b => b.trxId === id);
  assert.equal(byTrx('T1').no, 'INV-2025-0001');
  assert.equal(byTrx('T2').no, 'INV-2026-0001');
  addClient(env, t);
  const fresh = env.call('getBills', t, {}).find(b => b.trxId && !/^T\d$/.test(b.trxId));
  assert.equal(fresh.no, 'INV-' + fresh.date.slice(0, 4) + '-' + (fresh.date.slice(0, 4) === '2026' ? '0002' : '0001'));
  const mid = env.call('getBills', t, {})[0].memberId;
  const man = env.call('saveManualBill', t, { memberId: mid, title: 'Sesi satuan', amount: 150000, date: '2025-12-31' });
  assert.equal(man.bill.no, 'INV-2025-0002');
  // Tagihan lama tanpa nomor (sebelum Gelombang 4): getFinancePage memberi nomor, urut tanggal, tidak mengubah yang sudah ada.
  const sh = env.sheet('Tagihan'), col = sh.rows[0].indexOf('No Invoice');
  sh.rows.slice(1).forEach(r => { if (r[7] >= '2026') r[col] = ''; });
  delete env.cache['fin:no:v1'];
  env.call('getFinancePage', t, 1, 2026, true);
  const nos = env.call('getBills', t, {}).filter(b => b.date >= '2026').sort((a, b) => a.date < b.date ? -1 : 1).map(b => b.no);
  // Nomor mulai lagi dari 0001 tiap tahun, jadi hitung per tahun (tagihan baru bertanggal hari ini, bisa sudah tahun depan).
  const urut = {};
  assert.deepEqual(nos, nos.map(n => { const y = n.slice(4, 8); urut[y] = (urut[y] || 0) + 1; return 'INV-' + y + '-' + String(urut[y]).padStart(4, '0'); }));
  assert.equal(nos[0], 'INV-2026-0001');
  assert.equal(byTrx(fresh.trxId).no.slice(4, 8), fresh.date.slice(0, 4));
  assert.equal(byTrx('T1').no, 'INV-2025-0001');
  assert.equal(env.callRaw('_finNoFmt_', '2026', 12345), 'INV-2026-12345');
});

test('portal: tagihan membawa data invoice/kuitansi hanya di Keuangan lengkap; nama coach, pembayaran, tanpa nomor HP', () => {
  const env = seededEnv();
  env.props.HUB_SECRET = 'h'.repeat(40);
  const t = on(env);
  env.call('updateAppSettings', t, { finance: { portalVisible: true } });
  addClient(env, t, '081300000009');
  const bill = env.call('getBills', t, {})[0];
  env.call('savePayment', t, { billId: bill.id, amount: 300000, date: today(), method: 'Tunai' });
  const tok = env.memberToken(env.sheet('MemberData').rows.find(r => r[0] === bill.memberId)[13]);
  const b = env.call('getMyBills', tok)[0];
  assert.equal(b.doc, true);
  assert.equal(b.no, bill.no);
  assert.deepEqual(plain(b.pays), [{ date: today(), amount: 300000, method: 'Tunai' }]);
  assert.doesNotMatch(JSON.stringify(b), /0813/);
  env.call('hubPlan', 'h'.repeat(40), { tier: 'starter' });
  const s = env.call('getMyBills', tok)[0];
  assert.equal(s.doc, undefined);
  assert.equal(s.pays, undefined);
});

test('push tagihan: baru 30 menit kemudian, jatuh tempo, lalu tiap 3 hari maks 3; lewati bukti menunggu, ditahan, mati', () => {
  const env = seededEnv();
  const ctx = env.context;
  const members = { A: { id: 'A', name: 'Sari Dewi', off: [] }, B: { id: 'B', name: 'Bima', off: ['tagihan'] }, C: { id: 'C', name: 'Cici', off: [], hold: true } };
  const now = Date.parse('2026-12-14T03:00:00Z');
  const base = { memberId: 'A', name: 'Sari', packageName: 'Regular 8', remaining: 800000, paid: 0, due: '2026-12-14', archived: false, claim: false };
  const bill = (id, o) => Object.assign({ id: id, created: new Date(now - 3600000).toISOString() }, base, o);
  const msgs = env.callRaw('_finPushMessages_', [
    bill('b1'),                                                        // baru + jatuh tempo hari ini
    bill('b2', { created: new Date(now - 10 * 60000).toISOString() }),  // baru 10 menit: tunggu (jatuh tempo tetap)
    bill('b3', { due: '2026-12-08' }),                                  // lewat 6 hari
    bill('b4', { due: '2026-12-04' }),                                  // lewat 10 hari: tidak
    bill('b5', { due: '2026-12-02' }),                                  // lewat 12 hari: lebih dari 3 kali, tidak
    bill('b6', { claim: true }), bill('b7', { memberId: 'B' }), bill('b8', { memberId: 'C' }),
    bill('b9', { remaining: 0 }), bill('b10', { paid: 100000, created: new Date(now - 3600000).toISOString(), due: '2026-12-20' })
  ], members, { nowMs: now, today: '2026-12-14', newOn: true, dueOn: true });
  const keys = plain(msgs).map(m => m.kind + ':' + m.slot.split('|')[0]).sort();
  assert.deepEqual(keys, ['tagihan-baru:b1', 'tagihan-baru:b3', 'tagihan-baru:b4', 'tagihan-baru:b5', 'tagihan-ingat:b1', 'tagihan-ingat:b2', 'tagihan-ingat:b3'].sort());
  const late = msgs.find(m => m.kind === 'tagihan-ingat' && m.slot.indexOf('b3') === 0);
  assert.match(late.body, /^Kak Sari, sisa Regular 8 Rp800\.000, lewat 6 hari/);
  assert.equal(late.target, 'm:A');
  assert.equal(ctx._pushGroupOf_('tagihan-ingat'), 'tagihan');
});

test('push tagihan lewat perencana: hanya Keuangan lengkap, sekali per slot; FIN_PUSH_NEW_AT berhenti bila tak ada yang menunggu', () => {
  const env = seededEnv();
  const t = on(env);
  Object.assign(env.props, { PUSH_VAPID_PUBLIC: 'P'.repeat(87), PUSH_VAPID_PRIVATE: 'K'.repeat(43), PUSH_RELAY_SECRET: 's'.repeat(32) });
  env.call('updateAppSettings', t, { finance: { portalVisible: true } });
  addClient(env, t, '081300000009');
  const bill = env.call('getBills', t, {})[0];
  assert.ok(env.props.FIN_PUSH_NEW_AT, 'ditandai saat tagihan dibuat');
  const tok = env.memberToken(env.sheet('MemberData').rows.find(r => r[0] === bill.memberId)[13]);
  env.call('saveMyPush', tok, { endpoint: 'https://fcm.googleapis.com/fcm/send/q', keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } });
  const later = new Date(Number(env.props.FIN_PUSH_NEW_AT) + 31 * 60000);
  const plan = d => env.callRaw('_pushPlan_', d);
  plan(later);
  const rows = () => env.sheet('PushOutbox').rows.slice(1).filter(r => String(r[4]).indexOf('tagihan-') === 0);
  assert.equal(rows().length, 1);
  assert.match(rows()[0][5], /Tagihan baru/);
  assert.equal(env.props.FIN_PUSH_NEW_AT, undefined, 'tidak ada lagi yang menunggu');
  plan(new Date(later.getTime() + 60000));
  assert.equal(rows().length, 1, 'sekali saja');
  // Paket Starter: pengingat tagihan ke klien tidak dikirim.
  env.props.HUB_SECRET = 'h'.repeat(40);
  env.call('hubPlan', 'h'.repeat(40), { tier: 'starter' });
  assert.equal(env.callRaw('_planPushOk_', 'tagihan-ingat'), false);
  assert.equal(env.callRaw('_planPushOk_', 'tagihan'), true, 'bukti diterima / ditolak tetap jalan');
});

test('T-3805: opening WA tagih is remembered per bill, coach side only', () => {
  const env = seededEnv();
  const t = on(env);
  addClient(env, t);
  const [bill] = env.call('getBills', t, {});
  assert.equal(bill.asked, '');
  assert.deepEqual(plain(env.call('markBillReminded', t, bill.id)), { id: bill.id, asked: today() });
  assert.equal(env.call('getBills', t, {})[0].asked, today());
  assert.equal(env.sheet('Tagihan').rows[0][18], 'Ditagih Pada', 'kolom ditambah di ujung');
  assert.throws(() => env.call('markBillReminded', t, 'TG-tidak-ada'), /Tagihan tidak ditemukan/);
  assert.throws(() => env.call('markBillReminded', 'salah', bill.id));
});

test('T-3800: the monthly target is saved in Settings and sent to the owner', () => {
  const env = seededEnv();
  const t = on(env);
  const [y, m] = today().split('-').map(Number);
  assert.equal(env.call('getFinancePage', t, m, y).target, 0);
  env.call('updateAppSettings', t, { finance: { target: 15000000 } });
  assert.equal(env.call('getFinancePage', t, m, y).target, 15000000);
  assert.throws(() => env.call('updateAppSettings', t, { finance: { target: -5 } }), /Target/);
  env.call('updateAppSettings', t, { finance: { target: 0 } });
  assert.equal(env.call('getFinancePage', t, m, y).target, 0);
});
