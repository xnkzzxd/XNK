// =============================================================================
// Fase AT gelombang 4 (T-3860): bahan dan resep buatan sendiri, aturan menu per klien, tukar makanan dengan tanggapan.
//   - Sheet MakananGizi: satu baris per bahan / resep, dipakai bersama satu akun. Dihapus = Aktif FALSE, karena rencana lama masih menyebut ID-nya.
//   - Bahan: angka per 100 g (s serat, na natrium, gt gula tambahan boleh null = belum tahu). Resep: { porsi, bahan: [[id, gram]] }, gizinya
//     dihitung dari bahannya setiap dibaca; bahan resep tidak boleh resep.
//   - _nutF_(id) = satu-satunya pintu membaca makanan: NUT_FOODS dulu, lalu makanan sendiri. Kode baru jangan membaca NUT_FOODS[id] langsung.
//   - Sheet TukarMenu: satu baris per klien, tanggal dan waktu makan. Berlaku hanya untuk tanggal itu dan hanya selama rencananya masih sama.
//     Pilihan dari dietisien cukup tercatat; tukaran dari aplikasi menunggu tanggapan. Pantangan dan "dihindari" klien tidak pernah ditawarkan.
// =============================================================================

const MF_SHEET = 'MakananGizi';
const MF_HEADERS = ['ID', 'Jenis', 'Isi', 'Oleh', 'Aktif', 'Dibuat Pada', 'Diubah Pada'];
const MF_MAX = 300;
const MF_TAGS = ['goreng', 'santan', 'asin', 'manis'];
const TK_SHEET = 'TukarMenu';
const TK_HEADERS = ['ID', 'Member ID', 'Tanggal', 'Kunci', 'Waktu', 'Jenis', 'Dari', 'Jadi', 'Dibuat Pada', 'Jawaban', 'Pesan', 'Oleh', 'Dijawab Pada'];
const TK_DAYS = 14;
let _mfMemo_ = null;   // per eksekusi (Library: MEMOS + _resetLibMemos_)

// ------------------------------------------------------------
// Bahan makanan penukar (daftar lama Kemenkes, dipilih Zan 31 Des 2026; angka dan sumber di docs/dietisien/README.md)
// Ditulis di rencana seperti makanan biasa: 1 penukar = 100 "gram" semu, jadi semua jumlah tetap benar. Klien memilih isinya sendiri.
// ------------------------------------------------------------

const PN_FOODS = (function() {
  const out = {};
  [['PN-K', 'Penukar karbo', 'Karbohidrat', 175, 4, 0, 40], ['PN-H', 'Penukar hewani', 'Lauk hewani', 95, 10, 6, 0], ['PN-N', 'Penukar nabati', 'Lauk nabati', 80, 6, 3, 8], ['PN-B', 'Penukar sayur B', 'Sayuran', 25, 1, 0, 5],
    ['PN-C', 'Penukar sayur C', 'Sayuran', 50, 3, 0, 10], ['PN-F', 'Penukar buah', 'Buah', 40, 0, 0, 10], ['PN-S', 'Penukar susu', 'Telur & susu', 130, 7, 7, 9], ['PN-M', 'Penukar minyak', 'Lemak & selai', 45, 0, 5, 0]].forEach(function(x) {
    out[x[0]] = { n: x[1], g: x[2], kal: x[3], p: x[4], l: x[5], k: x[6], por: [['1 penukar', 100]], h: 1, a: [], lak: false, e: true, t: [], pn: true };
  });
  return out;
})();

