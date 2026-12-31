// =============================================================================
// Fase AU (T-3900): komposisi tubuh (docs/baseline/README.md): lemak (% dan kg), otot (kg), air (%), lemak visceral.
//   - Sheet `KomposisiTubuh`: satu baris per klien + tanggal + pencatat + jenis timbangan. Angka dua jenis timbangan tidak pernah
//     digabung dalam satu garis, dan catatan klien tidak menimpa catatan coach / dietisien.
//   - Lemak dari Assessments dan lemak / otot / air dari AsesmenGizi ikut dibaca (tidak disalin).
//   - Tanpa angka timbangan = perkiraan (`est: true`), dihitung saat dibaca, tidak pernah disimpan dan tidak pernah masuk grafik.
//   - Target kalori hanya memakai lemak yang dicatat coach / dietisien (_kompFatStaff_), bukan perkiraan atau catatan klien.
//   - Pro 30 ke atas (fitur care). Data kesehatan: tidak pernah ke Telegram, cache admin, atau jawaban publik.
//   - Angka rumus dan sumbernya: docs/baseline/README.md (ubah berdua).
// =============================================================================

const KOMP_SHEET = 'KomposisiTubuh';
const KOMP_HEADERS = ['ID', 'Member ID', 'Tanggal', 'Oleh', 'Timbangan', 'Lemak (%)', 'Lemak (kg)', 'Otot (kg)', 'Air (%)', 'Lemak Visceral', 'Berat (kg)', 'Diubah Pada'];
const KOMP_KEYS = [
  { key: 'lemak', label: 'Lemak tubuh', unit: '%', min: 3, max: 60 },
  { key: 'lemakKg', label: 'Lemak tubuh', unit: 'kg', min: 1, max: 180 },
  { key: 'otot', label: 'Otot', unit: 'kg', min: 5, max: 120 },
  { key: 'air', label: 'Air tubuh', unit: '%', min: 20, max: 80 },
  { key: 'visceral', label: 'Lemak visceral', unit: '', min: 1, max: 400 }
];
// Rentang visceral per alat: Tanita 1–59, Omron 1–30; alat lain memakai skala atau luasnya sendiri.
const KOMP_ALAT = [['inbody', 'InBody', 400], ['tanita', 'Tanita', 59], ['omron', 'Omron', 30], ['lain', 'Timbangan lain', 400]];
const KOMP = { umurDewasa: 18, bmiOtotMaks: 30, baris: 60 };

function _kompAlatLabel_(k) {
  const a = KOMP_ALAT.filter(function(x) { return x[0] === k; })[0];
  return a ? a[1] : 'Alat tidak dicatat';
}

/**
 * Murni: perkiraan dari ukuran badan. x = { kg, cm, waist, sex: 'L'|'P', age, asia }. Yang tidak bisa dihitung = null.
 * Lemak: RFM (Woolcott & Bergman 2018). Otot rangka: Lee dkk. 2000, BMI < 30. Air: Watson dkk. 1980 (liter ≈ kg).
 */
