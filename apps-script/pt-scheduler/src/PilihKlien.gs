// Pilih klien yang tetap aktif saat paket coach turun (T-3180, D74; keputusan Zan 2026-12-24).
// Masa coba selesai atau paket turun dan kliennya lebih banyak dari batas baru: coach punya PICK_DAYS hari untuk memilih.
// Tidak memilih = server menyimpan yang paling baru aktif. Sisanya ditahan (baris ClientHolds, Jenis `paket`): data tetap,
// tanpa booking baru, sesi yang sudah terjadwal tetap jalan. Pilihan final: baru aktif lagi saat paket naik (hubPlan).
//
// Kapan mulainya ada di paket sendiri: `drop` = {at, max} (Plan.gs _planDropOf_ / _planTrial_). Putaran yang sudah selesai
// dicatat di Script Property XNK_PICK = {at, by, on}. Tidak ada `drop` = tidak pernah menahan siapa pun.

var PICK_DAYS = 3;              // hari pertama paket baru dihitung hari ke-1
var PICK_JENIS = 'paket';
var PICK_MSG_HELD = 'Klien ini ditahan karena batas paket. Naikkan paket untuk mengaktifkannya lagi.';

function _pickDone_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('XNK_PICK') || 'null'); } catch (e) { return null; }
}
/** Putaran yang belum selesai: {at, max, until} atau null. Tanpa membaca sheet. */
function _pickRound_(today) {
  var p = _plan_(), d = p && p.drop;
  if (!d || !d.at || !_planEnforced_(p) || today < d.at) return null;
  var max = _planLimit_(p, 'clients'), done = _pickDone_();
  if (!max || (done && done.at === d.at)) return null;
  return { at: d.at, max: max, until: _addDaysIso_(d.at, PICK_DAYS - 1) };
}

/** Murni: waktu (ms) dari 'd/m/yyyy', tanggal ISO, atau Date; 0 bila tidak terbaca. */
function _pickTime_(v) {
  if (v && typeof v.getTime === 'function') return v.getTime() || 0;
  var m = String(v == null ? '' : v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1]);
  return Date.parse(String(v || '')) || 0;
}
/**
 * Murni: id klien yang bisa dipilih, paling baru aktif dulu. Aktif = sesi selesai atau latihan tercatat terakhir; belum pernah
 * keduanya = tanggal data klien. Klien yang sedang cuti / sakit ikut (mereka kembali sendiri); nonaktif dan ditahan paket tidak.
 */
function _pickOrder_(members, schedules, holds, workouts, today, now) {
  var off = {}, last = {};
  (holds || []).forEach(function(x) { if (_holdCovers_(x, today) && (x.jenis === 'berhenti' || x.jenis === PICK_JENIS)) off[x.memberId] = x; });
  var seen = function(id, t) { if (t > 0 && t <= now && !(last[id] >= t)) last[id] = t; };
  (schedules || []).forEach(function(s) { if (String(s.status || '').toLowerCase() === 'completed') seen(String(s.memberId || '').trim(), _pickTime_(s.start)); });
  (workouts || []).forEach(function(r) { seen(String(r[1] || '').trim(), _pickTime_(_isoDateCell_(r[2]))); });
  var base = {};
  (members || []).forEach(function(r) { base[String(r[0] || '').trim()] = _pickTime_(r[12]) || _pickTime_(r[4]); });
  return _planActiveClients_(members, schedules, off).sort(function(a, b) {
    return (last[b] ? 1 : 0) - (last[a] ? 1 : 0) || (last[b] || base[b] || 0) - (last[a] || base[a] || 0) || (a < b ? -1 : 1);
  });
}
function _pickList_(today) {
  return _pickOrder_(_getMemberDataSheet_().getDataRange().getValues().slice(1), _getSchedulesAll_(), _holdRows_(),
    _sheetRowsMemo_('WorkoutSessions'), today, Date.now());
}

/** Untuk panel pemilik akun: {max, until, list: [id]} selama coach harus memilih, selain itu null. */
function _pickInfo_() {
  if (_scopeCoach_()) return null;
  var today = _todayWib_(), r = _pickRound_(today);
  if (!r) return null;
  var list = _pickList_(today);
  return list.length > r.max ? { max: r.max, until: r.until, list: list } : null;
}

/** Tahan semua di `list` yang tidak ada di `keep`, lalu tutup putaran. Di dalam lock. @return {number} yang ditahan */
function _pickApply_(round, list, keep, by, today) {
  var out = list.filter(function(id) { return keep.indexOf(id) === -1; });
  if (out.length) {
    var sheet = _holdSheet_(), now = new Date();
    out.forEach(function(id, i) {
      _appendRow_(sheet, ['HLD-' + now.getTime() + '-P' + i, id, PICK_JENIS, today, '', '', 'ok', by, now.toISOString(), '', '', '']);
    });
  }
  PropertiesService.getScriptProperties().setProperty('XNK_PICK', JSON.stringify({ at: round.at, by: by, on: today }));
  _bumpMember_('*');
  return out.length;
}

