// T-3173 (Wave 8, D59, D68, D110): coach sign-up at xnkcoach.id/daftar.
// Steps: check(slug) live while typing → start(form) checks Turnstile and the limits, keeps the form for 30 minutes and
// emails a 6-digit code plus a link → verify(code or link) creates the coach: an empty tenant on the Library build
// (XNK_BUILD=lib), a 14-day Pro trial that drops to Free by itself (XNK_PLAN trialUntil, Plan.gs), the coach row
// through the coach's own saveCoach, and the reminder / push triggers. No Google project, no hub.json edit.
// The engine route (worker/index.ts, POST .../xnk-engine/_signup) passes in the database (pgDb below), the mailer,
// Turnstile and the engine; tests pass memoryDb and fakes. Nothing here reads a secret by itself.
'use strict';

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;
// Addresses the sites use themselves, on xnkcoach.id and app.xnkcoach.id (build-app.js RESERVED, build-hub.js RESERVED).
const RESERVED = ['_hub', '_lib', '_app', 'adminxnk', 'konten', 'admin', 'api', 'app', 'klien', 'demo', 'login', 'daftar', 'masuk', 'assets',
  'constructor', 'static', 'www', 'xnk', 'hub', 'index', '404', 'cname', 'img', 'fonts', 'coach', 'coaches', 'support', 'help', 'bantuan', 'legacy',
  'next', 'personal-trainer', 'cari', 'kota', 'sw', 'syarat', 'privasi', 'harga', 'info', 'blog', 'artikel', 'tentang', 'kontak', 'akun',
  'paket', 'xnkcoach', 'kalender', 'aplikasi', 'fitur', 'features', 'hq', 'official', 'resmi', 'cs', 'mail', 'email', 'root', 'test', 'tes'];
// Words a public address must not contain (Indonesian and English); matched inside the slug without dashes.
const RUDE = ['anjing', 'bangsat', 'bajingan', 'kontol', 'memek', 'ngentot', 'entot', 'jembut', 'pepek', 'perek', 'lonte', 'pelacur',
  'goblok', 'tolol', 'kampret', 'tai', 'babi', 'fuck', 'shit', 'bitch', 'porn', 'sex', 'seks', 'bokep', 'judi', 'slot', 'togel', 'casino'];
const RUDE_SHORT = ['tai', 'sex'];   // short words only as a whole part of the address, so "pantai" stays free

const LIMIT = {
  codeMin: 30,          // the code and link work for 30 minutes
  tries: 5,             // wrong codes before the form must be sent again
  ipHour: 5,            // sign-up forms per IP address per hour
  emailDay: 3,          // forms per email address per day
  perDay: 50,           // new coaches per day for the whole site (D83 waitlist comes later)
  resendGapSec: 60,     // a new code at most once a minute
  sends: 3,             // codes per form
};
const TRIAL_DAYS = 14;  // D68
const APP = 'https://app.xnkcoach.id/';
const COACH = 'https://coach.xnkcoach.id/';   // owner 2026-12-16: the panel has its own site, clients stay on APP

const COUNTRIES = require('./countries.js');

function err(msg, code) { const e = new Error(msg); e.code = code || 'bad'; return e; }

function slugError(slug, taken) {
  const s = String(slug || '');
  if (!s) return 'Isi alamat halaman.';
  if (s.length < 3 || s.length > 30) return 'Alamat 3–30 huruf.';
  if (!SLUG_RE.test(s) || /--/.test(s)) return 'Pakai huruf kecil, angka, dan tanda minus saja (tidak di awal atau akhir).';
  if (RESERVED.includes(s)) return 'Alamat ini dipakai sistem. Pilih yang lain.';
  const flat = s.replace(/-/g, '');
  const parts = s.split('-');
  if (RUDE.some(w => RUDE_SHORT.includes(w) ? parts.includes(w) : flat.includes(w))) return 'Alamat ini tidak bisa dipakai. Pilih yang lain.';
  if (taken) return 'Alamat ini sudah dipakai. Pilih yang lain.';
  return '';
}

