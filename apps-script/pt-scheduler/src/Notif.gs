// Pusat pemberitahuan coach (2026-12, docs/notif). Di mesin baru (Supabase) Telegram tidak ada lagi; pemberitahuan
// coach dari kirimNotifTelegram_ dikirim sebagai push ke perangkat coach (NOTIF_PUSH_ALERTS=true). File ini memberi
// tiap pemberitahuan JENIS (grup yang bisa dimatikan per perangkat), teks push yang bersih (tanpa emoji, tanpa HTML,
// tanpa nomor WA), tautan ke layar yang tepat, dan jam tenang (21:00–06:00 WIB: yang tidak mendesak ditahan sampai pagi).
// Pemanggil cukup menambah opts.type (dan bila perlu opts.push = {title, body}, opts.url, opts.at) ke kirimNotifTelegram_.

// Grup notifikasi coach, urut seperti di Pengaturan. [id, nyala bawaan]. Grup yang mati bawaan disimpan sebagai "+id"
// bila coach menyalakannya (lihat _pushEffOff_), jadi perangkat lama tidak tiba-tiba menerima jenis baru yang ramai.
var NOTIF_ADMIN_GROUPS = [
  ['sesi', true], ['booking', true], ['batal', true], ['klien', true], ['perpanjangan', true], ['cuti', true],
  ['ulasan', true], ['bayar', true], ['paket', true], ['kesehatan', true], ['data', true], ['keamanan', true], ['pengingat', true], ['aktivitas', false]
];

// Jenis → grup. push:false = grup itu sudah punya push sendiri (_pushEvent_ / _rvPush_), jadi tidak dikirim dua kali.
// urgent:true = tidak ditahan jam tenang.
var NOTIF_TYPES = {
  'booking':      { g: 'booking' },
  'reschedule':   { g: 'booking' },
  'batal':        { g: 'batal' },
  'klien-baru':   { g: 'klien' },
  'daftar-lagi':  { g: 'perpanjangan' },   // klien lama mendaftar lagi lewat form (bukan lewat portal)
  'ganti-coach':  { g: 'klien' },   // GantiCoach.gs
  'kesehatan':    { g: 'kesehatan' },
  'data':         { g: 'data' },
  'keamanan':     { g: 'keamanan', urgent: true },
  'kalender':     { g: 'keamanan' },   // Fase AY: izin Google Calendar dicabut
  'aktivitas':    { g: 'aktivitas' },
  'cuti':         { g: 'cuti', push: false },
  'perpanjangan': { g: 'perpanjangan', push: false },
  'ulasan':       { g: 'ulasan', push: false },
  'bayar':        { g: 'bayar' },   // Keuangan Gelombang 3: klien mengirim bukti bayar
  'ringkasan':    { g: 'aktivitas', push: false }   // daftar harian / laporan: tetap lewat email, terlalu panjang untuk push
};

// Bunyi hanya untuk yang perlu ditindak (Zan, 26 Des 2026): sisanya tetap datang, tanpa suara dan tanpa getar.
var NOTIF_LOUD = ['booking', 'batal', 'perpanjangan', 'bayar', 'keamanan', 'tes'];
/** Murni: pemberitahuan coach ini datang tanpa suara? */
function _notifSilent_(kind) { return NOTIF_LOUD.indexOf(_pushGroupOf_(kind)) === -1; }

var NOTIF_QUIET_DEFAULT = '21-6';        // jam tenang WIB (Zan, 13 Des 2026). Script Property NOTIF_QUIET: "22-5", atau "off".
var NOTIF_URGENT_SOON_MS = 12 * 3600000; // sesi yang mulai dalam 12 jam: tidak ditahan

function _notifAdminGroups_() { return NOTIF_ADMIN_GROUPS.map(function(x) { return x[0]; }); }
function _notifAdminDefaultOff_() { return NOTIF_ADMIN_GROUPS.filter(function(x) { return !x[1]; }).map(function(x) { return x[0]; }); }

/** Murni: daftar grup yang MATI untuk satu perangkat, dari isi sel "Mati" (grup mati, atau "+grup" untuk grup mati bawaan yang dinyalakan). */
function _pushEffOff_(role, raw) {
  raw = raw || [];
  var defOff = role === 'admin' ? _notifAdminDefaultOff_() : [];
  var groups = role === 'admin' ? _notifAdminGroups_() : PUSH_GROUPS_KABAR;
  var out = raw.filter(function(g) { return g.charAt(0) !== '+' && defOff.indexOf(g) === -1; });
  defOff.forEach(function(g) { if (raw.indexOf('+' + g) === -1 && out.indexOf(g) === -1) out.push(g); });
  return out.filter(function(g) { return groups.indexOf(g) !== -1 || g === 'info'; });
}