/** Pemilik akun: simpan pilihan (tepat sebanyak batas paket). Final sampai paket naik. */
function savePlanPick(token, ids) {
  requireAdmin_(token);
  return _bumpAfter_('*', _locked_(function() {
    var today = _todayWib_(), r = _pickRound_(today);
    if (!r) throw new Error('Pilihan sudah tersimpan atau tidak diperlukan lagi.');
    var list = _pickList_(today), keep = [];
    (Array.isArray(ids) ? ids : []).forEach(function(x) { x = String(x).trim(); if (keep.indexOf(x) === -1) keep.push(x); });
    if (keep.some(function(id) { return list.indexOf(id) === -1; })) throw new Error('Daftar klien sudah berubah. Buka lagi lalu pilih ulang.');
    if (keep.length !== Math.min(r.max, list.length)) throw new Error('Pilih ' + Math.min(r.max, list.length) + ' klien.');
    var n = _pickApply_(r, list, keep, 'coach', today);
    return { status: 'success', held: n };
  }));
}

/**
 * Dari runPushTick. Dalam 3 hari: push hari pertama dan hari terakhir (mulai 09:00). Sesudahnya: pilih otomatis, kecuali
 * bukti bayar sedang menunggu konfirmasi. @return {string} yang dikerjakan, '' = tidak ada.
 */
function runPlanPickJob_(today, hour) {
  var r = _pickRound_(today);
  if (!r) return '';
  var late = today > r.until;
  var req = typeof _planPayReq_ === 'function' ? _planPayReq_() : null;
  if (req && req.status === 'menunggu') return '';
  if (!late && (hour < 9 || (today !== r.at && today !== r.until))) return '';
  var key = r.at + '|' + (late ? 'auto' : today);
  if (!late && _alreadySent_('pilih-klien', key, '*')) return '';
  var list = _pickList_(today);
  if (list.length <= r.max) {
    if (late) PropertiesService.getScriptProperties().setProperty('XNK_PICK', JSON.stringify({ at: r.at, by: 'cukup', on: today }));
    return '';
  }
  var msg = { title: 'Pilih ' + r.max + ' klien yang tetap aktif', body: (today === r.until ? 'Hari ini terakhir.' : 'Sampai ' + _holdDay_(r.until) + '.') + ' Sesudah itu dipilih otomatis.' };
  if (late) {
    var n = _pickApply_(r, list, list.slice(0, r.max), 'otomatis', today);
    msg = { title: r.max + ' klien tetap aktif', body: n + ' klien ditahan karena batas paket. Data tetap aman.' };
  }
  _pushEvent_({ target: 'admin', kind: 'paket', slot: 'pilih|' + key, title: msg.title, body: msg.body, url: late ? '/?buka=dashboard' : '/?buka=pilih',
    at: 0, urgent: false, quiet: true, tag: 'pilih-klien' });
  _logReminder_('pilih-klien', key, '*', 'ok');
  return key;
}

/** Paket naik (dari hubPlan): semua yang ditahan karena paket aktif lagi mulai hari ini. @return {number} */
function _pickRelease_() {
  PropertiesService.getScriptProperties().deleteProperty('XNK_PICK');
  if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ClientHolds')) return 0;
  return _locked_(function() {
    var sheet = _holdSheet_(), today = _todayWib_(), n = 0;
    sheet.getDataRange().getValues().forEach(function(row, i) {
      var x = i ? _holdParse_([row])[0] : null;
      if (!x || x.jenis !== PICK_JENIS || x.status !== 'ok' || x.endedAt) return;
      _holdEndRow_(sheet, i + 1, x, today);
      n++;
    });
    return n;
  });
}

/** Hold karena paket yang sedang berlaku untuk klien ini, atau null. */
function _pickHeld_(memberId) {
  var id = String(memberId == null ? '' : memberId).trim(), today = _todayWib_();
  return id ? _holdRows_().filter(function(x) { return x.memberId === id && x.jenis === PICK_JENIS && _holdCovers_(x, today); })[0] || null : null;
}
function _pickAssertFree_(memberId) { if (_pickHeld_(memberId)) throw _planError_(PICK_MSG_HELD, 'plan_hold'); }
/** Coach mengubah / mengakhiri hold: yang karena paket tidak bisa; nonaktif → aktif lagi butuh tempat di paket. */
function _pickAssertEnd_(x) {
  if (x.jenis === PICK_JENIS) throw _planError_(PICK_MSG_HELD, 'plan_hold');
  var p = _plan_(), max = _planLimit_(p, 'clients'), today = _todayWib_();
  if (x.jenis !== 'berhenti' || !max || !_planEnforced_(p) || !_holdCovers_(x, today)) return;
  var holds = _holdRows_().filter(function(y) { return y.id !== x.id; });
  var ids = _planActiveClients_(_getMemberDataSheet_().getDataRange().getValues().slice(1), _getSchedulesAll_(), _holdMap_(holds, today));
  if (ids.indexOf(x.memberId) !== -1 && ids.length > max) throw _planError_(PLAN_MSG_CLIENTS, 'plan_clients');
}