function _kompEst_(x) {
  const out = { lemak: null, lemakKg: null, otot: null, air: null, visceral: null };
  const kg = Number(x.kg) || 0, cm = Number(x.cm) || 0, waist = Number(x.waist) || 0, age = x.age == null ? null : Number(x.age);
  if (age == null || !(age >= KOMP.umurDewasa) || (x.sex !== 'L' && x.sex !== 'P') || !cm) return out;
  const pria = x.sex === 'L', inR = function(v, k) { const d = KOMP_KEYS.filter(function(y) { return y.key === k; })[0]; return v >= d.min && v <= d.max ? _nutRound_(v, 1) : null; };
  if (waist) out.lemak = inR(64 - 20 * cm / waist + (pria ? 0 : 12), 'lemak');
  if (!kg) return out;
  if (out.lemak != null) out.lemakKg = inR(kg * out.lemak / 100, 'lemakKg');
  if (kg / Math.pow(cm / 100, 2) < KOMP.bmiOtotMaks) out.otot = inR(0.244 * kg + 7.8 * cm / 100 + (pria ? 6.6 : 0) - 0.098 * age - (x.asia ? 1.2 : 0) - 3.3, 'otot');
  const air = pria ? 2.447 - 0.09516 * age + 0.1074 * cm + 0.3362 * kg : -2.097 + 0.1069 * cm + 0.2466 * kg;
  out.air = inR(air / kg * 100, 'air');
  return out;
}
/** Suku "Asia" di rumus otot: mengikuti zona waktu akun (klien akun Indonesia = Asia). */
function _kompAsia_() { return /^Asia\//.test(String(_tz_())); }

/** Murni: data browser → nilai siap tulis, atau null bila tidak ada satu pun angka. Lempar error Indonesia di luar batas. */
function _kompParse_(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  let any = false;
  KOMP_KEYS.forEach(function(k) {
    out[k.key] = _parseMeasure_(raw[k.key], k.min, k.max, k.label + (k.unit ? ' (' + k.unit + ')' : ''), raw.u === 'lb' && k.unit === 'kg' ? 2 : 1);
    if (out[k.key] !== '') any = true;
  });
  if (!any) return null;
  const alat = KOMP_ALAT.filter(function(a) { return a[0] === String(raw.alat || ''); })[0];
  if (!alat) throw new Error('Pilih jenis timbangan dulu.');
  if (out.visceral !== '' && out.visceral > alat[2]) throw new Error('Lemak visceral ' + alat[1] + ' harus antara 1 dan ' + alat[2] + '.');
  out.alat = alat[0];
  return out;
}

/** Fitur belum ada di paket coach: angka komposisi ditolak (ukuran biasa tetap jalan). */
function _kompParseFor_(raw) {
  const v = _kompParse_(raw);
  if (v && _planFeatOff_('care')) throw new Error('Komposisi tubuh belum termasuk paket coach.');
  return v;
}

/** Berat terakhir pada atau sebelum tanggal itu. entries = _readProgress_ (terlama dulu). */
function _kompKgAt_(entries, date) {
  let kg = null;
  (entries || []).forEach(function(e) { if (e.berat !== '' && e.berat != null && e.tanggal <= date) kg = Number(e.berat); });
  return kg;
}

/** Lemak dalam kg harus masuk akal terhadap berat badan (3–60 %). Diperiksa sebelum apa pun ditulis. */
function _kompCheckKg_(vals, kg) {
  const pct = vals.lemakKg !== '' && kg ? vals.lemakKg / kg * 100 : null;
  if (pct != null && (pct < 3 || pct > 60)) throw new Error('Lemak tubuh (kg) tidak cocok dengan berat badan.');
}

/** Simpan (klien + tanggal + pencatat + timbangan = satu baris). Kosong tidak menimpa. oleh = klien | coach | dietisien. */
function _kompSave_(memberId, tanggal, vals, oleh) {
  const id = String(memberId).trim(), kg = _kompKgAt_(_readProgress_(id), tanggal);
  _locked_(function() {
    const sheet = getOrCreateSheet_(KOMP_SHEET, KOMP_HEADERS);
    sheet.getRange('C:C').setNumberFormat('@');
    const rows = sheet.getDataRange().getValues(), now = new Date().toISOString();
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (String(r[1]).trim() !== id || _isoDateCell_(r[2]) !== tanggal || String(r[3]) !== oleh || String(r[4]) !== vals.alat) continue;
      KOMP_KEYS.forEach(function(k, j) { if (vals[k.key] !== '') r[5 + j] = vals[k.key]; });
      // Lemak diisi salah satu saja = pasangannya dihitung ulang dari angka baru.
      if (vals.lemak !== '' && vals.lemakKg === '') r[6] = '';
      if (vals.lemakKg !== '' && vals.lemak === '') r[5] = '';
      if (kg) r[10] = kg;
      sheet.getRange(i + 1, 6, 1, 7).setValues([r.slice(5, 11).concat(now)]);
      return;
    }
    _appendRow_(sheet, ['KMP-' + Date.now() + '-' + Math.floor(Math.random() * 1000), id, tanggal, oleh, vals.alat]
      .concat(KOMP_KEYS.map(function(k) { return vals[k.key]; }), [kg || '', now]));
  });
}

