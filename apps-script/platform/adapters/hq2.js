// New XNK HQ, wave 1 (docs/platform/HQ2.md): the server for the new /adminxnk on xnkcoach.id. Same engine route as the
// old dashboard (…/xnk-engine/hq, {fn, args} → {ok, data}, same owner PIN and session token); functions named hq*
// are answered here, the old pusat* ones by adapters/hq.js. Data lives in the hq_* tables (adapters/hq.sql).
//
// What is new: coach list and detail with numbers from the database, plans with a one-off custom plan, free access with
// an end action chosen each time, per-coach discount and promo codes (they stack: coach discount first, then the code on
// what is left, never below Rp 0), trial edit, referrals, payments, banner, change log, capacity, nonaktif (coach panel
// read-only, clients keep working) and a "tell the coach" switch on each save (email now; push through o.notifyPush).
//
// Sending to the coach stays in one place: after a change here, legacy.syncCoach(slug) runs the old HQ's plan and
// read-only push, which reads the same tables through rules() below. So the old and the new HQ never disagree.
// Runs in Node (tests) and Deno (engine). No client data is read or written: numbers and the coach's own account only.
'use strict';

const LOCK = 7177;   // same advisory lock as adapters/hq.js
const WIB = 7 * 3600 * 1000;
const DAILY_HOUR = 6;
const PAID = ['starter', 'pro30', 'pro', 'studio'];
const TIERS_ALL = ['free', 'starter', 'pro30', 'pro', 'studio'];
const INVITE_REASON = 'Bonus undangan';   // hq_perks.reason of a Pro month earned by an invite
const METHODS = ['transfer', 'qris', 'tunai'];
const CODE_RE = /^[A-Z0-9-]{3,20}$/;
const INACTIVE_NOTE = 'Akun dinonaktifkan oleh XNK. Klien tetap bisa memakai aplikasi.';

// Built-in WhatsApp templates (Zan, 25 Dec 2026: "Coach" + "saya", friendly and polite, opened with wa.me and sent by the
// owner). The page fills {…} per coach; a line with a value the coach does not have is left out. {kabar} is typed by hand.
const CHAT_TPL = [
  { key: 'halo', name: 'Selamat datang', text: 'Halo Coach {nama}, saya Zan dari XNK.\nTerima kasih sudah bergabung.\nPanelnya ada di {alamat}\nKalau butuh bantuan memasukkan klien pertama, kabari saya ya.' },
  { key: 'trial', name: 'Trial atau gratis habis', text: 'Halo Coach {nama}, saya Zan dari XNK.\nAkses {paket} gratisnya selesai {tanggal}.\nKalau ingin lanjut, paketnya bisa dipilih di panel: Pengaturan → Akun.\nKalau ada yang ingin ditanyakan, kabari saya ya.' },
  { key: 'tempo', name: 'Jatuh tempo', text: 'Halo Coach {nama}, saya Zan dari XNK.\nPaket {paket} jatuh tempo {tanggal}, {jumlah}.\nBayarnya bisa lewat panel: Pengaturan → Akun.\nTerima kasih ya.' },
  { key: 'telat', name: 'Telat bayar', text: 'Halo Coach {nama}, saya Zan dari XNK.\nPaket {paket} sudah lewat jatuh tempo {tanggal}, {jumlah}.\nKalau sudah transfer, buktinya bisa dikirim lewat panel: Pengaturan → Akun.\nKalau ada kendala, kabari saya ya.' },
  { key: 'sepi', name: 'Lama tidak aktif', text: 'Halo Coach {nama}, saya Zan dari XNK.\nBagaimana pengalaman memakai XNK sejauh ini?\nKalau ada yang membingungkan atau kurang pas, ceritakan ke saya ya. Saya bantu.' },
  { key: 'penuh', name: 'Klien penuh', text: 'Halo Coach {nama}, saya Zan dari XNK.\nKlien aktifnya sudah {klien} dari {batas} di paket {paket}.\nSupaya klien baru bisa masuk, paketnya bisa dinaikkan di panel: Pengaturan → Akun.' },
  { key: 'siap', name: 'Siap bayar', text: 'Halo Coach {nama}, saya Zan dari XNK.\nSudah ada {klien} klien dan {sesi} sesi selesai di XNK. Senang melihatnya.\nKalau ingin menambah klien, paketnya bisa dipilih di panel: Pengaturan → Akun.\nKalau mau, saya bantu pilih paket yang pas ya.' },
  { key: 'sesi', name: 'Belum ada sesi', text: 'Halo Coach {nama}, saya Zan dari XNK.\nKliennya sudah masuk ya.\nLangkah berikutnya: buat jadwal, lalu tekan Selesai setelah latihan.\nKalau mau, saya temani sesi pertamanya.' },
  { key: 'kabar', name: 'Kabar aplikasi', text: 'Halo Coach {nama}, saya Zan dari XNK.\nAda yang baru di aplikasi: {kabar}\nSilakan dicoba, lalu kabari saya pendapatnya ya.' },
];
// Chat builder (T-4210, no AI): sentences the owner can switch on in the chat sheet. One shows only when this coach has
// every value in it.
const CHAT_BITS = [
  { key: 'angka', name: 'Angka pemakaian', text: 'Di XNK sudah ada {klien} klien dan {sesi} sesi selesai.' },
  { key: 'fitur', name: 'Fitur yang belum dicoba', text: 'Ada {fitur} yang mungkin belum sempat dicoba.' },
  { key: 'harga', name: 'Paket berikutnya', text: 'Paket {saran} {harga} per bulan, {isi}.' },
  { key: 'diskon', name: 'Diskon', text: 'Untuk Coach ada diskon {diskon}.' },
  { key: 'undang', name: 'Ajak coach lain', text: 'Kalau ada coach lain yang ikut berlangganan lewat link ini, Coach dapat 1 bulan gratis: {undangan}' },
  { key: 'panduan', name: 'Panduan', text: 'Panduan singkatnya ada di https://xnkcoach.id/bantuan/' },
  { key: 'telepon', name: 'Tawarkan telepon', text: 'Kalau lebih enak lewat telepon, kabari jam yang pas ya.' },
];
// Features on the coach page and the panel calls that prove their use. Only calls a tap makes: pages the panel loads
// ahead by itself (getFinancePage, getSettingsBundle, getClientBundle) prove nothing.
const USE_FEATURES = [
  ['Jadwal', ['addSchedule', 'addRecurringSchedule', 'updateScheduleData', 'completeSession']],
  ['Catat latihan', ['saveWorkoutLog', 'importHevyWorkouts']],
  ['Program', ['saveMemberProgram', 'applyProgramTemplate', 'applyXnkTemplate', 'regenerateProgram']],
  ['Ukuran & tes', ['saveMemberMeasurement', 'saveAssessment', 'saveFitnessTests']],
  ['Catatan sesi', ['saveSessionNote']],
  ['Gizi', ['saveClientNutrition', 'logClientFood', 'saveFoodFeedback', 'decideNutritionAdvice']],
  ['Keuangan', ['savePayment', 'saveManualBill', 'bulkFinanceBills', 'saveExpense', 'saveBillAdjust', 'getBillDetail', 'exportFinanceCsv', 'decidePayClaim']],
  ['Laporan klien', ['getMemberReport', 'getMemberBaseline']],
  ['Poster', ['getPosterData', 'getPosterSlots']],
  ['Info & tips', ['saveContent']],
];

// T-4200 (docs/hq/README.md): the steps of a coach, what the owner does next, and the short summaries. Fixed rules, no AI.
const FOLLOW = { quietDays: 7, emptyDays: 3, trialDays: 3, restDays: 7, dueDays: 7, noSesDays: 7, laterDays: 7 };
const START = { clients: 3, sessions: 3 };
/** Order of "Hari ini", top first. */
const NEXT = ['bukti', 'telat', 'siap', 'penuh', 'trial', 'gratis', 'ikuti', 'kosong', 'sesi', 'sepi', 'tempo'];
const NO_LATER = ['bukti'];                                   // money that waits cannot be put away
const RESTS = ['siap', 'penuh', 'kosong', 'sesi', 'sepi'];    // quiet for a week after a chat, or while a follow-up day is set
const STEPS = ['daftar', 'klien', 'mulai', 'bayar'];
const stepOf = (p) => (p.paying ? 'bayar' : p.clients >= START.clients && p.sessions >= START.sessions ? 'mulai' : p.clients > 0 || p.sessions > 0 ? 'klien' : 'daftar');
/**
 * Two or three short sentences about one coach. p = {step, clients, sessions, week, before}; act = activity();
 * quiet = days without the panel (null = unknown).
 */
function coachSummary(p, act, quiet) {
  const out = [], needC = Math.max(0, START.clients - p.clients), needS = Math.max(0, START.sessions - p.sessions);
  if (!p.clients && !p.sessions) out.push('Belum ada klien.');
  else if (p.step === 'klien') out.push('Untuk mulai kurang ' + [needC ? needC + ' klien' : '', needS ? needS + ' sesi selesai' : ''].filter(Boolean).join(' dan ') + '.');
  if (p.sessions) {
    out.push(!p.week ? 'Tidak ada sesi selesai dalam 7 hari.' : p.week + ' sesi dalam 7 hari, ' + (p.week > p.before ? 'naik dari ' + p.before : p.week < p.before ? 'turun dari ' + p.before : 'sama seperti minggu lalu') + '.');
  }
  if (quiet != null && quiet >= FOLLOW.quietDays) out.push('Panel tidak dibuka ' + quiet + ' hari.');
  else if (act) {
    const used = act.use.filter(u => u.days).sort((a, b) => b.days - a.days).slice(0, 2).map(u => u.name);
    if (used.length) out.push('Paling sering: ' + used.join(', ') + '.');
  }
  return out.slice(0, 3);
}
const CHAT_FIELDS = ['nama', 'paket', 'tanggal', 'jumlah', 'klien', 'batas', 'alamat', 'kabar', 'sesi'];

/** WhatsApp digits for wa.me, or '' when it is not a number. */
function waDigits(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1); else if (d.startsWith('8') && !/^\s*\+/.test(String(v))) d = '62' + d;
  return /^[1-9]\d{8,14}$/.test(d) ? d : '';
}
/** The person to greet: the active coach the account calls "me" (COACH_SELF_ID), else the first active one. */
function pickPerson(rows, self) {
  const head = (rows[0] && rows[0].cells) || [], at = n => head.indexOf(n);
  const list = rows.slice(1).map(r => ({ id: r.cells[at('ID')], name: String(r.cells[at('Nama Coach')] || ''), wa: waDigits(r.cells[at('No WA')]), on: String(r.cells[at('Status Aktif')]).toLowerCase() !== 'false' })).filter(x => x.on && x.name);
  return list.filter(x => x.id === self)[0] || list[0] || null;
}

// ── Pure rules: shared with adapters/hq.js (what the coach gets, what a bill costs) ─────────────────────────────────

