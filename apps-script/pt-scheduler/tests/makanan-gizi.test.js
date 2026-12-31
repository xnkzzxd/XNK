'use strict';
// Fase AT gelombang 4 (T-3860…): makanan sendiri, penukar, aturan menu, tukar makanan dengan tanggapan, foto lewat WhatsApp.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');
const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const ok = (env, fn, args) => { const r = post(env, fn, args); assert.equal(r.ok, true, fn + ': ' + r.error); return r.data; };
const no = (env, fn, args, re) => { const r = post(env, fn, args); assert.equal(r.ok, false, fn + ' harus ditolak'); assert.match(r.error, re, fn); };
const W = [{ k: 'w1', n: 'Sarapan', j: '07:00', kal: 400 }, { k: 'w2', n: 'Makan siang', j: '12:30', kal: 600 }];
const plan = (it, alt) => ({ waktu: W, hari: [{ w1: { it: it || [['AP001', 150], ['CP061', 100]], alt: alt || [[['AP002', 200]]], cat: '' }, w2: { it: [['AP001', 200]], alt: [], cat: '' } }], cat: '' });
const BAR = { n: 'Granola rumah', g: 'Karbohidrat', takaran: '1 bungkus', gram: 40, kal: 180, p: 4, l: 6, k: 26, s: '3', na: '', gt: '8', a: ['kacang'], t: ['manis'] };

function setup() {
  const env = seededEnv();
  env.props.DIETISIEN_ENABLED = 'true';
  env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'], ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', '', true]]);
  env.sheet('MemberData').rows.filter(r => /^PT-/.test(r[0])).forEach(r => { r[10] = 'C-1'; });
  const owner = env.adminToken(), gid = ok(env, 'saveDietitian', [owner, { name: 'Sinta Ayu', title: 'S.Gz', phone: '081299990000' }]).id;
  ok(env, 'setCoachPin', [owner, gid, '555555']); ok(env, 'setCoachPin', [owner, 'C-1', '111111']); ok(env, 'setMemberDietitian', [owner, 'PT-A', gid]);
  ok(env, 'saveNutAssessment', [owner, 'PT-A', { consent: 'lisan', done: true, data: { lahir: '1991-04-02', jk: 'P', tinggi: 160, berat: 70, alergi: ['telur'], hindari: 'Jeroan, ikan lele' } }]);
  ok(env, 'saveClientNutrition', [owner, 'PT-A', { goal: 'turun', jk: 'P', tinggi: 160, pantangan: ['telur'] }]);
  return { env, owner, gid, g: ok(env, 'adminLogin', ['555555']).token, c: ok(env, 'adminLogin', ['111111']).token, m: env.memberToken(KEY_A) };
}
const send = (env, t, p) => ok(env, 'saveNutPlan', [t, 'PT-A', 'menu-kirim', { isi: p, sadar: true }]);

