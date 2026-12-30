// =============================================================================
// Fase AT (T-3822): formulir asesmen gizi.
//   - Klien mengisi bagian dasarnya di portal (sesudah mencentang persetujuan), lalu dietisien atau pemilik melengkapi.
//     Pemilik juga boleh mengisi semuanya sendiri untuk klien mana pun, dengan atau tanpa dietisien.
//   - Sheet `AsesmenGizi` HANYA DITAMBAH: setiap simpan = baris baru dengan "Asesmen ID" yang sama. Baris terbaru = isi sekarang,
//     baris pertama = data awal (dipakai laporan data awal klien). Jangan pernah menimpa atau menghapus baris lama.
//   - "Catatan Privat" tidak pernah dikirim ke klien. Coach klien membaca semuanya (keputusan pemilik 2026-12-30), tidak menulis.
//   - Berat dan pinggang juga masuk ke Progress; tinggi, jenis kelamin, tanggal lahir dan alergi masuk ke profil gizi.
//   - Kolom baru: tambahkan ke AG_FIELDS (kolom sheet dibuat sendiri menurut `col`).
// =============================================================================

const AG_SHEET = 'AsesmenGizi';
const AG_BASE = ['ID', 'Asesmen ID', 'Member ID', 'Tanggal', 'Status', 'Oleh', 'Persetujuan', 'Persetujuan Cara', 'Minta Frekuensi', 'Dibuat Pada'];
const AG_FFQ_COL = 'Frekuensi Makan', AG_NOTE_COL = 'Catatan Privat';

// Jawaban "Tidak ada" (ditanya dan tidak punya) berbeda dari kosong (belum ditanya). Tidak pernah masuk ke profil gizi.
const AG_NONE = 'tidak-ada';

