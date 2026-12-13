// Fase V (T-3125): pindah ke mesin baru (Supabase). Mesin baru menyalin seluruh spreadsheet ini, Script Properties dan
// daftar trigger lewat moveExport, langsung dari Google ke Supabase (data tidak lewat GitHub atau browser).
// Publik tanpa token, satu-satunya penjaga adalah Script Property MOVE_SECRET (perbandingan waktu-konstan, seperti
// hubExport). Tanpa MOVE_SECRET selalu menolak, jadi tidak ada yang berubah sampai pemilik menjalankan
// setupMoveSecret di editor. Jawaban berisi data penuh (nilai sel asli + semua Script Properties kecuali yang tidak
// dipakai mesin baru), maka rahasia ini hanya disimpan di Supabase Vault, tidak pernah di kode atau chat.
var MOVE_EXPORT_ROWS = 2000;       // baris per panggilan
var MOVE_EXPORT_BYTES = 4000000;   // perkiraan ukuran JSON per panggilan
// Tidak disalin: Telegram dihapus setelah pindah (D13), relay GitHub tidak dipakai mesin baru, rahasia pindah dan
// pengaturan salinan balik (MOVE_*, hanya untuk proyek lama ini).
var MOVE_SKIP_PROPS = /^(TELEGRAM_|PUSH_GH_TOKEN$|MOVE_)/;

/** Tolak bila rahasia tidak cocok (pesan sama dengan permintaan tak dikenal). */
function _moveAuth_(secret) {
  var want = String(PropertiesService.getScriptProperties().getProperty('MOVE_SECRET') || '');
  var got = String(secret == null ? '' : secret);
  var ok = want.length >= 32 && got.length === want.length;
  var diff = 0;
  for (var i = 0; i < want.length && i < got.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  if (!ok || diff !== 0) throw new Error('Permintaan tidak valid.');
}

/** Sel untuk JSON: tanggal jadi {$d: iso} (null bila tanggal rusak), nilai lain apa adanya. */
function _moveCell_(v) {
  if (v instanceof Date) return { $d: isNaN(v.getTime()) ? null : v.toISOString() };
  return v;
}

/**
 * Pemilik, di editor Apps Script: buat MOVE_SECRET baru (yang lama tidak berlaku lagi) dan tampilkan sekali di log
 * eksekusi, untuk ditempel pemilik ke Supabase Vault. Hapus property MOVE_SECRET untuk menutup pintu ini lagi.
 */
function setupMoveSecret() {
  requireOwner_();
  var s = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('MOVE_SECRET', s);
  Logger.log('MOVE_SECRET (salin ke Supabase, jangan dibagikan): ' + s);
  return 'MOVE_SECRET dibuat. Lihat log eksekusi.';
}

/**
 * Ekspor untuk pindah ke mesin baru.
 * Tanpa req: daftar sheet (urutan asli), Script Properties yang disalin, dan nama fungsi trigger yang terpasang.
 * Dengan {sheet, from}: baris mulai `from` (1 = baris judul), nilai asli (getValues), maks MOVE_EXPORT_ROWS baris dan
 * ±MOVE_EXPORT_BYTES; next = baris berikutnya, 0 bila selesai.
 * @param {string} secret MOVE_SECRET spreadsheet ini
 * @param {?{sheet: string, from: number}} req
 */
// T-3133: other spreadsheets the code reads (today only the owner's old Google Form answers, EVAL_SHEET_ID) travel as
// one extra sheet named MOVE_EXT_PREFIX + id; the new engine serves it back through openById (adapters/google.js).
var MOVE_EXT_PREFIX = '_xnk_ext:';
function _moveExtIds_() { return (typeof EVAL_SHEET_ID === 'string' && EVAL_SHEET_ID) ? [EVAL_SHEET_ID] : []; }
function _moveExtSheet_(name) {
  var id = String(name).slice(MOVE_EXT_PREFIX.length);
  if (_moveExtIds_().indexOf(id) < 0) return null;
  try { return SpreadsheetApp.openById(id).getSheets()[0] || null; } catch (e) { return null; }
}
function _moveExtSheets_() {
  var out = [];
  _moveExtIds_().forEach(function(id) {
    var sh = _moveExtSheet_(MOVE_EXT_PREFIX + id);
    if (sh) out.push({ name: MOVE_EXT_PREFIX + id, rows: sh.getLastRow(), cols: sh.getLastColumn() });
  });
  return out;
}

// T-3187 (D108): latihan pulihkan bulanan. req.backup = 'latest' (salinan malam terbaru) atau ID salinan di folder Malam
// coach ini membuat moveExport membaca salinan itu untuk satu permintaan saja (MOVE_EXPORT_SRC tidak diubah). ID lain
// ditolak, jadi rahasia ini tidak bisa dipakai membaca spreadsheet lain di Drive.
function _moveBackupFile_(want) {
  var id = PropertiesService.getScriptProperties().getProperty('MOVE_BACKUP_DIR');
  var dir = null;
  if (id) { try { dir = DriveApp.getFolderById(id); if (dir && dir.isTrashed()) dir = null; } catch (e) { dir = null; } }
  if (!dir) throw new Error('Belum ada cadangan malam.');
  var best = null, it = dir.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed() || String(f.getMimeType()) !== 'application/vnd.google-apps.spreadsheet') continue;
    if (want !== 'latest') { if (f.getId() === want) return f; continue; }
    if (!best || f.getDateCreated().getTime() > best.getDateCreated().getTime()) best = f;
  }
  if (!best) throw new Error(want === 'latest' ? 'Belum ada cadangan malam.' : 'Permintaan tidak valid.');
  return best;
}