/** Murni: kebalikan _pushEffOff_: daftar grup mati dari browser → isi sel. */
function _pushRawOff_(role, off) {
  var defOff = role === 'admin' ? _notifAdminDefaultOff_() : [];
  var raw = off.filter(function(g) { return defOff.indexOf(g) === -1; });
  defOff.forEach(function(g) { if (off.indexOf(g) === -1) raw.push('+' + g); });
  return raw;
}

/** Murni: jam tenang dari properti. null = mati. */
function _notifQuietOf_(prop) {
  var s = String(prop == null || prop === '' ? NOTIF_QUIET_DEFAULT : prop).trim().toLowerCase();
  var m = /^(\d{1,2})\s*-\s*(\d{1,2})$/.exec(s);
  if (!m) return null;
  var from = Number(m[1]), to = Number(m[2]);
  if (from > 23 || to > 23 || from === to) return null;
  return { from: from, to: to };
}

/** Murni: ms waktu paling awal pesan boleh dikirim. 0 = sekarang. nowMs dalam UTC; jam dihitung di WIB (UTC+7). */
function _notifQuietUntil_(nowMs, quiet) {
  if (!quiet) return 0;
  var W = _tzOffMs_(nowMs), d = new Date(nowMs + W), h = d.getUTCHours();
  var inQuiet = quiet.from < quiet.to ? (h >= quiet.from && h < quiet.to) : (h >= quiet.from || h < quiet.to);
  if (!inQuiet) return 0;
  var day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  var until = day + quiet.to * 3600000;
  if (until <= nowMs + W) until += 86400000;
  return until - W;
}

function _notifSendAfter_(nowMs, msg, quiet) {
  if (msg.urgent) return 0;
  if (msg.at && Number(msg.at) - nowMs < NOTIF_URGENT_SOON_MS) return 0;
  return _notifQuietUntil_(nowMs, quiet || _notifQuietOf_(_pushProp_('NOTIF_QUIET')));
}

/** Murni: "Sen 14 Des 10:00" (WIB). */
function _notifWhen_(d) {
  d = d instanceof Date ? d : new Date(d);
  if (isNaN(d.getTime())) return '';
  var W = new Date(d.getTime() + _tzOffMs_(d.getTime()));
  var hari = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][W.getUTCDay()];
  var bln = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][W.getUTCMonth()];
  return hari + ' ' + W.getUTCDate() + ' ' + bln + ' ' + ('0' + W.getUTCHours()).slice(-2) + ':' + ('0' + W.getUTCMinutes()).slice(-2);
}

function _notifFirst_(name) { return String(name || '').trim().split(/\s+/)[0] || 'Klien'; }

/**
 * Murni: teks Telegram lama → {title, body} untuk push: tanpa HTML, tanpa emoji, tanpa tautan atau nomor WA,
 * judul HURUF BESAR jadi kalimat biasa.
 */
function _notifPlain_(pesan) {
  var plain = String(pesan == null ? '' : pesan).replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  var lines = plain.split(/\r?\n/).map(function(x) {
    return x.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu, '').replace(/\s+/g, ' ').trim();
  }).filter(function(x) {
    return x && !/https?:\/\/|wa\.me|no wa\b|whatsapp:/i.test(x) && !/^(chat|kirim wa)\b/i.test(x);
  });
  if (!lines.length) return { title: '', body: '' };
  var title = lines[0].replace(/[!:]+$/, '').trim();
  if (title === title.toUpperCase() && /[A-Z]/.test(title)) title = title.charAt(0) + title.slice(1).toLowerCase();
  return { title: title, body: lines.slice(1).join(' · ') };
}

/**
 * Pemberitahuan coach sebagai push (dipanggil dari kirimNotifTelegram_). Tanpa NOTIF_PUSH_ALERTS=true tidak terjadi
 * apa-apa (Apps Script lama tidak berubah). opts: {type, push: {title, body}, url, at (ms mulai sesi), slot}.
 */
