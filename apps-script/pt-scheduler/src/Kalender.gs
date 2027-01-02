// Fase AY (T-4100, docs/kalender/README.md): Google Calendar milik coach, dua arah.
// Berkas ini tidak pernah bicara dengan Google: mesin Supabase (platform/adapters/kalender.js) yang menyimpan izinnya,
// mengirim daftar acara dari _kalEvents_ dan menulis jam sibuk lewat _kalBusySave_. Di sini hanya aturan dan datanya.
// Mati bawaan: Script Property GCAL_ENABLED = 'true' menyalakannya per akun, dan paketnya harus punya calendarSync
// (Pro 30 ke atas). Mati = jam sibuk yang tersimpan diabaikan, jam booking persis seperti sebelumnya.

const KAL_SHEET = 'KalenderSibuk';
const KAL_HEADERS = ['Coach ID', 'Mulai', 'Selesai'];   // hanya waktu (ISO); judul acara Google tidak pernah terbaca
const KAL_BACK_DAYS = 1, KAL_AHEAD_DAYS = 60;           // rentang sesi yang dikirim ke Google
const KAL_BUSY_MAX = 1000;                              // baris per coach

function _kalOn_() {
  return PropertiesService.getScriptProperties().getProperty('GCAL_ENABLED') === 'true' && !_planFeatOff_('calendarSync');
}

// ── Jam sibuk → mesin slot ──

/** Jam sibuk dari Google sebagai {coachId, a, b} (ms). Kosong saat fitur mati. */
function _kalBusy_() {
  if (!_kalOn_()) return [];
  const out = [];
  _sheetRowsMemo_(KAL_SHEET).forEach(function(r) {
    const a = new Date(r[1]).getTime(), b = new Date(r[2]).getTime();
    if (String(r[0]).trim() && b > a) out.push({ coachId: String(r[0]).trim(), a: a, b: b });
  });
  return out;
}

/**
 * Yang menutup jam coach untuk KLIEN: cuti + jam sibuk. Jangan dipakai saat memilih coach untuk sesi buatan panel
 * (_addScheduleInternal_): sesi yang tetap dipasang coach di jam sibuknya harus tetap miliknya. Jangan pula dijadikan
 * booking: satu coach akan memakai dua kursi dan menutup jam coach lain.
 */
function _slotOff_() { return _coachTimeOff_(false).concat(_kalBusy_()); }

/** Murni: coach ini punya acara yang menyentuh [a, b) (ms)? coachId kosong = coach mana pun. */
function _kalHit_(off, coachId, a, b) {
  return (off || []).some(function(o) { return o.b && (!coachId || o.coachId === coachId) && o.a < b && o.b > a; });
}

/** Dipanggil mesin: ganti jam sibuk satu coach. list = [[mulai, selesai] ms atau ISO]. Menulis hanya bila berubah. */
function _kalBusySave_(coachId, list) {
  coachId = String(coachId || '').trim();
  if (!coachId) return { changed: false };
  const spans = (list || []).map(function(x) { return [new Date(x[0]).getTime(), new Date(x[1]).getTime()]; })
    .filter(function(x) { return x[1] > x[0]; }).sort(function(x, y) { return x[0] - y[0]; });
  const merged = [];
  spans.forEach(function(x) {
    const last = merged[merged.length - 1];
    if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]); else merged.push(x);
  });
  const rows = merged.slice(0, KAL_BUSY_MAX).map(function(x) { return [coachId, new Date(x[0]).toISOString(), new Date(x[1]).toISOString()]; });
  const old = _sheetRowsMemo_(KAL_SHEET).filter(function(r) { return String(r[0]).trim(); }).map(function(r) { return [String(r[0]).trim(), new Date(r[1]).toISOString(), new Date(r[2]).toISOString()]; });
  const mine = old.filter(function(r) { return r[0] === coachId; });
  // Yang sudah lewat tidak dihitung sebagai perubahan: kalau tidak, tiap acara yang selesai membuang cache jam kosong.
  const now = Date.now(), key = function(l) { return JSON.stringify(l.filter(function(r) { return new Date(r[2]).getTime() > now; }).map(function(r) { return [r[1] < new Date(now).toISOString() ? '' : r[1], r[2]]; })); };
  if (key(mine) === key(rows)) return { changed: false };
  const all = old.filter(function(r) { return r[0] !== coachId; }).concat(rows);
  const sheet = getOrCreateSheet_(KAL_SHEET, KAL_HEADERS);
  sheet.getRange('A:C').setNumberFormat('@');
  const n = sheet.getLastRow();
  if (n > 1) sheet.getRange(2, 1, n - 1, 3).clearContent();
  if (all.length) {
    _ensureRoomRows_(sheet, all.length);
    sheet.getRange(2, 1, all.length, 3).setValues(all);
  }
  _bustSlots_();   // sesudah menulis
  return { changed: true };
}

