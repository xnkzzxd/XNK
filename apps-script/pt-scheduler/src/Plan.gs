// Paket coach di hub xnk.web.id (Fase AF, docs/plan/): Starter / Pro / Studio.
// XNK HQ memilih paket + pengecualian per coach dan mengirimnya lewat hubPlan(HUB_SECRET, plan) (sama seperti
// hubReadonly). Server ini yang menegakkan: _planGate_ (di doPost dan XNK.run, sesudah _readonlyGate_) menolak fungsi
// milik fitur yang mati, _planAssertClientRoom_ menolak klien baru di atas batas, _planAssertCoachRoom_ menolak coach
// aktif / login coach di atas batas. Fitur mati = disembunyikan, data tetap ada.
// Produksi xnk.my.id tidak punya HUB_SECRET: tidak pernah dibatasi, walau XNK_PLAN terisi tangan.
// Sebelum `enforceFrom` (masa peringatan 30 hari saat peluncuran) gerbang hanya memberi tahu, tidak menolak.

var PLAN_FEATURES = ['finance', 'nutrition', 'care', 'photos', 'report', 'share', 'content', 'programAuto',
  'telegramFull', 'templates', 'classes', 'coachShare', 'multiCoach', 'financeBasic', 'calendarSync'];

// Isi paket = tabel "Bandingkan semua fitur" di xnk-library/tools/hub-harga.js
// (tests/plan.test.js menjaga keduanya). clients/coaches: 0 = tanpa batas. mail:false = tanpa email ke coach (push saja).
// T-3172 / T-3183 (D60, D94): free (3 klien, inti, push saja), starter 10 klien, pro30 (30 klien, semua fitur Pro),
// pro = Pro Unlimited. Kunci "gratis" dari HQ (hubPlan) tetap berarti tanpa batas (Komplimen); "free" = paket Free.
var PLAN_TIERS = {
  free: { name: 'Free', clients: 3, coaches: 1, features: ['financeBasic'], mail: false },
  starter: { name: 'Starter', clients: 10, coaches: 1, features: ['financeBasic'] },
  pro30: { name: 'Pro 30', clients: 30, coaches: 1,
    features: ['finance', 'nutrition', 'care', 'photos', 'report', 'share', 'content', 'programAuto', 'telegramFull', 'templates', 'financeBasic', 'calendarSync'] },
  pro: { name: 'Pro Unlimited', clients: 0, coaches: 1,
    features: ['finance', 'nutrition', 'care', 'photos', 'report', 'share', 'content', 'programAuto', 'telegramFull', 'templates', 'financeBasic', 'calendarSync'] },
  studio: { name: 'Studio', clients: 0, coaches: 5,
    features: ['finance', 'nutrition', 'care', 'photos', 'report', 'share', 'content', 'programAuto', 'telegramFull', 'templates',
      'classes', 'coachShare', 'multiCoach', 'financeBasic', 'calendarSync'] },
};