/** Murni: golongan penukar sebuah makanan ('' = tidak punya, misalnya hidangan jadi). Aturan yang sama ada di part 64 (mfPnOf). */
function _pnOf_(f) {
  if (!f || f.pn) return '';
  if (/kental manis/i.test(f.n)) return '';
  if (f.g === 'Telur & susu') return /susu|yog|keju/i.test(f.n) ? 'PN-S' : 'PN-H';
  if (f.g === 'Sayuran') return f.kal > 40 ? 'PN-C' : 'PN-B';
  if (f.g === 'Lemak & selai') return f.l * 9 > f.kal * 0.6 ? 'PN-M' : '';
  return { 'Karbohidrat': 'PN-K', 'Lauk nabati': 'PN-N', 'Lauk hewani': 'PN-H', 'Ikan & seafood': 'PN-H', 'Buah': 'PN-F' }[f.g] || '';
}

// ------------------------------------------------------------
// Bahan dan resep
// ------------------------------------------------------------

/** Satu makanan dari daftar aplikasi atau buatan sendiri; undefined = tidak dikenal. */
function _nutF_(id) {
  if (Object.prototype.hasOwnProperty.call(NUT_FOODS, id)) return NUT_FOODS[id];
  if (Object.prototype.hasOwnProperty.call(PN_FOODS, id)) return PN_FOODS[id];
  return /^M[BR]-/.test(String(id)) ? _mfAll_()[id] : undefined;
}

/** Semua makanan sendiri, juga yang sudah dihapus: { id: bentuk NUT_FOODS + own, aktif, by, isi }. */
function _mfAll_() {
  const out = {}, resep = [];
  if (!_giziOn_()) return out;
  if (_mfMemo_) return _mfMemo_;
  _sheetRowsByName_(MF_SHEET).forEach(function(r) {
    let isi = null;
    try { isi = JSON.parse(String(r[2])); } catch (e) { return; }
    const x = { id: String(r[0]), by: String(r[3]), aktif: String(r[4]).trim().toUpperCase() !== 'FALSE', isi: isi };
    if (String(r[1]) === 'resep') resep.push(x); else out[x.id] = _mfBahan_(x);
  });
  resep.forEach(function(x) { out[x.id] = _mfResep_(x, out); });
  _mfMemo_ = out;
  return out;
}

function _mfBahan_(x) {
  const i = x.isi;
  return { n: i.n, g: i.g, kal: i.kal, p: i.p, l: i.l, k: i.k, por: [i.por], h: 2, a: i.a || [], lak: !!i.lak, e: true, t: i.t || [], s: i.s, na: i.na, gt: i.gt,
    own: true, aktif: x.aktif, by: x.by, isi: i };
}

/** Murni: resep → makanan per 100 g bahan; alergen, laktosa dan tanda menu = gabungan bahannya. */
function _mfResep_(x, own) {
  const i = x.isi, sum = { kal: 0, p: 0, l: 0, k: 0 }, a = {}, t = {}, nama = [];
  let gram = 0, lak = false;
  i.bahan.forEach(function(b) {
    const f = Object.prototype.hasOwnProperty.call(NUT_FOODS, b[0]) ? NUT_FOODS[b[0]] : own[b[0]];
    if (!f) return;
    gram += b[1];
    ['kal', 'p', 'l', 'k'].forEach(function(m) { sum[m] += f[m] * b[1] / 100; });
    f.a.forEach(function(v) { a[v] = true; });
    (f.t || []).forEach(function(v) { t[v] = true; });
    if (f.lak) lak = true;
    nama.push(f.n + ' ' + String(_nutR1_(b[1] / i.porsi)).replace('.', ',') + ' g');
  });
  (i.t || []).forEach(function(v) { t[v] = true; });
  const per = function(m) { return gram ? _nutRound_(sum[m] / gram * 100, 2) : 0; };
  return { n: i.n, g: i.g, kal: per('kal'), p: per('p'), l: per('l'), k: per('k'), por: [['1 porsi', _nutR1_(gram / i.porsi) || 1]], h: 2, a: Object.keys(a), lak: lak, e: true,
    t: Object.keys(t), b: nama.join(', '), r: i.bahan, own: true, aktif: x.aktif, by: x.by, isi: i };
}

