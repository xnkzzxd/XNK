// =============================================================================
// HapusAkun.gs — Fase V Wave 8 (T-3187, keputusan D107): hak klien atas datanya (UU PDP).
//   · Hapus akun: klien meminta di Saya → coach mengonfirmasi dalam 30 hari → data dan foto klien dihapus; angka
//     keuangan, log transaksi dan sesi yang sudah lewat tetap ada tanpa nama dan nomor (ID diganti ID hapus).
//   · Perbaikan data (Pasal 30/32): klien menulis apa yang salah → coach menjawab dalam 3×24 jam.
// Sheet DataRequests adalah satu-satunya catatan; sesudah dihapus barisnya hanya berisi ID hapus dan jumlah baris.
// Penghapusan sungguhan baru berjalan bila HAPUS_AKUN_LIVE = true (pemilik menyetujui penghapusan pertama, D107);
// sebelum itu konfirmasi coach disimpan sebagai "siap" dan tidak ada yang dihapus.
// Seluruh fitur mati sampai DATA_REQUESTS_ENABLED = true (aturan 5).
// docs/platform/HapusAkun.md.
// =============================================================================

const DATAREQ_HEADERS = ['ID', 'Member ID', 'Jenis', 'Status', 'Isi', 'Diminta Pada', 'Batas', 'Diputuskan Pada', 'Oleh', 'Ringkasan', 'Pengingat', 'File IDs'];
// Status: minta (menunggu coach) · siap (coach setuju, menunggu saklar pemilik) · selesai · batal (klien membatalkan).
const DATAREQ = {
  deleteDays: 30,             // D107: coach mengonfirmasi dalam 30 hari
  fixHours: 72,               // UU PDP Pasal 30/32: 3×24 jam
  remindDays: [7, 25],        // pengingat ke coach (hari ke-)
  ownerDay: 28,               // email ke pemilik sistem
  textMax: 500,
  throttleSec: 10,
  confirmWord: 'HAPUS'
};
const DATAREQ_GONE_NAME = 'Klien dihapus';

// Rencana per sheet. del = hapus baris milik klien; anon = kosongkan / ganti kolom (kunci = nama header, nilai:
// '' kosong, '#' = ID hapus, teks lain = teks itu); files = kolom berisi ID file yang ikut dibuang.
// Sheet yang tidak ada dilewati. Sheet baru berisi data klien harus masuk ke sini (tests/hapus-akun.test.js).
var HAPUS_PLAN = [
  { s: 'Progress', del: 'Member ID' },
  { s: 'ProgressPhotos', del: 'Member ID', files: 'File ID' },
  { s: 'WorkoutLog', del: 'Member ID' },
  { s: 'WorkoutSessions', del: 'Member ID' },
  { s: 'FoodLog', del: 'Member ID' },
  { s: 'FoodFeedback', del: 'Member ID' },
  { s: 'ExerciseNotes', del: 'Member ID' },
  { s: 'NutritionAdvice', del: 'Member ID' },
  { s: 'Assessments', del: 'Member ID' },
  { s: 'AsesmenGizi', del: 'Member ID' },
  { s: 'RencanaGizi', del: 'Member ID' },
  { s: 'TukarMenu', del: 'Member ID' },
  { s: 'TujuanHarian', del: 'Member ID' },
  { s: 'PaketGizi', del: 'Member ID' },
  { s: 'CekGizi', del: 'Member ID' },
  { s: 'KonsulGizi', del: 'Member ID' },
  { s: 'KomposisiTubuh', del: 'Member ID' },
  { s: 'LaporanAwal', del: 'Member ID' },
  { s: 'FitnessTests', del: 'Member ID' },
  { s: 'HealthScreening', del: 'Member ID' },
  { s: 'ProgramItems', del: 'Member ID' },
  { s: 'ProgramLog', del: 'Member ID' },
  { s: 'Tasks', del: 'Member ID' },
  { s: 'ClientHolds', del: 'Member ID' },
  { s: 'CoachRequests', del: 'Member ID' },
  { s: 'RenewalRequests', del: 'Member ID' },
  { s: 'SessionNotes', del: 'Member ID' },
  { s: 'PushSubs', del: 'Member ID', subs: true },
  { s: 'KabarKlien', del: 'Member ID' },
  { s: 'KabarLog', del: 'Member ID' },
  // Rating dan ulasan ikut dihapus seluruhnya (keputusan pemilik 2026-12-11): rata-rata bintang dan jumlah ulasan coach bisa turun.
  { s: 'SessionRatings', del: 'Member ID' },
  { s: 'PackageEvaluations', del: 'Member ID' },
  // Angka keuangan dan riwayat transaksi tetap, tanpa nama dan catatan.
  { s: 'Members', anon: { 'Member ID': '#', 'Catatan': '' } },
  { s: 'Tagihan', anon: { 'Member ID': '#', 'Nama Klien': DATAREQ_GONE_NAME, 'Catatan': '' } },
  { s: 'BuktiBayar', del: 'Member ID', files: 'Bukti File ID' },
  { s: 'Pembayaran', anon: { 'Member ID': '#', 'Catatan': '', 'Bukti File ID': '' }, files: 'Bukti File ID' },
  // Jadwal: sesi yang sudah lewat tetap (hitungan coach), sesi mendatang dihapus.
  { s: 'Schedules', anon: { 'Member ID': '#', 'Nama Member': DATAREQ_GONE_NAME, 'No WA': '', 'Catatan': '' }, futureDel: 'Waktu Mulai' },
  { s: 'ClassGroups', group: true },
  { s: 'DataRequests', anon: { 'Member ID': '#', 'Isi': '' } }
];
// Sheet yang memang tidak berisi data milik satu klien (atau dibersihkan sendiri), supaya tes tahu semuanya sudah ditimbang.
var HAPUS_SKIP = ['MemberData', 'AhliGizi', 'TemplateMenu', 'MakananGizi', 'Coaches', 'CoachAvailability', 'CoachTimeOff', 'Content', 'ExerciseAlias', 'GymExercises',
  'KategoriKeuangan', 'MealTips', 'PesanVariasi', 'PriceList', 'TaskTemplates', 'Pengeluaran', 'PengeluaranRutin', 'ReminderLog', 'Idem', 'Logs', 'PushOutbox', 'NotifLog', 'KalenderSibuk'];

