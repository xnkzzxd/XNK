// =============================================================================
// Fase AT gelombang 2 (T-3840): cara hitung gizi per klien, sasaran tubuh, diagnosis gizi, temuan, dan slide untuk klien.
//   - Hanya hidup bila DIETISIEN_ENABLED = 'true'. Klien tanpa pengaturan memakai hitungan bawaan (`_nutTarget_`), angka demi angka sama.
//   - Sheet `RencanaGizi` HANYA DITAMBAH: satu baris per simpan, kolom Bagian menentukan isinya (JSON). Baris terbaru per bagian = berlaku.
//     Bagian: hitung | sasaran | temuan | diagnosis | bagi-hasil | bagi-rencana | menu | menu-kirim (MenuGizi.gs). Isi kosong = kembali ke bawaan / tidak dibagikan.
//   - Target buatan sendiri TETAP saat berat berubah; aplikasi hanya menyarankan angka baru (`saran`), orang yang memutuskan.
//   - Klien hanya menerima salinan slide yang dibagikan (`_rgForClient_`): tanpa catatan privat dan tanpa kalimat diagnosis resmi.
//   - Setiap rumus dan batas ada sumbernya di docs/nutrition/Rules.md baris 18–24; ubah keduanya bersama.
// =============================================================================

const RG_SHEET = 'RencanaGizi';
const RG_HEADERS = ['ID', 'Member ID', 'Tanggal', 'Bagian', 'Isi', 'Oleh', 'Dibuat Pada'];
const RG_SLIDES = ['hasil', 'rencana'];
const RG = {
  aktivitas: [1.2, 1.375, 1.55, 1.725, 1.9],          // tingkat 0–4, dikalikan BMR
  aktivitasBbi: [0.10, 0.20, 0.30, 0.40, 0.50],       // PERKENI: ditambahkan ke kebutuhan basal
  bbiKkal: { P: 25, L: 30 }, bbiGemuk: -0.20, bbiKurus: 0.20,
  stresMax: 50, defisitMax: 25, defisitRisiko: 10, makroBeda: 5,
  saranKal: 50, lajuMax: 1                            // % berat badan per minggu
};
const RG_RUMUS = [
  { k: 'mifflin', n: 'Mifflin-St Jeor', d: 'Berat, tinggi, umur' },
  { k: 'harris', n: 'Harris-Benedict', d: 'Berat, tinggi, umur' },
  { k: 'katch', n: 'Katch-McArdle', d: 'Massa tanpa lemak', fat: true },
  { k: 'cunningham', n: 'Cunningham', d: 'Massa tanpa lemak', fat: true },
  { k: 'bbi', n: 'Berat ideal', d: '25 / 30 kkal per kg' },
  { k: 'ukur', n: 'Hasil ukur', d: 'Dari alat, isi sendiri' }
];

// Pilihan diagnosis gizi. Kata-kata sendiri (bukan daftar istilah berlisensi). `awam` = kalimat awal untuk slide klien.
const DG_MASALAH = [
  { k: 'energi-lebih', g: 'Asupan', n: 'Asupan energi berlebih', awam: 'Kalori yang masuk masih lebih banyak dari yang dipakai tubuh.' },
  { k: 'energi-kurang', g: 'Asupan', n: 'Asupan energi kurang', awam: 'Kalori yang masuk belum cukup untuk kebutuhan tubuh.' },
  { k: 'protein-kurang', g: 'Asupan', n: 'Asupan protein kurang', awam: 'Protein harian belum cukup untuk menjaga otot.' },
  { k: 'serat-kurang', g: 'Asupan', n: 'Asupan serat kurang', awam: 'Sayur, buah dan sumber serat lain masih kurang.' },
  { k: 'gula-lebih', g: 'Asupan', n: 'Asupan gula berlebih', awam: 'Gula dari minuman dan camilan masih terlalu banyak.' },
  { k: 'lemak-lebih', g: 'Asupan', n: 'Asupan lemak berlebih', awam: 'Lemak dari gorengan dan makanan bersantan masih terlalu banyak.' },
  { k: 'garam-lebih', g: 'Asupan', n: 'Asupan natrium berlebih', awam: 'Garam dari makanan asin dan olahan masih terlalu banyak.' },
  { k: 'cairan-kurang', g: 'Asupan', n: 'Asupan cairan kurang', awam: 'Air putih per hari belum cukup.' },
  { k: 'berat-lebih', g: 'Tubuh', n: 'Berat badan lebih atau obesitas', awam: 'Berat badan berada di atas rentang sehat untuk tinggi badan.' },
  { k: 'berat-kurang', g: 'Tubuh', n: 'Berat badan kurang', awam: 'Berat badan berada di bawah rentang sehat untuk tinggi badan.' },
  { k: 'lab-berubah', g: 'Tubuh', n: 'Nilai lab terkait gizi berubah', awam: 'Ada hasil lab yang perlu dibantu lewat pola makan.' },
  { k: 'tahu-kurang', g: 'Kebiasaan', n: 'Pengetahuan gizi kurang', awam: 'Porsi dan pilihan makanan yang pas belum banyak diketahui.' },
  { k: 'pola-acak', g: 'Kebiasaan', n: 'Pola makan tidak teratur', awam: 'Jam makan belum teratur, sehingga porsi sulit dijaga.' },
  { k: 'gerak-kurang', g: 'Kebiasaan', n: 'Aktivitas fisik kurang', awam: 'Gerak harian masih kurang untuk kebutuhan tubuh.' }
];
const DG_SEBAB = [['porsi', 'porsi makan besar'], ['manis', 'sering minum manis'], ['camilan', 'sering camilan tinggi kalori'], ['goreng', 'sering makan gorengan'], ['luar', 'sering makan di luar'],
  ['lewat', 'melewatkan waktu makan'], ['malam', 'makan larut malam'], ['sayur', 'jarang makan sayur dan buah'], ['takaran', 'belum tahu takaran porsi'], ['duduk', 'banyak duduk saat bekerja'],
  ['tidur', 'tidur kurang'], ['stres', 'makan saat stres'], ['sakit', 'kondisi penyakit atau obat'], ['waktu', 'jadwal kerja padat']];

