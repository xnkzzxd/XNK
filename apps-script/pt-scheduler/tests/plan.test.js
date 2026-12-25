'use strict';
// Fase AF (docs/plan/): paket coach Starter / Pro / Studio. XNK HQ mengirim paket lewat hubPlan(HUB_SECRET, plan);
// server ini menegakkan fitur (gerbang doPost) dan batas klien / coach. Produksi tanpa HUB_SECRET tidak pernah dibatasi.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./api-lists');
const { seededEnv } = require('./fixtures');
const harga = require('../../xnk-library/tools/hub-harga.js');

const SECRET = 'h'.repeat(40);
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const hubEnv = () => { const env = seededEnv(); env.props.HUB_SECRET = SECRET; return env; };
const newClient = (env, tok, n) => env.call('addMember', tok, { name: 'Klien ' + n, phone: '62812000000' + String(n).padStart(2, '0'), goal: 'x', packageId: 'P1' });

test('paket: setiap fungsi di PLAN_FN ada di API, sekali saja', () => {
  const env = seededEnv();
  const seen = new Set();
  for (const [f, fns] of Object.entries(env.context.PLAN_FN)) {
    assert.ok(env.context.PLAN_FEATURES.includes(f), f);
    for (const n of fns) { assert.ok(L.API_FUNCTIONS.includes(n), n + ' bukan fungsi API'); assert.ok(!seen.has(n), n + ' dua kali'); seen.add(n); }
  }
});

test('paket: isi Free/Starter/Pro 30/Pro Unlimited/Studio sama dengan tabel di halaman depan (hub-harga.js)', () => {
  const T = seededEnv().context.PLAN_TIERS;
  const row = name => { for (const [, rows] of harga.COMPARE) for (const r of rows) if (r[0] === name) return r.slice(1); throw new Error(name); };
  const keys = harga.TIERS.map(t => t.key);
  assert.deepEqual(keys, ['free', 'starter', 'pro30', 'pro', 'studio']);
  assert.deepEqual(Object.keys(T).sort(), [...keys].sort(), 'PLAN_TIERS = paket di halaman depan');
  harga.TIERS.forEach(t => assert.equal(T[t.key].name, t.name, t.key));
  const check = (name, f) => row(name).forEach((v, i) => assert.equal(T[keys[i]].features.includes(f), v === true, name + ' / ' + keys[i]));
  check('Keuangan dasar: tagihan, status bayar, info rekening', 'financeBasic');
  check('Keuangan lengkap: pengeluaran, laba, invoice, laporan, CSV', 'finance');
  check('Gizi: target kalori, menu, catat makan', 'nutrition');
  check('Laporan PDF progres klien', 'report');
  check('Program latihan otomatis', 'programAuto');
  check('Template program sendiri & Jelajahi', 'templates');
  check('Program jadi PDF atau gambar', 'report');
  check('Kartu bagikan untuk Instagram', 'share');
  check('Info & tips untuk klien', 'content');
  check('Foto progres privat, rapor tubuh, badge', 'photos');
  check('Asesmen & tes kebugaran', 'care');
  check('Banyak coach, klien pilih coach', 'multiCoach');
  check('Kelas grup & bagi hasil coach', 'classes');
  check('Kelas grup & bagi hasil coach', 'coachShare');
  assert.deepEqual(keys.map(k => T[k].clients), row('Klien aktif').map(v => /^\d+$/.test(v) ? Number(v) : 0));
  assert.deepEqual(keys.map(k => T[k].coaches), [1, 1, 1, 1, 5]);
  // Free = push saja (D60): tanpa email; paket lain berbayar mengirim email.
  assert.deepEqual(keys.map(k => T[k].mail !== false), row('Notifikasi ke coach').map(v => /email/.test(v)));
});