function _dataReqSheet_() { return getOrCreateSheet_('DataRequests', DATAREQ_HEADERS); }

/** Fitur menyala? Mati bawaan (aturan 5). */
function _dataReqEnabled_() {
  return String(PropertiesService.getScriptProperties().getProperty('DATA_REQUESTS_ENABLED') || '') === 'true';
}
/** Penghapusan sungguhan boleh berjalan? Mati sampai pemilik menyetujui penghapusan pertama (D107). */
function _hapusLive_() {
  return String(PropertiesService.getScriptProperties().getProperty('HAPUS_AKUN_LIVE') || '') === 'true';
}

/** Murni: baris sheet (tanpa header) → daftar permintaan. */
function _dataReqParse_(rows) {
  return (rows || []).filter(function(r) { return r && r[0]; }).map(function(r) {
    return {
      id: String(r[0]), memberId: String(r[1] || '').trim(), jenis: String(r[2] || '').trim(), status: String(r[3] || '').trim(),
      isi: String(r[4] == null ? '' : r[4]), at: _dataReqIso_(r[5]), due: _dataReqIso_(r[6]), decidedAt: _dataReqIso_(r[7]),
      by: String(r[8] || ''), summary: String(r[9] || ''), reminded: String(r[10] || ''), files: String(r[11] || '')
    };
  });
}
function _dataReqIso_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString();
  return String(v == null ? '' : v);
}
function _dataReqRows_() { return _dataReqParse_(_dataReqSheet_().getDataRange().getValues().slice(1)); }

/** Murni: sisa waktu sampai batas. { hours, days, late }. */
function _dataReqLeft_(due, nowMs) {
  const ms = Date.parse(due) - nowMs;
  if (isNaN(ms)) return { hours: 0, days: 0, late: false };
  const hours = Math.ceil(ms / 3600000);
  return { hours: hours, days: Math.ceil(ms / 86400000), late: ms < 0 };
}

