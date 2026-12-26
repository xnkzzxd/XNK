// =============================================================================
// Fase AK — Rating klien di profil coach + laporan rating coach (docs/rating/, T-3200+)
// =============================================================================
// Satu ulasan = satu penilaian sesi (SessionRatings, bintang 1–5) atau satu evaluasi paket (PackageEvaluations,
// rata-rata 5 aspek). Untuk profil pemilik sendiri (coach "Ini saya") baris form Google lama ikut dihitung.
//   - Penilaian sesi milik coach sesi itu (Schedules coach ID), evaluasi paket milik coach klien. Satu coach aktif =
//     semuanya miliknya; tanpa coach = coach "Ini saya" (sama seperti Beranda Coach).
//   - Publik: angka + komentar yang diizinkan klien (izin = ya) dan tidak disembunyikan, nama disamarkan.
//     Komentar tanpa izin, nama lengkap dan ID klien hanya untuk admin (getRatingReport, lingkup coach).
//   - Bintang komentar yang disembunyikan tetap dihitung (angka jujur).
//   - Hidup bawaan (pilihan pemilik, pengecualian sadar aturan 5): COACH_RATING_PUBLIC = 'false' mematikannya,
//     profil lalu sama persis seperti sebelumnya.

var RV_PAGE = 20;              // ulasan per halaman di lembar "Semua ulasan"
var RV_RECENT = 5;             // komentar terbaru di profil coach
var RV_PUBLIC_RECENT = 3;      // komentar di getCoaches (chip coach, halaman info hub)
var RV_TEXT_MAX = 300;
var RV_HIDDEN_HEADER = 'Disembunyikan';
var RV_HIDE_COL = { sesi: 9, paket: 13 };   // kolom baru di belakang SessionRatings (8 kolom) dan PackageEvaluations (12 kolom)
var RV_DROP = 0.3;             // rata-rata 30 hari terakhir turun sebanyak ini dari 30 hari sebelumnya = peringatan
var RV_MONTHS = 12;
var RV_TIPS = {
  motivasi: 'Beri pujian yang spesifik dan target kecil di tiap sesi.',
  keselamatan: 'Jelaskan pemanasan dan teknik gerakan lebih pelan dan jelas.',
  kepuasan: 'Tanyakan apa yang paling klien harapkan dari sesi berikutnya.',
  komunikasi: 'Kirim ringkasan singkat sesudah sesi lewat WhatsApp.',
  profesionalisme: 'Datang tepat waktu dan siapkan program sebelum sesi.'
};

function _coachRatingOn_() { return PropertiesService.getScriptProperties().getProperty('COACH_RATING_PUBLIC') !== 'false'; }
function _coachRatingMin_() { return Math.max(1, Math.min(20, Math.floor(_numProp_('COACH_RATING_MIN', 3)))); }

function _rvRound1_(x) { return Math.round(x * 10) / 10; }
function _rvStars_(x) { return Math.max(1, Math.min(5, Math.round(Number(x) || 0))); }
function _rvCut_(t) { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > RV_TEXT_MAX ? t.slice(0, RV_TEXT_MAX - 1).trim() + '…' : t; }
function _rvNewestFirst_(a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.dibuat < b.dibuat ? 1 : a.dibuat > b.dibuat ? -1 : 0); }

/** Murni: bentuk publik satu komentar (nama disamarkan, tanpa ID klien). */
function _rvPublic_(r) {
  return { key: r.key, name: _maskNamaTestimoni_(r.name), stars: _rvStars_(r.stars), text: _rvCut_(r.text), date: r.date || '', src: r.kind };
}

/** Murni: rata-rata 5 aspek dari ulasan yang punya aspek; null bila tidak ada. */
function _rvAspects_(list) {
  const withA = list.filter(function(r) { return r.aspects; });
  if (!withA.length) return null;
  const out = {};
  EVAL_ASPECTS.forEach(function(a) {
    const vals = withA.map(function(r) { return Number(r.aspects[a[0]]) || 0; }).filter(function(v) { return v > 0; });
    out[a[0]] = vals.length ? _rvRound1_(vals.reduce(function(s, v) { return s + v; }, 0) / vals.length) : null;
  });
  return out;
}

