// =============================================================================
// Reminder.gs — SEMUA kode Fase 2 (Reminder) dalam satu file.
// Urutan bagian: T-41/43/42 dasar → T-40 pengaturan → T-44 tick → T-45 booking → T-46 PR.
// Hapus file terpisah (ReminderSettings/ReminderTick/ReminderBooking/ReminderPR.gs)
// dari proyek Apps Script; kalau tidak, nama fungsi akan bentrok.
// =============================================================================


// ##############################################################################
// BAGIAN: Fase 2 dasar: T-41 kirim Telegram, T-43 ReminderLog, T-42 pemilihan klien
// ##############################################################################

// =============================================================================
// Reminder.gs — Fase 2 (Reminder). T-41: kirim Telegram dengan tombol link.
// File baru; kirimNotifTelegram_ di Kode.gs TIDAK diubah.
// =============================================================================

var TELEGRAM_CHUNK_GAP_MS = 1100;      // T-78: jeda antar pesan lanjutan
var TELEGRAM_BUTTONS_PER_MESSAGE = 8;   // >8 tombol dipecah jadi beberapa pesan
var TELEGRAM_BUTTON_TEXT_MAX = 30;      // T-121: label tombol muat satu baris di HP

/**
 * Bagi array jadi potongan berukuran `size` (fungsi murni, mudah dites).
 * [] -> [] ; 9 tombol, size 8 -> [8, 1].
 */
function _chunkButtons_(buttons, size) {
  var out = [];
  for (var i = 0; i < buttons.length; i += size) out.push(buttons.slice(i, i + size));
  return out;
}

/**
 * Tombol valid: teks tidak kosong & url http(s). Yang tidak valid dibuang
 * (Telegram menolak seluruh pesan kalau satu tombol saja tidak valid).
 */
function _cleanButtons_(buttons) {
  return (buttons || []).filter(function(b) {
    return b && String(b.text || '').trim() && /^https?:\/\//i.test(String(b.url || ''));
  }).map(function(b) {
    return { text: String(b.text).trim().slice(0, TELEGRAM_BUTTON_TEXT_MAX), url: String(b.url) };
  });
}

/**
 * Kirim pesan Telegram (HTML) ke semua TELEGRAM_CHAT_IDS dengan tombol link inline,
 * satu tombol per baris. Guard sama dengan kirimNotifTelegram_: dimatikan lewat
 * Pengaturan / bot belum diatur = dilewati diam-diam (tidak melempar error).
 * Lebih dari 8 tombol: dipecah; pesan pertama membawa `teks`, sisanya diberi
 * judul "lanjutan i/n".
 * @param {string} teks
 * @param {Array<{text:string,url:string}>} buttons
 * @returns {{sent:number, failed:number, parts:number, skipped:boolean}}
 */
function kirimTelegramTombol_(teks, buttons) {
  var props = PropertiesService.getScriptProperties();
  var result = { sent: 0, failed: 0, parts: 0, skipped: false };
  var tokenBot = props.getProperty('TELEGRAM_BOT_TOKEN');
  var chatIds = String(props.getProperty('TELEGRAM_CHAT_IDS') || '')
    .split(',').map(function(id) { return id.trim(); }).filter(String);
  if (props.getProperty('TELEGRAM_ENABLED') === 'false' || !tokenBot || chatIds.length === 0) {
    Logger.log('Telegram tombol dilewati: dimatikan / belum diatur.');
    result.skipped = true;
    return result;
  }

  var chunks = _chunkButtons_(_cleanButtons_(buttons), TELEGRAM_BUTTONS_PER_MESSAGE);
  if (!chunks.length) chunks = [[]];               // tanpa tombol: satu pesan biasa
  result.parts = chunks.length;
  var url = 'https://api.telegram.org/bot' + tokenBot + '/sendMessage';

  chunks.forEach(function(chunk, idx) {
    if (idx > 0) Utilities.sleep(TELEGRAM_CHUNK_GAP_MS);   // T-78: Telegram membatasi ±1 pesan/detik per chat (429)
    var text = idx === 0 ? String(teks) : '↪️ <i>Lanjutan (' + (idx + 1) + '/' + chunks.length + ')</i>';
    chatIds.forEach(function(id) {
      var payload = { chat_id: id, text: text, parse_mode: 'HTML' };
      if (chunk.length) payload.reply_markup = { inline_keyboard: chunk.map(function(b) { return [b]; }) };
      try {
        _quotaFetch_();
        var res = UrlFetchApp.fetch(url, {
          method: 'post', contentType: 'application/json',
          payload: JSON.stringify(payload), muteHttpExceptions: true
        });
        if (res.getResponseCode() === 200) result.sent++;
        else { result.failed++; Logger.log('Telegram tombol ' + res.getResponseCode() + ' ke ' + id + ': ' + res.getContentText().slice(0, 200)); }
      } catch (e) {
        result.failed++;
        Logger.log('Gagal kirim Telegram tombol ke ID ' + id + ': ' + e);
      }
    });
  });
  return result;
}


// =============================================================================
// T-43 — ReminderLog: cegah kirim ganda (idempotensi) + retensi 60 hari.
// Kunci unik = jenis | slot | target. Contoh: "booking-minggu|2026-09-27T17|*".
//   jenis  : 'booking-minggu', 'pr', 'malam', ...
//   slot   : penanda periode, mis. tanggal+jam 'YYYY-MM-DDTHH' (WIB)
//   target : ID klien, atau '*' untuk pesan ringkasan ke Coach
// Hanya baris hasil 'ok' yang dianggap terkirim; yang 'gagal' boleh dicoba lagi.
// =============================================================================

var REMINDER_LOG_HEADERS = ['Kunci', 'Jenis', 'Slot', 'Target', 'Waktu', 'Hasil'];
var REMINDER_LOG_RETENTION_DAYS = 60;

function _reminderKey_(jenis, slot, target) {
  return [jenis, slot, target == null || target === '' ? '*' : target].map(function(p) { return String(p).trim(); }).join('|');
}

/** Sheet ReminderLog; semua kolom Plain Text supaya slot "2026-09-27" tidak berubah jadi tanggal. */
function _reminderLogSheet_() {
  var sheet = getOrCreateSheet_('ReminderLog', REMINDER_LOG_HEADERS);
  sheet.getRange('A:F').setNumberFormat('@');
  return sheet;
}

/** True kalau kunci ini sudah tercatat terkirim ('ok'). */
function _alreadySent_(jenis, slot, target) {
  var sheet = _reminderLogSheet_();
  var last = sheet.getLastRow();
  if (last < 2) return false;
  var key = _reminderKey_(jenis, slot, target);
  var rows = sheet.getRange(2, 1, last - 1, 6).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === key && String(rows[i][5]) === 'ok') return true;
  }
  return false;
}

/** Catat percobaan kirim. hasil: 'ok' atau 'gagal' (default 'ok'). */
function _logReminder_(jenis, slot, target, hasil) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    _appendRow_(_reminderLogSheet_(), [
      _reminderKey_(jenis, slot, target), String(jenis), String(slot),
      target == null || target === '' ? '*' : String(target),
      new Date().toISOString(), hasil === 'gagal' ? 'gagal' : 'ok'
    ]);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Fungsi murni: dari daftar waktu ISO (baris data pertama = indeks 0), kembalikan
 * rentang berurutan [{start, count}] (indeks 0-based) yang lebih tua dari cutoffMs,
 * diurutkan dari BAWAH ke atas supaya penghapusan tidak menggeser nomor baris.
 * Waktu kosong/tidak valid TIDAK dihapus (aman).
 */
function _oldRowRuns_(times, cutoffMs) {
  var runs = [], cur = null;
  for (var i = 0; i < times.length; i++) {
    var t = Date.parse(String(times[i]));
    var old = !isNaN(t) && t < cutoffMs;
    if (old) {
      if (cur) cur.count++; else { cur = { start: i, count: 1 }; runs.push(cur); }
    } else cur = null;
  }
  return runs.reverse();
}

/** Hapus catatan lebih tua dari 60 hari. Kembalikan jumlah baris terhapus. */
function _pruneReminderLog_(now) {
  var sheet = _reminderLogSheet_();
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var cutoff = (now ? now.getTime() : Date.now()) - REMINDER_LOG_RETENTION_DAYS * 86400000;
  var times = sheet.getRange(2, 5, last - 1, 1).getValues().map(function(r) { return r[0]; });
  var runs = _oldRowRuns_(times, cutoff), removed = 0;
  runs.forEach(function(r) { sheet.deleteRows(r.start + 2, r.count); removed += r.count; });
  return removed;
}


// =============================================================================
// T-42 — Nomor WA & pemilihan klien untuk reminder.
//
// ASUMSI (PRD tidak ikut terunggah; ubah di sini bila A3/A4 berbeda):
//   A3 "aktif"    = nomor WA valid DAN sisa sesi > 0 (Total Sesi − Sesi Terpakai).
//   A4 "bisa booking" = aktif DAN sisa sesi − jadwal mendatang > 0.
//   Jadwal mendatang = jadwal milik klien dengan waktu mulai >= sekarang dan status
//   bukan 'completed'.
// Klien yang sisa sesinya > 0 tetapi nomornya tidak valid dilewati DAN dihitung
// (skipped), supaya Coach tahu ada klien yang tidak terjangkau.
// =============================================================================

/** Nomor WA Indonesia -> "628xxxxxxxxx" (digit saja), atau null kalau tidak valid. */
function _rmdNormalizePhone_(phone) {
  // Fase AM (4d): nomor dengan + / 00 atau akun di luar Indonesia: digit internasional 8–15 angka.
  if (_phoneIntl_(phone) || _dial_() !== '62') { var q = _normalizePhone_(phone); return /^[1-9]\d{7,14}$/.test(q) ? q : null; }
  var p = String(phone == null ? '' : phone).replace(/\D/g, '');
  if (p.indexOf('620') === 0) p = '62' + p.slice(3);        // "6208…" salah ketik
  else if (p.indexOf('62') === 0) { /* sudah internasional */ }
  else if (p.charAt(0) === '0') p = '62' + p.slice(1);
  else if (p.charAt(0) === '8') p = '62' + p;
  return /^628\d{8,12}$/.test(p) ? p : null;
}

/** Link wa.me, dengan teks opsional. null kalau nomor tidak valid. */
/** "Vinna" → "Coach Vinna"; nama yang sudah diawali "Coach" dibiarkan (tidak pernah "Coach Coach"). */
function _coachLabel_(name) {
  var n = String(name == null ? '' : name).trim();
  return /^coach\b/i.test(n) ? n : 'Coach ' + n;
}

function _waLink_(phone, text) {
  var n = _rmdNormalizePhone_(phone);
  if (!n) return null;
  return 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '');
}

/**
 * Fungsi murni (mudah dites). members = baris MemberData, schedules = hasil
 * _getSchedulesAll_(), now = Date.
 * @returns {{active:Array, bookable:Array, skipped:number}}
 */
function _buildClientPools_(members, schedules, now, holdMap) {
  var upcoming = {};
  (schedules || []).forEach(function(s) {
    var start = new Date(s.start);
    if (isNaN(start.getTime()) || start < now) return;
    if (String(s.status || '').toLowerCase() === 'completed') return;
    var id = String(s.memberId).trim();
    upcoming[id] = (upcoming[id] || 0) + 1;
  });

  var active = [], bookable = [], all = [], skipped = 0, skippedNames = [], allSkippedNames = [];
  var lockOn = _lockEnabled_();
  (members || []).forEach(function(row) {
    if (!row || !row[0]) return;
    var total = parseInt(row[8], 10); if (isNaN(total)) total = 10;   // sama dengan profil klien
    var used = parseInt(row[9], 10) || 0;
    var remaining = total - used;
    var phone = _rmdNormalizePhone_(row[2]);
    if (!phone) { allSkippedNames.push(String(row[1] || '').trim()); if (remaining > 0) { skipped++; skippedNames.push(String(row[1] || '').trim()); } return; }
    var id = String(row[0]).trim();
    var c = {
      id: id, name: String(row[1] || '').trim(), phone: phone, mealOn: _mealOnFrom_(row[14]), join: _rmdJoinIso_(row[4]),
      remaining: remaining, upcoming: upcoming[id] || 0,
      slots: remaining - (upcoming[id] || 0),
      packageId: String(row[6] || ''), coachId: String(row[10] || ''),
      off: _rmdOffFrom_(row[15]),                      // T-123: jenis pengingat yang dimatikan untuk klien ini (kolom P)
      hold: !!(holdMap && holdMap[id])                 // Fase AD1: sedang ditahan (lihat _rmdIsOff_)
    };
    if (_giziOnly_(row)) c.giziOnly = true;            // PaketGizi.gs: tanpa paket latihan
    if (lockOn) { var lkeys = _lockEffective_(row, (upcoming[id] || 0) > 0, !!c.hold).keys; if (lkeys.length) c.lock = lkeys; }   // Fase AH: hanya bila ada
    all.push(c);                                       // semua klien bernomor, termasuk paket habis
    if (remaining <= 0) return;
    active.push(c);
    if (c.slots > 0) bookable.push(c);
  });
  return { active: active, bookable: bookable, all: all, skipped: skipped, skippedNames: skippedNames, allSkippedNames: allSkippedNames };
}

function _loadClientPools_() {
  var data = _getMemberDataSheet_().getDataRange().getValues().slice(1);
  return _buildClientPools_(data, _getSchedulesAll_(), new Date(), _holdMapToday_());
}
/** Fase AD1: { memberId: hold } yang aktif hari ini (WIB). */
function _holdMapToday_() { try { return _holdMap_(_holdRows_(), _todayWib_()); } catch (e) { Logger.log('Cuti dilewati: ' + e); return {}; } }

/** @returns {{clients:Array, skipped:number}} klien aktif (A3) */
function _selectActiveClients_() {
  var p = _loadClientPools_();
  return { clients: p.active, skipped: p.skipped };
}

/** @returns {{clients:Array, skipped:number}} klien yang masih bisa booking (A4) */
function _selectBookableClients_() {
  var p = _loadClientPools_();
  return { clients: p.bookable, skipped: p.skipped };
}


// ##############################################################################
// BAGIAN: T-40 Pengaturan reminder (RMD_*)
// ##############################################################################

// =============================================================================
// ReminderSettings.gs — T-40: pengaturan reminder (properti RMD_*).
// Bergantung: ReminderTick.gs (REMINDER_JOBS). Dipanggil dari getAppSettings /
// updateAppSettings di Kode.gs lewat 3 baris tambahan (lihat catatan T-40).
//
// Properti Script:
//   RMD_ENABLED                 'true' = master switch (default mati = perilaku lama)
//   RMD_<JENIS>_ENABLED         'false' mematikan satu jenis (default aktif bila master aktif)
//   RMD_<JENIS>_HOUR            jam WIB 0–23 (default = REMINDER_JOBS[].hour)
//   RMD_TPL_SLEEP               kalimat tidur di reminder malam (T-47); kosong = tidak ada
// <JENIS> = jenis.toUpperCase() dengan '-' → '_' (booking-minggu → BOOKING_MINGGU).
// Bentuk di form: reminder = { enabled, tplSleep, jobs: { 'pr': {enabled, hour}, ... } }
// =============================================================================

var RMD_TPL_MAX = 300;

function _rmdJobKey_(jenis) { return String(jenis).toUpperCase().replace(/-/g, '_'); }

