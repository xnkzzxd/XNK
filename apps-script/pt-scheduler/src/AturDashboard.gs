// Atur dashboard (T-3830, Zan 2026-12-30): kartu Dashboard panel yang dimatikan, ditambah, dan urutannya, per login.
// Script Property DASH_LAYOUT (pemilik) / DASH_LAYOUT_<coachId> (login coach): JSON {o: urutan, h: dimatikan, a: ditambahkan}.
// Kosong = Dashboard bawaan. Kartu permintaan klien (perpanjang, cuti, ganti coach, data) tidak ada di sini: selalu tampil.
// Daftar yang sama dipakai browser: DASH_* di parts/app/58-atur-dashboard.part (diuji di tests/dash-layout.test.js).

var DASH_CARDS = ['next', 'tiles', 'today', 'new', 'care', 'stats', 'target', 'workouts', 'reviews'];
var DASH_TILES = ['t:clients', 't:today', 't:week', 't:rate', 't:money'];
var DASH_EXTRA = ['target', 'workouts', 'reviews'];   // mati sampai dinyalakan

function _dashKey_() { var c = _scopeCoach_(); return c ? 'DASH_LAYOUT_' + String(c) : 'DASH_LAYOUT'; }

/** Pure: susunan yang aman disimpan, atau null bila sama dengan bawaan. Nama yang tidak dikenal dan kembar dibuang. */
function _dashClean_(v) {
  if (!v || typeof v !== 'object') return null;
  var pick = function(list, allowed) {
    var seen = {};
    return (Array.isArray(list) ? list : []).map(String).filter(function(k) {
      if (allowed.indexOf(k) === -1 || seen[k]) return false;
      seen[k] = true;
      return true;
    });
  };
  var o = pick(v.o, DASH_CARDS);
  DASH_CARDS.forEach(function(k) { if (o.indexOf(k) === -1) o.push(k); });
  var base = DASH_CARDS.filter(function(k) { return k !== 'tiles' && DASH_EXTRA.indexOf(k) === -1; }).concat(DASH_TILES);
  var out = { o: o, h: pick(v.h, base), a: pick(v.a, DASH_EXTRA) };
  return !out.h.length && !out.a.length && o.join() === DASH_CARDS.join() ? null : out;
}

/** Untuk getAdminBootstrap: null = Dashboard bawaan. */
function _dashInfo_() {
  try { return _dashClean_(JSON.parse(PropertiesService.getScriptProperties().getProperty(_dashKey_()) || 'null')); } catch (e) { return null; }
}

/** Panel: simpan susunan Dashboard login ini (pemilik atau coach itu sendiri). null = kembali ke bawaan. */
function saveDashLayout(token, layout) {
  requireAdmin_(token);
  var clean = _dashClean_(layout), props = PropertiesService.getScriptProperties(), key = _dashKey_();
  if (clean) props.setProperty(key, JSON.stringify(clean)); else props.deleteProperty(key);
  _bumpAdmin_();
  return { status: 'success', dash: clean };
}