function moveExport(secret, req) {
  _moveAuth_(secret);
  var bk = null;
  if (req && req.backup != null && req.backup !== '') {
    var want = String(req.backup);
    if (want !== 'latest' && !/^[A-Za-z0-9_-]{6,80}$/.test(want)) throw new Error('Permintaan tidak valid.');
    bk = _moveBackupFile_(want);
  }
  var src = bk ? bk.getId() : PropertiesService.getScriptProperties().getProperty('MOVE_EXPORT_SRC');   // T-3134: pulihkan dari salinan
  var ss = src ? SpreadsheetApp.openById(src) : SpreadsheetApp.getActiveSpreadsheet();
  if (!req || req.sheet == null || req.sheet === '') {
    var all = PropertiesService.getScriptProperties().getProperties(), props = {};
    Object.keys(all).sort().forEach(function(k) { if (!MOVE_SKIP_PROPS.test(k)) props[k] = String(all[k]); });
    var idx = {
      at: new Date().toISOString(),
      api: API_VERSION,
      sheets: ss.getSheets().map(function(s) { return { name: s.getName(), rows: s.getLastRow(), cols: s.getLastColumn() }; }).concat(src ? [] : _moveExtSheets_()),
      props: props,
      triggers: ScriptApp.getProjectTriggers().map(function(t) { return t.getHandlerFunction(); }),
      owner: _moveOwner_(),   // T-3140: who this project runs as (a hub coach's own address on the new engine)
    };
    if (bk) idx.backup = { id: bk.getId(), name: bk.getName(), created: bk.getDateCreated().toISOString() };
    return idx;
  }
  var from = req.from == null ? 1 : Number(req.from);
  if (typeof req.sheet !== 'string' || !isFinite(from) || from < 1 || Math.floor(from) !== from) throw new Error('Permintaan tidak valid.');
  var sh = req.sheet.indexOf(MOVE_EXT_PREFIX) === 0 ? _moveExtSheet_(req.sheet) : ss.getSheetByName(req.sheet);
  if (!sh) throw new Error('Sheet tidak ditemukan.');
  var last = sh.getLastRow(), cols = sh.getLastColumn();
  if (from > last || cols < 1) return { rows: [], cols: cols, last: last, next: 0 };
  var n = Math.min(MOVE_EXPORT_ROWS, last - from + 1);
  var vals = sh.getRange(from, 1, n, cols).getValues();
  var out = [], size = 0;
  for (var i = 0; i < vals.length; i++) {
    var row = vals[i].map(_moveCell_);
    while (row.length && (row[row.length - 1] === '' || row[row.length - 1] == null)) row.pop();
    var len = JSON.stringify(row).length + 1;
    if (out.length && size + len > MOVE_EXPORT_BYTES) break;
    out.push(row);
    size += len;
  }
  var next = from + out.length;
  return { rows: out, cols: cols, last: last, next: next > last ? 0 : next };
}

