// Phase V (T-3112): Supabase Edge Function "xnk-engine" — the new engine.
// Same contract as Apps Script doPost: POST text/plain {fn, args, cid?, re?} -> {ok, data, v} / {ok:false, error, auth, v, code?}.
// URL: .../functions/v1/xnk-engine/<tenant>  (tenant = one coach; default XNK_TENANT).
// The server code is apps-script/platform/out/worker.js (every pt-scheduler/src/*.gs, unchanged, plus the adapters),
// fetched once per cold start from GitHub at a pinned commit. Data lives in the tables of adapters/schema.sql,
// reached with the function's own SUPABASE_DB_URL (service role; the browser never gets a Supabase key).
// Files (photos, payment proofs) live in Supabase Storage buckets xnk-private / xnk-public (adapters/files.js).
// Timed jobs (T-3121, T-3128): pg_cron (adapters/cron.sql) posts .../xnk-engine/_tick every 5 minutes, once for all
// coaches, with the secret kept in Supabase Vault; the engine runs each coach's due triggers (adapters/cron.js).
// .../xnk-engine/<tenant>/_tick still runs one coach (manual checks).
// Web Push (T-3122): the engine signs and encrypts pushes itself (adapters/push.js): right after a request that queued
// one (EdgeRuntime.waitUntil) and on every cron tick. Hub coaches' servers never hold the hub's private key; it is read
// from Vault (xnk_hub_vapid_public / xnk_hub_vapid_private) when set.
// Email (T-3123): Resend with the key the owner sets as the function secret RESEND_API_KEY (never in code); from
// XNK_MAIL_FROM; cap per coach per day XNK_MAIL_CAP (default 100). Without the key, email is skipped quietly.
// Copying a coach in (T-3125): POST .../xnk-engine/<tenant>/_import with the cron secret reads the coach's spreadsheet
// through its own moveExport (src/Pindah.gs) and replaces the tenant in one transaction, then checks every sheet. The
// coach's exec URL and MOVE_SECRET live only in Vault (secret xnk_move_<tenant> = {"exec": "...", "secret": "..."}).
// The answer holds only counts and checksum results. A tenant marked live (prop XNK_LIVE=true) is never replaced.
// Every copy is a rehearsal (prop XNK_REHEARSAL=true: no push, email only to the coach's NOTIF_EMAIL) unless the
// cutover sends {"live": true} (T-3127). A copy runs over several calls (90 s of reading each, answers saved in table
// move_stage): repeat the same POST while it answers {"done": false}.
// Way back (T-3126): POST .../xnk-engine/<tenant>/_export {secret, req} answers the store in moveExport's shape for the
// old project's nightly runPushBack; MOVE_SECRET guard, live coaches only.
// Files (T-3125b): POST .../xnk-engine/<tenant>/_files (cron secret) copies the Drive files the data refers to into
// Storage under the same ids (moveFiles in src/Pindah.gs); repeat while it answers {"done": false}.
// Move night (T-3133): POST .../xnk-engine/<tenant>/_cutover (cron secret) runs adapters/cutover.js step by step.
// Tenants named demo* are seeded with the demo sample data on first use (never where Vault holds xnk_no_demo, i.e.
// production, T-3132); any other tenant must be copied in first. GET .../xnk-engine/_ping is the daily keep-awake.
// Restore drill (T-3187): POST .../xnk-engine/_drill (cron secret, xnk-test only) restores a coach's nightly Drive copy
// into tenant restore-test once a month, checks it, drops it and emails the owner (adapters/drill.js).
// XNK HQ (T-3177, docs/platform/HQ.md): POST .../xnk-engine/hq is the owner's dashboard /adminxnk (same {fn, args}
// contract as the old Apps Script HQ), data in the hq_* tables (adapters/hq.sql), code in out/worker-hq.js loaded on
// the first HQ call. POST .../xnk-engine/hq/_import (cron secret) copies the old HQ through its pusatMoveExport (Vault
// xnk_move_hq = {"exec", "secret"}); {"final": true} also marks the old HQ moved (then it only runs Drive backups).
// The 5-minute _tick runs the HQ daily check (06:00 WIB) and the Push XNK kick once HQ has been copied in.
// Nightly backup of signed-up coaches (no Apps Script copy): POST .../xnk-engine/_backup and .../<coach>/_backup, asked
// by the old XNK HQ project, which keeps the copies in the owner's Drive (adapters/night.js, docs/platform/Restore.md).
// Usage watch (T-3134): every call is counted (adapters/usage.js); the cron tick checks the Free limits once a day and
// emails the owner (Vault xnk_owner_email) at 70 % / 90 %, and sends failed requests grouped, at most every 30 minutes.
import postgres from 'npm:postgres@3.4.5';

const SHA = Deno.env.get('XNK_SHA') ?? '__SHA__';
const BASE = Deno.env.get('XNK_BASE_URL') ?? `https://raw.githubusercontent.com/xnkzzxd/XNK/${SHA}/apps-script/platform/out/`;
const DEFAULT_TENANT = Deno.env.get('XNK_TENANT') ?? 'demo';
const EXEC_URL = Deno.env.get('XNK_EXEC_URL') ?? '';

// Transaction pooler: no prepared statements; the advisory lock is per transaction, so pooling is safe.
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 4, prepare: false, onnotice: () => {} });

// deno-lint-ignore no-explicit-any
type W = any;
let W: W = null;
let engine: W = null;
let store: W = null;
let filesStore: W = null;
let booting: Promise<void> | null = null;
// deno-lint-ignore no-explicit-any
let live: any = null;
let kal: W = null;   // Phase AY: Google Calendar
const cold = { fetchMs: 0, evalMs: 0, at: '' };
const seeded = new Set<string>();
let noDemo = false;
let pushCfg: W = {};
// Usage watch + grouped error alerts (T-3134): owner address only in Vault (xnk_owner_email), sent through Resend.
let ownerMail = '';
let alertMail: ((m: unknown) => Promise<unknown>) | null = null;
// deno-lint-ignore no-explicit-any
const later = (job: Promise<unknown>) => { const rt = (globalThis as any).EdgeRuntime; if (rt && rt.waitUntil) rt.waitUntil(job); };
const count = (bytes: number) => { if (W) later(W.usage.record(sql, new Date(), bytes).catch(() => {})); };
// T-3670: which panel functions a coach uses, per day (names and counts only, never arguments) for XNK HQ.
let adminFns: Set<string> | null = null;
const used = (tenant: string, fn: string, text: string) => {
  if (!W || !fn || text.slice(0, 12).indexOf('"ok":true') === -1) return;
  adminFns = adminFns ?? W.usage.adminNames(W.GS);
  const name = W.usage.useName(fn, adminFns);
  if (name) later(W.usage.useSeen(sql, tenant, name).catch(() => {}));
};
const failed = (where: string, tenant: string) => { if (W) later(W.usage.recordError(sql, where, tenant).catch(() => {})); };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Expose-Headers': 'server-timing',
};
const json = (o: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(o), { headers: { ...CORS, 'content-type': 'application/json', ...extra } });

