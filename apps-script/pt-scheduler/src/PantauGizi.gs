// =============================================================================
// Fase AT gelombang 5 (T-3870…): pantau gizi. Tujuan harian (paling banyak tiga, dicentang klien), cek rutin
// (formulir singkat tiap 1, 2 atau 4 minggu, hanya bila dinyalakan), tanggapan di aplikasi, dan jarak ke sasaran.
// Tujuan dan jadwal cek adalah bagian `tujuan` dan `cek` di RencanaGizi (append-only). Centang dan isi cek punya sheet sendiri.
// Isi cek tidak pernah ikut di push, Telegram, atau Dashboard; ukurannya juga masuk Progress seperti ukuran biasa.
// =============================================================================

const PTG_TIK_SHEET = 'TujuanHarian', PTG_TIK_HEADERS = ['ID', 'Member ID', 'Tanggal', 'Tujuan ID', 'Selesai', 'Dibuat Pada'];
const PTG_CEK_SHEET = 'CekGizi', PTG_CEK_HEADERS = ['ID', 'Member ID', 'Tanggal', 'Berat', 'Pinggang', 'Patuh', 'Kendala', 'Catatan', 'Tujuan', 'Diisi Oleh', 'Jawaban', 'Pesan', 'Oleh', 'Dijawab Pada', 'Dibuat Pada'];
const PTG = { tujuanMax: 3, teksMax: 40, hari: 7, mundur: 6, tiap: [1, 2, 4], awalHari: 2, jam: 9, baris: 12, balasHari: 14, titik: 24, jalur: 15 };
// Kunci, nama, satuan, angka awal, terkecil, terbesar, langkah, batas atas (true = "paling banyak").
const PTG_TUJUAN = [
  ['air', 'Minum air', 'gelas', 8, 1, 20, 1], ['sayur', 'Sayur', 'porsi', 3, 1, 10, 1], ['buah', 'Buah', 'porsi', 2, 1, 10, 1], ['protein', 'Lauk protein', 'kali', 3, 1, 8, 1],
  ['tidur', 'Tidur', 'jam', 7, 4, 12, 0.5], ['jalan', 'Jalan kaki', 'menit', 30, 5, 180, 5], ['catat', 'Catat makan', 'kali', 3, 1, 8, 1],
  ['manis', 'Minuman manis', 'gelas', 1, 0, 5, 1, true], ['goreng', 'Gorengan', 'potong', 1, 0, 10, 1, true]
].map(function(x) { return { k: x[0], n: x[1], u: x[2], v: x[3], min: x[4], max: x[5], st: x[6], maks: !!x[7] }; });
const PTG_KENDALA = [['lapar', 'Lapar'], ['ngemil', 'Ngemil'], ['luar', 'Makan di luar'], ['sibuk', 'Sibuk'], ['bosan', 'Bosan'], ['masak', 'Sulit masak'], ['biaya', 'Biaya'], ['sakit', 'Sakit']];

/** Murni: teks satu tujuan, misalnya "Minum air 8 gelas" atau "Gorengan maks. 1 potong". */
function _ptgText_(t) {
  const d = PTG_TUJUAN.filter(function(x) { return x.k === t.j; })[0];
  if (!d) return String(t.teks || '');
  if (d.maks && t.v === 0) return 'Tanpa ' + d.n.toLowerCase();
  return d.n + (d.maks ? ' maks. ' : ' ') + String(t.v).replace('.', ',') + ' ' + d.u;
}

