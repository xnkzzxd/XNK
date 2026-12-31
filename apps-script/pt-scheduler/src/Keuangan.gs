// #############################################################################
// 📁 Keuangan — tagihan, pembayaran, pengeluaran, kategori, bagi hasil (Fase H)
// #############################################################################
// Lihat docs/finance/PRD.md dan Design.md. Mati secara default (FIN_ENABLED). Semua fungsi publik
// khusus admin, kecuali getMyBills (klien, hanya bila FIN_PORTAL_VISIBLE). Data keuangan tidak pernah
// masuk ke respons publik, cache admin, atau Telegram selain nama depan + paket + sisa tagihan.

const FIN_TABLES = {
  Tagihan: ['ID Tagihan', 'Transaksi ID', 'Member ID', 'Nama Klien', 'Paket ID', 'Nama Paket', 'Coach ID', 'Tanggal', 'Total', 'Diskon', 'Status', 'Catatan', 'Dibuat Pada', 'Diubah Pada', 'Diarsipkan Pada', 'Diarsipkan Oleh', 'Jatuh Tempo', 'No Invoice', 'Ditagih Pada'],
  Pembayaran: ['ID Bayar', 'ID Tagihan', 'Member ID', 'Tanggal', 'Jumlah', 'Metode', 'Kategori', 'Bukti File ID', 'Catatan', 'Dibuat Pada', 'Diubah Pada', 'Diarsipkan Pada', 'Diarsipkan Oleh', 'Coach ID'],
  Pengeluaran: ['ID Keluar', 'Tanggal', 'Kategori', 'Jumlah', 'Metode', 'Bukti File ID', 'Catatan', 'Coach ID', 'Dibuat Pada', 'Diubah Pada', 'Diarsipkan Pada', 'Diarsipkan Oleh', 'Rutin ID', 'Bulan Rutin'],
  KategoriKeuangan: ['ID', 'Tipe', 'Nama', 'Urutan', 'Aktif'],
  // Keuangan Gelombang 2: pengeluaran rutin (sewa, internet, iklan) yang menambah dirinya sendiri tiap bulan.
  PengeluaranRutin: ['ID Rutin', 'Kategori', 'Jumlah', 'Metode', 'Catatan', 'Tanggal Bulanan', 'Mulai', 'Aktif', 'Coach ID', 'Dibuat Pada', 'Diubah Pada'],
  // Keuangan Gelombang 3: bukti bayar yang dikirim klien dari portal. Status menunggu → diterima (jadi baris Pembayaran) / ditolak.
  BuktiBayar: ['ID Bukti', 'ID Tagihan', 'Member ID', 'Jumlah', 'Metode', 'Bukti File ID', 'Status', 'Alasan', 'Coach ID', 'Dibuat Pada', 'Diputus Pada', 'ID Bayar']
};
const FIN_DATE_COLS = { Tagihan: ['H:H', 'Q:Q', 'S:S'], Pembayaran: 'D:D', Pengeluaran: ['B:B', 'N:N'], PengeluaranRutin: 'G:G' };   // N = Bulan Rutin, G = Mulai (yyyy-MM)   // Q = Jatuh Tempo (Keuangan Gelombang 1), S = Ditagih Pada (T-3805)
const FIN_DEFAULT_METHODS = ['Tunai', 'Transfer bank', 'QRIS / e-wallet'];
const FIN_DEFAULT_CATS = [['masuk', 'Paket'], ['masuk', 'Sesi satuan'], ['masuk', 'Lainnya'], ['keluar', 'Sewa tempat'], ['keluar', 'Alat'], ['keluar', 'Iklan'], ['keluar', 'Transport'], ['keluar', 'Lainnya']];
const FIN_DEFAULT_SHARE_PERCENT = 65;
const FIN_MAX_AMOUNT = 1000000000;
const FIN_DUE_DAYS_DEFAULT = 3;   // jatuh tempo bawaan = tanggal tagihan + 3 hari (FIN_DUE_DAYS, Pengaturan → Keuangan)
const FIN_DUE_DAYS_MAX = 60;
const FIN_TARGET_MAX = 100000000000;   // target uang masuk per bulan (H12, FIN_TARGET); terpisah dari COACH_TARGET_PENDAPATAN

// ── Pengaturan ──────────────────────────────────────────────────────────────

function _finOn_() { return PropertiesService.getScriptProperties().getProperty('FIN_ENABLED') === 'true'; }
function _finRequire_() { if (!_finOn_()) throw new Error('Fitur keuangan belum aktif.'); }

function _finMethods_() {
  const raw = PropertiesService.getScriptProperties().getProperty('FIN_METHODS');
  const list = String(raw || '').split(',').map(function(s) { return s.trim(); }).filter(Boolean);
  return list.length ? list : FIN_DEFAULT_METHODS.slice();
}

function _finSettingsRead_() {
  const props = PropertiesService.getScriptProperties();
  return {
    enabled: _finOn_(),
    portalVisible: props.getProperty('FIN_PORTAL_VISIBLE') === 'true',
    methods: _finMethods_(),
    dueDays: _finDueDays_(),
    target: _finTarget_(),
    pay: _finPayRead_(),
    defaults: { methods: FIN_DEFAULT_METHODS.slice(), dueDays: FIN_DUE_DAYS_DEFAULT }
  };
}

/** Target uang masuk per bulan (0 = belum diatur). Milik akun, jadi login coach tidak menerimanya. */
function _finTarget_() {
  if (_scopeCoach_()) return 0;
  const v = Number(PropertiesService.getScriptProperties().getProperty('FIN_TARGET'));
  return isFinite(v) && v > 0 && v <= FIN_TARGET_MAX ? v : 0;
}

function _finDueDays_() {
  const v = parseInt(PropertiesService.getScriptProperties().getProperty('FIN_DUE_DAYS'), 10);
  return isFinite(v) && v >= 0 && v <= FIN_DUE_DAYS_MAX ? v : FIN_DUE_DAYS_DEFAULT;
}

/** yyyy-MM-dd + n hari (tanggal kalender, tanpa zona). */
function _finAddDays_(d, n) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return '';
  return new Date(new Date(d + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
}

/** Jatuh tempo tagihan: kolom Jatuh Tempo, atau (tagihan lama) tanggal + hari bawaan. */
function _finDueOf_(b) {
  const d = _finDate_(b['Jatuh Tempo']);
  return d || _finAddDays_(b.Tanggal, _finDueDays_());
}

// Info bayar coach (Keuangan Gelombang 1): bank, nomor rekening, atas nama, QRIS (file Drive privat FIN_PAY_QRIS).
// Gelombang 3 menampilkannya hanya kepada klien coach ini yang sudah masuk; sekarang hanya di Pengaturan.
function _finPayRead_() {
  const props = PropertiesService.getScriptProperties();
  return {
    bank: String(props.getProperty('FIN_PAY_BANK') || ''),
    number: String(props.getProperty('FIN_PAY_NO') || ''),
    name: String(props.getProperty('FIN_PAY_NAME') || ''),
    qris: !!props.getProperty('FIN_PAY_QRIS')
  };
}
function _finPayReady_() { const p = _finPayRead_(); return !!(p.qris || (p.bank && p.number)); }

/** Validasi dulu, tulis belakangan. Mengembalikan peta properti (atau null kalau tidak ada perubahan). */
function _finValidate_(f) {
  if (f == null) return null;
  if (typeof f !== 'object') throw new Error('Pengaturan keuangan tidak valid.');
  const map = {};
  if (Object.prototype.hasOwnProperty.call(f, 'enabled')) map.FIN_ENABLED = f.enabled ? 'true' : 'false';
  if (Object.prototype.hasOwnProperty.call(f, 'portalVisible')) map.FIN_PORTAL_VISIBLE = f.portalVisible ? 'true' : 'false';
  if (Object.prototype.hasOwnProperty.call(f, 'methods')) {
    const list = (Array.isArray(f.methods) ? f.methods : String(f.methods || '').split(','))
      .map(function(s) { return String(s).trim(); }).filter(Boolean);
    if (list.length > 12) throw new Error('Maksimal 12 metode pembayaran.');
    list.forEach(function(s) {
      if (s.length > 30) throw new Error('Nama metode maksimal 30 karakter.');
      if (s.indexOf(',') !== -1) throw new Error('Nama metode tidak boleh memakai koma.');
    });
    map.FIN_METHODS = list.join(',');   // kosong = hapus properti, kembali ke bawaan
  }
  if (Object.prototype.hasOwnProperty.call(f, 'dueDays')) {
    const raw = String(f.dueDays == null ? '' : f.dueDays).trim();
    const n = Number(raw);
    if (raw !== '' && (!/^\d+$/.test(raw) || n > FIN_DUE_DAYS_MAX)) throw new Error('Jatuh tempo harus 0 sampai ' + FIN_DUE_DAYS_MAX + ' hari.');
    map.FIN_DUE_DAYS = raw === '' ? '' : String(n);
  }
  if (Object.prototype.hasOwnProperty.call(f, 'target')) {
    const t = f.target == null || f.target === '' ? 0 : Number(f.target);
    if (!isFinite(t) || t < 0 || t > FIN_TARGET_MAX) throw new Error('Target bulanan tidak valid.');
    map.FIN_TARGET = t ? String(t) : '';
  }
  if (Object.prototype.hasOwnProperty.call(f, 'payBank')) map.FIN_PAY_BANK = _finText_(f.payBank, 40, 'Nama bank');
  if (Object.prototype.hasOwnProperty.call(f, 'payNumber')) {
    const no = String(f.payNumber == null ? '' : f.payNumber).trim();
    if (no && !/^[0-9][0-9 .-]{3,29}$/.test(no)) throw new Error('Nomor rekening hanya angka, 4–30 karakter.');
    map.FIN_PAY_NO = no;
  }
  if (Object.prototype.hasOwnProperty.call(f, 'payName')) map.FIN_PAY_NAME = _finText_(f.payName, 60, 'Atas nama');
  return map;
}

function _finWrite_(map) {
  if (!map) return;
  const props = PropertiesService.getScriptProperties();
  const wasOn = _finOn_();
  Object.keys(map).forEach(function(k) {
    if (map[k] === '') props.deleteProperty(k); else props.setProperty(k, map[k]);
  });
  if (!wasOn && _finOn_()) _finMigrate_();   // pertama kali menyala: transaksi lama jadi Lunas
  _bustFin_();   // metode pembayaran ikut getFinancePage
}

// ── Tabel (dibaca lewat nama header, hanya menambah kolom) ──────────────────

// Sheet yang sudah ada langsung dipakai; hanya sheet baru yang dibuat + diberi format teks di kolom tanggal.
// (Dulu setiap tulisan memanggil getOrCreateSheet_ + setNumberFormat: dua panggilan Sheets per tabel per simpan.)
function _finSheet_(name, create) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (sh || !create) return sh;
  const sheet = getOrCreateSheet_(name, FIN_TABLES[name]);
  _finTextCols_(sheet, name);
  return sheet;
}

function _finTextCols_(sheet, name) {
  [].concat(FIN_DATE_COLS[name] || []).forEach(function(a1) { sheet.getRange(a1).setNumberFormat('@'); });
}

// Cek skema penuh (4 tabel, header, format tanggal, kategori bawaan) paling sering 6 jam sekali, bukan di setiap simpan
// (2026-11: ±12 panggilan Sheets di bawah kunci membuat "Lunasi" lambat). Naikkan angka kuncinya bila FIN_TABLES berubah.
const FIN_ENSURE_KEY = 'fin:ensured:7';   // 2: Pembayaran + Coach ID (Fase AE); 3: Tagihan + Jatuh Tempo; 4: pengeluaran rutin; 5: bukti bayar klien; 6: No Invoice; 7: Ditagih Pada
function _finEnsure_() {
  const cache = CacheService.getScriptCache();
  try { if (cache.get(FIN_ENSURE_KEY)) return; } catch (e) {}
  Object.keys(FIN_TABLES).forEach(function(n) {
    const sheet = _finSheet_(n, true);
    _finTextCols_(sheet, n);
    const header = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0];
    FIN_TABLES[n].forEach(function(h) {
      if (header.indexOf(h) === -1) { sheet.getRange(1, sheet.getLastColumn() + 1).setValue(h); header.push(h); }
    });
  });
  const cat = _finSheet_('KategoriKeuangan', true);
  if (cat.getLastRow() <= 1) {
    FIN_DEFAULT_CATS.forEach(function(c, i) { _appendRow_(cat, ['KAT-' + (i + 1), c[0], c[1], i + 1, true]); });
  }
  _finForget_('KategoriKeuangan');
  try { cache.put(FIN_ENSURE_KEY, '1', 21600); } catch (e) {}
}