/** Bentuk untuk browser (daftar `foods.min.json` + own). edit = isian aslinya, untuk panel. */
function _mfOut_(id, f, edit) {
  const o = { id: id, n: f.n, g: f.g, kal: f.kal, p: f.p, l: f.l, k: f.k, por: f.por, a: f.a, lak: f.lak, e: true, t: f.t, own: true };
  if (f.pn) { delete o.own; o.pn = true; o.s = o.na = o.gt = null; return o; }
  if (f.r) { o.r = f.r; o.b = f.b; } else { o.s = f.s; o.na = f.na; o.gt = f.gt; }
  if (!f.aktif) o.off = true;
  if (edit) { const me = _rgWho_(); o.isi = f.isi; o.milik = me === 'pemilik' || f.by === me; }
  return o;
}
function _pnList_() { return Object.keys(PN_FOODS).map(function(id) { return _mfOut_(id, PN_FOODS[id]); }); }
function _mfList_() { const all = _mfAll_(); return _pnList_().concat(Object.keys(all).map(function(id) { return _mfOut_(id, all[id], true); })); }

/** Makanan sendiri yang disebut satu rencana (juga bahan resepnya), untuk layar klien. */
function _mfUsed_(plan) {
  const ids = {}, take = function(id) { if (!ids[id] && /^(M[BR]|PN)-/.test(id)) { const f = _nutF_(id); if (f) { ids[id] = _mfOut_(id, f); (f.r || []).forEach(function(b) { take(b[0]); }); } } };
  plan.hari.forEach(function(d) { Object.keys(d).forEach(function(k) { [d[k].it].concat(d[k].alt).forEach(function(l) { l.forEach(function(i) { take(i[0]); }); }); }); });
  return Object.keys(ids).map(function(id) { return ids[id]; });
}

/** Murni: isian dari browser → bersih. Bahan ditulis per porsi seperti label kemasan, disimpan per 100 g. */
function _mfClean_(x, own) {
  x = x || {};
  const n = _careStr_(x.n, 60, 'Nama'), g = String(x.g || ''), groups = {};
  if (!n) throw new Error('Isi namanya dulu.');
  Object.keys(NUT_FOODS).forEach(function(id) { groups[NUT_FOODS[id].g] = true; });
  if (!groups[g]) throw new Error('Pilih kelompoknya.');
  const t = (Array.isArray(x.t) ? x.t : []).filter(function(v, i, a) { return MF_TAGS.indexOf(v) !== -1 && a.indexOf(v) === i; });
  const num = function(v, lo, hi, label) { const q = Number(String(v == null ? '' : v).replace(',', '.').trim() || NaN); if (!(q >= lo && q <= hi)) throw new Error(label + ' harus antara ' + lo + ' dan ' + hi + '.'); return q; };
  if (x.bahan) {
    const list = (Array.isArray(x.bahan) ? x.bahan : []).map(function(b) {
      const id = String((b || [])[0]), f = Object.prototype.hasOwnProperty.call(NUT_FOODS, id) ? NUT_FOODS[id] : own[id];
      if (!f) throw new Error('Bahan tidak dikenal.');
      if (f.r) throw new Error('Resep tidak bisa menjadi bahan resep lain.');
      return [id, _nutR1_(num((b || [])[1], 0.5, 5000, 'Berat ' + f.n))];
    });
    if (!list.length || list.length > 25) throw new Error('Resep berisi 1 sampai 25 bahan.');
    const porsi = Math.round(num(x.porsi, 1, 50, 'Jumlah porsi')), tot = list.reduce(function(s, b) { return s + b[1]; }, 0);
    if (tot / porsi > MG.gramMax) throw new Error('Satu porsi paling berat ' + MG.gramMax + ' gram. Tambah jumlah porsinya.');
    return { n: n, g: g, t: t, porsi: porsi, bahan: list };
  }
  const gram = num(x.gram, 1, 1500, 'Berat satu porsi'), per = function(k, max, label, opt) {
    if (opt && (x[k] == null || String(x[k]).trim() === '')) return null;
    const v = num(x[k], 0, max, label) / gram * 100;
    return _nutRound_(v, 2);
  };
  const out = { n: n, g: g, t: t, por: [_careStr_(x.takaran, 30, 'Takaran') || '1 porsi', _nutR1_(gram)], kal: per('kal', 5000, 'Kalori'), p: per('p', 500, 'Protein'), l: per('l', 500, 'Lemak'), k: per('k', 500, 'Karbo'),
    s: per('s', 200, 'Serat', true), na: per('na', 20000, 'Natrium', true), gt: per('gt', 500, 'Gula tambahan', true) };
  if (out.kal > 905 || out.p + out.l + out.k > 105) throw new Error('Angkanya lebih besar dari berat porsinya. Periksa lagi berat, kalori, dan gizinya.');
  out.a = (Array.isArray(x.a) ? x.a : []).filter(function(v, i, a) { return ['telur', 'seafood', 'kacang', 'susu'].indexOf(v) !== -1 && a.indexOf(v) === i; });
  out.lak = x.lak === true;
  return out;
}