/** Job aktif? Default true (master switch dicek terpisah di runReminderTick). */
function _rmdJobEnabled_(jenis) {
  return _rmdEnabledFrom_(PropertiesService.getScriptProperties().getProperty('RMD_' + _rmdJobKey_(jenis) + '_ENABLED'), jenis);
}

/** Nilai untuk form Pengaturan. Selalu lengkap dengan default. */
function _rmdRead_() {
  var props = PropertiesService.getScriptProperties();
  var jobs = {};
  REMINDER_JOBS.forEach(function(j) {
    var k = _rmdJobKey_(j.jenis);
    var h = parseInt(props.getProperty('RMD_' + k + '_HOUR'), 10);
    jobs[j.jenis] = {
      enabled: _rmdEnabledFrom_(props.getProperty('RMD_' + k + '_ENABLED'), j.jenis),
      hour: (!isNaN(h) && h >= 0 && h <= 23) ? h : j.hour,
      defaultHour: j.hour,
      tpl: String(props.getProperty('RMD_TPL_' + k) || ''),          // T-124: kosong = pakai bawaan
      tplDefault: RMD_TPL_DEFAULT[j.jenis] || '',
      variasi: RMD_VARIASI_JENIS.indexOf(j.jenis) >= 0,     // teks berganti tiap hari dari sheet PesanVariasi
      placeholders: RMD_PLACEHOLDERS[j.jenis] || []
    };
    // Pratinjau teks yang tersimpan, supaya membuka Pengingat tidak perlu satu panggilan per jenis (previewReminderText hanya saat mengetik).
    if (RMD_PLACEHOLDERS[j.jenis]) {
      var t = jobs[j.jenis].tpl || jobs[j.jenis].tplDefault;
      try { jobs[j.jenis].preview = _rmdFill_(t, _rmdSampleVars_(j.jenis)); } catch (e) { /* biarkan browser bertanya ke server */ }
    }
  });
  return {
    enabled: props.getProperty('RMD_ENABLED') === 'true',
    tplSleep: props.getProperty('RMD_TPL_SLEEP') || '',
    jobs: jobs
  };
}

/**
 * Validasi murni, TANPA menulis. Lempar error Indonesia bila salah.
 * @returns {Object<string,string>} properti → nilai string; '' = hapus properti (balik default).
 * Hanya kolom yang ada di input yang diproses (sama seperti updateAppSettings).
 */
function _rmdValidate_(r) {
  if (r == null) return {};
  if (typeof r !== 'object' || Array.isArray(r)) throw new Error('Pengaturan pengingat tidak valid.');
  var has = function(o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var out = {};

  if (has(r, 'enabled')) out['RMD_ENABLED'] = r.enabled ? 'true' : 'false';

  if (has(r, 'tplSleep')) {
    var t = String(r.tplSleep == null ? '' : r.tplSleep).trim();
    if (t.length > RMD_TPL_MAX) throw new Error('Kalimat tidur maksimal ' + RMD_TPL_MAX + ' karakter.');
    out['RMD_TPL_SLEEP'] = t;
  }

  if (has(r, 'jobs') && r.jobs != null) {
    if (typeof r.jobs !== 'object') throw new Error('Pengaturan jenis pengingat tidak valid.');
    var known = {};
    REMINDER_JOBS.forEach(function(j) { known[j.jenis] = true; });
    Object.keys(r.jobs).forEach(function(jenis) {
      if (!known[jenis]) throw new Error('Jenis pengingat tidak dikenal: ' + jenis + '.');
      var job = r.jobs[jenis] || {}, k = _rmdJobKey_(jenis);
      if (has(job, 'enabled')) out['RMD_' + k + '_ENABLED'] = job.enabled ? 'true' : 'false';
      if (has(job, 'tpl')) {
        var tv = String(job.tpl == null ? '' : job.tpl).trim();
        out['RMD_TPL_' + k] = (tv === '' || tv === RMD_TPL_DEFAULT[jenis]) ? '' : _rmdValidateTpl_(jenis, tv);
      }
      if (has(job, 'hour')) {
        if (job.hour === '' || job.hour == null) out['RMD_' + k + '_HOUR'] = '';
        else {
          var n = Number(job.hour);
          if (!Number.isInteger(n) || n < 0 || n > 23) throw new Error('Jam pengingat harus bilangan bulat 0–23.');
          out['RMD_' + k + '_HOUR'] = String(n);
        }
      }
    });
  }
  return out;
}

/** Tulis hasil _rmdValidate_. Panggil SETELAH semua validasi lain lolos. */
function _rmdWrite_(map) {
  var props = PropertiesService.getScriptProperties();
  Object.keys(map || {}).forEach(function(k) {
    if (map[k] === '') props.deleteProperty(k); else props.setProperty(k, map[k]);
  });
}

/** Tes murni. Lempar error bila gagal. */


// ##############################################################################
// BAGIAN: T-44 Dispatcher / trigger
// ##############################################################################

// =============================================================================
// ReminderTick.gs — T-44: dispatcher reminder (file baru, tempel/simpan di proyek).
// Bergantung pada Reminder.gs (_alreadySent_, _logReminder_) dan requireOwner_.
//
// Cara kerja: trigger per jam memanggil runReminderTick(). Tiap jenis reminder
// terdaftar di REMINDER_JOBS (hari, jam WIB, nama fungsi handler). Kalau jamnya
// tiba (toleransi 1 jam untuk trigger yang meleset) dan slot itu belum tercatat
// 'ok' di ReminderLog, handler dipanggil. Handler yang belum ada (T-45/46/47)
// dilewati diam-diam, jadi tick aman dipasang sekarang.
//
// ASUMSI (T-40 belum ada): master switch = properti RMD_ENABLED === 'true'
// (default mati = perilaku lama). Jam per jenis bisa ditimpa lewat properti
// RMD_<JENIS>_HOUR (mis. RMD_BOOKING_MINGGU_HOUR=17). T-40 nanti menggantikan ini.
// Handler menerima ({slot, now}) dan mengembalikan true (terkirim) / false (gagal
// atau tidak ada yang dikirim → dicatat 'gagal', boleh dicoba lagi di tick berikut).
// =============================================================================

var REMINDER_TZ = 'Asia/Jakarta';
let _rmdCurJob_ = null;   // T-2254: {jenis, slot} job yang sedang jalan di runReminderTick
var REMINDER_TICK_TOLERANCE_HOURS = 1;     // jam terlambat yang masih diterima
var REMINDER_TICK_MIN_GAP_MS = 5 * 60000;  // throttle: tick tidak diproses < 5 menit dari sebelumnya

// day: 0=Minggu..6=Sabtu, null = setiap hari. hour: jam WIB default.
var REMINDER_JOBS = [
  { jenis: 'sesi-besok',     day: null, hour: 19, handler: 'sendSesiBesokDigest_' },    // T-122
  { jenis: 'booking-minggu', day: 0,    hour: 17, handler: 'sendBookingMingguDigest_' }, // T-45
  { jenis: 'pr',             day: null, hour: 8,  handler: 'sendPrDigest_' },           // T-46
  // T-72: bawaan MATI (defaultEnabled:false) sampai tip disetujui Coach (T-75) — aktifkan lewat
  // properti RMD_MAKAN_PAGI_ENABLED / RMD_MAKAN_SORE_ENABLED = 'true' (UI menyusul).
  { jenis: 'makan-pagi',     day: null, hour: 6,  handler: 'sendMakanPagiDigest_', defaultEnabled: true },
  { jenis: 'makan-sore',     day: null, hour: 16, handler: 'sendMakanSoreDigest_', defaultEnabled: true },
  // Fase D4: bawaan MATI sampai pemilik menyalakannya di Pengaturan → Pengingat Klien.
  { jenis: 'rekap-bulanan',     day: null, hour: 9,  dayOfMonth: 1, handler: 'sendRekapBulananDigest_', defaultEnabled: false },
  { jenis: 'selamat-milestone', day: null, hour: 18, handler: 'sendMilestoneDigest_', defaultEnabled: false },
  { jenis: 'waktunya-ukur',     day: 1,    hour: 8,  evenWeek: true, handler: 'sendUkurDigest_', defaultEnabled: false },
  // Fase E3: bawaan MATI. Ulang tahun klien (tombol WhatsApp) dan ringkasan bulanan untuk pemilik (satu pesan Telegram).
  { jenis: 'tes-ulang',         day: 1,    hour: 8,  handler: 'sendTesUlangDigest_', defaultEnabled: false },   // Fase E4
  // 2026-10: ajakan hidup sehat + cardio ke semua klien aktif tiap pagi. Bawaan NYALA (pilihan pemilik).
  { jenis: 'hidup-sehat',       day: null, hour: 5,  handler: 'sendHidupSehatDigest_' },
  { jenis: 'ulang-tahun',       day: null, hour: 8,  handler: 'sendUlangTahunDigest_', defaultEnabled: false },
  { jenis: 'ringkasan-owner',   day: null, hour: 9,  dayOfMonth: 1, handler: 'sendRingkasanOwner_', defaultEnabled: false },
  // Fase H: tagihan yang belum lunas lebih dari 3 hari; hanya jalan bila Keuangan aktif.
  { jenis: 'tagihan',           day: null, hour: 9,  handler: 'sendTagihanDigest_', defaultEnabled: false },
  // Fase AD1: klien yang cutinya berakhir kemarin (aktif lagi hari ini): tombol WhatsApp ucapan selamat datang kembali. Bawaan MATI.
  { jenis: 'kembali-latihan',   day: null, hour: 7,  handler: 'sendKembaliLatihanDigest_', defaultEnabled: false }
];

/** Nilai bawaan saklar satu jenis bila properti _ENABLED belum pernah diisi. */
function _rmdDefaultEnabled_(jenis) {
  for (var i = 0; i < REMINDER_JOBS.length; i++) {
    if (REMINDER_JOBS[i].jenis === jenis) return REMINDER_JOBS[i].defaultEnabled !== false;
  }
  return true;
}

/** Murni: nilai properti _ENABLED ('true'/'false'/kosong) → boolean, dengan bawaan per jenis. */
function _rmdEnabledFrom_(propValue, jenis) {
  if (propValue === 'true') return true;
  if (propValue === 'false') return false;
  return _rmdDefaultEnabled_(jenis);
}

/** Anti-tumpang-tindih: true kalau `key` belum jalan dalam minGapMs terakhir; sekaligus mencatat waktunya. */
/**
 * Fungsi handler sebuah jenis pengingat. Di Apps Script fungsi ada di globalThis; di mesin baru (Supabase) semua kode
 * berjalan di satu cakupan fungsi, jadi globalThis kosong dan setiap pengingat dulu dilewati diam-diam ("belum ada").
 * Daftar tetap ini menjangkau fungsinya di kedua tempat. Jenis baru: tambahkan handler-nya di sini juga (dites).
 */
function _rmdHandlerFn_(name) {
  var g = typeof globalThis !== 'undefined' ? globalThis[name] : undefined;
  if (typeof g === 'function') return g;
  var map = {
    sendSesiBesokDigest_: function (o) { return sendSesiBesokDigest_(o); },
    sendBookingMingguDigest_: function (o) { return sendBookingMingguDigest_(o); },
    sendPrDigest_: function (o) { return sendPrDigest_(o); },
    sendMakanPagiDigest_: function (o) { return sendMakanPagiDigest_(o); },
    sendMakanSoreDigest_: function (o) { return sendMakanSoreDigest_(o); },
    sendRekapBulananDigest_: function (o) { return sendRekapBulananDigest_(o); },
    sendMilestoneDigest_: function (o) { return sendMilestoneDigest_(o); },
    sendUkurDigest_: function (o) { return sendUkurDigest_(o); },
    sendTesUlangDigest_: function (o) { return sendTesUlangDigest_(o); },
    sendHidupSehatDigest_: function (o) { return sendHidupSehatDigest_(o); },
    sendUlangTahunDigest_: function (o) { return sendUlangTahunDigest_(o); },
    sendRingkasanOwner_: function (o) { return sendRingkasanOwner_(o); },
    sendTagihanDigest_: function (o) { return sendTagihanDigest_(o); },
    sendKembaliLatihanDigest_: function (o) { return sendKembaliLatihanDigest_(o); },
  };
  return Object.prototype.hasOwnProperty.call(map, name) ? map[name] : null;
}

/** Jenis pengingat yang handler-nya tidak ditemukan (dites; harus kosong). */
function _rmdMissingHandlers_() {
  return REMINDER_JOBS.filter(function (j) { return !_rmdHandlerFn_(j.handler); }).map(function (j) { return j.jenis; });
}

function _rmdThrottle_(key, minGapMs, nowMs) {
  var props = PropertiesService.getScriptProperties();
  var pk = 'RMD_LAST_' + key, now = nowMs == null ? Date.now() : nowMs;
  var last = parseInt(props.getProperty(pk), 10);
  if (!isNaN(last) && now - last < minGapMs && now >= last) return false;
  props.setProperty(pk, String(now));
  return true;
}

/**
 * Fungsi murni (mudah dites): job mana yang jatuh tempo.
 * parts = {day:0-6, hour:0-23, date:'YYYY-MM-DD'}; hourOverride = {jenis: jam}.
 * Mengembalikan [{job, slot}] dengan slot = 'YYYY-MM-DDTHH' untuk jam TARGET job
 * (bukan jam tick), supaya tick terlambat tetap memakai kunci yang sama.
 */
function _dueJobs_(parts, jobs, hourOverride, tolerance) {
  var out = [];
  (jobs || []).forEach(function(job) {
    var hour = hourOverride && hourOverride[job.jenis] != null ? hourOverride[job.jenis] : job.hour;
    if (job.day != null && job.day !== parts.day) return;
    if (job.dayOfMonth != null && parseInt(String(parts.date).slice(8, 10), 10) !== job.dayOfMonth) return;
    if (job.evenWeek && _weekParity_(parts.date) !== 0) return;
    var late = parts.hour - hour;
    if (late < 0 || late > tolerance) return;
    out.push({ job: job, slot: parts.date + 'T' + ('0' + hour).slice(-2) });
  });
  return out;
}

function _wibParts_(now) {
  var d = Utilities.formatDate(now, _tz_(), 'yyyy-MM-dd');
  var h = parseInt(Utilities.formatDate(now, _tz_(), 'H'), 10);
  var u = parseInt(Utilities.formatDate(now, _tz_(), 'u'), 10); // 1=Senin..7=Minggu
  return { date: d, hour: h, day: u % 7 };
}

/**
 * Titik masuk trigger. Aman dipanggil berulang: idempotensi lewat ReminderLog,
 * satu tick pada satu waktu lewat lock. Tidak pernah melempar ke trigger
 * (kegagalan satu job tidak menghentikan job lain).
 * @returns {{ran:Array, skipped:string}}
 */
function runReminderTick() {
  var t0 = Date.now();
  _quotaHoldStart_();   // T-2253: hitungan kuota ditulis sekali di akhir tick
  try { return _reminderTickRun_(); } finally { _quotaHoldEnd_(t0); }
}

function _reminderTickRun_() {
  var props = PropertiesService.getScriptProperties();
  var res = { ran: [], skipped: '' };
  if (props.getProperty('RMD_ENABLED') !== 'true') { res.skipped = 'nonaktif'; return res; }
  if (_moveRetired_()) { res.skipped = 'pindah'; return res; }   // T-3140: mesin baru yang mengirim

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) { res.skipped = 'sibuk'; return res; }
  try {
    if (!_rmdThrottle_('tick', REMINDER_TICK_MIN_GAP_MS)) { res.skipped = 'throttle'; return res; }

    var now = new Date(), parts = _wibParts_(now), override = {};
    REMINDER_JOBS.forEach(function(j) {
      var h = parseInt(props.getProperty('RMD_' + j.jenis.toUpperCase().replace(/-/g, '_') + '_HOUR'), 10);
      if (!isNaN(h) && h >= 0 && h <= 23) override[j.jenis] = h;
    });
    if (_rmdIsRamadan_(parts.date)) Object.keys(RMD_RAMADAN_HOURS).forEach(function(k) { if (override[k] == null) override[k] = RMD_RAMADAN_HOURS[k]; });
    try { _rmdSeedVariasi_(); _rmdUpgradeVariasi_(); } catch (e) { Logger.log('PesanVariasi gagal dibuat: ' + e); }

    _dueJobs_(parts, REMINDER_JOBS, override, REMINDER_TICK_TOLERANCE_HOURS).forEach(function(d) {
      if (!_rmdJobEnabled_(d.job.jenis)) return;                 // T-40: saklar per jenis
      var fn = _rmdHandlerFn_(d.job.handler);
      if (typeof fn !== 'function') { Logger.log('Handler ' + d.job.handler + ' belum ada, dilewati.'); return; }
      if (_alreadySent_(d.job.jenis, d.slot, '*')) return;
      var ok = false;
      _rmdCurJob_ = { jenis: d.job.jenis, slot: d.slot };   // T-2254: kunci per saluran di _rmdSendDigest_
      try { ok = fn({ slot: d.slot, now: now }) === true; }
      catch (e) { Logger.log('Reminder ' + d.job.jenis + ' error: ' + e); }
      finally { _rmdCurJob_ = null; }
      _logReminder_(d.job.jenis, d.slot, '*', ok ? 'ok' : 'gagal');
      res.ran.push(d.job.jenis + '|' + d.slot + '|' + (ok ? 'ok' : 'gagal'));
    });

    try { if (parts.hour === 3) _pruneReminderLog_(now); } catch (e) { Logger.log('Prune gagal: ' + e); }
    try { if (parts.hour === 3) _notifLogPrune_(now); } catch (e) { Logger.log('Prune lonceng gagal: ' + e); }
    // Fase U (T-1606): tinjauan program otomatis tiap hari mulai 04:00 WIB, sekali per hari (bukan jenis pengingat,
    // tidak mengirim pesan; tidak muncul di Pengaturan → Pengingat).
    try {
      var pgSlot = parts.date + 'T04';
      if (parts.hour >= 4 && !_alreadySent_('program-otomatis', pgSlot, '*')) {
        var pgOk = runProgramAutoJob_({ slot: pgSlot, now: now }) === true;
        _logReminder_('program-otomatis', pgSlot, '*', pgOk ? 'ok' : 'gagal');
        res.ran.push('program-otomatis|' + pgSlot + '|' + (pgOk ? 'ok' : 'gagal'));
      }
    } catch (e) { Logger.log('Program otomatis gagal: ' + e); }
    // T-3187: permintaan hapus akun (pengingat coach hari ke-7/25, email pemilik hari ke-28, hapus hari ke-30).
    try {
      var drSlot = parts.date + 'T04';
      if (parts.hour >= 4 && !_alreadySent_('permintaan-data', drSlot, '*')) {
        var drOk = runDataRequestJob_({ slot: drSlot, now: now }) === true;
        _logReminder_('permintaan-data', drSlot, '*', drOk ? 'ok' : 'gagal');
        res.ran.push('permintaan-data|' + drSlot + '|' + (drOk ? 'ok' : 'gagal'));
      }
    } catch (e) { Logger.log('Permintaan data gagal: ' + e); }
    // Keuangan Gelombang 4: tagihan lama mendapat nomor invoice (biasanya sekali; sesudahnya tidak ada yang perlu diberi nomor).
    try { if (typeof runFinNumberJob_ === 'function') runFinNumberJob_(); } catch (e) { Logger.log('Nomor invoice gagal: ' + e); }
    // Keuangan Gelombang 2: pengeluaran rutin bulan ini (sekali per hari; baris yang sudah ada tidak dibuat lagi).
    try {
      var frSlot = parts.date + 'T05';
      if (parts.hour >= 5 && !_alreadySent_('keuangan-rutin', frSlot, '*')) {
        var frMade = runFinRecurJob_(parts.date);
        _logReminder_('keuangan-rutin', frSlot, '*', 'ok');
        res.ran.push('keuangan-rutin|' + frSlot + '|' + frMade);
      }
    } catch (e) { Logger.log('Pengeluaran rutin gagal: ' + e); }
  } finally {
    lock.releaseLock();
  }
  return res;
}