/** T-3140: email akun Google yang menjalankan proyek ini (Session.getEffectiveUser), '' bila tidak terbaca. */
function _moveOwner_() {
  try { return String(Session.getEffectiveUser().getEmail() || ''); } catch (e) { return ''; }
}

/**
 * T-3140: proyek lama coach hub yang sudah pindah (dibekukan + salinan balik menyala + HUB_SECRET). Mesin baru yang
 * mengirim pengingat, push dan email; proyek lama hanya menyalin balik tiap malam, jadi runReminderTick, runWarmTick dan
 * pushRelayPull berhenti di sini (tanpa ini klien mendapat semuanya dua kali). Produksi xnk.my.id (tanpa HUB_SECRET)
 * tidak berubah. Di mesin baru selalu false: MOVE_* tidak pernah ikut disalin.
 */
function _moveRetired_() {
  var props = PropertiesService.getScriptProperties();
  if (!_moveFrozen_() || !props.getProperty('MOVE_PUSHBACK_URL')) return false;
  return String(props.getProperty('HUB_SECRET') || '').length >= 32;
}

// ── Fase V (T-3126): salinan balik tiap malam ─────────────────────────────────────────────────────────────────────
// Setelah coach pindah, mesin baru yang memegang data. Proyek Apps Script lama ini tetap terpasang (D15) dan tiap
// malam menarik seluruh data dari mesin baru ke spreadsheet ini (cadangan kedua + jalan pulang, D7, D49). Google
// tidak pernah memberi kunci ke Supabase: proyek ini yang menarik, dengan MOVE_SECRET yang sama.
// Mati sampai pemilik menjalankan setupPushBack(url) di malam pindah. Mesin baru hanya menjawab untuk coach yang
// sudah ditandai pindah (XNK_LIVE=true di sana), jadi salinan latihan (gladi) tidak pernah menimpa sheet yang hidup.
var PUSHBACK_HOURS = [1, 2, 3, 4, 5];   // jam WIB; trigger tiap jam, bekerja sampai salinan hari itu lengkap
var PUSHBACK_BUDGET_MS = 270000;        // batas Apps Script 6 menit: berhenti rapi, lanjut jam berikutnya
var PUSHBACK_ALERT_HOUR = 6;           // jam WIB pertama setelah jendela: belum lengkap = pemilik diberi tahu
var PUSHBACK_KEEP = 8;                  // salinan malam di Drive yang disimpan (D47)
var PUSHBACK_URL_RE = /^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\/xnk-engine\/[a-z0-9-]{2,40}$/;

/**
 * Pemilik, di editor, di malam pindah: setupPushBack('https://<ref>.supabase.co/functions/v1/xnk-engine/<coach>')
 * menyimpan alamat dan memasang trigger runPushBack tiap jam. setupPushBack('') mematikan lagi.
 */
function setupPushBack(url) {
  requireOwner_();
  return _setupPushBack_(url);
}

/**
 * Sama dengan setupPushBack, dipanggil dari Supabase setelah pindah (pemilik tidak perlu membuka editor). Publik;
 * penjaga = MOVE_SECRET (yang sudah bisa membaca semua data lewat moveExport). Tetap jalan saat sistem lama dibekukan.
 * @param {string} secret MOVE_SECRET spreadsheet ini
 * @param {string} url alamat mesin baru coach ini, '' = matikan
 */
function movePushBack(secret, url) {
  _moveAuth_(secret);
  return _setupPushBack_(url);
}

