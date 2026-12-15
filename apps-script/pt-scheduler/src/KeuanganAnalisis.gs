// ── Keuangan Gelombang 5: Analisis + uang perpanjangan (2026-12-15, rencana pemilik) ─────────────────────────────
// Tiga kartu (tren laba 12 bulan, perkiraan kas 30 hari, nilai klien) + daftar "Uang perpanjangan" (paket yang hampir
// habis = uang yang akan datang). Hanya Keuangan lengkap (Pro 30+, _finFull_). Semua angka dihitung di server dan ikut
// getFinancePage (bagian `analysis`), jadi tab Analisis dibuka tanpa panggilan baru. Kalimat dibuat di browser.
// Tidak ada sheet baru, tidak ada fungsi publik baru. Data klien dari lingkup coach (_scopeMembers_), keuangan dari _finRead_.

const FIN_AN = {
  months: 12,          // tren laba: 12 bulan sampai bulan yang dipilih (+ bulan yang sama tahun lalu)
  forecastDays: 30,    // perkiraan kas: 30 hari dari hari ini
  costMonths: 3,       // biaya biasa = rata-rata pengeluaran 3 bulan penuh terakhir (atau jumlah pengeluaran rutin, mana yang lebih besar)
  renewLeft: 2,        // uang perpanjangan: sisa sesi <= 2
  activeDays: 60,      // klien dianggap masih aktif: sesi selesai 60 hari terakhir atau ada booking mendatang
  top: 5,              // klien teratas
  packs: 3,            // paket terlaris
  late: 3              // klien yang sering telat
};

