// =============================================================================
// Fase AT gelombang 6 bagian 2 (T-3885): konsultasi dengan dietisien.
//   - Jam kerja, libur, lama, jeda, cara (online / tatap muka), link Meet dan tempat ada di kolom sendiri di `AhliGizi`,
//     terpisah dari jam studio dan jam coach. Konsultasi punya sheet sendiri `KonsulGizi`, bukan Schedules.
//   - Klien hanya bisa booking dengan paket gizi yang berlaku pada tanggal itu dan masih punya sisa; klien bisa pindah jam,
//     tidak bisa membatalkan. Pemilik dan dietisien boleh menambah dengan tangan, juga tanpa paket (tidak dihitung).
//   - Terpakai bertambah saat konsultasi ditandai Selesai, sama seperti sesi latihan.
//   - Link Meet hanya sampai ke klien pada konsultasi online miliknya yang belum lewat.
// =============================================================================

const KG_SHEET = 'KonsulGizi';
const KG_HEADERS = ['ID', 'Member ID', 'Dietisien ID', 'Mulai', 'Selesai', 'Cara', 'Status', 'Paket Gizi ID', 'Dibuat Oleh', 'Dibuat Pada', 'Diubah Pada'];
const KG_DUR = [30, 45, 60, 90], KG_JEDA = [0, 5, 10, 15, 30];
const KG = { dur: 60, rentang: 3, liburMax: 30, mundurHari: 7, riwayat: 6, ingatMin: 10, ingatMaks: 65 };

/** 'HH:MM' → menit, atau -1. Hanya kelipatan 5 menit; 24:00 boleh sebagai akhir. */
function _kgMin_(t) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(t || ''));
  if (!m) return -1;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) > 59 || v > 1440 || v % 5 ? -1 : v;
}

/** Isi sel → pengaturan konsultasi seorang dietisien. Belum diatur = tanpa jam kerja. r = baris AhliGizi. */
function _kgAtur_(r) {
  const js = function(v, d) { try { return v ? JSON.parse(String(v)) || d : d; } catch (e) { return d; } };
  const dur = Number(r[11]), jeda = Number(r[12]), cara = String(r[13] || '');
  return { jam: js(r[9], {}), libur: js(r[10], []), dur: KG_DUR.indexOf(dur) !== -1 ? dur : KG.dur, jeda: KG_JEDA.indexOf(jeda) !== -1 ? jeda : 0,
    cara: ['online', 'tatap', 'keduanya'].indexOf(cara) !== -1 ? cara : 'online', link: String(r[14] || ''), tempat: String(r[15] || '') };
}
function _kgReady_(g) { return !!g && g.aktif && Object.keys(g.atur.jam).some(function(k) { return (g.atur.jam[k] || []).length; }); }