function _setupPushBack_(url) {
  var u = String(url || '').trim();
  var props = PropertiesService.getScriptProperties();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'runPushBack') ScriptApp.deleteTrigger(t); });
  if (!u) { props.deleteProperty('MOVE_PUSHBACK_URL'); props.deleteProperty('MOVE_PUSHBACK_STATE'); return 'Salinan balik dimatikan.'; }
  if (!PUSHBACK_URL_RE.test(u)) throw new Error('Alamat mesin baru tidak valid.');
  if (String(props.getProperty('MOVE_SECRET') || '').length < 32) throw new Error('Jalankan setupMoveSecret dulu.');
  props.setProperty('MOVE_PUSHBACK_URL', u);
  ScriptApp.newTrigger('runPushBack').timeBased().everyHours(1).create();
  return 'Salinan balik menyala: tiap malam 01:00–05:59 WIB.';
}

/** Satu panggilan ke mesin baru (POST <url>/_export). Melempar bila ditolak. */
function _pushBackCall_(url, secret, req) {
  _quotaFetch_();
  var res = UrlFetchApp.fetch(url + '/_export', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ secret: secret, req: req || null }),
  });
  var out;
  try { out = JSON.parse(res.getContentText()); } catch (e) { throw new Error('Mesin baru tidak menjawab (' + res.getResponseCode() + ').'); }
  if (!out || out.ok !== true) throw new Error(String(out && out.error || 'Mesin baru menolak.'));
  return out.data;
}

function _pushBackCell_(v) {
  if (v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, '$d')) return v.$d === null ? '' : new Date(v.$d);
  return v == null ? '' : v;
}

/**
 * Trigger tiap jam. Di jam PUSHBACK_HOURS: tarik tiap sheet utuh dari mesin baru, lalu tulis ulang isinya di sini
 * (sheet dibaca penuh dulu, baru ditulis, jadi sheet tidak pernah setengah jadi). Sheet yang tidak ada di mesin baru
 * dibiarkan. Script Properties disalin tanpa menghapus yang lama. Kemajuan disimpan di MOVE_PUSHBACK_STATE.
 * @returns {{skipped?: string, done?: number, left?: number, error?: string}}
 */
function runPushBack() {
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('MOVE_PUSHBACK_URL') || '');
  var secret = String(props.getProperty('MOVE_SECRET') || '');
  if (!url || secret.length < 32) return { skipped: 'mati' };
  var w = _wibParts_(new Date());
  var st = {};
  try { st = JSON.parse(props.getProperty('MOVE_PUSHBACK_STATE') || '{}') || {}; } catch (e) { st = {}; }
  if (PUSHBACK_HOURS.indexOf(w.hour) < 0) {
    if (w.hour === PUSHBACK_ALERT_HOUR) _pushBackLate_(url, w.date, st);
    return { skipped: 'jam' };
  }
  if (st.day !== w.date) st = { day: w.date, done: [], ok: false };
  if (st.ok) return { skipped: 'selesai' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { skipped: 'sibuk' };
  var t0 = Date.now();
  try {
    var idx = _pushBackCall_(url, secret, null);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var left = 0;
    for (var i = 0; i < idx.sheets.length; i++) {
      var s = idx.sheets[i];
      if (st.done.indexOf(s.name) >= 0) continue;
      if (Date.now() - t0 > PUSHBACK_BUDGET_MS) { left++; continue; }
      var rows = [], from = 1, guard = 0;
      while (s.rows > 0) {
        var page = _pushBackCall_(url, secret, { sheet: s.name, from: from });
        for (var r = 0; r < page.rows.length; r++) rows.push(page.rows[r]);
        if (!page.next) break;
        if (page.next <= from || ++guard > 10000) throw new Error('Salinan balik tidak maju.');
        from = page.next;
      }
      if (rows.length !== s.rows) throw new Error('Jumlah baris tidak cocok: ' + s.name);
      var sh = ss.getSheetByName(s.name) || ss.insertSheet(s.name);
      var cols = rows.reduce(function (m, x) { return Math.max(m, x.length); }, 1);
      if (sh.getLastRow() > 0) sh.getRange(1, 1, sh.getLastRow(), Math.max(1, sh.getLastColumn())).clearContent();
      if (rows.length) {
        if (sh.getMaxRows() < rows.length) sh.insertRowsAfter(sh.getMaxRows(), rows.length - sh.getMaxRows());
        if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
        for (var a = 0; a < rows.length; a += 2000) {
          var chunk = rows.slice(a, a + 2000).map(function (x) {
            var out = x.map(_pushBackCell_);
            while (out.length < cols) out.push('');
            return out;
          });
          sh.getRange(a + 1, 1, chunk.length, cols).setValues(chunk);
        }
      }
      st.done.push(s.name);
      props.setProperty('MOVE_PUSHBACK_STATE', JSON.stringify(st));
    }
    if (!left) {
      var keep = idx.props || {};
      Object.keys(keep).forEach(function (k) {
        if (!/^(MOVE_|XNK_READONLY|XNK_LEFT$|XNK_LIVE$|HUB_SECRET$|TELEGRAM_|PUSH_GH_TOKEN$)/.test(k) && props.getProperty(k) !== String(keep[k])) props.setProperty(k, String(keep[k]));
      });
      st.ok = true;
      st.at = new Date().toISOString();
      props.setProperty('MOVE_PUSHBACK_STATE', JSON.stringify(st));
      try { _bustSlots_(); _bustShared_(); _bumpMember_('*'); if (typeof _bustFin_ === 'function') _bustFin_(); } catch (e) {}
      var bk = _pushBackBackup_(url, w.date);
      var gone = _pushBackGoneFiles_();
      return { done: st.done.length, left: 0, backup: bk, filesTrashed: gone };
    }
    return { done: st.done.length, left: left };
  } catch (e) {
    Logger.log('Salinan balik gagal: ' + e);
    return { error: String(e && e.message || e) };
  } finally {
    lock.releaseLock();
  }
}