/** Murni: tujuan yang disimpan. Tujuan lama yang sama jenisnya menyimpan ID dan tanggal mulainya. */
function _ptgGoals_(list, old, today) {
  list = Array.isArray(list) ? list : [];
  if (list.length > PTG.tujuanMax) throw new Error('Tujuan paling banyak ' + PTG.tujuanMax + '.');
  const seen = {};
  return list.map(function(x, i) {
    x = x || {};
    const d = PTG_TUJUAN.filter(function(y) { return y.k === x.j; })[0], was = (old || []).filter(function(o) { return o.id === String(x.id || ''); })[0];
    const out = { id: '', j: d ? d.k : 'sendiri', tgl: today };
    if (d) {
      const v = Number(x.v);
      if (!isFinite(v) || v < d.min || v > d.max) throw new Error(d.n + ' harus antara ' + d.min + ' dan ' + d.max + ' ' + d.u + '.');
      out.v = Math.round(v * 2) / 2;
    } else {
      out.teks = _careStr_(x.teks, PTG.teksMax, 'Tujuan').replace(/\s+/g, ' ');
      if (!out.teks) throw new Error('Tulis tujuannya dulu.');
    }
    const key = d ? d.k : out.teks.toLowerCase();
    if (seen[key]) throw new Error('Tujuan yang sama sudah ada.');
    seen[key] = true;
    const same = was && was.j === out.j && (d || was.teks === out.teks);
    out.id = same ? was.id : 'T' + Date.now() + i;
    if (same) out.tgl = was.tgl;
    return out;
  });
}

/** Murni: jadwal cek. null = mati. */
function _ptgSched_(data, old, today) {
  if (!data) return null;
  const tiap = Number(data.tiap), mulai = String(data.mulai || '').trim();
  if (PTG.tiap.indexOf(tiap) === -1) throw new Error('Pilih cek setiap 1, 2 atau 4 minggu.');
  if (!_validDate_(mulai) || (mulai < today && !(old && old.mulai === mulai)) || mulai > _addDaysIso_(today, 90)) throw new Error('Pilih tanggal cek pertama, mulai hari ini sampai 90 hari ke depan.');
  return { tiap: tiap, mulai: mulai };
}

/** Murni: { jatuh, lewat, next }. jatuh = tanggal cek yang belum diisi ('' = tidak ada). last = tanggal cek terakhir. */
function _ptgDue_(cfg, last, today) {
  if (!cfg) return { jatuh: '', lewat: 0, next: '' };
  if (today < cfg.mulai) return { jatuh: '', lewat: 0, next: cfg.mulai };
  const step = cfg.tiap * 7, d = _addDaysIso_(cfg.mulai, Math.floor(_nutDaysBetween_(cfg.mulai, today) / step) * step);
  if (last && last >= _addDaysIso_(d, -PTG.awalHari)) return { jatuh: '', lewat: 0, next: _addDaysIso_(d, step) };
  return { jatuh: d, lewat: _nutDaysBetween_(d, today), next: d };
}

/** Murni: jarak ke satu sasaran. pts = [[tgl, nilai]] urut tanggal. */
function _ptgWay_(pts, target, mulai, tgl, today) {
  if (!pts.length || !target) return null;
  const before = pts.filter(function(p) { return p[0] <= mulai; }), first = before.length ? before[before.length - 1] : pts[0], now = pts[pts.length - 1];
  const total = target - first[1], done = now[1] - first[1], out = { awal: first[1], kini: now[1], target: target, tgl: now[0], beda: _nutRound_(done, 1), sisa: _nutRound_(target - now[1], 1), pct: 0, jalur: '' };
  if (Math.abs(total) < 0.05) { out.pct = 100; out.jalur = 'sampai'; }
  else {
    out.pct = Math.max(0, Math.min(100, Math.round(done / total * 100)));
    const days = _nutDaysBetween_(mulai, tgl), ideal = days > 0 ? Math.max(0, Math.min(100, _nutDaysBetween_(mulai, today) / days * 100)) : 100;
    out.ideal = Math.round(ideal);
    out.jalur = out.pct >= 100 ? 'sampai' : now[0] <= mulai || first === now ? '' : out.pct >= ideal - PTG.jalur ? 'pas' : 'pelan';
  }
  out.titik = pts.filter(function(p) { return p[0] >= first[0]; }).slice(-PTG.titik);
  return out;
}

