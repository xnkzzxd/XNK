// Fase AH (T-2801+): kunci fitur untuk klien. Rencana: docs/lock/Design.md.
// Coach mengunci Makan, Latihan, Progres, Booking, atau Info & Tips per klien, dengan kunci bawaan per paket yang
// disalin ke klien BARU saja. Penyimpanan = daftar kunci (kosong = terbuka), jadi klien lama tidak berubah sama sekali.
//
// Penegak ada di server: _lockGate_ (di doPost dan XNK.run, sesudah _planGate_) menolak fungsi klien milik fitur yang
// terkunci, getPortalMore mengosongkan bagian datanya, dan pengingat / push untuk jenis itu berhenti. Coach dan
// pemilik tidak terpengaruh: kunci hanya membatasi token klien itu sendiri. Saklar utama mati = semuanya tidak aktif.
// Tidak pernah dikunci: masuk, Hari ini, notifikasi, Jadwal sendiri, Paket saya + perpanjang, cuti, profil dan kontak
// coach, serta catat ukuran tubuh (tidak ada di LOCK_FN).

var LOCK_FEATURES = ['makan', 'latihan', 'progres', 'booking', 'info'];
var LOCK_LABEL = { makan: 'Makan', latihan: 'Latihan', progres: 'Progres', booking: 'Booking', info: 'Info & Tips' };
// Paket habis (klien baru saja): fitur yang ikut terkunci. Booking sudah dijaga kuota; Perpanjang, Jadwal, kontak coach dan ukuran tetap jalan.
var LOCK_EXPIRED = ['makan', 'latihan', 'progres', 'info'];
// Bawaan saklar utama. Produksi (xnk.my.id) mati; build Library menggantinya jadi true (TEXT_SWAPS di build-lib.js).
var LOCK_DEFAULT_ON = false;
var MEMBER_LOCK_COL = 49;        // Kolom AW "Fitur Terkunci" (48 = Gaya Menu)
var LOCK_MARKER = 'k1';          // klien yang dibuat saat saklar menyala: hanya mereka yang bisa "paket habis"
var LOCK_MSG = 'Fitur ini dikunci oleh coach.';
var LOCK_MSG_EXPIRED = 'Paket habis. Perpanjang untuk membuka lagi.';

// Fungsi klien -> fitur. Yang tidak tercantum selalu terbuka (ukuran tubuh, perpanjang, cuti, profil, kontak coach, Jadwal).
var LOCK_FN = {
  getMyNutrition: 'makan', saveMyNutritionProfile: 'makan', setMyMenuStyle: 'makan', getMyShopping: 'makan', swapMyMenuItem: 'makan',
  getMyPlanSwaps: 'makan', tickMyNutGoal: 'makan', submitMyNutCheckin: 'makan', swapMyPlanFood: 'makan', swapMyMenuMeal: 'makan', logMyFood: 'makan', deleteMyFood: 'makan', getMyFoodLog: 'makan', copyMyFoodYesterday: 'makan', getMyMealToday: 'makan',
  logMyWorkout: 'latihan', getMyWorkout: 'latihan', getMyProgram: 'latihan', logMyProgramDay: 'latihan', saveMyRoutine: 'latihan',
  deleteMyRoutine: 'latihan', copyRoutineToMine: 'latihan', getMyProgramProfile: 'latihan', saveMyProgramProfile: 'latihan', answerLevelSuggestion: 'latihan', saveMyLevelTest: 'latihan',
  acceptAutoProgram: 'latihan', setMyProgramAuto: 'latihan', swapMyProgramExercise: 'latihan', getMySwapOptions: 'latihan', swapMyExercise: 'latihan',
  uploadMyProgressPhoto: 'progres', getMyProgressPhoto: 'progres', deleteMyProgressPhoto: 'progres', getMyShareData: 'progres', getMyReport: 'progres', getMyBaseline: 'progres',
  clientBookSchedule: 'booking', clientRescheduleSchedule: 'booking', clientBookRecurring: 'booking',
  getMyContent: 'info', rateSession: 'info', getMyPackageEval: 'info', submitMyPackageEval: 'info',
  getMyClassGroup: 'info', createClassGroup: 'info', joinClassGroup: 'info', leaveClassGroup: 'info'
};

// Bagian getPortalMore yang dikosongkan saat fiturnya terkunci. skip = tidak dihitung sama sekali (konsumen sudah menerima null,
// seperti saat paket coach mematikannya); hide = tetap dihitung untuk bagian lain, hanya jawabannya yang dikosongkan.
var LOCK_PARTS = { nutrition: 'makan', pantau: 'makan', meal: 'makan', share: 'progres', baseline: 'progres', content: 'info', classGroup: 'info', programGen: 'latihan',
  workout: 'latihan', program: 'latihan' };
var LOCK_PARTS_HIDE = { workout: 1, program: 1 };