/** Hapus trigger runReminderTick lama lalu pasang satu trigger per jam. Kembalikan jumlah duplikat yang dihapus. */
function _installReminderTrigger_() {
  var removed = 0;
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'runReminderTick') { ScriptApp.deleteTrigger(t); removed++; }
  });
  ScriptApp.newTrigger('runReminderTick').timeBased().everyHours(1).inTimezone(REMINDER_TZ).create();
  return removed;
}

/** Pemilik, dari editor: pasang trigger pengingat. */
function setupReminderTrigger() {
  requireOwner_();
  var removed = _installReminderTrigger_();
  Logger.log('Trigger runReminderTick dipasang (' + removed + ' duplikat dihapus). Aktifkan dengan properti RMD_ENABLED=true.');
}

/** Status pengingat untuk Pengaturan: trigger terpasang? kapan tick terakhir? Telegram siap? */
function getReminderStatus(token) {
  requireAdmin_(token);
  var props = PropertiesService.getScriptProperties();
  var installed = ScriptApp.getProjectTriggers().filter(function(t) { return t.getHandlerFunction() === 'runReminderTick'; }).length;
  var last = parseInt(props.getProperty('RMD_LAST_tick'), 10);
  return {
    triggerInstalled: installed > 0,
    tickEveryMinutes: 60,
    lastTickAt: isNaN(last) ? '' : new Date(last).toISOString(),
    telegramReady: _telegramReady_(),
    enabled: props.getProperty('RMD_ENABLED') === 'true'
  };
}

/** Pasang trigger pengingat dari panel (aplikasi berjalan sebagai pemilik). */
function installReminderTrigger(token) {
  requireAdmin_(token);
  _installReminderTrigger_();
  return getReminderStatus(token);
}

/**
 * Riwayat pengingat terbaru (paling baru dulu). Nomor telepon tidak ikut; target klien
 * ditampilkan sebagai nama. opts: { onlyFailed: boolean, limit: 1..200 (bawaan 50) }.
 */
function getReminderLog(token, opts) {
  requireAdmin_(token);
  opts = opts || {};
  var limit = parseInt(opts.limit, 10);
  if (isNaN(limit) || limit < 1) limit = 50;
  if (limit > 200) limit = 200;
  var sheet = _reminderLogSheet_();
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var rows = sheet.getRange(2, 1, last - 1, 6).getValues();
  var names = null;
  var out = [];
  for (var i = rows.length - 1; i >= 0 && out.length < limit; i--) {
    var r = rows[i];
    if (opts.onlyFailed && String(r[5]) !== 'gagal') continue;
    var target = String(r[3] || '*');
    var label = 'Semua';
    if (target !== '*') {
      if (!names) {
        names = {};
        _getMemberDataSheet_().getDataRange().getValues().slice(1).forEach(function(m) { if (m[0]) names[String(m[0]).trim()] = String(m[1] || '').trim(); });
      }
      label = names[target] || 'Klien dihapus';
    }
    out.push({ jenis: String(r[1]), slot: String(r[2]), target: label, waktu: String(r[4]), hasil: String(r[5]) });
  }
  return out;
}

/** Tes murni tanpa efek samping (T-60 akan memperluas). Lempar error bila gagal. */


// ##############################################################################
// BAGIAN: T-120…T-125 Pesan siap kirim ke klien (lewat tombol WhatsApp di Telegram)
// ##############################################################################
// Telegram Coach menerima SATU pesan ringkas per jenis; tiap klien = satu tombol yang
// membuka WhatsApp ke klien itu dengan teks yang SUDAH ditulis untuk klien. Tidak ada
// pengiriman otomatis ke klien: Coach menekan tombol lalu Kirim di WhatsApp.

var RMD_MSG_MAX = 600;            // panjang template pesan
var RMD_CLIENT_TEXT_MAX = 900;    // batas keras teks yang masuk link wa.me
var RMD_TPL_DEFAULT = {
  'sesi-besok': 'Kak {nama}, pengingat sesi besok jam {jam} {coach}.{tidur}\n\nSampai ketemu! 💪{personal}',
  'booking-minggu': 'Halo Kak {nama}, minggu ini masih ada slot latihan kosong:\n{slot}\nMau booking yang mana? 💪{personal}',
  'pr': 'Halo Kak {nama}, pengingat PR Kakak:\n{pr}\nSemangat, saya yakin Kakak bisa. 💪{personal}',
  'makan-pagi': 'Selamat pagi Kak {nama}, jangan lupa makan pagi ya.{tip}\n\nSemoga harinya lancar.{personal}',
  'makan-sore': 'Selamat sore Kak {nama}, jangan lupa makan malam ya.{tip}\n\nSelamat beristirahat.{personal}',
  'rekap-bulanan': 'Halo Kak {nama}, rekap latihan bulan {bulan}:\n💪 {sesi} sesi latihan{berat}{pinggang}{streak}\n\nProgres Kakak bisa dilihat di {link}\nTerima kasih sudah berusaha bulan ini.',
  'selamat-milestone': 'Selamat Kak {nama}! 🎉 Kakak baru meraih badge {badge}.\nSaya bangga dengan kemajuan Kakak, terus semangat ya.',
  'waktunya-ukur': 'Halo Kak {nama}, kalau sempat, minggu ini waktunya mencatat progres: berat badan dan lingkar pinggang.{terakhir}\nBisa dicatat di {link} (Beranda → Progres).',
  'tes-ulang': 'Halo Kak {nama}, sudah sebulan sejak tes kebugaran Kakak ({terakhir}). Di sesi berikutnya kita tes ulang ya, supaya kemajuannya terlihat. 💪 {link}',
  'hidup-sehat': 'Selamat pagi Kak {nama}! ☀️ Yuk jalani hari ini dengan hidup sehat: makan bergizi, minum air putih yang cukup, dan jangan lupa cardio hari ini ya. 🏃 Semangat! 💪{personal}',
  'ulang-tahun': 'Selamat ulang tahun Kak {nama}! 🎂 Semoga sehat selalu, bahagia, dan dimudahkan semua urusannya.',
  'kembali-latihan': 'Halo Kak {nama}, selamat datang kembali. 😊\nSaya senang bisa latihan bersama Kakak lagi.\nKalau sudah siap, yuk kita atur jadwalnya: {link}',
  'tagihan': 'Halo Kak {nama}, mohon maaf mengingatkan, sisa pembayaran paket {paket} Rp{sisa}. Terima kasih banyak 🙏',
  'ringkasan-owner': '📊 Ringkasan {bulan}\nSesi selesai: {sesi} ({jam} jam)\nKlien baru: {klienbaru}\nPendapatan (estimasi): {pendapatan}{target}',
  // Pesan manual (bukan job terjadwal): dibuat saat pemilik menekan tombol. Template bisa diganti lewat Script Property RMD_TPL_<JENIS>.
  'hasil-tes': 'Halo Kak {nama}, ini hasil tes kebugaran Kakak:\n{hasil}\n\nTerima kasih sudah berusaha, kemajuannya bagus. 💪 {link}',
  'pasca-sesi': 'Halo Kak {nama}, terima kasih untuk sesi hari ini! 💪{dilatih}{fokus}\n\nSisa sesi Kakak {sisa}. Sampai bertemu lagi.',
  'ringkasan-latihan': 'Halo Kak {nama}, ringkasan latihan Kakak {tanggal}:\n{ringkas}{rekor}\n\nTotal volume {volume} kg. Terima kasih untuk usahanya. 💪',
  'evaluasi-paket': 'Halo Kak {nama}, selamat, semua sesi paket Kakak sudah selesai. 🎉 Kalau berkenan, boleh saya minta penilaiannya? Buka {link} (Beranda → Evaluasi paket). Terima kasih banyak.'
};
var RMD_PLACEHOLDERS = {
  'sesi-besok': ['nama', 'jam', 'coach', 'tidur', 'personal'],
  'booking-minggu': ['nama', 'slot', 'personal'],
  'pr': ['nama', 'pr', 'personal'],
  'makan-pagi': ['nama', 'tip', 'jam', 'personal'],
  'makan-sore': ['nama', 'tip', 'jam', 'personal'],
  'rekap-bulanan': ['nama', 'bulan', 'sesi', 'berat', 'pinggang', 'streak', 'link'],
  'selamat-milestone': ['nama', 'badge'],
  'waktunya-ukur': ['nama', 'terakhir', 'link'],
  'tes-ulang': ['nama', 'terakhir', 'link'],
  'hidup-sehat': ['nama', 'personal'],
  'ulang-tahun': ['nama'],
  'kembali-latihan': ['nama', 'link'],
  'tagihan': ['nama', 'paket', 'sisa'],
  'ringkasan-owner': ['bulan', 'sesi', 'jam', 'klienbaru', 'pendapatan', 'target'],
  'hasil-tes': ['nama', 'hasil', 'link'],
  'pasca-sesi': ['nama', 'dilatih', 'fokus', 'sisa'],
  'ringkasan-latihan': ['nama', 'tanggal', 'ringkas', 'rekor', 'volume'],
  'evaluasi-paket': ['nama', 'link']
};
var MEMBER_REMIND_OFF_COL = 16;                            // Kolom P (1-based)
var MEMBER_REMIND_OFF_HEADER = 'Pengingat Nonaktif';
var RMD_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Pesan buatan coach untuk satu jenis (properti RMD_TPL_<JENIS>), atau '' bila memakai bawaan. */
function _rmdOwnTpl_(jenis) {
  return String(PropertiesService.getScriptProperties().getProperty('RMD_TPL_' + _rmdJobKey_(jenis)) || '').trim();
}
/** Template aktif untuk satu jenis: pesan buatan coach bila ada, kalau tidak bawaan. */
function _rmdTemplate_(jenis) {
  return _rmdOwnTpl_(jenis) || RMD_TPL_DEFAULT[jenis] || '';
}

/** Murni: isi placeholder {nama}… lalu rapikan spasi. Placeholder tak dikenal dibiarkan apa adanya. */
function _rmdFill_(tpl, vars) {
  if (vars && Object.prototype.hasOwnProperty.call(vars, 'nama')) {
    var v2 = {};
    Object.keys(vars).forEach(function(k) { v2[k] = vars[k]; });
    v2.nama = _rmdSapa_(vars.nama);                     // klien selalu disapa "Kak <nama depan>"
    vars = v2;
  }
  var out = String(tpl == null ? '' : tpl).replace(/\{([a-z]+)\}/g, function(m, k) {
    return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m;
  });
  out = out.replace(/[ \t]+([.,!?;:])/g, '$1').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (out.length > RMD_CLIENT_TEXT_MAX) out = out.slice(0, RMD_CLIENT_TEXT_MAX - 1) + '…';
  return out;
}