function _notifPushAlert_(pesan, opts) {
  opts = opts || {};
  if (_pushProp_('NOTIF_PUSH_ALERTS') !== 'true' || !_pushOn_()) return 0;
  var t = NOTIF_TYPES[opts.type] || NOTIF_TYPES.aktivitas;
  if (t.push === false) return 0;
  var p = opts.push && opts.push.title ? { title: String(opts.push.title), body: String(opts.push.body || '') } : _notifPlain_(pesan);
  if (!p.title) return 0;
  var title = _pushClip_(p.title, 60), body = _pushClip_(p.body, 160) || title;
  var slot = opts.slot ? String(opts.slot) : _sha256Hex_(title + '|' + body).slice(0, 12) + '-' + Date.now();
  return _pushEvent_({ target: 'admin', kind: t.g, slot: slot, title: title, body: body,
    url: opts.url || '/', at: opts.at || 0, urgent: !!t.urgent, quiet: true, tag: t.g + '-' + slot });
}

/** Tautan ke layar di panel (dibuka saat notifikasi diketuk). */
function _notifUrl_(what, id) { return '/?buka=' + encodeURIComponent(what) + (id ? '&id=' + encodeURIComponent(String(id)) : ''); }

// ---- Pengaturan Notifikasi (Fase AL Wave 2) ----------------------------------------

var NOTIF_QUIET_CHOICES = ['21-6', '22-5', 'off'];

/** Murni: satu pesan tes untuk satu perangkat. */
function _notifTestMsg_(role, memberId, subId) {
  return { target: role === 'admin' ? 'admin' : (role === 'gizi' ? 'g:' : 'm:') + memberId, kind: 'tes', slot: String(Date.now()), onlySub: subId,
    title: 'Tes notifikasi', body: 'Notifikasi di perangkat ini sudah jalan.', url: '/', tag: 'tes' };
}

function _notifSendTest_(role, memberId, endpoint) {
  if (!_pushOn_()) throw new Error('Notifikasi belum diaktifkan oleh admin.');
  var id = _pushSubId_(String(endpoint || ''));
  var mine = _pushSubsAll_().filter(function(s) { return s.id === id && s.role === role && s.memberId === memberId; });
  if (!mine.length) throw new Error('Perangkat ini belum mengaktifkan notifikasi.');
  if (!_throttle_('push-test-' + id, 15)) throw new Error('Tunggu sebentar sebelum tes lagi.');
  var n = _locked_(function() { return _pushEnqueue_([_notifTestMsg_(role, memberId, id)], mine); });
  if (n) _pushKick_();
  return { status: 'success', sent: n };
}

/** Admin: kirim satu notifikasi tes ke perangkat ini. */
function sendAdminTestPush(token, endpoint) { requireAdmin_(token); var o = _pushAdm_(); return _notifSendTest_(o.role, o.id, endpoint); }

/** Klien: kirim satu notifikasi tes ke perangkat ini (member dari token). */
function sendMyTestPush(memberToken, endpoint) { var m = requireMember_(memberToken); return _notifSendTest_('member', String(m.row[0]).trim(), endpoint); }

/** Admin: jam tenang pemberitahuan coach ('21-6' bawaan, '22-5', 'off'). */
function setNotifQuiet(token, value) {
  requireAdmin_(token);
  var v = String(value || '').trim();
  if (NOTIF_QUIET_CHOICES.indexOf(v) === -1) throw new Error('Pilihan jam tenang tidak dikenal.');
  var props = PropertiesService.getScriptProperties();
  if (v === NOTIF_QUIET_DEFAULT) props.deleteProperty('NOTIF_QUIET'); else props.setProperty('NOTIF_QUIET', v);
  return { status: 'success', quiet: v };
}

/** Nilai jam tenang untuk layar (selalu salah satu NOTIF_QUIET_CHOICES). */
function _notifQuietChoice_() {
  var q = _notifQuietOf_(_pushProp_('NOTIF_QUIET'));
  if (!q) return 'off';
  var v = q.from + '-' + q.to;
  return NOTIF_QUIET_CHOICES.indexOf(v) === -1 ? NOTIF_QUIET_DEFAULT : v;
}

// ---- Daftar pemberitahuan coach + "Kirim pengingat" (Fase AL Wave 3, T-3303) -----------------------------------
// Tiap pemberitahuan coach (kirimNotifTelegram_) dan tiap daftar pengingat WhatsApp (_rmdSendDigest_) disimpan 30 hari
// di sheet NotifLog, terlepas dari push / Telegram / email. Panel membacanya lewat lonceng (getNotifCenter).
// Daftar pengingat berisi tautan wa.me (nomor klien): hanya untuk pemilik, tidak pernah ke push, cache admin, atau publik.

