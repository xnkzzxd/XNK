// =============================================================================
// Fase AM gelombang 3 (docs/world/README.md, W2 + W13): bahasa akun dan pesan WhatsApp klien dalam bahasa Inggris.
//
// Bahasa klien: MemberData kolom 53 "Bahasa" ('en' atau kosong = Indonesia), disimpan oleh setMyLanguage dari pilihan
// bahasa di portal. Bahasa pemilik akun: Script Property COACH_LANG, disimpan oleh setAdminLanguage dari panel.
// Keduanya hanya ditulis bila pilihan bahasa ada (XNK_CONFIG.langs), jadi coach Indonesia tidak berubah sama sekali.
//
// Pesan WhatsApp klien berbahasa Inggris = satu set tetap yang sopan (W13), dipakai selama coach tidak menyimpan pesan sendiri: RMD_EN_ per jenis.
// _rmdSendDigest_ menukar teks butir yang nomornya milik klien 'en' (lihat _rmdEnItems_). Butir boleh membawa enV
// (nilai untuk teks Inggris, mis. jam); tanpa itu hanya {nama}.
// =============================================================================

var MEMBER_LANG_COL = 53;   // kolom BA "Bahasa"

var RMD_EN_ = {
  'sesi-besok': 'Hi {nama}, a quick reminder that your session is tomorrow at {jam}.\nSee you then. If anything changes, just let me know.',
  'hidup-sehat': 'Good morning {nama}. A short walk or some light movement today would be good for your health.\nHave a great day.',
  'makan-pagi': 'Good morning {nama}. A balanced breakfast with some protein can help carry you through the day.\nYou can log it in the app.',
  'makan-sore': 'Hi {nama}, I hope your day went well. A balanced dinner with protein and vegetables is a good way to end it.\nYou can log it in the app.',
  'pr': 'Hi {nama}, a friendly reminder about the tasks I set for you ({n}).\nYou can see and tick them off in the app.',
  'booking-minggu': 'Hi {nama}, would you like to book your sessions for this week?\nYou can pick a time that suits you in the app.',
  'booking-habis': 'Hi {nama}, your package has been used up. Would you like to renew so we can keep training together?\nYou can do it in the app.',
  'rekap-bulanan': 'Hi {nama}, here is your summary for {bulan}: {sesi} sessions completed.\nThank you for your effort this month. You can see your progress at {link}',
  'selamat-milestone': 'Congratulations {nama}! You reached a new milestone.\nI am proud of your consistency. 🎉',
  'waktunya-ukur': 'Hi {nama}, this is a good time to take your body measurements again.\nYou can log them in the app: {link}',
  'tes-ulang': 'Hi {nama}, it has been a while since your last fitness test.\nWould you like to do a new one at your next session?',
  'ulang-tahun': 'Happy birthday, {nama}! I wish you good health and a wonderful year ahead. 🎂',
  'tagihan': 'Hi {nama}, a gentle reminder that {sisa} is still open for {paket}.\nYou can pay in the app. Thank you.',
  'kembali-latihan': 'Welcome back, {nama}! I am glad you are training again.\nYou can book your next session in the app: {link}'
};

/** Murni: 'en' atau '' (Indonesia) dari isi sel / pilihan browser. */
function _langOf_(v) { return String(v || '').trim().toLowerCase() === 'en' ? 'en' : ''; }

/** Bahasa pemilik akun ('en' atau ''). */
function _coachLang_() { return _langOf_(PropertiesService.getScriptProperties().getProperty('COACH_LANG')); }

/** Nomor (dinormalkan) → 'en' untuk klien yang memilih English. Satu baca MemberData; kolom belum ada = kosong. */
function _rmdLangByPhone_() {
  var out = {};
  var sh = _getMemberDataSheet_();
  if (sh.getLastColumn() < MEMBER_LANG_COL) return out;
  sh.getDataRange().getValues().slice(1).forEach(function(row) {
    if (!row || !row[0] || _langOf_(row[MEMBER_LANG_COL - 1]) !== 'en') return;
    var p = _rmdNormalizePhone_(row[2]);
    if (p) out[p] = 'en';
  });
  return out;
}

var EN_MONTHS_ = { januari: 'January', februari: 'February', maret: 'March', april: 'April', mei: 'May', juni: 'June', juli: 'July',
  agustus: 'August', september: 'September', oktober: 'October', november: 'November', desember: 'December' };

/** Murni: "November 2026" → "November 2026", "Desember 2026" → "December 2026" (nama bulan Indonesia ke Inggris). */
function _enMonthLabel_(label) {
  return String(label || '').replace(/[A-Za-z]+/g, function(w) { return EN_MONTHS_[w.toLowerCase()] || w; });
}

/** Murni: teks Inggris untuk satu butir, atau '' bila jenis tidak punya teks Inggris. */
function _rmdEnText_(jenis, item) {
  var key = item && item.enJ ? item.enJ : jenis;
  var tpl = RMD_EN_[key];
  if (!tpl) return '';
  var v = { nama: String((item && item.name) || '').split(/\s+/)[0] || 'there', link: RMD_PORTAL_URL };
  var ev = (item && item.enV) || {};
  Object.keys(ev).forEach(function(k) { v[k] = ev[k]; });
  return String(tpl).replace(/\{(\w+)\}/g, function(_, k) { return v[k] == null ? '' : String(v[k]); });
}