/** Murni: validasi template. Lempar error Indonesia; kembalikan teks yang sudah dipangkas. */
function _rmdValidateTpl_(jenis, text) {
  var allowed = RMD_PLACEHOLDERS[jenis];
  if (!allowed) throw new Error('Jenis pengingat ini tidak punya template pesan.');
  return _rmdCheckTpl_(allowed, text);
}

/** Murni: cek panjang dan placeholder terhadap daftar yang boleh. */
function _rmdCheckTpl_(allowed, text) {
  var t = String(text == null ? '' : text).trim();
  if (t.length > RMD_MSG_MAX) throw new Error('Pesan maksimal ' + RMD_MSG_MAX + ' karakter.');
  var bad = null;
  var rest = t.replace(/\{([a-z]*)\}/g, function(m, k) {
    if (allowed.indexOf(k) < 0 && bad === null) bad = m;
    return '';
  });
  if (bad) throw new Error('Placeholder ' + bad + ' tidak dikenal. Yang boleh: ' + allowed.map(function(k) { return '{' + k + '}'; }).join(', ') + '.');
  if (/[{}]/.test(rest)) throw new Error('Tanda { } hanya untuk placeholder, misalnya {nama}.');
  return t;
}

/** Murni: kolom P → daftar jenis yang dimatikan. */
function _rmdOffFrom_(cell) {
  return String(cell == null ? '' : cell).split(',').map(function(x) { return x.trim().toLowerCase(); }).filter(String);
}
function _rmdIsOff_(client, jenis, push) {
  // Fase AD1: klien yang ditahan (cuti/sakit/nonaktif) tidak menerima pengingat, kecuali HOLD_KEEP_TYPES (Cuti.gs).
  if (push ? !_planPushOk_(jenis) : !_planReminderOk_(jenis)) return true;   // push = Web Push (Push.gs)   // Fase AF: Starter hanya pengingat dasar
  if (client && client.hold && HOLD_KEEP_TYPES.indexOf(jenis) === -1) return true;
  if (client && client.giziOnly && (jenis === 'booking-minggu' || jenis === 'kembali-latihan')) return true;   // klien gizi saja tidak diajak booking
  if (client && client.lock && client.lock.length) { var lf = _lockKindFeature_(jenis); if (lf && client.lock.indexOf(lf) !== -1) return true; }   // Fase AH: jenis milik fitur yang dikunci coach
  return ((client && client.off) || []).indexOf(jenis) !== -1;
}

/** Murni: label tombol "Nama · fakta" maksimal TELEGRAM_BUTTON_TEXT_MAX karakter; fakta dipertahankan, nama dipotong. */
function _rmdButtonLabel_(name, fact) {
  var max = TELEGRAM_BUTTON_TEXT_MAX;
  var n = String(name == null ? '' : name).trim(), f = String(fact == null ? '' : fact).trim();
  if (!f) return n.length > max ? n.slice(0, max - 1) + '…' : n;
  var suffix = ' · ' + f;
  if ((n + suffix).length <= max) return n + suffix;
  var room = max - suffix.length;
  if (room >= 3) return n.slice(0, room - 1) + '…' + suffix;
  return (n + suffix).slice(0, max - 1) + '…';
}

/** 'YYYY-MM-DD' → 'Rabu 1 Okt'. */
function _rmdDateLabel_(dateStr) {
  var p = String(dateStr).split('-');
  var d = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10)));
  return BOOKING_DAY_NAMES[d.getUTCDay()] + ' ' + parseInt(p[2], 10) + ' ' + RMD_MONTHS[parseInt(p[1], 10) - 1];
}

/**
 * Murni: pesan Telegram untuk Coach + tombol. items = [{name, phone (62…), fact, text}].
 * Header pendek untuk Coach; teks untuk klien hanya ada di dalam link tombol.
 */
function _rmdDigestMessage_(title, dateLabel, items, noPhoneNames) {
  var text = '🔔 <b>' + _escHtml_(title) + '</b> · ' + _escHtml_(dateLabel) + ' · ' + items.length + ' klien\n' +
    'Tekan nama → WhatsApp terbuka dengan pesan siap kirim.';
  if (noPhoneNames && noPhoneNames.length) {
    text += '\n📵 Tanpa nomor: ' + noPhoneNames.slice(0, 8).map(_escHtml_).join(', ') +
      (noPhoneNames.length > 8 ? ' dan ' + (noPhoneNames.length - 8) + ' lainnya' : '');
  }
  var buttons = items.map(function(it) { return { text: _rmdButtonLabel_(it.name, it.fact), url: _waLink_(it.phone, it.text) }; });
  return { text: text, buttons: buttons };
}

/**
 * Kirim digest. Tanpa penerima = tidak ada pesan, dianggap selesai. @returns {boolean} true = selesai.
 * T-2254: bila ringkasan email diminta (_emailDigestWanted_), digest juga dikirim ke email coach. Saat itu tiap
 * saluran punya baris ReminderLog sendiri (`jenis|slot|telegram`, `jenis|slot|email`), jadi tick ulang hanya mengirim
 * saluran yang belum 'ok' (tidak pernah dobel). Email mati = jalur lama persis (tanpa baris tambahan).
 */
function _rmdSendDigest_(title, dateLabel, items, noPhoneNames) {
  if (!items.length) { Logger.log(title + ': tidak ada penerima, tidak ada yang dikirim.'); return true; }
  items = _rmdEnItems_(_rmdCurJob_ && _rmdCurJob_.jenis, items);   // Fase AM: klien 'en' mendapat teks Inggris (W13)
  if (_rmdCurJob_ && _rmdCurJob_.rewrite) { _rmdCurJob_.items = items; return false; }   // T-3508: hanya menghitung ulang teks (_notifRewriteDigests_)
  var m = _rmdDigestMessage_(title, dateLabel, items, noPhoneNames);
  // Fase AL Wave 3: daftar ini juga disimpan untuk "Kirim pengingat" di panel (+ push ke coach).
  var saved = false;
  try { saved = _notifLogDigest_(title, dateLabel, items, noPhoneNames) === true; } catch (e) { Logger.log('Simpan daftar pengingat gagal: ' + e); }
  var tgReady = _telegramReady_();
  if (!_emailDigestWanted_(tgReady)) {
    var r = kirimTelegramTombol_(m.text, m.buttons);
    Logger.log(title + ': ' + JSON.stringify(r));
    return (!r.skipped && r.sent > 0 && r.failed === 0) || (saved && !!r.skipped);
  }
  var job = _rmdCurJob_;
  var done = function (target) { return !!job && _alreadySent_(job.jenis, job.slot, target); };
  var mark = function (target, ok) { if (job) _logReminder_(job.jenis, job.slot, target, ok ? 'ok' : 'gagal'); };
  var tgOk = true, mailOk = true;
  if (tgReady && !done('telegram')) {
    var t = kirimTelegramTombol_(m.text, m.buttons);
    Logger.log(title + ' (Telegram): ' + JSON.stringify(t));
    tgOk = !t.skipped && t.sent > 0 && t.failed === 0;
    mark('telegram', tgOk);
  }
  if (!done('email')) {
    var e = kirimEmailTombol_(m.text, m.buttons, title, items.length);
    Logger.log(title + ' (email): ' + JSON.stringify(e));
    mailOk = e.sent > 0;
    // Kuota email hampir habis dan Telegram siap: Telegram sudah membawa ringkasannya, email tidak dicoba lagi.
    if (!mailOk && e.skipped === 'kuota' && tgReady && tgOk) mailOk = true;
    mark('email', e.sent > 0);
  }
  return (tgOk && mailOk) || (saved && !tgReady);
}

/** Telegram siap kirim (guard sama dengan kirimTelegramTombol_). */
function _telegramReady_() {
  var props = PropertiesService.getScriptProperties();
  var ids = String(props.getProperty('TELEGRAM_CHAT_IDS') || '').split(',').map(function(id) { return id.trim(); }).filter(String);
  return props.getProperty('TELEGRAM_ENABLED') !== 'false' && !!props.getProperty('TELEGRAM_BOT_TOKEN') && ids.length > 0;
}

var NOTIF_EMAIL_MODES = ['off', 'on', 'auto'];

/** T-2254: NOTIF_EMAIL_REMINDERS = off (bawaan) | on | auto (email hanya bila Telegram belum diatur). */
function _notifEmailMode_() {
  var v = String(PropertiesService.getScriptProperties().getProperty('NOTIF_EMAIL_REMINDERS') || '').trim().toLowerCase();
  return NOTIF_EMAIL_MODES.indexOf(v) >= 0 ? v : 'off';
}

function _emailDigestWanted_(tgReady) {
  var mode = _notifEmailMode_();
  if (mode === 'on') return true;
  if (mode === 'auto') return !(tgReady == null ? _telegramReady_() : tgReady);
  return false;
}

/**
 * Murni: pemberitahuan Telegram (HTML <b>, <i>, <a href>) → email. Subjek = baris pertama tanpa tag/emoji. Nomor 6+ digit
 * disamarkan (kecuali di dalam href wa.me); hanya tautan https yang dipertahankan.
 * @returns {{subject: string, html: string}}
 */