test('paket Free (T-3172): 3 klien aktif, fitur inti, tanpa email dan tanpa ringkasan pengingat', () => {
  const env = hubEnv(), tok = env.adminToken();
  env.call('hubPlan', SECRET, { tier: 'free' });
  const b = env.call('getAdminBootstrap', tok).plan;
  assert.equal(b.tier, 'free');
  assert.equal(b.name, 'Free');
  assert.equal(b.clients.max, 3);
  assert.equal(post(env, 'getFinanceOverview', [tok, 1, 2026]).code, 'plan');
  assert.equal(env.call('_planMailOk_'), false);
  assert.equal(env.call('_planReminderOk_', 'sesi-besok'), false);
  assert.equal(env.call('_planPushOk_', 'sesi-besok'), true, 'push tetap jalan');
  const sent = () => (env.mails || env.sentMails || []).length;
  const before = sent();
  assert.equal(env.call('_mailSend_', { to: 'coach@example.com', subject: 'x', htmlBody: 'y' }), false);
  assert.equal(sent(), before, 'tidak ada email');
  env.call('hubPlan', SECRET, { tier: 'starter' });
  assert.equal(env.call('_planMailOk_'), true);
  assert.equal(env.call('getAdminBootstrap', tok).plan.clients.max, 10);
  env.call('hubPlan', SECRET, { tier: 'pro30' });
  assert.equal(env.call('getAdminBootstrap', tok).plan.clients.max, 30);
  assert.notEqual(post(env, 'getFinanceOverview', [tok, 1, 2026]).code, 'plan');
  env.call('hubPlan', SECRET, { tier: 'gratis' });
  assert.equal(env.call('getAdminBootstrap', tok).plan, null, 'gratis (Komplimen) = tanpa batas');
});

test('paket: masa coba Pro 14 hari (T-3180, D68) — Pro sampai trialUntil, lalu turun ke Free sendiri', () => {
  const env = hubEnv(), tok = env.adminToken();
  env.call('hubPlan', SECRET, { tier: 'pro', trialUntil: '2999-01-01' });
  let b = env.call('getAdminBootstrap', tok).plan;
  assert.equal(b.tier, 'pro');
  assert.equal(b.trialUntil, '2999-01-01');
  assert.equal(JSON.parse(env.props.XNK_PLAN).after, 'free', 'bawaan sesudah masa coba = Free');
  assert.notEqual(post(env, 'getFinanceOverview', [tok, 1, 2026]).code, 'plan');
  // Lewat tanggalnya: tidak ada yang ditulis, paket dibaca sebagai Free.
  env.call('hubPlan', SECRET, { tier: 'pro', trialUntil: '2020-01-01' });
  b = env.call('getAdminBootstrap', tok).plan;
  assert.equal(b.tier, 'free');
  assert.equal(b.trialEnded, '2020-01-01');
  assert.equal(b.clients.max, 3);
  assert.equal(post(env, 'getFinanceOverview', [tok, 1, 2026]).code, 'plan');
  assert.equal(JSON.parse(env.props.XNK_PLAN).tier, 'pro', 'tidak ada yang ditulis');
  // after lain dihormati; isian salah ditolak.
  env.call('hubPlan', SECRET, { tier: 'pro', trialUntil: '2020-01-01', after: 'starter' });
  assert.equal(env.call('getAdminBootstrap', tok).plan.tier, 'starter');
  assert.throws(() => env.call('hubPlan', SECRET, { tier: 'pro', trialUntil: '14 hari' }), /Tanggal tidak valid/);
  assert.throws(() => env.call('hubPlan', SECRET, { tier: 'pro', trialUntil: '2999-01-01', after: 'emas' }), /Paket tidak dikenal/);
});

test('paket: produksi tanpa HUB_SECRET tidak pernah dibatasi', () => {
  const env = seededEnv();
  assert.throws(() => env.call('hubPlan', SECRET, { tier: 'starter' }), /Permintaan tidak valid/);
  env.props.XNK_PLAN = JSON.stringify({ tier: 'starter' });
  assert.equal(env.call('_plan_'), null);
  const tok = env.adminToken();
  assert.equal(env.call('getAdminBootstrap', tok).plan, null);
  assert.notEqual(post(env, 'getFinanceOverview', [tok, 1, 2026]).code, 'plan');
});

test('paket: Starter menolak fitur Pro di doPost, Pro mengizinkan, pengecualian menang', () => {
  const env = hubEnv(), tok = env.adminToken();
  env.call('hubPlan', SECRET, { tier: 'starter' });
  assert.equal(post(env, 'getFinanceOverview', [tok, 1, 2026]).code, 'plan');
  assert.equal(post(env, 'getMemberReport', [tok, 'PT-A']).code, 'plan');
  assert.notEqual(post(env, 'getAdminBootstrap', [tok]).code, 'plan');
  env.call('hubPlan', SECRET, { tier: 'starter', add: ['finance'] });
  assert.notEqual(post(env, 'getFinanceOverview', [tok, 1, 2026]).code, 'plan');
  env.call('hubPlan', SECRET, { tier: 'pro', off: ['report'] });
  assert.notEqual(post(env, 'getFinanceOverview', [tok, 1, 2026]).code, 'plan');
  assert.equal(post(env, 'getMemberReport', [tok, 'PT-A']).code, 'plan');
  // Lifetime: daftar fitur beku menang atas isi paket.
  env.call('hubPlan', SECRET, { tier: 'pro', features: ['finance'] });
  assert.deepEqual(env.call('_planOn_', env.call('_plan_')), ['finance', 'financeBasic'], 'Keuangan dasar ikut daftar beku');
});