/**
 * Murni: ringkasan rating satu coach. reviews = ulasan coach itu ({stars, aspects|null, text, izin, hidden, date, …}).
 * Di bawah min: avg/dist/aspects null (komentar yang diizinkan tetap ikut). nRecent = jumlah komentar publik.
 */
function _coachRatingCalc_(reviews, min, nRecent) {
  const list = reviews || [];
  const out = { count: list.length, min: min, avg: null, dist: null, aspects: null, recent: [] };
  if (list.length && list.length >= min) {
    out.avg = _rvRound1_(list.reduce(function(s, r) { return s + Number(r.stars); }, 0) / list.length);
    out.dist = [0, 0, 0, 0, 0];   // [★5, ★4, ★3, ★2, ★1]
    list.forEach(function(r) { out.dist[5 - _rvStars_(r.stars)]++; });
    out.aspects = _rvAspects_(list);
  }
  out.recent = list.filter(function(r) { return r.izin && !r.hidden && String(r.text || '').trim(); })
    .sort(_rvNewestFirst_).slice(0, nRecent == null ? RV_RECENT : nRecent).map(_rvPublic_);
  return out;
}

/** Murni: aspek terendah (dengan saran singkat) bila jumlah ulasan beraspek >= min; null bila tidak ada. */
function _rvLowAspect_(list, min) {
  const withA = list.filter(function(r) { return r.aspects; });
  if (withA.length < min) return null;
  const asp = _rvAspects_(withA);
  let low = null;
  EVAL_ASPECTS.forEach(function(a) { const v = asp[a[0]]; if (v != null && (!low || v < low.value)) low = { key: a[0], label: a[1], value: v, tip: RV_TIPS[a[0]] }; });
  return low;
}

/**
 * Murni: laporan rating coach. today = 'yyyy-MM-dd' (WIB).
 * months = 12 bulan terakhir (lama → baru), drop = 30 hari terakhir vs 30 hari sebelumnya (null bila salah satunya < min).
 */
function _ratingReportCalc_(reviews, today, min) {
  const list = reviews || [];
  const avgOf = function(xs) { return xs.length ? _rvRound1_(xs.reduce(function(s, r) { return s + Number(r.stars); }, 0) / xs.length) : null; };
  const p = String(today).split('-').map(Number);
  const months = [];
  for (let i = RV_MONTHS - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(p[0], p[1] - 1 - i, 1));
    const ym = d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2);
    const xs = list.filter(function(r) { return String(r.date || '').slice(0, 7) === ym; });
    months.push({ ym: ym, avg: avgOf(xs), count: xs.length });
  }
  const c30 = _addDaysIso_(today, -30), c60 = _addDaysIso_(today, -60);
  const now = list.filter(function(r) { return r.date && r.date > c30; });
  const before = list.filter(function(r) { return r.date && r.date > c60 && r.date <= c30; });
  let drop = null;
  if (now.length >= min && before.length >= min) {
    const a = avgOf(now), b = avgOf(before);
    drop = { now: a, before: b, delta: _rvRound1_(a - b), down: _rvRound1_(b - a) >= RV_DROP };
  }
  return { months: months, drop: drop, lowAspect: _rvLowAspect_(list, min) };
}

