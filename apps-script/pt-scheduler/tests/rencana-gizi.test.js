'use strict';
// Fase AT gelombang 2 (T-3840…): cara hitung per klien, sasaran, diagnosis, temuan dan slide yang dibagikan.
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');
const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
const ok = (env, fn, args) => { const r = post(env, fn, args); assert.equal(r.ok, true, fn + ': ' + r.error); return r.data; };
const no = (env, fn, args, re) => { const r = post(env, fn, args); assert.equal(r.ok, false, fn + ' harus ditolak'); assert.match(r.error, re, fn); };
const e0 = seededEnv();
const calc = (cfg, d) => j(e0.call('_rgCalc_', cfg, Object.assign({ sex: 'P', kg: 70, cm: 160, age: 35, goal: 'turun', sesi: 3, dasar: [], risiko: false }, d)));

test('tanpa pengaturan hasilnya sama persis dengan target bawaan', () => {
  for (const sex of ['L', 'P']) for (const kg of [42, 58, 72.4, 95, 120]) for (const cm of [150, 172]) for (const age of [16, 35, 70]) for (const goal of ['turun', 'naik', 'jaga', 'recomp']) for (const sesi of [0, 3, 5, 7]) for (const bf of [null, 24]) for (const adjust of [0, -125]) {
    const t = j(e0.call('_nutTarget_', { sex, kg, cm, age, goal, sessionsPerWeek: sesi, bodyFat: bf, risks: [], adjust }));
    const dasar = t.warnings.filter(w => w !== 'batasBawah');
    const r = calc(null, { sex, kg, cm, age, goal, sesi, lemak: bf, lemakBawaan: bf != null, dasar, risiko: dasar.length > 0, adjust });
    for (const k of ['bmr', 'tdee', 'kal', 'protein', 'lemak', 'karbo']) assert.equal(r[k], t[k], [k, sex, kg, cm, age, goal, sesi, bf, adjust].join(' '));
  }
});

test('rumus: angka tiap persamaan (Rules.md baris 18–22)', () => {
  const p = calc({}, { lemak: 30 }).pilihan;
  assert.equal(p.mifflin, 1364);        // 700 + 1000 − 175 − 161
  assert.equal(p.harris, Math.round(655.0955 + 9.5634 * 70 + 1.8496 * 160 - 4.6756 * 35));
  assert.equal(p.katch, Math.round(370 + 21.6 * 49));
  assert.equal(p.cunningham, 1578);     // 500 + 22 × 49
  assert.equal(p.bbi, 1350);            // BBI 54 kg × 25
  assert.equal(calc({}).pilihan.katch, null);
  assert.equal(e0.call('_rgBbi_', 'L', 158), 58);     // pria < 160 cm: tanpa potongan 10 %
  assert.equal(e0.call('_rgBbi_', 'L', 170), 63);
  const b = calc({ rumus: 'bbi', akt: { lv: 1 } }, { age: 45 });
  assert.equal(b.tdee, Math.round(1350 * 1.15));       // +20 % aktivitas, −5 % umur
  assert.equal(b.kal, Math.round(b.tdee - 1350 * 0.2));   // 70 kg > BBI + 10 %
  assert.equal(calc({ rumus: 'cunningham' }).butuh, 'lemak');
  assert.equal(calc({ rumus: 'ukur' }).butuh, 'ukur');
  assert.equal(calc({ rumus: 'ukur', ukur: 1500 }).bmr, 1500);
});