// Fungsi API milik tiap fitur. Fungsi yang tidak tercantum = inti (selalu jalan).
// Keuangan (Gelombang 1, keputusan pemilik 13 Des): financeBasic = tagihan, status bayar, catat bayar, info bayar coach (semua
// paket); finance = Keuangan lengkap: pengeluaran, kategori, laba, foto bukti coach, laporan, CSV (Pro 30 ke atas).
var PLAN_FN = {
  finance: ['payDietitian', 'setDietitianCut', 'getDietitianPay', 'saveExpense', 'getExpenses', 'getFinanceCategories', 'saveFinanceCategory', 'deleteFinanceCategory',
    'getFinanceOverview', 'uploadFinanceProof', 'getFinanceProof', 'exportFinanceCsv', 'getRecurringExpenses', 'saveRecurringExpense',
    'deleteRecurringExpense'],
  financeBasic: ['syncFinanceTransactions', 'getBills', 'getBillDetail', 'saveBillAdjust', 'markBillReminded', 'savePayment', 'archiveFinanceItem',
    'restoreFinanceItem', 'getFinancePage', 'getMyBills', 'uploadPayQris', 'deletePayQris', 'getPayQris',
    'saveManualBill', 'deleteBill', 'bulkFinanceBills', 'getMyPayInfo', 'submitMyPayProof', 'getPayClaimProof', 'decidePayClaim'],
  nutrition: ['getClientNutrition', 'saveClientNutrition', 'decideNutritionAdvice', 'previewNutPlan', 'saveNutPlan', 'shareNutSlides', 'previewNutMenu', 'getNutMenuTemplates', 'saveNutMenuTemplate', 'getNutFoods', 'saveNutFood', 'replyNutSwap', 'saveNutCheckin', 'replyNutCheckin', 'saveDietitianHours', 'getConsultSlots', 'saveConsult', 'setConsultStatus', 'getMyConsultSlots', 'bookMyConsult', 'moveMyConsult', 'tickMyNutGoal', 'submitMyNutCheckin', 'getMyPlanSwaps', 'swapMyPlanFood', 'getClientFoodLog', 'logClientFood', 'deleteClientFood',
    'saveFoodFeedback', 'getMyNutrition', 'saveMyNutritionProfile', 'setMyMenuStyle', 'getMyShopping', 'swapMyMenuItem', 'swapMyMenuMeal',
    'logMyFood', 'deleteMyFood', 'getMyFoodLog', 'copyMyFoodYesterday'],
  care: ['getClientCare', 'saveClientNotes', 'snoozeCare', 'saveAssessment', 'saveFitnessTests', 'deleteFitnessTest', 'markHealthReviewed',
    'saveSessionNote', 'getSessionNote', 'getMyHealthForm', 'submitMyHealthForm', 'getMyAssessment', 'rateSession',
    'getMyPackageEval', 'submitMyPackageEval'],
  templates: ['getProgramTemplates', 'saveProgramTemplate', 'deleteProgramTemplate', 'applyProgramTemplate', 'setTemplateExplore'],
  photos: ['getMemberProgressPhoto', 'uploadMyProgressPhoto', 'getMyProgressPhoto', 'deleteMyProgressPhoto'],
  report: ['getMemberReport', 'getMyReport'],
  share: ['getMemberShareData', 'getMyShareData'],
  content: ['getContentAdmin', 'saveContent', 'deleteContent'],
  programAuto: ['getProgramGenPreview', 'regenerateProgram', 'setClientProgramAuto', 'setFormOk', 'getMyProgramProfile',
    'saveMyProgramProfile', 'acceptAutoProgram', 'swapMyProgramExercise', 'answerLevelSuggestion', 'decideLevelSuggestion'],
  classes: ['createClassGroup', 'joinClassGroup'],
  coachShare: ['saveCoachShare'],
  multiCoach: ['setCoachPin'],
  calendarSync: ['getCalendarSync', 'startCalendarSync', 'setCalendarSync', 'stopCalendarSync'],
};

// Pengingat WhatsApp (digest Telegram) yang tetap jalan di Starter; jenis lain butuh telegramFull.
var PLAN_BASIC_REMINDERS = ['sesi-besok', 'booking-minggu', 'booking-habis'];
var PLAN_MSG_FEATURE = 'Fitur ini belum termasuk paket Anda.';
var PLAN_MSG_CLIENTS = 'Batas klien aktif paket Anda sudah penuh.';
var PLAN_MSG_COACHES = 'Batas coach paket Anda sudah penuh.';

let _planMemo_ = null;   // per eksekusi (Library: MEMOS + _resetLibMemos_)

/** Paket tersimpan, atau null (tanpa batas: produksi, coach gratis, atau belum diatur). */
function _plan_() {
  if (_planMemo_ !== null) return _planMemo_ || null;
  var props = PropertiesService.getScriptProperties();
  var p = null;
  if (String(props.getProperty('HUB_SECRET') || '').length >= 32) {
    try { p = JSON.parse(props.getProperty('XNK_PLAN') || 'null'); } catch (e) { p = null; }
    if (p && !PLAN_TIERS[p.tier]) p = null;
    p = _planTrial_(p);
  }
  _planMemo_ = p || false;
  return p;
}

/**
 * T-3180 (D68): masa coba. Paket dengan trialUntil (yyyy-MM-dd WIB) berlaku sampai hari itu; sesudahnya coach turun ke
 * paket `after` (bawaan free) dengan sendirinya: tidak ada yang ditulis, jadi tidak ada trigger yang bisa terlewat.
 * Data tetap; klien lama tetap jalan, hanya klien baru di atas batas yang ditolak.
 */
function _planTrial_(p) {
  if (!p || !p.trialUntil) return p;
  if (_todayWib_() <= String(p.trialUntil)) return p;
  var after = PLAN_TIERS[p.after] ? p.after : 'free';
  var down = { tier: after, trialEnded: String(p.trialUntil) };
  if (p.upgradeWa) down.upgradeWa = p.upgradeWa;
  var max = _planLimit_(down, 'clients');   // D74: mulai hari itu coach memilih klien yang tetap aktif (PilihKlien.gs)
  if (max) down.drop = { at: _addDaysIso_(String(p.trialUntil), 1), max: max };
  return down;
}