function rules(P) {
  const perkRow = r => ({
    id: Number(r.id), tier: r.tier || '', until: r.until || '', after: r.after || 'free', afterTier: r.after_tier || '',
    discKind: r.disc_kind || '', discValue: Number(r.disc_value) || 0, bills: r.bills == null ? null : Number(r.bills),
    reason: r.reason || '', notify: r.notify === true, at: new Date(r.created_at).toISOString(),
  });
  const useRow = r => ({
    id: Number(r.id), code: r.code, at: new Date(r.at).toISOString(), kind: r.kind, value: Number(r.value) || 0,
    bills: r.bills == null ? null : Number(r.bills), plans: Array.isArray(r.plans) ? r.plans : [],
  });
  const freeOf = ctx => { const f = ctx.perks && ctx.perks.free; return f && (!f.until || ctx.today <= f.until) ? f : null; };
  const applied = (src, pays) => (pays || []).filter(p => p.kind === 'langganan' && String(p.disc || '').split(',').indexOf(src) !== -1).length;
  const cutOf = (kind, value, price) => Math.min(price, kind === 'pct' ? Math.round(price * Math.min(100, value) / 100) : value);
  const customWant = (c) => {
    const coaches = Math.max(1, Number(c.coaches) || 1);
    return { tier: coaches > 1 ? 'studio' : 'pro', features: (c.features || []).slice(), limits: { clients: Math.max(0, Number(c.clients) || 0), coaches } };
  };
  const tierWant = (tier, plan) => (tier === 'custom' && plan && plan.custom ? customWant(plan.custom) : { tier });
  const extra = (w, ctx) => { if (ctx.pay) w.pay = ctx.pay; if (ctx.wa) w.upgradeWa = ctx.wa; return w; };

  /** The open discount and promo code for the next subscription bill of this coach (tier = billed plan). */
  function discounts(ctx) {
    const s = ctx.sub, pays = s.pay || [], out = [];
    const d = ctx.perks && ctx.perks.discount;
    if (d && d.discKind && (d.bills == null || applied('perk:' + d.id, pays) < d.bills)) out.push({ src: 'perk:' + d.id, kind: d.discKind, value: d.discValue, from: 'coach' });
    const tier = s.tier === 'lain' ? 'custom' : s.tier;
    const uses = (ctx.uses || []).filter(u => u.kind !== 'months' && (!u.plans.length || u.plans.indexOf(tier) !== -1) &&
      (u.bills == null || applied('code:' + u.id, pays) < u.bills));
    if (uses.length) { const u = uses[uses.length - 1]; out.push({ src: 'code:' + u.id, kind: u.kind, value: u.value, from: 'code', code: u.code }); }
    return out;
  }
  /** Price of a subscription bill: coach discount first, then the promo code on what is left (Zan, 16 Dec). */
  function bill(ctx, base) {
    let price = Math.max(0, Math.floor(Number(base) || 0));
    const normal = price, parts = [];
    discounts(ctx).forEach((x) => { const cut = cutOf(x.kind, x.value, price); price -= cut; parts.push(Object.assign({ cut }, x)); });
    return { normal, price: Math.max(0, price), parts, src: parts.map(x => x.src).join(',') };
  }
  /** Free access or a custom plan change what the coach gets; null = the old rules apply. */
  function planOverride(ctx) {
    const s = ctx.sub, plan = ctx.plan || {}, f = freeOf(ctx);
    if (f) {
      const w = extra(tierWant(f.tier, plan), ctx);
      if (f.until) {
        // The coach drops by itself on the next day if HQ is late; the daily tick then sends the real plan.
        const post = s.tier === 'lain' && plan.custom ? customWant(plan.custom).tier : s.tier;
        w.trialUntil = f.until; w.after = P.PUSAT_PLAN_TIER[post] ? post : 'free';
        if (s.plan === 'bulanan' && s.due) w.bill = { cycle: s.cycle, due: s.due, price: bill(ctx, s.price).price };
      }
      w.free = { until: f.until };
      return w;
    }
    if (s.tier === 'lain' && plan.custom) {
      const st = P.subStatus_(s, ctx.today);
      if (st.state === 'turun') return extra({ tier: 'free' }, ctx);
      const w = extra(customWant(plan.custom), ctx);
      w.custom = { name: String(plan.custom.name || 'Custom').slice(0, 40) };   // the panel can renew this plan (Zan 2026-12-17)
      if (s.plan === 'bulanan' && s.due) w.bill = { cycle: s.cycle, due: s.due, price: s.price };
      else if (s.plan === 'sekali') w.bill = { cycle: 'lifetime', due: '', price: s.price };
      return w;
    }
    return null;
  }
  /** Nonaktif = coach panel read-only (clients keep working); free access = never read-only by date. */
  function roOverride(ctx) {
    if (ctx.inactive) return { on: true, note: INACTIVE_NOTE, left: false, panel: true };
    if (freeOf(ctx) && ctx.sub.ro !== 'on') return { on: false, note: '', left: false };
    return null;
  }
  /** No due-date email while nonaktif or while free access covers the due day. */
  function quietBill(ctx) {
    const f = freeOf(ctx);
    return !!ctx.inactive || !!(f && (!f.until || f.until >= ctx.sub.due));
  }
  return { perkRow, useRow, freeOf, applied, discounts, bill, planOverride, roOverride, quietBill, customWant };
}

// ── Server ──────────────────────────────────────────────────────────────────────────────────────────────────────────

