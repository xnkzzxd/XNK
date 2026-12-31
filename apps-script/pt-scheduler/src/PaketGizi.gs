// =============================================================================
// Fase AT, gelombang 6 (T-3880): paket gizi di samping paket latihan.
//   - Paket di PriceList bertanda "Jenis" = gizi. Jumlah Sesi = jumlah konsultasi, Durasi = masa berlaku ("1 Bulan").
//   - Paket latihan klien tetap di MemberData (kolom 7-10); paket gizi punya sheet sendiri `PaketGizi`, jadi keduanya berjalan berdampingan.
//   - Paket gizi berakhir pada tanggalnya, walau konsultasi masih sisa. Sesudah itu rencana makan tertulis masih tampil
//     PKZ_TENGGANG hari, lalu klien kembali ke menu otomatis. Rencananya disimpan dan muncul lagi saat diperpanjang.
//   - Masa berlaku mulai saat pemilik menyetujui; perpanjang lebih awal dihitung dari akhir paket yang berjalan.
//   - Klien yang ditetapkan dietisiennya tanpa paket gizi (tidak punya baris di sini) berjalan seperti sebelumnya.
// =============================================================================

const PKZ_SHEET = 'PaketGizi';
const PKZ_HEADERS = ['ID', 'Member ID', 'Paket ID', 'Nama Paket', 'Dietisien ID', 'Mulai', 'Sampai', 'Konsultasi', 'Terpakai', 'Harga', 'Transaksi ID', 'Dibuat Pada', 'Dihapus', 'Bagian Dietisien', 'Pengeluaran ID'];
const PKZ_TENGGANG = 7;

/** Sheet PaketGizi; kolom baru ditambahkan di ujung kanan untuk sheet lama (idempoten). */
function _pkzSheet_() {
  const sheet = getOrCreateSheet_(PKZ_SHEET, PKZ_HEADERS), n = PKZ_HEADERS.length;
  if (sheet.getLastColumn() < n) sheet.getRange(1, 14, 1, n - 13).setValues([PKZ_HEADERS.slice(13)]).setFontWeight('bold');
  return sheet;
}
/** Murni: isi kolom Jenis di PriceList. '' = latihan, 'keduanya' = satu paket berisi latihan dan gizi. */
function _pkzJenis_(v) { const t = String(v == null ? '' : v).trim().toLowerCase(); return t === 'gizi' || t === 'keduanya' ? t : ''; }

/** Murni: hari terakhir paket yang mulai pada `mulai`. "1 Bulan", "4 minggu", "30 hari", "1 month"; tidak terbaca = 1 bulan. */
function _pkzUntil_(mulai, durasi) {
  const m = /(\d+)\s*(bulan|bln|month|minggu|week|hari|day|tahun|year)/i.exec(String(durasi || ''));
  const n = Math.min(m ? parseInt(m[1], 10) || 1 : 1, 366), u = m ? m[2].toLowerCase() : 'bulan';
  if (u === 'hari' || u === 'day') return _addDaysIso_(mulai, n - 1);
  if (u === 'minggu' || u === 'week') return _addDaysIso_(mulai, n * 7 - 1);
  const p = String(mulai).split('-').map(Number), add = u === 'tahun' || u === 'year' ? n * 12 : n;
  const y = p[0] + Math.floor((p[1] - 1 + add) / 12), mo = (p[1] - 1 + add) % 12, last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return _addDaysIso_(y + '-' + ('0' + (mo + 1)).slice(-2) + '-' + ('0' + Math.min(p[2], last)).slice(-2), p[2] > last ? 0 : -1);
}

