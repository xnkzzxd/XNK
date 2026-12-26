// =============================================================================
// GantiCoach.gs — coach tetap klien (pemilik, 25 Des 2026: "clients cannot change coach whenever they like").
// Dua coach aktif atau lebih: klien yang sudah punya coach (MemberData K, coach masih aktif) hanya bisa booking dan
// membuat seri dengan coach itu. Jam kosong coach lain tetap terlihat. Perpanjang boleh dengan coach lain: coach baru
// berlaku saat permintaan perpanjang disetujui, dan yang mengganti coach hanya bisa dijawab pemilik. Klien tanpa coach memilih sekali; pilihan booking pertamanya
// menjadi coachnya. Ganti coach = permintaan (sheet CoachRequests) yang dijawab pemilik: menyetujui memakai lembar
// "Pindah coach" (setMemberCoach menutup permintaannya), menolak lewat rejectCoachChange.
// Alasan klien hanya untuk pemilik: tidak pernah ke push, Telegram, email, lonceng, atau login coach.
// =============================================================================

const COACHREQ_HEADERS = ['ID', 'Member ID', 'Coach Lama', 'Coach Baru', 'Alasan', 'Status', 'Dibuat Pada', 'Diputuskan Pada'];
const COACHREQ = { reasonMax: 200, throttleSec: 20, showDays: 7 };
// Status: minta · ok (pemilik memindahkan klien) · tolak · batal (dibatalkan klien).

function _coachReqSheet_() { return getOrCreateSheet_('CoachRequests', COACHREQ_HEADERS); }
function _coachReqParse_(r) {
  return { id: String(r[0]), memberId: String(r[1] || '').trim(), from: String(r[2] || '').trim(), to: String(r[3] || '').trim(),
    reason: String(r[4] == null ? '' : r[4]), status: String(r[5] || '').trim(), at: String(r[6] || ''), decidedAt: String(r[7] || '') };
}
/** Semua permintaan; sheet belum ada = kosong (tidak dibuat saat membaca). */
function _coachReqRows_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CoachRequests');
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getDataRange().getValues().slice(1).filter(function(r) { return r[0]; }).map(_coachReqParse_);
}

/** Coach tetap klien dari baris MemberData: {id, name}, atau null (mode solo, belum punya coach, atau coachnya tidak aktif lagi). */
function _ownCoach_(row) {
  const active = _activeCoaches_();
  if (active.length < 2) return null;
  const id = String(row[10] == null ? '' : row[10]).trim();
  return id ? (active.find(function(c) { return String(c.id) === id; }) || null) : null;
}

/** Coach untuk aksi klien yang sedang login: selalu coach tetapnya. Belum punya coach = wajib pilih (seperti pendaftaran). */
function _memberCoachPick_(row, coachId) {
  const own = _ownCoach_(row);
  if (!own) return _requireClientCoach_(coachId);
  const id = String(coachId == null ? '' : coachId).trim();
  if (id && id !== String(own.id)) {
    throw new Error('Satu paket untuk satu coach. Coach Kakak: ' + own.name + '. Untuk ganti coach, kirim permintaan dulu.');
  }
  return String(own.id);
}

/** Coach yang dipakai saat permintaan perpanjang disetujui: pilihan klien selama coachnya masih aktif, kalau tidak coach sekarang. */
function _renewalCoachId_(req, row) {
  const id = String(req.coachId || '').trim();
  if (id && _activeCoaches_().some(function(c) { return String(c.id) === id; })) return id;
  return String(row[10] || '').trim() || id;
}
/** true = menyetujui permintaan perpanjang ini akan mengganti coach tetap klien. */
function _renewalSwaps_(req) {
  const found = _findMemberRow_(function(r) { return String(r[0]).trim() === req.memberId; });
  const own = found && _ownCoach_(found.row);
  return !!own && _renewalCoachId_(req, found.row) !== String(own.id);
}
/** Pemilik memindahkan klien: permintaan perpanjang yang menunggu dengan coach lamanya ikut coach baru. Dipanggil di dalam lock. from = { memberId: coachLama }. */
function _renewalFollowCoach_(from, coachId) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('RenewalRequests');
  if (!sh || sh.getLastRow() < 2) return;
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const old = from[String(data[i][1]).trim()], cur = String(data[i][7] == null ? '' : data[i][7]).trim();
    if (String(data[i][3]) === 'menunggu' && old && cur === old) sh.getRange(i + 1, 8).setValue(coachId);
  }
}

/** Klien tanpa coach (aktif) yang baru booking: coach pilihannya menjadi coach tetapnya. Dipanggil di dalam lock, sesudah sesi ditulis. */
function _keepFirstCoach_(member, coach) {
  if (!coach || !coach.id || _activeCoaches_().length < 2 || _ownCoach_(member.row)) return;
  member.sheet.getRange(member.rowNum, 11, 1, 2).setValues([[coach.id, coach.name]]);
}

/** Bootstrap portal: permintaan yang menunggu, atau yang ditolak dalam 7 hari terakhir. null = tidak ada. */
function _coachReqForMember_(row) {
  const id = String(row[0]).trim(), own = String(row[10] || '').trim();
  const cut = new Date(Date.now() - COACHREQ.showDays * 864e5).toISOString();
  const last = _coachReqRows_().filter(function(q) { return q.memberId === id; }).pop();
  if (!last || last.to === own) return null;
  if (last.status !== 'minta' && !(last.status === 'tolak' && last.decidedAt >= cut)) return null;
  return { id: last.id, status: last.status, coachId: last.to };
}