/** Murni: lengkapi pasangan lemak % ↔ kg dan otot % → kg memakai berat hari itu. */
function _kompFill_(e) {
  const kg = Number(e.kg) || 0, n = function(v) { return v === '' || v == null || !isFinite(Number(v)) ? null : Number(v); };
  const o = { id: e.id || '', d: e.d, by: e.by, alat: e.alat || '', lemak: n(e.lemak), lemakKg: n(e.lemakKg), otot: n(e.otot), air: n(e.air), visceral: n(e.visceral) };
  if (o.lemak == null && o.lemakKg != null && kg) o.lemak = _nutRound_(o.lemakKg / kg * 100, 1);
  if (o.lemakKg == null && o.lemak != null && kg) o.lemakKg = _nutRound_(o.lemak * kg / 100, 1);
  if (o.otot == null && n(e.ototPct) != null && kg) o.otot = _nutRound_(Number(e.ototPct) * kg / 100, 1);
  return o;
}

/** Semua angka timbangan satu klien, terlama dulu: catatan komposisi + Assessments + AsesmenGizi. */
function _kompRows_(memberId, entries) {
  const id = String(memberId).trim(), out = [];
  _sheetRowsMemo_('Assessments').forEach(function(r) {
    if (String(r[1]).trim() !== id || r[9] === '' || r[9] == null) return;
    const d = _isoDateCell_(r[2]);
    out.push(_kompFill_({ d: d, by: 'coach', lemak: r[9], kg: _kompKgAt_(entries, d) }));
  });
  if (_giziOn_()) _agAll_(id).reverse().forEach(function(a) {
    const x = a.data;
    if (a.status === 'minta' || (x.lemak === undefined && x.otot === undefined && x.air === undefined)) return;
    out.push(_kompFill_({ d: a.date, by: a.by === 'klien' ? 'klien' : _isGiziId_(a.by) ? 'dietisien' : 'coach', lemak: x.lemak, ototPct: x.otot, air: x.air, kg: x.berat || _kompKgAt_(entries, a.date) }));
  });
  _sheetRowsMemo_(KOMP_SHEET).forEach(function(r) {
    if (!r[0] || String(r[1]).trim() !== id) return;
    out.push(_kompFill_({ id: String(r[0]), d: _isoDateCell_(r[2]), by: String(r[3]), alat: String(r[4]), lemak: r[5], lemakKg: r[6], otot: r[7], air: r[8], visceral: r[9], kg: r[10] || _kompKgAt_(entries, _isoDateCell_(r[2])) }));
  });
  return out.map(function(e, i) { return [e, i]; }).sort(function(a, b) { return a[0].d < b[0].d ? -1 : a[0].d > b[0].d ? 1 : a[1] - b[1]; }).map(function(x) { return x[0]; });
}

/** Murni: { kini, seri } dari baris (terlama dulu) dan perkiraan. Seri dipisah per jenis timbangan. */
function _kompView_(rows, est, estDate) {
  const kini = {}, seri = {};
  KOMP_KEYS.forEach(function(k) {
    let last = null;
    const by = {}, order = [];
    rows.forEach(function(e) {
      if (e[k.key] == null) return;
      last = e;
      if (!by[e.alat]) { by[e.alat] = {}; order.push(e.alat); }
      by[e.alat][e.d] = { d: e.d, v: e[k.key], by: e.by };   // tanggal sama, alat sama: catatan terakhir
    });
    kini[k.key] = last ? { v: last[k.key], d: last.d, by: last.by, alat: last.alat, est: false }
      : est && est[k.key] != null ? { v: est[k.key], d: estDate || '', by: '', alat: '', est: true } : null;
    seri[k.key] = order.map(function(a) { return { alat: a, pts: Object.keys(by[a]).sort().map(function(d) { return by[a][d]; }) }; });
  });
  return { kini: kini, seri: seri };
}

