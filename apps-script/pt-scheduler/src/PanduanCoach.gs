// Panduan langkah pertama coach baru (T-3181, D80): tambah klien, atur jam kerja, bagikan halaman.
// Script Property COACH_TOUR: kosong = akun tanpa panduan (semua akun lama); 'baru|klien|jam' = langkah yang sudah lewat;
// 'selesai' = selesai atau ditutup. Diisi 'baru' hanya oleh pendaftaran (platform/adapters/signup.js) saat saklarnya nyala.

var TOUR_STEPS = ['klien', 'jam', 'bagikan'];

/** Untuk panel pemilik akun: null = tidak ada panduan; {done: [...], end: bool}. */
function _tourInfo_() {
  if (_scopeCoach_()) return null;
  var parts = String(PropertiesService.getScriptProperties().getProperty('COACH_TOUR') || '').split('|');
  if (parts[0] === 'selesai') return { done: TOUR_STEPS.slice(), end: true };
  if (parts[0] !== 'baru') return null;
  return { done: TOUR_STEPS.filter(function(s) { return parts.indexOf(s) > 0; }), end: false };
}

/** Pemilik akun: catat langkah yang sudah lewat (daftar lengkap). Langkah tidak pernah kembali; semua lewat = selesai. */
function saveCoachTour(token, done) {
  requireAdmin_(token);
  var now = _tourInfo_();
  if (!now) return { status: 'success', tour: null };
  var list = Array.isArray(done) ? done.map(String) : [];
  var all = TOUR_STEPS.filter(function(s) { return now.done.indexOf(s) !== -1 || list.indexOf(s) !== -1; });
  PropertiesService.getScriptProperties().setProperty('COACH_TOUR', all.length === TOUR_STEPS.length ? 'selesai' : ['baru'].concat(all).join('|'));
  return { status: 'success', tour: _tourInfo_() };
}