function _notifEmailFromAlert_(pesan) {
  var raw = String(pesan == null ? '' : pesan);
  var plain = raw.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  var first = plain.split(/\r?\n/).map(function(x) { return x.trim(); }).filter(String)[0] || 'Pemberitahuan';
  first = first.replace(/\d{6,}/g, '').replace(/\s+/g, ' ').trim();
  if (first.length > 80) first = first.slice(0, 79) + '…';
  var links = [];
  var body = raw.replace(/<a\s+href=(["'])(.*?)\1\s*>(.*?)<\/a>/gi, function(_, q, href, label) {
    var url = String(href).replace(/&amp;/g, '&');
    if (!/^https:\/\//i.test(url)) return label;
    links.push({ url: url, label: label });
    return '\u0003' + (links.length - 1) + '\u0004';
  });
  var html = _rmdTgToEmailHtml_(body.replace(/\d{6,}/g, function(m) { return m.replace(/\d/g, '•'); }));
  html = html.replace(/\u0003(\d+)\u0004/g, function(_, i) {
    var l = links[Number(i)];
    return '<a href="' + _rmdAttr_(l.url) + '" style="display:inline-block;padding:10px 16px;background:#111;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">' +
      _rmdTgToEmailHtml_(l.label) + '</a>';
  });
  return {
    subject: 'XNK: ' + first,
    html: '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111"><p style="margin:0 0 12px">' + html + '</p>' +
      '<p style="margin:16px 0 0;font-size:12px;color:#666">Pemberitahuan otomatis. Atur di Pengaturan → Notifikasi Admin.</p></div>'
  };
}

/** Coach klien ini ('' = tidak ada): opts.coachId, atau coach pada baris klien opts.memberId. */
function _notifCoachOf_(opts) {
  if (!opts) return '';
  if (opts.coachId) return String(opts.coachId);
  if (!opts.memberId) return '';
  var id = String(opts.memberId).trim();
  var found = _findMemberRow_(function(row) { return String(row[0]).trim() === id; });
  return found ? String(found.row[10] || '').trim() : '';
}

/**
 * Murni: daftar penerima = email pemilik (bila diminta) + email coach klien (bila diatur), tanpa dobel.
 * Coach diatur lewat setCoachEmail; alamat itu sendiri sudah berarti "ya", jadi tidak ikut saklar pemilik.
 */
function _notifEmailTargets_(ownerWanted, ownerTo, coachTo) {
  var seen = {}, out = [];
  [ownerWanted ? ownerTo : '', coachTo].forEach(function(raw) {
    String(raw || '').split(',').forEach(function(x) {
      var a = x.trim(), k = a.toLowerCase();
      if (a && !seen[k]) { seen[k] = 1; out.push(a); }
    });
  });
  return out;
}

/** Kirim pemberitahuan (yang sama dengan Telegram) ke email pemilik dan/atau coach klien. true = terkirim. Kuota habis = dilewati. */
function _notifEmailAlert_(pesan, opts) {
  var wanted = !(opts && opts.email === false) && _emailDigestWanted_();   // email:false = pemilik sudah punya email sendiri untuk kejadian ini
  var ownerTo = '';
  if (wanted) { try { ownerTo = String(_notifEmailRecipient_() || '').trim(); } catch (e) { ownerTo = ''; } }
  var coachTo = '';
  try { coachTo = _coachEmailOf_(_notifCoachOf_(opts)); } catch (e) { coachTo = ''; }
  var to = _notifEmailTargets_(wanted, ownerTo, coachTo);
  if (!to.length) return false;
  var mail = _notifEmailFromAlert_(pesan);
  return _mailSend_({ to: to.join(', '), subject: mail.subject, htmlBody: mail.html });
}

/** Murni: HTML Telegram (<b>, <i>, teks sudah di-escape) → HTML email aman. Tag lain dibuang. */
function _rmdTgToEmailHtml_(teks) {
  return String(teks == null ? '' : teks)
    .replace(/<(\/?)(b|i)>/g, '\u0001$1$2\u0002')
    .replace(/<[^>]*>/g, '')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\u0001(\/?)b\u0002/g, '<$1strong>')
    .replace(/\u0001(\/?)i\u0002/g, '<$1em>')
    .replace(/\r?\n/g, '<br>');
}

/** Murni: atribut HTML aman. */
function _rmdAttr_(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;');
}

/**
 * Murni: email ringkasan dari digest Telegram. Subjek tanpa nomor; nomor WA hanya ada di dalam href wa.me.
 * Hanya tombol https://wa.me/… yang dipakai (sama dengan yang dibawa Telegram).
 * @returns {{subject: string, html: string}}
 */
function _rmdEmailFromDigest_(teks, buttons, title, count, lang) {
  var t = String(title == null ? '' : title).replace(/[\r\n]+/g, ' ').replace(/\d{6,}/g, '').trim();
  if (lang === 'en') return _rmdEmailEn_(teks, buttons, t, count);   // Fase AM: pemilik akun memilih English
  var subject = 'Pengingat: ' + t.toLowerCase() + ' (' + (Number(count) || 0) + ' klien)';
  var btns = _cleanButtons_(buttons).filter(function(b) { return /^https:\/\/wa\.me\//i.test(b.url); });
  var html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">' +
    '<p style="margin:0 0 12px">' + _rmdTgToEmailHtml_(teks).replace(/Tekan nama/, 'Klik nama') + '</p>' +
    btns.map(function(b) {
      return '<p style="margin:0 0 8px"><a href="' + _rmdAttr_(b.url) + '" style="display:inline-block;padding:10px 16px;' +
        'background:#111;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">' +
        _escHtml_(String(b.text).replace(/\d{6,}/g, '')) + '</a></p>';
    }).join('') +
    '<p style="margin:16px 0 0;font-size:12px;color:#666">Ringkasan pengingat otomatis. Atur di Pengaturan → Notifikasi Admin.</p></div>';
  return { subject: subject, html: html };
}

/**
 * T-2254: kirim ringkasan pengingat ke email coach (_notifEmailRecipient_), satu email per jenis per tick.
 * Kuota email di bawah cadangan = dilewati ({skipped:'kuota'}).
 * @returns {{sent: number, skipped: string}}
 */
function kirimEmailTombol_(teks, buttons, jenis, count) {
  var res = { sent: 0, skipped: '' };
  var to = '';
  try { to = String(_notifEmailRecipient_() || '').trim(); } catch (e) { to = ''; }
  if (!to) { res.skipped = 'tanpa-email'; return res; }
  var lang = '';
  try { lang = _coachLang_(); } catch (e) { lang = ''; }
  var mail = _rmdEmailFromDigest_(teks, buttons, jenis, count == null ? _cleanButtons_(buttons).length : count, lang);
  try {
    if (_mailSend_({ to: to, subject: mail.subject, htmlBody: mail.html })) res.sent = 1;
    else res.skipped = 'kuota';
  } catch (e) {
    Logger.log('Email ringkasan gagal: ' + e);
    res.skipped = 'gagal';
  }
  return res;
}

/** Job aktif sekarang? (saklar utama + saklar jenis). */
function _rmdJobActive_(jenis) {
  return PropertiesService.getScriptProperties().getProperty('RMD_ENABLED') === 'true' && _rmdJobEnabled_(jenis);
}

/** Contoh isi placeholder untuk pratinjau di Pengaturan (memakai kalimat tidur asli bila sudah diisi). */
function _rmdSampleVars_(jenis) {
  var sleep = String(PropertiesService.getScriptProperties().getProperty('RMD_TPL_SLEEP') || '').trim();
  var v = { nama: 'Budi' };
  if (RMD_VARIASI_JENIS.indexOf(jenis) >= 0) v.personal = '';
  if (jenis === 'sesi-besok') { v.jam = '07:00'; v.coach = 'dengan Coach Dika'; v.tidur = '\n\n😴 ' + (sleep || 'Tidur cukup malam ini ya.'); }
  else if (jenis === 'booking-minggu') v.slot = '• Rabu 1/10 07:00\n• Rabu 1/10 08:00\n• Kamis 2/10 17:00';
  else if (jenis === 'rekap-bulanan') { v.bulan = 'September'; v.sesi = '8'; v.berat = '\n⚖️ Berat −2,1 kg'; v.pinggang = '\n📏 Pinggang −3 cm'; v.streak = '\n🔥 Streak 5 minggu'; v.link = RMD_PORTAL_URL; }
  else if (jenis === 'selamat-milestone') v.badge = '25 sesi';
  else if (jenis === 'tes-ulang') { v.terakhir = '12 Sep'; v.link = RMD_PORTAL_URL; }
  else if (jenis === 'kembali-latihan') v.link = RMD_PORTAL_URL;
  else if (jenis === 'ulang-tahun' || jenis === 'hidup-sehat') { /* hanya {nama} */ }
  else if (jenis === 'tagihan') { v.nama = 'Budi'; v.paket = 'Regular 8'; v.sisa = '300.000'; }
  else if (jenis === 'ringkasan-owner') { v.bulan = 'September'; v.sesi = '58'; v.jam = '58'; v.klienbaru = '3'; v.pendapatan = 'Rp 6.500.000'; v.target = '\nTarget sesi: 58 dari 80'; }
  else if (jenis === 'waktunya-ukur') { v.terakhir = ' Terakhir Kakak mencatat tanggal 12 Sep.'; v.link = RMD_PORTAL_URL; }
  else if (jenis === 'hasil-tes') { v.hasil = '• Push-up: 20 → 28 kali / 1 menit (naik 8)\n• Plank: 45 → 70 detik (naik 25)'; v.link = RMD_PORTAL_URL; }
  else if (jenis === 'pasca-sesi') { v.dilatih = '\n🏋️ Hari ini: squat, lunges, plank'; v.fokus = '\n🎯 Berikutnya: perdalam teknik squat'; v.sisa = '5 dari 8'; }
  else if (jenis === 'ringkasan-latihan') { v.tanggal = '14 Okt'; v.ringkas = '• Bench press: 60 kg × 10, 65 kg × 8\n• Squat: 80 kg × 8 (3 set)'; v.rekor = '\n🏆 Rekor baru: Bench press (est. 1RM 82 kg)'; v.volume = '2.640'; }
  else if (jenis === 'evaluasi-paket') v.link = RMD_PORTAL_URL;
  else if (jenis === 'pr') v.pr = '• Latihan mobilitas (telat, tenggat 28/9)\n• Catat makan 3 hari (tenggat 2/10)';
  else v.tip = '\n\n💡 Sarapan telur dan oatmeal, minum air putih dulu.';
  return v;
}

/** Admin: pratinjau teks klien dari template (kosong = bawaan) dengan contoh data. */
function previewReminderText(token, jenis, tpl) {
  requireAdmin_(token);
  var j = String(jenis == null ? '' : jenis).trim();
  if (!RMD_PLACEHOLDERS[j]) throw new Error('Jenis pengingat ini tidak punya template pesan.');
  var t = String(tpl == null ? '' : tpl).trim() === '' ? RMD_TPL_DEFAULT[j] : _rmdValidateTpl_(j, tpl);
  return { text: _rmdFill_(t, _rmdSampleVars_(j)) };
}

/** Tulis header P1 bila masih kosong (tidak menimpa kolom buatan sendiri). */
function _ensureRemindOffCol_(sheet) {
  var h = sheet.getRange(1, MEMBER_REMIND_OFF_COL);
  if (h.getValue() === '') { h.setValue(MEMBER_REMIND_OFF_HEADER); h.setFontWeight('bold'); }
  return h.getValue() === MEMBER_REMIND_OFF_HEADER;
}

/** Admin: jenis pengingat yang dimatikan untuk satu klien. prefs = { off: ['pr', 'booking-minggu'] }. */
function setMemberReminderPrefs(token, memberId, prefs) {
  requireAdmin_(token);
  var id = String(memberId == null ? '' : memberId).trim();
  if (!id) throw new Error('Klien tidak ditemukan');
  var known = REMINDER_JOBS.map(function(j) { return j.jenis; });
  var off = (prefs && Array.isArray(prefs.off)) ? prefs.off : null;
  if (!off) throw new Error('Pengaturan pengingat klien tidak valid.');
  var clean = [];
  off.forEach(function(x) {
    var k = String(x == null ? '' : x).trim().toLowerCase();
    if (known.indexOf(k) < 0) throw new Error('Jenis pengingat tidak dikenal: ' + k + '.');
    if (clean.indexOf(k) < 0) clean.push(k);
  });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    var sheet = _getMemberDataSheet_();
    if (!_ensureRemindOffCol_(sheet)) throw new Error('Kolom P di MemberData sudah dipakai untuk hal lain. Kosongkan/ganti dulu.');
    var ids = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues();
    for (var i = 1; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === id) {
        sheet.getRange(i + 1, MEMBER_REMIND_OFF_COL).setValue(clean.join(','));
        return { id: id, reminderOff: clean };
      }
    }
    throw new Error('Klien tidak ditemukan');
  } finally {
    lock.releaseLock();
  }
}

/** Indeks klien untuk pengingat sesi: { id: {id, name, phone (62… atau null), off} }. */
function _rmdMemberIndex_() {
  var idx = {}, held = _holdMapToday_();
  _getMemberDataSheet_().getDataRange().getValues().slice(1).forEach(function(row) {
    if (!row || !row[0]) return;
    var id = String(row[0]).trim();
    var total = parseInt(row[8], 10); if (isNaN(total)) total = 10;
    idx[id] = { id: id, name: String(row[1] || '').trim(), phone: _rmdNormalizePhone_(row[2]), off: _rmdOffFrom_(row[15]), remaining: total - (parseInt(row[9], 10) || 0), hold: !!held[id] };
  });
  return idx;
}

/**
 * Handler 'sesi-besok' (T-122): satu tombol per klien yang punya sesi besok.
 * Jam & coach dari jadwal; kalimat tidur (RMD_TPL_SLEEP) ikut di dalam pesan klien.
 */
function sendSesiBesokDigest_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  var tomorrow = _wibParts_(new Date(now.getTime() + 86400000)).date;
  var groups = {}, order = [];
  _getSchedulesAll_().forEach(function(s) {
    var st = String(s.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'completed') return;
    var d = new Date(s.start);
    if (isNaN(d.getTime()) || _wibParts_(d).date !== tomorrow) return;
    var key = String(s.memberId).trim() || ('tel:' + s.phone);
    if (!groups[key]) { groups[key] = { key: key, title: s.title, phone: s.phone, coach: s.coachName || '', times: [], t0: d.getTime() }; order.push(key); }
    groups[key].times.push({ t: d.getTime(), label: Utilities.formatDate(d, _tz_(), 'HH:mm') });
    if (!groups[key].coach && s.coachName) groups[key].coach = s.coachName;
  });
  if (!order.length) { Logger.log('Sesi besok: tidak ada sesi besok.'); return true; }

  var members = _rmdMemberIndex_();
  var sleep = String(PropertiesService.getScriptProperties().getProperty('RMD_TPL_SLEEP') || '').trim();
  var pool = _rmdVariantPool_(), act = _rmdActivity_(_getSchedulesAll_());
  var groupsSorted = order.map(function(k) { return groups[k]; }).sort(function(a, b) { return a.t0 - b.t0; });
  var items = [], noPhone = [];
  groupsSorted.forEach(function(g) {
    var m = members[g.key];
    var name = (m && m.name) || String(g.title || '').trim() || 'Klien';
    if (m && _rmdIsOff_(m, 'sesi-besok')) return;
    var phone = m ? m.phone : _rmdNormalizePhone_(g.phone);
    if (!phone) { noPhone.push(name); return; }
    g.times.sort(function(a, b) { return a.t - b.t; });
    var jam = g.times.map(function(x) { return x.label; }).join(' dan ');
    items.push({
      name: name, phone: phone, fact: g.times[0].label, enV: { jam: jam.split(' dan ').join(' and ') },
      text: _rmdClientText_(pool, 'sesi-besok', tomorrow, { id: g.key, name: name, phone: phone, remaining: m ? m.remaining : 0 },
        { jam: jam, coach: g.coach ? 'dengan ' + _coachLabel_(g.coach) : '', tidur: sleep ? '\n\n😴 ' + sleep : '' }, act, { banyak: g.times.length > 1, noKangen: true })
    });
  });
  return _rmdSendDigest_('Sesi besok', _rmdDateLabel_(tomorrow), items, noPhone);
}

// ##############################################################################
// BAGIAN: D4 Rekap bulanan, Selamat milestone, Waktunya ukur
// ##############################################################################
// Sama seperti jenis lain: satu pesan Telegram ke Coach, satu tombol WhatsApp per klien dengan
// pesan yang sudah ditulis untuk klien. Data dari Progress (Kode.gs), jadwal selesai, badge.

var RMD_PORTAL_URL = 'https://book.xnkbooking.my.id';
var RMD_MONTHS_FULL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
var MEMBER_BADGE_GIVEN_COL = 18;            // Kolom R "Badge Diselamati" (1-based)
var MEMBER_BADGE_GIVEN_HEADER = 'Badge Diselamati';
var UKUR_EVERY_DAYS = 14;
var MILESTONE_RECENT_DAYS = 14;             // hanya klien yang masih aktif berlatih yang diselamati

/** Murni: 0 atau 1, berganti tiap minggu (Senin–Minggu), dihitung sejak Senin 5 Jan 2026. Minggu genap (0) = jadwal "tiap dua minggu". */
function _weekParity_(iso) {
  var a = _weekStart_(iso).split('-'), b = [2026, 1, 5];
  var weeks = Math.round((Date.UTC(+a[0], +a[1] - 1, +a[2]) - Date.UTC(b[0], b[1] - 1, b[2])) / (7 * 86400000));
  return ((weeks % 2) + 2) % 2;
}

/** Murni: bulan sebelum tanggal ini → { from, to, label } */
function _prevMonthRange_(todayIso) {
  var p = String(todayIso).split('-').map(Number), y = p[0], m = p[1] - 1;
  if (m === 0) { m = 12; y--; }
  var pad = function(n) { return ('0' + n).slice(-2); };
  var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: y + '-' + pad(m) + '-01', to: y + '-' + pad(m) + '-' + pad(last), label: RMD_MONTHS_FULL[m - 1] };
}

function _daysBetween_(fromIso, toIso) {
  var a = String(fromIso).split('-'), b = String(toIso).split('-');
  return Math.round((Date.UTC(+b[0], +b[1] - 1, +b[2]) - Date.UTC(+a[0], +a[1] - 1, +a[2])) / 86400000);
}

/** Murni: 72.4 → "72,4"; -2.1 → "−2,1"; tanda plus untuk naik. */
function _rmdSigned_(v) {
  var n = Math.round(Math.abs(v) * 10) / 10, t = String(n).replace('.', ',');
  if (n === 0) return '0';
  return v < 0 ? '−' + t : (v > 0 ? '+' + t : t);
}

/**
 * Murni: perubahan satu ukuran selama satu bulan. Pembanding = catatan terakhir SEBELUM bulan itu, atau catatan
 * pertama di bulan itu kalau belum ada. null kalau kurang dari dua titik data.
 */
function _monthChange_(entries, key, from, to) {
  var pts = (entries || []).filter(function(e) { return e[key] !== '' && e[key] != null; });
  var inMonth = pts.filter(function(e) { return e.tanggal >= from && e.tanggal <= to; });
  if (!inMonth.length) return null;
  var before = pts.filter(function(e) { return e.tanggal < from; });
  var base = before.length ? before[before.length - 1] : inMonth[0];
  var last = inMonth[inMonth.length - 1];
  if (base === last) return null;
  return Math.round((last[key] - base[key]) * 10) / 10;
}

/** Satu kali baca sheet Progress → { memberId: [entri urut tanggal] }. */
function _progressByMember_() {
  var out = {};
  _progressSheet_().getDataRange().getValues().slice(1).forEach(function(r) {
    if (!r[0]) return;
    var id = String(r[1]).trim();
    (out[id] = out[id] || []).push({ tanggal: _isoDateCell_(r[2]), berat: r[3] === '' ? '' : Number(r[3]), pinggang: r[4] === '' ? '' : Number(r[4]) });
  });
  Object.keys(out).forEach(function(k) { out[k].sort(function(a, b) { return a.tanggal < b.tanggal ? -1 : (a.tanggal > b.tanggal ? 1 : 0); }); });
  return out;
}