// ── Fase V (T-3134): cadangan malam di Drive ───────────────────────────────────────────────────────────────────────
// Supabase Free tidak punya cadangan. Setelah salinan balik malam ini lengkap, spreadsheet ini (yang sekarang sama
// dengan mesin baru) disalin utuh ke Drive pemilik: XNK Backup/<coach>/Malam/<coach> <tanggal WIB>, 8 terakhir
// disimpan (D47). Folder Malam terpisah dari salinan mingguan XNK HQ, jadi pemangkasan keduanya tidak saling hapus.
// Gagal atau belum lengkap sampai jam PUSHBACK_ALERT_HOUR = email ke pemilik saat itu juga (D48), sekali per hari.
// Memulihkan: setupMoveSource(<id salinan>) lalu _import dari mesin baru (lihat docs/platform/Restore.md).

/** Slug coach dari alamat mesin baru (bagian terakhir URL). */
function _pushBackSlug_(url) {
  var m = /\/([a-z0-9-]{2,40})$/.exec(String(url || ''));
  return m ? m[1] : 'coach';
}

/** Folder di bawah induk dengan nama itu (yang pertama tidak terbuang), dibuat bila belum ada. */
function _pushBackDir_(parent, name) {
  var it = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) return f; }
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

/** Folder XNK Backup/<slug>/Malam (id disimpan di MOVE_BACKUP_DIR; folder hilang/terbuang = dicari atau dibuat lagi). */
function _pushBackFolder_(slug) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('MOVE_BACKUP_DIR');
  if (id) { try { var f = DriveApp.getFolderById(id); if (f && !f.isTrashed()) return f; } catch (e) { /* hilang */ } }
  var dir = _pushBackDir_(_pushBackDir_(_pushBackDir_(null, 'XNK Backup'), slug), 'Malam');
  props.setProperty('MOVE_BACKUP_DIR', dir.getId());
  return dir;
}

/**
 * T-3187: berkas klien yang sudah dihapus di mesin baru (DataRequests kolom File IDs, baru saja disalin balik) juga
 * dibuang dari Drive sistem lama. Membuang lagi berkas yang sudah di sampah tidak apa-apa. Mengembalikan jumlahnya.
 */
function _pushBackGoneFiles_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('DataRequests');
  if (!sh || sh.getLastRow() < 2) return 0;
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var fc = head.indexOf('File IDs');
  if (fc < 0) return 0;
  var n = 0;
  sh.getRange(2, fc + 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) {
    String(r[0] || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return /^[A-Za-z0-9_-]{6,80}$/.test(x); }).forEach(function (id) {
      try { var f = DriveApp.getFileById(id); if (!f.isTrashed()) { f.setTrashed(true); n++; } } catch (e) { /* sudah tidak ada */ }
    });
  });
  return n;
}

