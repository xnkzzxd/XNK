// =============================================================================
// Fase AS: kabar untuk klien (docs/kabar/README.md)
//
// Push klien yang datang dari coach: sesi dibuat / dipindah / dibatalkan, sesi selesai (struk latihan), paket aktif,
// program baru, PR baru; pengingat sesi H-1 jam 19 dan 2 jam sebelum mulai (tidak pernah sebelum jam 6); ajakan catat
// makan sekali sehari bila belum mencatat. Judul = nama coach, isi = kalimat coach ("saya"), gambar digambar di HP
// (parts/app/52-gambar-kabar.part) dari angka di kolom Data PushOutbox.
//
// Script Property KABAR_KLIEN = 'true' menyalakan semuanya. Tanpa itu push klien persis seperti sebelumnya.
//
// Kejadian tidak langsung dikirim: ia dicatat di sheet KabarKlien, lalu perencana
// push membandingkannya dengan keadaan sekarang. Jadi beberapa perubahan dalam beberapa menit = satu pesan, dan
// booking yang langsung dibatalkan = tidak ada pesan.
// Tidak pernah ada nomor WA, berat badan, data kesehatan, atau uang di pesan ini. Beban latihan hanya di struk.
// =============================================================================

var KABAR_SHEET = 'KabarKlien';
var KABAR_HEADERS = ['ID', 'Waktu', 'Member ID', 'Jenis', 'Ref', 'Awal', 'Pesan', 'Coach ID'];
var KABAR_LOG_SHEET = 'KabarLog';         // pesan yang sudah jadi, untuk lonceng klien (juga klien tanpa notifikasi)
var KABAR_LOG_HEADERS = ['ID', 'Waktu', 'Member ID', 'Jenis', 'Isi', 'URL', 'Dari'];
var KABAR_LOG_DAYS = 14;                  // sama dengan NOTIF_FRESH_DAYS (Level.gs)
var KABAR_WAIT_MS = { sesi: 2 * 60000, pr: 2 * 60000, program: 5 * 60000, selesai: 5 * 60000 };   // tunggu coach selesai mengubah
var KABAR_WAIT_MAX_MS = 15 * 60000;       // terus diubah: tetap dikirim sesudah ini
var KABAR_STALE_MS = 24 * 3600000;        // catatan lebih tua dari ini dibuang
var KABAR_QUIET = { from: 21, to: 6 };    // jam tenang klien; sesi yang mulai dalam 12 jam tetap dikirim (NOTIF_URGENT_SOON_MS)
var KABAR_LINE_MAX = 80;                  // "Pesan untuk klien"
var KABAR_BEFORE_MIN = 120;               // pengingat kedua: 2 jam sebelum mulai
var KABAR_EARLIEST_HOUR = 6;
var KABAR_MIN_LEAD_MIN = 15;              // kurang dari ini sebelum mulai: tidak usah diingatkan
var KABAR_FRESH_MS = 2 * 3600000;         // sesi yang baru dibuat tidak langsung diingatkan lagi
var KABAR_RECEIPT_ROWS = 4;               // baris gerakan di struk
var HADIR_COL = 14;                       // Schedules kolom N "Hadir": "ya|<ms mulai>" atau "tanya|<ms mulai>"

function _kabarOn_() { return _pushProp_('KABAR_KLIEN') === 'true' && _pushOn_(); }

// ---- mencatat kejadian -----------------------------------------------------------

/** Kalimat pendek dari coach: satu baris, tanpa tautan dan tanpa nomor telepon. */
function _kabarLine_(s) {
  var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (t.length > KABAR_LINE_MAX) throw new Error('Pesan untuk klien maksimal ' + KABAR_LINE_MAX + ' karakter.');
  if (/https?:\/\/|www\.|wa\.me/i.test(t)) throw new Error('Pesan untuk klien tidak boleh berisi tautan.');
  if (/(?:\+?\d[\s.-]?){9,}/.test(t)) throw new Error('Pesan untuk klien tidak boleh berisi nomor telepon.');
  return t;
}

/** Catat kejadian. Tidak pernah melempar: push tidak boleh menggagalkan simpanan coach. list = [{memberId, jenis, ref, awal, pesan, coachId}] */
function _kabarNote_(list) {
  try {
    if (!_kabarOn_()) return 0;
    var now = Date.now(), n = 0;
    (list || []).forEach(function(k, i) {
      var id = String(k.memberId || '').trim();
      if (!id) return;
      _appendRow_(getOrCreateSheet_(KABAR_SHEET, KABAR_HEADERS), ['KB-' + now + '-' + i + '-' + Math.floor(Math.random() * 1000), now, id, k.jenis,
        String(k.ref || ''), String(k.awal || ''), String(k.pesan || ''), String(k.coachId || '')]);
      n++;
    });
    return n;
  } catch (e) { Logger.log('Kabar klien tidak tercatat: ' + e); return 0; }
}