// Versi data keuangan: naik SESUDAH setiap penulisan keuangan (flush dulu). Kunci cache getFinancePage dan salinan di perangkat
// coach (xnk_fin_cache) memakai versi ini; versi sama = salinan masih benar.
function _finVer_() {
  try { return CacheService.getScriptCache().get('fin:ver') || '0'; } catch (e) { return '0'; }
}
function _bustFin_() {
  try { SpreadsheetApp.flush(); } catch (e) {}
  const ver = _newVer_();
  try { CacheService.getScriptCache().put('fin:ver', ver, 21600); } catch (e) {}
  _bumpAdmin_();
  return ver;
}

// Satu eksekusi baca-saja (getFinancePage, getAdminMore) membaca setiap tabel sekali lewat _readMemo_. Setiap tulisan
// membuang salinan tabel itu, jadi penulis yang membaca lagi sesudah menulis selalu melihat data baru.
function _finForget_(name) { if (_readMemo_) delete _readMemo_['fin:' + name]; }

function _finDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, _tz_(), 'yyyy-MM-dd');
  const s = String(v == null ? '' : v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const p = s.split('/');
  if (p.length === 3 && +p[0] && +p[1] && +p[2]) return p[2] + '-' + ('0' + p[1]).slice(-2) + '-' + ('0' + p[0]).slice(-2);
  return '';
}

function _finRead_(name) {
  const mk = 'fin:' + name;
  if (_readMemo_ && _readMemo_[mk]) return _readMemo_[mk];
  const out = _scopeFinRows_(name, _finReadRaw_(name));   // Fase AE: coach hanya barisnya sendiri
  if (_readMemo_) _readMemo_[mk] = out;
  return out;
}
function _finReadRaw_(name) {
  const sheet = _finSheet_(name, false);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const values = sheet.getDataRange().getValues();
  const header = values[0].map(String);
  const out = [];
  for (let i = 1; i < values.length; i++) {
    if (values[i].every(function(v) { return v === ''; })) continue;
    const o = { _row: i + 1 };
    header.forEach(function(h, c) { o[h] = values[i][c] === undefined ? '' : values[i][c]; });
    if (o.Tanggal !== undefined) o.Tanggal = _finDate_(o.Tanggal);
    if (o['Ditagih Pada'] !== undefined) o['Ditagih Pada'] = _finDate_(o['Ditagih Pada']);
    if (o['Jatuh Tempo'] !== undefined) o['Jatuh Tempo'] = _finDate_(o['Jatuh Tempo']);
    out.push(o);
  }
  return out;
}

function _finAppend_(name, obj) {
  _finForget_(name);
  const sheet = _finSheet_(name, true);
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  _appendRow_(sheet, header.map(function(h) { return obj[h] === undefined ? '' : obj[h]; }));
}

function _finUpdate_(name, rowNum, obj) {
  _finForget_(name);
  const sheet = _finSheet_(name, true);
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  Object.keys(obj).forEach(function(k) {
    const c = header.indexOf(k);
    if (c !== -1) sheet.getRange(rowNum, c + 1).setValue(obj[k]);
  });
}

// ── Keuangan Gelombang 4: nomor invoice (keputusan pemilik 14 Des: INV-2026-0001, per akun coach, mulai lagi tiap tahun) ──
// Tahun = tahun tanggal tagihan. Kuitansi memakai nomor yang sama dengan awalan KW- (dibuat di browser). Nomor diberikan saat
// tagihan dibuat; tagihan lama diberi nomor sekali (_finNumberBills_, urut tanggal) dari getFinancePage / runReminderTick.
// Nomor tidak pernah diubah atau dipakai ulang; tagihan manual yang dihapus meninggalkan celah (wajar untuk invoice).
const FIN_NO_RE = /^INV-(\d{4})-(\d+)$/;
function _finNoFmt_(year, seq) { const s = String(seq); return 'INV-' + year + '-' + (s.length >= 4 ? s : ('0000' + s).slice(-4)); }
/** Murni: nomor urut terbesar per tahun dari baris Tagihan. */
function _finNoMax_(rows) {
  const max = {};
  (rows || []).forEach(function(b) {
    const m = FIN_NO_RE.exec(String(b['No Invoice'] || '').trim());
    if (m) max[m[1]] = Math.max(max[m[1]] || 0, Number(m[2]));
  });
  return max;
}
/** Nomor berikutnya untuk tanggal tagihan ini. Membaca SEMUA baris (bukan lingkup coach), di bawah kunci pemanggil. */
function _finNextNo_(date) {
  const y = /^\d{4}/.test(String(date || '')) ? String(date).slice(0, 4) : _todayWib_().slice(0, 4);
  return _finNoFmt_(y, (_finNoMax_(_finReadRaw_('Tagihan'))[y] || 0) + 1);
}
/** Beri nomor semua tagihan yang belum punya (urut tanggal, lalu waktu dibuat). Satu tulisan kolom. Kunci dipegang pemanggil. */
function _finNumberBills_() {
  const sheet = _finSheet_('Tagihan', false);
  if (!sheet || sheet.getLastRow() <= 1) return 0;
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const col = header.indexOf('No Invoice');
  if (col === -1) return 0;
  const rows = _finReadRaw_('Tagihan');
  const todo = rows.filter(function(b) { return !String(b['No Invoice'] || '').trim(); });
  if (!todo.length) return 0;
  const max = _finNoMax_(rows);
  todo.sort(function(a, b) {
    if (a.Tanggal !== b.Tanggal) return String(a.Tanggal) < String(b.Tanggal) ? -1 : 1;
    return String(a['Dibuat Pada']) < String(b['Dibuat Pada']) ? -1 : (String(a['Dibuat Pada']) > String(b['Dibuat Pada']) ? 1 : a._row - b._row);
  });
  const n = sheet.getLastRow() - 1;
  const vals = sheet.getRange(2, col + 1, n, 1).getValues();
  todo.forEach(function(b) {
    const y = /^\d{4}/.test(String(b.Tanggal || '')) ? String(b.Tanggal).slice(0, 4) : _todayWib_().slice(0, 4);
    max[y] = (max[y] || 0) + 1;
    vals[b._row - 2] = [_finNoFmt_(y, max[y])];
  });
  sheet.getRange(2, col + 1, n, 1).setValues(vals);
  _finForget_('Tagihan');
  return todo.length;
}
/** Dari runReminderTick (kunci skrip sudah dipegang). Tidak pernah melempar. */
function runFinNumberJob_() {
  try {
    if (!_finOn_()) return 0;
    _finEnsure_();
    const n = _finNumberBills_();
    if (n) _bustFin_();
    return n;
  } catch (e) { Logger.log('Nomor invoice gagal: ' + e); return 0; }
}
/** Dari getFinancePage bila ada tagihan tanpa nomor: paling sering 6 jam sekali, di bawah kunci; diam bila sibuk atau baca saja. */
function _finNumberDaily_() {
  const key = 'fin:no:v1', cache = CacheService.getScriptCache();
  try { if (cache.get(key)) return; } catch (e) {}
  if (!_finOn_() || (typeof _readonlyOn_ === 'function' && _readonlyOn_())) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return;
  try { runFinNumberJob_(); } finally { lock.releaseLock(); }
  try { cache.put(key, '1', 21600); } catch (e) {}
}

function _finId_(prefix) { return prefix + '-' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
function _finNow_() { return new Date().toISOString(); }
function _finInt_(v) { const n = Number(v); return isFinite(n) ? Math.round(n) : NaN; }

function _finAmount_(v, label) {
  const n = _finInt_(v);
  if (!isFinite(n) || n <= 0 || n > FIN_MAX_AMOUNT) throw new Error(label + ' harus bilangan bulat lebih dari 0.');
  return n;
}

function _finCheckDate_(v) {
  const d = String(v == null ? '' : v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(new Date(d + 'T00:00:00Z'))) throw new Error('Tanggal tidak valid.');
  return d;
}

function _finText_(v, max, label) {
  const s = String(v == null ? '' : v).trim();
  if (s.length > max) throw new Error(label + ' maksimal ' + max + ' karakter.');
  return s;
}

function _finLocked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Sedang sibuk, coba lagi.');
  try {
    const r = fn();
    _bustFin_();   // flush + versi keuangan + Fase W: ringkasan keuangan di getAdminMore ikut segar
    return r;
  } finally { lock.releaseLock(); }
}

// ── Tagihan: dibuat dari transaksi, status dihitung dari pembayaran ─────────

/** Jumlah dibayar + tanggal terakhir per ID tagihan (pembayaran yang tidak diarsipkan), sekali jalan untuk semua tagihan. */
function _finPayIndex_(payments) {
  const idx = {};
  payments.forEach(function(p) {
    const k = String(p['ID Tagihan'] || '');
    if (!k || p['Diarsipkan Pada']) return;
    const e = idx[k] || (idx[k] = { paid: 0, last: '' });
    e.paid += Number(p.Jumlah) || 0;
    if (p.Tanggal > e.last) e.last = p.Tanggal;
  });
  return idx;
}

/** payments = daftar baris Pembayaran, atau indeks dari _finPayIndex_ (untuk banyak tagihan sekaligus). */
function _finBillTotals_(bill, payments) {
  const idx = Array.isArray(payments) ? _finPayIndex_(payments) : payments;
  const net = Math.max(0, (Number(bill.Total) || 0) - (Number(bill.Diskon) || 0));
  const e = idx[String(bill['ID Tagihan'])] || { paid: 0, last: '' };
  const status = e.paid >= net ? 'Lunas' : (e.paid > 0 ? 'DP' : 'Belum bayar');
  return { net: net, paid: e.paid, remaining: Math.max(0, net - e.paid), status: status, lastPaid: e.last };
}

/** Tulis status cache satu tagihan. bill / payments boleh diberikan bila pemanggil sudah memegangnya (tanpa baca ulang). */
function _finCacheStatus_(billId, bill, payments) {
  bill = bill || _finRead_('Tagihan').filter(function(b) { return b['ID Tagihan'] === billId; })[0];
  if (!bill) return null;
  const t = _finBillTotals_(bill, payments || _finRead_('Pembayaran'));
  if (String(bill.Status) !== t.status) _finUpdate_('Tagihan', bill._row, { Status: t.status, 'Diubah Pada': _finNow_() });
  return t;
}

/** Dipanggil setelah baris transaksi ditulis (hanya saat keuangan aktif). Gagal tidak membatalkan transaksi. */
function _finBillFromTransaction_(trx) {
  try {
    if (!_finOn_()) return;
    _finEnsure_();
    if (_finReadRaw_('Tagihan').some(function(b) { return b['Transaksi ID'] === trx.trxId; })) return;   // semua baris, bukan lingkup coach
    const m = _getMembersAll_().filter(function(x) { return String(x.id) === String(trx.memberId); })[0];
    _finAppend_('Tagihan', {
      'ID Tagihan': _finId_('TG'), 'Transaksi ID': trx.trxId, 'Member ID': trx.memberId, 'Nama Klien': m ? m.name : '',
      'Paket ID': trx.paketId || '', 'Nama Paket': trx.namaPaket || '', 'Coach ID': trx.coachId || '',
      Tanggal: _finDate_(trx.dateStr), 'Jatuh Tempo': _finAddDays_(_finDate_(trx.dateStr), _finDueDays_()), 'No Invoice': _finNextNo_(_finDate_(trx.dateStr)),
      Total: trx.price === '' ? 0 : trx.price, Diskon: 0, Status: 'Belum bayar', Catatan: '',
      'Dibuat Pada': _finNow_(), 'Diubah Pada': _finNow_()
    });
    _bustFin_();
    _finPushNewMark_();   // Gelombang 4: push "tagihan baru" ke klien 30 menit kemudian bila belum dibayar (Push.gs)
  } catch (e) { Logger.log('Tagihan gagal dibuat: ' + e); }
}