/** Murni: periksa isian pengaturan. jam = {0..6 (0 = Minggu): [['09:00','12:00'], …]}, libur = [{dari, sampai}]. */
function _kgCheck_(d, today) {
  d = d || {};
  const jam = {}, dur = Number(d.dur), jeda = Number(d.jeda || 0), cara = String(d.cara || '');
  for (let k = 0; k < 7; k++) {
    const list = d.jam && d.jam[k];
    if (!Array.isArray(list) || !list.length) continue;
    if (list.length > KG.rentang) throw new Error('Paling banyak ' + KG.rentang + ' rentang jam per hari.');
    let last = -1;
    jam[k] = list.map(function(r) { return [String((r || [])[0]), String((r || [])[1])]; }).sort(function(a, b) { return a[0] < b[0] ? -1 : 1; });
    jam[k].forEach(function(r) {
      const a = _kgMin_(r[0]), b = _kgMin_(r[1]);
      if (a < 0 || b < 0 || a >= b) throw new Error('Jam ' + HARI_ID_[k] + ' tidak valid: jam selesai harus sesudah jam mulai.');
      if (a < last) throw new Error('Jam ' + HARI_ID_[k] + ' saling tumpang tindih.');
      last = b;
    });
  }
  if (KG_DUR.indexOf(dur) === -1) throw new Error('Lama konsultasi harus 30, 45, 60 atau 90 menit.');
  if (KG_JEDA.indexOf(jeda) === -1) throw new Error('Jeda harus 0, 5, 10, 15 atau 30 menit.');
  if (['online', 'tatap', 'keduanya'].indexOf(cara) === -1) throw new Error('Pilih online, tatap muka, atau keduanya.');
  const link = _careStr_(d.link, 300, 'Link'), tempat = _careStr_(d.tempat, 120, 'Tempat').replace(/\s+/g, ' ');
  if (link && !/^https:\/\/[^\s"'<>\\]+\.[^\s"'<>\\]+$/.test(link)) throw new Error('Link harus diawali https://');
  if (cara !== 'tatap' && !link) throw new Error('Isi link Google Meet untuk konsultasi online.');
  if (cara !== 'online' && !tempat) throw new Error('Isi tempat untuk konsultasi tatap muka.');
  const libur = (Array.isArray(d.libur) ? d.libur : []).map(function(x) {
    const a = String((x || {}).dari || ''), b = String((x || {}).sampai || a);
    if (!_validDate_(a) || !_validDate_(b) || b < a) throw new Error('Tanggal libur tidak valid.');
    return { dari: a, sampai: b };
  }).filter(function(x) { return x.sampai >= today; }).sort(function(a, b) { return a.dari < b.dari ? -1 : 1; });
  if (libur.length > KG.liburMax) throw new Error('Libur paling banyak ' + KG.liburMax + '.');
  return { jam: jam, libur: libur, dur: dur, jeda: jeda, cara: cara, link: link, tempat: tempat };
}
const HARI_ID_ = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function _kgOff_(atur, date) { return atur.libur.some(function(x) { return x.dari <= date && date <= x.sampai; }); }

/**
 * Murni: jam mulai tiap hari. o = {atur, from, days, now (ms), books: [{s, e}] milik dietisien, busy: [{s, e}] milik klien, ok(date)}.
 * Hasil: [{d, off, jam: [{t, f}]}]; f = 1 kosong, 0 terisi atau lewat. off = libur atau tidak kerja.
 */
function _kgSlots_(o) {
  const out = [], dur = o.atur.dur * 60000, gap = o.atur.jeda * 60000;
  for (let i = 0; i < o.days; i++) {
    const d = _addDaysIso_(o.from, i), list = _kgOff_(o.atur, d) ? [] : o.atur.jam[_isoDow_(d)] || [], jam = [];
    const allowed = !o.ok || o.ok(d);
    list.forEach(function(r) {
      const b = _kgMin_(r[1]);
      for (let m = _kgMin_(r[0]); m + o.atur.dur <= b; m += o.atur.dur + o.atur.jeda) {
        const a = _tzAt_(d, _minText_(m)), z = a + dur;
        const hit = o.books.some(function(x) { return x.s < z + gap && x.e + gap > a; }) || o.busy.some(function(x) { return x.s < z && x.e > a; });
        jam.push({ t: _minText_(m), f: allowed && a > o.now && !hit ? 1 : 0 });
      }
    });
    out.push({ d: d, off: !jam.length, jam: jam });
  }
  return out;
}

/** Semua konsultasi yang tidak dibatalkan, urut waktu. */
function _kgAll_() {
  if (!_giziOn_()) return [];
  return _sheetRowsMemo_(KG_SHEET).filter(function(r) { return r[0] && r[6] !== 'batal'; }).map(function(r) {
    const s = new Date(r[3]).getTime(), e = new Date(r[4]).getTime();
    return { id: String(r[0]), memberId: String(r[1]).trim(), giziId: String(r[2]).trim(), s: s, e: e, cara: r[5] === 'tatap' ? 'tatap' : 'online', status: r[6] === 'selesai' ? 'selesai' : 'booking', paket: String(r[7] || '') };
  }).filter(function(x) { return x.s && x.e; }).sort(function(a, b) { return a.s - b.s; });
}
function _kgView_(x) { return { id: x.id, memberId: x.memberId, start: new Date(x.s).toISOString(), end: new Date(x.e).toISOString(), cara: x.cara, status: x.status, hitung: !!x.paket }; }

/** Murni: ID paket yang menanggung konsultasi pada `date`, atau ''. rows = paket klien, open = konsultasi klien yang belum selesai. */
function _kgPaket_(rows, open, date) {
  const p = (rows || []).filter(function(x) { return x.mulai <= date && date <= x.sampai && _kgSisa_(x, open) > 0; })[0];
  return p ? p.id : '';
}
function _kgSisa_(p, open) { return p.konsultasi - p.terpakai - open.filter(function(b) { return b.paket === p.id; }).length; }
/** Sisa konsultasi yang masih bisa dibooking, dan hari terakhirnya. */
function _kgLeft_(rows, open, today) {
  const live = (rows || []).filter(function(p) { return p.sampai >= today; });
  return { sisa: live.reduce(function(a, p) { return a + Math.max(0, _kgSisa_(p, open)); }, 0), sampai: live.reduce(function(a, p) { return p.sampai > a ? p.sampai : a; }, '') };
}

/** Sesi latihan klien yang belum dibatalkan, supaya konsultasi tidak menabraknya. */
function _kgBusy_(id) {
  return _getSchedulesAll_().filter(function(s) { return String(s.memberId).trim() === id && String(s.status || '').toLowerCase() !== 'cancelled'; })
    .map(function(s) { const a = new Date(s.start).getTime(); return { s: a, e: new Date(s.end || s.start).getTime() || a }; });
}

/** Jam kosong untuk satu klien. staff = tanpa batas paket. skip = konsultasi yang sedang dipindah. */
function _kgSlotsFor_(row, g, staff, skip) {
  const id = String(row[0]).trim(), all = _kgAll_().filter(function(x) { return x.id !== skip; }), today = _todayWib_();
  const rows = _pkzAll_()[id], open = all.filter(function(x) { return x.memberId === id && x.status === 'booking'; });
  let days = _portalHorizonDays_();
  if (!staff) { const end = _kgLeft_(rows, open, today).sampai; days = end ? Math.min(days, Math.round((Date.parse(end) - Date.parse(today)) / 864e5) + 1) : 0; }
  return { cara: g.atur.cara, dur: g.atur.dur, tempat: g.atur.tempat, gizi: { id: g.id, name: g.name },
    hari: _kgSlots_({ atur: g.atur, from: today, days: days, now: Date.now(), books: all.filter(function(x) { return x.giziId === g.id; }), busy: _kgBusy_(id),
      ok: staff ? null : function(d) { return !!_kgPaket_(rows, open, d); } }) };
}

function _kgOnOrThrow_() { if (!_giziOn_()) throw new Error('Fitur dietisien belum menyala.'); }
function _kgGiziOf_(row, msg) {
  const g = _giziById_(_memberGiziOf_(row));
  if (!g || !g.aktif) throw new Error(msg || 'Klien ini belum punya dietisien.');
  return g;
}

/**
 * Tulis satu konsultasi (baru, atau pindah bila id diisi). d = {id, start ISO, cara}. staff = pemilik / dietisien.
 * Jam yang baru saja terisi: {conflict: true}, tidak ada yang ditulis. Klien dan jam yang sama dua kali = baris yang sama.
 */
function _kgWrite_(row, d, staff, by) {
  const id = String(row[0]).trim(), s = new Date(String(d.start || '')).getTime(), now = Date.now();
  if (!s || s % 300000) throw new Error('Pilih tanggal dan jam dulu.');
  if (s <= now) throw new Error('Jam ini sudah lewat. Pilih jam lain.');
  return _locked_(function() {
    const all = _kgAll_(), old = d.id ? all.filter(function(x) { return x.id === String(d.id) && x.memberId === id; })[0] : null;
    if (d.id && (!old || old.status !== 'booking')) throw new Error('Konsultasi tidak ditemukan. Muat ulang halaman.');
    if (old && !staff && old.s <= now) throw new Error('Konsultasi ini sudah mulai. Hubungi dietisien.');
    const g = old ? _giziById_(old.giziId) : _kgGiziOf_(row, staff ? '' : 'Kamu belum punya dietisien.');
    if (!g) throw new Error('Dietisien tidak ditemukan.');
    const cara = String(d.cara || (old ? old.cara : g.atur.cara === 'tatap' ? 'tatap' : 'online'));
    if (['online', 'tatap'].indexOf(cara) === -1 || (!staff && g.atur.cara !== 'keduanya' && g.atur.cara !== cara)) throw new Error('Pilih online atau tatap muka.');
    const same = all.filter(function(x) { return x.memberId === id && x.s === s && x.status === 'booking'; })[0];
    if (same && (!old || (same.id === old.id && old.cara === cara))) return { id: same.id, duplicate: true, g: g, s: s };
    const rest = all.filter(function(x) { return !old || x.id !== old.id; }), e = s + (old && staff ? old.e - old.s : g.atur.dur * 60000), date = _tzDay_(s), t = _tzTime_(s);
    const open = rest.filter(function(x) { return x.memberId === id && x.status === 'booking'; });
    if (!staff) {
      const day = _kgSlots_({ atur: g.atur, from: date, days: 1, now: now, busy: _kgBusy_(id), books: rest.filter(function(x) { return x.giziId === g.id; }) })[0];
      if (date > _addDaysIso_(_todayWib_(), _portalHorizonDays_() - 1)) throw new Error('Tanggal ini terlalu jauh.');
      const moveSame = old && old.s === s;   // hanya ganti online / tatap muka
      if (!moveSame && !day.jam.some(function(x) { return x.t === t && x.f; })) return { conflict: true, g: g };
    } else {
      if (date > _addDaysIso_(_todayWib_(), 366)) throw new Error('Tanggal ini terlalu jauh.');
      if (rest.some(function(x) { return x.giziId === g.id && x.s < e && x.e > s; })) throw new Error('Sudah ada konsultasi lain di jam ini.');
      if (_kgBusy_(id).some(function(x) { return x.s < e && x.e > s; })) throw new Error('Klien punya sesi latihan di jam ini.');
    }
    let paket = _kgPaket_(_pkzAll_()[id], open, date);
    if (!paket && !staff) throw new Error('Konsultasi di paketmu sudah habis atau paketnya sudah berakhir pada tanggal ini.');
    if (!paket && old) paket = old.paket;
    const sheet = getOrCreateSheet_(KG_SHEET, KG_HEADERS), at = new Date().toISOString(), a = new Date(s).toISOString(), b = new Date(e).toISOString();
    if (old) {
      const r = _kgRowNum_(sheet, old.id);
      sheet.getRange(r, 4, 1, 3).setNumberFormat('@').setValues([[a, b, cara]]);
      sheet.getRange(r, 8).setValue(paket);
      sheet.getRange(r, 11).setNumberFormat('@').setValue(at);
      return { id: old.id, moved: old.s !== s, g: g, s: s };
    }
    const nid = 'KG-' + now + '-' + Math.floor(Math.random() * 1000);
    _appendRow_(sheet, [nid, id, g.id, a, b, cara, 'booking', paket, by, at, '']);
    return { id: nid, baru: true, g: g, s: s };
  });
}
function _kgRowNum_(sheet, id) {
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) if (String(data[i][0]) === id) return i + 1;
  throw new Error('Konsultasi tidak ditemukan. Muat ulang halaman.');
}

// ---- untuk layar --------------------------------------------------------------

/** Konsultasi satu klien untuk panel (bundle.rencana.konsul). */
function _kgForAdmin_(row) {
  const id = String(row[0]).trim(), g = _giziById_(_memberGiziOf_(row)), all = _kgAll_().filter(function(x) { return x.memberId === id; }), left = _kgLeft_(_pkzAll_()[id], all.filter(function(x) { return x.status === 'booking'; }), _todayWib_());
  const who = _rgWho_(), names = {};
  _giziAll_().forEach(function(x) { names[x.id] = x.name; });
  return { boleh: who === 'pemilik' || _isGiziId_(who), gizi: g ? { id: g.id, name: g.name, siap: _kgReady_(g), atur: { cara: g.atur.cara, dur: g.atur.dur, tempat: g.atur.tempat, link: g.atur.link } } : null, sisa: left.sisa, sampai: left.sampai,
    list: all.filter(function(x) { return x.status === 'booking'; }).concat(all.filter(function(x) { return x.status === 'selesai'; }).slice(-KG.riwayat).reverse())
      .map(function(x) { return Object.assign(_kgView_(x), { gizi: names[x.giziId] || '' }); }) };
}

/** Konsultasi seorang dietisien untuk halaman Jadwal dan Dashboard-nya. ids = klien yang ditetapkan kepadanya. */
function _kgHub_(gid, ids) {
  const g = _giziById_(gid), from = _tzAt_(_addDaysIso_(_todayWib_(), -KG.mundurHari), '00:00');
  if (!g) return null;
  return { atur: g.atur, siap: _kgReady_(g), list: _kgAll_().filter(function(x) { return x.giziId === gid && x.s >= from && (!ids || ids[x.memberId]); }).map(_kgView_) };
}

/** Bagian getPortalMore.konsul. null = tidak punya dietisien dan tidak ada konsultasi. */
function _kgForClient_(row) {
  if (!_giziOn_()) return null;
  const id = String(row[0]).trim(), now = Date.now(), all = _giziAll_(), by = {}, mine = _kgAll_().filter(function(x) { return x.memberId === id; });
  all.forEach(function(g) { by[g.id] = g; });
  const g = by[_memberGiziOf_(row)], open = mine.filter(function(x) { return x.status === 'booking'; }), left = _kgLeft_(_pkzAll_()[id], open, _todayWib_());
  if (!(g && g.aktif) && !mine.length) return null;
  return { gizi: g && g.aktif ? { name: g.name, photo: g.photo } : null, siap: _kgReady_(g), sisa: left.sisa, sampai: left.sampai,
    list: open.filter(function(x) { return x.e > now; }).map(function(x) {
      const d = by[x.giziId];
      return Object.assign(_kgView_(x), { gizi: d ? d.name : '' }, d && x.cara === 'online' ? { link: d.atur.link } : d ? { tempat: d.atur.tempat } : {});
    }), lalu: mine.filter(function(x) { return x.status === 'selesai'; }).slice(-KG.riwayat).reverse().map(_kgView_) };
}

// ---- panel ----------------------------------------------------------------------

/** Pemilik (dietisien mana pun) atau dietisien (dirinya sendiri): jam kerja, libur, lama, jeda, cara, link, tempat. */
function saveDietitianHours(token, giziId, data) {
  requireAdmin_(token);
  _kgOnOrThrow_();
  const gid = String(giziId || '').trim(), me = _scopeCoach_();
  if (me && me !== gid) throw _ownerOnlyError_();
  const a = _kgCheck_(data, _todayWib_());
  return _bumpAfter_('*', _locked_(function() {
    const sheet = getOrCreateSheet_('AhliGizi', GIZI_HEADERS), at = _giziRowNum_(sheet, gid);
    _giziHead_(sheet);
    sheet.getRange(at, 10, 1, 7).setNumberFormat('@').setValues([[JSON.stringify(a.jam), JSON.stringify(a.libur), a.dur, a.jeda, a.cara, a.link, a.tempat]]);
    const now = Date.now(), out = _kgAll_().filter(function(x) {   // booking yang sekarang jatuh di luar jam atau di hari libur: tetap ada, hanya dihitung
      const d = _tzDay_(x.s), t = _kgMin_(_tzTime_(x.s)), z = t + (x.e - x.s) / 60000;
      return x.giziId === gid && x.status === 'booking' && x.s > now && (_kgOff_(a, d) || !(a.jam[_isoDow_(d)] || []).some(function(r) { return _kgMin_(r[0]) <= t && z <= _kgMin_(r[1]); }));
    }).length;
    return { status: 'success', atur: a, siap: _kgReady_(_giziById_(gid)), diluar: out };
  }));
}

/** Jam kosong untuk seorang klien (pemilik / dietisien). skip = ID konsultasi yang dipindah. */
function getConsultSlots(token, memberId, skip) {
  requireAdmin_(token);
  _kgOnOrThrow_();
  const row = _memberRowOrThrow_(memberId).row;
  return _kgSlotsFor_(row, _kgGiziOf_(row), true, String(skip || ''));
}

function _kgAnswer_(row, more) {
  const me = _scopeGizi_();
  return Object.assign({ status: 'success', konsul: _kgForAdmin_(row) }, me ? { hub: _kgHub_(me, _scopeMemberIds_()) } : {}, more || {});
}

/** Pemilik / dietisien: tambah atau pindahkan konsultasi. d = {id, start, cara}. Tanpa sisa paket = dicatat, tidak dihitung. */
function saveConsult(token, memberId, d) {
  requireAdmin_(token);
  _kgOnOrThrow_();
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim(), r = _kgWrite_(m.row, d || {}, true, _rgWho_());
  if (r.baru || r.moved) _kgTellClient_(m.row, r, r.baru ? 'Konsultasi dijadwalkan' : 'Konsultasi dipindah');
  return _bumpAfter_(id, _kgAnswer_(m.row, { id: r.id }));
}

/** Pemilik / dietisien: 'selesai' (sisa paket berkurang satu), 'booking' (urungkan selesai), 'batal'. */
function setConsultStatus(token, memberId, id, status) {
  requireAdmin_(token);
  _kgOnOrThrow_();
  if (['selesai', 'booking', 'batal'].indexOf(status) === -1) throw new Error('Status tidak dikenal.');
  const m = _memberRowOrThrow_(memberId), mid = String(m.row[0]).trim();
  const x = _locked_(function() {
    const it = _kgAll_().filter(function(y) { return y.id === String(id) && y.memberId === mid; })[0];
    if (!it) { if (status === 'batal') return null; throw new Error('Konsultasi tidak ditemukan. Muat ulang halaman.'); }
    if (it.status === status) return null;
    if (status === 'batal' && it.status === 'selesai') throw new Error('Konsultasi ini sudah selesai. Urungkan dulu.');
    if (status === 'selesai' && _tzDay_(it.s) > _todayWib_()) throw new Error('Konsultasi ini belum berlangsung.');
    const sheet = getOrCreateSheet_(KG_SHEET, KG_HEADERS), r = _kgRowNum_(sheet, it.id);
    sheet.getRange(r, 7).setValue(status);
    sheet.getRange(r, 11).setNumberFormat('@').setValue(new Date().toISOString());
    if (it.paket && status !== 'batal') _kgUse_(it.paket, status === 'selesai' ? 1 : -1);
    return it;
  });
  if (x && status === 'batal' && x.s > Date.now()) _kgTellClient_(m.row, { id: x.id, s: x.s }, 'Konsultasi dibatalkan');
  return _bumpAfter_(mid, _kgAnswer_(m.row, { gizi: _pkzOf_(mid) }));
}
/** Terpakai di baris paket + n. Dipanggil di dalam kunci. */
function _kgUse_(paketId, n) {
  const sheet = getOrCreateSheet_(PKZ_SHEET, PKZ_HEADERS), data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) if (String(data[i][0]) === paketId) { sheet.getRange(i + 1, 9).setValue(Math.max(0, (parseInt(data[i][8], 10) || 0) + n)); return; }
}