test('setiap langkah bisa diubah, dengan peringatan yang tepat', () => {
  const r = calc({ akt: { lv: 2 }, stres: 10, arah: { m: 'persen', v: -20 }, p: { m: 'gkg', v: 1.8 }, l: { m: 'persen', v: 30 } });
  assert.equal(r.tdee, Math.round(1364 * 1.55 * 1.1));
  assert.equal(r.kal, Math.round(r.tdee * 0.8));
  assert.equal(r.protein, 126); assert.equal(r.lemak, Math.round(r.kal * 0.3 / 9));
  assert.ok(Math.abs(r.makroKal - r.kal) <= 4); assert.deepEqual(r.warnings, []);
  assert.deepEqual(calc({ arah: { m: 'persen', v: -20 } }, { risiko: true }).warnings, ['defisitRisiko']);
  assert.deepEqual(calc({ arah: { m: 'kkal', v: -900 } }).warnings, ['dibawahBmr', 'dibawahLantai', 'defisitBesar']);
  assert.ok(calc({ k: { m: 'g', v: 20 } }).warnings.includes('makroBeda'));
  assert.ok(calc({ p: { m: 'g', v: 30 } }).warnings.includes('proteinRendah'));
  assert.throws(() => e0.call('_rgCfg_', { rumus: 'x' }), /Rumus/);
  assert.throws(() => e0.call('_rgCfg_', { arah: { m: 'persen', v: -90 } }), /antara/);
  assert.deepEqual(j(e0.call('_rgCfg_', { ukur: '1.450'.replace('.', ''), lemak: '24,5', stres: '0', p: { m: 'g', v: '' } })), { ukur: 1450, lemak: 24.5 });
});

function setup() {
  const env = seededEnv();
  env.props.DIETISIEN_ENABLED = 'true';
  env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'], ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', '', true]]);
  env.sheet('MemberData').rows.filter(r => /^PT-/.test(r[0])).forEach(r => { r[10] = 'C-1'; });
  const owner = env.adminToken(), gid = ok(env, 'saveDietitian', [owner, { name: 'Sinta Ayu', title: 'S.Gz' }]).id;
  ok(env, 'setCoachPin', [owner, gid, '555555']); ok(env, 'setCoachPin', [owner, 'C-1', '111111']); ok(env, 'setMemberDietitian', [owner, 'PT-A', gid]);
  ok(env, 'saveNutAssessment', [owner, 'PT-A', { consent: 'lisan', done: true, note: 'RAHASIA', data: { lahir: '1991-04-02', jk: 'P', tinggi: 160, berat: 70, pinggang: 84, lemak: 30, ptm: ['hipertensi'], alergi: ['telur'], sistolik: 138, diastolik: 88 }, ffq: { manis: '5', sayur: '2' } }]);
  ok(env, 'saveClientNutrition', [owner, 'PT-A', { goal: 'turun', jk: 'P', tinggi: 160 }]);
  return { env, owner, gid, g: ok(env, 'adminLogin', ['555555']).token, c: ok(env, 'adminLogin', ['111111']).token, m: env.memberToken(KEY_A) };
}
const setKg = (env, owner, kg) => ok(env, 'saveMemberMeasurement', [owner, 'PT-A', { tanggal: env.call('_todayWib_'), berat: kg }]);

test('mati: bagian kosong, target bawaan, pintu tertutup', () => {
  const { env, owner, m } = setup();
  ok(env, 'saveNutPlan', [owner, 'PT-A', 'hitung', { cfg: { arah: { m: 'persen', v: -5 } } }]);
  assert.equal(ok(env, 'getClientNutrition', [owner, 'PT-A']).target.custom, true);
  ok(env, 'shareNutSlides', [owner, 'PT-A', 'hasil', true]);
  delete env.props.DIETISIEN_ENABLED;
  env.call('_bumpMember_', '*');
  assert.equal(ok(env, 'getClientNutrition', [owner, 'PT-A']).target.custom, undefined);
  assert.equal(ok(env, 'getClientBundle', [owner, 'PT-A']).rencana, null);
  assert.equal(ok(env, 'getPortalMore', [m]).paparan, null);
  no(env, 'saveNutPlan', [owner, 'PT-A', 'temuan', ['x']], /belum menyala/);
});