const AG_SECTIONS = [
  { k: 'diri', label: 'Data diri' },
  { k: 'badan', label: 'Ukuran badan' },
  { k: 'sehat', label: 'Kesehatan dan pantangan' },
  { k: 'lab', label: 'Tensi dan lab', opt: true },
  { k: 'ffq', label: 'Frekuensi makan', opt: true },
  { k: 'biasa', label: 'Kebiasaan makan', staff: true },
  { k: 'recall', label: 'Makan 24 jam terakhir', staff: true }
];
// t: num | text | area | date | sel | multi. req = wajib bagi klien. Bagian `staff` tidak dikirim ke klien.
const AG_FIELDS = [
  { k: 'lahir', sec: 'diri', col: 'Tanggal Lahir', label: 'Tanggal lahir', t: 'date', req: true },
  { k: 'jk', sec: 'diri', col: 'Jenis Kelamin', label: 'Jenis kelamin', t: 'sel', opts: [['P', 'Perempuan'], ['L', 'Laki-laki']], req: true },
  { k: 'kerja', sec: 'diri', col: 'Pekerjaan', label: 'Pekerjaan', t: 'text', max: 100 },
  { k: 'aktivitas', sec: 'diri', col: 'Aktivitas Harian', label: 'Aktivitas di luar pekerjaan', t: 'area', max: 500 },
  { k: 'tinggi', sec: 'badan', col: 'Tinggi (cm)', label: 'Tinggi badan', t: 'num', min: 100, max: 230, unit: 'cm', req: true },
  { k: 'berat', sec: 'badan', col: 'Berat (kg)', label: 'Berat badan', t: 'num', min: 20, max: 300, unit: 'kg', req: true },
  { k: 'pinggang', sec: 'badan', col: 'Lingkar Pinggang (cm)', label: 'Lingkar pinggang', t: 'num', min: 30, max: 250, unit: 'cm' },
  { k: 'lengan', sec: 'badan', col: 'Lingkar Lengan Atas (cm)', label: 'Lingkar lengan atas', t: 'num', min: 10, max: 80, unit: 'cm' },
  { k: 'lemak', sec: 'badan', col: 'Lemak Tubuh (%)', label: 'Lemak tubuh', t: 'num', min: 2, max: 75, unit: '%' },
  { k: 'otot', sec: 'badan', col: 'Otot (%)', label: 'Otot', t: 'num', min: 5, max: 90, unit: '%' },
  { k: 'air', sec: 'badan', col: 'Air (%)', label: 'Air tubuh', t: 'num', min: 20, max: 80, unit: '%' },
  { k: 'ptm', sec: 'sehat', col: 'Penyakit Tidak Menular', label: 'Penyakit yang pernah atau sedang dialami', t: 'multi',
    opts: [['diabetes', 'Diabetes'], ['hipertensi', 'Tekanan darah tinggi'], ['kolesterol', 'Kolesterol tinggi'], ['asam-urat', 'Asam urat'], ['jantung', 'Penyakit jantung'], ['stroke', 'Stroke'], ['ginjal', 'Penyakit ginjal'], ['kanker', 'Kanker'], [AG_NONE, 'Tidak ada']] },
  { k: 'menular', sec: 'sehat', col: 'Penyakit Menular', label: 'Penyakit menular (misalnya TBC, hepatitis)', t: 'text', max: 300 },
  { k: 'sakitLain', sec: 'sehat', col: 'Riwayat Lain', label: 'Riwayat penyakit lain atau operasi', t: 'area', max: 500 },
  { k: 'obat', sec: 'sehat', col: 'Obat Rutin', label: 'Obat yang rutin diminum', t: 'text', max: 300 },
  { k: 'alergi', sec: 'sehat', col: 'Alergi Makanan', label: 'Alergi makanan', t: 'multi',
    opts: [['telur', 'Telur'], ['seafood', 'Seafood'], ['kacang', 'Kacang'], ['susu', 'Susu'], ['laktosa', 'Laktosa'], [AG_NONE, 'Tidak ada']] },
  { k: 'alergiLain', sec: 'sehat', col: 'Alergi Lain', label: 'Alergi lain', t: 'text', max: 300 },
  { k: 'hindari', sec: 'sehat', col: 'Makanan Dihindari', label: 'Makanan yang dipantang atau dihindari', t: 'area', max: 500 },
  { k: 'labTgl', sec: 'lab', col: 'Tanggal Lab', label: 'Tanggal periksa', t: 'date' },
  { k: 'sistolik', sec: 'lab', col: 'Sistolik (mmHg)', label: 'Tensi atas (sistolik)', t: 'num', min: 60, max: 260, unit: 'mmHg' },
  { k: 'diastolik', sec: 'lab', col: 'Diastolik (mmHg)', label: 'Tensi bawah (diastolik)', t: 'num', min: 30, max: 160, unit: 'mmHg' },
  { k: 'gdp', sec: 'lab', col: 'Gula Puasa (mg/dL)', label: 'Gula darah puasa', t: 'num', min: 20, max: 800, unit: 'mg/dL' },
  { k: 'gds', sec: 'lab', col: 'Gula Sewaktu (mg/dL)', label: 'Gula darah sewaktu', t: 'num', min: 20, max: 1000, unit: 'mg/dL' },
  { k: 'kolTotal', sec: 'lab', col: 'Kolesterol Total (mg/dL)', label: 'Kolesterol total', t: 'num', min: 50, max: 800, unit: 'mg/dL' },
  { k: 'ldl', sec: 'lab', col: 'LDL (mg/dL)', label: 'LDL', t: 'num', min: 10, max: 600, unit: 'mg/dL' },
  { k: 'hdl', sec: 'lab', col: 'HDL (mg/dL)', label: 'HDL', t: 'num', min: 5, max: 200, unit: 'mg/dL' },
  { k: 'tg', sec: 'lab', col: 'Trigliserida (mg/dL)', label: 'Trigliserida', t: 'num', min: 20, max: 5000, unit: 'mg/dL' },
  { k: 'urat', sec: 'lab', col: 'Asam Urat (mg/dL)', label: 'Asam urat', t: 'num', min: 1, max: 25, unit: 'mg/dL' },
  { k: 'jamMakan', sec: 'biasa', col: 'Jam Makan', label: 'Jam makan sehari-hari', t: 'text', max: 200 },
  { k: 'camilan', sec: 'biasa', col: 'Camilan', label: 'Camilan', t: 'text', max: 300 },
  { k: 'makanLuar', sec: 'biasa', col: 'Makan di Luar', label: 'Makan di luar atau pesan antar', t: 'text', max: 200 },
  { k: 'minumAir', sec: 'biasa', col: 'Air Putih', label: 'Air putih per hari', t: 'text', max: 100 },
  { k: 'minumManis', sec: 'biasa', col: 'Kopi dan Minuman Manis', label: 'Kopi, teh dan minuman manis', t: 'text', max: 300 },
  { k: 'tidur', sec: 'biasa', col: 'Tidur', label: 'Jam tidur dan bangun', t: 'text', max: 200 },
  { k: 'rokok', sec: 'biasa', col: 'Rokok', label: 'Rokok atau vape', t: 'text', max: 200 },
  { k: 'suplemen', sec: 'biasa', col: 'Suplemen', label: 'Suplemen atau herbal', t: 'text', max: 300 },
  { k: 'rPagi', sec: 'recall', col: 'Recall Pagi', label: 'Makan pagi', t: 'area', max: 500 },
  { k: 'rSelPagi', sec: 'recall', col: 'Recall Selingan Pagi', label: 'Selingan pagi', t: 'area', max: 500 },
  { k: 'rSiang', sec: 'recall', col: 'Recall Siang', label: 'Makan siang', t: 'area', max: 500 },
  { k: 'rSelSore', sec: 'recall', col: 'Recall Selingan Sore', label: 'Selingan sore', t: 'area', max: 500 },
  { k: 'rMalam', sec: 'recall', col: 'Recall Malam', label: 'Makan malam', t: 'area', max: 500 },
  { k: 'rSelMalam', sec: 'recall', col: 'Recall Selingan Malam', label: 'Selingan malam', t: 'area', max: 500 }
];
const AG_FFQ_GROUPS = [['nasi', 'Nasi, mi, roti'], ['umbi', 'Umbi dan jagung'], ['ikan', 'Ikan dan seafood'], ['ayam', 'Ayam dan unggas'], ['daging', 'Daging merah'],
  ['telur', 'Telur'], ['tempe', 'Tahu, tempe, kacang'], ['sayur', 'Sayur'], ['buah', 'Buah'], ['susu', 'Susu dan olahannya'], ['goreng', 'Gorengan'],
  ['cepat', 'Mi instan dan makanan cepat saji'], ['olahan', 'Sosis, nugget, daging olahan'], ['manis', 'Minuman manis'], ['kue', 'Kue dan camilan manis']];