/** Panel: semua bahan dan resep sendiri di akun ini. */
function getNutFoods(token) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  return _mfList_();
}

/** Pemilik dan dietisien: simpan bahan / resep baru (id kosong), ubah, atau hapus (isi null). Mengubah milik orang lain hanya pemilik. */
function saveNutFood(token, foodId, isi) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  const who = _rgWho_(), id = String(foodId || '').trim();
  if (who !== 'pemilik' && !_isGiziId_(who)) throw new Error('Makanan sendiri ditulis oleh dietisien.');
  let baru = id;
  _locked_(function() {
    _mfMemo_ = null;
    const all = _mfAll_(), old = all[id], now = new Date().toISOString();
    if (id && !old) throw new Error('Makanan tidak ditemukan.');
    if (old && who !== 'pemilik' && old.by !== who) throw new Error('Makanan ini dibuat orang lain.');
    if (!id && !isi) throw new Error('Isi namanya dulu.');
    const x = isi ? _mfClean_(isi, all) : null;
    if (x && old && !!x.bahan !== !!old.r) throw new Error('Jenis makanan tidak bisa diubah.');
    if (!id) {
      if (Object.keys(all).filter(function(k) { return all[k].aktif; }).length >= MF_MAX) throw new Error('Makanan sendiri paling banyak ' + MF_MAX + '. Hapus yang tidak dipakai dulu.');
      const fresh = !SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MF_SHEET), sheet = getOrCreateSheet_(MF_SHEET, MF_HEADERS);
      if (fresh) sheet.getRange(1, 1, 1000, MF_HEADERS.length).setNumberFormat('@');
      baru = (x.bahan ? 'MR-' : 'MB-') + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
      _appendRow_(sheet, [baru, x.bahan ? 'resep' : 'bahan', JSON.stringify(x), who, 'TRUE', now, now]);
      return;
    }
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MF_SHEET), at = sheet.getDataRange().getValues().map(function(r) { return String(r[0]); }).indexOf(id) + 1;
    if (x) sheet.getRange(at, 3).setNumberFormat('@').setValue(JSON.stringify(x));
    sheet.getRange(at, 5).setNumberFormat('@').setValue(x ? 'TRUE' : 'FALSE');
    sheet.getRange(at, 7).setNumberFormat('@').setValue(now);
  });
  _mfMemo_ = null;
  _bumpMember_('*');   // angka di rencana yang memakai makanan ini ikut berubah
  return { status: 'success', id: baru, list: _mfList_() };
}

// ------------------------------------------------------------
// Aturan menu per klien (bagian `aturan` di RencanaGizi)
// ------------------------------------------------------------

/** [kunci, paling sedikit, paling banyak, bawaan]. goreng, santan, menu dan lauk per minggu; asin per hari. */
const RM_DEF = [['goreng', 0, 14, 5], ['santan', 0, 14, 3], ['asin', 0, 3, 1], ['lauk', 1, 7, 3], ['menu', 1, 7, 1]];