function _rgOnOrThrow_() { if (!_giziOn_()) throw new Error('Fitur dietisien belum menyala.'); }
/** Penulis baris: 'pemilik', ID coach, atau ID dietisien. */
function _rgWho_() { return _scopeCoach_() || 'pemilik'; }

/** Baris terbaru per bagian untuk semua klien: { memberId: { bagian: {isi, tgl, by, at} } }. Fitur mati = kosong tanpa membaca sheet. */
function _rgAll_() {
  const out = {};
  if (!_giziOn_()) return out;
  _sheetRowsMemo_(RG_SHEET).forEach(function(r) {
    if (!r[0]) return;
    const id = String(r[1]).trim();
    let isi = null;
    try { isi = r[4] === '' ? null : JSON.parse(String(r[4])); } catch (e) { return; }   // baris rusak: baris sebelumnya tetap berlaku
    (out[id] || (out[id] = {}))[String(r[3])] = { isi: isi, tgl: _isoDateCell_(r[2]), by: String(r[5]), at: String(_careCell_(r[6])) };
  });
  return out;
}
function _rgOf_(memberId) { return _rgAll_()[String(memberId).trim()] || {}; }

/** Tulis satu baris (di dalam _locked_). isi null = kosongkan bagian itu. */
function _rgAppend_(memberId, bagian, isi) {
  const fresh = !SpreadsheetApp.getActiveSpreadsheet().getSheetByName(RG_SHEET), sheet = getOrCreateSheet_(RG_SHEET, RG_HEADERS);
  if (fresh) sheet.getRange(1, 1, 1000, RG_HEADERS.length).setNumberFormat('@');
  const s = isi == null ? '' : JSON.stringify(isi);
  if (s.length > 45000) throw new Error('Isinya terlalu panjang. Ringkas dulu.');
  _appendRow_(sheet, ['RG-' + Date.now() + '-' + Math.floor(Math.random() * 1000), String(memberId).trim(), _todayWib_(), bagian, s, _rgWho_(), new Date().toISOString()]);
}

/** Target buatan sendiri untuk `_nutTarget_` (null = hitungan bawaan). */
function _rgCustomOf_(parts) {
  const h = parts && parts.hitung;
  return h && h.isi && h.isi.hasil ? { hasil: h.isi.hasil, by: h.by, tgl: h.tgl } : null;
}

// ------------------------------------------------------------
// Hitungan (murni)
// ------------------------------------------------------------

/** Berat badan ideal, Broca yang dimodifikasi (PERKENI 2024): tanpa potongan 10 % untuk pria < 160 cm dan wanita < 150 cm. */
function _rgBbi_(sex, cm) {
  const v = Number(cm) - 100;
  return _nutRound_(v * (Number(cm) < (sex === 'L' ? 160 : 150) ? 1 : 0.9), 1);
}

/** Energi istirahat menurut semua rumus sekaligus; null = datanya belum ada. */
function _rgBmrs_(d) {
  const L = d.sex === 'L', kg = Number(d.kg), cm = Number(d.cm), age = Number(d.age), bf = Number(d.lemak), ffm = bf > 3 && bf < 60 ? kg * (1 - bf / 100) : null;
  return {
    mifflin: Math.round(10 * kg + 6.25 * cm - 5 * age + (L ? 5 : -161)),
    harris: Math.round(L ? 66.4730 + 13.7516 * kg + 5.0033 * cm - 6.7550 * age : 655.0955 + 9.5634 * kg + 1.8496 * cm - 4.6756 * age),
    katch: ffm ? Math.round(370 + 21.6 * ffm) : null,
    cunningham: ffm ? Math.round(500 + 22 * ffm) : null,
    bbi: Math.round(_rgBbi_(d.sex, cm) * RG.bbiKkal[d.sex]),
    ukur: Number(d.ukur) > 0 ? Math.round(Number(d.ukur)) : null
  };
}