/**
 * Butir pengingat: klien 'en' mendapat teks Inggris. Tanpa klien 'en' = butir yang sama persis.
 * Pesan buatan coach dikirim apa adanya ke semua klien (T-3508), kecuali butir ajakan bawaan (enJ, paket habis).
 */
function _rmdEnItems_(jenis, items) {
  if (!jenis || !items || !items.length) return items;
  var langs, own = !!_rmdOwnTpl_(jenis);
  try { langs = _rmdLangByPhone_(); } catch (e) { return items; }
  if (!Object.keys(langs).length) return items;
  return items.map(function(it) {
    if (own && !it.enJ) return it;
    if (langs[_rmdNormalizePhone_(it.phone)] !== 'en') return it;
    var t = _rmdEnText_(jenis, it);
    if (!t) return it;
    var o = {};
    Object.keys(it).forEach(function(k) { o[k] = it[k]; });
    o.text = t;
    return o;
  });
}

// ---- email ringkasan untuk pemilik akun berbahasa Inggris ----------------------

var RMD_EN_TITLES_ = {
  'sesi besok': 'Sessions tomorrow', 'rekap bulanan': 'Monthly summary', 'selamat milestone': 'Milestone congratulations',
  'waktunya ukur': 'Time to measure', 'tes ulang': 'Fitness retest', 'hidup sehat': 'Healthy living', 'ulang tahun': 'Birthdays',
  'tagihan': 'Bills', 'booking minggu': 'Weekly booking', 'pr': 'Tasks', 'makan pagi': 'Breakfast', 'makan sore': 'Dinner',
  'kembali latihan': 'Back to training'
};
var EN_DAYS_ = { minggu: 'Sun', senin: 'Mon', selasa: 'Tue', rabu: 'Wed', kamis: 'Thu', jumat: 'Fri', sabtu: 'Sat' };
var EN_MON3_ = { mei: 'May', agu: 'Aug', okt: 'Oct', des: 'Dec' };

/** Murni: judul digest Indonesia → Inggris (tak dikenal = apa adanya). */
function _rmdEnTitle_(t) { var k = String(t || '').trim().toLowerCase(); return RMD_EN_TITLES_[k] || String(t || ''); }

/** Murni: "Kamis 17 Des" → "Thu 17 Dec". */
function _enDateLabel_(s) {
  return String(s || '').replace(/[A-Za-z]+/g, function(w) { var k = w.toLowerCase(); return EN_DAYS_[k] || EN_MON3_[k] || EN_MONTHS_[k] || w; });
}

/** Murni: email ringkasan dalam bahasa Inggris (bentuk sama dengan _rmdEmailFromDigest_). */
function _rmdEmailEn_(teks, buttons, title, count) {
  var n = Number(count) || 0, en = _rmdEnTitle_(title);
  var subject = 'Reminder: ' + en.toLowerCase() + ' (' + n + (n === 1 ? ' client' : ' clients') + ')';
  var btns = _cleanButtons_(buttons).filter(function(b) { return /^https:\/\/wa\.me\//i.test(b.url); });
  var first = String(teks || '').split('\n')[0];
  var date = (first.split(' · ')[1] || '').trim();
  var noPhone = (String(teks || '').match(/📵 Tanpa nomor: ([^\n]*)/) || [])[1] || '';
  var lines = '<b>' + _escHtml_(en) + '</b>' + (date ? ' · ' + _escHtml_(_enDateLabel_(_rmdTgToEmailHtml_(date))) : '') +
    ' · ' + n + (n === 1 ? ' client' : ' clients') + '<br>Click a name to open WhatsApp with the message ready to send.' +
    (noPhone ? '<br>📵 No number: ' + _rmdTgToEmailHtml_(noPhone).replace(/ dan (\d+) lainnya$/, ' and $1 more') : '');
  var html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">' +
    '<p style="margin:0 0 12px">' + lines + '</p>' +
    btns.map(function(b) {
      return '<p style="margin:0 0 8px"><a href="' + _rmdAttr_(b.url) + '" style="display:inline-block;padding:10px 16px;' +
        'background:#111;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">' +
        _escHtml_(String(b.text).replace(/\d{6,}/g, '')) + '</a></p>';
    }).join('') +
    '<p style="margin:16px 0 0;font-size:12px;color:#666">Automatic reminder summary. Change it in Settings → Notifications.</p></div>';
  return { subject: subject, html: html };
}

// ---- fungsi publik ------------------------------------------------------------

/** Klien: simpan bahasa akun ('en' / 'id'). Kolom 53 dibuat sekali. */
function setMyLanguage(memberToken, lang) {
  var m = requireMember_(memberToken);
  var l = _langOf_(lang);
  _locked_(function() {
    var sh = _getMemberDataSheet_();
    if (sh.getLastColumn() < MEMBER_LANG_COL) { if (!l) return; var head = sh.getRange(1, MEMBER_LANG_COL); if (head.getValue() === '') { head.setValue('Bahasa'); head.setFontWeight('bold'); } }
    sh.getRange(m.rowNum, MEMBER_LANG_COL).setValue(l);
  });
  return { status: 'success', lang: l || 'id' };
}

/** Pemilik akun: simpan bahasa untuk email ringkasan pengingat. Kosong = Indonesia (properti dihapus). */
function setAdminLanguage(token, lang) {
  requireAdmin_(token);
  var l = _langOf_(lang), props = PropertiesService.getScriptProperties();
  if (l) props.setProperty('COACH_LANG', l); else props.deleteProperty('COACH_LANG');
  return { status: 'success', lang: l || 'id' };
}
