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
function moveExport(secret, req) {
  _moveAuth_(secret);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!req || req.sheet == null || req.sheet === '') {
    var all = PropertiesService.getScriptProperties().getProperties(), props = {};
    Object.keys(all).sort().forEach(function(k) { if (!MOVE_SKIP_PROPS.test(k)) props[k] = String(all[k]); });
    return {
      at: new Date().toISOString(),
      api: API_VERSION,
      sheets: ss.getSheets().map(function(s) { return { name: s.getName(), rows: s.getLastRow(), cols: s.getLastColumn() }; }),
      props: props,
      triggers: ScriptApp.getProjectTriggers().map(function(t) { return t.getHandlerFunction(); }),
    };
  }
  var from = req.from == null ? 1 : Number(req.from);
  if (typeof req.sheet !== 'string' || !isFinite(from) || from < 1 || Math.floor(from) !== from) throw new Error('Permintaan tidak valid.');
  var sh = ss.getSheetByName(req.sheet);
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

// ── Fase V (T-3126): salinan balik tiap malam ─────────────────────────────────────────────────────────────────────
// Setelah coach pindah, mesin baru yang memegang data. Proyek Apps Script lama ini tetap terpasang (D15) dan tiap
// malam menarik seluruh data dari mesin baru ke spreadsheet ini (cadangan kedua + jalan pulang, D7, D49). Google
// tidak pernah memberi kunci ke Supabase: proyek ini yang menarik, dengan MOVE_SECRET yang sama.
// Mati sampai pemilik menjalankan setupPushBack(url) di malam pindah. Mesin baru hanya menjawab untuk coach yang
// sudah ditandai pindah (XNK_LIVE=true di sana), jadi salinan latihan (gladi) tidak pernah menimpa sheet yang hidup.
var PUSHBACK_HOURS = [1, 2, 3, 4, 5];   // jam WIB; trigger tiap jam, bekerja sampai salinan hari itu lengkap
var PUSHBACK_BUDGET_MS = 270000;        // batas Apps Script 6 menit: berhenti rapi, lanjut jam berikutnya
var PUSHBACK_URL_RE = /^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\/xnk-engine\/[a-z0-9-]{2,40}$/;

/**
 * Pemilik, di editor, di malam pindah: setupPushBack('https://<ref>.supabase.co/functions/v1/xnk-engine/<coach>')
 * menyimpan alamat dan memasang trigger runPushBack tiap jam. setupPushBack('') mematikan lagi.
 */
function setupPushBack(url) {
  requireOwner_();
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
  if (PUSHBACK_HOURS.indexOf(w.hour) < 0) return { skipped: 'jam' };
  var st = {};
  try { st = JSON.parse(props.getProperty('MOVE_PUSHBACK_STATE') || '{}') || {}; } catch (e) { st = {}; }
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
    }
    return { done: st.done.length, left: left };
  } catch (e) {
    Logger.log('Salinan balik gagal: ' + e);
    return { error: String(e && e.message || e) };
  } finally {
    lock.releaseLock();
  }
}