test('target sendiri: dipakai di mana-mana, tetap saat berat berubah, lalu disarankan', () => {
  const { env, owner, g, m } = setup();
  const before = ok(env, 'getClientNutrition', [owner, 'PT-A']).target;
  const pv = ok(env, 'previewNutPlan', [g, 'PT-A', { arah: { m: 'persen', v: -20 } }]);
  assert.ok(pv.warnings.includes('defisitRisiko'));   // hipertensi di asesmen
  no(env, 'saveNutPlan', [g, 'PT-A', 'hitung', { cfg: { arah: { m: 'persen', v: -20 } } }], /peringatan/);
  const s = ok(env, 'saveNutPlan', [g, 'PT-A', 'hitung', { cfg: { arah: { m: 'persen', v: -20 } }, sadar: true }]);
  assert.equal(s.nutrition.target.kal, pv.kal); assert.notEqual(before.kal, pv.kal);
  assert.equal(s.rencana.hitungOleh.name, 'Sinta Ayu'); assert.equal(s.rencana.saran, null);
  assert.equal(ok(env, 'getPortalMore', [m]).nutrition.target.kal, pv.kal);
  assert.equal(j(env.call('_nutBulkCalories_'))[KEY_A] || j(env.call('_nutBulkCalories_'))['PT-A'], pv.kal);
  setKg(env, owner, 62);
  let b = ok(env, 'getClientBundle', [owner, 'PT-A']);
  assert.equal(b.nutrition.target.kal, pv.kal, 'target tetap');
  assert.ok(b.rencana.saran && b.rencana.saran.kal < pv.kal);
  const rej = ok(env, 'saveNutPlan', [owner, 'PT-A', 'saran', { terima: false }]);
  assert.equal(rej.rencana.saran, null); assert.equal(rej.nutrition.target.kal, pv.kal);
  setKg(env, owner, 55);
  b = ok(env, 'getClientBundle', [owner, 'PT-A']);
  const want = b.rencana.saran.kal;
  assert.equal(ok(env, 'saveNutPlan', [owner, 'PT-A', 'saran', { terima: true, sadar: true }]).nutrition.target.kal, want);
  assert.equal(ok(env, 'saveNutPlan', [owner, 'PT-A', 'hitung', null]).nutrition.target.custom, undefined);
  assert.equal(env.sheet('RencanaGizi').rows.length, 5, 'riwayat hanya ditambah');
});

test('saran ±125 kkal menggeser target sendiri, bukan kolom penyesuaian', () => {
  const { env, owner } = setup();
  const kal = ok(env, 'saveNutPlan', [owner, 'PT-A', 'hitung', { cfg: { arah: { m: 'persen', v: -5 } } }]).nutrition.target.kal;
  assert.equal(env.call('_rgShift_', 'PT-A', 125), true);
  env.call('_bumpMember_', 'PT-A');
  const n = ok(env, 'getClientNutrition', [owner, 'PT-A']);
  assert.equal(n.target.kal, kal + 125); assert.equal(n.target.adjust, 0);
  assert.equal(ok(env, 'getClientBundle', [owner, 'PT-A']).rencana.saran, null);
  assert.equal(env.call('_rgShift_', 'PT-B', 125), false);
});

test('hak tulis: coach hanya hitungan dan sasaran, dietisien hanya kliennya', () => {
  const { env, owner, g, c } = setup();
  ok(env, 'saveNutPlan', [c, 'PT-A', 'hitung', { cfg: { arah: { m: 'persen', v: -5 } } }]);
  ok(env, 'saveNutPlan', [c, 'PT-A', 'sasaran', { berat: 68, tgl: env.call('_addDaysIso_', env.call('_todayWib_'), 90) }]);
  no(env, 'saveNutPlan', [c, 'PT-A', 'temuan', ['x']], /dietisien/);
  no(env, 'saveNutPlan', [c, 'PT-A', 'diagnosis', {}], /dietisien/);
  assert.equal(post(env, 'shareNutSlides', [c, 'PT-A', 'hasil', true]).ok, false);
  assert.equal(post(env, 'saveNutPlan', [g, 'PT-B', 'temuan', ['x']]).ok, false);
  assert.equal(post(env, 'previewNutPlan', [g, 'PT-B', {}]).ok, false);
  ok(env, 'saveNutPlan', [owner, 'PT-A', 'temuan', ['a']]);
});