const AG_FFQ_FREQ = [['0', 'Tidak pernah'], ['1', 'Kurang dari 1x seminggu'], ['2', '1–2x seminggu'], ['3', '3–6x seminggu'], ['4', '1x sehari'], ['5', '2x sehari atau lebih']];

function _agSheet_() {
  const want = AG_BASE.concat(AG_FIELDS.map(function(f) { return f.col; }), [AG_FFQ_COL, AG_NOTE_COL]);
  const fresh = !SpreadsheetApp.getActiveSpreadsheet().getSheetByName(AG_SHEET);
  const sheet = getOrCreateSheet_(AG_SHEET, want);
  if (fresh) sheet.getRange(1, 1, 1000, want.length).setNumberFormat('@');
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function(h) { return String(h).trim(); });
  want.forEach(function(h) { if (head.indexOf(h) === -1) { sheet.getRange(1, head.length + 1).setValue(h); head.push(h); } });
  return { sheet: sheet, head: head };
}

/** Asesmen seorang klien, terbaru dulu; tiap asesmen = baris TERBARU dari Asesmen ID-nya. */
function _agAll_(memberId) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(AG_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const rows = sheet.getDataRange().getValues(), idx = {}, by = {}, order = [];
  rows[0].forEach(function(h, i) { idx[String(h).trim()] = i; });
  const cell = function(r, h) { return idx[h] === undefined || r[idx[h]] == null ? '' : r[idx[h]]; };
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (String(cell(r, 'Member ID')).trim() !== String(memberId).trim()) continue;
    const aid = String(cell(r, 'Asesmen ID'));
    if (!by[aid]) order.unshift(aid);
    const data = {};
    AG_FIELDS.forEach(function(f) {
      const v = cell(r, f.col);
      if (v === '') return;
      data[f.k] = f.t === 'num' ? Number(v) : f.t === 'date' ? _isoDateCell_(v) : f.t === 'multi' ? _nutSplit_(v) : String(v);
    });
    let ffq = {};
    try { ffq = JSON.parse(String(cell(r, AG_FFQ_COL)) || '{}') || {}; } catch (e) { ffq = {}; }
    by[aid] = { id: aid, date: _isoDateCell_(cell(r, 'Tanggal')), status: String(cell(r, 'Status')), by: String(cell(r, 'Oleh')),
      consent: _isoDateCell_(cell(r, 'Persetujuan')), consentHow: String(cell(r, 'Persetujuan Cara')), ffqOn: String(cell(r, 'Minta Frekuensi')) === 'ya',
      at: _careCell_(cell(r, 'Dibuat Pada')), data: data, ffq: ffq, note: String(cell(r, AG_NOTE_COL)) };
  }
  return order.map(function(a) { return by[a]; });
}