/** Coach membuat sesi (satu atau seri). */
function _kabarBooked_(memberId, items, pesan) {
  return _kabarNote_((items || []).map(function(x, i) { return { memberId: memberId, jenis: 'sesi', ref: x.id, awal: 'baru', pesan: i ? '' : pesan, coachId: x.coachId }; }));
}
/** Coach memindah atau menghapus sesi. row = baris Schedules sebelum diubah. */
function _kabarChanged_(row) {
  if (String(row[7]).toLowerCase() === 'completed') return 0;
  var ms = new Date(row[4]).getTime();
  if (!(ms > Date.now())) return 0;
  return _kabarNote_([{ memberId: row[1], jenis: 'sesi', ref: row[0], awal: String(ms), coachId: row[8] }]);
}

/** Murni: program berganti (bukan disunting sedikit)? Kurang dari separuh gerakan lama yang tinggal. */
function _kabarProgramNew_(before, after) {
  var keys = function(days) {
    var o = {};
    (days || []).forEach(function(d) { (d.items || []).forEach(function(it) { o[String(it.gerakan || '').trim().toLowerCase()] = true; }); });
    return Object.keys(o);
  };
  var a = keys(before), b = keys(after);
  if (!b.length) return false;
  if (!a.length) return true;
  return b.filter(function(k) { return a.indexOf(k) !== -1; }).length / Math.max(a.length, b.length) < 0.5;
}
function _kabarProgram_(memberId, before, after) {
  return _kabarProgramNew_(before, after) ? _kabarNote_([{ memberId: memberId, jenis: 'program', ref: 'program' }]) : 0;
}

/** Permintaan perpanjang disetujui: paketnya sudah aktif. */
function _kabarRenewed_(memberId, total, name) {
  try {
    if (!_kabarOn_() || !(total > 0)) return 0;
    var c = _kabarCoach_('', memberId);
    return _pushEvent_({ target: 'm:' + memberId, kind: 'perpanjangan', slot: 'aktif-' + Date.now(), title: c.label,
      body: _kabarNamed_('Paket ' + total + ' sesi sudah aktif', name), url: '/?buka=paketsaya', quiet: 'klien', tag: 'paket',
      data: c.photo ? { ikon: c.photo } : null });
  } catch (e) { Logger.log('Kabar paket gagal: ' + e); return 0; }
}

// ---- bagian kecil -----------------------------------------------------------------

function _kabarKak_(name) { return 'Kak ' + (_pushFirst_(name) || 'Klien'); }

/** Coach yang "bicara": coach sesi, lalu coach klien, lalu satu-satunya coach aktif. */
function _kabarCoach_(coachId, memberId) {
  var all = _activeCoaches_(), by = function(id) { return id ? all.filter(function(c) { return String(c.id) === String(id); })[0] : null; };
  var c = by(coachId);
  if (!c && memberId) {
    var m = _findMemberRow_(function(r) { return String(r[0]).trim() === String(memberId).trim(); });
    c = m ? by(String(m.row[10] || '').trim()) : null;
  }
  if (!c && all.length === 1) c = all[0];
  if (!c || !String(c.name || '').trim()) return { label: 'Coach', photo: '', place: '' };
  var photo = String(c.photo || '');
  return { label: _pushClip_(_coachLabel_(c.name), 40), photo: /^https:\/\//.test(photo) && photo.length < 500 ? photo : '', place: String(c.location || '') };
}

/** Murni: "Rab 30 Des", "10.00" di zona akun. */
function _kabarDay_(d) { return _notifWhen_(d).replace(/ \d\d:\d\d$/, ''); }
function _kabarTime_(d) { return _notifWhen_(d).slice(-5).replace(':', '.'); }

/** Murni: kalimat + nama klien bila masih muat 40 karakter. */
function _kabarNamed_(text, name) {
  var t = text + ', ' + _kabarKak_(name);
  return t.length <= 40 ? t : text;
}
function _kabarBody_(text, line) { return line ? text + '\n' + line : text; }

function _kabarOpen_(s) { var st = String(s.status || '').toLowerCase(); return st !== 'completed' && st !== 'cancelled' && st !== 'available'; }

/** Kode sekali pakai untuk tombol "Saya datang" di notifikasi: hanya berlaku untuk sesi ini, pada jam ini, milik klien ini. */
function _hadirCode_(scheduleId, memberId, startMs) { return _sign_('hadir|' + scheduleId + '|' + memberId + '|' + startMs).slice(0, 32); }

/** Murni: isi kolom Hadir → 'ya' | 'tanya' | ''. Jam mulai yang berubah membatalkan jawaban lama. */
function _hadirOf_(cell, start) {
  var p = String(cell || '').split('|');
  return (p[0] === 'ya' || p[0] === 'tanya') && Number(p[1]) === new Date(start).getTime() ? p[0] : '';
}

/** Tulis kolom Hadir (di dalam lock). 'tanya' tidak pernah menimpa 'ya'. Kembalikan jadwalnya atau null. */
function _hadirWrite_(scheduleId, state) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Schedules');
  if (!sheet) return null;
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) !== String(scheduleId)) continue;
    var now = _hadirOf_(data[i][HADIR_COL - 1], data[i][4]);
    if (now === state || (state === 'tanya' && now === 'ya')) return data[i];
    if (String(data[0][HADIR_COL - 1] || '') !== 'Hadir') sheet.getRange(1, HADIR_COL).setValue('Hadir');
    sheet.getRange(i + 1, HADIR_COL).setValue(state + '|' + new Date(data[i][4]).getTime());
    _bumpMember_(data[i][1]);
    return data[i];
  }
  return null;
}

