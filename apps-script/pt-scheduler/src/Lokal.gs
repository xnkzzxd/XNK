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
  var cur = _coachCur_(), tz = _tz_(), P = PropertiesService.getScriptProperties();
  var set = String(P.getProperty('COACH_TZ_SET') || ''), cc = _coachCountry_(), ccSet = String(P.getProperty('COACH_COUNTRY_SET') || '');
  var online = _coachOnline_();
  if (cur === 'IDR' && tz === 'Asia/Jakarta' && !set && cc === 'ID' && !ccSet && !online) return null;
  var o = { cur: cur };
  if (online) o.online = true;   // T-3406: tampil di filter Online pencarian coach
  if (tz !== 'Asia/Jakarta') o.tz = tz;
  if (set) o.tzSet = set;   // 'auto' | 'manual': zona sudah pernah diatur, peramban tidak menebak lagi
  if (cc !== 'ID') { o.cc = cc; o.dial = PHONE_DIAL[cc]; }
  if (ccSet) o.ccSet = ccSet;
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

// ── Fase AM (Gelombang 4d): nomor telepon luar negeri ────────────────────────────────────────────
// Satu negara per akun coach (COACH_COUNTRY, kode ISO; kosong = ID). Nomor lokal (07911 …) mendapat kode negara itu;
// nomor yang diawali + atau 00 selalu dibaca sebagai nomor internasional. Coach Indonesia: aturan lama (0 / 8 → 62).
// Kode telepon per negara dari metadata libphonenumber (phonenumbers 9.0.45, country_code_for_region).
var PHONE_DIAL = (function () {
  var o = {};
  'AC:247,AD:376,AE:971,AF:93,AG:1,AI:1,AL:355,AM:374,AO:244,AR:54,AS:1,AT:43,AU:61,AW:297,AX:358,AZ:994,BA:387,BB:1,BD:880,BE:32,BF:226,BG:359,BH:973,BI:257,BJ:229,BL:590,BM:1,BN:673,BO:591,BQ:599,BR:55,BS:1,BT:975,BW:267,BY:375,BZ:501,CA:1,CC:61,CD:243,CF:236,CG:242,CH:41,CI:225,CK:682,CL:56,CM:237,CN:86,CO:57,CR:506,CU:53,CV:238,CW:599,CX:61,CY:357,CZ:420,DE:49,DJ:253,DK:45,DM:1,DO:1,DZ:213,EC:593,EE:372,EG:20,EH:212,ER:291,ES:34,ET:251,FI:358,FJ:679,FK:500,FM:691,FO:298,FR:33,GA:241,GB:44,GD:1,GE:995,GF:594,GG:44,GH:233,GI:350,GL:299,GM:220,GN:224,GP:590,GQ:240,GR:30,GT:502,GU:1,GW:245,GY:592,HK:852,HN:504,HR:385,HT:509,HU:36,ID:62,IE:353,IL:972,IM:44,IN:91,IO:246,IQ:964,IR:98,IS:354,IT:39,JE:44,JM:1,JO:962,JP:81,KE:254,KG:996,KH:855,KI:686,KM:269,KN:1,KP:850,KR:82,KW:965,KY:1,KZ:7,LA:856,LB:961,LC:1,LI:423,LK:94,LR:231,LS:266,LT:370,LU:352,LV:371,LY:218,MA:212,MC:377,MD:373,ME:382,MF:590,MG:261,MH:692,MK:389,ML:223,MM:95,MN:976,MO:853,MP:1,MQ:596,MR:222,MS:1,MT:356,MU:230,MV:960,MW:265,MX:52,MY:60,MZ:258,NA:264,NC:687,NE:227,NF:672,NG:234,NI:505,NL:31,NO:47,NP:977,NR:674,NU:683,NZ:64,OM:968,PA:507,PE:51,PF:689,PG:675,PH:63,PK:92,PL:48,PM:508,PR:1,PS:970,PT:351,PW:680,PY:595,QA:974,RE:262,RO:40,RS:381,RU:7,RW:250,SA:966,SB:677,SC:248,SD:249,SE:46,SG:65,SH:290,SI:386,SJ:47,SK:421,SL:232,SM:378,SN:221,SO:252,SR:597,SS:211,ST:239,SV:503,SX:1,SY:963,SZ:268,TA:290,TC:1,TD:235,TG:228,TH:66,TJ:992,TK:690,TL:670,TM:993,TN:216,TO:676,TR:90,TT:1,TV:688,TW:886,TZ:255,UA:380,UG:256,US:1,UY:598,UZ:998,VA:39,VC:1,VE:58,VG:1,VI:1,VN:84,VU:678,WF:681,WS:685,XK:383,YE:967,YT:262,ZA:27,ZM:260,ZW:263'.split(',').forEach(function (x) { var p = x.split(':'); o[p[0]] = p[1]; });
  return o;
})();
function _coachCountry_() {
  var c = String(PropertiesService.getScriptProperties().getProperty('COACH_COUNTRY') || '').trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(PHONE_DIAL, c) ? c : 'ID';
}
function _dial_() { return PHONE_DIAL[_coachCountry_()] || '62'; }
/** Diketik dengan + atau 00 di depan = nomor internasional lengkap. */
function _phoneIntl_(raw) { var s = String(raw == null ? '' : raw).trim(); return /^\+/.test(s) || /^00/.test(s.replace(/[\s().-]/g, '')); }
/** Nomor yang boleh dipakai: Indonesia 62 + 8–13 angka; negara lain 8–15 angka bila diketik dengan + atau akun bukan Indonesia. */
function _phoneOk_(raw) {
  var d = _normalizePhone_(raw);
  if (/^62\d{8,13}$/.test(d)) return true;
  return (_phoneIntl_(raw) || _dial_() !== '62') && /^[1-9]\d{7,14}$/.test(d);
}
/** Bentuk yang disimpan di sheet: Indonesia tetap "62…" seperti dulu; nomor lain dengan + supaya tidak dibaca ulang sebagai lokal. */
function _phoneStore_(raw) {
  var d = _normalizePhone_(raw);
  if (!d) return '';
  return _dial_() === '62' && (!_phoneIntl_(raw) || d.indexOf('62') === 0) ? d : '+' + d;
}
/** Admin: negara akun (kode telepon nomor lokal). opts.auto: sekali, dari perangkat, bukan Indonesia, pilihan tangan menang. */
function setCoachCountry(token, cc, opts) {
  requireAdmin_(token);
  var c = String(cc || '').trim().toUpperCase();
  if (c && !Object.prototype.hasOwnProperty.call(PHONE_DIAL, c)) throw new Error('Negara tidak dikenal.');
  var P = PropertiesService.getScriptProperties();
  if (opts && opts.auto && (P.getProperty('COACH_COUNTRY_SET') || !c || c === 'ID')) return { status: 'success', cc: _coachCountry_(), skipped: true };
  if (!c || c === 'ID') P.deleteProperty('COACH_COUNTRY'); else P.setProperty('COACH_COUNTRY', c);
  P.setProperty('COACH_COUNTRY_SET', opts && opts.auto ? 'auto' : 'manual');
  _bustShared_();
  return { status: 'success', cc: c || 'ID', dial: PHONE_DIAL[c || 'ID'], ccSet: opts && opts.auto ? 'auto' : 'manual' };
}