/** Bootstrap panel, pemilik saja: permintaan yang menunggu (klien masih ada dan belum berada di coach yang diminta). */
function _coachReqForAdmin_(members) {
  if (_scopeCoach_()) return [];
  const byId = {};
  (members || []).forEach(function(m) { byId[String(m.id)] = m; });
  return _coachReqRows_().filter(function(q) {
    const m = byId[q.memberId];
    return q.status === 'minta' && m && String(m.preferredCoachId || '') !== q.to;
  }).map(function(q) { return { id: q.id, memberId: q.memberId, coachId: q.to, reason: q.reason, at: q.at }; });
}

/** Klien: minta ganti coach. Satu permintaan terbuka per klien. */
function requestMyCoachChange(memberToken, coachId, reason) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim(), to = String(coachId == null ? '' : coachId).trim();
  const own = _ownCoach_(row);
  if (!own) throw new Error('Belum ada coach tetap. Pilih coach saat booking.');
  const coach = _activeCoaches_().find(function(c) { return String(c.id) === to; });
  if (!coach) throw new Error('Coach tidak ditemukan atau sedang tidak aktif. Pilih coach lain.');
  if (to === String(own.id)) throw new Error('Ini sudah coach Kakak.');
  const why = String(reason == null ? '' : reason).trim().slice(0, COACHREQ.reasonMax);
  if (!_throttle_('coachreq_' + id, COACHREQ.throttleSec)) throw new Error('Tunggu sebentar sebelum mengirim lagi.');
  const rid = _locked_(function() {
    const sheet = _coachReqSheet_();
    if (_coachReqRows_().some(function(q) { return q.memberId === id && q.status === 'minta' && q.to !== String(own.id); })) {
      throw new Error('Masih ada permintaan ganti coach yang menunggu jawaban.');
    }
    const nid = 'GCR-' + new Date().getTime() + '-' + Math.floor(Math.random() * 1000);
    _appendRow_(sheet, [nid, id, String(own.id), to, why, 'minta', new Date().toISOString(), '']);
    return nid;
  });
  const first = _notifFirst_(row[1]);
  try {
    // Tanpa memberId: hanya untuk pemilik, tidak masuk lonceng coach klien ini. Alasan tidak ikut.
    kirimNotifTelegram_('🔄 <b>MINTA GANTI COACH</b>\n\n👤 <b>Klien:</b> ' + escapeHtmlTelegram(first) + '\n🏋️ ' + escapeHtmlTelegram(own.name + ' ke ' + coach.name) +
      '\n\nSetujui atau tolak di panel: Dashboard → Minta ganti coach.', { type: 'ganti-coach', slot: rid,
      url: '/?buka=dashboard', push: { title: first + ' minta ganti coach', body: own.name + ' ke ' + coach.name + '.' } });
  } catch (e) { Logger.log('Notif ganti coach gagal: ' + e); }
  _bumpMember_(id);
  return { status: 'success', request: _coachReqForMember_(row) };
}

/** Klien: batalkan permintaan yang belum dijawab. */
function cancelMyCoachChange(memberToken) {
  const row = requireMember_(memberToken).row;
  const id = String(row[0]).trim();
  _coachReqClose_([id], 'batal');
  _bumpMember_(id);
  return { status: 'success', request: null };
}

/** Pemilik: tolak permintaan ganti coach. (Menyetujui = setMemberCoach.) */
function rejectCoachChange(token, requestId) {
  requireAdmin_(token);
  if (_scopeCoach_()) throw _ownerOnlyError_();
  const rid = String(requestId == null ? '' : requestId).trim();
  const q = _coachReqRows_().find(function(x) { return x.id === rid; });
  if (!q) throw new Error('Permintaan tidak ditemukan.');
  if (q.status === 'tolak') return { status: 'success' };
  if (q.status !== 'minta') throw new Error('Permintaan ini sudah dijawab atau dibatalkan.');
  _coachReqClose_([q.memberId], 'tolak');
  _bumpMember_(q.memberId);
  return { status: 'success' };
}

/** Tutup semua permintaan terbuka milik klien-klien ini. */
function _coachReqClose_(memberIds, status) {
  const want = {};
  memberIds.forEach(function(id) { want[String(id).trim()] = true; });
  return _locked_(function() { return _coachReqCloseRows_(want, status); });
}
/** Sama, untuk pemanggil yang sudah memegang lock. want = { memberId: true }. */
function _coachReqCloseRows_(want, status) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CoachRequests');
  if (!sh || sh.getLastRow() < 2) return 0;
  const data = sh.getDataRange().getValues(), now = new Date().toISOString();
  let n = 0;
  for (let i = 1; i < data.length; i++) {
    const q = _coachReqParse_(data[i]);
    if (q.status !== 'minta' || !want[q.memberId]) continue;
    sh.getRange(i + 1, 6).setValue(status);
    sh.getRange(i + 1, 8).setValue(now);
    n++;
  }
  return n;
}