/** Murni: bentuk yang dikirim ke panel (tanpa isi perbaikan kecuali withText). */
function _dataReqOut_(r, nowMs, name, withText) {
  const left = _dataReqLeft_(r.due, nowMs);
  const out = { id: r.id, memberId: r.memberId, jenis: r.jenis, status: r.status, at: r.at, due: r.due, hoursLeft: left.hours, daysLeft: left.days, late: left.late };
  if (name != null) out.name = name;
  if (withText) out.isi = r.isi;
  return out;
}

/** Permintaan yang masih terbuka (minta/siap), untuk bootstrap panel. Coach hanya melihat kliennya. */
function _dataReqForAdmin_() {
  if (!_dataReqEnabled_()) return null;
  const now = Date.now();
  const names = {};
  _scopeMembers_(_getMembersAll_()).forEach(function(m) { names[String(m.id)] = String(m.name || '').trim().split(/\s+/)[0] || 'Klien'; });
  return {
    live: _hapusLive_(),
    items: _dataReqRows_().filter(function(r) { return (r.status === 'minta' || r.status === 'siap') && names[r.memberId] != null; })
      .map(function(r) { return _dataReqOut_(r, now, names[r.memberId], true); })
  };
}

/** Status permintaan milik klien ini, untuk portal (null bila fitur mati). */
function _dataReqForMember_(memberId) {
  if (!_dataReqEnabled_()) return null;
  const id = String(memberId).trim(), now = Date.now();
  const mine = _dataReqRows_().filter(function(r) { return r.memberId === id && (r.status === 'minta' || r.status === 'siap'); });
  const del = mine.filter(function(r) { return r.jenis === 'hapus'; })[0];
  const fix = mine.filter(function(r) { return r.jenis === 'perbaiki'; })[0];
  return { on: true, hapus: del ? _dataReqOut_(del, now, null, false) : null, perbaiki: fix ? _dataReqOut_(fix, now, null, true) : null };
}

function _dataReqNeedOn_() {
  if (!_dataReqEnabled_()) throw new Error('Fitur ini belum dinyalakan.');
}

function _dataReqNotify_(row, text) {
  try { kirimNotifTelegram_(text, { memberId: String(row[0]).trim(), type: 'data', url: _notifUrl_('dashboard') }); } catch (e) { Logger.log('Notif permintaan data gagal: ' + e); }
}

// ── Klien ──────────────────────────────────────────────────────────────────

/**
 * Klien meminta akunnya dihapus. confirmWord harus "HAPUS" (diketik di layar). Satu permintaan terbuka per klien.
 * @returns {{status, dataReq}}
 */
function requestMyDeletion(memberToken, confirmWord) {
  const row = requireMember_(memberToken).row;
  _dataReqNeedOn_();
  const id = String(row[0]).trim();
  if (String(confirmWord == null ? '' : confirmWord).trim().toUpperCase() !== DATAREQ.confirmWord) throw new Error('Ketik HAPUS untuk melanjutkan.');
  if (!_throttle_('datareq_' + id, DATAREQ.throttleSec)) throw new Error('Tunggu sebentar sebelum mengirim lagi.');
  const now = new Date();
  _locked_(function() {
    const sheet = _dataReqSheet_();
    const all = _dataReqParse_(sheet.getDataRange().getValues().slice(1));
    if (all.some(function(r) { return r.memberId === id && r.jenis === 'hapus' && (r.status === 'minta' || r.status === 'siap'); })) return;
    const rid = 'DRQ-' + now.getTime() + '-' + Math.floor(Math.random() * 1000);
    const due = new Date(now.getTime() + DATAREQ.deleteDays * 86400000).toISOString();
    _appendRow_(sheet, [rid, id, 'hapus', 'minta', '', now.toISOString(), due, '', 'klien', '', '', '']);
  });
  const first = String(row[1] || '').trim().split(/\s+/)[0] || 'Klien';
  _dataReqNotify_(row, '🗑️ <b>MINTA HAPUS AKUN</b>\n\n👤 <b>Klien:</b> ' + escapeHtmlTelegram(first) +
    '\n\nKonfirmasi dalam ' + DATAREQ.deleteDays + ' hari di panel: Dashboard → Permintaan data.');
  _bumpMember_(id);
  return { status: 'success', dataReq: _dataReqForMember_(id) };
}