function _ptgSheet_(name, headers) {
  const fresh = !SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name), sheet = getOrCreateSheet_(name, headers);
  if (fresh) sheet.getRange(1, 1, 1000, headers.length).setNumberFormat('@');
  return sheet;
}

/** Centang satu klien sejak `from`: { tgl: { tujuanId: true } }. */
function _ptgTicks_(id, from) {
  const out = {};
  _sheetRowsMemo_(PTG_TIK_SHEET).forEach(function(r) {
    if (!r[0] || String(r[1]).trim() !== id) return;
    const d = _isoDateCell_(r[2]);
    if (d < from) return;
    const o = out[d] || (out[d] = {});
    if (String(r[4]) === '1') o[String(r[3])] = true; else delete o[String(r[3])];
  });
  return out;
}

/** Cek satu klien, terbaru dulu. */
function _ptgChecks_(id) {
  const n = function(v) { return v === '' || v == null ? null : Number(v); };
  return _sheetRowsMemo_(PTG_CEK_SHEET).filter(function(r) { return r[0] && String(r[1]).trim() === id; }).map(function(r) {
    let t = [];
    try { t = JSON.parse(String(r[8] || '[]')); } catch (e) {}
    return { id: String(r[0]), tgl: _isoDateCell_(r[2]), berat: n(r[3]), pinggang: n(r[4]), patuh: n(r[5]), kendala: String(r[6] || '').split(',').filter(Boolean), catatan: String(_careCell_(r[7])),
      tujuan: t, dari: String(r[9]), jawab: String(r[10] || ''), pesan: String(_careCell_(r[11])), oleh: String(r[12] || ''), jawabAt: String(_careCell_(r[13])) };
  }).reverse().sort(function(a, b) { return a.tgl < b.tgl ? 1 : a.tgl > b.tgl ? -1 : 0; });
}

/** Hasil tiap tujuan sejak cek terakhir: [{t, n, d}] = teks, hari dicentang, hari berjalan. */
function _ptgScore_(id, goals, last, today) {
  if (!goals.length) return [];
  const min = _addDaysIso_(today, -27), ticks = _ptgTicks_(id, min);
  return goals.map(function(g) {
    let from = last ? _addDaysIso_(last, 1) : g.tgl;
    if (from < g.tgl) from = g.tgl;
    if (from < min) from = min;
    if (from > today) from = today;
    let n = 0;
    Object.keys(ticks).forEach(function(d) { if (d >= from && d <= today && ticks[d][g.id]) n++; });
    return { j: g.j, t: _ptgText_(g), n: n, d: _nutDaysBetween_(from, today) + 1 };
  });
}

/** Berat dan pinggang dibanding sasaran; null bila tidak ada sasaran. */
function _ptgProgress_(id, s, today) {
  if (!s) return null;
  const list = _readProgress_(id), out = { mulai: s.mulai, tgl: s.tgl };
  ['berat', 'pinggang'].forEach(function(k) {
    if (!s[k]) return;
    const w = _ptgWay_(list.filter(function(e) { return e[k] !== ''; }).map(function(e) { return [e.tanggal, e[k]]; }), s[k], s.mulai, s.tgl, today);
    if (w) out[k] = w;
  });
  return out.berat || out.pinggang ? out : null;
}

function _ptgGoalView_(goals) { return goals.map(function(g) { return Object.assign({}, g, { t: _ptgText_(g) }); }); }