// ---- Melatih online (Fase AM Wave 6, T-3406) --------------------------------
// COACH_ONLINE = 'true': akun ini muncul di filter "Online" pencarian coach xnkcoach.id (Zan 24 Des: centang di
// formulir daftar + saklar di Coach → Profil, bawaan mati). Hanya angka/benar-salah, dibaca daftar coach mesin.
function _coachOnline_() { return String(PropertiesService.getScriptProperties().getProperty('COACH_ONLINE') || '') === 'true'; }
/** Pemilik akun: nyalakan / matikan "Saya juga melatih online". */
function setCoachOnline(token, on) {
  requireAdmin_(token);
  var P = PropertiesService.getScriptProperties();
  if (on === true) P.setProperty('COACH_ONLINE', 'true'); else P.deleteProperty('COACH_ONLINE');
  _bustShared_();
  return { status: 'success', online: on === true };
}

// ---- Email klien (Fase AM Wave 4d) -------------------------------------------
// Kolom 54 "Email" di MemberData, opsional. Hanya untuk coach (getMembers); tidak pernah ke portal
// orang lain, Telegram, push atau jawaban publik. Dipakai tombol "Kirim email" (mailto:) di panel.
var MEMBER_EMAIL_COL = 54;

/** '' = kosong; null = tidak valid. */
function _emailClean_(v) {
  var s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return '';
  if (s.length > 120 || !/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/.test(s)) return null;
  return s;
}

/** Tulis email klien di baris rowNum (dipanggil di dalam kunci). Kolom dibuat sekali. */
function _memberEmailWrite_(sheet, rowNum, email) {
  if (sheet.getLastColumn() < MEMBER_EMAIL_COL) {
    if (!email) return;
    var head = sheet.getRange(1, MEMBER_EMAIL_COL);
    if (head.getValue() === '') { head.setValue('Email'); head.setFontWeight('bold'); }
  }
  sheet.getRange(rowNum, MEMBER_EMAIL_COL).setValue(email);
}

function _memberEmailOf_(row) { var v = _emailClean_(row && row[MEMBER_EMAIL_COL - 1]); return v || ''; }