/** Koreksi umur PERKENI untuk rumus berat ideal. */
function _rgUmurPct_(age) { return age >= 70 ? -0.20 : age >= 60 ? -0.10 : age >= 40 ? -0.05 : 0; }

/** Tingkat aktivitas bawaan (0–3) dari sesi latihan per minggu, sama dengan `_nutActivity_`. */
function _rgLevel_(sesi) { return RG.aktivitas.indexOf(_nutActivity_(sesi)); }

/**
 * Murni. cfg = pengaturan (kunci yang tidak ada = otomatis), d = { sex, kg, cm, age, goal, lemak, sesi, risiko: bool, dasar: [kode peringatan] }.
 * Mengembalikan setiap langkah dengan hasilnya + `warnings` yang harus disadari sebelum menyimpan.
 */
function _rgCalc_(cfg, d) {
  cfg = cfg || {};
  const sex = d.sex, kg = Number(d.kg), cm = Number(d.cm), age = Number(d.age), lemak = cfg.lemak || d.lemak || null;
  const bmrs = _rgBmrs_({ sex: sex, kg: kg, cm: cm, age: age, lemak: lemak, ukur: cfg.ukur });
  const rumus = cfg.rumus || (d.lemakBawaan ? 'katch' : 'mifflin'), bmr = bmrs[rumus], bbi = _rgBbi_(sex, cm);
  if (!bmr) return { ok: false, rumus: rumus, pilihan: bmrs, bbi: bbi, lemakPct: lemak, butuh: rumus === 'ukur' ? 'ukur' : 'lemak' };

  const saranLv = _rgLevel_(d.sesi), akt = cfg.akt || { lv: saranLv }, isBbi = rumus === 'bbi', stres = Number(cfg.stres) || 0;
  const faktor = akt.v ? Number(akt.v) : isBbi ? 1 + RG.aktivitasBbi[akt.lv] : RG.aktivitas[akt.lv];
  const umurPct = isBbi ? _rgUmurPct_(age) : 0;
  const tdee = Math.round(isBbi ? bmr * (faktor + umurPct + stres / 100) : bmr * faktor * (1 + stres / 100));

  let kal, arah = cfg.arah || null;
  if (arah) kal = Math.round(arah.m === 'kkal' ? tdee + arah.v : tdee * (1 + arah.v / 100));
  else if (isBbi) kal = Math.round(tdee + bmr * (kg > bbi * 1.1 ? RG.bbiGemuk : kg < bbi * 0.9 ? RG.bbiKurus : 0));
  else kal = _nutKal_(tdee, bmr, d.goal, sex, d.dasar || [], d.adjust).kal;

  const refKg = _nutRefKg_(kg, cm), gram = function(x, per) { return Math.round(x.m === 'g' ? x.v : x.m === 'gkg' ? x.v * kg : kal * x.v / 100 / per); };
  const protein = cfg.p ? gram(cfg.p, 4) : Math.round(Math.max(NUT.proteinKg[d.goal] * refKg, NUT.proteinMinKg * kg));
  const lem = cfg.l ? gram(cfg.l, 9) : Math.round(Math.max(NUT.lemakPct * kal / 9, NUT.lemakMinKg * kg));
  const karbo = cfg.k ? gram(cfg.k, 4) : Math.max(0, Math.round((kal - protein * 4 - lem * 9) / 4));
  const makroKal = protein * 4 + lem * 9 + karbo * 4, pct = function(g, per) { return kal > 0 ? Math.round(g * per / kal * 100) : 0; };

  const w = [], def = tdee > 0 ? (tdee - kal) / tdee * 100 : 0;
  if (kal < bmr) w.push('dibawahBmr');
  if (kal < NUT.floorKal[sex]) w.push('dibawahLantai');
  if (def > RG.defisitMax + 0.05) w.push('defisitBesar');
  else if (d.risiko && def > RG.defisitRisiko + 0.05) w.push('defisitRisiko');
  if (protein < Math.floor(NUT.proteinMinKg * kg)) w.push('proteinRendah');
  if (Math.abs(makroKal - kal) > kal * RG.makroBeda / 100) w.push('makroBeda');
  return {
    ok: true, rumus: rumus, pilihan: bmrs, bmr: bmr, bbi: bbi, kg: kg, lemakPct: lemak, umurPct: Math.round(umurPct * 100), saranLv: saranLv, lv: akt.v ? null : akt.lv, faktor: _nutRound_(faktor, 3), stres: stres,
    tdee: tdee, kal: kal, selisih: kal - tdee, pct: _nutRound_(-def, 1), protein: protein, lemak: lem, karbo: karbo, makroKal: makroKal,
    pctP: pct(protein, 4), pctL: pct(lem, 9), pctK: pct(karbo, 4), gkg: _nutRound_(protein / kg, 1), warnings: w
  };
}

