// Bayar paket dari panel (T-3176, D63; docs/platform/Open.md §5): coach memilih paket dan cara bayar, membayar lewat
// QRIS / transfer ke pemilik XNK, lalu mengunggah foto bukti. Tidak ada payment gateway: pemilik mengecek bukti di
// XNK HQ dan menekan Konfirmasi; HQ lalu mengirim paket baru lewat hubPlan dan menandai permintaan lewat hubPayDecide.
// Hanya untuk coach hub (HUB_SECRET); produksi xnk.my.id tidak pernah membayar paket.
//
// Satu permintaan terbuka per coach, di Script Property PLAN_PAY_REQ (JSON). Foto bukti di folder Drive privat
// "XNK Paket" (tanpa link berbagi), hanya keluar sebagai data URL lewat hubPayProof (rahasia HQ).
// Info pembayaran (bank, rekening, QRIS) dan tagihan (jatuh tempo) datang dari HQ di XNK_PLAN (`pay`, `bill`).

// Harga = PUSAT_TIERS di XNK HQ dan hub-harga.js (tests/plan-pay.test.js menjaga). Studio di atas 5 coach diatur HQ.
var PLAN_PRICES = {
  starter: { bulanan: 99000, tahunan: 990000, lifetime: 3564000 },
  pro30: { bulanan: 249000, tahunan: 2490000, lifetime: 8964000 },
  pro: { bulanan: 399000, tahunan: 3990000, lifetime: 14364000 },
  studio: { bulanan: 699000, tahunan: 6990000, lifetime: 25164000 },
};
// Fase AM (T-3406): coach luar negeri membayar paket dalam dolar AS, disimpan dalam sen (1500 = $15). Sama dengan
// usd × USD.year / USD.life di hub-harga.js (tests/plan-pay.test.js). Zan 24 Des: total USD di HQ terpisah, tanpa kurs.
var PLAN_PRICES_USD = {
  starter: { bulanan: 1500, tahunan: 15000, lifetime: 54000 },
  pro30: { bulanan: 3900, tahunan: 39000, lifetime: 140400 },
  pro: { bulanan: 6900, tahunan: 69000, lifetime: 248400 },
  studio: { bulanan: 12900, tahunan: 129000, lifetime: 464400 },
};
/** Mata uang paket akun ini: USD bila akun memakai mata uang selain rupiah (coach luar negeri), selain itu IDR. */
function _planCur_() { return _coachCur_() === 'IDR' ? 'IDR' : 'USD'; }
function _planPrices_() { return _planCur_() === 'USD' ? PLAN_PRICES_USD : PLAN_PRICES; }
var PLAN_PAY_CYCLES = ['bulanan', 'tahunan', 'lifetime'];
var PLAN_PAY_MAX_B64 = 3000000;   // ±2,2 MB gambar; browser sudah mengecilkan ke JPEG ±300 KB
var PLAN_PAY_FNS = ['requestPlanPay', 'cancelPlanPay', 'getHqInfo'];   // tetap jalan saat baca saja (langganan lewat): justru untuk membayar

function _planPayOn_() {
  return String(PropertiesService.getScriptProperties().getProperty('HUB_SECRET') || '').length >= 32;
}

function _planPayRaw_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('XNK_PLAN') || 'null') || {}; } catch (e) { return {}; }
}

function _planPayReq_() {
  try {
    var r = JSON.parse(PropertiesService.getScriptProperties().getProperty('PLAN_PAY_REQ') || 'null');
    return r && typeof r === 'object' && r.id ? r : null;
  } catch (e) { return null; }
}

/** Permintaan tanpa ID berkas: untuk panel dan untuk hubStatus. */
/** Paket custom yang bisa dibayar dari panel: {name, cycle, price} dari XNK_PLAN (custom + tagihan HQ), atau null. */
function _planCustomPay_() {
  var raw = _planPayRaw_(), b = raw.bill;
  if (!raw.custom || !raw.custom.name || !b || PLAN_PAY_CYCLES.indexOf(String(b.cycle)) === -1 || !(Number(b.price) > 0)) return null;
  var out = { name: String(raw.custom.name), cycle: String(b.cycle), price: Math.floor(Number(b.price)) };
  if (b.cur === 'USD') out.cur = 'USD';   // Fase AM: paket custom dalam sen dolar
  return out;
}

function _planPayView_(r) {
  if (!r) return null;
  var cname = r.tier === 'custom' ? ((_planPayRaw_().custom || {}).name || 'Custom') : '';
  return { id: String(r.id), at: String(r.at || ''), tier: String(r.tier || ''), name: cname || (PLAN_TIERS[r.tier] || {}).name || String(r.tier || ''),
    cycle: String(r.cycle || ''), amount: Number(r.amount) || 0, cur: r.cur === 'USD' ? 'USD' : 'IDR', status: String(r.status || 'menunggu'),
    note: String(r.note || ''), decidedAt: String(r.decidedAt || ''), code: String(r.code || '') };
}