/** Fitur yang menyala untuk paket p: `features` (daftar beku lifetime) atau isi paket, lalu tambah/kurang. */
function _planOn_(p) {
  if (!p) return PLAN_FEATURES.slice();
  var base = Array.isArray(p.features) ? p.features : PLAN_TIERS[p.tier].features;
  var on = {};
  base.forEach(function (f) { on[f] = 1; });
  if (Array.isArray(p.features)) on.financeBasic = 1;   // daftar beku lifetime lebih tua dari financeBasic (semua paket punya)
  (p.add || []).forEach(function (f) { on[f] = 1; });
  (p.off || []).forEach(function (f) { delete on[f]; });
  return PLAN_FEATURES.filter(function (f) { return on[f]; });
}

/** Batas angka: pengecualian HQ menang atas isi paket. 0 = tanpa batas. */
function _planLimit_(p, key) {
  if (!p) return 0;
  var v = p.limits && p.limits[key] != null ? Number(p.limits[key]) : PLAN_TIERS[p.tier][key];
  return v > 0 ? Math.floor(v) : 0;
}

/** true bila batas sudah ditegakkan (lewat masa peringatan). */
function _planEnforced_(p) {
  if (!p) return false;
  return !p.enforceFrom || _todayWib_() >= String(p.enforceFrom);
}

function _planFeatureOn_(f) { return _planOn_(_plan_()).indexOf(f) !== -1; }

function _planFnFeature_(fn) {
  for (var f in PLAN_FN) if (PLAN_FN[f].indexOf(fn) !== -1) return f;
  return '';
}

function _planError_(msg, code) {
  var err = new Error(msg);
  err.code = code;
  return err;
}

/** Tolak fungsi milik fitur yang mati. fn = nama fungsi API. */
function _planGate_(fn) {
  var p = _plan_();
  if (!p || !_planEnforced_(p)) return;
  var f = _planFnFeature_(fn);
  if (f && _planOn_(p).indexOf(f) === -1) throw _planError_(PLAN_MSG_FEATURE, 'plan');
}

/** Klien yang dihitung: masih punya sisa sesi atau booking mendatang, dan tidak sedang cuti. */
function _planActiveClients_(members, schedules, holds) {
  var now = Date.now(), upcoming = {};
  (schedules || []).forEach(function (s) {
    var st = String(s.status || '').toLowerCase();
    if (st === 'completed' || st === 'cancelled' || st === 'available') return;
    if (new Date(s.start).getTime() > now && s.memberId) upcoming[String(s.memberId).trim()] = 1;
  });
  return (members || []).filter(function (r) {
    var id = String(r[0] || '').trim();
    if (!id || (holds && holds[id])) return false;
    var total = parseInt(r[8], 10), used = parseInt(r[9], 10) || 0;
    return upcoming[id] || !(total > 0) || total - used > 0;
  }).map(function (r) { return String(r[0]).trim(); });
}

function _planActiveCount_() {
  var data = _getMemberDataSheet_().getDataRange().getValues().slice(1);
  return _planActiveClients_(data, _getSchedulesAll_(), _holdMapToday_()).length;
}

/**
 * Tolak klien yang menambah hitungan di atas batas. row = baris MemberData lama (perpanjang) atau null (baru).
 * Perpanjang klien yang masih aktif tidak menambah hitungan, jadi selalu boleh.
 */
function _planAssertClientRoom_(row) {
  var p = _plan_(), max = _planLimit_(p, 'clients');
  if (!max || !_planEnforced_(p)) return;
  var ids = _planActiveClients_(_getMemberDataSheet_().getDataRange().getValues().slice(1), _getSchedulesAll_(), _holdMapToday_());
  if (row && ids.indexOf(String(row[0]).trim()) !== -1) return;
  if (ids.length >= max) throw _planError_(PLAN_MSG_CLIENTS, 'plan_clients');
}

/** Tolak coach aktif ke-(batas + 1). */
function _planAssertCoachRoom_() {
  var p = _plan_(), max = _planLimit_(p, 'coaches');
  if (!max || !_planEnforced_(p)) return;
  if (_activeCoaches_().length >= max) throw _planError_(PLAN_MSG_COACHES, 'plan_coaches');
}