async function boot() {
  const t0 = performance.now();
  const js = await fetch(BASE + 'worker.js').then((r) => { if (!r.ok) throw new Error('worker.js ' + r.status); return r.text(); });
  const t1 = performance.now();
  (0, eval)(js);
  // deno-lint-ignore no-explicit-any
  W = (globalThis as any).XNK_WORKER;
  // Fase AL Wave 4b: Firebase service account (secret FCM_SERVICE_ACCOUNT, the JSON file as is) for Android app devices.
  function fcmAccount() {
    try {
      const j = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '');
      return j && j.project_id && j.client_email && j.private_key ? { projectId: j.project_id, clientEmail: j.client_email, privateKey: j.private_key } : undefined;
    } catch (_e) { return undefined; }
  }
  store = W.createPgStore(sql);
  // Files (T-3120): Supabase Storage of this project, with the function's own service key (never sent to a browser).
  const files = filesStore = W.createStorageFiles({
    url: Deno.env.get('SUPABASE_URL'),
    key: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  });
  const hub = await vaultMany(['xnk_owner_email', 'xnk_hub_vapid_public', 'xnk_hub_vapid_private', 'xnk_no_demo', 'xnk_gcal_client_id', 'xnk_gcal_client_secret', 'xnk_gcal_enc_key', 'xnk_gcal_redirect']);
  noDemo = !!hub.xnk_no_demo;   // production (T-3132): no demo tenant is ever made on request
  const push = pushCfg = { subject: Deno.env.get('XNK_PUSH_SUBJECT') ?? 'https://xnk.web.id', hubPublic: hub.xnk_hub_vapid_public ?? '', hubPrivate: hub.xnk_hub_vapid_private ?? '', fcm: fcmAccount(),
    stats: (t: string, r: W) => W.usage.pushSeen(sql, t, r) };   // Fase AL Wave 5: delivery numbers for XNK HQ
  const resendKey = Deno.env.get('RESEND_API_KEY') ?? '';
  const mailer = resendKey ? W.createResendMail({ key: resendKey, from: Deno.env.get('XNK_MAIL_FROM') ?? undefined }) : undefined;
  ownerMail = hub.xnk_owner_email ?? '';
  alertMail = mailer ? mailer.send : null;
  const OWNER_TENANT = Deno.env.get('XNK_OWNER_TENANT') ?? 'xnk';
  const mailCap = Number(Deno.env.get('XNK_MAIL_CAP') ?? '100') || 100;
  // T-3188: coaches with prop XNK_BUILD=lib (hub coaches) run the Library build, fetched on their first call only.
  const variants = { lib: async () => {
    const js = await fetch(BASE + 'worker-lib.js').then((r) => { if (!r.ok) throw new Error('worker-lib.js ' + r.status); return r.text(); });
    (0, eval)(js);
    // deno-lint-ignore no-explicit-any
    return String((globalThis as any).XNK_WORKER_LIB.GS);
  } };
  // T-3184: live "changed" signals (Realtime Broadcast). Browser key = the project's public anon key; topic salt derived
  // from the service key (never sent anywhere). XNK_REALTIME=off turns it off (the apps then keep their 60-second check).
  const svc = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const pub = Deno.env.get('XNK_LIVE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const salt = Deno.env.get('XNK_LIVE_SALT') ?? (svc ? Array.from(W.G.sha256(new TextEncoder().encode('xnk-live|' + svc)) as Uint8Array).map((x) => x.toString(16).padStart(2, '0')).join('') : '');
  live = Deno.env.get('XNK_REALTIME') === 'off' || !svc || !pub ? null : { url: Deno.env.get('SUPABASE_URL') ?? '', key: pub, salt, serviceKey: svc };
  // T-3554: tips, exercise fixes and templates published in XNK Konten (adapters/layer.js); none before its table exists.
  const layer = W.createLayer(sql, { log: (s: string) => console.error('xnk-layer', s) });
  engine = W.createEngine(W.GS, { layer, store, files, push, mailer, mailCap, variants, live, tz: 'Asia/Jakarta', execUrl: EXEC_URL, skipTriggers: ['runWarmTick'],
    // Who Apps Script ran as (Session.getEffectiveUser): a moved coach's prop XNK_OWNER_EMAIL; the platform owner's own
    // coach (XNK_OWNER_TENANT, default xnk) falls back to Vault xnk_owner_email. Without it no owner email had a recipient.
    effectiveUser: (t: string, p: Record<string, string>) => String(p.XNK_OWNER_EMAIL || '') || (t === OWNER_TENANT ? ownerMail : '') });
  kal = kalMake(hub);
  Object.assign(cold, { fetchMs: Math.round(t1 - t0), evalMs: Math.round(performance.now() - t1), at: new Date().toISOString() });
}

// ── Google Calendar (Phase AY, adapters/kalender.js) ──
// Off until the owner puts the Google project's keys in Vault (docs/kalender/README.md); then per account by GCAL_ENABLED.
function kalMake(v: Record<string, string>) {
  return W.kalender.createKalender({ sql, clientId: v.xnk_gcal_client_id, clientSecret: v.xnk_gcal_client_secret, encKey: v.xnk_gcal_enc_key,
    redirect: v.xnk_gcal_redirect || 'https://coach.xnkcoach.id/kalender/',
    events: (t: string, c: string) => engine.read(t, '_kalEvents_', [c]),
    save: (t: string, c: string, list: number[][]) => engine.call(t, '_kalBusySave_', [c, list]),
    lost: async (t: string, c: string) => { await engine.call(t, '_kalLost_', [c]); await engine.sendPush(t); },
    later, log: (s: string) => console.error('xnk-gcal', s) });
}
/** POST .../xnk-engine/_gcal {fn: info|finish, state, code}: the page coach.xnkcoach.id/kalender/ after Google's own screen. */
async function kalRoute(req: Request) {
  if (req.method !== 'POST') return json({ ok: false, error: 'Permintaan tidak valid.' });
  try { return json({ ok: true, data: await kal.back((await req.text()).slice(0, 4000)) }); }
  catch (e) {
    const x = e as Error & { say?: boolean };
    if (!x?.say) { console.error('xnk-gcal', String(x?.message ?? e)); failed('gcal', ''); }
    return json({ ok: false, error: x?.say ? x.message : 'Google belum menjawab. Buka Jam kerja & cuti, lalu ketuk Sambungkan lagi.' });
  }
}

// ── XNK HQ (T-3177) ──
let hqCode: W = null;
async function hqLoad() {
  if (hqCode) return hqCode;
  const js = await fetch(BASE + 'worker-hq.js').then((r) => { if (!r.ok) throw new Error('worker-hq.js ' + r.status); return r.text(); });
  (0, eval)(js);
  // deno-lint-ignore no-explicit-any
  return hqCode = (globalThis as any).XNK_WORKER_HQ;
}
let hq: W = null;
async function hqGet() {
  if (hq) return hq;
  const X = await hqLoad();
  const resendKey = Deno.env.get('RESEND_API_KEY') ?? '';
  const mail = resendKey ? W.createResendMail({ key: resendKey, from: Deno.env.get('XNK_MAIL_FROM') ?? undefined }) : null;
  const P = X.pure(X.PUSAT);
  const legacy = X.createHq({ sql, pure: P, mail, ownerEmail: ownerMail, rules: X.rules(P),
    // T-3173 Hapus coach: rebuild the coach lists of xnkcoach.id / app.xnkcoach.id, and delete a coach's files on day 30.
    rebuildApp: () => appRebuild(''), purgeFiles: (t: string) => filesStore.purgeAll(t),
    pushStats: () => W.usage.pushView(sql) });   // Fase AL Wave 5
  // New HQ, wave 1 (adapters/hq2.js, docs/platform/HQ2.md): hq* functions on the same route, same PIN and token.
  const hq2 = X.createHq2({ sql, pure: P, legacy, mail, createPay: X.createPay, ownerEmail: ownerMail, rebuildApp: () => appRebuild(''),
    // Wave 3 "Beri tahu coach": a push to the coach's panel devices, through the coach's own server code (hubNotify).
    notifyPush: async (slug: string, m: { title: string; body: string }) => {
      const sec = await sql`select value from props where tenant_id = ${slug} and key = 'HUB_SECRET'`;
      if (!sec.length) return false;
      const r = await engine.handle(slug, JSON.stringify({ fn: 'hubNotify', args: [String(sec[0].value), m] }));
      if (r.stats.push) later(engine.sendPush(slug).catch((e: unknown) => console.error('xnk-push', slug, String(e))));
      const j = JSON.parse(r.text);
      return !!(j && j.ok && j.data && Number(j.data.sent) > 0);
    },
    addCoach: async (f: { slug: string; name: string; email: string }) => {
      const r = await (await signupDeps()).direct(f);
      seeded.add(r.slug);
      later(appRebuild(r.slug).catch((e) => console.error('xnk-hq-add', r.slug, String((e as Error)?.message ?? e))));
      return r;
    },
    measure: async () => W.usage.measure(sql, W.usage.wib(new Date()).month, true), limits: W.usage.LIMITS,
    // T-3552: the Kesehatan page and its email alert.
    health: X.createHealth({ sql, usage: W.usage, mail, ownerEmail: ownerMail, fetch, engineSha: SHA, repo: 'xnkzzxd/XNK',
      sites: [{ key: 'klien', url: 'https://app.xnkcoach.id/version.json' }, { key: 'coach', url: 'https://coach.xnkcoach.id/version.json' }],
      androidUrl: 'https://github.com/xnkzzxd/XNK/releases/download/app-latest/version.json' }) });
  const health = hq2.health;
  hq = {
    health,
    handle: async (text: string) => {
      let fn = '';
      try { fn = JSON.parse(text).fn; } catch { /* the old handler answers */ }
      return hq2.owns(fn) ? hq2.handle(text) : legacy.handle(text);
    },
    tick: async () => {
      const t = await legacy.tick();
      try { const t2 = await hq2.tick(); if (t2 && Object.keys(t2).length && !t2.skipped) t.hq2 = t2; } catch (e) { console.error('xnk-hq2-tick', String((e as Error)?.message ?? e)); }
      try { const w = await hq2.pay.tick(); if (w.silent) t.reader = 'diam'; } catch (e) { console.error('xnk-hq-pay-tick', String((e as Error)?.message ?? e)); }
      try { const a = await health.alertCheck(); if (a.sent && a.sent.length) t.alert = a.sent; } catch (e) { console.error('xnk-health-alert', String((e as Error)?.message ?? e)); }
      return t;
    },
    importProps: legacy.importProps,
    // Wave 3: what the coach's own panel and sign-up page ask of HQ (live only after the owner switches HQ2_LIVE on).
    coach: { live: hq2.live, info: hq2.coachInfo, quote: hq2.quote, refer: hq2.refRecord, pay: hq2.pay },
  };
  return hq;
}
// T-3552: a stopped clock cannot report itself, so ordinary requests look at it (at most every 5 minutes per instance).
let watchedAt = 0;
function watchClock() {
  if (Date.now() - watchedAt < 300000 || !W) return;
  watchedAt = Date.now();
  later((async () => {
    if (!W.usage.clockState(await W.usage.getState(sql, 'tick'), Date.now(), 20).stopped || !(await hqHere())) return;
    await (await hqGet()).health.alertCheck();
  })().catch((e) => console.error('xnk-watch', String((e as Error)?.message ?? e))));
}

