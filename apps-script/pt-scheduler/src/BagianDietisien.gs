// =============================================================================
// Fase AT, gelombang 6 (T-3888): bagian dietisien.
//   - Pemilik mengisi "Bagian Dietisien" (rupiah tetap) di tiap paket gizi. Angkanya disalin ke baris PaketGizi saat paket dibeli,
//     jadi mengubah paket tidak mengubah pembelian lama.
//   - Status dihitung saat dibaca, tidak disimpan: tunggu (tagihan klien belum lunas), siap (lunas, belum dibayar ke dietisien),
//     dibayar (ada pengeluaran yang tertaut). Mengarsipkan pengeluarannya membuka lagi statusnya jadi siap.
//   - Dietisien hanya melihat bagiannya sendiri: tidak pernah harga paket, tagihan, atau bagian coach.
//   - Paket gabungan: persen coach dihitung dari sisa setelah bagian dietisien (_bgCuts_ di _financeSummary_).
// =============================================================================

const BG_KATEGORI = 'Dietisien';

/** Bagian dietisien yang berlaku sekarang untuk satu paket. */
function _bgOfPackage_(packageId) {
  const ctx = _priceListSheetAndColumns_();
  const p = _readPackages_(ctx.sheet, ctx.idx).filter(function(x) { return x.id === String(packageId); })[0];
  return p ? p.bagian : 0;
}

/** Transaksi → bagian dietisien, untuk paket yang tidak dihapus. */
function _bgCuts_() {
  const out = {};
  if (!_giziOn_()) return out;
  _sheetRowsByName_(PKZ_SHEET).forEach(function(r) {
    const trx = String(r[10] || ''), n = Number(r[13]) || 0;
    if (trx && n > 0 && !String(r[12] || '').trim()) out[trx] = n;
  });
  return out;
}

/** Semua pembelian yang punya tagihan, dengan status bagian dietisiennya. Tidak memakai lingkup login: pemanggil yang menyaring. */
function _bgRows_() {
  if (!_giziOn_() || !_finOn_()) return [];
  const rows = _sheetRowsByName_(PKZ_SHEET).filter(function(r) { return r[0]; });
  if (!rows.length) return [];
  const bills = {}, spent = {}, idx = _finPayIndex_(_finReadRaw_('Pembayaran'));
  _finReadRaw_('Tagihan').forEach(function(b) { if (b['Transaksi ID']) bills[String(b['Transaksi ID'])] = b; });
  _finReadRaw_('Pengeluaran').forEach(function(e) { if (!e['Diarsipkan Pada']) spent[String(e['ID Keluar'])] = e; });
  const out = [];
  rows.forEach(function(r) {
    const b = bills[String(r[10] || '')], e = spent[String(r[14] || '')], t = b ? _finBillTotals_(b, idx) : null;
    if (!e && (String(r[12] || '').trim() || !b || b['Diarsipkan Pada'] || t.net <= 0)) return;
    const lunas = !!t && t.remaining <= 0;
    out.push({ id: String(r[0]), dietitianId: String(r[4] || '').trim(), client: b ? String(b['Nama Klien'] || '') : '', packageName: String(r[3] || ''), amount: Number(r[13]) || 0,
      status: e ? 'dibayar' : lunas ? 'siap' : 'tunggu', tanggal: e ? e.Tanggal : lunas ? t.lastPaid : _isoDateCell_(r[5]), lunas: lunas ? t.lastPaid : '', billId: b ? String(b['ID Tagihan']) : '' });
  });
  return out.sort(function(a, b) { return a.tanggal < b.tanggal ? 1 : a.tanggal > b.tanggal ? -1 : 0; });
}

/** Untuk halaman Keuangan pemilik; null = tidak dipakai (login coach, fitur mati, atau Keuangan dasar). */
function _bgOwner_() {
  if (!_giziOn_() || _scopeCoach_() || !_finFull_()) return null;
  const names = {};
  _giziAll_().forEach(function(g) { names[g.id] = g.name; });
  return _bgRows_().map(function(x) { x.dietitianName = names[x.dietitianId] || 'Dietisien'; return x; });
}