/** Semua baris yang berlaku per klien: { memberId: [baris, urut tanggal mulai] }. */
function _pkzAll_() {
  const by = {};
  if (!_giziOn_()) return by;
  _sheetRowsByName_(PKZ_SHEET).forEach(function(r) {
    const id = String(r[1] || '').trim();
    if (!r[0] || !id || String(r[12] || '').trim()) return;
    (by[id] = by[id] || []).push({ id: String(r[0]), packageId: String(r[2] || ''), packageName: String(r[3] || ''), dietitianId: String(r[4] || '').trim(),
      mulai: _isoDateCell_(r[5]), sampai: _isoDateCell_(r[6]), konsultasi: parseInt(r[7], 10) || 0, terpakai: parseInt(r[8], 10) || 0 });
  });
  Object.keys(by).forEach(function(k) { by[k].sort(function(a, b) { return a.mulai < b.mulai ? -1 : a.mulai > b.mulai ? 1 : 0; }); });
  return by;
}

/** Murni: paket yang berjalan + akhir rangkaiannya. status: aktif | tenggang | habis; null = belum pernah punya paket gizi. */
function _pkzState_(rows, today) {
  if (!rows || !rows.length) return null;
  const now = rows.filter(function(p) { return p.mulai <= today && today <= p.sampai; })[0] || rows[rows.length - 1];
  const end = rows.reduce(function(a, p) { return p.sampai > a ? p.sampai : a; }, '');
  const sisa = Math.round((Date.parse(end) - Date.parse(today)) / 864e5);
  return { id: now.id, packageId: now.packageId, packageName: now.packageName, dietitianId: now.dietitianId, mulai: now.mulai, sampai: end,
    konsultasi: now.konsultasi, terpakai: now.terpakai, sisa: sisa, status: sisa >= 0 ? 'aktif' : sisa >= -PKZ_TENGGANG ? 'tenggang' : 'habis' };
}
/** Paket gizi seorang klien untuk layar (portal dan panel), atau null. all / names = hasil _pkzAll_() / peta nama bila sudah dibaca. */
function _pkzOf_(memberId, all, names) {
  if (!_giziOn_()) return null;
  const s = _pkzState_((all || _pkzAll_())[String(memberId).trim()], _todayWib_());
  if (!s) return null;
  const g = names ? names[s.dietitianId] : (_giziById_(s.dietitianId) || {}).name;
  s.dietitianName = g || '';
  return s;
}
/** Lengkapi profil satu klien dengan paket gizinya. gid (hanya panel) = dietisien yang ditetapkan. */
function _giziProfile_(p, gid) {
  if (!_giziOn_()) return p;
  const g = _pkzOf_(p.id);
  if (g) p.gizi = g;
  if (gid !== undefined) p.dietitianId = gid;
  return p;
}
/** Paket gizi klien sudah lewat masa tambahannya: rencana makan tertulis dan cek rutin berhenti. */
function _pkzOver_(memberId, all) {
  const s = _pkzState_((all || _pkzAll_())[String(memberId).trim()], _todayWib_());
  return !!s && s.status === 'habis';
}
/** Klien gizi saja: tanpa paket latihan, total sesi tepat 0. */
function _giziOnly_(row) { return !String(row[6] || '').trim() && String(row[8]).trim() === '0' && _giziOn_(); }

/** Dietisien untuk dipilih klien: aktif saja, tanpa nomor WA. */
function _giziPublic_() {
  return _giziAll_().filter(function(g) { return g.aktif; }).map(function(g) { return { id: g.id, name: g.name, title: g.title, photo: g.photo, bio: g.bio }; });
}