function _hadirConfirm_(scheduleId, memberId, code) {
  var bad = 'Sesi ini sudah berubah. Buka aplikasi untuk melihat jadwalnya.';
  return _locked_(function() {
    var s = _readSchedulesAll_().filter(function(x) { return String(x.id) === String(scheduleId); })[0];
    var ms = s ? new Date(s.start).getTime() : 0;
    if (!s || !_kabarOpen_(s) || !(ms > Date.now())) throw new Error(bad);
    if (memberId ? String(s.memberId).trim() !== memberId : !_safeEqual_(String(code || ''), _hadirCode_(String(s.id), String(s.memberId).trim(), ms))) throw new Error(bad);
    _hadirWrite_(s.id, 'ya');
    return { status: 'success', id: String(s.id), hadir: 'ya' };
  });
}

/** Klien (di aplikasi): "Saya datang" untuk sesinya sendiri. */
function confirmMySession(memberToken, scheduleId) {
  var id = String(requireMember_(memberToken).row[0]).trim();
  return _bumpAfter_(id, _hadirConfirm_(scheduleId, id, ''));
}

/** Klien: gambar yang sama dengan di notifikasi (sesi mendatang, atau struk sesi selesai) untuk dibuka di aplikasi. */
function getMySessionPicture(memberToken, scheduleId) {
  var row = requireMember_(memberToken).row, id = String(row[0]).trim(), all = _getSchedulesAll_();
  var s = all.filter(function(x) { return String(x.id) === String(scheduleId) && String(x.memberId).trim() === id; })[0];
  if (!s) throw new Error('Sesi tidak ditemukan.');
  if (String(s.status).toLowerCase() !== 'completed') return { pic: _kabarSesiPic_(s, _kabarCoach_(s.coachId, id), all, row), hadir: s.hadir || '' };
  var pic = _kabarDonePic_(s, row, all), rows = pic.pr ? _workoutRowsOf_(id) : [];
  return { pic: pic, hadir: '', rekor: pic.pr ? _kabarRekor_(rows, _workoutEvents_(rows).prs, Utilities.formatDate(new Date(s.start), _tz_(), 'yyyy-MM-dd')) : null };
}

/** Tombol "Saya datang" di notifikasi: tanpa login, dijaga kode sesi (_hadirCode_). Tidak mengembalikan data klien. */
function confirmSessionCode(scheduleId, code) {
  if (!/^SCH-[\w-]{1,60}$/.test(String(scheduleId || '')) || !/^[0-9a-f]{32}$/.test(String(code || ''))) throw new Error('Permintaan tidak valid.');
  return _hadirConfirm_(String(scheduleId), '', String(code));
}

// ---- isi gambar (digambar di HP) ----------------------------------------------------

/**
 * Gambar untuk satu sesi mendatang: hari program berikutnya dengan peta otot, bila ini sesi klien yang terdekat dan ia
 * punya program; selain itu tiket.
 */