/** Tulis satu baris baru (dipanggil di dalam _locked_). */
function _agAppend_(memberId, a) {
  const s = _agSheet_(), out = s.head.map(function() { return ''; });
  const put = function(h, v) { out[s.head.indexOf(h)] = v; };
  put('ID', 'AG-' + Date.now() + '-' + Math.floor(Math.random() * 1000)); put('Asesmen ID', a.id); put('Member ID', String(memberId).trim());
  put('Tanggal', a.date); put('Status', a.status); put('Oleh', a.by); put('Persetujuan', a.consent || ''); put('Persetujuan Cara', a.consentHow || '');
  put('Minta Frekuensi', a.ffqOn ? 'ya' : ''); put('Dibuat Pada', new Date().toISOString());
  AG_FIELDS.forEach(function(f) { const v = a.data[f.k]; if (v !== undefined && v !== '') put(f.col, f.t === 'multi' ? v.join(',') : v); });
  if (Object.keys(a.ffq || {}).length) put(AG_FFQ_COL, JSON.stringify(a.ffq));
  put(AG_NOTE_COL, a.note || '');
  _appendRow_(s.sheet, out);
}
function _agNewId_() { return 'ASG-' + Date.now() + '-' + Math.floor(Math.random() * 1000); }

/** Murni: isian browser → nilai bersih. client = hanya bagian klien, dengan isian wajib. */
function _agParse_(input, client, today) {
  input = input || {};
  const staffSec = {}, out = {};
  AG_SECTIONS.forEach(function(s) { if (s.staff) staffSec[s.k] = true; });
  AG_FIELDS.forEach(function(f) {
    if (client && staffSec[f.sec]) return;
    let v = input[f.k];
    if (f.t === 'multi') {
      const ok = f.opts.map(function(o) { return o[0]; });
      v = (Array.isArray(v) ? v : []).map(String).filter(function(x, i, a) { return ok.indexOf(x) !== -1 && a.indexOf(x) === i; });
      if (v.length > 1) v = v.filter(function(x) { return x !== AG_NONE; });
      if (v.length) out[f.k] = v;
    } else if (f.t === 'num') {
      v = _parseMeasure_(typeof v === 'string' ? v.trim() : v, f.min, f.max, f.label);
      if (v !== '') out[f.k] = v;
    } else if (f.t === 'date') {
      v = String(v == null ? '' : v).trim();
      if (v && (!_validDate_(v) || v > today || v < '1900-01-01')) throw new Error(f.label + ' tidak valid.');
      if (v) out[f.k] = v;
    } else if (f.t === 'sel') {
      v = String(v == null ? '' : v).trim();
      if (v && !f.opts.some(function(o) { return o[0] === v; })) throw new Error(f.label + ' tidak dikenal.');
      if (v) out[f.k] = v;
    } else {
      v = _careStr_(v, f.max, f.label);
      if (v) out[f.k] = v;
    }
    if (client && f.req && out[f.k] === undefined) throw new Error('Isi ' + f.label.toLowerCase() + ' dulu.');
  });
  if (out.sistolik !== undefined && out.diastolik !== undefined && out.sistolik <= out.diastolik) throw new Error('Tensi atas harus lebih besar dari tensi bawah.');
  return out;
}
function _agFfq_(x) {
  const out = {}, f = AG_FFQ_FREQ.map(function(o) { return o[0]; });
  AG_FFQ_GROUPS.forEach(function(g) { const v = String(x && x[g[0]] != null ? x[g[0]] : ''); if (f.indexOf(v) !== -1) out[g[0]] = v; });
  return out;
}

/** Isi awal dari profil dan asesmen terakhir. Ukuran badan tidak diisikan (harus angka baru), hanya ditampilkan sebagai "terakhir". */
function _agPrefill_(row, last) {
  const p = _nutProfileFrom_(row), d = {}, seen = {};
  if (last) AG_FIELDS.forEach(function(f) { if ((f.sec === 'diri' || f.sec === 'sehat') && last.data[f.k] !== undefined) d[f.k] = last.data[f.k]; });
  if (p.birthDate) d.lahir = p.birthDate;
  if (p.jk) d.jk = p.jk;
  if (p.tinggi) d.tinggi = p.tinggi;
  if (p.pantangan.length) d.alergi = p.pantangan; else if (String(d.alergi) !== AG_NONE) delete d.alergi;
  const entries = _readProgress_(String(row[0]).trim());
  ['berat', 'pinggang'].forEach(function(k) { for (let i = entries.length - 1; i >= 0; i--) if (entries[i][k] !== '' && entries[i][k] != null) { seen[k] = entries[i][k]; return; } });
  return { data: d, last: seen };
}

