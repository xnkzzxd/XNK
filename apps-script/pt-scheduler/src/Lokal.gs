// =============================================================================
// Fase AM gelombang 4 (docs/world/README.md, W4): mata uang per akun coach.
//
// Script Property COACH_CURRENCY = kode ISO (bawaan IDR). Uang selalu disimpan sebagai bilangan bulat dalam satuan
// terkecil mata uang itu (pilihan Zan 2026-12-17): rupiah utuh seperti sekarang, sen untuk USD / EUR / GBP …
// ($12,50 = 1250). IDR = semua teks persis seperti sebelumnya; fungsi di sini hanya mengubah sesuatu untuk mata uang lain.
// Mata uang hanya boleh diganti selama belum ada catatan keuangan (angka lama akan terbaca salah).
// =============================================================================

// Mata uang yang bisa dipilih coach. Nilai = digit desimal (satuan terkecil). JPY tanpa desimal.
var CURRENCIES = { IDR: 0, USD: 2, EUR: 2, GBP: 2, AUD: 2, CAD: 2, NZD: 2, SGD: 2, MYR: 2, PHP: 2, THB: 2, AED: 2, SAR: 2, JPY: 0 };
var CUR_SYMBOL = { IDR: 'Rp', USD: '$', EUR: '€', GBP: '£', AUD: 'A$', CAD: 'C$', NZD: 'NZ$', SGD: 'S$', MYR: 'RM', PHP: '₱', THB: '฿', AED: 'AED ', SAR: 'SAR ', JPY: '¥' };

/** Murni: kode yang dikenal (huruf besar) atau ''. */
function _curCode_(v) { var c = String(v || '').trim().toUpperCase(); return Object.prototype.hasOwnProperty.call(CURRENCIES, c) ? c : ''; }

/** Mata uang akun ini ('IDR' bila belum diatur). */
function _coachCur_() { return _curCode_(PropertiesService.getScriptProperties().getProperty('COACH_CURRENCY')) || 'IDR'; }

/**
 * Murni: teks uang untuk satuan terkecil n dalam mata uang cur, mis. 1250 USD → "$12.50", -500 EUR → "−€5.00".
 * Pemisah ribuan koma, desimal titik (gaya internasional); IDR tidak lewat sini (pemanggil memakai teks lamanya).
 */
function _fmtCur_(n, cur) {
  var d = CURRENCIES[cur] == null ? 2 : CURRENCIES[cur];
  var v = Math.round(Number(n) || 0), neg = v < 0, a = Math.abs(v);
  var whole = d ? Math.floor(a / Math.pow(10, d)) : a, frac = d ? String(a % Math.pow(10, d)) : '';
  while (frac.length < d) frac = '0' + frac;
  var s = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + frac : '');
  return (neg ? '−' : '') + (CUR_SYMBOL[cur] || cur + ' ') + s;
}

/** Teks uang: IDR = idrText (teks lama si pemanggil, tidak berubah), mata uang lain = _fmtCur_. */
function _money_(n, idrText) {
  var cur = _coachCur_();
  return cur === 'IDR' ? idrText : _fmtCur_(n, cur);
}

/** Untuk bootstrap: {cur} hanya bila bukan IDR (jawaban coach Indonesia tidak berubah). */
function _locInfo_() {
  var cur = _coachCur_();
  return cur === 'IDR' ? null : { cur: cur };
}

/** Ada catatan keuangan (tagihan, pembayaran, pengeluaran)? Lembar belum ada = belum. */
function _curHasMoneyRows_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ['Tagihan', 'Pembayaran', 'Pengeluaran'].some(function(n) {
    var sh = ss.getSheetByName(n);
    return !!sh && sh.getLastRow() > 1;
  });
}

/**
 * Pemilik akun: pilih mata uang. Ditolak bila sudah ada catatan keuangan (angkanya tidak dikonversi).
 * Harga paket tidak diubah; panel mengingatkan untuk memeriksanya.
 */
function setCoachCurrency(token, code) {
  requireAdmin_(token);
  var c = _curCode_(code);
  if (!c) throw new Error('Mata uang tidak dikenal.');
  var props = PropertiesService.getScriptProperties();
  var now = _coachCur_();
  if (c === now) return { status: 'success', cur: c };
  if (_curHasMoneyRows_()) throw new Error('Mata uang tidak bisa diganti karena sudah ada catatan keuangan.');
  if (c === 'IDR') props.deleteProperty('COACH_CURRENCY'); else props.setProperty('COACH_CURRENCY', c);
  _bustShared_();
  _bumpMember_('*');
  return { status: 'success', cur: c };
}