var NOTIF_LOG_SHEET = 'NotifLog';
var NOTIF_LOG_HEADERS = ['ID', 'Waktu', 'Coach ID', 'Jenis', 'Judul', 'Isi', 'URL', 'Data', 'Terkirim'];
var NOTIF_LOG_DAYS = 30;          // disimpan 30 hari
var NOTIF_LIST_MAX = 100;         // paling banyak yang dikirim ke lonceng
var NOTIF_RMD_DAYS = 2;           // daftar pengingat: hari ini dan kemarin
var NOTIF_RMD_DATA_MAX = 45000;   // batas isi sel (Sheets: 50.000 karakter)

function _notifLogSheet_() { return getOrCreateSheet_(NOTIF_LOG_SHEET, NOTIF_LOG_HEADERS); }
function _notifLogOn_() { return _pushProp_('NOTIF_BELL') !== 'false'; }

function _notifLogRows_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(NOTIF_LOG_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, NOTIF_LOG_HEADERS.length).getValues();
}

function _notifId_() { return 'N' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }

/** Simpan satu pemberitahuan coach (dipanggil kirimNotifTelegram_). Teks sama dengan push: tanpa HTML, emoji, nomor. */
function _notifLogAlert_(pesan, opts) {
  opts = opts || {};
  if (!_notifLogOn_()) return null;
  var t = NOTIF_TYPES[opts.type] || NOTIF_TYPES.aktivitas;
  var p = opts.push && opts.push.title ? { title: String(opts.push.title), body: String(opts.push.body || '') } : _notifPlain_(pesan);
  if (!p.title) return null;
  var coach = '';
  try { coach = _notifCoachOf_(opts); } catch (e) { coach = ''; }
  var id = _notifId_();
  _appendRow_(_notifLogSheet_(), [id, new Date().toISOString(), coach, t.g, _pushClip_(p.title, 80), _pushClip_(p.body, 240), String(opts.url || ''), '', '']);
  return id;
}

/**
 * Murni: isi daftar pengingat untuk disimpan. items = [{name, phone, fact, text}] seperti _rmdDigestMessage_.
 * Isi terlalu panjang dipotong dari belakang (sisanya dihitung di `more`).
 */
function _notifRmdData_(dateIso, dateLabel, items, noPhone) {
  var out = { d: dateIso, l: String(dateLabel || ''), i: [], np: (noPhone || []).length, more: 0 };
  var size = 200;
  items.forEach(function(it) {
    var row = { n: _rmdButtonLabel_(it.name, ''), f: String(it.fact || ''), u: _waLink_(it.phone, it.text) };
    var len = JSON.stringify(row).length;
    if (size + len > NOTIF_RMD_DATA_MAX) { out.more++; return; }
    size += len; out.i.push(row);
  });
  return out;
}

/**
 * Simpan daftar pengingat WhatsApp hari ini (dipanggil _rmdSendDigest_), sekali per jenis dan slot, lalu push ke coach
 * "Kirim pengingat". true = tersimpan (sekarang atau sebelumnya).
 */
function _notifLogDigest_(title, dateLabel, items, noPhone) {
  if (!_notifLogOn_() || !items || !items.length) return false;
  var job = _rmdCurJob_;
  if (!job) return false;   // hanya dari tick pengingat; "Kirim tes" di Pengaturan tidak membuat daftar
  var id = 'P-' + String(job.jenis) + '-' + String(job.slot);
  // Dipanggil dari tick pengingat, yang sudah memegang script lock.
  var sh = _notifLogSheet_();
  if (_notifLogRows_().some(function(r) { return String(r[0]) === id; })) return true;
  var data = _notifRmdData_(_todayWib_(), dateLabel, items, noPhone);
  var body = title + ' · ' + items.length + ' klien';
  _appendRow_(sh, [id, new Date().toISOString(), '', 'pengingat', String(title), body, _notifUrl_('pengingat', id), JSON.stringify(data), '']);
  try {
    if (_pushProp_('NOTIF_PUSH_ALERTS') === 'true' && _pushOn_()) {
      _pushEvent_({ target: 'admin', kind: 'pengingat', slot: id, title: 'Kirim pengingat', body: body,
        url: _notifUrl_('pengingat', id), quiet: true, tag: 'pengingat-' + id });
    }
  } catch (e) { Logger.log('Push pengingat gagal: ' + e); }
  return true;
}