/** Kunci baris form lama: tidak ada ID, jadi hash nama + isi (stabil walau baris lain dihapus). */
function _rvFormKey_(row) { return 'form:' + _sha256Hex_(String(row[2] || '').trim() + '|' + String(row[14] || '').trim()).slice(0, 16); }
function _rvFormHidden_() {
  try { const v = JSON.parse(PropertiesService.getScriptProperties().getProperty('RATING_FORM_HIDDEN') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}

/** Semua ulasan dengan coach-nya. Baca sheet sekali per eksekusi (memo bersama _sheetRowsMemo_). Hanya untuk server. */
function _rvCollect_() {
  const active = _activeCoaches_();
  const solo = active.length === 1 ? active[0].id : '';
  const self = _selfCoach_();
  const fallback = solo || (self ? self.id : '');
  const schedCoach = {};
  _getSchedulesAll_().forEach(function(s) { schedCoach[String(s.id)] = String(s.coachId || '').trim(); });
  const memberCoach = {}, nameOf = {};
  _memberValues_().data.slice(1).forEach(function(r) { const id = String(r[0] || '').trim(); if (!id) return; memberCoach[id] = String(r[10] || '').trim(); nameOf[id] = String(r[1] || '').trim(); });
  const out = [];
  _readSheetRows_('SessionRatings', _ratingFromRow_, null).forEach(function(x) {
    if (!(x.bintang >= 1 && x.bintang <= 5)) return;
    out.push({ key: 'sesi:' + x.id, kind: 'sesi', memberId: x.memberId, name: nameOf[x.memberId] || '', scheduleId: x.scheduleId,
      coachId: solo || schedCoach[x.scheduleId] || memberCoach[x.memberId] || fallback, stars: x.bintang, aspects: null,
      text: x.komentar, izin: x.izin, hidden: x.hidden, date: x.tanggal, dibuat: x.dibuat });
  });
  _readSheetRows_('PackageEvaluations', _evalFromRow_, null).forEach(function(x) {
    const asp = {}, vals = [];
    EVAL_ASPECTS.forEach(function(a) { const v = Number(x[a[0]]) || 0; asp[a[0]] = v; if (v >= 1 && v <= 5) vals.push(v); });
    if (!vals.length) return;
    out.push({ key: 'paket:' + x.id, kind: 'paket', memberId: x.memberId, name: nameOf[x.memberId] || '', scheduleId: '',
      coachId: solo || memberCoach[x.memberId] || fallback, stars: vals.reduce(function(s, v) { return s + v; }, 0) / vals.length, aspects: asp,
      text: x.komentar, izin: x.izin, hidden: x.hidden, date: x.tanggal, dibuat: x.dibuat });
  });
  // Form Google lama: hanya untuk coach "Ini saya" (di Library kosong kecuali EVAL_SHEET_ID dipasang).
  if (self) {
    let rows = [];
    try { rows = _readEvaluasiRows_(); } catch (e) { rows = []; }
    const hidden = _rvFormHidden_();
    rows.forEach(function(row) {
      const avg = _avgRatingRow_(row);
      if (avg === null) return;
      const asp = {};
      EVAL_ASPECTS.forEach(function(a, i) { const v = parseFloat(row[4 + i]); asp[a[0]] = isNaN(v) ? 0 : v; });
      const ts = row[0] instanceof Date ? row[0] : new Date(row[0]);
      const key = _rvFormKey_(row);
      out.push({ key: key, kind: 'form', memberId: '', name: String(row[2] || '').trim(), scheduleId: '', coachId: self.id, stars: avg, aspects: asp,
        text: String(row[14] || '').trim(), izin: String(row[15] || '').trim().toLowerCase().indexOf('ya') === 0, hidden: hidden.indexOf(key) !== -1,
        date: isNaN(ts.getTime()) ? '' : _wibDate_(ts), dibuat: isNaN(ts.getTime()) ? '' : ts.toISOString() });
    });
  }
  return out;
}

/** Ringkasan publik semua coach aktif {coachId: calc}; cache bersama (isinya sudah publik: angka + komentar berizin, nama samar). */
function _coachRatingsPublic_() {
  return _sharedCached_('coachRatings', function() {
    const all = _rvCollect_(), min = _coachRatingMin_(), out = {};
    _activeCoaches_().forEach(function(c) { out[c.id] = _coachRatingCalc_(all.filter(function(r) { return r.coachId === c.id; }), min, RV_RECENT); });
    return out;
  });
}

function _coachRatingOf_(coachId) {
  return _coachRatingsPublic_()[String(coachId)] || _coachRatingCalc_([], _coachRatingMin_(), RV_RECENT);
}

/** getCoaches: ringkasan pendek per coach (chip coach, halaman info hub, profil sebelum login). */
function _coachWithRating_(pub) {
  if (!_coachRatingOn_()) return pub;
  const r = _coachRatingOf_(pub.id);
  pub.rating = { count: r.count, min: r.min, avg: r.avg, dist: r.dist, aspects: r.aspects, recent: r.recent.slice(0, RV_PUBLIC_RECENT) };
  return pub;
}

/** Publik: semua komentar berizin satu coach, 20 per halaman, terbaru dulu. page mulai 0. */
function getCoachReviews(coachId, page) {
  const n = Math.max(0, Math.min(500, Math.floor(Number(page) || 0)));
  if (!_coachRatingOn_()) return { coachId: '', items: [], page: n, more: false, total: 0 };
  const active = _activeCoaches_();
  const c = active.find(function(x) { return x.id === String(coachId == null ? '' : coachId).trim(); }) || _selfCoach_();
  if (!c) return { coachId: '', items: [], page: n, more: false, total: 0 };
  return _sharedCached_('rv:' + c.id + ':' + n, function() {
    const min = _coachRatingMin_();
    const mine = _rvCollect_().filter(function(r) { return r.coachId === c.id; });
    const sum = _coachRatingCalc_(mine, min, 0);
    const shown = mine.filter(function(r) { return r.izin && !r.hidden && String(r.text || '').trim(); }).sort(_rvNewestFirst_);
    return {
      coachId: c.id, name: c.name, summary: { count: sum.count, min: min, avg: sum.avg, dist: sum.dist, aspects: sum.aspects },
      items: shown.slice(n * RV_PAGE, (n + 1) * RV_PAGE).map(_rvPublic_), page: n, more: shown.length > (n + 1) * RV_PAGE, total: shown.length
    };
  });
}

/** Coach yang dimaksud panggilan admin: coach yang login, atau pilihan pemilik, atau "Ini saya". */
function _rvCoachFor_(coachId) {
  const scope = _scopeCoach_();
  if (scope) return scope;
  const id = String(coachId == null ? '' : coachId).trim();
  if (id) {
    if (!_coachesAll_().some(function(c) { return c.id === id; })) throw new Error('Coach tidak ditemukan.');
    return id;
  }
  const self = _selfCoach_();
  return self ? self.id : '';
}

function _rvSeenKey_(coachId) { return 'RV_SEEN_' + String(coachId || 'self').replace(/[^A-Za-z0-9_-]/g, '_'); }

/** Admin: laporan rating coach (semua ulasan coach itu, juga tanpa izin). Pemilik + 2 coach atau lebih: tabel perbandingan. */
function getRatingReport(token, coachId) {
  requireAdmin_(token);
  const id = _rvCoachFor_(coachId);
  const min = _coachRatingMin_(), today = _todayWib_();
  const all = _rvCollect_();
  const mine = all.filter(function(r) { return r.coachId === id; }).sort(_rvNewestFirst_);
  const sum = _coachRatingCalc_(mine, min, 0);
  const coach = _coachesAll_().find(function(c) { return c.id === id; });
  const active = _activeCoaches_();
  const seen = PropertiesService.getScriptProperties().getProperty(_rvSeenKey_(id)) || '';
  return {
    coachId: id, coachName: coach ? coach.name : '', on: _coachRatingOn_(), min: min, seen: seen,
    summary: { count: sum.count, avg: sum.avg, dist: sum.dist, aspects: sum.aspects },
    report: _ratingReportCalc_(mine, today, min),
    reviews: mine.map(function(r) {
      return { key: r.key, kind: r.kind, memberId: r.memberId, name: r.name, stars: _rvRound1_(Number(r.stars)), aspects: r.aspects,
        text: r.text, izin: !!r.izin, hidden: !!r.hidden, date: r.date, baru: !!(r.dibuat && r.dibuat > seen && r.kind !== 'form') };
    }),
    coaches: !_scopeCoach_() && active.length >= 2 ? active.map(function(c) {
      const xs = all.filter(function(r) { return r.coachId === c.id; });
      const s = _coachRatingCalc_(xs, min, 0), low = _rvLowAspect_(xs, min);
      return { id: c.id, name: c.name, count: s.count, avg: s.avg, low: low ? { label: low.label, value: low.value } : null };
    }) : []
  };
}

/** Admin: semua ulasan sudah dilihat (titik merah tab Ulasan hilang). */
function markReviewsSeen(token) {
  requireAdmin_(token);
  const id = _rvCoachFor_('');
  PropertiesService.getScriptProperties().setProperty(_rvSeenKey_(id), new Date().toISOString());
  _bumpAdmin_();
  return { status: 'success' };
}

/**
 * Admin: sembunyikan / tampilkan lagi satu komentar di profil. key = 'sesi:<id>' | 'paket:<id>' | 'form:<hash>'.
 * Coach hanya ulasan miliknya; form lama hanya pemilik. Bintangnya tetap dihitung.
 */
function setReviewHidden(token, key, hidden) {
  requireAdmin_(token);
  const m = /^(sesi|paket|form):([A-Za-z0-9._-]{1,80})$/.exec(String(key == null ? '' : key));
  if (!m) throw new Error('Ulasan tidak ditemukan.');
  const scope = _scopeCoach_();
  const r = _rvCollect_().find(function(x) { return x.key === m[0]; });
  if (!r || (scope && (m[1] === 'form' || r.coachId !== scope))) throw new Error('Ulasan tidak ditemukan.');
  const on = !!hidden;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar.');
  try {
    if (m[1] === 'form') {
      const list = _rvFormHidden_().filter(function(k) { return k !== m[0]; });
      if (on) list.push(m[0]);
      const props = PropertiesService.getScriptProperties();
      if (list.length) props.setProperty('RATING_FORM_HIDDEN', JSON.stringify(list.slice(-500))); else props.deleteProperty('RATING_FORM_HIDDEN');
    } else {
      const sheet = m[1] === 'sesi' ? _ratingSheet_() : _evalSheet_();
      const col = RV_HIDE_COL[m[1]];
      const head = sheet.getRange(1, col);
      if (String(head.getValue() || '') === '') { head.setValue(RV_HIDDEN_HEADER); head.setFontWeight('bold'); }
      const ids = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), 1).getValues();
      let rowNum = 0;
      for (let i = 1; i < ids.length; i++) if (String(ids[i][0]) === m[2]) { rowNum = i + 1; break; }
      if (!rowNum) throw new Error('Ulasan tidak ditemukan.');
      sheet.getRange(rowNum, col).setValue(on ? 'ya' : '');
    }
  } finally {
    lock.releaseLock();
  }
  _bustShared_();
  return { status: 'success', key: m[0], hidden: on };
}