// ── Sesi → acara ──

/** Murni: judul acara. s = sesi, no = nomor sesi, total = jumlah sesi paket (0 = tanpa batas). */
function _kalTitle_(name, no, total, en) {
  const n = String(name || '').trim() || (en ? 'Session' : 'Sesi');
  if (!(total > 0) || !(no > 0) || no > total) return n;
  return n + ' · ' + (en ? 'session ' + no + ' of ' + total : 'sesi ' + no + ' dari ' + total);
}

/**
 * Murni: nomor tiap sesi klien. Sesi yang belum selesai melanjutkan jumlah terpakai menurut urutan waktunya; yang sudah
 * selesai dihitung mundur dari jumlah terpakai. Menandai Selesai memindahkan satu sesi dari kelompok pertama ke kedua,
 * jadi nomornya tetap sama. → { <schedule id>: nomor }
 */
function _kalNumbers_(list, usedOf) {
  const by = {}, out = {};
  list.forEach(function(s) { const m = String(s.memberId || '').trim(); if (m) (by[m] = by[m] || []).push(s); });
  Object.keys(by).forEach(function(m) {
    const used = usedOf(m), l = by[m].sort(function(a, b) { return new Date(a.start) - new Date(b.start); });
    const done = l.filter(function(s) { return String(s.status).toLowerCase() === 'completed'; }).reverse();
    done.forEach(function(s, i) { out[s.id] = used - i; });
    l.filter(function(s) { return String(s.status).toLowerCase() !== 'completed'; }).forEach(function(s, i) { out[s.id] = used + i + 1; });
  });
  return out;
}

/** Dipanggil mesin: acara yang seharusnya ada di kalender coach ini: [{key, title, start, end}]; null = fitur mati. Satu acara per sesi kelas. */
function _kalEvents_(coachId) {
  coachId = String(coachId || '').trim();
  if (!coachId || !_kalOn_()) return null;
  const active = _activeCoaches_(), solo = active.length === 1 && active[0].id === coachId, en = _coachLang_() === 'en';
  const now = Date.now(), from = now - KAL_BACK_DAYS * 86400000, to = now + KAL_AHEAD_DAYS * 86400000;
  const live = _getSchedulesAll_().filter(function(s) {
    const st = String(s.status || '').toLowerCase();
    return st !== 'available' && st !== 'cancelled' && !isNaN(new Date(s.start).getTime());
  });
  const member = {};
  _memberValues_().data.slice(1).forEach(function(r) { const id = String(r[0]).trim(); if (id) member[id] = r; });
  const no = _kalNumbers_(live, function(m) { return member[m] ? parseInt(member[m][9], 10) || 0 : 0; });
  const out = [], classes = {};
  let names = null;
  live.forEach(function(s) {
    const a = new Date(s.start).getTime(), cid = String(s.coachId || '').trim();
    if (a < from || a > to || (cid ? cid !== coachId : !solo)) return;
    const b = new Date(s.end || s.start).getTime(), span = { start: new Date(a).toISOString(), end: new Date(b > a ? b : a + 3600000).toISOString() };
    const ck = _classKey_(s);
    if (ck) {   // kelas: satu acara, tanpa nama peserta
      if (classes[ck]) { classes[ck].n++; return; }
      if (!names) names = _kalClassNames_();
      classes[ck] = Object.assign({ key: 'k|' + ck, n: 1, name: names[String(s.classId)] || (en ? 'Class' : 'Kelas') }, span);
      out.push(classes[ck]);
      return;
    }
    const r = member[String(s.memberId || '').trim()];
    out.push(Object.assign({ key: 's|' + s.id, title: _kalTitle_(r ? r[1] : s.title, r ? no[s.id] : 0, r ? parseInt(r[8], 10) || 0 : 0, en) }, span));
  });
  return out.map(function(e) {
    return { key: e.key, title: e.title || e.name + ' · ' + e.n + (en ? (e.n === 1 ? ' person' : ' people') : ' orang'), start: e.start, end: e.end };
  });
}