// Jenis pengingat / push -> fitur (makan-*, pr). sesi-* dan pengingat paket tetap jalan.
function _lockKindFeature_(kind) {
  kind = String(kind || '');
  if (kind.indexOf('makan-') === 0) return 'makan';
  if (kind === 'pr') return 'latihan';
  return '';
}

/** Saklar utama: Script Property CLIENT_LOCK_ENABLED ('true'/'false') menang, selain itu LOCK_DEFAULT_ON. */
function _lockEnabled_() {
  var v = PropertiesService.getScriptProperties().getProperty('CLIENT_LOCK_ENABLED');
  return v === 'true' ? true : v === 'false' ? false : LOCK_DEFAULT_ON;
}

/** Murni: sel / array / teks -> daftar kunci yang dikenal, urutan LOCK_FEATURES (penanda k1 dan nilai asing dibuang). */
function _lockList_(v) {
  var raw = Array.isArray(v) ? v : String(v == null ? '' : v).split(',');
  var set = {};
  raw.forEach(function(k) { set[String(k).trim().toLowerCase()] = true; });
  return LOCK_FEATURES.filter(function(k) { return set[k]; });
}

/** Murni: sel kolom 49 mengandung penanda k1? */
function _lockHasMarker_(cell) {
  return /(^|,)\s*k1\s*(,|$)/i.test(String(cell == null ? '' : cell));
}

/** Murni: sel baru dari daftar kunci; penanda ikut hanya bila sel lama (atau klien baru) memilikinya. */
function _lockCell_(keys, marker) {
  return (marker ? [LOCK_MARKER] : []).concat(_lockList_(keys)).join(',');
}

/** Murni: mungkinkah klien ini "paket habis"? (penanda, total > 0, terpakai >= total). Tanpa ini tidak perlu baca jadwal / cuti. */
function _lockMaybeExpired_(row) {
  var total = parseInt(row[8], 10) || 0, used = parseInt(row[9], 10) || 0;
  return _lockHasMarker_(row[MEMBER_LOCK_COL - 1]) && total > 0 && used >= total;
}

/**
 * Murni: kunci yang berlaku untuk satu baris MemberData. keys = kunci tersimpan + (paket habis) makan / latihan / progres / info.
 * Habis = penanda k1 ada, total > 0, terpakai >= total, tidak ada booking mendatang, tidak sedang cuti. Sel kosong (klien lama) = terbuka.
 * @return {{keys:string[], stored:string[], expired:boolean}}
 */
function _lockEffective_(row, hasUpcoming, onHold) {
  var cell = row[MEMBER_LOCK_COL - 1];
  var stored = _lockList_(cell);
  var expired = _lockMaybeExpired_(row) && !hasUpcoming && !onHold;
  var keys = expired ? LOCK_FEATURES.filter(function(k) { return stored.indexOf(k) !== -1 || LOCK_EXPIRED.indexOf(k) !== -1; }) : stored;
  return { keys: keys, stored: stored, expired: expired };
}

/** Booking mendatang milik klien (belum selesai, belum batal, mulai di masa depan). schedules = _getSchedulesAll_(). */
function _lockHasUpcoming_(schedules, memberId, nowMs) {
  var id = String(memberId).trim();
  nowMs = nowMs || Date.now();
  return (schedules || []).some(function(s) {
    var st = String(s.status || '').toLowerCase();
    return String(s.memberId).trim() === id && st !== 'completed' && st !== 'cancelled' && st !== 'available' && new Date(s.start).getTime() > nowMs;
  });
}

/** Kunci yang berlaku untuk satu baris (membaca jadwal / cuti hanya bila mungkin habis). Saklar mati = tidak ada. */
function _lockState_(row, schedules) {
  if (!_lockEnabled_()) return { keys: [], stored: [], expired: false };
  var up = false, hold = false;
  if (_lockMaybeExpired_(row)) {
    var id = String(row[0]).trim();
    up = _lockHasUpcoming_(schedules || _getSchedulesAll_(), id);
    if (!up) hold = !!_holdMapToday_()[id];
  }
  return _lockEffective_(row, up, hold);
}

function _lockError_(key, expired) {
  var err = new Error(expired ? LOCK_MSG_EXPIRED : LOCK_MSG);
  err.code = 'locked';
  err.lockKey = key;
  err.lockReason = expired ? 'expired' : 'coach';
  return err;
}

/**
 * Gerbang fungsi klien (doPost dan XNK.run, sesudah _planGate_). Hanya token klien dan hanya fungsi di LOCK_FN.
 * Saklar mati atau klien tanpa kunci = langsung lewat. Token pemilik / coach tidak pernah dibatasi.
 */
function _lockGate_(fn, args) {
  var key = Object.prototype.hasOwnProperty.call(LOCK_FN, fn) ? LOCK_FN[fn] : '';
  if (!key || !_lockEnabled_()) return;
  var p = _readToken_(args && args[0]);
  if (!p || p.r !== 'member' || !p.m) return;
  var found = _findMemberRow_(function(row) { return String(row[0]).trim() === String(p.m); });
  if (!found) return;
  var st = _lockState_(found.row);
  if (st.keys.indexOf(key) === -1) return;
  throw _lockError_(key, st.expired && st.stored.indexOf(key) === -1);
}