/** Klien membatalkan permintaan hapus akun yang belum dijalankan. */
function cancelMyDeletion(memberToken) {
  const row = requireMember_(memberToken).row;
  _dataReqNeedOn_();
  const id = String(row[0]).trim();
  _locked_(function() {
    const sheet = _dataReqSheet_(), data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const st = String(data[i][3]).trim();
      if (String(data[i][1]).trim() === id && String(data[i][2]).trim() === 'hapus' && (st === 'minta' || st === 'siap')) {
        sheet.getRange(i + 1, 4, 1, 6).setValues([['batal', data[i][4], data[i][5], data[i][6], new Date().toISOString(), 'klien']]);
      }
    }
  });
  const first = String(row[1] || '').trim().split(/\s+/)[0] || 'Klien';
  _dataReqNotify_(row, '↩️ ' + escapeHtmlTelegram(first) + ' membatalkan permintaan hapus akun.');
  _bumpMember_(id);
  return { status: 'success', dataReq: _dataReqForMember_(id) };
}

/** Klien meminta data yang salah diperbaiki (UU PDP Pasal 30). Coach menjawab dalam 3×24 jam. */
function requestMyDataFix(memberToken, text) {
  const row = requireMember_(memberToken).row;
  _dataReqNeedOn_();
  const id = String(row[0]).trim();
  const isi = String(text == null ? '' : text).trim();
  if (isi.length < 5) throw new Error('Tulis data apa yang perlu diperbaiki.');
  if (isi.length > DATAREQ.textMax) throw new Error('Maksimal ' + DATAREQ.textMax + ' karakter.');
  if (!_throttle_('datafix_' + id, DATAREQ.throttleSec)) throw new Error('Tunggu sebentar sebelum mengirim lagi.');
  const now = new Date();
  _locked_(function() {
    const sheet = _dataReqSheet_();
    const all = _dataReqParse_(sheet.getDataRange().getValues().slice(1));
    if (all.some(function(r) { return r.memberId === id && r.jenis === 'perbaiki' && r.status === 'minta'; })) throw new Error('Masih ada permintaan perbaikan yang menunggu jawaban coach.');
    const rid = 'DRQ-' + now.getTime() + '-' + Math.floor(Math.random() * 1000);
    const due = new Date(now.getTime() + DATAREQ.fixHours * 3600000).toISOString();
    _appendRow_(sheet, [rid, id, 'perbaiki', 'minta', isi, now.toISOString(), due, '', 'klien', '', '', '']);
  });
  const first = String(row[1] || '').trim().split(/\s+/)[0] || 'Klien';
  // Isi permintaan tidak ikut (bisa berisi data pribadi); coach membacanya di panel.
  _dataReqNotify_(row, '✏️ <b>MINTA PERBAIKAN DATA</b>\n\n👤 <b>Klien:</b> ' + escapeHtmlTelegram(first) +
    '\n\nJawab dalam 3×24 jam di panel: Dashboard → Permintaan data.');
  _bumpMember_(id);
  return { status: 'success', dataReq: _dataReqForMember_(id) };
}

// ── Salinan data milik klien (UU PDP Pasal 7: hak akses) ───────────────────

// Kolom yang tidak ikut salinan: kunci login, catatan kerja pribadi coach, ID berkas di Drive. Sheet yang tidak ikut:
// kunci perangkat (PushSubs), grup kelas (berisi klien lain), foto progres (berkasnya ada di Progres → Foto).
var SALINAN_OMIT = {
  MemberData: ['Kunci Link', 'Catatan Privat', 'Perhatian', 'Perhatian Ditunda'],
  SessionNotes: ['RPE', 'Catatan Pribadi'],
  AsesmenGizi: ['Catatan Privat'],
  Pembayaran: ['Bukti File ID'],
  DataRequests: ['File IDs'],
  ProgressPhotos: ['File ID']
};
var SALINAN_SKIP = ['PushSubs', 'ClassGroups'];
var SALINAN_MAX_ROWS = 20000;