function _kabarSesiPic_(s, coach, all, memberRow) {
  var d = new Date(s.start), id = String(s.memberId).trim();
  var pic = { t: 'tiket', j: _kabarTime_(d), d: _kabarDay_(d), c: coach.label };
  var ahead = all.filter(function(x) { return String(x.memberId).trim() === id && _kabarOpen_(x) && new Date(x.start).getTime() > Date.now(); })
    .sort(function(a, b) { return new Date(a.start) - new Date(b.start); }).map(function(x) { return String(x.id); });
  var k = ahead.indexOf(String(s.id)), total = memberRow ? parseInt(memberRow[8], 10) || 0 : 0, used = memberRow ? parseInt(memberRow[9], 10) || 0 : 0;
  if (total > 0 && k !== -1 && used + k + 1 <= total) { pic.n = used + k + 1; pic.of = total; }
  if (coach.place) pic.p = _pushClip_(coach.place, 40);
  if (k !== 0 || _kabarLocked_(memberRow, all)) return pic;
  var days = _programDays_(id).days;
  if (!days.length) return pic;
  var hari = _workoutNextDay_(days, _workoutGroup_(_workoutRowsOf_(id)).days, _programLogsFor_(id), _todayWib_());
  var day = days.filter(function(x) { return x.hari === hari; })[0];
  var mus = _kabarMuscles_(day ? day.items : []);
  if (!mus.u.length) return pic;
  pic.t = 'latihan'; pic.h = _pushClip_(hari, 28); pic.g = day.items.length; pic.u = mus.u; pic.b = mus.b; pic.s = _kabarSex_(memberRow);
  return pic;
}
/** Latihan dikunci untuk klien ini (Fase AH): gambar tidak memuat isi latihan. */
function _kabarLocked_(memberRow, all) { return !!memberRow && _lockEnabled_() && _lockState_(memberRow, all).keys.indexOf('latihan') !== -1; }
function _kabarMuscles_(items) {
  var u = [], b = [];
  (items || []).forEach(function(it) {
    var m = _exMuscles_(it.exId);
    (m ? m.utama : (it.target ? [it.target] : [])).forEach(function(x) { if (u.indexOf(x) === -1) u.push(x); });
    (m ? m.pendukung : []).forEach(function(x) { if (b.indexOf(x) === -1) b.push(x); });
  });
  u = u.filter(function(x) { return x !== 'cardiovascular system'; });
  return { u: u, b: b.filter(function(x) { return u.indexOf(x) === -1; }) };
}
function _kabarSex_(memberRow) {
  try { return memberRow && _nutProfileFrom_(memberRow).jk === 'P' ? 'f' : 'm'; } catch (e) { return 'm'; }
}

/** Murni: satu gerakan di struk: [nama, "3 × 60 kg"]. Set pemanasan tidak dihitung. */
function _kabarReceiptRow_(it) {
  var sets = it.sets.filter(function(x) { return !_isWarmup_(x.jenis); });
  if (!sets.length) return null;
  var kg = 0, rep = 0, sec = 0;
  sets.forEach(function(x) { kg = Math.max(kg, Number(x.berat) || 0); rep = Math.max(rep, Number(x.rep) || 0); sec = Math.max(sec, Number(x.durasi) || 0); });
  var what = kg ? String(Math.round(kg * 10) / 10).replace('.', ',') + ' kg' : rep ? rep + ' rep' : sec ? (sec >= 90 ? Math.round(sec / 60) + ' mnt' : sec + ' dtk') : '';
  return [_pushClip_(it.gerakan, 30), sets.length + (what ? ' × ' + what : ' set')];
}

/** Gambar sesi selesai: struk latihan hari itu, balok paket bila tidak dicatat, atau struk seluruh paket di sesi terakhir. */
function _kabarDonePic_(s, memberRow, all) {
  var id = String(s.memberId).trim(), total = parseInt(memberRow[8], 10) || 0, used = parseInt(memberRow[9], 10) || 0;
  var iso = Utilities.formatDate(new Date(s.start), _tz_(), 'yyyy-MM-dd');
  var rows = _workoutRowsOf_(id), ev = _workoutEvents_(rows).prs, days = _workoutGroup_(rows).days;
  var base = { d: _kabarDay_(new Date(s.start)), n: used };
  if (total > 0) base.of = total;
  // Hanya kunci yang dipasang coach: paket yang baru saja habis juga "terkunci", padahal justru itu saat struk paketnya dikirim.
  if (_lockEnabled_() && _lockList_(memberRow[MEMBER_LOCK_COL - 1]).indexOf('latihan') !== -1) return Object.assign(base, { t: 'balok' });
  var vol = function(list) { return Math.round(_workoutStats_(list, iso, {}).sessions.reduce(function(a, x) { return a + x.volume; }, 0)); };
  var beres = all.filter(function(x) { return String(x.memberId).trim() === id && String(x.status).toLowerCase() === 'completed'; });
  var terakhir = !beres.some(function(x) { return new Date(x.start).getTime() > new Date(s.start).getTime(); });
  if (total > 0 && used >= total && terakhir) {
    // Sesi paket ini = `total` sesi selesai terakhir milik klien.
    var done = beres.map(function(x) { return Utilities.formatDate(new Date(x.start), _tz_(), 'yyyy-MM-dd'); }).sort().slice(-total);
    var from = done[0] || iso, mine = days.filter(function(d) { return d.tanggal >= from && d.tanggal <= iso; }), weeks = {};
    done.concat(mine.map(function(d) { return d.tanggal; })).forEach(function(t) { weeks[_isoWeekStart_(t)] = true; });
    return Object.assign(base, { t: 'paket', v: vol(mine), pr: ev.filter(function(p) { return p.tanggal >= from && p.tanggal <= iso; }).length,
      w: Object.keys(weeks).length, f: _kabarDay_(new Date(from + 'T12:00:00Z')) });
  }
  return Object.assign(base, _kabarStruk_(id, iso, days, ev) || { t: 'balok' });
}