/** Transaksi lama tanpa tagihan jadi tagihan + 1 pembayaran penuh (Lunas). Idempoten. */
function _finMigrate_() {
  return _finLocked_(function() {
    _finEnsure_();
    const have = {};
    _finReadRaw_('Tagihan').forEach(function(b) { have[b['Transaksi ID']] = true; });
    const prices = _allPackagePrices_();
    const names = {};
    _getMembersAll_().forEach(function(m) { names[String(m.id)] = m.name; });
    const log = _membersLogValues_();
    const noMax = _finNoMax_(_finReadRaw_('Tagihan'));
    let created = 0, skipped = 0;
    for (let i = 1; i < log.length; i++) {
      const r = log[i], trxId = String(r[0] || '');
      if (!trxId) continue;
      if (have[trxId]) { skipped++; continue; }
      const snap = parseFloat(r[MEMBERS_LOG_PRICE_COL - 1]);
      const price = (r[MEMBERS_LOG_PRICE_COL - 1] !== '' && isFinite(snap)) ? snap
        : (prices.byId[String(r[4])] !== undefined ? prices.byId[String(r[4])] : (prices.byName[String(r[5]).trim().toLowerCase()] || 0));
      const id = _finId_('TG'), date = _finDate_(r[2]) || _todayWib_(), now = _finNow_(), ny = date.slice(0, 4);
      noMax[ny] = (noMax[ny] || 0) + 1;
      _finAppend_('Tagihan', {
        'No Invoice': _finNoFmt_(ny, noMax[ny]),
        'ID Tagihan': id, 'Transaksi ID': trxId, 'Member ID': String(r[1]), 'Nama Klien': names[String(r[1])] || '',
        'Paket ID': String(r[4] || ''), 'Nama Paket': String(r[5] || ''), 'Coach ID': String(r[7] || ''),
        Tanggal: date, Total: Math.round(price), Diskon: 0, Status: 'Lunas', Catatan: '', 'Dibuat Pada': now, 'Diubah Pada': now
      });
      if (price > 0) {
        _finAppend_('Pembayaran', {
          'ID Bayar': _finId_('BY'), 'ID Tagihan': id, 'Member ID': String(r[1]), Tanggal: date, Jumlah: Math.round(price),
          Metode: 'Lainnya', Kategori: 'Paket', Catatan: 'Migrasi', 'Dibuat Pada': now, 'Diubah Pada': now
        });
      }
      created++;
    }
    PropertiesService.getScriptProperties().setProperty('FIN_MIGRATED', 'true');
    return { created: created, skipped: skipped };
  });
}

function syncFinanceTransactions(token) {
  requireAdmin_(token);
  _finRequire_();
  return _bumpAfter_('*', _finMigrate_());
}

function _finBillView_(b, payments, members) {
  const t = _finBillTotals_(b, payments);
  const m = members[String(b['Member ID'])];
  const today = _todayWib_();
  const age = b.Tanggal ? Math.max(0, Math.round((new Date(today + 'T00:00:00Z') - new Date(b.Tanggal + 'T00:00:00Z')) / 86400000)) : 0;
  const due = _finDueOf_(b);
  const late = due && t.remaining > 0 ? Math.max(0, Math.round((new Date(today + 'T00:00:00Z') - new Date(due + 'T00:00:00Z')) / 86400000)) : 0;
  return {
    id: b['ID Tagihan'], trxId: b['Transaksi ID'], memberId: String(b['Member ID']),
    name: (m && m.name) || b['Nama Klien'] || '', phone: m ? m.phone : '',
    packageId: String(b['Paket ID'] || ''), packageName: b['Nama Paket'] || '', coachId: String(b['Coach ID'] || ''),
    date: b.Tanggal, total: Number(b.Total) || 0, discount: Number(b.Diskon) || 0, note: b.Catatan || '',
    net: t.net, paid: t.paid, remaining: t.remaining, status: t.status, lastPaid: t.lastPaid, ageDays: age,
    due: due, dueSet: !!b['Jatuh Tempo'], lateDays: late,
    archived: !!b['Diarsipkan Pada'], manual: _finIsManual_(b), no: String(b['No Invoice'] || ''),
    asked: String(b['Ditagih Pada'] || '')   // tanggal terakhir coach membuka WA tagih (T-3805)
  };
}

function _finMembersById_() {
  const map = {};
  _getMembersAll_().forEach(function(m) { map[String(m.id)] = m; });
  return map;
}

function getBills(token, filter) {
  requireAdmin_(token);
  _finRequire_();
  filter = filter || {};
  const payments = _finPayIndex_(_finRead_('Pembayaran')), members = _finMembersById_();
  const q = String(filter.q || '').trim().toLowerCase();
  return _finRead_('Tagihan').map(function(b) { return _finBillView_(b, payments, members); }).filter(function(v) {
    if (!!filter.archived !== v.archived) return false;
    if (filter.status === 'open' ? v.status === 'Lunas' : (filter.status && v.status !== filter.status)) return false;
    if (filter.month && filter.year && v.date.slice(0, 7) !== filter.year + '-' + ('0' + filter.month).slice(-2)) return false;
    if (q && v.name.toLowerCase().indexOf(q) === -1 && v.packageName.toLowerCase().indexOf(q) === -1) return false;
    return true;
  }).sort(function(a, b) { return a.date < b.date ? 1 : -1; });
}

function _finPaymentView_(p) {
  return { id: p['ID Bayar'], billId: String(p['ID Tagihan'] || ''), memberId: String(p['Member ID'] || ''), date: p.Tanggal, amount: Number(p.Jumlah) || 0, method: p.Metode || '', category: p.Kategori || '', note: p.Catatan || '', hasProof: !!p['Bukti File ID'], archived: !!p['Diarsipkan Pada'] };
}

function getBillDetail(token, billId) {
  requireAdmin_(token);
  _finRequire_();
  const payments = _finRead_('Pembayaran');
  const b = _finRead_('Tagihan').filter(function(x) { return x['ID Tagihan'] === String(billId); })[0];
  if (!b) throw new Error('Tagihan tidak ditemukan.');
  return {
    bill: _finBillView_(b, payments, _finMembersById_()),
    payments: payments.filter(function(p) { return String(p['ID Tagihan']) === b['ID Tagihan']; }).map(_finPaymentView_)
      .sort(function(a, c) { return a.date < c.date ? -1 : 1; })
  };
}

function saveBillAdjust(token, billId, data) {
  requireAdmin_(token);
  _finRequire_();
  data = data || {};
  let member = '';
  const res = _finLocked_(function() {
    const b = _finRead_('Tagihan').filter(function(x) { return x['ID Tagihan'] === String(billId); })[0];
    if (!b) throw new Error('Tagihan tidak ditemukan.');
    member = String(b['Member ID'] || '');
    const upd = { 'Diubah Pada': _finNow_() };
    if (data.diskon !== undefined) {
      const d = _finInt_(data.diskon);
      if (!isFinite(d) || d < 0 || d > (data.total !== undefined ? _finInt_(data.total) : Number(b.Total))) throw new Error('Diskon tidak boleh melebihi total tagihan.');
      upd.Diskon = d;
    }
    if (data.catatan !== undefined) upd.Catatan = _finText_(data.catatan, 300, 'Catatan');
    if (data.jatuhTempo !== undefined) {   // kosong = kembali ke bawaan (tanggal + hari jatuh tempo)
      const jt = String(data.jatuhTempo == null ? '' : data.jatuhTempo).trim();
      upd['Jatuh Tempo'] = jt ? _finCheckDate_(jt) : '';
      _finEnsure_();   // kolom Jatuh Tempo di sheet lama
      if (jt && b.Tanggal && jt < b.Tanggal) throw new Error('Jatuh tempo tidak boleh sebelum tanggal tagihan.');
    }
    if (data.total !== undefined) {
      const t = _finInt_(data.total);
      if (!isFinite(t) || t < 0 || t > FIN_MAX_AMOUNT) throw new Error('Total harus bilangan bulat, 0 atau lebih.');
      if (t !== Number(b.Total)) {
        const why = _finText_(data.alasan, 200, 'Alasan');
        if (!why) throw new Error('Isi alasan kalau mengubah total tagihan.');
        upd.Total = t;
        upd.Catatan = ((upd.Catatan !== undefined ? upd.Catatan : String(b.Catatan || '')) + ' [Total diubah: ' + why + ']').trim().slice(0, 300);
      }
    }
    _finUpdate_('Tagihan', b._row, upd);
    _finCacheStatus_(b['ID Tagihan']);
    return getBillDetail(token, billId);
  });
  return _bumpAfter_(member, res);   // hanya klien pemilik tagihan (portal getMyBills)
}

/**
 * Catat hari coach membuka WA tagih untuk satu tagihan (T-3805). Aplikasi hanya tahu WhatsApp dibuka, bukan terkirim.
 * Tidak mengirim apa pun; hanya untuk "Ditagih 3 hari lalu" di layar coach (tidak ikut ke portal klien).
 */
function markBillReminded(token, billId) {
  requireAdmin_(token);
  _finRequire_();
  let member = '';
  const res = _finLocked_(function() {
    _finEnsure_();   // kolom Ditagih Pada di sheet lama
    const b = _finRead_('Tagihan').filter(function(x) { return x['ID Tagihan'] === String(billId); })[0];
    if (!b) throw new Error('Tagihan tidak ditemukan.');
    member = String(b['Member ID'] || '');
    const day = _todayWib_();
    if (b['Ditagih Pada'] !== day) _finUpdate_('Tagihan', b._row, { 'Ditagih Pada': day });
    return { id: b['ID Tagihan'], asked: day };
  });
  return _bumpAfter_(member, res);
}

// ── Pembayaran ──────────────────────────────────────────────────────────────

function _finCheckMethod_(m) {
  const method = String(m == null ? '' : m).trim();
  if (!method) throw new Error('Pilih metode pembayaran.');
  if (_finMethods_().indexOf(method) === -1 && method !== 'Lainnya') throw new Error('Metode pembayaran tidak dikenal.');
  return method;
}

function _finCategory_(tipe, nama) {
  const name = String(nama == null ? '' : nama).trim();
  if (!name) throw new Error('Pilih kategori.');
  const cats = _finRead_('KategoriKeuangan');
  const hit = cats.filter(function(c) { return c.Tipe === tipe && c.Nama === name; })[0];
  if (!hit) throw new Error('Kategori tidak dikenal.');
  return name;
}

function savePayment(token, p) {
  requireAdmin_(token);
  _finRequire_();
  p = p || {};
  const touched = [];   // klien yang tagihannya berubah (portal getMyBills); pembayaran tanpa tagihan tidak tampil di data klien
  const res = _finLocked_(function() {
    _finEnsure_();
    const amount = _finAmount_(p.amount, 'Jumlah');
    const date = _finCheckDate_(p.date);
    const method = _finCheckMethod_(p.method);
    const note = _finText_(p.note, 300, 'Catatan');
    const payments = _finRead_('Pembayaran');
    const existing = p.id ? payments.filter(function(x) { return x['ID Bayar'] === String(p.id); })[0] : null;
    if (p.id && !existing) throw new Error('Pembayaran tidak ditemukan.');
    const others = payments.filter(function(x) { return !existing || x['ID Bayar'] !== existing['ID Bayar']; });
    let bill = null, category;
    if (p.billId) {
      bill = _finRead_('Tagihan').filter(function(b) { return b['ID Tagihan'] === String(p.billId) && !b['Diarsipkan Pada']; })[0];
      if (!bill) throw new Error('Tagihan tidak ditemukan.');
      const rest = _finBillTotals_(bill, others).remaining;
      if (amount > rest) throw new Error('Jumlah melebihi sisa tagihan ' + _money_(rest, 'Rp' + rest) + '.');
      category = 'Paket';
    } else {
      category = _finCategory_('masuk', p.category);
    }
    const now = _finNow_();
    // Fase AE: pembayaran tanpa tagihan dari coach dicatat atas nama coach itu (Coach ID), supaya hanya terlihat olehnya dan pemilik.
    const payCoach = bill ? String(bill['Coach ID'] || '') : (_scopeCoach_() || String((existing && existing['Coach ID']) || ''));
    const fields = { 'Coach ID': payCoach, 'ID Tagihan': bill ? bill['ID Tagihan'] : '', 'Member ID': bill ? String(bill['Member ID']) : '', Tanggal: date, Jumlah: amount, Metode: method, Kategori: category, Catatan: note, 'Diubah Pada': now };
    let id;
    if (existing) { id = existing['ID Bayar']; _finUpdate_('Pembayaran', existing._row, fields); }
    else { id = _finId_('BY'); _finAppend_('Pembayaran', Object.assign({ 'ID Bayar': id, 'Dibuat Pada': now }, fields)); }
    if (existing && existing['ID Tagihan'] && (!bill || String(existing['ID Tagihan']) !== bill['ID Tagihan'])) {
      _finCacheStatus_(String(existing['ID Tagihan']), null, others);   // pembayaran dipindah dari tagihan lain
      touched.push(String(existing['Member ID'] || ''));
    }
    const out = { id: id };
    if (bill) {
      // Status dihitung dari baris yang sudah di memori (tanpa membaca Tagihan + Pembayaran lagi).
      const t = _finCacheStatus_(bill['ID Tagihan'], bill, others.concat([{ 'ID Tagihan': bill['ID Tagihan'], Tanggal: date, Jumlah: amount }]));
      out.bill = { id: bill['ID Tagihan'], net: t.net, paid: t.paid, remaining: t.remaining, status: t.status, lastPaid: t.lastPaid };
      touched.push(String(bill['Member ID'] || ''));
    }
    return out;
  });
  return _bumpAfter_(touched.filter(Boolean), res);
}

