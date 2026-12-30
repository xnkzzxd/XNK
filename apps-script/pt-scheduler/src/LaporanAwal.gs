// =============================================================================
// Fase AU (T-3900): laporan data awal klien (docs/baseline/README.md).
//   - Titik awal, bukan progres: tiap isian = nilai PERTAMA pada atau sesudah tanggal mulai (kosong = sejak awal). Nilai yang
//     lebih baru hanya mengisi yang masih kosong. Kesehatan boleh memakai jawaban sebelum tanggal mulai bila sesudahnya tidak ada.
//   - Pembacanya klien. TIDAK PERNAH ikut: nomor HP, catatan privat coach / dietisien, tag kondisi dari coach, RPE.
//   - Klien baru bisa membukanya sesudah coach menyalakan "Tampilkan di aplikasi klien" (kolom Siap).
//   - Sheet `LaporanAwal` hanya menyimpan pilihan coach (satu baris per klien). Isinya selalu dihitung dari data, PDF dibuat di perangkat.
//   - Free / Starter: hanya data milik paket itu (tujuan, berat, lingkar badan, program); sisanya butuh care / nutrition / photos.
//   - Langkah berikutnya (kalori, program) = yang berlaku sekarang di aplikasi klien, supaya angkanya tidak pernah berbeda.
//   - Angka batas dan sumbernya: docs/baseline/README.md (ubah berdua).
// =============================================================================

const LA_SHEET = 'LaporanAwal';
const LA_HEADERS = ['ID', 'Member ID', 'Mulai', 'Pesan', 'Foto', 'Siap', 'Diubah Pada'];
const LA = {
  ukurHari: 14,        // ukur lagi tiap 2 minggu (Rules.md baris 7)
  turunPct: 5,         // target tahap pertama: 5 % berat awal (ACSM 2009: 3–5 % sudah menurunkan risiko kesehatan)
  bmiMin: 18.5, bmiMax: 22.9, bmiTurunMin: 23,
  pesanMax: 400, umurDewasa: 18
};
const LA_BMI_TEXT = {
  kurus: 'Di bawah rentang sehat untuk orang Asia (18,5–22,9).',
  normal: 'Di dalam rentang sehat untuk orang Asia (18,5–22,9).',
  lebih: 'Sedikit di atas rentang sehat untuk orang Asia (18,5–22,9).',
  obesitas1: 'Di atas rentang sehat untuk orang Asia (18,5–22,9).',
  obesitas2: 'Di atas rentang sehat untuk orang Asia (18,5–22,9).'
};
const LA_WHTR_TEXT = {
  baik: 'Di bawah setengah tinggi badan, sesuai anjuran.',
  waspada: 'Setengah tinggi badan atau lebih. Anjurannya di bawah itu.',
  tinggi: 'Jauh di atas setengah tinggi badan. Anjurannya di bawah itu.'
};
const LA_GOAL_TEXT = { turun: 'Turun lemak', naik: 'Naik otot', jaga: 'Jaga berat badan', recomp: 'Turun lemak sambil menjaga otot' };
const LA_LEVEL_TEXT = { 'pemula-banget': 'Baru mulai', pemula: 'Pemula', menengah: 'Menengah', lanjutan: 'Lanjutan' };

/** Murni: nilai pertama pada atau sesudah `mulai`. pts = [{d, v}] (d = yyyy-MM-dd). Tanggal sama: yang ditulis lebih dulu di daftar menang. */
function _laFirst_(pts, mulai) {
  let best = null;
  (pts || []).forEach(function(p) {
    if (!p || !p.d || p.v === '' || p.v == null || (Array.isArray(p.v) && !p.v.length)) return;
    if (mulai && p.d < mulai) return;
    if (!best || p.d < best.d) best = p;
  });
  return best ? { v: best.v, d: best.d } : null;
}
/** Murni: seperti _laFirst_, tetapi bila tidak ada sesudah `mulai`, pakai yang terakhir sebelumnya. */
function _laFirstOrLast_(pts, mulai) {
  const f = _laFirst_(pts, mulai);
  if (f || !mulai) return f;
  let last = null;
  (pts || []).forEach(function(p) { if (p && p.d && p.v !== '' && p.v != null && !(Array.isArray(p.v) && !p.v.length) && (!last || p.d >= last.d)) last = p; });
  return last ? { v: last.v, d: last.d } : null;
}

