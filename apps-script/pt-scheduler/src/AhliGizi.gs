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
const GIZI_HEADERS = ['ID', 'Nama', 'No WA', 'Gelar', 'Aktif', 'Dibuat Pada'];
const MEMBER_GIZI_COL = 55;
const MEMBER_GIZI_HEADER = 'Ahli Gizi ID';

/** Fungsi yang boleh dipanggil token dietisien. */
const GIZI_FNS = ['checkAdminSession', 'getAdminBootstrap', 'getAdminMore', 'getClientBundle', 'getMemberDataVer',
  'getMemberProgress', 'saveMemberMeasurement', 'deleteMemberMeasurement', 'deleteMemberComposition', 'getMemberBaseline', 'saveMemberBaseline', 'getMemberProgressPhoto',
  'getWorkoutLog', 'getWorkoutExerciseHistory', 'getMemberProgram',
  'getClientNutrition', 'saveClientNutrition', 'decideNutritionAdvice', 'getClientFoodLog', 'logClientFood', 'deleteClientFood', 'saveFoodFeedback',
  'getClientCare', 'getMemberShareData', 'getMemberReport',
  'requestNutAssessment', 'saveNutAssessment', 'previewNutPlan', 'saveNutPlan', 'shareNutSlides', 'previewNutMenu', 'getNutMenuTemplates', 'saveNutMenuTemplate'];
/** Aturan argumen untuk fungsi yang tidak ada di COACH_FNS (coach tidak boleh menulis asesmen). */
const GIZI_RULES = { requestNutAssessment: ['m', 'x'], saveNutAssessment: ['m', 'x'], shareNutSlides: ['m', 'x', 'x'] };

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
      aktif: String(r[4]).trim().toUpperCase() !== 'FALSE' };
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

/** getAdminMore untuk dietisien: hanya yang dipakai daftar kliennya. */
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
        lapis: part(_xlForPanel_)
      };
    });
  });
}

function _giziOwnerGuard_() {
  if (_scopeCoach_()) throw _ownerOnlyError_();
  if (!_giziOn_()) throw new Error('Fitur dietisien belum menyala.');
}

/** Pemilik: tambah (tanpa id) atau ubah dietisien. data = {id, name, phone, title}. */
function saveDietitian(token, data) {
  requireAdmin_(token);
  _giziOwnerGuard_();
  data = data || {};
  const name = _careStr_(data.name, 60, 'Nama'), title = _careStr_(data.title, 60, 'Gelar');
  if (name.length < 2) throw new Error('Isi nama dietisien.');
  const raw = String(data.phone == null ? '' : data.phone).trim(), digits = raw ? _normalizePhone_(raw) : '';
  if (raw && !/^\d{10,15}$/.test(digits)) throw new Error('Nomor WhatsApp tidak valid.');
  const phone = raw ? _phoneStore_(raw) : '';
  return _bumpAfter_('*', _locked_(function() {
    const sheet = getOrCreateSheet_('AhliGizi', GIZI_HEADERS);
    sheet.getRange('C:C').setNumberFormat('@');
    const id = String(data.id || '').trim();
    if (id) {
      const at = _giziRowNum_(sheet, id);
      sheet.getRange(at, 2, 1, 3).setValues([[name, phone, title]]);
      return { status: 'success', id: id, dietitians: _giziForAdmin_() };
    }
    if (_giziAll_().length >= 20) throw new Error('Dietisien maksimal 20 orang.');
    const nid = GIZI_PREFIX + Date.now() + '-' + Math.floor(Math.random() * 1000);
    _appendRow_(sheet, [nid, name, phone, title, true, new Date().toISOString()]);
    return { status: 'success', id: nid, dietitians: _giziForAdmin_() };
  }));
}
function _giziRowNum_(sheet, id) {
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) if (String(data[i][0]).trim() === String(id)) return i + 1;
  throw new Error('Dietisien tidak ditemukan.');
}

/** Pemilik: aktif / nonaktif. Nonaktif = tidak bisa login; kliennya tidak berubah. */
function setDietitianActive(token, id, on) {
  requireAdmin_(token);
  _giziOwnerGuard_();
  return _bumpAfter_('*', _locked_(function() {
    const sheet = getOrCreateSheet_('AhliGizi', GIZI_HEADERS);
    sheet.getRange(_giziRowNum_(sheet, String(id || '').trim()), 5).setValue(on === true);
    return { status: 'success', dietitians: _giziForAdmin_() };
  }));
}

/** Pemilik: tetapkan dietisien seorang klien ('' = lepas). Coach klien tidak berubah. */
function setMemberDietitian(token, memberId, giziId) {
  requireAdmin_(token);
  _giziOwnerGuard_();
  const gid = String(giziId || '').trim(), g = gid ? _giziById_(gid) : null;
  if (gid && (!g || !g.aktif)) throw new Error('Dietisien tidak ditemukan atau tidak aktif.');
  return _locked_(function() {
    const m = _memberRowOrThrow_(memberId);
    const head = m.sheet.getRange(1, MEMBER_GIZI_COL);
    if (head.getValue() !== MEMBER_GIZI_HEADER) { head.setValue(MEMBER_GIZI_HEADER); head.setFontWeight('bold'); }
    m.sheet.getRange(m.rowNum, MEMBER_GIZI_COL).setNumberFormat('@').setValue(gid);
    return _bumpAfter_(String(m.row[0]).trim(), { status: 'success', memberId: String(m.row[0]).trim(), dietitianId: gid });
  });
}