/** Bagian getPortalMore ini terkunci untuk klien dengan kunci `keys`? */
function _lockPartOff_(name, keys) {
  var f = LOCK_PARTS[name];
  return !!f && !!keys && keys.indexOf(f) !== -1;
}

/** Tambah kolom "Fitur Terkunci" di MemberData bila headernya masih kosong. Idempoten. */
function _ensureLockColumn_(sheet) {
  var cell = sheet.getRange(1, MEMBER_LOCK_COL);
  if (cell.getValue() === '') { cell.setValue('Fitur Terkunci'); cell.setFontWeight('bold'); }
}

/** Kunci bawaan paket (daftar kunci) untuk klien baru; [] bila paket tidak ada / tidak mengunci. */
function _lockPresetOf_(packageId) {
  if (!packageId) return [];
  var ctx = _priceListSheetAndColumns_();
  var pkg = _readPackages_(ctx.sheet, ctx.idx).filter(function(p) { return String(p.id) === String(packageId); })[0];
  return pkg ? _lockList_(pkg.kunci) : [];
}

/** Admin: simpan kunci satu klien (menggantikan daftar). Penanda k1 yang sudah ada tetap; klien lama tidak mendapat penanda. */
function setMemberLocks(token, memberId, list) {
  requireAdmin_(token);
  var id = String(memberId == null ? '' : memberId).trim();
  if (!id) throw new Error('Klien tidak ditemukan.');
  if (list != null && !Array.isArray(list)) throw new Error('Daftar kunci tidak valid.');
  (list || []).forEach(function(k) {
    if (LOCK_FEATURES.indexOf(String(k).trim().toLowerCase()) === -1) throw new Error('Fitur tidak dikenal: ' + String(k).slice(0, 20) + '.');
  });
  var keys = _lockList_(list || []);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    var sheet = _getMemberDataSheet_();
    _ensureLockColumn_(sheet);
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim() === id) {
        sheet.getRange(i + 1, MEMBER_LOCK_COL).setValue(_lockCell_(keys, _lockHasMarker_(data[i][MEMBER_LOCK_COL - 1])));
        return _bumpAfter_(id, { id: id, locks: keys });
      }
    }
    throw new Error('Klien tidak ditemukan.');
  } finally {
    lock.releaseLock();
  }
}

/**
 * Pemilik: terapkan kunci bawaan satu paket ke klien yang dipilih (klien lama, atau dari daftar Klien). dry = hanya hitung.
 * Menggantikan daftar kunci tiap klien dengan kunci paket; penanda k1 tetap seperti semula. Tidak pernah otomatis.
 * @return {{packageId:string, packageName:string, keys:string[], count:number, names:string[], applied:boolean}}
 */
function applyPackageLocks(token, packageId, memberIds, dry) {
  requireAdmin_(token);
  var pid = String(packageId == null ? '' : packageId).trim();
  var ctx = _priceListSheetAndColumns_();
  var pkg = _readPackages_(ctx.sheet, ctx.idx).filter(function(p) { return String(p.id) === pid; })[0];
  if (!pkg) throw new Error('Paket tidak ditemukan.');
  if (!Array.isArray(memberIds) || !memberIds.length) throw new Error('Pilih klien dulu.');
  if (memberIds.length > 500) throw new Error('Terlalu banyak klien sekaligus.');
  var want = {};
  memberIds.forEach(function(x) { want[String(x).trim()] = true; });
  var keys = _lockList_(pkg.kunci);
  var run = function() {
    var sheet = _getMemberDataSheet_();
    var data = sheet.getDataRange().getValues();
    var hits = [];
    for (var i = 1; i < data.length; i++) {
      var id = String(data[i][0]).trim();
      if (id && want[id]) hits.push({ rowNum: i + 1, id: id, name: String(data[i][1] || '').trim(), marker: _lockHasMarker_(data[i][MEMBER_LOCK_COL - 1]) });
    }
    if (!hits.length) throw new Error('Klien tidak ditemukan.');
    var out = { packageId: pkg.id, packageName: pkg.namaPaket, keys: keys, count: hits.length, names: hits.map(function(x) { return x.name; }), applied: false };
    if (dry === true) return out;
    if (!_lockEnabled_()) throw new Error('Kunci fitur klien belum dinyalakan di Pengaturan.');
    _ensureLockColumn_(sheet);
    hits.forEach(function(x) { sheet.getRange(x.rowNum, MEMBER_LOCK_COL).setValue(_lockCell_(keys, x.marker)); });
    out.applied = true;
    return _bumpAfter_(hits.map(function(x) { return x.id; }), out);
  };
  if (dry === true) return run();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try { return run(); } finally { lock.releaseLock(); }
}
