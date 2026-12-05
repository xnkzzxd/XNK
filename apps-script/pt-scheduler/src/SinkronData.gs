// =============================================================================
// SinkronData.gs — Sinkron latihan coach ↔ klien (T-3000…, docs/sinkron/).
// Cek versi data yang ringan: layar yang terbuka bertanya tiap 60 detik (dan saat kembali ke aplikasi) apakah versi
// data klien berubah, lalu memuat ulang hanya bila berubah. Isinya hanya versi (cache), tidak pernah data klien.
// Plus latihan satu hari untuk detail sesi (getSessionBriefing.workout).
// =============================================================================

/** Murni-ish: latihan satu klien pada satu tanggal { tanggal, items, session } atau null bila belum dicatat. */
function _sessionWorkout_(memberId, tanggal) {
  const id = String(memberId).trim();
  const rows = _workoutRowsOf_(id).filter(function(r) { return _isoDateCell_(r[2]) === tanggal; });
  if (!rows.length) return null;
  const day = _workoutGroup_(rows).days[0];
  if (!day) return null;
  const ses = _workoutSessionsOf_(id).filter(function(x) { return x.tanggal === tanggal; })[0];
  return {
    tanggal: tanggal,
    items: day.items,
    session: ses ? { hari: ses.hari, durasi: ses.durasi, rasa: ses.rasa, catatan: ses.catatan, oleh: ses.oleh } : null
  };
}

/** Klien: versi data miliknya (sama dengan getPortalMore.ver) dan hari WIB. Klien dari token. */
function getMyDataVer(memberToken) {
  const row = requireMember_(memberToken).row;
  return { ver: _memberVer_(String(row[0]).trim()), day: _todayWib_() };
}

/** Admin / coach: versi data satu klien (sama dengan getClientBundle.ver) dan hari WIB. */
function getMemberDataVer(token, memberId) {
  requireAdmin_(token);
  const id = String(_memberRowOrThrow_(memberId).row[0]).trim();
  return { ver: _memberVer_(id), day: _todayWib_() };
}