/** Jenis pengingat ini boleh dikirim paket sekarang? */
function _planReminderOk_(type) {
  var p = _plan_();
  if (!p || !_planEnforced_(p)) return true;
  if (!_planMailOk_()) return false;   // Free: push saja, tanpa ringkasan Telegram / email (D60)
  if (PLAN_BASIC_REMINDERS.indexOf(type) !== -1) return true;
  return _planOn_(p).indexOf('telegramFull') !== -1;
}

/** Email ke coach boleh dikirim paket sekarang? Free = push saja (D60: kuota Resend gratis 100/hari untuk semua coach). */
function _planMailOk_() {
  var p = _plan_();
  if (!p || !_planEnforced_(p)) return true;
  return PLAN_TIERS[p.tier].mail !== false;
}

// Bagian getPortalMore / getClientBundle milik fitur berbayar: null saat fiturnya mati.
var PLAN_PARTS = { nutrition: 'nutrition', pantau: 'nutrition', konsul: 'nutrition', foodLog: 'nutrition', bills: 'financeBasic', content: 'content', programGen: 'programAuto',
  share: 'share', assessment: 'care', healthForm: 'care', care: 'care', notes: 'care' };

function _planPartOff_(name) {
  var f = PLAN_PARTS[name];
  return f ? _planFeatOff_(f) : false;
}
/** Fitur f terkunci di paket coach ini (dan sudah ditegakkan). */
function _planFeatOff_(f) {
  var p = _plan_();
  return !!p && _planEnforced_(p) && _planOn_(p).indexOf(f) === -1;
}

/** Web Push termasuk Starter; hanya jenis milik fitur yang mati yang dilewati (makan → Gizi). */
function _planPushOk_(kind) {
  var p = _plan_();
  if (!p || !_planEnforced_(p)) return true;
  if (String(kind).indexOf('makan-') === 0) return _planOn_(p).indexOf('nutrition') !== -1;
  if (String(kind).indexOf('tagihan-') === 0) return _planOn_(p).indexOf('finance') !== -1;   // pengingat tagihan ke klien: Pro 30 ke atas
  return true;
}

var PLAN_ENDED_DAYS = 30;   // pita "Paket sekarang Free" tampil sampai sekian hari setelah paket berakhir

/** Murni: selisih hari a → b (yyyy-MM-dd). Tanggal rusak = 9999. */
function _planDayDiff_(a, b) {
  var ok = /^\d{4}-\d{2}-\d{2}$/;
  if (!ok.test(String(a)) || !ok.test(String(b))) return 9999;
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
}

/**
 * Murni: paket baru dari HQ turun ke Free (masa coba lewat atau langganan lewat tenggang). HQ hanya mengirim
 * {tier:'free'}; tanggal berakhirnya diambil dari paket lama di sini, supaya panel bisa memberi tahu coach.
 * @return {{kind:'trial'|'bill', at:string}|null}
 */
function _planEndedOf_(old, clean, today) {
  if (!clean || clean.tier !== 'free' || clean.trialUntil) return null;
  if (!old) return null;
  if (old.tier === 'free' && !old.trialUntil) return old.ended || null;   // masih Free: tanda lama tetap
  if (old.trialUntil && String(old.trialUntil) < today) return { kind: 'trial', at: String(old.trialUntil) };
  if (old.trialUntil) return null;   // masa coba diakhiri lebih awal oleh pengelola: tanpa pita
  if (old.bill && old.bill.due && old.bill.cycle !== 'lifetime' && String(old.bill.due) < today) return { kind: 'bill', at: String(old.bill.due) };
  return null;
}

/** Murni: batas klien paket `next` lebih longgar daripada `now` (0 = tanpa batas)? */
function _planWider_(now, next) { return now > 0 && (!next || next > now); }
/**
 * Batas klien turun → `drop` {at, max}: sejak kapan coach harus memilih (PilihKlien.gs). HQ mengirim paket yang sama
 * berulang kali: tanda lama tetap. old = paket sebelumnya, sudah lewat _planTrial_.
 */
function _planDropOf_(old, clean, today) {
  var max = _planLimit_(clean, 'clients'), was = _planLimit_(old, 'clients');
  if (!max) return null;
  if (old && old.drop && old.drop.max === max) return old.drop;
  if (was && max >= was) return null;
  return { at: clean.enforceFrom && clean.enforceFrom > today ? clean.enforceFrom : today, max: max };
}