test('makanan sendiri: per porsi menjadi per 100 g, resep dihitung dari bahannya, hak ubah', () => {
  const { env, owner, g, c } = setup();
  const a = ok(env, 'saveNutFood', [g, '', BAR]), f = a.list.find(x => x.id === a.id);
  assert.deepEqual([f.kal, f.p, f.l, f.k, f.s, f.na, f.gt], [450, 10, 15, 65, 7.5, null, 20]); assert.deepEqual(f.por, [['1 bungkus', 40]]); assert.equal(f.milik, true);
  const r = ok(env, 'saveNutFood', [g, '', { n: 'Bubur granola', g: 'Makanan jadi', porsi: 2, bahan: [[a.id, 80], ['JR006', 200]] }]), x = r.list.find(y => y.id === r.id);
  assert.deepEqual(x.por, [['1 porsi', 140]]); assert.equal(Math.round(x.kal * 1.4), Math.round((450 * .8 + 61 * 2) / 2)); assert.ok(x.a.includes('kacang') && x.a.includes('susu')); assert.equal(x.lak, true);
  no(env, 'saveNutFood', [g, '', { n: 'Dobel', g: 'Makanan jadi', porsi: 1, bahan: [[r.id, 100]] }], /tidak bisa menjadi bahan/);
  no(env, 'saveNutFood', [g, '', Object.assign({}, BAR, { kal: 900 })], /lebih besar dari berat/);
  no(env, 'saveNutFood', [g, '', Object.assign({}, BAR, { n: '' })], /namanya/);
  no(env, 'saveNutFood', [g, a.id, { n: 'X', g: 'Karbohidrat', porsi: 1, bahan: [['AP001', 100]] }], /Jenis/);
  no(env, 'saveNutFood', [c, '', BAR], /Hanya pemilik|dietisien/);
  assert.equal(ok(env, 'getNutFoods', [c]).find(y => y.id === a.id).milik, false, 'coach hanya membaca');
  const o = ok(env, 'saveNutFood', [owner, '', Object.assign({}, BAR, { n: 'Milik pemilik' })]);
  no(env, 'saveNutFood', [g, o.id, null], /orang lain/);
  // Mengubah bahan mengubah resep dan rencana klien; menghapus tidak merusak rencana.
  send(env, g, plan([[r.id, 140]]));
  const n0 = ok(env, 'getMyNutrition', [env.memberToken(KEY_A)]);
  assert.equal(n0.menu.meals[0].items[0].n, 'Bubur granola'); assert.deepEqual(n0.rencana.makanan.map(y => y.id).sort(), [r.id, a.id].sort()); assert.equal(n0.rencana.makanan[0].isi, undefined);
  ok(env, 'saveNutFood', [g, a.id, Object.assign({}, BAR, { kal: 90 })]);
  assert.ok(ok(env, 'getMyNutrition', [env.memberToken(KEY_A)]).menu.meals[0].items[0].kal < n0.menu.meals[0].items[0].kal);
  ok(env, 'saveNutFood', [g, r.id, null]);
  assert.equal(ok(env, 'getMyNutrition', [env.memberToken(KEY_A)]).menu.meals[0].items[0].n, 'Bubur granola');
  assert.equal(ok(env, 'getNutFoods', [g]).find(y => y.id === r.id).off, true);
  const shop = ok(env, 'getMyShopping', [env.memberToken(KEY_A)]);
  assert.ok(JSON.stringify(shop).includes('Granola rumah') && !JSON.stringify(shop).includes('Bubur granola'), 'belanja = bahan resep');
});

test('mati: makanan sendiri tidak ada dan pintunya tertutup', () => {
  const { env, g, owner } = setup();
  const a = ok(env, 'saveNutFood', [g, '', BAR]);
  delete env.props.DIETISIEN_ENABLED;
  assert.equal(env.call('_nutF_', a.id), undefined);
  for (const [f, x] of [['getNutFoods', []], ['saveNutFood', ['', BAR]], ['replyNutSwap', ['PT-A', 'x', { ok: true }]]]) no(env, f, [owner, ...x], /./);
});

test('aturan menu: tersimpan tanpa bawaan, dipakai draf dan menu otomatis; nol berarti tidak pernah', () => {
  const { env, g, owner, m } = setup();
  let r = ok(env, 'saveNutPlan', [g, 'PT-A', 'aturan', { goreng: 0, santan: 0, asin: 0, lauk: 3, menu: 1 }]).rencana.menu;
  assert.deepEqual(j(r.aturan), { goreng: 0, santan: 0, asin: 0 });
  no(env, 'saveNutPlan', [g, 'PT-A', 'aturan', { goreng: 99 }], /Aturan/);
  no(env, 'saveNutPlan', [g, 'PT-B', 'aturan', { goreng: 1 }], /./);
  const F = env.ctx ? env.ctx.NUT_FOODS : null, tag = (id, t) => ((env.call('_nutF_', id) || {}).t || []).includes(t);
  for (let a = 0; a < 6; a++) {
    const d = ok(env, 'previewNutMenu', [g, 'PT-A', { waktu: W, n: 7, acak: a }]);
    d.hari.forEach(h => Object.values(h).forEach(x => x.it.forEach(i => { for (const t of ['goreng', 'santan', 'asin']) assert.ok(!tag(i[0], t), i[0] + ' ' + t); })));
  }
  ok(env, 'getMyNutrition', [m]).menu.meals.forEach(x => x.items.forEach(i => assert.ok(!tag(i.id, 'goreng') && !tag(i.id, 'santan'), i.n)));
  r = ok(env, 'saveNutPlan', [owner, 'PT-A', 'aturan', {}]).rencana.menu;
  assert.equal(r.aturan, null);
  assert.equal(env.call('_rmLimits_', null), null);
});