/** Murni: tanggal ukur berikutnya, kelipatan 14 hari dari tanggal awal, tidak pernah sudah lewat. */
function _laNextDate_(from, today) {
  if (!from) return _addDaysIso_(today, LA.ukurHari);
  const n = Math.max(1, Math.ceil(_nutDaysBetween_(from, today) / LA.ukurHari));
  return _addDaysIso_(from, n * LA.ukurHari);
}

/**
 * Murni: angka utama, artinya, dan target. v = { berat, pinggang, tinggi, umur, goal, risiko } (angka atau null).
 * Umur di bawah 18 atau penanda kehati-hatian: tanpa kategori BMI, rentang berat, atau target turun (batas dewasa tidak berlaku).
 */
function _laBody_(v) {
  const out = { bmi: null, whtr: null, rentang: null, target: null, targetPinggang: null };
  const dewasa = v.umur != null && v.umur >= LA.umurDewasa && !v.risiko;
  if (v.tinggi && v.berat && dewasa) {
    const b = _nutBmi_(v.berat, v.tinggi), m2 = Math.pow(v.tinggi / 100, 2);
    out.bmi = { v: b.value, arti: LA_BMI_TEXT[b.kategori] };
    out.rentang = { min: _nutRound_(LA.bmiMin * m2, 0), max: _nutRound_(LA.bmiMax * m2, 0) };
    if ((v.goal === 'turun' || v.goal === 'recomp') && b.value >= LA.bmiTurunMin) {
      // Target tahap pertama tidak pernah lebih rendah dari batas atas rentang sehat.
      out.target = { berat: _nutRound_(Math.max(v.berat * (1 - LA.turunPct / 100), out.rentang.max), 1) };
    }
  }
  if (v.tinggi && v.pinggang && dewasa) {
    const w = _nutWhtr_(v.pinggang, v.tinggi);
    out.whtr = { v: w.value, arti: LA_WHTR_TEXT[w.kategori] };
    if (w.kategori !== 'baik') out.targetPinggang = Math.ceil(v.tinggi / 2) - 1;
  }
  return out;
}

function _laSettings_(memberId) {
  const id = String(memberId).trim();
  const r = _sheetRowsMemo_(LA_SHEET).filter(function(x) { return String(x[1]).trim() === id; })[0];
  return { mulai: r ? _isoDateCell_(r[2]) : '', pesan: r ? String(r[3] || '') : '', foto: !!r && String(r[4]) === 'ya', siap: !!r && String(r[5]) === 'ya' };
}

/** Bagian getPortalMore.baseline: null = belum dibagikan. */
function _laForClient_(row) {
  return _laSettings_(row[0]).siap ? { siap: true } : null;
}

function _laOpts_(f, v) {
  const by = {};
  (f.opts || []).forEach(function(o) { by[o[0]] = o[1]; });
  return (Array.isArray(v) ? v : [v]).map(function(x) { return by[x] || ''; }).filter(String);
}