// ── Pengeluaran dan kategori ────────────────────────────────────────────────

function _finExpenseView_(e) {
  return { id: e['ID Keluar'], date: e.Tanggal, category: e.Kategori || '', amount: Number(e.Jumlah) || 0, method: e.Metode || '', note: e.Catatan || '', coachId: String(e['Coach ID'] || ''), hasProof: !!e['Bukti File ID'], archived: !!e['Diarsipkan Pada'], recurId: String(e['Rutin ID'] || '') };
}

function saveExpense(token, e) {
  requireAdmin_(token);
  _finRequire_();
  e = e || {};
  return _finLocked_(function() {
    _finEnsure_();
    const amount = _finAmount_(e.amount, 'Jumlah');
    const date = _finCheckDate_(e.date);
    const category = _finCategory_('keluar', e.category);
    const method = _finCheckMethod_(e.method);
    const note = _finText_(e.note, 300, 'Catatan');
    const existing = e.id ? _finRead_('Pengeluaran').filter(function(x) { return x['ID Keluar'] === String(e.id); })[0] : null;
    if (e.id && !existing) throw new Error('Pengeluaran tidak ditemukan.');
    const now = _finNow_();
    const fields = { Tanggal: date, Kategori: category, Jumlah: amount, Metode: method, Catatan: note, 'Coach ID': _scopeCoach_() || String(e.coachId || ''), 'Diubah Pada': now };
    if (existing) { _finUpdate_('Pengeluaran', existing._row, fields); return { id: existing['ID Keluar'] }; }
    const id = _finId_('PG');
    _finAppend_('Pengeluaran', Object.assign({ 'ID Keluar': id, 'Dibuat Pada': now }, fields));
    return { id: id };
  });
}

function getExpenses(token, filter) {
  requireAdmin_(token);
  _finRequire_();
  filter = filter || {};
  return _finRead_('Pengeluaran').map(_finExpenseView_).filter(function(v) {
    if (!!filter.archived !== v.archived) return false;
    if (filter.month && filter.year && v.date.slice(0, 7) !== filter.year + '-' + ('0' + filter.month).slice(-2)) return false;
    if (filter.category && v.category !== filter.category) return false;
    return true;
  }).sort(function(a, b) { return a.date < b.date ? 1 : -1; });
}

function getFinanceCategories(token) {
  requireAdmin_(token);
  _finRequire_();
  return _finCatsView_();
}
function _finCatsView_() {
  return _finRead_('KategoriKeuangan').map(function(c) { return { id: c.ID, type: c.Tipe, name: c.Nama, order: Number(c.Urutan) || 0, active: c.Aktif === true || String(c.Aktif).toLowerCase() === 'true' }; })
    .sort(function(a, b) { return a.order - b.order; });
}

function saveFinanceCategory(token, c) {
  requireAdmin_(token);
  _finRequire_();
  c = c || {};
  return _finLocked_(function() {
    _finEnsure_();
    const name = _finText_(c.name, 40, 'Nama kategori');
    if (!name) throw new Error('Nama kategori wajib diisi.');
    const cats = _finRead_('KategoriKeuangan');
    const existing = c.id ? cats.filter(function(x) { return x.ID === String(c.id); })[0] : null;
    if (c.id && !existing) throw new Error('Kategori tidak ditemukan.');
    const type = existing ? existing.Tipe : String(c.type || '');
    if (type !== 'masuk' && type !== 'keluar') throw new Error('Tipe kategori harus masuk atau keluar.');
    if (cats.some(function(x) { return x.Tipe === type && x.Nama.toLowerCase() === name.toLowerCase() && (!existing || x.ID !== existing.ID); })) throw new Error('Kategori itu sudah ada.');
    const fields = { Nama: name, Aktif: c.active === undefined ? (existing ? existing.Aktif : true) : !!c.active };
    if (c.order !== undefined) fields.Urutan = Math.max(0, Math.min(999, _finInt_(c.order) || 0));
    if (existing) {
      if (existing.Nama !== name) {   // ganti nama ikut ke data lama
        _finRead_('Pembayaran').filter(function(p) { return p.Kategori === existing.Nama; }).forEach(function(p) { _finUpdate_('Pembayaran', p._row, { Kategori: name }); });
        _finRead_('Pengeluaran').filter(function(p) { return p.Kategori === existing.Nama; }).forEach(function(p) { _finUpdate_('Pengeluaran', p._row, { Kategori: name }); });
      }
      _finUpdate_('KategoriKeuangan', existing._row, fields);
      return { id: existing.ID };
    }
    const id = _finId_('KAT');
    _finAppend_('KategoriKeuangan', Object.assign({ ID: id, Tipe: type, Urutan: cats.length + 1 }, fields));
    return { id: id };
  });
}

function deleteFinanceCategory(token, id) {
  requireAdmin_(token);
  _finRequire_();
  return _finLocked_(function() {
    const cat = _finRead_('KategoriKeuangan').filter(function(x) { return x.ID === String(id); })[0];
    if (!cat) throw new Error('Kategori tidak ditemukan.');
    const used = _finRead_(cat.Tipe === 'masuk' ? 'Pembayaran' : 'Pengeluaran').some(function(r) { return r.Kategori === cat.Nama; });
    if (used) throw new Error('Kategori sudah dipakai. Nonaktifkan saja, jangan dihapus.');
    _finForget_('KategoriKeuangan');
    _finSheet_('KategoriKeuangan', true).deleteRow(cat._row);
    return { ok: true };
  });
}

// ── Arsip (tidak ada yang dihapus permanen) ─────────────────────────────────

function _finArchive_(kind, id, on, touched) {
  const table = { bill: ['Tagihan', 'ID Tagihan'], payment: ['Pembayaran', 'ID Bayar'], expense: ['Pengeluaran', 'ID Keluar'] }[kind];
  if (!table) throw new Error('Jenis data tidak dikenal.');
  return _finLocked_(function() {
    const row = _finRead_(table[0]).filter(function(x) { return x[table[1]] === String(id); })[0];
    if (!row) throw new Error('Data tidak ditemukan.');
    if (touched && row['Member ID']) touched.push(String(row['Member ID']));
    const mark = on ? { 'Diarsipkan Pada': _finNow_(), 'Diarsipkan Oleh': 'admin' } : { 'Diarsipkan Pada': '', 'Diarsipkan Oleh': '' };
    _finUpdate_(table[0], row._row, mark);
    if (kind === 'bill') {   // pembayaran ikut diarsipkan / dipulihkan
      _finRead_('Pembayaran').filter(function(p) { return p['ID Tagihan'] === String(id); }).forEach(function(p) {
        if (!on || !p['Diarsipkan Pada']) _finUpdate_('Pembayaran', p._row, mark);
      });
    }
    if (kind === 'payment' && row['ID Tagihan']) _finCacheStatus_(row['ID Tagihan']);
    if (kind === 'bill') _finCacheStatus_(String(id));
    return { ok: true };
  });
}

// Hanya klien pemilik tagihan / pembayaran yang versinya naik (pengeluaran tidak tampil di data klien).
function archiveFinanceItem(token, kind, id) { requireAdmin_(token); _finRequire_(); const m = []; const r = _finArchive_(kind, id, true, m); return _bumpAfter_(m, r); }
function restoreFinanceItem(token, kind, id) { requireAdmin_(token); _finRequire_(); const m = []; const r = _finArchive_(kind, id, false, m); return _bumpAfter_(m, r); }

// ── Keuangan Gelombang 2 (2026-12-14): tagihan manual, aksi massal, pengeluaran rutin ──────────────────────
// Tagihan manual = tagihan tanpa transaksi paket (sesi satuan, tambahan, merchandise): kolom Transaksi ID kosong, nama
// tagihan di Nama Paket. Bisa diubah penuh dan dihapus selama belum ada pembayarannya (tagihan paket hanya diarsipkan).
const FIN_BILL_TITLE_MAX = 60;
const FIN_BULK_MAX = 50;

function _finIsManual_(b) { return !String(b['Transaksi ID'] || '').trim(); }

/** Klien untuk tagihan manual (coach: hanya kliennya sendiri). */
function _finBillMember_(memberId) {
  const id = String(memberId == null ? '' : memberId).trim();
  if (!id) throw new Error('Pilih klien.');
  const m = _scopeMembers_(_getMembersAll_()).filter(function(x) { return String(x.id) === id; })[0];
  if (!m) throw new Error('Klien tidak ditemukan.');
  return m;
}

function saveManualBill(token, b) {
  requireAdmin_(token);
  _finRequire_();
  b = b || {};
  const touched = [];
  const res = _finLocked_(function() {
    _finEnsure_();
    const m = _finBillMember_(b.memberId);
    const title = _finText_(b.title, FIN_BILL_TITLE_MAX, 'Nama tagihan');
    if (!title) throw new Error('Isi nama tagihan.');
    const total = _finAmount_(b.amount, 'Jumlah');
    const date = _finCheckDate_(b.date);
    const dueRaw = String(b.due == null ? '' : b.due).trim();
    const due = dueRaw ? _finCheckDate_(dueRaw) : _finAddDays_(date, _finDueDays_());
    if (due < date) throw new Error('Jatuh tempo tidak boleh sebelum tanggal tagihan.');
    const note = _finText_(b.note, 300, 'Catatan');
    const now = _finNow_();
    const fields = { 'Member ID': String(m.id), 'Nama Klien': m.name || '', 'Nama Paket': title, 'Coach ID': String(m.preferredCoachId || _scopeCoach_() || ''),
      Tanggal: date, 'Jatuh Tempo': due, Total: total, Catatan: note, 'Diubah Pada': now };
    let id;
    if (b.id) {
      const old = _finRead_('Tagihan').filter(function(x) { return x['ID Tagihan'] === String(b.id); })[0];
      if (!old) throw new Error('Tagihan tidak ditemukan.');
      if (!_finIsManual_(old)) throw new Error('Tagihan dari paket diubah lewat menu Ubah tagihan.');
      const pays = _finRead_('Pembayaran').filter(function(p) { return String(p['ID Tagihan']) === old['ID Tagihan'] && !p['Diarsipkan Pada']; });
      const paid = pays.reduce(function(s, p) { return s + (Number(p.Jumlah) || 0); }, 0);
      if (paid && String(old['Member ID']) !== String(m.id)) throw new Error('Tagihan ini sudah dibayar sebagian. Klien tidak bisa diganti.');
      if (paid > Math.max(0, total - (Number(old.Diskon) || 0))) throw new Error('Jumlah tidak boleh kurang dari yang sudah dibayar (' + _money_(paid, 'Rp' + paid) + ').');
      id = old['ID Tagihan'];
      touched.push(String(old['Member ID'] || ''));
      _finUpdate_('Tagihan', old._row, fields);
      _finCacheStatus_(id);
    } else {
      id = _finId_('TG');
      _finAppend_('Tagihan', Object.assign({ 'ID Tagihan': id, 'Transaksi ID': '', 'Paket ID': '', Diskon: 0, Status: 'Belum bayar', 'Dibuat Pada': now, 'No Invoice': _finNextNo_(date) }, fields));
      _finPushNewMark_();
    }
    touched.push(String(m.id));
    const bill = _finRead_('Tagihan').filter(function(x) { return x['ID Tagihan'] === id; })[0];
    return { id: id, bill: _finBillView_(bill, _finRead_('Pembayaran'), _finMembersById_()) };
  });
  return _bumpAfter_(touched.filter(Boolean), res);
}

/** Hapus tagihan manual yang belum punya pembayaran (juga yang diarsipkan). Selain itu: arsipkan. */
function deleteBill(token, billId) {
  requireAdmin_(token);
  _finRequire_();
  let member = '';
  const res = _finLocked_(function() {
    const b = _finRead_('Tagihan').filter(function(x) { return x['ID Tagihan'] === String(billId); })[0];
    if (!b) throw new Error('Tagihan tidak ditemukan.');
    if (!_finIsManual_(b)) throw new Error('Tagihan dari paket tidak bisa dihapus. Arsipkan saja.');
    if (_finReadRaw_('Pembayaran').some(function(p) { return String(p['ID Tagihan']) === b['ID Tagihan']; })) throw new Error('Tagihan ini sudah ada pembayarannya. Arsipkan saja.');
    member = String(b['Member ID'] || '');
    _finForget_('Tagihan');
    _finSheet_('Tagihan', true).deleteRow(b._row);
    return { ok: true };
  });
  return _bumpAfter_(member, res);
}