/** HQ copied in on this project? (the tables exist and hold a session key) */
async function hqHere() {
  try { return (await sql`select 1 from hq_settings where key = 'SESSION_SECRET'`).length > 0; } catch { return false; }
}
async function hqRoute(req: Request, sub: string) {
  if (sub === '_import') return hqImportRoute(req);
  if (req.method === 'GET') return new Response('XNK HQ', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'Permintaan tidak valid.' });
  try {
    const r = await (await hqGet()).handle(await req.text());
    count(0);
    return json(r);
  } catch (e) {
    console.error('xnk-hq', String((e as Error)?.message ?? e));
    failed('hq', 'hq');
    return json({ ok: false, error: 'Server sedang sibuk. Coba lagi sebentar.', auth: false });
  }
}
// XNK Konten (T-3553, docs/apps/T-3553-content-social.md): XNK's own social media plan at konten.xnkcoach.id.
// Own login token and tables (adapters/konten.js, konten.sql); it never reads HQ, coach or client data.
let konten: W = null;
async function kontenGet() {
  if (konten) return konten;
  const X = await hqLoad();
  // T-3554 (tab Aplikasi): checks run on the coach engine's own code without any coach's data; publishing tells every open app.
  const app = X.createKontenApp({ sql, files: filesStore,
    run: (fn: string, args: unknown[], layer: W) => engine.instance({ tenant: '_', sheets: {}, props: {}, cache: {}, layer }).lookup(fn)(...args),
    coaches: async () => Number((await sql`select count(*)::int as n from tenants where not blocked and tenant_id not like 'demo%'`)[0].n),
    changed: kontenChanged });
  // The AI keys' own secret: a function secret, or Vault (production, made inside the database so nobody ever saw it).
  const encKey = Deno.env.get('KONTEN_ENC_KEY') || (await vaultMany(['xnk_konten_enc_key'])).xnk_konten_enc_key || '';
  return konten = X.createKonten({ app, sql, files: filesStore, rules: X.kontenRules, write: X.kontenWrite, riset: X.kontenRiset, papers: X.kontenPapers, pushKey: pushCfg.hubPublic,
    ai: { makeEngine: X.kontenAi.makeEngine, names: X.kontenAi.aiName, fetch: (u: string, i: RequestInit) => fetch(u, i), encKey },
    send: (m: W) => W.push.send(m, { publicKey: pushCfg.hubPublic, privateKey: pushCfg.hubPrivate, subject: pushCfg.subject }, undefined, pushCfg.fcm) });
}
/** Something was published or taken back: every open coach panel and client portal gets the usual "changed" signal. */
async function kontenChanged() {
  if (!live) return;
  const ids = (await sql`select tenant_id from tenants where not blocked`).map((r: W) => String(r.tenant_id));
  const msgs = ids.flatMap((t: string) => ['a', 'all'].map((x) => ({ topic: W.live.topic(live.salt, t, x), event: 'c', payload: { s: '' } })));
  for (let i = 0; i < msgs.length; i += 100) await W.live.send(live, msgs.slice(i, i + 100));
}
async function kontenRoute(req: Request) {
  if (req.method === 'GET') return new Response('XNK Konten', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'Permintaan tidak valid.' });
  try {
    const r = await (await kontenGet()).handle(await req.text());
    count(0);
    return json(r);
  } catch (e) {
    console.error('xnk-konten', String((e as Error)?.message ?? e));
    failed('konten', 'konten');
    return json({ ok: false, error: 'Server sedang sibuk. Coba lagi sebentar.', auth: false });
  }
}
/** "Waktunya posting": only where the tables exist (production gets them after the owner's yes). */
async function kontenTick() {
  try {
    if (!(await sql`select to_regclass('hq_content') is not null as ok`)[0].ok) return;
    const t = await (await kontenGet()).tick();
    if (t.due) console.log('xnk-konten-tick', JSON.stringify(t));
  } catch (e) { console.error('xnk-konten-tick', String((e as Error)?.message ?? e)); failed('konten-tick', 'konten'); }
}
async function hqImportRoute(req: Request) {
  if (req.method !== 'POST' || !(await cronOk(req))) return json({ ok: false, error: 'Permintaan tidak valid.' });
  let opts: { final?: boolean } = {};
  try { opts = JSON.parse((await req.text()) || '{}'); } catch { opts = {}; }
  try {
    const cfg = (await vaultMany(['xnk_move_hq']))['xnk_move_hq'];
    if (!cfg) return json({ ok: false, error: 'Belum ada xnk_move_hq di Vault.' });
    const { exec, secret } = JSON.parse(cfg);
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(String(exec)) || String(secret).length < 32) return json({ ok: false, error: 'Isi Vault tidak valid.' });
    const pull = async (r: unknown) => {
      const res = await fetch(exec, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ fn: 'pusatMoveExport', args: [secret, r] }) });
      const out = await res.json();
      if (!out || out.ok !== true) throw new Error('pusatMoveExport: ' + String(out && out.error || res.status));
      return out.data;
    };
    const h = await hqGet();
    // Copy first; only a copy that worked may mark the old HQ moved, and then it is copied once more (nothing changes
    // there after the mark, the dashboard is refused). Way back: clear PUSAT_MOVED_TO in the old HQ.
    let d = await pull({});
    let counts = await h.importProps(Object.assign({}, d.props, { PUSAT_OLD_URL: exec }));
    if (opts.final === true) {
      // On Supabase req.url is not the public https://<ref>.supabase.co address the old HQ checks for; SUPABASE_URL is.
      const to = (Deno.env.get('SUPABASE_URL') || new URL(req.url).origin).replace(/\/$/, '') + '/functions/v1/xnk-engine/hq';
      d = await pull({ final: true, to });
      counts = await h.importProps(Object.assign({}, d.props, { PUSAT_OLD_URL: exec }), { live: true });
    }
    console.log('xnk-hq-import', JSON.stringify(counts), d.moved);
    return json({ ok: true, data: counts, moved: !!d.moved });
  } catch (e) {
    console.error('xnk-hq-import', String((e as Error)?.message ?? e));
    return json({ ok: false, error: String((e as Error)?.message ?? e).slice(0, 200) });
  }
}