/**
 * T-3508: pesan diubah di Pengaturan sesudah daftar "Kirim pengingat" hari ini dibuat → teks di tautan wa.me klien yang
 * belum dikirimi diganti. Urutan, jumlah, dan tanda terkirim tidak berubah; tidak ada push, email, atau Telegram baru.
 * Klien yang tidak ada lagi di hitungan ulang (mis. sesinya batal) tetap memakai tautan lama. @returns {number} tautan yang diganti.
 */
function _notifRewriteDigests_(jenisList) {
  if (!jenisList || !jenisList.length || !_notifLogOn_()) return 0;
  return _locked_(function() {
    var today = _todayWib_(), now = new Date(), n = 0;
    _notifLogRows_().forEach(function(r, i) {
      if (String(r[3]) !== 'pengingat' || !String(r[7])) return;
      var job = REMINDER_JOBS.filter(function(j) { return jenisList.indexOf(j.jenis) !== -1 && String(r[0]).indexOf('P-' + j.jenis + '-' + today + 'T') === 0; })[0];
      if (!job) return;
      var data = JSON.parse(String(r[7]));
      var cur = _rmdCurJob_ = { jenis: job.jenis, slot: String(r[0]).slice(('P-' + job.jenis + '-').length), rewrite: true, items: null };
      try { _rmdHandlerFn_(job.handler)({ slot: cur.slot, now: now }); } finally { _rmdCurJob_ = null; }
      var fresh = {}, keyOf = function(name, url) { return name + '|' + String(url).split('?')[0]; };
      _notifRmdData_(today, '', cur.items || [], []).i.forEach(function(x) { fresh[keyOf(x.n, x.u)] = x.u; });
      var sent = String(r[8] || '').split(',').filter(String).map(Number), changed = 0;
      (data.i || []).forEach(function(x, k) {
        var u = fresh[keyOf(x.n, x.u)];
        if (!u || u === x.u || sent.indexOf(k) !== -1) return;
        x.u = u; changed++;
      });
      var text = JSON.stringify(data);
      if (!changed || text.length > 50000) return;   // batas sel Sheets
      _notifLogSheet_().getRange(i + 2, 8).setValue(text);
      n += changed;
    });
    return n;
  });
}

/** Hapus baris lebih tua dari 30 hari (dari tick pengingat jam 03). */
function _notifLogPrune_(now) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(NOTIF_LOG_SHEET);
  if (!sh || sh.getLastRow() < 2) return 0;
  var cut = (now || new Date()).getTime() - NOTIF_LOG_DAYS * 86400000;
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues(), n = 0;
  for (var i = 0; i < rows.length; i++) { var t = Date.parse(String(rows[i][1])); if (isFinite(t) && t < cut) n++; else break; }
  if (n) sh.deleteRows(2, n);
  // Daftar pengingat memuat nomor klien di tautan wa.me: isinya dikosongkan setelah 3 hari (judul tetap).
  if (sh.getLastRow() >= 2) {
    var left = sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues(), wipe = now ? now.getTime() - 3 * 86400000 : Date.now() - 3 * 86400000;
    left.forEach(function(r, i) {
      var t = Date.parse(String(r[1]));
      if (String(r[3]) === 'pengingat' && String(r[7]) && isFinite(t) && t < wipe) sh.getRange(i + 2, 8).setValue('');
    });
  }
  return n;
}

/** Kunci "sudah dilihat" per pemilik / coach. */
function _notifSeenKey_() { return _coachScope_ ? 'NOTIF_SEEN_C_' + _coachScope_.id : 'NOTIF_SEEN_ADMIN'; }

/**
 * Murni: isi lonceng dari baris NotifLog. coachId = '' untuk pemilik (semua), atau id coach (hanya miliknya, tanpa pengingat).
 */