/**
 * Aksi massal untuk tagihan (maks 50): 'lunas' = satu pembayaran sebesar sisa per tagihan (opts.method, opts.date),
 * 'arsip' = arsipkan (pembayarannya ikut). Tagihan yang tidak cocok (sudah lunas, diarsipkan, milik coach lain) dilewati.
 */
function bulkFinanceBills(token, action, ids, opts) {
  requireAdmin_(token);
  _finRequire_();
  opts = opts || {};
  if (action !== 'lunas' && action !== 'arsip') throw new Error('Aksi tidak dikenal.');
  if (!Array.isArray(ids) || !ids.length) throw new Error('Pilih tagihan dulu.');
  if (ids.length > FIN_BULK_MAX) throw new Error('Maksimal ' + FIN_BULK_MAX + ' tagihan sekaligus.');
  const want = {};
  ids.forEach(function(id) { want[String(id)] = true; });
  const touched = [];
  const res = _finLocked_(function() {
    _finEnsure_();
    const method = action === 'lunas' ? _finCheckMethod_(opts.method) : '';
    const date = action === 'lunas' ? _finCheckDate_(opts.date || _todayWib_()) : '';
    const payRows = _finRead_('Pembayaran');
    const idx = _finPayIndex_(payRows);
    const bills = _finRead_('Tagihan').filter(function(b) { return want[b['ID Tagihan']] && !b['Diarsipkan Pada']; });
    const now = _finNow_(), done = [];
    bills.forEach(function(b) {
      const bid = b['ID Tagihan'];
      if (action === 'lunas') {
        const t = _finBillTotals_(b, idx);
        if (!(t.remaining > 0)) return;
        const payId = _finId_('BY');
        _finAppend_('Pembayaran', { 'ID Bayar': payId, 'ID Tagihan': bid, 'Member ID': String(b['Member ID'] || ''), Tanggal: date, Jumlah: t.remaining,
          Metode: method, Kategori: 'Paket', Catatan: '', 'Dibuat Pada': now, 'Diubah Pada': now, 'Coach ID': String(b['Coach ID'] || '') });
        idx[bid] = { paid: t.paid + t.remaining, last: date > t.lastPaid ? date : t.lastPaid };
        const after = _finBillTotals_(b, idx);
        if (String(b.Status) !== after.status) _finUpdate_('Tagihan', b._row, { Status: after.status, 'Diubah Pada': now });
        done.push({ id: bid, payId: payId, amount: t.remaining, bill: { id: bid, net: after.net, paid: after.paid, remaining: after.remaining, status: after.status, lastPaid: after.lastPaid } });
      } else {
        const mark = { 'Diarsipkan Pada': now, 'Diarsipkan Oleh': 'admin' };
        _finUpdate_('Tagihan', b._row, mark);
        payRows.forEach(function(p) { if (String(p['ID Tagihan']) === bid && !p['Diarsipkan Pada']) _finUpdate_('Pembayaran', p._row, mark); });
        done.push({ id: bid });
      }
      touched.push(String(b['Member ID'] || ''));
    });
    return { action: action, done: done, skipped: ids.length - done.length };
  });
  return _bumpAfter_(touched.filter(Boolean), res);
}

// Pengeluaran rutin: satu aturan per biaya tetap. Setiap bulan (mulai bulan Mulai), pada Tanggal Bulanan (1–28, WIB), satu
// baris Pengeluaran dibuat dengan Rutin ID + Bulan Rutin (yyyy-MM). Baris yang sudah ada (juga yang diarsipkan atau diubah)
// tidak pernah dibuat lagi, jadi mengarsipkan satu bulan tidak memunculkannya kembali. Dibuat oleh runReminderTick (harian)
// dan saat halaman Keuangan dibuka (sekali sehari), plus langsung saat aturan disimpan.
const FIN_RECUR_MAX = 30;
const FIN_RECUR_CATCHUP = 3;   // paling banyak 3 bulan ke belakang dikejar (aturan lama yang baru dinyalakan tidak membanjiri)

function _finMonthCell_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, _tz_(), 'yyyy-MM');
  const s = String(v == null ? '' : v).trim();
  return /^\d{4}-\d{2}/.test(s) ? s.slice(0, 7) : '';
}
function _finOnOff_(v) { return v === true || String(v).toLowerCase() === 'true'; }

function _finRecurView_(r) {
  return { id: r['ID Rutin'], category: r.Kategori || '', amount: Number(r.Jumlah) || 0, method: r.Metode || '', note: r.Catatan || '',
    day: Math.min(28, Math.max(1, parseInt(r['Tanggal Bulanan'], 10) || 1)), start: _finMonthCell_(r.Mulai), active: _finOnOff_(r.Aktif), coachId: String(r['Coach ID'] || '') };
}

