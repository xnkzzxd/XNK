'use strict';
// Fase AT (T-3820…): dietisien (login, lingkup, penugasan) dan formulir asesmen gizi.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./api-lists');
const { seededEnv, KEY_A } = require('./fixtures');

const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const ok = (env, fn, args) => { const r = post(env, fn, args); assert.equal(r.ok, true, fn + ': ' + r.error); return r.data; };
const no = (env, fn, args, re) => { const r = post(env, fn, args); assert.equal(r.ok, false, fn + ' harus ditolak'); assert.match(r.error, re, fn); };

function setup() {
  const env = seededEnv();
  env.props.DIETISIEN_ENABLED = 'true';
  env.ss.seed('Coaches', [
    ['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'],
    ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', '', true]]);
  env.sheet('MemberData').rows.filter(r => /^PT-/.test(r[0])).forEach(r => { r[10] = 'C-1'; });
  const owner = env.adminToken();
  const gid = ok(env, 'saveDietitian', [owner, { name: 'Sinta Ayu', phone: '0812-3456-7890', title: 'S.Gz' }]).id;
  ok(env, 'setCoachPin', [owner, gid, '555555']);
  ok(env, 'setCoachPin', [owner, 'C-1', '111111']);
  ok(env, 'setMemberDietitian', [owner, 'PT-A', gid]);
  const g = ok(env, 'adminLogin', ['555555']), c = ok(env, 'adminLogin', ['111111']);
  return { env, owner, gid, g: g.token, gMe: g.me, c: c.token };
}
const FORM = { lahir: '1995-04-02', jk: 'P', tinggi: '160', berat: '64,5', pinggang: 82, ptm: ['diabetes', 'ngawur'], alergi: ['telur'], hindari: 'Durian' };
const rows = env => env.sheet('AsesmenGizi').rows;
const col = (env, name) => rows(env)[0].indexOf(name);

test('dietisien: mati bawaan, semua pintu tertutup dan jawaban lama tetap', () => {
  const env = seededEnv(), owner = env.adminToken();
  const b = ok(env, 'getAdminBootstrap', [owner]);
  assert.equal(b.dietitians, null);
  assert.ok(b.members.every(m => !('dietitianId' in m)));
  assert.equal(ok(env, 'getClientBundle', [owner, 'PT-A']).asesmen, null);
  assert.equal(ok(env, 'getPortalMore', [env.memberToken(KEY_A)]).asesmen, null);
  no(env, 'saveDietitian', [owner, { name: 'Sinta' }], /belum menyala/);
  no(env, 'saveNutAssessment', [owner, 'PT-A', { data: FORM, consent: 'lisan' }], /belum menyala/);
  assert.ok(!env.sheet('AsesmenGizi'), 'sheet tidak dibuat');
});

test('dietisien: mematikan saklar menutup login dan token yang sudah ada', () => {
  const { env, g } = setup();
  ok(env, 'getAdminBootstrap', [g]);
  delete env.props.DIETISIEN_ENABLED;
  no(env, 'getAdminBootstrap', [g], /tidak aktif/);
  no(env, 'adminLogin', ['555555'], /PIN salah/);
});

test('dietisien: hanya klien yang ditetapkan, coach klien tetap', () => {
  const { env, owner, gid, g, gMe, c } = setup();
  assert.deepEqual([gMe.role, gMe.coachId, gMe.name], ['gizi', gid, 'Sinta Ayu']);
  const b = ok(env, 'getAdminBootstrap', [g]);
  assert.equal(b.me.role, 'gizi');
  assert.deepEqual(b.members.map(m => m.id), ['PT-A']);
  assert.equal(b.members[0].preferredCoachId, 'C-1');
  assert.ok(b.schedules.every(s => s.memberId === 'PT-A'));
  assert.equal(b.bell, null); assert.equal(b.passkey, null);
  assert.deepEqual(b.dietitians, [{ id: gid, name: 'Sinta Ayu' }]);
  const m = ok(env, 'getAdminMore', [g]);
  assert.equal(m.hub, null); assert.equal(m.revenue, null); assert.equal(m.finance.enabled, false); assert.deepEqual(m.transactionLog, []);
  assert.ok(Object.keys(m.memberVers).every(k => k === 'PT-A' || k === '*'));
  ok(env, 'getClientBundle', [g, 'PT-A']);
  no(env, 'getClientBundle', [g, 'PT-B'], /Klien tidak ditemukan/);
  // Coach tetap melihat semua kliennya.
  assert.equal(ok(env, 'getAdminBootstrap', [c]).members.length, b.members.length + 2);
  const d = ok(env, 'getAdminBootstrap', [owner]).dietitians[0];
  assert.deepEqual([d.hasPin, d.clients, d.aktif, d.title], [true, 1, true, 'S.Gz']);
});

test('dietisien: latihan, booking, uang dan pengaturan ditolak; daftar pintu lengkap', () => {
  const { env, g } = setup();
  for (const [fn, args] of [['saveWorkoutLog', ['PT-A', '2026-11-01', '', [], null]], ['saveMemberProgram', ['PT-A', []]], ['regenerateProgram', ['PT-A']], ['addSchedule', [{ memberId: 'PT-A' }]],
    ['getFinancePage', []], ['getBills', [{}]], ['addMember', [{}]], ['updateAppSettings', [{}]], ['setMemberDietitian', ['PT-B', 'x']], ['saveDietitian', [{ name: 'Budi' }]], ['getNotifCenter', []],
    ['saveClientNotes', ['PT-A', {}]], ['getCoachHub', []], ['getPasskeys', []]]) no(env, fn, [g, ...args], /Hanya pemilik/);
  assert.throws(() => env.call('getAdminBootstrap', g), /Hanya pemilik/, 'google.script.run tanpa gerbang');
  for (const n of L.ADMIN) { const r = env.call('_gateRules_', 'GIZI-1', n); if (r) assert.ok(/^(get|check)|Nutrition|Food|NutAssessment|NutPlan|NutMenu|NutSlides|NutSwap|NutCheckin|Measurement|Composition|Baseline|DietitianHours|Consult|Admin(Test)?Push/.test(n), n + ' tidak boleh untuk dietisien'); }
});

test('dietisien: nonaktif tidak bisa login, coach tidak bisa jadi dietisien dan sebaliknya', () => {
  const { env, owner, gid, g } = setup();
  ok(env, 'setDietitianActive', [owner, gid, false]);
  no(env, 'getAdminBootstrap', [g], /tidak aktif/);
  no(env, 'setMemberDietitian', [owner, 'PT-B', gid], /tidak aktif/);
  no(env, 'setMemberDietitian', [owner, 'PT-B', 'C-1'], /tidak ditemukan/);
  no(env, 'setMemberCoach', [owner, 'PT-B', gid, {}], /Coach tidak ditemukan/);
  ok(env, 'setMemberDietitian', [owner, 'PT-A', '']);
  no(env, 'saveDietitian', [owner, { name: 'X' }], /nama/);
  no(env, 'saveDietitian', [owner, { name: 'Budi', phone: '12' }], /Nomor/);
});

test('asesmen: diminta, klien mengisi dengan persetujuan, dietisien melengkapi, baris lama utuh', () => {
  const { env, g } = setup(), me = env.memberToken(KEY_A);
  assert.equal(ok(env, 'getPortalMore', [me]).asesmen, null);
  no(env, 'submitMyNutAssessment', [me, { data: FORM, consent: 'ya' }], /sudah diisi/);
  ok(env, 'requestNutAssessment', [g, 'PT-A', { ffq: true }]);
  const more = ok(env, 'getPortalMore', [me]), a = more.asesmen;
  assert.equal(more.todo[0].id, 'asesmen'); assert.match(more.todo[0].sub, /Sinta Ayu/);
  assert.equal(a.status, 'minta'); assert.equal(a.dietitian, 'Sinta Ayu'); assert.equal(a.def.ffq.groups.length, 15);
  assert.ok(!a.def.sections.some(s => s.staff) && !a.def.fields.some(f => f.k === 'rPagi'));
  no(env, 'submitMyNutAssessment', [me, { data: FORM }], /persetujuan/);
  no(env, 'submitMyNutAssessment', [me, { data: { ...FORM, berat: '' }, consent: 'ya' }], /berat badan/);
  no(env, 'submitMyNutAssessment', [me, { data: { ...FORM, berat: 900 }, consent: 'ya' }], /antara 20 dan 300/);
  ok(env, 'submitMyNutAssessment', [me, { data: { ...FORM, rPagi: 'Bubur', catatan: 'x' }, ffq: { sayur: '4', ngawur: '1', buah: '9' }, consent: 'ya' }]);
  assert.equal(ok(env, 'submitMyNutAssessment', [me, { data: FORM, consent: 'ya' }]).already, true);
  assert.equal(ok(env, 'getPortalMore', [me]).asesmen, null, 'kartu hilang');
  let cur = ok(env, 'getClientBundle', [g, 'PT-A']).asesmen.cur;
  assert.deepEqual([cur.status, cur.by, cur.consentHow], ['isi', 'klien', 'klien']);
  assert.deepEqual(cur.data.ptm, ['diabetes']); assert.equal(cur.data.berat, 64.5); assert.equal(cur.data.rPagi, undefined); assert.deepEqual(cur.ffq, { sayur: '4' });
  // Sebar ke profil dan ukuran.
  const n = ok(env, 'getClientNutrition', [g, 'PT-A']);
  assert.deepEqual([n.profile.tinggi, n.profile.jk, n.profile.birthDate, n.inputs.kg], [160, 'P', '1995-04-02', 64.5]);
  assert.ok(n.profile.pantangan.includes('telur'));
  const before = rows(env).length;
  const res = ok(env, 'saveNutAssessment', [g, 'PT-A', { data: { ...cur.data, rPagi: 'Nasi uduk' }, note: 'Rahasia', done: true }]);
  assert.equal(res.asesmen.cur.status, 'selesai'); assert.equal(res.asesmen.cur.id, cur.id); assert.equal(res.asesmen.cur.consentHow, 'klien'); assert.equal(res.asesmen.cur.byName, 'Sinta Ayu');
  assert.equal(rows(env).length, before + 1);
  assert.equal(rows(env)[2][col(env, 'Oleh')], 'klien', 'baris klien tidak ditimpa');
});

test('asesmen: pemilik mengisi sendiri untuk klien tanpa dietisien, persetujuan lisan wajib', () => {
  const { env, owner } = setup();
  no(env, 'saveNutAssessment', [owner, 'PT-B', { data: FORM }], /setuju/);
  no(env, 'saveNutAssessment', [owner, 'PT-B', { data: {}, consent: 'lisan' }], /minimal satu/);
  const a = ok(env, 'saveNutAssessment', [owner, 'PT-B', { data: FORM, consent: 'lisan', done: true }]).asesmen.cur;
  assert.deepEqual([a.by, a.consentHow, a.status], ['pemilik', 'lisan', 'selesai']);
  // Ubah tanpa "baru" = asesmen yang sama; dengan "baru" = asesmen kedua, yang lama masuk riwayat.
  const b = ok(env, 'saveNutAssessment', [owner, 'PT-B', { data: { ...FORM, kerja: 'Guru' } }]).asesmen;
  assert.equal(b.cur.id, a.id); assert.equal(b.cur.status, 'selesai');
  const c = ok(env, 'saveNutAssessment', [owner, 'PT-B', { data: { ...FORM, berat: 60 }, consent: 'lisan', baru: true }]).asesmen;
  assert.notEqual(c.cur.id, a.id); assert.equal(c.history.length, 1); assert.equal(c.history[0].data.kerja, 'Guru');
});

test('asesmen: alergi yang ditambah di profil lain waktu tidak hilang, tag kondisi tetap', () => {
  const { env, owner } = setup();
  ok(env, 'saveClientNutrition', [owner, 'PT-B', { pantangan: ['kacang'], kondisi: ['hamil'] }]);
  const p = ok(env, 'getClientBundle', [owner, 'PT-B']).asesmen.prefill;
  assert.deepEqual(p.data.alergi, ['kacang']);
  ok(env, 'saveNutAssessment', [owner, 'PT-B', { data: { alergi: ['kacang', 'telur'] }, consent: 'lisan' }]);
  ok(env, 'saveClientNutrition', [owner, 'PT-B', { pantangan: ['kacang', 'telur', 'susu'], kondisi: ['hamil'] }]);
  const n = ok(env, 'saveNutAssessment', [owner, 'PT-B', { data: { alergi: ['telur'] } }]).nutrition.profile;
  assert.deepEqual(n.pantangan.slice().sort(), ['susu', 'telur']); assert.deepEqual(n.kondisi, ['hamil']);
});

test('asesmen: "Tidak ada" tersimpan, sendirian, dan tidak masuk pantangan gizi', () => {
  const { env, owner } = setup();
  const save = data => ok(env, 'saveNutAssessment', [owner, 'PT-B', { data, consent: 'lisan' }]);
  let r = save({ ptm: ['tidak-ada'], alergi: ['tidak-ada'] });
  assert.deepEqual([r.asesmen.cur.data.ptm, r.asesmen.cur.data.alergi], [['tidak-ada'], ['tidak-ada']]);
  assert.ok(!JSON.stringify(r.nutrition || {}).includes('tidak-ada') && !JSON.stringify(env.sheet('MemberData').rows).includes('tidak-ada'));
  r = save({ alergi: ['tidak-ada', 'telur'] });
  assert.deepEqual(r.asesmen.cur.data.alergi, ['telur']);
  assert.ok(r.nutrition.profile.pantangan.includes('telur'));
});

test('asesmen: coach membaca semuanya tetapi tidak menulis; klien tidak pernah menerima catatan', () => {
  const { env, owner, c } = setup(), me = env.memberToken(KEY_A);
  ok(env, 'saveNutAssessment', [owner, 'PT-A', { data: FORM, note: 'Catatan rahasia', consent: 'lisan', done: true }]);
  assert.equal(ok(env, 'getClientBundle', [c, 'PT-A']).asesmen.cur.note, 'Catatan rahasia');
  no(env, 'saveNutAssessment', [c, 'PT-A', { data: FORM }], /Hanya pemilik/);
  no(env, 'requestNutAssessment', [c, 'PT-A'], /Hanya pemilik/);
  for (const fn of ['getPortalMore', 'getPortalBootstrap']) assert.ok(!JSON.stringify(post(env, fn, [me])).includes('rahasia'), fn);
});

test('asesmen: notifikasi hanya nama, tanpa jawaban', () => {
  const { env, owner } = setup(), me = env.memberToken(KEY_A);
  ok(env, 'requestNutAssessment', [owner, 'PT-A']);
  ok(env, 'submitMyNutAssessment', [me, { data: { ...FORM, menular: 'Hepatitis' }, consent: 'ya' }]);
  const sent = JSON.stringify(env.fetches);
  assert.match(sent, /asesmen gizi/);
  assert.ok(!/Hepatitis|64[.,]5|diabetes/i.test(sent));
});

test('dashboard dietisien: tiap tahap jadi tugas, hanya kliennya, tanpa jawaban kesehatan', () => {
  const { env, owner, g, c } = setup(), hub = () => ok(env, 'getAdminMore', [g]).gizi, steps = () => hub().todo.map(x => x.t), track = () => String(hub().langkah['PT-A']);
  assert.deepEqual(hub().todo.map(x => [x.id, x.t]), [['PT-A', 'belum']]);
  assert.deepEqual(JSON.parse(JSON.stringify(hub().stat)), { klien: 1, asesmen: 0, kirim: 0 });
  assert.equal(hub().me.name, 'Sinta Ayu'); assert.equal(hub().me.title, 'S.Gz');
  // Pemilik dan coach tidak menerima bagian ini.
  assert.equal(ok(env, 'getAdminMore', [owner]).gizi, undefined); assert.equal(ok(env, 'getAdminMore', [c]).gizi, undefined);

  ok(env, 'requestNutAssessment', [g, 'PT-A', {}]);
  assert.deepEqual(steps(), ['tunggu']); assert.equal(track(), '1,0,0');
  const m = env.memberToken(KEY_A);
  ok(env, 'submitMyNutAssessment', [m, { consent: 'ya', data: FORM }]);
  assert.deepEqual(steps(), ['isi']);
  assert.doesNotMatch(JSON.stringify(hub()), /diabetes|Durian|telur|64/, 'jawaban formulir tidak ikut');
  ok(env, 'saveNutAssessment', [g, 'PT-A', { consent: 'lisan', done: true, data: FORM }]);
  assert.deepEqual(steps(), ['rencana']);
  assert.equal(hub().stat.asesmen, 1);

  const W = [{ k: 'w1', n: 'Sarapan', j: '07:00', kal: 400 }], plan = k => ({ waktu: W, hari: [{ w1: { it: [['AP001', k]], alt: [], cat: '' } }], cat: '' });
  ok(env, 'saveNutPlan', [g, 'PT-A', 'menu', plan(150)]);
  assert.deepEqual(steps(), ['menu']); assert.equal(track(), '2,0,1');
  ok(env, 'saveNutPlan', [g, 'PT-A', 'menu-kirim', { isi: plan(150), sadar: true }]);
  assert.deepEqual(steps(), []); assert.equal(track(), '2,0,2');
  assert.equal(hub().stat.kirim, 1);
  // Klien lain yang belum ditetapkan tidak pernah muncul.
  ok(env, 'requestNutAssessment', [owner, 'PT-B', {}]);
  assert.ok(!hub().todo.some(x => x.id !== 'PT-A'));
});

test('dashboard dietisien: catatan makan 7 hari, hari tanpa masukan, tanpa klien lain', () => {
  const { env, owner, g } = setup(), today = env.call('_todayWib_'), ago = n => env.call('_addDaysIso_', today, -n);
  const log = (id, n, kal) => ok(env, 'logClientFood', [owner, id, { waktu: 'siang', custom: { nama: 'Nasi', kal }, jumlah: 1, tanggal: ago(n) }]);
  log('PT-A', 0, 500); log('PT-A', 0, 300); log('PT-A', 2, 1200); log('PT-B', 1, 900);
  const mk = () => ok(env, 'getAdminMore', [g]).gizi.makan;
  assert.equal(mk().length, 1);
  assert.equal(mk()[0].id, 'PT-A'); assert.deepEqual(mk()[0].hari, [null, null, null, null, 1200, null, 800]); assert.equal(mk()[0].baru, 2);
  ok(env, 'saveFoodFeedback', [g, 'PT-A', ago(2), { tanda: 'pas', catatan: '' }]);
  assert.equal(mk()[0].baru, 1);
});