/** Nama kelas menurut Kelas ID (ID paket, atau ID grup privat → paketnya). */
function _kalClassNames_() {
  const out = {};
  getPriceList().forEach(function(p) { out[String(p.id)] = p.namaPaket; });
  _classGroupSheet_().getDataRange().getValues().slice(1).forEach(function(r) { if (r[0]) out[String(r[0])] = out[String(r[2])] || ''; });
  return out;
}

/** Dipanggil mesin sekali saat Google menolak izinnya. */
function _kalLost_(coachId) {
  kirimNotifTelegram_('Google Calendar terputus. Sambungkan lagi di Jam kerja & cuti.', { type: 'kalender', coachId: String(coachId || ''),
    push: { title: 'Google Calendar terputus', body: 'Sambungkan lagi di Jam kerja & cuti.' }, url: _notifUrl_('jam') });
}

// ── Panel ──
// Empat fungsi ini hanya memeriksa siapa yang meminta dan kalender coach mana. Jawaban sungguhannya diisi mesin
// (worker/index.ts, kalBridge); di luar mesin Supabase `link` tidak pernah ada dan kartunya tidak tampil.

/** Kalender milik login ini: coach yang login, atau coach "Ini saya" untuk pemilik. */
function _kalCoach_() {
  const id = _scopeCoach_();
  return id ? _coachById_(id) : _selfCoach_();
}
/** Untuk getAdminBootstrap: null = mati. coachId = coach yang kartunya tampil di halaman jam kerjanya. */
function _kalInfo_() {
  if (PropertiesService.getScriptProperties().getProperty('GCAL_ENABLED') !== 'true' || _scopeGizi_()) return null;
  const c = _kalCoach_();
  return c ? { coachId: String(c.id) } : null;
}
function _kalGate_() {
  if (!_kalOn_()) throw new Error('Google Calendar belum aktif di akun ini.');
  const c = _kalCoach_();
  if (!c) throw new Error('Tambahkan data coach dulu.');
  return { coachId: String(c.id), coach: String(c.name || '') };
}
/** Keadaan sambungan (diisi mesin). */
function getCalendarSync(token) {
  requireAdmin_(token);
  return _kalGate_();
}
/** Mulai menyambung: mesin menjawab dengan alamat izin Google. */
function startCalendarSync(token) {
  requireAdmin_(token);
  return _kalGate_();
}
/** Dua sakelar arah. o = { out, busy } */
function setCalendarSync(token, o) {
  requireAdmin_(token);
  const g = _kalGate_();
  return { coachId: g.coachId, coach: g.coach, out: !!(o && o.out), busy: !!(o && o.busy) };
}
/** Putuskan. wipe = hapus juga kalender "XNK" di Google. */
function stopCalendarSync(token, wipe) {
  requireAdmin_(token);
  const g = _kalGate_();
  return { coachId: g.coachId, coach: g.coach, wipe: wipe === true };
}
