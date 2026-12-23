// Fase AO (T-3554): lapisan isi dari Content Manager di atas isi bawaan — tips & kabar, perbaikan gerakan, template program.
// Mesin Supabase memberi `XnkLayer` = { v, data: { tips: [], ex: {}, tpl: [], tplOff: [] } } berisi hanya yang sudah Terbit
// (adapters/konten-app.js, tabel hq_content_live). Apps Script, tes dan demo tidak punya `XnkLayer`: isi bawaan yang tampil.
// Aturan isi ada di sini saja (_xlTip_, _xlEx_, _xlTemplate_): dipakai Content Manager sebelum Terbit DAN di sini saat dibaca,
// jadi satu isi yang rusak dilewati dan yang bawaan tampil. Desain: docs/apps/T-3554-design.md.

const XL_MAX = { tips: 60, judul: 80, isi: 2000, url: 300, sumber: 300, ex: 300, nama: 80, langkah: 8, langkahIsi: 240, tpl: 60, tplJudul: 60, tplCatatan: 400, hari: 6, namaHari: 40, isiHari: 12, menit: 60 };
const XL_TIPE = ['tips', 'pengumuman', 'video'];
const XL_UNTUK = ['semua', 'coach', 'klien'];
const XL_KATEGORI = ['', 'Latihan', 'Gizi', 'Kesehatan', 'Aplikasi'];
const XL_SUMBER_WAJIB = ['Gizi', 'Kesehatan'];   // aturan rumah: klaim kesehatan / gizi harus bersumber
const XL_GOALS = ['kekuatan', 'otot', 'fatloss', 'bugar'];
const XL_FLAGS = ['rumahan', 'hamil', 'remaja', 'lansia', 'minimal'];
const XL_MEDIA_RE = /^(https:\/\/[a-z0-9]+\.supabase\.co|http:\/\/localhost:\d+)\/storage\/v1\/object\/public\/xnk-public\/konten\/d\/k[0-9a-f]{32}$/;
const XL_LIKE = { 'push-up': 'HP', 'close-press': 'HP', swing: 'HI', olympic: 'DL', power: 'HI', jump: 'SQ' };   // pola tanpa slot bawaan → slot yang paling dekat

/** Isi lapisan yang sedang Terbit, atau null (tidak ada, atau bentuknya rusak). Jangan mengubah objeknya: dipakai bersama. */
function _xl_() {
  try { return typeof XnkLayer !== 'undefined' && XnkLayer && Number(XnkLayer.v) > 0 && XnkLayer.data && typeof XnkLayer.data === 'object' ? XnkLayer : null; } catch (e) { return null; }
}
/** Akhiran versi bersama ('' tanpa lapisan): naik saat ada yang Terbit atau ditarik, jadi semua cache ikut segar. */
function _xlVer_() { const l = _xl_(); return l ? '+x' + Number(l.v) : ''; }
function _xlStr_(v, max, label) {
  const s = String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim();
  if (s.length > max) throw new Error(label + ' terlalu panjang (maksimal ' + max + ' huruf).');
  return s;
}

// ── Tips & kabar ──