/** Isi struk latihan satu hari, atau null bila tidak ada set yang dicatat. days / prs dari _workoutGroup_ / _workoutEvents_. */
function _kabarStruk_(id, iso, days, prs) {
  var day = days.filter(function(d) { return d.tanggal === iso; })[0];
  var list = day ? day.items.map(_kabarReceiptRow_).filter(Boolean) : [];
  if (!list.length) return null;
  var ses = _workoutSessionsOf_(id).filter(function(x) { return x.tanggal === iso; })[0];
  return { t: 'struk', d: _kabarDay_(new Date(iso + 'T12:00:00Z')), i: list.slice(0, KABAR_RECEIPT_ROWS), g: list.length, k: list.reduce(function(a, x) { return a + (parseInt(x[1], 10) || 0); }, 0),
    v: Math.round(_workoutStats_([day], iso, {}).sessions.reduce(function(a, x) { return a + x.volume; }, 0)),
    pr: prs.filter(function(p) { return p.tanggal === iso; }).length, m: ses ? Math.round((Number(ses.durasi) || 0) / 60) : 0 };   // durasi di sheet = detik
}

/**
 * Murni: rekor hari itu untuk perayaan di layar: kenaikan est. 1RM terbesar. dari = beban terberat sebelum hari itu
 * (0 bila bebannya tidak naik, misalnya rekor karena repetisi lebih banyak). bar = angkatan barbel (layar memasang pelat).
 */
function _kabarRekor_(rows, prs, iso) {
  var list = prs.filter(function(p) { return p.tanggal === iso && p.berat > 0; }).sort(function(a, b) { return b.e1rm / b.prev - a.e1rm / a.prev; }), p = list[0];
  if (!p) return null;
  var max = 0;
  rows.forEach(function(r) { if (!_isWarmup_(r[19]) && _workoutKey_(r[6], r[7]) === p.key && _isoDateCell_(r[2]) < iso) max = Math.max(max, Number(r[11]) || 0); });
  return { id: iso + '|' + p.key, g: p.gerakan, kg: p.berat, rep: p.rep, dari: max > 0 && max < p.berat ? max : 0, n: list.length, bar: /\(barbell\)/i.test(p.gerakan) };
}

/** Jawaban logMyWorkout: struk dan rekor hari itu untuk layar selesai latihan. Kosong bila Fase AS mati. */
function _kabarOwnDone_(memberId, iso) {
  if (!_kabarOn_()) return {};
  try {
    var rows = _workoutRowsOf_(memberId), prs = _workoutEvents_(rows).prs;
    return { struk: _kabarStruk_(memberId, iso, _workoutGroup_(rows).days, prs), rekor: _kabarRekor_(rows, prs, iso) };
  } catch (e) { Logger.log('Struk latihan gagal: ' + e); return {}; }
}

/** Hari dan bulan di gambar untuk perangkat berbahasa Inggris. */
function _kabarPicEn_(p) { var o = {}; ['d', 'f'].forEach(function(k) { if (p[k]) o[k] = _teksEn_(p[k]); }); return o; }

function _kabarData_(coach, pic, extra) {
  var o = Object.assign({}, extra || {});
  if (coach.photo) o.ikon = coach.photo;
  if (pic) o.pic = pic;
  return o;
}
/** Data pesan untuk satu sesi mendatang: gambar + dua tombol. */
function _kabarSesiData_(s, coach, ctx) {
  var id = String(s.memberId).trim(), pic = null;
  try { pic = _kabarSesiPic_(s, coach, ctx.all, ctx.rowOf(id)); } catch (e) { Logger.log('Gambar sesi gagal: ' + e); }
  return _kabarData_(coach, pic, { sesi: String(s.id), kode: _hadirCode_(String(s.id), id, new Date(s.start).getTime()) });
}

// ---- perencana ---------------------------------------------------------------------

function _kabarCtx_() {
  var idx = _rmdMemberIndex_(), locks = {}, rows = {};
  _loadClientPools_().all.forEach(function(c) { if (c.lock) locks[c.id] = c.lock; });
  _memberValues_().data.slice(1).forEach(function(r) { if (r[0]) rows[String(r[0]).trim()] = r; });
  return { all: _getSchedulesAll_(), members: idx, locked: function(id, k) { return (locks[id] || []).indexOf(k) !== -1; }, rowOf: function(id) { return rows[id] || null; } };
}