/** Bagian rencana.pantau untuk pemilik, dietisien dan coach. */
function _ptgForAdmin_(row, parts, names) {
  const id = String(row[0]).trim(), today = _todayWib_(), goals = parts.tujuan && parts.tujuan.isi || [], cfg = parts.cek && parts.cek.isi || null, cek = _ptgChecks_(id);
  const due = _ptgDue_(cfg, cek.length ? cek[0].tgl : '', today);
  return {
    boleh: _mgMay_(row), hari: today, tujuan: _ptgGoalView_(goals), tik: goals.length ? _ptgTicks_(id, _addDaysIso_(today, -PTG.hari + 1)) : {},
    cek: cfg, jatuh: due.jatuh, lewat: due.lewat, next: due.next,
    list: cek.slice(0, PTG.baris).map(function(x) { return Object.assign({}, x, { name: names[x.oleh] || '' }); }),
    maju: _ptgProgress_(id, parts.sasaran && parts.sasaran.isi, today), def: { tujuan: PTG_TUJUAN, kendala: PTG_KENDALA }
  };
}

/** Part `pantau` portal; null bila tidak ada apa-apa. */
function _ptgForClient_(row) {
  if (!_giziOn_()) return null;
  const id = String(row[0]).trim(), p = _rgOf_(id), today = _todayWib_(), off = _pkzOver_(id), goals = !off && p.tujuan && p.tujuan.isi || [], cfg = !off && p.cek && p.cek.isi || null, cek = _ptgChecks_(id);
  const due = _ptgDue_(cfg, cek.length ? cek[0].tgl : '', today), said = cek.filter(function(x) { return x.jawab && x.dari === 'klien'; })[0];
  const maju = goals.length || cfg || cek.length ? _ptgProgress_(id, p.sasaran && p.sasaran.isi, today) : null;
  const balas = said && String(said.jawabAt).slice(0, 10) >= _addDaysIso_(today, -PTG.balasHari) ? { tgl: said.tgl, jawab: said.jawab, pesan: said.pesan, name: _rgNames_()[said.oleh] || '' } : null;
  if (!goals.length && !cfg && !balas) return null;
  const g = _giziById_(_memberGiziOf_(row));
  return { hari: today, tujuan: _ptgGoalView_(goals), tik: goals.length ? _ptgTicks_(id, _addDaysIso_(today, -PTG.hari + 1)) : {}, cek: !!cfg, jatuh: due.jatuh, lewat: due.lewat, next: due.next,
    kirim: cek.length ? cek[0].tgl : '', maju: maju, balas: balas, gizi: g ? g.name : '', kendala: PTG_KENDALA };
}

/** Simpan bagian `tujuan` atau `cek` (dipanggil saveNutPlan di dalam kunci). */
function _ptgSave_(id, row, bagian, data, parts) {
  if (!_mgMay_(row)) throw new Error('Pemantauan hanya untuk klien yang punya dietisien.');
  const old = parts[bagian] && parts[bagian].isi, today = _todayWib_();
  const isi = bagian === 'tujuan' ? _ptgGoals_(data, old, today) : _ptgSched_(data, old, today);
  if (bagian === 'tujuan' ? !isi.length && !old : !isi && !old) return;
  _rgAppend_(id, bagian, bagian === 'tujuan' && !isi.length ? null : isi);
}

/** Isian cek yang sudah bersih. */
function _ptgParse_(p) {
  p = p || {};
  const m = _parseMeasures_({ berat: p.berat, pinggang: p.pinggang }), patuh = Number(p.patuh);
  if (m.berat === '' && m.pinggang === '') throw new Error('Isi berat atau lingkar pinggang.');
  if ([1, 2, 3, 4, 5].indexOf(patuh) === -1) throw new Error('Pilih seberapa sering rencananya diikuti.');
  const ks = PTG_KENDALA.map(function(x) { return x[0]; }), kendala = (Array.isArray(p.kendala) ? p.kendala : []).map(String).filter(function(k, i, a) { return ks.indexOf(k) !== -1 && a.indexOf(k) === i; });
  return { berat: m.berat, pinggang: m.pinggang, patuh: patuh, kendala: kendala, catatan: _careStr_(p.catatan, 300, 'Catatan') };
}