/** Bagian `komposisi` di data progres. null = paket coach belum punya. row = baris MemberData. */
function _kompFor_(row, entries) {
  if (!row || _planFeatOff_('care')) return null;
  const id = String(row[0]).trim(), prof = _nutProfileFrom_(row), today = _todayWib_();
  const lastOf = function(k) { for (let i = entries.length - 1; i >= 0; i--) if (entries[i][k] !== '' && entries[i][k] != null) return entries[i]; return null; };
  const w = lastOf('berat'), p = lastOf('pinggang'), age = _nutAgeOf_(prof, today);
  const est = _kompEst_({ kg: w && w.berat, waist: p && p.pinggang, cm: prof.tinggi, sex: prof.jk, age: age, asia: _kompAsia_() });
  const rows = _kompRows_(id, entries), v = _kompView_(rows, est, ((w || p) || {}).tanggal);
  const miss = [];
  if (!prof.tinggi) miss.push('tinggi badan');
  if (!prof.jk) miss.push('jenis kelamin');
  if (age == null) miss.push('umur');
  if (!w) miss.push('berat');
  if (!p) miss.push('lingkar pinggang');
  return { kini: v.kini, seri: v.seri, kurang: miss, riwayat: rows.slice(-KOMP.baris).reverse(),
    alat: KOMP_ALAT.map(function(a) { return [a[0], a[1], a[2]]; }) };
}

/** Lemak (%) untuk target kalori: terbaru antara Assessments (seperti dulu) dan catatan coach / dietisien di KomposisiTubuh. */
function _kompFatStaff_(memberId, asmRow, rows) {
  const id = String(memberId).trim();
  let v = asmRow && asmRow[9] !== '' && asmRow[9] != null ? Number(asmRow[9]) : null, d = v == null ? '' : _isoDateCell_(asmRow[2]);
  (rows || _sheetRowsMemo_(KOMP_SHEET)).forEach(function(r) {
    if (!r[0] || String(r[1]).trim() !== id || String(r[3]) === 'klien') return;
    const e = _kompFill_({ lemak: r[5], lemakKg: r[6], kg: r[10] }), at = _isoDateCell_(r[2]);
    if (e.lemak != null && at >= d) { v = e.lemak; d = at; }
  });
  return v;
}

function _kompDelete_(id, memberIdOrNull) {
  return _locked_(function() {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(KOMP_SHEET), rid = String(id == null ? '' : id).trim();
    const rows = sheet ? sheet.getDataRange().getValues() : [];
    for (let i = 1; i < rows.length; i++) {
      if (!rid || String(rows[i][0]) !== rid) continue;
      const mid = String(rows[i][1]).trim();
      if (memberIdOrNull !== null && mid !== String(memberIdOrNull).trim()) break;
      if (memberIdOrNull !== null && String(rows[i][3]) !== 'klien') throw new Error('Catatan ini dibuat coach. Minta coach untuk mengubahnya.');
      sheet.deleteRow(i + 1);
      return mid;
    }
    throw new Error('Catatan tidak ditemukan.');
  });
}

/** Admin: hapus satu catatan komposisi. */
function deleteMemberComposition(token, id) {
  requireAdmin_(token);
  const mid = _kompDelete_(id, null);
  return _bumpAfter_(mid, _progressPayload_(mid));
}

/** Klien: hapus catatan komposisi yang ia tulis sendiri. */
function deleteMyComposition(memberToken, id) {
  const memberId = String(requireMember_(memberToken).row[0]).trim();
  _kompDelete_(id, memberId);
  return _bumpAfter_(memberId, _myPayloadFor_(memberId));
}
