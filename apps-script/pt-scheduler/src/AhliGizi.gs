// =============================================================================
// Fase AT (T-3820): dietisien di samping coach.
//   - Mati bawaan (aturan 5): Script Property DIETISIEN_ENABLED = 'true' menyalakannya untuk satu akun.
//   - Dietisien punya sheet sendiri (`AhliGizi`), bukan baris Coaches, supaya tidak muncul di booking, landing atau bagi hasil.
//   - Satu klien tetap punya satu coach (kolom K) dan boleh punya satu dietisien (MemberData kolom 55 "Ahli Gizi ID").
//   - Login memakai PIN seperti coach (COACH_PIN_<GIZI-…>); token membawa c = 'GIZI-…'. Pintunya GIZI_FNS di bawah:
//     data klien, asesmen, ukuran dan gizi. Latihan hanya dibaca; tidak ada booking, uang atau pengaturan.
//   - Menambah fungsi untuk dietisien = tambahkan ke GIZI_FNS (aturan argumennya dari COACH_FNS atau GIZI_RULES).
// =============================================================================

const GIZI_PREFIX = 'GIZI-';
const GIZI_HEADERS = ['ID', 'Nama', 'No WA', 'Gelar', 'Aktif', 'Dibuat Pada', 'Foto URL', 'Foto File ID', 'Profil Singkat', 'Jam Kerja', 'Libur', 'Durasi', 'Jeda', 'Cara', 'Link Meet', 'Tempat'];
const MEMBER_GIZI_COL = 55;
const MEMBER_GIZI_HEADER = 'Ahli Gizi ID';

/** Fungsi yang boleh dipanggil token dietisien. */
const GIZI_FNS = ['checkAdminSession', 'getAdminBootstrap', 'getAdminMore', 'getClientBundle', 'getMemberDataVer',
  'getMemberProgress', 'saveMemberMeasurement', 'deleteMemberMeasurement', 'deleteMemberComposition', 'getMemberBaseline', 'saveMemberBaseline', 'getMemberProgressPhoto',
  'getWorkoutLog', 'getWorkoutExerciseHistory', 'getMemberProgram',
  'getClientNutrition', 'saveClientNutrition', 'decideNutritionAdvice', 'getClientFoodLog', 'logClientFood', 'deleteClientFood', 'saveFoodFeedback',
  'getClientCare', 'getMemberShareData', 'getMemberReport',
  'requestNutAssessment', 'saveNutAssessment', 'previewNutPlan', 'saveNutPlan', 'shareNutSlides', 'previewNutMenu', 'getNutMenuTemplates', 'saveNutMenuTemplate', 'getNutFoods', 'saveNutFood', 'replyNutSwap', 'saveNutCheckin', 'replyNutCheckin',
  'saveDietitianHours', 'getConsultSlots', 'saveConsult', 'setConsultStatus', 'getDietitianPay', 'getAdminPushStatus', 'saveAdminPush', 'removeAdminPush', 'setAdminPushPrefs', 'sendAdminTestPush'];
/** Aturan argumen untuk fungsi yang tidak ada di COACH_FNS (coach tidak boleh menulis asesmen). */
const GIZI_RULES = { getDietitianPay: [], requestNutAssessment: ['m', 'x'], saveNutAssessment: ['m', 'x'], shareNutSlides: ['m', 'x', 'x'], saveNutFood: ['x', 'x'],
  saveDietitianHours: ['c', 'x'], getConsultSlots: ['m', 'x'], saveConsult: ['m', 'x'], setConsultStatus: ['m', 'x', 'x'],
  getAdminPushStatus: [], saveAdminPush: [], removeAdminPush: [], setAdminPushPrefs: [], sendAdminTestPush: [] };   // perangkatnya sendiri (_pushAdm_)

function _giziOn_() { return String(PropertiesService.getScriptProperties().getProperty('DIETISIEN_ENABLED') || '') === 'true'; }
function _isGiziId_(id) { return String(id || '').indexOf(GIZI_PREFIX) === 0; }
/** Dietisien yang sedang login ('' = bukan dietisien). */
function _scopeGizi_() { const c = _scopeCoach_(); return _isGiziId_(c) ? c : ''; }

/** Aturan gerbang untuk pemilik token `cid`: larik aturan argumen, atau null = ditolak. */
function _gateRules_(cid, fn) {
  const own = function(o) { return Object.prototype.hasOwnProperty.call(o, fn) ? o[fn] : null; };
  if (!_isGiziId_(cid)) return own(COACH_FNS);
  return GIZI_FNS.indexOf(fn) === -1 ? null : own(GIZI_RULES) || own(COACH_FNS);
}