/** Murni: periksa dan rapikan satu tips / kabar. */
function _xlTip_(d) {
  d = d || {};
  const o = { tipe: String(d.tipe || ''), untuk: String(d.untuk || ''), judul: _xlStr_(d.judul, XL_MAX.judul, 'Judul'), isi: _xlStr_(d.isi, XL_MAX.isi, 'Isi'), url: _xlStr_(d.url, XL_MAX.url, 'Link'),
    kategori: String(d.kategori || ''), sumber: _xlStr_(d.sumber, XL_MAX.sumber, 'Sumber'), sampai: String(d.sampai || '') };
  if (XL_TIPE.indexOf(o.tipe) === -1) throw new Error('Pilih jenisnya.');
  if (XL_UNTUK.indexOf(o.untuk) === -1) throw new Error('Pilih untuk siapa.');
  if (XL_KATEGORI.indexOf(o.kategori) === -1) throw new Error('Topik tidak dikenal.');
  if (!o.judul) throw new Error('Isi judulnya.');
  if (o.url && !/^https:\/\/[^\s"'<>]+$/.test(o.url)) throw new Error('Link harus diawali https:// tanpa spasi.');
  if (o.tipe === 'video' && !o.url) throw new Error('Video butuh link.');
  if (o.tipe !== 'video' && !o.isi) throw new Error('Isi teksnya.');
  if (XL_SUMBER_WAJIB.indexOf(o.kategori) !== -1 && !o.sumber) throw new Error('Topik ' + o.kategori + ' butuh sumber.');
  if (o.sampai && !_validDate_(o.sampai)) throw new Error('Tanggal selesai tidak valid.');
  return o;
}
/** Yang tampil hari ini untuk 'coach' atau 'klien', bentuknya sama dengan konten coach + { xnk: true, sumber }. */
function _xlTips_(siapa) {
  const l = _xl_(), today = _todayWib_(), out = [];
  if (!l || !Array.isArray(l.data.tips)) return out;
  l.data.tips.forEach(function(t) {
    try {
      const o = _xlTip_(t);
      if ((o.untuk !== 'semua' && siapa !== 'semua' && o.untuk !== siapa) || (o.sampai && o.sampai < today)) return;
      out.push({ id: 'xnk-' + String(t.id), tipe: o.tipe, judul: o.judul, isi: o.isi, url: o.url, kategori: o.kategori, sematkan: false, dibuat: String(t.dibuat || ''), sumber: o.sumber, untuk: o.untuk, xnk: true });
    } catch (e) {}
  });
  return out.sort(function(a, b) { return a.dibuat < b.dibuat ? 1 : a.dibuat > b.dibuat ? -1 : 0; }).slice(0, XL_MAX.tips);
}
/** Portal: tips untuk klien tanpa kolom `untuk` (tidak perlu di perangkat klien). */
function _xlTipsKlien_() { return _xlTips_('klien').map(function(t) { const o = Object.assign({}, t); delete o.untuk; return o; }); }

// ── Gerakan ──

/** Murni: periksa satu perbaikan gerakan. → { n?, c?, h?, v?, p? } (hanya yang diubah). */
function _xlEx_(id, d) {
  d = d || {};
  const raw = _xlRow_(id), o = {};
  if (!raw || raw[5]) throw new Error('Gerakan tidak ada di pustaka.');
  const n = _xlStr_(d.n, XL_MAX.nama, 'Nama');
  if (n && n !== raw[1]) o.n = n;
  if (Array.isArray(d.c)) {
    const c = d.c.map(function(s) { return _xlStr_(s, XL_MAX.langkahIsi, 'Satu langkah'); }).filter(Boolean);
    if (c.length > XL_MAX.langkah) throw new Error('Maksimal ' + XL_MAX.langkah + ' langkah.');
    if (c.length) o.c = c;
  }
  if (d.h) o.h = 1;
  if (d.v || d.p) {
    if (!XL_MEDIA_RE.test(String(d.v)) || !XL_MEDIA_RE.test(String(d.p))) throw new Error('Video belum lengkap. Unggah lagi.');
    o.v = String(d.v); o.p = String(d.p);
  }
  return o;
}
let _xlRows_ = null;
function _xlRow_(id) {
  if (!_xlRows_) { _xlRows_ = {}; (typeof EX_LIB_ === 'undefined' ? [] : EX_LIB_).forEach(function(x) { _xlRows_[x[0]] = x; }); }
  return _xlRows_[String(id || '')] || null;
}
/** Semua perbaikan gerakan yang sah: { id: {…} }. Dipakai server (_exLibIdx_) dan dikirim ke aplikasi (bagian `lapis`). */
function _xlExAll_() {
  const l = _xl_(), out = {};
  if (!l || !l.data.ex || typeof l.data.ex !== 'object') return out;
  Object.keys(l.data.ex).slice(0, XL_MAX.ex).forEach(function(id) { try { const o = _xlEx_(id, l.data.ex[id]); if (Object.keys(o).length) out[id] = o; } catch (e) {} });
  return out;
}
/** Isi untuk aplikasi: { v, ex } (selalu ada di mesin baru, jadi lapisan yang ditarik juga hilang dari perangkat), null di Apps Script. */
function _xlForApp_() { const l = _xl_(); return l ? { v: Number(l.v), ex: _exLibIdx_().lapis || {} } : null; }
/** Panel coach: + tips yang sedang tampil (bagian "Dari XNK" di halaman Konten). */
function _xlForPanel_() { const a = _xlForApp_(); if (a) a.tips = _xlTips_('semua'); return a; }
/** Lonceng coach: tips untuk coach 30 hari terakhir, bentuknya seperti pemberitahuan. */
function _xlBell_(seen, days) {
  const cut = new Date(Date.now() - days * 86400000).toISOString();
  return _xlTips_('coach').filter(function(t) { return t.dibuat > cut; }).map(function(t) {
    return { id: t.id, at: t.dibuat, g: 'xnk', title: t.judul, body: 'Dari XNK', url: '', fresh: t.dibuat > seen, tips: t };
  });
}
/** Dipanggil _exLibIdx_ sekali: nama baru dan tanda sembunyi masuk ke indeks pustaka server; nama lama tetap dikenali. */
function _xlApplyIdx_(idx) {
  const all = _xlExAll_();
  idx.lapis = {};
  Object.keys(all).forEach(function(id) {
    const o = Object.assign({}, all[id]), m = idx.meta[id];
    if (o.n) {
      const k = _exNorm_(o.n);
      if (!k || (idx.byKey[k] !== undefined && idx.byKey[k] !== id)) delete o.n;   // nama itu milik gerakan lain: nama bawaan tetap
      else { idx.byKey[k] = id; m.n = o.n; }
    }
    if (o.h) m.off = 1;
    if (Object.keys(o).length) idx.lapis[id] = o;
  });
  return idx;
}

// ── Template program ──

/** Slot satu baris template: kode slot bawaan, atau 'ex:<id gerakan>' (slot dibuat dari pola gerakannya). null = tidak dikenal. */
function _tplSlot_(code) {
  code = String(code || '');
  if (typeof TPL_XNK_ === 'undefined') return null;
  if (code.indexOf('ex:') !== 0) return Object.prototype.hasOwnProperty.call(TPL_XNK_.slots, code) ? TPL_XNK_.slots[code] : null;
  const id = code.slice(3), x = _xlRow_(id);
  if (!x || x[5]) return null;
  const pola = x[6] || '', codes = Object.keys(TPL_XNK_.slots);
  const base = TPL_XNK_.slots[codes.find(function(c) { return TPL_XNK_.slots[c].f === pola; }) || XL_LIKE[pola] || ''] || null;
  const badan = x[10] === 'body weight', kardio = pola === 'cardio';
  const own = [id, 0, kardio ? 'waktu' : badan ? 'badan' : 'beban'];
  const rest = function(p) { return base ? (base[p] || []).filter(function(ch) { return ch[0] !== id; }) : []; };
  const o = { c: base ? base.c : 'isolasi', f: pola, r: base ? base.r : (/^(leg-raise|back-ext|serratus)$/.test(pola) ? 'core' : 'isolasi'),
    full: [own].concat(rest('full')), dumbbell: (badan || x[10] === 'dumbbell' ? [own] : []).concat(rest('dumbbell')), badan: (badan ? [own] : []).concat(rest('badan')) };
  if (kardio) o.kind = 'steady';
  return o;
}
/** Murni: periksa satu template, aturan yang sama dengan tools/build-templates.js. */
function _xlTemplate_(id, d) {
  d = d || {};
  id = String(id || '');
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/i.test(id)) throw new Error('Template tidak dikenal.');
  const o = { id: id, title: _xlStr_(d.title, XL_MAX.tplJudul, 'Nama'), level: String(d.level || ''), goal: String(d.goal || ''), days: 0 };
  if (!o.title) throw new Error('Isi nama templatenya.');
  if (GYM_LEVELS.indexOf(o.level) === -1) throw new Error('Pilih levelnya.');
  if (XL_GOALS.indexOf(o.goal) === -1) throw new Error('Pilih tujuannya.');
  const pick = function(v, known, label) { const a = Array.isArray(v) ? v.map(String) : []; a.forEach(function(x) { if (known.indexOf(x) === -1) throw new Error(label + ' tidak dikenal.'); }); return a; };
  const flags = pick(d.flags, XL_FLAGS, 'Kelompok'), equip = pick(d.equip, TPL_PROFILES, 'Alat');
  if (flags.length) o.flags = flags;
  if (equip.length) o.equip = equip;
  ['focus', 'src'].forEach(function(k) { const a = (Array.isArray(d[k]) ? d[k] : []).map(function(x) { return _xlStr_(x, 40, 'Isi'); }).filter(Boolean).slice(0, 8); if (a.length) o[k] = a; });
  const note = _xlStr_(d.note, XL_MAX.tplCatatan, 'Catatan');
  if (note) o.note = note;
  if (d.check) o.check = true;
  if (d.undulate) o.undulate = true;
  if (!Array.isArray(d.d) || !d.d.length) throw new Error('Tambah minimal satu hari.');
  if (d.d.length > XL_MAX.hari) throw new Error('Maksimal ' + XL_MAX.hari + ' hari.');
  const names = {};
  o.d = d.d.map(function(day, i) {
    const nm = _xlStr_(Array.isArray(day) ? day[0] : '', XL_MAX.namaHari, 'Nama hari') || 'Day ' + (i + 1), list = Array.isArray(day) && Array.isArray(day[1]) ? day[1] : [];
    if (names[nm.toLowerCase()]) throw new Error('Dua hari bernama sama: ' + nm + '.');
    names[nm.toLowerCase()] = 1;
    if (!list.length) throw new Error(nm + ' masih kosong.');
    if (list.length > XL_MAX.isiHari) throw new Error(nm + ': maksimal ' + XL_MAX.isiHari + ' gerakan.');
    return [nm, list.map(function(it) {
      const code = String(Array.isArray(it) ? it[0] : ''), s = _tplSlot_(code), n = Number(Array.isArray(it) ? it[1] : 0);
      if (!s) throw new Error(nm + ': ada gerakan yang tidak ada di pustaka.');
      if (!(n % 1 === 0 && n > 0 && n <= (s.c === 'kardio' ? XL_MAX.menit : PGEN.maxSetsPerExercise))) throw new Error(nm + ': jumlah ' + (s.c === 'kardio' ? 'menit' : 'set') + ' tidak valid.');
      return [code, n];
    })];
  });
  o.days = o.d.length;
  return o;
}
/** Daftar template: bawaan, yang diubah menggantikan ID yang sama, yang disembunyikan hilang, yang baru di belakang. */
function _xlTemplates_(base) {
  const l = _xl_();
  if (!l) return base;
  const by = {}, add = [], off = Array.isArray(l.data.tplOff) ? l.data.tplOff.map(String) : [];
  (Array.isArray(l.data.tpl) ? l.data.tpl : []).slice(0, XL_MAX.tpl).forEach(function(t) {
    try { const o = _xlTemplate_(t && t.id, t); if (base.some(function(b) { return b.id === o.id; })) by[o.id] = o; else if (!by[o.id]) { by[o.id] = o; add.push(o); } } catch (e) {}
  });
  return base.filter(function(b) { return off.indexOf(b.id) === -1; }).map(function(b) { return by[b.id] || b; }).concat(add.filter(function(t) { return off.indexOf(t.id) === -1; }));
}

// ── Untuk Content Manager (dipanggil mesin langsung, bukan dari browser) ──

/** Untuk halaman Content Manager: pustaka [id, nama, otot, alat, kardio?], slot { c, k, ex: [[level minimum, nama]] }, template bawaan. */
function _xlSource_() {
  const gym = {}, lib = {};
  GYM_SEED_.forEach(function(g) { gym[g[0]] = g[1]; });
  EX_LIB_.forEach(function(x) { lib[x[0]] = x; });
  const nama = function(id) { const x = lib[id]; return gym[id] || (x && x[5] && lib[x[5]] ? lib[x[5]][1] : x ? x[1] : id); };
  const base = typeof TPL_XNK_ === 'undefined' ? { slots: {}, templates: [] } : TPL_XNK_, slots = {};
  Object.keys(base.slots).forEach(function(c) { const s = base.slots[c]; slots[c] = { c: s.c, k: s.kind || '', ex: s.full.map(function(ch) { return [ch[1], nama(ch[0])]; }) }; });
  return { ex: EX_LIB_.filter(function(x) { return !x[5]; }).map(function(x) { return [x[0], x[1], x[4], x[10] || '', x[6] === 'cardio' ? 1 : 0]; }), slots: slots, templates: base.templates };
}
/** Periksa satu isi (kind 'tip' | 'gerakan' | 'template') seperti yang akan Terbit; melempar kalimat yang bisa dibaca. */
function _xlCheck_(kind, ref, data) {
  if (kind === 'tip') return _xlTip_(data);
  if (kind === 'template') return data && data.off ? { off: 1 } : _xlTemplate_(ref, data);
  if (kind !== 'gerakan') throw new Error('Jenis isi tidak dikenal.');
  const o = _xlEx_(ref, data), idx = _exLibIdx_();
  if (o.n) { const own = idx.byKey[_exNorm_(o.n)]; if (!_exNorm_(o.n) || (own !== undefined && own !== String(ref))) throw new Error('Nama itu sudah dipakai gerakan lain.'); }
  if (!Object.keys(o).length) throw new Error('Belum ada yang diubah.');
  return o;
}
/** Pratinjau satu template persis seperti yang dilihat coach dan klien. */
function _xlPreview_(ref, data, equip) {
  const t = _xlTemplate_(ref, data), prof = _tplProfilesOf_(t).indexOf(String(equip)) !== -1 ? String(equip) : _tplProfilesOf_(t)[0];
  return Object.assign({ profiles: _tplProfilesOf_(t) }, _tplPreview_(t, prof, false));
}