/** Data laporan satu klien. st = pilihan coach; admin = sertakan daftar yang belum ada. */
function _baselineFor_(row, st, admin) {
  const id = String(row[0]).trim(), today = _todayWib_(), mulai = st.mulai;
  const care = !_planFeatOff_('care'), nut = !_planFeatOff_('nutrition'), photos = !_planFeatOff_('photos');
  const entries = _readProgress_(id);
  // Asesmen dietisien: satu entri per asesmen (baris terbarunya = koreksi ikut), terlama dulu. Catatan privat tidak pernah disentuh.
  const ag = care && _giziOn_() ? _agAll_(id).filter(function(a) { return a.status !== 'minta'; }).reverse() : [];
  const agPts = function(k) { return ag.map(function(a) { return { d: a.date, v: a.data[k] }; }); };
  const asm = care ? _sheetRowsMemo_('Assessments').filter(function(r) { return String(r[1]).trim() === id; }) : [];
  const hs = care ? _sheetRowsMemo_('HealthScreening').filter(function(r) { return String(r[1]).trim() === id; }) : [];
  const asmPts = function(i) { return asm.map(function(r) { return { d: _isoDateCell_(r[2]), v: _careCell_(r[i]) }; }).filter(function(p) { return String(p.v).trim() !== ''; }); };
  const hsPts = function(i) { return hs.map(function(r) { return { d: _isoDateCell_(r[2]), v: String(_careCell_(r[i])).trim() }; }); };

  // ── Ukuran ──
  const ukuran = [], by = {};
  const add = function(key, label, unit, p) { if (!p) return; by[key] = p; ukuran.push({ key: key, label: label, unit: unit, v: Number(p.v), d: p.d }); };
  PROGRESS_MEASURES.forEach(function(m) {
    const extra = m.key === 'berat' || m.key === 'pinggang' ? agPts(m.key) : [];
    add(m.key, m.short, m.unit, _laFirst_(extra.concat(entries.map(function(e) { return { d: e.tanggal, v: e[m.key] }; })), mulai));
  });
  if (!by.lenganKanan && !by.lenganKiri) add('lengan', 'Lengan atas', 'cm', _laFirst_(agPts('lengan'), mulai));

  const prof = _nutProfileFrom_(row);
  const tgl = (by.berat || by.pinggang || ukuran[0] || {}).d || mulai || (ag[0] && ag[0].date) || (hs[0] && _isoDateCell_(hs[0][2])) || today;
  const tinggi = nut ? Number(prof.tinggi) || (_laFirstOrLast_(agPts('tinggi'), mulai) || {}).v || null : null;
  const umur = nut ? _nutAgeOf_(prof, today) : null;
  // Komposisi tubuh: angka timbangan pertama; belum ada = perkiraan dari berat dan pinggang awal (visceral tidak pernah diperkirakan).
  if (care) {
    const kr = _kompRows_(id, entries);
    const est = _kompEst_({ kg: by.berat && by.berat.v, waist: by.pinggang && by.pinggang.v, cm: tinggi, sex: prof.jk, age: umur, asia: _kompAsia_() });
    KOMP_KEYS.forEach(function(k) {
      // Massa lemak selalu dari catatan yang sama dengan lemak %, supaya kedua angka cocok; tanpa berat di hari itu: berat awal (jarak ≤ 31 hari).
      if (k.key === 'lemakKg' && by.lemak) {
        const same = kr.filter(function(e) { return e.d === by.lemak.d && e.lemak === by.lemak.v && e.lemakKg != null; })[0];
        const near = by.berat && Math.abs(_nutDaysBetween_(by.lemak.d, by.berat.d)) <= 31;
        const kg = same ? same.lemakKg : near ? _nutRound_(by.berat.v * by.lemak.v / 100, 1) : null;
        if (kg != null) { add(k.key, k.label, k.unit, { v: kg, d: by.lemak.d }); if (by.lemak.alat) ukuran[ukuran.length - 1].alat = by.lemak.alat; }
        return;
      }
      const p = _laFirst_(kr.map(function(e) { return { d: e.d, v: e[k.key] == null ? null : { n: e[k.key], alat: e.alat } }; }), mulai);
      if (p) { add(k.key, k.label, k.unit, { v: p.v.n, d: p.d }); if (p.v.alat) by[k.key].alat = ukuran[ukuran.length - 1].alat = _kompAlatLabel_(p.v.alat); }
      else if (est[k.key] != null) { add(k.key, k.label, k.unit, { v: est[k.key], d: tgl }); ukuran[ukuran.length - 1].est = true; by[k.key] = null; }
    });
  }
  const goal = nut && LA_GOAL_TEXT[prof.goal] ? prof.goal : '';
  const body = _laBody_({ berat: by.berat ? Number(by.berat.v) : null, pinggang: by.pinggang ? Number(by.pinggang.v) : null, tinggi: tinggi, umur: umur, goal: goal,
    risiko: prof.kondisi.length > 0 });
  // Sasaran yang ditetapkan dietisien / coach di Rencana gizi menang atas target hitungan.
  body.otomatis = true;
  const rg = nut && _giziOn_() ? _rgOf_(id) : null, sas = rg && rg.sasaran && rg.sasaran.isi;
  if (sas) {
    if (sas.berat || sas.lemak || sas.pinggang) body.otomatis = false;
    body.target = sas.berat || sas.lemak || sas.pinggang ? { berat: sas.berat || null, lemak: sas.lemak || null, tgl: sas.tgl || '' } : body.target;
    if (sas.pinggang) body.targetPinggang = sas.pinggang;
  }

  // ── Tes kebugaran dan level ──
  let tes = [], level = '';
  if (care) {
    const byTest = _fitnessByMember_(id);
    FITNESS_TESTS.forEach(function(t) {
      const p = _laFirst_(byTest[t.id].map(function(x) { return { d: x.tanggal, v: x.nilai }; }), mulai);
      if (p) tes.push({ id: t.id, label: t.label, unit: t.unit, v: p.v, d: p.d });
    });
    level = LA_LEVEL_TEXT[_pgProfileFrom_(row).level] || '';
  }

  // ── Kesehatan, kebiasaan, lab ──
  const sehat = [], biasa = [], lab = [], recall = [], ffq = [];
  const textOf = function(k) {
    const f = AG_FIELDS.filter(function(x) { return x.k === k; })[0], p = _laFirstOrLast_(agPts(k), mulai);
    if (!p) return null;
    return { label: f.label, v: f.opts ? _laOpts_(f, p.v) : f.t === 'num' ? Number(p.v) : String(p.v), unit: f.unit || '', d: p.d };
  };
  const push = function(list, x) { if (x && (typeof x.v === 'number' || x.v.length)) list.push(x); };
  let soal = [], soalTgl = '';
  if (care) {
    push(sehat, textOf('ptm')); push(sehat, textOf('menular')); push(sehat, textOf('sakitLain'));
    const oth = _laFirstOrLast_(hsPts(12), mulai), inj = _laFirstOrLast_(hsPts(10), mulai), med = _laFirstOrLast_(hsPts(11), mulai);
    if (oth) push(sehat, { label: 'Kondisi lain', v: oth.v, d: oth.d });
    if (inj) push(sehat, { label: 'Cedera atau operasi', v: inj.v, d: inj.d });
    const ob = textOf('obat');
    push(sehat, ob); if (med && !(ob && ob.v === med.v)) push(sehat, { label: ob ? 'Obat rutin (formulir kesehatan)' : 'Obat yang rutin diminum', v: med.v, d: med.d });
    const al = textOf('alergi');
    if (al) push(sehat, al);
    push(sehat, textOf('alergiLain')); push(sehat, textOf('hindari'));
    const f = _laFirstOrLast_(hs.map(function(r) { return { d: _isoDateCell_(r[2]), v: r }; }).filter(function(p) { return p.d; }).map(function(p) { return { d: p.d, v: { r: p.v } }; }), mulai);
    if (f) {
      soalTgl = f.d;
      soal = HEALTH_QUESTIONS.map(function(q, i) { return { q: q, ya: String(f.v.r[3 + i] || '').trim().toLowerCase().indexOf('ya') === 0 }; });
    }
    ['kerja', 'aktivitas'].forEach(function(k) { push(biasa, textOf(k)); });
    AG_FIELDS.forEach(function(x) { if (x.sec === 'biasa') push(biasa, textOf(x.k)); if (x.sec === 'recall') push(recall, textOf(x.k)); });
    // Lab dan tensi satu paket: semua angka dari pemeriksaan yang sama, tidak dicampur antar tanggal.
    const labKeys = AG_FIELDS.filter(function(x) { return x.sec === 'lab' && x.t === 'num'; });
    const L = _laFirstOrLast_(ag.filter(function(a) { return labKeys.some(function(x) { return a.data[x.k] !== undefined; }); }).map(function(a) { return { d: a.date, v: a }; }), mulai);
    if (L) {
      const d = L.v.data, at = d.labTgl || L.d;
      if (d.sistolik !== undefined && d.diastolik !== undefined) lab.push({ label: 'Tekanan darah', v: d.sistolik + '/' + d.diastolik, unit: 'mmHg', d: at });
      labKeys.forEach(function(x) {
        if (d[x.k] === undefined || ((x.k === 'sistolik' || x.k === 'diastolik') && lab[0] && lab[0].unit === 'mmHg' && lab[0].label === 'Tekanan darah')) return;
        lab.push({ label: x.label, v: Number(d[x.k]), unit: x.unit, d: at });
      });
    }
    const F = _laFirstOrLast_(ag.filter(function(a) { return Object.keys(a.ffq || {}).length; }).map(function(a) { return { d: a.date, v: a }; }), mulai);
    if (F) AG_FFQ_GROUPS.forEach(function(g) {
      const o = AG_FFQ_FREQ.filter(function(x) { return x[0] === String(F.v.ffq[g[0]]); })[0];
      if (o) ffq.push({ label: g[1], v: o[1], n: Number(o[0]) });
    });
  }
  // Alergi dari profil gizi (klien tanpa formulir dietisien). `kondisi` adalah tanda dari coach: tidak ikut.
  if (nut && !sehat.some(function(x) { return x.label === 'Alergi makanan'; })) {
    push(sehat, { label: 'Alergi makanan', v: _laOpts_(AG_FIELDS.filter(function(x) { return x.k === 'alergi'; })[0], prof.pantangan), d: '' });
  }

  // ── Langkah berikutnya: yang berlaku di aplikasi klien sekarang ──
  let gizi = null;
  if (nut && prof.aktif && _nutEnabled_()) {
    const t = _nutComputeFor_(row).target;
    if (t.ok) gizi = { kal: t.kal, protein: t.protein, lemak: t.lemak, karbo: t.karbo, serat: t.serat };
  }
  const prog = _programDays_(id).days.map(function(d) { return { hari: d.hari, n: d.items.length, gerakan: d.items.slice(0, 3).map(function(i) { return i.gerakan; }) }; });
  const pgHari = Number(_pgProfileFrom_(row).hari) || 0;

  let foto = [];
  if (photos) {
    const list = _readProgressPhotos_(id).slice().reverse();
    PROGRESS_SIDES.forEach(function(s) {
      const p = _laFirst_(list.filter(function(x) { return x.sisi === s; }).map(function(x) { return { d: x.tanggal, v: x.id }; }), mulai);
      if (p) foto.push({ id: p.v, sisi: s, d: p.d });
    });
  }
  const goalAsm = _laFirstOrLast_(asmPts(3), mulai);
  const out = {
    nama: String(row[1] || '').trim(), coach: String(row[11] || '').trim(), tanggal: tgl, hariIni: today,
    tujuan: String((goalAsm && goalAsm.v) || row[3] || '').trim(), goal: goal ? LA_GOAL_TEXT[goal] : '',
    profil: { umur: umur, tinggi: tinggi, jk: nut ? prof.jk : '' },
    ukuran: ukuran, tubuh: body, tes: tes, level: level,
    sehat: sehat, soal: soal, soalTgl: soalTgl, biasa: biasa, lab: lab, recall: recall, ffq: ffq,
    gizi: gizi, program: prog, hariLatihan: pgHari || prog.length, ukurLagi: _laNextDate_(tgl, today),
    pesan: st.pesan, foto: st.foto ? foto : []
  };
  if (admin) {
    const miss = [], need = function(ok, k, label) { if (!ok) miss.push({ k: k, label: label }); };
    need(by.berat, 'ukur', 'Berat badan'); need(by.pinggang, 'ukur', 'Lingkar pinggang');
    if (nut) { need(tinggi && prof.jk && umur != null, 'gizi', 'Tinggi, umur, jenis kelamin'); need(goal, 'gizi', 'Tujuan gizi'); }
    if (care) { need(by.lemak, 'ukur', 'Lemak tubuh dari timbangan'); need(tes.length, 'tes', 'Tes kebugaran'); need(soal.length, 'data', 'Form kesehatan'); }
    need(prog.length, 'program', 'Program latihan');
    out.kurang = miss;
    out.atur = { mulai: st.mulai, pesan: st.pesan, foto: st.foto, siap: st.siap, adaFoto: foto.length > 0 };
    out.dasar = !care;   // Free / Starter: laporan memakai data paket itu saja
  }
  return out;
}