// XNK HQ Wave 3 (docs/platform/HQ2.md): two calls of the coach's own panel are answered with HQ data. The coach's server
// code checks the token first (stub getHqInfo → requireAdmin_), so a bad token never reaches HQ; HQ data never goes through
// the browser's own arguments: `requestPlanPay` gets its discounted amount and code from HQ here, whatever the browser sent.
// Until the owner switches HQ2_LIVE on (and without HQ tables), both are plain pass-through: list prices, no banner.
let liveAt = 0, liveOn = false;
async function hq2Live() {
  if (Date.now() - liveAt < 30000) return liveOn;
  liveAt = Date.now();
  try { liveOn = (await hqHere()) && await (await hqGet()).coach.live(); } catch { liveOn = false; }
  return liveOn;
}
const bannerMemo = new Map<string, { at: number; v: unknown }>();
async function hqBridge(tenant: string, body: string): Promise<{ text: string; stats: Record<string, unknown> } | null> {
  let q: { fn?: string; args?: unknown[] } = {};
  try { q = JSON.parse(body); } catch { return null; }
  if (q.fn !== 'getHqInfo' && q.fn !== 'requestPlanPay') return null;
  const args = Array.isArray(q.args) ? q.args : [];
  const gate = await engine.handle(tenant, JSON.stringify({ fn: 'getHqInfo', args: [args[0]] }));   // token check, cheap
  const g = JSON.parse(gate.text);
  if (!g || g.ok !== true) return gate;
  const on = await hq2Live();
  const fail = (m: string) => ({ text: JSON.stringify({ ok: false, error: m }), stats: { fn: q.fn, write: false } });
  if (q.fn === 'getHqInfo') {
    if (!on) return gate;
    const want = (args[1] && typeof args[1] === 'object' ? args[1] : {}) as { quotes?: boolean; code?: string; pay?: Record<string, unknown>; payId?: string };
    // T-4207: the coach's own QR with the amount written in, and "is it paid yet?" (asked while the QR is on screen).
    if (want.pay || want.payId) {
      try {
        const p = (await hqGet()).coach.pay;
        const order = want.pay ? await p.order(tenant, want.pay) : await p.orderStatus(tenant, String(want.payId));
        return { text: JSON.stringify(Object.assign({}, g, { data: { on: true, order } })), stats: gate.stats };
      } catch (e) { return fail(String((e as Error)?.message ?? e)); }
    }
    try {
      const h = await hqGet();
      let info;
      if (want.quotes === true) info = await h.coach.info(tenant, { quotes: true, code: String(want.code || '') });
      else {
        const m = bannerMemo.get(tenant);
        if (m && Date.now() - m.at < 120000) info = m.v;
        else { info = await h.coach.info(tenant, {}); bannerMemo.set(tenant, { at: Date.now(), v: info }); }
      }
      return { text: JSON.stringify(Object.assign({}, g, { data: info })), stats: gate.stats };
    } catch (e) { console.error('xnk-hq-info', tenant, String((e as Error)?.message ?? e)); return gate; }
  }
  // requestPlanPay: the price comes from HQ, never from the browser.
  const req = (args[1] && typeof args[1] === 'object' ? { ...(args[1] as Record<string, unknown>) } : {}) as Record<string, unknown>;
  delete req.quoted;
  const code = String(req.code || '').toUpperCase().trim(), orderId = String(req.order || '');
  delete req.order;
  if (!on) { delete req.code; }
  else {
    try {
      const qt = await (await hqGet()).coach.quote(tenant, String(req.tier || ''), String(req.cycle || ''), code);
      req.quoted = qt.months ? qt.normal : qt.price;
      if (orderId) req.quoted = (await (await hqGet()).coach.pay.orderAmount(tenant, orderId, String(req.tier), String(req.cycle))) || req.quoted;   // the proof shows the QR's amount
      if (!code) delete req.code;
    } catch (e) { if (code) return fail(String((e as Error)?.message ?? e)); delete req.code; }   // not registered in HQ: list price
  }
  return engine.handle(tenant, JSON.stringify({ ...q, args: [args[0], req] }));
}

// T-3173: a coach the owner deleted in XNK HQ (tenants.blocked) gets no answer and no ticks until "Aktifkan lagi".
const blockedMemo = new Map<string, { at: number; on: boolean }>();
async function isBlocked(tenant: string) {
  const m = blockedMemo.get(tenant);
  if (m && Date.now() - m.at < 60000) return m.on;
  let on = false;
  try { on = (await sql`select blocked from tenants where tenant_id = ${tenant}`)[0]?.blocked === true; } catch { on = false; }
  blockedMemo.set(tenant, { at: Date.now(), on });
  return on;
}
async function blockedList(): Promise<string[]> {
  try { return (await sql`select tenant_id from tenants where blocked`).map((r: W) => String(r.tenant_id)); } catch { return []; }
}

async function ensureSeed(tenant: string) {
  if (seeded.has(tenant)) return;
  const st = await sql`select 1 from tenant_state where tenant_id = ${tenant}`;
  if (!st.length) {
    if (noDemo || !/^demo[a-z0-9-]*$/.test(tenant)) throw new Error('Coach belum dipindahkan.');
    const seed = await fetch(BASE + 'demo-seed.json').then((r) => r.json());
    const sheets: Record<string, unknown[][]> = {};
    for (const n of Object.keys(seed.sheets)) sheets[n] = seed.sheets[n].map((r: unknown[]) => W.G.decodeRow(r));
    await store.put(tenant, { sheets, props: seed.props });
  }
  seeded.add(tenant);
}

async function vaultMany(names: string[]) {
  const out: Record<string, string> = {};
  const r = await sql`select name, decrypted_secret from vault.decrypted_secrets where name = any(${names})`;
  for (const x of r) out[String(x.name)] = String(x.decrypted_secret);
  return out;
}

