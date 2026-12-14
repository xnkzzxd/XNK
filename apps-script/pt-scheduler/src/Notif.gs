// Pusat pemberitahuan coach (2026-12, docs/notif). Di mesin baru (Supabase) Telegram tidak ada lagi; pemberitahuan
// coach dari kirimNotifTelegram_ dikirim sebagai push ke perangkat coach (NOTIF_PUSH_ALERTS=true). File ini memberi
// tiap pemberitahuan JENIS (grup yang bisa dimatikan per perangkat), teks push yang bersih (tanpa emoji, tanpa HTML,
// tanpa nomor WA), tautan ke layar yang tepat, dan jam tenang (21:00–06:00 WIB: yang tidak mendesak ditahan sampai pagi).
// Pemanggil cukup menambah opts.type (dan bila perlu opts.push = {title, body}, opts.url, opts.at) ke kirimNotifTelegram_.

// Grup notifikasi coach, urut seperti di Pengaturan. [id, nyala bawaan]. Grup yang mati bawaan disimpan sebagai "+id"
// bila coach menyalakannya (lihat _pushEffOff_), jadi perangkat lama tidak tiba-tiba menerima jenis baru yang ramai.
var NOTIF_ADMIN_GROUPS = [
  ['sesi', true], ['booking', true], ['batal', true], ['klien', true], ['perpanjangan', true], ['cuti', true],
  ['ulasan', true], ['bayar', true], ['kesehatan', true], ['data', true], ['keamanan', true], ['aktivitas', false]
];

// Jenis → grup. push:false = grup itu sudah punya push sendiri (_pushEvent_ / _rvPush_), jadi tidak dikirim dua kali.
// urgent:true = tidak ditahan jam tenang.
var NOTIF_TYPES = {
  'booking':      { g: 'booking' },
  'reschedule':   { g: 'booking' },
  'batal':        { g: 'batal' },
  'klien-baru':   { g: 'klien' },
  'kesehatan':    { g: 'kesehatan' },
  'data':         { g: 'data' },
  'keamanan':     { g: 'keamanan', urgent: true },
  'aktivitas':    { g: 'aktivitas' },
  'cuti':         { g: 'cuti', push: false },
  'perpanjangan': { g: 'perpanjangan', push: false },
  'ulasan':       { g: 'ulasan', push: false },
  'bayar':        { g: 'bayar' },   // Keuangan Gelombang 3: klien mengirim bukti bayar
  'ringkasan':    { g: 'aktivitas', push: false }   // daftar harian / laporan: tetap lewat email, terlalu panjang untuk push
};

var NOTIF_QUIET_DEFAULT = '21-6';        // jam tenang WIB (Zan, 13 Des 2026). Script Property NOTIF_QUIET: "22-5", atau "off".
var NOTIF_URGENT_SOON_MS = 12 * 3600000; // sesi yang mulai dalam 12 jam: tidak ditahan

function _notifAdminGroups_() { return NOTIF_ADMIN_GROUPS.map(function(x) { return x[0]; }); }
function _notifAdminDefaultOff_() { return NOTIF_ADMIN_GROUPS.filter(function(x) { return !x[1]; }).map(function(x) { return x[0]; }); }

/** Murni: daftar grup yang MATI untuk satu perangkat, dari isi sel "Mati" (grup mati, atau "+grup" untuk grup mati bawaan yang dinyalakan). */
function _pushEffOff_(role, raw) {
  raw = raw || [];
  var defOff = role === 'admin' ? _notifAdminDefaultOff_() : [];
  var groups = role === 'admin' ? _notifAdminGroups_() : PUSH_GROUPS_MEMBER;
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
  var W = 7 * 3600000, d = new Date(nowMs + W), h = d.getUTCHours();
  var inQuiet = quiet.from < quiet.to ? (h >= quiet.from && h < quiet.to) : (h >= quiet.from || h < quiet.to);
  if (!inQuiet) return 0;
  var day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  var until = day + quiet.to * 3600000;
  if (until <= nowMs + W) until += 86400000;
  return until - W;
}

function _notifSendAfter_(nowMs, msg) {
  if (msg.urgent) return 0;
  if (msg.at && Number(msg.at) - nowMs < NOTIF_URGENT_SOON_MS) return 0;
  return _notifQuietUntil_(nowMs, _notifQuietOf_(_pushProp_('NOTIF_QUIET')));
}

/** Murni: "Sen 14 Des 10:00" (WIB). */
function _notifWhen_(d) {
  d = d instanceof Date ? d : new Date(d);
  if (isNaN(d.getTime())) return '';
  var W = new Date(d.getTime() + 7 * 3600000);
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
  return { target: role === 'admin' ? 'admin' : 'm:' + memberId, kind: 'tes', slot: String(Date.now()), onlySub: subId,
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
function sendAdminTestPush(token, endpoint) { requireAdmin_(token); return _notifSendTest_('admin', 'admin', endpoint); }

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