/** Admin: data laporan awal satu klien + pilihan coach dan daftar yang belum ada (baca saja). */
function getMemberBaseline(token, memberId) {
  requireAdmin_(token);
  const row = _memberRowOrThrow_(memberId).row;
  return _plainJson_(_baselineFor_(row, _laSettings_(row[0]), true));
}

/** Admin: simpan pilihan laporan awal. Hanya kunci yang dikirim yang berubah: mulai, pesan, foto, siap. Menjawab laporan terbaru. */
function saveMemberBaseline(token, memberId, data) {
  requireAdmin_(token);
  data = data || {};
  const row = _memberRowOrThrow_(memberId).row, id = String(row[0]).trim();
  if (data.mulai !== undefined) {
    data.mulai = String(data.mulai || '').trim();
    if (data.mulai && (!_validDate_(data.mulai) || data.mulai < '2015-01-01')) throw new Error('Tanggal mulai tidak valid.');
    if (data.mulai > _todayWib_()) throw new Error('Tanggal mulai tidak boleh di masa depan.');
  }
  const pesan = data.pesan === undefined ? null : _careStr_(data.pesan, LA.pesanMax, 'Pesan');
  const st = _locked_(function() {
    const cur = _laSettings_(id);
    if (data.mulai !== undefined) cur.mulai = data.mulai;
    if (pesan !== null) cur.pesan = pesan;
    if (data.foto !== undefined) cur.foto = data.foto === true;
    if (data.siap !== undefined) cur.siap = data.siap === true;
    const fresh = !SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LA_SHEET);
    const sheet = getOrCreateSheet_(LA_SHEET, LA_HEADERS);
    if (fresh) sheet.getRange(1, 1, 1000, LA_HEADERS.length).setNumberFormat('@');
    const vals = [cur.mulai, cur.pesan, cur.foto ? 'ya' : '', cur.siap ? 'ya' : '', new Date().toISOString()];
    const rows = sheet.getDataRange().getValues();
    let n = 0;
    for (let i = 1; i < rows.length; i++) if (String(rows[i][1]).trim() === id) { n = i + 1; break; }
    if (n) sheet.getRange(n, 3, 1, vals.length).setNumberFormat('@').setValues([vals]);
    else _appendRow_(sheet, ['LA-' + Date.now() + '-' + Math.floor(Math.random() * 1000), id].concat(vals));
    return cur;
  });
  _bumpMember_(id);
  return _plainJson_(_baselineFor_(row, st, true));
}

/** Klien: laporan awal miliknya, hanya sesudah coach membagikannya. */
function getMyBaseline(memberToken) {
  const row = requireMember_(memberToken).row, st = _laSettings_(row[0]);
  if (!st.siap) throw new Error('Laporan awal belum tersedia.');
  return _plainJson_(_baselineFor_(row, st, false));
}
