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
  var cur = _coachCur_(), tz = _tz_();
  var set = String(PropertiesService.getScriptProperties().getProperty('COACH_TZ_SET') || '');
  if (cur === 'IDR' && tz === 'Asia/Jakarta' && !set) return null;
  var o = { cur: cur };
  if (tz !== 'Asia/Jakarta') o.tz = tz;
  if (set) o.tzSet = set;   // 'auto' | 'manual': zona sudah pernah diatur, peramban tidak menebak lagi
  return o;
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

// ── Zona waktu coach (Fase AM, Gelombang 4b) ────────────────────────────────────────────────────────────────
// Mesin (Supabase) memberi tiap coach zonanya sendiri lewat Script Property COACH_TZ (nama IANA): Session.getScriptTimeZone()
// dan Date (getHours, new Date(y, m, d) …) mengikuti zona itu. Kode yang dulu menghitung WIB sendiri (+07:00, 25200000)
// memakai pembantu di bawah. Asia/Jakarta (bawaan, juga di Apps Script dan tes) tetap jalur lama yang sama persis.
var COACH_TZ_LIST = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'Asia/Singapore', 'Asia/Kuala_Lumpur', 'Asia/Manila',
  'Asia/Bangkok', 'Asia/Ho_Chi_Minh', 'Asia/Hong_Kong', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Riyadh',
  'Australia/Perth', 'Australia/Adelaide', 'Australia/Brisbane', 'Australia/Sydney', 'Australia/Melbourne', 'Pacific/Auckland',
  'Europe/London', 'Europe/Dublin', 'Europe/Lisbon', 'Europe/Amsterdam', 'Europe/Berlin', 'Europe/Paris', 'Europe/Madrid',
  'Europe/Rome', 'Europe/Stockholm', 'Europe/Athens', 'Europe/Istanbul', 'Africa/Johannesburg', 'Africa/Lagos', 'Africa/Cairo',
  'America/New_York', 'America/Toronto', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles',
  'America/Vancouver', 'America/Anchorage', 'Pacific/Honolulu', 'America/Mexico_City', 'America/Bogota', 'America/Lima',
  'America/Sao_Paulo', 'America/Argentina/Buenos_Aires', 'America/Santiago', 'UTC'];

/** Zona coach: zona skrip (mesin: COACH_TZ). */
function _tz_() {
  try { return String(Session.getScriptTimeZone() || '') || 'Asia/Jakarta'; } catch (e) { return 'Asia/Jakarta'; }
}
/** ms selisih zona coach terhadap UTC pada saat t (musim panas ikut). WIB = 25200000. */
function _tzOffMs_(t) {
  if (_tz_() === 'Asia/Jakarta') return 25200000;
  const d = new Date(typeof t === 'number' ? t : Date.now());
  return isNaN(d.getTime()) ? 25200000 : -d.getTimezoneOffset() * 60000;
}
/** Saat (ms UTC) dari tanggal 'yyyy-MM-dd' + jam 'HH:mm[:ss]' di zona coach. NaN bila tak terbaca. */
function _tzAt_(date, time) {
  const tm = String(time || '00:00');
  if (_tz_() === 'Asia/Jakarta') return Date.parse(date + 'T' + (tm.length === 5 ? tm + ':00' : tm) + '+07:00');
  const p = String(date).split('-'), q = tm.split(':');
  if (p.length !== 3) return NaN;
  return new Date(+p[0], +p[1] - 1, +p[2], +q[0] || 0, +q[1] || 0, +q[2] || 0).getTime();
}
/** 'yyyy-MM-dd' di zona coach untuk saat t (ms) — cepat untuk loop besar. */
function _tzDay_(t) {
  return isNaN(t) ? '' : new Date(t + _tzOffMs_(t)).toISOString().slice(0, 10);
}
/** Teks ISO dengan selisih zona coach, mis. '2026-12-17T09:00:00+07:00'. */
function _tzIso_(date, time) {
  const t = _tzAt_(date, time);
  if (isNaN(t)) return '';
  const off = _tzOffMs_(t) / 60000, a = Math.abs(off), two = function(n) { return ('0' + n).slice(-2); };
  const tm = String(time || '00:00');
  return date + 'T' + (tm.length === 5 ? tm + ':00' : tm) + (off < 0 ? '-' : '+') + two(Math.floor(a / 60)) + ':' + two(a % 60);
}

/** Admin: zona waktu coach. Kosong / Asia/Jakarta = bawaan (dihapus). */
function setCoachTimeZone(token, zone, opts) {
  requireAdmin_(token);
  const z = String(zone || '').trim();
  if (z && COACH_TZ_LIST.indexOf(z) < 0) throw new Error('Zona waktu tidak dikenal.');
  const P = PropertiesService.getScriptProperties();
  // Otomatis (Zan 17 Des): sekali saja, dari zona perangkat coach, hanya bila belum pernah diatur dan
  // bukan zona Indonesia, jadi coach Indonesia tidak berubah. Pilihan tangan selalu menang.
  if (opts && opts.auto) {
    if (P.getProperty('COACH_TZ_SET') || !z || TZ_INDONESIA.indexOf(z) >= 0 || z === 'UTC') {
      return { status: 'success', tz: _tz_(), skipped: true };
    }
  }
  if (!z || z === 'Asia/Jakarta') P.deleteProperty('COACH_TZ'); else P.setProperty('COACH_TZ', z);
  P.setProperty('COACH_TZ_SET', opts && opts.auto ? 'auto' : 'manual');
  _bustShared_();
  _bustSlots_();
  _bumpMember_('*');
  return { status: 'success', tz: z || 'Asia/Jakarta', tzSet: opts && opts.auto ? 'auto' : 'manual' };
}
var TZ_INDONESIA = ['Asia/Jakarta', 'Asia/Pontianak', 'Asia/Makassar', 'Asia/Jayapura'];
/** Awal jam (ms) di zona coach; sama dengan pembulatan UTC kecuali zona setengah jam (India, Adelaide …). */
function _hourFloor_(t) {
  const r = _tzOffMs_(t) % 3600000;
  return Math.floor((t + r) / 3600000) * 3600000 - r;
}