/** Beranda Coach: ringkasan rating coach ini (semua ulasan, juga tanpa izin; hanya panel). */
function _rvHub_(coachId) {
  if (!coachId) return null;
  const min = _coachRatingMin_(), today = _todayWib_();
  const mine = _rvCollect_().filter(function(r) { return r.coachId === coachId; }).sort(_rvNewestFirst_);
  const sum = _coachRatingCalc_(mine, min, 0);
  const seen = PropertiesService.getScriptProperties().getProperty(_rvSeenKey_(coachId)) || '';
  const rep = _ratingReportCalc_(mine, today, min);
  return {
    on: _coachRatingOn_(), count: sum.count, avg: sum.avg, min: min,
    unseen: mine.filter(function(r) { return r.kind !== 'form' && r.dibuat && r.dibuat > seen; }).length,
    drop: rep.drop, lowAspect: rep.lowAspect,
    recent: mine.slice(0, 3).map(function(r) { return { memberId: r.memberId, name: r.name, stars: _rvRound1_(Number(r.stars)), text: r.text, date: r.date, kind: r.kind }; })
  };
}

/** Preview pemilik: komentar berizin yang disembunyikan, supaya bisa ditampilkan lagi. */
function _rvHiddenFor_(coachId) {
  return _rvCollect_().filter(function(r) { return r.coachId === coachId && r.izin && r.hidden && String(r.text || '').trim(); })
    .sort(_rvNewestFirst_).slice(0, 50).map(_rvPublic_);
}

/** Push ke coach sesudah ulasan baru: nama depan + bintang saja, tanpa komentar. */
function _rvPush_(slot, memberName, stars) {
  try {
    const first = String(memberName || '').trim().split(/\s+/)[0] || 'Klien';
    _pushEvent_({ target: 'admin', kind: 'ulasan', slot: slot, quiet: true, title: _pushClip_(first, 30) + ' memberi ulasan', body: String(stars).replace('.', ',') + ' dari 5 bintang.', url: '/?buka=ulasan' });
  } catch (e) { Logger.log('Push ulasan gagal: ' + e); }
}