/** Pilihan gizi dari klien {packageId, dietitianId} → {pkg, g, both, nama, harga, n}; nama dan harga kosong untuk paket gabungan (sudah ada di paket latihannya). null = tidak memilih gizi. Satu dietisien aktif = tidak perlu memilih. */
function _pkzPick_(gizi) {
  const pid = String((gizi || {}).packageId || '').trim();
  if (!pid) return null;
  const pkg = getPriceList().filter(function(p) { return String(p.id) === pid && p.jenis; })[0];
  if (!pkg) throw new Error('Paket gizi tidak ditemukan atau sudah tidak aktif. Muat ulang halaman lalu pilih lagi.');
  const list = _giziAll_().filter(function(g) { return g.aktif; }), did = String(gizi.dietitianId || '').trim();
  if (!list.length) throw new Error('Belum ada dietisien yang aktif. Hubungi coach dulu, ya.');
  const g = did ? list.filter(function(x) { return x.id === did; })[0] : list.length === 1 ? list[0] : null;
  if (!g) throw new Error(did ? 'Dietisien ini sudah tidak aktif. Pilih yang lain.' : 'Pilih dietisien dulu.');
  const both = pkg.jenis === 'keduanya';
  return { pkg: pkg, g: g, both: both, nama: both ? '' : pkg.namaPaket, harga: both ? 0 : pkg.harga, n: parseInt(both ? pkg.konsultasi : pkg.jumlahSesi, 10) || 0 };
}
/** Paket latihan + pilihan gizi dari klien. Paket gabungan selalu dibeli utuh: satu paket, satu harga, dengan dietisien. */
function _pkzPair_(packageId, gizi) {
  let pid = String(packageId == null ? '' : packageId).trim();
  let pick = _pkzPick_(gizi);
  if (pick && pick.both) return { pid: String(pick.pkg.id), pick: pick };
  const both = _pkzBundlePick_(pid, (gizi || {}).dietitianId);
  if (both) pick = both;
  return { pid: pid, pick: pick };
}
/** Dietisien untuk paket gabungan `packageId`; null bila paketnya bukan gabungan. */
function _pkzBundlePick_(packageId, dietitianId) {
  const pid = String(packageId == null ? '' : packageId).trim();
  if (!pid || !_giziOn_() || !getPriceList().some(function(p) { return String(p.id) === pid && p.jenis === 'keduanya'; })) return null;
  return _pkzPick_({ packageId: pid, dietitianId: dietitianId });
}
/** Permintaan yang tinggal bagian gizi dari paket gabungan (paket latihannya sudah masuk dan ditagih). */
function _pkzRest_(req) { return !req.packageId && !!req.giziId && !req.hargaGizi; }
/** Transaksi terakhir klien untuk paket ini: tagihan paket gabungan dibuat bersama paket latihannya. */
function _pkzTrxOf_(memberId, packageId) {
  let id = '';
  _getMembersLogSheet_().getDataRange().getValues().slice(1).forEach(function(r) { if (String(r[1]).trim() === memberId && String(r[4]) === String(packageId)) id = String(r[0]); });
  return id;
}

/** Catat pembelian paket gizi yang sudah dibayar: baris PaketGizi, dietisien klien, log transaksi (+ tagihan sendiri). Paket latihan tidak disentuh. */
function _pkzBuy_(memberId, pick) {
  return _locked_(function() {
    const m = _memberRowOrThrow_(memberId), id = String(m.row[0]).trim(), today = _todayWib_();
    const old = _pkzState_(_pkzAll_()[id], today), mulai = old && old.sampai >= today ? _addDaysIso_(old.sampai, 1) : today;
    const sampai = _pkzUntil_(mulai, pick.pkg.durasi), n = pick.n;
    const sheet = _pkzSheet_();
    const trx = pick.both ? _pkzTrxOf_(id, pick.pkg.id) : _tulisLogTransaksiMember_(id, 'Gizi', pick.pkg.id, pick.pkg.namaPaket, n, '', '', 'Paket gizi dengan ' + pick.g.name, pick.pkg.harga);
    _appendRow_(sheet, ['PGZ-' + Date.now() + '-' + Math.floor(Math.random() * 1000), id, pick.pkg.id, pick.pkg.namaPaket, pick.g.id, mulai, sampai, n, 0, pick.harga, trx, new Date().toISOString(), '', _bgOfPackage_(pick.pkg.id), '']);
    _giziAssign_(m, pick.g.id);
    _bustFin_();   // bagian dietisien tampil di Keuangan
    _bumpMember_(id);
    return { packageName: pick.pkg.namaPaket, mulai: mulai, sampai: sampai };
  });
}