/** Untuk bootstrap panel dan portal: null = tanpa batas. */
function _planInfo_(withUsage) {
  var p = _plan_();
  if (!p) return null;
  var out = { tier: p.tier, name: PLAN_TIERS[p.tier].name, on: _planOn_(p), enforced: _planEnforced_(p),
    enforceFrom: String(p.enforceFrom || ''), upgradeWa: String(p.upgradeWa || '') };
  if (p.custom && p.custom.name && p.tier !== 'free') { out.name = String(p.custom.name); out.custom = true; }
  if (p.trialUntil) out.trialUntil = String(p.trialUntil);   // T-3180: masih masa coba sampai tanggal ini
  if (p.trialEnded) out.trialEnded = String(p.trialEnded);   // masa coba selesai, sekarang paket `tier`
  // Pengingat bayar di panel: jatuh tempo paket berbayar, dan paket yang baru saja berakhir (≤ PLAN_ENDED_DAYS hari).
  if (!p.trialUntil && p.tier !== 'free' && p.bill && p.bill.due && p.bill.cycle !== 'lifetime') out.due = String(p.bill.due);
  var ended = p.ended || (p.trialEnded ? { kind: 'trial', at: String(p.trialEnded) } : null);
  if (ended && p.tier === 'free' && _planDayDiff_(ended.at, _todayWib_()) <= PLAN_ENDED_DAYS) out.ended = { kind: ended.kind, at: String(ended.at) };
  if (withUsage) {
    out.clients = { used: _planActiveCount_(), max: _planLimit_(p, 'clients') };
    out.coaches = { used: _activeCoaches_().length, max: _planLimit_(p, 'coaches') };
  }
  return out;
}

/**
 * Simpan paket coach ini (dipanggil XNK HQ). plan = null / {tier:'gratis'} menghapus batas.
 * @param {string} secret HUB_SECRET spreadsheet ini
 * @param {{tier:string, features?:string[], add?:string[], off?:string[], limits?:{clients?:number, coaches?:number},
 *   enforceFrom?:string, upgradeWa?:string, trialUntil?:string, after?:string, pay?:Object, bill?:Object}} plan
 */
function hubPlan(secret, plan) {
  _hubAuth_(secret);
  var props = PropertiesService.getScriptProperties();
  _planMemo_ = null;
  if (!plan || plan.tier === 'gratis' || !plan.tier) {
    _pickRelease_();   // tanpa batas: klien yang ditahan karena paket aktif lagi
    props.deleteProperty('XNK_PLAN');
    _bumpMember_('*');   // portal dan halaman klien dihitung ulang dengan fitur baru
    return { plan: null };
  }
  if (!PLAN_TIERS[plan.tier]) throw new Error('Paket tidak dikenal.');
  var feats = function (a) {
    if (a == null) return undefined;
    if (!Array.isArray(a)) throw new Error('Daftar fitur tidak valid.');
    return a.map(String).filter(function (f) { return PLAN_FEATURES.indexOf(f) !== -1; });
  };
  var num = function (v) { return v == null || v === '' ? undefined : Math.max(0, Math.min(10000, Math.floor(Number(v) || 0))); };
  var limits = plan.limits || {};
  var clean = { tier: plan.tier };
  if (plan.features != null) clean.features = feats(plan.features);
  if (plan.add) clean.add = feats(plan.add);
  if (plan.off) clean.off = feats(plan.off);
  var l = { clients: num(limits.clients), coaches: num(limits.coaches) };
  if (l.clients != null || l.coaches != null) clean.limits = JSON.parse(JSON.stringify(l));
  if (plan.enforceFrom) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(plan.enforceFrom))) throw new Error('Tanggal tidak valid.');
    clean.enforceFrom = String(plan.enforceFrom);
  }
  if (plan.trialUntil) {   // T-3180: masa coba sampai tanggal ini (WIB), lalu paket `after` (bawaan free)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(plan.trialUntil))) throw new Error('Tanggal tidak valid.');
    clean.trialUntil = String(plan.trialUntil);
    if (plan.after != null && !PLAN_TIERS[plan.after]) throw new Error('Paket tidak dikenal.');
    clean.after = plan.after || 'free';
  }
  var wa = String(plan.upgradeWa || '').replace(/\D/g, '');
  if (wa) clean.upgradeWa = wa.slice(0, 15);
  var pay = _planPayClean_(plan.pay), bill = _planBillClean_(plan.bill);   // T-3176: info bayar dan tagihan untuk panel
  if (pay) clean.pay = pay;
  if (bill) clean.bill = bill;
  // Paket custom dari HQ: namanya untuk panel, dan coach bisa memperpanjang paket itu sendiri (Zan 2026-12-17).
  if (plan.custom && typeof plan.custom === 'object') {
    var cn = String(plan.custom.name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40);
    clean.custom = { name: cn || 'Custom' };
  }
  var old = null;
  try { old = JSON.parse(props.getProperty('XNK_PLAN') || 'null'); } catch (e) { old = null; }
  var ended = _planEndedOf_(old, clean, _todayWib_());
  if (ended) clean.ended = ended;
  // D74: batas turun = coach memilih; batas naik = semua yang ditahan karena paket aktif lagi (masih lebih = pilih ulang).
  // Dilepas sebelum paket disimpan: bila gagal di tengah, kiriman HQ berikutnya mengulang.
  var today = _todayWib_(), eff = _planTrial_(old && PLAN_TIERS[old.tier] ? old : null), max = _planLimit_(clean, 'clients');
  var drop = _planDropOf_(eff, clean, today);
  if (_planWider_(_planLimit_(eff, 'clients'), max)) {
    _pickRelease_();
    drop = max ? { at: today, max: max } : null;
  }
  if (drop) clean.drop = drop;
  props.setProperty('XNK_PLAN', JSON.stringify(clean));
  _planMemo_ = null;
  _bumpMember_('*');
  return { plan: _planInfo_(true) };
}