function _notifCenterCalc_(rows, ctx) {
  ctx = ctx || {};
  var now = ctx.now || Date.now(), seen = String(ctx.seenAt || ''), coach = String(ctx.coachId || '');
  var cut = now - NOTIF_LOG_DAYS * 86400000, rmdCut = String(ctx.today || '');
  var items = [], rmd = [];
  rows.forEach(function(r) {
    var at = String(r[1]), t = Date.parse(at);
    if (!isFinite(t) || t < cut) return;
    var g = String(r[3]);
    if (g === 'pengingat') {
      if (coach) return;
      var d = {};
      try { d = JSON.parse(String(r[7] || '{}')); } catch (e) { d = {}; }
      if (!d.d || (rmdCut && _lvDays_(d.d, rmdCut) >= NOTIF_RMD_DAYS)) return;
      var sent = String(r[8] || '').split(',').filter(String).map(Number);
      rmd.push({ id: String(r[0]), at: at, title: String(r[4]), label: d.l || '', date: d.d, np: d.np || 0, more: d.more || 0,
        items: (d.i || []).map(function(x, k) { return { n: x.n, f: x.f, u: x.u, sent: sent.indexOf(k) !== -1 }; }) });
      return;
    }
    if (coach && String(r[2]) !== coach) return;
    items.push({ id: String(r[0]), at: at, g: g, title: String(r[4]), body: String(r[5]), url: String(r[6]), fresh: at > seen });
  });
  items.sort(function(a, b) { return a.at < b.at ? 1 : (a.at > b.at ? -1 : 0); });
  rmd.sort(function(a, b) { return a.at < b.at ? 1 : (a.at > b.at ? -1 : 0); });
  var todo = rmd.filter(function(p) { return p.date === rmdCut; }).reduce(function(s, p) { return s + p.items.filter(function(x) { return !x.sent; }).length; }, 0);
  return { items: items.slice(0, NOTIF_LIST_MAX), pengingat: rmd, unread: items.filter(function(x) { return x.fresh; }).length, todo: todo, seenAt: seen };
}

function _notifCenter_() {
  var seen = String(PropertiesService.getScriptProperties().getProperty(_notifSeenKey_()) || '');
  var c = _notifLogOn_() ? _notifCenterCalc_(_notifLogRows_(), { seenAt: seen, coachId: _coachScope_ ? _coachScope_.id : '', today: _todayWib_() })
    : { items: [], pengingat: [], unread: 0, todo: 0, seenAt: seen, off: true };
  var xnk = _xlBell_(seen, NOTIF_LOG_DAYS);   // T-3554: kabar dari Content Manager
  if (!xnk.length) return c;
  c.items = c.items.concat(xnk).sort(function(a, b) { return a.at < b.at ? 1 : (a.at > b.at ? -1 : 0); }).slice(0, NOTIF_LIST_MAX);
  c.unread += xnk.filter(function(x) { return x.fresh; }).length;
  return c;
}

/** Ringkas untuk getAdminBootstrap: hanya angka (tanpa tautan wa.me). */
function _notifBellInfo_() {
  if ((!_notifLogOn_() && !_xl_()) || _scopeGizi_()) return null;
  try { var c = _notifCenter_(); return { unread: c.unread, todo: c.todo }; } catch (e) { return null; }
}

/** Admin / coach: isi lonceng (30 hari) + daftar pengingat WhatsApp hari ini dan kemarin (pemilik saja). */
function getNotifCenter(token) {
  requireAdmin_(token);
  return _notifCenter_();
}

/** Admin / coach: semua pemberitahuan sudah dilihat (sampai `at`, ISO; kosong = sekarang). */
function markNotifCenterSeen(token, at) {
  requireAdmin_(token);
  var v = String(at || '');
  if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v)) v = new Date().toISOString();
  var props = PropertiesService.getScriptProperties(), key = _notifSeenKey_();
  if (String(props.getProperty(key) || '') < v) props.setProperty(key, v);
  return { status: 'success', seenAt: v };
}

/** Pemilik: tandai satu klien di daftar pengingat sudah dikirim (on=false membatalkan). */
function markReminderSent(token, id, index, on) {
  requireAdmin_(token);
  var k = parseInt(index, 10);
  if (!(k >= 0)) throw new Error('Data tidak valid.');
  return _locked_(function() {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(NOTIF_LOG_SHEET);
    var rows = _notifLogRows_();
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][0]) !== String(id) || String(rows[i][3]) !== 'pengingat') continue;
      var sent = String(rows[i][8] || '').split(',').filter(String).map(Number).filter(function(x) { return x !== k; });
      if (on !== false) sent.push(k);
      sent.sort(function(a, b) { return a - b; });
      sh.getRange(i + 2, 9).setNumberFormat('@').setValue(sent.join(','));
      return { status: 'success', sent: sent };
    }
    throw new Error('Daftar pengingat tidak ditemukan.');
  });
}