/** Pemilik: tambah paket gizi untuk klien, langsung aktif (sudah dibayar). gizi = {packageId, dietitianId}. */
function addGiziPackage(token, memberId, gizi) {
  requireAdmin_(token);
  _giziOwnerGuard_();
  const pick = _pkzPick_(gizi);
  if (!pick) throw new Error('Pilih paket gizi dulu.');
  if (pick.both) throw new Error('Paket ini berisi latihan juga. Pakai Perpanjang paket.');
  const res = _pkzBuy_(memberId, pick);
  return _bumpAfter_(String(memberId).trim(), { status: 'success', memberId: String(memberId).trim(), sampai: res.sampai, gizi: _pkzOf_(memberId), dietitianId: pick.g.id });
}

/** Pemilik: ubah paket gizi yang berjalan. p = {sampai, terpakai, konsultasi} (hanya yang dikirim) atau {hapus: true} untuk paket yang salah catat. */
function updateGiziPackage(token, memberId, id, p) {
  requireAdmin_(token);
  _giziOwnerGuard_();
  p = p || {};
  const mid = String(memberId || '').trim(), pid = String(id || '').trim();
  return _bumpAfter_(mid, _locked_(function() {
    const sheet = _pkzSheet_(), data = sheet.getDataRange().getValues();
    let at = -1, end = -1;
    for (let i = 1; i < data.length; i++) if (String(data[i][0]) === pid && String(data[i][1]).trim() === mid && !String(data[i][12] || '').trim()) at = end = i;
    if (at === -1) throw new Error('Paket gizi tidak ditemukan. Muat ulang halaman.');
    if (p.hapus === true || p.sampai !== undefined) for (let i = 1; i < data.length; i++) {   // rangkaian paket: tanggal akhir dan hapus selalu mengenai paket yang terakhir
      if (String(data[i][1]).trim() === mid && data[i][0] && !String(data[i][12] || '').trim() && _isoDateCell_(data[i][6]) > _isoDateCell_(data[end][6])) end = i;
    }
    if (p.hapus === true) { sheet.getRange(end + 1, 13).setValue(new Date().toISOString()); _bustFin_(); return { status: 'success', memberId: mid, gizi: _pkzOf_(mid) }; }
    const set = {};
    if (p.sampai !== undefined) {
      const d = String(p.sampai);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d))) throw new Error('Tanggal berakhir tidak valid.');
      if (d < _isoDateCell_(data[end][5])) throw new Error('Tanggal berakhir tidak boleh sebelum tanggal mulai.');
      if (d > _addDaysIso_(_todayWib_(), 1100)) throw new Error('Tanggal berakhir terlalu jauh.');
      set[7] = d;
    }
    const n = p.konsultasi === undefined ? parseInt(data[at][7], 10) || 0 : _wholeNumber_(p.konsultasi, 0, 200, 'Jumlah konsultasi harus 0-200.');
    if (p.konsultasi !== undefined) set[8] = n;
    const used = p.terpakai === undefined ? parseInt(data[at][8], 10) || 0 : _wholeNumber_(p.terpakai, 0, 200, 'Konsultasi terpakai harus 0-200.');
    if (used > n) throw new Error('Konsultasi terpakai tidak boleh lebih dari jumlahnya.');
    if (p.terpakai !== undefined) set[9] = used;
    Object.keys(set).forEach(function(c) { const cell = sheet.getRange((c === '7' ? end : at) + 1, Number(c)); if (c === '7') cell.setNumberFormat('@'); cell.setValue(set[c]); });
    return { status: 'success', memberId: mid, gizi: _pkzOf_(mid) };
  }));
}

/** Push ke klien: paket gizi aktif. Tanpa harga. */
function _pkzTell_(memberId, name, sampai) {
  try {
    if (!_kabarOn_()) return 0;
    return _pushEvent_({ target: 'm:' + memberId, kind: 'perpanjangan', slot: 'gizi-' + Date.now(), title: 'Paket gizi aktif',
      body: _kabarNamed_('Paket gizi sudah aktif sampai ' + Number(sampai.slice(8)) + ' ' + HOLD_MONTHS_[Number(sampai.slice(5, 7)) - 1], name), url: '/?buka=paketsaya', quiet: 'klien', tag: 'paket-gizi' });
  } catch (e) { Logger.log('Kabar paket gizi gagal: ' + e); return 0; }
}