/** Bulan-bulan yang jatuh tempo untuk satu aturan sampai hari ini (yyyy-MM, terlama dulu). Murni. */
function _finRecurDue_(rule, today) {
  if (!rule.active || !rule.start || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return [];
  const out = [];
  let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  if (Number(today.slice(8, 10)) < rule.day) { m--; if (m < 1) { m = 12; y--; } }
  for (let i = 0; i < FIN_RECUR_CATCHUP; i++) {
    const mk = _finMonthKey_(y, m);
    if (mk < rule.start) break;
    out.unshift(mk);
    m--; if (m < 1) { m = 12; y--; }
  }
  return out;
}

/** Buat baris pengeluaran rutin yang belum ada. Tanpa kunci (pemanggil memegangnya). Mengembalikan jumlah baris baru. */
function _finRecurRun_(today) {
  const sheet = _finSheet_('PengeluaranRutin', false);
  if (!sheet || sheet.getLastRow() <= 1) return 0;
  const rules = _finReadRaw_('PengeluaranRutin').map(_finRecurView_).filter(function(r) { return r.active && r.amount > 0; });
  if (!rules.length) return 0;
  const have = {};
  _finReadRaw_('Pengeluaran').forEach(function(e) { if (e['Rutin ID']) have[e['Rutin ID'] + '|' + _finMonthCell_(e['Bulan Rutin'])] = true; });
  let made = 0;
  const now = _finNow_();
  rules.forEach(function(r) {
    _finRecurDue_(r, today).forEach(function(mk) {
      if (have[r.id + '|' + mk]) return;
      _finAppend_('Pengeluaran', { 'ID Keluar': _finId_('PG'), Tanggal: mk + '-' + ('0' + r.day).slice(-2), Kategori: r.category, Jumlah: r.amount, Metode: r.method,
        Catatan: r.note, 'Coach ID': r.coachId, 'Rutin ID': r.id, 'Bulan Rutin': mk, 'Dibuat Pada': now, 'Diubah Pada': now });
      have[r.id + '|' + mk] = true;
      made++;
    });
  });
  if (made) _finForget_('Pengeluaran');
  return made;
}

/** Harian dari runReminderTick (kunci skrip sudah dipegang) dan saat halaman Keuangan dibuka. Tidak pernah melempar. */
function runFinRecurJob_(today) {
  try {
    if (!_finOn_() || !_finFull_()) return 0;
    const made = _finRecurRun_(today || _todayWib_());
    if (made) _bustFin_();
    return made;
  } catch (e) { Logger.log('Pengeluaran rutin gagal: ' + e); return 0; }
}

/** Sekali sehari per hari WIB dari getFinancePage, di bawah kunci; diam bila sibuk. */
function _finRecurDaily_() {
  const today = _todayWib_(), key = 'fin:recur:' + today;
  const cache = CacheService.getScriptCache();
  try { if (cache.get(key)) return; } catch (e) {}
  if (!_finOn_() || !_finFull_() || (typeof _readonlyOn_ === 'function' && _readonlyOn_())) return;
  if (!_finSheet_('PengeluaranRutin', false)) { try { cache.put(key, '1', 21600); } catch (e) {} return; }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return;
  try { runFinRecurJob_(today); } finally { lock.releaseLock(); }
  try { cache.put(key, '1', 21600); } catch (e) {}
}

function getRecurringExpenses(token) {
  requireAdmin_(token);
  _finRequire_();
  return _finRead_('PengeluaranRutin').map(_finRecurView_).sort(function(a, b) { return (b.active - a.active) || (a.day - b.day); });
}

function saveRecurringExpense(token, r) {
  requireAdmin_(token);
  _finRequire_();
  r = r || {};
  return _finLocked_(function() {
    _finEnsure_();
    const amount = _finAmount_(r.amount, 'Jumlah');
    const category = _finCategory_('keluar', r.category);
    const method = _finCheckMethod_(r.method);
    const note = _finText_(r.note, 300, 'Catatan');
    const day = _finInt_(r.day);
    if (!isFinite(day) || day < 1 || day > 28) throw new Error('Tanggal tiap bulan harus 1 sampai 28.');
    const rows = _finRead_('PengeluaranRutin');
    const existing = r.id ? rows.filter(function(x) { return x['ID Rutin'] === String(r.id); })[0] : null;
    if (r.id && !existing) throw new Error('Pengeluaran rutin tidak ditemukan.');
    if (!existing && rows.length >= FIN_RECUR_MAX) throw new Error('Maksimal ' + FIN_RECUR_MAX + ' pengeluaran rutin.');
    const start = r.start ? _finMonthCell_(r.start) : _todayWib_().slice(0, 7);
    if (!start) throw new Error('Bulan mulai tidak valid.');
    const now = _finNow_();
    const fields = { Kategori: category, Jumlah: amount, Metode: method, Catatan: note, 'Tanggal Bulanan': day, Mulai: start,
      Aktif: r.active === undefined ? true : !!r.active, 'Coach ID': _scopeCoach_() || String((existing && existing['Coach ID']) || ''), 'Diubah Pada': now };
    let id;
    if (existing) { id = existing['ID Rutin']; _finUpdate_('PengeluaranRutin', existing._row, fields); }
    else { id = _finId_('RT'); _finAppend_('PengeluaranRutin', Object.assign({ 'ID Rutin': id, 'Dibuat Pada': now }, fields)); }
    _finForget_('PengeluaranRutin');
    const made = _finRecurRun_(_todayWib_());   // bulan ini sudah lewat tanggalnya: langsung tercatat
    return { id: id, made: made };
  });
}

function deleteRecurringExpense(token, id) {
  requireAdmin_(token);
  _finRequire_();
  return _finLocked_(function() {
    const row = _finRead_('PengeluaranRutin').filter(function(x) { return x['ID Rutin'] === String(id); })[0];
    if (!row) throw new Error('Pengeluaran rutin tidak ditemukan.');
    _finForget_('PengeluaranRutin');
    _finSheet_('PengeluaranRutin', true).deleteRow(row._row);   // baris yang sudah tercatat tetap ada
    return { ok: true };
  });
}

// ── Bagi hasil coach ────────────────────────────────────────────────────────

function saveCoachShare(token, coachId, tipe, nilai) {
  requireAdmin_(token);
  _finRequire_();
  return _finLocked_(function() {
    const ctx = _ensureCoachSchema_();
    const coach = _coachesAll_().filter(function(c) { return c.id === String(coachId); })[0];
    if (!coach) throw new Error('Coach tidak ditemukan.');
    if (tipe !== 'persen' && tipe !== 'sesi') throw new Error('Pilih bagi hasil persen atau per sesi.');
    const n = _finInt_(nilai);
    if (!isFinite(n) || n < 0 || n > (tipe === 'persen' ? 100 : 10000000)) {
      throw new Error(tipe === 'persen' ? 'Persen harus bilangan bulat 0–100.' : 'Nominal per sesi harus bilangan bulat 0–10.000.000.');
    }
    ctx.sheet.getRange(coach._row, ctx.idx.shareType + 1).setValue(tipe);
    ctx.sheet.getRange(coach._row, ctx.idx.shareValue + 1).setValue(n);
    return { ok: true };
  });
}

function _finShareOf_(coach) {
  const tipe = coach && coach.shareType === 'sesi' ? 'sesi' : 'persen';
  const raw = coach ? coach.shareValue : '';
  const val = (raw === '' || raw == null || !isFinite(Number(raw))) ? (tipe === 'persen' ? FIN_DEFAULT_SHARE_PERCENT : 0) : Number(raw);
  return { tipe: tipe, nilai: val };
}

// ── Ringkasan dan laporan ───────────────────────────────────────────────────

function _finMonthKey_(y, m) { return y + '-' + ('0' + m).slice(-2); }

function _financeSummary_(month, year) {
  const key = _finMonthKey_(year, month);
  const payments = _finRead_('Pembayaran').filter(function(p) { return !p['Diarsipkan Pada']; });
  const expenses = _finRead_('Pengeluaran').filter(function(e) { return !e['Diarsipkan Pada']; });
  const bills = _finRead_('Tagihan').filter(function(b) { return !b['Diarsipkan Pada']; });
  const sum = function(rows, k, mk) { return rows.reduce(function(s, r) { return r.Tanggal.slice(0, 7) === mk ? s + (Number(r[k]) || 0) : s; }, 0); };

  const series = [];
  for (let i = 5; i >= 0; i--) {
    let m = month - i, y = year;
    while (m < 1) { m += 12; y--; }
    const mk = _finMonthKey_(y, m);
    series.push({ month: m, year: y, masuk: sum(payments, 'Jumlah', mk), keluar: sum(expenses, 'Jumlah', mk) });
  }
  const masuk = sum(payments, 'Jumlah', key), keluar = sum(expenses, 'Jumlah', key);

  let tunggakan = 0, open = 0;
  const shares = {};
  const coaches = _coachesAll_(), byId = {};
  coaches.forEach(function(c) { byId[c.id] = c; });
  const cuts = _bgCuts_();   // Fase AT: bagian dietisien keluar dulu, baru persen coach
  const idx = _finPayIndex_(payments);   // sekali jalan (dulu: semua pembayaran disalin untuk setiap tagihan)
  bills.forEach(function(b) {
    const t = _finBillTotals_(b, idx);
    if (t.remaining > 0) { tunggakan += t.remaining; open++; }
    else if (t.net > 0 && t.lastPaid.slice(0, 7) === key) {   // persen dihitung di bulan lunas
      const cid = String(b['Coach ID'] || ''), c = byId[cid], s = _finShareOf_(c);
      if (s.tipe === 'persen') {
        shares[cid] = shares[cid] || { coachId: cid, name: c ? c.name : '', tipe: 'persen', nilai: s.nilai, amount: 0 };
        shares[cid].amount += Math.round(Math.max(0, t.net - (cuts[String(b['Transaksi ID'] || '')] || 0)) * s.nilai / 100);
      }
    }
  });
  // Bagi hasil per sesi hanya perlu dihitung bila ada coach bertipe 'sesi'. Jadwal lewat _sheetRowsMemo_ (sekali per
  // eksekusi di dalam getAdminMore / getFinancePage).
  if (coaches.some(function(c) { return _finShareOf_(c).tipe === 'sesi'; })) {
    _sheetRowsMemo_('Schedules').forEach(function(r) {
      if (String(r[7]).toLowerCase() !== 'completed' || !r[10]) return;
      const d = new Date(r[10]);
      if (isNaN(d) || _finDate_(d).slice(0, 7) !== key) return;
      const cid = String(r[8] || ''), c = byId[cid], s = _finShareOf_(c);
      if (s.tipe !== 'sesi') return;
      shares[cid] = shares[cid] || { coachId: cid, name: c ? c.name : '', tipe: 'sesi', nilai: s.nilai, amount: 0, sesi: 0 };
      shares[cid].sesi = (shares[cid].sesi || 0) + 1;
      shares[cid].amount += s.nilai;
    });
  }
  const coachShare = Object.keys(shares).map(function(k) { return shares[k]; });
  return {
    month: month, year: year, masuk: masuk, keluar: keluar, laba: masuk - keluar, tunggakan: tunggakan, openBills: open,
    series: series, coachShare: coachShare,
    totalShare: coachShare.reduce(function(s, c) { return s + c.amount; }, 0)
  };
}

function _finMonthArgs_(month, year) {
  const m = _finInt_(month), y = _finInt_(year);
  if (!isFinite(m) || m < 1 || m > 12 || !isFinite(y) || y < 2000 || y > 2100) throw new Error('Bulan atau tahun tidak valid.');
  return { m: m, y: y };
}

function getFinanceOverview(token, month, year) {
  requireAdmin_(token);
  _finRequire_();
  const a = _finMonthArgs_(month, year);
  return _financeSummary_(a.m, a.y);
}

/** Keuangan lengkap (pengeluaran, laba, laporan) ada di paket ini? Produksi tanpa paket = selalu. */
function _finFull_() { return typeof _planFeatureOn_ !== 'function' || _planFeatureOn_('finance'); }

/** Keuangan dasar (Free / Starter): ringkasan tanpa pengeluaran, laba dan bagi hasil. */
function _finBasicSummary_(o) {
  if (!o || _finFull_()) return o;
  o.keluar = 0; o.laba = o.masuk; o.coachShare = []; o.totalShare = 0;
  (o.series || []).forEach(function(x) { x.keluar = 0; });
  o.basic = true;
  return o;
}

// ── Halaman Keuangan: satu panggilan (2026-11, keluhan "lama load") ─────────
// Semua yang dipakai halaman Keuangan panel coach dalam satu jawaban: ringkasan bulan itu, tagihan (semua yang belum lunas
// + 12 bulan terakhir dari bulan yang dipilih + semua arsip), pembayaran tagihan-tagihan itu (detail tagihan terbuka tanpa
// memanggil server), pengeluaran 12 bulan, kategori dan metode. Tab, filter dan detail disaring di browser.
// Setiap tabel dibaca sekali (_readMemo_). Hasil disimpan di CacheService dengan kunci = hari + jam WIB + versi keuangan
// (_bustFin_ di setiap penulisan) + bulan; fresh=true (tarik-untuk-segarkan) melewati cache tetapi tetap menyimpan hasil baru.
// Jam WIB di kunci menjaga bagi hasil per sesi (dari jadwal selesai, tanpa versi keuangan) paling lama basi satu jam.
const FIN_PAGE_MONTHS = 12;
function getFinancePage(token, month, year, fresh) {
  requireAdmin_(token);
  _finRequire_();
  const a = _finMonthArgs_(month, year);
  _finRecurDaily_();   // Gelombang 2: pengeluaran rutin bulan ini tercatat sebelum versi dibaca
  const ver = _finVer_();   // dibaca SEBELUM sheet
  const wib = _wibParts_(new Date());
  const ckey = _payloadCacheOn_() ? 'fp:' + _scopeCoach_() + ':' + wib.date + ':' + wib.hour + ':' + ver + ':' + a.m + ':' + a.y + (_finFull_() ? '' : ':dasar') : '';   // paket coach berganti = kunci lain
  if (ckey && !fresh) {
    const hit = _payloadGet_(ckey);
    if (hit) { hit.at = Date.now(); return hit; }
  }
  // _withMemberMemo_ memasang _readMemo_: Tagihan/Pembayaran/… dan Schedules (hanya bila ada bagi hasil per sesi) dibaca sekali.
  const out = _plainJson_(_withMemberMemo_(function() { return _financePage_(a.m, a.y); }));
  out.ver = ver;
  out.day = wib.date;
  out.at = Date.now();
  if (ckey) _payloadPut_(ckey, out, 900);
  return out;
}

function _financePage_(m, y) {
  let fm = m - (FIN_PAGE_MONTHS - 1), fy = y;
  while (fm < 1) { fm += 12; fy--; }
  const from = _finMonthKey_(fy, fm);
  // Gelombang 4: tagihan lama tanpa nomor invoice diberi nomor sekali (baca dari salinan yang sama; tulis hanya bila perlu).
  if (_finRead_('Tagihan').some(function(b) { return !String(b['No Invoice'] || '').trim(); })) _finNumberDaily_();
  const payRows = _finRead_('Pembayaran');
  const idx = _finPayIndex_(payRows);
  const members = _finMembersById_();
  const allBills = _finRead_('Tagihan').map(function(b) { return _finBillView_(b, idx, members); });
  const bills = allBills.filter(function(v) {
    return v.archived || v.status !== 'Lunas' || String(v.date).slice(0, 7) >= from;
  }).sort(function(p, q) { return p.date < q.date ? 1 : -1; });
  const keep = {};
  bills.forEach(function(b) { keep[b.id] = true; });
  const payments = payRows.filter(function(p) {
    const bid = String(p['ID Tagihan'] || '');
    return bid ? keep[bid] : String(p.Tanggal).slice(0, 7) >= from;
  }).map(_finPaymentView_).sort(function(p, q) { return p.date < q.date ? -1 : 1; });
  const expenses = _finRead_('Pengeluaran').map(_finExpenseView_).filter(function(e) { return String(e.date).slice(0, 7) >= from; })
    .sort(function(p, q) { return p.date < q.date ? 1 : -1; });
  const cats = _finCatsView_();
  const full = _finFull_();
  return {
    month: m, year: y, from: from,
    overview: _finBasicSummary_(_financeSummary_(m, y)),
    bills: bills, payments: payments, expenses: full ? expenses : [], recurring: full ? _finRead_('PengeluaranRutin').map(_finRecurView_) : [], cats: full ? cats : cats.filter(function(c) { return c.type === 'masuk'; }),
    methods: _finMethods_(), portalVisible: PropertiesService.getScriptProperties().getProperty('FIN_PORTAL_VISIBLE') === 'true',
    full: full, target: _finTarget_(), dueDays: _finDueDays_(), payReady: _finPayReady_(), pay: _finPayRead_(),   // Gelombang 4: rekening di invoice
    claims: _finClaimsPending_(_finRead_('Tagihan'), members),   // Gelombang 3: bukti bayar klien yang menunggu dicek
    dietPay: _bgOwner_(),   // Fase AT: bagian dietisien per paket (hanya pemilik)
    analysis: _finAnalysis_(m, y, allBills)   // Gelombang 5: tren laba, perkiraan kas, nilai klien, uang perpanjangan (null tanpa Keuangan lengkap)
  };
}

// ── Foto bukti (folder Drive privat, tanpa link sharing) ────────────────────

function _finProofFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('FIN_PROOF_FOLDER_ID');
  if (savedId) { try { return DriveApp.getFolderById(savedId); } catch (e) { /* hilang: buat baru */ } }
  const folder = DriveApp.createFolder('XNK Keuangan');
  props.setProperty('FIN_PROOF_FOLDER_ID', folder.getId());
  return folder;
}

function _finProofTarget_(kind, id) {
  const t = { payment: ['Pembayaran', 'ID Bayar'], expense: ['Pengeluaran', 'ID Keluar'] }[kind];
  if (!t) throw new Error('Jenis data tidak dikenal.');
  const row = _finRead_(t[0]).filter(function(x) { return x[t[1]] === String(id); })[0];
  if (!row) throw new Error('Data tidak ditemukan.');
  return { table: t[0], row: row };
}

function uploadFinanceProof(token, kind, id, base64Data, mimeType) {
  requireAdmin_(token);
  _finRequire_();
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(String(mimeType)) === -1) throw new Error('Foto harus berupa JPG, PNG, atau WEBP.');
  if (typeof base64Data !== 'string' || !base64Data || base64Data.length > 7000000) throw new Error('Ukuran foto maksimal 5 MB.');
  return _finLocked_(function() {
    const t = _finProofTarget_(kind, id);
    const ext = mimeType === 'image/png' ? 'png' : (mimeType === 'image/webp' ? 'webp' : 'jpg');
    const file = _finProofFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(base64Data), mimeType, 'KEU_' + id + '.' + ext));   // tanpa setSharing: privat
    const old = String(t.row['Bukti File ID'] || '');
    _finUpdate_(t.table, t.row._row, { 'Bukti File ID': file.getId(), 'Diubah Pada': _finNow_() });
    if (old) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e) { /* sudah hilang */ } }
    return { ok: true };
  });
}

function getFinanceProof(token, kind, id) {
  requireAdmin_(token);
  _finRequire_();
  const t = _finProofTarget_(kind, id);
  const fileId = String(t.row['Bukti File ID'] || '');
  if (!fileId) throw new Error('Belum ada foto bukti.');
  return { id: String(id), dataUrl: _photoDataUrl_(fileId) };
}

// ── QRIS coach (Keuangan Gelombang 1): file Drive privat, dibaca lewat token ─────

function uploadPayQris(token, base64Data, mimeType) {
  requireAdmin_(token);
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(String(mimeType)) === -1) throw new Error('Foto harus berupa JPG, PNG, atau WEBP.');
  if (typeof base64Data !== 'string' || !base64Data || base64Data.length > 2800000) throw new Error('Ukuran foto maksimal 2 MB.');
  return _finLocked_(function() {
    const props = PropertiesService.getScriptProperties();
    const ext = mimeType === 'image/png' ? 'png' : (mimeType === 'image/webp' ? 'webp' : 'jpg');
    const file = _finProofFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(base64Data), mimeType, 'QRIS.' + ext));   // tanpa setSharing
    const old = String(props.getProperty('FIN_PAY_QRIS') || '');
    props.setProperty('FIN_PAY_QRIS', file.getId());
    if (old) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e) { /* sudah hilang */ } }
    return { pay: _finPayRead_() };
  });
}