/** Murni: baris milik klien `id` dari satu sheet (header + baris), tanpa kolom di `omit`. */
function _salinanRows_(data, id, memberCol, omit) {
  if (!data || !data.length) return null;
  const head = data[0].map(function(h) { return String(h).trim(); });
  const mc = head.indexOf(memberCol || 'Member ID');
  if (mc < 0) return null;
  const keep = head.map(function(hd, i) { return (omit || []).indexOf(hd) < 0 && hd !== '' ? i : -1; }).filter(function(i) { return i >= 0; });
  const out = [keep.map(function(i) { return head[i]; })];
  for (let r = 1; r < data.length; r++) {
    if (String(data[r][mc] == null ? '' : data[r][mc]).trim() !== id) continue;
    out.push(keep.map(function(i) { return String(data[r][i] == null ? '' : data[r][i]); }));
  }
  return out.length > 1 ? out : null;
}

/**
 * Klien: salinan semua data miliknya, satu panggilan, untuk berkas .xlsx yang dirakit di browser (bagian 33).
 * Hanya membaca. Nilai = teks tampilan sel (tanpa objek Date).
 * @returns {{at: string, name: string, sheets: Array<{name: string, rows: string[][]}>}}
 */
function exportMyOwnData(memberToken) {
  const row = requireMember_(memberToken).row;
  _dataReqNeedOn_();
  const id = String(row[0]).trim();
  if (!_throttle_('salinan_' + id, 20)) throw new Error('Tunggu sebentar sebelum mengunduh lagi.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const plan = [{ s: 'MemberData', col: 'ID' }].concat(HAPUS_PLAN.filter(function(p) { return !p.group && SALINAN_SKIP.indexOf(p.s) < 0; })
    .map(function(p) { return { s: p.s, col: p.del || 'Member ID' }; }));
  const sheets = [];
  let total = 0;
  plan.forEach(function(p) {
    const sh = ss.getSheetByName(p.s);
    if (!sh || sh.getLastRow() < 2 || total >= SALINAN_MAX_ROWS) return;
    const rows = _salinanRows_(sh.getDataRange().getDisplayValues(), id, p.col, SALINAN_OMIT[p.s]);
    if (!rows) return;
    const cut = rows.slice(0, 1 + Math.max(0, SALINAN_MAX_ROWS - total));
    total += cut.length - 1;
    sheets.push({ name: p.s, rows: cut });
  });
  return { at: new Date().toISOString(), name: String(row[1] || '').trim().split(/\s+/)[0] || 'Klien', sheets: sheets };
}

// ── Coach / pemilik ────────────────────────────────────────────────────────

/** Coach: perbaikan data sudah dikerjakan. */
function closeDataRequest(token, memberId, requestId) {
  requireAdmin_(token);
  const id = String(memberId).trim(), rid = String(requestId).trim();
  _locked_(function() {
    const sheet = _dataReqSheet_(), data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== rid || String(data[i][1]).trim() !== id) continue;
      if (String(data[i][2]).trim() !== 'perbaiki') throw new Error('Permintaan hapus akun diselesaikan lewat Hapus sekarang.');
      if (String(data[i][3]).trim() !== 'minta') return;
      sheet.getRange(i + 1, 4).setValue('selesai');
      sheet.getRange(i + 1, 8, 1, 2).setValues([[new Date().toISOString(), _adminWho_()]]);
      return;
    }
    throw new Error('Permintaan tidak ditemukan.');
  });
  _bumpMember_(id);
  return { status: 'success', dataRequests: _dataReqForAdmin_() };
}

function _adminWho_() { const c = _scopeCoach_(); return c ? 'coach:' + c : 'pemilik'; }

/** Coach: apa yang akan dihapus / disamarkan untuk klien ini (tanpa menulis apa pun). */
function previewMemberDeletion(token, memberId) {
  requireAdmin_(token);
  _dataReqNeedOn_();
  const r = _hapusRun_(memberId, { apply: false });
  return { status: 'success', live: _hapusLive_(), counts: r.counts, files: r.files.length, name: r.name };
}

/**
 * Coach mengonfirmasi permintaan hapus akun klien. Saat HAPUS_AKUN_LIVE belum menyala, permintaan menjadi "siap"
 * (menunggu pemilik) dan tidak ada yang dihapus. Hanya untuk klien yang sudah meminta sendiri.
 */