// ---- klien ------------------------------------------------------------------------

/** Klien: jam kosong dietisiennya. skip = konsultasi sendiri yang mau dipindah. */
function getMyConsultSlots(memberToken, skip) {
  const m = requireMember_(memberToken);
  _kgOnOrThrow_();
  return _kgSlotsMine_(m.row, String(skip || ''));
}
function _kgSlotsMine_(row, skip) {
  const old = skip ? _kgAll_().filter(function(x) { return x.id === skip && x.memberId === String(row[0]).trim(); })[0] : null;
  return _kgSlotsFor_(row, (old && _giziById_(old.giziId)) || _kgGiziOf_(row, 'Kamu belum punya dietisien.'), false, old ? old.id : '');
}

/** Klien: booking (tanpa id) atau pindah jam. Jam baru saja terisi = {status:'conflict', slots} dengan jam kosong terbaru. */
function bookMyConsult(memberToken, start, cara) {
  const m = requireMember_(memberToken);
  return _kgMine_(m.row, { start: start, cara: cara });
}
function moveMyConsult(memberToken, id, start, cara) {
  const m = requireMember_(memberToken);
  if (!id) throw new Error('Konsultasi tidak ditemukan. Muat ulang halaman.');
  return _kgMine_(m.row, { id: id, start: start, cara: cara });
}
function _kgMine_(row, d) {
  _kgOnOrThrow_();
  const r = _kgWrite_(row, d, false, 'klien'), id = String(row[0]).trim();
  if (r.conflict) return { status: 'conflict', slots: _kgSlotsMine_(row, String(d.id || '')) };
  if (r.baru || r.moved) _kgTellGizi_(r, String(row[1] || ''), r.baru ? 'Booking konsultasi' : 'Konsultasi dipindah');
  return _bumpAfter_(id, { status: 'success', id: r.id, konsul: _kgForClient_(row) });
}