/** Tulis satu cek (di dalam kunci). */
function _ptgAppend_(id, d, goals, last, dari) {
  const today = _todayWib_(), now = new Date().toISOString(), self = dari !== 'klien';
  _appendRow_(_ptgSheet_(PTG_CEK_SHEET, PTG_CEK_HEADERS), ['CG-' + Date.now() + '-' + Math.floor(Math.random() * 1000), id, today, String(d.berat), String(d.pinggang), String(d.patuh), d.kendala.join(','), d.catatan,
    JSON.stringify(_ptgScore_(id, goals, last, today)), dari, self ? 'ok' : '', '', self ? dari : '', self ? now : '', now]);
}

/** Klien mencentang satu tujuan. tgl = hari ini sampai enam hari ke belakang (antrean luring). */
function tickMyNutGoal(memberToken, goalId, tgl, done) {
  const row = requireMember_(memberToken).row, id = String(row[0]).trim(), today = _todayWib_();
  _rgOnOrThrow_();
  goalId = String(goalId || ''); tgl = String(tgl || today);
  if (!_validDate_(tgl) || tgl > today || tgl < _addDaysIso_(today, -PTG.mundur)) throw new Error('Tanggal ini tidak bisa dicentang.');
  const p = _rgOf_(id), goals = p.tujuan && p.tujuan.isi || [];
  if (!goals.some(function(g) { return g.id === goalId; })) throw new Error('Tujuan ini sudah diganti. Muat ulang halaman.');
  _locked_(function() {
    const sheet = _ptgSheet_(PTG_TIK_SHEET, PTG_TIK_HEADERS), rows = sheet.getDataRange().getValues(), v = done === true ? '1' : '';
    for (let i = rows.length - 1; i > 0; i--) {
      if (String(rows[i][1]).trim() === id && String(rows[i][3]) === goalId && _isoDateCell_(rows[i][2]) === tgl) { sheet.getRange(i + 1, 5).setNumberFormat('@').setValue(v); return; }
    }
    if (v) _appendRow_(sheet, ['TH-' + Date.now() + '-' + Math.floor(Math.random() * 1000), id, tgl, goalId, v, new Date().toISOString()]);
  });
  return _bumpAfter_(id, { status: 'success' });
}

/** Klien mengirim cek rutin. Hanya saat jatuh tempo; kiriman ulang di hari yang sama dijawab `already`. */
function submitMyNutCheckin(memberToken, p) {
  const row = requireMember_(memberToken).row, id = String(row[0]).trim(), today = _todayWib_();
  _rgOnOrThrow_();
  const d = _ptgParse_(p);
  let already = false;
  _locked_(function() {
    const parts = _rgOf_(id), cek = _ptgChecks_(id), last = cek.length ? cek[0].tgl : '', due = _ptgDue_(parts.cek && parts.cek.isi, last, today);
    if (!due.jatuh) {
      if (last === today) { already = true; return; }
      throw new Error('Belum waktunya cek rutin.');
    }
    _ptgAppend_(id, d, parts.tujuan && parts.tujuan.isi || [], last, 'klien');
  });
  if (!already) {
    _saveMeasurement_(id, today, d, 'klien');
    // Hanya nama depan; isinya tidak pernah ikut.
    try { kirimNotifTelegram_('🥗 <b>' + _escHtml_(String(row[1] || '').trim()) + '</b> mengirim cek rutin gizi. Perlu ditanggapi di panel.', { memberId: row[0], type: 'kesehatan',
      url: _notifUrl_('klien', row[0]), push: { title: _notifFirst_(row[1]) + ' mengirim cek rutin', body: 'Perlu ditanggapi.' } }); } catch (e) { Logger.log('Notif gagal: ' + e); }
  }
  _bumpMember_(id);
  return { status: 'success', already: already, pantau: _ptgForClient_(row) };
}