/** Murni: kode promo yang boleh disimpan di permintaan (huruf besar, angka, minus; 3–20). Salah = ''. */
function _planCodeClean_(v) {
  var c = String(v == null ? '' : v).toUpperCase().replace(/\s+/g, '');
  return /^[A-Z0-9-]{3,20}$/.test(c) ? c : '';
}

/**
 * Panel: harga dengan diskon, kode promo, banner dan tautan ajakan dari XNK HQ (Wave 3, docs/platform/HQ2.md).
 * Server ini tidak punya data HQ: di mesin Supabase pemanggilan ini dijawab lebih dulu oleh HQ (adapters/hq2.js lewat
 * worker, setelah token dicek di sini); di tempat lain jawabannya {on:false} dan panel memakai harga daftar.
 * req = {quotes: true, code?: 'KODE'}. Pemilik akun saja (bukan token coach).
 */
function getHqInfo(token, req) {
  requireAdmin_(token);
  return { on: false };
}

/** XNK HQ: beri tahu coach lewat push panel (Wave 3, "Beri tahu coach"). Tanpa perangkat terdaftar = 0. */
function hubNotify(secret, msg) {
  _hubAuth_(secret);
  msg = msg && typeof msg === 'object' ? msg : {};
  var title = _pushClip_(String(msg.title || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim(), 60);
  if (!title) throw new Error('Isi judul pemberitahuan.');
  var body = _pushClip_(String(msg.body || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim(), 160) || title;
  var slot = _sha256Hex_(title + '|' + body).slice(0, 12) + '-' + Date.now();
  return { sent: _pushEvent_({ target: 'admin', kind: 'paket', slot: slot, title: title, body: body, url: '/?buka=paket', at: 0, urgent: false, quiet: true, tag: 'paket-' + slot }) };
}

/** Panel: paket sekarang, harga, info bayar, tagihan, permintaan terakhir. Pemilik akun saja (bukan token coach). */
function getPlanPay(token) {
  requireAdmin_(token);
  if (!_planPayOn_()) return { on: false };
  var raw = _planPayRaw_();
  var pay = raw.pay && typeof raw.pay === 'object' ? raw.pay : null;
  return {
    on: true, plan: _planInfo_(true), prices: _planPrices_(), cur: _planCur_(), cycles: PLAN_PAY_CYCLES,
    pay: pay, bill: raw.bill && typeof raw.bill === 'object' ? raw.bill : null, custom: _planCustomPay_(),
    req: _planPayView_(_planPayReq_()),
  };
}

/**
 * Kirim bukti bayar. req = {tier, cycle, base64, mime}. Jumlah dihitung server dari PLAN_PRICES.
 * Permintaan lama yang masih menunggu diganti (fotonya dibuang); yang sudah diputus HQ tidak disentuh.
 */
function requestPlanPay(token, req) {
  requireAdmin_(token);
  if (!_planPayOn_()) throw new Error('Pembayaran paket tidak tersedia di akun ini.');
  if (_hubLeft_()) throw new Error('Akun ini sudah ditutup.');
  req = req && typeof req === 'object' ? req : {};
  var tier = String(req.tier || ''), cycle = String(req.cycle || '');
  var custom = tier === 'custom' ? _planCustomPay_() : null;   // paket custom: hanya siklus dan harga dari tagihan HQ
  if (tier === 'custom' ? !custom : !_planPrices_()[tier]) throw new Error('Pilih paket Starter, Pro 30, Pro Unlimited atau Studio.');
  if (PLAN_PAY_CYCLES.indexOf(cycle) === -1 || (custom && cycle !== custom.cycle)) throw new Error('Pilih bulanan, tahunan atau lifetime.');
  var code = req.code ? _planCodeClean_(req.code) : '';
  if (req.code && !code) throw new Error('Kode promo tidak valid.');
  var mime = String(req.mime || '');
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(mime) === -1) throw new Error('Foto bukti harus JPG, PNG atau WEBP.');
  var b64 = req.base64;
  if (typeof b64 !== 'string' || b64.length < 100) throw new Error('Unggah foto bukti bayar.');
  if (b64.length > PLAN_PAY_MAX_B64) throw new Error('Foto bukti terlalu besar (maks 2 MB).');
  return _locked_(function () {
    var props = PropertiesService.getScriptProperties();
    var old = _planPayReq_();
    var ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    var id = 'pp' + Date.now().toString(36) + Utilities.getUuid().replace(/-/g, '').slice(0, 6);
    var file = _planPayFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime, 'BAYAR_' + id + '.' + ext));   // privat
    // Jumlah dengan diskon dihitung XNK HQ (worker menimpa req.quoted); nilai dari browser tidak pernah dipercaya di sini.
    var cur = custom ? (custom.cur || 'IDR') : _planCur_();   // paket custom: harga dan mata uang dari tagihan HQ
    var list = custom ? custom.price : _planPrices_()[tier][cycle], quoted = req.quoted == null || cur === 'USD' ? list : Math.max(0, Math.min(list, Math.floor(Number(req.quoted) || 0)));
    var r = { id: id, at: new Date().toISOString(), tier: tier, cycle: cycle, amount: quoted, file: file.getId(), status: 'menunggu' };
    if (cur === 'USD') r.cur = 'USD';   // HQ quotes and promo codes are rupiah: a dollar request always pays the list price
    if (code) r.code = code;
    props.setProperty('PLAN_PAY_REQ', JSON.stringify(r));
    if (old && old.status === 'menunggu' && old.file) { try { DriveApp.getFileById(old.file).setTrashed(true); } catch (e) { /* sudah hilang */ } }
    return { req: _planPayView_(r) };
  });
}