/** Murni: hanya yang berbeda dari bawaan yang disimpan; null = semua bawaan. */
function _rmClean_(x) {
  const out = {};
  RM_DEF.forEach(function(d) {
    const v = (x || {})[d[0]];
    if (v == null || v === '') return;
    if (!(Number(v) >= d[1] && Number(v) <= d[2]) || Number(v) % 1) throw new Error('Aturan menu tidak valid.');
    if (Number(v) !== d[3]) out[d[0]] = Number(v);
  });
  return Object.keys(out).length ? out : null;
}
/** Murni: aturan klien → batas lengkap untuk _nutMenu_ (null = NUT_LIMITS). Nol per minggu berarti tidak pernah. */
function _rmLimits_(a) {
  if (!a) return null;
  const L = Object.assign({}, NUT_LIMITS), day = function(v) { return v === 0 ? 0 : v > 7 ? 2 : 1; };
  if (a.goreng != null) { L.gorengWeek = a.goreng; L.gorengDay = day(a.goreng); }
  if (a.santan != null) { L.santanWeek = L.santanWeekRisk = a.santan; L.santanDay = day(a.santan); }
  if (a.asin != null) L.asinDay = a.asin + 1;
  if (a.lauk != null) L.baseWeek = a.lauk;
  if (a.menu != null) { L.packWeekUtama = a.menu; L.packWeekLain = Math.max(a.menu, NUT_LIMITS.packWeekLain); }
  return L;
}
function _rmOf_(parts) { return (parts && parts.aturan && parts.aturan.isi) || null; }

// ------------------------------------------------------------
// Tukar makanan oleh klien
// ------------------------------------------------------------

/** Kata yang dihindari klien (isian bebas) → penguji nama makanan. */
function _tkAvoid_(hindari) {
  const MAP = [[/jeroan/, /hati|ampela|babat|usus|limpa|paru|jeroan/i], [/seafood|laut/, /ikan|udang|cumi|kerang|kepiting|teri|tongkol|tuna|bandeng|lele/i], [/pedas|cabai|cabe/, /pedas|balado|rica|sambal|rendang|geprek/i],
    [/gorengan|goreng|minyak/, /goreng/i], [/santan/, /santan|opor|gulai|lodeh|rendang|uduk|kari/i], [/daging merah/, /sapi|kambing|rendang|kornet/i], [/tepung|gluten/, /mi |mie|roti|tepung|bakwan/i]];
  const stop = /^(dan|atau|yang|tidak|makan|makanan|minuman|semua|jenis|terlalu|banyak|sering|dengan|karena|kalau|suka|alergi|ada|bisa|olahan)$/;
  const s = String(hindari || '').toLowerCase(), res = MAP.filter(function(m) { return m[0].test(s); }).map(function(m) { return m[1]; });
  const words = s.split(/[^a-z0-9]+/).filter(function(w) { return w.length > 2 && !stop.test(w); });
  return function(name) { const n = String(name).toLowerCase(); return res.some(function(r) { return r.test(n); }) || words.some(function(w) { return n.indexOf(w) !== -1; }); };
}

/** Tukaran milik satu klien sejak `from`: terbaru dulu. */
function _tkRows_(memberId, from) {
  if (!_giziOn_()) return [];
  const id = String(memberId).trim(), j = function(s) { try { return JSON.parse(String(s)); } catch (e) { return []; } };
  return _sheetRowsMemo_(TK_SHEET).filter(function(r) { return r[0] && String(r[1]).trim() === id && _isoDateCell_(r[2]) >= from; }).map(function(r) {
    return { id: String(r[0]), tgl: _isoDateCell_(r[2]), k: String(r[3]), n: String(r[4]), jenis: String(r[5]), dari: j(r[6]), jadi: j(r[7]), jawab: String(r[9] || ''), pesan: String(_careCell_(r[10])), oleh: String(r[11] || '') };
  }).sort(function(a, b) { return a.tgl < b.tgl ? 1 : a.tgl > b.tgl ? -1 : a.id < b.id ? 1 : -1; });
}