/** Murni: pengaturan dari browser → bersih (galat Indonesia). */
function _rgCfg_(x) {
  x = x || {};
  const out = {}, num = function(v, lo, hi, label, dp) {
    const n = Number(String(v == null ? '' : v).replace(',', '.').trim() || NaN);
    if (!(n >= lo && n <= hi)) throw new Error(label + ' harus antara ' + String(lo).replace('.', ',') + ' dan ' + String(hi).replace('.', ',') + '.');
    return _nutRound_(n, dp == null ? 1 : dp);
  }, has = function(v) { return v !== undefined && v !== null && String(v).trim() !== ''; };
  if (has(x.rumus)) {
    if (!RG_RUMUS.some(function(r) { return r.k === x.rumus; })) throw new Error('Rumus tidak dikenal.');
    out.rumus = String(x.rumus);
  }
  if (has(x.ukur)) out.ukur = num(x.ukur, 500, 5000, 'Hasil ukur BMR', 0);
  if (has(x.lemak)) out.lemak = num(x.lemak, 4, 59, 'Lemak tubuh');
  if (x.akt && has(x.akt.v)) out.akt = { v: num(x.akt.v, 1, 2.5, 'Faktor aktivitas', 3) };
  else if (x.akt && has(x.akt.lv)) out.akt = { lv: num(x.akt.lv, 0, 4, 'Tingkat aktivitas', 0) };
  if (has(x.stres) && Number(x.stres) !== 0) out.stres = num(x.stres, 0, RG.stresMax, 'Faktor stres', 0);
  if (x.arah && has(x.arah.v)) out.arah = x.arah.m === 'kkal' ? { m: 'kkal', v: num(x.arah.v, -2000, 2000, 'Perubahan kalori', 0) } : { m: 'persen', v: num(x.arah.v, -60, 60, 'Perubahan kalori (%)') };
  [['p', 'Protein'], ['l', 'Lemak'], ['k', 'Karbo']].forEach(function(m) {
    const v = x[m[0]];
    if (!v || !has(v.v)) return;
    out[m[0]] = v.m === 'gkg' ? { m: 'gkg', v: num(v.v, 0.1, 12, m[1] + ' (g/kg)', 2) } : v.m === 'persen' ? { m: 'persen', v: num(v.v, 1, 90, m[1] + ' (%)') } : { m: 'g', v: num(v.v, 5, 1000, m[1] + ' (g)', 0) };
  });
  return out;
}

// ------------------------------------------------------------
// Data satu klien
// ------------------------------------------------------------

/** Masukan hitungan dari profil, ukuran, asesmen dan form kesehatan. ctx = { c: _nutComputeFor_, asm: asesmen terisi terbaru | null }. */
function _rgInput_(ctx) {
  const c = ctx.c, a = ctx.asm, sick = a ? (a.data.ptm || []).filter(function(x) { return x !== AG_NONE; }) : [], t = c.target;
  const dasar = (c.risks || []).slice(), age = _nutAgeOf_(c.profile, c.today);
  if (age != null && age < 18) dasar.push('usiaMuda');
  if (age != null && age > 65) dasar.push('usiaLanjut');
  if (t.bmi && t.bmi.value < 17.5) dasar.push('bmiRendah');
  return { sex: c.profile.jk, kg: c.inputs.kg, cm: c.profile.tinggi, age: age, goal: c.profile.goal, adjust: c.profile.adjust, sesi: c.inputs.sessionsPerWeek,
    lemakBawaan: c.inputs.bodyFat > 3 && c.inputs.bodyFat < 60, lemak: c.inputs.bodyFat || (a && a.data.lemak) || null, risiko: dasar.length > 0 || sick.length > 0, dasar: dasar };
}
function _rgCtx_(row, parts) {
  const list = _agAll_(row[0]).filter(function(a) { return a.status !== 'minta'; });
  return { row: row, id: String(row[0]).trim(), c: _nutComputeFor_(row), asm: list[0] || null, parts: parts || _rgOf_(row[0]) };
}