/** Batalkan permintaan yang masih menunggu. */
function cancelPlanPay(token) {
  requireAdmin_(token);
  if (!_planPayOn_()) return { req: null };
  return _locked_(function () {
    var r = _planPayReq_();
    if (!r || r.status !== 'menunggu') return { req: _planPayView_(r) };
    if (r.file) { try { DriveApp.getFileById(r.file).setTrashed(true); } catch (e) { /* sudah hilang */ } }
    PropertiesService.getScriptProperties().deleteProperty('PLAN_PAY_REQ');
    return { req: null };
  });
}

function _planPayFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PLAN_PAY_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* hilang: buat baru */ } }
  var folder = DriveApp.createFolder('XNK Paket');
  props.setProperty('PLAN_PAY_FOLDER_ID', folder.getId());
  return folder;
}

/** XNK HQ: permintaan terbuka + foto bukti (data URL). */
function hubPayProof(secret) {
  _hubAuth_(secret);
  var r = _planPayReq_();
  if (!r) return { req: null };
  var out = { req: _planPayView_(r), dataUrl: '' };
  if (r.file) { try { out.dataUrl = _photoDataUrl_(r.file); } catch (e) { out.error = 'Foto bukti tidak ditemukan.'; } }
  return out;
}

/**
 * XNK HQ: putuskan permintaan. ok = true (lunas; paketnya dikirim HQ lewat hubPlan) atau false (ditolak, dengan catatan).
 * id harus sama dengan permintaan terbuka, supaya permintaan yang sudah diganti coach tidak ikut diputus.
 */
function hubPayDecide(secret, id, ok, note) {
  _hubAuth_(secret);
  return _locked_(function () {
    var r = _planPayReq_();
    if (!r || r.id !== String(id || '')) throw new Error('Permintaan bayar tidak ditemukan.');
    if (r.status !== 'menunggu') return { req: _planPayView_(r) };
    r.status = ok === true ? 'ok' : 'tolak';
    r.note = String(note == null ? '' : note).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
    r.decidedAt = new Date().toISOString();
    PropertiesService.getScriptProperties().setProperty('PLAN_PAY_REQ', JSON.stringify(r));
    return { req: _planPayView_(r) };
  });
}

/** Info bayar dan tagihan dari HQ (dipakai hubPlan). Tidak valid = dibuang, bukan error. */
function _planPayClean_(pay) {
  if (!pay || typeof pay !== 'object') return null;
  var s = function (v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n); };
  var out = { bank: s(pay.bank, 40), account: s(pay.account, 40).replace(/[^\d\s-]/g, ''), holder: s(pay.holder, 60) };
  var q = s(pay.qris, 400);
  if (/^https:\/\/[^\s"'<>]+$/.test(q)) out.qris = q;
  // Fase AM (T-3406): untuk coach yang membayar dalam dolar: link PayPal (https), email / tag Wise, atau kode SWIFT
  // untuk transfer internasional ke rekening di atas (Zan 25 Des: BRI + SWIFT; SWIFT tanpa nomor rekening dibuang).
  var u = pay.usd && typeof pay.usd === 'object' ? pay.usd : null;
  if (u) {
    var pp = s(u.paypal, 200), wise = s(u.wise, 80);
    var usd = {};
    if (/^https:\/\/[^\s"'<>]+$/.test(pp)) usd.paypal = pp;
    if (wise && !/[<>"']/.test(wise)) usd.wise = wise;
    var sw = s(u.swift, 11).toUpperCase();
    if (out.account && /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(sw)) usd.swift = sw;
    if (usd.paypal || usd.wise || usd.swift) out.usd = usd;
  }
  return out.account || out.qris || out.usd ? out : null;
}
function _planBillClean_(bill) {
  if (!bill || typeof bill !== 'object') return null;
  var cycle = PLAN_PAY_CYCLES.indexOf(String(bill.cycle)) !== -1 ? String(bill.cycle) : '';
  var due = /^\d{4}-\d{2}-\d{2}$/.test(String(bill.due || '')) ? String(bill.due) : '';
  var price = Math.max(0, Math.floor(Number(bill.price) || 0));
  var out = cycle ? { cycle: cycle, due: due, price: price } : null;
  if (out && bill.cur === 'USD') out.cur = 'USD';   // Fase AM: harga tagihan dalam sen dolar
  return out;
}