/** Pengingat sesi H-1 dan 2 jam sebelum mulai, untuk klien di `has` ({memberId: true} = punya perangkat). */
function _kabarSesiReminders_(ctx, now, parts, hBesok, has) {
  var out = [], nowMs = now.getTime(), tomorrow = _wibParts_(new Date(nowMs + 86400000)).date, groups = {};
  var due1 = _pushDue_(parts, hBesok);
  ctx.all.forEach(function(s) {
    var id = String(s.memberId).trim(), m = ctx.members[id], d = new Date(s.start), ms = d.getTime();
    if (!has[id] || !m || !_kabarOpen_(s) || !(ms > nowMs) || _rmdIsOff_(m, 'sesi-besok', true)) return;
    var made = Number((/^SCH-(\d{13})-/.exec(String(s.id)) || [])[1]) || 0;
    if (nowMs - made < KABAR_FRESH_MS) return;
    if (due1 && _wibParts_(d).date === tomorrow) (groups[id] = groups[id] || []).push(s);
    var hm = Utilities.formatDate(d, _tz_(), 'HH:mm').split(':').map(Number);
    var lead = Math.min(KABAR_BEFORE_MIN, (hm[0] - KABAR_EARLIEST_HOUR) * 60 + hm[1]);
    if (lead < KABAR_MIN_LEAD_MIN || ms - nowMs > lead * 60000 || ms - nowMs < KABAR_MIN_LEAD_MIN * 60000) return;
    var c = _kabarCoach_(s.coachId, id);
    out.push({ target: 'm:' + id, kind: 'sesi-2jam', slot: s.id + '|' + ms, title: c.label, body: _kabarNamed_('Sampai jumpa jam ' + _kabarTime_(d), m.name),
      url: _notifUrl_('sesi', s.id), tag: 'sesi-' + s.id, tanya: [s.id], data: function() { return _kabarSesiData_(s, c, ctx); } });
  });
  Object.keys(groups).forEach(function(id) {
    var list = groups[id].sort(function(a, b) { return new Date(a.start) - new Date(b.start); }), first = list[0], c = _kabarCoach_(first.coachId, id);
    out.push({ target: 'm:' + id, kind: 'sesi-besok', slot: parts.date + 'T' + ('0' + hBesok).slice(-2), title: c.label,
      body: _kabarNamed_('Besok jam ' + _pushJoinTimes_(list.map(function(s) { return _kabarTime_(new Date(s.start)); })) + ' ya', ctx.members[id].name),
      url: list.length > 1 ? _notifUrl_('jadwal') : _notifUrl_('sesi', first.id), tag: 'sesi-' + first.id, tanya: list.map(function(s) { return s.id; }),
      data: function() { return list.length > 1 ? _kabarData_(c, null) : _kabarSesiData_(first, c, ctx); } });
  });
  return out;
}

/** Ajakan catat makan: sekali sehari di jam makan sore, hanya klien yang belum mencatat hari ini. */
function _kabarMakan_(clients, logged, slot) {
  return (clients || []).filter(function(c) { return c.mealOn !== false && !logged[c.id] && !_rmdIsOff_(c, 'makan-sore', true); }).map(function(c) {
    var co = _kabarCoach_(c.coachId, '');
    return { target: 'm:' + c.id, kind: 'makan-sore', slot: slot, title: co.label, body: 'Kak ' + (_pushFirst_(c.name) || 'Klien') + ', yuk catat makan hari ini', url: _notifUrl_('makan'), data: _kabarData_(co, null) };
  });
}

/** Pengingat PR harian dengan suara coach. */
function _kabarPrText_(m) {
  var id = m.target.slice(2), c = _kabarCoach_('', id);
  return Object.assign({}, m, { title: c.label, body: m.body.replace(/PR kamu/, 'PR'), url: _notifUrl_('pr'), data: _kabarData_(c, null) });
}

/** Murni: catatan yang siap diproses, per klien dan jenis. */
function _kabarReady_(rows, now) {
  var g = {}, ready = [], stale = [];
  rows.forEach(function(r) {
    if (!r.id) return;
    if (now - r.at > KABAR_STALE_MS) { stale.push(r); return; }
    var k = r.memberId + '|' + r.jenis;
    (g[k] = g[k] || []).push(r);
  });
  Object.keys(g).forEach(function(k) {
    var list = g[k].sort(function(a, b) { return a.at - b.at; }), wait = KABAR_WAIT_MS[list[0].jenis] || 0;
    if (now - list[list.length - 1].at >= wait || now - list[0].at >= KABAR_WAIT_MAX_MS) ready.push({ memberId: list[0].memberId, jenis: list[0].jenis, rows: list });
  });
  return { ready: ready, stale: stale };
}