/** Fakta dari data klien untuk "Tanda" diagnosis (f) dan usulan "Temuan" untuk klien (t). Tanpa penilaian lab: angka apa adanya. */
function _rgFacts_(ctx) {
  const f = [], t = [], a = ctx.asm, d = a ? a.data : {}, q = a ? a.ffq || {} : {}, c = ctx.c, n = function(v) { return String(v).replace('.', ','); };
  const lvl = function(k) { return q[k] === undefined ? null : Number(q[k]); }, freq = function(k) { return AG_FFQ_FREQ[lvl(k)][1].toLowerCase(); };
  if (c.bmi) {
    f.push('IMT ' + n(c.bmi.value));
    if (c.bmi.kategori === 'kurus') t.push('Berat badan di bawah rentang normal (IMT ' + n(c.bmi.value) + ')');
    else if (c.bmi.kategori !== 'normal') t.push('Berat badan di atas rentang normal (IMT ' + n(c.bmi.value) + ')');
  }
  if (c.inputs.waist) f.push('Pinggang ' + n(c.inputs.waist) + ' cm');
  if (c.whtr && c.whtr.kategori !== 'baik') t.push('Lingkar pinggang lebih dari setengah tinggi badan');
  if (d.lemak) f.push('Lemak tubuh ' + n(d.lemak) + '%');
  if (d.sistolik && d.diastolik) f.push('Tensi ' + d.sistolik + '/' + d.diastolik);
  AG_FIELDS.forEach(function(x) { if (x.sec === 'lab' && x.t === 'num' && x.k !== 'sistolik' && x.k !== 'diastolik' && d[x.k] !== undefined) f.push(x.label + ' ' + n(d[x.k])); });
  [['manis', 'Minuman manis', 3], ['goreng', 'Gorengan', 3], ['cepat', 'Mi instan dan cepat saji', 3], ['olahan', 'Daging olahan', 3], ['kue', 'Kue dan camilan manis', 3]].forEach(function(x) {
    if (lvl(x[0]) != null && lvl(x[0]) >= x[2]) { f.push(x[1] + ' ' + freq(x[0])); t.push(x[1] + ' ' + freq(x[0])); }
  });
  [['sayur', 'Sayur'], ['buah', 'Buah']].forEach(function(x) { if (lvl(x[0]) != null && lvl(x[0]) < 4) { f.push(x[1] + ' ' + freq(x[0])); t.push(x[1] + ' belum setiap hari'); } });
  const sick = (d.ptm || []).filter(function(x) { return x !== AG_NONE; });
  if (sick.length) { const o = AG_FIELDS.filter(function(x) { return x.k === 'ptm'; })[0].opts; const s = sick.map(function(x) { return (o.filter(function(y) { return y[0] === x; })[0] || [x, x])[1].toLowerCase(); }).join(', '); f.push('Riwayat ' + s); t.push('Ada riwayat ' + s); }
  return { tanda: f, temuan: t };
}

/** Isi slide. Hanya data yang boleh dilihat klien: tanpa Catatan Privat, tanpa kalimat diagnosis resmi, tanpa nama rumus yang rumit. */
function _rgSlides_(ctx, names) {
  const c = ctx.c, a = ctx.asm, d = a ? a.data : {}, p = ctx.parts, t = c.target, cm = Number(c.profile.tinggi) || 0;
  const opt = function(k) { return AG_FIELDS.filter(function(f) { return f.k === k; })[0]; };
  const nm = function(k) { return (d[k] || []).filter(function(x) { return x !== AG_NONE; }).map(function(x) { return (opt(k).opts.filter(function(o) { return o[0] === x; })[0] || [x, x])[1]; }); };
  const none = function(k) { return (d[k] || []).indexOf(AG_NONE) !== -1; }, of = function(sec) { return AG_FIELDS.filter(function(f) { return f.sec === sec && f.t !== 'date' && d[f.k] !== undefined; }).map(function(f) { return { k: f.k, l: f.label, v: d[f.k], u: f.unit || '' }; }); };
  const kg = c.inputs.kg || d.berat || null, sas = p.sasaran && p.sasaran.isi, giz = _memberGiziOf_(ctx.row);
  const base = { nama: String(ctx.row[1] || '').trim(), oleh: names[giz] || '', umur: _nutAgeOf_(c.profile, c.today), jk: c.profile.jk, goal: c.profile.goal, kerja: d.kerja || '' };
  const hasil = !a ? null : Object.assign({}, base, {
    tgl: a.date,
    badan: { tinggi: cm || d.tinggi || null, berat: kg, bmi: c.bmi, pinggang: c.inputs.waist, whtr: c.whtr, lengan: d.lengan || null, rentang: cm ? [Math.ceil(18.5 * cm * cm / 1000) / 10, Math.floor(22.9 * cm * cm / 1000) / 10] : null },
    komp: d.lemak || d.otot || d.air ? { lemak: d.lemak || null, otot: d.otot || null, air: d.air || null, kg: kg } : null,
    sehat: { ptm: nm('ptm'), ptmNone: none('ptm'), alergi: nm('alergi').concat(d.alergiLain ? [d.alergiLain] : []), alergiNone: none('alergi'), lain: [d.menular, d.sakitLain].filter(String).filter(Boolean), obat: d.obat || '', hindari: d.hindari || '' },
    lab: of('lab'), labTgl: d.labTgl || '',
    ffq: AG_FFQ_GROUPS.filter(function(g) { return (a.ffq || {})[g[0]] !== undefined; }).map(function(g) { return { l: g[1], v: Number(a.ffq[g[0]]), t: AG_FFQ_FREQ[Number(a.ffq[g[0]])][1] }; }),
    biasa: of('biasa'), recall: of('recall'),
    temuan: (p.temuan && p.temuan.isi) || []
  });
  const rencana = !t.ok ? null : Object.assign({}, base, {
    tgl: c.today,
    diag: ((p.diagnosis && p.diagnosis.isi) || []).filter(function(x) { return !x.selesai; }).map(function(x) { return { k: x.m, n: (DG_MASALAH.filter(function(m) { return m.k === x.m; })[0] || { n: '' }).n, t: x.awam }; }),
    hitung: { bmr: t.bmr, tdee: t.tdee, kal: t.kal, protein: t.protein, lemak: t.lemak, karbo: t.karbo },
    menu: _mgSlide_(p),
    sasaran: sas ? Object.assign({ dari: { berat: kg, pinggang: c.inputs.waist, lemak: d.lemak || c.inputs.bodyFat || null } }, sas) : null
  });
  return { hasil: hasil, rencana: rencana };
}