function deletePayQris(token) {
  requireAdmin_(token);
  return _finLocked_(function() {
    const props = PropertiesService.getScriptProperties();
    const old = String(props.getProperty('FIN_PAY_QRIS') || '');
    props.deleteProperty('FIN_PAY_QRIS');
    if (old) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e) { /* sudah hilang */ } }
    return { pay: _finPayRead_() };
  });
}

function getPayQris(token) {
  requireAdmin_(token);
  const id = String(PropertiesService.getScriptProperties().getProperty('FIN_PAY_QRIS') || '');
  if (!id) return { dataUrl: '' };
  try { return { dataUrl: _photoDataUrl_(id) }; } catch (e) { return { dataUrl: '' }; }
}

// ── Ekspor CSV ──────────────────────────────────────────────────────────────

function _finCsvCell_(v) {
  let s = String(v == null ? '' : v);
  // Cegah formula injection: teks yang diawali = + - @ (atau tab/CR) dibaca Excel/Sheets sebagai rumus.
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function exportFinanceCsv(token, kind, from, to) {
  requireAdmin_(token);
  _finRequire_();
  const f = _finCheckDate_(from), t = _finCheckDate_(to);
  if (f > t) throw new Error('Tanggal awal harus sebelum tanggal akhir.');
  let head, rows;
  const inRange = function(d) { return d >= f && d <= t; };
  if (kind === 'pembayaran') {
    head = ['Tanggal', 'Klien', 'Paket', 'Jumlah', 'Metode', 'Kategori', 'Catatan'];
    const bills = {};
    _finRead_('Tagihan').forEach(function(b) { bills[b['ID Tagihan']] = b; });
    rows = _finRead_('Pembayaran').filter(function(p) { return !p['Diarsipkan Pada'] && inRange(p.Tanggal); }).map(function(p) {
      const b = bills[p['ID Tagihan']];
      return [p.Tanggal, b ? b['Nama Klien'] : '', b ? b['Nama Paket'] : '', p.Jumlah, p.Metode, p.Kategori, p.Catatan];
    });
  } else if (kind === 'pengeluaran') {
    head = ['Tanggal', 'Kategori', 'Jumlah', 'Metode', 'Catatan'];
    rows = _finRead_('Pengeluaran').filter(function(e) { return !e['Diarsipkan Pada'] && inRange(e.Tanggal); })
      .map(function(e) { return [e.Tanggal, e.Kategori, e.Jumlah, e.Metode, e.Catatan]; });
  } else if (kind === 'tagihan') {
    head = ['Tanggal', 'Klien', 'Paket', 'Total', 'Diskon', 'Dibayar', 'Sisa', 'Status'];
    const pays = _finRead_('Pembayaran'), mem = _finMembersById_();
    rows = _finRead_('Tagihan').filter(function(b) { return !b['Diarsipkan Pada'] && inRange(b.Tanggal); }).map(function(b) {
      const v = _finBillView_(b, pays, mem);
      return [v.date, v.name, v.packageName, v.total, v.discount, v.paid, v.remaining, v.status];
    });
  } else throw new Error('Pilih jenis ekspor: pembayaran, pengeluaran, atau tagihan.');
  rows.sort(function(a, b) { return a[0] < b[0] ? -1 : 1; });
  const csv = '﻿' + [head].concat(rows).map(function(r) { return r.map(_finCsvCell_).join(';'); }).join('\r\n') + '\r\n';
  return { filename: 'keuangan-' + kind + '-' + f + '-' + t + '.csv', csv: csv, count: rows.length };
}

// ── Klien bayar (Keuangan Gelombang 3) ──────────────────────────────────────
// Portal: tagihan terbuka + info bayar coach (QRIS, rekening). Klien mengirim foto bukti; tagihan TIDAK berubah sampai coach
// mengetuk Terima (bukti saja tidak pernah melunasi). Tolak = alasan singkat + push ke klien. Tanpa payment gateway.

const FIN_CLAIM_REASON_MAX = 120;
const FIN_CLAIM_SHOW_REJECT_DAYS = 14;   // bukti ditolak tetap terlihat di portal 14 hari (supaya klien tahu alasannya)

/** Portal melihat tagihan bila pemilik menyalakannya, atau (Gelombang 3) begitu info bayar coach terisi. */
function _finPortalOn_() {
  if (!_finOn_()) return false;
  return PropertiesService.getScriptProperties().getProperty('FIN_PORTAL_VISIBLE') === 'true' || _finPayReady_();
}

function _finClaimView_(c) {
  return { id: c['ID Bukti'], billId: String(c['ID Tagihan'] || ''), memberId: String(c['Member ID'] || ''), amount: Number(c.Jumlah) || 0,
    method: c.Metode || '', status: c.Status || 'menunggu', reason: c.Alasan || '', at: String(c['Dibuat Pada'] || ''), decidedAt: String(c['Diputus Pada'] || '') };
}

/** Bukti terakhir per tagihan (yang masih berarti untuk portal: menunggu, atau ditolak belum lama). */
function _finClaimsByBill_(claims) {
  const out = {}, cut = new Date(Date.now() - FIN_CLAIM_SHOW_REJECT_DAYS * 86400000).toISOString();
  claims.forEach(function(c) {   // bukti terbaru per tagihan; bukti lama yang ditolak tidak muncul lagi sesudah bukti baru
    const k = String(c['ID Tagihan'] || '');
    if (!out[k] || String(c['Dibuat Pada']) > String(out[k]['Dibuat Pada'])) out[k] = c;
  });
  Object.keys(out).forEach(function(k) {
    const c = out[k], st = String(c.Status || '');
    if (st !== 'menunggu' && !(st === 'ditolak' && String(c['Diputus Pada'] || '') >= cut)) delete out[k];
  });
  return out;
}

/** Daftar bukti yang menunggu dicek (getFinancePage, terlihat sesuai lingkup coach). */
function _finClaimsPending_(bills, members) {
  const byBill = {};
  bills.forEach(function(b) { byBill[b['ID Tagihan']] = b; });
  return _finRead_('BuktiBayar').filter(function(c) { return c.Status === 'menunggu' && byBill[String(c['ID Tagihan'])]; }).map(function(c) {
    const v = _finClaimView_(c), b = byBill[v.billId], m = members[v.memberId];
    v.name = (m && m.name) || b['Nama Klien'] || '';
    v.packageName = b['Nama Paket'] || '';
    return v;
  }).sort(function(a, b) { return a.at < b.at ? -1 : 1; });
}

function _finClaimFile_(fileId) {
  if (!fileId) return;
  try { DriveApp.getFileById(String(fileId)).setTrashed(true); } catch (e) { /* sudah hilang */ }
}

/** Klien: info bayar coach (hanya untuk klien yang punya tagihan terbuka). QRIS sebagai data URL, tidak pernah tautan. */
function getMyPayInfo(memberToken) {
  const m = requireMember_(memberToken);
  if (!_finPortalOn_() || !_finPayReady_()) return { ready: false };
  if (!_billsFor_(m.row).some(function(b) { return b.remaining > 0; })) return { ready: false };
  const p = _finPayRead_();
  let qris = '';
  if (p.qris) { try { qris = _photoDataUrl_(PropertiesService.getScriptProperties().getProperty('FIN_PAY_QRIS')); } catch (e) { qris = ''; } }
  return { ready: true, bank: p.bank, number: p.number, name: p.name, qris: qris };
}

/** Klien: kirim foto bukti untuk satu tagihan sendiri. Bukti menunggu yang lama untuk tagihan itu diganti. */
function submitMyPayProof(memberToken, billId, amount, base64Data, mimeType) {
  const m = requireMember_(memberToken);
  const memberId = String(m.row[0]).trim();
  if (!_finPortalOn_()) throw new Error('Pembayaran lewat aplikasi belum aktif.');
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(String(mimeType)) === -1) throw new Error('Foto harus berupa JPG, PNG, atau WEBP.');
  if (typeof base64Data !== 'string' || !base64Data || base64Data.length > 7000000) throw new Error('Ukuran foto maksimal 5 MB.');
  let first = '', amt = 0;
  const res = _finLocked_(function() {
    _finEnsure_();
    const bill = _finRead_('Tagihan').filter(function(b) { return b['ID Tagihan'] === String(billId) && String(b['Member ID']).trim() === memberId && !b['Diarsipkan Pada']; })[0];
    if (!bill) throw new Error('Tagihan tidak ditemukan.');
    const rest = _finBillTotals_(bill, _finRead_('Pembayaran')).remaining;
    if (rest <= 0) throw new Error('Tagihan ini sudah lunas.');
    amt = _finAmount_(amount, 'Jumlah');
    if (amt > rest) throw new Error('Jumlah melebihi sisa tagihan ' + _money_(rest, 'Rp' + rest) + '.');
    if (!_throttle_('bukti-bayar-' + memberId, 5)) throw new Error('Tunggu sebentar, lalu kirim lagi.');
    const ext = mimeType === 'image/png' ? 'png' : (mimeType === 'image/webp' ? 'webp' : 'jpg');
    const now = _finNow_();
    const old = _finRead_('BuktiBayar').filter(function(c) { return c['ID Tagihan'] === bill['ID Tagihan'] && c.Status === 'menunggu'; })[0];
    const id = old ? old['ID Bukti'] : _finId_('BK');
    const file = _finProofFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(base64Data), mimeType, 'BUKTI_' + id + '.' + ext));   // tanpa setSharing: privat
    const fields = { 'ID Tagihan': bill['ID Tagihan'], 'Member ID': memberId, Jumlah: amt, Metode: '', 'Bukti File ID': file.getId(), Status: 'menunggu', Alasan: '', 'Coach ID': String(bill['Coach ID'] || ''), 'Dibuat Pada': now, 'Diputus Pada': '', 'ID Bayar': '' };
    if (old) { _finUpdate_('BuktiBayar', old._row, fields); _finClaimFile_(old['Bukti File ID']); }
    else _finAppend_('BuktiBayar', Object.assign({ 'ID Bukti': id }, fields));
    first = String(m.row[1] || '').trim().split(/\s+/)[0] || 'Klien';
    return { status: 'success', id: id };
  });
  _bumpMember_(memberId);
  try {
    const rp = _money_(amt, 'Rp' + String(amt).replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
    kirimNotifTelegram_('💳 <b>BUKTI BAYAR MASUK</b>\n' + first + ' · ' + rp + '\nCek di Keuangan.', {
      type: 'bayar', push: { title: first + ' mengirim bukti bayar', body: rp + '. Cek lalu terima.' }, url: _notifUrl_('keuangan') });
  } catch (e) { Logger.log('Pemberitahuan bukti bayar gagal: ' + e); }
  res.bills = _billsFor_(m.row);
  return res;
}

/** Admin: foto bukti klien (data URL, lewat token). */
function getPayClaimProof(token, claimId) {
  requireAdmin_(token);
  _finRequire_();
  const c = _finRead_('BuktiBayar').filter(function(x) { return x['ID Bukti'] === String(claimId); })[0];
  if (!c) throw new Error('Bukti tidak ditemukan.');
  if (!c['Bukti File ID']) throw new Error('Foto bukti sudah dihapus.');
  return { id: String(claimId), dataUrl: _photoDataUrl_(String(c['Bukti File ID'])) };
}

/**
 * Admin: putuskan bukti klien. action 'terima' → baris Pembayaran (foto bukti ikut, metode dari opts.method, tanggal opts.date
 * atau hari ini, jumlah opts.amount atau jumlah bukti); 'tolak' → opts.reason wajib, foto dibuang, klien mendapat push.
 */
