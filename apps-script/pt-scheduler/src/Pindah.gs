// Fase V (T-3125): pindah ke mesin baru (Supabase). Mesin baru menyalin seluruh spreadsheet ini, Script Properties dan
// daftar trigger lewat moveExport, langsung dari Google ke Supabase (data tidak lewat GitHub atau browser).
// Publik tanpa token, satu-satunya penjaga adalah Script Property MOVE_SECRET (perbandingan waktu-konstan, seperti
// hubExport). Tanpa MOVE_SECRET selalu menolak, jadi tidak ada yang berubah sampai pemilik menjalankan
// setupMoveSecret di editor. Jawaban berisi data penuh (nilai sel asli + semua Script Properties kecuali yang tidak
// dipakai mesin baru), maka rahasia ini hanya disimpan di Supabase Vault, tidak pernah di kode atau chat.
var MOVE_EXPORT_ROWS = 2000;       // baris per panggilan
var MOVE_EXPORT_BYTES = 4000000;   // perkiraan ukuran JSON per panggilan
// Tidak disalin: Telegram dihapus setelah pindah (D13), relay GitHub tidak dipakai mesin baru, dan rahasia pindah itu sendiri.
var MOVE_SKIP_PROPS = /^(TELEGRAM_|PUSH_GH_TOKEN$|MOVE_SECRET$)/;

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