// ---- pemberitahuan (tanpa isi kesehatan, tanpa nomor) --------------------------------

/** "Sen 4 Jan, 10:00" */
function _kgWhen_(s) {
  const d = _tzDay_(s);
  return HARI_ID_[_isoDow_(d)].slice(0, 3) + ' ' + Number(d.slice(8)) + ' ' + HOLD_MONTHS_[Number(d.slice(5, 7)) - 1] + ', ' + _tzTime_(s);
}
function _kgTellClient_(row, r, title) {
  return _pushEvent_({ target: 'm:' + String(row[0]).trim(), kind: 'konsul-ubah', slot: r.id + '|' + Date.now(), title: title, body: _kabarNamed_(_kgWhen_(r.s), String(row[1] || '')),
    url: _notifUrl_('konsul'), quiet: 'klien', tag: 'konsul-' + r.id });
}
function _kgTellGizi_(r, name, title) {
  return _pushEvent_({ target: 'g:' + r.g.id, kind: 'konsul-ubah', slot: r.id + '|' + r.s + '|' + Date.now(), title: title, body: _pushFirst_(name) + ' · ' + _kgWhen_(r.s), url: _notifUrl_('konsul'), quiet: 'gizi', tag: 'konsul-' + r.id });
}

/** Pengingat: sehari sebelumnya (jam sesi besok) dan sekitar 1 jam sebelumnya, ke klien dan dietisien. Pindah jam = diingatkan lagi. */
function _kgPushPlan_(now, parts) {
  if (!_giziOn_()) return [];
  const t = new Date(now).getTime(), eve = _pushDue_(parts, _pushHour_('sesi-besok', parts)), besok = _addDaysIso_(parts.date, 1);
  const soon = function(x) { return x.s - t >= KG.ingatMin * 60000 && x.s - t <= KG.ingatMaks * 60000; };
  const list = _kgAll_().filter(function(x) { return x.status === 'booking' && (soon(x) || (eve && _tzDay_(x.s) === besok)); });
  if (!list.length) return [];
  const idx = _rmdMemberIndex_(), off = _ptgOff_(list.map(function(x) { return x.memberId; }), 'sesi-besok'), out = [], hari = {};
  list.forEach(function(x) {
    const c = idx[x.memberId], jam = _tzTime_(x.s), dekat = soon(x), slot = x.id + '|' + x.s, cara = x.cara === 'online' ? 'Lewat Google Meet' : 'Tatap muka', name = _pushFirst_(c && c.name) || 'Klien';
    if (!off[x.memberId]) out.push({ target: 'm:' + x.memberId, kind: dekat ? 'konsul-jam' : 'konsul-besok', slot: slot, title: dekat ? 'Konsultasi jam ' + jam : 'Konsultasi besok jam ' + jam, body: _kabarNamed_(cara, c.name), url: _notifUrl_('konsul'), tag: 'konsul-' + x.id });
    if (dekat) out.push({ target: 'g:' + x.giziId, kind: 'konsul-jam', slot: slot, title: 'Konsultasi jam ' + jam, body: name + ' · ' + cara, url: _notifUrl_('konsul'), tag: 'konsul-' + x.id });
    else (hari[x.giziId] = hari[x.giziId] || []).push(jam + ' ' + name);
  });
  Object.keys(hari).forEach(function(g) { out.push({ target: 'g:' + g, kind: 'konsul-besok', slot: besok, title: hari[g].length + ' konsultasi besok', body: hari[g].slice(0, 6).join('\n') + (hari[g].length > 6 ? '\n+' + (hari[g].length - 6) : ''), url: _notifUrl_('konsul'), tag: 'konsul-besok' }); });
  return out;
}