test('tukar: pilihan dietisien tanpa tanggapan, saran aplikasi menunggu, hanya yang ditawarkan, bisa dikembalikan', () => {
  const { env, g, c, m } = setup();
  send(env, g, plan());
  let n = ok(env, 'swapMyPlanFood', [m, 'w1', { alt: 0 }]);
  assert.equal(n.menu.meals[0].tukar, 'pilihan'); assert.equal(n.menu.meals[0].items[0].id, 'AP002'); assert.equal(n.menu.meals[0].asal[0].id, 'AP001');
  assert.equal(n.menu.totals.kal, n.menu.meals.reduce((s, x) => s + x.totals.kal, 0));
  n = ok(env, 'swapMyPlanFood', [m, 'w1', { asal: true }]);
  assert.equal(n.menu.meals[0].tukar, undefined);
  const off = ok(env, 'getMyPlanSwaps', [m, 'w1', 1]);
  assert.ok(off.length && off.length <= 3 && !off.some(x => x.id === 'CP061'));
  no(env, 'swapMyPlanFood', [m, 'w1', { i: 1, id: 'HR002' }], /tidak tersedia/);
  no(env, 'swapMyPlanFood', [m, 'w9', { alt: 0 }], /Waktu makan/);
  n = ok(env, 'swapMyPlanFood', [m, 'w1', { i: 1, id: off[0].id }]);
  assert.equal(n.menu.meals[0].tukar, 'aplikasi'); assert.equal(n.menu.meals[0].items[1].id, off[0].id); assert.equal(n.menu.meals[1].tukar, undefined);
  assert.equal(env.sheet('TukarMenu').rows.length, 2, 'satu baris per waktu makan');
  assert.ok(ok(env, 'getAdminMore', [g]).gizi.todo.some(x => x.t === 'tukar' && x.id === 'PT-A'));
  const t = ok(env, 'getClientBundle', [g, 'PT-A']).rencana.menu.tukar[0];
  assert.deepEqual([t.jenis, t.dari.length, t.jadi.length, t.jawab], ['aplikasi', 1, 1, '']);
  no(env, 'replyNutSwap', [g, 'PT-A', t.id, {}], /Tulis tanggapannya/); no(env, 'replyNutSwap', [g, 'PT-A', 'TK-x', { ok: true }], /sudah diubah/);
  const r = ok(env, 'replyNutSwap', [g, 'PT-A', t.id, { pesan: 'Lain kali pilih tempe.' }]).rencana.menu.tukar[0];
  assert.deepEqual([r.jawab, r.pesan], ['saran', 'Lain kali pilih tempe.']);
  assert.ok(!ok(env, 'getAdminMore', [g]).gizi.todo.some(x => x.t === 'tukar'));
  const s = ok(env, 'getMyNutrition', [m]).rencana.tukar;
  assert.equal(s.length, 1); assert.match(s[0].name, /Sinta/); assert.ok(!JSON.stringify(s).includes('GIZI-'));
  assert.equal(ok(env, 'getClientBundle', [c, 'PT-A']).rencana.menu.tukar.length, 1, 'coach ikut melihat');
  // Rencana diganti: tukaran lama tidak berlaku lagi.
  send(env, g, plan([['AP001', 100]]));
  assert.equal(ok(env, 'getMyNutrition', [m]).menu.meals[0].tukar, undefined);
});