/** Definisi formulir untuk layar (klien: tanpa bagian staf). */
function _agDef_(client, ffqOn) {
  const secs = AG_SECTIONS.filter(function(s) { return !(client && (s.staff || (s.k === 'ffq' && !ffqOn))); }), has = {};
  secs.forEach(function(s) { has[s.k] = true; });
  return {
    sections: secs,
    fields: AG_FIELDS.filter(function(f) { return has[f.sec]; }).map(function(f) { const o = Object.assign({}, f); delete o.col; return o; }),
    ffq: has.ffq ? { groups: AG_FFQ_GROUPS, freq: AG_FFQ_FREQ } : null
  };
}

/** Bagian getClientBundle.asesmen. null = fitur mati. */
function _agForAdmin_(row) {
  if (!_giziOn_()) return null;
  const list = _agAll_(row[0]);
  const names = {};
  _giziAll_().forEach(function(g) { names[g.id] = g.name; });
  list.forEach(function(a) { a.byName = names[a.by] || ''; });
  const filled = list.filter(function(a) { return a.status !== 'minta'; })[0] || null;
  return { cur: list[0] || null, history: list.slice(1, 12), prefill: _agPrefill_(row, filled), def: _agDef_(false, true) };
}

/** Bagian getPortalMore.asesmen: hanya status dan formulir. null = tidak ada yang perlu ditampilkan. */
function _agForClient_(row) {
  if (!_giziOn_()) return null;
  const list = _agAll_(row[0]), cur = list[0];
  if (!cur || cur.status !== 'minta') return null;
  const g = _giziById_(_memberGiziOf_(row));
  return { id: cur.id, status: cur.status, dietitian: g ? g.name : '', def: _agDef_(true, cur.ffqOn), prefill: _agPrefill_(row, list[1] || null) };
}

/** Berat, pinggang → Progress; tinggi, jenis kelamin, tanggal lahir, alergi → profil. Hanya yang berubah dari `prev`. */
function _agSpread_(memberId, prev, data, date, who) {
  const vals = {};
  ['berat', 'pinggang'].forEach(function(k) { if (data[k] !== undefined && data[k] !== prev[k]) vals[k] = data[k]; });
  if (Object.keys(vals).length) _saveMeasurement_(memberId, date, vals, who);
  _locked_(function() {
    const m = _memberRowOrThrow_(memberId);
    _ensureNutritionColumns_(m.sheet);
    const put = function(col, v) { m.sheet.getRange(m.rowNum, col).setNumberFormat('@').setValue(v); };
    if (data.tinggi !== undefined && data.tinggi !== prev.tinggi) put(NUT_COLS.tinggi, data.tinggi);
    if (data.jk !== undefined && data.jk !== prev.jk) put(NUT_COLS.jk, data.jk);
    if (data.lahir !== undefined && data.lahir !== prev.lahir) { _ensureCareColumns_(m.sheet); put(MEMBER_BIRTH_COL, data.lahir); }
    const tags = function(x) { return (x || []).filter(function(t) { return t !== AG_NONE; }); }, was = tags(prev.alergi), now = tags(data.alergi);
    const add = now.filter(function(t) { return was.indexOf(t) === -1; }), del = was.filter(function(t) { return now.indexOf(t) === -1; });
    if (add.length || del.length) {
      const cur = _nutSplit_(m.row[NUT_COLS.pantangan - 1]).filter(function(t) { return del.indexOf(t) === -1; });
      add.forEach(function(t) { if (cur.indexOf(t) === -1) cur.push(t); });
      put(NUT_COLS.pantangan, cur.join(','));
    }
  });
}

function _agOnOrThrow_() { if (!_giziOn_()) throw new Error('Fitur dietisien belum menyala.'); }
/** Jawaban penulis panel: bagian yang berubah, tanpa panggilan susulan. */
function _agFresh_(token, id) {
  return { status: 'success', asesmen: _agForAdmin_(_memberRowOrThrow_(id).row), nutrition: getClientNutrition(token, id), progress: getMemberProgress(token, id), care: getClientCare(token, id) };
}