test('paket: masa peringatan — sebelum enforceFrom tidak ada yang ditolak', () => {
  const env = hubEnv(), tok = env.adminToken();
  env.call('hubPlan', SECRET, { tier: 'starter', enforceFrom: '2999-01-01' });
  assert.notEqual(post(env, 'getFinanceOverview', [tok, 1, 2026]).code, 'plan');
  const b = env.call('getAdminBootstrap', tok).plan;
  assert.equal(b.enforced, false);
  assert.equal(b.enforceFrom, '2999-01-01');
});

test('paket: batas klien aktif — klien baru ditolak, perpanjang klien aktif tetap boleh', () => {
  const env = hubEnv(), tok = env.adminToken();
  env.call('hubPlan', SECRET, { tier: 'starter', limits: { clients: 4 } });
  assert.equal(env.call('getAdminBootstrap', tok).plan.clients.used, 3);
  newClient(env, tok, 1);
  assert.throws(() => newClient(env, tok, 2), /Batas klien aktif/);
  // Perpanjang klien yang masih aktif (PT-A sisa 5 sesi) tidak menambah hitungan.
  assert.doesNotThrow(() => env.call('addMember', tok, { name: 'Ani Anggraini', phone: '6281111111111', goal: 'x', packageId: 'P1' }));
  // Klien yang sisa sesinya habis dan tanpa booking tidak dihitung.
  const row = env.memberRow('PT-C'); row[9] = 10;
  assert.doesNotThrow(() => newClient(env, tok, 3));
});

test('paket: pendaftaran mandiri saat penuh — pesan sopan, tanpa akun', () => {
  const env = hubEnv();
  env.call('hubPlan', SECRET, { tier: 'starter', limits: { clients: 3 } });
  const before = env.sheet('MemberData').rows.length;
  assert.throws(() => env.call('registerNewClient', { name: 'Dewi', phone: '6285555555555', packageId: 'P1' }), /Coach sedang penuh/);
  assert.equal(env.sheet('MemberData').rows.length, before);
});

test('paket: batas coach — coach aktif ke-2 ditolak di Starter, boleh di Studio', () => {
  const env = hubEnv(), tok = env.adminToken();
  env.call('hubPlan', SECRET, { tier: 'starter' });
  assert.throws(() => env.call('saveCoach', tok, { name: 'Coach Dua', phone: '6281234567890' }), /Batas coach/);
  env.call('hubPlan', SECRET, { tier: 'studio' });
  assert.doesNotThrow(() => env.call('saveCoach', tok, { name: 'Coach Dua', phone: '6281234567890' }));
});

test('paket: Starter hanya pengingat dasar', () => {
  const env = hubEnv();
  env.call('hubPlan', SECRET, { tier: 'starter' });
  assert.equal(env.call('_rmdIsOff_', {}, 'sesi-besok'), false);
  assert.equal(env.call('_rmdIsOff_', {}, 'booking-minggu'), false);
  assert.equal(env.call('_rmdIsOff_', {}, 'makan-pagi'), true);
  env.call('hubPlan', SECRET, { tier: 'pro' });
  assert.equal(env.call('_rmdIsOff_', {}, 'makan-pagi'), false);
});

test('paket: hubPlan gratis menghapus batas; isian dibersihkan', () => {
  const env = hubEnv();
  env.call('hubPlan', SECRET, { tier: 'pro', add: ['classes', 'bukan-fitur'], limits: { clients: '25' }, upgradeWa: '+62 812-3' });
  const p = JSON.parse(env.props.XNK_PLAN);
  assert.deepEqual(p.add, ['classes']);
  assert.equal(p.limits.clients, 25);
  assert.equal(p.upgradeWa, '628123');
  assert.throws(() => env.call('hubPlan', SECRET, { tier: 'emas' }), /Paket tidak dikenal/);
  env.call('hubPlan', SECRET, { tier: 'gratis' });
  assert.equal(env.props.XNK_PLAN, undefined);
  assert.equal(env.call('hubStatus', SECRET).plan, null);
});