function confirmMemberDeletion(token, memberId) {
  requireAdmin_(token);
  _dataReqNeedOn_();
  const id = String(memberId).trim();
  const req = _dataReqRows_().filter(function(r) { return r.memberId === id && r.jenis === 'hapus' && (r.status === 'minta' || r.status === 'siap'); })[0];
  if (!req) throw new Error('Klien ini belum meminta hapus akun.');
  if (!_hapusLive_()) {
    _dataReqSet_(req.id, { status: 'siap', decidedAt: new Date().toISOString(), by: _adminWho_() });
    _bumpMember_(id);
    return { status: 'held', dataRequests: _dataReqForAdmin_() };
  }
  const res = _hapusExecute_(id, req.id, _adminWho_());
  return { status: 'success', deleted: true, counts: res.counts, dataRequests: _dataReqForAdmin_() };
}

/** Ubah kolom satu baris DataRequests (di bawah lock). */
function _dataReqSet_(rid, f) {
  _locked_(function() {
    const sheet = _dataReqSheet_(), data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== String(rid)) continue;
      const row = data[i].slice();
      while (row.length < DATAREQ_HEADERS.length) row.push('');
      if (f.status != null) row[3] = f.status;
      if (f.decidedAt != null) row[7] = f.decidedAt;
      if (f.by != null) row[8] = f.by;
      if (f.summary != null) row[9] = f.summary;
      if (f.reminded != null) row[10] = f.reminded;
      if (f.files != null) row[11] = f.files;
      sheet.getRange(i + 1, 1, 1, DATAREQ_HEADERS.length).setValues([row.slice(0, DATAREQ_HEADERS.length)]);
      return;
    }
  });
}

/** Jalankan penghapusan dan tandai permintaan selesai. */
function _hapusExecute_(memberId, rid, by) {
  const res = _hapusRun_(memberId, { apply: true, requestId: rid });
  _dataReqSet_(rid, { status: 'selesai', decidedAt: new Date().toISOString(), by: by, summary: JSON.stringify(res.counts), files: res.files.join(',') });
  _bumpMember_('*');
  _bustSlots_();
  _bustShared_();
  try { kirimNotifTelegram_('🗑️ <b>AKUN KLIEN DIHAPUS</b>\n\nData dan foto klien sudah dihapus. Angka keuangan tetap ada tanpa nama.', { email: false, type: 'data' }); } catch (e) { Logger.log('Notif hapus gagal: ' + e); }
  return res;
}

// ── Mesin hapus ────────────────────────────────────────────────────────────

/** Murni: ID hapus untuk baris yang tetap disimpan. Tidak bisa ditelusuri balik ke ID klien. */
function _hapusTombId_(nowMs) {
  return 'HAPUS-' + Number(nowMs).toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
}

/** Murni: ID file dari URL foto profil milik sistem ('' bila bukan file kita). */
function _hapusPhotoId_(url, publicBase) {
  const s = String(url || '');
  let m = /^https:\/\/lh3\.googleusercontent\.com\/d\/([A-Za-z0-9_-]+)$/.exec(s);
  if (m) return m[1];
  if (publicBase && s.indexOf(publicBase) === 0 && /^[A-Za-z0-9_-]+$/.test(s.slice(publicBase.length))) return s.slice(publicBase.length);
  return '';
}

/** Murni: kelompokkan nomor baris (1-based, urut naik) jadi rentang {start, count}, dari bawah ke atas. */
function _hapusRuns_(rowNums) {
  const runs = [];
  rowNums.slice().sort(function(a, b) { return a - b; }).forEach(function(n) {
    const last = runs[runs.length - 1];
    if (last && last.start + last.count === n) last.count++;
    else runs.push({ start: n, count: 1 });
  });
  return runs.reverse();
}

/**
 * Hapus / samarkan semua data satu klien menurut HAPUS_PLAN. apply=false hanya menghitung.
 * @returns {{counts: Object<string, {del:number, anon:number}>, files: string[], name: string}}
 */