function _rgNames_() {
  const n = { pemilik: 'Pemilik' };
  _giziAll_().forEach(function(g) { n[g.id] = g.name; });
  try { _readCoaches_().forEach(function(c) { n[c.id] = c.name; }); } catch (e) { /* nama coach hanya pelengkap */ }
  return n;
}

/** Bagian getClientBundle.rencana (panel). null = fitur mati. */
function _rgForAdmin_(row) {
  if (!_giziOn_()) return null;
  const ctx = _rgCtx_(row), p = ctx.parts, names = _rgNames_(), t = ctx.c.target, inp = _rgInput_(ctx), h = p.hitung, cfg = h && h.isi ? h.isi.cfg : null;
  const meta = function(x) { return x ? { tgl: x.tgl, by: x.by, name: names[x.by] || '' } : null; }, facts = _rgFacts_(ctx);
  let calc = null, saran = null;
  if (t.ok) {
    calc = _rgCalc_(cfg, inp);
    if (cfg && calc.ok && Math.abs(calc.kal - h.isi.hasil.kal) >= RG.saranKal && !(h.isi.tolak && Math.abs(calc.kal - h.isi.tolak) < RG.saranKal)) saran = { kal: calc.kal, protein: calc.protein, kg: calc.kg, dariKg: h.isi.hasil.kg, warnings: calc.warnings };
  }
  return {
    cfg: cfg, calc: calc, input: { sesi: inp.sesi, kg: inp.kg, lemak: inp.lemak, kerja: ctx.asm ? ctx.asm.data.kerja || '' : '', aktivitas: ctx.asm ? ctx.asm.data.aktivitas || '' : '', pinggang: ctx.c.inputs.waist },
    hitungOleh: meta(h), saran: saran,
    sasaran: p.sasaran && p.sasaran.isi || null, sasaranOleh: meta(p.sasaran && p.sasaran.isi ? p.sasaran : null),
    diagnosis: (p.diagnosis && p.diagnosis.isi || []).map(function(x) { return Object.assign({}, x, { name: names[x.by] || '' }); }),
    temuan: p.temuan && p.temuan.isi || [], fakta: facts,
    bagi: { hasil: p['bagi-hasil'] && p['bagi-hasil'].isi ? meta(p['bagi-hasil']) : null, rencana: p['bagi-rencana'] && p['bagi-rencana'].isi ? meta(p['bagi-rencana']) : null },
    slides: _rgSlides_(ctx, names), menu: _mgForAdmin_(ctx, names), pantau: _ptgForAdmin_(row, p, names), konsul: _kgForAdmin_(row),
    def: { rumus: RG_RUMUS, masalah: DG_MASALAH, sebab: DG_SEBAB, aktivitas: RG.aktivitas, aktivitasBbi: RG.aktivitasBbi }
  };
}

/** Bagian getPortalMore.paparan: slide yang sudah dibagikan, salinan saat dibagikan. null = tidak ada. */
function _rgForClient_(row) {
  const p = _rgOf_(row[0]), out = RG_SLIDES.filter(function(j) { return p['bagi-' + j] && p['bagi-' + j].isi; }).map(function(j) { const x = p['bagi-' + j]; return { jenis: j, tgl: x.tgl, data: x.isi }; });
  return out.length ? out : null;
}

