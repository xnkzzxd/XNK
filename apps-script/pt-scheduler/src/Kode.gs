// #############################################################################
// 🏋️  XNK — PREMIUM FITNESS WORKSPACE
//     BACKEND SCRIPT (Code.gs) — Versi Rapi & Terstruktur
// #############################################################################
//
// 📁 PETA STRUKTUR FILE
//    (pakai Ctrl+F / Cmd+F, cari tag "📁" atau "📂" di bawah untuk lompat cepat)
//
//    📁 00_CORE                    → Entry point & template rendering
//       ├─ doGet()
//       └─ include()
//
//    📁 01_CONFIG_SECURITY         → Login admin (PIN), login klien (nomor WA), token sesi
//       ├─ adminLogin() / checkAdminSession() / changeAdminPin()
//       ├─ memberLoginByPhone() / memberLoginByKey() / getMemberProfile()
//       └─ requireAdmin_() / requireMember_() / requireOwner_()   ← penjaga akses
//
//    📁 02_UTILS                   → Helper umum lintas modul
//       ├─ getOrCreateSheet_()
//       ├─ sanitizeValue()
//       └─ testDriveAccess()
//
//    📁 03_COACHES                 → Data pelatih
//       ├─ 📂 CRUD
//       │    ├─ getCoaches()
//       │    ├─ addCoach()
//       │    ├─ updateCoach()
//       │    └─ deleteCoach()
//       └─ 📂 PHOTO_UPLOAD
//            ├─ _getCoachPhotoFolder_()
//            └─ uploadCoachPhoto()
//
//    📁 04_MEMBERS                 → Data klien
//       ├─ 📂 CRUD
//       │    ├─ getMemberSessions()
//       │    ├─ getMembers()
//       │    ├─ addMember()
//       │    ├─ updateMemberProfile()
//       │    ├─ registerNewClient()
//       │    └─ deleteMember()
//       └─ 📂 PHOTO_UPLOAD
//            ├─ migrateMembersAddPhotoColumn()
//            ├─ _getMemberPhotoFolder_()
//            ├─ uploadMemberPhoto()
//            └─ updateMemberPhoto()
//
//    📁 05_SCHEDULES               → Jadwal & transaksi sesi
//       ├─ 📂 CRUD
//       │    ├─ getSchedules()
//       │    ├─ addSchedule()
//       │    ├─ updateScheduleData()
//       │    ├─ updateScheduleCoach()
//       │    └─ clientBookSchedule()
//       └─ 📂 STATUS
//            ├─ markSchedulesAsRead()
//            ├─ completeSession()
//            └─ deleteSchedule()
//
//    📁 06_NOTIFICATIONS           → Reminder harian (Email + Telegram)
//       ├─ setupDailyTrigger()
//       └─ sendDailyReminderEmail()
//
//    📁 07_PRICELIST               → Katalog paket harga
//       └─ getPriceList()
//
//    📁 08_AVAILABILITY            → Slot jadwal tersedia (publik)
//       └─ getPublicAvailability()
//
//    📁 09_TASKS                   → PR (Task) klien di luar gym
//       ├─ _tasksSheet_()
//       ├─ addTask() / updateTask() / deleteTask()   (admin)
//       ├─ getTasksForMember() / getTaskSummary()    (admin)
//       ├─ getMyTasks() / completeMyTask()           (klien)
//       ├─ deleteTaskGroup()                         (admin, hapus seluruh PR berulang)
//       └─ PR berulang: _nextRecurrence_ / _spawnNextTaskInstance_ / _rolloverRecurringTasks_
//       └─ helper validasi: _taskText_ / _taskDueDate_ / _taskEnum_
//       └─ Template PR (T-76): getTaskTemplates() / saveTaskTemplate() / deleteTaskTemplate()   (admin)
//
//    ⚠️  ATURAN KEAMANAN (baca section 01_CONFIG_SECURITY):
//    Semua fungsi top-level TANPA akhiran "_" bisa dipanggil siapa saja dari
//    browser. Fungsi admin wajib diawali requireAdmin_(token), fungsi portal
//    klien requireMember_(token). Fungsi pembantu wajib berakhiran "_".
//    Tes otomatis (pt-scheduler/tests) gagal kalau ada fungsi baru yang lupa dijaga.
// #############################################################################


// #############################################################################
// 📁 00_CORE — Entry Point & Template Rendering
// #############################################################################

function doGet(e) {
  // Cermin harga untuk situs statis (GitHub Action BookingPT): JSON publik, tanpa data klien.
  if (e && e.parameter && e.parameter.view === 'prices') {
    return ContentService.createTextOutput(JSON.stringify(getPriceListPublic())).setMimeType(ContentService.MimeType.JSON);
  }
  var page = e && e.parameter && e.parameter.view ? e.parameter.view : 'Index';
  // Hanya file HTML yang benar-benar ada. Nilai lain (termasuk ?view=public untuk
  // portal klien) jatuh ke Index, yang membaca parameter view sendiri di browser.
  var validPages = ['Index', 'Landing'];
  if (validPages.indexOf(page) === -1) page = 'Index';

  try { _applyPendingConfig_(false); } catch (err) { Logger.log('Pengaturan dari Drive gagal: ' + err); }

  // Ikon tab untuk halaman yang dibuka langsung (landing: situs publik; panel: xnk.my.id).
  const faviconUrl = page === 'Landing' ? 'https://xnkbooking.my.id/favicon.ico' : 'https://xnk.my.id/favicon.ico';
  return HtmlService.createTemplateFromFile(page).evaluate()
    .setFaviconUrl(faviconUrl)
    .setTitle('XNK Personal Training')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, minimum-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Pintu JSON (Phase AAA): halaman statis di GitHub Pages dan app klien mandiri memanggil fungsi server
// lewat fetch. Daftar fungsi yang boleh dipanggil ada di Api.gs (_apiTable_, dibuat dari
// tests/api-lists.js: fungsi publik, admin dan member; tidak pernah owner, trigger, doGet/doPost/include).
// Tiap fungsi tetap menjaga dirinya (requireAdmin_ / requireMember_ sebagai pernyataan pertama), jadi
// pintu ini tidak memberi izin baru. doPost anonim, jadi requireOwner_ selalu menolak.
const API_VERSION = 1;                   // naik bila bentuk jawaban doPost berubah tidak kompatibel
const APP_API_MAX_BYTES = 200000;        // batas isi permintaan biasa
const APP_API_PHOTO_BYTES = 1600000;     // foto progres sudah diperkecil di browser (~1280 px)
const APP_API_UPLOAD_BYTES = 7200000;    // unggahan foto/bukti lain; fungsinya sendiri membatasi base64 7.000.000
const API_BODY_LIMITS = { uploadMyProgressPhoto: APP_API_PHOTO_BYTES, uploadMemberPhoto: APP_API_UPLOAD_BYTES,
  uploadCoachPhoto: APP_API_UPLOAD_BYTES, uploadFinanceProof: APP_API_UPLOAD_BYTES };
function _appApi_() { return _apiTable_(); }
function _appApiReply_(obj) {
  obj.v = API_VERSION;
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
/** Body: {fn, args:[...], cid?, re?} sebagai teks biasa (text/plain, tanpa preflight CORS). Jawaban: {ok, data, v, dup?} atau {ok:false, error, auth, v, code?}.
 *  cid/re: nomor pesanan untuk kiriman ulang yang aman (Idem.gs). */
function args0_(req) { if (!Array.isArray(req.args)) req.args = []; return req.args; }
function doPost(e) {
  let idem = null;
  try {
    const raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    if (!raw || raw.length > APP_API_UPLOAD_BYTES) throw new Error('Permintaan tidak valid.');
    const req = JSON.parse(raw);
    const fn = req && req.fn;
    const api = _appApi_();
    if (typeof fn !== 'string' || !Object.prototype.hasOwnProperty.call(api, fn)) {
      // code 'unknown_fn': halaman lebih baru dari server ini (hub xnk.web.id, salinan coach belum diperbarui).
      return _appApiReply_({ ok: false, error: 'Permintaan tidak valid.', auth: false, code: typeof fn === 'string' ? 'unknown_fn' : 'bad_request' });
    }
    const limit = Object.prototype.hasOwnProperty.call(API_BODY_LIMITS, fn) ? API_BODY_LIMITS[fn] : APP_API_MAX_BYTES;
    if (raw.length > limit) throw new Error('Permintaan tidak valid.');
    _coachGate_(fn, args0_(req));   // Fase AE: token coach hanya untuk COACH_FNS, ID di argumen harus miliknya
    _readonlyGate_(fn);
    _planGate_(fn);   // Fase AF: fitur di luar paket coach (hub)
    _lockGate_(fn, args0_(req));   // Fase AH: fitur yang dikunci coach untuk klien ini (token klien saja)
    // T-2251: mode baca saja (langganan coach di hub) menolak fungsi tulis di sini saja
    // Pengaturan dari file Drive dulu diterapkan saat halaman dibuka (doGet); halaman statis tidak membukanya.
    try { _applyPendingConfig_(false); } catch (err) { Logger.log('Pengaturan dari Drive gagal: ' + err); }
    const args = args0_(req);
    idem = _idemBegin_(fn, req, args);   // kiriman ulang dengan nomor yang sama: jawaban pertama, tanpa menjalankan lagi
    if (idem && idem.hit) return _appApiReply_({ ok: true, data: idem.data, dup: true });
    // Fase W6b (T-1825): satu baris "speed rpc <fn>" per panggilan (run = kerja fungsi, json = salin jawaban). SPEED_TRACE=false mematikan.
    const tr = _traceStart_();
    const data = _tp_(tr, 'run', function () { return api[fn].apply(null, args); });
    const out = _tp_(tr, 'json', function () { return _plainJson_(data === undefined ? null : data); });
    _traceEnd_(tr, 'rpc ' + fn);
    _idemDone_(idem, out);
    return _appApiReply_({ ok: true, data: out });
  } catch (err) {
    if (idem && !idem.hit) _idemFail_(idem);
    const msg = String(err && err.message ? err.message : err);
    const bad = { ok: false, error: msg.replace(AUTH_ERROR_PREFIX + ': ', ''), auth: msg.indexOf(AUTH_ERROR_PREFIX) === 0 };
    if (err && (err.code === 'readonly' || err.code === 'inflight' || err.code === 'owner_only' || err.code === 'locked' || /^plan/.test(String(err.code || '')))) bad.code = err.code;
    if (err && err.code === 'locked') { bad.lock = err.lockKey || ''; bad.reason = err.lockReason || ''; }   // Fase AH
    return _appApiReply_(bad);
  } finally {
    _coachScope_ = null;   // Fase AE: lingkup coach hanya untuk satu panggilan
    _coachGateFn_ = null;
  }
}

/**
 * Versi server untuk pembangun hub xnk.web.id (T-2220): halaman tiap coach dibangun dari commit yang sama dengan
 * Library yang dipakai spreadsheet coach itu. Publik dan tanpa data: hanya versi API dan sidik build Library
 * (produksi: lib = null).
 * @return {{api: number, lib: ?{hash: string, commit: string}}}
 */
function getServerInfo() {
  const b = typeof LIB_BUILD !== 'undefined' ? LIB_BUILD : null;
  return { api: API_VERSION, lib: b ? { hash: String(b.hash || ''), commit: String(b.commit || '') } : null };
}

/**
 * Include helper untuk modular HTML components.
 * Memungkinkan file GAS HTML dipisah menjadi partials.
 * Digunakan dalam template: <?!= include('Theme.html') ?>
 * Standard Google Apps Script pattern.
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}


// #############################################################################
// 📁 01_CONFIG_SECURITY — Login Admin, Link Member, Token Sesi
// #############################################################################
//
// Web app ini dibuka "Anyone" dan berjalan sebagai akun pemilik, jadi SETIAP
// fungsi top-level di file .gs bisa dipanggil siapa saja lewat google.script.run.
// Karena itu:
//   - Fungsi admin wajib menerima `token` sebagai parameter pertama dan
//     memanggil requireAdmin_(token) di baris pertama.
//   - Fungsi portal klien menerima token member dan memanggil requireMember_().
//   - Fungsi pembantu internal diberi akhiran "_" (private: TIDAK bisa
//     dipanggil dari browser).
//   - Fungsi perawatan (migrasi, setup trigger, test) memanggil requireOwner_(),
//     jadi hanya bisa dijalankan pemilik dari editor Apps Script.
//
// Script Properties yang dipakai (Project Settings → Script Properties):
//   ADMIN_PIN          PIN login panel PT (wajib diisi, minimal 6 karakter).
//                      Mengganti PIN = semua perangkat admin otomatis logout.
//   SESSION_SECRET     Dibuat otomatis. Menghapusnya = semua sesi logout.
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_IDS   Notifikasi Telegram (lihat kirimNotifTelegram_).
//
// Property di atas juga bisa diisi tanpa membuka editor, lewat file
// CONFIG_FILE_NAME di Google Drive pemilik (lihat _applyPendingConfig_).
//
// Token = base64url(payload JSON) + "." + HMAC-SHA256(payload, SESSION_SECRET).
// Tidak ada data sesi yang disimpan di server; token berisi masa berlaku (exp)
// dan "versi" (sidik PIN admin / sidik kunci sesi member) sehingga mengganti
// PIN atau kunci sesi langsung membatalkan token lama.

const ADMIN_SESSION_DAYS = 90;   // sejak kunjungan terakhir (_renewToken_), pemilik 2026-12-25
const MEMBER_SESSION_DAYS = 90;
const LOGIN_MAX_FAILS = 10;          // gagal berturut-turut sebelum dikunci
const LOGIN_LOCK_SECONDS = 600;      // lama kunci (dan jendela hitung gagal)
const AUTH_ERROR_PREFIX = 'AUTH_REQUIRED';

const MEMBER_LOGIN_MAX_FAILS = 30;   // nomor WA tak dikenal per 10 menit (dari semua pengunjung)
const REGISTER_MAX_PER_10MIN = 5;    // pendaftaran mandiri per 10 menit (dari semua pengunjung); Script Property menimpanya

// ── Pengaturan lewat file Drive ─────────────────────────────────────────────
// Script Properties hanya bisa diisi dari editor atau dari kode yang sedang
// berjalan. Supaya bisa diatur tanpa editor, buat file JSON bernama
// CONFIG_FILE_NAME di Google Drive akun pemilik, mis.
//   {"ADMIN_PIN":"123456","TELEGRAM_BOT_TOKEN":"…","TELEGRAM_CHAT_IDS":"1,2"}
// Saat halaman dibuka berikutnya (paling lambat CONFIG_CHECK_SECONDS kemudian)
// isinya dipindah ke Script Properties, lalu file dibuang ke Sampah.
// Nilai null = hapus property. Hanya file MILIK akun pemilik yang dibaca (file
// yang dibagikan orang lain diabaikan), dan hanya kunci di CONFIG_KEYS.
const CONFIG_FILE_NAME = 'xnk-pt-config.json';
const CONFIG_KEYS = ['ADMIN_PIN', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_IDS', 'PUSH_VAPID_PUBLIC', 'PUSH_VAPID_PRIVATE', 'PUSH_RELAY_SECRET', 'PUSH_GH_TOKEN'];
const CONFIG_CHECK_SECONDS = 300;

function _configValueError_(key, value) {
  if (key === 'ADMIN_PIN' && value.length < 6) return 'minimal 6 karakter';
  if (key === 'PUSH_VAPID_PUBLIC' && !/^[A-Za-z0-9_-]{80,100}$/.test(value)) return 'kunci publik VAPID tidak valid';
  if (key === 'PUSH_VAPID_PRIVATE' && !/^[A-Za-z0-9_-]{40,50}$/.test(value)) return 'kunci privat VAPID tidak valid';
  if (key === 'PUSH_RELAY_SECRET' && value.length < 24) return 'minimal 24 karakter';
  if (key === 'PUSH_GH_TOKEN' && !/^(github_pat_|ghp_)[A-Za-z0-9_]{20,255}$/.test(value)) return 'token GitHub tidak valid';
  return null;
}

/** Pindahkan isi file pengaturan di Drive ke Script Properties. Mengembalikan nama kunci yang diubah. */
function _applyPendingConfig_(force) {
  const cache = CacheService.getScriptCache();
  if (!force && cache.get('config_checked')) return [];
  cache.put('config_checked', '1', CONFIG_CHECK_SECONDS);

  const owner = Session.getEffectiveUser().getEmail();
  if (!owner) return [];
  const props = PropertiesService.getScriptProperties();
  const changed = [];
  const files = DriveApp.searchFiles('title = "' + CONFIG_FILE_NAME + '" and trashed = false');
  while (files.hasNext()) {
    const file = files.next();
    const fileOwner = file.getOwner();
    if (!fileOwner || fileOwner.getEmail() !== owner) continue;
    let data;
    try {
      data = JSON.parse(file.getBlob().getDataAsString());
    } catch (e) {
      Logger.log(CONFIG_FILE_NAME + ' bukan JSON yang valid, dilewati.');
      continue;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
    CONFIG_KEYS.forEach(function(key) {
      if (!Object.prototype.hasOwnProperty.call(data, key)) return;
      if (data[key] === null) {
        props.deleteProperty(key);
        changed.push(key);
        return;
      }
      const value = String(data[key]).trim();
      const error = _configValueError_(key, value);
      if (error) {
        Logger.log(CONFIG_FILE_NAME + ': ' + key + ' dilewati (' + error + ').');
        return;
      }
      props.setProperty(key, value);
      changed.push(key);
    });
    file.setTrashed(true);
  }
  if (changed.length) {
    Logger.log('Pengaturan diperbarui dari ' + CONFIG_FILE_NAME + ': ' + changed.join(', '));
    try {
      kirimNotifTelegram_('⚙️ <b>Pengaturan aplikasi diperbarui</b>\n\n' + _escHtml_(changed.join(', ')));
    } catch (e) { Logger.log('Notif Telegram gagal: ' + e); }
  }
  return changed;
}

function _hex_(bytes) {
  return bytes.map(function(b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function _sha256Hex_(text) {
  return _hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8));
}

// Perbandingan string yang waktunya tidak bergantung pada posisi karakter beda.
function _safeEqual_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function _sessionSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('SESSION_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('SESSION_SECRET', secret);
  }
  return secret;
}

function _sign_(text) {
  return _hex_(Utilities.computeHmacSha256Signature(text, _sessionSecret_()));
}

function _issueToken_(payload) {
  const body = Utilities.base64EncodeWebSafe(JSON.stringify(payload), Utilities.Charset.UTF_8);
  return body + '.' + _sign_(body);
}

/** Sidik token untuk nomor pesanan simpanan (Idem.gs): tetap sama setelah token diperpanjang. */
function _tokenDigest_(token) {
  const p = _readToken_(token);
  return p && p.i ? String(p.i) : _sha256Hex_('idem|' + (typeof token === 'string' ? token : '')).slice(0, 16);
}

/**
 * Login tetap masuk selama aplikasi dipakai (pemilik 2026-12-25): token baru dengan masa berlaku penuh, atau '' bila
 * belum perlu (paling sering sekali sehari). Panggil hanya SESUDAH requireAdmin_ / requireMember_ menerima token itu.
 * v (versi PIN / kunci klien) ikut apa adanya, jadi ganti PIN tetap mengeluarkan semua perangkat.
 * i = sidik token pertama untuk Idem.gs; g = sidik yang dipakai browser (tokenSig) untuk salinan data dan antrean di
 * perangkat. Keduanya tidak berubah saat diperpanjang, jadi salinan dan antrean tetap milik login yang sama.
 */
function _renewToken_(token) {
  const p = _readToken_(token);
  if (!p) return '';
  const full = (p.r === 'admin' ? _numProp_('ADMIN_SESSION_DAYS', ADMIN_SESSION_DAYS) : MEMBER_SESSION_DAYS) * 86400000;
  if (p.exp - Date.now() > full - Math.min(86400000, full / 4)) return '';
  let g = p.g;
  if (!g) { let x = 5381; for (let i = 0; i < token.length; i++) x = ((x << 5) + x + token.charCodeAt(i)) | 0; g = String(x); }
  return _issueToken_(Object.assign({}, p, { exp: Date.now() + full, i: _tokenDigest_(token), g: g }));
}

// Kembalikan payload kalau token sah & belum kedaluwarsa, selain itu null.
function _readToken_(token) {
  if (!token || typeof token !== 'string' || token.length > 2000) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !_safeEqual_(_sign_(parts[0]), parts[1])) return null;
  let payload;
  try {
    payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  } catch (e) {
    return null;
  }
  if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
  return payload;
}

function _authError_(message) {
  return new Error(AUTH_ERROR_PREFIX + ': ' + message);
}

/** Angka dari Script Properties (diatur lewat Pengaturan), jatuh ke nilai default kalau belum diisi/tidak valid. */
function _numProp_(key, fallback) {
  const v = PropertiesService.getScriptProperties().getProperty(key);
  const n = v === null || v === '' ? NaN : Number(v);
  return isNaN(n) ? fallback : n;
}

/** Alamat email tujuan notifikasi: NOTIF_EMAIL kalau diisi lewat Pengaturan, kalau tidak email pemilik akun (seperti sebelumnya). */
function _notifEmailRecipient_() {
  return PropertiesService.getScriptProperties().getProperty('NOTIF_EMAIL') || Session.getEffectiveUser().getEmail();
}

function _adminPinVersion_() {
  const pin = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
  return pin ? _sha256Hex_('admin-pin:' + pin).slice(0, 16) : null;
}

/** Wajib dipanggil di baris pertama setiap fungsi admin. */
function requireAdmin_(token) {
  const payload = _readToken_(token);
  const version = _adminPinVersion_();
  if (payload && payload.r === 'admin' && payload.c) return _requireCoachToken_(payload);   // Fase AE: token coach
  _coachScope_ = null;   // token pemilik: lihat semua
  if (!payload || payload.r !== 'admin' || !version || payload.v !== version) {
    throw _authError_('Sesi admin berakhir. Silakan login lagi.');
  }
  return payload;
}

/** Untuk fungsi perawatan yang dijalankan manual dari editor Apps Script. */
function requireOwner_() {
  const active = Session.getActiveUser().getEmail();
  const owner = Session.getEffectiveUser().getEmail();
  if (!active || active !== owner) {
    throw new Error('Fungsi ini hanya bisa dijalankan pemilik dari editor Apps Script.');
  }
}

/**
 * Login panel PT. Mengembalikan { token } yang disimpan browser (90 hari sejak kunjungan terakhir).
 * 10x PIN salah dalam 10 menit = login dikunci 10 menit + notif Telegram.
 */
function adminLogin(pin) {
  let stored = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
  if (!stored) {
    _applyPendingConfig_(true);
    stored = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
  }
  if (!stored) {
    throw new Error('PIN admin belum diatur. Pemilik akun: isi ADMIN_PIN di Script Properties atau lewat file ' + CONFIG_FILE_NAME + ' di Google Drive.');
  }
  const cache = CacheService.getScriptCache();
  const loginMaxFails = _numProp_('LOGIN_MAX_FAILS', LOGIN_MAX_FAILS);
  const loginLockSeconds = _numProp_('LOGIN_LOCK_SECONDS', LOGIN_LOCK_SECONDS);
  const fails = parseInt(cache.get('admin_login_fails') || '0', 10);
  if (fails >= loginMaxFails) {
    throw new Error('Terlalu banyak percobaan PIN salah. Coba lagi dalam 10 menit.');
  }
  const coachHit = _safeEqual_(String(pin == null ? '' : pin).trim(), stored) ? null : _coachByPin_(String(pin == null ? '' : pin).trim());
  if (coachHit) {   // Fase AE: PIN coach → token yang membawa ID coach.
    return {
      token: _issueToken_({ r: 'admin', c: String(coachHit.id), v: _coachPinVersion_(coachHit.id), exp: Date.now() + _numProp_('ADMIN_SESSION_DAYS', ADMIN_SESSION_DAYS) * 86400000 }),
      me: { role: _isGiziId_(coachHit.id) ? 'gizi' : 'coach', coachId: String(coachHit.id), name: coachHit.name }
    };
  }
  if (!_safeEqual_(String(pin == null ? '' : pin).trim(), stored)) {
    cache.put('admin_login_fails', String(fails + 1), loginLockSeconds);
    if (fails + 1 === loginMaxFails) {
      try {
        kirimNotifTelegram_('⚠️ <b>LOGIN ADMIN DIKUNCI</b>\n\n' + loginMaxFails +
          ' kali PIN salah dalam 10 menit. Login panel PT dikunci 10 menit.', { type: 'keamanan',
          push: { title: 'Login panel dikunci', body: loginMaxFails + ' kali PIN salah. Dikunci 10 menit.' } });
      } catch (e) { Logger.log('Notif Telegram gagal: ' + e); }
      _pinLockMail_(loginMaxFails, loginLockSeconds);
    }
    Utilities.sleep(700);
    throw new Error('PIN salah.');
  }
  cache.remove('admin_login_fails');
  return {
    token: _issueToken_({ r: 'admin', v: _adminPinVersion_(), exp: Date.now() + _numProp_('ADMIN_SESSION_DAYS', ADMIN_SESSION_DAYS) * 86400000 })
  };
}

/**
 * D109 (Fase V): satu email ke coach saat login panel dikunci karena PIN salah berkali-kali. Hanya angka dan jam, tanpa
 * PIN yang dicoba atau data lain. Lewat _mailSend_ (cek kuota); gagal kirim tidak menghalangi kunci.
 */
function _pinLockMail_(maxFails, lockSeconds) {
  try {
    const to = String(_notifEmailRecipient_() || '').trim();
    if (!to) return false;
    const menit = Math.max(1, Math.round(lockSeconds / 60));
    const sampai = Utilities.formatDate(new Date(Date.now() + lockSeconds * 1000), _tz_(), 'HH:mm');
    return _mailSend_({
      to: to,
      subject: 'Login panel dikunci ' + menit + ' menit',
      body: 'Ada ' + maxFails + ' kali PIN salah berturut-turut, jadi login panel dikunci ' + menit + ' menit (sampai sekitar ' +
        sampai + (_tz_() === 'Asia/Jakarta' ? ' WIB' : '') + ').\n\nKalau itu Anda, tunggu sebentar lalu masuk lagi. Kalau bukan, ganti PIN di Pengaturan → Keamanan ' +
        'setelah masuk. Data tetap aman; tidak ada yang bisa masuk selama dikunci.'
    });
  } catch (e) { Logger.log('Email kunci PIN gagal: ' + e); return false; }
}

/** Dipanggil saat panel dibuka: cek token tersimpan masih berlaku. */
function checkAdminSession(token) {
  requireAdmin_(token);
  return { ok: true };
}

/** Ganti PIN admin. Semua perangkat lain otomatis logout; perangkat ini dapat token baru. */
function changeAdminPin(token, oldPin, newPin) {
  requireAdmin_(token);
  const props = PropertiesService.getScriptProperties();
  if (!_safeEqual_(String(oldPin == null ? '' : oldPin).trim(), props.getProperty('ADMIN_PIN'))) {
    throw new Error('PIN lama salah.');
  }
  newPin = String(newPin == null ? '' : newPin).trim();
  if (newPin.length < 6) throw new Error('PIN baru minimal 6 karakter.');
  props.setProperty('ADMIN_PIN', newPin);
  _passkeysDrop_('');   // T-3700: HP hilang cukup ganti PIN
  return {
    token: _issueToken_({ r: 'admin', v: _adminPinVersion_(), exp: Date.now() + _numProp_('ADMIN_SESSION_DAYS', ADMIN_SESSION_DAYS) * 86400000 })
  };
}

// ── Pengaturan sistem (notifikasi, jam operasional, keamanan/sesi) ──────────
// Semua nilai punya default = perilaku sebelum fitur ini ada, jadi selama admin
// belum pernah buka Pengaturan, tidak ada yang berubah.
const DEFAULT_BUSINESS_HOURS = { 0: [6, 12], 1: [6, 21], 2: [6, 21], 3: [6, 21], 4: [6, 21], 5: [6, 21], 6: [6, 21] };
const SETTINGS_NUMERIC_BOUNDS = {
  loginMaxFails: { key: 'LOGIN_MAX_FAILS', fallback: LOGIN_MAX_FAILS, min: 1, max: 1000 },
  loginLockSeconds: { key: 'LOGIN_LOCK_SECONDS', fallback: LOGIN_LOCK_SECONDS, min: 10, max: 86400 },
  memberLoginMaxFails: { key: 'MEMBER_LOGIN_MAX_FAILS', fallback: MEMBER_LOGIN_MAX_FAILS, min: 1, max: 1000 },
  adminSessionDays: { key: 'ADMIN_SESSION_DAYS', fallback: ADMIN_SESSION_DAYS, min: 1, max: 365 },
  rescheduleCutoffHours: { key: 'RESCHEDULE_CUTOFF_HOURS', fallback: 2, min: 0, max: 72 }
};

function _businessHours_() {
  const raw = PropertiesService.getScriptProperties().getProperty('BUSINESS_HOURS_JSON');
  if (!raw) return DEFAULT_BUSINESS_HOURS;
  try {
    const parsed = JSON.parse(raw);
    return _validBusinessHours_(parsed) ? parsed : DEFAULT_BUSINESS_HOURS;
  } catch (e) {
    return DEFAULT_BUSINESS_HOURS;
  }
}

function _validBusinessHours_(hours) {
  if (!hours || typeof hours !== 'object') return false;
  for (let d = 0; d < 7; d++) {
    const range = hours[d];
    if (!Array.isArray(range) || range.length < 2 || range.length > 3) return false;
    const start = range[0], end = range[1], breaks = range[2] === undefined ? [] : range[2];
    if (!Array.isArray(breaks) || breaks.length > STUDIO_BREAKS_MAX) return false;
    if (start === 0 && end === 0 && !breaks.length) continue;   // tutup seharian
    if (!Number.isInteger(start) || !Number.isInteger(end)) return false;
    if (start < 0 || end > 24 || start >= end) return false;
    let last = start;   // istirahat: berurutan, tidak bersentuhan, dan di dalam jam buka
    for (let i = 0; i < breaks.length; i++) {
      const b = breaks[i];
      if (!Array.isArray(b) || b.length !== 2 || !Number.isInteger(b[0]) || !Number.isInteger(b[1])) return false;
      if (b[0] <= last || b[0] >= b[1] || b[1] >= end) return false;
      last = b[1];
    }
  }
  return true;
}

// T-3507: satu hari jam studio = [buka, tutup] seperti dulu, [buka, tutup, [[mulai, selesai], …]] dengan istirahat, atau
// [0, 0] = tutup seharian. Dua angka pertama tetap buka & tutup, jadi salinan app lama tidak rusak membacanya.
const STUDIO_BREAKS_MAX = 2;

/** Murni: rentang buka satu hari, istirahat sudah dipotong. [6, 21, [[12, 14]]] → [[6, 12], [14, 21]]; tutup = []. */
function _studioRanges_(day) {
  if (!day) return [];
  const out = [];
  let from = day[0];
  (day[2] || []).forEach(function(b) { out.push([from, b[0]]); from = b[1]; });
  out.push([from, day[1]]);
  return out.filter(function(r) { return r[0] < r[1]; });
}

/** Murni: apakah studio buka di jam ini (0–23)? */
function _studioOpenAt_(day, hour) {
  return _studioRanges_(day).some(function(r) { return hour >= r[0] && hour < r[1]; });
}

/** Sesi mendatang yang dulu di dalam jam studio dan sekarang jatuh di luar (istirahat / tutup). Sesi tidak pernah dipindah. */
function _studioLeftOut_(before, after) {
  const now = Date.now();
  return _getSchedulesAll_().filter(function(x) {
    const st = String(x.status || '').toLowerCase(), s = new Date(x.start).getTime(), e = new Date(x.end || x.start).getTime();
    if (st === 'available' || st === 'cancelled' || st === 'completed' || isNaN(s) || s <= now) return false;
    for (let t = _hourFloor_(s); t < Math.max(e || 0, s + 1); t += 3600000) {
      const w = _wibParts_(new Date(t));
      if (_studioOpenAt_(before[w.day], w.hour) && !_studioOpenAt_(after[w.day], w.hour)) return true;
    }
    return false;
  }).length;
}

/** Jam operasional per hari (0=Minggu..6=Sabtu), dipakai Landing & portal untuk slot kosong. */
function getBusinessHours() {
  return _businessHours_();
}

/** '••••1234' untuk rahasia yang tersimpan, '' kalau belum diisi. Tidak pernah membocorkan lebih dari 4 karakter terakhir. */
function _maskSecret_(value) {
  const v = String(value || '');
  if (!v) return '';
  return '••••' + (v.length > 8 ? v.slice(-4) : '');
}

/**
 * Fase AC (T-2301): Pengaturan dalam SATU panggilan untuk prefetch panel (dulu tiga: getAppSettings, getReminderStatus,
 * getPriceListAdmin). Tiap bagian sama persis dengan fungsi lamanya; bagian yang gagal = {error}. Fungsi lama tetap ada.
 */
function getSettingsBundle(token) {
  requireAdmin_(token);
  const part = function(fn) { try { return fn(); } catch (e) { return { error: String((e && e.message) || e) }; } };
  return {
    settings: part(function() { return getAppSettings(token); }),
    status: part(function() { return getReminderStatus(token); }),
    packages: part(function() { return getPriceListAdmin(token); })
  };
}

/** Info Pengaturan buat form admin: notifikasi, jam operasional, keamanan/sesi. */
function getAppSettings(token) {
  requireAdmin_(token);
  const props = PropertiesService.getScriptProperties();
  const settings = {
    telegramEnabled: props.getProperty('TELEGRAM_ENABLED') !== 'false',
    telegramBotToken: '',   // T-105: token tidak pernah dikirim ke browser; lihat telegramBotTokenMask
    telegramBotTokenMask: _maskSecret_(props.getProperty('TELEGRAM_BOT_TOKEN')),
    telegramChatIds: props.getProperty('TELEGRAM_CHAT_IDS') || '',
    notifEmail: props.getProperty('NOTIF_EMAIL') || '',
    notifEmailReminders: _notifEmailMode_(),   // T-2254: off | on | auto
    clientGuideEnabled: _guideEnabled_(),
    feedbackEnabled: _feedbackEnabled_(),
    coachRatingPublic: _coachRatingOn_(),   // Fase AK
    shareEnabled: _shareEnabled_(),
    posterEnabled: _posterEnabled_(),   // Fase AG
    warmEnabled: _warmEnabled_(),
    shareQrUrl: PropertiesService.getScriptProperties().getProperty('SHARE_QR_URL') || '',
    shareQrDefault: SHARE_QR_DEFAULT,
    nutritionEnabled: _nutEnabled_(),
    clientLockEnabled: _lockEnabled_(),   // Fase AH
    businessHours: _businessHours_()
  };
  settings.defaults = { businessHours: DEFAULT_BUSINESS_HOURS };
  Object.keys(SETTINGS_NUMERIC_BOUNDS).forEach(function (name) {
    const b = SETTINGS_NUMERIC_BOUNDS[name];
    settings[name] = _numProp_(b.key, b.fallback);
    settings.defaults[name] = b.fallback;
  });
  settings.reminder = _rmdRead_();   // T-40: lihat ReminderSettings.gs
  settings.finance = _finSettingsRead_();   // Fase H: lihat Keuangan.gs
  return settings;
}

/** Simpan Pengaturan. String kosong/null pada satu kolom = hapus properti itu (balik ke default). */
function updateAppSettingsImpl_(token, payload) {
  requireAdmin_(token);
  payload = payload || {};
  const props = PropertiesService.getScriptProperties();

  if (Object.prototype.hasOwnProperty.call(payload, 'businessHours') && payload.businessHours != null) {
    if (!_validBusinessHours_(payload.businessHours)) {
      throw new Error('Jam operasional tidak valid: jam buka harus sebelum jam tutup (0–24), dan istirahat di antaranya.');
    }
  }
  Object.keys(SETTINGS_NUMERIC_BOUNDS).forEach(function (name) {
    if (!Object.prototype.hasOwnProperty.call(payload, name) || payload[name] === '' || payload[name] == null) return;
    const b = SETTINGS_NUMERIC_BOUNDS[name];
    const n = Number(payload[name]);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < b.min || n > b.max) {
      throw new Error('Nilai ' + name + ' harus bilangan bulat antara ' + b.min + ' dan ' + b.max + '.');
    }
  });

  const qrUrl = Object.prototype.hasOwnProperty.call(payload, 'shareQrUrl') ? _shareQrValidate_(payload.shareQrUrl) : null;
  const hasKey = function (k) { return Object.prototype.hasOwnProperty.call(payload, k); };
  const notifEmail = hasKey('notifEmail') ? String(payload.notifEmail == null ? '' : payload.notifEmail).trim() : null;
  if (notifEmail) {
    const list = notifEmail.split(',').map(function(x) { return x.trim(); });   // boleh beberapa alamat (maks 5), dipisah koma
    if (notifEmail.length > 200 || list.length > 5 || list.some(function(x) { return !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(x); })) throw new Error('Alamat email tidak valid.');
  }
  const emailMode = hasKey('notifEmailReminders') ? String(payload.notifEmailReminders == null ? '' : payload.notifEmailReminders).trim().toLowerCase() : null;
  if (emailMode && NOTIF_EMAIL_MODES.indexOf(emailMode) < 0) throw new Error('Pilihan email ringkasan tidak dikenal.');
  const rmdMap = _rmdValidate_(payload.reminder);   // T-40: validasi dulu, tulis belakangan
  const finMap = _finValidate_(payload.finance);    // Fase H

  const hoursBefore = hasKey('businessHours') ? _businessHours_() : null;
  const setOrDelete = function (key, value) {
    if (value === '' || value == null) props.deleteProperty(key);
    else props.setProperty(key, String(value));
  };
  if (Object.prototype.hasOwnProperty.call(payload, 'telegramEnabled')) {
    props.setProperty('TELEGRAM_ENABLED', payload.telegramEnabled ? 'true' : 'false');
  }
  if (Object.prototype.hasOwnProperty.call(payload, 'telegramBotToken')) setOrDelete('TELEGRAM_BOT_TOKEN', String(payload.telegramBotToken || '').trim());
  if (Object.prototype.hasOwnProperty.call(payload, 'telegramChatIds')) setOrDelete('TELEGRAM_CHAT_IDS', String(payload.telegramChatIds || '').trim());
  if (notifEmail !== null) setOrDelete('NOTIF_EMAIL', notifEmail);
  if (emailMode !== null) setOrDelete('NOTIF_EMAIL_REMINDERS', emailMode);
  if (Object.prototype.hasOwnProperty.call(payload, 'clientGuideEnabled')) setOrDelete('CLIENT_GUIDE_ENABLED', payload.clientGuideEnabled ? '' : 'false');
  if (Object.prototype.hasOwnProperty.call(payload, 'shareEnabled')) setOrDelete('SHARE_ENABLED', payload.shareEnabled ? '' : 'false');
  if (Object.prototype.hasOwnProperty.call(payload, 'posterEnabled')) setOrDelete('POSTER_ENABLED', payload.posterEnabled ? '' : 'false');   // Fase AG
  if (qrUrl !== null) setOrDelete('SHARE_QR_URL', qrUrl);
  if (Object.prototype.hasOwnProperty.call(payload, 'warmEnabled')) {   // Fase W6a: sakelar + pemicu sekaligus
    setOrDelete('WARM_ENABLED', payload.warmEnabled ? 'true' : '');
    if (payload.warmEnabled) _installWarmTrigger_(); else _removeWarmTrigger_();
  }
  if (Object.prototype.hasOwnProperty.call(payload, 'feedbackEnabled')) setOrDelete('FEEDBACK_ENABLED', payload.feedbackEnabled ? '' : 'false');
  if (Object.prototype.hasOwnProperty.call(payload, 'coachRatingPublic')) setOrDelete('COACH_RATING_PUBLIC', payload.coachRatingPublic ? '' : 'false');   // Fase AK
  if (Object.prototype.hasOwnProperty.call(payload, 'nutritionEnabled')) setOrDelete('NUTRITION_ENABLED', payload.nutritionEnabled ? '' : 'false');
  if (Object.prototype.hasOwnProperty.call(payload, 'clientLockEnabled')) setOrDelete('CLIENT_LOCK_ENABLED', payload.clientLockEnabled ? 'true' : 'false');   // Fase AH: pilihan eksplisit menang atas LOCK_DEFAULT_ON
  if (Object.prototype.hasOwnProperty.call(payload, 'businessHours')) {
    setOrDelete('BUSINESS_HOURS_JSON', payload.businessHours == null ? '' : JSON.stringify(payload.businessHours));
  }
  Object.keys(SETTINGS_NUMERIC_BOUNDS).forEach(function (name) {
    if (!Object.prototype.hasOwnProperty.call(payload, name)) return;
    setOrDelete(SETTINGS_NUMERIC_BOUNDS[name].key, payload[name] === '' || payload[name] == null ? '' : Math.trunc(Number(payload[name])));
  });
  const rmdOld = {};
  Object.keys(rmdMap).forEach(function (k) { rmdOld[k] = String(props.getProperty(k) || ''); });
  _rmdWrite_(rmdMap);   // T-40
  // T-3508: daftar "Kirim pengingat" hari ini ikut memakai pesan yang baru. Gagal di sini tidak membatalkan simpan.
  const rmdNew = REMINDER_JOBS.map(function (j) { return j.jenis; }).filter(function (jenis) {
    const moved = function (k) { return Object.prototype.hasOwnProperty.call(rmdMap, k) && rmdMap[k] !== rmdOld[k]; };
    return moved('RMD_TPL_' + _rmdJobKey_(jenis)) || (jenis === 'sesi-besok' && moved('RMD_TPL_SLEEP'));
  });
  try { _notifRewriteDigests_(rmdNew); } catch (e) { Logger.log('Daftar pengingat tidak diperbarui: ' + e); }
  _finWrite_(finMap);   // Fase H
  _bustSlots_();   // sesudah menulis (jam operasional): buang cache jam kosong

  const out = getAppSettings(token);
  const leftOut = hoursBefore ? _studioLeftOut_(hoursBefore, out.businessHours) : 0;
  if (leftOut) out.hoursLeftOut = leftOut;   // T-3507: hanya di jawaban simpan ini
  return out;
}

/** Tes token/Chat ID Telegram TANPA menyimpannya dulu (dari form Pengaturan). */
function sendTelegramTest(token, botToken, chatIds) {
  requireAdmin_(token);
  botToken = String(botToken || '').trim() || String(PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN') || '');   // kosong = pakai token tersimpan
  const ids = String(chatIds || '').split(',').map(function (id) { return id.trim(); }).filter(String);
  if (!botToken || ids.length === 0) throw new Error('Isi token bot dan minimal satu Chat ID dulu.');
  const url = 'https://api.telegram.org/bot' + botToken + '/sendMessage';
  const results = ids.map(function (id) {
    try {
      _quotaFetch_();
      const res = UrlFetchApp.fetch(url, {
        method: 'post', contentType: 'application/json',
        payload: JSON.stringify({ chat_id: id, text: '✅ Tes notifikasi dari xnk.my.id — kalau pesan ini sampai, token & Chat ID sudah benar.' }),
        muteHttpExceptions: true
      });
      return { id: id, ok: res.getResponseCode() === 200 };
    } catch (e) {
      return { id: id, ok: false };
    }
  });
  return { results: results, sent: results.filter(function (r) { return r.ok; }).length, total: results.length };
}

// ── Login klien ─────────────────────────────────────────────────────────────
// Klien masuk portal dengan nomor WhatsApp yang terdaftar (dicek di server; daftar
// klien tidak pernah dikirim ke browser). Setiap klien punya kunci acak di kolom N
// MemberData ("Kunci Link"): sidiknya jadi "versi" token, jadi mengganti/menghapus
// kunci itu membatalkan semua sesi klien tersebut. Link lama ?k=KUNCI tetap bisa
// dipakai untuk masuk (memberLoginByKey).

const MEMBER_KEY_COL = 14; // Kolom N di MemberData (1-based)

function _newMemberKey_() {
  return Utilities.getUuid().replace(/-/g, '');
}

function _memberKeyVersion_(key) {
  return _sha256Hex_('member-key:' + key).slice(0, 16);
}

// Versi sesi klien. create=true membuat kunci kalau belum ada (kolom N siap).
// Kolom N dipakai untuk hal lain = 'nokey' (sesi tetap jalan, tidak bisa dicabut).
function _memberSessionVersion_(found, create) {
  if (!_memberKeyColumnReady_(found.sheet)) return 'nokey';
  let key = String(found.row[MEMBER_KEY_COL - 1] || '');
  if (!/^[a-f0-9]{32}$/i.test(key)) {
    if (!create) return null;
    key = _newMemberKey_();
    found.sheet.getRange(found.rowNum, MEMBER_KEY_COL).setValue(key);
    found.row[MEMBER_KEY_COL - 1] = key;
  }
  return _memberKeyVersion_(key);
}

function _issueMemberSession_(found) {
  return {
    token: _issueToken_({
      r: 'member',
      m: String(found.row[0]).trim(),
      v: _memberSessionVersion_(found, true),
      exp: Date.now() + MEMBER_SESSION_DAYS * 86400000
    }),
    member: _memberPublicProfile_(found.row)
  };
}

// Cari baris member (1-based) + datanya. Kembalikan null kalau tidak ada.
// Fase W1: MemberData dibaca sekali per bundle baca-saja (getPortalMore, getAdminMore, getClientBundle), bukan tiap panggilan.
// Memo hanya hidup di dalam _withMemberMemo_; penulis tidak pernah memakainya.
let _memberMemo_ = null;
function _memberValues_() {
  if (_memberMemo_ && _memberMemo_.data) return _memberMemo_;
  const sheet = _getMemberDataSheet_();
  const v = { sheet: sheet, data: sheet.getDataRange().getValues() };
  if (_memberMemo_) { _memberMemo_.sheet = v.sheet; _memberMemo_.data = v.data; }
  return v;
}
function _withMemberMemo_(fn) {
  const prev = _memberMemo_, prevRead = _readMemo_;
  if (!prev) _memberMemo_ = {};
  if (!prevRead) _readMemo_ = {};   // bundle baca-saja: sheet lain (coach, aturan, jadwal) ikut dibaca sekali
  try { return fn(); } finally { _memberMemo_ = prev; _readMemo_ = prevRead; }
}
function _findMemberRow_(predicate) {
  const mv = _memberValues_();
  const sheet = mv.sheet, data = mv.data;
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] && predicate(data[i])) return { sheet: sheet, rowNum: i + 1, row: data[i] };
  }
  return null;
}

/** Wajib dipanggil di baris pertama setiap fungsi portal klien. */
function requireMember_(token) {
  const payload = _readToken_(token);
  if (!payload || payload.r !== 'member' || !payload.m) {
    throw _authError_('Sesi berakhir. Silakan masuk lagi dengan nomor WhatsApp.');
  }
  const found = _findMemberRow_(function(row) { return String(row[0]).trim() === String(payload.m); });
  const version = found ? _memberSessionVersion_(found, false) : null;
  if (!version || payload.v !== version) {
    throw _authError_('Sesi berakhir. Silakan masuk lagi dengan nomor WhatsApp.');
  }
  return found;
}

// Data profil yang boleh dilihat klien itu sendiri (tanpa kunci link).
function _memberPublicProfile_(row, lockOn) {
  const joinDate = sanitizeValue(row[4]);
  const out = {
    id: sanitizeValue(row[0]),
    name: sanitizeValue(row[1]),
    phone: String(sanitizeValue(row[2])).trim(),
    goal: sanitizeValue(row[3]),
    joinDate: joinDate,
    lastActivityDate: sanitizeValue(row[12]) || joinDate,
    photo: sanitizeValue(row[5]) || '',
    packageId: sanitizeValue(row[6]) || '',
    packageName: sanitizeValue(row[7]) || '',
    totalSessions: parseInt(sanitizeValue(row[8])) || 10,
    usedSessions: parseInt(sanitizeValue(row[9])) || 0,
    preferredCoachId: sanitizeValue(row[10]) || '',
    preferredCoachName: sanitizeValue(row[11]) || '',
    mealReminder: _mealOnFrom_(row[14]),   // T-73: kolom O; kosong = aktif
    reminderOff: _rmdOffFrom_(row[15]),    // T-123: kolom P; jenis pengingat yang dimatikan
    guide: _guideFrom_(row[MEMBER_GUIDE_COL - 1])   // kolom W; null = tanpa panduan
  };
  if (_giziOnly_(row)) { out.totalSessions = 0; out.giziOnly = true; }   // PaketGizi.gs: klien tanpa paket latihan
  if (lockOn === undefined ? _lockEnabled_() : lockOn) out.locks = _lockList_(row[MEMBER_LOCK_COL - 1]);   // Fase AH: kunci tersimpan (tanpa 'paket habis'); saklar mati = tanpa field
  return out;
}

/**
 * Login portal klien dengan nomor WhatsApp yang terdaftar.
 * 30 nomor tak dikenal dalam 10 menit (dari siapa pun) = login nomor WA dikunci
 * 10 menit + notif Telegram, supaya data klien tidak bisa dipindai massal.
 * @returns {{token:string, member:Object}}
 */
function memberLoginByPhone(phone) {
  const target = _normalizePhone_(phone);
  if (!_phoneOk_(phone)) throw new Error('Nomor WhatsApp tidak valid.');
  const cache = CacheService.getScriptCache();
  const memberLoginMaxFails = _numProp_('MEMBER_LOGIN_MAX_FAILS', MEMBER_LOGIN_MAX_FAILS);
  const loginLockSeconds = _numProp_('LOGIN_LOCK_SECONDS', LOGIN_LOCK_SECONDS);
  const fails = parseInt(cache.get('member_login_fails') || '0', 10);
  if (fails >= memberLoginMaxFails) {
    throw new Error('Terlalu banyak percobaan. Coba lagi dalam 10 menit.');
  }
  const found = _findMemberRow_(function(row) { return _normalizePhone_(row[2]) === target; });
  if (!found) {
    cache.put('member_login_fails', String(fails + 1), loginLockSeconds);
    if (fails + 1 === memberLoginMaxFails) {
      try {
        kirimNotifTelegram_('⚠️ <b>LOGIN KLIEN DIKUNCI</b>\n\n' + memberLoginMaxFails +
          ' nomor WhatsApp tidak dikenal dalam 10 menit. Login klien dengan nomor WA dikunci 10 menit.', { type: 'keamanan',
          push: { title: 'Login klien dikunci', body: memberLoginMaxFails + ' nomor tidak dikenal. Dikunci 10 menit.' } });
      } catch (e) { Logger.log('Notif Telegram gagal: ' + e); }
    }
    Utilities.sleep(500);
    throw new Error('Nomor WhatsApp tidak ditemukan. Pastikan sudah didaftarkan oleh Coach.');
  }
  return _issueMemberSession_(found);
}

/**
 * Login portal klien dari link lama (?k=...).
 * @returns {{token:string, member:Object}}
 */
function memberLoginByKey(key) {
  key = String(key || '').trim();
  if (!/^[a-f0-9]{32}$/i.test(key)) throw _authError_('Link tidak valid. Silakan masuk dengan nomor WhatsApp.');
  if (!_memberKeyColumnReady_(_getMemberDataSheet_())) throw _authError_('Link tidak valid. Silakan masuk dengan nomor WhatsApp.');
  const found = _findMemberRow_(function(row) {
    return _safeEqual_(String(row[MEMBER_KEY_COL - 1] || ''), key);
  });
  if (!found) throw _authError_('Link tidak valid. Silakan masuk dengan nomor WhatsApp.');
  return _issueMemberSession_(found);
}

/** Profil terbaru klien yang sedang login (dipakai saat portal dibuka ulang). */
function getMemberProfile(memberToken) {
  return _memberPublicProfile_(requireMember_(memberToken).row);
}

// ── Panduan klien baru ──────────────────────────────────────────────────────
// Portal menggelapkan layar dan menyorot tombol yang perlu diklik, per halaman,
// hanya untuk klien yang mendaftar sendiri. Kolom W MemberData "Panduan":
// kosong = tanpa panduan (klien lama, perpanjang, ditambah admin);
// 'baru|beranda|booking' = klien baru + halaman yang sudah selesai;
// 'selesai' = semua selesai atau dimatikan klien. Bisa dimatikan di Pengaturan
// (CLIENT_GUIDE_ENABLED = 'false'); bawaannya nyala.
const MEMBER_GUIDE_COL = 23;   // Kolom W
const GUIDE_PAGES = ['beranda', 'booking', 'jadwal', 'paket', 'coach', 'progres', 'program', 'info'];   // J4 menambah tiga halaman terakhir

function _guideEnabled_() {
  return PropertiesService.getScriptProperties().getProperty('CLIENT_GUIDE_ENABLED') !== 'false';
}

function _guideFrom_(cell) {
  const parts = String(cell == null ? '' : cell).trim().split('|');
  if (parts[0] !== 'baru' || !_guideEnabled_()) return null;
  const done = GUIDE_PAGES.filter(function(p) { return parts.indexOf(p) !== -1; });
  return done.length === GUIDE_PAGES.length ? null : { done: done };
}

function _ensureGuideColumn_(sheet) {
  const cell = sheet.getRange(1, MEMBER_GUIDE_COL);
  if (cell.getValue() === '') { cell.setValue('Panduan'); cell.setFontWeight('bold'); }
}

/** Klien menandai panduan satu halaman selesai/dilewati; 'semua' = matikan panduan. */
function markGuideSeen(memberToken, page) {
  const found = requireMember_(memberToken);
  page = String(page == null ? '' : page);
  if (page !== 'semua' && GUIDE_PAGES.indexOf(page) === -1) throw new Error('Halaman panduan tidak dikenal.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cell = found.sheet.getRange(found.rowNum, MEMBER_GUIDE_COL);
    const parts = String(cell.getValue() || '').trim().split('|');
    if (parts[0] !== 'baru') return null;
    if (page !== 'semua' && parts.indexOf(page) === -1) parts.push(page);
    const done = GUIDE_PAGES.filter(function(p) { return parts.indexOf(p) !== -1; });
    const value = page === 'semua' || done.length === GUIDE_PAGES.length ? 'selesai' : ['baru'].concat(done).join('|');
    cell.setValue(value);
    return _guideFrom_(value);
  } finally {
    lock.releaseLock();
  }
}

// Batasi fungsi yang tidak butuh login tapi mahal/berisiko di-spam
// (mis. trigger email): maksimal 1x per `seconds` detik.
function _throttle_(name, seconds) {
  const cache = CacheService.getScriptCache();
  const key = 'throttle_' + name;
  if (cache.get(key)) return false;
  cache.put(key, '1', seconds);
  return true;
}


// Jalankan fn di bawah script lock (baca-lalu-tulis sheet). Panggilan bersarang dalam
// satu eksekusi tidak mengambil lock lagi.
let _lockDepth_ = 0;
function _locked_(fn) {
  if (_lockDepth_ > 0) return fn();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  _lockDepth_++;
  try { return fn(); } finally { _lockDepth_--; lock.releaseLock(); }
}

// ── Kuota & batas booking klien ─────────────────────────────────────────────
const BOOKING_MAX_DAYS_AHEAD = 60;   // bawaan; Script Property BOOKING_MAX_DAYS_AHEAD menimpanya

/**
 * Sisa sesi yang masih boleh dibooking klien: Total Sesi − Sesi Terpakai − sesi mendatang
 * yang sudah dibooking (belum selesai/batal). null = paket tanpa jumlah sesi (tidak dibatasi).
 * Bisa negatif.
 */
function _memberQuotaLeft_(memberRow, schedules) {
  const total = parseInt(memberRow[8], 10);
  if (!(total > 0)) return _giziOnly_(memberRow) ? 0 : null;
  const used = parseInt(memberRow[9], 10) || 0;
  const id = String(memberRow[0]).trim();
  const now = Date.now();
  const upcoming = (schedules || _getSchedulesAll_()).filter(function(s) {
    const st = String(s.status || '').toLowerCase();
    return String(s.memberId).trim() === id && st !== 'completed' && st !== 'cancelled' && st !== 'available' &&
      new Date(s.start).getTime() > now;
  }).length;
  return total - used - upcoming;   // bisa negatif kalau admin membooking melebihi kuota
}

/** all = isi Schedules yang sudah dibaca pemanggil (opsional). */
function _assertQuota_(memberRow, count, all) {
  const left = _memberQuotaLeft_(memberRow, all);
  if (left === null) return;
  if (left <= 0 && _giziOnly_(memberRow)) throw new Error('Paketmu khusus gizi. Ambil paket Latihan dulu untuk booking.');
  if (left <= 0) throw new Error('Sisa sesi paketmu habis. Perpanjang paket dulu.');
  if (count > left) throw new Error('Sisa sesi paketmu tinggal ' + left + '. Kurangi jumlah sesi berulangnya.');
}

function _assertBookingHorizon_(start) {
  const days = _numProp_('BOOKING_MAX_DAYS_AHEAD', BOOKING_MAX_DAYS_AHEAD);
  if (new Date(start).getTime() > Date.now() + days * 86400000) {
    throw new Error('Booking paling jauh ' + days + ' hari ke depan.');
  }
}


// #############################################################################
// 📁 02_UTILS — Helper Umum (Sheets, Sanitizer, Diagnostik)
// #############################################################################

/**
 * appendRow, lalu pastikan teks tanggal ('2026-11-03', '2026-11-03T05:56:05.123Z') tetap teks.
 * Sheets kadang mengubahnya jadi tanggal sungguhan walau kolomnya '@' (FoodLog, FitnessTests, … sejak 2026-10);
 * pembaca yang memakai String(sel) lalu tidak pernah cocok lagi ("data tidak berubah"). Sel itu ditulis ulang sebagai teks.
 */
const SHEET_ISO_TEXT_RE_ = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/;
function _appendRow_(sheet, row) {
  sheet.appendRow(row);
  const fix = [];
  row.forEach(function(v, i) { if (typeof v === 'string' && SHEET_ISO_TEXT_RE_.test(v)) fix.push(i); });
  if (!fix.length) return;
  let n = sheet.getLastRow();
  const key = String(row[0]);
  for (let k = 0; k < 5 && n > 1 && String(sheet.getRange(n, 1).getValue()) !== key; k++) n--;
  if (n < 1 || String(sheet.getRange(n, 1).getValue()) !== key) return;
  const got = sheet.getRange(n, 1, 1, row.length).getValues()[0];
  fix.forEach(function(i) { if (got[i] !== row[i]) sheet.getRange(n, i + 1).setNumberFormat('@').setValue(row[i]); });
}

/**
 * Fungsi pembantu untuk membuat Sheet baru jika belum ada,
 * atau memastikan baris header sudah tertulis dengan benar.
 */
function getOrCreateSheet_(sheetName, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    // Beberapa panggilan bisa membuat sheet baru bersamaan (panel memanggil beberapa fungsi paralel).
    // Yang kalah lomba mendapat error "sudah ada": ambil saja sheet yang sudah dibuat pemenangnya.
    try {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow(headers);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
    } catch (err) {
      sheet = ss.getSheetByName(sheetName);
      if (!sheet) throw err;
    }
  } else {
    const a1 = sheet.getRange(1, 1).getValue();
    if (a1 !== "" && a1 !== headers[0]) {
      sheet.insertRowBefore(1);
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
    }
  }
  return sheet;
}

/**
 * Fungsi bantu untuk konversi tipe data yang aman saat dikirim ke frontend.
 */
function sanitizeValue(val) {
  if (val instanceof Date) {
    // Date yang corrupt/invalid (misal dari sel kosong berformat tanggal) akan melempar
    // RangeError kalau langsung dipanggil toISOString() — cegah dengan cek isNaN dulu.
    return isNaN(val.getTime()) ? "" : val.toISOString();
  }
  return val === undefined || val === null ? "" : val;
}

/**
 * Diagnostik cepat: cek apakah script punya akses ke Google Drive.
 * Folder test otomatis dihapus lagi setelah dijalankan.
 */
function testDriveAccess() {
  requireOwner_();
  var folder = DriveApp.createFolder('TEST_DRIVE_' + new Date().getTime());
  Logger.log('BERHASIL, folder id: ' + folder.getId());
  folder.setTrashed(true); // otomatis dihapus lagi setelah test
}

function escapeHtmlTelegram(text) {
  if (text === null || text === undefined) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Escape untuk teks & atribut HTML (email dan Telegram). Pakai ini untuk SEMUA
// data yang diketik klien (nama, catatan, goal) sebelum dimasukkan ke HTML.
function _escHtml_(text) {
  return escapeHtmlTelegram(text).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Normalisasi nomor WA ke digit internasional ("62xxxxxxxxxx"). Fase AM (4d): + / 00 di depan = nomor internasional;
// akun di luar Indonesia (COACH_COUNTRY) memberi nomor lokal kode negaranya. Akun Indonesia: aturan lama.
function _normalizePhone_(raw) {
  const s = String(raw == null ? '' : raw).trim();
  let d = s.replace(/\D/g, '');
  if (/^\+/.test(s)) return d;
  if (d.indexOf('00') === 0) return d.slice(2);
  const dial = _dial_();
  if (dial === '62') {
    if (d.indexOf('0') === 0) d = '62' + d.slice(1);
    else if (d.indexOf('8') === 0) d = '62' + d;
    return d;
  }
  if (!d) return '';
  if (d.charAt(0) === '0') return dial + d.slice(1);
  if (d.indexOf(dial) === 0 && d.length >= dial.length + 8) return d;
  return dial + d;
}

// Fungsi untuk menulis log ke Spreadsheet
function logToSheet_(pesan, status = "INFO") {
  try {
    // Gunakan getActiveSpreadsheet() jika script terikat ke file Sheets
    // Atau ganti dengan SpreadsheetApp.openById('ID_SPREADSHEET_ANDA') jika standalone
    const ss = SpreadsheetApp.getActiveSpreadsheet(); 
    let sheet = ss.getSheetByName("Logs");
    
    // Jika sheet "Logs" belum ada, buat otomatis
    if (!sheet) {
      sheet = ss.insertSheet("Logs");
      _appendRow_(sheet, ["Timestamp", "Status", "Pesan"]);
      sheet.getRange("A1:C1").setFontWeight("bold"); // Bold header
    }
    
    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss");
    _appendRow_(sheet, [timestamp, status, pesan]);
  } catch (e) {
    Logger.log("Gagal menulis log ke sheet: " + e.message);
  }
}

// #############################################################################
// 📁 03_COACHES — Manajemen Data Coach (Pelatih)
// #############################################################################

// ── 📂 CRUD ──────────────────────────────────────────────────────────────────

const COACH_HEADERS = ["ID", "Nama Coach", "No WA", "Spesialisasi", "Foto URL", "Bio", "Pengalaman", "Status Aktif", "Headline", "Sertifikasi", "Prestasi", "Lokasi", "Instagram", "Foto File ID", "Bagi Hasil Tipe", "Bagi Hasil Nilai", "Durasi Sesi", "Jeda", "Kota Melatih", "Ke Rumah", "Coach Wanita"];
const COACH_KEYS = ['id', 'name', 'phone', 'specialty', 'photo', 'bio', 'experience', 'aktif', 'headline', 'certifications', 'achievements', 'location', 'instagram', 'photoFileId', 'shareType', 'shareValue', 'dur', 'gap', 'towns', 'homeVisit', 'woman'];
const COACH_PUBLIC_KEYS = ['id', 'name', 'phone', 'specialty', 'photo', 'bio', 'experience', 'headline', 'certifications', 'achievements', 'location', 'instagram'];
const COACH_LIST_KEYS = ['certifications', 'achievements'];
const COACH_UNASSIGNED_TEXT = 'Belum Ditugaskan';   // teks lama; tidak pernah ditulis lagi (T-200)

/** Peta kolom Coaches dari nama header; null kalau kolom inti tidak ada (tidak menebak posisi). */
function _coachSchema_(header) {
  const norm = function(v) { return String(v == null ? '' : v).trim().toLowerCase(); };
  const names = COACH_HEADERS.map(norm);
  const idx = {};
  header.forEach(function(h, i) {
    const k = names.indexOf(norm(h));
    if (k !== -1 && idx[COACH_KEYS[k]] === undefined) idx[COACH_KEYS[k]] = i;
  });
  return ['id', 'name', 'phone'].every(function(k) { return idx[k] !== undefined; }) ? idx : null;
}

/** Membuat sheet bila perlu dan menambah header yang belum ada (hanya di akhir). Idempoten; panggil di dalam lock. */
function _ensureCoachSchema_() {
  const sheet = getOrCreateSheet_('Coaches', COACH_HEADERS);
  let header = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
  let idx = _coachSchema_(header);
  if (!idx) throw new Error('Header sheet Coaches tidak dikenali. Pastikan baris pertama berisi: ' + COACH_HEADERS.join(', ') + '.');
  COACH_HEADERS.forEach(function(name, k) {
    if (idx[COACH_KEYS[k]] !== undefined) return;
    const col = sheet.getLastColumn() + 1;
    sheet.getRange(1, col).setValue(name);
    sheet.getRange(1, col).setFontWeight('bold');
    header = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
    idx = _coachSchema_(header);
  });
  return { sheet: sheet, idx: idx };
}

function _coachList_(v) {
  return String(v == null ? '' : v).split(',').map(function(x) { return x.trim(); }).filter(Boolean);
}

/** Semua coach (aktif & nonaktif), dibaca per nama header. Tidak pernah membuat sheet. Baris lama tanpa "Status Aktif" = aktif. */
function _coachesAll_() {
  const data = _sheetFullMemo_('Coaches');
  if (!data) return [];
  const idx = _coachSchema_(data[0]);
  if (!idx) return [];
  const cell = function(row, key) { return idx[key] === undefined ? '' : sanitizeValue(row[idx[key]]); };
  const out = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (cell(row, 'id') === '') continue;
    const sesi = _sesiCell_(cell(row, 'dur'), cell(row, 'gap'));   // T-3503: kosong = 60 menit tanpa jeda
    out.push({
      id: String(cell(row, 'id')), name: String(cell(row, 'name')), phone: String(cell(row, 'phone')),
      specialty: String(cell(row, 'specialty')), photo: String(cell(row, 'photo')), bio: String(cell(row, 'bio')),
      experience: String(cell(row, 'experience')),
      aktif: String(cell(row, 'aktif')).trim().toUpperCase() !== 'FALSE',
      headline: String(cell(row, 'headline')), certifications: _coachList_(cell(row, 'certifications')),
      achievements: _coachList_(cell(row, 'achievements')), location: String(cell(row, 'location')),
      instagram: String(cell(row, 'instagram')), photoFileId: String(cell(row, 'photoFileId')),
      shareType: String(cell(row, 'shareType')), shareValue: cell(row, 'shareValue'), dur: sesi.dur, gap: sesi.gap,
      towns: _coachList_(cell(row, 'towns')), homeVisit: _yaTidak_(cell(row, 'homeVisit')), woman: _yaTidak_(cell(row, 'woman')) === 'ya', _row: i + 1
    });
  }
  return _coachSort_(out, PropertiesService.getScriptProperties().getProperty('COACH_ORDER'));
}

/** Murni: urutkan coach menurut COACH_ORDER (ID dipisah koma, diatur pemilik); ID yang tidak ada di daftar tetap di akhir sesuai urutan sheet. */
function _coachSort_(list, order) {
  const ids = String(order || '').split(',').map(function(x) { return x.trim(); }).filter(Boolean);
  if (!ids.length) return list;
  const rank = function(c) { const k = ids.indexOf(c.id); return k === -1 ? ids.length : k; };
  return list.map(function(c, i) { return { c: c, i: i }; })
    .sort(function(a, b) { return (rank(a.c) - rank(b.c)) || (a.i - b.i); })
    .map(function(x) { return x.c; });
}

/** Pemilik saja: urutan coach di panel, landing dan portal. ids = semua ID coach dalam urutan baru. */
function setCoachOrderImpl_(token, ids) {
  requireAdmin_(token);
  if (_scopeCoach_()) throw new Error('Hanya pemilik yang bisa mengatur urutan coach.');
  if (!Array.isArray(ids) || !ids.length) throw new Error('Urutan coach kosong.');
  const known = _coachesAll_().map(function(c) { return c.id; });
  const clean = [];
  ids.forEach(function(x) {
    const id = String(x == null ? '' : x).trim();
    if (known.indexOf(id) === -1) throw new Error('Coach tidak ditemukan.');
    if (clean.indexOf(id) === -1) clean.push(id);
  });
  PropertiesService.getScriptProperties().setProperty('COACH_ORDER', clean.join(','));
  return { status: 'success', order: clean };
}

function _activeCoaches_() { return _coachesAll_().filter(function(c) { return c.aktif; }); }

/** Coach "Ini saya": COACH_SELF_ID kalau masih aktif, kalau tidak coach aktif pertama; null kalau tidak ada. */
/** Coach yang membuat sesi dari panel: coach yang login (Fase AE), atau pemilik = coach "Ini saya" (kalau belum diset: coach aktif pertama). */
function _makerCoachId_() {
  const c = _scopeCoach_();
  if (c) return c;
  const self = _selfCoach_();
  return self ? String(self.id) : '';
}

function _selfCoach_() {
  const active = _activeCoaches_();
  const saved = PropertiesService.getScriptProperties().getProperty('COACH_SELF_ID');
  return active.find(function(c) { return c.id === saved; }) || active[0] || null;
}

function _publicCoach_(c) {
  const out = {};
  COACH_PUBLIC_KEYS.forEach(function(k) { out[k] = c[k]; });
  // T-4002: hanya yang diisi coach, jadi jawaban coach lain tidak berubah.
  if (c.towns && c.towns.length) out.towns = c.towns;
  if (c.homeVisit) out.homeVisit = c.homeVisit;
  if (c.woman) out.woman = true;
  return out;
}

/** 'ya' | 'tidak' | '' (belum dijawab). */
function _yaTidak_(v) { const t = String(v == null ? '' : v).trim().toLowerCase(); return t === 'ya' || t === 'tidak' ? t : ''; }

/** Murni (T-4002): kota lain tempat coach melatih, maks 5, tanpa dobel. */
function _coachTowns_(v) {
  const seen = {}, out = [];
  (Array.isArray(v) ? v : _coachList_(v)).forEach(function(x) {
    const t = String(x == null ? '' : x).trim().replace(/\s+/g, ' ');
    if (!t || seen[t.toLowerCase()]) return;
    if (t.length > 40 || !/^[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F .'-]*$/.test(t)) throw new Error('Nama kota hanya huruf, maksimal 40 karakter.');
    seen[t.toLowerCase()] = true;
    out.push(t);
  });
  if (out.length > 5) throw new Error('Kota melatih maksimal 5.');
  return out;
}

/** Publik: hanya coach aktif dan hanya field whitelist (CP-5). */
function getCoaches() {
  // Fase AK: ringkasan rating per coach ikut (angka + komentar berizin, nama samar), kecuali COACH_RATING_PUBLIC = 'false'.
  return _sharedCached_('coaches', function() { return _activeCoaches_().map(function(c) { return _coachWithRating_(_publicCoach_(c)); }); });
}

/** Murni: validasi + bersihkan data profil coach. Melempar kalimat Indonesia yang diakhiri titik. */
function _validateCoach_(d) {
  d = d || {};
  const str = function(v) { return String(v == null ? '' : v).trim(); };
  const maxLen = function(v, n, label) { if (v.length > n) throw new Error(label + ' maksimal ' + n + ' karakter.'); return v; };
  const name = str(d.name);
  if (!name || name.length > 60) throw new Error('Nama coach wajib diisi, maksimal 60 karakter.');
  const phone = _phoneStore_(d.phone);
  const phoneD = _normalizePhone_(d.phone);
  if (phoneD.length < 10 || phoneD.length > 15) throw new Error('Nomor WhatsApp coach harus 10-15 angka.');
  const specialty = maxLen(str(d.specialty), 200, 'Spesialisasi');
  if (_coachList_(specialty).length > 8 || _coachList_(specialty).some(function(x) { return x.length > 40; })) {
    throw new Error('Spesialisasi maksimal 8 item, masing-masing 40 karakter.');
  }
  const out = {
    name: name, phone: phone, specialty: specialty,
    experience: maxLen(str(d.experience), 40, 'Pengalaman'), bio: maxLen(str(d.bio), 600, 'Bio'),
    headline: maxLen(str(d.headline), 80, 'Headline'), location: maxLen(str(d.location), 60, 'Lokasi')
  };
  COACH_LIST_KEYS.forEach(function(k) {
    const label = k === 'certifications' ? 'Sertifikasi' : 'Prestasi';
    const items = Array.isArray(d[k]) ? d[k].map(str).filter(Boolean) : _coachList_(d[k]);
    if (items.length > 10) throw new Error(label + ' maksimal 10 item.');
    items.forEach(function(x) {
      if (x.length > 60) throw new Error('Setiap item ' + label + ' maksimal 60 karakter.');
      if (x.indexOf(',') !== -1) throw new Error('Item ' + label + ' tidak boleh berisi koma.');
    });
    out[k] = items;
  });
  const ig = str(d.instagram).replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[\/?].*$/, '');
  if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) throw new Error('Instagram harus berupa username (huruf, angka, titik, garis bawah; maks 30).');
  out.instagram = ig;
  // T-4002: hanya bila dikirim, jadi panel versi lama tidak mengosongkannya.
  if (d.towns !== undefined) out.towns = _coachTowns_(d.towns).join(', ');
  if (d.homeVisit !== undefined) out.homeVisit = _yaTidak_(d.homeVisit);
  if (d.woman !== undefined) out.woman = d.woman === true || d.woman === 'ya' ? 'ya' : '';
  return out;
}

function _coachPhotoFileId_(url, given) {
  if (given) return String(given);
  const m = /[?&]id=([^&]+)/.exec(String(url || ''));
  return m ? m[1] : '';
}

// ── 📂 CRUD ──────────────────────────────────────────────────────────────────

function addCoach(token, coachData) {
  requireAdmin_(token);
  const data = Object.assign({}, coachData || {});
  delete data.id;
  return saveCoach(token, data);
}

/** Update data profil coach (termasuk foto, bio, pengalaman). */
function updateCoach(token, coachData) {
  requireAdmin_(token);
  if (!coachData || !coachData.id) throw new Error('Coach tidak ditemukan.');
  return saveCoach(token, coachData);
}

/**
 * Tambah (tanpa data.id) atau ubah coach. Validasi dulu, tulis di dalam lock. Kalau nama berubah,
 * nama di klien (MemberData) dan jadwal yang belum selesai ikut diperbarui; jadwal selesai & log transaksi
 * tetap memakai nama saat itu. Foto lama dipindah ke tempat sampah bila diganti.
 */
function saveCoachImpl_(token, data) {
  requireAdmin_(token);
  const clean = _validateCoach_(data);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ctx = _ensureCoachSchema_();
    const sheet = ctx.sheet, idx = ctx.idx;
    const photoGiven = Object.prototype.hasOwnProperty.call(data, 'photo');
    const photo = photoGiven ? String(data.photo || '') : null;
    const fileId = photoGiven ? _coachPhotoFileId_(photo, data.fotoFileId) : null;
    const values = {
      name: clean.name, phone: clean.phone, specialty: clean.specialty, bio: clean.bio, experience: clean.experience,
      headline: clean.headline, location: clean.location, instagram: clean.instagram,
      certifications: clean.certifications.join(', '), achievements: clean.achievements.join(', ')
    };
    ['towns', 'homeVisit', 'woman'].forEach(function(k) { if (clean[k] !== undefined) values[k] = clean[k]; });
    if (photoGiven) { values.photo = photo; values.photoFileId = fileId; }

    if (!data.id) {
      _planAssertCoachRoom_();   // Fase AF: batas coach aktif paket
      const id = 'COACH-' + new Date().getTime();
      const row = [];
      for (let i = 0; i < sheet.getLastColumn(); i++) row.push('');
      row[idx.id] = id;
      row[idx.aktif] = true;
      Object.keys(values).forEach(function(k) { row[idx[k]] = values[k]; });
      _appendRow_(sheet, row);
      _bustSlots_();   // sesudah menulis: coach baru menambah kursi
      return { status: 'success', id: id };
    }

    const existing = _coachesAll_().find(function(c) { return c.id === String(data.id); });
    if (!existing) throw new Error('Coach tidak ditemukan.');
    Object.keys(values).forEach(function(k) { sheet.getRange(existing._row, idx[k] + 1).setValue(values[k]); });
    if (existing.name !== clean.name) _renameCoachEverywhere_(existing.id, clean.name);
    if (photoGiven && existing.photoFileId && existing.photoFileId !== fileId) {
      try { DriveApp.getFileById(existing.photoFileId).setTrashed(true); } catch (e) { Logger.log('Foto coach lama tidak bisa dihapus: ' + e); }
    }
    _bustSlots_();   // sesudah menulis: buang cache jam kosong
    return { status: 'success', id: existing.id };
  } finally {
    lock.releaseLock();
  }
}

/** Nama baru ke klien (MemberData K/L) dan jadwal yang belum selesai (Schedules I/J). Panggil di dalam lock. */
function _renameCoachEverywhere_(coachId, newName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const md = ss.getSheetByName('MemberData');
  if (md) {
    const rows = md.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) if (String(rows[i][10]) === coachId) md.getRange(i + 1, 12).setValue(newName);
  }
  const sc = ss.getSheetByName('Schedules');
  if (sc) {
    const rows = sc.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][8]) === coachId && String(rows[i][7]).toLowerCase() !== 'completed') sc.getRange(i + 1, 10).setValue(newName);
    }
  }
}

/** Berapa jadwal, klien, dan baris log yang masih menunjuk ke tiap coach: { coachId: {sessions, clients, logEntries} }. */
function _coachUsage_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const usage = {};
  const bump = function(id, key) {
    id = String(id || '').trim();
    if (!id) return;
    (usage[id] || (usage[id] = { sessions: 0, clients: 0, logEntries: 0 }))[key]++;
  };
  const sc = ss.getSheetByName('Schedules');
  if (sc) sc.getDataRange().getValues().slice(1).forEach(function(r) { bump(r[8], 'sessions'); });
  const md = ss.getSheetByName('MemberData');
  if (md) md.getDataRange().getValues().slice(1).forEach(function(r) { bump(r[10], 'clients'); });
  const lg = ss.getSheetByName('Members');
  if (lg) lg.getDataRange().getValues().slice(1).forEach(function(r) { bump(r[7], 'logEntries'); });
  return usage;
}

/** Semua coach untuk panel: field lengkap, pemakaian, penanda "Ini saya", dan apakah mode solo. */
function getCoachesAdmin(token) {
  requireAdmin_(token);
  const usage = _coachUsage_();
  const self = _selfCoach_();
  const all = _coachesAll_();
  const coachId = _scopeCoach_(), pins = coachId ? {} : _coachPinFlags_();
  return {
    coaches: all.map(function(c) {
      const out = Object.assign({}, c);
      delete out._row;
      out.usage = usage[c.id] || { sessions: 0, clients: 0, logEntries: 0 };
      out.isSelf = !!self && self.id === c.id;
      if (!coachId || out.id === coachId) out.hasPin = !!pins[c.id];
      if (!coachId) out.notifEmail = _coachEmailOf_(c.id);   // hanya pemilik
      if (coachId && out.id !== coachId) { delete out.shareType; delete out.shareValue; delete out.phone; }
      return out;
    }),
    selfId: self ? self.id : '',
    solo: all.filter(function(c) { return c.aktif; }).length === 1
  };
}

function setCoachActiveImpl_(token, id, aktif) {
  requireAdmin_(token);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const all = _coachesAll_();
    const coach = all.find(function(c) { return c.id === String(id); });
    if (!coach) throw new Error('Coach tidak ditemukan.');
    if (aktif && !coach.aktif) _planAssertCoachRoom_();   // Fase AF
    if (!aktif && coach.aktif && all.filter(function(c) { return c.aktif; }).length <= 1) throw new Error('Harus ada satu coach aktif.');
    const ctx = _ensureCoachSchema_();
    const fresh = _coachesAll_().find(function(c) { return c.id === coach.id; });
    ctx.sheet.getRange(fresh._row, ctx.idx.aktif + 1).setValue(!!aktif);
    const props = PropertiesService.getScriptProperties();
    if (!aktif && props.getProperty('COACH_SELF_ID') === coach.id) props.deleteProperty('COACH_SELF_ID');
    _bustSlots_();   // sesudah menulis: jumlah coach aktif = jumlah kursi
    return { status: 'success' };
  } finally {
    lock.releaseLock();
  }
}

/** Hapus coach hanya kalau tidak dipakai di jadwal, klien, atau log. Kalau dipakai: Nonaktifkan saja. */
function deleteCoach(token, coachId) {
  requireAdmin_(token);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const coach = _coachesAll_().find(function(c) { return c.id === String(coachId); });
    if (!coach) throw new Error('Coach tidak ditemukan.');
    const u = _coachUsage_()[coach.id] || { sessions: 0, clients: 0, logEntries: 0 };
    if (u.sessions || u.clients || u.logEntries) {
      throw new Error('Coach dipakai ' + u.sessions + ' jadwal / ' + u.clients + ' klien. Nonaktifkan saja.');
    }
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Coaches').deleteRow(coach._row);
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('COACH_SELF_ID') === coach.id) props.deleteProperty('COACH_SELF_ID');
    props.deleteProperty('DASH_LAYOUT_' + coach.id);   // T-3830
    _bustSlots_();   // sesudah menulis: buang cache jam kosong
    return { status: 'success' };
  } finally {
    lock.releaseLock();
  }
}

function setSelfCoach(token, id) {
  requireAdmin_(token);
  const coach = _activeCoaches_().find(function(c) { return c.id === String(id); });
  if (!coach) throw new Error('Pilih coach yang aktif.');
  PropertiesService.getScriptProperties().setProperty('COACH_SELF_ID', coach.id);
  return { status: 'success' };
}

/** Beri coach "Ini saya" ke semua jadwal (belum selesai) dan klien yang belum punya coach. opts.dryRun = hanya hitung. */
function assignUnassignedToSelf(token, opts) {
  requireAdmin_(token);
  const dryRun = !!(opts && opts.dryRun);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const self = _selfCoach_();
    if (!self) throw new Error('Belum ada coach aktif.');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const blank = function(v) { const t = String(v == null ? '' : v).trim(); return t === '' || t === COACH_UNASSIGNED_TEXT; };
    let sessions = 0, clients = 0;
    const sc = ss.getSheetByName('Schedules');
    if (sc) {
      const rows = sc.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (!blank(rows[i][8]) || String(rows[i][7]).toLowerCase() === 'completed' || String(rows[i][0]) === '') continue;
        sessions++;
        if (!dryRun) { sc.getRange(i + 1, 9).setValue(self.id); sc.getRange(i + 1, 10).setValue(self.name); }
      }
    }
    const md = ss.getSheetByName('MemberData');
    if (md) {
      const rows = md.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === '' || !blank(rows[i][10])) continue;
        clients++;
        if (!dryRun) { md.getRange(i + 1, 11).setValue(self.id); md.getRange(i + 1, 12).setValue(self.name); }
      }
    }
    if (!dryRun) _bustSlots_();   // sesudah menulis: coach jadwal berubah
    return { status: 'success', dryRun: dryRun, sessions: sessions, clients: clients, coachName: self.name };
  } finally {
    lock.releaseLock();
  }
}

// ── 📂 PHOTO_UPLOAD ──────────────────────────────────────────────────────────

/**
 * Ambil (atau buat) folder Drive khusus foto coach. ID folder di-cache di
 * PropertiesService supaya tidak buat folder baru berulang kali.
 */
function _getCoachPhotoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('COACH_PHOTO_FOLDER_ID');

  if (savedId) {
    try {
      // Folder sudah pernah dibuat sebelumnya, langsung pakai ID-nya.
      return DriveApp.getFolderById(savedId);
    } catch (e) {
      // ID tersimpan sudah tidak valid (misal foldernya kehapus manual),
      // lanjut ke bawah untuk buat folder baru.
    }
  }

  // Baru dijalankan pertama kali (atau folder lama sudah hilang): buat folder baru.
  const folder = DriveApp.createFolder('XNK_CoachPhotos');
  props.setProperty('COACH_PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

// Validasi upload gambar dari browser: hanya format gambar umum, maks ~5 MB.
function _checkImageUpload_(base64Data, mimeType) {
  if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].indexOf(String(mimeType)) === -1) {
    throw new Error('Tipe file harus berupa gambar (JPG, PNG, WEBP, atau GIF)');
  }
  if (typeof base64Data !== 'string' || !base64Data || base64Data.length > 7000000) {
    throw new Error('Ukuran foto maksimal 5 MB');
  }
}

/**
 * Upload foto coach ke Google Drive (folder khusus, ID di-cache), kembalikan
 * link foto yang bisa langsung dipakai di tag <img>.
 * base64Data: string base64 TANPA prefix "data:image/...;base64,"
 */
function uploadCoachPhoto(token, base64Data, fileName, mimeType) {
  requireAdmin_(token);
  try {
    _checkImageUpload_(base64Data, mimeType);

    const folder = _getCoachPhotoFolder_();

    const decodedBytes = Utilities.base64Decode(base64Data);
    const blob = Utilities.newBlob(decodedBytes, mimeType, fileName);
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    const fileId = file.getId();
    // Format ini paling stabil untuk ditampilkan langsung di <img src="...">
    const photoUrl = _publicFileUrl_(file, 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w500');

    return { status: 'success', url: photoUrl, fileId: fileId };
  } catch (err) {
    throw new Error('Gagal upload foto: ' + err.message);
  }
}


// #############################################################################
// 📁 04_MEMBERS — Manajemen Data Member (Klien)
// #############################################################################
//
// STRUKTUR DATA (sejak migrasi split-sheet):
//   Sheet "MemberData" = data master klien, 1 baris/klien (profil + kuota aktif).
//     Kolom: ID, Nama, No WA, Tujuan (Goal), Tanggal Gabung, Foto URL,
//            Paket ID Aktif, Nama Paket Aktif, Total Sesi, Sesi Terpakai,
//            Coach ID, Nama Coach
//   Sheet "Members" = log transaksi murni, banyak baris/klien (riwayat beli/perpanjang).
//     Kolom: Transaksi ID, Member ID, Tanggal, Jenis Transaksi, Paket ID,
//            Nama Paket, Jumlah Sesi, Coach ID, Nama Coach, Catatan
//
// SEMUA fungsi CRUD profil & kuota klien baca/tulis ke "MemberData".
// Sheet "Members" HANYA ditambah baris baru (append), tidak pernah di-update/overwrite,
// supaya riwayat transaksi (kapan daftar, kapan perpanjang) tetap utuh.

// ── 📂 MEMBERDATA (Sheet Master) ────────────────────────────────────────────

const MEMBERDATA_HEADERS = ["ID", "Nama", "No WA", "Tujuan (Goal)", "Tanggal Gabung", "Foto URL", "Paket ID Aktif", "Nama Paket Aktif", "Total Sesi", "Sesi Terpakai", "Coach ID", "Nama Coach", "Tanggal Update Terakhir", "Kunci Link"];
const MEMBERS_LOG_HEADERS = ["Transaksi ID", "Member ID", "Tanggal", "Jenis Transaksi", "Paket ID", "Nama Paket", "Jumlah Sesi", "Coach ID", "Nama Coach", "Catatan"];

/**
 * Ambil (atau buat) sheet "MemberData" — data master klien, 1 baris/klien.
 * Kolom tanggal (E: Tanggal Gabung, M: Tanggal Update Terakhir) dipaksa format
 * Plain Text, supaya Google Sheets TIDAK auto-convert nilai "D/M/YYYY" yang kita
 * tulis jadi tipe Date asli (yang bikin sanitizeValue() mengubahnya jadi ISO string
 * dan kacaukan parsing/sorting tanggal berbasis split "/").
 */
function _getMemberDataSheet_() {
  const sheet = getOrCreateSheet_('MemberData', MEMBERDATA_HEADERS);
  sheet.getRange('E:E').setNumberFormat('@');
  sheet.getRange('M:M').setNumberFormat('@');
  // Sheet lama belum punya kolom N "Kunci Link" (kunci sesi klien): tambahkan
  // headernya — HANYA kalau sel N1 masih kosong, supaya kolom buatan sendiri tidak tertimpa.
  const keyHeader = sheet.getRange(1, MEMBER_KEY_COL);
  if (keyHeader.getValue() === '') {
    keyHeader.setValue('Kunci Link');
    keyHeader.setFontWeight('bold');
  }
  return sheet;
}

// true kalau kolom N MemberData memang kolom "Kunci Link".
function _memberKeyColumnReady_(sheet) {
  return sheet.getRange(1, MEMBER_KEY_COL).getValue() === 'Kunci Link';
}

/**
 * Ambil (atau buat) sheet "Members" — log transaksi murni (append-only).
 * Kolom C (Tanggal) dipaksa Plain Text, sama alasannya seperti di MemberData:
 * mencegah Sheets auto-convert "D/M/YYYY" jadi tipe Date yang kacaukan parsing.
 */
const MEMBERS_LOG_PRICE_COL = 11;   // K "Harga": harga paket saat transaksi (untuk laporan pendapatan)
// Fase W: isi sheet Members (log transaksi) dengan header di baris 0; sekali per bundle baca-saja (omzet, tren, hub, log memakai data yang sama).
function _membersLogValues_() {
  if (_readMemo_ && _readMemo_.__membersLog) return _readMemo_.__membersLog;
  const v = _getMembersLogSheet_().getDataRange().getValues();
  if (_readMemo_) _readMemo_.__membersLog = v;
  return v;
}
function _getMembersLogSheet_() {
  const sheet = getOrCreateSheet_('Members', MEMBERS_LOG_HEADERS);
  sheet.getRange('C:C').setNumberFormat('@');
  const priceHeader = sheet.getRange(1, MEMBERS_LOG_PRICE_COL);
  if (priceHeader.getValue() === '') { priceHeader.setValue('Harga'); priceHeader.setFontWeight('bold'); }
  return sheet;
}

/**
 * Tambah 1 baris log transaksi ke sheet "Members" (append-only, tidak pernah overwrite).
 * jenis: "Baru" | "Perpanjang" | "Ganti Paket"
 */
function _tulisLogTransaksiMember_(memberId, jenis, paketId, namaPaket, jumlahSesi, coachId, namaCoach, catatan, harga) {
  const sheet = _getMembersLogSheet_();
  const trxId = 'TRX-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
  const now = new Date();
  const dateStr = now.getDate() + '/' + (now.getMonth() + 1) + '/' + now.getFullYear();
  const price = (typeof harga === 'number' && isFinite(harga)) ? harga : '';   // harga saat transaksi; '' = tidak diketahui
  _appendRow_(sheet, [trxId, memberId, dateStr, jenis, paketId || '', namaPaket || '', jumlahSesi || 0, coachId || '', namaCoach || '', catatan || '', price]);
  _finBillFromTransaction_({ trxId: trxId, memberId: memberId, paketId: paketId, namaPaket: namaPaket, coachId: coachId, dateStr: dateStr, price: price });   // Fase H: tagihan (hanya bila aktif)
  return trxId;
}

/**
 * Ambil seluruh riwayat transaksi klien (dari sheet "Members") untuk ditampilkan
 * sebagai "card arsip" di tab Klien — 1 card per transaksi SELAIN transaksi terakhir
 * tiap klien (transaksi terakhir sudah terwakili oleh card live dari getMembers()).
 *
 * Nama & foto diambil dari data klien saat ini (MemberData) via memberId, karena log
 * transaksi sendiri tidak menyimpan nama (menghindari data ganda yang bisa basi).
 */
function getMemberTransactionLog(token) {
  requireAdmin_(token);
  const logSheet = _getMembersLogSheet_();
  const logData = logSheet.getDataRange().getValues();
  if (logData.length <= 1) return [];

  // Index nama & foto klien saat ini, keyed by ID
  const membersById = {};
  _getMembersAll_().forEach(function(m) { membersById[String(m.id)] = m; });

  function parseTglFleksibel(val) {
    if (!val) return null;
    if (val instanceof Date) return isNaN(val) ? null : val;
    const parts = String(val).split('/');
    if (parts.length === 3) {
      const d = parseInt(parts[0], 10), m = parseInt(parts[1], 10), y = parseInt(parts[2], 10);
      if (d && m && y) return new Date(y, m - 1, d);
    }
    const fallback = new Date(val);
    return isNaN(fallback) ? null : fallback;
  }

  // Kumpulkan semua transaksi per member, urut berdasarkan tanggal
  const trxByMember = {}; // { memberId: [{...}, ...] }
  for (let i = 1; i < logData.length; i++) {
    const row = logData[i];
    const memberId = String(row[1] || '').trim();
    if (!memberId || String(row[3]) === 'Gizi') continue;   // paket gizi berjalan sendiri, bukan arsip paket latihan
    const tglObj = parseTglFleksibel(row[2]);
    if (!tglObj) continue;

    if (!trxByMember[memberId]) trxByMember[memberId] = [];
    trxByMember[memberId].push({
      trxId: sanitizeValue(row[0]),
      memberId: memberId,
      date: tglObj,
      dateStr: row[2] instanceof Date ? (tglObj.getDate() + '/' + (tglObj.getMonth() + 1) + '/' + tglObj.getFullYear()) : String(row[2]),
      jenis: sanitizeValue(row[3]),
      packageId: sanitizeValue(row[4]),
      packageName: sanitizeValue(row[5]),
      totalSessions: parseInt(row[6]) || 0
    });
  }

  // Untuk tiap member, semua transaksi KECUALI yang paling akhir jadi entri arsip.
  // Kalau cuma ada 1 transaksi (belum pernah perpanjang), tidak ada arsip sama sekali
  // — klien itu cukup diwakili card live.
  const archiveEntries = [];
  Object.keys(trxByMember).forEach(function(memberId) {
    const trxList = trxByMember[memberId];
    if (trxList.length < 2) return; // belum pernah perpanjang, tidak perlu arsip

    trxList.sort(function(a, b) { return a.date - b.date; });
    const member = membersById[memberId];
    if (!member) return; // klien sudah dihapus, jangan tampilkan arsipnya

    // Semua transaksi kecuali yang terakhir (index paling akhir = transaksi terbaru)
    for (let i = 0; i < trxList.length - 1; i++) {
      const trx = trxList[i];
      archiveEntries.push({
        id: member.id,
        trxId: trx.trxId,
        name: member.name,
        phone: member.phone,
        photo: member.photo,
        date: trx.dateStr,
        jenis: trx.jenis,
        packageName: trx.packageName || 'Paket Standar',
        totalSessions: trx.totalSessions
      });
    }
  });

  return archiveEntries;
}

/**
 * Migrasi satu kali: pindahkan data lama di sheet "Members" (1 baris/klien, format lama)
 * ke struktur baru: "MemberData" (data master) + "Members" jadi log transaksi "Baru".
 *
 * AMAN dijalankan berkali-kali: kalau "MemberData" sudah pernah diisi (ada baris data),
 * migrasi tidak akan jalan lagi supaya tidak dobel.
 *
 * CARA JALANKAN: buka Extensions > Apps Script > pilih fungsi ini di dropdown > Run.
 */
function migrateSplitMembersData() {
  requireOwner_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const oldSheet = ss.getSheetByName('Members');
  if (!oldSheet) {
    Logger.log('Sheet Members lama tidak ditemukan, tidak ada yang dimigrasi.');
    return { status: 'skipped', reason: 'Sheet Members tidak ditemukan' };
  }

  const memberDataSheet = _getMemberDataSheet_();
  const existingRows = memberDataSheet.getDataRange().getValues();
  if (existingRows.length > 1) {
    Logger.log('MemberData sudah punya data, migrasi dibatalkan (supaya tidak dobel).');
    return { status: 'skipped', reason: 'MemberData sudah terisi' };
  }

  const oldData = oldSheet.getDataRange().getValues();
  if (oldData.length <= 1) {
    Logger.log('Sheet Members lama kosong, tidak ada yang dimigrasi.');
    return { status: 'skipped', reason: 'Members lama kosong' };
  }

  // 1. Salin tiap baris Members lama (format lama, 12 kolom) apa adanya ke MemberData
  //    Urutan lama: ID, Nama, No WA, Goal, JoinDate, TotalSesi, SesiTerpakai, FotoURL, PaketID, NamaPaket, CoachID, NamaCoach
  //    Urutan baru: ID, Nama, No WA, Goal, JoinDate, FotoURL, PaketID, NamaPaket, TotalSesi, SesiTerpakai, CoachID, NamaCoach
  const rowsForMemberData = [];
  const logEntries = []; // dikumpulkan dulu, ditulis setelah sheet Members lama di-reset

  for (let i = 1; i < oldData.length; i++) {
    const row = oldData[i];
    const id = row[0], nama = row[1], noWa = row[2], goal = row[3], joinDate = row[4];
    const totalSesi = row[5], sesiTerpakai = row[6], fotoUrl = row[7] || '';
    const paketId = row[8] || '', namaPaket = row[9] || '';
    const coachId = row[10] || '', namaCoach = row[11] || '';

    if (!id) continue; // lewati baris kosong

    const dateStr = joinDate instanceof Date
      ? (joinDate.getDate() + '/' + (joinDate.getMonth() + 1) + '/' + joinDate.getFullYear())
      : String(joinDate);

    rowsForMemberData.push([id, nama, noWa, goal, joinDate, fotoUrl, paketId, namaPaket, totalSesi, sesiTerpakai, coachId, namaCoach, dateStr, _newMemberKey_()]);

    logEntries.push(['TRX-' + id, id, dateStr, 'Baru', paketId, namaPaket, totalSesi, coachId, namaCoach, 'Migrasi dari data lama']);
  }

  if (rowsForMemberData.length > 0) {
    memberDataSheet.getRange(2, 1, rowsForMemberData.length, MEMBERDATA_HEADERS.length).setValues(rowsForMemberData);
  }

  // 2. Reset sheet "Members" jadi log transaksi murni: hapus semua baris lama, pasang header baru,
  //    lalu isi dengan 1 baris "Baru" per klien (histori tidak hilang, cuma berubah bentuk).
  const lastRow = oldSheet.getLastRow();
  if (lastRow > 1) {
    oldSheet.getRange(2, 1, lastRow - 1, oldSheet.getLastColumn()).clearContent();
  }
  oldSheet.getRange(1, 1, 1, MEMBERS_LOG_HEADERS.length).setValues([MEMBERS_LOG_HEADERS]);
  oldSheet.getRange(1, 1, 1, MEMBERS_LOG_HEADERS.length).setFontWeight('bold');

  if (logEntries.length > 0) {
    oldSheet.getRange(2, 1, logEntries.length, MEMBERS_LOG_HEADERS.length).setValues(logEntries);
  }

  Logger.log('Migrasi selesai: ' + rowsForMemberData.length + ' klien dipindah ke MemberData, ' + logEntries.length + ' log transaksi "Baru" ditulis ke Members.');
  return { status: 'success', migrated: rowsForMemberData.length };
}

// ── 📂 CRUD ──────────────────────────────────────────────────────────────────

// Urutan kolom MemberData: ID(0) Nama(1) NoWA(2) Goal(3) JoinDate(4) FotoURL(5)
//                           PaketID(6) NamaPaket(7) TotalSesi(8) SesiTerpakai(9) CoachID(10) NamaCoach(11)
function getMemberSessions(memberToken) {
  const row = requireMember_(memberToken).row;
  const total = parseInt(row[8]) || 0;
  const used = parseInt(row[9]) || 0;
  const namaPaket = row[7];
  return {
    total: total,
    used: used,
    remaining: total - used,
    pct: total > 0 ? Math.round((used / total) * 100) : 0,
    packageName: namaPaket ? namaPaket : 'Paket Standar'
  };
}

// Helper: parse tanggal yang bisa datang dalam 2 bentuk —
//   1) String "D/M/YYYY" (format yang sengaja kita tulis di sheet)
//   2) Date object / ISO string (kalau Sheets sempat auto-convert sebelum kolom
//      dipaksa Plain Text, atau data lama sebelum fix ini) — fallback ke Date() native.
// Dipakai untuk sorting kronologis yang aman, terlepas dari lokal/format Date bawaan Sheets.
function _parseTanggalDMY_(str) {
  if (!str) return null;
  if (str instanceof Date) return isNaN(str) ? null : str;
  const parts = String(str).split('/');
  if (parts.length === 3) {
    const d = parseInt(parts[0], 10), m = parseInt(parts[1], 10), y = parseInt(parts[2], 10);
    if (d && m && y) return new Date(y, m - 1, d);
  }
  const fallback = new Date(str);
  return isNaN(fallback) ? null : fallback;
}

/** Admin: daftar semua klien (termasuk No WA). */
function getMembers(token) {
  requireAdmin_(token);
  return _getMembersAll_();
}

function _getMembersAll_() {
  const data = _memberValues_().data;
  if (data.length <= 1) return [];
  // Kunci sesi (kolom N) TIDAK ikut dikirim.
  const lockOn = _lockEnabled_(), giziOn = _giziOn_(), pkz = giziOn ? _pkzAll_() : null, gzNames = {};
  if (giziOn) _giziAll_().forEach(function(g) { gzNames[g.id] = g.name; });
  const list = data.slice(1).filter(function(row) { return row[0]; }).map(function(row) {
    const p = _memberPublicProfile_(row, lockOn);
    const email = _memberEmailOf_(row);   // Fase AM: hanya untuk coach
    if (email) p.email = email;
    if (giziOn) p.dietitianId = _memberGiziOf_(row);   // Fase AT: hanya panel
    if (giziOn && pkz[p.id]) p.gizi = _pkzOf_(p.id, pkz, gzNames);
    return p;
  });

  // Urutkan berdasarkan tanggal aktivitas terakhir (lama -> baru) supaya pengelompokan
  // bulan di tab Klien rapi: klien yang baru perpanjang otomatis pindah ke bawah/bulan terbaru.
  list.sort(function(a, b) {
    const da = _parseTanggalDMY_(a.lastActivityDate);
    const db = _parseTanggalDMY_(b.lastActivityDate);
    if (!da && !db) return 0;
    if (!da) return -1;
    if (!db) return 1;
    return da - db;
  });

  return list;
}

/**
 * Tambah klien baru, ATAU kalau No WA sudah terdaftar di MemberData, otomatis
 * dianggap PERPANJANG (paket & kuota di-reset sesuai paket baru, riwayat lama
 * tetap tersimpan sebagai log transaksi "Perpanjang" di sheet Members).
 */
/** Admin: tambah klien baru, atau perpanjang kalau No WA sudah terdaftar. */
function addMember(token, memberData) {
  requireAdmin_(token);
  memberData = memberData || {};
  const email = _emailClean_(memberData.email);
  if (email === null) throw new Error('Email tidak valid.');
  const both = _pkzBundlePick_(memberData.packageId, memberData.dietitianId);   // paket latihan + gizi: dietisien diperiksa sebelum apa pun ditulis
  if (both) _giziOwnerGuard_();
  const res = _addMemberInternal_(memberData);   // klien baru atau perpanjang lewat nomor yang sama
  if (both && res && res.id) { _pkzBuy_(res.id, both); res.gizi = _pkzOf_(res.id); }
  if (email && res && res.id) _locked_(function() {   // Fase AM: email opsional
    const f = _findMemberRow_(function(row) { return String(row[0]).trim() === String(res.id); });
    if (f) _memberEmailWrite_(f.sheet, f.rowNum, email);
  });
  return _bumpAfter_('*', res);
}

function _findMemberRowIndexByPhone_(data, phone) {
  const target = _normalizePhone_(phone);
  if (!target) return -1;
  for (let i = 1; i < data.length; i++) {
    if (_normalizePhone_(data[i][2]) === target) return i;
  }
  return -1;
}

/**
 * @param {Object} memberData
 * @param {{newOnly?:boolean, silent?:boolean}} [options]
 *   newOnly: kalau No WA sudah terdaftar, JANGAN ubah apa pun → {status:'exists'}
 *            (dipakai pendaftaran publik supaya tidak bisa me-reset kuota orang lain).
 *   giziOnly: klien baru tanpa paket latihan (PaketGizi.gs): total sesi 0, tanpa transaksi; transaksi dicatat saat paket gizinya disetujui.
 *   silent:  jangan kirim notif Telegram (pemanggil mengirim notifnya sendiri).
 */
function _addMemberInternal_(memberData, options) {
  options = options || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = _getMemberDataSheet_();
    const data = sheet.getDataRange().getValues();

    // 0. Cek apakah No WA ini sudah pernah terdaftar sebagai klien (deteksi klien lama)
    const existingRowIndex = _findMemberRowIndexByPhone_(data, memberData.phone); // index di `data` (0-based, termasuk header)
    const isPerpanjang = existingRowIndex !== -1;
    if (isPerpanjang && options.newOnly) return { status: 'exists' };
    if (isPerpanjang) _pickAssertFree_(data[existingRowIndex][0]);   // ditahan karena paket: perpanjang tidak membukanya
    _planAssertClientRoom_(isPerpanjang ? data[existingRowIndex] : null);   // Fase AF: batas klien aktif paket coach
    const keyColumnReady = _memberKeyColumnReady_(sheet);

    const d = new Date();
    const dateStr = d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();

    // 1. Cari data paket yang dipilih admin dari PriceList (jika ada)
    let paketId = '', paketNama = '', paketHarga = '';
    let totalSessions = options.giziOnly ? 0 : memberData.totalSessions || 10;
    if (memberData.packageId) {
      const allPackages = getPriceList();
      const selectedPkg = allPackages.find(function(p) { return String(p.id) === String(memberData.packageId); });
      if (selectedPkg && selectedPkg.tipe === 'kelas' && selectedPkg.kapasitas) {
        // Kelas penuh: tolak, kecuali klien ini sudah memegang kursi di kelas yang sama (perpanjang).
        const holdsSeat = isPerpanjang && String(data[existingRowIndex][6] || '').trim() === String(selectedPkg.id) &&
          (parseInt(data[existingRowIndex][9], 10) || 0) < (parseInt(data[existingRowIndex][8], 10) || 0);
        if (!holdsSeat && selectedPkg.terisi >= selectedPkg.kapasitas) throw new Error('Kelas sudah penuh.');
      }
      if (selectedPkg && selectedPkg.jenis === 'gizi' && !(isPerpanjang && String(data[existingRowIndex][6] || '').trim() === String(selectedPkg.id))) throw new Error('Ini paket gizi. Tambahkan lewat bagian Paket gizi.');
      if (selectedPkg) {
        paketId = selectedPkg.id;
        paketNama = selectedPkg.namaPaket;
        paketHarga = selectedPkg.harga;
        // Kalau admin tidak override Total Sesi secara manual, pakai jumlah sesi dari paket
        if (!memberData.totalSessions && selectedPkg.jumlahSesi) {
          totalSessions = selectedPkg.jumlahSesi;
        }
      }
    }

    // 2. Cari data coach yang dipilih admin sebagai coach default klien ini (jika ada)
    let coachId = '', coachNama = '';
    if (memberData.coachId) {
      const allCoaches = _coachesAll_();
      const selectedCoach = allCoaches.find(function(c) { return String(c.id) === String(memberData.coachId); });
      if (selectedCoach) {
        coachId = selectedCoach.id;
        coachNama = selectedCoach.name;
      }
    }

    let id, memberKey;
    const usedSessions = memberData.usedSessions || 0;

    if (isPerpanjang) {
      // ── PERPANJANG: update baris MemberData yang sudah ada, kuota di-RESET sesuai paket baru ──
      id = data[existingRowIndex][0];
      const rowNum = existingRowIndex + 1;
      if (keyColumnReady) {
        memberKey = String(data[existingRowIndex][MEMBER_KEY_COL - 1] || '');
        if (!/^[a-f0-9]{32}$/i.test(memberKey)) {
          memberKey = _newMemberKey_();
          sheet.getRange(rowNum, MEMBER_KEY_COL).setValue(memberKey);
        }
      }
      sheet.getRange(rowNum, 4).setValue(memberData.goal);            // Tujuan (boleh update)
      sheet.getRange(rowNum, 7).setValue(paketId || data[existingRowIndex][6]);
      sheet.getRange(rowNum, 8).setValue(paketNama || data[existingRowIndex][7]);
      sheet.getRange(rowNum, 9).setValue(totalSessions);              // Total Sesi (reset ke paket baru)
      sheet.getRange(rowNum, 10).setValue(usedSessions);              // Sesi Terpakai (reset)
      if (coachId) {
        sheet.getRange(rowNum, 11).setValue(coachId);
        sheet.getRange(rowNum, 12).setValue(coachNama);
      }
      // Tanggal Update Terakhir di-set ke HARI INI (bukan Tanggal Gabung asli, yang dibiarkan
      // tetap) supaya di tab Klien card ini pindah muncul di bulan & tanggal perpanjangan.
      sheet.getRange(rowNum, 13).setValue(dateStr);

      _tulisLogTransaksiMember_(id, 'Perpanjang', paketId, paketNama, totalSessions, coachId, coachNama, 'Perpanjang via form Tambah Klien', paketHarga);
    } else {
      // ── KLIEN BARU: baris baru di MemberData + log "Baru" di Members ──
      // Dua klien yang dibuat pada milidetik yang sama tidak boleh berbagi ID.
      let idMs = new Date().getTime();
      while (data.some(function(r) { return String(r[0]) === 'PT-' + idMs; })) idMs++;
      id = 'PT-' + idMs;
      const newRow = [
        id, memberData.name, _phoneStore_(memberData.phone), memberData.goal, dateStr,
        "", paketId, paketNama, totalSessions, usedSessions, coachId, coachNama, dateStr
      ];
      if (keyColumnReady) {
        memberKey = _newMemberKey_();
        newRow.push(memberKey);
      }
      // Fase AH: hanya klien BARU, hanya saat saklar kunci menyala: salin kunci bawaan paket (+ penanda k1). Perpanjang tidak pernah menulis ini.
      if (_lockEnabled_()) {
        _ensureLockColumn_(sheet);
        while (newRow.length < MEMBER_LOCK_COL - 1) newRow.push('');
        newRow.push(_lockCell_(_lockPresetOf_(paketId), true));
      }
      _appendRow_(sheet, newRow);

      if (!options.giziOnly) _tulisLogTransaksiMember_(id, 'Baru', paketId, paketNama, totalSessions, coachId, coachNama, 'Klien baru', paketHarga);
    }

    // 3. Format Nomor WA
    const noWa = _normalizePhone_(memberData.phone);

    // 4. Buat Template Chat WA + Link Booking (klien masuk pakai nomor WA ini)
    //    Klien baru = pesan yang sama dengan tombol "Kirim aplikasi" (PosterData.gs, _clientApp_).
    const templateWA = !isPerpanjang ? _clientAppFill_(_clientApp_().text, memberData.name) :
      "Halo " + memberData.name + ", paket latihan kamu sudah diperpanjang! 🎉\n\n" +
      "Untuk mengatur jadwal latihan, silakan booking jadwal sesi kamu melalui link berikut " +
      "(masuk pakai nomor WhatsApp ini):\n" +
      "👉 https://book.xnkbooking.my.id\n\n" +
      "Jika ada pertanyaan, silakan balas pesan ini ya. Terima kasih!";

    const waLink = "https://wa.me/" + noWa + "?text=" + encodeURIComponent(templateWA);

    // 5. Susun Pesan Notifikasi Telegram
    const pesanTelegram = (isPerpanjang ? "🔁 <b>KLIEN PERPANJANG PAKET!</b> 🔁\n\n" : "🚨 <b>MEMBER BARU DITAMBAHKAN!</b> 🚨\n\n") +
                          "👤 <b>Nama:</b> " + escapeHtmlTelegram(memberData.name) + "\n" +
                          "📞 <b>No WA:</b> +" + noWa + "\n" +
                          "🎯 <b>Tujuan:</b> " + escapeHtmlTelegram(memberData.goal) + "\n" +
                          (paketNama ? "🏷️ <b>Paket:</b> " + escapeHtmlTelegram(paketNama) + "\n" : "") +
                          (coachNama ? "🧑‍🏫 <b>Coach:</b> " + escapeHtmlTelegram(coachNama) + "\n" : "") +
                          "📦 <b>Total Sesi:</b> " + totalSessions + " Sesi\n\n" +
                          "👉 <a href='" + _escHtml_(waLink) + "'>Chat Klien & Minta Booking</a>";

    // 6. Kirim Notifikasi Telegram
    if (!options.silent) {
      try {
        kirimNotifTelegram_(pesanTelegram, { type: 'klien-baru', url: _notifUrl_('klien', id),
          push: { title: isPerpanjang ? _notifFirst_(memberData.name) + ': paket diperpanjang' : _notifFirst_(memberData.name) + ' jadi klien baru', body: paketNama } });
      } catch(e) {
        Logger.log("Notif Telegram gagal: " + e);
      }
    }

    return { status: 'success', id: id, renewed: isPerpanjang, packageId: paketId, packageName: paketNama, totalSessions: totalSessions, coachId: coachId, coachName: coachNama, waLink: waLink };
  } catch (error) {
    if (error && error.code) throw error;   // Fase AF: batas paket membawa code sendiri
    throw new Error('Gagal menyimpan klien: ' + error.message);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Fungsi mengedit (update) profil klien secara penuh dari panel admin.
 * Update ini murni edit profil (bukan transaksi), jadi hanya menulis ke MemberData,
 * TIDAK menambah log transaksi baru di Members.
 */
function updateMemberProfile(token, memberData) {
  requireAdmin_(token);
  return _locked_(function() { return _bumpAfter_((memberData || {}).id, _updateMemberProfile_(memberData || {})); });
}

function _updateMemberProfile_(memberData) {
  const email = typeof memberData.email === 'undefined' ? undefined : _emailClean_(memberData.email);
  if (email === null) throw new Error('Email tidak valid.');
  const sheet = _getMemberDataSheet_();
  const data = sheet.getDataRange().getValues();
  const targetId = String(memberData.id).trim();

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim() === targetId) {
      sheet.getRange(i + 1, 2).setValue(memberData.name);
      sheet.getRange(i + 1, 3).setValue(_phoneStore_(memberData.phone));
      sheet.getRange(i + 1, 4).setValue(memberData.goal);
      sheet.getRange(i + 1, 9).setValue(memberData.totalSessions);
      sheet.getRange(i + 1, 10).setValue(memberData.usedSessions);
      if (typeof email !== 'undefined') _memberEmailWrite_(sheet, i + 1, email);   // Fase AM: email opsional

      if (memberData.packageId) {
        const allPackages = getPriceList();
        const selectedPkg = allPackages.find(function(p) { return String(p.id) === String(memberData.packageId); });
        if (selectedPkg && selectedPkg.jenis && String(data[i][6] || '').trim() !== String(selectedPkg.id)) throw new Error(selectedPkg.jenis === 'gizi' ? 'Ini paket gizi. Tambahkan lewat bagian Paket gizi.' : 'Paket ini berisi gizi. Pakai Perpanjang paket, supaya dietisien dan tagihannya ikut tercatat.');
        sheet.getRange(i + 1, 7).setValue(memberData.packageId);
        sheet.getRange(i + 1, 8).setValue(selectedPkg ? selectedPkg.namaPaket : '');
      }

      if (typeof memberData.coachId !== 'undefined') {
        if (memberData.coachId) {
          const allCoaches = _coachesAll_();
          const selectedCoach = allCoaches.find(function(c) { return String(c.id) === String(memberData.coachId); });
          sheet.getRange(i + 1, 11).setValue(memberData.coachId);
          sheet.getRange(i + 1, 12).setValue(selectedCoach ? selectedCoach.name : '');
        } else {
          // Admin memilih "Belum Ditentukan" -> kosongkan coach favorit klien
          sheet.getRange(i + 1, 11).setValue('');
          sheet.getRange(i + 1, 12).setValue('');
        }
      }

      try {
        kirimNotifTelegram_("✏️ <b>PROFIL KLIEN DIUBAH</b>\n\n" +
          "👤 <b>Nama:</b> " + escapeHtmlTelegram(memberData.name) + "\n" +
          "🎯 <b>Tujuan:</b> " + escapeHtmlTelegram(memberData.goal) + "\n" +
          "📦 <b>Sesi:</b> " + memberData.usedSessions + "/" + memberData.totalSessions);
      } catch(e) { Logger.log("Notif Telegram gagal: " + e); }

      return { status: 'success' };
    }
  }
  throw new Error('Klien tidak ditemukan');
}

// Format "Rp 1.500.000" tanpa bergantung pada dukungan locale Intl di server.
function _formatRupiah_(n) {
  return _money_(n, 'Rp ' + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
}

/**
 * Pendaftaran mandiri klien dari halaman publik (Landing & katalog portal klien).
 * - Jumlah sesi & harga SELALU diambil dari PriceList di server berdasarkan
 *   packageId; nilai sesi/harga dari browser diabaikan.
 * - No WA baru: klien langsung aktif (seperti sebelumnya) dan langsung masuk portal.
 * - No WA yang sudah terdaftar: data & kuota klien itu TIDAK diubah. PT dikabari
 *   lewat Telegram/email untuk memproses perpanjangan setelah pembayaran diterima.
 * @param {{name:string, phone:string, goal:string, packageId:string}} data
 * @returns {{status:'success', id:string, token:string, member:Object} | {status:'exists'}}
 */
function registerNewClient(data) {
  data = data || {};
  const name = String(data.name || '').trim().slice(0, 100);
  const phone = _normalizePhone_(data.phone);
  const goal = String(data.goal || '').trim().slice(0, 200);
  if (!name) throw new Error('Nama wajib diisi.');
  if (!_phoneOk_(data.phone)) throw new Error('Nomor WhatsApp tidak valid.');

  // data.gizi = {packageId, dietitianId}: paket gizi, sendiri atau bersama paket latihan. Baru aktif setelah pemilik menyetujui pembayarannya.
  const pair = _pkzPair_(data.packageId, data.gizi), pick = pair.pick, pid = pair.pid;
  const pkg = pid || !pick ? getPriceList().find(function(p) { return String(p.id) === pid && p.jenis !== 'gizi'; }) : null;
  if (!pkg && (pid || !pick)) throw new Error('Paket tidak ditemukan. Muat ulang halaman lalu pilih paket lagi.');
  const pickedCoachId = pkg ? _requireClientCoach_(data.coachId) : '';   // dua coach aktif atau lebih: wajib pilih coach
  const sessions = pkg ? parseInt(pkg.jumlahSesi, 10) || 1 : 0;
  const priceStr = _formatRupiah_((pkg ? pkg.harga : 0) + (pick ? pick.harga : 0));
  const names = [pkg ? pkg.namaPaket : '', pick ? pick.nama : ''].filter(String).join(' + ');
  const what = [pkg ? pkg.namaPaket + ' (' + sessions + ' Sesi)' : '', pick ? (pick.nama ? pick.nama + ' ' : '') + '(dietisien ' + pick.g.name + ')' : ''].filter(String).join(' + ');

  // Anti-spam: satu nomor sekali per menit, dan maksimal REGISTER_MAX_PER_10MIN pendaftaran per 10 menit.
  if (!_throttle_('reg_' + phone, 60)) throw new Error('Pendaftaran baru saja dikirim. Tunggu sebentar.');
  const regCache = CacheService.getScriptCache();
  const regCount = parseInt(regCache.get('register_count') || '0', 10);
  if (regCount >= _numProp_('REGISTER_MAX_PER_10MIN', REGISTER_MAX_PER_10MIN)) {
    throw new Error('Sedang banyak pendaftaran. Coba lagi dalam 10 menit, atau hubungi Coach lewat WhatsApp.');
  }
  regCache.put('register_count', String(regCount + 1), 600);

  let result;
  try {
  result = _addMemberInternal_({
    name: name,
    phone: _phoneStore_(data.phone),
    goal: goal + ' | [' + (pkg ? pkg.namaPaket + ' - ' + sessions + ' Sesi' : '') + (pkg && pick && pick.nama ? ' + ' : '') + (pick ? pick.nama : '') + ']',
    packageId: pkg ? pkg.id : '',
    totalSessions: sessions,
    usedSessions: 0,
    coachId: pickedCoachId
  }, { newOnly: true, silent: true, giziOnly: !pkg });
  } catch (err) {
    // Fase AF: coach penuh menurut paketnya. Tanpa akun; coach diberi tahu.
    if (err && err.code === 'plan_clients') {
      kirimNotifTelegram_('Calon klien ' + _escHtml_(name.split(' ')[0]) + ' mencoba daftar, tetapi batas klien paket sudah penuh.', { type: 'klien-baru',
        push: { title: 'Batas klien penuh', body: _notifFirst_(name) + ' mencoba daftar. Naikkan paket untuk menambah klien.' } });
      throw new Error('Coach sedang penuh. Hubungi coach lewat WhatsApp, ya.');
    }
    throw err;
  }

  const isExisting = result.status === 'exists';
  const waLink = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(
    'Halo ' + name + ', terima kasih sudah mendaftar di XNK untuk paket ' + names +
    '. Silakan kirim bukti transfer ke sini ya.');
  const title = isExisting ? 'Klien Lama Minta Perpanjang 🔁' : 'Klien Baru Mendaftar! 💸';
  const waits = pick ? ' Paket gizi menunggu persetujuanmu di Dashboard.' : '';
  const note = isExisting
    ? 'Nomor ini sudah terdaftar. Kuota klien BELUM diubah. Setelah pembayaran diterima, perpanjang lewat form Tambah Klien di panel PT.'
    : pkg ? 'Klien sudah aktif dengan kuota paket ini. Konfirmasi pembayaran via WA.' + waits : 'Akun klien sudah dibuat.' + waits;

  const body = `
    <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #f9fafb; color: #111827;">
      <div style="background-color: white; padding: 30px; border-radius: 12px; max-width: 500px; margin: 0 auto; border: 1px solid #e5e7eb; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
        <h2 style="margin-top:0; color: #000000;">${title}</h2>
        <p>${note}</p>
        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #000000;">
          <p style="margin:0 0 8px 0;"><b>Nama:</b> ${_escHtml_(name)}</p>
          <p style="margin:0 0 8px 0;"><b>No WA:</b> +${phone}</p>
          <p style="margin:0 0 8px 0;"><b>Goal:</b> ${_escHtml_(goal || '-')}</p>
          <p style="margin:0 0 8px 0;"><b>Paket Dipilih:</b> ${_escHtml_(what)}</p>
          <p style="margin:0; color: #16a34a; font-weight:bold; font-size:18px;">Total Tagihan: ${priceStr}</p>
        </div>
        <a href="${_escHtml_(waLink)}" style="display: block; width: 100%; text-align: center; background-color: #000000; color: white; padding: 12px 0; text-decoration: none; border-radius: 8px; font-weight: bold; margin-top: 20px;">Tanya Bukti Transfer via WA</a>
      </div>
    </div>
  `;

  try {
    _mailSend_({ to: _notifEmailRecipient_(), subject: (isExisting ? '🔁 Permintaan Perpanjang: ' : '💰 Pendaftaran PT Baru: ') + name, htmlBody: body });
  } catch (e) { Logger.log('Email pendaftaran gagal: ' + e); }

  try {
    kirimNotifTelegram_((isExisting ? '🔁 <b>KLIEN LAMA MINTA PERPANJANG</b> 🔁\n\n' : '🚨 <b>MEMBER BARU MENDAFTAR!</b> 🚨\n\n') +
      '👤 <b>Nama:</b> ' + _escHtml_(name) + '\n' +
      '📞 <b>No WA:</b> +' + phone + '\n' +
      '📦 <b>Paket:</b> ' + _escHtml_(what) + '\n' +
      '💰 <b>Tagihan:</b> ' + priceStr + '\n\n' +
      (!isExisting && waits ? '⚠️' + waits + '\n' : '') + (isExisting ? '⚠️ Kuota belum diubah — proses perpanjangan manual setelah bayar.\n' : '') +
      "👉 <a href='" + _escHtml_(waLink) + "'>Chat Klien Sekarang</a>", { email: false, memberId: result.id, type: isExisting ? 'daftar-lagi' : 'klien-baru',
      url: _notifUrl_('klien', result.id), push: { title: isExisting ? _notifFirst_(name) + ' minta perpanjang' : _notifFirst_(name) + ' daftar jadi klien',
        body: names } });
  } catch (e) { Logger.log('Notif Telegram gagal: ' + e); }

  if (isExisting) return { status: 'exists' };
  const found = _findMemberRow_(function(row) { return String(row[0]).trim() === String(result.id); });
  if (!found) return { status: 'success', id: result.id };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    _ensureGuideColumn_(found.sheet);
    found.sheet.getRange(found.rowNum, MEMBER_GUIDE_COL).setValue('baru');
    found.row[MEMBER_GUIDE_COL - 1] = 'baru';
    // Fase U: pengalaman latihan dari form daftar menjadi level awal program otomatis (dibulatkan ke bawah).
    const lvl = _pgLevelFromExperience_(data.experience);
    if (lvl) _pgWrite_(found, { level: lvl });
    if (pick) _appendRow_(_renewalSheet_(), ['REN-' + Date.now() + '-' + Math.floor(Math.random() * 1000), result.id, '', 'menunggu', new Date().toISOString(), '', 0, '', pick.pkg.id, pick.g.id, pick.harga]);
  } finally {
    lock.releaseLock();
  }
  const session = _issueMemberSession_(found);
  return { status: 'success', id: result.id, token: session.token, member: session.member };
}

/**
 * Menghapus data klien (member) secara permanen dari MemberData.
 * Riwayat transaksinya di sheet Members (log "Baru"/"Perpanjang") SENGAJA DIBIARKAN
 * sebagai arsip — tidak ikut dihapus, sesuai keputusan yang sudah dikonfirmasi.
 */
function deleteMember(token, memberId) {
  requireAdmin_(token);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const memSheet = _getMemberDataSheet_();

    const memData = memSheet.getDataRange().getValues();
    const targetId = String(memberId).trim();
    let rowToDelete = -1;
    let deletedName = '';

    for (let i = 1; i < memData.length; i++) {
      if (String(memData[i][0]).trim() === targetId) {
        rowToDelete = i + 1;
        deletedName = memData[i][1];
        break;
      }
    }
    if (rowToDelete === -1) throw new Error('Klien tidak ditemukan');
    memSheet.deleteRow(rowToDelete);

    const schSheet = ss.getSheetByName('Schedules');
    if (schSheet) {
      const schData = schSheet.getDataRange().getValues();
      for (let i = schData.length - 1; i >= 1; i--) {
        if (String(schData[i][1]).trim() === targetId) {
          schSheet.deleteRow(i + 1);
        }
      }
    }
    _bustSlots_();   // sesudah menulis: jadwal klien ini ikut terhapus

    try {
      kirimNotifTelegram_("🗑️ <b>KLIEN DIHAPUS</b>\n\n👤 <b>Nama:</b> " + escapeHtmlTelegram(deletedName) + "\n\nSemua jadwal terkait juga sudah dihapus. Riwayat transaksi tetap tersimpan sebagai arsip.");
    } catch(e) { Logger.log("Notif Telegram gagal: " + e); }

    return { status: 'success' };
  } catch (err) {
    throw new Error('Gagal menghapus klien: ' + err.message);
  }
}

// ── 📂 PHOTO_UPLOAD ──────────────────────────────────────────────────────────
// Catatan: migrateMembersAddPhotoColumn(), migrateMembersAddPaketColumns(), dan
// migrateMembersAddCoachColumns() sudah TIDAK DIPAKAI LAGI sejak split ke MemberData,
// karena sheet MemberData dibuat langsung dengan header lengkap (getOrCreateSheet_).
// Fungsi-fungsi itu dihapus supaya tidak ada yang salah pakai ke sheet Members (log transaksi).

function _getMemberPhotoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('MEMBER_PHOTO_FOLDER_ID');
  if (savedId) {
    try { return DriveApp.getFolderById(savedId); } catch (e) {}
  }
  const folder = DriveApp.createFolder('XNK_MemberPhotos');
  props.setProperty('MEMBER_PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

/**
 * Portal klien: upload foto profil klien yang sedang login, langsung disimpan
 * ke profilnya (kolom F). Klien hanya bisa mengubah fotonya sendiri.
 */
function uploadMemberPhoto(memberToken, base64Data, fileName, mimeType) {
  const member = requireMember_(memberToken);
  try {
    _checkImageUpload_(base64Data, mimeType);
    const folder = _getMemberPhotoFolder_();
    const decodedBytes = Utilities.base64Decode(base64Data);
    const blob = Utilities.newBlob(decodedBytes, mimeType, fileName);
    const file = folder.createFile(blob);
    
    // Set akses publik agar dapat dirender oleh tag <img>
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const fileId = file.getId();
    
    // Menggunakan Direct CDN URL Drive yang paling stabil
    const photoUrl = _publicFileUrl_(file, 'https://lh3.googleusercontent.com/d/' + fileId);
    _saveMemberPhoto_(member, photoUrl);

    return { status: 'success', url: photoUrl, fileId: fileId };
  } catch (err) {
    throw new Error('Gagal upload foto: ' + err.message);
  }
}

function _saveMemberPhoto_(member, photoUrl) {
  member.sheet.getRange(member.rowNum, 6).setValue(photoUrl);
  try {
    kirimNotifTelegram_("🖼️ <b>FOTO KLIEN DIPERBARUI</b>\n\n👤 <b>Nama:</b> " + escapeHtmlTelegram(member.row[1]), { memberId: member.row[0] });
  } catch(e) { Logger.log("Notif Telegram gagal: " + e); }
}

// Mesin baru (Fase V, Supabase) menyimpan berkas di Supabase Storage: berkas dan DriveApp-nya punya getPublicUrl /
// getPublicBase. Apps Script tidak punya keduanya, jadi di produksi hasilnya tetap alamat Drive yang lama.
function _publicFileUrl_(file, driveUrl) {
  return typeof file.getPublicUrl === 'function' ? (file.getPublicUrl() || driveUrl) : driveUrl;
}
function _ownPhotoUrl_(url) {
  const s = String(url);
  if (/^https:\/\/lh3\.googleusercontent\.com\/d\/[A-Za-z0-9_-]+$/.test(s)) return true;
  const base = typeof DriveApp.getPublicBase === 'function' ? String(DriveApp.getPublicBase() || '') : '';
  return !!base && s.indexOf(base) === 0 && /^[A-Za-z0-9_-]+$/.test(s.slice(base.length));
}

// Portal klien: simpan URL foto (hasil uploadMemberPhoto) ke profil klien yang login.
// Hanya menerima URL foto Drive milik sistem ini, bukan URL sembarang.
function updateMemberPhoto(memberToken, photoUrl) {
  const member = requireMember_(memberToken);
  if (!_ownPhotoUrl_(photoUrl)) {
    throw new Error('URL foto tidak valid.');
  }
  _saveMemberPhoto_(member, photoUrl);
  return { status: 'success' };
}

/**
 * UTILITY LAMA — sudah tidak relevan untuk struktur baru.
 * MemberData sudah 1 baris/klien by design (dijaga lewat deteksi No WA di addMember),
 * jadi tidak akan ada No WA duplikat yang perlu "dibersihkan" lagi.
 * Fungsi ini DIBIARKAN (tidak dihapus) hanya untuk jaga-jaga bersihkan sisa data lama
 * kalau suatu saat masih ada duplikat manual di MemberData — TIDAK dipanggil otomatis
 * di mana pun, dan TIDAK boleh dijalankan ke sheet Members (karena Members sekarang
 * log transaksi yang MEMANG sengaja punya banyak baris per klien).
 */
function pertahankanWABaruMemberData() {
  requireOwner_();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("MemberData");
  if (!sheet) return;
  var range = sheet.getDataRange();
  var values = range.getValues();

  var waColumnIndex = 2; // Kolom C (No WA) di MemberData
  var seenWA = {};

  for (var i = values.length - 1; i >= 1; i--) {
    var waNumber = values[i][waColumnIndex].toString().trim();

    if (waNumber && waNumber !== "-") {
      if (seenWA[waNumber]) {
        sheet.getRange(i + 1, waColumnIndex + 1).setValue("-");
      } else {
        seenWA[waNumber] = true;
      }
    }
  }
}

// #############################################################################
// 📁 05_SCHEDULES — Manajemen Jadwal & Transaksi Sesi Latihan
// #############################################################################

// ── 📂 CRUD ──────────────────────────────────────────────────────────────────

/** Admin: semua jadwal lengkap (nama & No WA klien, catatan). */
function getSchedules(token) {
  requireAdmin_(token);
  return _getSchedulesAll_();
}

/**
 * Publik (portal klien & kalender): jadwal TANPA nama, No WA, atau catatan klien lain.
 * Kalau memberToken sah, jadwal milik klien itu sendiri ikut dikirim lengkap
 * (untuk riwayat & reschedule di "Dashboardku").
 */
function getPublicSchedules(memberToken) {
  let memberId = null;
  if (memberToken) {
    try { memberId = String(requireMember_(memberToken).row[0]).trim(); } catch (e) { memberId = null; }
  }
  return _getSchedulesAll_().map(function(s) {
    if (memberId && String(s.memberId) === memberId) {
      const own = Object.assign({}, s);
      delete own.phone;
      return own;
    }
    return { start: s.start, end: s.end, status: s.status, coachId: s.coachId, coachName: s.coachName };
  });
}

/**
 * Portal klien: SATU panggilan saat portal dibuka (backend-first, supaya cepat).
 * Token boleh kosong (layar masuk). Hanya jadwal milik klien itu sendiri yang dikirim;
 * jam penuh/kosong datang dari mesin slot server (openSlots), bukan dari booking klien lain.
 * Token yang tidak sah tidak melempar error: authLost berisi pesannya, supaya browser logout.
 * openSlots datang dari cache server bersama (versi dibaca SEBELUM Schedules dibaca).
 */
function getPortalBootstrap(memberToken) {
  return _withMemberMemo_(function() { return getPortalBootstrapImpl_(memberToken); });
}
function getPortalBootstrapImpl_(memberToken) {
  const tr = _traceStart_();
  let found = null, authLost = '';
  if (memberToken) {
    try { found = _tp_(tr, 'auth', function() { return requireMember_(memberToken); }); } catch (e) { authLost = String(e.message || e); }
  }
  const memberId = found ? String(found.row[0]).trim() : null;
  // Versi data klien (dibaca sebelum sheet lain): sama dengan salinan di perangkat = getPortalMore tidak perlu dipanggil.
  const moreVer = memberId ? _tp_(tr, 'ver', function() { return _memberVer_(memberId); }) : '';
  const ver = _slotsVersion_();
  // Tanpa klien yang masuk, sheet Schedules hanya dibaca kalau cache jam kosong kosong (hemat kuota).
  const all = memberId ? _tp_(tr, 'schedules', _getSchedulesAll_) : undefined;
  const shared = memberId ? _tp_(tr, 'notes', function() { return _sharedNotesFor_(memberId); }) : {};
  const mine = memberId ? all.filter(function(x) { return String(x.memberId).trim() === memberId; }).map(function(x) {
    const o = _ownScheduleOut_(x);
    if (shared[String(x.id)]) { o.dilatih = shared[String(x.id)].dilatih; o.fokus = shared[String(x.id)].fokus; }
    return o;
  }) : [];
  const now = new Date();
  const horizon = _portalHorizonDays_();
  const feedbackOn = _feedbackEnabled_();
  // Fase AH: kunci yang berlaku (null = saklar mati / belum masuk). Bagian yang terkunci tidak dikirim.
  const lockOn = _lockEnabled_();
  const lk = found && lockOn ? _lockState_(found.row, all) : null;
  const lkOff = function(k) { return !!lk && lk.keys.indexOf(k) !== -1; };
  return {
    profile: found ? _giziProfile_(_memberPublicProfile_(found.row, lockOn)) : null,
    dietitians: _giziOn_() ? _giziPublic_() : undefined,   // Fase AT: pilihan dietisien saat membeli paket gizi
    authLost: authLost.indexOf(AUTH_ERROR_PREFIX) !== -1 ? authLost : '',
    renew: found ? _renewToken_(memberToken) : '',   // login diperpanjang tiap kunjungan ('' = belum perlu)
    schedules: mine,
    feedbackEnabled: feedbackOn && !_planPartOff_('care') && !lkOff('info'),   // Fase AF: fitur di luar paket coach
    shareEnabled: _shareEnabled_() && !_planPartOff_('share') && !lkOff('progres'),
    pushKey: _pushPublicKey_(),   // Fase X: kosong = notifikasi mati (kartu tersembunyi)
    kabar: _kabarOn_(),           // Fase AS: pesan dari coach menyala = portal boleh menawarkan pengingat
    pendingRating: found && feedbackOn ? _tp_(tr, 'pendingRating', function() { return _pendingRating_(memberId, all); }) : null,
    packageEval: { eligible: !!(found && feedbackOn && _tp_(tr, 'packageEval', function() { return _packageEvalEligible_(found.row, all); })) },
    info: { latestAt: found && !lkOff('info') ? _tp_(tr, 'content', _contentLatestAt_) : '' },
    openSlots: lkOff('booking') ? [] : _tp_(tr, 'openSlots', function() { return _openSlotsCached_({ days: horizon }, now, all, false, ver); }),
    openSlotsByCoach: lkOff('booking') ? {} : _tp_(tr, 'slotsByCoach', function() { return _openSlotsByCoach_(all, ver, horizon, now, false); }),
    horizonDays: horizon,
    rescheduleCutoffHours: _rescheduleCutoff_(),
    coaches: _tp_(tr, 'coaches', getCoaches),
    priceList: _tp_(tr, 'priceList', getPriceList),
    businessHours: _businessHours_(),
    moreVer: moreVer,
    // Status coach bergantung jam, jadi selalu segar di sini (getPortalMore bisa dilewati dan tidak membawanya lagi saat cache kena).
    hold: found ? _tp_(tr, 'hold', function() { return _holdForMember_(memberId); }) : null,   // Fase AD1
    coachReq: found ? _tp_(tr, 'coachReq', function() { return _coachReqForMember_(found.row); }) : null,   // GantiCoach.gs
    dataReq: found ? _tp_(tr, 'dataReq', function() { try { return _dataReqForMember_(memberId); } catch (e) { return null; } }) : null,   // T-3187
    plan: (function() { var i = _planInfo_(false); return i ? { tier: i.tier, on: i.on } : null; })(),   // Fase AF: fitur yang menyala
    lockOn: lockOn,   // Fase AH
    locks: lk ? { keys: lk.keys, expired: lk.expired } : null,
    loc: _locInfo_(),   // Fase AM: mata uang akun (null = IDR)
    pause: _movePauseInfo_(),   // T-3133: pemberitahuan malam pindah
    readonly: _readonlyClients_(),   // T-2251: pita "hanya bisa dilihat" (tanpa catatan pemilik untuk klien); nonaktif HQ = klien tetap jalan
    coachStatus: found ? _tp_(tr, 'coachStatus', function() { try { const c = String(found.row[10] || '').trim(); return { coachId: c, status: getCoachStatus(c) }; } catch (e) { return null; } }) : null,
    ms: _traceEnd_(tr, 'getPortalBootstrap')
  };
}

// Fase W0: waktu server per bagian. Hanya angka milidetik (tanpa data klien) di field `ms` balasan + satu baris log.
// SPEED_TRACE=false (Script Property) mematikannya; bawaan nyala karena dipakai untuk mengukur sebelum mengoptimalkan.
function _traceStart_() {
  if (String(PropertiesService.getScriptProperties().getProperty('SPEED_TRACE') || '').trim().toLowerCase() === 'false') return null;
  return { t0: Date.now(), parts: {} };
}
function _tp_(tr, name, fn) {
  if (!tr) return fn();
  const t = Date.now();
  try { return fn(); } finally { tr.parts[name] = Date.now() - t; }
}
function _traceEnd_(tr, label) {
  if (!tr) return undefined;
  const out = { total: Date.now() - tr.t0, parts: tr.parts };
  try { console.log('speed ' + label + ' ' + JSON.stringify(out)); } catch (e) {}
  return out;
}

/**
 * Portal klien (Fase K): SEMUA data sisa untuk Beranda dan tab (progres, PR, form kesehatan, asesmen, perpanjangan, tagihan,
 * grup kelas, makan hari ini, program, konten, status coach) dalam SATU panggilan: satu autentikasi dan Schedules dibaca sekali.
 * Setiap bagian bentuknya sama persis dengan fungsi lamanya (getMyProgress, getMyTasks, …). Bagian yang gagal menjadi
 * { error } dan tidak merusak bagian lain. Hanya data klien itu sendiri.
 */
function getPortalMore(memberToken) {
  const tr = _traceStart_();
  return _withMemberMemo_(function() {
    const row = _tp_(tr, 'auth', function() { return requireMember_(memberToken).row; });
    return getPortalMoreImpl_(row, tr);
  });
}
function getPortalMoreImpl_(row, tr) {
  const id = String(row[0]).trim();
  const ver = _memberVer_(id);   // sebelum sheet data dibaca
  const day0 = _todayWib_();
  // Fase AH (T-2808): kunci yang berlaku ikut kunci cache. "Paket habis" berubah karena waktu (booking lewat tanpa ditandai selesai)
  // tanpa penulisan apa pun, jadi versi data saja tidak cukup. Biaya nol bagi klien tanpa penanda k1 (_lockMaybeExpired_ menolak
  // sebelum membaca jadwal); selebihnya Schedules dibaca lewat memo yang sama dengan _withSchedulesMemo_ di bawah.
  const lkSt = _lockState_(row), lkKeys = lkSt.keys;
  const lkSig = lkKeys.length || lkSt.expired ? ':' + lkKeys.join(',') + (lkSt.expired ? '!' : '') : '';
  const ckey = ver && _payloadCacheOn_() ? 'pm:' + id + ':' + day0 + ':' + ver + lkSig : '';
  if (ckey) {
    const hit = _payloadGet_(ckey);
    if (hit) {
      // Status coach bergantung pada jam dan jadwal klien lain: tidak ikut cache dan tidak dihitung ulang di sini (1,4–2 dtk);
      // getPortalBootstrap selalu membawanya segar dan klien hanya memakai coachStatus dari More bila ada.
      delete hit.coachStatus;
      if (hit.ms) delete hit.ms;
      const ms = _traceEnd_(tr, 'getPortalMore:hit');
      if (ms) { ms.hit = true; ms.ver = ver; hit.ms = ms; }
      return hit;
    }
  }
  const part = function(name, fn) { if ((_planPartOff_(name) && !(name === 'content' && _xl_())) || (!LOCK_PARTS_HIDE[name] && _lockPartOff_(name, lkKeys))) return name === 'nutrition' ? { enabled: false } : null; try { return _tp_(tr, name, fn); } catch (e) { return { error: String((e && e.message) || e) }; } };
  const result = _plainJson_(_withSchedulesMemo_(function() {
    const coachId = String(row[10] || '').trim();
    const spy = {};
    const progress = part('progress', function() { return _myPayload_(row); });
    const assessment = part('assessment', function() { return _assessmentFor_(row, spy); });
    const program = part('program', function() { return _programFor_(row); });
    const workout = part('workout', function() { return _workoutFor_(row); });
    const nutrition = part('nutrition', function() { return _nutritionFor_(row); });
    const ins = part('insight', function() { return _insightFor_(row, 'client', { progress: progress, assessment: assessment, program: program, workout: workout, nutrition: nutrition, bodyFat: spy.bodyFat }); });
    const tasks = part('tasks', function() { return _myTasksFor_(row); });
    const healthForm = part('healthForm', function() { return _healthFormFor_(row); });
    const renewal = part('renewal', function() { return _renewalFor_(row); });
    const bills = part('bills', function() { return _billsFor_(row); });
    const content = part('content', function() { return _contentForClient_(); });
    const asesmen = part('asesmen', function() { return _agForClient_(row); });   // Fase AT: hanya saat diminta mengisi
    const pantau = part('pantau', function() { return _ptgForClient_(row); });   // Fase AT: tujuan harian dan cek rutin
    // Fase X: kartu atlet, level, momen, cerita, lonceng, tugas hari ini — dari part di atas (satu galat = keenamnya {error}).
    const px = part('portalX', function() { return _portalXFor_(row, { progress: progress, workout: workout, nutrition: nutrition, tasks: tasks, healthForm: healthForm, renewal: renewal, bills: bills, content: content, asesmen: asesmen, pantau: pantau }); });
    const pxp = function(k) { return px.error ? px : px[k]; };
    return {
      at: new Date().toISOString(),
      ver: ver,
      day: _todayWib_(),
      week: ins.error ? ins : ins.week,
      insight: ins.error ? ins : { body: ins.body, fitness: ins.fitness, links: ins.links, training: ins.training, activity: ins.activity },
      progress: progress,
      tasks: tasks,
      healthForm: healthForm,
      asesmen: asesmen,
      pantau: pantau,
      konsul: part('konsul', function() { return _kgForClient_(row); }),   // Fase AT: konsultasi dengan dietisien
      baseline: part('baseline', function() { return _laForClient_(row); }),   // Fase AU: laporan awal yang sudah dibagikan coach
      paparan: part('paparan', function() { return _rgForClient_(row); }),   // Fase AT: slide yang dibagikan dietisien
      assessment: assessment,
      renewal: renewal,
      bills: bills,
      classGroup: part('classGroup', function() { return _classGroupFor_(row); }),
      meal: part('meal', function() { return _mealForMember_(row); }),
      program: _lockPartOff_('program', lkKeys) ? null : program,   // Fase AH: dihitung untuk bagian lain, jawabannya dikosongkan
      workout: _lockPartOff_('workout', lkKeys) ? null : workout,
      nutrition: nutrition,
      programGen: part('programGen', function() { return _programGenFor_(row, false); }),
      content: content,
      lapis: part('lapis', _xlForApp_),   // T-3554: perbaikan gerakan dari Content Manager
      profile: pxp('profile'), level: pxp('level'), moments: pxp('moments'), journey: pxp('journey'), notif: pxp('notif'), todo: pxp('todo'),
      coachStatus: part('coachStatus', function() { return { coachId: coachId, status: getCoachStatus(coachId) }; }),
      share: part('share', function() { return _shareFor_(row, workout, progress); }),
      lock: lkKeys && lkKeys.length ? { keys: lkKeys, expired: lkSt.expired } : undefined,   // Fase AH: hanya bila ada kunci (app mandiri)
      ms: _traceEnd_(tr, 'getPortalMore')
    };
  }));
  if (result.ms) result.ms.ver = ver;   // versi data yang dipakai kunci cache: membantu menelusuri miss tak terduga
  if (ckey && !_anyPartFailed_(result)) {
    const copy = Object.assign({}, result);
    delete copy.ms;
    _payloadPut_(ckey, copy, Math.max(30, Math.min(1800, Math.floor(_numProp_('PAYLOAD_CACHE_SECONDS', 1800)))));
  }
  return result;
}

/** Bagian bundle yang gagal ({error}) tidak disimpan di cache supaya galat sementara tidak menempel. */
function _anyPartFailed_(bundle) {
  return Object.keys(bundle).some(function(k) { const v = bundle[k]; return v && typeof v === 'object' && !Array.isArray(v) && typeof v.error === 'string'; });
}

/**
 * Dua coach aktif atau lebih: jam kosong per coach (klien memilih coach lebih dulu), lewat cache yang sama.
 * Solo: {} (tidak dipakai). refresh = hitung ulang & simpan (write-through sesudah booking).
 */
function _openSlotsByCoach_(all, ver, horizon, now, refresh) {
  const coaches = _activeCoaches_();
  const out = {};
  if (coaches.length < 2) return out;
  coaches.forEach(function(c) { out[c.id] = _openSlotsCached_({ days: horizon, coachId: c.id }, now, all, refresh, ver); });
  return out;
}

/** Jam kosong untuk jawaban booking klien: semua coach + per coach (kalau 2 coach atau lebih). */
function _slotsPayload_(all, ver, refresh) {
  const now = new Date(), horizon = _portalHorizonDays_();
  const out = { openSlots: _openSlotsCached_({ days: horizon }, now, all, refresh, ver) };
  const by = _openSlotsByCoach_(all, ver, horizon, now, refresh);
  if (Object.keys(by).length) out.openSlotsByCoach = by;
  return out;
}

/** Klien wajib memilih coach kalau ada dua coach aktif atau lebih. Mengembalikan coachId valid ('' di mode solo). */
function _requireClientCoach_(coachId) {
  const active = _activeCoaches_();
  if (active.length < 2) return '';
  const id = String(coachId == null ? '' : coachId).trim();
  if (!id) throw new Error('Pilih coach dulu.');
  if (!active.some(function(c) { return c.id === id; })) throw new Error('Coach tidak ditemukan atau sedang tidak aktif. Pilih coach lain.');
  return id;
}

/** Berapa hari jam kosong yang dikirim ke portal: sama dengan batas booking (maks 62). */
function _portalHorizonDays_() {
  return Math.max(1, Math.min(62, Math.floor(_numProp_('BOOKING_MAX_DAYS_AHEAD', BOOKING_MAX_DAYS_AHEAD))));
}

/** Panel admin: data utama dalam SATU panggilan (klien, jadwal, coach, paket, jam operasional). */
function getAdminBootstrap(token) {
  requireAdmin_(token);
  return {
    members: _scopeMembers_(getMembers(token)),   // Fase AE: coach hanya kliennya sendiri
    schedules: _scopeSchedules_(_getSchedulesAll_()),
    coaches: getCoachesAdmin(token),
    me: _adminMe_(),
    dietitians: _giziForAdmin_(), // Fase AT: null = fitur mati
    passkey: _passkeyInfo_(),     // T-3700: null = mati; {hosts, n}
    gcal: _kalInfo_(),            // Fase AY: null = mati; {coachId} = kartu Google Calendar di Jam kerja & cuti
    renew: _renewToken_(token),   // login diperpanjang tiap kunjungan ('' = belum perlu)
    priceList: getPriceList(),
    businessHours: _businessHours_(),
    pause: _movePauseInfo_(),     // T-3133: pemberitahuan malam pindah
    readonly: _readonlyInfo_(),   // T-2251: null = biasa; {on, note} = mode baca saja
    plan: (function() { const p = _planInfo_(true), k = p ? _pickInfo_() : null; if (k) p.pick = k; return p; })(),   // Fase AF: null = tanpa batas; {tier, on, clients, coaches, …}; pick = coach harus memilih (PilihKlien.gs)
    lockOn: _lockEnabled_(),      // Fase AH: saklar utama "Kunci fitur klien"
    kabar: _kabarOn_(),           // Fase AS: isian "Pesan untuk klien"
    loc: _locInfo_(),             // Fase AM: mata uang akun (null = IDR)
    holds: _holdsForAdmin_(),     // Fase AD1: cuti/sakit/nonaktif yang aktif, direncanakan, atau diminta (tanpa catatan)
    coachReqs: _coachReqForAdmin_(_getMembersAll_()),   // permintaan ganti coach (pemilik saja)
    dataRequests: _dataReqForAdmin_(),  // T-3187: hapus akun / perbaikan data yang menunggu (null = fitur mati)
    bell: _notifBellInfo_(),      // Fase AL Wave 3: {unread, todo} untuk lonceng (angka saja)
    dash: _dashInfo_(),           // T-3830: susunan Dashboard login ini (null = bawaan)
    tour: _tourInfo_(),           // T-3181: panduan coach baru (null = akun tanpa panduan)
    pageUrl: _publicPageUrl_(),   // 2026-12-18: halaman publik coach (tombol Bagikan halaman saya)
    clientApp: _clientApp_()      // 2026-12-31: {open, install, text} untuk tombol Kirim aplikasi
  };
}

/** Panel admin: data susulan dalam SATU panggilan (riwayat transaksi, ringkasan PR, perpanjangan). */
function getAdminExtras(token) {
  requireAdmin_(token);
  return {
    transactionLog: getMemberTransactionLog(token),
    taskSummary: getTaskSummary(token),
    renewals: getRenewalRequests(token)
  };
}

/**
 * Panel admin (Fase K2): SEMUA data susulan dalam satu panggilan, menggantikan getAdminExtras + prefetch pengaturan
 * + omzet/keuangan + tren paket + coach hub. Tiap bagian berbentuk sama dengan fungsi lamanya; bagian yang gagal
 * mengembalikan {error}. Detail Pengaturan (status pengingat, paket admin) dimuat saat halamannya dibuka.
 */
// Sel "Tanggal" yang terlanjur diubah Sheets jadi tanggal sungguhan (lihat _appendRow_) dikembalikan jadi teks 'YYYY-MM-DD'.
// Berjalan sendiri dari getAdminMore paling sering 6 jam sekali; pemilik juga bisa menjalankan repairDateCells dari editor.
const DATE_TEXT_SHEETS_ = ['FoodLog', 'WorkoutLog', 'WorkoutSessions', 'Progress', 'ProgressPhotos', 'FitnessTests', 'SessionRatings', 'SessionNotes',
  'NutritionAdvice', 'Assessments', 'HealthScreening', 'ProgramLog', 'Tagihan', 'Pembayaran', 'Pengeluaran', 'PackageEvaluations', 'FoodFeedback', 'AsesmenGizi', 'RencanaGizi', 'KomposisiTubuh', 'LaporanAwal', 'TukarMenu', 'KonsulGizi', 'TujuanHarian', 'CekGizi'];
function _repairDateCells_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let fixed = 0;
  DATE_TEXT_SHEETS_.forEach(function(name) {
    const sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) return;
    sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].forEach(function(h, c) {
      if (String(h).trim() !== 'Tanggal') return;
      sh.getRange(2, c + 1, sh.getLastRow() - 1, 1).getValues().forEach(function(v, i) {
        if (Object.prototype.toString.call(v[0]) !== '[object Date]' || isNaN(v[0].getTime())) return;
        sh.getRange(i + 2, c + 1).setNumberFormat('@').setValue(_isoDateCell_(v[0]));
        fixed++;
      });
    });
  });
  if (fixed) _bumpMember_('*');
  return fixed;
}
function _repairDateCellsSoon_() {
  try {
    const c = CacheService.getScriptCache();
    if (c.get('datefix')) return;
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(3000)) return;
    try { _repairDateCells_(); c.put('datefix', '1', 21600); } finally { lock.releaseLock(); }
  } catch (e) {}
}
// Fase AD (T-2401): pinggul lama di Assessments (kolom M) disalin sekali ke Progres (kolom N) sebagai catatan coach,
// hanya untuk klien + tanggal yang belum punya pinggul di Progres. Idempotent; tanda selesai = Script Property HIP_COPY_V1.
function _hipCopyRun_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const asm = ss.getSheetByName('Assessments');
  if (!asm || asm.getLastRow() < 2) return 0;
  const want = {};
  asm.getDataRange().getValues().slice(1).forEach(function(r) {
    const id = String(r[1] || '').trim(), tgl = _isoDateCell_(r[2]), v = r[12];
    if (!id || !tgl || v === '' || v == null || !isFinite(Number(v)) || Number(v) < 40 || Number(v) > 200) return;
    want[id + '|' + tgl] = Math.round(Number(v) * 10) / 10;   // baris terakhir per hari menang
  });
  const keys = Object.keys(want);
  if (!keys.length) return 0;
  const sheet = _progressSheet_();
  _ensureProgressColumns_(sheet);
  const data = sheet.getDataRange().getValues();
  const at = {};
  for (let i = 1; i < data.length; i++) at[String(data[i][1]).trim() + '|' + _isoDateCell_(data[i][2])] = i;
  const now = new Date().toISOString(), add = [];
  let n = 0;
  keys.forEach(function(k) {
    const i = at[k];
    if (i != null) {
      const cur = data[i][13];
      if (cur !== '' && cur != null) return;
      sheet.getRange(i + 1, 14).setValue(want[k]);
      n++;
      return;
    }
    const p = k.split('|');
    add.push(['PRG-' + new Date().getTime() + '-' + n + '-' + Math.floor(Math.random() * 1000), p[0], p[1], '', '', 'coach', now, '', '', '', '', '', '', want[k]]);
    n++;
  });
  add.forEach(function(row) { _appendRow_(sheet, row); });
  if (n) _bumpMember_('*');
  return n;
}
function _hipCopyOnce_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('HIP_COPY_V1')) return 0;
  const n = _hipCopyRun_();
  props.setProperty('HIP_COPY_V1', String(n));
  return n;
}
function _hipCopySoon_() {
  try {
    if (PropertiesService.getScriptProperties().getProperty('HIP_COPY_V1')) return;
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(3000)) return;
    try { _hipCopyOnce_(); } finally { lock.releaseLock(); }
  } catch (e) { Logger.log('Salin pinggul gagal: ' + e); }
}

/** Editor saja: perbaiki semua sel Tanggal sekarang. Mengembalikan jumlah sel yang diperbaiki. */
function repairDateCells() {
  requireOwner_();
  return _bumpAfter_('*', _locked_(_repairDateCells_));
}

function getAdminMore(token, month, year, fresh) {
  const tr = _traceStart_();
  _tp_(tr, 'auth', function() { requireAdmin_(token); });
  if (_scopeGizi_()) return _adminMoreForGizi_();   // Fase AT
  if (_scopeCoach_()) return _adminMoreForCoach_(token);   // Fase AE
  _tp_(tr, 'repairDates', _repairDateCellsSoon_);
  _tp_(tr, 'hipCopy', _hipCopySoon_);
  const ymd = _wibParts_(new Date()).date.split('-').map(Number);
  const m = Number(month) >= 1 && Number(month) <= 12 ? Number(month) : ymd[1];
  const y = Number(year) >= 2000 && Number(year) <= 2100 ? Number(year) : ymd[0];
  const part = function (name, fn) { if (_planPartOff_(name)) return name === 'nutrition' ? { enabled: false } : null; try { return _tp_(tr, name, fn); } catch (err) { return { error: String(err && err.message || err) }; } };
  // Fase W: hasil jadi disimpan sebentar (TTL ADMIN_MORE_CACHE_SECONDS, bawaan 90, 15–600). Kunci memuat hari WIB, bulan, tahun,
  // versi admin (naik di setiap _bumpMember_ / _bustSlots_ / _bustShared_) dan versi bersama. fresh=true (tarik-untuk-segarkan) melewati
  // pembacaan cache tetapi tetap menyimpan hasil baru. memberVers selalu segar.
  const ckey = _payloadCacheOn_() ? 'am:' + _todayWib_() + ':' + _wibParts_(new Date()).hour + ':' + m + ':' + y + ':' + _admVer_() + ':' + _sharedVersion_() : '';
  return _withMemberMemo_(function () {
    if (ckey && !fresh) {
      const hit = _payloadGet_(ckey);
      if (hit) {
        hit.at = Date.now();
        hit.memberVers = part('memberVers', _memberVersAll_);
        hit.finVer = _finVer_();
        const ms = _traceEnd_(tr, 'getAdminMore:hit');
        if (ms) { ms.hit = true; hit.ms = ms; }
        return hit;
      }
    }
    const result = _withSchedulesMemo_(function() {
    const finance = part('finSettings', _finSettingsRead_);
    const finOn = !!(finance && finance.enabled);
    return {
      at: Date.now(),
      month: m, year: y,
      transactionLog: part('transactionLog', function () { return getMemberTransactionLog(token); }),
      taskSummary: part('taskSummary', function () { return getTaskSummary(token); }),
      renewals: part('renewals', function () { return getRenewalRequests(token); }),
      finance: finance,
      shareEnabled: _shareEnabled_(),
      posterEnabled: _posterEnabled_(),   // Fase AG
      revenue: part('revenue', function () { return finOn ? { fin: true, o: _finBasicSummary_(_financeSummary_(m, y)) } : _revenueSummary_(m, y); }),
      packageTrend: part('packageTrend', function () { return _packageTrendStats_(m, y); }),
      hub: part('hub', function () { return _coachHub_(new Date(), tr); }),
      signals: part('signals', function () { return _clientSignals_(new Date()); }),
      memberVers: part('memberVers', _memberVersAll_),
      finVer: _finVer_(),   // versi data keuangan (salinan xnk_fin_cache di perangkat coach)
      lapis: part('lapis', _xlForPanel_),   // T-3554
      ms: _traceEnd_(tr, 'getAdminMore')
    };
    });
    if (ckey && !_anyPartFailed_(result)) {
      const copy = Object.assign({}, result);
      delete copy.ms;
      _payloadPut_(ckey, copy, Math.max(15, Math.min(1800, Math.floor(_numProp_('ADMIN_MORE_CACHE_SECONDS', 900)))));
    }
    return result;
  });
}

/** T-200: coach kosong = ID kosong + nama kosong. Baris lama yang menyimpan teks placeholder dibaca sebagai kosong. */
function _coachNameOrEmpty_(v) {
  const n = sanitizeValue(v);
  return String(n).trim() === 'Belum Ditugaskan' ? '' : n;
}

/** Sheet Schedules lama belum punya kolom M "Kelas ID": beri header-nya (hanya kalau M1 masih kosong). */
function _ensureScheduleClassHeader_(sheet) {
  const c = sheet.getRange(1, 13);
  if (c.getValue() === '') { c.setValue('Kelas ID'); c.setFontWeight('bold'); }
}

// Memo per eksekusi untuk bundle baca-saja (getPortalMore, dst.): Schedules dibaca sekali. Hanya diisi oleh _withSchedulesMemo_.
let _schedMemo_ = null;
let _readMemo_ = null;
/** Nilai sheet (tanpa header) — sekali per bundle bila di dalam _withSchedulesMemo_, selain itu baca langsung. */
function _sheetRowsMemo_(name) {
  if (_readMemo_ && _readMemo_[name]) return _readMemo_[name];
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  const rows = sh && sh.getLastRow() >= 2 ? sh.getDataRange().getValues().slice(1) : [];
  if (_readMemo_) _readMemo_[name] = rows;
  return rows;
}
/** Seluruh nilai sheet termasuk header (baris 0), sekali per bundle; null bila sheet tidak ada atau kosong. */
function _sheetFullMemo_(name) {
  const k = 'full:' + name;
  if (_readMemo_ && _readMemo_[k] !== undefined) return _readMemo_[k];
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  const data = sh && sh.getLastRow() >= 2 ? sh.getDataRange().getValues() : null;
  if (_readMemo_) _readMemo_[k] = data;
  return data;
}
function _withSchedulesMemo_(fn) {
  const prev = _schedMemo_, prevProg = _progMemo_, prevRead = _readMemo_;
  _schedMemo_ = _getSchedulesAll_();
  _progMemo_ = { rows: null };
  _readMemo_ = {};   // Fase U: WorkoutLog, GymExercises dan HealthScreening dibaca sekali per bundle
  try { return fn(); } finally { _schedMemo_ = prev; _progMemo_ = prevProg; _readMemo_ = prevRead; }
}

function _getSchedulesAll_() {
  if (_schedMemo_) return _schedMemo_;
  if (_readMemo_ && _readMemo_.__sched) return _readMemo_.__sched;
  const list = _readSchedulesAll_();
  if (_readMemo_) _readMemo_.__sched = list;
  return list;
}
function _readSchedulesAll_() {
  const headers = ["ID", "Member ID", "Nama Member", "No WA", "Waktu Mulai", "Waktu Selesai", "Catatan", "Status", "Coach ID", "Nama Coach", "Completed At", "Recurring Group ID", "Kelas ID"];
  const sheet = getOrCreateSheet_('Schedules', headers);
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];
  return data.slice(1).map(function(row) {
    const o = {
      id: sanitizeValue(row[0]),
      memberId: sanitizeValue(row[1]),
      title: sanitizeValue(row[2]),
      phone: sanitizeValue(row[3]),
      start: sanitizeValue(row[4]),
      end: sanitizeValue(row[5]),
      notes: sanitizeValue(row[6]),
      status: sanitizeValue(row[7]) || 'read',
      coachId: sanitizeValue(row[8]),
      coachName: _coachNameOrEmpty_(row[9]),   // T-200: teks lama "Belum Ditugaskan" dibaca sebagai kosong
      completedAt: sanitizeValue(row[10]) || '',
      recurringGroupId: sanitizeValue(row[11]) || '',
      classId: sanitizeValue(row[12]) || ''
    };
    const hadir = row[HADIR_COL - 1] ? _hadirOf_(row[HADIR_COL - 1], row[4]) : '';   // Fase AS: "Saya datang"
    if (hadir) o.hadir = hadir;
    return o;
  });
}

function addSchedule(token, scheduleData) {
  requireAdmin_(token);
  const pesan = _kabarLine_(scheduleData && scheduleData.pesan);   // Fase AS: kalimat coach di notifikasi klien
  return _locked_(function() {
    const res = _addScheduleInternal_(scheduleData, 'read', false);
    _kabarBooked_(scheduleData.memberId, [res], pesan);
    try {
      const found = scheduleData && scheduleData.memberId ? _findMemberRow_(function(row) { return String(row[0]).trim() === String(scheduleData.memberId).trim(); }) : null;
      const left = found ? _memberQuotaLeft_(found.row) : null;
      if (left !== null && left < 0 && new Date(scheduleData.start).getTime() > Date.now()) res.warnings = (res.warnings || []).concat(['Sesi klien ini sudah habis terpakai/terbooking.']);
    } catch (e) { Logger.log('Cek kuota gagal: ' + e); }
    try {   // Fase AD1: coach tetap boleh membooking klien yang ditahan, tetapi diberi tahu
      const hm = scheduleData && scheduleData.memberId ? _holdBookBlock_(String(scheduleData.memberId).trim(), scheduleData.start, true) : '';
      if (hm) res.warnings = (res.warnings || []).concat([hm]);
    } catch (e) { Logger.log('Cek cuti gagal: ' + e); }
    return _bumpAfter_(scheduleData && scheduleData.memberId, res);
  });
}

/**
 * @param {Object} scheduleData
 * @param {string} [statusParam] - 'unread' untuk booking mandiri klien, default 'read'
 * @param {boolean} [silentNotif] - true untuk skip notif Telegram individual (dipakai saat
 *        dipanggil berkali-kali dari addRecurringSchedule, supaya tidak spam 1 notif per sesi;
 *        addRecurringSchedule mengirim 1 notif ringkasan sendiri setelah semua sesi dibuat)
 * @param {boolean} [deferBust] - true = pemanggil sendiri yang memanggil _bustSlots_() sesudah semua tulisannya
 *        (seri berulang: sekali di akhir; booking klien: supaya tahu versi barunya untuk write-through)
 */
function _addScheduleInternal_(scheduleData, statusParam, silentNotif, deferBust) {
  _pickAssertFree_(scheduleData && scheduleData.memberId);   // D74: ditahan karena paket = tanpa booking baru, juga dari panel
  try {
    const headers = ["ID", "Member ID", "Nama Member", "No WA", "Waktu Mulai", "Waktu Selesai", "Catatan", "Status", "Coach ID", "Nama Coach", "Completed At", "Recurring Group ID", "Kelas ID"];
    const sheet = getOrCreateSheet_('Schedules', headers);
    const id = 'SCH-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
    const status = statusParam || 'read';

    // Auto-assign Coach: kalau jadwal ini belum ditentukan coach-nya secara eksplisit,
    // pakai Coach favorit yang sudah dipilih admin saat klien ini didaftarkan/diedit.
    // Fitur assign coach manual (updateScheduleCoach, dsb) tetap berjalan seperti biasa
    // dan selalu bisa menimpa coach hasil auto-assign ini kapan saja.
    let coachId = scheduleData.coachId || "";
    let coachName = scheduleData.coachName || "";
    if (!coachId) {
      const allActive = _activeCoaches_();
      const rulesNow = _coachRules_(), offNow = _coachTimeOff_(false);
      // Coach yang sedang cuti / di luar jam kerjanya tidak dipilih otomatis.
      const actives = allActive.filter(function(c) { return _anyCoachAvailable_([c], rulesNow, offNow, scheduleData.start, scheduleData.end || scheduleData.start); });
      // Sesi buatan panel: milik coach yang membuatnya (token coach, atau pemilik = "Ini saya" / coach aktif pertama).
      // Tanpa ini sesi itu tak bertuan, dan dengan dua coach atau lebih klien masih bisa membooking coach itu di jam yang sama.
      if (statusParam !== 'unread') {
        const maker = _makerCoachId_();
        const own = maker ? actives.find(function(c) { return c.id === maker; }) : null;
        if (own) { coachId = own.id; coachName = own.name; }
      }
      if (!coachId && scheduleData.memberId) {
        try {
          const member = _getMembersAll_().find(function(m) { return String(m.id) === String(scheduleData.memberId); });
          const preferred = member && member.preferredCoachId ? actives.find(function(c) { return c.id === String(member.preferredCoachId); }) : null;
          if (preferred) { coachId = preferred.id; coachName = preferred.name; }
        } catch (e) {
          Logger.log("Gagal auto-assign coach dari preferensi klien: " + e);
        }
      }
      // Mode solo (satu coach aktif): semua sesi otomatis milik coach itu.
      if (!coachId && allActive.length === 1 && actives.length === 1) { coachId = actives[0].id; coachName = actives[0].name; }
    }

    _appendRow_(sheet, [
      id, scheduleData.memberId, scheduleData.memberName, scheduleData.phone.toString(),
      scheduleData.start, scheduleData.end, scheduleData.notes, status,
      coachId, coachName || "", "", scheduleData.recurringGroupId || "", scheduleData.classId || ""
    ]);
    _ensureScheduleClassHeader_(sheet);
    if (!deferBust) _bustSlots_();   // sesudah menulis: buang cache jam kosong

    // Hanya notif di sini kalau BUKAN booking mandiri klien (statusParam 'unread') DAN bukan silent,
    // karena booking mandiri sudah dinotif detail di clientBookSchedule, dan batch recurring
    // punya notif ringkasannya sendiri di addRecurringSchedule.
    if (statusParam !== 'unread' && !silentNotif) {
      try {
        kirimNotifTelegram_("📅 <b>JADWAL BARU DIBUAT</b>\n\n" +
          "👤 <b>Klien:</b> " + escapeHtmlTelegram(scheduleData.memberName) + "\n" +
          "⏰ <b>Mulai:</b> " + escapeHtmlTelegram(scheduleData.start) + "\n" +
          (coachName ? "🧑‍🏫 <b>Coach:</b> " + escapeHtmlTelegram(coachName) + "\n" : "") +
          "📝 <b>Catatan:</b> " + escapeHtmlTelegram(scheduleData.notes || '-'), { type: 'aktivitas', url: _notifUrl_('sesi', id),
          push: { title: _notifFirst_(scheduleData.memberName) + ': jadwal dibuat', body: _notifWhen_(scheduleData.start) } });
      } catch(e) { Logger.log("Notif Telegram gagal: " + e); }
    }

    // Peringatan hanya untuk booking tunggal buatan pemilik; booking klien & seri berulang tidak memakainya
    // (hemat satu kali baca sheet per sesi).
    let warnings = [];
    if (statusParam !== 'unread' && !silentNotif) {
      try { warnings = _slotWarnings_(scheduleData.start, scheduleData.end || scheduleData.start, id, coachId); } catch (e) { warnings = []; }
    }
    return { status: 'success', id: id, coachId: coachId, coachName: coachName, warnings: warnings };
  } catch(error) {
    throw new Error('Gagal menyimpan jadwal: ' + error.message);
  }
}

/**
 * Booking berulang (recurring): generate beberapa jadwal sekaligus berdasarkan pola
 * hari-dalam-minggu yang dipilih, mulai dari tanggal dasar, sejumlah `occurrences` kali.
 * Semua sesi dalam 1 seri diberi `recurringGroupId` yang sama, supaya nanti bisa
 * dibatalkan bareng-bareng lewat deleteRecurringGroup().
 *
 * Reuse addSchedule() untuk tiap sesi (silent=true) — jadi auto-assign coach dan
 * penulisan sheet tetap konsisten dengan booking biasa. TIDAK ada pengecekan bentrok
 * slot, konsisten dengan addSchedule()/clientBookSchedule() yang juga belum punya
 * validasi itu.
 *
 * @param {Object} baseScheduleData
 *   { memberId, memberName, phone, notes, duration (menit),
 *     startDate ('YYYY-MM-DD' - tanggal sesi pertama), time ('HH:mm'),
 *     coachId?, coachName? }
 * @param {Object} recurrenceRule
 *   { weekdays: number[] (0=Minggu..6=Sabtu), occurrences: number (total sesi yang dibuat) }
 * @returns {{status:string, groupId:string, count:number, ids:string[], dates:string[]}}
 */
function addRecurringSchedule(token, baseScheduleData, recurrenceRule) {
  requireAdmin_(token);
  const pesan = _kabarLine_(baseScheduleData && baseScheduleData.pesan);
  return _locked_(function() {   // satu lock dengan booking klien
    const res = _addRecurringInternal_(baseScheduleData, recurrenceRule, 'read');
    _kabarBooked_(baseScheduleData.memberId, res.items, pesan);
    return _bumpAfter_(baseScheduleData.memberId, res);
  });
}

/**
 * Portal klien: booking berulang untuk klien yang sedang login. Identitas klien
 * diambil dari token (bukan dari browser). Jadwal masuk berstatus 'unread'
 * (muncul sebagai booking baru di panel PT).
 * opts.soft: tanggal yang bentrok tidak dilempar sebagai error tapi dikembalikan semuanya
 *   ({status:'conflict', code:'series', conflicts, bookable, total, openSlots}); tidak ada yang ditulis.
 * opts.skipTaken: tulis hanya tanggal yang kosong; kuota dicek pada jumlah itu.
 * Tanpa opts: seperti dulu, bentrok pertama dilempar sebagai error.
 */
function clientBookRecurring(memberToken, baseScheduleData, recurrenceRule, opts) {
  const member = requireMember_(memberToken);
  if (_memberClassContext_(member.row)) throw new Error('Sesi kelas dipilih satu per satu, tidak bisa berulang. Pilih jam kelasnya.');
  const base = baseScheduleData || {};
  const soft = !!(opts && opts.soft), skipTaken = !!(opts && opts.skipTaken);
  _holdSeriesBlock_(String(member.row[0]).trim(), base.startDate, recurrenceRule);   // Fase AD1: seri tidak boleh masuk masa cuti
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const ver = _slotsVersion_();   // versi dulu, baru sheet (lihat _bustSlots_)
    const all = _getSchedulesAll_();
    const coach = _seriesCoach_(member, base.coachId);
    const res = _addRecurringInternal_({
      memberId: String(member.row[0]).trim(),
      memberName: member.row[1],
      phone: String(member.row[2]),
      coachId: coach ? coach.id : '',
      coachName: coach ? coach.name : '',
      notes: String(base.notes || '').slice(0, 500),
      startDate: String(base.startDate || ''),
      time: String(base.time || ''),
      duration: base.duration
    }, recurrenceRule, 'unread', { soft: soft, skipTaken: skipTaken, memberRow: member.row, all: all, ver: ver });
    if (res && res.status === 'success') _keepFirstCoach_(member, coach);
    return _bumpAfter_(String(member.row[0]).trim(), res);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Coach untuk seri klien (dua coach aktif atau lebih): coach tetap klien; belum punya = coach yang dipilih di portal.
 * Jam kosong seri dicek pada coach ini, jadi sesi seri tidak bisa masuk ke jam yang sudah dipakai coach itu. null = solo / tanpa coach.
 */
function _seriesCoach_(member, pickedId) {
  const active = _activeCoaches_();
  if (active.length < 2) return null;
  const picked = String(pickedId == null ? '' : pickedId).trim();
  const own = _ownCoach_(member.row);   // coach tetap: hanya dia (GantiCoach.gs)
  if (own) { _memberCoachPick_(member.row, picked); return own; }
  if (picked) {
    const c = active.find(function(x) { return x.id === picked; });
    if (!c) throw new Error('Coach tidak ditemukan atau sedang tidak aktif. Pilih coach lain.');
    return c;
  }
  return null;
}

/**
 * opts (hanya untuk status 'unread'): { soft, skipTaken, memberRow, all, ver } — lihat clientBookRecurring.
 * all & ver = isi Schedules dan versi cache yang sudah dibaca pemanggil di dalam lock (ver lebih dulu).
 */
function _addRecurringInternal_(baseScheduleData, recurrenceRule, status, opts) {
  opts = opts || {};
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(baseScheduleData.startDate)) || !/^\d{2}:\d{2}$/.test(String(baseScheduleData.time))) {
      throw new Error('Tanggal atau jam tidak valid.');
    }
    const weekdays = (recurrenceRule && recurrenceRule.weekdays) || [];
    // Bilangan bulat, sama dengan hitungan kuota di clientBookRecurring (4.5 tidak boleh jadi 5 sesi).
    const occurrences = parseInt(recurrenceRule && recurrenceRule.occurrences, 10) || 0;

    if (!weekdays.length) throw new Error('Pilih minimal 1 hari untuk pola berulang.');
    if (!occurrences || occurrences < 1) throw new Error('Jumlah pengulangan tidak valid.');
    if (occurrences > 52) throw new Error('Maksimal 52 sesi sekali buat (biar tidak kebablasan).');

    const groupId = 'RGRP-' + new Date().getTime();
    const [startY, startM, startD] = baseScheduleData.startDate.split('-').map(Number);
    const [hh, mm0] = baseScheduleData.time.split(':').map(Number);
    // Klien: sesi mulai di jam bulat, kecuali coach punya lama sesi sendiri (T-3503: jam di grid coach, lama dari server).
    const grid = status === 'unread' && !!_stepCoachesFor_(baseScheduleData.coachId);
    const mm = status === 'unread' && !grid ? 0 : mm0;
    const durationMin = parseInt(baseScheduleData.duration, 10) || 60;

    const weekdaySet = {};
    weekdays.forEach(function(w) { weekdaySet[Number(w)] = true; });

    // Semua tanggal seri, berurutan.
    let plan = [];
    // Selalu WIB (sama dengan portal & mesin slot), tidak bergantung zona waktu server.
    const two = function(n) { return ('0' + n).slice(-2); };
    let cursor = new Date(_tzAt_(startY + '-' + two(startM) + '-' + two(startD), two(hh) + ':' + two(mm) + ':00'));
    let safetyCounter = 0; // jaga-jaga supaya tidak infinite loop kalau weekdays kosong/aneh
    while (plan.length < occurrences && safetyCounter < 400) {
      safetyCounter++;
      if (weekdaySet[_wibParts_(cursor).day]) {
        const span = grid ? _bookSpan_(new Date(_tzAt_(_wibParts_(cursor).date, two(hh) + ':' + two(mm) + ':00')).toISOString(), '', baseScheduleData.coachId) : null;
        const sessionStart = span ? new Date(span.start) : new Date(cursor);
        const sessionEnd = span ? new Date(span.end) : new Date(sessionStart.getTime() + durationMin * 60000);
        plan.push({
          start: sessionStart.toISOString(), end: sessionEnd.toISOString(),
          label: sessionStart.toLocaleDateString('id-ID', {weekday:'short', day:'numeric', month:'short'}) + ' ' + baseScheduleData.time
        });
      }
      cursor = new Date(cursor.getTime() + 24 * 60 * 60000); // maju 1 hari
    }

    // Booking mandiri klien: tiap tanggal harus boleh dibooking (batas hari, sesi sendiri, jam kosong).
    // Tanpa soft/skipTaken: bentrok pertama dilempar dan tidak ada yang dibuat (seperti dulu).
    let rows = null, ver = '', skipped = 0;
    if (status === 'unread') {
      ver = opts.all ? opts.ver : _slotsVersion_();
      rows = opts.all || _getSchedulesAll_();
      const collect = !!(opts.soft || opts.skipTaken);
      // Coba lagi setelah jawaban hilang: tanggal yang sudah jadi sesi klien ini (mulai & selesai sama) tidak dibuat lagi.
      const exact = plan.map(function(item) {
        const s = new Date(item.start).getTime(), e = new Date(item.end).getTime();
        return rows.find(function(x) {
          const st = String(x.status || '').toLowerCase();
          return st !== 'available' && st !== 'cancelled' && String(x.memberId).trim() === String(baseScheduleData.memberId).trim() &&
            new Date(x.start).getTime() === s && new Date(x.end).getTime() === e;
        }) || null;
      });
      const already = exact.filter(Boolean);
      const duplicateOut = function() {
        return Object.assign({
          status: 'success', duplicate: true, groupId: String(already[0].recurringGroupId || ''), count: already.length, skipped: plan.length - already.length,
          ids: already.map(function(x) { return x.id; }), dates: [], items: already.map(_ownScheduleOut_)
        }, _slotsPayload_(rows, ver, false));
      };
      if (plan.length && already.length === plan.length) return duplicateOut();
      // Kuota dicek sesudah aturan duplikat (sama dengan booking satu sesi); "Lewati" mengecek jumlah tanggal yang kosong saja.
      if (!opts.skipTaken && opts.memberRow) _assertQuota_(opts.memberRow, plan.length, rows);
      const clashes = [];
      plan.forEach(function(item) {
        _assertBookingHorizon_(item.start);
        const p = _ownOverlap_(baseScheduleData.memberId, item.start, item.end, '', rows, grid)
          ? { code: 'mine', message: 'Kamu sudah punya sesi di jam itu.' }
          : _slotProblem_(item.start, item.end, '', false, '', rows, String(baseScheduleData.coachId || ''));
        if (!p) return;
        if (!collect) throw new Error(p.message.replace(/\.$/, '') + ' (' + item.label + '). Tidak ada sesi yang dibuat.');
        item.code = p.code;
        clashes.push(item);
      });
      // "Lewati tanggal penuh" diulang: tidak ada tanggal baru, sebagian sudah jadi sesinya → sama dengan yang sudah dibuat.
      if (opts.skipTaken && already.length && clashes.length === plan.length) return duplicateOut();
      if (clashes.length && !opts.skipTaken) {
        return Object.assign({
          status: 'conflict', code: 'series',
          conflicts: clashes.map(function(c) { return { start: c.start, code: c.code }; }),
          bookable: plan.length - clashes.length, total: plan.length
        }, _slotsPayload_(rows, ver, true));
      }
      if (clashes.length) {
        skipped = clashes.length;
        plan = plan.filter(function(item) { return !item.code; });
        if (!plan.length) throw new Error('Semua tanggal sudah terisi.');
      }
      if (opts.skipTaken && opts.memberRow) _assertQuota_(opts.memberRow, plan.length, rows);
    }

    const ids = [];
    const dates = [];
    const items = [];
    let slotsVer = '';
    try {
      plan.forEach(function(item) {
        const result = _addScheduleInternal_({
          memberId: baseScheduleData.memberId,
          memberName: baseScheduleData.memberName,
          phone: baseScheduleData.phone,
          notes: baseScheduleData.notes,
          start: item.start,
          end: item.end,
          coachId: baseScheduleData.coachId,
          coachName: baseScheduleData.coachName,
          recurringGroupId: groupId
        }, status, true, true); // silent=true, notif ringkasan dikirim sekali di bawah; cache dibuang sekali di akhir

        ids.push(result.id);
        dates.push(item.label);
        items.push({
          id: result.id, memberId: baseScheduleData.memberId, title: baseScheduleData.memberName,
          start: item.start, end: item.end, notes: baseScheduleData.notes || '', status: status,
          coachId: result.coachId || '', coachName: result.coachName || '', completedAt: '', recurringGroupId: groupId, classId: ''
        });
      });
    } finally {
      if (ids.length) slotsVer = _bustSlots_();   // sesudah semua tulisan
    }

    if (ids.length === 0) throw new Error('Tidak ada tanggal yang cocok dengan pola berulang ini.');

    try {
      kirimNotifTelegram_((status === 'unread' ? "🔁 <b>KLIEN BOOKING BERULANG</b>\n\n" : "🔁 <b>JADWAL BERULANG DIBUAT</b>\n\n") +
        "👤 <b>Klien:</b> " + escapeHtmlTelegram(baseScheduleData.memberName) + "\n" +
        "📦 <b>Total Sesi:</b> " + ids.length + "\n" +
        (skipped ? "⏭️ <b>Dilewati (sudah terisi):</b> " + skipped + " tanggal\n" : "") +
        "📅 <b>Tanggal:</b>\n" + dates.map(function(d) { return "• " + d; }).join("\n"), { type: status === 'unread' ? 'booking' : 'aktivitas',
        url: _notifUrl_('klien', baseScheduleData.memberId), push: { title: status === 'unread' ? _notifFirst_(baseScheduleData.memberName) + ' booking ' + ids.length + ' sesi' : _notifFirst_(baseScheduleData.memberName) + ': ' + ids.length + ' jadwal dibuat',
          body: 'Mulai ' + _notifWhen_(items[0].start) } });
    } catch (e) { Logger.log("Notif Telegram gagal: " + e); }

    const out = { status: 'success', groupId: groupId, count: ids.length, ids: ids, dates: dates, items: items };
    if (status === 'unread') {
      out.skipped = skipped;
      // Write-through: data dibaca di dalam lock + sesi baru, disimpan di bawah versi yang baru saja dinaikkan.
      Object.assign(out, _slotsPayload_(rows.concat(items), slotsVer, true));
    }
    return out;
  } catch (err) {
    throw new Error(err.message || 'Gagal membuat jadwal berulang.');
  }
}

/**
 * Batalkan/hapus semua sesi dalam 1 seri recurring booking sekaligus (berdasarkan
 * recurringGroupId). Sesi yang statusnya 'completed' tetap ikut dihapus TAPI kuota
 * klien dikembalikan (-1 usedSessions per sesi completed yang dihapus), sama seperti
 * logika deleteSchedule() untuk jadwal tunggal — supaya kuota tidak salah hitung.
 *
 * @param {string} groupId
 * @returns {{status:string, deletedCount:number}}
 */
function deleteRecurringGroup(token, groupId) {
  requireAdmin_(token);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const schSheet = ss.getSheetByName('Schedules');
    if (!schSheet) throw new Error('Sheet Schedules tidak ditemukan');

    const schData = schSheet.getDataRange().getValues();
    const rowsToDelete = []; // simpan index (1-based row number di sheet), urut DESC biar aman saat deleteRow berturut-turut
    const completedMemberIds = []; // memberId yang sesinya completed & perlu dikembalikan kuotanya
    let memberName = '';

    for (let i = 1; i < schData.length; i++) {
      if (String(schData[i][11]) === String(groupId)) {
        rowsToDelete.push(i + 1);
        memberName = schData[i][2];
        if (String(schData[i][7]).toLowerCase() === 'completed') {
          completedMemberIds.push(schData[i][1]);
        }
      }
    }

    if (rowsToDelete.length === 0) throw new Error('Seri jadwal berulang tidak ditemukan.');

    // Hapus dari baris paling bawah dulu supaya index baris di atasnya tidak bergeser
    rowsToDelete.sort(function(a, b) { return b - a; });
    rowsToDelete.forEach(function(rowNum) { schSheet.deleteRow(rowNum); });
    _bustSlots_();   // sesudah menulis: buang cache jam kosong
    _bumpMember_('*');   // satu seri bisa milik siapa saja; jarang dipakai
    rowsToDelete.forEach(function(n) { _kabarChanged_(schData[n - 1]); });   // Fase AS

    // Kembalikan kuota untuk tiap sesi completed yang ikut terhapus
    if (completedMemberIds.length > 0) {
      const memSheet = _getMemberDataSheet_();
      const memData = memSheet.getDataRange().getValues();
      completedMemberIds.forEach(function(memberId) {
        for (let i = 1; i < memData.length; i++) {
          if (memData[i][0] === memberId) {
            const currentUsed = parseInt(memData[i][9]) || 0;
            const newUsed = Math.max(0, currentUsed - 1);
            memSheet.getRange(i + 1, 10).setValue(newUsed);
            memData[i][9] = newUsed; // update cache lokal biar akurat kalau ada duplikat memberId di loop
            break;
          }
        }
      });
    }

    try {
      kirimNotifTelegram_("🗑️ <b>SERI JADWAL BERULANG DIHAPUS</b>\n\n" +
        "👤 <b>Klien:</b> " + escapeHtmlTelegram(memberName) + "\n" +
        "📦 <b>Jumlah Sesi Dihapus:</b> " + rowsToDelete.length, { type: 'batal', url: _notifUrl_('klien', schData[rowsToDelete[0] - 1][1]),
        push: { title: _notifFirst_(memberName) + ': ' + rowsToDelete.length + ' sesi dihapus', body: 'Seri jadwal berulang.' } });
    } catch (e) { Logger.log("Notif Telegram gagal: " + e); }

    return { status: 'success', deletedCount: rowsToDelete.length };
  } catch (err) {
    throw new Error(err.message || 'Gagal menghapus seri jadwal berulang.');
  }
}

/**
 * Fungsi untuk mengedit (update) detail tanggal, jam, atau durasi sesi di kalender.
 * Mendukung penuh sinkronisasi Drag & Drop serta Resize dari Kalender Frontend.
 */
function updateScheduleData(token, scheduleData) {
  requireAdmin_(token);
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Schedules');
    if (!sheet) throw new Error('Sheet Schedules tidak ditemukan');
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === scheduleData.id) {
        sheet.getRange(i + 1, 5).setValue(scheduleData.start);
        sheet.getRange(i + 1, 6).setValue(scheduleData.end);

        const currentNotes = data[i][6];
        sheet.getRange(i + 1, 7).setValue(scheduleData.notes == null ? currentNotes : scheduleData.notes);   // '' = catatan dihapus
        _bustSlots_();   // sesudah menulis: buang cache jam kosong
        _bumpMember_(data[i][1]);
        if (new Date(scheduleData.start).getTime() !== new Date(data[i][4]).getTime()) _kabarChanged_(data[i]);   // Fase AS

        try {
          kirimNotifTelegram_("🔄 <b>JADWAL DIUBAH</b>\n\n" +
            "👤 <b>Klien:</b> " + escapeHtmlTelegram(data[i][2]) + "\n" +
            "⏰ <b>Waktu Baru:</b> " + scheduleData.start + " - " + scheduleData.end, { memberId: data[i][1], type: 'aktivitas',
            url: _notifUrl_('sesi', scheduleData.id), push: { title: _notifFirst_(data[i][2]) + ': jadwal diubah', body: _notifWhen_(scheduleData.start) } });
        } catch(e) { Logger.log("Notif Telegram gagal: " + e); }

        return { status: 'success' };
      }
    }
    throw new Error('Jadwal tidak ditemukan');
  } catch (err) {
    throw new Error('Gagal mengubah jadwal: ' + err.message);
  }
}

// Batas waktu minimal sebelum jadwal mulai, supaya klien masih boleh reschedule mandiri.
// Di bawah batas ini, klien harus hubungi admin langsung (via WA) untuk reschedule.
const RESCHEDULE_CUTOFF_HOURS = 2;   // bawaan; bisa diubah lewat Pengaturan (RESCHEDULE_CUTOFF_HOURS di Script Properties)
function _rescheduleCutoff_() { return _numProp_('RESCHEDULE_CUTOFF_HOURS', RESCHEDULE_CUTOFF_HOURS); }

/**
 * Reschedule mandiri oleh klien (member portal), TANPA lewat admin.
 * Beda dengan updateScheduleData() (yang full-power, dipakai admin lewat drag&drop
 * kalender), fungsi ini divalidasi ketat dulu sebelum mengubah data:
 *   1. Jadwal harus benar milik memberId yang mengajukan (cegah klien A mengubah jadwal klien B).
 *   2. Jadwal belum berstatus 'completed' (sesi yang sudah lewat tidak bisa direschedule).
 *   3. Waktu sekarang masih di luar RESCHEDULE_CUTOFF_HOURS sebelum jadwal LAMA
 *      (kalau sudah terlalu mepet, klien diarahkan untuk hubungi admin manual).
 *   4. Waktu BARU boleh dibooking (batas hari, sesi sendiri, jam operasional, coach, belum terisi);
 *      jadwal ini sendiri tidak dihitung.
 *
 * opts.soft: bentrok di langkah 4 (kecuali batas hari) tidak dilempar tapi dikembalikan sebagai
 *   {status:'conflict', code, message, requested, alternatives, openSlots, oldStart}; jadwal lama tetap.
 *
 * @param {string} scheduleId
 * @param {string} newStart - ISO string waktu mulai baru
 * @param {string} newEnd - ISO string waktu selesai baru
 * @returns {{status:string, oldStart:string, newStart:string, newEnd:string, openSlots:Array}}
 */
function clientRescheduleSchedule(memberToken, scheduleId, newStart, newEnd, opts) {
  const memberId = String(requireMember_(memberToken).row[0]).trim();
  const soft = !!(opts && opts.soft);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    return _bumpAfter_(memberId, _clientReschedule_(memberId, scheduleId, newStart, newEnd, soft));
  } finally {
    lock.releaseLock();
  }
}

function _clientReschedule_(memberId, scheduleId, newStart, newEnd, soft) {
  try {
    const rawStart = newStart, rawEnd = newEnd, anyGrid = !!_stepCoachesFor_('');
    if (!anyGrid) {
      const hourly = _snapSlot_(rawStart, rawEnd);
      _validateSlot_(hourly.start, hourly.end);
    }
    const ver = _slotsVersion_();   // versi dulu, baru sheet (lihat _bustSlots_)
    const all = _getSchedulesAll_();
    const id = String(scheduleId == null ? '' : scheduleId);
    const idx = id ? all.findIndex(function(x) { return String(x.id) === id; }) : -1;
    if (idx === -1) throw new Error('Jadwal tidak ditemukan');
    const row = all[idx];

    // 1. Verifikasi kepemilikan
    if (String(row.memberId).trim() !== String(memberId).trim()) {
      throw new Error('Jadwal ini bukan milik Anda.');
    }

    if (String(row.classId || '').trim()) throw new Error('Sesi kelas tidak bisa dipindah sendiri. Hubungi Coach atau batalkan lalu pilih sesi kelas lain.');

    // 2. Tidak boleh reschedule sesi yang sudah selesai
    if (String(row.status).toLowerCase() === 'completed') {
      throw new Error('Sesi yang sudah selesai tidak bisa direschedule.');
    }

    // 3. Cek cutoff waktu dari jadwal LAMA
    const hoursUntilOldStart = (new Date(row.start) - new Date()) / (1000 * 60 * 60);
    if (hoursUntilOldStart < _rescheduleCutoff_()) {
      throw new Error('Reschedule mandiri sudah lewat batas waktu (minimal ' + _rescheduleCutoff_() + ' jam sebelum jadwal). Silakan hubungi Coach langsung via WhatsApp.');
    }

    const keepCoach = _activeCoaches_().length > 1 ? String(row.coachId || '') : '';   // pindah jadwal: coach tetap sama
    const snapped = _bookSpan_(rawStart, rawEnd, keepCoach);   // T-3503: grid dan lama sesi coach ini (bawaan: jam bulat)
    newStart = snapped.start; newEnd = snapped.end;
    if (anyGrid) _validateSlot_(newStart, newEnd);   // lama sesi dari server, jadi baru bisa dicek sesudah coach-nya diketahui

    // 4. Waktu BARU harus boleh dibooking; jadwal ini sendiri tidak dihitung.
    _assertBookingHorizon_(newStart);
    const holdMsg = _holdBookBlock_(memberId, newStart);   // Fase AD1
    if (holdMsg) {
      if (!soft) throw new Error(holdMsg);
      const ho = _bookConflict_('hold', holdMsg, { start: newStart, end: newEnd }, all, ver, _ownActiveRows_(memberId, all, id), id, [row.start, newStart], '');
      ho.alternatives = []; ho.oldStart = row.start;
      return ho;
    }
    const p = _ownOverlap_(memberId, newStart, newEnd, id, all, snapped.step)
      ? { code: 'mine', message: 'Kamu sudah punya sesi di jam itu.' }
      : _slotProblem_(newStart, newEnd, id, false, '', all, keepCoach);
    if (p) {
      if (!soft) throw new Error(p.message);
      const out = _bookConflict_(p.code, p.message, { start: newStart, end: newEnd }, all, ver,
        _ownActiveRows_(memberId, all, id), id, [row.start, newStart], keepCoach);
      out.oldStart = row.start;
      return out;
    }

    const memberName = row.title;
    const oldStartStr = row.start;
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Schedules');
    sheet.getRange(idx + 2, 5).setValue(newStart); // Waktu Mulai
    sheet.getRange(idx + 2, 6).setValue(newEnd);   // Waktu Selesai
    const slotsVer = _bustSlots_();   // sesudah menulis
    row.start = newStart; row.end = newEnd;
    // Write-through: data dibaca di dalam lock + perubahan ini, disimpan di bawah versi yang baru saja dinaikkan.
    const payload = _slotsPayload_(all, slotsVer, true);

    try {
      const oldFormatted = new Date(oldStartStr).toLocaleString('id-ID', {weekday:'long', day:'numeric', month:'long', hour:'2-digit', minute:'2-digit'});
      const newFormatted = new Date(newStart).toLocaleString('id-ID', {weekday:'long', day:'numeric', month:'long', hour:'2-digit', minute:'2-digit'});
      kirimNotifTelegram_("🔄 <b>KLIEN RESCHEDULE MANDIRI</b>\n\n" +
        "👤 <b>Klien:</b> " + escapeHtmlTelegram(memberName) + "\n" +
        "⏰ <b>Dari:</b> " + oldFormatted + "\n" +
        "⏰ <b>Ke:</b> " + newFormatted, { memberId: memberId, type: 'reschedule', url: _notifUrl_('sesi', id),
        at: new Date(Math.min(new Date(oldStartStr).getTime() || Infinity, new Date(newStart).getTime())).getTime(),
        push: { title: _notifFirst_(memberName) + ' pindah jadwal', body: _notifWhen_(oldStartStr) + ' ke ' + _notifWhen_(newStart) } });
    } catch (e) { Logger.log("Notif Telegram gagal: " + e); }

    return Object.assign({ status: 'success', oldStart: oldStartStr, newStart: newStart, newEnd: newEnd }, payload);
  } catch (err) {
    throw new Error(err.message || 'Gagal reschedule jadwal.');
  }
}

/**
 * Menugaskan pelatih (Assign Coach) ke dalam sesi latihan tertentu.
 */
function updateScheduleCoach(token, scheduleId, coachId) {
  requireAdmin_(token);
  coachId = String(coachId || '');
  const picked = coachId ? _coachesAll_().find(function(c) { return c.id === coachId; }) : null;
  if (coachId && !picked) throw new Error('Coach tidak ditemukan.');
  const coachName = picked ? picked.name : '';
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Schedules');
  if (!sheet) throw new Error('Sheet Jadwal tidak ditemukan');
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === scheduleId) {
      sheet.getRange(i + 1, 9).setValue(coachId);
      sheet.getRange(i + 1, 10).setValue(coachName);
      _bustSlots_();   // sesudah menulis: kursi coach berpindah
      _bumpMember_(data[i][1]);

      try {
        kirimNotifTelegram_("🏋️ <b>COACH DITUGASKAN</b>\n\n" +
          "👤 <b>Klien:</b> " + escapeHtmlTelegram(data[i][2]) + "\n" +
          "🧑‍🏫 <b>Coach:</b> " + escapeHtmlTelegram(coachName || 'Tanpa coach'), { memberId: data[i][1], type: 'aktivitas',
          url: _notifUrl_('sesi', data[i][0]), push: { title: _notifFirst_(data[i][2]) + ': coach ditugaskan', body: coachName || 'Tanpa coach' } });
      } catch(e) { Logger.log("Notif Telegram gagal: " + e); }

      return { status: 'success' };
    }
  }
  throw new Error('Jadwal tidak ditemukan');
}

// Validasi slot dari browser: tanggal sah, selesai > mulai, maks 4 jam.
/** Klien boleh memilih jam berapa saja (07.15); sesi dicatat mulai dari jam bulat (07.00) selama durasi yang dipilih. */
function _snapSlot_(start, end) {
  const s = new Date(start), e = new Date(end);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return { start: start, end: end };
  const a = _hourFloor_(s.getTime());
  return { start: new Date(a).toISOString(), end: new Date(a + (e.getTime() - s.getTime())).toISOString() };
}

/**
 * Sesi klien sendiri yang bertumpuk dengan [start,end) (mis. dua coach), atau null. excludeId = jadwal yang sedang
 * dipindah. all = isi Schedules yang sudah dibaca pemanggil (opsional). exact = waktu sungguhan, tanpa pembulatan ke
 * jam (T-3503: booking di grid coach; 08.45 tidak bentrok dengan 08.00–08.45).
 */
function _ownOverlap_(memberId, start, end, excludeId, all, exact) {
  const s = new Date(start).getTime(), e = new Date(end).getTime();
  return (all || _getSchedulesAll_()).find(function(x) {
    const st = String(x.status || '').toLowerCase();
    if (st === 'available' || st === 'cancelled' || String(x.memberId).trim() !== String(memberId).trim() || String(x.id) === String(excludeId || '')) return false;
    if (exact) return new Date(x.start).getTime() < e && new Date(x.end || x.start).getTime() > s;
    const bs = _hourFloor_(new Date(x.start).getTime()), be = Math.max(bs + (new Date(x.end || x.start).getTime() - new Date(x.start).getTime()), new Date(x.end || x.start).getTime());
    return bs < e && be > s;
  }) || null;
}

/** Klien tidak boleh punya dua sesi yang bertumpuk (mis. dua coach). excludeId = jadwal yang sedang dipindah. */
function _assertNoOwnOverlap_(memberId, start, end, excludeId, all) {
  if (_ownOverlap_(memberId, start, end, excludeId, all)) throw new Error('Kamu sudah punya sesi di jam itu.');
}

function _validateSlot_(start, end) {
  const s = new Date(start), e = new Date(end);
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || e <= s) throw new Error('Waktu jadwal tidak valid.');
  if (e - s > 4 * 60 * 60000) throw new Error('Durasi sesi maksimal 4 jam.');
}

/**
 * Portal klien: booking 1 sesi untuk klien yang sedang login. Nama, No WA, dan
 * Member ID diambil dari token + sheet (bukan dari browser), jadi klien tidak
 * bisa booking atas nama orang lain.
 * opts.soft: jam yang bentrok (taken/past/closed/unavailable/mine/full/duration) tidak dilempar sebagai error
 *   tapi dikembalikan sebagai {status:'conflict', code, message, requested, alternatives, openSlots}; tidak ada
 *   yang ditulis. Kuota, batas hari, waktu tidak sah, sibuk, dan "sudah terdaftar di kelas" tetap dilempar.
 * Booking yang sama persis (mulai & selesai sama) dari klien yang sama = sukses dengan duplicate:true, tanpa
 *   tulis/notifikasi lagi (aman untuk "Coba lagi").
 * @param {string} memberToken
 * @param {{start:string, end:string, duration:number, notes:string}} scheduleData
 * @param {{soft:boolean}} [opts]
 * @returns sukses: {status:'success', duplicate?, id, coachId, coachName, schedule, openSlots}
 */
function clientBookSchedule(memberToken, scheduleData, opts) {
  const member = requireMember_(memberToken);
  const soft = !!(opts && opts.soft);
  scheduleData = scheduleData || {};
  const pickedCoachId = _memberCoachPick_(member.row, scheduleData.coachId);   // dua coach aktif atau lebih: coach tetap klien (GantiCoach.gs)
  const rawStart = scheduleData.start;
  const snapped = _bookSpan_(rawStart, scheduleData.end, pickedCoachId);   // T-3503: grid dan lama sesi coach (bawaan: jam bulat)
  scheduleData = { start: snapped.start, end: snapped.end, notes: scheduleData.notes };
  _validateSlot_(scheduleData.start, scheduleData.end);

  const memberId = String(member.row[0]).trim();
  const memberName = String(member.row[1]);
  const phone = _normalizePhone_(member.row[2]);
  const notes = String(scheduleData.notes || '').slice(0, 500);
  let duration = Math.round((new Date(scheduleData.end) - new Date(scheduleData.start)) / 60000);
  const req = { start: scheduleData.start, end: scheduleData.end };
  const sMs = new Date(req.start).getTime();
  let eMs = new Date(req.end).getTime();

  // Cek + tulis dalam satu lock supaya dua klien tidak bisa mengambil jam yang sama bersamaan.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  let addResult, out;
  try {
    const ver = _slotsVersion_();   // versi dulu, baru sheet (lihat _bustSlots_)
    const all = _getSchedulesAll_();   // satu kali baca untuk semua pengecekan di bawah
    const horizon = _portalHorizonDays_();
    const cls = _memberClassContext_(member.row);
    if (snapped.step && cls) {   // ikut sesi kelas yang sudah ada: lamanya mengikuti kelas itu, bukan bawaan coach
      const joined = all.find(function(x) {
        const st = String(x.status || '').toLowerCase();
        return st !== 'available' && st !== 'cancelled' && _classKey_(x) === String(cls.classId) + '|' + sMs;
      });
      if (joined) {
        eMs = new Date(joined.end).getTime();
        req.end = scheduleData.end = new Date(eMs).toISOString();
        duration = Math.round((eMs - sMs) / 60000);
      }
    }
    const conflict = function(code, message, alternatives) {
      const c = _bookConflict_(code, message, req, all, ver, _ownActiveRows_(memberId, all, ''), '', [], pickedCoachId);
      if (alternatives) c.alternatives = alternatives;
      return c;
    };

    // Ketuk dua kali / coba lagi setelah sinyal putus: jadwal yang sama persis sudah ada → kembalikan yang itu.
    const dup = all.find(function(x) {
      const st = String(x.status || '').toLowerCase();
      return st !== 'available' && st !== 'cancelled' && String(x.memberId).trim() === memberId &&
        new Date(x.start).getTime() === sMs && new Date(x.end).getTime() === eMs;
    });
    if (dup) {
      return Object.assign({
        status: 'success', duplicate: true, id: dup.id, coachId: dup.coachId || '', coachName: dup.coachName || '',
        schedule: _ownScheduleOut_(dup)
      }, _slotsPayload_(all, ver, false));
    }
    // Fase AD1: hari di dalam cuti/sakit tidak bisa dibooking klien; akun nonaktif tidak bisa booking sama sekali.
    const holdMsg = _holdBookBlock_(memberId, req.start);
    if (holdMsg) { if (!soft) throw new Error(holdMsg); return conflict('hold', holdMsg, []); }

    // Klien di paket kelas: sesinya memakai Kelas ID (kelas, atau grup privat). Jam yang sudah dipakai kelas yang sama
    // tetap bisa diikuti selama Kapasitas belum penuh; jam baru memakai aturan slot biasa.
    let classKey = '';
    if (cls) {
      classKey = String(cls.classId) + '|' + sMs;
      const same = all.filter(function(x) {
        const st = String(x.status || '').toLowerCase();
        return st !== 'available' && st !== 'cancelled' && _classKey_(x) === classKey;
      });
      if (same.some(function(x) { return String(x.memberId).trim() === memberId; })) throw new Error('Kamu sudah terdaftar di sesi kelas ini.');
      if (same.length && same.length >= cls.kapasitas) {
        const msg = 'Sesi kelas ini sudah penuh. Pilih jam lain.';
        if (!soft) throw new Error(msg);
        return conflict('full', msg);
      }
      if (same.length && new Date(same[0].end).getTime() !== eMs) {
        const msg = 'Durasi harus sama dengan sesi kelas yang sudah ada.';
        if (!soft) throw new Error(msg);
        // Satu-satunya tawaran: ikut sesi kelas itu dengan durasi yang sama.
        const w = _wibParts_(new Date(same[0].start));
        return conflict('duration', msg, [{
          start: new Date(same[0].start).toISOString(), end: new Date(same[0].end).toISOString(), date: w.date, hour: w.hour, group: 'day'
        }]);
      }
    }
    _assertQuota_(member.row, 1, all);
    _assertBookingHorizon_(req.start);
    if (_ownOverlap_(memberId, req.start, req.end, '', all, snapped.step)) {
      const msg = 'Kamu sudah punya sesi di jam itu.';
      if (!soft) throw new Error(msg);
      return conflict('mine', msg);
    }
    const p = _slotProblem_(req.start, req.end, '', false, classKey, all, pickedCoachId);
    if (p) {
      if (!soft) throw new Error(p.message);
      return conflict(p.code, p.message);
    }

    let slotsVer = '';
    const pickedCoach = pickedCoachId ? _activeCoaches_().find(function(c) { return c.id === pickedCoachId; }) : null;
    try {
      addResult = _addScheduleInternal_({
        coachId: pickedCoach ? pickedCoach.id : '',
        coachName: pickedCoach ? pickedCoach.name : '',
        memberId: memberId,
        memberName: memberName,
        phone: phone,
        start: req.start,
        end: req.end,
        notes: notes,
        classId: cls ? cls.classId : ''
      }, 'unread', false, true);
      _keepFirstCoach_(member, pickedCoach);   // klien tanpa coach: pilihan pertamanya jadi coach tetap
    } finally {
      slotsVer = _bustSlots_();   // sesudah menulis (flush, lalu versi naik)
    }
    _bumpMember_(memberId, true);   // _bustSlots_ sudah flush
    const row = {
      id: addResult.id, memberId: memberId, title: memberName, phone: phone, start: req.start, end: req.end, notes: notes,
      status: 'unread', coachId: addResult.coachId || '', coachName: addResult.coachName || '', completedAt: '',
      recurringGroupId: '', classId: cls ? String(cls.classId) : ''
    };
    all.push(row);
    // Write-through: data dibaca di dalam lock + sesi baru ini, disimpan di bawah versi yang baru saja dinaikkan.
    out = Object.assign({
      status: 'success', id: addResult.id, coachId: row.coachId, coachName: row.coachName,
      schedule: _ownScheduleOut_(row)
    }, _slotsPayload_(all, slotsVer, true));
  } finally {
    lock.releaseLock();
  }
  const assignedCoachName = addResult.coachName || '';
  const startTime = new Date(scheduleData.start);
  const formattedTime = startTime.toLocaleDateString('id-ID', {weekday:'long', day:'numeric', month:'long'}) + ' jam ' + startTime.toLocaleTimeString('id-ID', {hour:'2-digit', minute:'2-digit'}) + ' WIB';
  const subject = "📅 Booking Baru: " + memberName;
  const waLink = "https://wa.me/" + phone + "?text=" + encodeURIComponent("Halo " + memberName + ", booking jadwal latihan kamu untuk " + formattedTime + " sudah Coach terima ya! Sampai jumpa!");

  const body = `
    <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #f9fafb; color: #111827;">
      <div style="background-color: white; padding: 30px; border-radius: 12px; max-width: 500px; margin: 0 auto; border: 1px solid #e5e7eb; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
        <h2 style="margin-top:0; color: #000000;">Ada Booking Sesi Baru! 🎉</h2>
        <p>Klien Anda <b>${_escHtml_(memberName)}</b> baru saja mem-booking jadwal latihan secara mandiri. ${assignedCoachName ? 'Sesi ini otomatis ter-assign ke ' + _escHtml_(_coachLabel_(assignedCoachName)) + '.' : 'Segera buka aplikasi untuk Assign Coach!'}</p>
        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #000000;">
          <p style="margin:0 0 8px 0;"><b>Jadwal:</b> ${formattedTime}</p>
          <p style="margin:0 0 8px 0;"><b>Durasi:</b> ${duration} Menit</p>
          <p style="margin:0;"><b>Fokus/Catatan:</b> ${_escHtml_(notes || '-')}</p>
        </div>
        <a href="${_escHtml_(waLink)}" style="display: block; width: 100%; text-align: center; background-color: #000000; color: white; padding: 12px 0; text-decoration: none; border-radius: 8px; font-weight: bold; margin-top: 20px;">Kirim WA Konfirmasi ke Klien</a>
      </div>
    </div>
  `;

  // 1. Email ke pemilik akun (getEffectiveUser — getActiveUser kosong untuk pengunjung anonim)
  try { _mailSend_({ to: _notifEmailRecipient_(), subject: subject, htmlBody: body }); } catch(e) { Logger.log('Email booking gagal: ' + e); }

  // 2. Notifikasi Telegram
  const pesanTelegram = "📅 <b>BOOKING SESI BARU!</b> 🎉\n\n" +
                        "👤 <b>Klien:</b> " + _escHtml_(memberName) + "\n" +
                        "⏰ <b>Jadwal:</b> " + formattedTime + "\n" +
                        "⏳ <b>Durasi:</b> " + duration + " Menit\n" +
                        (assignedCoachName ? "🧑‍🏫 <b>Coach:</b> " + _escHtml_(assignedCoachName) + " (auto-assign)\n" : "") +
                        "📝 <b>Catatan:</b> " + _escHtml_(notes || '-') + "\n\n" +
                        "👉 <a href='" + _escHtml_(waLink) + "'>Chat Konfirmasi Klien</a>";

  try {
    kirimNotifTelegram_(pesanTelegram, { email: false, memberId: memberId, type: 'booking', url: _notifUrl_('sesi', addResult.id),
      at: startTime.getTime(), slot: addResult.id,
      push: { title: _notifFirst_(memberName) + ' booking sesi', body: _notifWhen_(startTime) + (assignedCoachName ? ' · ' + assignedCoachName : '') } });
  } catch(e) {
    Logger.log("Notif Telegram gagal: " + e);
  }

  return out;
}

// ── 📂 STATUS ────────────────────────────────────────────────────────────────

function markSchedulesAsRead(token, ids) {
  requireAdmin_(token);
  if (!Array.isArray(ids)) ids = [];
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Schedules');
  if (!sheet) return;
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (ids.includes(data[i][0])) {
      sheet.getRange(i + 1, 8).setValue('read');
    }
  }
  return {status: 'success'};
}

/**
 * Pastikan sheet Schedules punya kolom ke-11 "Completed At" (dipakai untuk
 * data akurat di getCoachMonthlyStats). Sheet lama yang dibuat sebelum kolom ini
 * ada tidak akan auto-migrasi header-nya lewat getOrCreateSheet_, jadi dicek manual
 * di sini — aman dipanggil berkali-kali, hanya menulis kalau memang belum ada.
 */
function _ensureCompletedAtColumn_(sheet) {
  const headerCell = sheet.getRange(1, 11);
  if (headerCell.getValue() !== 'Completed At') {
    headerCell.setValue('Completed At');
    headerCell.setFontWeight('bold');
  }
}

/**
 * Tandai Selesai & Potong Sesi Klien (Manajemen Transaksi Kuota).
 * Mengubah status jadwal di kalender menjadi hijau ('completed') dan menambah
 * Sesi Terpakai Klien (+1).
 */
function completeSession(token, scheduleId, memberId) {
  requireAdmin_(token);
  // memberId dari browser diabaikan: klien yang dipotong selalu pemilik jadwal ini (kolom B).
  return _locked_(function() {
    const owner = _scheduleMemberId_(scheduleId);
    const res = _completeSession_(scheduleId);
    if (!res.alreadyCompleted) _kabarNote_([{ memberId: owner, jenis: 'selesai', ref: scheduleId }]);   // Fase AS: struk latihan
    return _bumpAfter_(owner, res);
  });
}

function _completeSession_(scheduleId) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const schSheet = ss.getSheetByName('Schedules');
  if(!schSheet) throw new Error('Sheet Schedules tidak ditemukan');
  _ensureCompletedAtColumn_(schSheet);
  const schData = schSheet.getDataRange().getValues();
  let schRow = -1;
  for (let i = 1; i < schData.length; i++) {
    if (schData[i][0] === scheduleId) { schRow = i; break; }
  }
  if (schRow === -1) throw new Error('Jadwal tidak ditemukan');
  const memberName = schData[schRow][2];
  const memberId = String(schData[schRow][1]).trim();
  const alreadyDone = String(schData[schRow][7]).toLowerCase() === 'completed';

  const memSheet = _getMemberDataSheet_();
  const memData = memSheet.getDataRange().getValues();
  let memRow = -1;
  for (let i = 1; i < memData.length; i++) {
    if (String(memData[i][0]).trim() === memberId) { memRow = i; break; }
  }
  if (memRow === -1) throw new Error('Klien tidak ditemukan');

  let usedAfter = parseInt(memData[memRow][9]) || 0;
  const totalSesi = parseInt(memData[memRow][8]) || 0;
  // Sudah selesai (mis. tombol ditekan dua kali): jangan potong sesi lagi.
  if (!alreadyDone) {
    schSheet.getRange(schRow + 1, 8).setValue('completed');
    schSheet.getRange(schRow + 1, 11).setValue(new Date()); // Completed At — dipakai getCoachMonthlyStats
    usedAfter += 1;
    memSheet.getRange(memRow + 1, 10).setValue(usedAfter);

    try {
      kirimNotifTelegram_("✅ <b>SESI SELESAI</b>\n\n" +
        "👤 <b>Klien:</b> " + escapeHtmlTelegram(memberName) + "\n" +
        "📦 <b>Sesi Terpakai:</b> " + usedAfter + "/" + totalSesi +
        (totalSesi > 0 && usedAfter >= totalSesi ? "\n\n🏁 <b>Paket selesai.</b> Klien bisa mengisi evaluasi paket di portal." : ""), { memberId: memberId });
    } catch(e) { Logger.log("Notif Telegram gagal: " + e); }
  }

  // Data untuk reminder WA sisa sesi (dikirim manual oleh admin via tombol di frontend,
  // bukan auto-send, karena WA tidak punya API kirim otomatis tanpa WhatsApp Business API).
  const remaining = Math.max(0, totalSesi - usedAfter);
  const reminderMessage = "Halo " + memberName + ", sesi kamu tersisa " + remaining + " dari " + totalSesi + " ya.";

  const packageDone = !alreadyDone && totalSesi > 0 && usedAfter >= totalSesi;
  const evalText = packageDone ? _rmdFill_(_rmdTemplate_('evaluasi-paket'), { nama: String(memberName || '').trim().split(/\s+/)[0], link: RMD_PORTAL_URL }) : '';
  return {
    status: 'success',
    packageDone: packageDone,
    evalText: evalText,
    evalWaLink: packageDone ? _waLink_(memData[memRow][2], evalText) : null,
    memberId: memberId,
    alreadyCompleted: alreadyDone,
    memberName: memberName,
    usedSessions: usedAfter,
    totalSessions: totalSesi,
    remainingSessions: remaining,
    reminderMessage: reminderMessage
  };
}

/**
 * Menghapus jadwal (schedule) berdasarkan ID.
 * Jika jadwal berstatus 'completed', otomatis mengembalikan (-1) Sesi Terpakai
 * klien agar kuota member tidak salah hitung setelah jadwal dihapus.
 */
function deleteSchedule(token, scheduleId) {
  requireAdmin_(token);
  return _locked_(function() {
    const owner = _scheduleMemberId_(scheduleId);
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Schedules');
    const old = sh && _kabarOn_() ? sh.getDataRange().getValues().filter(function(r) { return r[0] === scheduleId; })[0] : null;   // Fase AS
    const res = _deleteSchedule_(scheduleId);
    if (old) _kabarChanged_(old);
    _bustSlots_();   // sesudah menulis, masih di dalam lock: buang cache jam kosong
    return _bumpAfter_(owner, res);
  });
}

function _deleteSchedule_(scheduleId) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const schSheet = ss.getSheetByName('Schedules');
    if (!schSheet) throw new Error('Sheet Schedules tidak ditemukan');

    const schData = schSheet.getDataRange().getValues();
    let rowToDelete = -1;
    let memberId = null;
    let wasCompleted = false;
    let memberName = '', start = '';

    for (let i = 1; i < schData.length; i++) {
      if (schData[i][0] === scheduleId) {
        rowToDelete = i + 1;
        memberId = schData[i][1];
        start = schData[i][4];
        memberName = schData[i][2];
        wasCompleted = String(schData[i][7]).toLowerCase() === 'completed';
        break;
      }
    }

    if (rowToDelete === -1) throw new Error('Jadwal tidak ditemukan');

    schSheet.deleteRow(rowToDelete);

    if (wasCompleted && memberId) {
      const memSheet = _getMemberDataSheet_();
      const memData = memSheet.getDataRange().getValues();
      for (let i = 1; i < memData.length; i++) {
        if (memData[i][0] === memberId) {
          let currentUsed = parseInt(memData[i][9]) || 0;
          let newUsed = Math.max(0, currentUsed - 1);
          memSheet.getRange(i + 1, 10).setValue(newUsed);
          break;
        }
      }
    }

    try {
      kirimNotifTelegram_("🗑️ <b>JADWAL DIHAPUS</b>\n\n👤 <b>Klien:</b> " + escapeHtmlTelegram(memberName), { memberId: memberId, type: 'batal',
        url: _notifUrl_('klien', memberId), push: { title: _notifFirst_(memberName) + ': sesi dihapus', body: _notifWhen_(start) } });
    } catch(e) { Logger.log("Notif Telegram gagal: " + e); }

    return { status: 'success' };
  } catch (err) {
    throw new Error('Gagal menghapus jadwal: ' + err.message);
  }
}


// #############################################################################
// 📁 06_NOTIFICATIONS — Notifikasi Email Harian (Scheduler H-1)
// #############################################################################

function setupDailyTrigger() {
  requireOwner_();
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'sendDailyReminderEmail') ScriptApp.deleteTrigger(triggers[i]);
  }
  // Reminder jam 05:00 (pagi)
  ScriptApp.newTrigger('sendDailyReminderEmail').timeBased().everyDays(1).atHour(5).create();
  // Reminder jam 20:00
  ScriptApp.newTrigger('sendDailyReminderEmail').timeBased().everyDays(1).atHour(20).create();
}

/**
 * Mengirimkan pengingat jadwal harian untuk besok via Email dan Telegram.
 * Berjalan di Google Apps Script backend.
 */
function sendDailyReminderEmail() {
  if (_moveRetired_()) return;   // sudah pindah: mesin baru yang mengirim (Pindah.gs)
  // Fungsi trigger ini bisa dipanggil dari browser juga; batasi supaya tidak bisa
  // dipakai untuk spam email/Telegram (trigger aslinya jalan 2x sehari).
  if (!_throttle_('daily_reminder', 3000)) return;
  try { _rolloverRecurringTasks_(); } catch (e) { Logger.log('Rollover PR berulang gagal: ' + e); }
  logToSheet_("Memulai fungsi sendDailyReminderEmail", "INFO");

  try {
    // 1. Ambil timezone dan jadwal
    const timeZone = Session.getScriptTimeZone();
    const emailTujuan = _notifEmailRecipient_();
    const schedules = _getSchedulesAll_();

    logToSheet_(`Berhasil mengambil total ${schedules.length} jadwal dari _getSchedulesAll_()`, "INFO");

    // 2. Tentukan batas waktu untuk besok (00:00:00 - 23:59:59)
    const now = new Date();
    const tomorrowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
    const tomorrowEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 23, 59, 59);

    // 3. Filter jadwal khusus untuk besok saja
    const schedulesBesok = schedules.filter(sch => {
      const schDate = new Date(sch.start);
      return schDate >= tomorrowStart && schDate <= tomorrowEnd;
    });

    logToSheet_(`Ditemukan ${schedulesBesok.length} jadwal untuk besok`, "INFO");

    // 4. PERSIAPAN WADAH PESAN
    let emailBody = "";
    let pesanTelegram = "";

    // JIKA TIDAK ADA JADWAL: Siapkan pesan bahwa jadwal kosong
    if (schedulesBesok.length === 0) {
      logToSheet_("Jadwal kosong, menyiapkan notifikasi tidak ada jadwal", "INFO");
      
      emailBody = `<h3>🔔 Pengingat Jadwal Latihan Besok</h3>
                   <p>Halo, tidak ada jadwal latihan klien untuk besok. Selamat istirahat! 🏖️</p>`;
                   
      pesanTelegram = `🔔 <b>PENGINGAT JADWAL LATIHAN BESOK</b> 🔔\n\nHalo Coach, tidak ada jadwal latihan klien untuk besok. Selamat istirahat! 🏖️`;
    } 
    // JIKA ADA JADWAL: Masukkan list jadwal ke dalam pesan
    else {
      logToSheet_("Menyiapkan draft email dan Telegram beserta list jadwal", "INFO");
      
      emailBody = `<h3>🔔 Pengingat Jadwal Latihan Besok</h3><ul style="line-height: 1.6;">`;
      pesanTelegram = `🔔 <b>PENGINGAT JADWAL LATIHAN BESOK</b> 🔔\n\n`;

      const waInReminder = !_rmdJobActive_('sesi-besok');   // T-122: kalau pengingat 'sesi-besok' aktif, tombol WA klien ada di Telegram-nya
      schedulesBesok.forEach(sch => {
        const schDate = new Date(sch.start);
        const notes = sch.notes ? ` (${sch.notes})` : '';
        const coachName = _escHtml_(sch.coachName || 'Belum Ditugaskan');
        const title = _escHtml_(sch.title);

        const jam = Utilities.formatDate(schDate, timeZone, "HH:mm");
        const noWa = sch.phone ? _normalizePhone_(sch.phone) : '';
        const rawMessage = `Halo ${sch.title}, ini Coach. Mengingatkan jadwal latihan kita besok jam ${jam} WIB${notes}. Tolong konfirmasi ya!`;
        const textWA = encodeURIComponent(rawMessage);
        const linkWA = `https://wa.me/${noWa}?text=${textWA}`;

        emailBody += `
          <li style="margin-bottom: 15px;">
            <b>${jam} WIB</b> - ${title} <br>
            Coach Ditugaskan: <i>${coachName}</i> <br>
            ${waInReminder ? `<a href="${_escHtml_(linkWA)}" style="color: #25D366; font-weight: bold; text-decoration: none;">
              [📱 Kirim WA Konfirmasi ke Klien]
            </a>` : ''}
          </li>`;

        pesanTelegram += `⏰ <b>${jam} WIB</b> - ${title}\n🏋️ <b>Coach:</b> ${coachName}\n` + (waInReminder ? `👉 <a href="${_escHtml_(linkWA)}">Kirim WA Konfirmasi</a>\n` : '') + `\n`;
      });

      emailBody += `</ul>`;
    }

    // 4b. T-47: kalimat tidur (RMD_TPL_SLEEP), hanya di run malam. Kosong = tidak ada perubahan.
    const sleepLine = _rmdJobActive_('sesi-besok') ? '' : _sleepLine_(now.getHours());   // T-122: kalau 'sesi-besok' aktif, kalimat tidur ikut pesan klien
    if (sleepLine) {
      emailBody += `<p>😴 ${_escHtml_(sleepLine)}</p>`;
      pesanTelegram += `\n\n😴 ${_escHtml_(sleepLine)}`;
    }

    // 5. EKSEKUSI PENGIRIMAN EMAIL
    logToSheet_(`Mencoba mengirim email ke ${emailTujuan}`, "INFO");
    _mailSend_({
      to: emailTujuan,
      subject: "🔔 Pengingat Jadwal PT Besok",
      htmlBody: emailBody
    });
    logToSheet_("Email berhasil terkirim", "SUCCESS");

    // 6. EKSEKUSI PENGIRIMAN TELEGRAM
    try {
      logToSheet_("Mencoba mengirim notif Telegram", "INFO");
      kirimNotifTelegram_(pesanTelegram, { email: false, type: 'ringkasan' });
      logToSheet_("Telegram berhasil terkirim", "SUCCESS");
    } catch(e) {
      logToSheet_(`Telegram gagal terkirim: ${e.message}`, "ERROR");
    }

  } catch(errorUtama) {
    logToSheet_(`Error pada sistem utama: ${errorUtama.message}`, "FATAL ERROR");
  }
  
  logToSheet_("Fungsi sendDailyReminderEmail selesai", "INFO");
}

/**
 * Pasang trigger mingguan buat sendWeeklyReportEmail().
 * Jalan tiap Senin jam 07:00 (waktu timezone project).
 * Aman dijalankan berkali-kali: trigger lama untuk fungsi ini dihapus dulu
 * sebelum yang baru dipasang, supaya tidak dobel-dobel kalau di-run ulang.
 *
 * CARA AKTIFKAN: buka Extensions > Apps Script > pilih fungsi ini di dropdown > Run (sekali saja).
 */
function setupWeeklyReportTrigger() {
  requireOwner_();
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'sendWeeklyReportEmail') ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('sendWeeklyReportEmail')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.MONDAY)
    .atHour(7)
    .create();
}

/**
 * Kirim ringkasan performa 7 hari terakhir ke email admin, tiap Senin pagi.
 * Isi laporan: total sesi selesai, member baru, coach paling aktif, dan paket
 * terlaris — semuanya reuse fungsi analytics yang sudah ada (getCoachMonthlyStats,
 * getPackageTrendStats), bukan logic hitung baru, supaya angkanya konsisten
 * dengan yang tampil di Dashboard Admin.
 *
 * Catatan: getCoachMonthlyStats & getPackageTrendStats sebenarnya dihitung per
 * bulan kalender (1 - akhir bulan), bukan rolling 7 hari, jadi di laporan ini
 * dipakai sebagai konteks "progres bulan berjalan", sedangkan angka "minggu ini"
 * (sesi selesai & member baru) dihitung terpisah dari rentang 7 hari terakhir yang sebenarnya.
 */
function sendWeeklyReportEmail() {
  if (_moveRetired_()) return;   // sudah pindah: mesin baru yang mengirim (Pindah.gs)
  if (!_throttle_('weekly_report', 21600)) return; // lihat catatan di sendDailyReminderEmail
  logToSheet_("Memulai fungsi sendWeeklyReportEmail", "INFO");

  try {
    const timeZone = Session.getScriptTimeZone();
    const emailTujuan = _notifEmailRecipient_();
    const now = new Date();

    // Rentang 7 hari terakhir (H-7 sampai sekarang)
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    // 1. Sesi selesai minggu ini (dari Completed At, konsisten dengan getCoachMonthlyStats)
    const schedules = _getSchedulesAll_();
    const completedThisWeek = schedules.filter(function(s) {
      if (String(s.status).toLowerCase() !== 'completed' || !s.completedAt) return false;
      const d = new Date(s.completedAt);
      return !isNaN(d.getTime()) && d >= weekStart && d <= now;
    });

    // 2. Member baru minggu ini (dari Tanggal Gabung di MemberData)
    const members = _getMembersAll_();
    const newMembersThisWeek = members.filter(function(m) {
      if (!m.joinDate) return false;
      const d = new Date(m.joinDate);
      return !isNaN(d.getTime()) && d >= weekStart && d <= now;
    });

    // 3. Konteks bulan berjalan: coach paling aktif & paket terlaris (reuse fungsi existing)
    const coachStats = _coachMonthlyStats_(now.getMonth() + 1, now.getFullYear());
    const packageStats = _packageTrendStats_(now.getMonth() + 1, now.getFullYear());
    const topCoach = coachStats.length > 0 ? coachStats[0] : null;
    const topPackage = packageStats.length > 0 ? packageStats[0] : null;

    const periodeLabel = Utilities.formatDate(weekStart, timeZone, "d MMM") + " - " + Utilities.formatDate(now, timeZone, "d MMM yyyy");

    // 4. Compose email (HTML sederhana, konsisten gaya sama sendDailyReminderEmail)
    let emailBody = `<h3>📊 Laporan Mingguan XNK Gym OS</h3>
      <p style="color:#666;">Periode: <b>${periodeLabel}</b></p>
      <ul style="line-height: 1.8;">
        <li>✅ <b>Sesi Selesai Minggu Ini:</b> ${completedThisWeek.length}</li>
        <li>🆕 <b>Member Baru Minggu Ini:</b> ${newMembersThisWeek.length}</li>
        <li>🏆 <b>Coach Paling Aktif Bulan Ini:</b> ${topCoach ? _escHtml_(topCoach.coachName) + ' (' + topCoach.totalSessions + ' sesi)' : '-'}</li>
        <li>📦 <b>Paket Terlaris Bulan Ini:</b> ${topPackage ? _escHtml_(topPackage.namaPaket) + ' (' + topPackage.count + 'x dipilih)' : '-'}</li>
      </ul>
      <p style="color:#999; font-size:12px;">Laporan otomatis, dikirim tiap Senin pagi. Buka Dashboard Admin untuk detail lengkap.</p>`;

    let pesanTelegram = `📊 <b>LAPORAN MINGGUAN</b> (${periodeLabel})\n\n` +
      `✅ Sesi Selesai: ${completedThisWeek.length}\n` +
      `🆕 Member Baru: ${newMembersThisWeek.length}\n` +
      `🏆 Coach Teraktif: ${topCoach ? _escHtml_(topCoach.coachName) + ' (' + topCoach.totalSessions + ' sesi)' : '-'}\n` +
      `📦 Paket Terlaris: ${topPackage ? _escHtml_(topPackage.namaPaket) + ' (' + topPackage.count + 'x)' : '-'}`;

    // 5. Kirim email
    logToSheet_(`Mencoba mengirim laporan mingguan ke ${emailTujuan}`, "INFO");
    _mailSend_({ to: emailTujuan, subject: "📊 Laporan Mingguan XNK Gym OS - " + periodeLabel, htmlBody: emailBody });
    logToSheet_("Laporan mingguan email berhasil terkirim", "SUCCESS");

    // 6. Kirim juga ke Telegram (dual-channel, konsisten sama pola reminder harian)
    try {
      kirimNotifTelegram_(pesanTelegram, { email: false, type: 'ringkasan' });
      logToSheet_("Laporan mingguan Telegram berhasil terkirim", "SUCCESS");
    } catch(e) {
      logToSheet_(`Laporan mingguan Telegram gagal terkirim: ${e.message}`, "ERROR");
    }

  } catch(errorUtama) {
    logToSheet_(`Error pada sendWeeklyReportEmail: ${errorUtama.message}`, "FATAL ERROR");
  }

  logToSheet_("Fungsi sendWeeklyReportEmail selesai", "INFO");
}

/**
 * Fungsi untuk mengirim pesan ke Telegram Admin
 * @param {string} pesan - Teks yang ingin dikirim
 */
function kirimNotifTelegram_(pesan, opts) {
  // Email coach (sama isi dengan Telegram) bila NOTIF_EMAIL_REMINDERS on/auto. opts.email === false = pemanggil sudah punya email sendiri.
  try { _notifEmailAlert_(pesan, opts); } catch (e) { Logger.log('Email pemberitahuan gagal: ' + e); }
  // Fase V (D13): coach di mesin baru menerima pemberitahuan yang sama sebagai push (mati tanpa NOTIF_PUSH_ALERTS).
  try { _notifPushAlert_(pesan, opts); } catch (e) { Logger.log('Push pemberitahuan gagal: ' + e); }
  // Fase AL Wave 3: juga masuk lonceng panel (30 hari), apa pun salurannya.
  try { _notifLogAlert_(pesan, opts); } catch (e) { Logger.log('Lonceng pemberitahuan gagal: ' + e); }
  // Token bot & chat ID admin disimpan di Script Properties (Project Settings),
  // BUKAN di kode: TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_IDS (dipisah koma).
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('TELEGRAM_ENABLED') === 'false') {
    Logger.log("Notif Telegram dilewati: dimatikan lewat Pengaturan.");
    return;
  }
  const tokenBot = props.getProperty('TELEGRAM_BOT_TOKEN');
  const chatIdAdmin = String(props.getProperty('TELEGRAM_CHAT_IDS') || '')
    .split(',').map(function(id) { return id.trim(); }).filter(String);
  if (!tokenBot || chatIdAdmin.length === 0) {
    Logger.log("Notif Telegram dilewati: TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_IDS belum diatur di Script Properties.");
    return;
  }
  
  const url = "https://api.telegram.org/bot" + tokenBot + "/sendMessage";
  
  // Lakukan perulangan (looping) untuk setiap ID di dalam array
  chatIdAdmin.forEach(function(id) {
    
    const payload = {
      "chat_id": id, // Gunakan 'id' satuan dari hasil perulangan
      "text": pesan,
      "parse_mode": "HTML" 
    };
    
    const options = {
      "method": "post",
      "contentType": "application/json",
      "payload": JSON.stringify(payload),
      "muteHttpExceptions": true
    };
    
    try {
      _quotaFetch_();
      UrlFetchApp.fetch(url, options);
    } catch(e) {
      Logger.log("Gagal kirim notif ke ID " + id + ": " + e);
    }
    
  });
}

// ==========================================
// FUNGSI UNTUK UJI COBA (JALANKAN FUNGSI INI)
// ==========================================
function testNotif() {
  requireOwner_();
  const teks = "🚨 <b>Ada Booking Baru!</b>\n\nNama: Budi\nJadwal: Senin, 10:00\nStatus: Menunggu Persetujuan.\n\nSilakan cek di Dashboard!";
  kirimNotifTelegram_(teks);
}

// #############################################################################
// 📁 07_PRICELIST — Manajemen Pricelist (Katalog Paket)
// #############################################################################

// Kategori paket TETAP (semuanya tampil sebagai tab di landing; `core` juga memicu pengingat makan).
const PACKAGE_CATEGORIES = [
  { id: 'student', label: 'Student', onLanding: true },
  { id: 'college', label: 'College', onLanding: true },
  { id: 'regular', label: 'Regular', onLanding: true },
  { id: 'premium', label: 'Premium', onLanding: true },
  { id: 'core', label: 'Core', onLanding: true }
];
const PRICELIST_HEADERS = ["ID", "Nama Paket", "Kategori", "Harga", "Jumlah Sesi", "Durasi", "Deskripsi", "Benefit", "Status Aktif", "Urutan", "Tipe", "Kapasitas", "Jadwal Kelas", "Kelas Privat", "Fitur Terkunci", "Jenis", "Konsultasi", "Bagian Dietisien"];
const PRICELIST_KEYS = ['id', 'nama', 'kategori', 'harga', 'sesi', 'durasi', 'deskripsi', 'benefit', 'aktif', 'urutan', 'tipe', 'kapasitas', 'jadwal', 'privat', 'kunci', 'jenis', 'konsultasi', 'bagian'];
const PACKAGE_MAX = { nama: 60, durasi: 40, deskripsi: 300, benefitItem: 60, benefitCount: 10, harga: 100000000, sesi: 200, kapasitas: 50, jadwal: 80 };
// Kolom opsional kelas (diurutkan setelah "Urutan"); ditambahkan idempoten di _ensurePriceListSchema_.
const PRICELIST_CLASS_COLS = [['tipe', 'Tipe'], ['kapasitas', 'Kapasitas'], ['jadwal', 'Jadwal Kelas'], ['privat', 'Kelas Privat'], ['kunci', 'Fitur Terkunci'], ['jenis', 'Jenis'], ['konsultasi', 'Konsultasi'], ['bagian', 'Bagian Dietisien']];

/**
 * Peta kolom PriceList berdasarkan NAMA header (bukan posisi), supaya menambah kolom tidak menggeser bacaan.
 * Kembalian: { kunci: indeks kolom 0-based }. Kalau nama header tidak dikenali, pakai posisi lama
 * (9 kolom, atau 8 kolom tanpa "Jumlah Sesi").
 */
function _priceListColumns_(headerRow) {
  const norm = function(v) { return String(v == null ? '' : v).trim().toLowerCase(); };
  const names = PRICELIST_HEADERS.map(norm);
  const idx = {};
  (headerRow || []).forEach(function(h, i) {
    const k = names.indexOf(norm(h));
    if (k !== -1 && idx[PRICELIST_KEYS[k]] === undefined) idx[PRICELIST_KEYS[k]] = i;
  });
  if (['id', 'nama', 'kategori', 'harga', 'aktif'].every(function(k) { return idx[k] !== undefined; })) return idx;
  const filled = (headerRow || []).filter(function(h) { return String(h == null ? '' : h).trim() !== ''; }).length;
  return filled >= 9
    ? { id: 0, nama: 1, kategori: 2, harga: 3, sesi: 4, durasi: 5, deskripsi: 6, benefit: 7, aktif: 8 }
    : { id: 0, nama: 1, kategori: 2, harga: 3, durasi: 4, deskripsi: 5, benefit: 6, aktif: 7 };
}

function _priceListSheetAndColumns_() {
  const sheet = getOrCreateSheet_('PriceList', PRICELIST_HEADERS);
  const header = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
  return { sheet: sheet, idx: _priceListColumns_(header), header: header };
}

/** Sama dengan di atas, tapi melengkapi kolom "Jumlah Sesi" dan "Urutan" bila belum ada. Idempoten; panggil di dalam lock. */
function _ensurePriceListSchema_() {
  const ctx = _priceListSheetAndColumns_();
  const named = _priceListNamedColumns_(ctx.header);
  if (!named) throw new Error('Header sheet PriceList tidak dikenali. Pastikan baris pertama berisi: ' + PRICELIST_HEADERS.join(', ') + '.');
  const sheet = ctx.sheet;
  if (named.sesi === undefined) {
    sheet.insertColumnAfter(named.harga + 1);
    sheet.getRange(1, named.harga + 2).setValue('Jumlah Sesi');
    sheet.getRange(1, named.harga + 2).setFontWeight('bold');
  }
  let header = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
  let cols = _priceListNamedColumns_(header);
  if (cols.urutan === undefined) {
    const col = sheet.getLastColumn() + 1;
    sheet.getRange(1, col).setValue('Urutan');
    sheet.getRange(1, col).setFontWeight('bold');
    header = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
    cols = _priceListNamedColumns_(header);
    // Kolom baru: beri nomor urut sesuai urutan tampil sekarang, supaya paket baru masuk paling akhir (bukan paling depan).
    const perCat = {};
    _readPackages_(sheet, cols).forEach(function(p) {
      perCat[p.kategori] = (perCat[p.kategori] || 0) + 1;
      sheet.getRange(p._row, cols.urutan + 1).setValue(perCat[p.kategori]);
    });
  }
  // Kolom kelas (Tipe, Kapasitas, Jadwal Kelas, Kelas Privat): hanya ditambah di ujung kanan, baris lama dibiarkan kosong (= paket biasa).
  let added = false;
  PRICELIST_CLASS_COLS.forEach(function(c) {
    if (cols[c[0]] !== undefined) return;
    const col = sheet.getLastColumn() + 1;
    sheet.getRange(1, col).setValue(c[1]);
    sheet.getRange(1, col).setFontWeight('bold');
    cols[c[0]] = col - 1;
    added = true;
  });
  if (added) {
    header = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
    cols = _priceListNamedColumns_(header);
  }
  return { sheet: sheet, idx: cols };
}

/** Peta kolom hanya dari nama header; null kalau kolom inti tidak ada (tidak menebak posisi). */
function _priceListNamedColumns_(header) {
  const norm = function(v) { return String(v == null ? '' : v).trim().toLowerCase(); };
  const names = PRICELIST_HEADERS.map(norm);
  const idx = {};
  header.forEach(function(h, i) {
    const k = names.indexOf(norm(h));
    if (k !== -1 && idx[PRICELIST_KEYS[k]] === undefined) idx[PRICELIST_KEYS[k]] = i;
  });
  return ['id', 'nama', 'kategori', 'harga', 'aktif'].every(function(k) { return idx[k] !== undefined; }) ? idx : null;
}

function _plCell_(row, idx, key) { return idx[key] === undefined ? '' : row[idx[key]]; }

/** Semua paket (aktif & nonaktif) dalam urutan tampil: kategori menurut kemunculan pertama, lalu Urutan, lalu baris sheet. */
function _readPackages_(sheet, idx) {
  const data = sheet.getDataRange().getValues();
  const list = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const id = String(sanitizeValue(_plCell_(row, idx, 'id')) || '').trim();
    if (!id) continue;
    const ur = _plCell_(row, idx, 'urutan');
    const sesi = sanitizeValue(_plCell_(row, idx, 'sesi'));
    const aktifRaw = _plCell_(row, idx, 'aktif');
    list.push({
      _row: i + 1,
      id: id,
      namaPaket: sanitizeValue(_plCell_(row, idx, 'nama')),
      kategori: sanitizeValue(_plCell_(row, idx, 'kategori')).toLowerCase().trim(),
      harga: parseFloat(_plCell_(row, idx, 'harga')) || 0,
      jumlahSesi: sesi !== '' ? parseInt(sesi, 10) : '',
      durasi: sanitizeValue(_plCell_(row, idx, 'durasi')),
      deskripsi: sanitizeValue(_plCell_(row, idx, 'deskripsi')),
      benefit: sanitizeValue(_plCell_(row, idx, 'benefit')).split(',').map(function(b) { return b.trim(); }).filter(String),
      aktif: aktifRaw === true || String(aktifRaw).toUpperCase() === 'TRUE',
      urutan: ur === '' || isNaN(Number(ur)) ? '' : Number(ur),
      tipe: String(sanitizeValue(_plCell_(row, idx, 'tipe'))).toLowerCase().trim() === 'kelas' ? 'kelas' : 'paket',
      kapasitas: _kapasitasFrom_(_plCell_(row, idx, 'kapasitas')),
      jadwal: String(sanitizeValue(_plCell_(row, idx, 'jadwal'))).trim(),
      privat: _truthyCell_(_plCell_(row, idx, 'privat')),
      kunci: _lockList_(_plCell_(row, idx, 'kunci')),   // Fase AH: kunci bawaan untuk klien baru
      jenis: _pkzJenis_(_plCell_(row, idx, 'jenis')),   // Fase AT: '' latihan, 'gizi', 'keduanya' (PaketGizi.gs)
      konsultasi: Math.max(0, parseInt(sanitizeValue(_plCell_(row, idx, 'konsultasi')), 10) || 0),   // jumlah konsultasi paket 'keduanya' (paket gizi memakai Jumlah Sesi)
      bagian: Math.max(0, parseInt(sanitizeValue(_plCell_(row, idx, 'bagian')), 10) || 0)   // bagian dietisien, hanya untuk pemilik: jangan pernah masuk getPriceList
    });
  }
  const catRank = {};
  list.forEach(function(p) { if (catRank[p.kategori] === undefined) catRank[p.kategori] = Object.keys(catRank).length; });
  list.forEach(function(p, n) { p._n = n; });
  list.sort(function(a, b) {
    if (catRank[a.kategori] !== catRank[b.kategori]) return catRank[a.kategori] - catRank[b.kategori];
    const ua = a.urutan === '' ? Infinity : a.urutan, ub = b.urutan === '' ? Infinity : b.urutan;
    if (ua !== ub) return ua < ub ? -1 : 1;
    return a._n - b._n;
  });
  return list;
}

function _kapasitasFrom_(v) {
  const n = parseInt(sanitizeValue(v), 10);
  return n > 0 ? n : '';
}

function _truthyCell_(v) { return v === true || String(v).trim().toUpperCase() === 'TRUE'; }

/** Kursi terisi per paket: klien yang masih punya sisa sesi di paket itu (klien yang kuotanya habis melepas kursi). */
function _packageSeats_() {
  const seats = {};
  _memberValues_().data.slice(1).forEach(function(r) {
    const id = String(r[6] || '').trim();
    if (!id || String(r[0]).trim() === '') return;
    if ((parseInt(r[9], 10) || 0) >= (parseInt(r[8], 10) || 0)) return;
    seats[id] = (seats[id] || 0) + 1;
  });
  return seats;
}

function getPriceList() {
  const ctx = _priceListSheetAndColumns_();
  const list = _readPackages_(ctx.sheet, ctx.idx).filter(function(p) { return p.aktif && (!p.jenis || _giziOn_()); });
  const seats = list.some(function(p) { return p.tipe === 'kelas'; }) ? _packageSeats_() : {};
  const lockOn = _lockEnabled_();
  return list.map(function(p) {
    const out = {
      id: p.id, namaPaket: p.namaPaket, kategori: p.kategori, harga: p.harga, jumlahSesi: p.jumlahSesi,
      durasi: p.durasi, deskripsi: p.deskripsi, benefit: p.benefit.length ? p.benefit : [''], aktif: true
    };
    if (lockOn && p.kunci && p.kunci.length) out.locked = p.kunci.map(function(k) { return LOCK_LABEL[k]; });   // Fase AH: hanya label, tanpa data klien
    if (p.jenis) out.jenis = p.jenis;
    if (p.jenis === 'keduanya') out.konsultasi = p.konsultasi;
    if (p.tipe === 'kelas') {
      out.tipe = 'kelas';
      out.kapasitas = p.kapasitas;
      out.jadwal = p.jadwal;
      out.privat = p.privat;
      out.terisi = seats[p.id] || 0;
    }
    return out;
  });
}

/** Publik: paket aktif + kategori yang tampil di landing (urut tetap), untuk landing dan halaman /harga. */
function getPriceListPublicImpl_() {
  const cats = PACKAGE_CATEGORIES.filter(function(c) { return c.onLanding; }).map(function(c) { return { id: c.id, label: c.label }; });
  const ids = {};
  cats.forEach(function(c) { ids[c.id] = true; });
  const out = { categories: cats, packages: getPriceList().filter(function(p) { return ids[p.kategori]; }) };
  if (_giziOn_()) out.dietitians = _giziPublic_();   // Fase AT: pilihan dietisien untuk paket gizi
  return out;
}

// ── Pricelist: kelola dari panel (admin) ─────────────────────────────────────

function _packageUsage_() {
  const members = {}, log = {};
  _memberValues_().data.slice(1).forEach(function(r) {
    const id = String(r[6] || '').trim();
    if (id) members[id] = (members[id] || 0) + 1;
  });
  _membersLogValues_().slice(1).forEach(function(r) {
    const id = String(r[4] || '').trim();
    if (id) log[id] = (log[id] || 0) + 1;
  });
  return { members: members, log: log };
}

function _adminPackage_(p, usage) {
  return {
    id: p.id, namaPaket: p.namaPaket, kategori: p.kategori, harga: p.harga, jumlahSesi: p.jumlahSesi,
    durasi: p.durasi, deskripsi: p.deskripsi, benefit: p.benefit, aktif: p.aktif, urutan: p.urutan,
    tipe: p.tipe, kapasitas: p.kapasitas, jadwal: p.jadwal, privat: p.privat, kunci: p.kunci || [], jenis: p.jenis || '', konsultasi: p.konsultasi, bagian: p.bagian,
    usage: { activeMembers: usage.members[p.id] || 0, logEntries: usage.log[p.id] || 0 }
  };
}

/** Semua paket untuk halaman Pengaturan → Paket & Harga (nonaktif ikut, diurutkan setelah yang aktif di tiap kategori). */
function getPriceListAdmin(token) {
  requireAdmin_(token);
  const ctx = _priceListSheetAndColumns_();
  const usage = _packageUsage_();
  const list = _readPackages_(ctx.sheet, ctx.idx);
  const rank = {};
  list.forEach(function(p) { if (rank[p.kategori] === undefined) rank[p.kategori] = Object.keys(rank).length; });
  list.forEach(function(p, n) { p._m = n; });
  list.sort(function(a, b) {
    if (rank[a.kategori] !== rank[b.kategori]) return rank[a.kategori] - rank[b.kategori];
    if (a.aktif !== b.aktif) return a.aktif ? -1 : 1;
    return a._m - b._m;
  });
  return { categories: PACKAGE_CATEGORIES, packages: list.map(function(p) { return _adminPackage_(p, usage); }) };
}

function _wholeNumber_(v, min, max, msg) {
  const n = Number(v);
  if (v === '' || v == null || typeof v === 'boolean' || !Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) throw new Error(msg);
  return n;
}

function _validatePackage_(data, existing) {
  const nama = String(data.namaPaket == null ? '' : data.namaPaket).trim();
  if (!nama || nama.length > PACKAGE_MAX.nama) throw new Error('Nama paket wajib diisi (maksimal ' + PACKAGE_MAX.nama + ' karakter).');
  const kategori = String(data.kategori == null ? '' : data.kategori).trim().toLowerCase();
  const known = PACKAGE_CATEGORIES.some(function(c) { return c.id === kategori; });
  if (!known && !(existing && existing.kategori === kategori)) throw new Error('Kategori tidak dikenal. Pilih salah satu: ' + PACKAGE_CATEGORIES.map(function(c) { return c.id; }).join(', ') + '.');
  const harga = _wholeNumber_(data.harga, 0, PACKAGE_MAX.harga, 'Harga harus bilangan bulat Rupiah antara 0 dan 100.000.000.');
  const sesiRaw = data.jumlahSesi;
  const sesi = (sesiRaw === '' || sesiRaw == null) ? '' : _wholeNumber_(sesiRaw, 1, PACKAGE_MAX.sesi, 'Jumlah sesi harus bilangan bulat 1–' + PACKAGE_MAX.sesi + ', atau kosongkan untuk fleksibel.');
  const durasi = String(data.durasi == null ? '' : data.durasi).trim();
  if (durasi.length > PACKAGE_MAX.durasi) throw new Error('Durasi maksimal ' + PACKAGE_MAX.durasi + ' karakter.');
  const deskripsi = String(data.deskripsi == null ? '' : data.deskripsi).trim();
  if (deskripsi.length > PACKAGE_MAX.deskripsi) throw new Error('Deskripsi maksimal ' + PACKAGE_MAX.deskripsi + ' karakter.');
  const rawBenefit = Array.isArray(data.benefit) ? data.benefit : [];
  const benefit = rawBenefit.map(function(b) { return String(b == null ? '' : b).trim(); }).filter(String);
  if (benefit.length > PACKAGE_MAX.benefitCount) throw new Error('Benefit maksimal ' + PACKAGE_MAX.benefitCount + ' butir.');
  benefit.forEach(function(b) {
    if (b.length > PACKAGE_MAX.benefitItem) throw new Error('Setiap benefit maksimal ' + PACKAGE_MAX.benefitItem + ' karakter.');
    if (b.indexOf(',') !== -1) throw new Error('Benefit tidak boleh berisi koma.');
  });
  const tipe = String(data.tipe == null ? '' : data.tipe).trim().toLowerCase() === 'kelas' ? 'kelas' : 'paket';
  let kapasitas = '', jadwal = '', privat = false;
  if (tipe === 'kelas') {
    kapasitas = _wholeNumber_(data.kapasitas, 2, PACKAGE_MAX.kapasitas, 'Kapasitas kelas harus bilangan bulat 2–' + PACKAGE_MAX.kapasitas + '.');
    jadwal = String(data.jadwal == null ? '' : data.jadwal).trim();
    if (jadwal.length > PACKAGE_MAX.jadwal) throw new Error('Jadwal kelas maksimal ' + PACKAGE_MAX.jadwal + ' karakter.');
    privat = data.privat === true;
  }
  if (data.kunci != null && !Array.isArray(data.kunci)) throw new Error('Daftar kunci tidak valid.');
  const kunci = Object.prototype.hasOwnProperty.call(data, 'kunci') && data.kunci != null ? _lockList_(data.kunci) : (existing ? existing.kunci || [] : []);   // Fase AH: tanpa field = tidak berubah
  const jenis = Object.prototype.hasOwnProperty.call(data, 'jenis') && data.jenis != null ? _pkzJenis_(data.jenis) : (existing ? existing.jenis || '' : '');   // Fase AT: tanpa field = tidak berubah
  let konsultasi = 0, bagian = 0;
  if (jenis) {
    if (!_giziOn_()) throw new Error('Paket gizi belum aktif di akun ini.');
    if (tipe === 'kelas') throw new Error('Paket gizi tidak bisa jadi kelas.');
    const has = function(k) { return Object.prototype.hasOwnProperty.call(data, k) && data[k] != null; }, num = function(k) { return has(k) ? (data[k] === '' ? 0 : data[k]) : (existing ? existing[k] || 0 : 0); };
    konsultasi = jenis === 'keduanya' ? _wholeNumber_(num('konsultasi'), 0, PACKAGE_MAX.sesi, 'Jumlah konsultasi harus bilangan bulat 0–' + PACKAGE_MAX.sesi + '.') : 0;
    bagian = _wholeNumber_(num('bagian'), 0, PACKAGE_MAX.harga, 'Bagian dietisien harus bilangan bulat Rupiah.');
    if (bagian > harga) throw new Error('Bagian dietisien tidak boleh lebih dari harga paket.');
  }
  return { namaPaket: nama, kategori: kategori, harga: harga, jumlahSesi: sesi, durasi: durasi, deskripsi: deskripsi, benefit: benefit, tipe: tipe, kapasitas: kapasitas, jadwal: jadwal, privat: privat, kunci: kunci, jenis: jenis, konsultasi: konsultasi, bagian: bagian };
}

function _newPackageId_(taken) {
  const day = Utilities.formatDate(new Date(), _tz_(), 'yyyyMMdd');
  for (let n = 0; n < 50; n++) {
    const id = 'PKG-' + day + '-' + (Math.random().toString(36) + '0000').slice(2, 6).toUpperCase();
    if (!taken[id]) return id;
  }
  throw new Error('Gagal membuat ID paket. Coba lagi.');
}

function _withPriceListLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try { return fn(_ensurePriceListSchema_()); } finally { lock.releaseLock(); }
}

function _writePackageRow_(sheet, idx, rowNum, v) {
  const set = function(key, val) { if (idx[key] !== undefined) sheet.getRange(rowNum, idx[key] + 1).setValue(val); };
  set('nama', v.namaPaket); set('kategori', v.kategori); set('harga', v.harga); set('sesi', v.jumlahSesi);
  set('durasi', v.durasi); set('deskripsi', v.deskripsi); set('benefit', v.benefit.join(', '));
  set('tipe', v.tipe === 'kelas' ? 'kelas' : ''); set('kapasitas', v.kapasitas); set('jadwal', v.jadwal); set('privat', v.privat ? true : ''); set('kunci', (v.kunci || []).join(',')); set('jenis', v.jenis || ''); set('konsultasi', v.konsultasi || ''); set('bagian', v.bagian || '');
  if (v.aktif !== undefined) set('aktif', v.aktif);
  if (v.urutan !== undefined) set('urutan', v.urutan);
}

/** Tambah (tanpa data.id) atau ubah (dengan data.id) satu paket. Paket baru nonaktif kecuali data.aktif === true. */
function savePackageImpl_(token, data) {
  requireAdmin_(token);
  data = data || {};
  return _withPriceListLock_(function(ctx) {
    const list = _readPackages_(ctx.sheet, ctx.idx);
    const id = String(data.id == null ? '' : data.id).trim();
    const existing = id ? list.filter(function(p) { return p.id === id; })[0] : null;
    if (id && !existing) throw new Error('Paket tidak ditemukan. Muat ulang halaman.');
    const v = _validatePackage_(data, existing);
    let savedId = id;
    if (existing) {
      if (Object.prototype.hasOwnProperty.call(data, 'aktif')) v.aktif = !!data.aktif;
      if (v.kategori !== existing.kategori) v.urutan = _nextPackageOrder_(list, v.kategori);
      _writePackageRow_(ctx.sheet, ctx.idx, existing._row, v);
    } else {
      const taken = {};
      list.forEach(function(p) { taken[p.id] = true; });
      savedId = _newPackageId_(taken);
      const width = Math.max(ctx.sheet.getLastColumn(), Math.max.apply(null, Object.keys(ctx.idx).map(function(k) { return ctx.idx[k]; })) + 1);
      const row = [];
      for (let c = 0; c < width; c++) row.push('');
      row[ctx.idx.id] = savedId;
      _appendRow_(ctx.sheet, row);
      v.aktif = data.aktif === true;
      v.urutan = _nextPackageOrder_(list, v.kategori);
      _writePackageRow_(ctx.sheet, ctx.idx, ctx.sheet.getLastRow(), v);
    }
    const saved = _readPackages_(ctx.sheet, ctx.idx).filter(function(p) { return p.id === savedId; })[0];
    return _adminPackage_(saved, _packageUsage_());
  });
}

function _nextPackageOrder_(list, kategori) {
  let max = 0, count = 0;
  list.forEach(function(p) {
    if (p.kategori !== kategori) return;
    count++;
    if (p.urutan !== '' && p.urutan > max) max = p.urutan;
  });
  return Math.max(max, count) + 1;
}

function _findPackage_(ctx, id) {
  const pid = String(id == null ? '' : id).trim();
  const p = _readPackages_(ctx.sheet, ctx.idx).filter(function(x) { return x.id === pid; })[0];
  if (!p) throw new Error('Paket tidak ditemukan. Muat ulang halaman.');
  return p;
}

function setPackageActiveImpl_(token, id, aktif) {
  requireAdmin_(token);
  return _withPriceListLock_(function(ctx) {
    const p = _findPackage_(ctx, id);
    ctx.sheet.getRange(p._row, ctx.idx.aktif + 1).setValue(!!aktif);
    p.aktif = !!aktif;
    return _adminPackage_(p, _packageUsage_());
  });
}

/** Hapus permanen hanya kalau tidak ada klien aktif & tidak ada transaksi yang memakai paket ini. */
function deletePackage(token, id) {
  requireAdmin_(token);
  return _withPriceListLock_(function(ctx) {
    const p = _findPackage_(ctx, id);
    const u = _adminPackage_(p, _packageUsage_()).usage;
    if (u.activeMembers > 0 || u.logEntries > 0) {
      throw new Error('Paket dipakai ' + u.activeMembers + ' klien / ' + u.logEntries + ' transaksi. Nonaktifkan saja.');
    }
    ctx.sheet.deleteRow(p._row);
    return { status: 'success', id: p.id };
  });
}

/** Simpan urutan tampil satu kategori: `ids` dulu (sesuai urutan yang dikirim), sisanya menyusul. */
function reorderPackagesImpl_(token, category, ids) {
  requireAdmin_(token);
  const cat = String(category == null ? '' : category).trim().toLowerCase();
  if (!Array.isArray(ids)) throw new Error('Daftar urutan tidak valid.');
  return _withPriceListLock_(function(ctx) {
    const inCat = _readPackages_(ctx.sheet, ctx.idx).filter(function(p) { return p.kategori === cat; });
    const byId = {};
    inCat.forEach(function(p) { byId[p.id] = p; });
    const seen = {};
    const order = [];
    ids.forEach(function(raw) {
      const id = String(raw == null ? '' : raw).trim();
      if (!byId[id]) throw new Error('Paket ' + id + ' tidak ada di kategori ' + cat + '.');
      if (!seen[id]) { seen[id] = true; order.push(byId[id]); }
    });
    inCat.forEach(function(p) { if (!seen[p.id]) order.push(p); });
    order.forEach(function(p, n) { ctx.sheet.getRange(p._row, ctx.idx.urutan + 1).setValue(n + 1); });
    return { status: 'success', order: order.map(function(p) { return p.id; }) };
  });
}


// #############################################################################
// 📁 08_PROGRESS — Progres klien (berat, pinggang, foto) — Fase D1
// #############################################################################
// Sheet "Progress": satu baris per klien per tanggal (simpan kedua di hari yang sama = ubah).
// Sheet "ProgressPhotos": metadata foto; berkasnya di folder Drive PRIVAT "XNK Progress"
// (TIDAK PERNAH dibagikan lewat link). Foto hanya keluar lewat fungsi yang memeriksa token
// klien (fotonya sendiri) atau token admin.

const PROGRESS_HEADERS = ["ID", "Member ID", "Tanggal", "Berat (kg)", "Pinggang (cm)", "Dicatat Oleh", "Diubah Pada",
  "Lengan Kanan (cm)", "Lengan Kiri (cm)", "Perut (cm)", "Paha Kanan (cm)", "Paha Kiri (cm)", "Dada (cm)", "Pinggul (cm)"];
/** Ukuran badan yang dicatat: kunci, nama, satuan, kolom (1-based) di sheet Progress, batas. Kolom hanya ditambah di kanan. */
const PROGRESS_MEASURES = [
  { key: 'berat', label: 'Berat', short: 'Berat', unit: 'kg', col: 4, min: 20, max: 300 },
  { key: 'pinggang', label: 'Lingkar pinggang', short: 'Pinggang', unit: 'cm', col: 5, min: 30, max: 250 },
  { key: 'lenganKanan', label: 'Lingkar lengan kanan', short: 'Lengan kanan', unit: 'cm', col: 8, min: 10, max: 80 },
  { key: 'lenganKiri', label: 'Lingkar lengan kiri', short: 'Lengan kiri', unit: 'cm', col: 9, min: 10, max: 80 },
  { key: 'perut', label: 'Lingkar perut', short: 'Perut', unit: 'cm', col: 10, min: 30, max: 250 },
  { key: 'pahaKanan', label: 'Lingkar paha kanan', short: 'Paha kanan', unit: 'cm', col: 11, min: 20, max: 120 },
  { key: 'pahaKiri', label: 'Lingkar paha kiri', short: 'Paha kiri', unit: 'cm', col: 12, min: 20, max: 120 },
  { key: 'dada', label: 'Lingkar dada', short: 'Dada', unit: 'cm', col: 13, min: 40, max: 200 },
  // Fase AD (T-2401): pinggul jadi ukuran biasa (dulu hanya di Assessments kolom M). Batas sama dengan saveAssessment.
  { key: 'pinggul', label: 'Lingkar pinggul', short: 'Pinggul', unit: 'cm', col: 14, min: 40, max: 200 }
];
const PROGRESS_PHOTO_HEADERS = ["ID", "Member ID", "Tanggal", "Sisi", "File ID", "Dicatat Oleh"];
const PROGRESS_LIMITS = { beratMin: 20, beratMax: 300, pinggangMin: 30, pinggangMax: 250, photosPerMember: 60, backDaysClient: 7, entriesShown: 120 };
const PROGRESS_SIDES = ['depan', 'samping'];

function _progressSheet_() {
  const sheet = getOrCreateSheet_('Progress', PROGRESS_HEADERS);
  sheet.getRange('C:C').setNumberFormat('@');
  return sheet;
}

/** Sheet Progress lama hanya sampai kolom G: beri header kolom ukuran baru (hanya sel yang masih kosong). Idempotent. */
function _ensureProgressColumns_(sheet) {
  PROGRESS_MEASURES.forEach(function(m) {
    if (m.col <= 7) return;
    const cell = sheet.getRange(1, m.col);
    if (cell.getValue() === '') { cell.setValue(PROGRESS_HEADERS[m.col - 1]); cell.setFontWeight('bold'); }
  });
}

/** Murni: { key: nilai } dari data browser → { key: angka | '' } sudah divalidasi (lempar error Indonesia di luar batas). */
function _parseMeasures_(data) {
  const out = {};
  PROGRESS_MEASURES.forEach(function(m) { out[m.key] = _parseMeasure_(data ? data[m.key] : '', m.min, m.max, m.label, data && data.u === 'lb' && m.unit === 'kg' ? 2 : 1); });
  return out;
}
function _progressPhotosSheet_() {
  const sheet = getOrCreateSheet_('ProgressPhotos', PROGRESS_PHOTO_HEADERS);
  sheet.getRange('C:C').setNumberFormat('@');
  return sheet;
}

function _todayWib_(now) { return Utilities.formatDate(now || new Date(), _tz_(), 'yyyy-MM-dd'); }
function _addDaysIso_(iso, days) {
  const p = String(iso).split('-');
  const d = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10) + days));
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}

/** Murni: nilai ukur → angka 1 desimal, '' kalau kosong; lempar error Indonesia kalau di luar batas. */
function _parseMeasure_(v, min, max, label, dec) {
  if (v === '' || v == null) return '';
  const n = Number(String(v).replace(',', '.'));
  if (typeof v === 'boolean' || !isFinite(n) || n < min || n > max) throw new Error(label + ' harus angka antara ' + min + ' dan ' + max + '.');
  // Fase AM (W7): dec = 2 untuk berat yang diketik dalam lb (disimpan kg), supaya kembali tampil sama; lainnya 0,1.
  return dec === 2 ? Math.round(n * 100) / 100 : Math.round(n * 10) / 10;
}

/** Murni: tanggal 'YYYY-MM-DD' valid dan tidak di masa depan; batasan mundur (hari) opsional. */
function _validProgressDate_(iso, today, maxBackDays) {
  const t = String(iso == null || iso === '' ? today : iso).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || _addDaysIso_(t, 0) !== t) throw new Error('Tanggal tidak valid.');
  if (t > today) throw new Error('Tanggal tidak boleh di masa depan.');
  if (maxBackDays != null && t < _addDaysIso_(today, -maxBackDays)) throw new Error('Klien hanya bisa mencatat sampai ' + maxBackDays + ' hari ke belakang.');
  return t;
}

function _readProgress_(memberId) {
  const id = String(memberId).trim();
  const out = [];
  _progressSheet_().getDataRange().getValues().slice(1).forEach(function(r) {
    if (String(r[1]).trim() !== id || !r[0]) return;
    const e = { id: String(r[0]), tanggal: _isoDateCell_(r[2]), oleh: String(r[5] || 'klien') };
    PROGRESS_MEASURES.forEach(function(m) { const v = r[m.col - 1]; e[m.key] = (v === '' || v == null) ? '' : Number(v); });
    out.push(e);
  });
  out.sort(function(a, b) { return a.tanggal < b.tanggal ? -1 : (a.tanggal > b.tanggal ? 1 : 0); });
  return out;
}

function _readProgressPhotos_(memberId) {
  const id = String(memberId).trim();
  const out = [];
  _progressPhotosSheet_().getDataRange().getValues().slice(1).forEach(function(r) {
    if (String(r[1]).trim() !== id || !r[0]) return;
    out.push({ id: String(r[0]), tanggal: _isoDateCell_(r[2]), sisi: String(r[3]), oleh: String(r[5] || 'klien') });
  });
  out.sort(function(a, b) { return a.tanggal < b.tanggal ? 1 : (a.tanggal > b.tanggal ? -1 : 0); });   // terbaru dulu
  return out;
}

/** Murni: perubahan sejak catatan pertama untuk satu ukuran ('berat' | 'pinggang'). null kalau belum ada data. */
function _measureChange_(entries, key) {
  const pts = entries.filter(function(e) { return e[key] !== ''; });
  if (!pts.length) return null;
  const first = pts[0], last = pts[pts.length - 1];
  return { first: { tanggal: first.tanggal, nilai: first[key] }, last: { tanggal: last.tanggal, nilai: last[key] },
           change: Math.round((last[key] - first[key]) * 10) / 10, count: pts.length };
}

function _progressPayload_(memberId, row) {
  const all = _readProgress_(memberId);
  if (!row) { const f = _findMemberRow_(function(r) { return String(r[0]).trim() === String(memberId).trim(); }); row = f && f.row; }
  const info = _streakInfo_(memberId);
  return {
    entries: all.slice(-PROGRESS_LIMITS.entriesShown),
    photos: _readProgressPhotos_(memberId),
    summary: PROGRESS_MEASURES.reduce(function(o, m) { o[m.key] = _measureChange_(all, m.key); return o; }, {}),
    measures: PROGRESS_MEASURES.map(function(m) { return { key: m.key, label: m.label, short: m.short, unit: m.unit, min: m.min, max: m.max }; }),
    komposisi: _kompFor_(row, all),   // Fase AU: lemak, otot, air, visceral; null = paket coach belum punya
    streak: info.streak, bestStreak: info.bestStreak, completed: info.completed, badges: info.badges
  };
}

/** Simpan/ubah catatan (satu baris per klien per tanggal). Nilai kosong tidak menimpa nilai lama. */
function _saveMeasurement_(memberId, tanggal, vals, oleh) {
  vals = vals || {};
  if (!PROGRESS_MEASURES.some(function(m) { return vals[m.key] !== '' && vals[m.key] != null; })) throw new Error('Isi minimal satu ukuran (berat atau lingkar badan).');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const sheet = _progressSheet_();
    _ensureProgressColumns_(sheet);
    const data = sheet.getDataRange().getValues();
    const now = new Date().toISOString();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][1]).trim() === String(memberId).trim() && _isoDateCell_(data[i][2]) === tanggal) {
        PROGRESS_MEASURES.forEach(function(m) { if (vals[m.key] !== '' && vals[m.key] != null) sheet.getRange(i + 1, m.col).setValue(vals[m.key]); });
        sheet.getRange(i + 1, 6).setValue(oleh);
        sheet.getRange(i + 1, 7).setValue(now);
        return { id: String(data[i][0]), tanggal: tanggal, updated: true };
      }
    }
    const id = 'PRG-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
    const row = [id, String(memberId).trim(), tanggal, '', '', oleh, now, '', '', '', '', '', '', ''];
    PROGRESS_MEASURES.forEach(function(m) { if (vals[m.key] != null) row[m.col - 1] = vals[m.key]; });
    _appendRow_(sheet, row);
    return { id: id, tanggal: tanggal, updated: false };
  } finally {
    lock.releaseLock();
  }
}

/** Ukuran biasa + komposisi tubuh (Fase AU) dari satu lembar. Semua diperiksa dulu, baru ditulis. */
function _saveMeasures_(memberId, tanggal, data, oleh) {
  const vals = _parseMeasures_(data), komp = _kompParseFor_(data.komposisi);
  if (komp) _kompCheckKg_(komp, vals.berat || _kompKgAt_(_readProgress_(memberId), tanggal));
  if (!komp || PROGRESS_MEASURES.some(function(m) { return vals[m.key] !== ''; })) _saveMeasurement_(memberId, tanggal, vals, oleh);
  if (komp) _kompSave_(memberId, tanggal, komp, oleh === 'klien' ? 'klien' : _scopeGizi_() ? 'dietisien' : 'coach');
}

function _deleteMeasurement_(id, memberIdOrNull) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const sheet = _progressSheet_();
    const data = sheet.getDataRange().getValues();
    const rid = String(id == null ? '' : id).trim();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== rid) continue;
      if (memberIdOrNull !== null && String(data[i][1]).trim() !== String(memberIdOrNull).trim()) break;   // bukan milik klien ini
      sheet.deleteRow(i + 1);
      return { status: 'success', id: rid };
    }
    throw new Error('Catatan tidak ditemukan.');
  } finally {
    lock.releaseLock();
  }
}

// ── Streak & badge (D2) ─────────────────────────────────────────────────────
// Streak = minggu berurutan (Senin–Minggu, WIB) dengan minimal 1 sesi selesai. Minggu berjalan tidak
// memutus streak sebelum minggunya berakhir. Badge dihitung, bukan disimpan; badge yang sudah diraih
// tidak pernah hilang karena dihitung dari total sesi dan streak TERBAIK.

const MEMBER_BADGE_SEEN_COL = 17;   // Kolom Q "Badge Terlihat"
const MEMBER_BADGE_SEEN_HEADER = 'Badge Terlihat';
const BADGE_DEFS = [
  { id: 'sesi-10', kind: 'sesi', need: 10, label: '10 sesi' },
  { id: 'sesi-25', kind: 'sesi', need: 25, label: '25 sesi' },
  { id: 'sesi-50', kind: 'sesi', need: 50, label: '50 sesi' },
  { id: 'sesi-100', kind: 'sesi', need: 100, label: '100 sesi' },
  { id: 'streak-4', kind: 'streak', need: 4, label: '4 minggu berturut-turut' },
  { id: 'streak-8', kind: 'streak', need: 8, label: '8 minggu berturut-turut' },
  { id: 'streak-12', kind: 'streak', need: 12, label: '12 minggu berturut-turut' },
  // Dari catatan latihan per set (Fase L4): hari yang dicatat dan jumlah rekor pribadi (estimasi 1RM naik).
  { id: 'catat-5', kind: 'catat', need: 5, label: '5 hari latihan dicatat' },
  { id: 'catat-20', kind: 'catat', need: 20, label: '20 hari latihan dicatat' },
  { id: 'pr-1', kind: 'pr', need: 1, label: 'Rekor pribadi pertama' },
  { id: 'pr-10', kind: 'pr', need: 10, label: '10 rekor pribadi' }
];

/** Murni: tanggal 'YYYY-MM-DD' → tanggal Senin di minggu itu. */
function _weekStart_(iso) {
  const p = String(iso).split('-');
  const dow = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10))).getUTCDay();   // 0 = Minggu
  return _addDaysIso_(iso, -((dow + 6) % 7));
}

/** Murni: dari jadwal → { weeks: {senin: true}, completed: jumlah sesi selesai } untuk satu klien. */
function _completedWeeks_(schedules, memberId) {
  const id = String(memberId).trim();
  const weeks = {};
  let completed = 0;
  (schedules || []).forEach(function(sc) {
    if (String(sc.memberId).trim() !== id || String(sc.status || '').toLowerCase() !== 'completed') return;
    const d = new Date(sc.start);
    if (isNaN(d.getTime())) return;
    weeks[_weekStart_(Utilities.formatDate(d, _tz_(), 'yyyy-MM-dd'))] = true;
    completed++;
  });
  return { weeks: weeks, completed: completed };
}

/** Murni: streak saat ini (minggu berurutan sampai hari ini). held (Fase AD1) = minggu cuti: tidak memutus, tidak menambah. */
function _streak_(weeks, todayIso, held) {
  held = held || {};
  const thisWeek = _weekStart_(todayIso);
  let n = 0, w = _addDaysIso_(thisWeek, -7), guard = 0;
  while ((weeks[w] || held[w]) && guard++ < 1000) { if (weeks[w]) n++; w = _addDaysIso_(w, -7); }
  if (weeks[thisWeek]) n++;
  return n;
}

/** Murni: streak terpanjang sepanjang riwayat. Minggu cuti (held) menjembatani tanpa menambah. */
function _bestStreak_(weeks, held) {
  held = held || {};
  const keys = Object.keys(Object.assign({}, held, weeks)).sort();
  let best = 0, run = 0, prev = null;
  keys.forEach(function(k) {
    if (!(prev !== null && _addDaysIso_(prev, 7) === k)) run = 0;
    if (weeks[k]) run++;
    if (run > best) best = run;
    prev = k;
  });
  return best;
}

/** Murni: daftar badge dengan status earned. */
function _badges_(completed, bestStreak, extra) {
  return BADGE_DEFS.map(function(b) {
    const have = b.kind === 'sesi' ? completed : (b.kind === 'streak' ? bestStreak : Number((extra && extra[b.kind]) || 0));
    return { id: b.id, kind: b.kind, need: b.need, label: b.label, earned: have >= b.need };
  });
}

function _streakInfo_(memberId) {
  const cw = _completedWeeks_(_getSchedulesAll_(), memberId);
  const today = _todayWib_();
  let held = {};
  try { held = _holdHeldWeeks_(_holdRows_(), memberId, today); } catch (e) { Logger.log('Cuti streak dilewati: ' + e); }   // Fase AD1
  const best = _bestStreak_(cw.weeks, held);
  return { streak: _streak_(cw.weeks, today, held), bestStreak: best, completed: cw.completed, badges: _badges_(cw.completed, best, _workoutBadgeStats_(memberId)) };
}

// ── Klien (token member; ID klien selalu dari token, bukan dari argumen) ────

const MONTHLY_CHALLENGE_DEFAULT = 8;   // sesi selesai per bulan; Script Property MONTHLY_CHALLENGE_SESSIONS menimpanya (1-31)

/** Murni: jumlah sesi selesai klien pada bulan WIB `month` ('YYYY-MM'). Waktu selesai dipakai bila ada, kalau tidak jam mulai. */
function _challengeDone_(schedules, memberId, month) {
  const id = String(memberId).trim();
  return (schedules || []).filter(function(s) {
    if (String(s.memberId).trim() !== id || String(s.status || '').toLowerCase() !== 'completed') return false;
    const t = new Date(s.completedAt || s.start);
    return !isNaN(t.getTime()) && Utilities.formatDate(t, _tz_(), 'yyyy-MM') === month;
  }).length;
}

/** Tantangan bulan ini: { target, done, month }. Dihitung di server dari sesi selesai; tidak ada data baru. */
function _monthlyChallenge_(memberId) {
  const month = _todayWib_().slice(0, 7);
  const base = Math.max(1, Math.min(31, Math.floor(_numProp_('MONTHLY_CHALLENGE_SESSIONS', MONTHLY_CHALLENGE_DEFAULT))));
  const out = { target: base, done: _challengeDone_(_getSchedulesAll_(), memberId, month), month: month };
  // Fase AD1: target ikut mengecil sebanyak hari yang ditahan bulan ini; disembunyikan bila kurang dari 7 hari tersisa.
  try {
    const hd = _holdDaysInMonth_(_holdRows_(), memberId, month);
    if (hd.held) {
      const free = hd.days - hd.held;
      out.target = Math.max(1, Math.ceil(base * free / hd.days));
      out.held = hd.held;
      if (free < 7) out.hidden = true;
    }
  } catch (e) { Logger.log('Cuti tantangan dilewati: ' + e); }
  return out;
}

/** Payload klien + badge yang sudah diraih tapi belum pernah dirayakan (kolom Q). */
function _myPayload_(row) {
  const memberId = String(row[0]).trim();
  const p = _progressPayload_(memberId, row);
  const ch = _monthlyChallenge_(memberId);
  p.challenge = ch && ch.hidden ? null : ch;   // Fase AD1: bulan yang hampir seluruhnya cuti tidak punya tantangan
  const seen = _rmdOffFrom_(row[MEMBER_BADGE_SEEN_COL - 1]);
  p.newBadges = p.badges.filter(function(b) { return b.earned && seen.indexOf(b.id) === -1; }).map(function(b) { return b.id; });
  return p;
}

function _myPayloadFor_(memberId) {
  const found = _findMemberRow_(function(r) { return String(r[0]).trim() === String(memberId).trim(); });
  return found ? _myPayload_(found.row) : _progressPayload_(memberId);
}

function getMyProgress(memberToken) {
  return _myPayload_(requireMember_(memberToken).row);
}

/** Tandai badge sudah dirayakan supaya tidak muncul lagi. Hanya badge yang benar-benar sudah diraih. */
function markBadgesSeen(memberToken, ids) {
  const row = requireMember_(memberToken).row;
  const memberId = String(row[0]).trim();
  const earned = _streakInfo_(memberId).badges.filter(function(b) { return b.earned; }).map(function(b) { return b.id; });
  const want = (Array.isArray(ids) ? ids : []).map(function(x) { return String(x).trim(); }).filter(function(x) { return earned.indexOf(x) !== -1; });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const sheet = _getMemberDataSheet_();
    const head = sheet.getRange(1, MEMBER_BADGE_SEEN_COL);
    if (head.getValue() === '') { head.setValue(MEMBER_BADGE_SEEN_HEADER); head.setFontWeight('bold'); }
    else if (head.getValue() !== MEMBER_BADGE_SEEN_HEADER) throw new Error('Kolom Q di MemberData sudah dipakai untuk hal lain. Kosongkan/ganti dulu.');
    const ids2 = sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues();
    for (let i = 1; i < ids2.length; i++) {
      if (String(ids2[i][0]).trim() !== memberId) continue;
      const cell = sheet.getRange(i + 1, MEMBER_BADGE_SEEN_COL);
      const cur = _rmdOffFrom_(cell.getValue());
      want.forEach(function(b) { if (cur.indexOf(b) === -1) cur.push(b); });
      cell.setValue(cur.join(','));
      row[MEMBER_BADGE_SEEN_COL - 1] = cur.join(',');
      break;
    }
  } finally {
    lock.releaseLock();
  }
  return _myPayload_(row);   // hanya tanda badge sudah dirayakan; tidak menaikkan versi data
}

function saveMyMeasurement(memberToken, data) {
  const memberId = String(requireMember_(memberToken).row[0]).trim();
  data = data || {};
  const today = _todayWib_();
  const tanggal = _validProgressDate_(data.tanggal, today, data.cid ? OFFLINE_BACK_DAYS : PROGRESS_LIMITS.backDaysClient);
  const tr = _traceStart_();   // W6b: tulis vs menyusun jawaban
  _tp_(tr, 'write', function () { _saveMeasures_(memberId, tanggal, data, 'klien'); });
  const out = _tp_(tr, 'reply', function () { return _myPayloadFor_(memberId); });
  _traceEnd_(tr, 'saveMyMeasurement');
  return _bumpAfter_(memberId, out);
}

function deleteMyMeasurement(memberToken, id) {
  const memberId = String(requireMember_(memberToken).row[0]).trim();
  _deleteMeasurement_(id, memberId);
  return _bumpAfter_(memberId, _myPayloadFor_(memberId));
}

/** Folder Drive privat untuk foto progres. TIDAK ada setSharing di mana pun untuk folder/berkas ini. */
function _progressFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('PROGRESS_PHOTO_FOLDER_ID');
  if (savedId) {
    try { return DriveApp.getFolderById(savedId); } catch (e) { /* folder hilang: buat baru di bawah */ }
  }
  const folder = DriveApp.createFolder('XNK Progress');
  props.setProperty('PROGRESS_PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

function uploadMyProgressPhoto(memberToken, base64Data, mimeType, sisi) {
  const memberId = String(requireMember_(memberToken).row[0]).trim();
  const side = String(sisi == null ? '' : sisi).trim().toLowerCase();
  if (PROGRESS_SIDES.indexOf(side) === -1) throw new Error('Pilih foto depan atau samping.');
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(String(mimeType)) === -1) throw new Error('Foto harus berupa JPG, PNG, atau WEBP.');
  if (typeof base64Data !== 'string' || !base64Data || base64Data.length > 7000000) throw new Error('Ukuran foto maksimal 5 MB.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    if (_readProgressPhotos_(memberId).length >= PROGRESS_LIMITS.photosPerMember) {
      throw new Error('Maksimal ' + PROGRESS_LIMITS.photosPerMember + ' foto. Hapus foto lama dulu.');
    }
    const tanggal = _todayWib_();
    const ext = mimeType === 'image/png' ? 'png' : (mimeType === 'image/webp' ? 'webp' : 'jpg');
    const blob = Utilities.newBlob(Utilities.base64Decode(base64Data), mimeType, 'PRG_' + memberId + '_' + tanggal + '_' + side + '.' + ext);
    const file = _progressFolder_().createFile(blob);     // sengaja tanpa setSharing: berkas tetap privat
    const id = 'PHT-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
    _appendRow_(_progressPhotosSheet_(), [id, memberId, tanggal, side, file.getId(), 'klien']);
  } finally {
    lock.releaseLock();
  }
  return _bumpAfter_(memberId, _myPayloadFor_(memberId));
}

function _photoDataUrl_(fileId) {
  const blob = DriveApp.getFileById(fileId).getBlob();
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

function _findPhotoRow_(photoId) {
  const rid = String(photoId == null ? '' : photoId).trim();
  const data = _progressPhotosSheet_().getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === rid) return { rowNum: i + 1, memberId: String(data[i][1]).trim(), fileId: String(data[i][4]) };
  }
  return null;
}

function getMyProgressPhoto(memberToken, photoId) {
  const memberId = String(requireMember_(memberToken).row[0]).trim();
  const p = _findPhotoRow_(photoId);
  if (!p || p.memberId !== memberId) throw new Error('Foto tidak ditemukan.');
  return { id: String(photoId), dataUrl: _photoDataUrl_(p.fileId) };
}

function deleteMyProgressPhoto(memberToken, photoId) {
  const memberId = String(requireMember_(memberToken).row[0]).trim();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const p = _findPhotoRow_(photoId);
    if (!p || p.memberId !== memberId) throw new Error('Foto tidak ditemukan.');
    try { DriveApp.getFileById(p.fileId).setTrashed(true); } catch (e) { Logger.log('Foto progres sudah tidak ada di Drive: ' + e); }
    _progressPhotosSheet_().deleteRow(p.rowNum);
  } finally {
    lock.releaseLock();
  }
  return _bumpAfter_(memberId, _myPayloadFor_(memberId));
}

// ── Admin / coach ───────────────────────────────────────────────────────────

function getMemberProgress(token, memberId) {
  requireAdmin_(token);
  return _progressPayload_(memberId);
}

function saveMemberMeasurement(token, memberId, data) {
  requireAdmin_(token);
  data = data || {};
  const id = String(memberId == null ? '' : memberId).trim();
  if (!_findMemberRow_(function(row) { return String(row[0]).trim() === id; })) throw new Error('Klien tidak ditemukan.');
  const tanggal = _validProgressDate_(data.tanggal, _todayWib_(), null);
  _saveMeasures_(id, tanggal, data, 'coach');
  return _bumpAfter_(id, _progressPayload_(id));
}

function deleteMemberMeasurement(token, id) {
  requireAdmin_(token);
  const sheetRow = (function() {
    const rid = String(id == null ? '' : id).trim();
    const data = _progressSheet_().getDataRange().getValues();
    for (let i = 1; i < data.length; i++) if (String(data[i][0]) === rid) return String(data[i][1]).trim();
    return null;
  })();
  if (sheetRow === null) throw new Error('Catatan tidak ditemukan.');
  _deleteMeasurement_(id, null);
  return _bumpAfter_(sheetRow, _progressPayload_(sheetRow));
}

function getMemberProgressPhoto(token, photoId) {
  requireAdmin_(token);
  const p = _findPhotoRow_(photoId);
  if (!p) throw new Error('Foto tidak ditemukan.');
  return { id: String(photoId), dataUrl: _photoDataUrl_(p.fileId) };
}


// #############################################################################
// 📁 09_RENEWAL — Permintaan perpanjang paket dari portal klien (Fase D3)
// #############################################################################
// Klien memilih paket di portal → permintaan tercatat (status "menunggu") + notif Telegram + WhatsApp ke
// coach. Setelah pembayaran diterima, admin menyetujui dengan satu ketukan: persis jalur "Perpanjang" di
// form Tambah Klien (kuota di-reset sesuai paket, transaksi dicatat dengan harga saat itu).

const RENEWAL_HEADERS = ["ID", "Member ID", "Paket ID", "Status", "Dibuat Pada", "Diputuskan Pada", "Harga", "Coach ID", "Paket Gizi ID", "Dietisien ID", "Harga Gizi"];
const RENEWAL_THROTTLE_SECONDS = 20;

function _renewalSheet_() {
  const sheet = getOrCreateSheet_('RenewalRequests', RENEWAL_HEADERS);
  // Kolom baru ditambahkan di ujung kanan untuk sheet lama (idempoten).
  if (sheet.getLastColumn() < RENEWAL_HEADERS.length || String(sheet.getRange(1, RENEWAL_HEADERS.length).getValue()).trim() === '') {
    sheet.getRange(1, 8, 1, RENEWAL_HEADERS.length - 7).setValues([RENEWAL_HEADERS.slice(7)]).setFontWeight('bold');
  }
  return sheet;
}

function _renewalFromRow_(r) {
  const out = { id: String(r[0]), memberId: String(r[1]).trim(), packageId: String(r[2]), status: String(r[3]), createdAt: String(r[4]), decidedAt: String(r[5] || ''), harga: Number(r[6]) || 0, coachId: String(r[7] || '').trim() };
  if (String(r[8] || '').trim()) { out.giziId = String(r[8]).trim(); out.dietitianId = String(r[9] || '').trim(); out.hargaGizi = Number(r[10]) || 0; }
  return out;
}

/** Klien: minta perpanjang. Satu permintaan terbuka per klien (yang baru membatalkan yang lama).
 *  gizi = {packageId, dietitianId}: paket gizi, sendiri (packageId kosong) atau bersama paket latihan. */
function requestRenewal(memberToken, packageId, coachId, gizi) {
  const row = requireMember_(memberToken).row;
  // Perpanjang boleh dengan coach lain (pemilik, 25 Des 2026): coach baru berlaku saat permintaan disetujui. Kosong = coach sekarang.
  const own = _ownCoach_(row), pair = _pkzPair_(packageId, gizi), pick = pair.pick, pid = pair.pid;
  const pickedCoachId = pick && !pid ? '' : _requireClientCoach_(String(coachId == null ? '' : coachId).trim() || (own ? own.id : ''));
  const swap = own && pickedCoachId && String(pickedCoachId) !== String(own.id) ? _coachById_(pickedCoachId) : null;
  const memberId = String(row[0]).trim();
  const pkg = pid ? getPriceList().find(function(p) { return String(p.id) === pid; }) : null;
  if (pkg && pkg.jenis === 'gizi') throw new Error('Muat ulang halaman, lalu pilih paket gizi dan dietisiennya lagi.');
  if (!pkg && (pid || !pick)) throw new Error('Paket tidak ditemukan atau sudah tidak aktif. Muat ulang halaman lalu pilih lagi.');
  if (!_throttle_('renewal_' + memberId, RENEWAL_THROTTLE_SECONDS)) throw new Error('Permintaan baru saja dikirim. Tunggu sebentar.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  let id;
  try {
    const sheet = _renewalSheet_();
    const data = sheet.getDataRange().getValues();
    const now = new Date().toISOString();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][1]).trim() === memberId && String(data[i][3]) === 'menunggu' && !_pkzRest_(_renewalFromRow_(data[i]))) {   // sisa gizi dari paket gabungan yang sudah ditagih tetap menunggu
        sheet.getRange(i + 1, 4).setValue('dibatalkan');
        sheet.getRange(i + 1, 6).setValue(now);
      }
    }
    id = 'REN-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
    _appendRow_(sheet, [id, memberId, pkg ? pkg.id : '', 'menunggu', now, '', pkg ? pkg.harga : 0, pickedCoachId].concat(pick ? [pick.pkg.id, pick.g.id, pick.harga] : ['', '', '']));
  } finally {
    lock.releaseLock();
  }
  const name = String(row[1] || '').trim(), what = [pkg ? pkg.namaPaket : '', pick ? pick.nama : ''].filter(String).join(' + '), cost = (pkg ? pkg.harga : 0) + (pick ? pick.harga : 0);
  try {
    kirimNotifTelegram_('🔁 <b>MINTA PERPANJANG PAKET</b>\n\n👤 <b>Klien:</b> ' + escapeHtmlTelegram(name) + '\n📦 <b>Paket:</b> ' + escapeHtmlTelegram(what) +
      ' (' + _formatRupiah_(cost) + ')' + (pick ? '\n🥗 ' + escapeHtmlTelegram(pick.g.name) : '') + (swap ? '\n🏋️ ' + escapeHtmlTelegram(own.name + ' ke ' + swap.name) : '') + '\n\nSetelah pembayaran diterima, setujui di panel: Dashboard → Minta perpanjang.', { memberId: memberId, type: 'perpanjangan', url: '/?buka=dashboard',
      push: { title: _notifFirst_(name) + ' minta perpanjang', body: what } });
  } catch (e) { Logger.log('Notif perpanjang gagal: ' + e); }
  _pushEvent_({ target: 'admin', kind: 'perpanjangan', slot: id, quiet: true, title: (_pushFirst_(name) || 'Klien') + ' minta perpanjang',
    body: _pushClip_(what + (swap ? ', dengan ' + swap.name : '') + '. Setujui di Dashboard.', 140), url: '/?buka=dashboard' });   // Fase X
  _bumpMember_(memberId);
  return {
    request: Object.assign({ id: id, status: 'menunggu', packageId: pkg ? pkg.id : '', packageName: pkg ? pkg.namaPaket : '', harga: pkg ? pkg.harga : 0 },
      pick ? { giziId: pick.pkg.id, giziName: pick.pkg.namaPaket, hargaGizi: pick.harga, dietitianId: pick.g.id, dietitianName: pick.g.name } : {}),
    text: 'Halo Coach, saya ' + name + '. Saya mau ' + (pick && !pkg ? 'ambil' : 'perpanjang') + ' paket ' + what + ' (' + _formatRupiah_(cost) + ').'
  };
}

/** Klien: permintaan perpanjang terbaru (untuk status di beranda). null kalau belum pernah. */
function _renewalFor_(row) {
  const memberId = String(row[0]).trim();
  let last = null;
  _renewalSheet_().getDataRange().getValues().slice(1).forEach(function(r) {
    if (!r[0] || String(r[1]).trim() !== memberId || String(r[3]) === 'dibatalkan') return;
    last = _renewalFromRow_(r);
  });
  if (!last) return null;
  const list = getPriceList(), nameOf = function(pid) { const p = list.find(function(x) { return String(x.id) === pid; }); return p ? p.namaPaket : ''; };
  last.packageName = nameOf(last.packageId);
  if (last.giziId) { last.giziName = nameOf(last.giziId); last.dietitianName = (_giziById_(last.dietitianId) || {}).name || ''; }
  return last;
}
function getMyRenewal(memberToken) { return _renewalFor_(requireMember_(memberToken).row); }

/** Admin: daftar permintaan, yang menunggu dulu. opts: { status, limit (bawaan 50, maks 200) }. */
function getRenewalRequests(token, opts) {
  requireAdmin_(token);
  opts = opts || {};
  const want = opts.status ? String(opts.status) : '';
  let limit = parseInt(opts.limit, 10);
  if (isNaN(limit) || limit < 1) limit = 50;
  if (limit > 200) limit = 200;
  const members = {};
  _memberValues_().data.slice(1).forEach(function(r) { if (r[0]) members[String(r[0]).trim()] = { name: String(r[1] || '').trim(), phone: String(r[2] || '').trim() }; });
  const scopeC = _scopeCoach_(), scopeIds = scopeC ? _scopeMemberIds_() : null;
  const pkgNames = {};
  const ctx = _priceListSheetAndColumns_();
  _readPackages_(ctx.sheet, ctx.idx).forEach(function(p) { pkgNames[p.id] = p.namaPaket; });
  const list = [];
  _sheetRowsMemo_('RenewalRequests').forEach(function(r) {
    if (!r[0]) return;
    const q = _renewalFromRow_(r);
    if (want ? q.status !== want : q.status === 'dibatalkan') return;
    if (scopeC && !(scopeIds[String(q.memberId)] || String(q.coachId || '') === scopeC)) return;   // Fase AE
    const m = members[q.memberId] || { name: 'Klien dihapus', phone: '' };
    q.name = m.name; q.phone = m.phone; q.packageName = q.packageId || !q.giziId ? pkgNames[q.packageId] || '(paket dihapus)' : '';
    if (q.giziId) { q.giziName = pkgNames[q.giziId] || '(paket dihapus)'; q.dietitianName = (_giziById_(q.dietitianId) || {}).name || ''; }
    q._n = list.length;
    list.push(q);
  });
  list.sort(function(a, b) {
    if ((a.status === 'menunggu') !== (b.status === 'menunggu')) return a.status === 'menunggu' ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return b._n - a._n;   // sama persis: baris yang lebih baru dulu
  });
  return list.slice(0, limit).map(function(q) { delete q._n; return q; });
}

/**
 * Admin: setujui atau tolak. Setuju = jalur Perpanjang di form Tambah Klien (kuota di-reset sesuai paket,
 * transaksi + harga dicatat). Hanya bisa diputuskan sekali; kalau perpanjangan gagal, status kembali "menunggu".
 */
function decideRenewal(token, id, approve) {
  requireAdmin_(token);
  const rid = String(id == null ? '' : id).trim();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  let req, rowNum;
  try {
    const sheet = _renewalSheet_();
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== rid) continue;
      req = _renewalFromRow_(data[i]); rowNum = i + 1;
      break;
    }
    if (!req) throw new Error('Permintaan tidak ditemukan.');
    if (req.status !== 'menunggu') throw new Error('Permintaan ini sudah diputuskan (' + req.status + ').');
    if (_scopeCoach_() && req.giziId) throw new Error('Permintaan ini berisi paket gizi. Hanya pemilik yang bisa menjawabnya.');
    if (_scopeCoach_() && _renewalSwaps_(req)) throw new Error('Perpanjangan ini sekaligus ganti coach. Hanya pemilik yang bisa menjawabnya.');
    sheet.getRange(rowNum, 4).setValue(approve ? 'disetujui' : 'ditolak');
    sheet.getRange(rowNum, 6).setValue(new Date().toISOString());
  } finally {
    lock.releaseLock();
  }
  if (!approve) return _bumpAfter_(req.memberId, { status: 'ditolak', id: rid });
  // Di luar lock: _addMemberInternal_ memakai lock yang sama.
  let gymDone = false;
  try {
    const found = _findMemberRow_(function(r) { return String(r[0]).trim() === req.memberId; });
    if (!found) throw new Error('Klien sudah dihapus.');
    const pick = req.giziId ? _pkzPick_({ packageId: req.giziId, dietitianId: req.dietitianId }) : null;   // diperiksa sebelum apa pun ditulis
    if ((req.packageId || !pick) && !getPriceList().some(function(p) { return String(p.id) === req.packageId; })) {
      throw new Error('Paket sudah tidak aktif. Aktifkan paketnya dulu, atau tolak permintaan ini.');
    }
    const row = found.row;
    const res = pick && !req.packageId ? { packageName: '', totalSessions: 0 } : _addMemberInternal_({
      name: String(row[1] || ''), phone: String(row[2] || ''), goal: String(row[3] || ''),
      packageId: req.packageId, usedSessions: 0, coachId: _renewalCoachId_(req, row)
    }, { silent: true });
    gymDone = !!req.packageId;
    const giz = pick ? _pkzBuy_(req.memberId, pick) : null;
    _bumpMember_(req.memberId);
    if (req.packageId) _kabarRenewed_(req.memberId, res.totalSessions, row[1]);   // Fase AS
    if (giz) _pkzTell_(req.memberId, row[1], giz.sampai);
    // Fase AC: klien yang sudah diperbarui ikut dikirim, jadi panel langsung menampilkan paket barunya.
    const fresh = _findMemberRow_(function(r) { return String(r[0]).trim() === req.memberId; });
    return { status: 'disetujui', id: rid, packageName: [res.packageName, giz && giz.packageName !== res.packageName ? giz.packageName : ''].filter(String).join(' + '), totalSessions: res.totalSessions, member: fresh ? _giziProfile_(_memberPublicProfile_(fresh.row), _memberGiziOf_(fresh.row)) : null };
  } catch (e) {
    const l2 = LockService.getScriptLock();
    if (l2.tryLock(10000)) {
      try {
        const sheet = _renewalSheet_();
        sheet.getRange(rowNum, 4).setValue('menunggu');
        sheet.getRange(rowNum, 6).setValue('');
        if (gymDone && req.giziId) sheet.getRange(rowNum, 3).setValue('');   // paket latihan sudah masuk: sisa permintaan hanya paket gizi, tidak bisa tercatat dua kali
      } finally { l2.releaseLock(); }
    }
    throw new Error(e.message.replace(/^Gagal menyimpan klien: /, ''));
  }
}

// #############################################################################
// 📁 07B_LANDING_STATS — Statistik & Testimoni Real untuk Landing Page
// #############################################################################
//
// Sumber data: spreadsheet TERPISAH "Evaluasi & Testimoni Sesi Personal Training"
// (Google Form response sheet), BUKAN spreadsheet utama XNK_Personal_Trainer.
// Kolom sheet (header baris 1):
//   A Timestamp | B Email | C Nama Lengkap | D Jumlah Sesi Selesai |
//   E Motivasi(1-5) | F Keselamatan(1-5) | G Kepuasan Program(1-5) |
//   H Komunikasi(1-5) | I Profesionalisme(1-5) | J Intensitas | K Progres |
//   L Hal Disukai | M Kritik & Saran | N Saran Target | O Testimoni (cerita) |
//   P Consent Promosi ("Ya, boleh mencantumkan nama saya" / "Ya, tapi tolong
//     samarkan nama saya (Anonim)" / lainnya = tidak boleh dipakai)

const EVAL_SHEET_ID = '1tyEjraoYNXV8nEMNylT9xSUUpLiLHw7bpcWfiQ3J6Uo';

/**
 * Samarkan nama jadi "Nama Depan + Inisial Belakang" (mis. "Amalia Arumsari" -> "Amalia A."),
 * dipakai untuk testimoni yang consent-nya minta anonim.
 */
function _maskNamaTestimoni_(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Klien XNK';
  if (parts.length === 1) return parts[0];
  return parts[0] + ' ' + parts[parts.length - 1][0] + '.';
}

/**
 * Baca semua baris response evaluasi, kembalikan raw rows (dipakai bareng oleh
 * getLandingStats() dan getPublicTestimonials() supaya sheet cuma dibaca sekali per call).
 */
function _readEvaluasiRows_() {
  const ss = SpreadsheetApp.openById(EVAL_SHEET_ID);
  const sheet = ss.getSheets()[0];
  const data = sheet.getDataRange().getValues();
  return data.slice(1).filter(function(row) { return row[2]; }); // skip header & baris kosong (tanpa Nama Lengkap)
}

/**
 * Rata-rata 5 kolom rating (Motivasi, Keselamatan, Kepuasan, Komunikasi, Profesionalisme)
 * untuk satu baris response.
 */
function _avgRatingRow_(row) {
  const vals = [row[4], row[5], row[6], row[7], row[8]]
    .map(function(v) { return parseFloat(v); })
    .filter(function(v) { return !isNaN(v); });
  if (vals.length === 0) return null;
  return vals.reduce(function(a, b) { return a + b; }, 0) / vals.length;
}

// #############################################################################
// 📁 07_ANALYTICS — Peak Hour Heatmap (Dashboard Admin)
// #############################################################################

/**
 * Hitung distribusi jam booking (semua status, semua waktu) untuk ditampilkan
 * sebagai heatmap 7 hari x jam operasional di Dashboard Admin.
 *
 * Jam operasional:
 *   Senin–Sabtu : 06:00 - 21:00 (kolom jam 6..20, tiap booking dihitung di jam mulainya)
 *   Minggu      : 06:00 - 12:00 (kolom jam 6..11)
 *
 * Booking di luar jam operasional (data lama/anomali) tetap dihitung tapi
 * dikumpulkan di field "outsideHours" per hari, bukan dibuang diam-diam,
 * supaya total count di frontend tetap bisa dicocokkan kalau perlu.
 *
 * @returns {{days: Array, totalBookings: number}}
 *   days[i] = { key, label, hours: [{hour, count}], outsideHours: number }
 */
function getPeakHourData(token) {
  requireAdmin_(token);
  try {
    const DAY_CONFIG = [
      { key: 'mon', label: 'Senin',  jsDay: 1, startHour: 6, endHour: 21 },
      { key: 'tue', label: 'Selasa', jsDay: 2, startHour: 6, endHour: 21 },
      { key: 'wed', label: 'Rabu',   jsDay: 3, startHour: 6, endHour: 21 },
      { key: 'thu', label: 'Kamis',  jsDay: 4, startHour: 6, endHour: 21 },
      { key: 'fri', label: 'Jumat',  jsDay: 5, startHour: 6, endHour: 21 },
      { key: 'sat', label: 'Sabtu',  jsDay: 6, startHour: 6, endHour: 21 },
      { key: 'sun', label: 'Minggu', jsDay: 0, startHour: 6, endHour: 12 }
    ];

    // Inisialisasi struktur kosong dulu (supaya heatmap tetap render walau data 0)
    const dayMap = {}; // jsDay -> { config, counts: {hour: count}, outsideHours: 0 }
    DAY_CONFIG.forEach(function(cfg) {
      dayMap[cfg.jsDay] = { config: cfg, counts: {}, outsideHours: 0 };
      for (let h = cfg.startHour; h < cfg.endHour; h++) {
        dayMap[cfg.jsDay].counts[h] = 0;
      }
    });

    const schedules = _scopeSchedules_(_getSchedulesAll_()); // semua status ikut dihitung (coach: miliknya saja)
    let totalBookings = 0;

    schedules.forEach(function(sch) {
      if (!sch.start) return;
      const d = new Date(sch.start);
      if (isNaN(d.getTime())) return; // skip data corrupt/kosong

      const jsDay = d.getDay(); // 0=Minggu..6=Sabtu
      const hour = d.getHours();
      const bucket = dayMap[jsDay];
      if (!bucket) return;

      totalBookings++;

      if (hour >= bucket.config.startHour && hour < bucket.config.endHour) {
        bucket.counts[hour] = (bucket.counts[hour] || 0) + 1;
      } else {
        bucket.outsideHours++;
      }
    });

    const days = DAY_CONFIG.map(function(cfg) {
      const bucket = dayMap[cfg.jsDay];
      const hours = [];
      for (let h = cfg.startHour; h < cfg.endHour; h++) {
        hours.push({ hour: h, count: bucket.counts[h] || 0 });
      }
      return {
        key: cfg.key,
        label: cfg.label,
        hours: hours,
        outsideHours: bucket.outsideHours
      };
    });

    return { days: days, totalBookings: totalBookings };
  } catch (err) {
    Logger.log('getPeakHourData error: ' + err);
    // Fallback aman: jangan sampai dashboard error, return struktur kosong
    return { days: [], totalBookings: 0 };
  }
}

/**
 * Ringkasan performa tiap coach untuk bulan & tahun tertentu, dipakai di
 * Dashboard Bulanan (Admin): total sesi completed dan jumlah klien unik yang ditangani.
 *
 * Menggunakan kolom "Completed At" (waktu actual sesi ditandai selesai) sebagai acuan
 * bulan, BUKAN "Waktu Mulai" (tanggal booking) — supaya laporan bulan X mencerminkan
 * sesi yang benar-benar terjadi/selesai di bulan itu, bukan sekadar dijadwalkan di bulan itu.
 * Data lama (sebelum kolom ini ada) tidak akan punya Completed At, jadi otomatis
 * tidak ikut terhitung di laporan bulanan manapun — ini disengaja demi akurasi.
 *
 * @param {number} month - 1-12
 * @param {number} year - contoh 2026
 * @returns {Array<{coachId:string, coachName:string, totalSessions:number, uniqueClients:number}>}
 *          diurutkan dari totalSessions terbanyak
 */
function getCoachMonthlyStats(token, month, year) {
  requireAdmin_(token);
  return _coachMonthlyStats_(month, year);
}

function _coachMonthlyStats_(month, year) {
  try {
    const schedules = _scopeSchedules_(_getSchedulesAll_()); // sudah termasuk field completedAt (coach: miliknya saja)

    const statsMap = {}; // coachId -> { coachName, totalSessions, clientSet }

    schedules.forEach(function(sch) {
      if (String(sch.status).toLowerCase() !== 'completed') return;
      if (!sch.completedAt) return; // data lama tanpa timestamp, skip (lihat catatan di atas)

      const d = new Date(sch.completedAt);
      if (isNaN(d.getTime())) return;
      if ((d.getMonth() + 1) !== Number(month) || d.getFullYear() !== Number(year)) return;

      const coachId = sch.coachId || '_unassigned';
      const coachName = sch.coachName || 'Belum Ditugaskan';

      if (!statsMap[coachId]) {
        statsMap[coachId] = { coachId: coachId, coachName: coachName, totalSessions: 0, clientSet: {} };
      }
      statsMap[coachId].totalSessions++;
      if (sch.memberId) statsMap[coachId].clientSet[sch.memberId] = true;
    });

    const results = Object.keys(statsMap).map(function(coachId) {
      const entry = statsMap[coachId];
      return {
        coachId: entry.coachId,
        coachName: entry.coachName,
        totalSessions: entry.totalSessions,
        uniqueClients: Object.keys(entry.clientSet).length
      };
    });

    results.sort(function(a, b) { return b.totalSessions - a.totalSessions; });
    return results;
  } catch (err) {
    Logger.log('getCoachMonthlyStats error: ' + err);
    return [];
  }
}

/**
 * Ringkasan paket PT terlaris untuk bulan & tahun tertentu, dipakai di Dashboard
 * Bulanan (Admin): berapa kali tiap paket "dipilih" dalam transaksi (baik member
 * baru, perpanjangan, maupun ganti paket), diurutkan dari yang paling laku.
 *
 * Sumber data: sheet log transaksi "Members" (bukan MemberData), yang berisi SEMUA
 * riwayat transaksi member (append-only) — bukan cuma paket yang aktif sekarang.
 * Kolom "Tanggal" disimpan sebagai string "d/M/yyyy" (lihat _tulisLogTransaksiMember_),
 * jadi di-parse manual, bukan lewat Date object langsung dari sheet.
 *
 * @param {number} month - 1-12
 * @param {number} year - contoh 2026
 * @returns {Array<{paketId:string, namaPaket:string, count:number, totalSesi:number}>}
 *          diurutkan dari count terbanyak
 */
function getPackageTrendStats(token, month, year) {
  requireAdmin_(token);
  return _packageTrendStats_(month, year);
}

function _packageTrendStats_(month, year) {
  try {
    const sheet = _getMembersLogSheet_();
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return [];

    const statsMap = {}; // paketId -> { namaPaket, count, totalSesi }

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      const tanggalStr = String(row[2] || '').trim();
      const paketId = String(row[4] || '').trim();
      const namaPaket = String(row[5] || '').trim();
      const jumlahSesi = parseInt(row[6], 10) || 0;

      if (!paketId && !namaPaket) continue; // baris tanpa info paket (jaga-jaga data kotor)

      // Parse "d/M/yyyy" manual (bukan new Date(tanggalStr) supaya tidak salah locale)
      const parts = tanggalStr.split('/');
      if (parts.length !== 3) continue;
      const rowMonth = parseInt(parts[1], 10);
      const rowYear = parseInt(parts[2], 10);
      if (rowMonth !== Number(month) || rowYear !== Number(year)) continue;

      const key = paketId || namaPaket;
      if (!statsMap[key]) {
        statsMap[key] = { paketId: paketId, namaPaket: namaPaket || '(Tanpa Nama)', count: 0, totalSesi: 0 };
      }
      statsMap[key].count++;
      statsMap[key].totalSesi += jumlahSesi;
    }

    const results = Object.values(statsMap);
    results.sort(function(a, b) { return b.count - a.count; });
    return results;
  } catch (err) {
    Logger.log('getPackageTrendStats error: ' + err);
    return [];
  }
}

// Bagian PT dari harga paket: pendapatan = harga Price List × 65%.
const REVENUE_SHARE = 0.65;

/**
 * Estimasi pendapatan paket untuk dashboard admin: 65% (REVENUE_SHARE) dari jumlah
 * harga Price List setiap transaksi paket (klien baru & perpanjangan) di log
 * "Members" pada bulan itu. Harga diambil dari Price List SAAT INI (termasuk paket
 * nonaktif), jadi ini estimasi — harga lama yang sudah diubah tidak tersimpan di log.
 * `grossTotal` = jumlah harga penuh (100%), `total` = bagian 65%.
 * @returns {{total:number, grossTotal:number, share:number, count:number, byPackage:Array<{paketId:string, namaPaket:string, count:number, total:number, grossTotal:number}>}}
 */
function getRevenueSummary(token, month, year) {
  requireAdmin_(token);
  return _revenueSummary_(month, year);
}

function _allPackagePrices_() {
  const prices = { byId: {}, byName: {} };
  const ctx = _priceListSheetAndColumns_();
  _readPackages_(ctx.sheet, ctx.idx).forEach(function(p) {
    if (p.id) prices.byId[p.id] = p.harga;
    const name = String(p.namaPaket || '').trim().toLowerCase();
    if (name) prices.byName[name] = p.harga;
  });
  return prices;
}

function _revenueSummary_(month, year) {
  const result = { total: 0, grossTotal: 0, share: REVENUE_SHARE, count: 0, byPackage: [] };
  const log = _membersLogValues_();
  if (log.length <= 1) return result;
  const prices = _allPackagePrices_();
  const map = {};
  for (let i = 1; i < log.length; i++) {
    const row = log[i];
    const tgl = row[2];
    let m, y;
    if (tgl instanceof Date) { m = tgl.getMonth() + 1; y = tgl.getFullYear(); }
    else {
      const parts = String(tgl || '').trim().split('/');
      if (parts.length !== 3) continue;
      m = parseInt(parts[1], 10); y = parseInt(parts[2], 10);
    }
    if (m !== Number(month) || y !== Number(year)) continue;
    const paketId = String(row[4] || '').trim();
    const namaPaket = String(row[5] || '').trim();
    if (!paketId && !namaPaket) continue;
    const snap = parseFloat(row[MEMBERS_LOG_PRICE_COL - 1]);   // harga saat transaksi; kosong (data lama) = harga sekarang
    const harga = (row[MEMBERS_LOG_PRICE_COL - 1] !== '' && isFinite(snap)) ? snap
      : (prices.byId[paketId] !== undefined ? prices.byId[paketId] : (prices.byName[namaPaket.toLowerCase()] || 0));
    const key = paketId || namaPaket;
    if (!map[key]) map[key] = { paketId: paketId, namaPaket: namaPaket || '(Tanpa Nama)', count: 0, total: 0, grossTotal: 0 };
    map[key].count++;
    map[key].grossTotal += harga;
    result.count++;
    result.grossTotal += harga;
  }
  result.total = Math.round(result.grossTotal * REVENUE_SHARE);
  result.byPackage = Object.keys(map).map(function(k) {
    map[k].total = Math.round(map[k].grossTotal * REVENUE_SHARE);
    return map[k];
  }).sort(function(a, b) { return b.grossTotal - a.grossTotal; });
  return result;
}

/**
 * Statistik untuk Hero Stats di Landing Page: total klien, total sesi selesai,
 * rata-rata kepuasan (dari evaluasi), dan rating (skala 5).
 * Dipanggil dari Landing.txt via google.script.run, mirip pola getPriceList().
 */
function getLandingStats() {
  try {
    // Fase AK: form lama boleh gagal dibuka (tanpa akses / Library); angka lain tetap jalan.
    let rows = [];
    try { rows = _readEvaluasiRows_(); } catch (e) { Logger.log('Form evaluasi tidak terbaca: ' + e); }
    let sum = 0, count = 0;
    rows.forEach(function(row) {
      const avg = _avgRatingRow_(row);
      if (avg !== null) { sum += avg; count++; }
    });
    let avgRating = count > 0 ? (sum / count) : 0;
    // Fase AK: angka hero landing = rating gabungan coach "Ini saya" (aplikasi + form lama), minimal COACH_RATING_MIN ulasan.
    if (_coachRatingOn_()) {
      const self = _selfCoach_();
      const rt = self ? _coachRatingOf_(self.id) : null;
      count = rt && rt.avg != null ? rt.count : 0;
      avgRating = count > 0 ? rt.avg : 0;
    }

    const memberSheet = _getMemberDataSheet_();
    const totalClients = Math.max(0, memberSheet.getLastRow() - 1);

    let completedSessions = 0;
    const schSheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Schedules');
    if (schSheet) {
      const schData = schSheet.getDataRange().getValues();
      for (let i = 1; i < schData.length; i++) {
        if (String(schData[i][7]).toLowerCase() === 'completed') completedSessions++;
      }
    }

    return {
      totalClients: totalClients,
      completedSessions: completedSessions,
      satisfactionPct: count > 0 ? Math.round((avgRating / 5) * 100) : null,
      avgRating: count > 0 ? Math.round(avgRating * 10) / 10 : null,
      reviewCount: count
    };
  } catch (err) {
    Logger.log('getLandingStats error: ' + err);
    // Fallback aman: jangan sampai landing page error, tampilkan apa adanya (null = disembunyikan di frontend)
    return { totalClients: 0, completedSessions: 0, satisfactionPct: null, avgRating: null, reviewCount: 0 };
  }
}

/**
 * Testimoni untuk section "Hasil Klien Kami" di Landing Page.
 * Hanya mengembalikan response yang consent-nya "Ya" (boleh dipakai promosi).
 * Nama disamarkan otomatis kalau consent-nya minta anonim.
 */
function getPublicTestimonialsImpl_() {
  try {
    const rows = _readEvaluasiRows_();
    const results = [];

    rows.forEach(function(row) {
      const consent = String(row[15] || '').trim().toLowerCase();
      if (consent.indexOf('ya') !== 0) return; // hanya yang consent-nya diawali "Ya"

      const testimoni = String(row[14] || '').trim();
      if (!testimoni) return; // tanpa cerita testimoni, skip

      const isAnonim = consent.indexOf('anonim') !== -1 || consent.indexOf('samarkan') !== -1;
      const namaAsli = String(row[2] || '').trim();
      const displayName = isAnonim ? _maskNamaTestimoni_(namaAsli) : namaAsli;

      const avg = _avgRatingRow_(row);
      const ratingBulat = avg !== null ? Math.round(avg) : 5;

      results.push({
        name: displayName || 'Klien XNK',
        rating: ratingBulat,
        text: testimoni,
        sessionsCompleted: sanitizeValue(row[3]) || ''
      });
    });

    // Terbaru duluan (baris paling bawah sheet = response terbaru)
    results.reverse();
    return results;
  } catch (err) {
    Logger.log('getPublicTestimonials error: ' + err);
    return [];
  }
}


// #############################################################################
// 📁 08_AVAILABILITY — Public Availability (Jadwal Tersedia untuk Klien)
// #############################################################################

function getPublicAvailability() {
  return _availabilityAdapter_();
}


// #############################################################################
// 📁 09_TASKS — PR (Task) Klien di Luar Gym
// #############################################################################
//
// STRUKTUR DATA: sheet "Tasks", 1 baris per PR (atau per instance PR berulang).
//   Kolom A-M: Task ID, Member ID, Judul, Deskripsi, Kategori, Tenggat, Status,
//              Pengulangan, Dibuat Oleh, Dibuat Pada, Selesai Pada,
//              Catatan Klien, Grup Ulang ID
//   Nilai yang diizinkan:
//     Kategori   : nutrisi | tidur | mobilitas | aktivitas | lain
//     Status     : todo | done | skipped
//     Pengulangan: none | daily | weekly
//   Tenggat disimpan sebagai teks "D/M/YYYY" (Plain Text), sama seperti
//   tanggal di MemberData, supaya Sheets tidak mengubahnya jadi tipe Date.
// Urutan kolom di atas JANGAN digeser: fungsi CRUD Task membaca per indeks.

const TASKS_HEADERS = ["Task ID", "Member ID", "Judul", "Deskripsi", "Kategori", "Tenggat", "Status", "Pengulangan", "Dibuat Oleh", "Dibuat Pada", "Selesai Pada", "Catatan Klien", "Grup Ulang ID"];
const TASK_CATEGORIES = ['nutrisi', 'tidur', 'mobilitas', 'aktivitas', 'lain'];
const TASK_STATUSES = ['todo', 'done', 'skipped'];
const TASK_REPEATS = ['none', 'daily', 'weekly'];

/**
 * Ambil (atau buat) sheet "Tasks". Kolom teks-tanggal dipaksa Plain Text:
 * F (Tenggat, format D/M/YYYY), J (Dibuat Pada) dan K (Selesai Pada), yang
 * ditulis sebagai string ISO. Fungsi internal (akhiran "_"), tidak bisa
 * dipanggil dari browser.
 */
function _tasksSheet_() {
  const sheet = getOrCreateSheet_('Tasks', TASKS_HEADERS);
  sheet.getRange('F:F').setNumberFormat('@');
  sheet.getRange('J:K').setNumberFormat('@');
  return sheet;
}


// ── 📂 CRUD (admin) ──────────────────────────────────────────────────────────

const TASK_TITLE_MAX = 80;
const TASK_DESC_MAX = 500;

/** Teks wajib/opsional dengan batas panjang (dicek di server, bukan hanya di form). */
function _taskText_(value, max, label, required) {
  const text = String(value == null ? '' : value).trim();
  if (required && !text) throw new Error(label + ' wajib diisi.');
  if (text.length > max) throw new Error(label + ' maksimal ' + max + ' karakter.');
  return text;
}

/**
 * Validasi tenggat "D/M/YYYY" (tanggal harus benar-benar ada). Kosong = tanpa tenggat.
 * Kembalikan string "D/M/YYYY" tanpa angka nol di depan (format yang sama dengan
 * tanggal di MemberData). allowPast=false menolak tanggal sebelum hari ini.
 */
function _taskDueDate_(value, allowPast) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '';
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (!m) throw new Error('Format tenggat harus D/M/YYYY, contoh 5/10/2026.');
  const d = parseInt(m[1], 10), mo = parseInt(m[2], 10), y = parseInt(m[3], 10);
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) {
    throw new Error('Tanggal tenggat tidak valid.');
  }
  if (!allowPast) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (date < today) throw new Error('Tenggat tidak boleh di masa lalu.');
  }
  return d + '/' + mo + '/' + y;
}

/** Nilai harus salah satu dari daftar yang diizinkan. */
function _taskEnum_(value, allowed, label) {
  const v = String(value == null ? '' : value).trim().toLowerCase();
  if (allowed.indexOf(v) === -1) throw new Error(label + ' tidak valid. Pilihan: ' + allowed.join(', ') + '.');
  return v;
}

/** Jalankan fungsi tulis dengan kunci skrip, supaya baris tidak bergeser oleh penulisan bersamaan. */
function _withTaskLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** Cari baris Task (1-based di sheet) berdasarkan ID. null kalau tidak ada. */
function _findTaskRow_(sheet, taskId) {
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(taskId)) return { rowNum: i + 1, row: data[i] };
  }
  return null;
}

/**
 * Admin: tambah PR untuk satu klien.
 * data: { memberId, title, description?, category, dueDate? ("D/M/YYYY"), repeat? }
 * PR berulang (repeat daily/weekly) wajib punya dueDate dan mendapat Grup Ulang ID;
 * instance berikutnya dibuat otomatis, lihat _spawnNextTaskInstance_.
 * @returns {{status:string, id:string}}
 */
function addTask(token, data) {
  requireAdmin_(token);
  data = data || {};
  const memberId = String(data.memberId == null ? '' : data.memberId).trim();
  if (!memberId) throw new Error('Klien wajib dipilih.');
  if (!_findMemberRow_(function(row) { return String(row[0]).trim() === memberId; })) {
    throw new Error('Klien tidak ditemukan.');
  }
  const title = _taskText_(data.title, TASK_TITLE_MAX, 'Judul', true);
  const description = _taskText_(data.description, TASK_DESC_MAX, 'Deskripsi', false);
  const category = _taskEnum_(data.category, TASK_CATEGORIES, 'Kategori');
  const dueDate = _taskDueDate_(data.dueDate, false);
  const repeat = data.repeat == null || data.repeat === '' ? 'none' : _taskEnum_(data.repeat, TASK_REPEATS, 'Pengulangan');
  if (repeat !== 'none' && !dueDate) throw new Error('PR berulang wajib punya tenggat awal.');

  return _withTaskLock_(function() {
    const sheet = _tasksSheet_();
    const id = 'TSK-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
    const groupId = repeat === 'none' ? '' : _newTaskGroupId_();
    _appendRow_(sheet, [id, memberId, title, description, category, dueDate, 'todo', repeat, 'coach', new Date().toISOString(), '', '', groupId]);
    _kabarNote_([{ memberId: memberId, jenis: 'pr', ref: id }]);   // Fase AS
    return _bumpAfter_(memberId, Object.assign({ status: 'success', id: id }, _taskFresh_(memberId)));
  });
}

/**
 * Admin: ubah PR. Hanya field yang ada di data yang diubah; Member ID tidak bisa dipindah.
 * data: { id, title?, description?, category?, dueDate?, status?, repeat? }
 * dueDate '' menghapus tenggat. status 'done' mengisi Selesai Pada; status lain mengosongkannya.
 * Tenggat lama (sudah lewat) boleh dipertahankan saat mengubah PR.
 */
function updateTask(token, data) {
  requireAdmin_(token);
  data = data || {};
  const has = function(key) { return Object.prototype.hasOwnProperty.call(data, key); };
  const taskId = String(data.id == null ? '' : data.id).trim();
  if (!taskId) throw new Error('ID PR wajib diisi.');

  // Validasi dulu semua input sebelum menyentuh sheet.
  const changes = {};
  if (has('title')) changes.title = _taskText_(data.title, TASK_TITLE_MAX, 'Judul', true);
  if (has('description')) changes.description = _taskText_(data.description, TASK_DESC_MAX, 'Deskripsi', false);
  if (has('category')) changes.category = _taskEnum_(data.category, TASK_CATEGORIES, 'Kategori');
  if (has('dueDate')) changes.dueDate = _taskDueDate_(data.dueDate, true);
  if (has('status')) changes.status = _taskEnum_(data.status, TASK_STATUSES, 'Status');
  if (has('repeat')) changes.repeat = _taskEnum_(data.repeat, TASK_REPEATS, 'Pengulangan');

  return _withTaskLock_(function() {
    const sheet = _tasksSheet_();
    const found = _findTaskRow_(sheet, taskId);
    if (!found) throw new Error('PR tidak ditemukan.');
    const row = found.row.slice(0, TASKS_HEADERS.length);
    while (row.length < TASKS_HEADERS.length) row.push('');

    if (has('title')) row[2] = changes.title;
    if (has('description')) row[3] = changes.description;
    if (has('category')) row[4] = changes.category;
    if (has('dueDate')) row[5] = changes.dueDate;
    if (has('repeat')) row[7] = changes.repeat;
    let statusChanged = false;
    if (has('status') && changes.status !== String(row[6])) {
      row[6] = changes.status;
      row[10] = changes.status === 'done' ? new Date().toISOString() : '';
      statusChanged = true;
    }
    const rowRepeat = String(row[7] || 'none');
    if (rowRepeat !== 'none') {
      if (!String(row[5]).trim()) throw new Error('PR berulang wajib punya tenggat.');
      if (!row[12]) row[12] = _newTaskGroupId_();
    }
    sheet.getRange(found.rowNum, 1, 1, TASKS_HEADERS.length).setValues([row]);
    if (statusChanged && (row[6] === 'done' || row[6] === 'skipped')) _spawnNextTaskInstance_(sheet, row);
    return _bumpAfter_(row[1], Object.assign({ status: 'success' }, _taskFresh_(row[1])));
  });
}

/** Admin: hapus satu PR. Kalau ini instance terbuka dari PR berulang, ulangannya berhenti; hapus seluruh grup lewat deleteTaskGroup. */
function deleteTask(token, taskId) {
  requireAdmin_(token);
  taskId = String(taskId == null ? '' : taskId).trim();
  if (!taskId) throw new Error('ID PR wajib diisi.');
  return _withTaskLock_(function() {
    const sheet = _tasksSheet_();
    const found = _findTaskRow_(sheet, taskId);
    if (!found) throw new Error('PR tidak ditemukan.');
    sheet.deleteRow(found.rowNum);
    return _bumpAfter_(found.row[1], Object.assign({ status: 'success' }, _taskFresh_(found.row[1])));
  });
}

/**
 * Fase AC (T-2301): jawaban penulis PR membawa daftar PR klien itu dan ringkasannya, jadi panel tidak perlu
 * memanggil getTasksForMember + getTaskSummary lagi. Dibaca langsung dari sheet setelah menulis (bukan memo).
 */
function _taskFresh_(memberId) {
  const tasks = _tasksOfMember_(memberId);
  const open = tasks.filter(function(t) { return t.status === 'todo'; });
  return { memberId: String(memberId).trim(), tasks: tasks, taskSummary: { open: open.length, overdue: open.filter(function(t) { return t.overdue; }).length } };
}


// ── 📂 BACA (admin) ──────────────────────────────────────────────────────────

/** Baris sheet Tasks -> objek PR untuk frontend. Tenggat tetap teks "D/M/YYYY". */
function _taskRowToObj_(row) {
  const dueDate = String(row[5] == null ? '' : row[5]).trim();
  const due = _parseTanggalDMY_(dueDate);
  const status = String(row[6] || 'todo');
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return {
    id: String(row[0]),
    memberId: String(row[1]),
    title: String(row[2] || ''),
    description: String(row[3] || ''),
    category: String(row[4] || 'lain'),
    dueDate: dueDate,
    status: status,
    repeat: String(row[7] || 'none'),
    createdBy: String(row[8] || ''),
    createdAt: String(row[9] || ''),
    completedAt: String(row[10] || ''),
    clientNote: String(row[11] || ''),
    groupId: String(row[12] || ''),
    overdue: status === 'todo' && !!due && due < today
  };
}

/**
 * Admin: semua PR satu klien (termasuk yang sudah selesai/dilewati).
 * Urutan: todo dulu (tenggat terdekat di atas, tanpa tenggat di bawah), lalu
 * done/skipped dengan yang terbaru selesai di atas.
 * @returns {Array<Object>} lihat _taskRowToObj_
 */
function getTasksForMember(token, memberId) {
  requireAdmin_(token);
  memberId = String(memberId == null ? '' : memberId).trim();
  if (!memberId) throw new Error('Klien wajib dipilih.');
  return _tasksOfMember_(memberId);
}
function _tasksOfMember_(memberId) {
  memberId = String(memberId == null ? '' : memberId).trim();
  const data = _tasksSheet_().getDataRange().getValues();
  const list = [];
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] && String(data[i][1]).trim() === memberId) list.push(_taskRowToObj_(data[i]));
  }

  const FAR = 8.64e15; // tanpa tenggat -> paling bawah
  list.sort(function(a, b) {
    const aTodo = a.status === 'todo', bTodo = b.status === 'todo';
    if (aTodo !== bTodo) return aTodo ? -1 : 1;
    if (aTodo) {
      const da = _parseTanggalDMY_(a.dueDate), db = _parseTanggalDMY_(b.dueDate);
      return (da ? da.getTime() : FAR) - (db ? db.getTime() : FAR);
    }
    return String(b.completedAt).localeCompare(String(a.completedAt));
  });
  return list;
}

/**
 * Admin: ringkasan PR semua klien dalam SATU panggilan (untuk pill di daftar klien).
 * open = PR berstatus todo; overdue = todo yang tenggatnya sebelum hari ini.
 * Klien tanpa PR terbuka tidak ikut dikembalikan (frontend anggap 0).
 * @returns {Object<string,{open:number, overdue:number}>}
 */
function getTaskSummary(token) {
  requireAdmin_(token);
  const data = _sheetRowsMemo_('Tasks');   // Fase W: sekali per bundle (getAdminMore juga memakainya untuk sinyal)
  const summary = {};
  for (let i = 0; i < data.length; i++) {
    if (!data[i][0]) continue;
    const t = _taskRowToObj_(data[i]);
    if (t.status !== 'todo' || !t.memberId) continue;
    if (!summary[t.memberId]) summary[t.memberId] = { open: 0, overdue: 0 };
    summary[t.memberId].open++;
    if (t.overdue) summary[t.memberId].overdue++;
  }
  return summary;
}


// ── 📂 PORTAL KLIEN ──────────────────────────────────────────────────────────
// Identitas klien SELALU diambil dari token (requireMember_), bukan dari parameter,
// jadi klien tidak bisa membaca atau menyelesaikan PR klien lain.

const TASK_CLIENT_NOTE_MAX = 300;
const TASK_CLIENT_DONE_LIMIT = 20; // PR selesai/dilewati yang ikut dikirim ke portal

/**
 * Klien: daftar PR milik sendiri. PR todo dulu (tenggat terdekat di atas),
 * lalu maksimal 20 PR selesai/dilewati terbaru. Field khusus admin tidak ikut.
 * @returns {Array<{id,title,description,category,dueDate,status,repeat,completedAt,clientNote,overdue}>}
 */
function _myTasksFor_(row) {
  const memberId = String(row[0]).trim();
  const data = _tasksSheet_().getDataRange().getValues();
  const todo = [], finished = [];
  for (let i = 1; i < data.length; i++) {
    if (!data[i][0] || String(data[i][1]).trim() !== memberId) continue;
    const t = _taskRowToObj_(data[i]);
    (t.status === 'todo' ? todo : finished).push({
      id: t.id, title: t.title, description: t.description, category: t.category,
      dueDate: t.dueDate, status: t.status, repeat: t.repeat,
      completedAt: t.completedAt, clientNote: t.clientNote, overdue: t.overdue
    });
  }
  const FAR = 8.64e15;
  todo.sort(function(a, b) {
    const da = _parseTanggalDMY_(a.dueDate), db = _parseTanggalDMY_(b.dueDate);
    return (da ? da.getTime() : FAR) - (db ? db.getTime() : FAR);
  });
  finished.sort(function(a, b) { return String(b.completedAt).localeCompare(String(a.completedAt)); });
  return todo.concat(finished.slice(0, TASK_CLIENT_DONE_LIMIT));
}
function getMyTasks(memberToken) { return _myTasksFor_(requireMember_(memberToken).row); }

/**
 * Klien: tandai PR milik sendiri selesai, dengan catatan opsional (maks 300 karakter).
 * PR klien lain dijawab "PR tidak ditemukan." (sama dengan ID yang tidak ada).
 * @returns {{status:string}}
 */
function completeMyTask(memberToken, taskId, note) {
  const memberId = String(requireMember_(memberToken).row[0]).trim();
  const id = String(taskId == null ? '' : taskId).trim();
  if (!id) throw new Error('ID PR wajib diisi.');
  const clientNote = _taskText_(note, TASK_CLIENT_NOTE_MAX, 'Catatan', false);

  return _bumpAfter_(memberId, _withTaskLock_(function() {
    const sheet = _tasksSheet_();
    const found = _findTaskRow_(sheet, id);
    if (!found || String(found.row[1]).trim() !== memberId) throw new Error('PR tidak ditemukan.');
    // Kiriman ulang setelah jawaban hilang: sudah selesai = berhasil (bukan galat yang membatalkan layar).
    if (String(found.row[6]) === 'done') return { status: 'success', already: true };
    if (String(found.row[6]) !== 'todo') throw new Error('PR ini sudah dilewati.');
    sheet.getRange(found.rowNum, 7).setValue('done');
    sheet.getRange(found.rowNum, 11, 1, 2).setValues([[new Date().toISOString(), clientNote]]);
    _spawnNextTaskInstance_(sheet, found.row);
    return { status: 'success' };
  }));
}


// ── 📂 PR BERULANG ───────────────────────────────────────────────────────────
// Satu PR berulang = satu "grup" (kolom M, Grup Ulang ID). Tiap instance adalah
// baris sendiri, jadi riwayat (done/skipped) tetap utuh. Selalu paling banyak
// SATU instance todo per grup. Instance berikutnya dibuat saat:
//   - instance sebelumnya diselesaikan (klien lewat completeMyTask, atau admin
//     lewat updateTask status done/skipped), atau
//   - tenggatnya lewat: _rolloverRecurringTasks_ menandainya 'skipped' lalu
//     membuat instance baru (dipanggil dari trigger harian sendDailyReminderEmail).

function _newTaskGroupId_() {
  return 'GRP-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
}

/**
 * Tenggat instance berikutnya ("D/M/YYYY"): tenggat lama + 1 hari (daily) atau
 * + 7 hari (weekly), dimajukan lagi selama masih sebelum hari ini supaya
 * instance baru tidak langsung telat. Kosong kalau repeat 'none' atau tenggat tidak valid.
 */
function _nextRecurrence_(dueDate, repeat, fromDate) {
  const step = repeat === 'daily' ? 1 : (repeat === 'weekly' ? 7 : 0);
  const base = _parseTanggalDMY_(dueDate);
  if (!step || !base) return '';
  const now = fromDate || new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + step);
  while (next < today) next = new Date(next.getFullYear(), next.getMonth(), next.getDate() + step);
  return next.getDate() + '/' + (next.getMonth() + 1) + '/' + next.getFullYear();
}

/**
 * Buat instance todo berikutnya dari baris PR berulang yang baru selesai/dilewati.
 * Tidak melakukan apa-apa kalau PR tidak berulang/tanpa grup, atau grup itu sudah
 * punya instance todo (aman dipanggil dua kali). Harus dipanggil DI DALAM _withTaskLock_.
 * @returns {string|null} ID instance baru, atau null
 */
function _spawnNextTaskInstance_(sheet, row) {
  const repeat = String(row[7] || 'none');
  const groupId = String(row[12] || '').trim();
  if (repeat === 'none' || !groupId) return null;
  const next = _nextRecurrence_(String(row[5] == null ? '' : row[5]).trim(), repeat);
  if (!next) return null;

  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][12]).trim() === groupId && String(data[i][6]) === 'todo') return null;
  }
  const id = 'TSK-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
  _appendRow_(sheet, [id, row[1], row[2], row[3], row[4], next, 'todo', repeat, row[8], new Date().toISOString(), '', '', groupId]);
  return id;
}

/**
 * Instance PR berulang yang tenggatnya sudah lewat dan belum dikerjakan ditandai
 * 'skipped', lalu instance berikutnya dibuat. Internal (dipanggil trigger harian).
 * @returns {number} jumlah instance yang digulirkan
 */
function _rolloverRecurringTasks_() {
  return _withTaskLock_(function() {
    const sheet = _tasksSheet_();
    const data = sheet.getDataRange().getValues();
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let count = 0;
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row[0] || String(row[6]) !== 'todo' || String(row[7] || 'none') === 'none' || !String(row[12]).trim()) continue;
      const due = _parseTanggalDMY_(String(row[5] == null ? '' : row[5]).trim());
      if (!due || due >= today) continue;
      sheet.getRange(i + 1, 7).setValue('skipped');
      const skippedRow = row.slice();
      skippedRow[6] = 'skipped';
      _spawnNextTaskInstance_(sheet, skippedRow);
      count++;
    }
    return count;
  });
}

/** Admin: hapus SEMUA instance (riwayat + yang terbuka) dari satu grup PR berulang. */
function deleteTaskGroup(token, groupId) {
  requireAdmin_(token);
  const gid = String(groupId == null ? '' : groupId).trim();
  if (!gid) throw new Error('ID grup PR wajib diisi.');
  return _withTaskLock_(function() {
    const sheet = _tasksSheet_();
    const data = sheet.getDataRange().getValues();
    let deleted = 0;
    const owners = [];
    for (let i = data.length - 1; i >= 1; i--) { // dari bawah supaya nomor baris tidak bergeser
      if (String(data[i][12]).trim() === gid) { owners.push(data[i][1]); sheet.deleteRow(i + 1); deleted++; }
    }
    if (!deleted) throw new Error('Grup PR tidak ditemukan.');
    return _bumpAfter_(owners, { status: 'success', deleted: deleted });
  });
}

// ── 📂 Template PR (T-76, admin) ─────────────────────────────────────────────
// Sheet "TaskTemplates": A-F = Template ID, Judul, Deskripsi, Kategori,
// Pengulangan, Dibuat Pada. Template TIDAK berisi klien maupun tenggat: dipakai
// dengan mengisi form PR (frontend), lalu disimpan lewat addTask seperti biasa,
// jadi semua validasi addTask tetap berlaku. Semua fungsi khusus admin.

const TASK_TEMPLATES_HEADERS = ["Template ID", "Judul", "Deskripsi", "Kategori", "Pengulangan", "Dibuat Pada"];
const TASK_TEMPLATE_LIMIT = 50;

function _taskTemplatesSheet_() {
  const sheet = getOrCreateSheet_('TaskTemplates', TASK_TEMPLATES_HEADERS);
  sheet.getRange('A:F').setNumberFormat('@');
  return sheet;
}

/** Admin: daftar template PR (terbaru di atas). */
function getTaskTemplates(token) {
  requireAdmin_(token);
  const data = _taskTemplatesSheet_().getDataRange().getValues();
  const list = [];
  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    if (!String(r[0]).trim()) continue;
    list.push({
      id: String(r[0]), title: String(r[1]), description: String(r[2] == null ? '' : r[2]),
      category: String(r[3]), repeat: String(r[4] || 'none')
    });
  }
  return list.reverse();
}

/**
 * Admin: simpan template. data: { title, description?, category, repeat? }.
 * Judul yang sama (tanpa membedakan huruf besar/kecil) menimpa template lama,
 * jadi tombol "simpan sebagai template" tidak menumpuk duplikat.
 * @returns {{status:string, id:string, updated:boolean}}
 */
function saveTaskTemplate(token, data) {
  requireAdmin_(token);
  data = data || {};
  const title = _taskText_(data.title, TASK_TITLE_MAX, 'Judul', true);
  const description = _taskText_(data.description, TASK_DESC_MAX, 'Deskripsi', false);
  const category = _taskEnum_(data.category, TASK_CATEGORIES, 'Kategori');
  const repeat = data.repeat == null || data.repeat === '' ? 'none' : _taskEnum_(data.repeat, TASK_REPEATS, 'Pengulangan');

  return _withTaskLock_(function() {
    const sheet = _taskTemplatesSheet_();
    const rows = sheet.getDataRange().getValues();
    const key = title.toLowerCase();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][1]).trim().toLowerCase() === key) {
        sheet.getRange(i + 1, 2, 1, 4).setValues([[title, description, category, repeat]]);
        return { status: 'success', id: String(rows[i][0]), updated: true };
      }
    }
    if (rows.length - 1 >= TASK_TEMPLATE_LIMIT) {
      throw new Error('Template sudah mencapai batas ' + TASK_TEMPLATE_LIMIT + '. Hapus yang tidak terpakai dulu.');
    }
    const id = 'TPL-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
    _appendRow_(sheet, [id, title, description, category, repeat, new Date().toISOString()]);
    return { status: 'success', id: id, updated: false };
  });
}

/** Admin: hapus satu template. Tidak memengaruhi PR yang sudah dibuat darinya. */
function deleteTaskTemplate(token, templateId) {
  requireAdmin_(token);
  const tid = String(templateId == null ? '' : templateId).trim();
  if (!tid) throw new Error('ID template wajib diisi.');
  return _withTaskLock_(function() {
    const sheet = _taskTemplatesSheet_();
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === tid) { sheet.deleteRow(i + 1); return { status: 'success' }; }
    }
    throw new Error('Template tidak ditemukan.');
  });
}

// #############################################################################
// 📁 10_COACH_HOURS — Jam kerja coach, cuti, dan satu mesin slot (Phase E2)
// #############################################################################
//
// Satu fungsi murni, _freeSlots_, menjawab "jam mana yang masih kosong". Dipakai getOpenSlots
// (Landing & portal), pengingat booking-minggu, dan pengecekan booking di server.
// Tanpa jam kerja & cuti tersimpan, hasilnya sama dengan perilaku lama: jam operasional studio,
// kapasitas = jumlah coach aktif (atau 1 kalau belum ada coach).

const COACH_AVAIL_HEADERS = ["Coach ID", "Hari", "Jam Mulai", "Jam Selesai"];
const COACH_TIMEOFF_HEADERS = ["ID", "Coach ID", "Mulai", "Selesai", "Jam Mulai", "Jam Selesai", "Catatan", "Dibuat Pada"];
const COACH_DAY_NAMES = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];

function _hourCell_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? 0 : v.getHours();
  return parseInt(String(v).split(':')[0], 10) || 0;
}

/** Aturan jam kerja dari sheet CoachAvailability (hanya baca; tidak membuat sheet). */
function _coachRules_() {
  const out = [];
  _sheetRowsMemo_('CoachAvailability').forEach(function(r) {
    if (String(r[0]).trim() === '') return;
    out.push({ coachId: String(r[0]).trim(), hari: String(r[1]).toLowerCase().trim(), startHour: _hourCell_(r[2]), endHour: _hourCell_(r[3]) });
  });
  return out;
}

/** Sel tanggal cuti sebagai 'YYYY-MM-DD' (WIB), juga kalau Sheets mengubahnya jadi tanggal sungguhan. */
function _isoDateCell_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, _tz_(), 'yyyy-MM-dd');
  return String(v == null ? '' : v).trim().slice(0, 10);
}

/** Cuti dari sheet CoachTimeOff (hanya baca). adminView=true menyertakan catatan. */
function _coachTimeOff_(adminView) {
  const out = [];
  _sheetRowsMemo_('CoachTimeOff').forEach(function(r) {
    if (String(r[0]).trim() === '') return;
    const row = {
      id: String(r[0]), coachId: String(r[1]).trim(), from: _isoDateCell_(r[2]), to: _isoDateCell_(r[3]),
      hourFrom: String(r[4]) === '' ? null : _hourCell_(r[4]), hourTo: String(r[5]) === '' ? null : _hourCell_(r[5])
    };
    if (adminView) row.note = String(r[6] || '');
    out.push(row);
  });
  return out;
}

/**
 * Murni: apakah coach ini bisa melayani jam itu (jam kerja + cuti)? date 'YYYY-MM-DD' WIB, dow 0=Minggu.
 * timeOff juga boleh berisi jam sibuk Google {coachId, a, b} (Kalender.gs): jam bulat yang tersentuh ikut tertutup.
 */
function _coachAvailableAt_(coachId, rules, timeOff, date, hour, dow) {
  const mine = (rules || []).filter(function(r) { return r.coachId === coachId; });
  if (mine.length) {
    const day = COACH_DAY_NAMES[dow];
    if (!mine.some(function(r) { return r.hari === day && hour >= r.startHour && hour < r.endHour; })) return false;
  }
  let at = 0;
  return !(timeOff || []).some(function(o) {
    if (o.coachId !== coachId) return false;
    if (o.b) { at = at || _tzAt_(date, ('0' + hour).slice(-2) + ':00:00'); return o.a < at + 3600000 && o.b > at; }
    return o.from <= date && date <= o.to && (o.hourFrom === null || (hour >= o.hourFrom && hour < o.hourTo));
  });
}

/** Murni: jam kosong. Coach per jam (bawaan) lewat _freeHours_; ada coach dengan lama sesi / jeda sendiri: _freeSteps_ (DurasiSesi.gs). */
function _freeSlots_(o) {
  return _stepCoaches_(o.coaches || [], o.onlyCoach) ? _freeSteps_(o) : _freeHours_(o);
}

/**
 * Murni. in: { businessHours, coaches:[{id}], rules, timeOff, bookings:[{start,end,coachId}], from:'YYYY-MM-DD', days, now:Date }
 * out: [{ date, dow, closed, hours:[{hour, free}] }] — hanya jam di dalam jam operasional studio.
 */
function _freeHours_(o) {
  let coaches = (o.coaches && o.coaches.length) ? o.coaches : [{ id: '' }];
  // onlyCoach: jam kosong SATU coach (klien memilih coach dulu). Kursinya terpakai oleh booking coach itu; booking
  // yang belum ditugaskan mengambil kursi coach lain yang masih kosong, dan baru menutup jam ini kalau tidak ada lagi.
  const known = {};
  coaches.forEach(function(c) { if (c.id) known[c.id] = true; });
  // Hanya booking yang menyentuh rentang ini (riwayat lama dilewati), jam dibaca sekali per booking.
  // Booking dihitung dari jam penuh awalnya selama durasinya (07.15–08.15 → 07.00–08.00).
  const rangeA = _tzAt_(o.from, '00:00:00'), rangeB = rangeA + o.days * 86400000;
  const books = [];
  (o.bookings || []).forEach(function(bk) {
    const s = new Date(bk.start).getTime();
    const bs = _hourFloor_(s);
    // Akhir sesungguhnya ikut dihitung: jadwal admin 10.30–11.30 juga menutup jam 11 (sesi klien selalu jam bulat, tak berubah).
    const be = Math.max(bs + (new Date(bk.end || bk.start).getTime() - s), new Date(bk.end || bk.start).getTime());
    if (bs < rangeB && be > rangeA) books.push({ bs: bs, be: be, coachId: bk.coachId, classKey: bk.classKey });
  });
  const out = [];
  for (let i = 0; i < o.days; i++) {
    const date = _addDaysIso_(o.from, i);
    const p = date.split('-');
    const dow = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10))).getUTCDay();
    const range = o.businessHours[dow];
    const hours = [];
    if (range) {
      for (let h = range[0]; h < range[1]; h++) {
        if (!_studioOpenAt_(range, h)) continue;   // istirahat studio
        const a = _tzAt_(date, ('0' + h).slice(-2) + ':00:00'), b = a + 3600000;
        let free = 0, off = false;
        const past = a <= o.now.getTime();
        if (!past) {
          const avail = coaches.filter(function(c) { return !c.id || _coachAvailableAt_(c.id, o.rules, o.timeOff, date, h, dow); });
          const availIds = {};
          avail.forEach(function(c) { availIds[c.id] = true; });
          let used = 0, unassigned = 0;
          const usedBy = {};
          const seenClass = {};
          books.forEach(function(bk) {
            if (!(bk.bs < b && bk.be > a)) return;
            // Sesi kelas yang sama (kelas + jam mulai sama) berbagi SATU kursi coach; peserta dibatasi Kapasitas.
            if (bk.classKey) { if (seenClass[bk.classKey]) return; seenClass[bk.classKey] = true; }
            // Booking milik coach yang sedang tidak tersedia tidak memakai kursi; tanpa coach (atau coach tak dikenal) memakai kursi bersama.
            if (!bk.coachId || !known[bk.coachId]) { used++; unassigned++; }
            else if (availIds[bk.coachId]) { used++; usedBy[bk.coachId] = (usedBy[bk.coachId] || 0) + 1; }
          });
          if (o.onlyCoach) {
            const mineFree = availIds[o.onlyCoach] && !usedBy[o.onlyCoach];
            const othersFree = avail.filter(function(c) { return c.id !== o.onlyCoach && !usedBy[c.id]; }).length;
            free = mineFree && othersFree >= unassigned ? 1 : 0;
            off = !availIds[o.onlyCoach];
          } else {
            free = Math.max(0, avail.length - used);
            off = avail.length === 0;
          }
        }
        const slot = { hour: h, free: free, off: off, past: past };
        // Jam kerja coach yang tertutup cuti: tampil sebagai PENUH (bukan disembunyikan), tidak bisa dipilih.
        if (off && !past && (o.onlyCoach ? coaches.filter(function(c) { return c.id === o.onlyCoach; }) : coaches).some(function(c) { return c.id && _coachAvailableAt_(c.id, o.rules, [], date, h, dow); })) slot.leave = true;
        hours.push(slot);
      }
    }
    out.push({ date: date, dow: dow, closed: hours.length === 0, hours: hours });
  }
  return out;
}

function _slotBookings_(all) {
  return (all || _getSchedulesAll_()).filter(function(s) {
    const st = String(s.status || '').toLowerCase();
    return st !== 'available' && st !== 'cancelled';
  }).map(function(s) { return { start: s.start, end: s.end, coachId: String(s.coachId || ''), classKey: _classKey_(s) }; });
}

/** Kunci satu sesi kelas: kelas/grup + jam mulai. Kosong untuk sesi biasa. */
function _classKey_(s) {
  return s && s.classId ? String(s.classId) + '|' + new Date(s.start).getTime() : '';
}

/**
 * Publik: jam kosong tiap hari (7 hari default, maks 62). Tidak membuka siapa yang booking atau alasan cuti.
 * Dari cache server bersama (SLOTS_CACHE_SECONDS, bawaan 120 detik); opts.fresh diabaikan: pengecekan
 * sungguhan terjadi saat booking, di dalam lock.
 */
function getOpenSlots(opts) {
  return _openSlotsCached_(opts || {}, new Date());
}

const SLOTS_CACHE_SECONDS = 120;   // bawaan; Script Property SLOTS_CACHE_SECONDS menimpanya (10–300)

/**
 * Jam kosong lewat cache server. Kunci = versi + tanggal & jam WIB sekarang + from + days, jadi flag `past`
 * berganti tepat di jam bulat tanpa ada yang membuang cache. from/days dinormalkan dulu (from: hari ini..+62,
 * days: 1..62) supaya kunci tidak bisa dibuat sembarangan.
 * all = isi Schedules yang sudah dibaca pemanggil (tidak dibaca lagi). ver = versi yang dibaca SEBELUM sheet
 * dibaca; tanpa ver, versi dibaca di sini lebih dulu. refresh = hitung ulang lalu simpan (write-through).
 * ahead = batas `from` dalam hari (bawaan 62); hanya poster (T-3505) yang meminta lebih jauh.
 */
function _openSlotsCached_(opts, now, all, refresh, ver, ahead) {
  opts = opts || {};
  now = now || new Date();
  ver = ver || _slotsVersion_();
  const today = _wibParts_(now);
  let from = String(opts.from || '');
  if (!_validDate_(from) || from < today.date || from > _addDaysIso_(today.date, ahead || 62)) from = today.date;
  const days = Math.max(1, Math.min(62, parseInt(opts.days, 10) || 7));
  // coachId: jam kosong satu coach (dua coach aktif atau lebih). Coach tidak aktif: tidak ada jam.
  const coaches = _activeCoaches_().map(_slotCoach_);
  const only = String(opts.coachId || '').trim();
  if (only && !coaches.some(function(c) { return c.id === only; })) return [];
  const key = 'openslots:' + ver + ':' + today.date + 'T' + today.hour + ':' + from + ':' + days + ':' + only + _slotsKeyExtra_(_stepCoaches_(coaches, only), now);
  let cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) {}
  if (cache && !refresh) {
    try { const hit = cache.get(key); if (hit) return JSON.parse(hit); } catch (e) {}
  }
  const out = _freeSlots_({
    businessHours: _businessHours_(), coaches: coaches, onlyCoach: only,
    rules: _coachRules_(), timeOff: _slotOff_(), bookings: _slotBookings_(all), from: from, days: days, now: now
  });
  if (cache) {
    const ttl = Math.max(10, Math.min(300, Math.round(_numProp_('SLOTS_CACHE_SECONDS', SLOTS_CACHE_SECONDS))));
    try { cache.put(key, JSON.stringify(out), ttl); } catch (e) {}   // 62 hari ≈ 40 KB, di bawah batas 100 KB
  }
  return out;
}

function _slotsVersion_() {
  try { return CacheService.getScriptCache().get('openslots:ver') || '0'; } catch (e) { return '0'; }
}

/**
 * Setiap perubahan jadwal / jam kerja / coach membuang cache jam kosong dengan menaikkan versinya.
 * Panggil SESUDAH menulis: flush dulu supaya tulisan sudah terbaca, baru versi naik. Pembaca membaca versi
 * sebelum membaca sheet, jadi tidak ada yang bisa menyimpan data lama di bawah versi baru.
 * Mengembalikan versi baru (untuk write-through oleh pemanggil yang sudah memegang datanya).
 */
function _bustSlots_() {
  try { SpreadsheetApp.flush(); } catch (e) {}
  const ver = String(Date.now()) + '.' + Math.floor(Math.random() * 1000000);
  try { CacheService.getScriptCache().put('openslots:ver', ver, 21600); } catch (e) {}
  _bumpAdmin_();
  return ver;
}

/** Publik: status singkat coach "Ini saya": sesi | tersedia (+next) | cuti (+until) | libur | tutup. Tanpa catatan cuti. */
function getCoachStatus(coachId) {
  const self = coachId ? (_activeCoaches_().find(function(c) { return c.id === String(coachId); }) || null) : _selfCoach_();
  if (!self) return { state: 'tutup' };
  const now = new Date();
  const wib = _wibParts_(now);
  const rules = _coachRules_(), timeOff = _slotOff_();
  const off = timeOff.find(function(o) { return o.coachId === self.id && o.from <= wib.date && wib.date <= o.to && o.hourFrom === null; });
  if (off) return { state: 'cuti', until: off.to };
  const nowMs = now.getTime();
  const busy = _slotBookings_().some(function(bk) { return bk.coachId === self.id && new Date(bk.start).getTime() <= nowMs && new Date(bk.end || bk.start).getTime() > nowMs; });
  if (busy) return { state: 'sesi' };
  const mine = rules.filter(function(r) { return r.coachId === self.id; });
  if (mine.length && !mine.some(function(r) { return r.hari === COACH_DAY_NAMES[wib.day]; })) return { state: 'libur' };
  const day = _freeSlots_({ businessHours: _businessHours_(), coaches: [_slotCoach_(self)], rules: rules, timeOff: timeOff, bookings: _slotBookings_(), from: wib.date, days: 1, now: now })[0];
  const next = day.hours.find(function(x) { return x.free > 0; });
  return next ? { state: 'tersedia', next: _slotTime_(next) } : { state: 'tutup' };
}

/** Publik (adapter lama): bentuk keluaran getPublicAvailability dari mesin slot, 14 hari, per coach. */
function _availabilityAdapter_() {
  const now = new Date();
  const coaches = _activeCoaches_();
  const rules = _coachRules_(), timeOff = _slotOff_(), bookings = _slotBookings_();
  const results = [];
  coaches.forEach(function(c) {
    if (!rules.some(function(r) { return r.coachId === c.id; })) return;   // tanpa aturan: perilaku lama = tidak ada baris
    _freeSlots_({ businessHours: _businessHours_(), coaches: [_slotCoach_(c)], rules: rules, timeOff: timeOff, bookings: bookings, from: _wibParts_(now).date, days: 14, now: now }).forEach(function(day) {
      const slots = day.hours.filter(function(x) { return x.free > 0; }).map(_slotTime_);
      if (slots.length) results.push({ coachId: c.id, coachName: c.name, date: day.date, availableSlots: slots });
    });
  });
  return results;
}

/** Murni: ada coach yang tersedia untuk SEMUA jam di [start,end)? Tanpa aturan & cuti selalu true. */
function _anyCoachAvailable_(coaches, rules, timeOff, start, end) {
  if (!(rules || []).length && !(timeOff || []).length) return true;
  const s = new Date(start), e = new Date(end);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return true;
  const list = (coaches && coaches.length) ? coaches : [];
  if (!list.length) return true;
  return list.some(function(c) {
    for (let t = _hourFloor_(s.getTime()); t < e.getTime(); t += 3600000) {
      const w = _wibParts_(new Date(t));
      if (!_coachAvailableAt_(c.id, rules, timeOff, w.date, w.hour, w.day)) return false;
    }
    return true;
  });
}

/**
 * Satu-satunya aturan "boleh dibooking?" untuk SATU jadwal: kembalikan null kalau boleh, atau {code, message}.
 * code: 'past' | 'closed' | 'unavailable' | 'taken'. Memakai mesin slot yang sama dengan Landing & portal.
 * excludeId = jadwal yang sedang dipindah / baru dibuat (tidak dihitung sebagai bentrok).
 * all = isi Schedules yang sudah dibaca pemanggil (opsional; tanpa itu sheet dibaca di sini).
 */
function _slotProblem_(start, end, excludeId, allowPast, joinClassKey, all, coachId) {
  const s = new Date(start), e = new Date(end);
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || e <= s) return { code: 'closed', message: 'Waktu jadwal tidak valid.' };
  if (!allowPast && s.getTime() <= Date.now()) return { code: 'past', message: 'Jam ini sudah lewat.' };
  const bh = _businessHours_();
  const coaches = _activeCoaches_().map(_slotCoach_);
  const rules = _coachRules_(), off = _slotOff_();
  const bookings = (all || _getSchedulesAll_()).filter(function(x) {
    const st = String(x.status || '').toLowerCase();
    return st !== 'available' && st !== 'cancelled' && String(x.id) !== String(excludeId || '') && !(joinClassKey && _classKey_(x) === joinClassKey);
  }).map(function(x) { return { start: x.start, end: x.end, coachId: String(x.coachId || ''), classKey: _classKey_(x) }; });
  const list = _stepCoaches_(coaches, String(coachId || ''));
  if (list) {   // T-3503: coach dengan lama sesi / jeda sendiri. Klien: tepat di grid; panel & ikut kelas: rentangnya saja
    const joining = !!joinClassKey && (all || _getSchedulesAll_()).some(function(x) {
      const st = String(x.status || '').toLowerCase();
      return st !== 'available' && st !== 'cancelled' && _classKey_(x) === joinClassKey;
    });
    return _stepProblem_(s, e, { list: list, coaches: coaches, bh: bh, rules: rules, off: off, bookings: bookings, coachId: String(coachId || ''), grid: !allowPast && !joining });
  }
  const cache = {};
  for (let t = _hourFloor_(s.getTime()); t < e.getTime(); t += 3600000) {
    const w = _wibParts_(new Date(t));
    if (!_studioOpenAt_(bh[w.day], w.hour)) return { code: 'closed', message: 'Jam ini di luar jam operasional.' };
    const day = cache[w.date] || (cache[w.date] = _freeSlots_({ businessHours: bh, coaches: coaches, onlyCoach: String(coachId || ''), rules: rules, timeOff: off, bookings: bookings, from: w.date, days: 1, now: new Date(0) })[0]);
    const hr = Array.from(day.hours).find(function(x) { return x.hour === w.hour; });
    if (!hr || hr.off) return { code: 'unavailable', message: 'Jam ini tidak tersedia.' };
    if (hr.free <= 0) return { code: 'taken', message: 'Jam ini sudah dibooking. Pilih jam lain.' };
  }
  return null;
}

/** Peringatan (tidak memblokir) untuk booking buatan pemilik. */
function _slotWarnings_(start, end, excludeId, coachId) {
  const p = _slotProblem_(start, end, excludeId, true, '', null, _activeCoaches_().length > 1 ? String(coachId || '') : '');
  if (!p) return [];
  if (p.code === 'closed') return ['Di luar jam operasional.'];
  if (p.code === 'taken') return ['Jam ini sudah ada booking.'];
  const a = new Date(start).getTime(), b = new Date(end).getTime(), one = _activeCoaches_();
  if (_kalHit_(_kalBusy_(), String(coachId || '') || (one.length === 1 ? one[0].id : ''), a, b)) return ['Bertepatan dengan acara di Google Calendar.'];
  return [_coachTimeOff_(false).length ? 'Di luar jam kerja atau bertepatan dengan cuti.' : 'Di luar jam kerja.'];
}

/**
 * Murni: jam pengganti untuk booking yang bentrok. Hanya waktu yang keluar (tanpa nama, nomor, ID).
 * days = keluaran _freeSlots_; req = {start, end} (sudah dibulatkan); o = { own:[{start,end}], avoid:[ISO], n:3 }.
 * Jam h cocok kalau jam h .. h+ceil(durasi/60)-1 di hari itu semuanya kosong (free>0, bukan off, bukan past).
 * Urutan: 'day' = hari yang sama, paling dekat ke jam diminta (jam yang lebih siang menang kalau seri), maks 2;
 * 'hour' = jam yang sama 1–7 hari berikutnya; 'near' = sisanya, paling dekat ke waktu diminta. Total maks n.
 * Hari dengan step (T-3503): tiap jam mulai dicek sendiri, lamanya dari slot itu, dan hasilnya juga membawa t dan dur.
 * → [{ start, end, date, hour, group }]
 */
function _slotAlternatives_(days, req, o) {
  o = o || {};
  const n = o.n || 3;
  const rs = new Date(req && req.start).getTime(), re = new Date(req && req.end).getTime();
  if (isNaN(rs) || isNaN(re) || re <= rs) return [];
  const dur = re - rs, need = Math.max(1, Math.ceil(dur / 3600000));
  const rw = _wibParts_(new Date(rs));
  const own = [], ownReal = [];
  (o.own || []).forEach(function(b) {
    const s = new Date(b.start).getTime(), e = new Date(b.end || b.start).getTime();
    if (isNaN(s) || isNaN(e)) return;
    ownReal.push({ s: s, e: e });
    const bs = _hourFloor_(s);   // sama dengan server: dari jam bulat, sampai akhir sesungguhnya
    own.push({ s: bs, e: Math.max(bs + (e - s), e) });
  });
  const avoid = {};
  (o.avoid || []).forEach(function(a) { const t = new Date(a).getTime(); if (!isNaN(t)) avoid[t] = true; });
  const pool = [];
  (days || []).forEach(function(d) {
    if (d.step) {
      Array.from(d.hours || []).forEach(function(x) {
        if (!(x.free > 0) || x.off || x.past) return;
        const s = _tzAt_(d.date, x.t + ':00'), e = s + x.dur * 60000;
        if (s === rs || avoid[s] || ownReal.some(function(b) { return b.s < e && b.e > s; })) return;
        const p = x.t.split(':');
        pool.push({ s: s, e: e, date: d.date, hour: x.hour, at: Number(p[0]) + Number(p[1]) / 60, t: x.t, dur: x.dur });
      });
      return;
    }
    const byHour = {};
    Array.from(d.hours || []).forEach(function(x) { byHour[x.hour] = x; });
    Array.from(d.hours || []).forEach(function(x) {
      for (let k = 0; k < need; k++) {
        const y = byHour[x.hour + k];
        if (!y || !(y.free > 0) || y.off || y.past) return;
      }
      const s = _tzAt_(d.date, ('0' + x.hour).slice(-2) + ':00:00'), e = s + dur;
      if (s === rs || avoid[s]) return;
      if (own.some(function(b) { return b.s < e && b.e > s; })) return;
      pool.push({ s: s, e: e, date: d.date, hour: x.hour, at: x.hour });
    });
  });
  const dayGap = function(date) { return Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(rw.date + 'T00:00:00Z')) / 86400000); };
  const rt = _tzTime_(rs).split(':'), want = (days || []).some(function(d) { return d.step; }) ? Number(rt[0]) + Number(rt[1]) / 60 : rw.hour;
  const picked = [], seen = {};
  const take = function(c, group) {
    if (picked.length >= n || seen[c.s]) return;
    seen[c.s] = true;
    const alt = { start: new Date(c.s).toISOString(), end: new Date(c.e).toISOString(), date: c.date, hour: c.hour, group: group };
    if (c.t) { alt.t = c.t; alt.dur = c.dur; }
    picked.push(alt);
  };
  pool.filter(function(c) { return c.date === rw.date; })
    .sort(function(a, b) { return Math.abs(a.at - want) - Math.abs(b.at - want) || b.at - a.at; })
    .slice(0, 2).forEach(function(c) { take(c, 'day'); });
  pool.filter(function(c) { const g = dayGap(c.date); return c.at === want && g >= 1 && g <= 7; })
    .sort(function(a, b) { return a.s - b.s; })
    .forEach(function(c) { take(c, 'hour'); });
  pool.slice().sort(function(a, b) { return Math.abs(a.s - rs) - Math.abs(b.s - rs) || b.s - a.s; })
    .forEach(function(c) { take(c, 'near'); });
  return picked;
}

/**
 * Jawaban "bentrok" untuk booking klien dengan opts.soft (tidak ada yang ditulis). all & ver dibaca di dalam lock
 * (ver lebih dulu), jadi openSlots langsung ditulis ulang ke cache. own = jadwal klien itu sendiri ({start,end});
 * excludeId = jadwal yang sedang dipindah (kursinya dianggap kosong untuk jam pengganti); avoid = jam yang tidak
 * boleh ditawarkan (ISO).
 */
function _bookConflict_(code, message, req, all, ver, own, excludeId, avoid, coachId) {
  const now = new Date();
  const horizon = _portalHorizonDays_();
  const payload = _slotsPayload_(all, ver, true);
  coachId = String(coachId || '');
  // Saran jam: dari jam kosong coach yang dipilih (dua coach atau lebih), atau semua coach (solo).
  let days = coachId && payload.openSlotsByCoach && payload.openSlotsByCoach[coachId] ? payload.openSlotsByCoach[coachId] : payload.openSlots;
  if (excludeId) {
    const rest = all.filter(function(x) { return String(x.id) !== String(excludeId); });
    days = _freeSlots_({
      businessHours: _businessHours_(), coaches: _activeCoaches_().map(_slotCoach_), onlyCoach: coachId,
      rules: _coachRules_(), timeOff: _slotOff_(), bookings: _slotBookings_(rest), from: _wibParts_(now).date, days: horizon, now: now
    });
  }
  return Object.assign({
    status: 'conflict', code: code, message: message, coachId: coachId,
    requested: { start: req.start, end: req.end },
    alternatives: _slotAlternatives_(days, req, { own: own || [], avoid: avoid || [], n: 3 })
  }, payload);
}

/** Jadwal milik klien sendiri untuk browser: semua kolom kecuali nomor WA. */
function _ownScheduleOut_(x) {
  const own = Object.assign({}, x);
  delete own.phone;
  return own;
}

/** Jadwal klien sendiri yang masih aktif (bukan batal/available), opsional tanpa satu ID. Bentuk {start,end}. */
function _ownActiveRows_(memberId, all, excludeId) {
  return all.filter(function(x) {
    const st = String(x.status || '').toLowerCase();
    return st !== 'available' && st !== 'cancelled' && String(x.memberId).trim() === String(memberId).trim() &&
      String(x.id) !== String(excludeId || '');
  }).map(function(x) { return { start: x.start, end: x.end }; });
}

// ── 📂 Admin: jam kerja & cuti ──────────────────────────────────────────────

function _validDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const p = String(s).split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
}

/** Jam kerja mingguan + cuti satu coach (default: coach "Ini saya"). Termasuk catatan cuti. */
function getCoachAvailability(token, coachId) {
  requireAdmin_(token);
  const id = String(coachId || (_selfCoach_() || {}).id || '');
  const week = {};
  COACH_DAY_NAMES.forEach(function(d) { week[d] = []; });
  _coachRules_().filter(function(r) { return r.coachId === id; }).forEach(function(r) {
    if (week[r.hari]) week[r.hari].push([r.startHour, r.endHour]);
  });
  const today = _wibParts_(new Date()).date, cutoff = _addDaysIso_(today, -30);
  return {
    coachId: id, week: week, hasRules: _coachRules_().some(function(r) { return r.coachId === id; }),
    timeOff: _coachTimeOff_(true).filter(function(o) { return o.coachId === id && o.to >= cutoff; }),
    businessHours: _businessHours_(),
    sesi: _coachSesi_(id)   // T-3503: {dur, gap} dalam menit; bawaan 60 / 0
  };
}

function _coachSesi_(coachId) {
  const c = _activeCoaches_().find(function(x) { return x.id === coachId; });
  return { dur: c ? c.dur : 60, gap: c ? c.gap : 0 };
}

/** week = { senin: [[6,10],[16,20]], ... }. Menggantikan semua aturan coach itu. week kosong = ikut jam operasional.
 *  sesi = {dur, gap} (menit, opsional; tanpa itu lama sesi & jeda tidak disentuh). Sesi yang sudah dibooking tidak pernah
 *  dipindah: jawabannya membawa offGrid = jumlah sesi mendatang yang tidak pas dengan jam baru. */
function saveCoachAvailabilityImpl_(token, coachId, week, sesi) {
  requireAdmin_(token);
  coachId = String(coachId || '');
  if (!_activeCoaches_().some(function(c) { return c.id === coachId; })) throw new Error('Pilih coach yang aktif.');
  week = week || {};
  const setSesi = sesi && typeof sesi === 'object' ? _sesiValidate_(sesi) : null;
  const bh = _businessHours_();
  const rows = [];
  COACH_DAY_NAMES.forEach(function(day, dow) {
    const ranges = (week[day] || []).map(function(r) { return [Number(r[0]), Number(r[1])]; }).sort(function(a, b) { return a[0] - b[0]; });
    if (ranges.length > 3) throw new Error('Maksimal 3 rentang jam per hari.');
    ranges.forEach(function(r, i) {
      if (!Number.isInteger(r[0]) || !Number.isInteger(r[1]) || r[0] >= r[1]) throw new Error('Jam mulai harus lebih kecil dari jam selesai (' + day + ').');
      // Istirahat studio dipotong sendiri oleh mesin slot, dan hari tutup tidak memakai jam ini: jam coach tetap tersimpan.
      const lim = _studioRanges_(bh[dow]).length ? bh[dow] : [0, 24];
      if (r[0] < lim[0] || r[1] > lim[1]) throw new Error('Jam kerja ' + day + ' harus di dalam jam operasional studio.');
      if (i > 0 && r[0] < ranges[i - 1][1]) throw new Error('Rentang jam ' + day + ' tidak boleh saling tumpang tindih.');
      rows.push([coachId, day, ('0' + r[0]).slice(-2) + ':00', ('0' + r[1]).slice(-2) + ':00']);
    });
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getOrCreateSheet_('CoachAvailability', COACH_AVAIL_HEADERS);
    sheet.getRange('C:D').setNumberFormat('@');
    const data = sheet.getDataRange().getValues();
    for (let i = data.length - 1; i >= 1; i--) if (String(data[i][0]).trim() === coachId) sheet.deleteRow(i + 1);
    rows.forEach(function(r) { _appendRow_(sheet, r); });
    if (setSesi) {
      const ctx = _ensureCoachSchema_(), row = _coachesAll_().find(function(c) { return c.id === coachId; })._row;
      ctx.sheet.getRange(row, ctx.idx.dur + 1).setValue(setSesi.dur === 60 ? '' : setSesi.dur);   // bawaan = kosong
      ctx.sheet.getRange(row, ctx.idx.gap + 1).setValue(setSesi.gap || '');
    }
    _bustSlots_();   // sesudah menulis: buang cache jam kosong
    const out = { status: 'success', count: rows.length };
    if (setSesi) {
      out.sesi = setSesi;
      out.offGrid = _offGridCount_(coachId, setSesi, rows.map(function(r) { return { coachId: r[0], hari: r[1], startHour: _hourCell_(r[2]), endHour: _hourCell_(r[3]) }; }));
    }
    return out;
  } finally {
    lock.releaseLock();
  }
}

function _timeOffClashes_(coachId, o) {
  const out = [], step = _isStep_(_coachSesi_(coachId));
  // Login coach: hanya sesinya sendiri (sesi tanpa coach bisa milik klien coach lain, lengkap dengan nomornya).
  _scopeSchedules_(_getSchedulesAll_()).forEach(function(s) {
    const st = String(s.status || '').toLowerCase();
    if (st === 'completed' || st === 'cancelled' || st === 'available') return;
    if (s.coachId && s.coachId !== coachId) return;
    const d = new Date(s.start);
    if (isNaN(d.getTime())) return;
    const w = _wibParts_(d);
    if (w.date < o.from || w.date > o.to) return;
    if (o.hourFrom !== null && !(w.hour >= o.hourFrom && w.hour < o.hourTo)) {
      // T-3503: sesi 09.30–10.15 juga bentrok dengan cuti mulai jam 10.
      if (!step || w.hour >= o.hourTo || new Date(s.end || s.start).getTime() <= _tzAt_(w.date, ('0' + o.hourFrom).slice(-2) + ':00:00')) return;
    }
    out.push({ scheduleId: s.id, memberId: s.memberId, memberName: s.title, phone: s.phone, start: s.start, end: s.end });
  });
  return out;
}

/** data = { coachId?, from, to, hourFrom?, hourTo?, note? }. coachId '*' = semua coach aktif (pemilik saja). Mengembalikan jadwal yang bentrok; tidak ada yang dibatalkan. */
function addCoachTimeOff(token, data) {
  requireAdmin_(token);
  data = data || {};
  const active = _activeCoaches_().map(function(c) { return String(c.id); });
  const coachId = String(data.coachId || (_selfCoach_() || {}).id || '');
  const ids = coachId === '*' ? active : active.indexOf(coachId) === -1 ? [] : [coachId];
  if (!ids.length) throw new Error('Pilih coach yang aktif.');
  const from = String(data.from || ''), to = String(data.to || data.from || '');
  if (!_validDate_(from) || !_validDate_(to)) throw new Error('Tanggal cuti tidak valid.');
  if (to < from) throw new Error('Tanggal selesai tidak boleh sebelum tanggal mulai.');
  const days = (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000 + 1;
  if (days > 120) throw new Error('Cuti maksimal 120 hari.');
  const hasH = !(data.hourFrom === '' || data.hourFrom == null) || !(data.hourTo === '' || data.hourTo == null);
  let hourFrom = null, hourTo = null;
  if (hasH) {
    hourFrom = Number(data.hourFrom); hourTo = Number(data.hourTo);
    if (!Number.isInteger(hourFrom) || !Number.isInteger(hourTo) || hourFrom < 0 || hourTo > 24 || hourFrom >= hourTo) throw new Error('Jam cuti tidak valid: jam mulai harus lebih kecil dari jam selesai.');
  }
  const note = String(data.note || '').trim();
  if (note.length > 100) throw new Error('Catatan maksimal 100 karakter.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getOrCreateSheet_('CoachTimeOff', COACH_TIMEOFF_HEADERS);
    sheet.getRange('C:F').setNumberFormat('@');
    const base = 'OFF-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
    const rowIds = ids.map(function(cid, i) {
      const id = i ? base + '-' + i : base;
      _appendRow_(sheet, [id, cid, from, to, hourFrom === null ? '' : ('0' + hourFrom).slice(-2) + ':00', hourTo === null ? '' : ('0' + hourTo).slice(-2) + ':00', note, new Date().toISOString()]);
      return id;
    });
    _bustSlots_();   // sesudah menulis: buang cache jam kosong
    const seen = {}, clashes = [];   // sesi tanpa coach bentrok dengan setiap coach: cukup sekali
    ids.forEach(function(cid) {
      _timeOffClashes_(cid, { from: from, to: to, hourFrom: hourFrom, hourTo: hourTo }).forEach(function(c) {
        if (!seen[c.scheduleId]) { seen[c.scheduleId] = true; clashes.push(c); }
      });
    });
    return { status: 'success', id: rowIds[0], clashes: clashes };
  } finally {
    lock.releaseLock();
  }
}

function deleteCoachTimeOff(token, id) {
  requireAdmin_(token);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CoachTimeOff');
    if (!sheet) throw new Error('Cuti tidak ditemukan.');
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(id)) {
        sheet.deleteRow(i + 1);
        _bustSlots_();   // sesudah menulis: buang cache jam kosong
        return { status: 'success' };
      }
    }
    throw new Error('Cuti tidak ditemukan.');
  } finally {
    lock.releaseLock();
  }
}


// #############################################################################
// 📁 11_COACH_HUB — Beranda Coach: hari ini, statistik, target (Phase E3)
// #############################################################################

const COACH_TARGETS = {
  sesi: { key: 'COACH_TARGET_SESI', label: 'Sesi', min: 1, max: 500 },
  klienAktif: { key: 'COACH_TARGET_KLIEN_AKTIF', label: 'Klien aktif', min: 1, max: 200 },
  pendapatan: { key: 'COACH_TARGET_PENDAPATAN', label: 'Pendapatan (estimasi)', min: 0, max: 1000000000 },
  klienBaru: { key: 'COACH_TARGET_KLIEN_BARU', label: 'Klien baru', min: 1, max: 100 }
};

/** Simpan target bulanan. Nilai kosong menghapus target (tidak ditampilkan). */
function saveCoachTargets(token, targets) {
  requireAdmin_(token);
  targets = targets || {};
  const clean = {};
  Object.keys(COACH_TARGETS).forEach(function(k) {
    if (!Object.prototype.hasOwnProperty.call(targets, k)) return;
    const v = targets[k];
    if (v === '' || v == null) { clean[k] = ''; return; }
    const n = Number(v), b = COACH_TARGETS[k];
    if (!Number.isInteger(n) || n < b.min || n > b.max) throw new Error('Target ' + b.label + ' harus bilangan bulat antara ' + b.min + ' dan ' + b.max + '.');
    clean[k] = n;
  });
  const props = PropertiesService.getScriptProperties();
  Object.keys(clean).forEach(function(k) {
    if (clean[k] === '') props.deleteProperty(COACH_TARGETS[k].key); else props.setProperty(COACH_TARGETS[k].key, String(clean[k]));
  });
  return { status: 'success' };
}

/** Murni: pesan "di jalur" untuk target bulanan. */
function _targetPace_(goal, actual, day, daysInMonth) {
  const pace = Math.ceil(goal * day / daysInMonth);
  return { pace: pace, onPace: actual >= pace };
}

/** Murni-ish: ringkasan Beranda Coach untuk tanggal `now`. */
/**
 * Fase W: tanggal 'yyyy-MM-dd' di WIB (UTC+7, Asia/Jakarta tanpa DST) lewat hitungan, tanpa Utilities.formatDate.
 * Dipakai di loop atas ribuan sesi (hub, sinyal, perawatan); formatDate adalah panggilan layanan dan lambat jika diulang. '' bila tanggal tak terbaca.
 */
function _wibDate_(d) {
  const t = d instanceof Date ? d.getTime() : new Date(d).getTime();
  return isNaN(t) ? '' : _tzDay_(t);
}
function _coachHub_(now, tr) {
  const scopeC = _scopeCoach_();   // Fase AE: coach yang login = "saya", hanya kliennya
  const self = scopeC ? _coachById_(scopeC) : _tp_(tr, 'hub.self', _selfCoach_);
  const wib = _wibParts_(now);
  const mine = function(s) { return scopeC ? s.coachId === scopeC : (!s.coachId || (self && s.coachId === self.id)); };
  const all = _getSchedulesAll_().filter(mine);
  const done = all.filter(function(s) { return String(s.status || '').toLowerCase() === 'completed'; });
  const dateOf = function(s) {
    const d = new Date(s.completedAt || s.start);
    return isNaN(d.getTime()) ? null : _wibDate_(d);
  };
  const hoursOf = function(s) {
    const a = new Date(s.start), b = new Date(s.end || s.start);
    return isNaN(a.getTime()) || isNaN(b.getTime()) ? 0 : Math.max(0, (b - a) / 3600000);
  };
  const monthKey = wib.date.slice(0, 7), weekStart = _weekStart_(wib.date), weekEnd = _addDaysIso_(weekStart, 6);
  const stats = { weekSessions: 0, weekHours: 0, monthSessions: 0, monthHours: 0, activeClients: 0, streak: 0 };
  const weeks = {};
  done.forEach(function(s) {
    const d = dateOf(s);
    if (!d) return;
    weeks[_weekStart_(d)] = true;
    if (d >= weekStart && d <= weekEnd) { stats.weekSessions++; stats.weekHours += hoursOf(s); }
    if (d.slice(0, 7) === monthKey) { stats.monthSessions++; stats.monthHours += hoursOf(s); }
  });
  stats.weekHours = Math.round(stats.weekHours * 10) / 10;
  stats.monthHours = Math.round(stats.monthHours * 10) / 10;
  stats.streak = _streak_(weeks, wib.date);
  const members = _scopeMembers_(_tp_(tr, 'hub.members', _getMembersAll_));
  stats.activeClients = members.filter(function(m) { return Number(m.totalSessions) > Number(m.usedSessions); }).length;

  const today = all.filter(function(s) {
    const st = String(s.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'available') return false;
    const d = new Date(s.start);
    return !isNaN(d.getTime()) && _wibDate_(d) === wib.date;
  }).sort(function(a, b) { return new Date(a.start) - new Date(b.start); }).map(function(s) {
    // "Fokus" = fokus berikutnya dari catatan sesi sebelumnya klien ini (bukan sesi hari ini).
    const prev = s.memberId ? _notesForMember_(s.memberId).filter(function(n) { return n.scheduleId !== String(s.id) && n.fokus; })[0] : null;
    return { id: s.id, memberId: s.memberId, memberName: s.title, start: s.start, end: s.end, status: String(s.status || '').toLowerCase(), fokus: prev ? prev.fokus : '' };
  });

  const props = PropertiesService.getScriptProperties();
  const p = wib.date.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
  const targets = [];
  if (!scopeC) Object.keys(COACH_TARGETS).forEach(function(k) {   // target bulanan milik pemilik
    const goal = _numProp_(COACH_TARGETS[k].key, NaN);
    if (isNaN(goal) || goal <= 0) return;
    let actual = 0;
    if (k === 'sesi') actual = stats.monthSessions;
    else if (k === 'klienAktif') actual = stats.activeClients;
    else if (k === 'pendapatan') actual = _tp_(tr, 'hub.revenue', function() { return _revenueSummary_(p[1], p[0]).total; });
    else if (k === 'klienBaru') {
      _membersLogValues_().slice(1).forEach(function(r) {
        if (String(r[3]) !== 'Baru') return;
        const t = r[2] instanceof Date ? [0, r[2].getMonth() + 1, r[2].getFullYear()] : String(r[2] || '').trim().split('/');
        if (t.length === 3 && parseInt(t[1], 10) === p[1] && parseInt(t[2], 10) === p[0]) actual++;
      });
    }
    const pace = k === 'klienAktif' ? { pace: goal, onPace: actual >= goal } : _targetPace_(goal, actual, p[2], daysInMonth);
    targets.push({ key: k, label: COACH_TARGETS[k].label, goal: goal, actual: actual, pace: pace.pace, onPace: pace.onPace });
  });
  const hubOut = {
    selfName: self ? self.name : '', solo: _activeCoaches_().length === 1, date: wib.date,
    today: today, stats: stats, targets: targets,
    care: _tp_(tr, 'hub.care', function() { return _careList_(now); }),
    feedback: _tp_(tr, 'hub.feedback', function() { return _feedbackSummary_(now.getTime()); }),
    reviews: _tp_(tr, 'hub.reviews', function() { try { return _rvHub_(scopeC || (self ? self.id : '')); } catch (e) { return null; } }),   // Fase AK: kartu + tab Ulasan
    workouts: _tp_(tr, 'hub.workouts', _workoutHubList_),
    nutrition: _tp_(tr, 'hub.nutrition', _nutHubList_),
    programAuto: _tp_(tr, 'hub.programAuto', _pgHubList_),
    holds: _tp_(tr, 'hub.holds', function() { try { return _holdHubList_(members); } catch (e) { return []; } }),   // Fase AD1
    rawTargets: Object.keys(COACH_TARGETS).reduce(function(o, k) { const n = _numProp_(COACH_TARGETS[k].key, NaN); o[k] = isNaN(n) ? '' : n; return o; }, {})
  };
  if (!scopeC) return hubOut;
  const ids = {};
  members.forEach(function(m) { ids[String(m.id)] = true; });
  ['care', 'feedback', 'workouts', 'nutrition', 'programAuto', 'holds'].forEach(function(k) { hubOut[k] = _scopeDeep_(hubOut[k], ids); });
  hubOut.rawTargets = {};
  return hubOut;
}

/** Ringkasan satu bulan (y, m=1-12): sesi & jam selesai, klien baru, pendapatan, dan hasil tiap target. */
function _monthSummary_(y, m) {
  const self = _selfCoach_();
  const key = y + '-' + ('0' + m).slice(-2);
  let sessions = 0, hours = 0, newClients = 0;
  _getSchedulesAll_().forEach(function(s) {
    if (String(s.status || '').toLowerCase() !== 'completed') return;
    if (s.coachId && self && s.coachId !== self.id) return;
    const d = new Date(s.completedAt || s.start);
    if (isNaN(d.getTime()) || _wibDate_(d).slice(0, 7) !== key) return;
    sessions++;
    const a = new Date(s.start), b = new Date(s.end || s.start);
    if (!isNaN(a.getTime()) && !isNaN(b.getTime())) hours += Math.max(0, (b - a) / 3600000);
  });
  _membersLogValues_().slice(1).forEach(function(r) {
    if (String(r[3]) !== 'Baru') return;
    const t = r[2] instanceof Date ? [0, r[2].getMonth() + 1, r[2].getFullYear()] : String(r[2] || '').trim().split('/');
    if (t.length === 3 && parseInt(t[1], 10) === m && parseInt(t[2], 10) === y) newClients++;
  });
  const revenue = _revenueSummary_(m, y).total;
  hours = Math.round(hours * 10) / 10;
  const actual = { sesi: sessions, pendapatan: revenue, klienBaru: newClients };
  const targets = [];
  ['sesi', 'pendapatan', 'klienBaru'].forEach(function(k) {
    const goal = _numProp_(COACH_TARGETS[k].key, NaN);
    if (!isNaN(goal) && goal > 0) targets.push({ key: k, label: COACH_TARGETS[k].label, goal: goal, actual: actual[k] });
  });
  return { sessions: sessions, hours: hours, newClients: newClients, revenue: revenue, targets: targets };
}

function getCoachHub(token) {
  requireAdmin_(token);
  return _coachHub_(new Date());
}


// #############################################################################
// 📁 12_CLIENT_CARE — Catatan privat, form kesehatan, assessment, tes kebugaran (Phase E4)
// #############################################################################
//
// DATA SENSITIF. Hanya admin (atau klien itu sendiri untuk bagiannya) yang boleh membacanya.
// Tidak boleh masuk: _memberPublicProfile_, getMembers, getPublicSchedules, getMyProgress,
// cache panel, Telegram, email, atau log (lihat docs/coach/Agent.md aturan 5 dan 6).

const MEMBER_FLAG_COL = 19, MEMBER_NOTES_COL = 20, MEMBER_BIRTH_COL = 21, MEMBER_SNOOZE_COL = 22;   // S, T, U, V
const MEMBER_CARE_HEADERS = { 19: 'Perhatian', 20: 'Catatan Privat', 21: 'Tanggal Lahir', 22: 'Perhatian Ditunda' };
const ASSESSMENT_HEADERS = ["ID", "Member ID", "Tanggal", "Tujuan Utama", "Riwayat Latihan", "Preferensi Jadwal", "Motivasi", "Catatan Coach", "Diubah Pada", "Lemak Tubuh (%)", "Dada (cm)", "Lengan (cm)", "Pinggul (cm)"];
const FITNESS_HEADERS = ["ID", "Member ID", "Tanggal", "Tes", "Nilai", "Dicatat Oleh", "Diubah Pada"];
const HEALTH_HEADERS = ["ID", "Member ID", "Tanggal", "Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Cedera/Operasi", "Obat Rutin", "Kondisi Lain", "Persetujuan", "Ditinjau Pada", "Catatan Coach", "Dibuat Pada"];
const FITNESS_TESTS = [
  { id: 'pushup', label: 'Push-up', unit: 'kali / 1 menit', better: 'higher', min: 0, max: 300 },
  { id: 'plank', label: 'Plank', unit: 'detik', better: 'higher', min: 0, max: 3600 },
  { id: 'squat', label: 'Squat', unit: 'kali / 1 menit', better: 'higher', min: 0, max: 300 },
  { id: 'sit-reach', label: 'Sit and reach', unit: 'cm', better: 'higher', min: -40, max: 80 },
  { id: 'nadi-istirahat', label: 'Detak jantung istirahat', unit: 'bpm', better: 'lower', min: 30, max: 220 },
  // Fase AI (T-2921b, docs/gerakan/Level.md §3): tes level. Hasil level sendiri (id 'level') dan cek angkat tidak tampil di sini.
  { id: 'pushup-max', label: 'Push-up maksimal', unit: 'kali', better: 'higher', min: 0, max: 300 },
  { id: 'kursi-30', label: 'Duduk-berdiri 30 detik', unit: 'kali', better: 'higher', min: 0, max: 80 }
];
const HEALTH_QUESTIONS = [
  'Pernah dikatakan dokter bahwa jantungmu bermasalah, dan sebaiknya berolahraga hanya dengan pengawasan?',
  'Apakah dadamu terasa sakit saat berolahraga atau beraktivitas?',
  'Dalam sebulan terakhir, apakah kamu pernah nyeri dada saat tidak sedang berolahraga?',
  'Apakah kamu pernah hilang keseimbangan karena pusing, atau pernah pingsan?',
  'Apakah ada masalah tulang atau sendi yang bisa memburuk karena olahraga?',
  'Apakah kamu sedang minum obat untuk tekanan darah atau masalah jantung?',
  'Apakah ada alasan lain kamu sebaiknya tidak berolahraga berat (hamil, baru operasi, dll)?'
];

function _careStr_(v, max, label) {
  const t = String(v == null ? '' : v).trim();
  if (t.length > max) throw new Error(label + ' maksimal ' + max + ' karakter.');
  return t;
}

function _memberRowOrThrow_(memberId) {
  const id = String(memberId == null ? '' : memberId).trim();
  const found = _findMemberRow_(function(row) { return String(row[0]).trim() === id; });
  if (!found) throw new Error('Klien tidak ditemukan.');
  return found;
}

function _ensureCareColumns_(sheet) {
  Object.keys(MEMBER_CARE_HEADERS).forEach(function(col) {
    const cell = sheet.getRange(1, Number(col));
    if (cell.getValue() === '') { cell.setValue(MEMBER_CARE_HEADERS[col]); cell.setFontWeight('bold'); }
  });
}

function _careSheet_(name, headers) { return getOrCreateSheet_(name, headers); }

/** Baris terbaru (terakhir ditulis) milik klien dari sheet; null kalau belum ada. */
function _latestRowFor_(sheetName, memberId) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sheet) return null;
  const rows = _sheetRowsMemo_(sheetName);   // sekali per bundle; di luar bundle selalu bacaan baru
  for (let i = rows.length - 1; i >= 0; i--) if (String(rows[i][1]).trim() === memberId) return { row: rows[i], rowNum: i + 2, sheet: sheet };
  return null;
}

function _fitnessByMember_(memberId) {
  const out = {};
  FITNESS_TESTS.forEach(function(t) { out[t.id] = []; });
  // Satu bacaan per bundle (_sheetRowsMemo_), dipakai bersama bagian level latihan (Fase AI).
  _sheetRowsMemo_('FitnessTests').forEach(function(r) {
    if (String(r[1]).trim() !== memberId || !out[String(r[3])]) return;
    out[String(r[3])].push({ id: String(r[0]), tanggal: _isoDateCell_(r[2]), nilai: Number(r[4]) });
  });
  Object.keys(out).forEach(function(k) { out[k].sort(function(a, b) { return a.tanggal < b.tanggal ? -1 : (a.tanggal > b.tanggal ? 1 : 0); }); });
  return out;
}

function _fitnessSummary_(byTest) {
  return FITNESS_TESTS.map(function(t) {
    const list = byTest[t.id] || [];
    const first = list.length ? list[0] : null, latest = list.length ? list[list.length - 1] : null;
    const change = (first && latest && list.length > 1) ? Math.round((latest.nilai - first.nilai) * 10) / 10 : null;
    const improved = change === null ? null : (t.better === 'lower' ? change < 0 : change > 0);
    return { id: t.id, label: t.label, unit: t.unit, better: t.better, first: first, latest: latest, change: change, improved: improved, count: list.length };
  }).filter(function(x) { return x.count > 0; });
}

/** Admin: semua data perawatan satu klien (catatan privat, kesehatan, assessment, tes). */
/**
 * Halaman klien di panel (Fase K2): PR, progres, perawatan, dan program dalam SATU panggilan.
 * Tiap bagian sama persis dengan fungsi lamanya; bagian yang gagal diberi {error}. Hanya admin.
 */
function getClientBundle(token, memberId) {
  requireAdmin_(token);
  const tr = _traceStart_();
  return _withMemberMemo_(function() { return getClientBundleImpl_(token, memberId, tr); });
}
function getClientBundleImpl_(token, memberId, tr) {
  const ver = _memberVer_(memberId);   // sebelum sheet data dibaca
  // Data perawatan ikut di sini: disimpan sebentar di CacheService server (izin pemilik), TTL pendek 30–300 dtk (bawaan 180).
  const ckey = ver && _payloadCacheOn_() ? 'cb:' + String(memberId).trim() + ':' + _todayWib_() + ':' + ver : '';
  if (ckey) {
    const hit = _payloadGet_(ckey);
    if (hit) {
      const ms = _traceEnd_(tr, 'getClientBundle:hit');
      if (ms) { ms.hit = true; hit.ms = ms; }
      return hit;
    }
  }
  const part = function (name, fn) { try { return _tp_(tr, name, fn); } catch (err) { return { error: String(err && err.message || err) }; } };
  const result = _plainJson_(_withSchedulesMemo_(function () {
    const progress = part('progress', function () { return getMemberProgress(token, memberId); });
    const workout = part('workout', function () { return getWorkoutLog(token, memberId); });
    const program = part('program', function () { return getMemberProgram(token, memberId); });
    const care = part('care', function () { return getClientCare(token, memberId); });
    let mrow = null;
    const memberRow = function() { return mrow || (mrow = _memberRowOrThrow_(memberId).row); };
    const insight = part('insight', function () {
      const row = memberRow();
      const bodyFat = care && care.assessment && care.assessment.bodyFat !== '' && care.assessment.bodyFat != null ? Number(care.assessment.bodyFat) : null;
      return _insightFor_(row, 'coach', { progress: progress, workout: workout, bodyFat: bodyFat });
    });
    const tasks = part('tasks', function () { return getTasksForMember(token, memberId); });
    const nutrition = part('nutrition', function () { return getClientNutrition(token, memberId); });
    const programGen = part('programGen', function () { return _programGenFor_(memberRow(), true); });
    return {
      ver: ver,
      day: _todayWib_(),
      tasks: tasks,
      progress: progress,
      care: care,
      program: program,
      workout: workout,
      nutrition: nutrition,
      programGen: programGen,
      // Fase AI (T-2953): tukar gerakan klien (Kembalikan, Kunci gerakan ini).
      swaps: part('swaps', function () { return _tukarAdminFor_(memberRow()); }),
      // Fase AC: catatan sesi terakhir (briefing, "Fokus terakhir", isi awal lembar catatan) dan tugas coach untuk klien ini.
      notes: part('notes', function () { return _notesForMember_(String(memberRow()[0]).trim()).slice(0, CLIENT_NOTES_MAX); }),
      todo: part('todo', function () { return _coachTodoFor_(memberRow(), { tasks: tasks, care: care, nutrition: nutrition, program: program, programGen: programGen }); }),
      // Fase X: kartu atlet dan level klien (baca saja) supaya coach melihat yang sama dengan klien.
      athlete: part('athlete', function () { const x = _portalXFor_(memberRow(), { progress: progress, workout: workout }); return { profile: x.profile, level: x.level, moments: x.moments }; }),   // Fase AC: momen untuk tab Progres coach
      foodLog: part('foodLog', function () { return getClientFoodLog(token, memberId); }),
      holds: part('holds', function () { return _holdMemberHistory_(memberId, _todayWib_(), true); }),   // Fase AD1 (catatan: admin saja)
      share: part('share', function () { const row = _memberRowOrThrow_(memberId).row; return _shareFor_(row, workout, progress); }),
      insight: insight,
      asesmen: part('asesmen', function () { return _agForAdmin_(memberRow()); }),   // Fase AT: null = fitur mati
      rencana: part('rencana', function () { return _rgForAdmin_(memberRow()); }),
      ms: _traceEnd_(tr, 'getClientBundle')
    };
  }));
  if (ckey && !_anyPartFailed_(result)) {
    const copy = Object.assign({}, result);
    delete copy.ms;
    _payloadPut_(ckey, copy, Math.max(30, Math.min(1800, Math.floor(_numProp_('CLIENT_BUNDLE_CACHE_SECONDS', 900)))));
  }
  return result;
}

const CLIENT_NOTES_MAX = 10;

/** Kumpulkan masukan _coachTodoCalc_ untuk satu klien dari bagian bundle yang sudah dibaca (pre) + jadwal dan permintaan perpanjang. */
function _coachTodoFor_(row, pre) {
  pre = pre || {};
  const ok = function(x) { return x && !x.error ? x : null; };
  const id = String(row[0]).trim(), today = _todayWib_(), now = Date.now();
  const total = parseInt(row[8], 10) || 0, used = parseInt(row[9], 10) || 0;
  const joined = _parseTanggalDMY_(row[4]);
  let lastDone = '', hasUpcoming = false, sessionToday = false;
  _getSchedulesAll_().forEach(function(s) {
    if (String(s.memberId).trim() !== id) return;
    const st = String(s.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'available') return;
    const t = new Date(s.start).getTime();
    if (isNaN(t)) return;
    const day = _wibDate_(s.start);
    if (day === today) sessionToday = true;
    if (st === 'completed') { if (day > lastDone) lastDone = day; }
    else if (t >= now) hasUpcoming = true;
  });
  let renewal = null;
  _sheetRowsMemo_('RenewalRequests').forEach(function(r) {
    if (!r[0]) return;
    const q = _renewalFromRow_(r);
    if (q.memberId === id && q.status === 'menunggu') renewal = { id: q.id, packageId: q.packageId, giziId: q.giziId || '' };
  });
  if (renewal) {
    const pc = _priceListSheetAndColumns_();
    const pks = _readPackages_(pc.sheet, pc.idx), nm = function(x) { const pk = pks.find(function(p) { return String(p.id) === x; }); return pk ? pk.namaPaket : ''; };
    renewal.packageName = nm(renewal.packageId);
    if (renewal.giziId) renewal.giziName = nm(renewal.giziId);
  }
  const care = ok(pre.care), nut = ok(pre.nutrition), prog = ok(pre.program), gen = ok(pre.programGen);
  const tasks = Array.isArray(pre.tasks) ? pre.tasks : [];
  const cutoff = _addDaysIso_(today, -COACH_TODO.lowRatingDays);
  const ratings = care && care.feedback ? care.feedback.ratings || [] : [];
  let lastTest = '';
  ((care && care.tests) || []).forEach(function(t) { const d = t.latest ? String(t.latest.tanggal || '') : ''; if (d > lastTest) lastTest = d; });
  return _coachTodoCalc_({
    today: today, total: total, giziOnly: _giziOnly_(row), gizi: _pkzOf_(id), remaining: Math.max(0, total - used),
    joinedDays: joined ? Math.floor((now - joined.getTime()) / 86400000) : 999,
    lastDone: lastDone, hasUpcoming: hasUpcoming, sessionToday: sessionToday, inactiveDays: _inactiveDays_(),
    renewal: renewal, overdueTasks: tasks.filter(function(t) { return t.status === 'todo' && t.overdue; }).length,
    lowRating: ratings.some(function(r) { return r.bintang > 0 && r.bintang <= 3 && String(r.tanggal) >= cutoff; }),
    health: !care ? 'ok' : !care.health ? 'none' : care.health.reviewedAt ? 'ok' : 'review',
    assessment: !care || !!care.assessment, lastTest: lastTest,
    flag: care ? care.flag : '', snoozed: !!(care && care.snoozedUntil && care.snoozedUntil >= today),
    nutrition: nut && _nutEnabled_() && nut.profile && nut.profile.aktif ? { advice: !!(nut.advice && nut.advice.pending), stale: !!(nut.inputs && nut.inputs.stale) } : null,
    hasProgram: !prog || (prog.days || []).length > 0 || !!(gen && gen.isAuto)
  });
}

/**
 * Sel isian bebas (Assessments, HealthScreening) bisa diubah Sheets jadi tanggal/jam ("19.00", "7-8", "3/4").
 * google.script.run mengembalikan null untuk SELURUH jawaban bila ada objek Date di dalamnya, jadi Date
 * dikirim sebagai teks seperti yang tampil di sheet.
 */
function _careCell_(v) {
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '';
    return Utilities.formatDate(v, _tz_(), v.getFullYear() < 1900 ? 'HH.mm' : 'yyyy-MM-dd');
  }
  return v === undefined || v === null ? '' : v;
}

/** Salinan JSON murni: Date apa pun jadi teks ISO, jadi satu sel tanggal tak terduga tidak mengosongkan seluruh jawaban. */
function _plainJson_(x) { return JSON.parse(JSON.stringify(x)); }

function getClientCare(token, memberId) {
  requireAdmin_(token);
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim();
  const asm = _latestRowFor_('Assessments', id), hs = _latestRowFor_('HealthScreening', id);
  const byTest = _fitnessByMember_(id);
  const a = asm ? asm.row : null, hr = hs ? hs.row : null;
  return {
    flag: String(m.row[MEMBER_FLAG_COL - 1] || ''), notes: String(m.row[MEMBER_NOTES_COL - 1] || ''),
    birthDate: String(m.row[MEMBER_BIRTH_COL - 1] || ''), snoozedUntil: String(m.row[MEMBER_SNOOZE_COL - 1] || ''),
    assessment: a ? { tanggal: _careCell_(a[2]), goal: _careCell_(a[3]), history: _careCell_(a[4]), schedulePref: _careCell_(a[5]), motivation: _careCell_(a[6]), coachNotes: _careCell_(a[7]), bodyFat: _careCell_(a[9]), chest: _careCell_(a[10]), arm: _careCell_(a[11]), hip: _careCell_(a[12]) } : null,
    health: hr ? {
      tanggal: _careCell_(hr[2]), answers: [3, 4, 5, 6, 7, 8, 9].map(function(i) { return String(hr[i]); }),
      injuries: _careCell_(hr[10]), medication: _careCell_(hr[11]), other: _careCell_(hr[12]), reviewedAt: String(hr[14] || ''), reviewNote: String(hr[15] || '')
    } : null,
    tests: _fitnessSummary_(byTest), testHistory: byTest, testList: FITNESS_TESTS, questions: HEALTH_QUESTIONS,
    feedback: _feedbackFor_(id)
  };
}

/** Murni: ringkasan tes (_fitnessSummary_) → baris pesan positif untuk klien. Tes yang baru sekali diukur hanya menampilkan nilainya. */
function _testResultLines_(summary) {
  return (summary || []).map(function(t) {
    const unit = ' ' + t.unit;
    if (!t.latest) return '';
    if (t.change === null || t.change === undefined) return '• ' + t.label + ': ' + t.latest.nilai + unit;
    const word = t.improved ? (t.better === 'lower' ? 'turun' : 'naik') : 'berubah';
    const mark = t.change === 0 ? ' (tetap)' : t.improved ? ' (' + word + ' ' + Math.abs(t.change) + ')' : ' (' + (t.change > 0 ? '+' : '') + t.change + ')';
    return '• ' + t.label + ': ' + t.first.nilai + ' → ' + t.latest.nilai + unit + mark;
  }).filter(String);
}

/** Admin: pesan hasil tes siap kirim (teks dan tautan wa.me). Pemilik yang menekan kirim; tidak ada pengiriman otomatis. */
function getTestResultMessage(token, memberId) {
  requireAdmin_(token);
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim();
  const lines = _testResultLines_(_fitnessSummary_(_fitnessByMember_(id)));
  if (!lines.length) throw new Error('Belum ada hasil tes untuk klien ini.');
  const text = _rmdFill_(_rmdTemplate_('hasil-tes'), { nama: String(m.row[1] || '').trim().split(/\s+/)[0], hasil: lines.join('\n'), link: RMD_PORTAL_URL });
  return { text: text, waLink: _waLink_(m.row[2], text) };
}

/** Admin: flag singkat + catatan privat + tanggal lahir. */
function saveClientNotes(token, memberId, data) {
  requireAdmin_(token);
  data = data || {};
  const flag = _careStr_(data.flag, 80, 'Perhatian'), notes = _careStr_(data.notes, 2000, 'Catatan');
  let birth = String(data.birthDate == null ? '' : data.birthDate).trim();
  if (birth && (!_validDate_(birth) || birth > _todayWib_())) throw new Error('Tanggal lahir tidak valid.');
  let id = '';
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const m = _memberRowOrThrow_(memberId);
    _ensureCareColumns_(m.sheet);
    m.sheet.getRange(m.rowNum, MEMBER_FLAG_COL).setValue(flag);
    m.sheet.getRange(m.rowNum, MEMBER_NOTES_COL).setValue(notes);
    m.sheet.getRange(m.rowNum, MEMBER_BIRTH_COL).setNumberFormat('@').setValue(birth);
    _bumpMember_(m.row[0]);
    id = String(m.row[0]).trim();
  } finally {
    lock.releaseLock();
  }
  return { status: 'success', care: _careFresh_(token, id) };
}

/** Admin: sembunyikan klien dari daftar "Perlu perhatian" selama `days` hari (1-30). */
function snoozeCare(token, memberId, days) {
  requireAdmin_(token);
  const n = Math.max(1, Math.min(30, parseInt(days, 10) || 7));
  const m = _memberRowOrThrow_(memberId);
  _ensureCareColumns_(m.sheet);
  m.sheet.getRange(m.rowNum, MEMBER_SNOOZE_COL).setNumberFormat('@').setValue(_addDaysIso_(_todayWib_(), n));
  return _bumpAfter_(m.row[0], { status: 'success' });
}

/** Admin: assessment pertama / perubahan. Berat dan lingkar badan (opsional, 9 ukuran) masuk ke Progres sebagai catatan coach. */
function saveAssessment(token, memberId, data) {
  requireAdmin_(token);
  data = data || {};
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim();
  const row = [
    'ASM-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), id, _todayWib_(),
    _careStr_(data.goal, 200, 'Tujuan utama'), _careStr_(data.history, 500, 'Riwayat latihan'), _careStr_(data.schedulePref, 200, 'Preferensi jadwal'),
    _careStr_(data.motivation, 300, 'Motivasi'), _careStr_(data.coachNotes, 1000, 'Catatan coach'), new Date().toISOString()
  ];
  // Ukuran badan masuk ke Progres sebagai catatan coach. `weight`, `waist` dan `hip` = nama lama untuk berat, pinggang dan pinggul.
  const src = Object.assign({}, data, { berat: data.berat !== undefined ? data.berat : data.weight, pinggang: data.pinggang !== undefined ? data.pinggang : data.waist,
    pinggul: data.pinggul !== undefined ? data.pinggul : data.hip });
  const vals = _parseMeasures_(src);
  // Lemak tubuh (J) dan pinggul (M) tetap ditulis di Assessments (pembaca lama); kolom lama dada/lengan (K, L) tidak diisi lagi.
  // Sejak Fase AD pinggul juga masuk Progres (kolom N) lewat vals.
  const bodyFat = _parseMeasure_(data.bodyFat, 3, 60, 'Lemak tubuh'), hip = vals.pinggul;
  row.push(bodyFat, '', '', hip);
  const hasMeasure = PROGRESS_MEASURES.some(function(m) { return vals[m.key] !== ''; });
  if (!row[3] && !row[4] && !row[5] && !row[6] && !row[7] && !hasMeasure && bodyFat === '' && hip === '') throw new Error('Isi minimal satu bagian assessment.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = _careSheet_('Assessments', ASSESSMENT_HEADERS);
    sheet.getRange('C:C').setNumberFormat('@');
    _appendRow_(sheet, row);
  } finally {
    lock.releaseLock();
  }
  if (hasMeasure) _saveMeasurement_(id, _todayWib_(), vals, 'coach');
  return _bumpAfter_(id, { status: 'success', care: _careFresh_(token, id) });
}

/** Admin: nilai tes kebugaran. values = { pushup: 24, plank: 60 }; kosong diabaikan. Upsert per klien, tanggal, dan tes. */
function saveFitnessTests(token, memberId, data) {
  requireAdmin_(token);
  data = data || {};
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim();
  const tanggal = _validProgressDate_(data.tanggal, _todayWib_(), null);
  const values = {};
  FITNESS_TESTS.forEach(function(t) {
    const raw = data.values ? data.values[t.id] : '';
    if (raw === '' || raw == null) return;
    values[t.id] = _parseMeasure_(String(raw).replace(',', '.'), t.min, t.max, t.label);
  });
  if (!Object.keys(values).length) throw new Error('Isi minimal satu hasil tes.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = _careSheet_('FitnessTests', FITNESS_HEADERS);
    sheet.getRange('C:C').setNumberFormat('@');
    const rows = sheet.getDataRange().getValues();
    const now = new Date().toISOString();
    Object.keys(values).forEach(function(tid) {
      let found = 0;
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][1]).trim() === id && _isoDateCell_(rows[i][2]) === tanggal && String(rows[i][3]) === tid) { found = i + 1; break; }
      }
      if (found) { sheet.getRange(found, 5).setValue(values[tid]); sheet.getRange(found, 7).setValue(now); }
      else _appendRow_(sheet, ['FIT-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), id, tanggal, tid, values[tid], 'coach', now]);
    });
  } finally {
    lock.releaseLock();
  }
  _bumpMember_(id);
  return { status: 'success', tests: _fitnessSummary_(_fitnessByMember_(id)) };
}

function deleteFitnessTest(token, testId) {
  requireAdmin_(token);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('FitnessTests');
    if (!sheet) throw new Error('Hasil tes tidak ditemukan.');
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) if (String(rows[i][0]) === String(testId)) { sheet.deleteRow(i + 1); return _bumpAfter_(rows[i][1], { status: 'success' }); }
    throw new Error('Hasil tes tidak ditemukan.');
  } finally {
    lock.releaseLock();
  }
}

/** Admin: tandai form kesehatan terbaru sudah dibaca. */
function markHealthReviewed(token, memberId, note) {
  requireAdmin_(token);
  const id = String(_memberRowOrThrow_(memberId).row[0]).trim();
  const hs = _latestRowFor_('HealthScreening', id);
  if (!hs) throw new Error('Klien ini belum mengisi form kesehatan.');
  hs.sheet.getRange(hs.rowNum, 15).setValue(new Date().toISOString());
  hs.sheet.getRange(hs.rowNum, 16).setValue(_careStr_(note, 300, 'Catatan'));
  return _bumpAfter_(id, { status: 'success', care: _careFresh_(token, id) });
}

/** Fase AC (T-2301): data perawatan segar untuk jawaban penulisnya (panel menempelnya tanpa getClientCare lagi). Gagal = tanpa bagian ini. */
function _careFresh_(token, memberId) {
  try { return _plainJson_(getClientCare(token, memberId)); } catch (e) { return undefined; }
}

// ── Konten untuk klien: pengumuman, tips, video (Fase J3) ─────────────────────
// Pemilik menulis di halaman Konten (panel). Klien hanya menerima yang aktif dan sedang tayang; tanpa data pribadi.

const CONTENT_HEADERS = ["ID", "Tipe", "Judul", "Isi", "URL", "Kategori", "Sematkan", "Tampil Mulai", "Tampil Sampai", "Aktif", "Dibuat Pada"];
const CONTENT_TYPES = ['pengumuman', 'tips', 'video'];
const CONTENT_LIMITS = { judul: 80, isi: 2000, url: 300, kategori: 30, items: 200 };

function _contentSheet_() {
  const s = getOrCreateSheet_('Content', CONTENT_HEADERS);
  s.getRange('H:I').setNumberFormat('@');
  return s;
}

function _contentFromRow_(r) {
  return { id: String(r[0]), tipe: String(r[1]), judul: String(r[2]), isi: String(r[3] || ''), url: String(r[4] || ''), kategori: String(r[5] || ''),
    sematkan: String(r[6]) === 'ya', mulai: _isoDateCell_(r[7]), sampai: _isoDateCell_(r[8]), aktif: String(r[9]) !== 'tidak', dibuat: String(r[10] || '') };
}

/** Murni: konten tampil bagi klien pada tanggal WIB `today`? (aktif, dalam rentang tanggal). */
function _contentVisible_(c, today) {
  if (!c.aktif) return false;
  if (c.mulai && c.mulai > today) return false;
  if (c.sampai && c.sampai < today) return false;
  return true;
}

/** Murni: status untuk admin: 'tayang' | 'terjadwal' | 'berakhir' | 'mati'. */
function _contentStatus_(c, today) {
  if (!c.aktif) return 'mati';
  if (c.mulai && c.mulai > today) return 'terjadwal';
  if (c.sampai && c.sampai < today) return 'berakhir';
  return 'tayang';
}

function _contentAll_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Content');
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getDataRange().getValues().slice(1).filter(function(r) { return r[0]; }).map(_contentFromRow_);
}

/** Klien (bootstrap): waktu pembuatan konten tayang terbaru (coach + Dari XNK), untuk titik "baru". Kosong bila tak ada. */
function _contentLatestAt_() {
  const today = _todayWib_();
  return _contentOwn_().concat(_xlTipsKlien_().map(function(t) { return Object.assign({ aktif: true }, t); })).filter(function(c) { return _contentVisible_(c, today); }).reduce(function(m, c) { return c.dibuat > m ? c.dibuat : m; }, '');
}

/** Murni: urutan klien: disematkan dulu, lalu terbaru. */
function _contentSort_(list) {
  return list.slice().sort(function(a, b) { return (b.sematkan ? 1 : 0) - (a.sematkan ? 1 : 0) || (a.dibuat < b.dibuat ? 1 : a.dibuat > b.dibuat ? -1 : 0); });
}

/** Admin: semua konten (terbaru dulu) dengan statusnya. */
function getContentAdmin(token) {
  requireAdmin_(token);
  const today = _todayWib_();
  return _contentAll_().sort(function(a, b) { return a.dibuat < b.dibuat ? 1 : -1; }).map(function(c) { return Object.assign({ status: _contentStatus_(c, today) }, c); });
}

/** Admin: buat atau ubah konten. data = { id?, tipe, judul, isi, url, kategori, sematkan, mulai, sampai, aktif }. */
function saveContentImpl_(token, data) {
  requireAdmin_(token);
  data = data || {};
  const L = CONTENT_LIMITS;
  const tipe = String(data.tipe == null ? '' : data.tipe).trim();
  if (CONTENT_TYPES.indexOf(tipe) === -1) throw new Error('Pilih jenis konten: pengumuman, tips, atau video.');
  const judul = _careStr_(data.judul, L.judul, 'Judul');
  if (!judul) throw new Error('Judul wajib diisi.');
  const isi = _careStr_(data.isi, L.isi, 'Isi');
  const kategori = _careStr_(data.kategori, L.kategori, 'Kategori');
  const url = _careStr_(data.url, L.url, 'Link');
  if (url && !/^https:\/\/[^\s"'<>]+$/.test(url)) throw new Error('Link harus diawali https:// tanpa spasi.');
  if (tipe === 'video' && !url) throw new Error('Video butuh link (https).');
  if (tipe !== 'video' && !isi) throw new Error('Isi wajib diisi.');
  const mulai = String(data.mulai == null ? '' : data.mulai).trim(), sampai = String(data.sampai == null ? '' : data.sampai).trim();
  if (mulai && !_validDate_(mulai)) throw new Error('Tanggal mulai tidak valid.');
  if (sampai && !_validDate_(sampai)) throw new Error('Tanggal selesai tidak valid.');
  if (mulai && sampai && sampai < mulai) throw new Error('Tanggal selesai harus sesudah tanggal mulai.');
  const sematkan = data.sematkan ? 'ya' : '', aktif = data.aktif === false ? 'tidak' : 'ya';
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const sheet = _contentSheet_();
    const rows = sheet.getDataRange().getValues();
    const id = String(data.id == null ? '' : data.id).trim();
    if (id) {
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === id) {
          sheet.getRange(i + 1, 2, 1, 9).setValues([[tipe, judul, isi, url, kategori, sematkan, mulai, sampai, aktif]]);
          return { status: 'success', id: id, updated: true };
        }
      }
      throw new Error('Konten tidak ditemukan.');
    }
    if (rows.length - 1 >= L.items) throw new Error('Konten sudah mencapai batas ' + L.items + '. Hapus yang tidak terpakai dulu.');
    // Akhiran acak 8 huruf hex (dulu 0–999: dua konten di milidetik yang sama bisa ber-ID sama, lalu hapus salah sasaran).
    const nid = 'CNT-' + new Date().getTime() + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    _appendRow_(sheet, [nid, tipe, judul, isi, url, kategori, sematkan, mulai, sampai, aktif, new Date().toISOString()]);
    return { status: 'success', id: nid, updated: false };
  } finally {
    lock.releaseLock();
  }
}

function deleteContentImpl_(token, id) {
  requireAdmin_(token);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Content');
    if (sheet) {
      const rows = sheet.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) if (String(rows[i][0]) === String(id)) { sheet.deleteRow(i + 1); return { status: 'success' }; }
    }
    throw new Error('Konten tidak ditemukan.');
  } finally {
    lock.releaseLock();
  }
}

/** Klien: konten yang sedang tayang (disematkan dulu, lalu terbaru). Tanpa data pribadi, bukan milik satu klien. */
function getMyContent(memberToken) { requireMember_(memberToken); return _contentForClient_(); }
function _contentForClient_() {
  return _sharedCached_('content', _contentForClientImpl_);
}
/** Konten coach sendiri; kosong bila paket coach tidak memuat Konten (tips Dari XNK tetap tampil untuk semua, T-3554). */
function _contentOwn_() { return _planPartOff_('content') ? [] : _contentAll_(); }
function _contentForClientImpl_() {
  const today = _todayWib_();
  const own = _contentSort_(_contentOwn_().filter(function(c) { return _contentVisible_(c, today); })).map(function(c) {
    return { id: c.id, tipe: c.tipe, judul: c.judul, isi: c.isi, url: c.url, kategori: c.kategori, sematkan: c.sematkan, dibuat: c.dibuat };
  });
  const xnk = _xlTipsKlien_();
  return xnk.length ? _contentSort_(own.concat(xnk)) : own;
}

// ── Program latihan (Fase J2) ────────────────────────────────────────────────
// Coach menulis program dengan teks: "# Hari A" lalu satu gerakan per baris "Squat | 3x10 | catatan | https://…".
// Sheet ProgramItems menyimpan program klien (Member ID terisi) dan template (Member ID kosong, Template terisi).
// ProgramLog mencatat gerakan yang dicentang klien per hari.

const PROGRAM_HEADERS = ["ID", "Member ID", "Template", "Hari", "Urutan", "Gerakan", "Set", "Rep", "Catatan", "Video URL", "Diubah Pada", "Exercise ID", "Rep Min", "Rep Max", "Target Kg", "Istirahat", "Superset", "Jenis", "Skema", "Pemilik", "Jelajahi", "Sumber"];
// Fase M: jenis gerakan menentukan arti angka rep (beban/badan = rep, waktu = detik, jarak = meter).
const PROGRAM_KINDS = ['beban', 'badan', 'waktu', 'jarak'];
const PROGRAM_REP_MAX = { beban: 999, badan: 999, waktu: 7200, jarak: 100000 };
const PROGRAM_LOG_HEADERS = ["ID", "Member ID", "Tanggal", "Hari", "Selesai", "Dibuat Pada"];
const PROGRAM_LIMITS = { days: 7, items: 12, name: 60, hari: 40, gerakan: 80, rep: 16, note: 200, url: 300, templates: 30, own: 10 };
// Fase O: kolom T "Pemilik" = 'klien' untuk rutinitas buatan klien sendiri ('' = program coach / template);
// kolom U "Jelajahi" = 1 pada baris template yang boleh dilihat dan disalin klien (mati bawaan).
// Fase U: kolom V "Sumber" = 'auto:<versi aturan>' bila program klien dibuat generator; kosong = buatan coach (tidak pernah ditimpa generator).
const PROGRAM_OWN = 'klien';

function _programSheet_() {
  const sheet = getOrCreateSheet_('ProgramItems', PROGRAM_HEADERS);
  _ensureProgramColumns_(sheet);
  sheet.getRange('L:L').setNumberFormat('@');
  return sheet;
}
/** Kolom L ("Exercise ID", Fase L1), M–S (Fase M) dan T–U (Fase O) ditambahkan di akhir (idempoten); baris lama tetap valid. */
function _ensureProgramColumns_(sheet) {
  for (let c = 12; c <= PROGRAM_HEADERS.length; c++) {
    const cell = sheet.getRange(1, c);
    if (cell.getValue() === '') { cell.setValue(PROGRAM_HEADERS[c - 1]); cell.setFontWeight('bold'); }
  }
}
function _programLogSheet_() { const s = getOrCreateSheet_('ProgramLog', PROGRAM_LOG_HEADERS); s.getRange('C:C').setNumberFormat('@'); return s; }

/**
 * Murni: teks program → { days: [{ hari, items: [{ gerakan, set, rep, catatan, video }] }] }.
 * "# Nama hari" membuka hari baru (tanpa judul = satu hari "Latihan"). Baris gerakan: Gerakan | 3x10 | catatan | https://link
 * (catatan dan link boleh ditukar atau dihilangkan; link harus https). Lempar error Indonesia dengan nomor baris.
 */
function _parseProgramText_(text) {
  const L = PROGRAM_LIMITS;
  const days = [];
  let cur = null;
  String(text == null ? '' : text).split(/\r?\n/).forEach(function(raw, idx) {
    const line = raw.trim(), n = idx + 1;
    if (!line) return;
    if (line.charAt(0) === '#') {
      const hari = line.replace(/^#+\s*/, '').trim();
      if (!hari) throw new Error('Baris ' + n + ': beri nama hari setelah #.');
      if (hari.length > L.hari) throw new Error('Baris ' + n + ': nama hari maksimal ' + L.hari + ' karakter.');
      if (days.length >= L.days) throw new Error('Maksimal ' + L.days + ' hari per program.');
      if (days.some(function(d) { return d.hari.toLowerCase() === hari.toLowerCase(); })) throw new Error('Baris ' + n + ': nama hari "' + hari + '" sudah dipakai.');
      cur = { hari: hari, items: [] };
      days.push(cur);
      return;
    }
    if (!cur) { cur = { hari: 'Latihan', items: [] }; days.push(cur); }
    if (cur.items.length >= L.items) throw new Error('Baris ' + n + ': maksimal ' + L.items + ' gerakan per hari.');
    const parts = line.split('|').map(function(x) { return x.trim(); });
    const gerakan = parts[0];
    if (!gerakan) throw new Error('Baris ' + n + ': nama gerakan kosong.');
    if (gerakan.length > L.gerakan) throw new Error('Baris ' + n + ': nama gerakan maksimal ' + L.gerakan + ' karakter.');
    const m = /^(\d{1,2})\s*[x×*]\s*(.{1,16})$/i.exec(parts[1] || '');
    if (!m) throw new Error('Baris ' + n + ': tulis set dan rep seperti 3x10 (atau 3x30 dtk).');
    const item = { gerakan: gerakan, set: parseInt(m[1], 10), rep: m[2].trim(), catatan: '', video: '', exId: '' };
    if (item.set < 1 || item.set > 20) throw new Error('Baris ' + n + ': jumlah set harus 1 sampai 20.');
    parts.slice(2).forEach(function(f) {
      if (!f) return;
      const ex = /^ex:(\S+)$/i.exec(f);
      if (ex) {
        if (!/^[A-Za-z0-9_-]{1,20}$/.test(ex[1])) throw new Error('Baris ' + n + ': kode gerakan (ex:) tidak valid.');
        if (item.exId) throw new Error('Baris ' + n + ': hanya satu kode gerakan (ex:) per baris.');
        item.exId = ex[1];
        return;
      }
      if (/^https?:\/\//i.test(f)) {
        if (!/^https:\/\/[^\s]+$/i.test(f)) throw new Error('Baris ' + n + ': link video harus diawali https:// tanpa spasi.');
        if (f.length > L.url) throw new Error('Baris ' + n + ': link video terlalu panjang.');
        if (item.video) throw new Error('Baris ' + n + ': hanya satu link video per gerakan.');
        item.video = f;
      } else {
        if (item.catatan) throw new Error('Baris ' + n + ': catatan lebih dari satu. Gabungkan jadi satu kalimat.');
        if (f.length > L.note) throw new Error('Baris ' + n + ': catatan maksimal ' + L.note + ' karakter.');
        item.catatan = f;
      }
    });
    cur.items.push(item);
  });
  return { days: days.filter(function(d) { return d.items.length; }) };
}

/** Murni: kebalikan _parseProgramText_ (untuk mengisi kotak edit). */
function _programToText_(days) {
  return (days || []).map(function(d) {
    return '# ' + d.hari + '\n' + d.items.map(function(it) {
      return [it.gerakan, it.set + 'x' + it.rep, it.catatan, it.video, it.exId ? 'ex:' + it.exId : ''].filter(function(x, i) { return i < 2 || x; }).join(' | ');
    }).join('\n');
  }).join('\n\n');
}

/** Murni: tebak jenis dan angka target dari teks rep lama ("10", "8-12", "30 dtk", "400 m"). */
function _programRepGuess_(rep) {
  const t = String(rep == null ? '' : rep).trim().toLowerCase();
  const m = /^(\d{1,6})\s*(?:[-–]\s*(\d{1,6}))?\s*(dtk|detik|s|sec|menit|mnt|m|meter|km)?\b/.exec(t);
  if (!m) return { jenis: 'beban', repMin: '', repMax: '' };
  let a = Number(m[1]), b = m[2] ? Number(m[2]) : '';
  const u = m[3] || '';
  let jenis = 'beban';
  if (/^(dtk|detik|s|sec)$/.test(u)) jenis = 'waktu';
  else if (/^(menit|mnt)$/.test(u)) { jenis = 'waktu'; a *= 60; if (b !== '') b *= 60; }
  else if (/^(m|meter)$/.test(u)) jenis = 'jarak';
  else if (u === 'km') { jenis = 'jarak'; a *= 1000; if (b !== '') b *= 1000; }
  return { jenis: jenis, repMin: a, repMax: b !== '' && b > a ? b : '' };
}

/** Murni: teks rep untuk tampilan (kolom "Rep") dari target terstruktur. */
function _programRepText_(it) {
  const unit = it.jenis === 'waktu' ? ' dtk' : (it.jenis === 'jarak' ? ' m' : '');
  if (it.skema && it.skema.length) {
    const reps = it.skema.map(function(x) { return x.rep; });
    const same = reps.every(function(r) { return r === reps[0]; });
    const t = (same ? String(reps[0]) : reps.join('/')) + unit;
    return t.length > PROGRAM_LIMITS.rep ? String(reps[0]) + '+' + unit : t;
  }
  return (it.repMax !== '' && it.repMax != null ? it.repMin + '–' + it.repMax : String(it.repMin)) + unit;
}

/**
 * Murni (Fase M): program dari editor form → { days } bersih, atau lempar error Indonesia yang menyebut hari dan gerakan.
 * Hari: { hari, items:[{ gerakan, exId?, set, jenis, repMin, repMax?, kg?, rest?, ss?, skema?:[{rep, kg?, w?}], catatan?, video? }] }.
 * Skema per set (boleh kosong) menentukan jumlah set; superset = huruf yang sama pada gerakan yang berurutan (minimal 2).
 */
function _parseProgramDays_(input) {
  const L = PROGRAM_LIMITS;
  if (!Array.isArray(input)) throw new Error('Data program tidak valid.');
  if (input.length > L.days) throw new Error('Maksimal ' + L.days + ' hari per program.');
  const names = {};
  const int = function(v, min, max, label) {
    if (v === '' || v == null) return '';
    const n = Number(String(v).replace(',', '.'));
    if (typeof v === 'boolean' || !isFinite(n) || Math.floor(n) !== n || n < min || n > max) throw new Error(label + ' harus bilangan bulat ' + min + ' sampai ' + max + '.');
    return n;
  };
  // Fase AM (W7): gerakan yang diketik dalam lb (u = 'lb') disimpan kg 2 desimal (Zan 18 Des); lainnya 0,5 kg seperti dulu.
  const kg = function(v, label, lb) {
    if (v === '' || v == null) return '';
    const n = Number(String(v).replace(',', '.'));
    if (typeof v === 'boolean' || !isFinite(n) || n < 0 || n > 500) throw new Error(label + ' harus 0 sampai 500 kg.');
    return lb ? Math.round(n * 100) / 100 : Math.round(n * 2) / 2;
  };
  const days = input.map(function(d, di) {
    d = d || {};
    const hari = String(d.hari == null ? '' : d.hari).trim();
    if (!hari) throw new Error('Hari ke-' + (di + 1) + ': beri nama hari.');
    if (hari.length > L.hari) throw new Error('Nama hari maksimal ' + L.hari + ' karakter.');
    if (names[hari.toLowerCase()]) throw new Error('Nama hari "' + hari + '" sudah dipakai.');
    names[hari.toLowerCase()] = true;
    const items = Array.isArray(d.items) ? d.items : [];
    if (items.length > L.items) throw new Error(hari + ': maksimal ' + L.items + ' gerakan per hari.');
    const out = items.map(function(it, ii) {
      it = it || {};
      const gerakan = String(it.gerakan == null ? '' : it.gerakan).replace(/[|\r\n]+/g, ' ').trim();
      if (!gerakan) throw new Error(hari + ', gerakan ke-' + (ii + 1) + ': nama gerakan kosong.');
      if (gerakan.length > L.gerakan) throw new Error(hari + ': nama gerakan maksimal ' + L.gerakan + ' karakter.');
      const lbl = hari + ', ' + gerakan + ': ';
      const exId = String(it.exId == null ? '' : it.exId).trim();
      if (exId && !/^[A-Za-z0-9_-]{1,20}$/.test(exId)) throw new Error(lbl + 'kode gerakan tidak valid.');
      const jenis = PROGRAM_KINDS.indexOf(String(it.jenis || '')) === -1 ? 'beban' : String(it.jenis);
      const rmax = PROGRAM_REP_MAX[jenis], unit = jenis === 'waktu' ? 'detik' : (jenis === 'jarak' ? 'jarak (m)' : 'rep');
      const skemaIn = Array.isArray(it.skema) ? it.skema : [];
      if (skemaIn.length > 20) throw new Error(lbl + 'maksimal 20 set.');
      const skema = skemaIn.map(function(x, si) {
        x = x || {};
        const r = int(x.rep, 1, rmax, lbl + 'set ' + (si + 1) + ' ' + unit);
        if (r === '') throw new Error(lbl + 'isi ' + unit + ' untuk set ' + (si + 1) + '.');
        return { rep: r, kg: jenis === 'beban' ? kg(x.kg, lbl + 'set ' + (si + 1) + ' beban', it.u === 'lb') : '', w: x.w ? 1 : 0 };
      });
      const set = skema.length || int(it.set, 1, 20, lbl + 'jumlah set');
      if (set === '') throw new Error(lbl + 'isi jumlah set.');
      const repMin = skema.length ? skema[0].rep : int(it.repMin, 1, rmax, lbl + unit);
      if (repMin === '') throw new Error(lbl + 'isi ' + unit + '.');
      let repMax = skema.length || jenis === 'waktu' || jenis === 'jarak' ? '' : int(it.repMax, 1, rmax, lbl + 'rep maksimal');
      if (repMax !== '' && repMax < repMin) throw new Error(lbl + 'rep maksimal harus lebih besar dari rep minimal.');
      if (repMax === repMin) repMax = '';
      const ss = String(it.ss == null ? '' : it.ss).trim().toUpperCase();
      if (ss && !/^[A-Z]$/.test(ss)) throw new Error(lbl + 'kode superset harus satu huruf.');
      const video = String(it.video == null ? '' : it.video).trim();
      if (video && !/^https:\/\/[^\s"'<>]+$/i.test(video)) throw new Error(lbl + 'link video harus diawali https:// tanpa spasi.');
      if (video.length > L.url) throw new Error(lbl + 'link video terlalu panjang.');
      const catatan = String(it.catatan == null ? '' : it.catatan).replace(/[\r\n]+/g, ' ').trim();
      if (catatan.length > L.note) throw new Error(lbl + 'catatan maksimal ' + L.note + ' karakter.');
      const item = {
        gerakan: gerakan, exId: exId, set: set, jenis: jenis, repMin: repMin, repMax: repMax,
        kg: jenis === 'beban' ? kg(it.kg, lbl + 'target beban', it.u === 'lb') : '', rest: int(it.rest, 0, 600, lbl + 'istirahat (detik)'),
        ss: ss, skema: skema, catatan: catatan, video: video
      };
      item.rep = _programRepText_(item);
      return item;
    });
    // Superset: huruf yang sama harus berurutan dan minimal dua gerakan.
    const seenSs = {};
    out.forEach(function(it, i) {
      if (!it.ss) return;
      if (seenSs[it.ss] && out[i - 1].ss !== it.ss) throw new Error(hari + ': gerakan superset ' + it.ss + ' harus berurutan.');
      seenSs[it.ss] = (seenSs[it.ss] || 0) + 1;
    });
    Object.keys(seenSs).forEach(function(k) { if (seenSs[k] < 2) throw new Error(hari + ': superset ' + k + ' butuh minimal 2 gerakan.'); });
    return { hari: hari, items: out };
  });
  return { days: days.filter(function(d) { return d.items.length; }) };
}

/** Murni: baris ProgramItems → item; baris lama (tanpa kolom M–S) mendapat target dari teks rep. */
function _programItemFromRow_(r) {
  const it = { n: Number(r[4]), gerakan: String(r[5]), set: Number(r[6]) || 0, rep: String(r[7]), catatan: String(r[8] || ''), video: String(r[9] || ''), exId: String(r[11] || '') };
  // Fase U: nama manual yang persis sama dengan pustaka (atau alias coach) memakai Exercise ID itu.
  if (!it.exId && it.gerakan) {
    const rs = _exResolve_('', it.gerakan, '', '');
    it.exId = rs.exId;
    if (!rs.exId && rs.like) it.like = rs.like;   // Fase AP: gerakan termirip, hanya untuk peta otot di berkas program
  }
  const num = function(v) { return v === '' || v == null || isNaN(Number(v)) ? '' : Number(v); };
  let skema = [];
  try { const p = r[18] ? JSON.parse(String(r[18])) : []; if (Array.isArray(p)) skema = p.map(function(x) { return { rep: num(x.rep), kg: num(x.kg), w: x.w ? 1 : 0 }; }); } catch (e) { skema = []; }
  const kind = String(r[17] || '');
  if (PROGRAM_KINDS.indexOf(kind) !== -1 && num(r[12]) !== '') {
    Object.assign(it, { jenis: kind, repMin: num(r[12]), repMax: num(r[13]), kg: num(r[14]), rest: num(r[15]), ss: String(r[16] || ''), skema: skema });
  } else {
    const g = _programRepGuess_(it.rep);
    Object.assign(it, { jenis: g.jenis, repMin: g.repMin, repMax: g.repMax, kg: '', rest: '', ss: '', skema: [] });
  }
  return it;
}

// Memo ProgramItems untuk bundle baca-saja (diisi hanya di dalam _withSchedulesMemo_; tulis mengosongkannya).
let _progMemo_ = null;
/** Semua baris data ProgramItems (tanpa header). */
function _programRows_() {
  if (_progMemo_ && _progMemo_.rows) return _progMemo_.rows;
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ProgramItems');
  const rows = !sheet || sheet.getLastRow() < 2 ? [] : sheet.getDataRange().getValues().slice(1);
  if (_progMemo_) _progMemo_.rows = rows;
  return rows;
}

/** Baris milik satu klien (program coach, atau rutinitas sendiri bila own) atau satu template. */
function _programRowMine_(r, memberId, templateName, own) {
  if (memberId != null) return String(r[1]).trim() === String(memberId).trim() && (String(r[19] || '') === PROGRAM_OWN) === !!own;
  return !String(r[1]).trim() && String(r[2]) === String(templateName);
}

/**
 * Baris sheet → { days:[{hari, items:[{n, gerakan, set, rep, catatan, video, exId, jenis, repMin, repMax, kg, rest, ss, skema}]}] } untuk satu klien
 * (memberId; own = rutinitas buatan klien, bukan program coach) atau satu template (name). Template membawa jelajahi.
 */
function _programDays_(memberId, templateName, own) {
  const days = [], by = {};
  let updatedAt = '', jelajahi = false, sumber = '';
  const rows = _programRows_().filter(function(r) {
    return r[0] && _programRowMine_(r, memberId, templateName, own);
  }).sort(function(a, b) { return Number(a[4]) - Number(b[4]); });
  rows.forEach(function(r) {
    const hari = String(r[3]);
    if (!by[hari]) { by[hari] = { hari: hari, items: [] }; days.push(by[hari]); }
    by[hari].items.push(_programItemFromRow_(r));
    if (String(r[10]) > updatedAt) updatedAt = String(r[10]);
    if (String(r[20] || '') === '1' || r[20] === 1 || r[20] === true) jelajahi = true;
    if (String(r[21] || '')) sumber = String(r[21]);
  });
  return { days: days, updatedAt: updatedAt, jelajahi: jelajahi, sumber: sumber };
}

/** Tulis ulang seluruh program satu klien / template (di dalam lock). days kosong = hapus. opts: { own, jelajahi }. */
function _programWrite_(memberId, templateName, days, opts) {
  opts = opts || {};
  if (_progMemo_) _progMemo_.rows = null;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const sheet = _programSheet_();
    const rows = sheet.getDataRange().getValues();
    for (let i = rows.length - 1; i >= 1; i--) {
      const r = rows[i];
      if (r[0] && _programRowMine_(r, memberId, templateName, opts.own)) sheet.deleteRow(i + 1);
    }
    const now = new Date().toISOString();
    let n = 0;
    (days || []).forEach(function(d) {
      d.items.forEach(function(it) {
        n++;
        const has = function(v) { return v === undefined || v === null ? '' : v; };
        _appendRow_(sheet, ['PRG-' + new Date().getTime() + '-' + n, memberId != null ? String(memberId).trim() : '', memberId != null ? '' : templateName, d.hari, n, it.gerakan, it.set, it.rep, it.catatan, it.video, now, it.exId || '',
          has(it.repMin), has(it.repMax), has(it.kg), has(it.rest), it.ss || '', it.jenis || '', it.skema && it.skema.length ? JSON.stringify(it.skema) : '',
          memberId != null && opts.own ? PROGRAM_OWN : '', memberId == null && opts.jelajahi ? 1 : '', memberId != null && !opts.own && opts.sumber ? String(opts.sumber) : '']);
      });
    });
    return n;
  } finally {
    lock.releaseLock();
  }
}

/** Admin: program satu klien, juga sebagai teks untuk editor, dan catatan latihan terakhir klien. */
function getMemberProgram(token, memberId) {
  requireAdmin_(token);
  const id = String(_memberRowOrThrow_(memberId).row[0]).trim();
  const p = _programDays_(id);
  const logs = _programLogsFor_(id);
  const last = logs.length ? logs[logs.length - 1] : null;
  return { days: p.days, text: _programToText_(p.days), updatedAt: p.updatedAt, own: _programDays_(id, null, true).days, last: last ? { tanggal: last.tanggal, hari: last.hari, selesai: last.selesai.length } : null };
}

/** Program dari editor form (array hari) atau teks lama (string, tetap diterima). */
function _parseProgramInput_(program) {
  return typeof program === 'string' || program == null ? _parseProgramText_(program) : _parseProgramDays_(program);
}

/** Admin: simpan program klien dari editor form (kosong = hapus program). */
function saveMemberProgram(token, memberId, program) {
  requireAdmin_(token);
  const id = String(_memberRowOrThrow_(memberId).row[0]).trim();
  const parsed = _parseProgramInput_(program), before = _programDays_(id).days;
  _programWrite_(id, null, parsed.days);
  _kabarProgram_(id, before, parsed.days);   // Fase AS
  return _bumpAfter_(id, getMemberProgram(token, id));
}

function _templateName_(name) {
  const t = String(name == null ? '' : name).trim();
  if (!t) throw new Error('Nama template wajib diisi.');
  if (t.length > PROGRAM_LIMITS.name) throw new Error('Nama template maksimal ' + PROGRAM_LIMITS.name + ' karakter.');
  return t;
}

/** Admin: daftar template program (nama, jumlah hari dan gerakan, teks). */
function getProgramTemplates(token) {
  requireAdmin_(token);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ProgramItems');
  const names = [];
  if (sheet && sheet.getLastRow() > 1) {
    sheet.getDataRange().getValues().slice(1).forEach(function(r) {
      if (r[0] && !String(r[1]).trim() && String(r[2]).trim() && names.indexOf(String(r[2])) === -1) names.push(String(r[2]));
    });
  }
  return names.map(function(name) {
    const p = _programDays_(null, name);
    return { name: name, days: p.days.length, items: p.days.reduce(function(s, d) { return s + d.items.length; }, 0), text: _programToText_(p.days), program: p.days, jelajahi: p.jelajahi };
  });
}

/** Admin: simpan template (nama yang sama menimpa). Teks kosong ditolak. opts.jelajahi (opsional) = tampil di Jelajahi klien; tanpa opts tetap seperti sebelumnya. */
function saveProgramTemplate(token, name, program, opts) {
  requireAdmin_(token);
  const nm = _templateName_(name);
  const parsed = _parseProgramInput_(program);
  if (!parsed.days.length) throw new Error('Template tidak boleh kosong.');
  const existing = getProgramTemplates(token).map(function(t) { return t.name.toLowerCase(); });
  if (existing.indexOf(nm.toLowerCase()) === -1 && existing.length >= PROGRAM_LIMITS.templates) throw new Error('Template sudah mencapai batas ' + PROGRAM_LIMITS.templates + '. Hapus yang tidak terpakai dulu.');
  const exact = getProgramTemplates(token).find(function(t) { return t.name.toLowerCase() === nm.toLowerCase(); });
  const jelajahi = opts && opts.jelajahi != null ? !!opts.jelajahi : !!(exact && exact.jelajahi);
  _programWrite_(null, exact ? exact.name : nm, parsed.days, { jelajahi: jelajahi });
  return _bumpAfter_('*', { status: 'success', name: exact ? exact.name : nm, jelajahi: jelajahi });   // Jelajahi semua klien
}

/** Admin: tampilkan / sembunyikan satu template di Jelajahi klien (kolom U, tanpa menulis ulang isinya). */
function setTemplateExplore(token, name, on) {
  requireAdmin_(token);
  const nm = _templateName_(name);
  return _locked_(function() {
    const sheet = _programSheet_();
    const rows = sheet.getDataRange().getValues();
    let found = 0;
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] && _programRowMine_(rows[i], null, nm)) { sheet.getRange(i + 1, 21).setValue(on ? 1 : ''); found++; }
    }
    if (!found) throw new Error('Template tidak ditemukan.');
    return _bumpAfter_('*', { status: 'success', name: nm, jelajahi: !!on });
  });
}

function deleteProgramTemplate(token, name) {
  requireAdmin_(token);
  const nm = _templateName_(name);
  if (!_programDays_(null, nm).days.length) throw new Error('Template tidak ditemukan.');
  _programWrite_(null, nm, []);
  return _bumpAfter_('*', { status: 'success' });
}

/** Admin: salin template jadi program klien (menggantikan program yang ada). */
function applyProgramTemplate(token, memberId, name) {
  requireAdmin_(token);
  const id = String(_memberRowOrThrow_(memberId).row[0]).trim();
  const nm = _templateName_(name);
  const p = _programDays_(null, nm);
  if (!p.days.length) throw new Error('Template tidak ditemukan.');
  const before = _programDays_(id).days;
  _programWrite_(id, null, p.days);
  _kabarProgram_(id, before, p.days);   // Fase AS
  return _bumpAfter_(id, getMemberProgram(token, id));
}

/** Log centang satu klien, lama → baru: [{tanggal, hari, selesai:[urutan]}]. */
function _programLogsFor_(memberId) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ProgramLog');
  if (!sheet || sheet.getLastRow() < 2) return [];
  const id = String(memberId).trim();
  return sheet.getDataRange().getValues().slice(1).filter(function(r) { return r[0] && String(r[1]).trim() === id; })
    .map(function(r) { return { tanggal: String(r[2]), hari: String(r[3]), selesai: String(r[4] || '').split(',').filter(String).map(Number) }; })
    .sort(function(a, b) { return a.tanggal < b.tanggal ? -1 : (a.tanggal > b.tanggal ? 1 : 0); });
}

/** Klien: program miliknya dan gerakan yang sudah dicentang hari ini { hari: [urutan] }. */
function _programFor_(row) {
  const id = String(row[0]).trim();
  const p = _programDays_(id);
  const today = _todayWib_();
  const done = {};
  _programLogsFor_(id).forEach(function(l) { if (l.tanggal === today) done[l.hari] = l.selesai; });
  const own = _programDays_(id, null, true).days;
  // Fase AI (T-2952): pilihan tukar dihitung di sini supaya logger bisa menukar tanpa sinyal.
  let swaps = null;
  try { swaps = _tukarOptionsFor_(row, p.days, own); } catch (e) { swaps = null; }
  return { days: p.days, today: today, done: done, updatedAt: p.updatedAt, own: own, explore: _exploreTemplates_().concat(_tplExploreFor_(row)), swaps: swaps,
    file: !_planFeatOff_('report') };   // Fase AP: klien boleh menyimpan programnya sebagai berkas
}

/** Template yang dibuka coach untuk Jelajahi: isi program saja (tanpa data klien). */
function _exploreTemplates_() {
  const names = [];
  _programRows_().forEach(function(r) {
    const on = String(r[20] || '') === '1' || r[20] === 1 || r[20] === true;
    if (r[0] && on && !String(r[1]).trim() && String(r[2]).trim() && names.indexOf(String(r[2])) === -1) names.push(String(r[2]));
  });
  return names.map(function(name) { return { name: name, days: _programDays_(null, name).days }; }).filter(function(t) { return t.days.length; });
}

// ── Rutinitas buatan klien (Fase O) ──────────────────────────────────────────
// Klien boleh membuat, mengubah, dan menghapus rutinitasnya sendiri (maks PROGRAM_LIMITS.own), juga menyalin
// hari program coach atau template Jelajahi. Program coach tidak pernah tersentuh; klien selalu dari token.

/** Murni: satu rutinitas dari browser → { hari, items } bersih (validasi sama dengan editor program). */
function _parseOwnRoutine_(routine) {
  const p = _parseProgramDays_([routine]);
  if (!p.days.length || !p.days[0].items.length) throw new Error('Tambahkan minimal satu gerakan.');
  return p.days[0];
}

/** Daftar rutinitas sendiri → tulis; nama unik dan tidak sama dengan hari program coach. */
function _ownWrite_(memberId, list) {
  if (list.length > PROGRAM_LIMITS.own) throw new Error('Maksimal ' + PROGRAM_LIMITS.own + ' rutinitas. Hapus yang tidak dipakai dulu.');
  const coach = _programDays_(memberId).days.map(function(d) { return d.hari.toLowerCase(); });
  const seen = {};
  list.forEach(function(d) {
    const k = d.hari.toLowerCase();
    if (seen[k]) throw new Error('Nama rutinitas "' + d.hari + '" sudah dipakai.');
    if (coach.indexOf(k) !== -1) throw new Error('Nama "' + d.hari + '" sudah dipakai program coach. Pakai nama lain.');
    seen[k] = true;
  });
  _programWrite_(memberId, null, list, { own: true });
}

/** Nama yang belum dipakai: "Upper" → "Upper (2)". */
function _ownFreeName_(name, taken) {
  const low = taken.map(function(x) { return x.toLowerCase(); });
  const base = String(name).slice(0, PROGRAM_LIMITS.hari - 4);
  if (low.indexOf(String(name).toLowerCase()) === -1) return String(name);
  for (let i = 2; i < 100; i++) { const t = base + ' (' + i + ')'; if (low.indexOf(t.toLowerCase()) === -1) return t; }
  throw new Error('Nama rutinitas sudah dipakai.');
}

/** Klien: simpan satu rutinitas sendiri. oldName kosong = baru; selain itu mengganti rutinitas bernama oldName. */
function saveMyRoutine(memberToken, oldName, routine) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim();
  const clean = _parseOwnRoutine_(routine);
  if (!_throttle_('rt_' + id, 2)) throw new Error('Tunggu sebentar sebelum menyimpan lagi.');
  const old = String(oldName == null ? '' : oldName).trim();
  _locked_(function() {
    const list = _programDays_(id, null, true).days;
    if (old) {
      const i = list.findIndex(function(d) { return d.hari === old; });
      if (i === -1) throw new Error('Rutinitas tidak ditemukan.');
      list[i] = clean;
    } else list.push(clean);
    _ownWrite_(id, list);
  });
  return _bumpAfter_(id, _programFor_(row));
}

/** Klien: hapus satu rutinitas sendiri (program coach tidak bisa dihapus klien). */
function deleteMyRoutine(memberToken, name) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim();
  const nm = String(name == null ? '' : name).trim();
  _locked_(function() {
    const list = _programDays_(id, null, true).days;
    const i = list.findIndex(function(d) { return d.hari === nm; });
    if (i === -1) throw new Error('Rutinitas tidak ditemukan.');
    list.splice(i, 1);
    _programWrite_(id, null, list, { own: true });
  });
  return _bumpAfter_(id, _programFor_(row));
}

/**
 * Klien: salin ke rutinitas sendiri. source = { template, hari? } (hanya template Jelajahi; tanpa hari = semua harinya)
 * atau { hari } dari program coach miliknya. Nama yang bentrok mendapat (2), (3), …
 */
function copyRoutineToMine(memberToken, source) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim();
  source = source && typeof source === 'object' ? source : {};
  const tpl = String(source.template == null ? '' : source.template).trim();
  const hari = String(source.hari == null ? '' : source.hari).trim();
  let picked;
  if (tpl) {
    const xnk = String(source.xnk == null ? '' : source.xnk).trim();   // Fase AI: template bawaan di Jelajahi
    const t = xnk ? _tplExploreFor_(row).find(function(x) { return x.xnk === xnk; }) : _exploreTemplates_().find(function(x) { return x.name === tpl; });
    if (!t) throw new Error('Program tidak ditemukan.');
    picked = hari ? t.days.filter(function(d) { return d.hari === hari; }) : t.days;
  } else {
    picked = _programDays_(id).days.filter(function(d) { return d.hari === hari; });
  }
  if (!picked.length) throw new Error('Rutinitas tidak ditemukan.');
  if (!_throttle_('rt_' + id, 2)) throw new Error('Tunggu sebentar sebelum menyimpan lagi.');
  const added = [];
  _locked_(function() {
    const list = _programDays_(id, null, true).days;
    const taken = list.map(function(d) { return d.hari; }).concat(_programDays_(id).days.map(function(d) { return d.hari; }));
    picked.forEach(function(d) {
      const nm = _ownFreeName_(d.hari, taken);
      taken.push(nm);
      added.push(nm);
      list.push({ hari: nm, items: d.items });
    });
    _ownWrite_(id, list);
  });
  _bumpMember_(id);
  const out = _programFor_(row);
  out.added = added;
  return out;
}
function getMyProgram(memberToken) { return _programFor_(requireMember_(memberToken).row); }

/** Klien: simpan centang satu hari program (hari ini, WIB). selesai = daftar urutan gerakan. Klien dari token. */
function logMyProgramDay(memberToken, hari, selesai) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim();
  const day = _programDays_(id).days.find(function(d) { return d.hari === String(hari == null ? '' : hari); });
  if (!day) throw new Error('Hari latihan tidak ditemukan.');
  const valid = {};
  day.items.forEach(function(it) { valid[it.n] = true; });
  const picked = [];
  (Array.isArray(selesai) ? selesai : []).forEach(function(v) {
    const n = Number(v);
    if (!valid[n]) throw new Error('Gerakan tidak ditemukan.');
    if (picked.indexOf(n) === -1) picked.push(n);
  });
  picked.sort(function(a, b) { return a - b; });
  const today = _todayWib_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  let wasComplete = false;
  try {
    const sheet = _programLogSheet_();
    const rows = sheet.getDataRange().getValues();
    let found = 0;
    for (let i = 1; i < rows.length; i++) if (String(rows[i][1]).trim() === id && String(rows[i][2]) === today && String(rows[i][3]) === day.hari) { found = i + 1; break; }
    if (found) {
      wasComplete = String(rows[found - 1][4] || '').split(',').filter(String).length >= day.items.length;
      if (picked.length) sheet.getRange(found, 5).setValue(picked.join(','));
      else sheet.deleteRow(found);
    } else if (picked.length) {
      _appendRow_(sheet, ['PLG-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), id, today, day.hari, picked.join(','), new Date().toISOString()]);
    }
  } finally {
    lock.releaseLock();
  }
  const complete = picked.length >= day.items.length;
  if (complete && !wasComplete) {
    try { kirimNotifTelegram_('💪 <b>' + escapeHtmlTelegram(String(row[1] || '').trim().split(/\s+/)[0]) + '</b> menyelesaikan program: ' + escapeHtmlTelegram(day.hari), { memberId: row[0] }); } catch (e) { Logger.log('Notif program gagal: ' + e); }
  }
  return _bumpAfter_(id, { status: 'success', hari: day.hari, selesai: picked, complete: complete });
}

// ── Catatan latihan per set (Fase L2) ────────────────────────────────────────
// Satu baris per set di sheet WorkoutLog. Coach (panel) dan klien (portal) sama-sama menulis; kolom "Oleh" membedakan.
// Data privat: tidak ke Telegram, respons publik, atau cache panel. Klien dibaca dari token, tidak pernah dari argumen.

const WORKOUT_HEADERS = ["ID", "Member ID", "Tanggal", "Schedule ID", "Hari", "Program N", "Exercise ID", "Gerakan", "Body Part", "Target", "Set", "Berat", "Rep", "Durasi", "Jarak", "RPE", "Catatan", "Oleh", "Dibuat Pada", "Jenis Set", "Form"];
// Fase U: kolom U "Form" = jawaban klien "Form terasa rapi?" per gerakan per sesi (ok | ragu | kosong), di baris set pertama.
const WORKOUT_FORM_VALUES = ['', 'ok', 'ragu'];
// Fase M: jenis set ('' biasa, w pemanasan, drop, gagal). Pemanasan tidak dihitung volume, 1RM, maupun rekor.
const WORKOUT_SET_KINDS = ['', 'w', 'drop', 'gagal'];
// Satu baris per klien per tanggal: kapan mulai/selesai, rasa (1-5), catatan latihan. CID = id latihan dari browser (kirim ulang menimpa).
const WORKOUT_SESSION_HEADERS = ["ID", "Member ID", "Tanggal", "Schedule ID", "Hari", "Mulai", "Selesai", "Durasi", "Rasa", "Catatan", "Oleh", "Diubah Pada", "CID"];
const WORKOUT_LOWER_BODY = ['upper legs', 'lower legs'];
// Catatan dari antrean offline (membawa cid) boleh sampai 30 hari ke belakang; catatan biasa tetap ikut batas masing-masing.
const OFFLINE_BACK_DAYS = 30;
const WORKOUT_LIMITS = { exercises: 20, sets: 20, berat: 500, rep: 999, durasi: 7200, jarak: 100000, rpe: 10, note: 200, name: 80, target: 40, hari: 40, backClient: 7, backAdmin: 90, readDays: 90 };
const WORKOUT_BODY_PARTS = ['waist', 'upper legs', 'back', 'lower legs', 'chest', 'upper arms', 'cardio', 'shoulders', 'lower arms', 'neck'];

function _workoutSheet_() {
  const sheet = getOrCreateSheet_('WorkoutLog', WORKOUT_HEADERS);
  for (let c = 20; c <= WORKOUT_HEADERS.length; c++) {
    const cell = sheet.getRange(1, c);
    if (cell.getValue() === '') { cell.setValue(WORKOUT_HEADERS[c - 1]); cell.setFontWeight('bold'); }
  }
  sheet.getRange('C:C').setNumberFormat('@');
  return sheet;
}
function _workoutSessionSheet_() { const s = getOrCreateSheet_('WorkoutSessions', WORKOUT_SESSION_HEADERS); s.getRange('C:C').setNumberFormat('@'); return s; }
const _isWarmup_ = function(jenis) { return String(jenis || '') === 'w'; };

function _workoutKey_(exId, gerakan) {
  const e = String(exId == null ? '' : exId).trim();
  return e ? 'ex:' + e : 'nm:' + String(gerakan == null ? '' : gerakan).trim().toLowerCase();
}

/** Murni: angka bulat min..max atau '' kalau kosong. */
function _workoutInt_(v, min, max, label) {
  if (v === '' || v == null) return '';
  const n = Number(String(v).replace(',', '.'));
  if (typeof v === 'boolean' || !isFinite(n) || Math.floor(n) !== n || n < min || n > max) throw new Error(label + ' harus bilangan bulat antara ' + min + ' dan ' + max + '.');
  return n;
}

/**
 * Murni: daftar gerakan dari browser → daftar bersih, atau lempar error Indonesia yang menyebut gerakan dan set.
 * Entri: { n?, hari?, exId?, gerakan, bodyPart?, target?, catatan?, sets:[{ berat, rep, durasi, jarak, rpe }] }. sets kosong = hapus catatan gerakan itu hari itu.
 */
function _parseWorkoutEntries_(entries) {
  const L = WORKOUT_LIMITS;
  if (!Array.isArray(entries)) throw new Error('Data latihan tidak valid.');
  if (entries.length > L.exercises) throw new Error('Maksimal ' + L.exercises + ' gerakan sekali catat.');
  const seen = {};
  return entries.map(function(e) {
    e = e || {};
    const gerakan = _careStr_(e.gerakan, L.name, 'Nama gerakan');
    if (!gerakan) throw new Error('Nama gerakan kosong.');
    const exId = String(e.exId == null ? '' : e.exId).trim();
    if (exId && !/^[A-Za-z0-9_-]{1,20}$/.test(exId)) throw new Error(gerakan + ': kode gerakan tidak valid.');
    const key = _workoutKey_(exId, gerakan);
    if (seen[key]) throw new Error(gerakan + ' muncul dua kali. Gabungkan jadi satu.');
    seen[key] = true;
    const sets = Array.isArray(e.sets) ? e.sets : [];
    if (sets.length > L.sets) throw new Error(gerakan + ': maksimal ' + L.sets + ' set.');
    const n = e.n == null || e.n === '' ? '' : _workoutInt_(e.n, 1, 1000, 'Urutan gerakan');
    const hari = _careStr_(e.hari, L.hari, 'Nama hari');
    const bodyPart = WORKOUT_BODY_PARTS.indexOf(String(e.bodyPart || '')) === -1 ? '' : String(e.bodyPart);
    const catatan = _careStr_(e.catatan, L.note, gerakan + ': catatan');
    const form = String(e.form == null ? '' : e.form);
    if (WORKOUT_FORM_VALUES.indexOf(form) === -1) throw new Error(gerakan + ': jawaban form tidak dikenal.');
    return {
      key: key, n: n, hari: hari, exId: exId, gerakan: gerakan, bodyPart: bodyPart, target: _careStr_(e.target, L.target, 'Otot target'), catatan: catatan, form: form,
      sets: sets.map(function(s, i) {
        s = s || {};
        const lbl = gerakan + ' set ' + (i + 1) + ': ';
        let berat = _parseMeasure_(s.berat, 0, L.berat, lbl + 'berat', e.u === 'lb' ? 2 : 1);
        if (berat !== '') berat = e.u === 'lb' ? Math.round(berat * 100) / 100 : Math.round(berat * 2) / 2;   // Fase AM (W7): lb = kg 2 desimal
        const out = {
          berat: berat,
          rep: _workoutInt_(s.rep, 0, L.rep, lbl + 'rep'),
          durasi: _workoutInt_(s.durasi, 0, L.durasi, lbl + 'durasi (detik)'),
          jarak: _workoutInt_(s.jarak, 0, L.jarak, lbl + 'jarak (meter)'),
          rpe: _workoutInt_(s.rpe, 1, L.rpe, lbl + 'RPE'),
          jenis: String(s.jenis == null ? '' : s.jenis)
        };
        if (WORKOUT_SET_KINDS.indexOf(out.jenis) === -1) throw new Error(lbl + 'jenis set tidak dikenal.');
        if (out.berat === '' && out.rep === '' && out.durasi === '' && out.jarak === '') throw new Error(lbl + 'isi berat, rep, durasi, atau jarak.');
        return out;
      })
    };
  });
}

/**
 * Murni: baris WorkoutLog satu klien → { days, prs:[{ key, gerakan, tanggal, e1rm, berat, rep, prev }] }.
 * Rekor = estimasi 1RM satu gerakan naik di atas terbaik sebelumnya; catatan pertama bukan rekor.
 */
function _workoutEvents_(rows) {
  const dates = {}, byKey = {};
  rows.forEach(function(r) {
    const tgl = _isoDateCell_(r[2]), key = _workoutKey_(r[6], r[7]);
    dates[tgl] = true;
    if (_isWarmup_(r[19])) return;
    const e = _e1rm_(r[11], r[12]);
    if (e <= 0) return;
    const k = byKey[key] || (byKey[key] = { gerakan: String(r[7]), perDay: {} });
    const cur = k.perDay[tgl];
    if (!cur || e > cur.e1rm) k.perDay[tgl] = { e1rm: e, berat: Number(r[11]), rep: Number(r[12]) };
  });
  const prs = [];
  Object.keys(byKey).forEach(function(key) {
    let best = 0;
    Object.keys(byKey[key].perDay).sort().forEach(function(t) {
      const d = byKey[key].perDay[t];
      if (best > 0 && d.e1rm > best) prs.push({ key: key, gerakan: byKey[key].gerakan, tanggal: t, e1rm: d.e1rm, berat: d.berat, rep: d.rep, prev: best });
      if (d.e1rm > best) best = d.e1rm;
    });
  });
  prs.sort(function(a, b) { return a.tanggal < b.tanggal ? -1 : (a.tanggal > b.tanggal ? 1 : 0); });
  return { days: Object.keys(dates).length, prs: prs };
}

function _workoutRowsOf_(memberId) {
  const id = String(memberId).trim();
  // Fase U: gerakan manual diisi Exercise ID / otot saat baca (_exResolveRow_, LatihanAlias.gs).
  return _sheetRowsMemo_('WorkoutLog').filter(function(r) { return r[0] && String(r[1]).trim() === id; }).map(_exResolveRow_);
}

/** Hitungan untuk badge: hari latihan yang dicatat dan jumlah rekor pribadi. Dihitung, tidak disimpan. */
function _workoutBadgeStats_(memberId) {
  const ev = _workoutEvents_(_workoutRowsOf_(memberId));
  return { catat: ev.days, pr: ev.prs.length };
}

/**
 * Murni: info latihan dari browser → bersih, atau null bila tidak dikirim.
 * { cid?, hari?, mulai?, selesai? (ISO), rasa? 1-5, catatan? }. Durasi dihitung dari mulai → selesai (0 sampai 6 jam).
 */
function _parseWorkoutSession_(s) {
  if (s == null || s === '') return null;
  if (typeof s !== 'object' || Array.isArray(s)) throw new Error('Data latihan tidak valid.');
  const cid = String(s.cid == null ? '' : s.cid).trim();
  if (cid && !/^[A-Za-z0-9_-]{1,40}$/.test(cid)) throw new Error('Kode latihan tidak valid.');
  const iso = function(v, label) {
    if (v === '' || v == null) return '';
    const t = new Date(String(v)).getTime();
    if (isNaN(t)) throw new Error(label + ' tidak valid.');
    return new Date(t).toISOString();
  };
  const mulai = iso(s.mulai, 'Waktu mulai'), selesai = iso(s.selesai, 'Waktu selesai');
  let durasi = '';
  if (mulai && selesai) {
    durasi = Math.round((new Date(selesai).getTime() - new Date(mulai).getTime()) / 1000);
    if (durasi < 0) throw new Error('Waktu selesai harus setelah waktu mulai.');
    if (durasi > 6 * 3600) durasi = 6 * 3600;
  }
  return {
    cid: cid, hari: _careStr_(s.hari, WORKOUT_LIMITS.hari, 'Nama hari'), mulai: mulai, selesai: selesai, durasi: durasi,
    rasa: _workoutInt_(s.rasa, 1, 5, 'Rasa latihan'), catatan: _careStr_(s.catatan, 300, 'Catatan latihan')
  };
}

/** Upsert satu baris WorkoutSessions per (klien, tanggal). Dipanggil di dalam lock _workoutSave_. */
function _workoutSessionUpsert_(memberId, tanggal, scheduleId, ses, oleh) {
  const sheet = _workoutSessionSheet_();
  const rows = sheet.getDataRange().getValues();
  const now = new Date().toISOString();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][1]).trim() === memberId && _isoDateCell_(rows[i][2]) === tanggal) {   // sel tanggal sungguhan juga cocok
      const keep = function(v, old) { return v === '' || v == null ? old : v; };
      const r = rows[i];
      sheet.getRange(i + 1, 4, 1, 10).setValues([[keep(scheduleId, r[3]), keep(ses.hari, r[4]), keep(ses.mulai, r[5]), keep(ses.selesai, r[6]), keep(ses.durasi, r[7]), keep(ses.rasa, r[8]), ses.catatan, oleh, now, keep(ses.cid, r[12])]]);
      return;
    }
  }
  _appendRow_(sheet, ['WKS-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), memberId, tanggal, scheduleId || '', ses.hari, ses.mulai, ses.selesai, ses.durasi, ses.rasa, ses.catatan, oleh, now, ses.cid]);
}

/** Baris WorkoutSessions satu klien (atau semua bila memberId null), terbaru dulu. */
function _workoutSessionsOf_(memberId) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('WorkoutSessions');
  if (!sheet || sheet.getLastRow() < 2) return [];
  const id = memberId == null ? null : String(memberId).trim();
  const num = function(v) { return v === '' || v == null ? '' : Number(v); };
  return sheet.getDataRange().getValues().slice(1).filter(function(r) { return r[0] && (id == null || String(r[1]).trim() === id); })
    .map(function(r) { return { memberId: String(r[1]).trim(), tanggal: _isoDateCell_(r[2]), hari: String(r[4] || ''), durasi: num(r[7]), rasa: num(r[8]), catatan: String(r[9] || ''), oleh: String(r[10] || ''), diubah: String(r[11] || '') }; })
    .sort(function(a, b) { return a.tanggal < b.tanggal ? 1 : (a.tanggal > b.tanggal ? -1 : 0); });
}

/** Tulis ulang set per (klien, tanggal, gerakan) di dalam lock. Admin boleh menimpa semua; klien hanya barisnya sendiri. */
function _workoutSave_(memberId, tanggal, scheduleId, entries, oleh, session) {
  return _locked_(function() {
    if (session) _workoutSessionUpsert_(memberId, tanggal, scheduleId, session, oleh);
    const sheet = _workoutSheet_();
    const keys = {};
    entries.forEach(function(e) { keys[e.key] = true; });
    const rows = sheet.getDataRange().getValues();
    const beforeKeys = {};
    _workoutEvents_(rows.slice(1).filter(function(r) { return r[0] && String(r[1]).trim() === memberId; }).map(_exResolveRow_)).prs.forEach(function(p) { beforeKeys[p.key + '|' + p.tanggal] = true; });
    for (let i = rows.length - 1; i >= 1; i--) {
      const r = rows[i];
      // Simpan terakhir menang (pemilik 2026-12-05): set gerakan yang dikirim menggantikan set hari itu, siapa pun yang
      // mencatat sebelumnya. Logger selalu memuat set hari itu dulu (wlBuild), jadi tidak ada yang hilang diam-diam.
      if (String(r[1]).trim() === memberId && _isoDateCell_(r[2]) === tanggal && (keys[_workoutKey_(r[6], r[7])] || keys[_exKeyOf_(r[6], r[7])])) sheet.deleteRow(i + 1);
    }
    const now = new Date().toISOString(), stamp = new Date().getTime(), out = [];
    entries.forEach(function(e, ei) {
      e.sets.forEach(function(s, si) {
        out.push(['WKL-' + stamp + '-' + ei + '-' + si, memberId, tanggal, scheduleId || '', e.hari, e.n, e.exId, e.gerakan, e.bodyPart, e.target, si + 1, s.berat, s.rep, s.durasi, s.jarak, s.rpe, si === 0 ? e.catatan : '', oleh, now, s.jenis || '', si === 0 ? (e.form || '') : '']);
      });
    });
    if (out.length) { _ensureRoomRows_(sheet, out.length); sheet.getRange(sheet.getLastRow() + 1, 1, out.length, WORKOUT_HEADERS.length).setValues(out); }
    // Rekor baru = rekor tanggal ini yang belum ada sebelum simpan (rekor yang sudah ada tidak dihitung ulang).
    const after = _workoutEvents_(_workoutRowsOf_(memberId)).prs;
    entries.forEach(function(e) { keys[_exKeyOf_(e.exId, e.gerakan)] = true; });   // nama ketikan yang dikenal pustaka
    const prs = after.filter(function(p) { return p.tanggal === tanggal && keys[p.key] && !beforeKeys[p.key + '|' + p.tanggal]; });
    return { count: out.length, prs: prs };
  });
}

/** Murni: baris sheet satu klien → { days:[{ tanggal, items:[...] }] terbaru dulu, last:{ kunci: { tanggal, sets } } }. */
function _workoutGroup_(rows) {
  const byDate = {};
  rows.forEach(function(r) {
    const tgl = _isoDateCell_(r[2]), key = _workoutKey_(r[6], r[7]);
    const day = byDate[tgl] || (byDate[tgl] = { tanggal: tgl, items: [], idx: {} });
    let it = day.idx[key];
    if (!it) {
      it = { key: key, n: r[5] === '' ? '' : Number(r[5]), hari: String(r[4] || ''), exId: String(r[6] || ''), gerakan: String(r[7]), bodyPart: String(r[8] || ''), target: String(r[9] || ''), scheduleId: String(r[3] || ''), oleh: String(r[17] || 'klien'), catatan: '', form: '', sets: [] };
      day.idx[key] = it; day.items.push(it);
    }
    if (String(r[16] || '') && !it.catatan) it.catatan = String(r[16]);
    if (String(r[20] || '') && !it.form) it.form = String(r[20]);
    const num = function(v) { return v === '' || v == null ? '' : Number(v); };
    it.sets.push({ set: Number(r[10]) || it.sets.length + 1, berat: num(r[11]), rep: num(r[12]), durasi: num(r[13]), jarak: num(r[14]), rpe: num(r[15]), jenis: String(r[19] || '') });
  });
  const days = Object.keys(byDate).sort().reverse().map(function(t) {
    const d = byDate[t];
    d.items.forEach(function(it) { it.sets.sort(function(a, b) { return a.set - b.set; }); });
    return { tanggal: d.tanggal, items: d.items };
  });
  const last = {};
  days.forEach(function(d) { d.items.forEach(function(it) { if (!last[it.key]) last[it.key] = { tanggal: d.tanggal, sets: it.sets }; }); });
  return { days: days, last: last };
}

/** Murni: Senin dari minggu yang memuat tanggal ISO (yyyy-MM-dd). */
function _isoWeekStart_(iso) {
  const p = String(iso).split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Murni: estimasi 1RM (Epley) dari satu set; 0 bila tidak berlaku (tanpa beban atau lebih dari 12 rep). */
function _e1rm_(berat, rep) {
  const w = Number(berat), r = Number(rep);
  if (berat === '' || rep === '' || !(w > 0) || !(r >= 1) || r > 12) return 0;
  return Math.round(w * (1 + r / 30) * 10) / 10;
}

/**
 * Murni: statistik dari hari-hari latihan (baru dulu, bentuk _workoutGroup_).
 * { exercises:[{ key, gerakan, bodyPart, points:[{tanggal, top, e1rm, vol}], pr:{e1rm, tanggal, berat, rep} }],
 *   weeks:[{ start, volume, sets, parts:{ bodyPart: volume } }] (8 minggu, lama → baru),
 *   sessions:[{ tanggal, exercises, sets, volume, durasi }] (10 terakhir, baru dulu), topParts:[{ part, volume }] (4 minggu terakhir) }
 */
function _workoutStats_(days, today, prsByDate) {
  const byEx = {}, order = [];
  const weekOf = {};
  const thisWeek = _isoWeekStart_(today);
  const weeks = [];
  for (let i = 7; i >= 0; i--) { const w = { start: _addDaysIso_(thisWeek, -7 * i), volume: 0, sets: 0, parts: {} }; weeks.push(w); weekOf[w.start] = w; }
  const sessions = [];
  (days || []).slice().reverse().forEach(function(d) {
    const ses = { tanggal: d.tanggal, exercises: d.items.length, sets: 0, volume: 0, durasi: 0, prs: (prsByDate && prsByDate[d.tanggal]) || 0, parts: {} };
    const wk = weekOf[_isoWeekStart_(d.tanggal)];
    d.items.forEach(function(it) {
      let top = 0, e1 = 0, vol = 0, topRep = 0;
      let working = 0;
      it.sets.forEach(function(st) {
        ses.durasi += Number(st.durasi) || 0;
        if (_isWarmup_(st.jenis)) return;
        working++;
        const w = Number(st.berat) || 0, r = Number(st.rep) || 0;
        vol += w * r; ses.sets++;
        if (w > top) { top = w; topRep = r; }
        const e = _e1rm_(st.berat, st.rep);
        if (e > e1) e1 = e;
      });
      ses.volume += vol;
      const grp = SHARE_PART_GROUP[it.bodyPart];
      if (grp && vol > 0) ses.parts[grp] = Math.round(((ses.parts[grp] || 0) + vol) * 10) / 10;
      if (wk) {
        wk.volume += vol; wk.sets += working;
        const part = it.bodyPart || 'lain';
        wk.parts[part] = (wk.parts[part] || 0) + vol;
      }
      if (top > 0) {
        let ex = byEx[it.key];
        if (!ex) { ex = byEx[it.key] = { key: it.key, gerakan: it.gerakan, bodyPart: it.bodyPart, points: [], pr: null }; order.push(it.key); }
        ex.points.push({ tanggal: d.tanggal, top: top, e1rm: e1, vol: Math.round(vol) });
        if (e1 > 0 && (!ex.pr || e1 > ex.pr.e1rm)) ex.pr = { e1rm: e1, tanggal: d.tanggal, berat: top, rep: topRep };
      }
    });
    ses.volume = Math.round(ses.volume);
    sessions.push(ses);
  });
  weeks.forEach(function(w) { w.volume = Math.round(w.volume); Object.keys(w.parts).forEach(function(k) { w.parts[k] = Math.round(w.parts[k]); }); });
  const recent = {};
  weeks.slice(-4).forEach(function(w) { Object.keys(w.parts).forEach(function(k) { recent[k] = (recent[k] || 0) + w.parts[k]; }); });
  const exercises = order.map(function(k) { const e = byEx[k]; e.points = e.points.slice(-20); return e; })
    .sort(function(a, b) { return b.points.length - a.points.length || (a.points[a.points.length - 1].tanggal < b.points[b.points.length - 1].tanggal ? 1 : -1); }).slice(0, 12);
  return {
    exercises: exercises, weeks: weeks, sessions: sessions.slice(-10).reverse(),
    topParts: Object.keys(recent).map(function(k) { return { part: k, volume: recent[k] }; }).filter(function(x) { return x.volume > 0; }).sort(function(a, b) { return b.volume - a.volume; })
  };
}

/**
 * Murni: hari program yang disarankan. Hari yang sudah dicatat/dicentang hari ini dilanjutkan;
 * selain itu hari sesudah aktivitas terakhir (berputar). Tanpa program = ''.
 */
function _workoutNextDay_(programDays, workoutDays, programLogs, today) {
  if (!programDays || !programDays.length) return '';
  const names = programDays.map(function(d) { return d.hari; });
  let lastDate = '', lastHari = '';
  (workoutDays || []).forEach(function(d) {
    const it = d.items.find(function(x) { return x.hari && names.indexOf(x.hari) !== -1; });
    if (it && d.tanggal > lastDate) { lastDate = d.tanggal; lastHari = it.hari; }
  });
  (programLogs || []).forEach(function(l) { if (names.indexOf(l.hari) !== -1 && l.tanggal > lastDate) { lastDate = l.tanggal; lastHari = l.hari; } });
  if (!lastHari) return names[0];
  if (lastDate === today) return lastHari;
  return names[(names.indexOf(lastHari) + 1) % names.length];
}

/**
 * Murni: saran beban berikutnya. Naik bila semua set kerja terakhir mencapai rep teratas target
 * (+5 kg tubuh bawah, +2,5 kg lainnya). null bila tidak ada dasar.
 */
function _workoutSuggest_(lastSets, item, bodyPart) {
  if (!item || (item.jenis && item.jenis !== 'beban')) return null;
  const top = item.repMax !== '' && item.repMax != null ? Number(item.repMax) : Number(item.repMin);
  if (!(top > 0)) return null;
  const work = (lastSets || []).filter(function(st) { return !_isWarmup_(st.jenis) && Number(st.berat) > 0; });
  if (!work.length) return null;
  const heaviest = Math.max.apply(null, work.map(function(st) { return Number(st.berat); }));
  if (!work.every(function(st) { return Number(st.rep) >= top; })) return null;
  const inc = WORKOUT_LOWER_BODY.indexOf(String(bodyPart || '')) !== -1 ? 5 : 2.5;
  return { kg: Math.min(500, heaviest + inc), why: 'Semua set mencapai ' + top + ' rep' };
}

/**
 * Murni (Fase O): riwayat per rutinitas untuk grafik halaman rutinitas.
 * days = bentuk _workoutGroup_ (baru dulu); sessions = baris WorkoutSessions. Nama rutinitas = "Hari" sesi itu,
 * atau hari yang paling banyak dipakai gerakannya. { hari: [{ tanggal, volume, reps, durasi, sets }] } lama → baru, maks 30.
 */
function _workoutRoutineHist_(days, sessions) {
  const ses = {};
  (sessions || []).forEach(function(x) { if (!ses[x.tanggal]) ses[x.tanggal] = x; });
  const out = {};
  (days || []).slice().reverse().forEach(function(d) {
    const s = ses[d.tanggal];
    let hari = s && s.hari ? s.hari : '';
    if (!hari) {
      const cnt = {};
      d.items.forEach(function(it) { if (it.hari) cnt[it.hari] = (cnt[it.hari] || 0) + 1; });
      hari = Object.keys(cnt).sort(function(a, b) { return cnt[b] - cnt[a]; })[0] || '';
    }
    if (!hari) return;
    let volume = 0, reps = 0, sets = 0;
    d.items.forEach(function(it) {
      it.sets.forEach(function(st) {
        if (_isWarmup_(st.jenis)) return;
        sets++;
        reps += Number(st.rep) || 0;
        volume += (Number(st.berat) || 0) * (Number(st.rep) || 0);
      });
    });
    (out[hari] || (out[hari] = [])).push({ tanggal: d.tanggal, volume: Math.round(volume), reps: reps, sets: sets, durasi: s && s.durasi !== '' ? Number(s.durasi) || 0 : 0 });
  });
  Object.keys(out).forEach(function(k) { out[k] = out[k].slice(-30); });
  return out;
}

function _workoutFor_(row) {
  const id = String(row[0]).trim();
  const today = _todayWib_(), since = _addDaysIso_(today, -WORKOUT_LIMITS.readDays);
  const all = _sheetRowsMemo_('WorkoutLog').filter(function(r) { return r[0] && String(r[1]).trim() === id; }).map(_exResolveRow_);
  const g = _workoutGroup_(all.filter(function(r) { return _isoDateCell_(r[2]) >= since; }));
  const prsByDate = {};
  _workoutEvents_(all).prs.forEach(function(p) { prsByDate[p.tanggal] = (prsByDate[p.tanggal] || 0) + 1; });
  g.stats = _workoutStats_(g.days, today, prsByDate);
  // Estimasi 1RM terbaik sepanjang waktu per gerakan (untuk tanda 🏆 saat set dicatat).
  const best = {};
  all.forEach(function(r) { if (_isWarmup_(r[19])) return; const e = _e1rm_(r[11], r[12]), k = _workoutKey_(r[6], r[7]); if (e > (best[k] || 0)) best[k] = e; });
  g.best = best;
  const sesAll = _workoutSessionsOf_(id);
  g.sessions = sesAll.slice(0, 20).map(function(x) { return { tanggal: x.tanggal, hari: x.hari, durasi: x.durasi, rasa: x.rasa, catatan: x.catatan, oleh: x.oleh }; });
  g.routineHist = _workoutRoutineHist_(g.days, sesAll);
  g.stats.sessions.forEach(function(x) { const m = sesAll.find(function(y) { return y.tanggal === x.tanggal; }); if (m && Number(m.durasi) > 0) x.durasi = Number(m.durasi); if (m && m.hari) x.hari = m.hari; });
  const program = _programDays_(id).days;
  g.next = _workoutNextDay_(program, g.days, program.length ? _programLogsFor_(id) : [], today);
  const suggest = {};
  program.concat(_programDays_(id, null, true).days).forEach(function(d) {
    d.items.forEach(function(it) {
      const key = _exKeyOf_(it.exId, it.gerakan), last = g.last[key];
      if (!last || suggest[key]) return;
      const day = g.days.find(function(x) { return x.tanggal === last.tanggal; });
      const logged = day && day.items.find(function(x) { return x.key === key; });
      const sug = _workoutSuggest_(last.sets, it, logged ? logged.bodyPart : '');
      if (sug) suggest[key] = sug;
    });
  });
  // Fase U: program otomatis memakai progresi rep → set → beban dengan gerbang form (aturan 9a); program coach tetap seperti dulu.
  if (/^auto:/.test(_programDays_(id).sumber || '')) {
    try {
      const prog = _pgProgressFor_(row, program, g);
      g.progress = prog;
      Object.keys(prog).forEach(function(k) { if (prog[k].step === 'beban') suggest[k] = { kg: prog[k].kg, why: prog[k].why }; else delete suggest[k]; });
    } catch (e) { g.progress = {}; }
  }
  g.suggest = suggest;
  try { g.notes = _exNotesFor_(id); } catch (e) { g.notes = {}; }   // Fase AD3: setelan alat & cue dari coach (klien baca saja)
  return g;
}

/** Admin: catatan latihan satu klien (90 hari terakhir). */
function getWorkoutLog(token, memberId) {
  requireAdmin_(token);
  return _workoutFor_(_memberRowOrThrow_(memberId).row);
}

/** Admin: simpan set satu hari. scheduleId (opsional) harus milik klien itu. */
function saveWorkoutLog(token, memberId, date, scheduleId, entries, session) {
  requireAdmin_(token);
  const row = _memberRowOrThrow_(memberId).row;
  const id = String(row[0]).trim();
  const tanggal = _validProgressDate_(date, _todayWib_(), WORKOUT_LIMITS.backAdmin);
  const sid = String(scheduleId == null ? '' : scheduleId).trim();
  if (sid) {
    const sched = _getSchedulesAll_().find(function(x) { return String(x.id) === sid; });
    if (!sched || String(sched.memberId).trim() !== id) throw new Error('Sesi tidak ditemukan.');
  }
  const clean = _parseWorkoutEntries_(entries);
  const ses = _parseWorkoutSession_(session);
  const saved = _workoutSave_(id, tanggal, sid, clean, 'admin', ses);
  _bumpMember_(id);
  const out = _workoutFor_(row);
  out.prs = saved.prs;
  _workoutNotifyPrs_(row, saved.prs);
  return out;
}

function getMyWorkout(memberToken) { return _workoutFor_(requireMember_(memberToken).row); }

/** Klien: simpan set miliknya (hari ini sampai 7 hari ke belakang). Klien dari token. Set lengkap otomatis mencentang gerakan program hari ini. */
function logMyWorkout(memberToken, date, entries, session) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim();
  const ses = _parseWorkoutSession_(session);
  // Antrean offline mengirim beberapa latihan berurutan (cid berbeda); jeda 3 detik berlaku per latihan.
  if (!_throttle_('wk_' + id + (ses && ses.cid ? '_' + ses.cid : ''), 3)) throw new Error('Tunggu sebentar sebelum menyimpan lagi.');
  const today = _todayWib_();
  const tanggal = _validProgressDate_(date, today, ses && ses.cid ? OFFLINE_BACK_DAYS : WORKOUT_LIMITS.backClient);
  const clean = _parseWorkoutEntries_(entries);
  const tr = _traceStart_();   // W6b: tulis vs menyusun jawaban
  const saved = _tp_(tr, 'write', function () { return _workoutSave_(id, tanggal, '', clean, 'klien', ses); });
  if (tanggal === today) _tp_(tr, 'tick', function () { _workoutTickProgram_(id, clean); });
  _bumpMember_(id);
  const out = _tp_(tr, 'reply', function () { return _workoutFor_(row); });
  out.prs = saved.prs;
  Object.assign(out, _kabarOwnDone_(id, tanggal));   // Fase AS: struk + rekor
  // Rutinitas ikut dikirim (centang hari ini berubah), supaya portal tidak perlu memanggil getMyProgram lagi.
  _tp_(tr, 'program', function () { try { out.program = _programFor_(row); } catch (e) {} });
  _workoutNotifyPrs_(row, saved.prs);
  _traceEnd_(tr, 'logMyWorkout');
  return out;
}

/** Telegram ke pemilik hanya bila WORKOUT_PR_NOTIFY=true (Script Property, mati bawaan); isi: nama depan + gerakan, tanpa angka beban. */
function _workoutNotifyPrs_(row, prs) {
  if (!prs || !prs.length || String(PropertiesService.getScriptProperties().getProperty('WORKOUT_PR_NOTIFY') || '').toLowerCase() !== 'true') return;
  try {
    kirimNotifTelegram_('🏆 <b>' + escapeHtmlTelegram(String(row[1] || '').trim().split(/\s+/)[0]) + '</b> rekor pribadi baru: ' + prs.map(function(p) { return escapeHtmlTelegram(p.gerakan); }).join(', '), { memberId: row[0] });
  } catch (e) { Logger.log('Notif rekor gagal: ' + e); }
}

/**
 * Admin: pesan WhatsApp ringkasan latihan satu hari (template "ringkasan-latihan"); tidak dikirim otomatis.
 * Berisi set yang dicatat hari itu, rekor baru hari itu, dan total volume.
 */
function getWorkoutSummaryMessage(token, memberId, date) {
  requireAdmin_(token);
  const m = _memberRowOrThrow_(memberId);
  const id = String(m.row[0]).trim();
  const tanggal = _validProgressDate_(date, _todayWib_(), WORKOUT_LIMITS.backAdmin);
  const rows = _workoutRowsOf_(id);
  const day = _workoutGroup_(rows.filter(function(r) { return _isoDateCell_(r[2]) === tanggal; })).days[0];
  if (!day) throw new Error('Belum ada latihan yang dicatat di tanggal itu.');
  const fmt = function(n) { return String(n).replace('.', ','); };
  let volume = 0;
  const ringkas = day.items.map(function(it) {
    it.sets.forEach(function(s) { if (!_isWarmup_(s.jenis)) volume += (Number(s.berat) || 0) * (Number(s.rep) || 0); });
    const withW = it.sets.filter(function(s) { return s.berat !== '' && s.rep !== ''; });
    const parts = withW.length ? withW.slice(0, 4).map(function(s) { return fmt(s.berat) + ' kg × ' + s.rep; }).join(', ') + (withW.length > 4 ? ' (' + withW.length + ' set)' : '') :
      it.sets.map(function(s) { return s.rep !== '' ? s.rep + ' rep' : (s.durasi !== '' ? s.durasi + ' dtk' : s.jarak + ' m'); }).join(', ');
    return '• ' + it.gerakan + ': ' + parts;
  }).join('\n');
  const prs = _workoutEvents_(rows).prs.filter(function(p) { return p.tanggal === tanggal; });
  const text = _rmdFill_(_rmdTemplate_('ringkasan-latihan'), {
    nama: String(m.row[1] || '').trim().split(/\s+/)[0],
    tanggal: Utilities.formatDate(new Date(_tzAt_(tanggal, '12:00:00')), _tz_(), 'd MMM'),
    ringkas: ringkas,
    rekor: prs.length ? '\n🏆 Rekor baru: ' + prs.map(function(p) { return p.gerakan + ' (est. 1RM ' + fmt(p.e1rm) + ' kg)'; }).join(', ') : '',
    volume: Math.round(volume).toLocaleString('id-ID')
  });
  return { status: 'success', text: text, waLink: _waLink_(m.row[2], text) };
}

/** Gerakan program yang semua setnya sudah dicatat hari ini ikut tercentang (hanya menambah, tidak pernah menghapus centang). */
function _workoutTickProgram_(memberId, entries) {
  const days = _programDays_(memberId).days;
  const add = {};
  entries.forEach(function(e) {
    if (e.n === '' || !e.hari) return;
    const day = days.find(function(d) { return d.hari === e.hari; });
    const item = day && day.items.find(function(it) { return it.n === e.n; });
    if (item && e.sets.length >= item.set) (add[day.hari] = add[day.hari] || []).push(item.n);
  });
  const hariList = Object.keys(add);
  if (!hariList.length) return;
  _locked_(function() {
    const sheet = _programLogSheet_();
    const today = _todayWib_();
    hariList.forEach(function(hari) {
      const rows = sheet.getDataRange().getValues();
      let found = 0, cur = [];
      for (let i = 1; i < rows.length; i++) if (String(rows[i][1]).trim() === memberId && String(rows[i][2]) === today && String(rows[i][3]) === hari) { found = i + 1; cur = String(rows[i][4] || '').split(',').filter(String).map(Number); break; }
      add[hari].forEach(function(n) { if (cur.indexOf(n) === -1) cur.push(n); });
      cur.sort(function(a, b) { return a - b; });
      if (found) sheet.getRange(found, 5).setValue(cur.join(','));
      else _appendRow_(sheet, ['PLG-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), memberId, today, hari, cur.join(','), new Date().toISOString()]);
    });
  });
}

// ── Penilaian cepat dan evaluasi paket (Fase I3) ─────────────────────────────
// Klien menilai sesi yang baru selesai (1-5 bintang + satu kalimat) dan mengisi evaluasi saat sisa sesi paket 0.
// Komentar hanya terlihat di panel admin; Telegram hanya memuat nama depan dan angka.

const RATING_HEADERS = ["ID", "Schedule ID", "Member ID", "Tanggal", "Bintang", "Komentar", "Izin Testimoni", "Dibuat Pada"];
const EVAL_ASPECTS = [['motivasi', 'Motivasi'], ['keselamatan', 'Keselamatan'], ['kepuasan', 'Kepuasan'], ['komunikasi', 'Komunikasi'], ['profesionalisme', 'Profesionalisme']];
const EVAL_HEADERS = ["ID", "Member ID", "Paket", "Tanggal", "Motivasi", "Keselamatan", "Kepuasan", "Komunikasi", "Profesionalisme", "Komentar", "Izin Testimoni", "Dibuat Pada"];
const RATING_WINDOW_DAYS = 7;       // sesi selesai yang masih ditawari penilaian
const FEEDBACK_THROTTLE_SECONDS = 3;

/** Saklar Pengaturan → Tampilan. Bawaan HIDUP (pengecualian sadar aturan 5, seperti panduan klien). */
function _feedbackEnabled_() {
  return PropertiesService.getScriptProperties().getProperty('FEEDBACK_ENABLED') !== 'false';
}

function _ratingSheet_() { const s = getOrCreateSheet_('SessionRatings', RATING_HEADERS); s.getRange('D:D').setNumberFormat('@'); return s; }
function _evalSheet_() { const s = getOrCreateSheet_('PackageEvaluations', EVAL_HEADERS); s.getRange('D:D').setNumberFormat('@'); return s; }

/** Murni: baris penilaian → objek. */
function _ratingFromRow_(r) {
  return { id: String(r[0]), scheduleId: String(r[1]), memberId: String(r[2]).trim(), tanggal: _isoDateCell_(r[3]), bintang: Number(r[4]) || 0, komentar: String(r[5] || ''), izin: String(r[6] || '') === 'ya', dibuat: String(r[7] || ''), hidden: String(r[8] || '') === 'ya' };
}
function _evalFromRow_(r) {
  const o = { id: String(r[0]), memberId: String(r[1]).trim(), paket: String(r[2] || ''), tanggal: _isoDateCell_(r[3]), komentar: String(r[9] || ''), izin: String(r[10] || '') === 'ya', dibuat: String(r[11] || ''), hidden: String(r[12] || '') === 'ya' };
  EVAL_ASPECTS.forEach(function(a, i) { o[a[0]] = Number(r[4 + i]) || 0; });
  return o;
}

function _readSheetRows_(name, fn, memberId) {
  const out = [];
  const id = memberId == null ? null : String(memberId).trim();
  _sheetRowsMemo_(name).forEach(function(r) { if (r[0] && (id === null || String(r[2 - (name === 'PackageEvaluations' ? 1 : 0)]).trim() === id)) out.push(fn(r)); });
  return out;
}
function _ratingsFor_(memberId) { return _readSheetRows_('SessionRatings', _ratingFromRow_, memberId); }
function _evalsFor_(memberId) { return _readSheetRows_('PackageEvaluations', _evalFromRow_, memberId); }

/** Murni: sesi selesai terbaru (<= 7 hari) yang belum dinilai, atau null. all = isi Schedules. */
function _pendingRatingFrom_(memberId, schedules, rated, nowMs) {
  const id = String(memberId).trim();
  let best = null;
  (schedules || []).forEach(function(s) {
    if (String(s.memberId).trim() !== id || String(s.status || '').toLowerCase() !== 'completed' || rated[String(s.id)]) return;
    const doneAt = new Date(s.completedAt || s.end || s.start).getTime();
    if (isNaN(doneAt) || nowMs - doneAt > RATING_WINDOW_DAYS * 86400000 || doneAt > nowMs + 3600000) return;
    if (!best || doneAt > best.doneAt) best = { scheduleId: String(s.id), start: s.start, end: s.end, doneAt: doneAt };
  });
  return best ? { scheduleId: best.scheduleId, start: best.start, end: best.end } : null;
}
function _pendingRating_(memberId, all) {
  const rated = {};
  _ratingsFor_(memberId).forEach(function(r) { rated[r.scheduleId] = true; });
  return _pendingRatingFrom_(memberId, all || _getSchedulesAll_(), rated, Date.now());
}

/** Klien: nilai satu sesi miliknya yang sudah selesai. Satu penilaian per sesi (yang baru menimpa). */
function rateSession(memberToken, scheduleId, stars, comment, consent) {
  const row = requireMember_(memberToken).row;
  if (!_feedbackEnabled_()) throw new Error('Penilaian sedang dimatikan.');
  const memberId = String(row[0]).trim();
  const n = Number(stars);
  if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 5) throw new Error('Pilih 1 sampai 5 bintang.');
  const text = _careStr_(comment, 300, 'Komentar');
  const sched = _getSchedulesAll_().find(function(x) { return String(x.id) === String(scheduleId == null ? '' : scheduleId); });
  // Jadwal milik klien lain dijawab sama dengan ID yang tidak ada.
  if (!sched || String(sched.memberId).trim() !== memberId) throw new Error('Sesi tidak ditemukan.');
  if (String(sched.status || '').toLowerCase() !== 'completed') throw new Error('Sesi ini belum selesai.');
  if (!_throttle_('rate_' + memberId, FEEDBACK_THROTTLE_SECONDS)) throw new Error('Penilaian baru saja dikirim. Tunggu sebentar.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const sheet = _ratingSheet_();
    const rows = sheet.getDataRange().getValues();
    const now = new Date().toISOString();
    const vals = [n, text, consent ? 'ya' : ''];
    let found = 0;
    for (let i = 1; i < rows.length; i++) if (String(rows[i][1]) === String(sched.id)) { found = i + 1; break; }
    if (found) { sheet.getRange(found, 5, 1, 3).setValues([vals]); sheet.getRange(found, 8).setValue(now); }
    else _appendRow_(sheet, ['RTG-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), String(sched.id), memberId, Utilities.formatDate(new Date(sched.start), _tz_(), 'yyyy-MM-dd'), n, text, consent ? 'ya' : '', now]);
  } finally {
    lock.releaseLock();
  }
  // Hanya nama depan dan bintang; komentar tidak pernah ke Telegram.
  _bustShared_();   // Fase AK: rating coach di profil ikut berubah
  _rvPush_('sesi-' + sched.id, row[1], n);
  if (n <= 3) {
    try { kirimNotifTelegram_('⚠️ <b>PENILAIAN SESI RENDAH</b>\n\n👤 ' + escapeHtmlTelegram(String(row[1] || '').trim().split(/\s+/)[0]) + ' memberi ' + n + ' dari 5 bintang. Lihat di halaman klien.', { type: 'ulasan', memberId: row[0] }); } catch (e) { Logger.log('Notif penilaian gagal: ' + e); }
  }
  return _bumpAfter_(memberId, { status: 'success' });
}

/** Murni: apakah sisa sesi sudah 0 dan evaluasi belum diisi sejak sesi terakhir selesai? */
function _packageEvalEligibleFrom_(memberRow, schedules, evals) {
  const total = parseInt(memberRow[8], 10) || 0, used = parseInt(memberRow[9], 10) || 0;
  if (total <= 0 || used < total) return false;
  const id = String(memberRow[0]).trim();
  let lastDone = 0;
  (schedules || []).forEach(function(s) {
    if (String(s.memberId).trim() !== id || String(s.status || '').toLowerCase() !== 'completed') return;
    const t = new Date(s.completedAt || s.end || s.start).getTime();
    if (!isNaN(t) && t > lastDone) lastDone = t;
  });
  const lastEval = (evals || []).reduce(function(m, e) { const t = new Date(e.dibuat).getTime(); return isNaN(t) ? m : Math.max(m, t); }, 0);
  return !lastEval || lastEval < lastDone;
}
function _packageEvalEligible_(memberRow, all) {
  const total = parseInt(memberRow[8], 10) || 0, used = parseInt(memberRow[9], 10) || 0;
  if (total <= 0 || used < total) return false;   // cukup murah untuk bootstrap: sheet hanya dibaca bila paket habis
  return _packageEvalEligibleFrom_(memberRow, all || _getSchedulesAll_(), _evalsFor_(String(memberRow[0]).trim()));
}

/** Klien: ringkasan evaluasi paket (hanya bila sisa sesi 0 dan belum dievaluasi). */
function getMyPackageEval(memberToken) {
  const row = requireMember_(memberToken).row;
  if (!_feedbackEnabled_() || !_packageEvalEligible_(row)) return { eligible: false };
  const id = String(row[0]).trim();
  const p = _progressPayload_(id), info = _streakInfo_(id);
  const measures = PROGRESS_MEASURES.map(function(m) {
    const s = p.summary[m.key];
    return s && s.count > 1 ? { key: m.key, label: m.short, unit: m.unit, first: s.first.nilai, last: s.last.nilai, change: s.change } : null;
  }).filter(Boolean);
  const tests = _fitnessSummary_(_fitnessByMember_(id)).filter(function(t) { return t.count > 1; }).map(function(t) {
    return { label: t.label, unit: t.unit.split(' ')[0], first: t.first.nilai, latest: t.latest.nilai, change: t.change, improved: t.improved, better: t.better };
  });
  return {
    eligible: true, packageName: String(row[7] || ''), total: parseInt(row[8], 10) || 0,
    sessions: info.completed, streak: info.streak, bestStreak: info.bestStreak, measures: measures, tests: tests,
    aspects: EVAL_ASPECTS.map(function(a) { return { key: a[0], label: a[1] }; })
  };
}

/** Klien: kirim evaluasi paket. data = { motivasi, keselamatan, kepuasan, komunikasi, profesionalisme (1-5), komentar, consent }. */
function submitMyPackageEval(memberToken, data) {
  const row = requireMember_(memberToken).row;
  if (!_feedbackEnabled_()) throw new Error('Evaluasi sedang dimatikan.');
  data = data || {};
  const vals = EVAL_ASPECTS.map(function(a) {
    const n = Number(data[a[0]]);
    if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 5) throw new Error('Beri 1 sampai 5 bintang untuk ' + a[1].toLowerCase() + '.');
    return n;
  });
  const komentar = _careStr_(data.komentar, 500, 'Komentar');
  const memberId = String(row[0]).trim();
  if (!_packageEvalEligible_(row)) throw new Error('Evaluasi paket belum tersedia atau sudah diisi.');   // dicek lagi di dalam lock
  if (!_throttle_('eval_' + memberId, FEEDBACK_THROTTLE_SECONDS)) throw new Error('Evaluasi baru saja dikirim. Tunggu sebentar.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    if (!_packageEvalEligible_(row)) throw new Error('Evaluasi paket belum tersedia atau sudah diisi.');
    const now = new Date().toISOString();
    _appendRow_(_evalSheet_(), ['EVL-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), memberId, String(row[7] || ''), _todayWib_()].concat(vals, [komentar, data.consent ? 'ya' : '', now]));
  } finally {
    lock.releaseLock();
  }
  const avg = Math.round(vals.reduce(function(s, v) { return s + v; }, 0) / vals.length * 10) / 10;
  _bustShared_();   // Fase AK
  _rvPush_('paket-' + memberId + '-' + _todayWib_(), row[1], avg);
  try { kirimNotifTelegram_('⭐ <b>EVALUASI PAKET</b>\n\n👤 ' + escapeHtmlTelegram(String(row[1] || '').trim().split(/\s+/)[0]) + ' · rata-rata ' + String(avg).replace('.', ',') + ' dari 5. Lihat di halaman klien.', { type: 'ulasan', memberId: row[0] }); } catch (e) { Logger.log('Notif evaluasi gagal: ' + e); }
  return _bumpAfter_(memberId, { status: 'success' });
}

/** Admin: penilaian dan evaluasi satu klien (komentar ikut), terbaru dulu. */
function _feedbackFor_(memberId) {
  const rs = _ratingsFor_(memberId).sort(function(a, b) { return a.dibuat < b.dibuat ? 1 : -1; });
  const es = _evalsFor_(memberId).sort(function(a, b) { return a.dibuat < b.dibuat ? 1 : -1; });
  return { ratings: rs.slice(0, 20), evals: es.slice(0, 5) };
}

/** Admin: ringkasan 30 hari untuk Beranda Coach: rata-rata, jumlah, dan 5 terbaru (dengan nama klien). */
/** Coach hub: latihan yang diselesaikan 7 hari terakhir (nama, hari program, rasa, durasi). Hanya panel admin. */
function _workoutHubList_() {
  const since = _addDaysIso_(_todayWib_(), -7);
  const list = _workoutSessionsOf_(null).filter(function(x) { return x.tanggal >= since; });
  if (!list.length) return [];
  const names = {};
  _getMembersAll_().forEach(function(m) { names[String(m.id).trim()] = m.name; });
  return list.slice(0, 10).map(function(x) { return { memberId: x.memberId, name: names[x.memberId] || x.memberId, tanggal: x.tanggal, hari: x.hari, rasa: x.rasa, durasi: x.durasi, oleh: x.oleh }; });
}

function _feedbackSummary_(nowMs) {
  const names = {}, scoped = !!_scopeCoach_();
  _scopeMembers_(_getMembersAll_()).forEach(function(m) { names[String(m.id).trim()] = m.name; });   // lingkup coach
  const all = _readSheetRows_('SessionRatings', _ratingFromRow_, null).filter(function(r) { const t = new Date(r.dibuat).getTime(); return (!scoped || names[r.memberId] != null) && !isNaN(t) && nowMs - t <= 30 * 86400000; })
    .sort(function(a, b) { return a.dibuat < b.dibuat ? 1 : -1; });
  const avg = all.length ? Math.round(all.reduce(function(s, r) { return s + r.bintang; }, 0) / all.length * 10) / 10 : null;
  return { count: all.length, avg: avg, recent: all.slice(0, 5).map(function(r) { return { name: names[r.memberId] || r.memberId, tanggal: r.tanggal, bintang: r.bintang, komentar: r.komentar }; }) };
}

// ── Catatan sesi (Fase I2) ───────────────────────────────────────────────────
// Satu baris per sesi. "Dilatih" dan "Fokus berikutnya" boleh dilihat klien sendiri; RPE dan catatan pribadi hanya admin
// dan tidak pernah masuk Telegram, portal, atau cache panel.

const SESSION_NOTE_HEADERS = ["ID", "Schedule ID", "Member ID", "Tanggal", "Dilatih", "Fokus Berikutnya", "RPE", "Catatan Pribadi", "Diubah Pada"];

function _sessionNotesSheet_() {
  const sheet = getOrCreateSheet_('SessionNotes', SESSION_NOTE_HEADERS);
  sheet.getRange('D:D').setNumberFormat('@');
  return sheet;
}

/** Murni: baris sheet → objek catatan. */
function _noteFromRow_(r) {
  return { id: String(r[0]), scheduleId: String(r[1]), memberId: String(r[2]).trim(), tanggal: _isoDateCell_(r[3]), dilatih: String(r[4] || ''), fokus: String(r[5] || ''),
    rpe: r[6] === '' || r[6] == null ? '' : Number(r[6]), pribadi: String(r[7] || '') };
}

/** Semua catatan satu klien, terbaru dulu. Sheet belum ada = []. */
function _notesForMember_(memberId) {
  const id = String(memberId).trim();
  const out = [];
  _sheetRowsMemo_('SessionNotes').forEach(function(r) { if (r[0] && String(r[2]).trim() === id) out.push(_noteFromRow_(r)); });
  out.sort(function(a, b) { return a.tanggal < b.tanggal ? 1 : (a.tanggal > b.tanggal ? -1 : 0); });
  return out;
}

/** Klien: hanya "dilatih" dan "fokus berikutnya" per sesi miliknya, { scheduleId: {dilatih, fokus} }. Tanpa RPE dan catatan pribadi. */
function _sharedNotesFor_(memberId) {
  const out = {};
  _notesForMember_(memberId).forEach(function(n) { if (n.dilatih || n.fokus) out[n.scheduleId] = { dilatih: n.dilatih, fokus: n.fokus }; });
  return out;
}

/** Murni: kalimat "sisa sesi" untuk pesan klien. */
function _sisaText_(memberRow) {
  const total = parseInt(memberRow[8], 10) || 0, used = parseInt(memberRow[9], 10) || 0;
  return total > 0 ? Math.max(0, total - used) + ' dari ' + total : 'tidak dibatasi';
}

/** Admin: catatan satu sesi (kosong bila belum ada). */
function getSessionNote(token, scheduleId) {
  requireAdmin_(token);
  const s = _getSchedulesAll_().find(function(x) { return String(x.id) === String(scheduleId); });
  if (!s) throw new Error('Jadwal tidak ditemukan.');
  const n = _notesForMember_(s.memberId).find(function(x) { return x.scheduleId === String(s.id); });
  return { scheduleId: String(s.id), dilatih: n ? n.dilatih : '', fokus: n ? n.fokus : '', rpe: n ? n.rpe : '', pribadi: n ? n.pribadi : '' };
}

/**
 * Admin: simpan (upsert) catatan satu sesi. Klien diambil dari baris jadwal, bukan dari argumen.
 * Mengembalikan juga pesan pasca-sesi siap kirim (template "pasca-sesi"); tidak ada yang dikirim otomatis.
 */
function saveSessionNote(token, scheduleId, data) {
  requireAdmin_(token);
  data = data || {};
  const sched = _getSchedulesAll_().find(function(x) { return String(x.id) === String(scheduleId); });
  if (!sched || !sched.memberId) throw new Error('Jadwal tidak ditemukan.');
  const pesan = _kabarLine_(data.pesan);   // Fase AS: ikut di struk latihan
  const dilatih = _careStr_(data.dilatih, 500, 'Yang dilatih'), fokus = _careStr_(data.fokus, 300, 'Fokus berikutnya'), pribadi = _careStr_(data.pribadi, 1000, 'Catatan pribadi');
  let rpe = '';
  if (data.rpe !== '' && data.rpe != null) {
    rpe = Number(data.rpe);
    if (!isFinite(rpe) || rpe < 1 || rpe > 10 || Math.floor(rpe) !== rpe) throw new Error('RPE harus bilangan bulat 1 sampai 10.');
  }
  const m = _findMemberRow_(function(row) { return String(row[0]).trim() === String(sched.memberId).trim(); });
  if (!m) throw new Error('Klien tidak ditemukan.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const sheet = _sessionNotesSheet_();
    const rows = sheet.getDataRange().getValues();
    const now = new Date().toISOString();
    const tanggal = Utilities.formatDate(new Date(sched.start), _tz_(), 'yyyy-MM-dd');
    let found = 0;
    for (let i = 1; i < rows.length; i++) if (String(rows[i][1]) === String(sched.id)) { found = i + 1; break; }
    if (!dilatih && !fokus && rpe === '' && !pribadi) {
      if (found) sheet.deleteRow(found);   // semua kosong = hapus catatan
    } else if (found) {
      sheet.getRange(found, 5, 1, 5).setValues([[dilatih, fokus, rpe, pribadi, now]]);
    } else {
      _appendRow_(sheet, ['SNT-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), String(sched.id), String(sched.memberId).trim(), tanggal, dilatih, fokus, rpe, pribadi, now]);
    }
  } finally {
    lock.releaseLock();
  }
  const text = _rmdFill_(_rmdTemplate_('pasca-sesi'), {
    nama: String(m.row[1] || '').trim().split(/\s+/)[0],
    dilatih: dilatih ? '\n🏋️ Hari ini: ' + dilatih.split('\n')[0] : '', fokus: fokus ? '\n🎯 Berikutnya: ' + fokus.split('\n')[0] : '', sisa: _sisaText_(m.row)
  });
  _bumpMember_(sched.memberId);
  if (pesan && String(sched.status).toLowerCase() === 'completed') _kabarNote_([{ memberId: sched.memberId, jenis: 'selesai', ref: sched.id, pesan: pesan }]);
  return { status: 'success', text: text, waLink: _waLink_(m.row[2], text) };
}

/** Admin: ringkasan untuk kartu "Briefing" di atas detail sesi. Tidak pernah di-cache di browser. */
function getSessionBriefing(token, scheduleId) {
  requireAdmin_(token);
  const s = _getSchedulesAll_().find(function(x) { return String(x.id) === String(scheduleId); });
  if (!s || !s.memberId) return { flag: '', notes: '', goal: '', lastTest: null, healthPending: false, lastNote: null };
  const m = _findMemberRow_(function(row) { return String(row[0]).trim() === String(s.memberId).trim(); });
  if (!m) return { flag: '', notes: '', goal: '', lastTest: null, healthPending: false, lastNote: null };
  const id = String(m.row[0]).trim();
  const asm = _latestRowFor_('Assessments', id), hs = _latestRowFor_('HealthScreening', id);
  const tests = _fitnessSummary_(_fitnessByMember_(id));
  let last = null;
  tests.forEach(function(t) { if (!last || t.latest.tanggal > last.tanggal) last = { label: t.label, unit: t.unit, nilai: t.latest.nilai, tanggal: t.latest.tanggal }; });
  // Fokus berikutnya dari sesi sebelum ini (catatan terbaru yang bukan sesi ini).
  const prev = _notesForMember_(id).filter(function(n) { return n.scheduleId !== String(s.id) && (n.dilatih || n.fokus); })[0];
  const own = _notesForMember_(id).filter(function(n) { return n.scheduleId === String(s.id); })[0];
  return {
    flag: String(m.row[MEMBER_FLAG_COL - 1] || ''), notes: String(m.row[MEMBER_NOTES_COL - 1] || ''),
    goal: asm ? String(asm.row[3] || '') : '', lastTest: last, healthPending: !!hs && !hs.row[14],
    lastNote: prev ? { tanggal: prev.tanggal, dilatih: prev.dilatih, fokus: prev.fokus, rpe: prev.rpe } : null,
    // Sinkron (T-3001): latihan hari sesi ini (klien + tanggal WIB; catatan klien sendiri tidak membawa Schedule ID) dan catatan sesi ini.
    note: own ? { dilatih: own.dilatih, fokus: own.fokus, rpe: own.rpe } : null,
    workout: _sessionWorkout_(id, Utilities.formatDate(new Date(s.start), _tz_(), 'yyyy-MM-dd'))
  };
}

// ── Klien (portal) ──────────────────────────────────────────────────────────

/** Klien: pertanyaan form kesehatan dan apakah sudah diisi. TIDAK mengembalikan jawaban. */
function _healthFormFor_(row) {
  const id = String(row[0]).trim();
  const hs = _latestRowFor_('HealthScreening', id);
  return { questions: HEALTH_QUESTIONS, done: !!hs, date: hs ? String(hs.row[2]) : '' };
}
function getMyHealthForm(memberToken) { return _healthFormFor_(requireMember_(memberToken).row); }

/** Klien: kirim form kesehatan. answers = { q: ['ya'|'tidak' x7], injuries, medication, other, consent }. */
function submitMyHealthForm(memberToken, answers) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim();
  answers = answers || {};
  const q = Array.isArray(answers.q) ? answers.q.map(function(v) { return String(v).toLowerCase(); }) : [];
  if (q.length !== HEALTH_QUESTIONS.length || q.some(function(v) { return v !== 'ya' && v !== 'tidak'; })) throw new Error('Jawab semua pertanyaan dengan Ya atau Tidak.');
  if (String(answers.consent) !== 'ya') throw new Error('Centang persetujuan sebelum mengirim.');
  const inj = _careStr_(answers.injuries, 300, 'Cedera/operasi'), med = _careStr_(answers.medication, 300, 'Obat rutin'), oth = _careStr_(answers.other, 300, 'Kondisi lain');
  if (!_throttle_('health_' + id, 60)) throw new Error('Form baru saja dikirim. Tunggu sebentar.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    const sheet = _careSheet_('HealthScreening', HEALTH_HEADERS);
    sheet.getRange('C:C').setNumberFormat('@');
    const now = new Date().toISOString();
    _appendRow_(sheet, ['KES-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), id, _todayWib_()].concat(q, [inj, med, oth, 'ya', '', '', now]));
  } finally {
    lock.releaseLock();
  }
  // Hanya nama klien; jawaban tidak pernah dikirim ke Telegram.
  try { kirimNotifTelegram_('🩺 <b>' + _escHtml_(String(row[1] || '').trim()) + '</b> mengisi form kesehatan. Perlu ditinjau di panel.', { memberId: row[0], type: 'kesehatan',
    url: _notifUrl_('klien', row[0]), push: { title: _notifFirst_(row[1]) + ' mengisi form kesehatan', body: 'Perlu ditinjau.' } }); } catch (e) { Logger.log('Notif Telegram gagal: ' + e); }
  return _bumpAfter_(id, { status: 'success' });
}

/** Klien: tujuan & preferensi dari assessment, dan hasil tes (pertama → terbaru). Tanpa catatan coach. */
function _assessmentFor_(row, spy) {
  const id = String(row[0]).trim();
  const asm = _latestRowFor_('Assessments', id);
  if (spy) spy.bodyFat = asm && asm.row[9] !== '' && asm.row[9] != null ? Number(asm.row[9]) : null;
  const byTest = _fitnessByMember_(id);
  return {
    goal: asm ? String(asm.row[3] || '') : '', schedulePref: asm ? String(asm.row[5] || '') : '',
    tests: _fitnessSummary_(byTest).map(function(t) {
      // history = tanggal + nilai saja (untuk grafik tren); tanpa ID baris.
      return { id: t.id, label: t.label, unit: t.unit, better: t.better, first: t.first, latest: t.latest, change: t.change, improved: t.improved,
        history: (byTest[t.id] || []).map(function(x) { return { tanggal: x.tanggal, nilai: x.nilai }; }) };
    })
  };
}
function getMyAssessment(memberToken) { return _assessmentFor_(requireMember_(memberToken).row); }

// ── Daftar "Perlu perhatian" (dipakai Beranda Coach) ─────────────────────────

/** Murni-ish: alasan yang perlu diperhatikan per klien aktif. */
function _careList_(now) {
  const today = _wibParts_(now).date;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const md = ss.getSheetByName('MemberData');
  if (!md) return [];
  const asmIds = {}, healthRows = {}, lastTest = {};
  _sheetRowsMemo_('Assessments').forEach(function(r) { asmIds[String(r[1]).trim()] = true; });
  _sheetRowsMemo_('HealthScreening').forEach(function(r) { healthRows[String(r[1]).trim()] = r; });
  _sheetRowsMemo_('FitnessTests').forEach(function(r) { const k = String(r[1]).trim(); const d = _isoDateCell_(r[2]); if (!lastTest[k] || d > lastTest[k]) lastTest[k] = d; });
  const lastSession = {}, todaySession = {};
  _getSchedulesAll_().forEach(function(s) {
    const st = String(s.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'available') return;
    const d = new Date(s.start);
    if (isNaN(d.getTime())) return;
    const day = _wibDate_(d), k = String(s.memberId).trim();
    if (day === today) todaySession[k] = true;
    if (st === 'completed' && (!lastSession[k] || day > lastSession[k])) lastSession[k] = day;
  });
  const out = [];
  _memberValues_().data.slice(1).forEach(function(r) {
    const id = String(r[0] || '').trim();
    if (!id) return;
    const rem = (parseInt(r[8], 10) || 0) - (parseInt(r[9], 10) || 0);
    if (rem <= 0) return;   // hanya klien yang masih punya sisa sesi
    if (String(r[MEMBER_SNOOZE_COL - 1] || '') >= today) return;
    const reasons = [];
    const joined = _parseTanggalDMY_(r[4]);
    const joinedDays = joined ? Math.floor((now.getTime() - joined.getTime()) / 86400000) : 999;
    if (r[MEMBER_FLAG_COL - 1] && todaySession[id]) reasons.push('flag-today');
    if (healthRows[id] && !healthRows[id][14]) reasons.push('health-review');
    if (lastTest[id] && _daysBetween_(lastTest[id], today) >= 28) reasons.push('retest');
    if (!asmIds[id] && joinedDays >= 3) reasons.push('no-assessment');
    if (!healthRows[id] && joinedDays >= 3) reasons.push('no-health');
    if (lastSession[id] ? _daysBetween_(lastSession[id], today) >= 14 : joinedDays >= 14) reasons.push('gap');
    if (reasons.length) out.push({ memberId: id, name: String(r[1] || '').trim(), reasons: reasons, flag: String(r[MEMBER_FLAG_COL - 1] || '') });
  });
  const order = ['flag-today', 'health-review', 'retest', 'no-assessment', 'no-health', 'gap'];
  out.sort(function(a, b) { return order.indexOf(a.reasons[0]) - order.indexOf(b.reasons[0]); });
  return out;
}


// #############################################################################
// 📁 13_COACH_PROFILE_PAGE — Halaman profil coach untuk portal & pratinjau panel (Phase E5)
// #############################################################################

/** Murni-ish: isi halaman profil coach "Ini saya" (hanya field publik + status + 3 testimoni + batas reschedule). */
function _coachProfilePage_(coachId) {
  const picked = coachId ? _activeCoaches_().find(function(c) { return c.id === String(coachId); }) : null;
  const self = picked || _selfCoach_();
  // Fase AK: rating dan "Kata klien" milik coach ini sendiri (aplikasi; profil pemilik juga form lama). Saklar mati = seperti dulu.
  const rt = _coachRatingOn_() && self ? _coachRatingOf_(self.id) : null;
  const out = {
    coach: self ? _publicCoach_(self) : null,
    solo: _activeCoaches_().length === 1,
    status: getCoachStatus(self ? self.id : ''),
    testimonials: rt ? rt.recent.slice(0, 3).map(function(t) { return { name: t.name, rating: t.stars, text: t.text, sessionsCompleted: '' }; }) : getPublicTestimonials().slice(0, 3),
    // Angka total (bukan data klien) dari cache bersama: getLandingStats membaca seluruh sheet Schedules tiap kali.
    stats: (function() { const st = _sharedCached_('landingStats', getLandingStats) || {}; return { clients: st.totalClients || 0, sessions: st.completedSessions || 0, rating: rt ? rt.avg : st.avgRating }; })(),
    rescheduleCutoffHours: _rescheduleCutoff_()
  };
  if (rt) out.rating = rt;
  return out;
}

/** Klien: halaman profil coach. */
function getMyCoach(memberToken, coachId) {
  requireMember_(memberToken);
  return _coachProfilePage_(coachId);
}

/** Admin: persis isi yang dilihat klien ("Lihat seperti klien"). */
function previewCoachProfile(token) {
  requireAdmin_(token);
  const p = _coachProfilePage_();
  // Fase AK: hanya pratinjau pemilik membawa komentar yang disembunyikan (untuk "Tampilkan lagi").
  if (p.rating && p.coach) p.rating = Object.assign({}, p.rating, { hidden: _rvHiddenFor_(p.coach.id) });
  return p;
}


// #############################################################################
// 📁 13_CLASSES — Kelas (paket bertipe "kelas") dan grup privat
// #############################################################################
//
// Kelas = baris PriceList dengan Tipe "kelas" (Kapasitas, Jadwal Kelas, Kelas Privat). Klien ikut kelas lewat alur paket biasa.
// Grup privat: klien membuat grup dari paket kelas "privat", membagikan kode, teman yang sudah memegang paket yang sama bergabung.
// Sesi satu kelas/grup pada jam yang sama berbagi satu kursi coach (Schedules kolom M "Kelas ID").

const CLASS_GROUP_HEADERS = ["ID", "Kode", "Paket ID", "Pembuat Member ID", "Status", "Dibuat Pada", "Anggota"];
const CLASS_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function _classGroupSheet_() { return getOrCreateSheet_('ClassGroups', CLASS_GROUP_HEADERS); }

function _classGroupFromRow_(r) {
  return {
    id: String(r[0]), code: String(r[1]), packageId: String(r[2]), creatorId: String(r[3]).trim(), status: String(r[4]),
    createdAt: String(r[5]), members: String(r[6] || '').split(',').map(function(x) { return x.trim(); }).filter(String)
  };
}

function _newClassCode_(taken) {
  for (let n = 0; n < 50; n++) {
    let c = '';
    for (let i = 0; i < 6; i++) c += CLASS_CODE_CHARS.charAt(Math.floor(Math.random() * CLASS_CODE_CHARS.length));
    if (!taken[c]) return c;
  }
  throw new Error('Gagal membuat kode grup. Coba lagi.');
}

/** Paket kelas (aktif) dari PriceList menurut ID; null kalau bukan kelas. */
function _classPackage_(packageId) {
  const pid = String(packageId == null ? '' : packageId).trim();
  const pkg = getPriceList().find(function(p) { return String(p.id) === pid; });
  return pkg && pkg.tipe === 'kelas' ? pkg : null;
}

/** Grup terbuka milik / berisi klien ini ({sheetRow, ...group}) atau null. */
function _openGroupOf_(memberId) {
  const data = _classGroupSheet_().getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    const g = _classGroupFromRow_(data[i]);
    if (g.status === 'buka' && g.members.indexOf(String(memberId).trim()) !== -1) { g._row = i + 1; return g; }
  }
  return null;
}

/**
 * Konteks kelas klien: null kalau paketnya bukan kelas. Kalau klien ada di grup privat untuk paket yang sama,
 * Kelas ID = ID grup (sesinya tidak bercampur dengan kelas umum); selain itu Kelas ID = ID paket.
 */
function _memberClassContext_(row) {
  const pkg = _classPackage_(row[6]);
  if (!pkg) return null;
  const g = _openGroupOf_(row[0]);
  const group = g && g.packageId === pkg.id ? g : null;
  return { classId: group ? group.id : pkg.id, kapasitas: pkg.kapasitas || 1, package: pkg, group: group };
}

function _publicGroup_(g, memberId) {
  const names = {};
  _memberValues_().data.slice(1).forEach(function(r) { names[String(r[0]).trim()] = String(r[1] || '').trim().split(/\s+/)[0]; });
  const pkg = _classPackage_(g.packageId);
  return {
    id: g.id, code: g.code, packageId: g.packageId, packageName: pkg ? pkg.namaPaket : '', capacity: pkg ? pkg.kapasitas : '',
    isOwner: g.creatorId === String(memberId).trim(),
    members: g.members.map(function(m) { return names[m] || 'Anggota'; })   // nama depan saja, tanpa nomor WA
  };
}

/** Klien: buat grup privat dari paket kelas yang sedang dipegang. Mengembalikan kode untuk dibagikan. */
function createClassGroup(memberToken) {
  const row = requireMember_(memberToken).row;
  const memberId = String(row[0]).trim();
  const pkg = _classPackage_(row[6]);
  if (!pkg) throw new Error('Pilih paket kelas dulu sebelum membuat grup.');
  if (!pkg.privat) throw new Error('Kelas ini tidak menyediakan grup privat.');
  if ((parseInt(row[9], 10) || 0) >= (parseInt(row[8], 10) || 0)) throw new Error('Sesi kelasmu sudah habis. Perpanjang dulu.');
  if (!_throttle_('classgroup_' + memberId, 10)) throw new Error('Permintaan baru saja dikirim. Tunggu sebentar.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  let g;
  try {
    if (_openGroupOf_(memberId)) throw new Error('Kamu sudah punya grup. Keluar dari grup itu dulu.');
    const sheet = _classGroupSheet_();
    const data = sheet.getDataRange().getValues();
    const taken = {};
    data.slice(1).forEach(function(r) { taken[String(r[1])] = true; });
    g = { id: 'GRP-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000), code: _newClassCode_(taken), packageId: pkg.id, creatorId: memberId, status: 'buka', createdAt: new Date().toISOString(), members: [memberId] };
    _appendRow_(sheet, [g.id, g.code, g.packageId, g.creatorId, g.status, g.createdAt, g.members.join(',')]);
  } finally {
    lock.releaseLock();
  }
  return _bumpAfter_(memberId, _publicGroup_(g, memberId));
}

/** Klien: gabung grup pakai kode. Wajib sudah memegang paket kelas yang sama (sisa sesi) dan grup belum penuh. */
function joinClassGroup(memberToken, code) {
  const row = requireMember_(memberToken).row;
  const memberId = String(row[0]).trim();
  const kode = String(code == null ? '' : code).trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(kode)) throw new Error('Kode grup tidak valid.');
  if (!_throttle_('classjoin_' + memberId, 3)) throw new Error('Terlalu cepat. Tunggu sebentar.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  let g;
  try {
    const sheet = _classGroupSheet_();
    const data = sheet.getDataRange().getValues();
    let rowNum = -1;
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][1]) === kode && String(data[i][4]) === 'buka') { g = _classGroupFromRow_(data[i]); rowNum = i + 1; break; }
    }
    if (!g) throw new Error('Kode grup tidak ditemukan.');
    if (g.members.indexOf(memberId) !== -1) return _publicGroup_(g, memberId);
    if (_openGroupOf_(memberId)) throw new Error('Kamu sudah ada di grup lain. Keluar dulu.');
    const pkg = _classPackage_(g.packageId);
    if (!pkg || !pkg.privat) throw new Error('Grup ini sudah tidak tersedia.');
    if (String(row[6]).trim() !== pkg.id || (parseInt(row[9], 10) || 0) >= (parseInt(row[8], 10) || 0)) {
      throw new Error('Ambil paket "' + pkg.namaPaket + '" dulu (Beli / Perpanjang), lalu masukkan kode lagi.');
    }
    if (g.members.length >= (pkg.kapasitas || 1)) throw new Error('Grup sudah penuh.');
    g.members.push(memberId);
    sheet.getRange(rowNum, 7).setValue(g.members.join(','));
  } finally {
    lock.releaseLock();
  }
  return _bumpAfter_(g.members, _publicGroup_(g, memberId));
}

/** Klien: keluar dari grup. Pembuat yang keluar menutup grup; sesi yang sudah dibooking tetap berlaku. */
function leaveClassGroup(memberToken) {
  const memberId = String(requireMember_(memberToken).row[0]).trim();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  let touched = [memberId];
  try {
    const g = _openGroupOf_(memberId);
    if (!g) return { status: 'success' };
    touched = g.members.concat([memberId]);
    const sheet = _classGroupSheet_();
    if (g.creatorId === memberId) {
      sheet.getRange(g._row, 5).setValue('tutup');
    } else {
      sheet.getRange(g._row, 7).setValue(g.members.filter(function(m) { return m !== memberId; }).join(','));
    }
  } finally {
    lock.releaseLock();
  }
  return _bumpAfter_(touched, { status: 'success' });
}

/** Klien: grup saya (atau null). Hanya nama depan anggota. */
function _classGroupFor_(row) {
  const memberId = String(row[0]).trim();
  const g = _openGroupOf_(memberId);
  return g ? _publicGroup_(g, memberId) : null;
}
function getMyClassGroup(memberToken) { return _classGroupFor_(requireMember_(memberToken).row); }

/** Admin: semua grup privat terbuka beserta anggotanya. */
function getClassGroups(token) {
  requireAdmin_(token);
  const names = {};
  _memberValues_().data.slice(1).forEach(function(r) { names[String(r[0]).trim()] = String(r[1] || '').trim(); });
  return _classGroupSheet_().getDataRange().getValues().slice(1).filter(function(r) { return r[0] && String(r[4]) === 'buka'; }).map(function(r) {
    const g = _classGroupFromRow_(r);
    const pkg = _classPackage_(g.packageId);
    return { id: g.id, code: g.code, packageId: g.packageId, packageName: pkg ? pkg.namaPaket : '', capacity: pkg ? pkg.kapasitas : '', createdAt: g.createdAt, members: g.members.map(function(m) { return { id: m, name: names[m] || '' }; }) };
  });
}

// ── Cache bersama (Fase K3) ──────────────────────────────────────────────────
// Data yang sama untuk semua klien (testimoni, paket publik, coach publik, konten tayang) disimpan sebentar di
// CacheService. Penulisnya memanggil _bustShared_() SESUDAH menulis (lewat pembungkus di bawah); salah-basi paling lama TTL.
function _sharedVersion_() {
  try { return (CacheService.getScriptCache().get('shared:ver') || '0') + _xlVer_(); } catch (e) { return '0' + _xlVer_(); }   // T-3554: + versi lapisan Content Manager
}
function _bustShared_() {
  try { SpreadsheetApp.flush(); } catch (e) {}
  try { CacheService.getScriptCache().put('shared:ver', String(Date.now()) + '.' + Math.floor(Math.random() * 1000000), 21600); } catch (e) {}
  _bumpAdmin_();
}
function _sharedCached_(name, fn) {
  const ttl = Math.max(30, Math.min(600, Math.floor(_numProp_('SHARED_CACHE_SECONDS', 180))));
  const ver = _sharedVersion_();   // dibaca SEBELUM sheet
  const key = 'shared:' + name + ':' + ver;
  try {
    const hit = CacheService.getScriptCache().get(key);
    if (hit) return JSON.parse(hit);
  } catch (e) {}
  const val = fn();
  try {
    const s = JSON.stringify(val);
    if (s && s.length < 90000) CacheService.getScriptCache().put(key, s, ttl);
  } catch (e) {}
  return val;
}

function saveCoach(token, data) {
  requireAdmin_(token);
  try { return saveCoachImpl_(token, data); } finally { _bustShared_(); }
}

function setCoachActive(token, id, aktif) {
  requireAdmin_(token);
  try { return setCoachActiveImpl_(token, id, aktif); } finally { _bustShared_(); }
}

function setCoachOrder(token, ids) {
  requireAdmin_(token);
  try { return setCoachOrderImpl_(token, ids); } finally { _bustShared_(); }
}

function saveCoachAvailability(token, coachId, week, sesi) {
  requireAdmin_(token);
  try { return saveCoachAvailabilityImpl_(token, coachId, week, sesi); } finally { _bustShared_(); }
}

function savePackage(token, data) {
  requireAdmin_(token);
  try { return savePackageImpl_(token, data); } finally { _bustShared_(); }
}

function setPackageActive(token, id, aktif) {
  requireAdmin_(token);
  try { return setPackageActiveImpl_(token, id, aktif); } finally { _bustShared_(); }
}

function reorderPackages(token, category, ids) {
  requireAdmin_(token);
  try { return reorderPackagesImpl_(token, category, ids); } finally { _bustShared_(); }
}

function saveContent(token, data) {
  requireAdmin_(token);
  try { return saveContentImpl_(token, data); } finally { _bustShared_(); }
}

function deleteContent(token, id) {
  requireAdmin_(token);
  try { return deleteContentImpl_(token, id); } finally { _bustShared_(); }
}

function updateAppSettings(token, payload) {
  requireAdmin_(token);
  const lockBefore = _lockEnabled_();   // Fase AH (T-2808)
  try { return updateAppSettingsImpl_(token, payload); } finally {
    _bustShared_();
    // Saklar "Kunci fitur klien" berganti: bagian getPortalMore yang di-cache (dikosongkan atau terisi) harus dihitung ulang
    // untuk semua klien. Sesudah penulisan (flush lalu naik versi), seperti hubPlan. Tidak berubah = tidak ada kenaikan.
    if (_lockEnabled_() !== lockBefore) { try { _bumpMember_('*'); } catch (e) { /* cache mati: jawaban lama habis sendiri */ } }
  }
}

function getPriceListPublic() {
  return _sharedCached_('prices', getPriceListPublicImpl_);
}

function getPublicTestimonials() {
  return _sharedCached_('testimonials', getPublicTestimonialsImpl_);
}


// ── Versi data per klien (cache & offline, 2026-10) ──────────────────────────
// Portal dan panel menyimpan salinan data klien di perangkat. Setiap penulis data yang ikut getPortalMore /
// getClientBundle menaikkan versi klien itu SESUDAH menulis (_bumpMember_ / _bumpAfter_); pembaca membaca versi
// SEBELUM sheet. Versi sama = salinan di perangkat masih benar, tidak perlu memanggil data berat lagi.
// 'mv:*' = versi untuk semua klien (penulis yang menyentuh banyak klien sekaligus: grup kelas, keuangan, template).
const MEMBER_VER_TTL = 21600;
function _newVer_() { return String(Date.now()) + '.' + Math.floor(Math.random() * 1000000); }
function _memberVers_(ids) {
  const out = {};
  const keys = ids.map(function(id) { return 'mv:' + String(id).trim(); });
  try {
    const c = CacheService.getScriptCache();
    const got = c.getAll ? c.getAll(keys) : {};
    const missing = {};
    keys.forEach(function(k) {
      let v = got[k] || (c.getAll ? null : c.get(k));
      if (!v) { v = _newVer_(); missing[k] = v; }
      out[k.slice(3)] = v;
    });
    if (Object.keys(missing).length) {
      if (c.putAll) c.putAll(missing, MEMBER_VER_TTL);
      else Object.keys(missing).forEach(function(k) { c.put(k, missing[k], MEMBER_VER_TTL); });
    }
  } catch (e) { return {}; }
  return out;
}
/** Versi lengkap data satu klien: miliknya + semua klien + data bersama. '' = tidak diketahui (selalu ambil). */
function _memberVer_(memberId) {
  const id = String(memberId == null ? '' : memberId).trim();
  if (!id) return '';
  const v = _memberVers_([id, '*']);
  if (!v[id] || !v['*']) return '';
  return v[id] + '|' + v['*'] + '|' + _sharedVersion_();
}
/** Naikkan versi klien (id, daftar id, atau '*' = semua). Panggil SESUDAH menulis: flush dulu, baru versi naik (flushed = sudah di-flush). */
function _bumpMember_(ids, flushed) {
  const list = (Array.isArray(ids) ? ids : [ids]).map(function(x) { return String(x == null ? '' : x).trim(); }).filter(Boolean);
  if (!list.length) return;
  if (!flushed) try { SpreadsheetApp.flush(); } catch (e) {}
  try {
    const c = CacheService.getScriptCache();
    list.forEach(function(id) { c.put('mv:' + id, _newVer_(), MEMBER_VER_TTL); });
  } catch (e) {}
  _bumpAdmin_();
}
/** Naikkan versi lalu kembalikan hasil penulisan (bentuk jawaban tidak berubah). */
function _bumpAfter_(ids, result) { _bumpMember_(ids); return result; }

// Versi data panel (Fase W): naik di setiap penulisan data klien, jadwal atau data bersama; dipakai kunci cache getAdminMore.
function _admVer_() {
  try { return CacheService.getScriptCache().get('adm:ver') || '0'; } catch (e) { return '0'; }
}
function _bumpAdmin_() {
  try { CacheService.getScriptCache().put('adm:ver', _newVer_(), MEMBER_VER_TTL); } catch (e) {}
}

// ── Cache hasil jadi (Fase W1) ───────────────────────────────────────────────
// Hasil akhir getPortalMore / getClientBundle disimpan di CacheService dengan kunci = klien + hari WIB + versi data klien.
// Setiap penulis data klien menaikkan versi (lihat atas), jadi tulisan baru otomatis memakai kunci baru. Besar jawaban
// dipecah per 30.000 karakter (batas 100 KB per nilai). PAYLOAD_CACHE=false mematikan; TTL dari Script Property.
const PAYLOAD_CHUNK_ = 30000, PAYLOAD_MAX_CHUNKS_ = 12;
function _payloadCacheOn_() {
  return String(PropertiesService.getScriptProperties().getProperty('PAYLOAD_CACHE') || '').trim().toLowerCase() !== 'false';
}
function _payloadGet_(key) {
  try {
    const c = CacheService.getScriptCache();
    const n = Number(c.get(key));
    if (!(n >= 1 && n <= PAYLOAD_MAX_CHUNKS_)) return null;
    const keys = [];
    for (let i = 0; i < n; i++) keys.push(key + ':' + i);
    const got = c.getAll ? c.getAll(keys) : {};
    let str = '';
    for (let i = 0; i < n; i++) {
      const part = c.getAll ? got[keys[i]] : c.get(keys[i]);
      if (typeof part !== 'string') return null;
      str += part;
    }
    return JSON.parse(str);
  } catch (e) { return null; }
}
function _payloadPut_(key, obj, ttl) {
  try {
    const str = JSON.stringify(obj);
    const n = Math.ceil((str ? str.length : 0) / PAYLOAD_CHUNK_);
    if (n < 1 || n > PAYLOAD_MAX_CHUNKS_) return;
    const c = CacheService.getScriptCache();
    const all = {};
    for (let i = 0; i < n; i++) all[key + ':' + i] = str.slice(i * PAYLOAD_CHUNK_, (i + 1) * PAYLOAD_CHUNK_);
    if (c.putAll) { all[key] = String(n); c.putAll(all, ttl); return; }
    Object.keys(all).forEach(function(k) { c.put(k, all[k], ttl); });
    c.put(key, String(n), ttl);
  } catch (e) {}
}

/** Pemilik (Member ID) satu jadwal, '' kalau tidak ada. Untuk _bumpMember_ di penulis yang hanya tahu ID jadwal. */
function _scheduleMemberId_(scheduleId) {
  const sid = String(scheduleId == null ? '' : scheduleId);
  const s = _getSchedulesAll_().find(function(x) { return String(x.id) === sid; });
  return s ? String(s.memberId).trim() : '';
}

/** Panel: versi data semua klien (untuk salinan halaman klien di perangkat coach). Nilai = sama dengan _memberVer_. */
function _memberVersAll_() {
  const ids = _memberValues_().data.slice(1).map(function(r) { return String(r[0]).trim(); }).filter(Boolean);
  const v = _memberVers_(ids.concat(['*']));
  const shared = _sharedVersion_(), all = v['*'], out = {};
  if (!all) return out;
  ids.forEach(function(id) { if (v[id]) out[id] = v[id] + '|' + all + '|' + shared; });
  return out;
}