function _hapusRun_(memberId, opts) {
  const o = opts || {};
  const id = String(memberId == null ? '' : memberId).trim();
  if (!id) throw new Error('Klien tidak ditemukan.');
  const run = function() {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const found = _findMemberRow_(function(row) { return String(row[0]).trim() === id; });
    if (!found) throw new Error('Klien tidak ditemukan.');
    const name = String(found.row[1] || '').trim().split(/\s+/)[0] || 'Klien';
    const tomb = _hapusTombId_(Date.now());
    const nowMs = Date.now();
    const counts = {}, files = [];
    const base = typeof DriveApp.getPublicBase === 'function' ? String(DriveApp.getPublicBase() || '') : '';
    const photo = _hapusPhotoId_(found.row[5], base);
    if (photo) files.push(photo);
    let subIds = [];

    HAPUS_PLAN.forEach(function(p) {
      const sh = ss.getSheetByName(p.s);
      if (!sh || sh.getLastRow() < 2) return;
      const data = sh.getDataRange().getValues();
      const head = data[0].map(function(h) { return String(h).trim(); });
      const col = function(name) { return head.indexOf(name); };
      const c = { del: 0, anon: 0 };
      const delRows = [], anonRows = [];

      if (p.group) {
        const gMem = col('Anggota'), gBy = col('Pembuat Member ID');
        for (let i = 1; i < data.length; i++) {
          const list = String(data[i][gMem] || '').split(',').map(function(x) { return x.trim(); }).filter(String);
          const inList = list.indexOf(id) >= 0, isBy = String(data[i][gBy] || '').trim() === id;
          if (!inList && !isBy) continue;
          const row = data[i].slice();
          row[gMem] = list.filter(function(x) { return x !== id; }).join(',');
          if (isBy) row[gBy] = tomb;
          anonRows.push({ n: i + 1, row: row });
        }
      } else {
        const mc = col(p.del || 'Member ID');
        if (mc < 0) return;
        const fc = p.files ? col(p.files) : -1;
        const sc = p.futureDel ? col(p.futureDel) : -1;
        for (let i = 1; i < data.length; i++) {
          if (String(data[i][mc] || '').trim() !== id) continue;
          if (fc >= 0 && String(data[i][fc] || '').trim()) files.push(String(data[i][fc]).trim());
          if (p.subs) subIds.push(String(data[i][0] || '').trim());
          let del = !!p.del;
          if (sc >= 0) { const t = new Date(data[i][sc]).getTime(); del = !(t < nowMs); }   // sesi mendatang (atau tanggal rusak) dihapus
          if (del) { delRows.push(i + 1); continue; }
          const row = data[i].slice();
          Object.keys(p.anon || {}).forEach(function(k) {
            const ci = col(k);
            if (ci < 0) return;
            const v = p.anon[k];
            row[ci] = v === '#' ? tomb : v;
          });
          anonRows.push({ n: i + 1, row: row });
        }
      }
      c.del = delRows.length;
      c.anon = anonRows.length;
      if (c.del || c.anon) counts[p.s] = c;
      if (!o.apply) return;
      anonRows.forEach(function(a) {
        const row = a.row.slice();
        while (row.length < head.length) row.push('');
        sh.getRange(a.n, 1, 1, head.length).setValues([row.slice(0, head.length)]);
      });
      _hapusRuns_(delRows).forEach(function(r) { sh.deleteRows(r.start, r.count); });
    });

    // Antrean push untuk perangkat klien ini.
    if (subIds.length) {
      const po = ss.getSheetByName('PushOutbox');
      if (po && po.getLastRow() >= 2) {
        const pd = po.getDataRange().getValues(), si = pd[0].map(String).indexOf('Sub ID'), rows = [];
        for (let i = 1; i < pd.length; i++) if (subIds.indexOf(String(pd[i][si] || '').trim()) >= 0) rows.push(i + 1);
        if (rows.length) counts.PushOutbox = { del: rows.length, anon: 0 };
        if (o.apply) _hapusRuns_(rows).forEach(function(r) { po.deleteRows(r.start, r.count); });
      }
    }
    counts.MemberData = { del: 1, anon: 0 };
    if (o.apply) {
      found.sheet.deleteRow(found.rowNum);
      files.forEach(function(f) { try { DriveApp.getFileById(f).setTrashed(true); } catch (e) { Logger.log('File sudah tidak ada: ' + e); } });
    }
    return { counts: counts, files: files, name: name };
  };
  return o.apply ? _locked_(run) : run();
}

// ── Harian (dari runReminderTick, 04:00 WIB): pengingat ke coach, email pemilik, hapus otomatis hari ke-30 ──