function _rgFresh_(token, id) {
  const row = _memberRowOrThrow_(id).row;
  return { status: 'success', rencana: _rgForAdmin_(row), nutrition: getClientNutrition(token, id) };
}

// ------------------------------------------------------------
// Pintu
// ------------------------------------------------------------

/** Panel: hitung langkah demi langkah tanpa menyimpan. */
function previewNutPlan(token, memberId, cfg) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  const ctx = _rgCtx_(_memberRowOrThrow_(memberId).row);
  if (!ctx.c.target.ok) throw new Error('Lengkapi data gizi dulu: ' + ctx.c.target.missingLabels.join(', ') + '.');
  return _rgCalc_(_rgCfg_(cfg), _rgInput_(ctx));
}

/**
 * Panel: simpan satu bagian rencana. bagian = hitung | saran | sasaran | temuan | diagnosis | aturan | menu | menu-kirim.
 * Pemilik dan dietisien menulis semuanya; coach hanya hitung, saran, sasaran, dan menu bila kliennya punya dietisien (keputusan pemilik 2026-12-30).
 */
function saveNutPlan(token, memberId, bagian, data) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  bagian = String(bagian || '');
  const who = _rgWho_(), today = _todayWib_();
  if (who !== 'pemilik' && !_isGiziId_(who) && ['hitung', 'saran', 'sasaran', 'aturan', 'menu', 'menu-kirim', 'tujuan', 'cek'].indexOf(bagian) === -1) throw new Error('Bagian ini diisi oleh dietisien.');
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim();
  _locked_(function() {
    const parts = _rgOf_(id);
    if (bagian === 'hitung' || bagian === 'saran') {
      const old = parts.hitung && parts.hitung.isi;
      if (bagian === 'hitung' && !data) { if (old) _rgAppend_(id, 'hitung', null); return; }
      if (bagian === 'saran' && !old) throw new Error('Tidak ada saran untuk klien ini.');
      const ctx = _rgCtx_(m.row, parts);
      if (!ctx.c.target.ok) throw new Error('Lengkapi data gizi dulu: ' + ctx.c.target.missingLabels.join(', ') + '.');
      const cfg = bagian === 'saran' ? old.cfg : _rgCfg_(data.cfg), r = _rgCalc_(cfg, _rgInput_(ctx));
      if (!r.ok) throw new Error(r.butuh === 'ukur' ? 'Isi hasil ukur BMR dulu.' : 'Rumus ini memerlukan lemak tubuh (%).');
      if (bagian === 'saran' && !(data && data.terima === true)) { _rgAppend_(id, 'hitung', Object.assign({}, old, { tolak: r.kal })); return; }
      if (r.warnings.length && !(data && data.sadar === true)) throw new Error('Baca peringatannya dan centang dulu sebelum menyimpan.');
      cfg.rumus = r.rumus;
      if (!cfg.akt) cfg.akt = { lv: r.lv };   // dikunci: jumlah sesi yang naik turun tidak mengubah hitungan
      _rgAppend_(id, 'hitung', { cfg: cfg, hasil: { bmr: r.bmr, faktor: r.faktor, tdee: r.tdee, kal: r.kal, protein: r.protein, lemak: r.lemak, karbo: r.karbo, kg: r.kg } });
    } else if (bagian === 'sasaran') {
      const x = data || {}, out = {};
      [['berat', 30, 250, 'Target berat'], ['pinggang', 40, 200, 'Target pinggang'], ['lemak', 4, 59, 'Target lemak tubuh']].forEach(function(f) { const v = _parseMeasure_(typeof x[f[0]] === 'string' ? x[f[0]].trim() : x[f[0]], f[1], f[2], f[3]); if (v !== '') out[f[0]] = v; });
      const tgl = String(x.tgl == null ? '' : x.tgl).trim();
      if (!Object.keys(out).length) { if (parts.sasaran && parts.sasaran.isi) _rgAppend_(id, 'sasaran', null); return; }
      if (!_validDate_(tgl) || tgl <= today || tgl > _addDaysIso_(today, 730)) throw new Error('Pilih tanggal target, paling lama 2 tahun dari sekarang.');
      const kg = _nutComputeFor_(m.row).inputs.kg;
      out.tgl = tgl; out.mulai = today;
      if (out.berat && kg && !(data && data.sadar === true)) {
        const laju = Math.abs(out.berat - kg) / (_nutDaysBetween_(today, tgl) / 7);
        if (laju > kg * RG.lajuMax / 100 + 0.005) throw new Error('Target ini berarti ' + String(_nutRound_(laju, 1)).replace('.', ',') + ' kg per minggu, lebih dari 1% berat badan. Mundurkan tanggalnya atau centang peringatannya.');
      }
      _rgAppend_(id, 'sasaran', out);
    } else if (bagian === 'temuan') {
      const list = (Array.isArray(data) ? data : []).map(function(x) { return _careStr_(x, 140, 'Temuan'); }).filter(Boolean);
      if (list.length > 5) throw new Error('Temuan paling banyak 5.');
      _rgAppend_(id, 'temuan', list.length ? list : null);
    } else if (bagian === 'diagnosis') {
      _rgAppend_(id, 'diagnosis', _rgDiag_(data, (parts.diagnosis && parts.diagnosis.isi) || [], who, today));
    } else if (bagian === 'aturan') {
      if (!_mgMay_(m.row)) throw new Error('Aturan menu hanya untuk klien yang punya dietisien.');
      _rgAppend_(id, 'aturan', _rmClean_(data));
    } else if (bagian === 'tujuan' || bagian === 'cek') _ptgSave_(id, m.row, bagian, data, parts);
    else if (bagian === 'menu' || bagian === 'menu-kirim') _mgSave_(id, m.row, bagian, data);
    else throw new Error('Bagian tidak dikenal.');
  });
  _bumpMember_(id);
  return _rgFresh_(token, id);
}