test('paket: portal — bagian fitur yang mati kosong, Gizi {enabled:false}, bendera share/rating mati', () => {
  const env = hubEnv(), { KEY_A } = require('./fixtures');
  env.call('hubPlan', SECRET, { tier: 'starter' });
  const tok = env.memberToken(KEY_A);
  const more = env.call('getPortalMore', tok);
  assert.deepEqual(more.nutrition, { enabled: false });
  assert.notEqual(more.bills, null, 'tagihan = Keuangan dasar, semua paket');
  assert.equal(more.programGen, null);
  assert.equal(more.share, null);
  assert.notEqual(more.progress, null, 'core parts stay');
  const b = env.call('getPortalBootstrap', tok);
  assert.equal(b.shareEnabled, false);
  assert.equal(b.feedbackEnabled, false);
  assert.deepEqual(b.plan.tier, 'starter');
  env.call('hubPlan', SECRET, { tier: 'pro' });
  const b2 = env.call('getPortalBootstrap', tok);
  assert.equal(b2.shareEnabled, true);
  assert.notDeepEqual(env.call('getPortalMore', tok).nutrition, { enabled: false });
});

test('paket: push — Starter tetap dapat push sesi dan PR, push makan hanya dengan Gizi; program otomatis membeku', () => {
  const env = hubEnv();
  env.call('hubPlan', SECRET, { tier: 'starter' });
  assert.equal(env.call('_rmdIsOff_', {}, 'pr', true), false);
  assert.equal(env.call('_rmdIsOff_', {}, 'sesi-besok', true), false);
  assert.equal(env.call('_rmdIsOff_', {}, 'makan-pagi', true), true);
  assert.equal(env.call('_rmdIsOff_', {}, 'pr'), true, 'the PR WhatsApp digest is Pro+');
  assert.equal(env.call('_pgEnabled_'), false, 'no auto review on Starter');
  env.call('hubPlan', SECRET, { tier: 'pro' });
  assert.equal(env.call('_rmdIsOff_', {}, 'makan-pagi', true), false);
  assert.equal(env.call('_pgEnabled_'), true);
});

test('Keuangan dasar (Gelombang 1): Free / Starter punya tagihan dan catat bayar, tanpa pengeluaran / laba / bukti / CSV', () => {
  const env = hubEnv(), tok = env.adminToken();
  env.call('updateAppSettings', tok, { finance: { enabled: true } });
  env.call('hubPlan', SECRET, { tier: 'free' });
  const page = post(env, 'getFinancePage', [tok, 1, 2026]);
  assert.equal(page.ok, true, JSON.stringify(page).slice(0, 200));
  assert.equal(page.data.full, false);
  assert.deepEqual(page.data.expenses, []);
  assert.ok(page.data.cats.every(c => c.type === 'masuk'), 'hanya kategori pemasukan');
  assert.equal(page.data.overview.keluar, 0);
  assert.equal(page.data.overview.basic, true);
  for (const fn of ['saveExpense', 'getExpenses', 'exportFinanceCsv', 'uploadFinanceProof', 'getFinanceProof', 'getFinanceOverview', 'getRecurringExpenses', 'saveRecurringExpense', 'deleteRecurringExpense']) assert.equal(post(env, fn, [tok]).code, 'plan', fn);
  assert.deepEqual(page.data.recurring, []);
  for (const fn of ['getBills', 'getPayQris', 'saveManualBill', 'deleteBill', 'bulkFinanceBills']) assert.notEqual(post(env, fn, [tok]).code, 'plan', fn);
  assert.ok(env.call('getAdminBootstrap', tok).plan.on.includes('financeBasic'));
  env.call('hubPlan', SECRET, { tier: 'pro30' });
  assert.equal(post(env, 'getFinancePage', [tok, 1, 2026]).data.full, true);
  env.call('hubPlan', SECRET, { tier: 'free', off: ['financeBasic'] });
  assert.equal(post(env, 'getFinancePage', [tok, 1, 2026]).code, 'plan', 'HQ bisa mematikan Keuangan dasar');
});