function _giziAll_() {
  if (!_giziOn_()) return [];
  return _sheetRowsByName_('AhliGizi').filter(function(r) { return String(r[0]).trim(); }).map(function(r) {
    return { id: String(r[0]).trim(), name: String(r[1] || '').trim(), phone: String(r[2] || '').trim(), title: String(r[3] || '').trim(),
      aktif: String(r[4]).trim().toUpperCase() !== 'FALSE', photo: String(r[6] || '').trim(), photoId: String(r[7] || '').trim(), bio: String(r[8] || '').trim(), atur: _kgAtur_(r) };
  });
}
function _giziById_(id) { return _giziAll_().filter(function(g) { return g.id === String(id || '').trim(); })[0] || null; }
/** Coach atau dietisien (untuk login dan PIN). Fitur mati = dietisien tidak ada. */
function _staffById_(id) { return _isGiziId_(id) ? _giziById_(id) : _coachById_(id); }

function _memberGiziOf_(row) { return String((row && row[MEMBER_GIZI_COL - 1]) || '').trim(); }

/** getAdminBootstrap.dietitians: null = fitur mati. Pemilik: data lengkap; coach dan dietisien: ID dan nama saja. */
function _giziForAdmin_() {
  if (!_giziOn_()) return null;
  const list = _giziAll_();
  if (_scopeCoach_()) return list.map(function(g) { return { id: g.id, name: g.name }; });
  const pins = _coachPinFlags_(), n = {};
  _memberValues_().data.slice(1).forEach(function(r) { const g = _memberGiziOf_(r); if (r[0] && g) n[g] = (n[g] || 0) + 1; });
  return list.map(function(g) { return Object.assign({}, g, { hasPin: !!pins[g.id], clients: n[g.id] || 0 }); });
}

/**
 * Dashboard dietisien (T-3851): satu bacaan per sheet, hanya klien yang ditetapkan kepadanya.
 *   todo: [{id, t, tgl}], t = isi (periksa asesmen) | belum (belum ada asesmen) | rencana (asesmen selesai, belum ada rencana gizi)
 *         | tukar (klien menukar makanan, belum ditanggapi) | menu (rencana makan belum dikirim) | saran (saran kalori menunggu) | lewat (tanggal sasaran terlewati) | tunggu (klien sedang mengisi)
 *   makan: [{id, target, hari: [kkal | null] 7 hari sampai hari ini, baru: hari tercatat tanpa masukan}]
 */