/** Pemilik, dietisien atau coach mencatat cek saat konsultasi. */
function saveNutCheckin(token, memberId, p) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim(), d = _ptgParse_(p), today = _todayWib_();
  if (!_mgMay_(m.row)) throw new Error('Pemantauan hanya untuk klien yang punya dietisien.');
  _locked_(function() {
    const parts = _rgOf_(id), cek = _ptgChecks_(id), last = cek.length ? cek[0].tgl : '';
    if (last === today) throw new Error('Cek untuk hari ini sudah ada.');
    _ptgAppend_(id, d, parts.tujuan && parts.tujuan.isi || [], last, _rgWho_());
  });
  _saveMeasurement_(id, today, d, 'coach');
  _bumpMember_(id);
  return _rgFresh_(token, id);
}

/** Tanggapan untuk cek klien: { ok: true } atau { pesan }. Klien mendapat satu notifikasi tanpa isinya. */
function replyNutCheckin(token, memberId, cekId, data) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim(), pesan = _careStr_((data || {}).pesan, 240, 'Tanggapan'), who = _rgWho_();
  if (!_mgMay_(m.row)) throw new Error('Pemantauan hanya untuk klien yang punya dietisien.');
  if (!pesan && !(data && data.ok === true)) throw new Error('Tulis tanggapannya dulu.');
  _locked_(function() {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(PTG_CEK_SHEET), rows = sheet ? sheet.getDataRange().getValues() : [];
    let at = -1;
    rows.forEach(function(r, i) { if (i && String(r[0]) === String(cekId) && String(r[1]).trim() === id && String(r[9]) === 'klien') at = i + 1; });
    if (at < 0) throw new Error('Cek ini tidak ditemukan.');
    sheet.getRange(at, 11, 1, 4).setNumberFormat('@').setValues([[pesan ? 'pesan' : 'ok', pesan, who, new Date().toISOString()]]);
  });
  _bumpMember_(id);
  if (!_ptgOff_([id], 'makan-balas')[id]) {
    const name = _rgNames_()[who];
    _pushEvent_({ target: 'm:' + id, kind: 'makan-balas', slot: String(cekId), title: name && who !== 'pemilik' ? _pushClip_(name, 40) : 'Cek rutin', body: _kabarNamed_('Cek rutinmu sudah ditanggapi', m.row[1]), url: _notifUrl_('makan'), quiet: 'klien', tag: 'cek-gizi' });
  }
  return _rgFresh_(token, id);
}

/** Klien yang tidak boleh menerima push ini: ditahan, Makan dikunci, atau pengingatnya dimatikan. */
function _ptgOff_(ids, kind) {
  const idx = _rmdMemberIndex_(), lock = {}, out = {};
  _loadClientPools_().all.forEach(function(c) { lock[c.id] = c.lock; });
  ids.forEach(function(id) { out[id] = !idx[id] || _rmdIsOff_(Object.assign({}, idx[id], { lock: lock[id] }), kind, true); });
  return out;
}

/** Push "waktunya cek rutin": satu kali, pada hari jatuh tempo. */
function _ptgPushPlan_(parts) {
  if (!_giziOn_() || !_pushDue_(parts, PTG.jam)) return [];
  const all = _rgAll_(), today = parts.date, due = Object.keys(all).filter(function(id) {
    const c = all[id].cek && all[id].cek.isi;
    return c && _ptgDue_(c, '', today).jatuh === today;
  });
  if (!due.length) return [];
  const idx = _rmdMemberIndex_(), off = _ptgOff_(due, 'makan-cek-rutin'), pkz = _pkzAll_();
  return due.filter(function(id) {
    const cek = _ptgChecks_(id);
    return !off[id] && !_pkzOver_(id, pkz) && _ptgDue_(all[id].cek.isi, cek.length ? cek[0].tgl : '', today).jatuh === today;
  }).map(function(id) {
    return { target: 'm:' + id, kind: 'makan-cek-rutin', slot: today, title: 'Cek rutin gizi', body: _kabarNamed_('Waktunya cek rutin, sekitar 1 menit', idx[id].name), url: _notifUrl_('cekgizi'), tag: 'cek-gizi' };
  });
}