/**
 * Salin spreadsheet ini ke folder Malam, lalu buang salinan yang lebih tua dari PUSHBACK_KEEP terakhir.
 * Hasil disimpan di MOVE_BACKUP_STATE {day, ok, at, id, kept, error}. Gagal = email pemilik (tidak melempar).
 */
function _pushBackBackup_(url, day) {
  var props = PropertiesService.getScriptProperties();
  var slug = _pushBackSlug_(url);
  try {
    var dir = _pushBackFolder_(slug);
    var copy = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).makeCopy(slug + ' ' + day, dir);
    var files = [], it = dir.getFiles();
    while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) files.push(f); }
    files.sort(function (a, b) { return b.getDateCreated().getTime() - a.getDateCreated().getTime(); });
    files.slice(PUSHBACK_KEEP).forEach(function (f) { f.setTrashed(true); });
    var out = { day: day, ok: true, at: new Date().toISOString(), id: copy.getId(), kept: Math.min(files.length, PUSHBACK_KEEP) };
    props.setProperty('MOVE_BACKUP_STATE', JSON.stringify(out));
    return out;
  } catch (e) {
    var err = String(e && e.message || e);
    props.setProperty('MOVE_BACKUP_STATE', JSON.stringify({ day: day, ok: false, at: new Date().toISOString(), error: err }));
    _pushBackAlert_(slug, 'Cadangan malam ' + day + ' gagal dibuat: ' + err);
    return { day: day, ok: false, error: err };
  }
}

/** Jam PUSHBACK_ALERT_HOUR: salinan balik / cadangan hari ini belum lengkap = email pemilik sekali hari itu. */
function _pushBackLate_(url, day, st) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('MOVE_BACKUP_LATE') === day) return;
  var bk = {};
  try { bk = JSON.parse(props.getProperty('MOVE_BACKUP_STATE') || '{}') || {}; } catch (e) { bk = {}; }
  if (st && st.day === day && st.ok && bk.day === day) return;   // lengkap (gagal cadangan sudah diberi tahu)
  props.setProperty('MOVE_BACKUP_LATE', day);
  _pushBackAlert_(_pushBackSlug_(url), 'Salinan malam ' + day + ' belum lengkap sampai jam ' + PUSHBACK_ALERT_HOUR +
    ':00 WIB (' + ((st && st.day === day && st.done) ? st.done.length : 0) + ' sheet selesai). Cadangan Drive malam ini belum ada.');
}

/** Email ke pemilik (NOTIF_EMAIL atau pemilik akun). Tanpa data klien: hanya nama coach, tanggal, jumlah. */
function _pushBackAlert_(slug, text) {
  Logger.log('Cadangan: ' + text);
  try {
    _mailSend_({ to: _notifEmailRecipient_(), subject: 'Cadangan ' + slug + ' perlu dicek', body: text + '\n\nCoach: ' + slug });
  } catch (e) { Logger.log('Email cadangan gagal: ' + e); }
}

/**
 * Pemilik, di editor, untuk memulihkan: setupMoveSource('<id spreadsheet salinan>') membuat moveExport membaca salinan
 * itu (bukan spreadsheet ini), lalu mesin baru menariknya lewat _import. setupMoveSource('') kembali normal.
 */
function setupMoveSource(fileId) {
  requireOwner_();
  var props = PropertiesService.getScriptProperties();
  var id = String(fileId || '').trim();
  if (!id) { props.deleteProperty('MOVE_EXPORT_SRC'); return 'moveExport membaca spreadsheet ini lagi.'; }
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(id)) throw new Error('ID spreadsheet tidak valid.');
  var ss = SpreadsheetApp.openById(id);
  props.setProperty('MOVE_EXPORT_SRC', id);
  return 'moveExport sekarang membaca "' + ss.getName() + '". Jalankan setupMoveSource(\'\') setelah selesai.';
}