/** Handler 'rekap-bulanan': tiap tanggal 1, klien yang latihan atau mencatat progres bulan lalu. */
function sendRekapBulananDigest_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  var today = _wibParts_(now).date, range = _prevMonthRange_(today);
  var schedules = _getSchedulesAll_(), members = _rmdMemberIndex_(), byMember = _progressByMember_();
  var sessions = {};
  schedules.forEach(function(sc) {
    if (String(sc.status || '').toLowerCase() !== 'completed') return;
    var d = new Date(sc.start);
    if (isNaN(d.getTime())) return;
    var day = Utilities.formatDate(d, _tz_(), 'yyyy-MM-dd');
    if (day < range.from || day > range.to) return;
    var id = String(sc.memberId).trim();
    sessions[id] = (sessions[id] || 0) + 1;
  });
  var tpl = _rmdTemplate_('rekap-bulanan'), items = [], noPhone = [];
  Object.keys(members).map(function(k) { return members[k]; }).sort(function(a, b) { return a.name.localeCompare(b.name); }).forEach(function(m) {
    var entries = byMember[m.id] || [];
    var n = sessions[m.id] || 0;
    var hasEntry = entries.some(function(e) { return e.tanggal >= range.from && e.tanggal <= range.to; });
    if (!n && !hasEntry) return;
    if (_rmdIsOff_(m, 'rekap-bulanan')) return;
    if (!m.phone) { noPhone.push(m.name); return; }
    var db = _monthChange_(entries, 'berat', range.from, range.to), dp = _monthChange_(entries, 'pinggang', range.from, range.to);
    var streak = _streak_(_completedWeeks_(schedules, m.id).weeks, today);
    items.push({
      name: m.name, phone: m.phone, fact: n + ' sesi', enV: { bulan: _enMonthLabel_(range.label), sesi: n },
      text: _rmdFill_(tpl, {
        nama: m.name, bulan: range.label, sesi: n,
        berat: db === null ? '' : '\n⚖️ Berat ' + (db === 0 ? 'tetap' : _rmdSigned_(db) + ' kg'),
        pinggang: dp === null ? '' : '\n📏 Pinggang ' + (dp === 0 ? 'tetap' : _rmdSigned_(dp) + ' cm'),
        streak: streak >= 2 ? '\n🔥 Streak ' + streak + ' minggu' : '',
        link: RMD_PORTAL_URL
      })
    });
  });
  return _rmdSendDigest_('Rekap bulanan', range.label, items, noPhone);
}

/** Tulis "sudah diselamati" di kolom R. Tanpa lock sendiri: dipanggil dari runReminderTick yang sudah memegang lock skrip. */
function _rmdMarkBadgesGiven_(map) {
  var ids = Object.keys(map);
  if (!ids.length) return;
  var sheet = _getMemberDataSheet_();
  var head = sheet.getRange(1, MEMBER_BADGE_GIVEN_COL);
  if (head.getValue() === '') { head.setValue(MEMBER_BADGE_GIVEN_HEADER); head.setFontWeight('bold'); }
  else if (head.getValue() !== MEMBER_BADGE_GIVEN_HEADER) throw new Error('Kolom R di MemberData sudah dipakai untuk hal lain. Kosongkan/ganti dulu.');
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    var id = String(data[i][0]).trim();
    if (!map[id]) continue;
    var cur = _rmdOffFrom_(data[i][MEMBER_BADGE_GIVEN_COL - 1]);
    map[id].forEach(function(b) { if (cur.indexOf(b) === -1) cur.push(b); });
    sheet.getRange(i + 1, MEMBER_BADGE_GIVEN_COL).setValue(cur.join(','));
  }
}

/** Murni: dari daftar badge baru, yang tertinggi per jenis (sesi / streak). */
function _highestFreshBadges_(fresh) {
  var best = {};
  fresh.forEach(function(b) { if (!best[b.kind] || b.need > best[b.kind].need) best[b.kind] = b; });
  return Object.keys(best).map(function(k) { return best[k]; });
}

/**
 * Handler 'selamat-milestone': klien yang meraih badge dan belum diselamati (kolom R).
 * Hanya badge tertinggi per jenis yang disebut; yang lebih rendah ikut ditandai. Klien yang sudah lama
 * tidak berlatih ditandai diam-diam (bukan diselamati). Penandaan baru ditulis SETELAH Telegram terkirim.
 */
function sendMilestoneDigest_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  var isTest = !!(ctx && ctx.slot === 'tes');
  var today = _wibParts_(now).date, since = _addDaysIso_(today, -MILESTONE_RECENT_DAYS);
  var schedules = _getSchedulesAll_();
  var data = _getMemberDataSheet_().getDataRange().getValues().slice(1);
  var tpl = _rmdTemplate_('selamat-milestone'), items = [], noPhone = [], toMark = {}, held = _holdMapToday_();
  data.forEach(function(row) {
    if (!row || !row[0] || held[String(row[0]).trim()]) return;   // Fase AD1: diselamati sesudah kembali
    var id = String(row[0]).trim(), given = _rmdOffFrom_(row[MEMBER_BADGE_GIVEN_COL - 1]);
    var cw = _completedWeeks_(schedules, id);
    var fresh = _badges_(cw.completed, _bestStreak_(cw.weeks)).filter(function(b) { return b.earned && given.indexOf(b.id) === -1; });
    if (!fresh.length) return;
    toMark[id] = fresh.map(function(b) { return b.id; });
    var lastDay = '';
    schedules.forEach(function(sc) {
      if (String(sc.memberId).trim() !== id || String(sc.status || '').toLowerCase() !== 'completed') return;
      var d = new Date(sc.start);
      if (isNaN(d.getTime())) return;
      var day = Utilities.formatDate(d, _tz_(), 'yyyy-MM-dd');
      if (day > lastDay) lastDay = day;
    });
    if (!lastDay || lastDay < since) return;                      // lama tidak berlatih: tandai diam-diam
    var member = { id: id, name: String(row[1] || '').trim(), phone: _rmdNormalizePhone_(row[2]), off: _rmdOffFrom_(row[15]) };
    if (_rmdIsOff_(member, 'selamat-milestone')) return;
    if (!member.phone) { noPhone.push(member.name); return; }
    var top = _highestFreshBadges_(fresh);
    items.push({
      name: member.name, phone: member.phone, fact: top[0].label.replace(' berturut-turut', ''),
      text: _rmdFill_(tpl, { nama: member.name, badge: top.map(function(b) { return b.label; }).join(' dan ') })
    });
  });
  var ok = _rmdSendDigest_('Selamat milestone', _rmdDateLabel_(today), items, noPhone);
  if (ok && !isTest) _rmdMarkBadgesGiven_(toMark);
  return ok;
}

/** Handler 'waktunya-ukur': klien aktif yang catatan terakhirnya 14+ hari lalu (atau belum pernah). */
function sendUkurDigest_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  var today = _wibParts_(now).date;
  var pools = _loadClientPools_(), byMember = _progressByMember_();
  var tpl = _rmdTemplate_('waktunya-ukur'), items = [];
  pools.active.filter(function(c) { return !_rmdIsOff_(c, 'waktunya-ukur'); }).forEach(function(c) {
    var list = byMember[c.id] || [];
    var last = list.length ? list[list.length - 1].tanggal : '';
    var days = last ? _daysBetween_(last, today) : null;
    if (last && days < UKUR_EVERY_DAYS) return;
    var dm = last ? last.split('-') : null;
    items.push({
      name: c.name, phone: c.phone, fact: last ? days + ' hari' : 'baru',
      text: _rmdFill_(tpl, { nama: c.name, link: RMD_PORTAL_URL, terakhir: last ? ' Terakhir Kakak mencatat tanggal ' + parseInt(dm[2], 10) + ' ' + RMD_MONTHS[parseInt(dm[1], 10) - 1] + '.' : '' })
    });
  });
  return _rmdSendDigest_('Waktunya ukur', _rmdDateLabel_(today), items, pools.skippedNames);
}

/** Murni: apakah 'YYYY-MM-DD' (tanggal lahir) jatuh pada hari-bulan yang sama dengan `today`? */
function _isBirthdayToday_(birth, today) {
  var b = String(birth || '').trim(), t = String(today || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(b) && b.slice(5) === t.slice(5);
}

var TES_ULANG_EVERY_DAYS = 28;

/** Handler 'tes-ulang': klien aktif yang tes kebugaran terakhirnya 28+ hari lalu. Yang belum pernah dites ada di daftar "Perlu perhatian". */
function sendTesUlangDigest_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  var today = _wibParts_(now).date;
  var pools = _loadClientPools_(), last = {};
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('FitnessTests');
  if (sheet) sheet.getDataRange().getValues().slice(1).forEach(function(r) { var k = String(r[1]).trim(), d = _isoDateCell_(r[2]); if (!last[k] || d > last[k]) last[k] = d; });
  var tpl = _rmdTemplate_('tes-ulang'), items = [];
  pools.active.filter(function(c) { return !_rmdIsOff_(c, 'tes-ulang') && last[c.id] && _daysBetween_(last[c.id], today) >= TES_ULANG_EVERY_DAYS; }).forEach(function(c) {
    var dm = last[c.id].split('-');
    items.push({ name: c.name, phone: c.phone, fact: 'tes ulang', text: _rmdFill_(tpl, { nama: c.name, terakhir: parseInt(dm[2], 10) + ' ' + RMD_MONTHS[parseInt(dm[1], 10) - 1], link: RMD_PORTAL_URL }) });
  });
  return _rmdSendDigest_('Tes ulang', _rmdDateLabel_(today), items, pools.skippedNames);
}

/** Handler 'hidup-sehat': tiap pagi, tombol WhatsApp ajakan hidup sehat + cardio ke semua klien aktif. */
function sendHidupSehatDigest_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  var today = _wibParts_(now).date;
  var pools = _loadClientPools_();
  var pool = _rmdVariantPool_(), act = _rmdActivity_(_getSchedulesAll_());
  var items = pools.all.filter(function(c) { return !_rmdIsOff_(c, 'hidup-sehat'); }).map(function(c) {
    return { name: c.name, phone: c.phone, fact: '', text: _rmdClientText_(pool, 'hidup-sehat', today, c, {}, act) };
  });
  return _rmdSendDigest_('Hidup sehat', _rmdDateLabel_(today), items, pools.allSkippedNames);
}

/** Handler 'ulang-tahun': klien aktif yang ulang tahunnya hari ini (kolom U MemberData "Tanggal Lahir"). */
function sendUlangTahunDigest_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  var today = _wibParts_(now).date;
  var pools = _loadClientPools_();
  var rows = _getMemberDataSheet_().getDataRange().getValues().slice(1), births = {};
  rows.forEach(function(r) { if (r[0]) births[String(r[0]).trim()] = r[20]; });
  var tpl = _rmdTemplate_('ulang-tahun'), items = [];
  pools.active.filter(function(c) { return !_rmdIsOff_(c, 'ulang-tahun') && _isBirthdayToday_(births[c.id], today); }).forEach(function(c) {
    items.push({ name: c.name, phone: c.phone, fact: 'ulang tahun', text: _rmdFill_(tpl, { nama: c.name }) });
  });
  return _rmdSendDigest_('Ulang tahun', _rmdDateLabel_(today), items, pools.skippedNames);
}

/** Handler 'tagihan' (Fase H): tombol WhatsApp ke klien dengan tagihan belum lunas > 3 hari. Hanya bila Keuangan aktif. */
function sendTagihanDigest_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  if (!_finOn_()) return true;
  var today = _wibParts_(now).date;
  var tpl = _rmdTemplate_('tagihan'), items = [];
  var payments = _finRead_('Pembayaran'), members = _finMembersById_();
  // Keuangan Gelombang 4: lewat jatuh tempo (bukan lagi "> 3 hari"); bukti menunggu dicek, klien ditahan atau yang
  // mematikan pengingat tagihan dilewati.
  var waiting = {}, idx = _rmdMemberIndex_();
  _finRead_('BuktiBayar').forEach(function(c) { if (c.Status === 'menunggu') waiting[String(c['ID Tagihan'])] = true; });
  _finRead_('Tagihan').forEach(function(b) {
    if (b['Diarsipkan Pada'] || waiting[String(b['ID Tagihan'])]) return;
    var v = _finBillView_(b, payments, members);
    if (v.remaining <= 0 || v.lateDays <= 0 || !v.phone) return;
    var c = idx[v.memberId];
    if (c && (c.hold || (c.off || []).indexOf('tagihan') !== -1)) return;
    items.push({ name: String(v.name).split(' ')[0], phone: v.phone, fact: 'sisa ' + _money_(v.remaining, 'Rp' + v.remaining), enV: { paket: v.packageName, sisa: _money_(v.remaining, 'Rp' + String(v.remaining).replace(/\B(?=(\d{3})+(?!\d))/g, ',')) }, text: _rmdFill_(_coachCur_() === 'IDR' ? tpl : String(tpl).replace(/Rp\s?\{sisa\}/g, '{sisa}'), { nama: String(v.name).split(' ')[0], paket: v.packageName, sisa: _money_(v.remaining, String(v.remaining).replace(/\B(?=(\d{3})+(?!\d))/g, '.')) }) });
  });
  return _rmdSendDigest_('Tagihan', _rmdDateLabel_(today), items, []);
}

/** Handler 'ringkasan-owner': satu pesan Telegram ke pemilik tentang bulan LALU. Tanpa tombol klien. */
function sendRingkasanOwner_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  var today = _wibParts_(now).date, p = today.split('-').map(Number);
  var y = p[1] === 1 ? p[0] - 1 : p[0], m = p[1] === 1 ? 12 : p[1] - 1;
  var sum = _monthSummary_(y, m);
  if (!sum.sessions && !sum.newClients && !sum.revenue) { Logger.log('Ringkasan owner: tidak ada data bulan lalu.'); return true; }
  if (!_telegramReady_()) return false;
  var rp = function(n) { return _money_(n, 'Rp ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')); };
  var lines = sum.targets.map(function(t) { return '\n' + t.label + ': ' + (t.key === 'pendapatan' ? rp(t.actual) + ' dari ' + rp(t.goal) : t.actual + ' dari ' + t.goal) + (t.actual >= t.goal ? ' ✅' : ''); });
  var text = _rmdFill_(_rmdTemplate_('ringkasan-owner'), {
    bulan: RMD_MONTH_NAMES_ID[m - 1] + ' ' + y, sesi: sum.sessions, jam: sum.hours, klienbaru: sum.newClients, pendapatan: rp(sum.revenue), target: lines.join('')
  });
  kirimNotifTelegram_(_escHtml_(text), { type: 'ringkasan' });
  return true;
}
var RMD_MONTH_NAMES_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

// ##############################################################################
// BAGIAN: T-45 Digest Booking Minggu
// ##############################################################################

// =============================================================================
// ReminderBooking.gs — T-45: Digest "Booking Minggu" (F1) untuk Coach via Telegram.
// Dipanggil oleh runReminderTick (ReminderTick.gs) lewat REMINDER_JOBS.handler.
// Bergantung: Reminder.gs (_selectBookableClients_, _waLink_, kirimTelegramTombol_),
// ReminderTick.gs (_wibParts_), _getSchedulesAll_ (Kode.gs).
//
// ASUMSI (cocokkan dengan PRD/Kode.gs, ubah di sini bila beda):
//  - Satu sesi = 1 jam, satu Coach → slot jam terisi bila ada jadwal (status bukan
//    'cancelled'/'completed') yang MULAI di jam itu.
//  - Jam buka = _businessHours_() (Kode.gs; bisa diubah di Pengaturan, default Minggu 06–12, lainnya 06–21; jam akhir tidak dihitung).
//  - "3 slot kosong terdekat" = dari jam penuh berikutnya sampai 7 hari ke depan.
// Pesan ini untuk Coach: tiap tombol membuka WhatsApp ke satu klien yang masih
// bisa booking (A4), dengan teks berisi 3 slot tadi (Coach tinggal tekan kirim).
// =============================================================================

// Hanya untuk tes (testNearestFreeSlots) agar hasil deterministik; handler memakai _businessHours_().
var BOOKING_DAY_HOURS = { 0: [6, 12], 1: [6, 21], 2: [6, 21], 3: [6, 21], 4: [6, 21], 5: [6, 21], 6: [6, 21] };
var BOOKING_DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
var BOOKING_MAX_SLOTS = 3;
var BOOKING_LOOKAHEAD_DAYS = 7;