/** Pemilik / dietisien: minta klien mengisi bagiannya. opts.ffq = ikut formulir frekuensi makan. */
function requestNutAssessment(token, memberId, opts) {
  requireAdmin_(token);
  _agOnOrThrow_();
  const id = String(_memberRowOrThrow_(memberId).row[0]).trim(), ffq = !!(opts && opts.ffq);
  _locked_(function() {
    const cur = _agAll_(id)[0];
    if (cur && cur.status === 'isi') throw new Error('Asesmen ini sudah diisi. Lengkapi atau selesaikan dulu.');
    if (cur && cur.status === 'minta' && cur.ffqOn === ffq) return;
    _agAppend_(id, { id: cur && cur.status === 'minta' ? cur.id : _agNewId_(), date: _todayWib_(), status: 'minta', by: _agWho_(), ffqOn: ffq, data: {}, ffq: {} });
  });
  _bumpMember_(id);
  return { status: 'success', asesmen: _agForAdmin_(_memberRowOrThrow_(id).row) };
}
function _agWho_() { return _scopeGizi_() || 'pemilik'; }

/**
 * Pemilik / dietisien: simpan asesmen. p = {data, ffq, note, consent, done, baru}.
 * consent = 'lisan' wajib bila klien belum menyetujui sendiri. baru = mulai asesmen baru, hanya bila yang terakhir sudah selesai.
 */
function saveNutAssessment(token, memberId, p) {
  requireAdmin_(token);
  _agOnOrThrow_();
  p = p || {};
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim(), today = _todayWib_();
  const data = _agParse_(p.data, false, today), ffq = _agFfq_(p.ffq), note = _careStr_(p.note, 2000, 'Catatan');
  if (!Object.keys(data).length) throw new Error('Isi minimal satu data.');
  let prev = {}, date = today;
  _locked_(function() {
    const cur = _agAll_(id)[0], start = !cur || (p.baru === true && cur.status === 'selesai');
    const same = start ? null : cur;
    const consent = same && same.consent ? { at: same.consent, how: same.consentHow } : String(p.consent) === 'lisan' ? { at: today, how: 'lisan' } : null;
    if (!consent) throw new Error('Centang dulu bahwa klien sudah setuju.');
    const wasOpen = !same || same.status === 'minta';
    prev = wasOpen ? { alergi: _nutProfileFrom_(m.row).pantangan } : Object.assign({}, same.data);
    date = wasOpen ? today : same.date;
    _agAppend_(id, { id: same ? same.id : _agNewId_(), date: date, status: p.done === true || (same && same.status === 'selesai') ? 'selesai' : 'isi', by: _agWho_(),
      consent: consent.at, consentHow: consent.how, ffqOn: !!(same && same.ffqOn), data: data, ffq: ffq, note: note });
  });
  _agSpread_(id, prev, data, date, 'coach');
  _bumpMember_(id);
  return _agFresh_(token, id);
}

/** Klien: kirim bagiannya. p = {data, ffq, consent}. Hanya bila diminta. */
function submitMyNutAssessment(memberToken, p) {
  const row = requireMember_(memberToken).row, id = String(row[0]).trim();
  _agOnOrThrow_();
  p = p || {};
  if (String(p.consent) !== 'ya') throw new Error('Centang persetujuan sebelum mengirim.');
  const today = _todayWib_(), data = _agParse_(p.data, true, today), ffq = _agFfq_(p.ffq);
  let already = false;
  _locked_(function() {
    const cur = _agAll_(id)[0];
    if (cur && cur.status !== 'minta' && cur.consentHow === 'klien') { already = true; return; }
    if (!cur || cur.status !== 'minta') throw new Error('Formulir ini sudah diisi oleh dietisien.');
    _agAppend_(id, { id: cur.id, date: today, status: 'isi', by: 'klien', consent: today, consentHow: 'klien', ffqOn: cur.ffqOn, data: data, ffq: cur.ffqOn ? ffq : {}, note: '' });
  });
  if (already) return { status: 'success', already: true };
  _agSpread_(id, { alergi: _nutProfileFrom_(row).pantangan }, data, today, 'klien');
  // Hanya nama depan; jawaban tidak pernah ikut.
  try { kirimNotifTelegram_('🥗 <b>' + _escHtml_(String(row[1] || '').trim()) + '</b> mengisi formulir asesmen gizi. Perlu ditinjau di panel.', { memberId: row[0], type: 'kesehatan',
    url: _notifUrl_('klien', row[0]), push: { title: _notifFirst_(row[1]) + ' mengisi asesmen gizi', body: 'Perlu ditinjau.' } }); } catch (e) { Logger.log('Notif Telegram gagal: ' + e); }
  return _bumpAfter_(id, { status: 'success' });
}