/** Murni: ubah daftar diagnosis. x = {id?, m, sebab, tanda, teks, awam} | {id, selesai: bool} | {id, hapus: true}. */
function _rgDiag_(x, list, who, today) {
  x = x || {};
  const out = list.slice(), at = out.map(function(d) { return d.id; }).indexOf(String(x.id || ''));
  if (x.id && at === -1) throw new Error('Diagnosis tidak ditemukan.');
  if (x.hapus === true && at !== -1) { out.splice(at, 1); return out.length ? out : null; }
  if (x.selesai !== undefined && at !== -1) { out[at] = Object.assign({}, out[at], { selesai: x.selesai ? today : '' }); return out; }
  const p = DG_MASALAH.filter(function(d) { return d.k === x.m; })[0];
  if (!p) throw new Error('Pilih masalah gizinya.');
  const arr = function(v, n, max, label) { return (Array.isArray(v) ? v : []).map(function(s) { return _careStr_(s, max, label); }).filter(function(s, i, a) { return s && a.indexOf(s) === i; }).slice(0, n); };
  const sebab = arr(x.sebab, 6, 80, 'Penyebab'), tanda = arr(x.tanda, 10, 80, 'Tanda'), teks = _careStr_(x.teks, 600, 'Kalimat diagnosis'), awam = _careStr_(x.awam, 240, 'Kalimat untuk klien') || p.awam;
  if (!sebab.length) throw new Error('Pilih minimal satu penyebab.');
  if (!tanda.length) throw new Error('Pilih minimal satu tanda.');
  if (!teks) throw new Error('Kalimat diagnosis tidak boleh kosong.');
  const d = { id: at === -1 ? 'DG-' + Date.now() + '-' + Math.floor(Math.random() * 1000) : out[at].id, tgl: at === -1 ? today : out[at].tgl, by: who, m: p.k, sebab: sebab, tanda: tanda, teks: teks, awam: awam, selesai: at === -1 ? '' : out[at].selesai || '' };
  if (at === -1) { if (out.length >= 20) throw new Error('Diagnosis paling banyak 20.'); out.unshift(d); } else out[at] = d;
  return out;
}

/** Pemilik / dietisien: bagikan slide ke klien (salinan isi saat ini) atau tarik kembali. jenis = hasil | rencana. */
function shareNutSlides(token, memberId, jenis, on) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  jenis = String(jenis || '');
  if (RG_SLIDES.indexOf(jenis) === -1) throw new Error('Slide tidak dikenal.');
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim();
  const isi = on === true ? _rgSlides_(_rgCtx_(m.row), _rgNames_())[jenis] : null;
  if (on === true && !isi) throw new Error(jenis === 'hasil' ? 'Isi asesmen dulu sebelum membagikan.' : 'Lengkapi data gizi dulu sebelum membagikan.');
  _locked_(function() { _rgAppend_(id, 'bagi-' + jenis, isi); });
  _bumpMember_(id);
  return _rgFresh_(token, id);
}

/** Saran ±125 kkal yang disetujui untuk klien dengan target sendiri: geser target itu, bukan kolom penyesuaian (di dalam _locked_). true = sudah ditangani. */
function _rgShift_(memberId, delta) {
  const h = _rgOf_(memberId).hitung;
  if (!h || !h.isi || !h.isi.hasil) return false;
  const r = Object.assign({}, h.isi.hasil), cfg = Object.assign({}, h.isi.cfg);
  r.kal += delta; r.karbo = Math.max(0, r.karbo + Math.round(delta / 4));
  cfg.arah = { m: 'kkal', v: r.kal - r.tdee };
  if (cfg.k) cfg.k = { m: 'g', v: r.karbo };
  _rgAppend_(memberId, 'hitung', { cfg: cfg, hasil: r });
  return true;
}