// ── Fase V (T-3125b): berkas Drive ikut pindah ────────────────────────────────────────────────────────────────────
// Mesin baru membaca berkas lewat ID yang sama (DriveApp.getFileById di atas Supabase Storage), jadi cukup menyalin
// setiap berkas yang dirujuk data dengan ID-nya: foto progres dan bukti bayar (privat), foto coach dan foto klien
// (publik di Drive). Hanya berkas yang dirujuk sheet yang boleh diminta, dengan MOVE_SECRET yang sama dengan moveExport.
// Berkas di Drive tidak diubah atau dihapus.
var MOVE_FILE_MAX = 10000000;   // byte; berkas lebih besar dilewati (dilaporkan sebagai terlalu besar)
var MOVE_FILE_COLS = [
  { sheet: 'ProgressPhotos', header: 'File ID', kind: 'progres' },
  { sheet: 'Pembayaran', header: 'Bukti File ID', kind: 'bukti' },
  { sheet: 'Pengeluaran', header: 'Bukti File ID', kind: 'bukti' },
  { sheet: 'Coaches', header: 'Foto File ID', kind: 'coach' },
  { sheet: 'Coaches', header: 'Foto URL', kind: 'coach', url: true },
  { sheet: 'MemberData', col: 6, kind: 'klien', url: true },
];

/** ID berkas Drive dari isi sel: kolom ID = ID polos; kolom alamat = …/d/<id>… atau …?id=<id> (seperti _shareAvatar_). */
function _moveFileId_(v, url) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (!url) return /^[A-Za-z0-9_-]{6,80}$/.test(s) ? s : '';
  var m = /\/d\/([A-Za-z0-9_-]{10,80})/.exec(s) || /[?&]id=([A-Za-z0-9_-]{10,80})/.exec(s);
  return m ? m[1] : '';
}

/** Semua berkas yang dirujuk data: [{id, kind}], tanpa duplikat, urut ID. */
function _moveFileRefs_(ss) {
  var seen = {};
  MOVE_FILE_COLS.forEach(function(c) {
    var sh = ss.getSheetByName(c.sheet);
    if (!sh || sh.getLastRow() < 2 || sh.getLastColumn() < 1) return;
    var vals = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
    var col = c.col ? c.col - 1 : vals[0].map(function(h) { return String(h).trim(); }).indexOf(c.header);
    if (col < 0) return;
    for (var i = 1; i < vals.length; i++) {
      var id = _moveFileId_(vals[i][col], c.url);
      if (id && !seen[id]) seen[id] = c.kind;
    }
  });
  return Object.keys(seen).sort().map(function(id) { return { id: id, kind: seen[id] }; });
}

/**
 * Berkas untuk pindah ke mesin baru.
 * Tanpa req.id: daftar {files: [{id, kind}]} berkas yang dirujuk data.
 * Dengan {id}: isi satu berkas {id, name, type, size, public, b64}, atau {id, gone: true} bila sudah tidak ada /
 * di tempat sampah, atau {id, big: true, size} bila lebih dari MOVE_FILE_MAX. ID yang tidak dirujuk data ditolak.
 * @param {string} secret MOVE_SECRET spreadsheet ini
 * @param {?{id: string}} req
 */
function moveFiles(secret, req) {
  _moveAuth_(secret);
  var src = PropertiesService.getScriptProperties().getProperty('MOVE_EXPORT_SRC');
  var ss = src ? SpreadsheetApp.openById(src) : SpreadsheetApp.getActiveSpreadsheet();
  var refs = _moveFileRefs_(ss);
  if (!req || req.id == null || req.id === '') return { at: new Date().toISOString(), files: refs };
  var id = String(req.id);
  var ref = refs.filter(function(r) { return r.id === id; })[0];
  if (!ref) throw new Error('Permintaan tidak valid.');
  var f;
  try { f = DriveApp.getFileById(id); } catch (e) { return { id: id, gone: true }; }
  if (!f) return { id: id, gone: true };
  try { if (f.isTrashed && f.isTrashed()) return { id: id, gone: true }; } catch (e) { /* tidak tahu: anggap ada */ }
  var blob = f.getBlob();
  var bytes = blob.getBytes();
  if (bytes.length > MOVE_FILE_MAX) return { id: id, big: true, size: bytes.length };
  var pub = false;
  try { pub = String(f.getSharingAccess()) === String(DriveApp.Access.ANYONE_WITH_LINK); } catch (e) { pub = ref.kind === 'coach' || ref.kind === 'klien'; }
  return {
    id: id,
    name: String((f.getName && f.getName()) || blob.getName() || id),
    type: String(blob.getContentType() || 'application/octet-stream'),
    size: bytes.length,
    public: pub,
    b64: Utilities.base64Encode(bytes),
  };
}