test('sasaran, temuan dan diagnosis: validasi dan perubahan', () => {
  const { env, owner, g } = setup(), t = env.call('_todayWib_'), day = n => env.call('_addDaysIso_', t, n);
  no(env, 'saveNutPlan', [g, 'PT-A', 'sasaran', { berat: 60, tgl: day(28) }], /kg per minggu/);
  no(env, 'saveNutPlan', [g, 'PT-A', 'sasaran', { berat: 60, tgl: t }], /tanggal target/);
  let r = ok(env, 'saveNutPlan', [g, 'PT-A', 'sasaran', { berat: '64,5', lemak: 26, tgl: day(100) }]).rencana;
  assert.deepEqual([r.sasaran.berat, r.sasaran.lemak, r.sasaran.tgl], [64.5, 26, day(100)]);
  assert.equal(ok(env, 'saveNutPlan', [g, 'PT-A', 'sasaran', {}]).rencana.sasaran, null);
  no(env, 'saveNutPlan', [g, 'PT-A', 'temuan', ['1', '2', '3', '4', '5', '6']], /paling banyak 5/);
  const d = { m: 'gula-lebih', sebab: ['sering minum manis'], tanda: ['IMT 27,3'], teks: 'Asupan gula berlebih …', awam: '' };
  no(env, 'saveNutPlan', [g, 'PT-A', 'diagnosis', Object.assign({}, d, { sebab: [] })], /penyebab/);
  r = ok(env, 'saveNutPlan', [g, 'PT-A', 'diagnosis', d]).rencana;
  assert.equal(r.diagnosis.length, 1); assert.equal(r.diagnosis[0].name, 'Sinta Ayu'); assert.match(r.diagnosis[0].awam, /minuman/);
  const id = r.diagnosis[0].id;
  r = ok(env, 'saveNutPlan', [g, 'PT-A', 'diagnosis', { id, selesai: true }]).rencana;
  assert.equal(r.diagnosis[0].selesai, t); assert.equal(r.slides.rencana.diag.length, 0);
  assert.equal(ok(env, 'saveNutPlan', [g, 'PT-A', 'diagnosis', { id, hapus: true }]).rencana.diagnosis.length, 0);
});

test('slide: klien hanya melihat salinan yang dibagikan, tanpa catatan privat dan kalimat diagnosis', () => {
  const { env, g, m, owner } = setup();
  ok(env, 'saveNutPlan', [g, 'PT-A', 'temuan', ['Minuman manis tiap hari']]);
  ok(env, 'saveNutPlan', [g, 'PT-A', 'diagnosis', { m: 'gula-lebih', sebab: ['minum manis'], tanda: ['x'], teks: 'KALIMAT-RESMI', awam: 'Gula masih tinggi.' }]);
  assert.equal(ok(env, 'getPortalMore', [m]).paparan, null);
  ok(env, 'shareNutSlides', [g, 'PT-A', 'hasil', true]);
  const s = ok(env, 'shareNutSlides', [g, 'PT-A', 'rencana', true]);
  assert.ok(s.rencana.bagi.hasil && s.rencana.bagi.rencana);
  let p = ok(env, 'getPortalMore', [m]).paparan;
  assert.deepEqual(p.map(x => x.jenis), ['hasil', 'rencana']);
  assert.ok(!/RAHASIA|KALIMAT-RESMI/.test(JSON.stringify(p)));
  assert.match(JSON.stringify(p), /Gula masih tinggi/); assert.equal(p[0].data.oleh, 'Sinta Ayu');
  const kal = p[1].data.hitung.kal;
  ok(env, 'saveNutPlan', [owner, 'PT-A', 'hitung', { cfg: { arah: { m: 'persen', v: 5 } } }]);
  assert.equal(ok(env, 'getPortalMore', [m]).paparan[1].data.hitung.kal, kal, 'salinan saat dibagikan');
  ok(env, 'shareNutSlides', [g, 'PT-A', 'rencana', false]);
  assert.deepEqual(ok(env, 'getPortalMore', [m]).paparan.map(x => x.jenis), ['hasil']);
});

test('gaya rencana gizi tidak menyentuh layar lain: tiap pemilih punya awalan sendiri', () => {
  // ".sm" tanpa awalan pernah merusak lingkaran profil di semua akun
  for (const f of ['41-dietisien.part', '42-rencana-gizi.part', '43-rencana-makan.part']) {
    const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../parts/theme', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]+)\{/g)) {
      if (m[1].includes('@')) continue;
      let depth = 0, one = '';
      const list = [];
      for (const ch of m[1]) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { list.push(one); one = ''; } else one += ch; }
      list.push(one);
      for (const s of list) assert.match(s, /\.(rg|rgs|rgc|rgd|rge|rgv|ag|gz|mg|mgp)(?![a-z0-9])|#|gizi-/, f + ': ' + s.trim());
    }
  }
});