const GZ_TODO = ['isi', 'cek', 'tukar', 'belum', 'rencana', 'menu', 'saran', 'lewat', 'tunggu'];
function _giziHub_(ids) {
  const today = _todayWib_(), from = _addDaysIso_(today, -6), me = _giziById_(_scopeGizi_()) || {}, list = Object.keys(ids);
  const langkah = {}, asm = {}, full = _sheetFullMemo_(AG_SHEET), todo = [], stat = { klien: list.length, asesmen: 0, kirim: 0 };
  if (full) {
    const at = {};
    full[0].forEach(function(h, i) { at[String(h).trim()] = i; });
    full.slice(1).forEach(function(r) {
      const id = String(r[at['Member ID']]).trim(), a = String(r[at['Asesmen ID']]);
      if (!ids[id] || !a) return;
      const m = asm[id] || (asm[id] = { by: {}, last: '' });
      if (!m.by[a]) m.last = a;
      m.by[a] = { st: String(r[at.Status]), tgl: _isoDateCell_(r[at.Tanggal]) };
    });
  }
  const plans = _rgAll_(), saran = {}, tukar = {}, cek = {}, tkFrom = _addDaysIso_(today, -TK_DAYS + 1);
  _sheetRowsMemo_(TK_SHEET).forEach(function(r) { const d = _isoDateCell_(r[2]); if (r[0] && r[5] === 'aplikasi' && !r[9] && d >= tkFrom) tukar[String(r[1]).trim()] = d; });
  _sheetRowsMemo_(PTG_CEK_SHEET).forEach(function(r) { const id = String(r[1]).trim(); if (r[0] && r[9] === 'klien') cek[id] = r[10] ? '' : _isoDateCell_(r[2]); });   // hanya cek terakhir
  _nutAdviceRows_().forEach(function(r) { if (r.status === 'menunggu') saran[r.memberId] = r.tanggal; });
  list.forEach(function(id) {
    const m = asm[id], last = m && m.by[m.last], p = plans[id] || {}, has = function(k) { return !!(p[k] && p[k].isi); };
    const done = !!m && Object.keys(m.by).some(function(a) { return m.by[a].st === 'selesai'; });
    const put = function(t, tgl) { todo.push({ id: id, t: t, tgl: tgl || '' }); };
    if (done) stat.asesmen++;
    if (has('menu-kirim')) stat.kirim++;
    if (!last) put('belum'); else if (last.st === 'isi') put('isi', last.tgl); else if (last.st === 'minta') put('tunggu', last.tgl);
    if (done && !['hitung', 'sasaran', 'diagnosis', 'temuan', 'menu'].some(has)) put('rencana');
    if (has('menu') && !(has('menu-kirim') && _mgSame_(p.menu.isi, p['menu-kirim'].isi))) put('menu', p.menu.tgl);
    // Tiga langkah untuk ikon di daftar klien: asesmen, target, menu (0 belum, 1 sedang, 2 selesai).
    langkah[id] = [done ? 2 : last ? 1 : 0, ['hitung', 'sasaran', 'diagnosis', 'temuan'].some(has) ? 2 : 0, has('menu-kirim') && (!has('menu') || _mgSame_(p.menu.isi, p['menu-kirim'].isi)) ? 2 : has('menu') || has('menu-kirim') ? 1 : 0];
    if (tukar[id] && has('menu-kirim')) put('tukar', tukar[id]);
    if (cek[id]) put('cek', cek[id]);
    if (saran[id]) put('saran', saran[id]);
    if (has('sasaran') && p.sasaran.isi.tgl && p.sasaran.isi.tgl < today) put('lewat', p.sasaran.isi.tgl);
  });
  todo.sort(function(a, b) { return GZ_TODO.indexOf(a.t) - GZ_TODO.indexOf(b.t) || (a.tgl < b.tgl ? -1 : a.tgl > b.tgl ? 1 : 0); });
  const kal = {}, fb = {}, target = _nutBulkCalories_();
  if (_nutEnabled_()) {
    _sheetRowsMemo_('FoodLog').forEach(function(r) {
      const id = String(r[1]).trim(); if (!r[0] || !ids[id]) return;
      const d = _isoDateCell_(r[2]); if (d < from || d > today) return;
      (kal[id] || (kal[id] = {}))[d] = (kal[id][d] || 0) + (Number(r[8]) || 0);
    });
    _sheetRowsMemo_('FoodFeedback').forEach(function(r) { if (r[0]) fb[String(r[1]).trim() + '|' + _isoDateCell_(r[2])] = true; });
  }
  const makan = Object.keys(kal).map(function(id) {
    const hari = [];
    let baru = 0;
    for (let i = 0; i < 7; i++) {
      const d = _addDaysIso_(from, i), v = kal[id][d];
      hari.push(v === undefined ? null : Math.round(v));
      if (v !== undefined && !fb[id + '|' + d]) baru++;
    }
    return { id: id, target: target[id] || 0, hari: hari, baru: baru };
  }).sort(function(a, b) { return b.baru - a.baru; });
  return { me: { name: me.name || '', title: me.title || '', phone: me.phone || '' }, stat: stat, langkah: langkah, todo: todo, makan: makan, dari: from, konsul: _kgHub_(_scopeGizi_(), ids) };
}

/** getAdminMore untuk dietisien: hanya yang dipakai daftar klien dan Dashboard-nya. */
function _adminMoreForGizi_() {
  const ids = _scopeMemberIds_();
  const part = function(fn) { try { return fn(); } catch (err) { return { error: String(err && err.message || err) }; } };
  return _withMemberMemo_(function() {
    return _withSchedulesMemo_(function() {
      return {
        at: Date.now(), transactionLog: [], taskSummary: {}, renewals: [], finance: { enabled: false },
        shareEnabled: _shareEnabled_(), posterEnabled: false, revenue: null, packageTrend: null, hub: null,
        signals: _scopeByMember_(part(function() { return _clientSignals_(new Date()); }), ids),
        memberVers: _scopeByMember_(part(_memberVersAll_), ids),
        finVer: _finVer_(),
        lapis: part(_xlForPanel_),
        gizi: part(function() { return _giziHub_(ids); })
      };
    });
  });
}

function _giziOwnerGuard_() {
  if (_scopeCoach_()) throw _ownerOnlyError_();
  if (!_giziOn_()) throw new Error('Fitur dietisien belum menyala.');
}