/** Suggest a free-looking address from a name: "Coach Budi Santoso" → "budi-santoso". */
function slugFrom(name) {
  return String(name || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/\bcoach\b/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
}

/** WhatsApp number as 62…, or '' when it does not look like one. */
function waNorm(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return /^62\d{8,13}$/.test(d) ? d : '';
}

/** Phase AM (T-3406): a number for an English sign-up as "+<digits>" (Indonesian ones as 62… like waNorm), or ''.
 * Typed with + or 00 = a full international number; otherwise a local number of country cc (leading 0 dropped). */
function waIntl(v, cc) {
  const raw = String(v || '').trim();
  let d = raw.replace(/\D/g, '');
  if (/^\+/.test(raw)) { /* full number */ } else if (/^00/.test(d)) d = d.slice(2);
  else { const dial = COUNTRIES.DIAL[COUNTRIES.country(cc)]; if (!dial) return ''; d = dial + d.replace(/^0+/, ''); }
  if (/^62/.test(d)) return /^62\d{8,13}$/.test(d) ? d : '';
  return /^[1-9]\d{7,14}$/.test(d) ? '+' + d : '';
}

function pinError(pin) {
  const p = String(pin || '');
  if (!/^\d{6}$/.test(p)) return 'PIN harus 6 angka.';
  if (/^(\d)\1{5}$/.test(p)) return 'PIN terlalu mudah ditebak (angka sama semua).';
  if ('0123456789012'.includes(p) || '9876543210987'.includes(p)) return 'PIN terlalu mudah ditebak (angka berurutan).';
  return '';
}

/** Validate everything first (Agent.md §4), then the caller writes. Returns the clean form or throws. */
function clean(input) {
  const f = input || {};
  const name = String(f.name || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 60) throw err('Nama 2–60 huruf.');
  if (/[<>]/.test(name)) throw err('Nama tidak boleh berisi < atau >.');
  const lang = f.lang === 'en' ? 'en' : 'id';
  const country = lang === 'en' ? COUNTRIES.country(f.country) : '';
  if (lang === 'en' && !country) throw err('Pilih negara Anda.');
  const wa = lang === 'en' ? waIntl(f.wa, country) : waNorm(f.wa);
  if (!wa) throw err(lang === 'en' ? 'Nomor WhatsApp tidak valid.' : 'Nomor WhatsApp tidak valid. Contoh: 0812 3456 7890.');
  const email = String(f.email || '').trim().toLowerCase();
  if (email.length > 200 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/.test(email)) throw err('Alamat email tidak valid.');
  const slug = String(f.slug || '').trim().toLowerCase();
  const se = slugError(slug, false);
  if (se) throw err(se, 'slug');
  const place = String(f.place || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const city = String(f.city || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!city) throw err('Isi kota tempat Anda melatih.');
  if (/[<>]/.test(place + city)) throw err('Tempat dan kota tidak boleh berisi < atau >.');
  const pe = pinError(f.pin);
  if (pe) throw err(pe, 'pin');
  if (f.agree !== true) throw err('Setujui Syarat Layanan dan Kebijakan Privasi dulu.');
  const ajak = /^[a-z0-9-]{2,40}$/.test(String(f.ajak || '').trim().toLowerCase()) ? String(f.ajak).trim().toLowerCase() : '';   // invited by (Wave 3)
  const out = { name, wa, email, slug, place, city, pin: String(f.pin), ajak };
  if (f.online === true) out.online = true;   // T-3406 (Zan 24 Dec): "I also coach online" tick → Online filter in coach search
  if (lang === 'en') Object.assign(out, { lang, country, currency: 'USD' });   // Zan 24 Dec: every English account starts in US dollars
  return out;
}

// Phase AM (T-3406): the same messages for an English sign-up (body.lang 'en'; worker/index.ts calls enMsg).
const EN_MSG = {
  'Alamat email tidak valid.': 'That email address is not valid.',
  'Alamat ini baru saja dipakai orang lain. Isi formulir lagi dengan alamat lain.': 'Someone just took this address. Fill in the form again with another one.',
  'Email ini sudah punya akun XNK Coach.': 'This email already has an XNK Coach account.',
  'Email ini sudah punya akun XNK Coach. Masuk dari xnkcoach.id, atau pakai email lain.': 'This email already has an XNK Coach account. Log in at xnkcoach.id, or use another email.',
  'Isi kota tempat Anda melatih.': 'Fill in the city where you coach.',
  'Kode salah terlalu sering. Isi formulir lagi.': 'Too many wrong codes. Fill in the form again.',
  'Kode sudah tidak berlaku. Isi formulir lagi.': 'This code has expired. Fill in the form again.',
  'Link sudah diganti dengan yang lebih baru. Buka link di email terakhir.': 'A newer link was sent. Open the link in the latest email.',
  'Link tidak valid. Isi formulir lagi.': 'This link is not valid. Fill in the form again.',
  'Nama 2–60 huruf.': 'Name: 2–60 characters.',
  'Nama tidak boleh berisi < atau >.': 'The name cannot contain < or >.',
  'Nomor WhatsApp tidak valid.': 'That WhatsApp number is not valid.',
  'Pemeriksaan keamanan gagal. Muat ulang halaman lalu coba lagi.': 'The security check failed. Reload the page and try again.',
  'Pendaftaran belum dibuka.': 'Sign-up is not open yet.',
  'Pendaftaran hari ini sudah penuh. Coba lagi besok.': 'Sign-up is full for today. Please try again tomorrow.',
  'Pendaftaran ini sudah selesai. Buka panel Anda di coach.xnkcoach.id.': 'This sign-up is already done. Open your panel at coach.xnkcoach.id.',
  'Pilih negara Anda.': 'Choose your country.',
  'Setujui Syarat Layanan dan Kebijakan Privasi dulu.': 'Please agree to the Terms of Service and Privacy Policy first.',
  'Tempat dan kota tidak boleh berisi < atau >.': 'Place and city cannot contain < or >.',
  'Terlalu banyak percobaan. Coba lagi nanti.': 'Too many tries. Please try again later.',
  'Tunggu sebentar sebelum minta kode baru.': 'Please wait a moment before asking for a new code.',
  'Isi alamat halaman.': 'Fill in your page address.',
  'Alamat 3–30 huruf.': 'Address: 3–30 characters.',
  'Pakai huruf kecil, angka, dan tanda minus saja (tidak di awal atau akhir).': 'Use lowercase letters, numbers and hyphens only (not at the start or end).',
  'Alamat ini dipakai sistem. Pilih yang lain.': 'This address is reserved. Choose another one.',
  'Alamat ini tidak bisa dipakai. Pilih yang lain.': 'This address cannot be used. Choose another one.',
  'Alamat ini sudah dipakai. Pilih yang lain.': 'This address is taken. Choose another one.',
  'PIN harus 6 angka.': 'The PIN must be 6 digits.',
  'PIN terlalu mudah ditebak (angka sama semua).': 'This PIN is too easy to guess (all the same digit).',
  'PIN terlalu mudah ditebak (angka berurutan).': 'This PIN is too easy to guess (digits in a row).',
  'Permintaan tidak valid.': 'Invalid request.',
  'Server sedang sibuk. Coba lagi sebentar.': 'The server is busy. Please try again in a moment.',
};
function enMsg(msg) {
  const m = String(msg || '');
  if (EN_MSG[m]) return EN_MSG[m];
  let x = /^Kode salah\. Sisa (\d+) kali\.$/.exec(m);
  if (x) return 'Wrong code. ' + x[1] + ' tries left.';
  x = /^Kode sudah dikirim (\d+) kali\. Isi formulir lagi nanti\.$/.exec(m);
  if (x) return 'The code was sent ' + x[1] + ' times. Fill in the form again later.';
  return m;
}

/** The "account ready" email (worker/index.ts afterSignup). props = the new coach's Script Properties. */
function readyMail(p, r) {
  const name = String(p.BRAND_NAME || '');
  if (p.COACH_LANG === 'en') {
    return { subject: 'Your XNK Coach account is ready',
      text: 'Hi ' + name + ',\n\nYour XNK Coach account has been created.\n\nCoach panel (log in with your PIN): ' + r.panel +
        '\nPortal for your clients: ' + r.klien + '\n\nYour app is ready to open in a few minutes. The Pro trial runs until ' + r.trialUntil +
        ', then the account moves to the Free plan (3 active clients) by itself. Your data stays.\n\nXNK Coach' };
  }
  return { subject: 'Akun XNK Coach Anda siap',
    text: 'Halo ' + name + ',\n\nAkun XNK Coach Anda sudah dibuat.\n\nPanel coach (masuk dengan PIN Anda): ' + r.panel +
      '\nPortal untuk klien: ' + r.klien + '\n\nAplikasi Anda siap dibuka dalam beberapa menit. Masa coba Pro berlaku sampai ' + r.trialUntil +
      ', lalu akun pindah ke paket Free (3 klien aktif) dengan sendirinya. Data Anda tetap.\n\nXNK Coach' };
}

const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
function randHex(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return hex(a); }
function randCode() { const a = new Uint32Array(1); crypto.getRandomValues(a); return String(a[0] % 1000000).padStart(6, '0'); }
async function sha(s) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)))); }
function same(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function maskEmail(e) {
  const [u, d] = String(e).split('@');
  return (u.length <= 2 ? u[0] + '•' : u.slice(0, 2) + '•'.repeat(Math.min(6, u.length - 2))) + '@' + d;
}
/** yyyy-MM-dd in WIB, days after `ms`. */
function wibDate(ms, days) { return new Date(ms + 7 * 3600e3 + (days || 0) * 86400e3).toISOString().slice(0, 10); }

/** Script Properties of a new coach. The PIN is stored like every other coach's today (ADMIN_PIN). */
function tenantProps(f, o) {
  const now = o.now;
  return Object.assign({
    ADMIN_PIN: f.pin,
    XNK_BUILD: 'lib',
    HUB_SECRET: randHex(24),                    // ≥ 32 characters: Plan.gs honours XNK_PLAN only with it
    XNK_PLAN: JSON.stringify({ tier: 'pro', trialUntil: wibDate(now, TRIAL_DAYS), after: 'free' }),
    BRAND_NAME: f.name,
    SITE_URL: APP + f.slug,
    PANEL_URL: COACH + f.slug + '/',            // Push.gs: a coach's iPhone push opens the panel there
    NOTIF_EMAIL: f.email,
    XNK_OWNER_EMAIL: f.email,
    NOTIF_EMAIL_REMINDERS: 'on',                // paid plans and the trial; Free sends none (Plan.gs _planMailOk_)
    NOTIF_PUSH_ALERTS: 'true',                  // no Telegram on the engine (Design.md, T-3123)
    DATA_REQUESTS_ENABLED: 'true',              // the Privacy page promises Hapus akun, correction and download (Zan, 2026-12-24)
    PASSKEY_ENABLED: 'true',                    // T-3700: fingerprint / face login beside the PIN, on for every coach (Zan, 2026-12-26)
    KABAR_KLIEN: 'true',                        // T-3750: messages from the coach to the client, on for every coach (Zan, 2026-12-26)
    GCAL_ENABLED: 'true',                       // T-4104: Google Calendar for coaches on Pro 30 and up (the plan gate), on for every coach (Zan, 2027-01-02)
    PUSH_VAPID_PUBLIC: o.vapidPublic || '',     // the hub's key; the engine signs with the private one from Vault
    PUSH_RELAY_SECRET: randHex(16),
    ...(o.tour ? { COACH_TOUR: 'baru' } : {}),   // T-3181: first-steps guide (Vault xnk_tour_on)
    XNK_SIGNUP: JSON.stringify({ at: new Date(now).toISOString(), wa: f.wa, place: f.place, city: f.city }),
  }, f.online === true ? { COACH_ONLINE: 'true' } : {}, f.lang === 'en' ? {
    // Phase AM: an English account. Country and currency from the form (changeable in Pengaturan); the time zone is
    // set by the panel from the coach's device on first open (COACH_TZ_SET auto), as for every coach.
    COACH_LANG: 'en',
    COACH_COUNTRY: f.country,
    COACH_COUNTRY_SET: 'manual',
    COACH_CURRENCY: f.currency,
    PANEL_URL: COACH + f.slug + '/en/',
  } : {});
}
const TRIGGERS = [{ h: 'runReminderTick', every: 60 }, { h: 'runPushTick', every: 10 }];

/**
 * deps: { db, sendMail({to, subject, text, html}), turnstile(token, ip) → bool, store, engine, taken(slug) → bool,
 *         vapidPublic, open: bool, tour: bool (new coaches get the first-steps guide), now() }
 */
function createSignup(deps) {
  const d = Object.assign({ now: () => Date.now(), taken: async () => false, open: true }, deps);

  async function isTaken(slug, email) {
    return !!(await d.taken(slug)) || !!(await d.db.slugTaken(slug, email || '', d.now()));
  }

  async function check(slug) {
    const s = String(slug || '').trim().toLowerCase();
    const why = slugError(s, false) || (await isTaken(s, '') ? slugError(s, true) : '');
    return { slug: s, free: !why, why };
  }

  async function mailCode(f, id, code, key) {
    if (f.lang === 'en') {
      const link = 'https://xnkcoach.id/en/signup/?k=' + id + '.' + key;
      const text = 'Hi ' + f.name + ',\n\nYour XNK Coach sign-up code: ' + code + '\n\nOr open this link to finish signing up:\n' + link +
        '\n\nThe code and link work for 30 minutes. Your page address: xnkcoach.id/' + f.slug +
        '\n\nIf you did not sign up, ignore this email. No account is made without this code.\n\nXNK Coach';
      return d.sendMail({ to: f.email, subject: 'XNK Coach sign-up code: ' + code, text });
    }
    const link = 'https://xnkcoach.id/daftar/?k=' + id + '.' + key;
    const text = 'Halo ' + f.name + ',\n\nKode daftar XNK Coach Anda: ' + code + '\n\nAtau buka link ini untuk menyelesaikan pendaftaran:\n' + link +
      '\n\nKode dan link berlaku 30 menit. Alamat halaman Anda: xnkcoach.id/' + f.slug +
      '\n\nBila Anda tidak mendaftar, abaikan email ini. Tidak ada akun yang dibuat tanpa kode ini.\n\nXNK Coach';
    await d.sendMail({ to: f.email, subject: 'Kode daftar XNK Coach: ' + code, text });
  }

  async function start(input, ip) {
    if (!d.open) throw err('Pendaftaran belum dibuka.', 'closed');
    const f = clean(input);
    if (!(await d.turnstile(String((input || {}).turnstile || ''), ip))) throw err('Pemeriksaan keamanan gagal. Muat ulang halaman lalu coba lagi.', 'bot');
    const now = d.now();
    const c = await d.db.counts(ip, f.email, now);
    if (c.ip >= LIMIT.ipHour || c.email >= LIMIT.emailDay) throw err('Terlalu banyak percobaan. Coba lagi nanti.', 'limit');
    if (c.today >= LIMIT.perDay) throw err('Pendaftaran hari ini sudah penuh. Coba lagi besok.', 'limit');
    if (await d.db.emailTaken(f.email)) throw err('Email ini sudah punya akun XNK Coach. Masuk dari xnkcoach.id, atau pakai email lain.', 'email');
    if (await isTaken(f.slug, f.email)) throw err(slugError(f.slug, true), 'slug');
    const id = randHex(8), code = randCode(), key = randHex(16);
    await d.db.savePending({ id, email: f.email, slug: f.slug, ip: String(ip || ''), data: f,
      codeHash: await sha(id + ':' + code), keyHash: await sha(id + ':' + key), at: now });
    await mailCode(f, id, code, key);
    return { id, email: maskEmail(f.email), minutes: LIMIT.codeMin };
  }

  async function pendingOf(id) {
    const p = /^[0-9a-f]{16}$/.test(String(id || '')) ? await d.db.getPending(String(id)) : null;
    if (p && (!p.data || !p.data.slug)) throw err('Pendaftaran ini sudah selesai. Buka panel Anda di coach.xnkcoach.id.', 'done');
    if (!p || d.now() - p.at > LIMIT.codeMin * 60e3) throw err('Kode sudah tidak berlaku. Isi formulir lagi.', 'expired');
    return p;
  }

  async function resend(id) {
    if (!d.open) throw err('Pendaftaran belum dibuka.', 'closed');
    const p = await pendingOf(id);
    if (p.sends >= LIMIT.sends) throw err('Kode sudah dikirim ' + LIMIT.sends + ' kali. Isi formulir lagi nanti.', 'limit');
    if (d.now() - p.sentAt < LIMIT.resendGapSec * 1000) throw err('Tunggu sebentar sebelum minta kode baru.', 'limit');
    const code = randCode(), key = randHex(16);
    await d.db.updateCode(p.id, await sha(p.id + ':' + code), await sha(p.id + ':' + key), d.now());
    await mailCode(p.data, p.id, code, key);
    return { id: p.id, email: maskEmail(p.email) };
  }

  /** {id, code} from the form, or {k: "<id>.<key>"} from the email link. */
  async function verify(req) {
    if (!d.open) throw err('Pendaftaran belum dibuka.', 'closed');
    const r = req || {};
    let id = r.id, ok = false;
    if (r.k) {
      const m = /^([0-9a-f]{16})\.([0-9a-f]{32})$/.exec(String(r.k));
      if (!m) throw err('Link tidak valid. Isi formulir lagi.', 'expired');
      id = m[1];
      const p = await pendingOf(id);
      ok = same(await sha(id + ':' + m[2]), p.keyHash);
      if (!ok) throw err('Link sudah diganti dengan yang lebih baru. Buka link di email terakhir.', 'code');
      return create(p);
    }
    const p = await pendingOf(id);
    // One database step counts the try.
    const n = await d.db.bumpTries(p.id);
    if (n > LIMIT.tries) throw err('Kode salah terlalu sering. Isi formulir lagi.', 'expired');
    ok = /^\d{6}$/.test(String(r.code || '')) && same(await sha(p.id + ':' + r.code), p.codeHash);
    if (!ok) {
      const left = LIMIT.tries - n;
      throw err(left > 0 ? 'Kode salah. Sisa ' + left + ' kali.' : 'Kode salah terlalu sering. Isi formulir lagi.', left > 0 ? 'code' : 'expired');
    }
    return create(p);
  }

  async function create(p) {
    const f = p.data, now = d.now();
    // Checked again here: another form could have taken the address or the email meanwhile.
    if (await d.db.emailTaken(f.email)) throw err('Email ini sudah punya akun XNK Coach.', 'email');
    if (await d.taken(f.slug) || await d.db.tenantExists(f.slug)) throw err('Alamat ini baru saja dipakai orang lain. Isi formulir lagi dengan alamat lain.', 'slug');
    const props = tenantProps(f, { now, vapidPublic: d.vapidPublic, tour: d.tour });
    await d.store.put(f.slug, { sheets: {}, props, triggers: TRIGGERS });
    await d.db.insertTenant({ slug: f.slug, brand: f.name, email: f.email, wa: f.wa, place: f.place, city: f.city, at: now });
    if (p.id) await d.db.deletePending(p.id);
    // T-3176: XNK HQ sees the new coach at once (trial, plan payments, read-only); a failure only delays that, never the account.
    if (d.db.registerHq && d.execBase) {
      try { await d.db.registerHq({ slug: f.slug, exec: d.execBase + f.slug, secret: props.HUB_SECRET, email: f.email, trial: JSON.parse(props.XNK_PLAN).trialUntil }); }
      catch (e) { if (d.log) d.log('signup hq: ' + (e && e.message || e)); }
    }
    // Wave 3: ?ajak=<coach> on the sign-up link records who invited this coach (1 free month to them after the first paid bill).
    if (f.ajak && d.refer) { try { await d.refer(f.slug, f.ajak); } catch (e) { if (d.log) d.log('signup ajak: ' + (e && e.message || e)); } }
    // The coach row (name, WhatsApp, place) through the coach's own server code, as the panel would save it.
    const call = async (fn, args) => JSON.parse((await d.engine.handle(f.slug, JSON.stringify({ fn, args }))).text);
    const login = await call('adminLogin', [f.pin]);
    if (login && login.ok) {
      await call('saveCoach', [login.data.token, { name: f.name, phone: f.wa, location: [f.place, f.city].filter(Boolean).join(', ') }]);
    }
    const plan = JSON.parse(props.XNK_PLAN);
    const en = f.lang === 'en' ? 'en/' : '';   // Phase AM: an English account opens the English copies
    return { slug: f.slug, panel: COACH + f.slug + '/' + en, klien: APP + f.slug + '/klien/' + en, trialUntil: plan.trialUntil, coach: !!(login && login.ok) };
  }

  /**
   * New HQ (adapters/hq2.js, "Tambah coach"): the owner makes a coach without the form, code or Turnstile. Same
   * account as a sign-up (14-day Pro trial); a random PIN is returned for HQ to email to the coach.
   */
  async function direct(input) {
    const i = input || {};
    const slug = String(i.slug || '').trim().toLowerCase(), email = String(i.email || '').trim().toLowerCase(), name = String(i.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const why = slugError(slug, false) || (await isTaken(slug, email) ? slugError(slug, true) : '');
    if (why) throw err(why, 'slug');
    if (!name) throw err('Isi nama coach.', 'name');
    if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) throw err('Email coach tidak valid.', 'email');
    let pin = '';
    do pin = randCode(); while (pinError(pin));
    const r = await create({ id: null, data: { slug, name, email, pin, wa: '', place: '', city: '' } });
    return { slug: r.slug, pin, trialUntil: r.trialUntil };
  }

  return { check, start, resend, verify, direct, LIMIT };
}

/** Same database calls on plain memory (tests, local runs). */
function memoryDb() {
  const pend = {}, tenants = {};
  return {
    _pend: pend, _tenants: tenants,
    async counts(ip, email, now) {
      const all = Object.values(pend).concat(Object.values(tenants).map(t => ({ ip: '', email: t.email, at: t.at, tenant: true })));
      return {
        ip: Object.values(pend).filter(p => ip && p.ip === ip && now - p.at < 3600e3).length,
        email: Object.values(pend).filter(p => p.email === email && now - p.at < 86400e3).length,
        today: all.filter(p => p.tenant && now - p.at < 86400e3).length,
      };
    },
    async emailTaken(email) { return Object.values(tenants).some(t => t.email === email); },
    async tenantExists(slug) { return !!tenants[slug]; },
    async slugTaken(slug, email, now) {
      return !!tenants[slug] || Object.values(pend).some(p => p.slug === slug && p.email !== email && now - p.at < LIMIT.codeMin * 60e3);
    },
    async savePending(p) { pend[p.id] = Object.assign({ tries: 0, sends: 1, sentAt: p.at }, p); },
    async getPending(id) { return pend[id] ? Object.assign({}, pend[id]) : null; },
    async updateCode(id, codeHash, keyHash, now) { Object.assign(pend[id], { codeHash, keyHash, sentAt: now, tries: 0 }); pend[id].sends++; },
    async bumpTries(id) { return ++pend[id].tries; },
    async deletePending(id) { delete pend[id]; },
    async insertTenant(t) { tenants[t.slug] = t; },
    async registerHq(h) { this._hq = (this._hq || []).concat([h]); return true; },
  };
}

/** The same calls on Postgres (tables signups and tenants in schema.sql); sql = the function's postgres client. */
function pgDb(sql) {
  const row = r => r && ({ id: r.id, email: r.email, slug: r.slug, ip: r.ip, data: r.data, codeHash: r.code_hash, keyHash: r.key_hash,
    tries: r.tries, sends: r.sends, at: new Date(r.created_at).getTime(), sentAt: new Date(r.sent_at).getTime() });
  return {
    async counts(ip, email) {
      const r = await sql`select
        (select count(*)::int from signups where ip = ${ip} and ${ip} <> '' and created_at > now() - interval '1 hour') as ip,
        (select count(*)::int from signups where email = ${email} and created_at > now() - interval '1 day') as email,
        (select count(*)::int from tenants where source = 'signup' and created_at > now() - interval '1 day') as today`;
      return r[0];
    },
    async emailTaken(email) { return (await sql`select 1 from tenants where email = ${email}`).length > 0; },
    async tenantExists(slug) {
      return (await sql`select 1 from tenants where tenant_id = ${slug} union all select 1 from tenant_state where tenant_id = ${slug}`).length > 0;
    },
    async slugTaken(slug, email) {
      return (await sql`select 1 from tenants where tenant_id = ${slug}
        union all select 1 from tenant_state where tenant_id = ${slug}
        union all select 1 from signups where slug = ${slug} and email <> ${email} and created_at > now() - interval '30 minutes'`).length > 0;
    },
    async savePending(p) {
      await sql`delete from signups where created_at < now() - interval '2 days'`;
      await sql`insert into signups (id, email, slug, ip, data, code_hash, key_hash)
                values (${p.id}, ${p.email}, ${p.slug}, ${p.ip}, ${sql.json(p.data)}, ${p.codeHash}, ${p.keyHash})`;
    },
    async getPending(id) { return row((await sql`select * from signups where id = ${id}`)[0]); },
    async updateCode(id, codeHash, keyHash) {
      await sql`update signups set code_hash = ${codeHash}, key_hash = ${keyHash}, sent_at = now(), tries = 0, sends = sends + 1 where id = ${id}`;
    },
    async bumpTries(id) { const r = await sql`update signups set tries = tries + 1 where id = ${id} returning tries`; return r.length ? Number(r[0].tries) : Infinity; },
    // The form (PIN included) is kept only until the account exists; the row stays as a count for the limits.
    async deletePending(id) { await sql`update signups set data = '{}'::jsonb, code_hash = '', key_hash = '' where id = ${id}`; },
    async insertTenant(t) {
      await sql`insert into tenants (tenant_id, brand, email, wa, place, city, build, source)
                values (${t.slug}, ${t.brand}, ${t.email}, ${t.wa}, ${t.place}, ${t.city}, 'lib', 'signup')`;
    },
    // T-3176: register in XNK HQ (adapters/hq.sql) under HQ's own lock (7177), so a running HQ call can't write over it.
    async registerHq(h) {
      if (!(await sql`select to_regclass('hq_coaches') is not null as ok`)[0].ok) return false;
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(7177)`;
        await tx`insert into hq_coaches (slug, exec, secret, source) values (${h.slug}, ${h.exec}, ${h.secret}, 'signup') on conflict (slug) do nothing`;
        await tx`insert into hq_subs (slug, tier, cycle, price, email, trial) values (${h.slug}, 'free', 'bulanan', 0, ${h.email}, ${h.trial || ''}) on conflict (slug) do nothing`;
      });
      return true;
    },
  };
}

/** Public list for the app build (app.xnkcoach.id/<slug>/): brand and place only, never email or WhatsApp. */
async function publicCoaches(sql) {
  // Phase AM: language and country come from the coach's own settings (props), so a change in Pengaturan shows too.
  const r = await sql`select t.tenant_id, t.brand, t.place, t.city, l.value as lang, c.value as country, o.value as online from tenants t
                      join tenant_state s on s.tenant_id = t.tenant_id
                      left join props l on l.tenant_id = t.tenant_id and l.key = 'COACH_LANG'
                      left join props c on c.tenant_id = t.tenant_id and c.key = 'COACH_COUNTRY'
                      left join props o on o.tenant_id = t.tenant_id and o.key = 'COACH_ONLINE'
                      where not t.blocked and not t.hidden order by t.created_at`;
  return r.map(x => Object.assign({ slug: x.tenant_id, build: 'lib', brand: x.brand, place: { name: x.place || '', city: x.city || '' } },
    x.lang === 'en' ? { lang: 'en' } : {}, /^[A-Z]{2}$/.test(String(x.country || '')) && x.country !== 'ID' ? { country: x.country } : {},
    String(x.online || '') === 'true' ? { online: true } : {}));
}

/** Cloudflare Turnstile siteverify. secret = Vault xnk_turnstile_secret (or Cloudflare's test secret off production). */
function turnstileWith(secret, fetchFn) {
  return async (token, ip) => {
    if (!secret || !token) return false;
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set('remoteip', ip);
    const res = await (fetchFn || fetch)('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const out = await res.json().catch(() => ({}));
    return out && out.success === true;
  };
}
const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA';   // always passes (Cloudflare docs); never in production

module.exports = { createSignup, enMsg, readyMail, waIntl, EN_MSG, memoryDb, pgDb, publicCoaches, turnstileWith, slugError, slugFrom, waNorm, pinError, clean,
  wibDate, tenantProps, RESERVED, SLUG_RE, LIMIT, TRIAL_DAYS, TRIGGERS, TURNSTILE_TEST_SECRET };