// ── Pengingat bayar paket lewat push (Zan 2026-12-17: pita + push + email) ──────────────────────────────────────────
// Sekali sehari dari runPushTick (mulai 09:00 WIB). Jatuh tempo: H-7, H-1, hari H. Masa coba: H-3 dan H-1. Turun ke Free:
// sekali, sehari sesudahnya. Tidak dikirim saat bukti bayar sedang menunggu konfirmasi. Grup push coach `paket`.
var PLAN_REMIND_DUE = [7, 1, 0];
var PLAN_REMIND_TRIAL = [3, 1];

/** Murni: pesan pengingat untuk hari ini, atau null. info = _planInfo_(). */
function _planRemindOf_(info, today) {
  if (!info) return null;
  var name = info.name || 'Anda';
  var when = function (n) { return n === 0 ? 'hari ini' : n === 1 ? 'besok' : n + ' hari lagi'; };
  if (info.trialUntil) {
    var t = _planDayDiff_(today, info.trialUntil);
    if (PLAN_REMIND_TRIAL.indexOf(t) === -1) return null;
    return { key: 'trial|' + info.trialUntil + '|' + t, title: 'Masa coba ' + name + ' selesai ' + when(t),
      body: 'Setelah itu paket pindah ke Free. Bayar supaya fitur ' + name + ' tetap ada.' };
  }
  if (info.due) {
    var d = _planDayDiff_(today, info.due);
    if (PLAN_REMIND_DUE.indexOf(d) === -1) return null;
    return { key: 'due|' + info.due + '|' + d, title: 'Paket ' + name + ' jatuh tempo ' + when(d),
      body: 'Bayar dari panel supaya paket tidak terputus.' };
  }
  if (info.ended && info.ended.at && _planDayDiff_(info.ended.at, today) >= 1) {
    return { key: 'ended|' + info.ended.at, title: 'Paket sekarang Free',
      body: info.ended.kind === 'trial' ? 'Masa coba sudah selesai. Data tetap aman; bayar untuk memakai fitur Pro lagi.'
        : 'Langganan lewat jatuh tempo. Data tetap aman; bayar untuk mengembalikan fitur berbayar.' };
  }
  return null;
}

/** Dari runPushTick. Hanya coach hub (_planInfo_ null di produksi). @return {string} kunci yang dikirim, '' = tidak ada. */
function runPlanRemindJob_(today) {
  var info = _planInfo_(false);
  var m = _planRemindOf_(info, today);
  if (!m) return '';
  var r = typeof _planPayReq_ === 'function' ? _planPayReq_() : null;
  if (r && r.status === 'menunggu') return '';
  var pd = _pickDone_();
  if (info.ended && (_pickInfo_() || (pd && pd.by !== 'cukup'))) return '';   // coach sudah diberi tahu lewat push pilih klien (PilihKlien.gs)
  if (_alreadySent_('paket-ingat', m.key, '*')) return '';
  _pushEvent_({ target: 'admin', kind: 'paket', slot: m.key, title: m.title, body: m.body, url: '/?buka=paket', at: 0, urgent: false, quiet: true, tag: 'paket-ingat' });
  _logReminder_('paket-ingat', m.key, '*', 'ok');
  return m.key;
}