function _finAnMonths_(m, y, n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    let mm = m - i, yy = y;
    while (mm < 1) { mm += 12; yy--; }
    out.push({ month: mm, year: yy, key: _finMonthKey_(yy, mm) });
  }
  return out;
}
function _finAnDays_(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000); }
function _finAnAddDays_(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/**
 * Murni. x = { m, y, today, payments, expenses, bills, recurring, clients } (views seperti di getFinancePage;
 * clients = [{ id, name, packageName, left, price, held }] milik coach ini, sudah disaring aktif).
 */
function _finAnalysisCalc_(x) {
  const pays = (x.payments || []).filter(function(p) { return !p.archived; });
  const exps = (x.expenses || []).filter(function(e) { return !e.archived; });
  const bills = (x.bills || []).filter(function(b) { return !b.archived; });
  const sumBy = function(rows, mk) { return rows.reduce(function(s, r) { return String(r.date).slice(0, 7) === mk ? s + (Number(r.amount) || 0) : s; }, 0); };

  // 1. Tren laba: 14 bulan (bulan lalu tahun lalu sampai bulan yang dipilih); grafik memakai 12 terakhir.
  const months = _finAnMonths_(x.m, x.y, FIN_AN.months + 2).map(function(k) {
    const masuk = sumBy(pays, k.key), keluar = sumBy(exps, k.key);
    return { month: k.month, year: k.year, masuk: masuk, keluar: keluar, laba: masuk - keluar };
  });
  const lastYear = months[1], series = months.slice(2);   // months[0] = bulan sebelumnya, tahun lalu
  const cur = series[series.length - 1], prev = series[series.length - 2];
  const hasData = series.some(function(s) { return s.masuk || s.keluar; });
  const partial = _finMonthKey_(x.y, x.m) === String(x.today).slice(0, 7);   // bulan berjalan: kalimat membandingkan dua bulan penuh terakhir
  const trend = { series: series, cur: cur, prev: prev, partial: partial, prev2: series[series.length - 3], lastYear2: partial && (months[0].masuk || months[0].keluar) ? months[0] : null, lastYear: (lastYear.masuk || lastYear.keluar) ? lastYear : null, hasData: hasData,
    avg: Math.round(series.reduce(function(s, r) { return s + r.laba; }, 0) / series.length) };

  // 2. Uang perpanjangan: klien aktif dengan sisa sesi <= 2 (tidak sedang cuti), nilai = harga paketnya.
  const renewList = (x.clients || []).filter(function(c) { return !c.held && c.left !== null && c.left <= FIN_AN.renewLeft && c.price > 0; })
    .map(function(c) { return { memberId: c.id, name: c.name, packageName: c.packageName, left: Math.max(0, c.left), price: c.price }; })
    .sort(function(a, b) { return a.left - b.left || b.price - a.price || (a.name < b.name ? -1 : 1); });
  const renew = { total: renewList.reduce(function(s, c) { return s + c.price; }, 0), list: renewList };

  // 3. Perkiraan kas 30 hari: sisa tagihan yang jatuh tempo sampai hari ke-30 (telat ikut) + uang perpanjangan − biaya biasa.
  const end = _finAnAddDays_(x.today, FIN_AN.forecastDays);
  const billIn = bills.reduce(function(s, b) { return b.remaining > 0 && (!b.due || b.due <= end) ? s + b.remaining : s; }, 0);
  const curKey = String(x.today).slice(0, 7);
  const full = _finAnMonths_(Number(curKey.slice(5, 7)), Number(curKey.slice(0, 4)), FIN_AN.costMonths + 1).slice(0, FIN_AN.costMonths);
  const withCost = full.map(function(k) { return sumBy(exps, k.key); });
  const counted = withCost.filter(function(v) { return v > 0; });
  const avgCost = counted.length ? Math.round(counted.reduce(function(s, v) { return s + v; }, 0) / counted.length) : 0;
  const recurCost = (x.recurring || []).reduce(function(s, r) { return r.active ? s + (Number(r.amount) || 0) : s; }, 0);
  const costs = Math.max(avgCost, recurCost);
  const forecast = { days: FIN_AN.forecastDays, bills: billIn, renew: renew.total, costs: costs, net: billIn + renew.total - costs };

  // 4. Nilai klien (12 bulan): klien teratas, paket terlaris, klien yang sering telat.
  const from = _finMonthKey_(series[0].year, series[0].month), to = _finMonthKey_(x.y, x.m);
  const inRange = function(d) { const k = String(d).slice(0, 7); return k >= from && k <= to; };
  const billById = {};
  (x.bills || []).forEach(function(b) { billById[b.id] = b; });
  const byClient = {}, byPack = {};
  let total = 0;
  pays.forEach(function(p) {
    if (!inRange(p.date)) return;
    const b = p.billId ? billById[p.billId] : null;
    const mid = String((b && b.memberId) || p.memberId || '');
    total += p.amount;
    if (mid) {
      const c = byClient[mid] || (byClient[mid] = { memberId: mid, name: (b && b.name) || '', paid: 0 });
      c.paid += p.amount;
      if (!c.name && b) c.name = b.name;
    }
    if (b && b.packageName) {
      const k = String(b.packageName);
      const q = byPack[k] || (byPack[k] = { name: k, paid: 0, bills: {} });
      q.paid += p.amount;
      q.bills[b.id] = true;
    }
  });
  const names = {};
  (x.clients || []).forEach(function(c) { names[c.id] = c.name; });
  (x.allNames ? Object.keys(x.allNames) : []).forEach(function(k) { names[k] = names[k] || x.allNames[k]; });
  const top = Object.keys(byClient).map(function(k) { const c = byClient[k]; c.name = c.name || names[k] || ''; return c; })
    .sort(function(a, b) { return b.paid - a.paid; }).slice(0, FIN_AN.top);
  const topSum = top.reduce(function(s, c) { return s + c.paid; }, 0);
  const packs = Object.keys(byPack).map(function(k) { const q = byPack[k]; return { name: q.name, paid: q.paid, count: Object.keys(q.bills).length }; })
    .sort(function(a, b) { return b.paid - a.paid; }).slice(0, FIN_AN.packs);
  const late = {};
  bills.forEach(function(b) {
    if (!b.due || !b.memberId || !inRange(b.date)) return;
    const wasLate = b.remaining > 0 ? b.lateDays > 0 : (b.lastPaid && b.lastPaid > b.due);
    if (!wasLate) return;
    const c = late[b.memberId] || (late[b.memberId] = { memberId: b.memberId, name: b.name || names[b.memberId] || '', count: 0, open: 0 });
    c.count++;
    if (b.remaining > 0) c.open += b.remaining;
  });
  const lateList = Object.keys(late).map(function(k) { return late[k]; }).sort(function(a, b) { return b.count - a.count || b.open - a.open; }).slice(0, FIN_AN.late);
  const clients = { total: total, top: top, topShare: total ? Math.round(topSum / total * 100) : 0, packs: packs, late: lateList };

  return { trend: trend, forecast: forecast, clients: clients, renew: renew, today: x.today };
}

/** Klien coach ini yang masih aktif, dengan sisa sesi (total − terpakai) dan harga paketnya. Membaca MemberData, Schedules, PriceList, ClientHolds sekali. */
function _finAnClients_(today) {
  const since = _finAnAddDays_(today, -FIN_AN.activeDays);
  const now = Date.now();
  const active = {}, recent = {};
  _sheetRowsMemo_('Schedules').forEach(function(r) {
    const mid = String(r[1] || '').trim(), st = String(r[7] || '').toLowerCase();
    if (!mid || st === 'cancelled' || st === 'available') return;
    if (st === 'completed') {
      const d = new Date(r[10] || r[4]);
      if (!isNaN(d) && _finDate_(d) >= since) { active[mid] = true; recent[mid] = true; }
    } else if (new Date(r[4]).getTime() > now) active[mid] = true;
  });
  const prices = {};
  try {
    const ctx = _priceListSheetAndColumns_();
    _readPackages_(ctx.sheet, ctx.idx).forEach(function(p) { prices[p.id] = p.harga; });
  } catch (e) { Logger.log('Analisis harga: ' + e); }
  let held = {};
  try { held = _holdMap_(_holdRows_(), today); } catch (e) { held = {}; }
  const allNames = {};
  const list = _scopeMembers_(_getMembersAll_()).filter(function(c) { allNames[String(c.id)] = c.name; return active[String(c.id)]; }).map(function(c) {
    const id = String(c.id), total = Number(c.totalSessions) || 0;
    return { id: id, name: c.name, packageName: c.packageName, left: total > 0 ? total - (Number(c.usedSessions) || 0) : null,
      price: Number(prices[c.packageId]) || 0, held: !!held[id] };
  });
  return { list: list, names: allNames };
}

/** Bagian `analysis` getFinancePage. null tanpa Keuangan lengkap. Gagal = {error} supaya halaman tetap terbuka. */
function _finAnalysis_(m, y, billViews) {
  if (!_finFull_()) return null;
  try {
    const today = _todayWib_();
    const cl = _finAnClients_(today);
    // Pembayaran tanpa tagihan (dan lunas lama) tidak semuanya ada di payViews halaman; ambil 13 bulan dari sheet (memo).
    const from = _finAnMonths_(m, y, FIN_AN.months + 2)[0].key;
    const fromCost = _finAnMonths_(Number(today.slice(5, 7)), Number(today.slice(0, 4)), FIN_AN.costMonths + 1)[0].key;
    const lo = from < fromCost ? from : fromCost;
    const pays = _finRead_('Pembayaran').filter(function(p) { return String(p.Tanggal).slice(0, 7) >= lo; }).map(_finPaymentView_);
    const exps = _finRead_('Pengeluaran').filter(function(e) { return String(e.Tanggal).slice(0, 7) >= lo; }).map(_finExpenseView_);
    return _finAnalysisCalc_({ m: m, y: y, today: today, payments: pays, expenses: exps, bills: billViews, recurring: _finRead_('PengeluaranRutin').map(_finRecurView_),
      clients: cl.list, allNames: cl.names });
  } catch (e) {
    Logger.log('Analisis keuangan: ' + e);
    return { error: 'Analisis belum bisa dihitung.' };
  }
}