// ═══ Jeda pindah (T-3133): pemberitahuan + baca saja selama malam pindah ═══
// Script Property MOVE_PAUSE = {"at": ISO mulai jeda, "min": lama jeda (menit), "to": alamat baru klien, "freeze": bool}.
// Pita muncul di panel dan portal MOVE_PAUSE_DAYS hari sebelum `at` sampai `at` + `min` menit (getAdminBootstrap /
// getPortalBootstrap, selalu segar). `freeze: true` = sistem lama baca saja (gerbang yang sama dengan T-2251) selama
// salinan terakhir dibuat; dinyalakan dan dimatikan oleh skrip malam pindah lewat setMovePause (MOVE_SECRET), tidak
// pernah oleh jam saja. Tanpa MOVE_PAUSE tidak ada yang berubah.
var MOVE_PAUSE_DAYS = 2;

/** Isi MOVE_PAUSE yang sah, atau null. */
function _movePause_() {
  var raw = PropertiesService.getScriptProperties().getProperty('MOVE_PAUSE');
  if (!raw) return null;
  try {
    var p = JSON.parse(raw);
    var at = new Date(String(p.at || ''));
    if (isNaN(at.getTime())) return null;
    var min = Math.max(5, Math.min(240, Math.round(Number(p.min) || 30)));
    var to = /^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9\/_-]*$/.test(String(p.to || '')) ? String(p.to) : '';
    return { at: at, min: min, to: to, freeze: p.freeze === true };
  } catch (e) { return null; }
}

/** true bila skrip malam pindah sedang membekukan sistem lama. */
function _moveFrozen_() {
  var p = _movePause_();
  return !!(p && p.freeze);
}

/** Untuk bootstrap: null di luar jendela pemberitahuan, selain itu {at, until, to, now, frozen} (ISO). */
function _movePauseInfo_(nowMs) {
  var p = _movePause_();
  if (!p) return null;
  var now = nowMs == null ? Date.now() : nowMs;
  var start = p.at.getTime() - MOVE_PAUSE_DAYS * 86400000;
  var end = p.at.getTime() + p.min * 60000;
  if (!p.freeze && (now < start || now > end)) return null;
  return { at: p.at.toISOString(), until: new Date(end).toISOString(), to: p.to, started: now >= p.at.getTime(), frozen: p.freeze };
}

/**
 * Atur jeda pindah (dipanggil skrip malam pindah dari Supabase, atau pemilik). Publik; penjaga = MOVE_SECRET.
 * @param {string} secret MOVE_SECRET spreadsheet ini
 * @param {?{at: string, min: number, to: string, freeze: boolean}} req null / {} = hapus jeda
 * @return {?Object} keadaan baru (_movePauseInfo_ tanpa batas jendela)
 */
function setMovePause(secret, req) {
  _moveAuth_(secret);
  var props = PropertiesService.getScriptProperties();
  if (!req || !req.at) { props.deleteProperty('MOVE_PAUSE'); return null; }
  var at = new Date(String(req.at));
  if (isNaN(at.getTime())) throw new Error('Waktu jeda tidak valid.');
  var to = String(req.to || '');
  if (to && !/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9\/_-]*$/.test(to)) throw new Error('Alamat baru tidak valid.');
  var min = Math.max(5, Math.min(240, Math.round(Number(req.min) || 30)));
  props.setProperty('MOVE_PAUSE', JSON.stringify({ at: at.toISOString(), min: min, to: to, freeze: req.freeze === true }));
  var p = _movePause_();
  return { at: p.at.toISOString(), min: p.min, to: p.to, freeze: p.freeze };
}