/** Pesan untuk satu klien dari catatan sesinya, dibandingkan dengan jadwal sekarang. */
function _kabarSesiMsgs_(g, ctx, now) {
  var m = ctx.members[g.memberId], baru = [], pindah = [], batal = [], seen = {}, line = '';
  g.rows.forEach(function(r) {
    if (r.pesan) line = r.pesan;
    if (seen[r.ref]) return;   // catatan pertama menyimpan keadaan awal
    seen[r.ref] = true;
    var s = ctx.all.filter(function(x) { return String(x.id) === r.ref; })[0], old = r.awal === 'baru' ? 0 : Number(r.awal);
    if (s && String(s.memberId).trim() !== g.memberId) s = null;
    if (!s) { if (old > now) batal.push({ ms: old, coachId: r.coachId }); return; }
    var ms = new Date(s.start).getTime();
    if (!_kabarOpen_(s) || ms <= now) return;
    if (!old) baru.push({ s: s, ms: ms }); else if (old !== ms) pindah.push({ s: s, ms: ms });
  });
  var byTime = function(a, b) { return a.ms - b.ms; }, slot = g.rows[g.rows.length - 1].id, out = [];
  var one = function(x, kind, text) {
    var c = _kabarCoach_(x.s.coachId, g.memberId);
    return { target: 'm:' + g.memberId, kind: kind, slot: slot + '|' + x.s.id, title: c.label, body: text, url: _notifUrl_('sesi', x.s.id), at: x.ms, tag: 'sesi-' + x.s.id,
      data: function() { return _kabarSesiData_(x.s, c, ctx); } };
  };
  var many = function(list, kind, text, url) {
    var c = _kabarCoach_(list[0].s ? list[0].s.coachId : list[0].coachId, g.memberId);
    return { target: 'm:' + g.memberId, kind: kind, slot: slot, title: c.label, body: text, url: url, at: list[0].ms, tag: kind, data: _kabarData_(c, null) };
  };
  var when = function(ms) { return _kabarDay_(new Date(ms)) + ' ' + _kabarTime_(new Date(ms)); }, whenJam = function(ms) { return _kabarDay_(new Date(ms)) + ' jam ' + _kabarTime_(new Date(ms)); };
  baru.sort(byTime); pindah.sort(byTime); batal.sort(byTime);
  if (baru.length === 1) out.push(one(baru[0], 'sesi-baru', _kabarBody_('Sesi baru: ' + whenJam(baru[0].ms), line)));
  else if (baru.length) out.push(many(baru, 'sesi-baru', _kabarBody_(baru.length + ' sesi baru, mulai ' + when(baru[0].ms), line), _notifUrl_('jadwal')));
  if (pindah.length === 1) out.push(one(pindah[0], 'sesi-pindah', 'Sesi pindah ke ' + whenJam(pindah[0].ms)));
  else if (pindah.length) out.push(many(pindah, 'sesi-pindah', pindah.length + ' sesi pindah, mulai ' + when(pindah[0].ms), _notifUrl_('jadwal')));
  if (batal.length === 1) out.push(many(batal, 'sesi-batal', 'Sesi ' + when(batal[0].ms) + ' saya batalkan', _notifUrl_('booking')));
  else if (batal.length) out.push(many(batal, 'sesi-batal', batal.length + ' sesi saya batalkan, mulai ' + when(batal[0].ms), _notifUrl_('booking')));
  return m && !m.hold ? out : [];
}

function _kabarOther_(g, ctx, now) {
  var m = ctx.members[g.memberId], c = _kabarCoach_('', g.memberId), last = g.rows[g.rows.length - 1];
  var base = { target: 'm:' + g.memberId, slot: last.id, title: c.label, data: _kabarData_(c, null) };
  if (!m || m.hold) return [];
  if (g.jenis === 'program') {
    if (ctx.locked(g.memberId, 'latihan') || !_programDays_(g.memberId).days.length) return [];
    return [Object.assign(base, { kind: 'program', body: _kabarNamed_('Program baru sudah siap', m.name), url: _notifUrl_('latihan'), tag: 'program' })];
  }
  if (g.jenis === 'pr') {
    if (ctx.locked(g.memberId, 'latihan')) return [];
    var want = {};
    g.rows.forEach(function(r) { want[r.ref] = true; });
    var t = _tasksSheet_().getDataRange().getValues().slice(1).filter(function(r) { return want[String(r[0])] && String(r[6]) !== 'done'; });
    if (!t.length) return [];
    var due = t.length === 1 ? _isoDateCell_(t[0][5]) : '';
    return [Object.assign(base, { kind: 'pr', body: t.length > 1 ? _kabarNamed_('Ada ' + t.length + ' PR baru', m.name)
      : due ? 'Ada PR baru, tenggat ' + _kabarDay_(new Date(due + 'T12:00:00Z')) : _kabarNamed_('Ada PR baru', m.name), url: _notifUrl_('pr'), tag: 'pr' })];
  }
  if (g.jenis === 'selesai') {
    var line = '', s = null, row = ctx.rowOf(g.memberId);
    g.rows.forEach(function(r) { if (r.pesan) line = r.pesan; });
    s = ctx.all.filter(function(x) { return String(x.id) === last.ref && String(x.status).toLowerCase() === 'completed'; })[0];
    if (!s || !row || now - new Date(s.start).getTime() > KABAR_STALE_MS) return [];   // coach merapikan sesi lama: diam
    var cs = _kabarCoach_(s.coachId, g.memberId), used = parseInt(row[9], 10) || 0, pic = null;
    try { pic = _kabarDonePic_(s, row, ctx.all); } catch (e) { Logger.log('Struk gagal: ' + e); pic = { t: 'balok', n: used }; }
    var text = used > 0 && used >= (parseInt(row[8], 10) || Infinity) ? _kabarNamed_('Paket ' + parseInt(row[8], 10) + ' sesi selesai', m.name) : used > 0 ? _kabarNamed_('Sesi ke-' + used + ' selesai', m.name) : _kabarNamed_('Sesi selesai', m.name);
    return [Object.assign(base, { kind: 'selesai', slot: String(s.id), title: cs.label, body: _kabarBody_(text, line), url: _notifUrl_(pic.t === 'paket' ? 'paketsaya' : 'struk', s.id), tag: 'selesai-' + s.id, data: _kabarData_(cs, pic) })];
  }
  return [];
}