/**
 * Murni: langkah yang jatuh tempo untuk satu permintaan hapus: 'h7' | 'h25' | 'h28' | 'hapus' | ''.
 * Hanya langkah tertinggi yang jatuh tempo; langkah yang terlewat tidak dikirim belakangan (_dataReqMarks_).
 */
function _dataReqDueStep_(r, nowMs) {
  if (r.jenis !== 'hapus' || (r.status !== 'minta' && r.status !== 'siap')) return '';
  const day = Math.floor((nowMs - Date.parse(r.at)) / 86400000);
  if (isNaN(day)) return '';
  if (day >= DATAREQ.deleteDays) return 'hapus';
  const sent = r.reminded.split(',').filter(String);
  const steps = DATAREQ.remindDays.map(function(d) { return { d: d, k: 'h' + d }; }).concat([{ d: DATAREQ.ownerDay, k: 'h28' }]);
  const due = steps.filter(function(x) { return day >= x.d; }).pop();
  return due && sent.indexOf(due.k) < 0 ? due.k : '';
}
/** Murni: kolom Pengingat sesudah langkah `step` (langkah lebih awal ikut ditandai). */
function _dataReqMarks_(reminded, step) {
  const sent = String(reminded || '').split(',').filter(String);
  const n = Number(String(step).slice(1));
  DATAREQ.remindDays.concat([DATAREQ.ownerDay]).forEach(function(d) { if (d <= n && sent.indexOf('h' + d) < 0) sent.push('h' + d); });
  return sent.join(',');
}

function runDataRequestJob_(ctx) {
  if (!_dataReqEnabled_()) return true;
  const nowMs = ctx && ctx.now ? new Date(ctx.now).getTime() : Date.now();
  const names = {};
  _memberValues_().data.slice(1).forEach(function(r) { names[String(r[0]).trim()] = String(r[1] || '').trim().split(/\s+/)[0] || 'Klien'; });
  let ok = true;
  _dataReqRows_().forEach(function(r) {
    const step = _dataReqDueStep_(r, nowMs);
    if (!step || names[r.memberId] == null) return;
    const first = escapeHtmlTelegram(names[r.memberId]);
    try {
      if (step === 'hapus') {
        if (!_hapusLive_()) {
          if (r.reminded.indexOf('h30') < 0) {
            _dataReqOwnerMail_('Hapus akun ' + names[r.memberId] + ': sudah 30 hari', 'Permintaan hapus akun ' + names[r.memberId] +
              ' sudah 30 hari. Penghapusan masih menunggu persetujuan pemilik (HAPUS_AKUN_LIVE).');
            _dataReqSet_(r.id, { reminded: (r.reminded ? r.reminded + ',' : '') + 'h30' });
          }
          return;
        }
        _hapusExecute_(r.memberId, r.id, 'otomatis-30-hari');
        return;
      }
      if (step === 'h28') {
        _dataReqOwnerMail_('Hapus akun ' + names[r.memberId] + ': 2 hari lagi', 'Klien ' + names[r.memberId] +
          ' meminta hapus akun 28 hari lalu. Data akan dihapus otomatis dalam 2 hari bila coach belum mengonfirmasi.');
      } else {
        kirimNotifTelegram_('⏳ <b>Hapus akun ' + first + '</b> masih menunggu konfirmasi. Sisa ' +
          (DATAREQ.deleteDays - Number(step.slice(1))) + ' hari. Dashboard → Permintaan data.', { memberId: r.memberId, type: 'data', url: _notifUrl_('dashboard') });
      }
      _dataReqSet_(r.id, { reminded: _dataReqMarks_(r.reminded, step) });
    } catch (e) { ok = false; Logger.log('Permintaan data ' + r.id + ' gagal: ' + e); }
  });
  return ok;
}

/** Email ke pemilik sistem ini (selalu, tidak tergantung saklar email pengingat). */
function _dataReqOwnerMail_(subject, body) {
  const to = _notifEmailRecipient_();
  if (!to) return false;
  return _mailSend_({ to: to, subject: 'Permintaan data · ' + subject, body: body + '\n\nBuka panel: Dashboard → Permintaan data.' });
}