// _escHtml_ dipakai dari Kode.gs (sudah ada di sana; duplikat dihapus agar tidak bentrok nama global).

/**
 * Fungsi murni (mudah dites). schedules = hasil _getSchedulesAll_(), now = Date.
 * @returns {Array<{date:string,hour:number,day:number,label:string}>} maks n slot kosong, urut waktu.
 */
function _nearestFreeSlots_(schedules, now, n, dayHours, lookaheadDays, avail) {
  // Satu mesin slot (_freeSlots_), sama dengan Landing & portal: kapasitas per coach, jam kerja, cuti.
  var bookings = (schedules || []).filter(function(s) {
    var st = String(s.status || '').toLowerCase();
    return st !== 'available' && st !== 'cancelled';
  }).map(function(s) { return { start: s.start, end: s.end, coachId: String(s.coachId || '') }; });
  var days = _freeSlots_({
    businessHours: dayHours,
    coaches: ((avail && avail.coaches) || []).map(_slotCoach_),
    rules: (avail && avail.rules) || [], timeOff: (avail && avail.timeOff) || [],
    bookings: bookings, from: _wibParts_(now).date, days: lookaheadDays + 1, now: now
  });
  var end = now.getTime() + lookaheadDays * 24 * 3600000;
  var out = [];
  days.forEach(function(day) {
    day.hours.forEach(function(x) {
      if (out.length >= n || x.free <= 0) return;
      var at = _tzAt_(day.date, _slotTime_(x) + ':00');
      if (at > end) return;
      var dm = day.date.split('-');
      out.push({
        date: day.date, hour: x.hour, day: day.dow,
        label: BOOKING_DAY_NAMES[day.dow] + ' ' + parseInt(dm[2], 10) + '/' + parseInt(dm[1], 10) + ' ' + _slotTime_(x)
      });
    });
  });
  return out;
}

/**
 * Handler REMINDER_JOBS 'booking-minggu'. ctx = {slot, now}.
 * @returns {boolean} true = selesai (terkirim, atau memang tidak ada yang perlu dikirim);
 *                    false = Telegram dilewati/gagal → dicatat 'gagal', dicoba lagi di tick berikut.
 */
function sendBookingMingguDigest_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  var pools = _loadClientPools_();
  var clients = pools.all.filter(function(c) { return !_rmdIsOff_(c, 'booking-minggu') && (c.slots > 0 || c.remaining <= 0); });   // bisa booking, atau paket habis (ajakan perpanjang)
  if (!clients.length) { Logger.log('Booking Minggu: tidak ada klien yang bisa booking.'); return true; }

  var slots = _nearestFreeSlots_(_getSchedulesAll_(), now, BOOKING_MAX_SLOTS, _businessHours_(), BOOKING_LOOKAHEAD_DAYS,
    { coaches: _activeCoaches_(), rules: _coachRules_(), timeOff: _coachTimeOff_(false) });
  if (!slots.length) { Logger.log('Booking Minggu: tidak ada slot kosong.'); return true; }

  var slotText = slots.map(function(s) { return '• ' + s.label; }).join('\n');
  var pool = _rmdVariantPool_(), act = _rmdActivity_(_getSchedulesAll_()), iso = _wibParts_(now).date;
  var items = [];
  clients.forEach(function(c) {
    var habis = c.remaining <= 0;
    var text = _rmdClientText_(pool, 'booking-minggu', iso, c, { slot: slotText }, act, { habis: habis });
    if (text) items.push({ name: c.name, phone: c.phone, fact: habis ? 'paket habis' : 'sisa ' + c.slots, enJ: habis ? 'booking-habis' : '', text: text });
  });
  return _rmdSendDigest_('Booking minggu', _rmdDateLabel_(iso), items, pools.skippedNames);
}

/** Tes murni (tanpa sheet/Telegram). Lempar error bila gagal. */


// ##############################################################################
// BAGIAN: T-46 Digest PR
// ##############################################################################

// =============================================================================
// ReminderPR.gs — T-46: Digest "PR" (F3) untuk Coach via Telegram.
// Handler job 'pr' di REMINDER_JOBS (ReminderTick.gs), default tiap hari 08:00 WIB.
// Bergantung: Kode.gs (_tasksSheet_, _parseTanggalDMY_), Reminder.gs
// (_loadClientPools_, _waLink_, kirimTelegramTombol_), ReminderBooking.gs (_escHtml_).
//
// ASUMSI (PRD tidak terunggah; ubah di sini bila beda):
//  - PR yang diingatkan: status 'todo' dengan tenggat SEBELUM hari ini (telat),
//    hari ini, atau besok. PR tanpa tenggat / tenggat lebih jauh tidak diingatkan.
//  - Hanya klien aktif (A3: nomor WA valid & sisa sesi > 0). Klien lain dilewati.
//  - Ringkasan dikirim ke Coach; tiap tombol membuka WhatsApp ke satu klien
//    dengan daftar PR-nya (Coach tinggal menekan kirim).
// =============================================================================

var PR_DIGEST_MAX_TITLES = 4;      // judul PR per klien di teks WhatsApp
var PR_DIGEST_MAX_LINES = 40;      // baris klien di pesan Telegram (batas 4096 karakter)

/**
 * Fungsi murni (mudah dites).
 * taskRows = baris sheet Tasks (tanpa header, kolom A–M), activeClients = hasil
 * _loadClientPools_().active, today = Date tengah malam waktu skrip.
 * @returns {Array<{client:Object, late:Array, today:Array, tomorrow:Array}>}
 *          urut: paling banyak telat dulu, lalu nama.
 */
function _buildPrDigest_(taskRows, activeClients, today) {
  var byId = {};
  (activeClients || []).forEach(function(c) { byId[c.id] = { client: c, late: [], today: [], tomorrow: [] }; });
  var t0 = today.getTime(), DAY = 86400000;

  (taskRows || []).forEach(function(row) {
    if (!row || !row[0]) return;
    if (String(row[6] || 'todo') !== 'todo') return;
    var entry = byId[String(row[1]).trim()];
    if (!entry) return;
    var due = _parseTanggalDMY_(String(row[5] == null ? '' : row[5]).trim());
    if (!due) return;
    var d = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
    var item = { title: String(row[2] || '').trim(), due: due };
    if (d < t0) entry.late.push(item);
    else if (d === t0) entry.today.push(item);
    else if (d === t0 + DAY) entry.tomorrow.push(item);
  });

  return Object.keys(byId).map(function(k) { return byId[k]; })
    .filter(function(e) { return e.late.length + e.today.length + e.tomorrow.length > 0; })
    .sort(function(a, b) { return (b.late.length - a.late.length) || a.client.name.localeCompare(b.client.name); });
}

function _prDueLabel_(d) { return d.getDate() + '/' + (d.getMonth() + 1); }

/** Isi placeholder {pr}: daftar judul PR klien (maks PR_DIGEST_MAX_TITLES). */
function _prItemsText_(e) {
  var all = e.late.concat(e.today, e.tomorrow), shown = all.slice(0, PR_DIGEST_MAX_TITLES);
  var lines = shown.map(function(t) {
    var tag = e.late.indexOf(t) >= 0 ? 'telat, ' : '';
    return '• ' + t.title + ' (' + tag + 'tenggat ' + _prDueLabel_(t.due) + ')';
  });
  if (all.length > shown.length) lines.push('…dan ' + (all.length - shown.length) + ' PR lain.');
  return lines.join('\n');
}

/** Fakta singkat untuk label tombol: "2 telat" atau "3 PR". */
function _prFact_(e) {
  return e.late.length ? e.late.length + ' telat' : (e.today.length + e.tomorrow.length) + ' PR';
}

/**
 * Handler REMINDER_JOBS 'pr'. ctx = {slot, now}.
 * @returns {boolean} true = selesai (terkirim / tidak ada yang perlu dikirim);
 *                    false = Telegram dilewati/gagal → dicoba lagi di tick berikut.
 */
function sendPrDigest_(ctx) {
  var now = (ctx && ctx.now) || new Date();
  var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var pools = _loadClientPools_();
  var active = pools.active.filter(function(c) { return !_rmdIsOff_(c, 'pr'); });
  var rows = _tasksSheet_().getDataRange().getValues().slice(1);
  var list = _buildPrDigest_(rows, active, today);
  if (!list.length) { Logger.log('PR digest: tidak ada PR yang perlu diingatkan.'); return true; }

  var pool = _rmdVariantPool_(), act = _rmdActivity_(_getSchedulesAll_()), iso = _wibParts_(now).date;
  var items = list.map(function(e) {
    var n = e.late.length + e.today.length + e.tomorrow.length;
    return { name: e.client.name, phone: e.client.phone, fact: _prFact_(e), enV: { n: n }, text: _rmdClientText_(pool, 'pr', iso, e.client, { pr: _prItemsText_(e) }, act, { banyak: n > 1 }) };
  });
  return _rmdSendDigest_('PR', _rmdDateLabel_(_wibParts_(now).date), items, pools.skippedNames);
}

/** Tes murni (tanpa sheet/Telegram). Lempar error bila gagal. */


// =============================================================================
// BAGIAN: T-47 Tidur di reminder malam
// =============================================================================
// Kalimat tidur (properti RMD_TPL_SLEEP, diatur lewat T-40) ditambahkan ke
// sendDailyReminderEmail HANYA di run malam (trigger 20:00). Run pagi (05:00)
// tidak berubah. Properti kosong (default) = perilaku lama persis.
// Sengaja tidak bergantung pada RMD_ENABLED: kalimat kosong sudah berarti mati.

var RMD_EVENING_FROM_HOUR = 12; // jam >= 12 (zona waktu skrip, WIB) dianggap run malam

/** Murni: kalimat tidur untuk jam tertentu, atau '' bila bukan malam / belum diisi. */
function _sleepLineFor_(hour, tpl) {
  var t = String(tpl == null ? '' : tpl).trim();
  if (!t) return '';
  return (hour >= RMD_EVENING_FROM_HOUR) ? t : '';
}

/** Dipanggil sendDailyReminderEmail. Tidak pernah melempar (gagal baca → ''). */
function _sleepLine_(hour) {
  try {
    return _sleepLineFor_(hour, PropertiesService.getScriptProperties().getProperty('RMD_TPL_SLEEP'));
  } catch (e) {
    Logger.log('Kalimat tidur dilewati: ' + e);
    return '';
  }
}

/** Tes T-47 (murni, tanpa efek samping). Jalankan dari editor. */


// =============================================================================
// BAGIAN: T-48 sendReminderTest (admin)
// =============================================================================
// Dipanggil dari tombol "Kirim tes" di Pengaturan → Pengingat (T-50):
//   google.script.run.sendReminderTest(token, 'pr' | 'booking-minggu' | 'tidur')
// Perilaku:
//   - requireAdmin_ di baris pertama; jenis di luar daftar → error Indonesia.
//   - Menjalankan handler asli SEKARANG, tanpa cek RMD_ENABLED / saklar jenis / jam,
//     dan TANPA menyentuh ReminderLog, jadi slot asli tidak "terpakai".
//   - Pesan asli didahului satu pesan Telegram "🧪 TES" agar jelas ini bukan jadwal.
//   - 'tidur' hanya mengirim pratinjau kalimat RMD_TPL_SLEEP (email malam asli tidak
//     dipicu, supaya tidak mengirim email ganda / menyentuh throttle harian).
//   - Throttle 15 detik per jenis (mencegah spam dari tombol).
// Hasil: {jenis, terkirim:boolean, pesan:string}. `terkirim` false + pesan = alasan.

var RMD_TEST_JENIS = ['sesi-besok', 'booking-minggu', 'pr', 'tidur', 'makan-pagi', 'makan-sore', 'rekap-bulanan', 'selamat-milestone', 'waktunya-ukur', 'tes-ulang', 'ulang-tahun', 'hidup-sehat', 'ringkasan-owner', 'tagihan', 'kembali-latihan'];
var RMD_TEST_MIN_GAP_MS = 15000;

/** Murni: nama jenis valid → jenis itu sendiri; selain itu lempar error. */
function _rmdTestResolve_(jenis) {
  var j = String(jenis == null ? '' : jenis).trim();
  if (RMD_TEST_JENIS.indexOf(j) < 0) {
    throw new Error('Jenis pengingat tidak dikenal: ' + (j || '(kosong)') + '. Pilihan: ' + RMD_TEST_JENIS.join(', ') + '.');
  }
  return j;
}

function sendReminderTest(token, jenis) {
  requireAdmin_(token);
  var j = _rmdTestResolve_(jenis);
  if (!_telegramReady_()) {
    return { jenis: j, terkirim: false, pesan: 'Telegram belum diatur atau dimatikan (cek TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_IDS, dan saklar Telegram).' };
  }
  if (!_rmdThrottle_('test_' + j, RMD_TEST_MIN_GAP_MS)) {
    return { jenis: j, terkirim: false, pesan: 'Tunggu beberapa detik sebelum mengirim tes yang sama lagi.' };
  }

  kirimNotifTelegram_('🧪 <b>TES pengingat: ' + _escHtml_(j) + '</b>\nIni pesan percobaan, bukan jadwal otomatis.');

  if (j === 'tidur') {
    var line = String(PropertiesService.getScriptProperties().getProperty('RMD_TPL_SLEEP') || '').trim();
    if (!line) return { jenis: j, terkirim: false, pesan: 'Kalimat tidur belum diisi, jadi pengingat malam tidak menambahkan apa pun.' };
    kirimNotifTelegram_('😴 ' + _escHtml_(line));
    return { jenis: j, terkirim: true, pesan: 'Pratinjau kalimat tidur terkirim ke Telegram.' };
  }

  var handler = { 'rekap-bulanan': sendRekapBulananDigest_, 'selamat-milestone': sendMilestoneDigest_, 'waktunya-ukur': sendUkurDigest_, 'tes-ulang': sendTesUlangDigest_, 'kembali-latihan': sendKembaliLatihanDigest_, 'ulang-tahun': sendUlangTahunDigest_, 'hidup-sehat': sendHidupSehatDigest_, 'ringkasan-owner': sendRingkasanOwner_, 'tagihan': sendTagihanDigest_, 'sesi-besok': sendSesiBesokDigest_, 'pr': sendPrDigest_, 'booking-minggu': sendBookingMingguDigest_,
                  'makan-pagi': sendMakanPagiDigest_, 'makan-sore': sendMakanSoreDigest_ }[j];
  var ok;
  try {
    ok = handler({ slot: 'tes', now: new Date() }) === true;
  } catch (e) {
    Logger.log('sendReminderTest ' + j + ' error: ' + e);
    return { jenis: j, terkirim: false, pesan: 'Gagal menjalankan pengingat: ' + (e && e.message || e) };
  }
  // Handler mengembalikan true juga saat memang tidak ada yang perlu dikirim.
  return { jenis: j, terkirim: ok,
           pesan: ok ? 'Selesai. Bila tidak ada pesan digest di Telegram, berarti tidak ada klien/PR/slot yang memenuhi syarat saat ini.'
                     : 'Pengiriman ke Telegram gagal sebagian atau seluruhnya. Lihat log eksekusi.' };
}

/** Tes T-48 (murni, tanpa efek samping). Jalankan dari editor. */


// ##############################################################################
// BAGIAN: T-70 MealTips + rotasi tip deterministik
// ##############################################################################