// The cron secret lives only in Supabase Vault: the database job sends it, the function reads it from the database.
let cronSecret = '';
async function cronOk(req: Request) {
  const got = req.headers.get('x-xnk-cron') ?? '';
  if (!cronSecret) {
    const r = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'xnk_cron_secret'`;
    cronSecret = r.length ? String(r[0].decrypted_secret) : '';
  }
  if (!cronSecret || got.length !== cronSecret.length) return false;
  let diff = 0;
  for (let k = 0; k < got.length; k++) diff |= got.charCodeAt(k) ^ cronSecret.charCodeAt(k);
  return diff === 0;
}
async function tickRoute(req: Request, tenant: string) {
  if (req.method !== 'POST' || !(await cronOk(req))) return json({ ok: false, error: 'Permintaan tidak valid.' });
  try {
    const st = await sql`select 1 from tenant_state where tenant_id = ${tenant}`;
    if (!st.length) return json({ ok: false, error: 'Coach belum dipindahkan.' });
    const r = await engine.tick(tenant);
    console.log('xnk-tick', JSON.stringify(r));
    return json({ ok: true, data: r });
  } catch (e) {
    console.error('xnk-tick', tenant, String((e as Error)?.message ?? e));
    return json({ ok: false, error: 'Server sedang sibuk.' });
  }
}

// One call for every coach (T-3128): the Free plan counts Edge Function calls, so pg_cron calls this once per
// 5 minutes instead of once per coach. A coach that does not fit in the time budget goes first next time.
async function tickAllRoute(req: Request) {
  if (req.method !== 'POST' || !(await cronOk(req))) return json({ ok: false, error: 'Permintaan tidak valid.' });
  try {
    await W.usage.tickStart(sql).catch(() => {});
    const r = await engine.tickAll({ budgetMs: 100000, pool: 3, skip: await blockedList() });
    await W.usage.tickEnd(sql).catch(() => {});
    const bad = r.done.filter((d: W) => d.error || (d.ran || []).some((x: W) => x.error)).map((d: W) => d.tenant);
    console.log('xnk-tick-all', JSON.stringify({ coaches: r.coaches, left: r.left, ms: r.ms, errors: bad }));
    for (const t of bad) await W.usage.recordError(sql, 'tick', t).catch(() => {});
    try {
      const u = await W.usage.watch(sql, { send: alertMail, to: ownerMail, hasStorage: true });
      if (u.usage || u.errors) console.log('xnk-usage', JSON.stringify({ items: u.usage && u.usage.items.map((x: W) => [x.key, x.pct]), alerted: u.usage && u.usage.alerted, errors: u.errors }));
    } catch (e) { console.error('xnk-usage', String((e as Error)?.message ?? e)); }
    try {
      const h = await W.usage.health(sql, { send: alertMail, to: ownerMail, hasStorage: true });
      if (h) console.log('xnk-health', JSON.stringify(h));
    } catch (e) { console.error('xnk-health', String((e as Error)?.message ?? e)); }
    try {
      const n = await purgeTrashDaily(new Date());
      if (n !== null) console.log('xnk-trash', JSON.stringify(n));
    } catch (e) { console.error('xnk-trash', String((e as Error)?.message ?? e)); }
    if (await hqHere()) {   // T-3177: HQ daily check + push kick
      try { const t = await (await hqGet()).tick(); if (Object.keys(t).length) console.log('xnk-hq-tick', JSON.stringify(t)); }
      catch (e) { console.error('xnk-hq-tick', String((e as Error)?.message ?? e)); failed('hq-tick', 'hq'); }
    }
    await kontenTick();
    try { const g = kal && await kal.tick(); if (g && g.links) console.log('xnk-gcal', JSON.stringify(g)); }   // Phase AY
    catch (e) { console.error('xnk-gcal', String((e as Error)?.message ?? e)); failed('gcal-tick', ''); }
    count(0);
    return json({ ok: true, data: r });
  } catch (e) {
    console.error('xnk-tick-all', String((e as Error)?.message ?? e));
    failed('tick-all', '');
    return json({ ok: false, error: 'Server sedang sibuk.' });
  }
}

// T-3187: files in a coach's storage trash (deleted clients, removed photos) are deleted for good after 30 days,
// once a day in the first tick after 03:00 WIB (20:00 UTC; the tick runs every 5 minutes, deleting twice is harmless).
async function purgeTrashDaily(now: Date) {
  if (now.getUTCHours() !== 20 || now.getUTCMinutes() >= 5 || !filesStore) return null;
  const out: Record<string, number> = {};
  for (const t of await sql`select tenant_id from tenant_state`) {
    const id = String(t.tenant_id);
    try { out[id] = await filesStore.purgeTrash(id, 30, now.getTime()); } catch (e) { console.error('xnk-trash', id, String((e as Error)?.message ?? e)); }
  }
  return out;
}

async function importRoute(req: Request, tenant: string) {
  if (req.method !== 'POST' || !(await cronOk(req))) return json({ ok: false, error: 'Permintaan tidak valid.' });
  let opts: { replace?: boolean; live?: boolean; restart?: boolean; site?: string; owner?: string } = {};
  try { opts = JSON.parse((await req.text()) || '{}'); } catch { opts = {}; }
  return json(await runImport(tenant, opts));
}
// deno-lint-ignore no-explicit-any
// T-3187 (D108): opts.source = the coach whose old project is read (default the tenant itself), opts.backup = read one
// of its nightly Drive copies ('latest' or an id) instead of the live Sheet; opts.drill = no triggers are stored, so a
// drill copy never runs reminders, and the answer adds the client count and which copy was read.
// T-3140: opts.site = a hub coach's new address (app.xnkcoach.id/<slug>), stored as SITE_URL.
async function runImport(tenant: string, opts: { replace?: boolean; live?: boolean; restart?: boolean; source?: string; backup?: string; drill?: boolean; site?: string; quiet?: boolean; owner?: string }): Promise<any> {
  try {
    const src = opts.source || tenant;
    // A coach with its own old project is read through its moveExport; a coach that lives only on the engine
    // (signed up, no Apps Script copy) only from the helper's nightly copies (adapters/night.js, Vault xnk_backup).
    const vk = await vaultMany(['xnk_move_' + src, 'xnk_backup']);
    const from = W.night.source(src, vk['xnk_move_' + src], vk.xnk_backup, opts.backup || '');
    if (from.error) return ({ ok: false, error: from.error });
    const live = await sql`select value from props where tenant_id = ${tenant} and key = 'XNK_LIVE'`;
    if (live.length && String(live[0].value) === 'true') return ({ ok: false, error: 'Coach ini sudah pindah; salinan tidak boleh ditimpa.' });
    const had = await sql`select 1 from tenant_state where tenant_id = ${tenant}`;
    if (had.length && opts.replace !== true) return ({ ok: false, error: 'Coach sudah ada; kirim {"replace": true} untuk menimpa salinan.' });
    let calls = 0;
    const call = async (r: unknown) => {
      calls++;
      const res = await fetch(from.exec, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ fn: from.fn, args: from.args(r) }) });
      const out = await res.json();
      if (!out || out.ok !== true) throw new Error(from.fn + ': ' + String(out && out.error || res.status));
      return out.data;
    };
    // Staged (T-3127): answers already read by an earlier call of this copy are reused; a stage older than 2 hours or
    // {"restart": true} starts over. Each call reads for at most 90 s, then answers {done: false}; call again.
    if (opts.restart === true) await sql`delete from move_stage where tenant_id = ${tenant}`;
    else await sql`delete from move_stage where tenant_id = ${tenant} and (select min(at) from move_stage where tenant_id = ${tenant}) < now() - interval '2 hours'`;
    const stage: Record<string, unknown> = {};
    for (const r of await sql`select k, v from move_stage where tenant_id = ${tenant}`) stage[String(r.k)] = r.v;
    const staged = W.move.stagedCall(call, {
      stage, until: Date.now() + 90000,
      save: (k: string, v: unknown) => sql`insert into move_stage (tenant_id, k, v) values (${tenant}, ${k}, ${sql.json(v as never)}) on conflict (tenant_id, k) do update set v = excluded.v`,
    });
    const t0 = performance.now();
    let data: W;
    try {
      data = await W.move.pull(staged, { fit: opts.live !== true, backup: opts.backup || '' });   // rehearsal: rows added meanwhile wait for the next copy
    } catch (e) {
      if ((e as W)?.later) return ({ ok: true, done: false, staged: staged.staged(), calls });
      await sql`delete from move_stage where tenant_id = ${tenant}`;
      throw e;
    }
    // T-3140: a hub coach (HUB_SECRET) runs the Library build and keeps its own email address and new site address.
    W.move.hubProps(data, { site: opts.drill === true ? '' : (opts.site || ''), owner: opts.drill === true ? '' : (opts.owner || '') });
    // T-3127: every copy starts as a rehearsal (no push, email only to the coach) until the cutover asks {"live": true}.
    if (opts.live !== true) data.props.XNK_REHEARSAL = 'true';
    else delete data.props.XNK_REHEARSAL;
    if (opts.drill === true || opts.quiet === true) data.triggers = [];   // drill / dry run: no reminders, no emails to the coach
    const t1 = performance.now();
    await W.move.load(store, tenant, data);
    const v = await W.move.verify(store, tenant, data);
    seeded.add(tenant);
    if (v.ok) await sql`delete from move_stage where tenant_id = ${tenant}`;
    const rows = Object.values(data.counts as Record<string, number>).reduce((a, b) => a + b, 0);
    // deno-lint-ignore no-explicit-any
    const res: any = { ok: v.ok, done: true, sheets: data.order.length, rows, calls, pullMs: Math.round(t1 - t0), loadMs: Math.round(performance.now() - t1), verify: v };
    if (opts.drill === true) Object.assign(res, { clients: Math.max(0, Number(data.counts.MemberData || 0) - 1), backup: data.backup });
    console.log('xnk-import', tenant, JSON.stringify({ ok: v.ok, sheets: res.sheets, rows, calls }));
    return (res);
  } catch (e) {
    console.error('xnk-import', tenant, String((e as Error)?.message ?? e));
    failed('import', tenant);
    return ({ ok: false, error: String((e as Error)?.message ?? e).slice(0, 200) });
  }
}

// Restore drill (T-3187, D108): POST .../xnk-engine/_drill with the cron secret, from a pg_cron job on xnk-test only
// (adapters/drill.sql). Once a WIB month it restores one coach's newest nightly Drive copy into tenant restore-test
// (adapters/drill.js), staged over several calls, checks every sheet, drops the tenant and emails the owner.
// Production (Vault xnk_no_demo) refuses. Body {"force": true} runs a drill now (manual check).
async function drillRoute(req: Request) {
  if (req.method !== 'POST' || !(await cronOk(req))) return json({ ok: false, error: 'Permintaan tidak valid.' });
  if (noDemo) return json({ ok: false, error: 'Latihan pulihkan hanya di xnk-test.' });
  let body: { force?: boolean } = {};
  try { body = JSON.parse((await req.text()) || '{}'); } catch { body = {}; }
  try {
    const D = W.drill;
    const st = await W.usage.getState(sql, 'drill');
    const r = await D.run(st, {
      now: () => Date.now(),
      force: body.force === true,
      // Coaches with their own old project (Vault xnk_move_<coach>) and, when Vault xnk_backup is set, the coaches the
      // helper keeps nightly copies of (signed-up coaches, adapters/night.js), so the drill takes turns over both.
      coaches: async () => {
        const own = (await sql`select name from vault.secrets where left(name, 9) = 'xnk_move_'`).map((x: W) => String(x.name).slice(9));
        let night: string[] = [];
        const b = W.night.config((await vaultMany(['xnk_backup'])).xnk_backup);
        if (b) {
          try {
            const res = await fetch(b.exec, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ fn: 'pusatNight', args: [b.secret, { list: true }] }) });
            const out = await res.json();
            if (out && out.ok === true && Array.isArray(out.data && out.data.coaches)) night = out.data.coaches.map(String);
          } catch (e) { console.error('xnk-drill', 'night list', String((e as Error)?.message ?? e)); }
        }
        return own.concat(night).filter((n: string) => /^[a-z0-9-]{2,40}$/.test(n) && n !== D.DRILL_TENANT);
      },
      importStep: (coach: string) => runImport(D.DRILL_TENANT, { replace: true, source: coach, backup: 'latest', drill: true }),
      drop: async () => { await store.drop(D.DRILL_TENANT); await sql`delete from move_stage where tenant_id = ${D.DRILL_TENANT}`; seeded.delete(D.DRILL_TENANT); },
      mail: async (m: { subject: string; text: string }) => { if (alertMail && ownerMail) await alertMail({ to: ownerMail, subject: m.subject, text: m.text }); },
    });
    if (r.state !== st) await W.usage.setState(sql, 'drill', r.state);
    console.log('xnk-drill', JSON.stringify({ did: r.did, coach: r.state && r.state.coach, calls: r.state && r.state.calls, ok: r.state && r.state.ok }));
    return json({ ok: true, did: r.did, state: r.state });
  } catch (e) {
    console.error('xnk-drill', String((e as Error)?.message ?? e));
    failed('drill', '');
    return json({ ok: false, error: String((e as Error)?.message ?? e).slice(0, 200) });
  }
}

// Files (T-3125b): POST .../xnk-engine/<tenant>/_files with the cron secret copies every Drive file the coach's data
// refers to (progress photos, payment proofs, coach and client photos) into Storage under the same id, through the
// coach's own moveFiles (same Vault entry and MOVE_SECRET as _import). Files already copied are skipped; each call reads
// for at most 90 s and answers {done: false} when more is left: call again. Answers counts only.
async function filesRoute(req: Request, tenant: string) {
  if (req.method !== 'POST' || !(await cronOk(req))) return json({ ok: false, error: 'Permintaan tidak valid.' });
  return json(await runFiles(tenant));
}
// deno-lint-ignore no-explicit-any
async function runFiles(tenant: string): Promise<any> {
  try {
    const cfg = (await vaultMany(['xnk_move_' + tenant]))['xnk_move_' + tenant];
    if (!cfg) return ({ ok: false, error: 'Belum ada xnk_move_' + tenant + ' di Vault.' });
    const { exec, secret } = JSON.parse(cfg);
    if (!/^https:\/\/script\.google\.com\//.test(String(exec)) || String(secret).length < 32) return ({ ok: false, error: 'Isi Vault tidak valid.' });
    const had = await sql`select 1 from tenant_state where tenant_id = ${tenant}`;
    if (!had.length) return ({ ok: false, error: 'Salin data coach dulu (_import).' });
    let calls = 0;
    const call = async (r: unknown) => {
      calls++;
      const res = await fetch(exec, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ fn: 'moveFiles', args: [secret, r] }) });
      const out = await res.json();
      if (!out || out.ok !== true) throw new Error('moveFiles: ' + String(out && out.error || res.status));
      return out.data;
    };
    const t0 = performance.now();
    const r = await W.move.copyFiles(call, filesStore, tenant, { until: Date.now() + 90000 });
    const res = { ok: r.failed === 0, ...r, calls, ms: Math.round(performance.now() - t0) };
    console.log('xnk-files', tenant, JSON.stringify({ listed: r.listed, had: r.had, copied: r.copied, gone: r.gone, big: r.big, failed: r.failed, done: r.done }));
    return (res);
  } catch (e) {
    console.error('xnk-files', tenant, String((e as Error)?.message ?? e));
    failed('files', tenant);
    return ({ ok: false, error: String((e as Error)?.message ?? e).slice(0, 200) });
  }
}

// Move night (T-3133): POST .../xnk-engine/<tenant>/_cutover with the cron secret. Body {"at": ISO, "to": new client
// address, "start": true} arms a move (state in props XNK_CUTOVER) and starts the notice band on the old system; any
// later call (pg_cron every minute) runs the next steps of adapters/cutover.js that fit in 100 s: old system read-only
// (setMovePause freeze), live copy, files, checks, XNK_LIVE, redirect (GitHub dispatch, Vault xnk_gh_dispatch =
// {"token": "...", "repo": "owner/name"}; without it the step is skipped and moved.json is flipped by hand). A failure
// before "live" switches the old system back on. The owner gets one email on failure or when done.
// T-3140 (hub coaches): "site" = the coach's new address (stored as SITE_URL); after "live" the old project's nightly
// copy back is switched on (movePushBack); the redirect dispatches to the hub repo (Vault xnk_gh_dispatch_hub, same
// shape) for a hub coach. "dry": true = dry run (meant for xnk-test): the old system is never frozen or noticed, the
// copy stays a rehearsal without triggers (no reminder or email ever goes to the coach), nothing is marked live, no
// copy back, no redirect; every other step runs for real.
async function cutoverRoute(req: Request, tenant: string) {
  if (req.method !== 'POST' || !(await cronOk(req))) return json({ ok: false, error: 'Permintaan tidak valid.' });
  let body: { at?: string; to?: string; min?: number; start?: boolean; site?: string; dry?: boolean } = {};
  try { body = JSON.parse((await req.text()) || '{}'); } catch { body = {}; }
  try {
    const cfg = await vaultMany(['xnk_move_' + tenant, 'xnk_gh_dispatch', 'xnk_gh_dispatch_hub']);
    const mv = cfg['xnk_move_' + tenant] ? JSON.parse(cfg['xnk_move_' + tenant]) : null;
    if (!mv || !/^https:\/\/script\.google\.com\//.test(String(mv.exec)) || String(mv.secret).length < 32) return json({ ok: false, error: 'Isi Vault xnk_move_' + tenant + ' tidak valid.' });
    const KEY = 'XNK_CUTOVER';
    const row = await sql`select value from props where tenant_id = ${tenant} and key = ${KEY}`;
    // deno-lint-ignore no-explicit-any
    let state: any = row.length ? JSON.parse(String(row[0].value)) : null;
    const save = (st: unknown) => sql`insert into props (tenant_id, key, value) values (${tenant}, ${KEY}, ${JSON.stringify(st)}) on conflict (tenant_id, key) do update set value = excluded.value`;
    if (body.start === true) {
      if (state && !state.done && !state.error && state.step !== 'pause') return json({ ok: false, error: 'Pindah sedang berjalan.', state });
      const at = new Date(String(body.at || ''));
      if (isNaN(at.getTime())) return json({ ok: false, error: 'Waktu tidak valid.' });
      const site = String(body.site || '');
      if (site && !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[a-z0-9-]+)*\/?$/.test(site)) return json({ ok: false, error: 'Alamat baru coach tidak valid.' });
      const owner = String(body.owner || '').trim();
      if (owner && !/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(owner)) return json({ ok: false, error: 'Email pemilik tidak valid.' });
      state = Object.assign(W.cutover.fresh(at.toISOString()), { to: String(body.to || ''), min: Number(body.min) || 30, site, owner, dry: body.dry === true });
      if (!state.dry) await callOld(mv, 'setMovePause', { at: state.at, min: state.min, to: state.to, freeze: false });   // notice band, not frozen
      await save(state);
      return json({ ok: true, state });
    }
    if (!state) return json({ ok: true, idle: true });
    const hub = (await sql`select 1 from props where tenant_id = ${tenant} and key = 'HUB_SECRET'`).length > 0;
    const ghRaw = hub ? cfg.xnk_gh_dispatch_hub : cfg.xnk_gh_dispatch;
    const gh = ghRaw && !state.dry ? JSON.parse(ghRaw) : null;
    const dry = state.dry === true;
    const engineUrl = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '') + '/functions/v1/xnk-engine/' + tenant;
    // deno-lint-ignore no-explicit-any
    const deps: any = {
      now: () => Date.now(),
      until: Date.now() + 100000,
      pause: (on: boolean) => dry ? Promise.resolve(null) : callOld(mv, 'setMovePause', { at: state.at, min: state.min, to: state.to, freeze: on }),
      importStep: () => runImport(tenant, dry ? { replace: true, quiet: true, site: state.site || '', owner: state.owner || '' } : { replace: true, live: true, site: state.site || '', owner: state.owner || '' }),
      filesStep: () => runFiles(tenant),
      check: async () => {
        const n = await sql`select count(*)::int as n from sheet_rows where tenant_id = ${tenant} and sheet = 'MemberData'`;
        const r = JSON.parse((await engine.handle(tenant, JSON.stringify({ fn: 'getServerInfo', args: [] }))).text);
        const ok = n[0].n > 1 && r && r.ok === true;
        return { ok, why: ok ? '' : 'MemberData ' + n[0].n + ' baris, server ' + (r && r.ok), info: { clients: n[0].n - 1 } };
      },
      // Through the store (not raw SQL), so its memory copy and version stay in step.
      setLive: () => dry ? Promise.resolve(null) : store.commit(tenant, { sheets: {}, props: { set: { XNK_LIVE: 'true' }, del: ['XNK_REHEARSAL'] }, cache: { set: {}, del: [] }, files: { put: [], trash: [], share: [] } }, null),
      redirect: async () => {
        if (!gh || !gh.token || !/^[\w.-]+\/[\w.-]+$/.test(String(gh.repo || ''))) return { skipped: true };
        const res = await fetch('https://api.github.com/repos/' + gh.repo + '/dispatches', {
          method: 'POST',
          headers: { authorization: 'Bearer ' + gh.token, accept: 'application/vnd.github+json', 'user-agent': 'xnk-engine', 'content-type': 'application/json' },
          body: JSON.stringify({ event_type: 'xnk-moved', client_payload: hub ? { tenant, app: String(state.site || '').replace(/\/?$/, '/'), engine: engineUrl } : { tenant } }),
        });
        return res.status === 204 ? { ok: true } : { ok: false, error: 'GitHub ' + res.status };
      },
      mail: async (m: { subject: string; text: string }) => { if (alertMail && ownerMail) await alertMail({ to: ownerMail, subject: m.subject, text: m.text }); },
    };
    if (hub && !dry) deps.pushBack = () => callOld(mv, 'movePushBack', engineUrl);
    // Saved after the run: the live copy replaces the tenant's props (XNK_CUTOVER too), so the state is written back here.
    const before = JSON.stringify(state);
    state = await W.cutover.run(state, deps);
    await save(state);
    console.log('xnk-cutover', tenant, JSON.stringify({ step: state.step, done: state.done, error: state.error }));
    return json({ ok: !state.error, state });
  } catch (e) {
    console.error('xnk-cutover', tenant, String((e as Error)?.message ?? e));
    failed('cutover', tenant);
    return json({ ok: false, error: String((e as Error)?.message ?? e).slice(0, 200) });
  }
}
// One call to the coach's old Apps Script (doPost), guarded by its MOVE_SECRET.
async function callOld(mv: { exec: string; secret: string }, fn: string, req: unknown) {
  const res = await fetch(mv.exec, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ fn, args: [mv.secret, req] }) });
  const out = await res.json();
  if (!out || out.ok !== true) throw new Error(fn + ': ' + String(out && out.error || res.status));
  return out.data;
}

// Way back (T-3126): the coach's old Apps Script project pulls the store every night into its own Sheet
// (runPushBack in src/Pindah.gs). Guarded by the coach's MOVE_SECRET (kept in Vault as xnk_move_<tenant>), and only for
// a coach marked live (XNK_LIVE=true), so a rehearsal copy can never be written over the live Sheet.
async function exportRoute(req: Request, tenant: string) {
  const bad = json({ ok: false, error: 'Permintaan tidak valid.' });
  if (req.method !== 'POST') return bad;
  let body: { secret?: string; req?: unknown } = {};
  try { body = JSON.parse(await req.text()); } catch { return bad; }
  try {
    const cfg = (await vaultMany(['xnk_move_' + tenant]))['xnk_move_' + tenant];
    const want = cfg ? String(JSON.parse(cfg).secret || '') : '';
    const got = String(body.secret ?? '');
    if (want.length < 32 || got.length !== want.length) return bad;
    let diff = 0;
    for (let k = 0; k < got.length; k++) diff |= got.charCodeAt(k) ^ want.charCodeAt(k);
    if (diff !== 0) return bad;
    const snap = await store.load(tenant);
    if (String((snap.props || {}).XNK_LIVE) !== 'true') return json({ ok: false, error: 'Coach ini belum pindah.' });
    const page = W.move.exportPage(snap, body.req);
    later(W.usage.exportSeen(sql, tenant, new Date(), W.move.exportDone(snap, body.req, page)).catch(() => {}));
    return json({ ok: true, data: page });
  } catch (e) {
    console.error('xnk-export', tenant, String((e as Error)?.message ?? e));
    return json({ ok: false, error: 'Server sedang sibuk.' });
  }
}

// Coach sign-up (T-3173, adapters/signup.js): POST .../xnk-engine/_signup {op: check|start|resend|verify, ...} from
// xnkcoach.id/daftar. Closed until the owner opens it (Vault xnk_signup_open = 'on'); the test project (no xnk_no_demo)
// is always open, with Cloudflare's test Turnstile secret when Vault holds no xnk_turnstile_secret. A new coach asks
// GitHub (Vault xnk_gh_dispatch) to rebuild app.xnkcoach.id, which then lists them (GET .../xnk-engine/_coaches).
let signup: W = null;
let takenAt = 0;
let takenList: string[] = [];
async function takenSlugs(): Promise<string[]> {
  // Hub coaches (still on xnk.web.id) and their old addresses are not in our tables: xnkcoach.id publishes them.
  if (Date.now() - takenAt < 600000) return takenList;
  const r = await fetch('https://xnkcoach.id/_taken.json');
  if (!r.ok) { if (takenAt) return takenList; throw new Error('taken.json ' + r.status); }
  const j = await r.json();
  takenList = Array.isArray(j.slugs) ? j.slugs.map(String) : [];
  takenAt = Date.now();
  return takenList;
}
async function signupDeps() {
  const v = await vaultMany(['xnk_turnstile_secret', 'xnk_signup_open', 'xnk_hub_vapid_public', 'xnk_tour_on']);
  const secret = v.xnk_turnstile_secret || (noDemo ? '' : W.signup.TURNSTILE_TEST_SECRET);
  return W.signup.createSignup({
    db: W.signup.pgDb(sql),
    store, engine,
    open: v.xnk_signup_open === 'on' || !noDemo,
    tour: v.xnk_tour_on === 'on',   // T-3181: first-steps guide for new coaches, off until the owner turns it on
    vapidPublic: v.xnk_hub_vapid_public || '',
    execBase: (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '') + '/functions/v1/xnk-engine/',   // T-3176: XNK HQ reaches the new coach here
    turnstile: W.signup.turnstileWith(secret),
    // Wave 3: ?ajak=<coach> on the sign-up link; recorded only while the new HQ is live.
    refer: async (invited: string, inviter: string) => { if (await hq2Live()) await (await hqGet()).coach.refer(invited, inviter); },
    taken: async (slug: string) => (await takenSlugs()).includes(slug),
    sendMail: async (m: { to: string; subject: string; text: string }) => {
      if (!alertMail) throw Object.assign(new Error('Email belum bisa dikirim. Coba lagi nanti.'), { code: 'mail' });
      await alertMail(m);
    },
  });
}
async function signupRoute(req: Request) {
  if (req.method !== 'POST') return json({ ok: false, error: 'Permintaan tidak valid.' });
  let body: W = {};
  try { body = JSON.parse(await req.text()); } catch { return json({ ok: false, error: 'Permintaan tidak valid.' }); }
  const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  try {
    signup = await signupDeps();   // Vault read each time: the owner's open / close switch works at once
    count(0);
    if (body.op === 'check') {
      const c = await signup.check(body.slug);
      if (body.lang === 'en' && c.why) c.why = W.signup.enMsg(c.why);
      return json({ ok: true, data: c });
    }
    if (body.op === 'start') return json({ ok: true, data: await signup.start(body.form, ip) });
    if (body.op === 'resend') return json({ ok: true, data: await signup.resend(body.id) });
    if (body.op === 'verify') {
      const r = await signup.verify({ id: body.id, code: body.code, k: body.k });
      seeded.add(r.slug);
      console.log('xnk-signup', JSON.stringify({ slug: r.slug, coach: r.coach }));
      later(afterSignup(r).catch((e) => console.error('xnk-signup-after', r.slug, String((e as Error)?.message ?? e))));
      return json({ ok: true, data: r });
    }
    return json({ ok: false, error: 'Permintaan tidak valid.' });
  } catch (e) {
    const code = (e as W)?.code;
    const tr = (m: string) => body.lang === 'en' ? W.signup.enMsg(m) : m;   // Phase AM: English sign-up page
    if (code) return json({ ok: false, error: tr(String((e as Error).message)), code });
    console.error('xnk-signup', String((e as Error)?.message ?? e));
    failed('signup', '');
    return json({ ok: false, error: tr('Server sedang sibuk. Coba lagi sebentar.') });
  }
}
// After a new coach: rebuild app.xnkcoach.id so /<slug>/ exists, and send the coach their links.
async function appRebuild(tenant: string) {
  const cfg = await vaultMany(['xnk_gh_dispatch']);
  const gh = cfg.xnk_gh_dispatch ? JSON.parse(cfg.xnk_gh_dispatch) : null;
  if (!(gh && gh.token && /^[\w.-]+\/[\w.-]+$/.test(String(gh.repo || '')))) throw new Error('Vault xnk_gh_dispatch belum diisi');
  const res = await fetch('https://api.github.com/repos/' + gh.repo + '/dispatches', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + gh.token, accept: 'application/vnd.github+json', 'user-agent': 'xnk-engine', 'content-type': 'application/json' },
    body: JSON.stringify({ event_type: 'xnk-signup', client_payload: { tenant } }),
  });
  if (res.status !== 204) throw new Error('GitHub ' + res.status);
}
async function afterSignup(r: { slug: string; panel: string; klien: string; trialUntil: string }) {
  try { await appRebuild(r.slug); } catch (e) { console.error('xnk-signup-dispatch', r.slug, String((e as Error)?.message ?? e)); }
  const p = (await store.load(r.slug)).props || {};
  if (alertMail && p.NOTIF_EMAIL) {
    await alertMail(Object.assign({ to: String(p.NOTIF_EMAIL) }, W.signup.readyMail(p, r)));
  }
}
async function coachesRoute() {
  try { return json({ ok: true, coaches: await W.signup.publicCoaches(sql) }); }
  catch (e) { console.error('xnk-coaches', String((e as Error)?.message ?? e)); return json({ ok: false, coaches: [] }); }
}
// Nightly backup of coaches that live only on the engine (adapters/night.js). The old XNK HQ project (Google helper)
// asks once a night, 01:00–05:59 WIB: POST .../xnk-engine/_backup {secret} = who, then .../<coach>/_backup {secret} =
// the whole store as gzip (move.backupDump). Guard: Vault xnk_backup {"exec", "secret"}; nothing else ever answers data.
async function backupRoute(req: Request, tenant: string) {
  const bad = json({ ok: false, error: 'Permintaan tidak valid.' });
  if (req.method !== 'POST') return bad;
  let body: { secret?: string } = {};
  try { body = JSON.parse(await req.text()); } catch { return bad; }
  try {
    const N = W.night;
    const cfg = N.config((await vaultMany(['xnk_backup'])).xnk_backup);
    if (!cfg || !N.secretOk(cfg.secret, body.secret)) return bad;
    const moved = (await sql`select name from vault.secrets where left(name, 9) = 'xnk_move_'`).map((x: W) => String(x.name).slice(9));
    const ts = await sql`select s.tenant_id, bool_or(p.key = 'XNK_REHEARSAL' and p.value = 'true') as reh
                         from tenant_state s left join props p on p.tenant_id = s.tenant_id group by s.tenant_id`;
    const list: string[] = N.coaches(ts.map((r: W) => ({ id: String(r.tenant_id), rehearsal: !!r.reh })), moved, W.drill.DRILL_TENANT);
    if (!tenant) return json({ ok: true, coaches: list });
    if (list.indexOf(tenant) < 0) return json({ ok: false, error: 'Coach ini tidak dicadangkan di sini.' });
    const dump = W.move.backupDump(await store.load(tenant), tenant, Date.now());
    const gz = await N.gzipJson(dump);
    count(gz.bytes.length);
    later(W.usage.backupSeen(sql, tenant).catch(() => {}));
    console.log('xnk-backup', tenant, JSON.stringify({ sheets: dump.order.length, rows: dump.rows, size: gz.size, gz: gz.bytes.length }));
    return new Response(gz.bytes, { headers: { ...CORS, 'content-type': 'application/gzip' } });
  } catch (e) {
    console.error('xnk-backup', tenant, String((e as Error)?.message ?? e));
    failed('backup', tenant);
    return json({ ok: false, error: 'Server sedang sibuk.' });
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const t0 = performance.now();
  try {
    if (!engine) await (booting ||= boot());
  } catch (e) {
    booting = null;
    return json({ ok: false, error: 'Server belum siap: ' + String(e), auth: false, v: 0 });
  }
  const parts = new URL(req.url).pathname.split('/').filter(Boolean);
  const i = parts.indexOf('xnk-engine');
  if (parts[i + 1] === '_tick') return tickAllRoute(req);
  if (parts[i + 1] === '_signup') return signupRoute(req);
  if (parts[i + 1] === '_coaches') return coachesRoute();
  if (parts[i + 1] === '_gcal') return kalRoute(req);   // Phase AY: back from Google
  if (parts[i + 1] === '_drill') return drillRoute(req);
  if (parts[i + 1] === '_backup') return backupRoute(req, '');
  if (parts[i + 1] === 'konten') return kontenRoute(req);   // T-3553: XNK Konten (not a coach)
  if (parts[i + 1] === 'hq') return hqRoute(req, parts[i + 2] || '');   // T-3177: XNK HQ (not a coach)
  if (parts[i + 1] === '_ping') {   // keep-awake (T-3132): one tiny database read, so a Free project never pauses
    await sql`select 1`;
    count(0);
    return json({ ok: true });
  }
  const tenant = (i >= 0 && parts[i + 1]) || DEFAULT_TENANT;
  if (!/^[a-z0-9-]{2,40}$/.test(tenant)) return json({ ok: false, error: 'Permintaan tidak valid.', auth: false, v: 0 });
  if (req.method === 'GET') return json({ cold, tenant, stats: store.stats });
  if (parts[i + 2] === '_tick') return tickRoute(req, tenant);
  if (parts[i + 2] === '_import') return importRoute(req, tenant);
  if (parts[i + 2] === '_export') return exportRoute(req, tenant);
  if (parts[i + 2] === '_backup') return backupRoute(req, tenant);
  if (parts[i + 2] === '_files') return filesRoute(req, tenant);
  if (parts[i + 2] === '_cutover') return cutoverRoute(req, tenant);
  if (await isBlocked(tenant)) return json({ ok: false, error: 'Akun coach ini sudah ditutup.', auth: false, v: 0 });
  let fnName = '';   // T-3552: the function name of a failed request, never its arguments
  try {
    await ensureSeed(tenant);
    const body = await req.text();
    fnName = /^\s*\{\s*"fn"\s*:\s*"([A-Za-z0-9_]{1,32})"/.exec(body)?.[1] ?? '';
    const t1 = performance.now();
    const handle = async (t: string, b: string) => (await hqBridge(t, b)) ?? await engine.handle(t, b);
    const r = (kal && await kal.bridge(handle, tenant, body)) || await handle(tenant, body);
    const t2 = performance.now();
    const signals = r.stats.live || [];   // T-3184: topic names never go into the x-xnk header
    delete r.stats.live;
    if (signals.length && live) later(W.live.send(live, signals).catch((e: unknown) => console.error('xnk-live', tenant, String(e))));
    if (r.stats.push) {   // a push was queued: send it after the answer, not before
      later(engine.sendPush(tenant).catch((e: unknown) => console.error('xnk-push', tenant, String(e))));
    }
    if (r.stats.kal && kal) later(kal.kick(tenant).catch((e: unknown) => console.error('xnk-gcal', tenant, String(e))));   // Phase AY
    count(r.text.length);
    used(tenant, fnName, r.text);
    watchClock();
    const timing = `boot;dur=${(t1 - t0).toFixed(1)}, engine;dur=${(t2 - t1).toFixed(1)}`;
    return new Response(r.text, { headers: { ...CORS, 'content-type': 'application/json', 'server-timing': timing, 'x-xnk': JSON.stringify(r.stats) } });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    console.error('xnk-engine', tenant, msg);   // database detail stays in the function log, never in the answer
    if (msg !== 'Coach belum dipindahkan.') failed(fnName ? 'fn:' + fnName : 'request', tenant);
    return json({ ok: false, error: msg === 'Coach belum dipindahkan.' ? msg : 'Server sedang sibuk. Coba lagi sebentar.', auth: false, v: 0 });
  }
});
