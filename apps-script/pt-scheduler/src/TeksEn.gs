// =============================================================================
// Fase AM gelombang 3 (docs/world/README.md, "Push in English"): push untuk perangkat berbahasa Inggris.
//
// Server tetap menyusun pesan dalam bahasa Indonesia. Saat pesan masuk PushOutbox, perangkat yang memilih English
// (PushSubs kolom "Bahasa" = en) menerima judul dan isi yang diterjemahkan di sini: tabel TEKS_EN_ / TEKS_EN_TPL_
// (TeksEnData.gs, dibuat oleh tools/i18n-extract.js dari i18n/server-en.json + i18n/push-en.json; jangan disunting
// manual), lalu nama hari dan bulan. Teks yang tidak dikenal tetap bahasa Indonesia, tidak pernah kosong.
// =============================================================================

var TEKS_EN_DAYS_ = { Minggu: 'Sunday', Senin: 'Monday', Selasa: 'Tuesday', Rabu: 'Wednesday', Kamis: 'Thursday', Jumat: 'Friday', Sabtu: 'Saturday',
  Min: 'Sun', Sen: 'Mon', Sel: 'Tue', Rab: 'Wed', Kam: 'Thu', Jum: 'Fri', Sab: 'Sat' };
var TEKS_EN_MONTHS_ = { Mei: 'May', Agu: 'Aug', Okt: 'Oct', Des: 'Dec', Januari: 'January', Februari: 'February', Maret: 'March',
  Juni: 'June', Juli: 'July', Agustus: 'August', Oktober: 'October', Desember: 'December' };
var _teksEnRe_ = null;

function _teksEnOne_(c, d) {
  if (Object.prototype.hasOwnProperty.call(TEKS_EN_, c)) return TEKS_EN_[c];
  if (!_teksEnRe_) _teksEnRe_ = TEKS_EN_TPL_.map(function(t) { return new RegExp(t[1]); });
  for (var i = 0; i < TEKS_EN_TPL_.length; i++) {
    var t = TEKS_EN_TPL_[i];
    if (c.lastIndexOf(t[0], 0) !== 0) continue;
    var r = _teksEnRe_[i].exec(c);
    if (!r) continue;
    var v = r.slice(1).map(function(x) { return d < 2 ? _teksEnTr_(x, d + 1) : x; }), n = 0;
    return t[2].replace(/\{(\d*)\}/g, function(_, k) { return v[k ? k - 1 : n++] || ''; });
  }
  return null;
}

function _teksEnTr_(s, d) {
  if (typeof s !== 'string' || s.length < 2 || s.length > 2000) return s;
  var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), r = _teksEnOne_(m[2], d || 0);
  if (r != null) return m[1] + r + m[3];
  var parts = m[2].replace(/([.!?])\s+(?=[A-Z"(])/g, '$1\u0001').split('\u0001');
  if (parts.length < 2) return s;
  var hit = false;
  parts = parts.map(function(x) { var y = _teksEnOne_(x, d || 0); if (y != null) { hit = true; return y; } return x; });
  return hit ? m[1] + parts.join(' ') + m[3] : s;
}

/** Murni: teks push → English (hari/bulan juga). Tidak dikenal = teks aslinya. */
function _teksEn_(s) {
  var out = _teksEnTr_(String(s == null ? '' : s), 0);
  return out
    .replace(/\b(Minggu|Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Min|Sen|Sel|Rab|Kam|Jum|Sab)(?= \d)/g, function(w) { return TEKS_EN_DAYS_[w]; })
    .replace(/(\d )(Mei|Agu|Okt|Des|Januari|Februari|Maret|Juni|Juli|Agustus|Oktober|Desember)\b/g, function(_, a, w) { return a + TEKS_EN_MONTHS_[w]; })
    .replace(/\b(1 (?:day|session|client|week|minute))s\b/g, '$1');
}

/** Bahasa perangkat dari browser: hanya 'en' yang dikenal, selain itu kosong (= Indonesia). */
function _pushLangOf_(v) { return String(v || '').trim().toLowerCase() === 'en' ? 'en' : ''; }