// =============================================================================
// T-70: sheet "MealTips" + _pickTip_(waktu, tanggal). Dipakai digest Makan (T-72)
// dan kartu portal (T-74). Bergantung: getOrCreateSheet_ (Kode.gs).
//
// Kolom: A Waktu ('pagi' | 'sore') · B Tip · C Aktif ('ya' = boleh dipakai).
// Sheet dibuat KOSONG; isi tip datang dari T-75 dan hanya baris Aktif='ya' yang
// dipakai (Coach menandai 'ya' setelah menyetujui). Tanpa tip aktif → '' (pemanggil
// melewati bagian tip, tidak error).
//
// Rotasi: indeks = (jumlah hari sejak 1970-01-01 dari `tanggal`) mod (jumlah tip
// aktif untuk waktu itu). Hasil sama untuk tanggal yang sama, berganti tiap hari,
// tidak butuh state. Menambah/menghapus tip menggeser urutan (wajar).
// =============================================================================

var MEALTIPS_HEADERS = ['Waktu', 'Tip', 'Aktif'];
var MEALTIPS_WAKTU = ['pagi', 'sore'];

/** Sheet MealTips (kosong bila baru). Semua kolom Plain Text. */
function _mealTipsSheet_() {
  var sheet = getOrCreateSheet_('MealTips', MEALTIPS_HEADERS);
  sheet.getRange('A:C').setNumberFormat('@');
  return sheet;
}

/** Murni: 'YYYY-MM-DD' → jumlah hari sejak epoch (UTC), atau null bila tidak valid. */
function _tipDayNumber_(tanggal) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(tanggal == null ? '' : tanggal).trim());
  if (!m) return null;
  var y = +m[1], mo = +m[2], d = +m[3];
  var t = Date.UTC(y, mo - 1, d);
  var chk = new Date(t);
  if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== mo - 1 || chk.getUTCDate() !== d) return null;
  return Math.floor(t / 86400000);
}

/**
 * Murni (mudah dites). rows = nilai sheet TANPA header ([[waktu, tip, aktif], ...]).
 * @returns {string} tip terpilih, atau '' bila waktu/tanggal tidak valid atau tak ada tip aktif.
 */
function _pickTipFrom_(rows, waktu, tanggal) {
  var w = String(waktu == null ? '' : waktu).trim().toLowerCase();
  if (MEALTIPS_WAKTU.indexOf(w) < 0) return '';
  var day = _tipDayNumber_(tanggal);
  if (day === null) return '';
  var pool = [];
  (rows || []).forEach(function(r) {
    if (!r) return;
    if (String(r[0] == null ? '' : r[0]).trim().toLowerCase() !== w) return;
    if (String(r[2] == null ? '' : r[2]).trim().toLowerCase() !== 'ya') return;
    var tip = String(r[1] == null ? '' : r[1]).trim();
    if (tip) pool.push(tip);
  });
  if (!pool.length) return '';
  return pool[((day % pool.length) + pool.length) % pool.length];
}

/**
 * Tip untuk waktu ('pagi'|'sore') & tanggal ('YYYY-MM-DD', WIB). Tidak pernah
 * melempar error: gagal baca sheet → ''.
 */
function _pickTip_(waktu, tanggal) {
  try {
    var sheet = _mealTipsSheet_();
    var last = sheet.getLastRow();
    if (last < 2) return '';
    return _pickTipFrom_(sheet.getRange(2, 1, last - 1, 3).getValues(), waktu, tanggal);
  } catch (e) {
    Logger.log('MealTips dilewati: ' + e);
    return '';
  }
}

/** Tes T-70 (murni, tanpa sheet). Jalankan dari editor. */


// ##############################################################################
// BAGIAN: T-71 Klien paket core
// ##############################################################################

// =============================================================================
// T-71: _selectCoreClients_() — klien AKTIF (A3: nomor WA valid & sisa sesi > 0)
// yang paketnya berkategori `core` di PriceList (join MemberData.packageId ↔
// PriceList.id). Dipakai digest Makan (T-72), toggle profil (T-73), kartu portal (T-74).
//
// ASUMSI (ubah di sini bila beda):
//  - Kategori dicocokkan setelah trim + huruf kecil (getPriceList sudah menormalkan).
//  - getPriceList() hanya mengembalikan paket Status Aktif = TRUE. Klien yang paketnya
//    sudah dinonaktifkan di PriceList TIDAK dianggap core (tidak ketemu di join).
//  - Klien tanpa Paket ID Aktif tidak dianggap core.
//  - Tidak ada paket core sama sekali di PriceList → hasil kosong + log peringatan (T-01).
// =============================================================================

var CORE_CATEGORY = 'core';

/**
 * Murni (mudah dites). activeClients = pools.active (punya .packageId),
 * packages = hasil getPriceList() ({id, kategori}).
 * @returns {{clients:Array, corePackages:number}}
 */
function _filterCoreClients_(activeClients, packages) {
  var coreIds = {}, n = 0;
  (packages || []).forEach(function(p) {
    if (!p || String(p.kategori == null ? '' : p.kategori).trim().toLowerCase() !== CORE_CATEGORY) return;
    var id = String(p.id == null ? '' : p.id).trim();
    if (!id || coreIds[id]) return;
    coreIds[id] = true; n++;
  });
  var clients = (activeClients || []).filter(function(c) {
    var pid = String(c && c.packageId != null ? c.packageId : '').trim();
    return !!pid && coreIds[pid] === true;
  });
  return { clients: clients, corePackages: n };
}

/** @returns {{clients:Array, skipped:number, corePackages:number}} klien aktif berpaket core */
function _selectCoreClients_() {
  var pools = _loadClientPools_();
  // 2026-10: pengingat makan untuk semua klien aktif, tidak lagi khusus paket core.
  return { clients: pools.all, skipped: pools.allSkippedNames.length, skippedNames: pools.allSkippedNames };   // termasuk paket habis
}

/** Tes T-71 (murni, tanpa sheet). Jalankan dari editor. */


// ##############################################################################
// BAGIAN: T-72 Digest Makan pagi & sore
// ##############################################################################

// =============================================================================
// T-72: digest "Makan" (F2) untuk Coach via Telegram, jenis 'makan-pagi' (bawaan
// 06:00 WIB) dan 'makan-sore' (bawaan 16:00 WIB). Bergantung: _selectCoreClients_ (T-71),
// _pickTip_ (T-70), _waLink_, kirimTelegramTombol_, _escHtml_, _wibParts_.
//
// Alur: pilih tip hari ini (rotasi) → tanpa tip aktif, TIDAK ada yang dikirim (return true,
// dilog) → tiap klien core (klien aktif berpaket core) dapat satu tombol WhatsApp berisi
// sapaan + tip. Tip hanya berasal dari sheet MealTips baris Aktif='ya' (T-75); kode ini
// tidak menambahkan angka kalori/berat apa pun.
//
// Opt-out per klien: kolom O MemberData (T-73); kosong = ikut, 'tidak' = tidak ikut.
// Jenis ini bawaan MATI, jadi tidak terkirim sebelum diaktifkan lewat properti.
// =============================================================================

var MAKAN_LABEL = { pagi: '🍳 Makan Pagi', sore: '🥗 Makan Sore' };

/**
 * Handler bersama. @returns {boolean} true = selesai (terkirim / memang tak ada yang dikirim);
 * false = Telegram dilewati/gagal → dicoba lagi di tick berikut.
 */
function _sendMakanDigest_(waktu, ctx) {
  var now = (ctx && ctx.now) || new Date();
  var jenis = 'makan-' + waktu;
  var sel = _selectCoreClients_();
  var iso = _wibParts_(now).date;
  // 2026-11: klien baru (RMD_NEW_DAYS hari) pagi + sore; lainnya satu pesan makan sehari (_rmdMakanTurn_).
  var clients = sel.clients.filter(function(c) { return c.mealOn !== false && !_rmdIsOff_(c, jenis) && _rmdMakanTurn_(c, iso, waktu); });   // T-73 (kolom O) + T-123 (kolom P)
  if (!clients.length) { Logger.log('Makan ' + waktu + ': tidak ada klien dengan reminder makan aktif.'); return true; }
  var tip = String(_pickTip_(waktu, iso) || '').trim();   // opsional: teks variasi sudah berisi saran makan
  var schedules = _getSchedulesAll_();
  var pool = _rmdVariantPool_(), act = _rmdActivity_(schedules), sesi = _rmdSesiCtx_(schedules, iso);
  var kalMap = {}, gizi = {}, logged = {};
  try { kalMap = _nutBulkCalories_(); } catch (e) { Logger.log('Baris target kalori dilewati: ' + e); }
  // Data gizi hanya memilih teks di server (tujuan, anggaran, pantangan, kemarin mencatat ya/tidak); tidak ada yang ikut terkirim.
  try { gizi = _nutBulkProfile_(); logged = _nutBulkLogged_(_rmdIsoOf_(_rmdDayNum_(iso) - 1)); } catch (e) { Logger.log('Profil gizi dilewati: ' + e); }
  var rabu = _rmdDow_(iso) === 2;
  var items = clients.map(function(c) {
    var id = String(c.id).trim(), s = sesi[id] || {}, g = gizi[id];
    var opts = {
      profil: g || {}, cek: rabu && waktu === 'sore', baruHari: _rmdNewDay_(c.join, iso),
      sesi: s.today ? 'latihan' : (waktu === 'pagi' && s.doneYesterday ? 'pulih' : ''),
      catat: g ? (logged[id] ? 'ya' : 'yuk') : ''
    };
    return { name: c.name, phone: c.phone, fact: '', text: _rmdClientText_(pool, jenis, iso, c, { tip: tip ? '\n\n💡 ' + tip : '', jam: s.today || '' }, act, opts) + _nutReminderLine_(kalMap[id]) };
  });
  return _rmdSendDigest_(waktu === 'pagi' ? 'Makan pagi' : 'Makan sore', _rmdDateLabel_(_wibParts_(now).date), items, sel.skippedNames);
}

function sendMakanPagiDigest_(ctx) { return _sendMakanDigest_('pagi', ctx); }
function sendMakanSoreDigest_(ctx) { return _sendMakanDigest_('sore', ctx); }

/** Tes T-72 (murni, tanpa sheet/Telegram). Jalankan dari editor. */


// ##############################################################################
// BAGIAN: T-73 Kolom O "Reminder Makan Aktif" di MemberData
// ##############################################################################

// =============================================================================
// T-73: saklar reminder makan per klien. Kolom O (indeks 14) MemberData, di ujung
// kanan setelah "Kunci Link" (N). MEMBERDATA_HEADERS di Kode.gs SENGAJA tidak diubah
// (dipakai lebar setValues migrasi); header O ditulis di sini bila sel O1 masih kosong.
//
// Nilai sel: kosong / 'ya' = aktif (bawaan, klien lama tetap ikut), 'tidak' = nonaktif.
// Admin: setMemberMealReminder(token, memberId, aktif). Profil klien membawa
// `mealReminder` (boolean) lewat _memberPublicProfile_. Toggle di App.html hanya
// ditampilkan untuk klien paket core.
// =============================================================================

var MEMBER_MEAL_COL = 15;                                  // Kolom O (1-based)
var MEMBER_MEAL_HEADER = 'Reminder Makan Aktif';

/** Murni: nilai sel kolom O → boolean. Hanya 'tidak' (huruf apa pun, dipangkas) yang mematikan. */
function _mealOnFrom_(cell) {
  return String(cell == null ? '' : cell).trim().toLowerCase() !== 'tidak';
}

/** Murni: input toggle (true/false/'true'/'false'/'ya'/'tidak') → boolean, atau lempar error. */
function _parseMealFlag_(v) {
  if (v === true || v === 'true' || v === 'ya') return true;
  if (v === false || v === 'false' || v === 'tidak') return false;
  throw new Error('Nilai reminder makan tidak valid.');
}

/** Tulis header O1 bila masih kosong (tidak menimpa kolom buatan sendiri). */
function _ensureMealCol_(sheet) {
  var h = sheet.getRange(1, MEMBER_MEAL_COL);
  if (h.getValue() === '') { h.setValue(MEMBER_MEAL_HEADER); h.setFontWeight('bold'); }
  return h.getValue() === MEMBER_MEAL_HEADER;
}

/** Admin: nyalakan/matikan reminder makan satu klien. @returns {{id:string, mealReminder:boolean}} */
function setMemberMealReminder(token, memberId, aktif) {
  requireAdmin_(token);
  var on = _parseMealFlag_(aktif);
  var id = String(memberId == null ? '' : memberId).trim();
  if (!id) throw new Error('Klien tidak ditemukan');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    var sheet = _getMemberDataSheet_();
    if (!_ensureMealCol_(sheet)) throw new Error('Kolom O di MemberData sudah dipakai untuk hal lain. Kosongkan/ganti dulu.');
    var ids = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues();
    for (var i = 1; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === id) {
        sheet.getRange(i + 1, MEMBER_MEAL_COL).setValue(on ? 'ya' : 'tidak');
        return _bumpAfter_(id, { id: id, mealReminder: on });
      }
    }
    throw new Error('Klien tidak ditemukan');
  } finally {
    lock.releaseLock();
  }
}

/** Tes T-73 (murni, tanpa sheet). Jalankan dari editor. */


// ##############################################################################
// BAGIAN: T-74 Kartu "Makan hari ini" di portal klien
// ##############################################################################

// =============================================================================
// T-74: getMyMealToday(memberToken) — dibaca kartu "Makan hari ini" di Dashboardku
// portal. Hanya untuk klien itu sendiri (requireMember_). Isi: tip makan pagi & sore
// hari ini (rotasi T-70, tanggal WIB) bila klien berpaket core; klien non-core
// mendapat {core:false} dan kartu tidak ditampilkan. Tanpa tip aktif → '' (kartu
// menampilkan keadaan kosong). Tidak ada angka kalori/berat; teks tip datang apa adanya
// dari sheet MealTips (baris Aktif='ya' yang disetujui Coach, T-75).
// Kartu tidak bergantung pada saklar reminder (T-73): saklar hanya mengatur digest ke Coach.
// =============================================================================

/** Murni: paket `packageId` berkategori core di daftar packages ({id, kategori})? */
function _isCorePackage_(packageId, packages) {
  var pid = String(packageId == null ? '' : packageId).trim();
  if (!pid) return false;
  return (packages || []).some(function(p) {
    return p && String(p.id == null ? '' : p.id).trim() === pid &&
      String(p.kategori == null ? '' : p.kategori).trim().toLowerCase() === CORE_CATEGORY;
  });
}

/** Murni: bentuk respons. Non-core → hanya {core:false} (tip tidak bocor). */
function _mealTodayFor_(isCore, tipPagi, tipSore, tanggal) {
  if (!isCore) return { core: false };
  return { core: true, date: String(tanggal || ''), pagi: String(tipPagi || ''), sore: String(tipSore || '') };
}

/** @returns {{core:boolean, date?:string, pagi?:string, sore?:string}} */
function getMyMealToday(memberToken) { return _mealForMember_(requireMember_(memberToken).row); }
function _mealForMember_(row) {
  // 2026-10: kartu makan untuk semua klien, tidak lagi khusus paket core.
  var date = _wibParts_(new Date()).date;
  return _mealTodayFor_(true, _pickTip_('pagi', date), _pickTip_('sore', date), date);
}

/** Tes T-74 (murni + penjaga akses, tanpa menulis apa pun). Jalankan dari editor. */