function decidePayClaim(token, claimId, action, opts) {
  requireAdmin_(token);
  _finRequire_();
  opts = opts || {};
  if (action !== 'terima' && action !== 'tolak') throw new Error('Pilih terima atau tolak.');
  let push = null;
  const res = _finLocked_(function() {
    _finEnsure_();
    const c = _finRead_('BuktiBayar').filter(function(x) { return x['ID Bukti'] === String(claimId); })[0];
    if (!c) throw new Error('Bukti tidak ditemukan.');
    if (c.Status !== 'menunggu') return { status: 'success', already: true, claim: _finClaimView_(c) };
    const now = _finNow_();
    const bill = _finRead_('Tagihan').filter(function(b) { return b['ID Tagihan'] === String(c['ID Tagihan']); })[0];
    if (!bill) throw new Error('Tagihan tidak ditemukan.');
    const memberId = String(c['Member ID'] || '');
    if (action === 'tolak') {
      const reason = _finText_(opts.reason, FIN_CLAIM_REASON_MAX, 'Alasan');
      if (!reason) throw new Error('Tulis alasan singkat.');
      _finUpdate_('BuktiBayar', c._row, { Status: 'ditolak', Alasan: reason, 'Diputus Pada': now, 'Bukti File ID': '' });
      _finClaimFile_(c['Bukti File ID']);
      push = { memberId: memberId, slot: c['ID Bukti'], title: 'Bukti bayar belum diterima', body: reason };
      return { status: 'success', claim: Object.assign(_finClaimView_(c), { status: 'ditolak', reason: reason, decidedAt: now }), memberId: memberId };
    }
    const method = _finCheckMethod_(opts.method);
    const date = opts.date ? _finCheckDate_(opts.date) : _todayWib_();
    const amount = opts.amount != null && opts.amount !== '' ? _finAmount_(opts.amount, 'Jumlah') : (Number(c.Jumlah) || 0);
    const payments = _finRead_('Pembayaran');
    const rest = _finBillTotals_(bill, payments).remaining;
    if (bill['Diarsipkan Pada']) throw new Error('Tagihan sudah diarsipkan.');
    if (amount <= 0) throw new Error('Jumlah harus lebih dari 0.');
    if (amount > rest) throw new Error('Jumlah melebihi sisa tagihan ' + _money_(rest, 'Rp' + rest) + '.');
    const payId = _finId_('BY');
    const row = { 'ID Bayar': payId, 'ID Tagihan': bill['ID Tagihan'], 'Member ID': memberId, Tanggal: date, Jumlah: amount, Metode: method, Kategori: 'Paket',
      'Bukti File ID': String(c['Bukti File ID'] || ''), Catatan: 'Bukti dari klien', 'Dibuat Pada': now, 'Diubah Pada': now, 'Coach ID': String(bill['Coach ID'] || '') };
    _finAppend_('Pembayaran', row);
    _finUpdate_('BuktiBayar', c._row, { Status: 'diterima', Metode: method, Jumlah: amount, 'Diputus Pada': now, 'ID Bayar': payId });
    const t = _finCacheStatus_(bill['ID Tagihan'], bill, payments.concat([row]));
    push = { memberId: memberId, slot: c['ID Bukti'], title: 'Pembayaran diterima', body: _money_(amount, 'Rp' + String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.')) + (t.remaining > 0 ? ' tercatat. Sisa ' + _money_(t.remaining, 'Rp' + String(t.remaining).replace(/\B(?=(\d{3})+(?!\d))/g, '.')) + '.' : ' tercatat. Lunas, terima kasih.') };
    return { status: 'success', memberId: memberId, claim: Object.assign(_finClaimView_(c), { status: 'diterima', method: method, amount: amount, decidedAt: now }),
      payment: _finPaymentView_(row), bill: { id: bill['ID Tagihan'], net: t.net, paid: t.paid, remaining: t.remaining, status: t.status, lastPaid: t.lastPaid } };
  });
  if (push) {
    try {
      _pushEvent_({ target: 'm:' + push.memberId, kind: 'tagihan', slot: 'bukti-' + push.slot, title: push.title, body: _pushClip_(push.body, 140), url: '/', tag: 'tagihan-' + push.slot });
    } catch (e) { Logger.log('Push bukti bayar gagal: ' + e); }
  }
  return _bumpAfter_(res.memberId ? [res.memberId] : [], res);
}

// ── Portal klien ────────────────────────────────────────────────────────────

function _billsFor_(row) {
  const memberId = String(row[0]).trim();
  if (!_finPortalOn_()) return [];
  const payments = _finRead_('Pembayaran');
  const doc = _finFull_();   // Gelombang 4: invoice + kuitansi hanya di Keuangan lengkap (Pro 30 ke atas)
  const coachName = {};
  const coachOf = function(id) {
    id = String(id || '');
    if (!id) return '';
    if (!(id in coachName)) { let c = null; try { c = _coachById_(id); } catch (e) {} coachName[id] = c ? String(c.name || '') : ''; }
    return coachName[id];
  };
  const claims = _finClaimsByBill_(_finRead_('BuktiBayar').filter(function(c) { return String(c['Member ID']).trim() === memberId; }));
  const canPay = _finPayReady_();
  const today = _todayWib_();
  return _finRead_('Tagihan').filter(function(b) { return String(b['Member ID']).trim() === memberId && !b['Diarsipkan Pada']; })
    .map(function(b) {
      const t = _finBillTotals_(b, payments), due = _finDueOf_(b);
      const late = due && t.remaining > 0 ? Math.max(0, Math.round((new Date(today + 'T00:00:00Z') - new Date(due + 'T00:00:00Z')) / 86400000)) : 0;
      const c = claims[b['ID Tagihan']];
      const out = { id: b['ID Tagihan'], paket: b['Nama Paket'] || '', tanggal: b.Tanggal, total: t.net, paid: t.paid, remaining: t.remaining, status: t.status, lastPaid: t.lastPaid,
        due: due, lateDays: late, canPay: canPay && t.remaining > 0 };
      if (doc) {   // data untuk invoice / kuitansi yang digambar di perangkat klien (nama depan saja, tanpa nomor HP)
        out.doc = true;
        out.no = String(b['No Invoice'] || '');
        out.gross = Number(b.Total) || 0;
        out.discount = Number(b.Diskon) || 0;
        out.coach = coachOf(b['Coach ID']);
        out.pays = payments.filter(function(p) { return String(p['ID Tagihan']) === b['ID Tagihan'] && !p['Diarsipkan Pada']; })
          .map(function(p) { return { date: p.Tanggal, amount: Number(p.Jumlah) || 0, method: String(p.Metode || '') }; })
          .sort(function(x, y) { return x.date < y.date ? -1 : 1; });
      }
      if (c && t.remaining > 0) out.claim = { status: c.Status, amount: Number(c.Jumlah) || 0, at: String(c['Dibuat Pada'] || ''), reason: c.Status === 'ditolak' ? String(c.Alasan || '') : '' };
      return out;
    }).sort(function(a, b) { return a.tanggal < b.tanggal ? 1 : -1; });
}
function getMyBills(memberToken) { return _billsFor_(requireMember_(memberToken).row); }

// ── Keuangan Gelombang 4: push pengingat tagihan ke klien (grup tagihan) ─────────────────────────────────────────
// Hanya Keuangan lengkap (_planPushOk_: jenis tagihan-* butuh fitur finance) dan hanya bila portal menampilkan tagihan.
// 'tagihan-baru'  : 30 menit sesudah tagihan dibuat (coach sempat mencatat bayar di tempat), bila belum dibayar sama sekali;
//                   tidak dikirim lagi sesudah 24 jam. FIN_PUSH_NEW_AT = waktu tagihan tertua yang belum diperiksa, supaya
//                   perencana tidak membaca Tagihan setiap 10 menit.
// 'tagihan-ingat' : jam pengingat tagihan WhatsApp (bawaan 09:00 WIB) pada hari jatuh tempo, lalu tiap 3 hari sesudahnya, paling
//                   banyak 3 kali. Tagihan dengan bukti menunggu dicek, klien yang ditahan dan klien yang mematikan pengingat
//                   tagihan (MemberData P) dilewati.
const FIN_PUSH_NEW_WAIT_MS = 30 * 60000;
const FIN_PUSH_NEW_MAX_MS = 24 * 3600000;
const FIN_PUSH_LATE_EVERY = 3;
const FIN_PUSH_LATE_MAX = 3;

function _finPushNewMark_() {
  try {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty('FIN_PUSH_NEW_AT')) props.setProperty('FIN_PUSH_NEW_AT', String(Date.now()));
  } catch (e) {}
}

function _finThou_(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

/**
 * Murni. bills = [{id, memberId, name, packageName, remaining, paid, due, archived, claim, created}],
 * members = {id: {name, off, hold}}, o = {nowMs, today, newOn, dueOn}.
 * @returns {Array<{target, kind, slot, title, body, url, tag}>}
 */
function _finPushMessages_(bills, members, o) {
  const out = [];
  (bills || []).forEach(function(b) {
    if (b.archived || !(b.remaining > 0) || b.claim) return;
    const m = members[String(b.memberId)];
    if (!m || _rmdIsOff_(m, 'tagihan', true)) return;   // ditahan atau mematikan pengingat tagihan
    const name = _pushFirst_(m.name || b.name) || 'Klien';
    const what = String(b.packageName || 'tagihan');
    const base = { target: 'm:' + b.memberId, url: '/?buka=tagihan', tag: 'tagihan-' + b.id };
    if (o.newOn && !(b.paid > 0)) {
      const age = o.nowMs - (Date.parse(b.created) || 0);
      if (age >= FIN_PUSH_NEW_WAIT_MS && age <= FIN_PUSH_NEW_MAX_MS) {
        out.push(Object.assign({ kind: 'tagihan-baru', slot: b.id, title: 'Tagihan baru',
          body: _pushClip_('Kak ' + name + ', tagihan ' + what + ' ' + _money_(b.remaining, 'Rp' + _finThou_(b.remaining)) + (b.due ? '. Jatuh tempo ' + _rmdDateLabel_(b.due) : '') + '.', 140) }, base));
      }
    }
    if (o.dueOn && b.due && b.due <= o.today) {
      const late = Math.round((new Date(o.today + 'T00:00:00Z') - new Date(b.due + 'T00:00:00Z')) / 86400000);
      const n = late / FIN_PUSH_LATE_EVERY;
      if (late === 0 || (late > 0 && n === Math.floor(n) && n <= FIN_PUSH_LATE_MAX)) {
        out.push(Object.assign({ kind: 'tagihan-ingat', slot: b.id + '|' + o.today, title: late === 0 ? 'Jatuh tempo hari ini' : 'Tagihan belum lunas',
          body: _pushClip_('Kak ' + name + ', sisa ' + what + ' ' + _money_(b.remaining, 'Rp' + _finThou_(b.remaining)) + (late === 0 ? ' jatuh tempo hari ini.' : ', lewat ' + late + ' hari.') + ' Bayar di aplikasi.', 140) }, base));
      }
    }
  });
  return out;
}

/** Dari perencana push (Push.gs, di bawah kunci). Tidak pernah melempar. */
function _finPushPlan_(now, parts) {
  try {
    if (!_finOn_() || !_finPortalOn_() || !_planPushOk_('tagihan-ingat')) return [];
    const props = PropertiesService.getScriptProperties();
    const at = Number(props.getProperty('FIN_PUSH_NEW_AT')) || 0, nowMs = now.getTime();
    const newOn = !!at && nowMs - at >= FIN_PUSH_NEW_WAIT_MS;
    const dueOn = _pushDue_(parts, _pushHour_('tagihan', parts));
    if (!newOn && !dueOn) return [];
    const rows = _finReadRaw_('Tagihan');
    const idx = _finPayIndex_(_finReadRaw_('Pembayaran'));
    const waiting = {};
    _finReadRaw_('BuktiBayar').forEach(function(c) { if (c.Status === 'menunggu') waiting[String(c['ID Tagihan'])] = true; });
    const bills = rows.map(function(b) {
      const t = _finBillTotals_(b, idx);
      return { id: b['ID Tagihan'], memberId: String(b['Member ID'] || '').trim(), name: b['Nama Klien'] || '', packageName: b['Nama Paket'] || '',
        remaining: t.remaining, paid: t.paid, due: _finDueOf_(b), archived: !!b['Diarsipkan Pada'], claim: !!waiting[b['ID Tagihan']], created: String(b['Dibuat Pada'] || '') };
    });
    const msgs = _finPushMessages_(bills, _rmdMemberIndex_(), { nowMs: nowMs, today: parts.date, newOn: newOn, dueOn: dueOn });
    if (newOn) {   // tagihan yang belum 30 menit: periksa lagi nanti; tidak ada = berhenti membaca
      const left = bills.map(function(b) { return Date.parse(b.created) || 0; }).filter(function(t) { return t && nowMs - t < FIN_PUSH_NEW_WAIT_MS; });
      if (left.length) props.setProperty('FIN_PUSH_NEW_AT', String(Math.min.apply(null, left)));
      else props.deleteProperty('FIN_PUSH_NEW_AT');
    }
    return msgs;
  } catch (e) { Logger.log('Push tagihan gagal: ' + e); return []; }
}