/** Catatan yang sudah matang → pesan. done() menghapus catatannya; panggil sesudah pesannya masuk PushOutbox. */
function _kabarDrain_(ctxOf, now) {
  var none = { msgs: [], done: function() {} };
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(KABAR_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return none;
  var rows = sheet.getDataRange().getValues().slice(1).map(function(r, i) {
    return { rowNum: i + 2, id: String(r[0]), at: Number(r[1]) || 0, memberId: String(r[2]).trim(), jenis: String(r[3]), ref: String(r[4]), awal: String(r[5]), pesan: String(r[6]), coachId: String(r[7]) };
  });
  var q = _kabarReady_(rows, now), drop = q.stale.slice(), msgs = [];
  q.ready.forEach(function(g) {
    drop = drop.concat(g.rows);
    try { msgs = msgs.concat(g.jenis === 'sesi' ? _kabarSesiMsgs_(g, ctxOf(), now) : _kabarOther_(g, ctxOf(), now)); } catch (e) { Logger.log('Kabar klien dilewati: ' + e); }
  });
  msgs.forEach(function(m) { m.quiet = 'klien'; });
  _kabarLog_(msgs, now);
  return { msgs: msgs, done: function() { drop.map(function(r) { return r.rowNum; }).sort(function(a, b) { return b - a; }).forEach(function(n) { sheet.deleteRow(n); }); } };
}

/** Simpan pesan yang sudah jadi untuk lonceng klien. Baris lebih tua dari KABAR_LOG_DAYS dibuang. Tidak pernah melempar. */
function _kabarLog_(msgs, now) {
  if (!msgs.length) return;
  try {
    var sheet = getOrCreateSheet_(KABAR_LOG_SHEET, KABAR_LOG_HEADERS), ids = {};
    msgs.forEach(function(m, i) {
      var id = m.target.slice(2);
      ids[id] = true;
      _appendRow_(sheet, ['KL-' + now + '-' + i, new Date(now).toISOString(), id, m.kind, m.body, m.url || '', m.title]);
    });
    var at = sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).getValues(), old = 0;
    while (old < at.length && Date.parse(String(at[old][0])) < now - KABAR_LOG_DAYS * 86400000) old++;
    if (old) sheet.deleteRows(2, old);
    _bumpMember_(Object.keys(ids));
  } catch (e) { Logger.log('Lonceng klien tidak terisi: ' + e); }
}

/** Pesan coach untuk lonceng satu klien (_notifCalc_): [{id, at, jenis, isi, url, dari}]. */
function _kabarLogOf_(memberId) {
  if (!_kabarOn_()) return [];
  return _sheetRowsMemo_(KABAR_LOG_SHEET).filter(function(r) { return String(r[2]).trim() === memberId; })
    .map(function(r) { return { id: String(r[0]), at: String(r[1]), jenis: String(r[3]), isi: String(r[4]), url: String(r[5]), dari: String(r[6]) }; });
}

/** Dari _pushPlan_: semua pesan klien Fase AS. */
function _kabarPlan_(now, subs) {
  var has = {}, ctx = null, parts = _wibParts_(now);
  subs.forEach(function(s) { if (s.role === 'member') has[s.memberId] = true; });
  var ctxOf = function() { return ctx || (ctx = _kabarCtx_()); };
  var q = _kabarDrain_(ctxOf, now.getTime());
  if (!Object.keys(has).length) return q;   // belum ada yang menyalakan notifikasi: hanya lonceng yang diisi
  var msgs = q.msgs.concat(_kabarSesiReminders_(ctxOf(), now, parts, _pushHour_('sesi-besok', parts), has));
  var hm = _pushHour_('makan-sore', parts);
  if (_pushDue_(parts, hm)) msgs = msgs.concat(_kabarMakan_(_loadClientPools_().all.filter(function(c) { return has[c.id]; }), _nutBulkLogged_(parts.date), parts.date + 'T' + ('0' + hm).slice(-2)));
  return { msgs: msgs, done: q.done };
}