/** Dietisien: bagiannya sendiri. Tanpa harga paket dan tanpa ID tagihan. */
function getDietitianPay(token) {
  requireAdmin_(token);
  const me = _scopeGizi_();
  if (!me) throw new Error('Halaman ini hanya untuk dietisien.');
  return { rows: _bgRows_().filter(function(x) { return x.dietitianId === me && x.amount > 0; }).map(function(x) {
    return { id: x.id, client: x.client, packageName: x.packageName, amount: x.amount, status: x.status, tanggal: x.tanggal, lunas: x.lunas };
  }) };
}

/** Pemilik: tandai bagian dietisien sudah dibayar. p = {ids, date, method}; semua milik satu dietisien. Dicatat sebagai satu pengeluaran. */
function payDietitian(token, p) {
  requireAdmin_(token);
  _giziOwnerGuard_();
  _finRequire_();
  p = p || {};
  const ids = (Array.isArray(p.ids) ? p.ids : []).map(String);
  if (!ids.length || ids.length > 100) throw new Error('Pilih yang mau dibayar dulu.');
  return _finLocked_(function() {
    _finEnsure_();
    const date = _finCheckDate_(p.date), method = _finCheckMethod_(p.method);
    const rows = _bgRows_().filter(function(x) { return ids.indexOf(x.id) !== -1; });
    if (rows.length !== ids.length || rows.some(function(x) { return x.status !== 'siap' || x.amount <= 0; })) throw new Error('Ada yang sudah dibayar atau tagihannya belum lunas. Muat ulang halaman.');
    if (rows.some(function(x) { return x.dietitianId !== rows[0].dietitianId; })) throw new Error('Bayar satu dietisien dulu.');
    const amount = rows.reduce(function(s, x) { return s + x.amount; }, 0), g = _giziById_(rows[0].dietitianId) || {};
    if (!_finRead_('KategoriKeuangan').some(function(c) { return c.Tipe === 'keluar' && c.Nama === BG_KATEGORI; })) {
      _finAppend_('KategoriKeuangan', { ID: _finId_('KAT'), Tipe: 'keluar', Nama: BG_KATEGORI, Urutan: 90, Aktif: true });
    }
    const id = _finId_('PG'), now = _finNow_();
    _finAppend_('Pengeluaran', { 'ID Keluar': id, Tanggal: date, Kategori: BG_KATEGORI, Jumlah: amount, Metode: method, 'Coach ID': '', 'Dibuat Pada': now, 'Diubah Pada': now,
      Catatan: ('Bagian ' + (g.name || 'dietisien') + ': ' + rows.map(function(x) { return x.client; }).join(', ')).slice(0, 300) });
    const sheet = _pkzSheet_(), data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) if (ids.indexOf(String(data[i][0])) !== -1) sheet.getRange(i + 1, 15).setValue(id);
    return { status: 'success', id: id, amount: amount, date: date };
  });
}

/** Pemilik: isi atau ubah bagian dietisien untuk satu pembelian yang belum dibayar. */
function setDietitianCut(token, id, amount) {
  requireAdmin_(token);
  _giziOwnerGuard_();
  _finRequire_();
  const n = _wholeNumber_(amount, 0, PACKAGE_MAX.harga, 'Bagian dietisien harus bilangan bulat Rupiah.'), pid = String(id || '');
  return _finLocked_(function() {
    const x = _bgRows_().filter(function(r) { return r.id === pid; })[0];
    if (!x) throw new Error('Data tidak ditemukan. Muat ulang halaman.');
    if (x.status === 'dibayar') throw new Error('Sudah dibayar. Arsipkan dulu pengeluarannya.');
    const bill = _finReadRaw_('Tagihan').filter(function(b) { return String(b['ID Tagihan']) === x.billId; })[0];
    if (bill && n > (Number(bill.Total) || 0)) throw new Error('Bagian dietisien tidak boleh lebih dari harga paket.');
    const sheet = _pkzSheet_(), data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) if (String(data[i][0]) === pid) sheet.getRange(i + 1, 14).setValue(n);
    return { status: 'success', id: pid, amount: n };
  });
}