/** Pemilik: tambah (tanpa id) atau ubah dietisien. data = {id, name, phone, title, photo, photoId, bio}; foto dan profil tampil ke klien saat memilih paket gizi. Tanpa field foto / bio = tidak berubah. */
function saveDietitian(token, data) {
  requireAdmin_(token);
  _giziOwnerGuard_();
  data = data || {};
  const name = _careStr_(data.name, 60, 'Nama'), title = _careStr_(data.title, 60, 'Gelar');
  if (name.length < 2) throw new Error('Isi nama dietisien.');
  const raw = String(data.phone == null ? '' : data.phone).trim(), digits = raw ? _normalizePhone_(raw) : '';
  if (raw && !/^\d{10,15}$/.test(digits)) throw new Error('Nomor WhatsApp tidak valid.');
  const phone = raw ? _phoneStore_(raw) : '';
  const bio = data.bio == null ? null : _careStr_(data.bio, 160, 'Profil singkat'), foto = data.photo == null ? null : [String(data.photo).trim(), String(data.photoId || '').trim()];
  if (foto && foto[0] && !/^https:\/\/[^\s"'<>]{1,480}$/.test(foto[0])) throw new Error('Foto tidak valid. Pilih fotonya lagi.');
  return _bumpAfter_('*', _giziShared_(_locked_(function() {
    const sheet = getOrCreateSheet_('AhliGizi', GIZI_HEADERS);
    _giziHead_(sheet);
    sheet.getRange('C:C').setNumberFormat('@');
    const id = String(data.id || '').trim();
    if (id) {
      const at = _giziRowNum_(sheet, id);
      sheet.getRange(at, 2, 1, 3).setValues([[name, phone, title]]);
      if (foto) sheet.getRange(at, 7, 1, 2).setValues([foto]);
      if (bio !== null) sheet.getRange(at, 9).setValue(bio);
      return { status: 'success', id: id, dietitians: _giziForAdmin_() };
    }
    if (_giziAll_().length >= 20) throw new Error('Dietisien maksimal 20 orang.');
    const nid = GIZI_PREFIX + Date.now() + '-' + Math.floor(Math.random() * 1000);
    _appendRow_(sheet, [nid, name, phone, title, true, new Date().toISOString(), foto ? foto[0] : '', foto ? foto[1] : '', bio || '']);
    return { status: 'success', id: nid, dietitians: _giziForAdmin_() };
  })));
}
/** Kolom yang ditambah belakangan. */
function _giziHead_(sheet) { GIZI_HEADERS.forEach(function(h, i) { if (i > 5 && String(sheet.getRange(1, i + 1).getValue()) !== h) sheet.getRange(1, i + 1).setValue(h).setFontWeight('bold'); }); }
/** Data dietisien juga tampil di halaman paket (cache bersama), jadi keduanya disegarkan. */
function _giziShared_(res) { _bustShared_(); return res; }
function _giziRowNum_(sheet, id) {
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) if (String(data[i][0]).trim() === String(id)) return i + 1;
  throw new Error('Dietisien tidak ditemukan.');
}

/** Pemilik: aktif / nonaktif. Nonaktif = tidak bisa login; kliennya tidak berubah. */
function setDietitianActive(token, id, on) {
  requireAdmin_(token);
  _giziOwnerGuard_();
  return _bumpAfter_('*', _giziShared_(_locked_(function() {
    const sheet = getOrCreateSheet_('AhliGizi', GIZI_HEADERS);
    sheet.getRange(_giziRowNum_(sheet, String(id || '').trim()), 5).setValue(on === true);
    return { status: 'success', dietitians: _giziForAdmin_() };
  })));
}

/** Tulis dietisien klien (kolom 55). Dipanggil di dalam kunci. */
function _giziAssign_(m, gid) {
  const head = m.sheet.getRange(1, MEMBER_GIZI_COL);
  if (head.getValue() !== MEMBER_GIZI_HEADER) { head.setValue(MEMBER_GIZI_HEADER); head.setFontWeight('bold'); }
  m.sheet.getRange(m.rowNum, MEMBER_GIZI_COL).setNumberFormat('@').setValue(gid);
}

/** Pemilik: tetapkan dietisien seorang klien ('' = lepas). Coach klien tidak berubah. */
function setMemberDietitian(token, memberId, giziId) {
  requireAdmin_(token);
  _giziOwnerGuard_();
  const gid = String(giziId || '').trim(), g = gid ? _giziById_(gid) : null;
  if (gid && (!g || !g.aktif)) throw new Error('Dietisien tidak ditemukan atau tidak aktif.');
  return _locked_(function() {
    const m = _memberRowOrThrow_(memberId);
    _giziAssign_(m, gid);
    return _bumpAfter_(String(m.row[0]).trim(), { status: 'success', memberId: String(m.row[0]).trim(), dietitianId: gid });
  });
}