/** Pasang tukaran hari ini ke satu waktu makan (hanya bila isi rencananya masih sama dengan saat ditukar). */
function _tkApply_(menu, plan, iso, rows) {
  const d = plan.hari[_mgIndex_(plan, iso)] || {};
  menu.meals.forEach(function(m) {
    const x = rows.filter(function(r) { return r.tgl === iso && r.k === m.k; })[0];
    if (!x || JSON.stringify(x.dari) !== JSON.stringify(d[m.k].it) || x.jadi.some(function(i) { return !_nutF_(i[0]); })) return;
    m.asal = m.items; m.items = _mgItems_(x.jadi); m.totals = _nutSum_(m.items); m.tukar = x.jenis;
  });
  menu.totals = _nutSum_([].concat.apply([], menu.meals.map(function(m) { return m.items; })));
  return menu;
}

/** Untuk layar: nama dan porsi, tanpa ID pegawai. */
function _tkOut_(x, names) {
  const it = function(l) { return l.map(function(i) { const f = _nutF_(i[0]); return [f ? f.n : 'Makanan', i[1]]; }); };
  const keys = function(l) { return l.map(function(i) { return i.join('|'); }); }, a = keys(x.dari), b = keys(x.jadi);
  return { id: x.id, tgl: x.tgl, n: x.n, jenis: x.jenis, dari: it(x.dari.filter(function(i) { return b.indexOf(i.join('|')) === -1; })), jadi: it(x.jadi.filter(function(i) { return a.indexOf(i.join('|')) === -1; })),
    jawab: x.jawab, pesan: x.pesan, name: x.jawab ? names[x.oleh] || '' : '' };
}

/** Konteks tukar klien: rencana hari ini dengan tukaran yang sudah ada. */
function _tkCtx_(row, k) {
  if (!_giziOn_() || !_nutEnabled_()) throw new Error('Rencana makan sedang tidak tersedia.');
  const id = String(row[0]).trim(), sent = _mgSent_(id), today = _todayWib_();
  if (!sent) throw new Error('Rencana makan sudah berubah. Tarik layar ke bawah untuk memuat ulang.');
  const day = sent.plan.hari[_mgIndex_(sent.plan, today)] || {}, w = sent.plan.waktu.filter(function(x) { return x.k === String(k); })[0], m = w && day[w.k];
  if (!m || !m.it.length) throw new Error('Waktu makan tidak ditemukan. Tarik layar ke bawah untuk memuat ulang.');
  const old = _tkRows_(id, today).filter(function(r) { return r.k === w.k && r.tgl === today && JSON.stringify(r.dari) === JSON.stringify(m.it); })[0] || null;
  return { id: id, row: row, today: today, w: w, m: m, old: old, cur: old ? old.jadi : m.it, parts: _rgOf_(id) };
}

/** Makanan ke-i sekarang dulunya penukar apa? '' = bukan dari penukar. */
function _tkPn_(ctx, i) {
  const own = _pnOf_(_nutF_(ctx.cur[i][0]));
  return own && [ctx.m.it].concat(ctx.m.alt).some(function(l) { return l.length === ctx.cur.length && l[i][0] === own; }) ? own : '';
}
/** Murni: hasil tukar masih sesuai tulisan dietisien (pilihannya sendiri, atau penukar yang diisi segolongan)? */
function _tkOwn_(m, jadi) {
  return [m.it].concat(m.alt).some(function(l) { return l.length === jadi.length && l.every(function(x, i) { return (x[0] === jadi[i][0] && x[1] === jadi[i][1]) || x[0] === _pnOf_(_nutF_(jadi[i][0])); }); });
}