test('tukar: pantangan, makanan yang dihindari dan aturan nol tidak pernah ditawarkan', () => {
  const { env, g, m } = setup();
  ok(env, 'saveNutPlan', [g, 'PT-A', 'aturan', { goreng: 0 }]);
  send(env, g, plan([['PN-H', 100], ['PN-K', 200], ['PN-B', 100]], []));
  const l = ok(env, 'getMyPlanSwaps', [m, 'w1', 0]);
  assert.ok(l.length > 5);
  l.forEach(x => { const f = env.call('_nutF_', x.id); assert.ok(!f.a.includes('telur') && !f.t.includes('goreng') && !/lele|hati|ampela|usus|babat/i.test(f.n), f.n); });
});

test('penukar: 1 penukar = kalori daftar Kemenkes, diisi makanan segolongan dengan kalori yang sama, tanpa menunggu tanggapan', () => {
  const { env, g, m } = setup();
  const kal = id => { const f = env.call('_nutF_', id); return [f.kal, f.p, f.l, f.k]; };
  assert.deepEqual(['PN-K', 'PN-H', 'PN-N', 'PN-B', 'PN-C', 'PN-F', 'PN-S', 'PN-M'].map(kal), [[175, 4, 0, 40], [95, 10, 6, 0], [80, 6, 3, 8], [25, 1, 0, 5], [50, 3, 0, 10], [40, 0, 0, 10], [130, 7, 7, 9], [45, 0, 5, 0]]);
  send(env, g, plan([['PN-K', 200], ['PN-N', 100]], []));
  let n = ok(env, 'getMyNutrition', [m]);
  assert.equal(n.menu.meals[0].totals.kal, 430); assert.ok(n.rencana.makanan.some(x => x.pn && x.id === 'PN-K'));
  const nasi = ok(env, 'getMyPlanSwaps', [m, 'w1', 0]).find(x => x.id === 'AP001');
  assert.ok(Math.abs(nasi.kal - 350) <= 10, String(nasi.kal));
  n = ok(env, 'swapMyPlanFood', [m, 'w1', { i: 0, id: 'AP001' }]);
  assert.equal(n.menu.meals[0].tukar, 'pilihan');
  // Diganti lagi: masih dari golongan yang sama, tetap bukan tukaran dari aplikasi.
  const o = ok(env, 'getMyPlanSwaps', [m, 'w1', 0]);
  assert.ok(o.length > 5);
  n = ok(env, 'swapMyPlanFood', [m, 'w1', { i: 0, id: o[0].id }]);
  assert.equal(n.menu.meals[0].tukar, 'pilihan');
  assert.ok(!ok(env, 'getAdminMore', [g]).gizi.todo.some(x => x.t === 'tukar'));
});

test('foto lewat WhatsApp: klien mendapat nama dan nomor dietisiennya saja, tidak saat dimatikan', () => {
  const { env, m, owner, gid } = setup();
  assert.deepEqual(j(ok(env, 'getMyNutrition', [m]).gizi), { name: 'Sinta Ayu', phone: ok(env, 'getAdminBootstrap', [owner]).dietitians.find(x => x.id === gid).phone });
  ok(env, 'setMemberDietitian', [owner, 'PT-A', '']);
  assert.equal(ok(env, 'getMyNutrition', [m]).gizi, undefined);
});

test('golongan penukar di browser (mfPnOf) sama dengan server (_pnOf_) untuk setiap makanan', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../parts/app/64-makanan-sendiri-dan-tukaran.part'), 'utf8');
  const fn = src.match(/ {2}function mfPnOf\(f\) \{[\s\S]*?\n {2}\}/)[0], mfPnOf = new Function(fn + '; return mfPnOf;')();
  const { env } = setup(), items = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../../foods/foods.min.json'), 'utf8')).items;
  assert.ok(items.length > 150);
  items.forEach(f => assert.equal(mfPnOf(f), env.call('_pnOf_', f), f.id + ' ' + f.n));
});