function createHq2(o) {
  const sql = o.sql, P = o.pure, R = rules(P);
  const legacy = o.legacy;                    // createHq() instance: call, syncCoach, payReqs
  const now = o.now || (() => Date.now());
  const mail = o.mail || null;                // {send({to, subject, text})}
  const notifyPush = o.notifyPush || null;    // async (slug, {title, body}) → bool (wave 3)
  const addCoach = o.addCoach || null;        // async ({slug, name, email}) → {slug, pin}
  const measure = o.measure || null;          // async () → {nums:{db, storage, calls, egress}, coaches}
  const limits = o.limits || null;            // {db, storage, calls, egress}
  const rebuildApp = o.rebuildApp || null;
  const health = o.health || null;            // adapters/health.js (T-3552)
  const appUrl = (o.appUrl || 'https://app.xnkcoach.id').replace(/\/+$/, '');

  const iso = t => new Date(t == null ? now() : t).toISOString();
  const today = () => new Date(now() + WIB).toISOString().slice(0, 10);
  const OWNER = o.ownerTenant || 'xnk';       // the owner's own coach account: not a customer
  const errMsg = e => String(e && e.message ? e.message : e);
  const bad = m => new Error(m);
  const rp = n => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
  const txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const int = (v, what, min, max) => {
    const t = String(v == null ? '' : v).replace(/[.\s]/g, '').trim();
    const n = Number(t);
    if (t === '' || !isFinite(n) || Math.floor(n) !== n || n < min || n > max) throw bad(what + ' harus bilangan bulat ' + min + '–' + max + '.');
    return n;
  };
  const tierName = (t, custom) => t === 'custom' || t === 'lain' ? (custom && custom.name) || 'Custom' : t === 'gratis' ? 'Komplimen' : ((P.PUSAT_TIERS[t] || {}).name || t);

  // ── Auth: the same session token as pusatLogin (hq_settings SESSION_SECRET) ─────────────────────────────────────
  const enc = new TextEncoder();
  const b64u = buf => { let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  async function hmac(key, s) {
    const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(s)));
  }
  function eq(a, b) { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < a.length && i < b.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
  async function requireOwner(token) {
    const r = await sql`select value from hq_settings where key = 'SESSION_SECRET'`;
    const key = r.length ? String(r[0].value) : '';
    const parts = String(token || '').split('.'), exp = Number(parts[0]);
    if (key.length < 32 || parts.length !== 2 || !exp || exp < now() || !eq(parts[1], await hmac(key, parts[0]))) throw new Error('AUTH: Sesi berakhir. Masuk lagi.');
  }
  /** Lost phone or laptop: a new signing key ends every login of XNK HQ and XNK Konten at once (both read it per call). */
  async function hqLogoutAll(token) {
    await requireOwner(token);
    const a = new Uint8Array(32); crypto.getRandomValues(a);
    await locked(async (tx) => { await tx`update hq_settings set value = ${tx.json(Array.from(a, x => x.toString(16).padStart(2, '0')).join(''))} where key = 'SESSION_SECRET'`; });
    await log('', 'Keluar di semua perangkat');
    return { out: true };
  }
  async function locked(fn) { return sql.begin(async (tx) => { await tx`select pg_advisory_xact_lock(${LOCK})`; return fn(tx); }); }
  const has = async (tx, t) => (await tx`select to_regclass(${t}) is not null as ok`)[0].ok;

  // ── Snapshot: everything HQ shows (a handful of coaches), read once per call ──────────────────────────────────
  async function snapshot(tx) {
    tx = tx || sql;
    const X = { coaches: {}, order: [] };
    for (const r of await tx`select * from hq_coaches order by registered_at, slug`) {
      X.coaches[r.slug] = { slug: r.slug, exec: r.exec, at: iso(r.registered_at), source: r.source || '', inactive: r.inactive === true, hidden: r.hidden === true,
        out: r.out_state || null, status: r.status || null, sub: null, plan: {}, pays: [], perks: {}, uses: [], tenant: null, last: '', quiet: null, notes: [], chatAt: '', chat: null, rows: null, work: null, refs: [], ref: null };
      X.order.push(r.slug);
    }
    const C = s => X.coaches[s];
    for (const r of await tx`select * from hq_subs`) {
      if (!C(r.slug)) continue;
      C(r.slug).sub = { tier: P.PUSAT_TIER_KEYS.indexOf(r.tier) !== -1 ? r.tier : 'gratis', cycle: P.PUSAT_CYCLES.indexOf(r.cycle) !== -1 ? r.cycle : 'bulanan',
        price: Number(r.price) || 0, due: P.validDate_(r.due) ? r.due : '', email: r.email || '', ro: r.ro || 'auto', trial: P.validDate_(r.trial) ? r.trial : '', pay: [],
        cur: r.cur === 'USD' ? 'USD' : 'IDR' };   // Phase AM: dollar coaches are counted apart (Zan 24 Dec: no conversion)
    }
    for (const r of await tx`select * from hq_plans`) if (C(r.slug)) C(r.slug).plan = { custom: r.custom || null, limits: r.limits || null, pushed: r.pushed || null, add: r.add_f || [], off: r.off_f || [] };
    for (const r of await tx`select * from hq_payments order by slug, id`) {
      if (!C(r.slug)) continue;
      C(r.slug).pays.push({ at: r.at, date: r.date, amount: Number(r.amount) || 0, kind: r.kind, due: r.due, next: r.next, note: r.note, method: r.method || '', code: r.code || '', disc: r.disc_src || '', cur: r.cur === 'USD' ? 'USD' : 'IDR' });
    }
    for (const r of await tx`select * from hq_perks where ended_at = '' order by id`) if (C(r.slug)) C(r.slug).perks[r.kind] = R.perkRow(r);
    for (const r of await tx`select u.id, u.slug, u.at, u.code, u.by, c.kind, c.value, c.bills, c.plans from hq_code_uses u join hq_codes c on c.code = u.code order by u.id`) {
      if (C(r.slug)) C(r.slug).uses.push(Object.assign(R.useRow(r), { by: r.by }));
    }
    for (const r of await tx`select * from hq_referrals order by signed_at`) {
      const x = { invited: r.invited, inviter: r.inviter, signed: iso(r.signed_at), paid: r.paid_at, rewarded: r.rewarded_at };
      if (C(r.inviter)) C(r.inviter).refs.push(x);
      if (C(r.invited)) C(r.invited).ref = x;
    }
    if (await has(tx, 'tenants')) {
      for (const r of await tx`select tenant_id, brand, email, wa, created_at, blocked from tenants`) {
        if (C(r.tenant_id)) C(r.tenant_id).tenant = { brand: r.brand, email: r.email, wa: r.wa, at: iso(r.created_at), blocked: r.blocked === true };
      }
    }
    // Last real use of the panel. Not tenant_state.updated_at: background jobs write there too, so everybody looked active.
    if (await has(tx, 'hq_use')) {
      for (const r of await tx`select slug, max(last_at) as at from hq_use where fn <> '~klien' group by slug`) if (C(r.slug)) C(r.slug).last = iso(r.at);
      // Days without use. A coach never seen counts from the later of sign-up and the day counting started.
      const from = (await tx`select min(day) as d from hq_use`)[0].d;
      X.order.forEach((slug) => {
        const c = C(slug), start = c.last || (from ? new Date(Math.max(Date.parse(from + 'T00:00:00+07:00'), Date.parse((c.tenant && c.tenant.at) || c.at) || 0)).toISOString() : '');
        c.quiet = start ? Math.max(0, Math.floor((now() - Date.parse(start)) / 864e5)) : null;
      });
    }
    if (await has(tx, 'hq_notes')) {
      for (const r of await tx`select id, slug, text, follow, done, created_at from hq_notes order by id desc`) if (C(r.slug)) C(r.slug).notes.push({ id: Number(r.id), text: r.text, follow: r.follow, done: r.done, at: iso(r.created_at) });
      for (const r of await tx`select slug, max(at) as at from hq_log where what like 'Chat WhatsApp:%' group by slug`) if (C(r.slug)) C(r.slug).chatAt = iso(r.at);
    }
    // The coach's own contact for the chat button: name and WhatsApp from their coach profile, and the panel address.
    if (await has(tx, 'sheet_rows')) {
      const by = {}, prop = {};
      for (const r of await tx`select tenant_id, row_no, cells from sheet_rows where sheet = 'Coaches' order by tenant_id, row_no`) (by[r.tenant_id] = by[r.tenant_id] || []).push(r);
      if (await has(tx, 'props')) for (const r of await tx`select tenant_id, key, value from props where key in ('COACH_SELF_ID', 'PANEL_URL', 'SITE_URL')`) (prop[r.tenant_id] = prop[r.tenant_id] || {})[r.key] = String(r.value);
      X.order.forEach((slug) => {
        const c = C(slug), p = prop[slug] || {}, me = by[slug] ? pickPerson(by[slug], p.COACH_SELF_ID) : null;
        const own = p.SITE_URL && !/^https:\/\/app\.xnkcoach\.id\//.test(p.SITE_URL) ? p.SITE_URL : '';
        c.chat = { name: me ? me.name : '', wa: (me && me.wa) || waDigits(c.tenant && c.tenant.wa), url: p.PANEL_URL || own || 'https://coach.xnkcoach.id/' + slug + '/' };
      });
    }
    // Steps (T-4200): totals and days per coach from their own sheets. Counts only: no client name or ID leaves the query.
    // make_date(…, 1) + (day − 1) never fails on a typed date like 31/2.
    if (await has(tx, 'sheet_rows')) {
      const t = today();
      for (const r of await tx`with s as (select tenant_id, ((cells->>4)::timestamptz at time zone 'Asia/Jakarta')::date as d from sheet_rows
            where tenant_id = any(${X.order}) and sheet = 'Schedules' and row_no > 1 and cells->>7 = 'completed' and cells->>4 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z$')
          select tenant_id, count(*)::int as n, count(*) filter (where d > ${t}::date - 7 and d <= ${t}::date)::int as week,
            count(*) filter (where d > ${t}::date - 14 and d <= ${t}::date - 7)::int as before, (array_agg(d order by d))[${START.sessions}::int]::text as third
          from s group by tenant_id`) C(r.tenant_id).work = { n: r.n, week: r.week, before: r.before, third: r.third || '', first: '', thirdC: '' };
      for (const r of await tx`with m as (select tenant_id, regexp_match(cells->>4, '^([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})') as a from sheet_rows
            where tenant_id = any(${X.order}) and sheet = 'MemberData' and row_no > 1 and coalesce(cells->>0, '') <> ''),
          d as (select tenant_id, make_date(greatest(a[3]::int, 1), least(greatest(a[2]::int, 1), 12), 1) + (least(greatest(a[1]::int, 1), 31) - 1) as d from m where a is not null)
          select tenant_id, min(d)::text as first, (array_agg(d order by d))[${START.clients}::int]::text as third from d group by tenant_id`) {
        const c = C(r.tenant_id); c.work = Object.assign(c.work || { n: 0, week: 0, before: 0, third: '' }, { first: r.first || '', thirdC: r.third || '' });
      }
    }
    if (await has(tx, 'sheet_meta')) {
      for (const r of await tx`select tenant_id, n_rows from sheet_meta where sheet = 'MemberData'`) if (C(r.tenant_id)) C(r.tenant_id).rows = Math.max(0, Number(r.n_rows) - 1);
    }
    X.order.forEach((s) => { const c = C(s); if (!c.sub) c.sub = { tier: 'gratis', cycle: 'bulanan', price: 0, due: '', email: '', ro: 'auto', trial: '', pay: [] }; c.sub.pay = c.pays; c.sub.plan = P.planOf_(c.sub.tier, c.sub.cycle); });
    return X;
  }
  const ctxOf = c => ({ today: today(), sub: c.sub, plan: c.plan, perks: c.perks, uses: c.uses, inactive: c.inactive });

  function tierPrice(c, tier, cycle) {
    if (tier === 'lain' || tier === 'custom') return c.plan.custom ? Number(c.plan.custom.price) || 0 : 0;
    const row = P.PUSAT_TIERS[tier];
    if (!row || row[cycle] == null) return 0;
    const lim = tier === 'studio' ? ((c.plan.limits || {}).coaches || 0) : 0;
    return row[cycle] + (lim > 5 ? (lim - 5) * P.PUSAT_EXTRA_COACH * P.PUSAT_CYCLE_X[cycle] : 0);
  }
  const trialOn = c => !!(c.sub.trial && today() <= c.sub.trial && c.sub.tier === 'free');
  /** What a paying invite gives this coach (D77): 'bill' = a month on the paid period, 'pro' = a month of Pro (no paid
   *  plan, Zan 24 Dec 2026), '' = nothing to give (lifetime, complimentary, free forever). */
  function rewardOf(c) {
    const f = R.freeOf(ctxOf(c));
    if (c.out || (f && !f.until)) return '';
    if (c.sub.plan === 'bulanan' && c.sub.due) return 'bill';
    return c.sub.tier === 'free' ? 'pro' : '';
  }
  const inviteOf = c => ({ link: 'https://xnkcoach.id/daftar?ajak=' + c.slug, invited: c.refs.length, paid: c.refs.filter(x => x.paid).length,
    free: c.refs.filter(x => x.rewarded).length, reward: rewardOf(c) });

  // ── Views ───────────────────────────────────────────────────────────────────────────────────────────────────────

  function row(c) {
    const s = c.sub, st = P.subStatus_(s, today()), f = R.freeOf(ctxOf(c)), d = c.perks.discount || null, tr = trialOn(c);
    const usage = c.plan.pushed && c.plan.pushed.usage && c.plan.pushed.usage.clients;
    const tierLim = s.tier === 'lain' && c.plan.custom ? Number(c.plan.custom.clients) || 0 : (P.PUSAT_PLAN_TIER[tr ? 'pro' : s.tier] || {}).clients || 0;
    const clients = { used: usage && usage.used != null ? usage.used : c.rows, max: usage && usage.max != null ? usage.max : (c.plan.limits && c.plan.limits.clients != null ? c.plan.limits.clients : tierLim) };
    const b = R.bill(ctxOf(c), s.price);
    const paid = s.plan !== 'gratis' && s.price > 0;
    let tag = 'aktif';
    if (c.out) tag = 'keluar';
    else if (c.inactive) tag = 'nonaktif';
    else if (f) tag = 'gratis';
    else if (tr) tag = 'trial';
    else if (st.state === 'tenggang' || st.state === 'turun') tag = 'telat';
    else if (clients.max > 0 && clients.used != null && clients.used >= clients.max) tag = 'penuh';
    else if (s.tier === 'free') tag = 'free';
    else if (s.tier === 'gratis') tag = 'komplimen';
    const groups = [];
    if (!c.out) {
      if (c.inactive) groups.push('nonaktif');
      if (f || s.tier === 'gratis') groups.push('gratis');
      else if (tr) groups.push('trial');
      else if (s.tier === 'free') groups.push('free');
      else if (paid) groups.push('bayar');
      if (d || b.parts.length) groups.push('diskon');
      if (st.state === 'tenggang' || st.state === 'turun') groups.push('telat');
    }
    const w = c.work || {}, path = { clients: c.rows || 0, sessions: w.n || 0, week: w.week || 0, before: w.before || 0, first: w.first || '',
      started: w.third && w.thirdC ? (w.third > w.thirdC ? w.third : w.thirdC) : '' };
    path.step = c.out || c.slug === OWNER ? '' : stepOf({ paying: groups.indexOf('bayar') !== -1 && !c.inactive, clients: path.clients, sessions: path.sessions });
    return {
      path, reward: rewardOf(c),
      slug: c.slug, name: (c.tenant && c.tenant.brand) || c.slug, email: s.email || (c.tenant && c.tenant.email) || '', source: c.source,
      panel: appUrl + '/' + c.slug + '/', tier: s.tier, plan: tr ? 'Pro trial' : tierName(s.tier, c.plan.custom), cycle: s.cycle, price: s.price, bill: b.price,
      due: s.due, state: st.state, days: st.days, trial: tr ? s.trial : '', free: f ? { tier: f.tier, name: tierName(f.tier, c.plan.custom), until: f.until, after: f.after, afterTier: f.afterTier } : null,
      discount: d ? { kind: d.discKind, value: d.discValue, bills: d.bills, left: d.bills == null ? null : Math.max(0, d.bills - R.applied('perk:' + d.id, c.pays)) } : null,
      clients, last: c.last, quiet: c.quiet, since: (c.tenant && c.tenant.at) || c.at, inactive: c.inactive, hidden: c.hidden, out: !!c.out, tag, groups,
      cur: s.cur || 'IDR', chat: c.chat,
    };
  }
  function coachView(X, slug, logRows) {
    const c = X.coaches[slug];
    const r = row(c), b = R.bill(ctxOf(c), c.sub.price);
    return Object.assign(r, {
      custom: c.plan.custom || null, limits: c.plan.limits || null, features: c.plan.custom ? c.plan.custom.features : null,
      billParts: b.parts.map(x => ({ from: x.from, code: x.code || '', kind: x.kind, value: x.value, cut: x.cut })),
      pays: c.pays.slice().reverse().slice(0, 20).map(p => ({ at: p.at, date: p.date, amount: p.amount, kind: p.kind, note: p.note, method: p.method, code: p.code })),
      codes: c.uses.map(u => ({ code: u.code, kind: u.kind, value: u.value, at: u.at, by: u.by, left: u.kind === 'months' || u.bills == null ? null : Math.max(0, u.bills - R.applied('code:' + u.id, c.pays)) })),
      invite: Object.assign(inviteOf(c), { list: c.refs.map(x => ({ slug: x.invited, signed: x.signed, paid: x.paid, rewarded: x.rewarded })) }),
      notes: c.notes.slice(0, 30),
      invitedBy: c.ref ? c.ref.inviter : '',
      next: nexts(X, [r], X.waiting || [], true)[0] || null,
      synced: c.plan.pushed ? { at: c.plan.pushed.at || '', error: c.plan.pushed.error || '' } : null,
      log: logRows || [],
    });
  }
  async function viewOf(X, slug) { X.waiting = await proofs(); return coachView(X, slug, await logOf(slug)); }
  async function logOf(slug, limit) {
    const rows = slug ? await sql`select * from hq_log where slug = ${slug} order by id desc limit ${limit || 30}` : await sql`select * from hq_log order by id desc limit ${limit || 50}`;
    return rows.map(r => ({ at: iso(r.at), slug: r.slug, what: r.what, by: r.by, notified: r.notified === true }));
  }

  function codeView(r, uses) {
    const n = uses.filter(u => u.code === r.code).length;
    return { code: r.code, kind: r.kind, value: Number(r.value), bills: r.bills == null ? null : Number(r.bills), maxUses: r.max_uses == null ? null : Number(r.max_uses),
      plans: r.plans || [], until: r.until || '', on: r.is_on === true && (!r.until || today() <= r.until), uses: n };
  }
  async function codesAll() {
    const uses = await sql`select code, slug from hq_code_uses`;
    return (await sql`select * from hq_codes order by created_at desc`).map(r => codeView(r, uses));
  }
  async function bannersOn() {
    return (await sql`select * from hq_banners where is_on order by id desc`).filter(b => !b.until || today() <= b.until)
      .map(b => ({ id: Number(b.id), text: b.text, target: b.target, until: b.until, at: iso(b.created_at) }));
  }

  async function capacity() {
    if (!measure || !limits) return null;
    try {
      const m = await measure();
      const L = { db: 'Database', storage: 'Storage', calls: 'Panggilan fungsi', egress: 'Data keluar' };
      return Object.keys(L).map(k => ({ key: k, name: L[k], used: Number(m.nums[k]) || 0, limit: limits[k], pct: Math.round((Number(m.nums[k]) || 0) / limits[k] * 1000) / 10 }));
    } catch (e) { return { error: errMsg(e).slice(0, 120) }; }
  }

  function money(X) {
    const t = today(), month = t.slice(0, 7), last = P.addMonths_(month + '-01', -1).slice(0, 7);
    const out = { month, monthIn: 0, lastMonth: 0, next30: 0, payments: [], due: [], usd: { monthIn: 0, lastMonth: 0, next30: 0 } };
    X.order.forEach((slug) => {
      const c = X.coaches[slug], name = (c.tenant && c.tenant.brand) || slug;
      c.pays.forEach((p) => {
        const d = P.validDate_(p.date) ? p.date : String(p.at).slice(0, 10);
        const T = p.cur === 'USD' ? out.usd : out;
        if (d.slice(0, 7) === month) T.monthIn += p.amount;
        if (d.slice(0, 7) === last) T.lastMonth += p.amount;
        out.payments.push({ slug, name, at: p.at, date: d, amount: p.amount, kind: p.kind, method: p.method, note: p.note, code: p.code, cur: p.cur });
      });
      if (c.out || c.inactive) return;
      const s = c.sub, f = R.freeOf(ctxOf(c));
      if (s.plan === 'bulanan' && s.due && !(f && (!f.until || f.until >= s.due))) {
        const usd = s.cur === 'USD', days = P.dayDiff_(t, s.due), amount = usd ? s.price : R.bill(ctxOf(c), s.price).price;   // rupiah discounts only
        if (days <= 30) { out.due.push({ slug, name, kind: 'tagihan', date: s.due, days, amount, cur: s.cur, plan: tierName(s.tier, c.plan.custom), cycle: s.cycle }); if (days >= 0) (usd ? out.usd : out).next30 += amount; }
      }
      if (trialOn(c)) out.due.push({ slug, name, kind: 'trial', date: s.trial, days: P.dayDiff_(t, s.trial), amount: 0 });
      if (f && f.until && P.dayDiff_(t, f.until) <= 30) out.due.push({ slug, name, kind: 'gratis', date: f.until, days: P.dayDiff_(t, f.until), amount: 0 });
    });
    out.payments.sort((a, b) => (a.date + a.at < b.date + b.at ? 1 : -1));
    out.payments = out.payments.slice(0, 60);
    out.due.sort((a, b) => a.days - b.days);
    return out;
  }

  /**
   * Uang → Grafik (T-3672): 12 months of payments, bills that fall in the next calendar month, monthly value per plan
   * now, and who stopped paying. Dollars are kept apart. Late coaches are left out of next month and of the plans.
   */
  function moneyStats(X) {
    const t = today(), first = t.slice(0, 8) + '01', next = P.addMonths_(first, 1).slice(0, 7);
    const months = [], at = {};
    for (let i = 11; i >= 0; i--) { const m = P.addMonths_(first, -i).slice(0, 7); at[m] = { m, in: 0, usd: 0 }; months.push(at[m]); }
    const out = { months, next: { month: next, in: 0, usd: 0, n: 0 }, plans: [], stopped: [] }, plans = {};
    X.order.forEach((slug) => {
      const c = X.coaches[slug], s = c.sub, name = (c.tenant && c.tenant.brand) || slug;
      const paid = c.pays.map(p => ({ d: P.validDate_(p.date) ? p.date : String(p.at).slice(0, 10), p }));
      paid.forEach(({ d, p }) => { const M = at[d.slice(0, 7)]; if (M) M[p.cur === 'USD' ? 'usd' : 'in'] += p.amount; });
      const subs = paid.filter(x => x.p.kind === 'langganan' && x.p.amount > 0).map(x => x.d).sort();
      const gone = !!(c.out || c.inactive), f = R.freeOf(ctxOf(c)), usd = s.cur === 'USD';
      const billed = s.plan === 'bulanan' && s.price > 0 && !!s.due, late = billed ? P.dayDiff_(s.due, t) : 0;
      const free = d => !!f && (!f.until || f.until >= d);
      if (free(t)) return;                                               // given free access: neither income nor lost
      if (gone || (billed ? late > P.PUSAT_SUB_GRACE_DAYS : s.plan === 'gratis')) {
        if (subs.length || (billed && !gone)) out.stopped.push({ slug, name, last: subs.length ? subs[subs.length - 1] : '', since: billed && !gone ? s.due : '', amount: s.price, cur: s.cur });
        return;
      }
      if (!billed || late > 0) return;
      const price = usd ? s.price : R.bill(ctxOf(c), s.price).price, step = s.cycle === 'tahunan' ? 12 : 1;
      let d = s.due;
      for (let i = 1; d.slice(0, 7) < next; i++) d = P.addMonths_(s.due, step * i);
      if (d.slice(0, 7) === next && !free(d)) { out.next[usd ? 'usd' : 'in'] += price; out.next.n++; }
      const label = tierName(s.tier, c.plan.custom), k = label + '|' + s.cur, g = plans[k] || (plans[k] = { name: label, cur: s.cur, n: 0, month: 0 });
      g.n++; g.month += price / step;
    });
    out.plans = Object.keys(plans).map(k => Object.assign(plans[k], { month: Math.round(plans[k].month) }))
      .sort((a, b) => (a.cur === b.cur ? b.month - a.month : a.cur === 'IDR' ? -1 : 1));
    out.stopped.sort((a, b) => ((a.since || a.last) < (b.since || b.last) ? 1 : -1));
    return out;
  }

  async function proofs() {
    if (!legacy || !legacy.payReqs) return [];
    try { return await legacy.payReqs(); } catch (e) { return []; }
  }

  function growth(X) {
    const t = Date.parse(today() + 'T00:00:00Z') - WIB, week = 7 * 864e5, weeks = [0, 0, 0, 0, 0, 0, 0, 0];
    let active = 0, paid = 0;
    X.order.forEach((slug) => {
      const c = X.coaches[slug];
      if (c.out) return;
      const since = Date.parse((c.tenant && c.tenant.at) || c.at), ago = Math.floor((t + 864e5 - since) / week);
      if (ago >= 0 && ago < 8) weeks[7 - ago]++;
      if (c.last && now() - Date.parse(c.last) < 7 * 864e5) active++;
      if (c.source === 'signup' && c.sub.plan !== 'gratis' && c.sub.price > 0 && c.pays.some(p => p.amount > 0)) paid++;
    });
    const refs = X.order.reduce((n, s) => n + X.coaches[s].refs.length, 0);
    return { weeks, thisWeek: weeks[7], active, freeToPaid: paid, viaInvite: refs };
  }

  const dShort = d => { const p = String(d || '').split('-'); return p.length === 3 ? Number(p[2]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][Number(p[1]) - 1] : ''; };
  const cash = (n, cur) => (cur === 'USD' ? '$' + (Number(n) % 100 ? (n / 100).toFixed(2) : n / 100) : rp(n));
  const inDays = d => (d < 0 ? '' : d === 0 ? 'hari ini' : d === 1 ? 'besok' : d + ' hari lagi');

  /**
   * "Hari ini" (T-4200): one line per coach, the most important one of NEXT; more = how many others apply.
   * all = the coach page: show it even while the coach rests after a chat or was put away ("Nanti").
   */
  function nexts(X, rows, waiting, all) {
    const t = today(), out = [], later = X.later || {};
    rows.forEach((r) => {
      const c = X.coaches[r.slug], s = c.sub, p = r.path, found = {};
      if (r.out) return;
      const add = (kind, why, x) => { if (!found[kind]) found[kind] = Object.assign({ kind, slug: r.slug, name: r.name, why }, x); };
      const pf = waiting.filter(x => x.slug === r.slug)[0];
      if (pf) add('bukti', 'Bukti bayar ' + cash(pf.amount, pf.cur) + ' · ' + tierName(pf.tier, c.plan.custom), { id: pf.id, tier: pf.tier, cycle: pf.cycle, amount: pf.amount, cur: pf.cur });
      const open = c.notes.filter(n => n.follow && !n.done), due = open.filter(n => n.follow <= t).sort((a, b) => (a.follow < b.follow ? -1 : 1))[0];
      if (due) add('ikuti', due.text, { id: due.id, text: due.text, follow: due.follow, days: P.dayDiff_(t, due.follow) });
      if (!r.inactive && r.slug !== OWNER) {
        const f = R.freeOf(ctxOf(c)), freeOver = d => !!f && (!f.until || f.until >= d);
        if (s.plan === 'bulanan' && s.due && !freeOver(s.due)) {
          const d = P.dayDiff_(t, s.due), money = cash(s.cur === 'USD' ? s.price : r.bill, s.cur);
          if (d < 0) add('telat', 'Telat ' + (-d) + ' hari · ' + money, { days: d, date: s.due });
          else if (d <= FOLLOW.dueDays) add('tempo', 'Jatuh tempo ' + dShort(s.due) + ' · ' + money, { days: d, date: s.due });
        }
        const rest = !all && (open.length > 0 || !!(c.chatAt && now() - Date.parse(c.chatAt) < FOLLOW.restDays * 864e5));
        const soft = (kind, why, x) => { if (!rest) add(kind, why, x); };
        const full = r.clients.max > 0 && r.clients.used != null && r.clients.used >= r.clients.max;
        if (p.step === 'mulai' && s.tier === 'free' && !f) soft('siap', p.clients + ' klien, ' + p.sessions + ' sesi' + (r.trial ? ' · trial sampai ' + dShort(r.trial) : full ? ' · klien penuh' : '') + '. Siap bayar', {});
        if (full) soft('penuh', 'Klien penuh ' + r.clients.used + '/' + r.clients.max + ' · ' + r.plan, {});
        const ends = (kind, what, date) => { const d = P.dayDiff_(t, date); if (d >= 0 && d <= FOLLOW.trialDays) add(kind, what + ' habis ' + dShort(date) + ' · ' + inDays(d), { days: d, date }); };
        if (r.trial) ends('trial', 'Trial', r.trial);
        if (f && f.until) ends('gratis', 'Akses gratis', f.until);
        const age = Math.floor((now() - Date.parse(r.since)) / 864e5), sinceFirst = p.first ? P.dayDiff_(p.first, t) : age;
        if (!p.clients && !p.sessions && age >= FOLLOW.emptyDays) soft('kosong', 'Belum ada klien · daftar ' + age + ' hari lalu', { age });
        if (p.clients > 0 && !p.sessions && Math.min(age, sinceFirst) >= FOLLOW.noSesDays) soft('sesi', p.clients + ' klien, belum ada sesi selesai', { age: sinceFirst });
        if (r.quiet != null && r.quiet >= FOLLOW.quietDays) soft('sepi', r.quiet + ' hari tidak membuka panel', { quiet: r.quiet });
      }
      let list = NEXT.filter(k => found[k]);
      // "Nanti" hides that reason and everything less important, never something more important that comes up later.
      const L = later[r.slug];
      if (!all && L && L.until > t && NEXT.indexOf(L.kind) !== -1) list = list.filter(k => NO_LATER.indexOf(k) !== -1 || NEXT.indexOf(k) < NEXT.indexOf(L.kind));
      if (list.length) out.push(Object.assign(found[list[0]], { more: list.length - 1 }));
    });
    const big = x => (x.kind === 'telat' ? -x.days : x.kind === 'trial' || x.kind === 'gratis' || x.kind === 'tempo' || x.kind === 'ikuti' ? -x.days : x.quiet || x.age || 0);
    return out.sort((a, b) => NEXT.indexOf(a.kind) - NEXT.indexOf(b.kind) || big(b) - big(a));
  }
  async function laterGet() { const v = await setGet('LATER'); return v && typeof v === 'object' ? v : {}; }
  /** "Nanti": put this coach's line away for a week. */
  async function hqLater(token, slug, kind) {
    await requireOwner(token);
    slug = await need(sql, slug, true);
    if (NEXT.indexOf(kind) === -1 || NO_LATER.indexOf(kind) !== -1) throw bad('Baris ini tidak bisa ditunda.');
    const t = today(), until = P.addDays_(t, FOLLOW.laterDays);
    await locked(async (tx) => {
      const r = await tx`select value from hq_settings where key = 'LATER'`, v = r.length && r[0].value && typeof r[0].value === 'object' ? r[0].value : {}, keep = {};
      Object.keys(v).forEach((k) => { if (v[k].until > t) keep[k] = v[k]; });
      keep[slug] = { kind, until };
      await tx`insert into hq_settings (key, value) values ('LATER', ${tx.json(keep)}) on conflict (key) do update set value = excluded.value`;
    });
    return { until };
  }
  /** The last 7 days over all coaches (T-4210, fixed rules): numbers and coach names only. */
  function weekReview(X, rows, todo) {
    const t = today(), from = P.addDays_(t, -6), mine = rows.filter(r => !r.out && r.slug !== OWNER), who = r => ({ slug: r.slug, name: r.name });
    const wib = x => new Date(Date.parse(x) + WIB).toISOString().slice(0, 10), fresh = d => !!d && d >= from && d <= t;
    return {
      sessions: mine.reduce((n, r) => n + r.path.week, 0), before: mine.reduce((n, r) => n + r.path.before, 0),
      new: mine.filter(r => fresh(wib(r.since))).map(who),
      started: mine.filter(r => fresh(r.path.started)).map(who),
      paid: mine.filter(r => X.coaches[r.slug].pays.some(p => p.amount > 0 && fresh(P.validDate_(p.date) ? p.date : String(p.at).slice(0, 10)))).map(who),
      quiet: mine.filter(r => r.quiet != null && r.quiet >= FOLLOW.quietDays && r.quiet < FOLLOW.quietDays * 2).map(who),
      first: todo.length ? { slug: todo[0].slug, name: todo[0].name, why: todo[0].why } : null,
    };
  }

  async function home() {
    const X = await snapshot(), rows = X.order.map(s => row(X.coaches[s])), M = money(X), waiting = await proofs();
    const count = g => rows.filter(r => r.groups.indexOf(g) !== -1).length;
    X.later = await laterGet();
    const todo = nexts(X, rows, waiting, false), week = weekReview(X, rows, todo), path = {};
    STEPS.forEach((k) => { path[k] = rows.filter(r => r.path.step === k).length; });
    const cap = await capacity();
    if (pay) {
      const un = await pay.unmatched().catch(() => []);
      if (un.length) todo.unshift({ kind: 'uang', slug: '', name: 'Uang masuk', why: un.length === 1 ? rp(un[0]) + ' belum cocok. Dari coach siapa?' : un.length + ' pembayaran belum cocok', more: 0 });
    }
    if (health) {
      const sick = await health.problems(cap);
      if (sick.length) todo.unshift({ kind: 'sehat', slug: '', name: 'Kesehatan', why: sick[0].text, n: sick.length, text: sick[0].text, more: sick.length - 1 });
    }
    return {
      today: today(), counts: { all: rows.filter(r => !r.out).length, bayar: count('bayar'), trial: count('trial'), free: count('free'), gratis: count('gratis'), diskon: count('diskon'), telat: count('telat'), nonaktif: count('nonaktif') },
      money: { month: M.month, in: M.monthIn, lastMonth: M.lastMonth, next30: M.next30, waiting: waiting.filter(p => p.cur !== 'USD').reduce((n, p) => n + (Number(p.amount) || 0), 0), waitingN: waiting.length,
        usd: { in: M.usd.monthIn, lastMonth: M.usd.lastMonth, next30: M.usd.next30, waiting: waiting.filter(p => p.cur === 'USD').reduce((n, p) => n + (Number(p.amount) || 0), 0) } },
      todo, path, week, growth: growth(X), capacity: cap, payments: M.payments.slice(0, 5), codes: (await codesAll()).slice(0, 5), banners: await bannersOn(),
    };
  }

  // ── After a change: log, send to the coach, tell the coach ─────────────────────────────────────────────────────

  async function tell(X, slug, subject, text) {
    const c = X.coaches[slug];
    if (!c) return false;
    let ok = false;
    const to = c.sub.email || (c.tenant && c.tenant.email) || '';
    if (mail && to) {
      try { await mail.send({ to, subject: 'XNK: ' + subject, text: 'Halo ' + ((c.tenant && c.tenant.brand) || slug) + ',\n\n' + text + '\n\nPanel: ' + appUrl + '/' + slug + '/\n\nXNK' }); ok = true; } catch (e) { /* logged as not told */ }
    }
    if (notifyPush) { try { if (await notifyPush(slug, { title: subject, body: text })) ok = true; } catch (e) { /* email may have worked */ } }
    return ok;
  }
  async function log(slug, what, by, notified) {
    await sql`insert into hq_log (slug, what, by, notified) values (${slug || ''}, ${txt(what, 200)}, ${by || 'owner'}, ${!!notified})`;
  }
  async function sync(slug, force) {
    if (!legacy || !legacy.syncCoach) return '';
    try {
      const r = await legacy.syncCoach(slug, force);
      const errs = r ? [r.ro, r.plan].filter(x => x && x !== 'ok') : [];
      return errs.length ? 'Tersimpan, tetapi coach belum menerimanya: ' + errs.join(' · ') + ' (dicoba lagi besok pagi).' : '';
    } catch (e) { return 'Tersimpan, tetapi coach belum menerimanya: ' + errMsg(e).slice(0, 120) + ' (dicoba lagi besok pagi).'; }
  }
  /** Common end of every coach change: send, tell (when asked), log, answer the fresh coach view. */
  async function done(slug, what, notify, msg, opt) {
    const notice = opt && opt.noSync ? '' : await sync(slug);
    const X = await snapshot();
    const told = notify === true && msg ? await tell(X, slug, msg[0], msg[1]) : false;
    await log(slug, what, 'owner', told);
    const out = { coach: await viewOf(X, slug), notified: told };
    if (notice) out.notice = notice;
    if (notify === true && !told) out.notice = (out.notice ? out.notice + ' ' : '') + 'Coach belum diberi tahu (email belum diatur).';
    return out;
  }
  async function need(tx, slug, allowOut) {
    slug = String(slug || '');
    const r = await tx`select slug, out_state from hq_coaches where slug = ${slug}`;
    if (!r.length) throw bad('Coach tidak terdaftar.');
    if (!allowOut && r[0].out_state) throw bad('Coach ini sudah keluar. Tekan "Aktifkan lagi" dulu.');
    return slug;
  }
  async function subGet(tx, slug) {
    const X = await snapshot(tx);
    return X.coaches[slug];
  }
  async function subWrite(tx, slug, s) {
    await tx`insert into hq_subs (slug, tier, cycle, price, due, email, trial) values (${slug}, ${s.tier}, ${s.cycle}, ${s.price}, ${s.due || ''}, ${s.email || ''}, ${s.trial || ''})
      on conflict (slug) do update set tier = excluded.tier, cycle = excluded.cycle, price = excluded.price, due = excluded.due, email = excluded.email, trial = excluded.trial`;
  }
  function tierIn(t, what, extra) {
    if (TIERS_ALL.indexOf(t) === -1 && (extra || []).indexOf(t) === -1) throw bad('Pilih ' + (what || 'paket') + ': Free, Starter, Pro 30, Pro Unlimited, Studio' + ((extra || []).indexOf('custom') !== -1 ? ' atau Custom' : '') + '.');
    return t;
  }
  function customClean(d) {
    d = d && typeof d === 'object' ? d : {};
    const name = txt(d.name, 40);
    if (!name) throw bad('Isi nama paket custom.');
    const feats = Array.isArray(d.features) ? d.features.map(String) : [];
    feats.forEach((f) => { if (P.PUSAT_PLAN_FEATURES.indexOf(f) === -1) throw bad('Fitur tidak dikenal: ' + f); });
    if (feats.indexOf('financeBasic') === -1) feats.push('financeBasic');
    return { name, clients: int(d.clients, 'Batas klien', 0, 10000), coaches: int(d.coaches == null ? 1 : d.coaches, 'Batas coach', 1, 100), price: int(d.price, 'Harga', 0, 100000000), features: feats };
  }
  const cycleIn = c => { if (['bulanan', 'tahunan', 'lifetime'].indexOf(c) === -1) throw bad('Pilih siklus: bulanan, tahunan, atau lifetime.'); return c; };
  const dateIn = (d, what) => { d = String(d || '').trim(); if (!P.validDate_(d)) throw bad((what || 'Tanggal') + ' tidak valid.'); return d; };

  // ── Coaches ─────────────────────────────────────────────────────────────────────────────────────────────────────

  async function hqCoaches(token) {
    await requireOwner(token);
    const X = await snapshot();
    return { coaches: X.order.map(s => row(X.coaches[s])), chat: await chatAll(), bits: CHAT_BITS };
  }

  // ── Chat with coaches (T-3670): templates only; the page opens wa.me and the owner sends ────────────────────────
  async function chatAll() {
    const mine = {};
    for (const r of await sql`select key, name, text from hq_chat_templates order by updated_at`) mine[r.key] = { key: r.key, name: r.name, text: r.text };
    const own = Object.keys(mine).filter(k => !CHAT_TPL.some(t => t.key === k)).map(k => Object.assign(mine[k], { own: true }));
    return CHAT_TPL.map(t => (mine[t.key] ? Object.assign(mine[t.key], { changed: true }) : t)).concat(own);
  }
  async function hqChatSave(token, data) {
    await requireOwner(token);
    data = data && typeof data === 'object' ? data : {};
    const name = txt(data.name, 40), text = String(data.text == null ? '' : data.text).replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim();
    let key = String(data.key || '');
    if (!name) throw bad('Isi nama template.');
    if (!text) throw bad('Isi pesan.');
    if (text.length > 1000) throw bad('Pesan paling banyak 1.000 huruf.');
    const odd = (text.match(/\{[^{}]*\}/g) || []).filter(x => CHAT_FIELDS.indexOf(x.slice(1, -1)) === -1);
    if (odd.length) throw bad('Isian ' + odd[0] + ' tidak dikenal.');
    if (!key) {
      if ((await sql`select count(*)::int as n from hq_chat_templates`)[0].n >= 40) throw bad('Template sudah terlalu banyak.');
      const a = new Uint32Array(2); crypto.getRandomValues(a);
      key = 'x' + a[0].toString(36) + a[1].toString(36);
    } else if (!CHAT_TPL.some(t => t.key === key) && !(await sql`select 1 from hq_chat_templates where key = ${key}`).length) throw bad('Template tidak ditemukan.');
    await sql`insert into hq_chat_templates (key, name, text) values (${key}, ${name}, ${text}) on conflict (key) do update set name = excluded.name, text = excluded.text`;
    return { chat: await chatAll() };
  }
  /** An own template is deleted; a changed built-in one goes back to its first text. */
  async function hqChatDelete(token, key) {
    await requireOwner(token);
    await sql`delete from hq_chat_templates where key = ${String(key || '')}`;
    return { chat: await chatAll() };
  }
  /** WhatsApp was opened for this coach (nobody knows if it was sent). Kept in the coach's history. */
  async function hqChatLog(token, slug, name) {
    await requireOwner(token);
    slug = await need(sql, slug, true);
    await log(slug, 'Chat WhatsApp: ' + (txt(name, 40) || 'tulis sendiri'), 'owner', false);
    return { ok: true };
  }
  // ── Private notes per coach, with an optional follow-up day (never shown to the coach) ──────────────────────────
  async function hqNoteSave(token, slug, data) {
    await requireOwner(token);
    slug = await need(sql, slug, true);
    data = data && typeof data === 'object' ? data : {};
    const text = String(data.text == null ? '' : data.text).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim(), follow = data.follow ? dateIn(data.follow, 'Tanggal') : '';
    if (!text) throw bad('Isi catatan.');
    if (text.length > 1000) throw bad('Catatan paling banyak 1.000 huruf.');
    if (data.id) {
      const r = await sql`update hq_notes set text = ${text}, follow = ${follow}, done = (done and follow = ${follow}) where id = ${Number(data.id) || 0} and slug = ${slug} returning id`;
      if (!r.length) throw bad('Catatan tidak ditemukan.');
    } else await sql`insert into hq_notes (slug, text, follow) values (${slug}, ${text}, ${follow})`;
    return { coach: await hqCoach(token, slug) };
  }
  async function hqNoteDone(token, slug, id) {
    await requireOwner(token);
    await sql`update hq_notes set done = true where id = ${Number(id) || 0} and slug = ${String(slug || '')}`;
    return { coach: await hqCoach(token, slug) };
  }
  async function hqNoteDelete(token, slug, id) {
    await requireOwner(token);
    await sql`delete from hq_notes where id = ${Number(id) || 0} and slug = ${String(slug || '')}`;
    return { coach: await hqCoach(token, slug) };
  }
  /**
   * Pemakaian on the coach page (T-3673): numbers only, never a client's name or ID. Eight 7-day blocks ending today
   * (WIB) from the coach's own sheets, and on how many of the last 30 days each feature was used (hq_use).
   */
  async function activity(slug) {
    const t = today(), from = P.addDays_(t, -55);
    const rows = await sql`with x as (
        select cells->>1 as who, ((cells->>4)::timestamptz at time zone 'Asia/Jakarta')::date as d, 1 as ses from sheet_rows
          where tenant_id = ${slug} and sheet = 'Schedules' and row_no > 1 and cells->>7 = 'completed' and cells->>4 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z$'
        union all
        select distinct cells->>1, (cells->>2)::date, 0 from sheet_rows
          where tenant_id = ${slug} and sheet = 'WorkoutLog' and row_no > 1 and coalesce(cells->>0, '') <> '' and cells->>2 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
      select (d - ${from}::date) / 7 as w, sum(ses)::int as ses, count(*) filter (where ses = 0)::int as lat, count(distinct who)::int as klien
      from x where d between ${from}::date and ${t}::date group by 1`;
    const weeks = [0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ from: P.addDays_(from, i * 7), ses: 0, lat: 0, klien: 0 }));
    rows.forEach(r => Object.assign(weeks[Number(r.w)], { ses: r.ses, lat: r.lat, klien: r.klien }));
    const use = await sql`select fn, day from hq_use where slug = ${slug} and day >= ${P.addDays_(t, -29)}`;
    const since = (await sql`select min(day) as d from hq_use`)[0].d || '';
    return { weeks, since: since > P.addDays_(t, -29) ? since : '', use: USE_FEATURES.map(([name, fns]) => ({ name, days: new Set(use.filter(u => fns.includes(u.fn)).map(u => u.day)).size })) };
  }
  async function hqCoach(token, slug) {
    await requireOwner(token);
    const X = await snapshot();
    if (!X.coaches[slug]) throw bad('Coach tidak terdaftar.');
    const act = await activity(slug), v = await viewOf(X, slug);
    return Object.assign(v, { act, sum: coachSummary(v.path, act, v.quiet) });
  }

  async function hqCoachAdd(token, data, notify) {
    await requireOwner(token);
    if (!addCoach) throw bad('Tambah coach belum tersedia di server ini.');
    data = data && typeof data === 'object' ? data : {};
    const name = txt(data.name, 60), slug = String(data.slug || '').trim().toLowerCase(), email = txt(data.email, 120).toLowerCase();
    if (!name) throw bad('Isi nama coach.');
    if (!P.PUSAT_SLUG_RE.test(slug) || /--/.test(slug)) throw bad('Alamat hanya huruf kecil, angka dan tanda minus (3–30).');
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) throw bad('Email coach tidak valid.');
    const start = String(data.start || 'trial');
    if (start !== 'trial') tierIn(start, 'paket awal');
    const made = await addCoach({ slug, name, email });   // engine tenant + HQ row (14-day Pro trial, like sign-up)
    if (start !== 'trial') {
      await locked(async (tx) => {
        const c = await subGet(tx, slug);
        const s = Object.assign({}, c.sub, { tier: start, cycle: 'bulanan', trial: '', price: start === 'free' ? 0 : tierPrice(c, start, 'bulanan'), due: start === 'free' ? '' : P.addMonths_(today(), 1) });
        await subWrite(tx, slug, s);
      });
    }
    const X = await snapshot();
    const told = await tell(X, slug, 'akun XNK Coach Anda sudah dibuat', 'Akun coach Anda sudah siap.\nAlamat: ' + appUrl + '/' + slug + '/\nPIN masuk: ' + made.pin + '\n\nGanti PIN setelah masuk (Pengaturan → Keamanan).');
    await log(slug, 'Coach dibuat (' + (start === 'trial' ? 'Pro trial 14 hari' : tierName(start)) + ')', 'owner', told);
    if (start !== 'trial') await sync(slug, true);
    const out = { coach: await viewOf(await snapshot(), slug), notified: told };
    if (!told) out.notice = 'Coach dibuat, tetapi email PIN belum terkirim. Pakai "Reset PIN" lagi nanti.';
    return out;
  }

  async function hqCoachEdit(token, slug, data) {
    await requireOwner(token);
    data = data && typeof data === 'object' ? data : {};
    const name = data.name == null ? null : txt(data.name, 60), email = data.email == null ? null : txt(data.email, 120).toLowerCase();
    if (name !== null && !name) throw bad('Isi nama coach.');
    if (email && !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) throw bad('Email coach tidak valid.');
    await locked(async (tx) => {
      slug = await need(tx, slug, true);
      const t = await has(tx, 'tenants');
      if (email !== null) {
        if (t && email && (await tx`select 1 from tenants where email = ${email} and tenant_id <> ${slug}`).length) throw bad('Email ini sudah dipakai coach lain.');
        await tx`update hq_subs set email = ${email} where slug = ${slug}`;
        if (t && email) await tx`update tenants set email = ${email} where tenant_id = ${slug}`;
      }
      if (name !== null && t) await tx`update tenants set brand = ${name} where tenant_id = ${slug}`;
    });
    return done(slug, 'Data coach diubah', false, null, { noSync: true });
  }

  async function hqHidden(token, slug, on) {
    await requireOwner(token);
    await locked(async (tx) => {
      slug = await need(tx, slug, true);
      await tx`update hq_coaches set hidden = ${on === true} where slug = ${slug}`;
      if (await has(tx, 'tenants')) await tx`update tenants set hidden = ${on === true} where tenant_id = ${slug}`;
    });
    let note = '';
    if (rebuildApp) { try { await rebuildApp(); } catch (e) { note = 'Daftar coach di xnkcoach.id diperbarui saat situs dibangun lagi.'; } }
    const out = await done(slug, on === true ? 'Disembunyikan dari cari coach' : 'Tampil lagi di cari coach', false, null, { noSync: true });
    if (note) out.notice = note;
    return out;
  }

  async function hqActive(token, slug, on, notify) {
    await requireOwner(token);
    await locked(async (tx) => { slug = await need(tx, slug); await tx`update hq_coaches set inactive = ${on !== true} where slug = ${slug}`; });
    return done(slug, on === true ? 'Akun aktif lagi' : 'Nonaktif: panel baca saja, klien tetap jalan', notify,
      on === true ? ['akun Anda aktif lagi', 'Panel coach Anda bisa dipakai seperti biasa lagi.'] : ['akun Anda dinonaktifkan', 'Panel coach Anda sekarang hanya bisa dilihat. Klien Anda tetap bisa memakai aplikasi. Hubungi XNK untuk mengaktifkan lagi.']);
  }

  async function hqExtend(token, slug, notify) {
    await requireOwner(token);
    let due = '';
    await locked(async (tx) => {
      slug = await need(tx, slug);
      const c = await subGet(tx, slug), s = c.sub;
      if (s.plan !== 'bulanan') throw bad('Perpanjang hanya untuk paket bulanan atau tahunan.');
      due = P.addMonths_(s.due && s.due > today() ? s.due : today(), s.cycle === 'tahunan' ? 12 : 1);
      await subWrite(tx, slug, Object.assign({}, s, { due }));
    });
    return done(slug, 'Diperpanjang gratis sampai ' + due, notify, ['paket Anda diperpanjang', 'Paket Anda diperpanjang tanpa biaya sampai ' + due + '.']);
  }

  async function hqResetPin(token, slug) {
    await requireOwner(token);
    const a = new Uint32Array(1); crypto.getRandomValues(a);
    const pin = String(a[0] % 1000000).padStart(6, '0');
    await sql.begin(async (tx) => {
      slug = await need(tx, slug);
      if (!(await has(tx, 'props')) || !(await tx`select 1 from tenant_state where tenant_id = ${slug}`).length) throw bad('Reset PIN hanya untuk coach di server baru.');
      // Same lock and version bump as a coach save (pg-store commitTx): every warm engine reloads the PIN.
      await tx`select pg_advisory_xact_lock(hashtext(${'xnk:' + slug}))`;
      await tx`insert into props (tenant_id, key, value) values (${slug}, 'ADMIN_PIN', ${pin}) on conflict (tenant_id, key) do update set value = excluded.value`;
      await tx`update tenant_state set version = version + 1, updated_at = now() where tenant_id = ${slug}`;
    });
    const X = await snapshot();
    const told = await tell(X, slug, 'PIN baru panel coach', 'PIN masuk panel coach Anda diganti oleh XNK.\nPIN baru: ' + pin + '\n\nGanti PIN setelah masuk (Pengaturan → Keamanan).');
    await log(slug, 'PIN direset', 'owner', told);
    const out = { coach: await viewOf(X, slug), notified: told };
    if (!told) { out.notice = 'Email ke coach belum bisa dikirim. PIN baru: ' + pin; out.pin = pin; }
    return out;
  }

  async function hqClose(token, slug, confirm) {
    await requireOwner(token);
    const r = await legacy.call('pusatLeave', token, String(slug || ''), confirm);
    await log(slug, 'Akun ditutup, data dihapus ' + r.deleteOn, 'owner', false);
    return { result: r, coach: await viewOf(await snapshot(), slug) };
  }

  // ── Plans ───────────────────────────────────────────────────────────────────────────────────────────────────────

  async function hqPlanSave(token, slug, data, notify) {
    await requireOwner(token);
    data = data && typeof data === 'object' ? data : {};
    const tier = tierIn(String(data.tier || ''), 'paket', ['custom', 'gratis']);
    const cycle = tier === 'free' || tier === 'gratis' ? 'bulanan' : cycleIn(String(data.cycle || 'bulanan'));
    const custom = tier === 'custom' ? customClean(data.custom) : null;
    let label = '';
    await locked(async (tx) => {
      slug = await need(tx, slug);
      const c = await subGet(tx, slug), s0 = c.sub;
      if (custom) c.plan.custom = custom;
      const key = tier === 'custom' ? 'lain' : tier;
      const priceRaw = String(data.price == null ? '' : data.price).trim();
      const price = key === 'free' || key === 'gratis' ? 0 : priceRaw ? int(priceRaw, 'Harga', 0, 100000000) : tierPrice(c, key, cycle);
      const pl = P.planOf_(key, cycle);
      let due = '';
      if (pl === 'bulanan') due = data.due ? dateIn(data.due, 'Jatuh tempo') : s0.plan === 'bulanan' && s0.due ? s0.due : P.addMonths_(today(), cycle === 'tahunan' ? 12 : 1);
      await subWrite(tx, slug, Object.assign({}, s0, { tier: key, cycle, price, due, trial: '' }));
      const changed = key !== s0.tier;
      // A new plan starts clean: old feature add / off and limits belonged to the old plan (Studio extra coaches stay).
      await tx`insert into hq_plans (slug, custom) values (${slug}, ${custom ? tx.json(custom) : null})
        on conflict (slug) do update set custom = excluded.custom,
          add_f = case when ${changed} then '[]'::jsonb else hq_plans.add_f end, off_f = case when ${changed} then '[]'::jsonb else hq_plans.off_f end,
          limits = case when ${changed && key !== 'studio'} then null else hq_plans.limits end,
          features = ${cycle === 'lifetime' && P.PUSAT_PLAN_TIER[key] ? tx.json(P.PUSAT_PLAN_TIER[key].features) : custom ? tx.json(custom.features) : null}`;
      label = tierName(key, custom) + (pl === 'gratis' ? '' : ' ' + cycle + ' ' + rp(price)) + (due ? ', jatuh tempo ' + due : '');
    });
    return done(slug, 'Paket: ' + label, notify, ['paket Anda diubah', 'Paket Anda sekarang: ' + label + '.']);
  }

  async function hqFreeSave(token, slug, data, notify) {
    await requireOwner(token);
    data = data && typeof data === 'object' ? data : {};
    const tier = tierIn(String(data.tier || ''), 'paket gratis', ['custom']);
    if (tier === 'free') throw bad('Akses gratis untuk paket berbayar; Free sudah gratis.');
    const months = data.until ? null : int(data.months == null ? 1 : data.months, 'Lama', 0, 36);
    const until = data.until ? dateIn(data.until, 'Tanggal akhir') : months === 0 ? '' : P.addDays_(P.addMonths_(today(), months), -1);
    if (until && until < today()) throw bad('Tanggal akhir sudah lewat.');
    const after = ['free', 'bill', 'tier'].indexOf(data.after) !== -1 ? data.after : 'free';
    const afterTier = after === 'tier' ? tierIn(String(data.afterTier || ''), 'paket sesudahnya', ['custom']) : '';
    const custom = (tier === 'custom' || afterTier === 'custom') && data.custom ? customClean(data.custom) : null;
    const reason = txt(data.reason, 120);
    let label = '';
    await locked(async (tx) => {
      slug = await need(tx, slug);
      const c = await subGet(tx, slug);
      if (custom) { c.plan.custom = custom; await tx`insert into hq_plans (slug, custom) values (${slug}, ${tx.json(custom)}) on conflict (slug) do update set custom = excluded.custom`; }
      if ((tier === 'custom' || afterTier === 'custom') && !c.plan.custom) throw bad('Atur paket custom dulu (nama, batas, harga).');
      await tx`update hq_perks set ended_at = ${today()}, end_note = 'diganti' where slug = ${slug} and kind = 'free' and ended_at = ''`;
      await tx`insert into hq_perks (slug, kind, tier, until, after, after_tier, reason, notify) values (${slug}, 'free', ${tier}, ${until}, ${until ? after : 'free'}, ${afterTier}, ${reason}, ${notify === true})`;
      // What comes after is written now, so the old HQ's daily check and the due-day emails already know it.
      if (until) {
        const post = after === 'free' ? 'free' : after === 'bill' ? tier : afterTier, key = post === 'custom' ? 'lain' : post;
        const s = Object.assign({}, c.sub, { trial: '' });
        if (key === 'free') Object.assign(s, { tier: 'free', cycle: 'bulanan', price: 0, due: '' });
        else Object.assign(s, { tier: key, cycle: s.cycle === 'tahunan' ? 'tahunan' : 'bulanan', price: tierPrice(c, key, s.cycle === 'tahunan' ? 'tahunan' : 'bulanan'), due: P.addDays_(until, 1) });
        await subWrite(tx, slug, s);
      } else await subWrite(tx, slug, Object.assign({}, c.sub, { trial: '' }));
      const then = after === 'free' ? 'lalu Free' : 'lalu ditagih ' + tierName(after === 'bill' ? tier : afterTier, c.plan.custom);
      label = tierName(tier, c.plan.custom) + (until ? ' sampai ' + until + ', ' + then : ' selamanya') + (reason ? ' (' + reason + ')' : '');
    });
    return done(slug, 'Akses gratis: ' + label, notify, ['akses gratis', 'Anda mendapat akses gratis ' + label.replace(/ \(.*\)$/, '') + '.']);
  }

  async function hqFreeStop(token, slug, notify) {
    await requireOwner(token);
    await locked(async (tx) => {
      slug = await need(tx, slug);
      const c = await subGet(tx, slug), f = c.perks.free;
      if (!f) throw bad('Coach ini tidak sedang punya akses gratis.');
      await tx`update hq_perks set ended_at = ${today()}, end_note = 'dicabut' where id = ${f.id}`;
      const s = c.sub;   // the end action takes effect today: a bill that was due after the free period is due now
      if (s.plan === 'bulanan' && s.due && s.due > today()) await subWrite(tx, slug, Object.assign({}, s, { due: today() }));
    });
    return done(slug, 'Akses gratis dicabut', notify, ['akses gratis berakhir', 'Akses gratis Anda sudah berakhir.']);
  }

  async function hqDiscSave(token, slug, data, notify) {
    await requireOwner(token);
    data = data && typeof data === 'object' ? data : {};
    const kind = data.kind === 'rp' ? 'rp' : data.kind === 'pct' ? 'pct' : '';
    if (!kind) throw bad('Pilih jenis diskon: persen atau rupiah.');
    const value = kind === 'pct' ? int(data.value, 'Persen', 1, 100) : int(data.value, 'Diskon', 1, 100000000);
    const bills = data.bills == null || data.bills === '' || data.bills === 0 ? null : int(data.bills, 'Jumlah tagihan', 1, 36);
    let label = '';
    await locked(async (tx) => {
      slug = await need(tx, slug);
      await tx`update hq_perks set ended_at = ${today()}, end_note = 'diganti' where slug = ${slug} and kind = 'discount' and ended_at = ''`;
      await tx`insert into hq_perks (slug, kind, disc_kind, disc_value, bills, notify) values (${slug}, 'discount', ${kind}, ${value}, ${bills}, ${notify === true})`;
      label = (kind === 'pct' ? value + '%' : rp(value)) + (bills ? ' · ' + bills + ' tagihan' : ' · semua tagihan');
    });
    return done(slug, 'Diskon ' + label, notify, ['diskon langganan', 'Anda mendapat diskon langganan ' + label + '.']);
  }

  async function hqDiscStop(token, slug, notify) {
    await requireOwner(token);
    await locked(async (tx) => {
      slug = await need(tx, slug);
      const r = await tx`update hq_perks set ended_at = ${today()}, end_note = 'dihapus' where slug = ${slug} and kind = 'discount' and ended_at = '' returning id`;
      if (!r.length) throw bad('Coach ini tidak punya diskon.');
    });
    return done(slug, 'Diskon dihapus', notify, ['diskon berakhir', 'Diskon langganan Anda sudah berakhir.']);
  }

  async function hqTrialSave(token, slug, data, notify) {
    await requireOwner(token);
    data = data && typeof data === 'object' ? data : {};
    let what = '', told = null;
    await locked(async (tx) => {
      slug = await need(tx, slug);
      const c = await subGet(tx, slug), s = c.sub;
      if (s.tier !== 'free' && !s.trial) throw bad('Trial hanya untuk coach di paket Free.');
      let trial;
      if (data.end === true) { trial = ''; what = 'Trial diakhiri'; told = ['trial selesai', 'Masa coba Pro Anda sudah selesai; akun pindah ke paket Free. Data Anda tetap aman.']; }
      else if (data.until) { trial = dateIn(data.until, 'Tanggal akhir trial'); if (trial < today()) throw bad('Tanggal akhir trial sudah lewat.'); }
      else { const add = int(data.add, 'Tambah hari', 1, 90); trial = P.addDays_(s.trial && s.trial >= today() ? s.trial : today(), add); what = 'Trial +' + add + ' hari'; }
      if (trial) { what = (what || 'Trial') + ' sampai ' + trial; told = ['masa coba diperpanjang', 'Masa coba Pro Anda sekarang sampai ' + trial + '.']; }
      await subWrite(tx, slug, Object.assign({}, s, { tier: 'free', cycle: 'bulanan', price: 0, due: '', trial }));
    });
    return done(slug, what, notify, told);
  }

  async function hqQuote(token, slug, tier, cycle, code) {
    await requireOwner(token);
    return quote(String(slug || ''), tier, cycle, code);
  }
  /** Price of a plan for one coach with its discount and an optional code (also for the coach's Bayar screen, wave 3). */
  async function quote(slug, tier, cycle, code, snap) {
    const X = snap || await snapshot(), c = X.coaches[slug];
    if (!c) throw bad('Coach tidak terdaftar.');
    tier = tier || (c.sub.tier === 'lain' ? 'custom' : c.sub.tier); cycle = cycle || c.sub.cycle;
    const key = tier === 'custom' ? 'lain' : tier;
    const base = tierPrice(c, key, cycle);
    const ctx = Object.assign(ctxOf(c), { sub: Object.assign({}, c.sub, { tier: key, cycle }) });
    let extraUse = null;
    if (code) {
      const k = await codeCheck(sql, c, String(code).toUpperCase(), tier);
      if (k.kind !== 'months') extraUse = { id: 0, code: k.code, kind: k.kind, value: Number(k.value), bills: null, plans: [] };
      else return { tier, cycle, normal: base, price: base, parts: [], months: Number(k.value), code: k.code };
    }
    if (extraUse) ctx.uses = c.uses.concat([extraUse]);
    const b = cycle === 'lifetime' ? { normal: base, price: base, parts: [] } : R.bill(ctx, base);
    return { tier, cycle, normal: b.normal, price: b.price, parts: b.parts.map(x => ({ from: x.from, code: x.code || '', kind: x.kind, value: x.value, cut: x.cut })) };
  }

  /**
   * Wave 3, the coach's own panel (worker bridge, `getHqInfo`): banner, prices with the coach's discount (and an optional
   * promo code) for every plan the Bayar screen lists, free access / discount in force. The invite link comes with every answer.
   * Never throws for a bad code: the answer says why (`code.ok === false`).
   */
  async function coachInfo(slug, req) {
    slug = String(slug || ''); req = req && typeof req === 'object' ? req : {};
    const X = await snapshot(), c = X.coaches[slug];
    const out = { on: true, banner: await bannerFor(slug, X) };
    if (!c) return out;
    out.invite = inviteOf(c);
    if (req.quotes !== true) return out;
    out.auto = c.sub.cur !== 'USD' && await payOn();   // T-4207: Bayar shows the QR with the amount
    const code = String(req.code || '').toUpperCase().trim();
    out.quotes = {}; out.code = null;
    let codeInfo = null, codeErr = '';
    for (const tier of PAID) {
      out.quotes[tier] = {};
      for (const cycle of ['bulanan', 'tahunan', 'lifetime']) {
        let q;
        try { q = await quote(slug, tier, cycle, code, X); if (code && !codeInfo) codeInfo = { code, kind: q.months ? 'months' : (q.parts.filter(x => x.code)[0] || {}).kind || '', months: q.months || 0, value: q.months || (q.parts.filter(x => x.code)[0] || {}).value || 0 }; }
        catch (e) { codeErr = codeErr || errMsg(e); q = await quote(slug, tier, cycle, '', X); }
        out.quotes[tier][cycle] = { normal: q.normal, price: q.price, months: q.months || 0, code: !!code && (q.months > 0 || q.parts.some(x => x.from === 'code')) };
      }
    }
    if (c.sub.tier === 'lain' && c.plan.custom) {   // custom plan: only its own cycle, at its own price (code applies)
      let q;
      try { q = await quote(slug, 'custom', c.sub.cycle, code, X); } catch (e) { q = await quote(slug, 'custom', c.sub.cycle, '', X); }
      out.quotes.custom = { [c.sub.cycle]: { normal: q.normal, price: q.price, months: q.months || 0, code: !!code && (q.months > 0 || q.parts.some(x => x.from === 'code')) } };
    }
    if (code) out.code = codeInfo ? Object.assign({ ok: true }, codeInfo) : { ok: false, code, msg: codeErr || 'Kode promo tidak dikenal.' };
    const f = R.freeOf(ctxOf(c));
    out.free = f ? { until: f.until || '', tier: f.tier } : null;
    out.discount = c.perks && c.perks.discount ? { kind: c.perks.discount.discKind, value: c.perks.discount.discValue } : null;
    return out;
  }

  // ── Payments (bookkeeping stays in adapters/hq.js; this adds method, code, log and the switch) ─────────────────

  async function hqPaySave(token, slug, data, notify) {
    await requireOwner(token);
    data = data && typeof data === 'object' ? data : {};
    slug = String(slug || '');
    const method = METHODS.indexOf(data.method) !== -1 ? data.method : '';
    let notice = '';
    if (data.at) {
      await legacy.call('pusatPayEdit', token, slug, String(data.at), { amount: data.amount, date: data.date, note: data.note, method });
      return done(slug, 'Pembayaran ' + String(data.at).slice(0, 10) + ' diubah', false, null, { noSync: true });
    }
    let code = '';
    if (data.code) { code = String(data.code).toUpperCase().trim(); await useCode(slug, code, 'owner'); }
    const ov = await legacy.call('pusatSubPay', token, slug, { kind: data.kind || 'langganan', amount: data.amount, date: data.date, note: data.note, method, code });
    if (ov && ov.notice) notice = ov.notice;
    const X = await snapshot(), p = X.coaches[slug].pays[X.coaches[slug].pays.length - 1];
    const out = await done(slug, 'Bayar ' + rp(p.amount) + ' dicatat' + (code ? ' (kode ' + code + ')' : ''), notify,
      ['pembayaran diterima', 'Pembayaran ' + rp(p.amount) + ' sudah kami terima.' + (p.next ? ' Paket aktif sampai ' + p.next + '.' : '') + ' Terima kasih.'], { noSync: true });
    if (notice) out.notice = notice + (out.notice ? ' ' + out.notice : '');
    return out;
  }
  async function hqPayDelete(token, slug, at) {
    await requireOwner(token);
    await legacy.call('pusatPayDelete', token, String(slug || ''), String(at || ''));
    return done(String(slug), 'Pembayaran ' + String(at).slice(0, 10) + ' dihapus', false);
  }
  async function hqProof(token, slug) {
    await requireOwner(token);
    return legacy.call('pusatPayProof', token, String(slug || ''));
  }
  async function hqProofDecide(token, slug, id, ok, note, notify) {
    await requireOwner(token);
    const ov = await legacy.call('pusatPayDecide', token, String(slug || ''), id, ok === true, note);
    const out = await done(String(slug), ok === true ? 'Bukti bayar dikonfirmasi' : 'Bukti bayar ditolak: ' + txt(note, 120), false, null, { noSync: true });
    if (ov && ov.notice) out.notice = ov.notice;
    return out;
  }

  // ── Promo codes ─────────────────────────────────────────────────────────────────────────────────────────────────

  async function hqCodes(token) { await requireOwner(token); return { codes: await codesAll() }; }

  async function hqCodeSave(token, data) {
    await requireOwner(token);
    data = data && typeof data === 'object' ? data : {};
    const code = String(data.code || '').toUpperCase().trim();
    if (!CODE_RE.test(code)) throw bad('Kode 3–20 huruf besar, angka atau tanda minus.');
    const kind = ['pct', 'rp', 'months'].indexOf(data.kind) !== -1 ? data.kind : '';
    if (!kind) throw bad('Pilih jenis kode: persen, rupiah, atau bulan gratis.');
    const value = kind === 'pct' ? int(data.value, 'Persen', 1, 100) : kind === 'rp' ? int(data.value, 'Potongan', 1, 100000000) : int(data.value, 'Bulan gratis', 1, 12);
    const bills = kind === 'months' || data.bills == null || data.bills === '' || data.bills === 0 ? null : int(data.bills, 'Jumlah tagihan', 1, 36);
    const maxUses = data.maxUses == null || data.maxUses === '' || data.maxUses === 0 ? null : int(data.maxUses, 'Batas pakai', 1, 100000);
    const plans = Array.isArray(data.plans) ? data.plans.map(String) : [];
    plans.forEach((p) => { if (PAID.indexOf(p) === -1 && p !== 'custom') throw bad('Paket tidak dikenal: ' + p); });
    const until = data.until ? dateIn(data.until, 'Tanggal akhir') : '';
    const on = data.on !== false;
    await sql`insert into hq_codes (code, kind, value, bills, max_uses, plans, until, is_on) values (${code}, ${kind}, ${value}, ${bills}, ${maxUses}, ${sql.json(plans)}, ${until}, ${on})
      on conflict (code) do update set kind = excluded.kind, value = excluded.value, bills = excluded.bills, max_uses = excluded.max_uses, plans = excluded.plans, until = excluded.until, is_on = excluded.is_on`;
    await log('', 'Kode ' + code + ' disimpan (' + (kind === 'pct' ? value + '%' : kind === 'rp' ? rp(value) : value + ' bulan gratis') + (on ? '' : ', mati') + ')', 'owner', false);
    return { codes: await codesAll() };
  }
  async function hqCodeDelete(token, code) {
    await requireOwner(token);
    code = String(code || '').toUpperCase();
    const used = await sql`select 1 from hq_code_uses where code = ${code} limit 1`;
    let notice = '';
    if (used.length) { await sql`update hq_codes set is_on = false where code = ${code}`; notice = 'Kode sudah dipakai, jadi dimatikan saja (riwayat diskon tetap ada).'; }
    else await sql`delete from hq_codes where code = ${code}`;
    await log('', 'Kode ' + code + (used.length ? ' dimatikan' : ' dihapus'), 'owner', false);
    const out = { codes: await codesAll() };
    if (notice) out.notice = notice;
    return out;
  }
  /** Is this code usable by this coach for this plan? Returns the code row or throws a plain reason. */
  async function codeCheck(tx, c, code, tier) {
    const r = (await tx`select * from hq_codes where code = ${code}`)[0];
    if (!r || r.is_on !== true) throw bad('Kode promo tidak dikenal.');
    if (r.until && today() > r.until) throw bad('Kode promo sudah berakhir.');
    if (r.max_uses != null && Number((await tx`select count(*)::int as n from hq_code_uses where code = ${code}`)[0].n) >= Number(r.max_uses)) throw bad('Kode promo sudah habis dipakai.');
    if ((await tx`select 1 from hq_code_uses where code = ${code} and slug = ${c.slug}`).length) throw bad('Kode ini sudah pernah dipakai coach ini.');
    const t = tier || (c.sub.tier === 'lain' ? 'custom' : c.sub.tier);
    if (PAID.indexOf(t) === -1 && t !== 'custom') throw bad('Kode promo hanya untuk paket berbayar.');
    if ((r.plans || []).length && r.plans.indexOf(t) === -1) throw bad('Kode promo ini tidak berlaku untuk paket ' + tierName(t, c.plan.custom) + '.');
    return r;
  }
  /** Record a code for a coach (owner now; the coach's Bayar screen in wave 3). Free-month codes move the due day. */
  async function useCode(slug, code, by) {
    return locked(async (tx) => {
      slug = await need(tx, slug);
      const c = await subGet(tx, slug), r = await codeCheck(tx, c, code);
      if (r.kind === 'months') {
        if (c.sub.plan !== 'bulanan' || !c.sub.due) throw bad('Kode bulan gratis butuh paket bulanan atau tahunan yang aktif.');
        await subWrite(tx, slug, Object.assign({}, c.sub, { due: P.addMonths_(c.sub.due, Number(r.value)) }));
      }
      await tx`insert into hq_code_uses (code, slug, by) values (${code}, ${slug}, ${by === 'coach' ? 'coach' : 'owner'})`;
      return { code, kind: r.kind, value: Number(r.value) };
    });
  }
  async function hqCodeApply(token, slug, code, notify) {
    await requireOwner(token);
    code = String(code || '').toUpperCase().trim();
    const u = await useCode(String(slug || ''), code, 'owner');
    const what = u.kind === 'months' ? u.value + ' bulan gratis' : u.kind === 'pct' ? 'diskon ' + u.value + '%' : 'diskon ' + rp(u.value);
    return done(String(slug), 'Kode ' + code + ' dipakai: ' + what, notify, ['kode promo ' + code, 'Kode promo ' + code + ' sudah aktif di akun Anda: ' + what + '.']);
  }

  // ── Banner ──────────────────────────────────────────────────────────────────────────────────────────────────────

  async function hqBannerSave(token, data) {
    await requireOwner(token);
    data = data && typeof data === 'object' ? data : {};
    const text = txt(data.text, 160);
    if (!text) throw bad('Tulis pesan banner.');
    const target = ['all', 'free', 'trial', 'paid'].indexOf(data.target) !== -1 ? data.target : 'all';
    const until = data.until ? dateIn(data.until, 'Tampil sampai') : '';
    if (until && until < today()) throw bad('Tanggal sudah lewat.');
    await sql.begin(async (tx) => {   // one banner at a time
      await tx`update hq_banners set is_on = false where is_on`;
      await tx`insert into hq_banners (text, target, until) values (${text}, ${target}, ${until})`;
    });
    await log('', 'Banner (' + target + '): ' + text, 'owner', false);
    return { banners: await bannersOn() };
  }
  async function hqBannerStop(token, id) {
    await requireOwner(token);
    await sql`update hq_banners set is_on = false where id = ${Number(id) || 0}`;
    await log('', 'Banner dihentikan', 'owner', false);
    return { banners: await bannersOn() };
  }
  /** Banner for one coach panel (wave 3), or null. */
  async function bannerFor(slug, X) {
    const c = (X || await snapshot()).coaches[slug];
    if (!c) return null;
    const kind = trialOn(c) ? 'trial' : c.sub.tier === 'free' || c.sub.tier === 'gratis' ? 'free' : 'paid';
    const b = (await bannersOn()).filter(x => x.target === 'all' || x.target === kind)[0];
    return b ? { id: b.id, text: b.text } : null;
  }

  // ── Referrals (D77): recorded at sign-up (?ajak=, wave 3); 1 free month to the inviter per paying invite ───────

  async function refRecord(invited, inviter) {
    invited = String(invited || ''); inviter = String(inviter || '').toLowerCase().trim();
    if (!inviter || inviter === invited) return false;
    const r = await sql`insert into hq_referrals (invited, inviter) select ${invited}, ${inviter}
      where exists (select 1 from hq_coaches where slug = ${invited}) and exists (select 1 from hq_coaches where slug = ${inviter} and out_state is null)
      on conflict (invited) do nothing returning invited`;
    if (r.length) await log(inviter, 'Mengundang ' + invited, 'sistem', false);
    return r.length > 0;
  }

  async function hqLog(token, slug, limit) {
    await requireOwner(token);
    return { log: await logOf(slug ? String(slug) : '', Math.max(1, Math.min(200, Number(limit) || 50))) };
  }
  async function hqHome(token) { await requireOwner(token); return home(); }
  async function hqMoney(token) {
    await requireOwner(token);
    const X = await snapshot(), M = money(X), auto = pay ? await pay.money().catch(() => null) : null, list = await proofs();
    // A proof of a coach whose QR payment already turned the plan on: accepting it again would add a second period.
    if (auto) list.forEach((p) => { if (auto.done.some(d => d.slug === p.slug)) p.paid = true; });
    return { auto, stats: moneyStats(X), month: M.month, in: M.monthIn, lastMonth: M.lastMonth, next30: M.next30, usd: { in: M.usd.monthIn, lastMonth: M.usd.lastMonth, next30: M.usd.next30 }, payments: M.payments, due: M.due, proofs: list, codes: await codesAll() };
  }
  async function hqSystem(token) {
    await requireOwner(token);
    const set = {};
    for (const r of await sql`select key, value from hq_settings where key in ('PAY_INFO', 'PAY_INFO_USD', 'PUSAT_EMAIL', 'PUSAT_WA', 'HQ2_DAY', 'DAILY_DAY')`) set[r.key] = r.value;
    const cap = await capacity();
    return { capacity: cap, problems: health ? (await health.problems(cap)).length : null, banners: await bannersOn(), payInfo: set.PAY_INFO || null, payUsd: set.PAY_INFO_USD || null, email: set.PUSAT_EMAIL || '', wa: set.PUSAT_WA || '',
      daily: { hq: set.DAILY_DAY || '', perks: set.HQ2_DAY || '' }, pay: pay ? await pay.sys() : null };
  }

  // ── Kesehatan (T-3552, adapters/health.js) ──────────────────────────────────────────────────────────────────
  async function hqHealth(token) {
    await requireOwner(token);
    if (!health) throw bad('Halaman kesehatan belum tersedia.');
    return health.report(await capacity());
  }
  async function hqHealthAlert(token, on) {
    await requireOwner(token);
    if (!health) throw bad('Halaman kesehatan belum tersedia.');
    return { alert: await health.setAlert(on === true) };
  }

  // ── Daily tick (06:00 WIB, after the old HQ's check) ──────────────────────────────────────────────────────────

  async function setGet(k) { const r = await sql`select value from hq_settings where key = ${k}`; return r.length ? r[0].value : null; }
  async function setPut(k, v) { await sql`insert into hq_settings (key, value) values (${k}, ${sql.json(v)}) on conflict (key) do update set value = excluded.value`; }

  /** Ends free access, used-up discounts, old codes and banners; gives referral months. o.force skips the hour gate. */
  async function tick(opt) {
    const force = !!(opt && opt.force);
    if (!force) {
      if (String(await setGet('HQ2_LIVE') || '') !== '1') return { skipped: 'belum' };
      const w = new Date(now() + WIB);
      if (w.getUTCHours() < DAILY_HOUR || String(await setGet('HQ2_DAY') || '') === today()) return {};
    }
    await setPut('HQ2_DAY', today());
    const out = { ended: [], refs: [], codes: 0, banners: 0 }, touched = new Set(), tells = [];
    const t = today();
    await locked(async (tx) => {
      const X = await snapshot(tx);
      for (const slug of X.order) {
        const c = X.coaches[slug];
        const f = c.perks.free, d = c.perks.discount;
        if (f && f.until && f.until < t) {
          await tx`update hq_perks set ended_at = ${t}, end_note = 'selesai' where id = ${f.id}`;
          const then = c.sub.tier === 'free' ? 'paket Free' : 'paket ' + tierName(c.sub.tier, c.plan.custom) + (c.sub.due ? ', tagihan jatuh tempo ' + c.sub.due : '');
          out.ended.push({ slug, kind: 'free' }); touched.add(slug);
          tells.push([slug, 'Akses gratis selesai, lanjut ' + then, f.notify, ['akses gratis selesai', 'Akses gratis Anda selesai. Sekarang ' + then + '.']]);
        }
        if (d && d.bills != null && R.applied('perk:' + d.id, c.pays) >= d.bills) {
          await tx`update hq_perks set ended_at = ${t}, end_note = 'terpakai' where id = ${d.id}`;
          out.ended.push({ slug, kind: 'discount' }); touched.add(slug);
          tells.push([slug, 'Diskon selesai (' + d.bills + ' tagihan terpakai)', d.notify, ['diskon selesai', 'Diskon langganan Anda sudah terpakai semua.']]);
        }
        if (c.sub.trial && c.sub.trial < t && c.sub.tier === 'free') {
          await tx`update hq_subs set trial = '' where slug = ${slug}`;
          touched.add(slug);
          tells.push([slug, 'Trial selesai, lanjut paket Free', false, null]);
        }
      }
      // Referral: the invited coach's first paid bill gives the inviter one free month: added to the paid period, or one
      // month of Pro without a paid plan. A running trial or free access ends first; its last day starts the Pro month.
      for (const r of await tx`select * from hq_referrals where rewarded_at = '' order by signed_at`) {
        const inv = X.coaches[r.invited], who = X.coaches[r.inviter];
        if (!inv || !who) continue;
        let paid = r.paid_at;
        if (!paid) {
          const p = inv.pays.filter(x => x.amount > 0 && x.kind !== 'setup')[0];
          if (!p) continue;
          paid = p.date || t;
          await tx`update hq_referrals set paid_at = ${paid} where invited = ${r.invited}`;
        }
        const kind = rewardOf(who);
        if (!kind) continue;
        const name = (inv.tenant && inv.tenant.brand) || r.invited;
        let label, text;
        if (kind === 'bill') {
          // Past the grace days the plan has already dropped to Free: the free month starts today, not at the old due day.
          const due = P.addMonths_(P.subStatus_(who.sub, t).state === 'turun' ? t : who.sub.due, 1);
          await tx`update hq_subs set due = ${due} where slug = ${r.inviter}`;
          who.sub.due = due;
          label = '1 bulan gratis, jatuh tempo ' + due;
          text = 'Anda dapat 1 bulan gratis; tagihan berikutnya ' + due + '.';
        } else {
          const f = R.freeOf(ctxOf(who)), again = f && f.reason === INVITE_REASON;
          const busy = again ? '' : f ? f.until : trialOn(who) ? who.sub.trial : '';
          if (busy > t) continue;
          const until = again ? P.addMonths_(f.until, 1) : busy ? P.addMonths_(busy, 1) : P.addDays_(P.addMonths_(t, 1), -1);
          if (again) await tx`update hq_perks set until = ${until} where id = ${f.id}`;
          else {
            if (f) await tx`update hq_perks set ended_at = ${t}, end_note = 'selesai' where id = ${f.id}`;
            const n = await tx`insert into hq_perks (slug, kind, tier, until, after, reason, notify) values (${r.inviter}, 'free', 'pro', ${until}, 'free', ${INVITE_REASON}, true) returning *`;
            who.perks.free = R.perkRow(n[0]);
            await tx`update hq_subs set trial = '' where slug = ${r.inviter}`;
            who.sub.trial = '';
          }
          if (again) f.until = until;
          label = '1 bulan Pro sampai ' + until;
          text = 'Anda dapat 1 bulan Pro gratis, sampai ' + until + '.';
        }
        await tx`update hq_referrals set rewarded_at = ${t}, reward = ${kind === 'bill' ? '1 bulan' : '1 bulan Pro'} where invited = ${r.invited}`;
        out.refs.push({ inviter: r.inviter, invited: r.invited }); touched.add(r.inviter);
        tells.push([r.inviter, 'Bonus undangan ' + r.invited + ': ' + label, true, ['bonus undangan', name + ' yang Anda undang sudah berlangganan. ' + text]]);
      }
      out.codes = (await tx`update hq_codes set is_on = false where is_on and until <> '' and until < ${t} returning code`).length;
      out.banners = (await tx`update hq_banners set is_on = false where is_on and until <> '' and until < ${t} returning id`).length;
    });
    for (const slug of touched) { const n = await sync(slug, true); if (n) out.sync = (out.sync || []).concat([slug + ': ' + n]); }
    if (tells.length) {
      const X = await snapshot();
      for (const [slug, what, notify, msg] of tells) {
        const told = notify && msg ? await tell(X, slug, msg[0], msg[1]) : false;
        await log(slug, what, 'sistem', told);
      }
    }
    return out;
  }

  // ── Payments that turn a plan on by themselves (T-4207, adapters/hq-pay.js) ───────────────────────────────────────

  const pay = o.createPay ? o.createPay({ sql, legacy, pure: P, now, mail, ownerEmail: o.ownerEmail, lock: LOCK, random: o.random, requireOwner, log, tierName,
    tell: async (slug, subject, text) => tell(await snapshot(), slug, subject, text),
    quote: async (slug, tier, cycle, code) => {
      const X = await snapshot(), c = X.coaches[slug];
      if (!c || c.out) throw bad('Coach tidak terdaftar.');
      if (PAID.indexOf(tier) === -1 && !(tier === 'custom' && c.sub.tier === 'lain' && c.plan.custom && c.sub.cycle === cycle)) throw bad('Pilih paket.');
      cycleIn(cycle);
      return Object.assign(await quote(slug, tier, cycle, code, X), { usd: c.sub.cur === 'USD', custom: c.plan.custom });
    } }) : null;
  const payOn = async () => !!pay && await pay.ready();

  // ── Door ──────────────────────────────────────────────────────────────────────────────────────────────────────

  const API = {
    hqHome, hqCoaches, hqCoach, hqMoney, hqSystem, hqLog, hqQuote, hqCodes,
    hqCoachAdd, hqCoachEdit, hqHidden, hqActive, hqExtend, hqResetPin, hqClose,
    hqPlanSave, hqFreeSave, hqFreeStop, hqDiscSave, hqDiscStop, hqTrialSave,
    hqPaySave, hqPayDelete, hqProof, hqProofDecide,
    hqCodeSave, hqCodeDelete, hqCodeApply, hqBannerSave, hqBannerStop,
    hqHealth, hqHealthAlert, hqLogoutAll,
    hqChatSave, hqChatDelete, hqChatLog,
    hqNoteSave, hqNoteDone, hqNoteDelete, hqLater,
  };
  if (pay) Object.assign(API, pay.API);
  const owns = fn => typeof fn === 'string' && Object.prototype.hasOwnProperty.call(API, fn);

  /** body = '{"fn": "hq…", "args": […]}' → {ok, data, token?} | {ok:false, error, auth}. token = the renewed login. */
  async function handle(body) {
    try {
      const raw = String(body || '');
      if (!raw || raw.length > 20000) throw bad('Permintaan tidak valid.');
      const req = JSON.parse(raw);
      if (!owns(req.fn)) throw bad('Permintaan tidak valid.');
      const args = Array.isArray(req.args) ? req.args : [];
      const data = await API[req.fn](...args);   // every function checks the token first
      const token = await legacy.renew(args[0]).catch(() => '');
      return token ? { ok: true, data, token } : { ok: true, data };
    } catch (err) {
      const msg = errMsg(err);
      return { ok: false, error: msg.replace(/^AUTH: /, ''), auth: msg.indexOf('AUTH: ') === 0 };
    }
  }

  return { health, pay, handle, owns, tick, quote, coachInfo, live: async () => String(await setGet('HQ2_LIVE') || '') === '1', useCode: (slug, code) => useCode(slug, String(code || '').toUpperCase().trim(), 'coach'), bannerFor, refRecord };
}

module.exports = { USE_FEATURES, createHq2, rules, INACTIVE_NOTE, CHAT_TPL, CHAT_BITS, CHAT_FIELDS, NEXT, stepOf, coachSummary, waDigits, pickPerson };