/** Paling banyak 3 pengganti untuk satu makanan (penukar: semua yang segolongan); pantangan, "dihindari" dan aturan menu yang nol tidak pernah ditawarkan. */
function _tkOffer_(ctx, i) {
  const cur = ctx.cur[i];
  if (!cur) throw new Error('Makanan tidak ditemukan. Tarik layar ke bawah untuk memuat ulang.');
  const f = _nutF_(cur[0]), slot = _mgSlot_(cur[0]), p = _nutProfileFrom_(ctx.row), asm = _agAll_(ctx.id).filter(function(a) { return a.status !== 'minta'; })[0];
  if (!f) return [];
  const bad = _tkAvoid_(asm ? asm.data.hindari : ''), L = _rmLimits_(_rmOf_(ctx.parts)) || NUT_LIMITS, used = ctx.cur.concat(ctx.m.it).map(function(x) { return x[0]; });
  const ok = function(id) {
    return used.indexOf(id) === -1 && !bad(NUT_FOODS[id].n) && !(L.gorengDay === 0 && _nutTagged_(id, 'goreng')) && !(L.santanDay === 0 && _nutTagged_(id, 'santan')) && !(L.asinDay <= 1 && _nutTagged_(id, 'asin'));
  };
  const opts = { pantangan: p.pantangan, anggaran: p.anggaran }, out = [], put = function(id, g) { if (out.length < 3 && ok(id) && !out.some(function(o) { return o[0] === id; })) out.push([id, _mgRound_(g)]); };
  const pn = f.pn ? cur[0] : _tkPn_(ctx, i);
  if (pn) {   // penukar: semua makanan segolongan, berat yang kalorinya sama
    const same = f.pn ? cur : ctx.m.it.concat.apply(ctx.m.it, ctx.m.alt).filter(function(x) { return x[0] === pn; })[0], kal = PN_FOODS[pn].kal * same[1] / 100;
    return _nutAllowed_(Object.keys(NUT_FOODS).filter(function(id) { return NUT_FOODS[id].kal > 0 && !/\((mentah|kering)\)/.test(NUT_FOODS[id].n) && _pnOf_(NUT_FOODS[id]) === pn && ok(id); }), { pantangan: p.pantangan })
      .map(function(id) { return [id, _mgRound_(kal / NUT_FOODS[id].kal * 100)]; }).filter(function(x) { const w = NUT_FOODS[x[0]].por[0][1]; return x[1] >= Math.min(w * 0.4, 30) && x[1] <= Math.max(w * 4, 100); })
      .sort(function(a, b) { return NUT_FOODS[a[0]].h - NUT_FOODS[b[0]].h || (NUT_FOODS[a[0]].n < NUT_FOODS[b[0]].n ? -1 : 1); });
  }
  if (slot !== 'pelengkap') {
    for (let n = 0; n < 8 && out.length < 3; n++) _nutSwap_({ id: cur[0], slot: slot, gram: cur[1] }, _mgLog_(ctx.w), opts, n).forEach(function(x) { put(x.id, x.gram); });
  } else if (!/^(Bumbu|Gula|Lemak)/.test(f.g)) {   // hidangan, minuman, camilan: hanya yang sekelompok, dengan kalori yang sama
    const kal = f.kal * cur[1] / 100, prot = f.p * cur[1] / 100;
    _nutAllowed_(Object.keys(NUT_FOODS).filter(function(id) { return NUT_FOODS[id].g === f.g && NUT_FOODS[id].kal > 0; }), opts)
      .map(function(id) { const x = NUT_FOODS[id], g = kal / x.kal * 100; return { id: id, g: g, ok: g >= x.por[0][1] * 0.5 && g <= x.por[0][1] * 2, d: Math.abs(x.p * g / 100 - prot) }; })
      .filter(function(x) { return x.ok; }).sort(function(a, b) { return a.d - b.d || (a.id < b.id ? -1 : 1); }).forEach(function(x) { put(x.id, x.g); });
  }
  return out;
}

/** Klien: pengganti yang disarankan aplikasi untuk satu makanan di rencana hari ini. k = waktu makan, i = urutan makanan. */
function getMyPlanSwaps(memberToken, k, i) {
  const row = requireMember_(memberToken).row, ctx = _tkCtx_(row, k);
  return _mgItems_(_tkOffer_(ctx, Math.floor(Number(i))));
}

/**
 * Klien: tukar untuk hari ini, langsung berlaku. what = { alt: n } pilihan dari dietisien | { i, id } saran aplikasi | { asal: true } kembali ke rencana.
 * Hanya pengganti yang memang ditawarkan server yang diterima. Tanggapan lama hilang bila tukarannya diubah.
 */
function swapMyPlanFood(memberToken, k, what) {
  const row = requireMember_(memberToken).row, id = String(row[0]).trim();
  what = what || {};
  return _locked_(function() {
    const ctx = _tkCtx_(row, k);
    let jadi = null, jenis = 'pilihan';
    if (what.asal === true) jadi = null;
    else if (what.alt !== undefined) {
      jadi = ctx.m.alt[Math.floor(Number(what.alt))];
      if (!jadi) throw new Error('Pilihan tidak ditemukan. Tarik layar ke bawah untuk memuat ulang.');
    } else {
      const i = Math.floor(Number(what.i)), pick = _tkOffer_(ctx, i).filter(function(x) { return x[0] === String(what.id); })[0];
      if (!pick) throw new Error('Pengganti ini tidak tersedia lagi. Buka pilihannya sekali lagi.');
      jadi = ctx.cur.slice(); jadi[i] = pick; jenis = _tkOwn_(ctx.m, jadi) ? 'pilihan' : 'aplikasi';
    }
    if (jadi && JSON.stringify(jadi) === JSON.stringify(ctx.m.it)) jadi = null;
    const fresh = !SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TK_SHEET), sheet = getOrCreateSheet_(TK_SHEET, TK_HEADERS);
    if (fresh) sheet.getRange(1, 1, 1000, TK_HEADERS.length).setNumberFormat('@');
    const rows = sheet.getDataRange().getValues();
    for (let r = rows.length - 1; r >= 1; r--) if (String(rows[r][1]).trim() === id && _isoDateCell_(rows[r][2]) === ctx.today && String(rows[r][3]) === ctx.w.k) sheet.deleteRow(r + 1);
    if (jadi) _appendRow_(sheet, ['TK-' + Date.now() + '-' + Math.floor(Math.random() * 1000), id, ctx.today, ctx.w.k, ctx.w.n, jenis, JSON.stringify(ctx.m.it), JSON.stringify(jadi), new Date().toISOString(), '', '', '', '']);
    return _bumpAfter_(id, _nutritionFor_(row));
  });
}

/** Panel: tanggapi satu tukaran. data = { ok: true } atau { pesan: '…' } (saran untuk lain kali). */
function replyNutSwap(token, memberId, swapId, data) {
  requireAdmin_(token);
  _rgOnOrThrow_();
  const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim(), pesan = _careStr_((data || {}).pesan, 160, 'Tanggapan');
  if (!_mgMay_(m.row)) throw new Error('Rencana makan hanya untuk klien yang punya dietisien.');
  if (!pesan && !(data && data.ok === true)) throw new Error('Tulis tanggapannya dulu.');
  _locked_(function() {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TK_SHEET), rows = sheet ? sheet.getDataRange().getValues() : [];
    let at = -1;
    rows.forEach(function(r, i) { if (i && String(r[0]) === String(swapId) && String(r[1]).trim() === id) at = i + 1; });
    if (at < 0) throw new Error('Tukaran ini sudah diubah klien.');
    sheet.getRange(at, 10, 1, 4).setNumberFormat('@').setValues([[pesan ? 'saran' : 'ok', pesan, _rgWho_(), new Date().toISOString()]]);
  });
  _bumpMember_(id);
  return _rgFresh_(token, id);
}
