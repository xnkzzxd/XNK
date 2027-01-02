// XNK HQ on tables (T-3177, docs/platform/HQ.md): the owner's dashboard /adminxnk, the coach setup wizard and the hub
// workflow Push XNK call this through the engine route …/xnk-engine/hq with the same {fn, args} → {ok, data} contract
// the old Apps Script HQ (apps-script/xnk-pusat/src/Pusat.gs) had. Answers keep the old shapes, so the dashboard page
// does not change. Data lives in the hq_* tables (adapters/hq.sql) instead of Script Properties.
//
// Fixed tables and pure rules (prices, plans, reserved slugs, subscription state, place check, date helpers) are read
// from Pusat.gs itself (`pure(src)`), so the tests that compare them with hub-harga.js and Plan.gs guard one source.
// Google Drive (weekly backups, final backup + Excel of a leaving coach, folder rename) stays on the old Apps Script
// HQ, the "Google helper": this server asks it with pusatOld(PUSAT_PUSH_SECRET, …) and shows what it answers.
//
// One call = one transaction under an advisory lock: the whole HQ state (a few coaches) is loaded into memory, the
// ported functions work on it exactly like they did on Script Properties, and the changed state is written back.
// Runs in Node (tests) and Deno (engine): fetch, crypto.subtle and the `postgres` client passed in.
'use strict';

const LOCK = 7177;
const WIB = 7 * 3600 * 1000;
const ENGINE_EXEC_RE = /^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/xnk-engine\/[a-z0-9-]{2,40}$/;
const OLD_INFO_MS = 10 * 60 * 1000;
const HUBJSON_MS = 10 * 60 * 1000;
const DAILY_HOUR = 6;   // 06:00 WIB, like runPusatDaily
const SESSION_MS = 90 * 864e5;         // a login lasts 90 days from the last visit (Zan, 2026-12-25), same as adapters/konten.js
const RENEW_MS = 864e5;                // renewed at most once a day
const DELETE_OWNER_DAY = 28;   // same day as DATAREQ.ownerDay in HapusAkun.gs (tested)
const SETTINGS_PLAIN = ['PUSAT_EMAIL', 'PUSAT_WA', 'HUB_URL', 'HUB_REPO', 'XNK_REPO', 'QUOTA_MAIL', 'QUOTA_FETCH', 'QUOTA_TRIGGER_MIN',
  'GITHUB_TOKEN', 'PUSAT_PUSH_SECRET', 'PUSAT_OLD_URL'];

/** Constants and pure functions of Pusat.gs (no Google service is touched at load or by these functions). */
function pure(src) {
  const names = ['PUSAT_TIERS', 'PUSAT_TIER_KEYS', 'PUSAT_CYCLES', 'PUSAT_SETUP', 'PUSAT_EXTRA_COACH', 'PUSAT_THANKS_MONTHS', 'PUSAT_CYCLE_X',
    'PUSAT_PAY_KINDS', 'PUSAT_PAY_KEEP', 'PUSAT_PLAN_FEATURES', 'PUSAT_PLAN_LABELS', 'PUSAT_PLAN_TIER', 'PUSAT_PLAN_WARN_DAYS', 'PUSAT_PLAN_OLD_LIB',
    'PUSAT_RESERVED', 'PUSAT_SLUG_RE', 'PUSAT_EXEC_RE', 'PUSAT_SUB_GRACE_DAYS', 'PUSAT_SUB_REMIND', 'PUSAT_OUT_DAYS', 'PUSAT_OUT_WARN', 'PUSAT_OUT_NOTE',
    'PUSAT_HIST_DAYS', 'PUSAT_QUOTA_WARN', 'PUSAT_QUOTA_DEFAULTS', 'PUSAT_TICK_LATE_MS', 'PUSHKICK_EVERY_MIN', 'PUSHKICK_HOURS',
    'cleanPlace_', 'subStatus_', 'dayDiff_', 'addMonths_', 'addDays_', 'validDate_', 'planOf_', 'tierFromPrice_', 'subNote_', 'brandOk_'];
  // eslint-disable-next-line no-new-func
  return new Function(src + '\n;return {' + names.map(n => n + ': ' + n).join(', ') + '};')();
}

function createHq(o) {
  const sql = o.sql;
  const P = o.pure || pure(o.pusatSrc);
  /** Rp 39.000 or $39 (Phase AM: dollar amounts are whole cents). */
  const money = (n, cur) => cur === 'USD' ? '$' + (Number(n) / 100).toFixed(Number(n) % 100 ? 2 : 0) : 'Rp ' + Number(n || 0).toLocaleString('id-ID');
  const now = o.now || (() => Date.now());
  const F = o.fetch || ((...a) => fetch(...a));
  const mail = o.mail || null;              // {send({to, subject, text})} (Resend) or null
  const ownerMail = o.ownerEmail || '';     // Vault xnk_owner_email
  const ownerTenant = o.ownerTenant || 'xnk';   // the platform owner's own coach account
  let hubCache = null;                      // {at, json}
  // Sign-up coaches (no Google account, no hub.json row) live only on the engine: on "Hapus coach" the engine blocks
  // them and rebuilds xnkcoach.id + app.xnkcoach.id (rebuildApp), and on day 30 their files go (purgeFiles).
  const rebuildApp = o.rebuildApp || null;  // async () => void
  const purgeFiles = o.purgeFiles || null;  // async (tenant) => number of files deleted
  const pushStats = o.pushStats || null;    // Fase AL Wave 5: async () => {tenant: {coach, client, app, sent, failed, gone}}
  // New HQ (adapters/hq2.js, docs/platform/HQ2.md): free access, discounts, promo codes, custom plans and nonaktif change
  // what is sent to the coach. Both servers use the same pure rules (hq2.rules), so they never disagree.
  const RU = o.rules || null;

  const iso = t => new Date(t == null ? now() : t).toISOString();
  const today = () => new Date(now() + WIB).toISOString().slice(0, 10);
  const errMsg = e => String(e && e.message ? e.message : e);
  const isExec = u => P.PUSAT_EXEC_RE.test(String(u || '')) || ENGINE_EXEC_RE.test(String(u || ''));
  const slugOk = s => P.PUSAT_SLUG_RE.test(String(s || '')) && !/--/.test(String(s));

  // ── State: load everything, work in memory, write back ────────────────────────────────────────────────────────

  async function load(tx) {
    const S = { coaches: {}, subs: {}, plans: {}, hist: {}, set: {}, perks: {}, uses: {}, dirty: new Set(), setDirty: new Set(), histDirty: new Set(), fetches: 0, dropped: [] };
    for (const r of await tx`select * from hq_coaches order by slug`) {
      S.coaches[r.slug] = { exec: r.exec, secret: r.secret, at: iso(r.registered_at), status: r.status || null, push: r.push || {}, out: r.out_state || null, siteq: r.site_queue || '', source: r.source || '', inactive: r.inactive === true };
    }
    for (const r of await tx`select * from hq_subs`) {
      S.subs[r.slug] = { tier: r.tier, cycle: r.cycle, price: Number(r.price), due: r.due, email: r.email, ro: r.ro, setup: r.setup, sent: r.sent || {}, pushed: r.pushed || null, thanks: r.thanks || null, trial: r.trial || '', pay: [] };
      if (r.cur === 'USD') S.subs[r.slug].cur = 'USD';   // column from hq.sql Phase AM; missing column = rupiah
    }
    for (const r of await tx`select * from hq_payments order by slug, id`) {
      const s = S.subs[r.slug];
      if (!s) continue;
      const pay = { at: r.at, date: r.date, amount: Number(r.amount), kind: r.kind, note: r.note };
      if (r.method) pay.method = r.method;
      if (r.code) pay.code = r.code;
      if (r.disc_src) pay.disc = r.disc_src;
      if (r.cur === 'USD') pay.cur = 'USD';
      if (r.kind === 'langganan' || r.due || r.next) { pay.due = r.due; pay.next = r.next; }   // same shape as the old SUB_.pay
      s.pay.push(pay);
    }
    for (const r of await tx`select * from hq_plans`) {
      const p = { add: r.add_f || [], off: r.off_f || [], enforceFrom: r.enforce_from || '', pushed: r.pushed || null, brand: r.brand || null };
      if (r.limits) p.limits = r.limits;
      if (r.features) p.features = r.features;
      if (r.custom) p.custom = r.custom;
      S.plans[r.slug] = p;
    }
    if (RU) {   // hq2: open perks and code uses (read only here; hq2 writes them)
      for (const r of await tx`select * from hq_perks where ended_at = '' order by id`) (S.perks[r.slug] = S.perks[r.slug] || {})[r.kind] = RU.perkRow(r);
      for (const r of await tx`select u.id, u.slug, u.at, u.code, c.kind, c.value, c.bills, c.plans from hq_code_uses u join hq_codes c on c.code = u.code order by u.id`) {
        (S.uses[r.slug] = S.uses[r.slug] || []).push(RU.useRow(r));
      }
    }
    for (const r of await tx`select * from hq_history order by slug, day`) {
      (S.hist[r.slug] = S.hist[r.slug] || []).push([r.day, r.active30, r.total, r.done7, r.next7, r.mail, r.fetch_n, r.trigger_min == null ? null : Number(r.trigger_min), r.ok]);
    }
    for (const r of await tx`select key, value from hq_settings`) S.set[r.key] = r.value;
    return S;
  }

  async function save(tx, S, renamed) {
    for (const [from, to] of renamed || []) {
      await tx`update hq_coaches set slug = ${to} where slug = ${from}`;   // cascades to subs, payments, plans, history
    }
    const live = Object.keys(S.coaches);
    // T-3173: a sign-up coach whose data was deleted on day 30 leaves HQ too (cascades to subs, payments, plans, history).
    for (const slug of S.dropped || []) await tx`delete from hq_coaches where slug = ${slug}`;
    if (S.dirty.size) {
      await tx`delete from hq_coaches where not (slug = any(${live})) and source <> 'signup'`;   // sign-up coaches stay (T-3176)
      for (const slug of S.dirty) {
        const c = S.coaches[slug];
        if (!c) continue;
        await tx`insert into hq_coaches (slug, exec, secret, registered_at, status, push, out_state, site_queue, source)
          values (${slug}, ${c.exec}, ${c.secret}, ${c.at}, ${c.status ? tx.json(c.status) : null}, ${tx.json(c.push || {})}, ${c.out ? tx.json(c.out) : null}, ${c.siteq || ''}, ${c.source || ''})
          on conflict (slug) do update set exec = excluded.exec, secret = excluded.secret, registered_at = excluded.registered_at, status = excluded.status,
            push = excluded.push, out_state = excluded.out_state, site_queue = excluded.site_queue`;
        const s = S.subs[slug];
        if (s) {
          await tx`insert into hq_subs (slug, tier, cycle, price, due, email, ro, setup, sent, pushed, thanks, trial)
            values (${slug}, ${s.tier}, ${s.cycle}, ${s.price}, ${s.due}, ${s.email}, ${s.ro}, ${tx.json(s.setup)}, ${tx.json(s.sent || {})}, ${s.pushed ? tx.json(s.pushed) : null}, ${s.thanks ? tx.json(s.thanks) : null}, ${s.trial || ''})
            on conflict (slug) do update set tier = excluded.tier, cycle = excluded.cycle, price = excluded.price, due = excluded.due, email = excluded.email,
              ro = excluded.ro, setup = excluded.setup, sent = excluded.sent, pushed = excluded.pushed, thanks = excluded.thanks, trial = excluded.trial`;
          // Phase AM: only a dollar coach touches the new cur columns, so rupiah coaches work before the column exists.
          if (s.cur === 'USD') await tx`update hq_subs set cur = 'USD' where slug = ${slug}`;
          await tx`delete from hq_payments where slug = ${slug}`;
          for (const p of (s.pay || []).slice(-P.PUSAT_PAY_KEEP)) {
            await tx`insert into hq_payments (slug, at, date, amount, kind, due, next, note, method, code, disc_src)
              values (${slug}, ${String(p.at || '')}, ${String(p.date || '')}, ${Number(p.amount) || 0}, ${String(p.kind || 'langganan')}, ${String(p.due || '')}, ${String(p.next || '')}, ${String(p.note || '')},
                ${String(p.method || '')}, ${String(p.code || '')}, ${String(p.disc || '')})`;
          }
          if ((s.pay || []).some(p => p.cur === 'USD')) {
            await tx`update hq_payments set cur = 'USD' where slug = ${slug} and at = any(${(s.pay || []).filter(p => p.cur === 'USD').map(p => String(p.at || ''))})`;
          }
        }
        const p = S.plans[slug];
        if (p) {
          await tx`insert into hq_plans (slug, add_f, off_f, limits, enforce_from, features, pushed, brand)
            values (${slug}, ${tx.json(p.add || [])}, ${tx.json(p.off || [])}, ${p.limits ? tx.json(p.limits) : null}, ${p.enforceFrom || ''},
              ${Array.isArray(p.features) ? tx.json(p.features) : null}, ${p.pushed ? tx.json(p.pushed) : null}, ${p.brand ? tx.json(p.brand) : null})
            on conflict (slug) do update set add_f = excluded.add_f, off_f = excluded.off_f, limits = excluded.limits, enforce_from = excluded.enforce_from,
              features = excluded.features, pushed = excluded.pushed, brand = excluded.brand`;
        }
      }
    }
    for (const slug of S.histDirty) {
      if (!S.coaches[slug]) continue;
      await tx`delete from hq_history where slug = ${slug}`;
      for (const r of S.hist[slug] || []) {
        await tx`insert into hq_history (slug, day, active30, total, done7, next7, mail, fetch_n, trigger_min, ok)
          values (${slug}, ${r[0]}, ${r[1]}, ${r[2]}, ${r[3]}, ${r[4]}, ${r[5]}, ${r[6]}, ${r[7]}, ${r[8] ? 1 : 0})`;
      }
    }
    if (S.fetches) {
      const d = today(), fq = S.set.FQ && S.set.FQ.day === d ? S.set.FQ : { day: d, n: 0 };
      S.set.FQ = { day: d, n: fq.n + S.fetches };
      S.setDirty.add('FQ');
    }
    for (const k of S.setDirty) {
      if (S.set[k] === undefined || S.set[k] === null) await tx`delete from hq_settings where key = ${k}`;
      else await tx`insert into hq_settings (key, value) values (${k}, ${tx.json(S.set[k])}) on conflict (key) do update set value = excluded.value`;
    }
  }

  /** Run fn(S) under the HQ lock. A call that throws changes nothing, except the count of wrong PINs / codes (guard). */
  async function withState(fn) {
    let refused = null;
    const done = await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${LOCK})`;
      const S = await load(tx);
      S.renamed = []; S.tx = tx;
      let out, err = null;
      try { out = await fn(S); } catch (e) { err = e; }
      if (err) {   // nothing of a failed call is kept, except the count of wrong PINs / codes
        if (!S.failed) throw err;
        await tx`insert into hq_settings (key, value) values (${S.failed}, ${tx.json(S.set[S.failed])}) on conflict (key) do update set value = excluded.value`;
        refused = err;
        return null;
      }
      await save(tx, S, S.renamed);
      return out;
    });
    if (refused) throw refused;
    return done;
  }

  const setting = (S, k, d) => { const v = S.set[k]; return v == null || v === '' ? (d == null ? '' : d) : String(v); };
  const setSet = (S, k, v) => { S.set[k] = v; S.setDirty.add(k); };
  const touch = (S, slug) => S.dirty.add(slug);
  const hubUrl = S => setting(S, 'HUB_URL', 'https://xnk.web.id').replace(/\/+$/, '');
  const ownerTo = S => setting(S, 'PUSAT_EMAIL') || ownerMail;
  const quotaLimits = S => {
    const n = (k, d) => { const v = Number(setting(S, k, '')); return isFinite(v) && v > 0 ? v : d; };
    return { mail: n('QUOTA_MAIL', P.PUSAT_QUOTA_DEFAULTS.mail), fetch: n('QUOTA_FETCH', P.PUSAT_QUOTA_DEFAULTS.fetch), triggerMin: n('QUOTA_TRIGGER_MIN', P.PUSAT_QUOTA_DEFAULTS.triggerMin) };
  };
  const fetchToday = S => (S.set.FQ && S.set.FQ.day === today() ? S.set.FQ.n : 0) + S.fetches;

  // ── Network ───────────────────────────────────────────────────────────────────────────────────────────────────

  async function http(S, url, init) { S.fetches++; return F(url, init); }

  /** POST JSON to a coach server and read the answer. Apps Script answers 302 → GET the Location (postAppsRaw_). */
  async function ask(S, url, body) {
    let r = await http(S, url, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body), redirect: 'manual' });
    let at = url;
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location');
      if (!loc) throw new Error('HTTP ' + r.status + ' tanpa alamat pengalihan');
      at = loc;
      r = await http(S, loc, { redirect: 'follow' });
    }
    const text = await r.text();
    try { const j = JSON.parse(text); if (j && typeof j === 'object') return j; } catch (e) { /* below */ }
    const t = String(text || '').match(/<title[^>]*>([^<]{0,80})/i);
    const host = String(at || '').replace(/^https?:\/\/([^/?#]+).*$/, '$1');
    throw new Error('HTTP ' + r.status + ' dari ' + host + (t ? ', halaman "' + t[1].trim() + '"' : text ? ', bukan JSON' : ', kosong'));
  }

  function gh(S) {
    const h = { accept: 'application/vnd.github+json', 'user-agent': 'xnk-hq', 'content-type': 'application/json' };
    const t = setting(S, 'GITHUB_TOKEN');
    if (t) h.authorization = 'Bearer ' + t;
    return h;
  }

  async function hubJson(S) {
    if (hubCache && now() - hubCache.at < HUBJSON_MS) return hubCache.json;
    let j = {};
    try {
      const r = await http(S, 'https://raw.githubusercontent.com/' + setting(S, 'HUB_REPO', 'xnkzzxd/xnk-template-site') + '/main/hub.json', {});
      if (r.status === 200) { const x = JSON.parse(await r.text()); if (x && typeof x === 'object') j = x; }
    } catch (e) { j = {}; }
    hubCache = { at: now(), json: j };
    return j;
  }
  async function hubCoaches(S) { return (await hubJson(S)).coaches || []; }
  async function hubExec(S, slug) {
    const hit = (await hubCoaches(S)).filter(x => x && x.slug === slug)[0];
    // A coach who moved (T-3140) lives on the engine; the old Apps Script address is only a read-only backup.
    const to = hit && hit.moved && String(hit.moved.exec || '');
    if (to && ENGINE_EXEC_RE.test(to)) return to;
    return hit && isExec(hit.exec) ? String(hit.exec) : '';
  }
  /** The coach's live server. A known engine address stays, so a hub.json that can't be read never sends HQ back to the old system. */
  async function execOf(S, slug) {
    const c = S.coaches[slug];
    if (ENGINE_EXEC_RE.test(c.exec)) return c.exec;
    const exec = (await hubExec(S, slug)) || c.exec;
    if (ENGINE_EXEC_RE.test(exec)) { c.exec = exec; touch(S, slug); }
    return exec;
  }

  async function hubDispatch(S, inputs) {
    const r = await http(S, 'https://api.github.com/repos/' + setting(S, 'HUB_REPO', 'xnkzzxd/xnk-template-site') + '/actions/workflows/hub.yml/dispatches',
      { method: 'POST', headers: gh(S), body: JSON.stringify({ ref: 'main', inputs }) });
    if (r.status !== 204) throw new Error('GitHub menolak (' + r.status + ')');
    hubCache = null;
  }
  async function hubSet(S, slug, aksi) {
    const manual = 'Jalankan sendiri: repo hub → Actions → Hub XNK → aksi ' + aksi + ', slug ' + slug + '.';
    if (!setting(S, 'GITHUB_TOKEN')) return manual;
    try { await hubDispatch(S, { aksi, slug }); return 'ok'; } catch (e) { return errMsg(e).slice(0, 100) + '. ' + manual; }
  }

  /** Newest Library tag lib-v<N> of the XNK repo: {version, commit, at}; kept 1 hour. Shown on the dashboard only: every
   *  coach runs on the engine, so an older Library is no longer a problem to report. */
  async function latestLib(S) {
    const c = S.set.LATEST_LIB || null;
    if (c && now() - c.at < 3600 * 1000) return c;
    try {
      const repo = setting(S, 'XNK_REPO', 'xnkzzxd/XNK');
      const r = await http(S, 'https://api.github.com/repos/' + repo + '/git/matching-refs/tags/lib-v', { headers: gh(S) });
      if (r.status !== 200) return c;
      let best = null;
      JSON.parse(await r.text()).forEach((x) => {
        const m = String(x.ref).match(/refs\/tags\/lib-v(\d+)$/);
        if (m && (!best || Number(m[1]) > best.version)) best = { version: Number(m[1]), obj: x.object };
      });
      if (!best) return c;
      let commit = best.obj.sha;
      if (best.obj.type === 'tag') {
        const t = await http(S, 'https://api.github.com/repos/' + repo + '/git/tags/' + best.obj.sha, { headers: gh(S) });
        if (t.status === 200) commit = JSON.parse(await t.text()).object.sha;
      }
      const out = { version: best.version, commit, at: now() };
      setSet(S, 'LATEST_LIB', out);
      return out;
    } catch (e) { return c; }
  }

  // ── Owner login (PIN hashed with a salt; sessions signed with a key that never leaves the database) ───────────

  const enc = new TextEncoder();
  const b64u = buf => { let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  async function sha(s) { return b64u(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
  async function hmac(key, s) {
    const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(s)));
  }
  function eq(a, b) {
    a = String(a); b = String(b);
    let diff = a.length ^ b.length;
    for (let i = 0; i < a.length && i < b.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }
  function randomHex(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
  async function hashSecret(plain) { const salt = randomHex(16); return { salt, hash: await sha(salt + ':' + plain) }; }
  async function checkSecret(h, plain) { return !!(h && h.salt && h.hash) && eq(await sha(h.salt + ':' + String(plain || '')), h.hash); }

  async function sign(S, s) {
    const key = setting(S, 'SESSION_SECRET');
    if (key.length < 32) throw new Error('XNK HQ belum disiapkan.');
    return hmac(key, s);
  }
  async function requireOwner(S, token) {
    const parts = String(token || '').split('.');
    const exp = Number(parts[0]);
    if (parts.length !== 2 || !exp || exp < now() || !eq(parts[1], await sign(S, parts[0]))) throw new Error('AUTH: Sesi berakhir. Masuk lagi.');
  }
  /** At most 5 wrong tries per 15 minutes (PIN and enrol code). */
  function guard(S, key) {
    const k = 'FAIL_' + key, g = S.set[k];
    const n = g && g.until > now() ? g.n : 0;
    if (n >= 5) throw new Error('Terlalu banyak percobaan. Coba lagi 15 menit lagi.');
    return () => { S.failed = k; setSet(S, k, { n: n + 1, until: now() + 15 * 60 * 1000 }); };
  }

  async function pusatLogin(S, pin) {
    const fail = guard(S, 'pin');
    if (!S.set.PIN_HASH) throw new Error('PIN XNK HQ belum diatur.');
    if (!(await checkSecret(S.set.PIN_HASH, pin))) { fail(); throw new Error('PIN salah.'); }
    return newToken(S);
  }
  async function newToken(S) {
    const exp = String(now() + SESSION_MS);
    return { token: exp + '.' + (await sign(S, exp)), exp: Number(exp) };
  }
  /** Every visit makes the login last 90 days again: a new token for a valid one older than a day, else ''. */
  async function renew(token) {
    if (!(Number(String(token || '').split('.')[0]) < now() + SESSION_MS - RENEW_MS)) return '';
    return withState(async (S) => { await requireOwner(S, token); return (await newToken(S)).token; });
  }

  // ── Coach registration (coach setup wizard) ────────────────────────────────────────────────────────────────

  async function pusatRegister(S, code, slug, exec, secret) {
    const fail = guard(S, 'enroll');
    if (!S.set.ENROLL_HASH || !(await checkSecret(S.set.ENROLL_HASH, code))) { fail(); throw new Error('Kode daftar XNK HQ salah.'); }
    slug = String(slug || '').trim(); exec = String(exec || '').trim(); secret = String(secret || '');
    if (!slugOk(slug)) throw new Error('Nama di alamat tidak valid.');
    if (!isExec(exec)) throw new Error('Link /exec tidak valid.');
    if (secret.length < 32 || !/^[A-Za-z0-9_-]+$/.test(secret)) throw new Error('Rahasia tidak valid.');
    exec = (await hubExec(S, slug)) || exec;
    try { await ask(S, exec, { fn: 'getServerInfo', args: [] }); } catch (e) {
      throw new Error('Link /exec coach tidak bisa dibuka tanpa login (' + errMsg(e).slice(0, 120) + '). Pakai link dari Deploy → Kelola deployment (bukan link uji), akses "Siapa saja".');
    }
    Object.keys(S.coaches).forEach((s) => { if (s !== slug && S.coaches[s].exec === exec) throw new Error('Link /exec itu sudah terdaftar untuk coach lain.'); });
    const c = S.coaches[slug] || { status: null, push: {}, out: null, siteq: '' };
    Object.assign(c, { exec, secret, at: iso() });
    S.coaches[slug] = c;
    touch(S, slug);
    try { await oldAsk(S, 'coach', slug, { exec, secret, at: c.at }); } catch (e) { /* backup of the new coach waits; visible in the backup column */ }
    return { slug, registered: true };
  }

  // ── Checks ─────────────────────────────────────────────────────────────────────────────────────────────────

  /** A sign-up coach closed by "Hapus coach": the engine refuses every call until day 30, so there is nothing to check. */
  const closed = c => !!(c.out && c.out.kind === 'hapus');

  async function checkOne(S, slug) {
    const c = S.coaches[slug];
    const st = { at: iso(), ok: false, problems: [], data: null };
    if (closed(c)) { st.ok = true; return st; }
    try {
      const j = await ask(S, await execOf(S, slug), { fn: 'hubStatus', args: [c.secret] });
      if (!j || !j.ok) throw new Error(j && j.error ? j.error : 'tanpa jawaban');
      st.data = j.data;
    } catch (e) {
      st.problems.push('Server tidak menjawab (' + errMsg(e).slice(0, 160) + ').');
      return st;
    }
    const d = st.data || {};
    if (c.out) {
      if (d.readonly !== true) st.problems.push('Coach keluar, tetapi mode baca saja belum menyala.');
      st.ok = st.problems.length === 0;
      return st;
    }
    if (!d.triggers || d.triggers.runReminderTick !== 1) st.problems.push('Trigger pengingat ' + (d.triggers && d.triggers.runReminderTick ? 'terpasang ' + d.triggers.runReminderTick + ' kali' : 'tidak terpasang') + '.');
    if (d.reminders && d.reminders.enabled) {
      const last = new Date(d.reminders.lastTickAt || 0).getTime();
      if (!last || now() - last > P.PUSAT_TICK_LATE_MS) st.problems.push('Pengingat menyala tetapi tidak berjalan sejak ' + (last ? new Date(last).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'awal') + '.');
    }
    if (d.quota && typeof d.quota === 'object') {
      const lim = quotaLimits(S), names = { mail: 'Kuota email', fetch: 'Kuota UrlFetch', triggerMin: 'Menit trigger' };
      const y = Array.isArray(d.quotaDays) && d.quotaDays[0] && typeof d.quotaDays[0] === 'object' ? d.quotaDays[0] : null;
      [['hari ini', d.quota], ['kemarin', y]].forEach((p) => {
        if (!p[1]) return;
        Object.keys(names).forEach((k) => {
          const v = Number(p[1][k]) || 0;
          if (v >= lim[k] * P.PUSAT_QUOTA_WARN) st.problems.push(names[k] + ' ' + p[0] + ' ' + v + ' dari ' + lim[k] + ' (≥ 70 %).');
        });
      });
    }
    st.ok = st.problems.length === 0;
    return st;
  }

  async function checkAll(S, only) {
    const out = {};
    for (const slug of Object.keys(S.coaches).sort()) {
      if (only && slug !== only) continue;
      const c = S.coaches[slug];
      if (c.out && c.out.done) continue;
      out[slug] = await checkOne(S, slug);
      c.status = out[slug];
      touch(S, slug);
      histPush(S, slug, out[slug]);
    }
    return out;
  }

  function histPush(S, slug, st) {
    const d = st && st.data, day = today();
    const n = (v) => { const x = Number(v); return v == null || !isFinite(x) ? null : x; };
    const q = d && d.quota && typeof d.quota === 'object' ? d.quota : {};
    const row = [day, n(d && d.clients && d.clients.active30d), n(d && d.clients && d.clients.total), n(d && d.sessions && d.sessions.done7d),
      n(d && d.sessions && d.sessions.next7d), n(q.mail), n(q.fetch), n(q.triggerMin), st && st.ok ? 1 : 0];
    let h = (S.hist[slug] || []).filter(r => r[0] !== day);
    (d && Array.isArray(d.quotaDays) ? d.quotaDays : []).forEach((x) => {
      const dd = x && String(x.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dd) || dd >= day) return;
      const hit = h.filter(r => r[0] === dd)[0];
      if (!hit) return;
      hit[5] = n(x.mail); hit[6] = n(x.fetch); hit[7] = n(x.triggerMin);
    });
    h.push(row);
    h.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    S.hist[slug] = h.slice(-P.PUSAT_HIST_DAYS);
    S.histDirty.add(slug);
  }

  // ── Google helper (old Apps Script HQ: Drive backups) ─────────────────────────────────────────────────────────

  async function oldAsk(S, op, slug, data) {
    const url = setting(S, 'PUSAT_OLD_URL'), secret = setting(S, 'PUSAT_PUSH_SECRET');
    if (!P.PUSAT_EXEC_RE.test(url) || secret.length < 32) throw new Error('Pembantu Google (XNK HQ lama) belum diatur.');
    const j = await ask(S, url, { fn: 'pusatOld', args: data === undefined ? [secret, op, slug] : [secret, op, slug, data] });
    if (!j || !j.ok) throw new Error(j && j.error ? j.error : 'tanpa jawaban');
    return j.data || {};
  }
  /** {backups: {slug: view}, final: {slug: final}, error}; kept 10 minutes. */
  async function oldInfo(S, fresh) {
    const c = S.set.OLD_INFO;
    if (!fresh && c && now() - c.at < OLD_INFO_MS) return c;
    let out;
    try { const d = await oldAsk(S, 'info', ''); out = { at: now(), backups: d.backups || {}, final: d.final || {}, error: '' }; }
    catch (e) { out = { at: now(), backups: (c && c.backups) || {}, final: (c && c.final) || {}, error: errMsg(e).slice(0, 160) }; }
    setSet(S, 'OLD_INFO', out);
    return out;
  }
  async function backupView(S, slug) {
    const i = await oldInfo(S);
    return i.backups[slug] || { at: '', okAt: '', fileUrl: '', rows: 0, error: i.error || '', fails: 0, queued: false, running: false };
  }
  async function backupNow(S, slug) {
    if (!slugOk(slug) || !S.coaches[slug]) throw new Error('Coach tidak terdaftar.');
    const r = await oldAsk(S, 'backup', slug);
    await oldInfo(S, true);
    return r;
  }

  async function setupState(S) {
    const i = await oldInfo(S);
    const st = { auth: true, daily: true, backup: !i.error, pushKick: true, editor: '' };
    st.ok = st.auth && st.daily && st.backup && st.pushKick;
    return st;
  }

  // ── Web Push on the hub ──────────────────────────────────────────────────────────────────────────────────────

  const pushView = c => { const p = c.push || {}; return { on: !!p.on, active: !!p.active, subs: Number(p.subs) || 0, at: p.at || '', error: p.error || '' }; };
  async function hubVapid(S) { const k = String((await hubJson(S)).vapidPublic || ''); return /^B[A-Za-z0-9_-]{86}$/.test(k) ? k : ''; }

  async function pushSync(S, slug, key) {
    const c = S.coaches[slug], p = c.push = c.push || {}, exec = await execOf(S, slug);
    p.at = iso();
    try {
      if (!key) throw new Error('Kunci publik hub belum ada (jalankan workflow Push XNK aksi "kunci").');
      const j = await ask(S, exec, { fn: 'hubPushKey', args: [c.secret, key, !!p.on] });
      if (j && j.code === 'unknown_fn') throw new Error('Library coach belum punya hubPushKey; perbarui coach.');
      if (!j || !j.ok) throw new Error(j && j.error ? j.error : 'tanpa jawaban');
      const d = j.data || {};
      if (p.on && (typeof d.relay !== 'string' || d.relay.length < 24)) throw new Error('Jawaban coach tanpa rahasia relay.');
      p.active = !!d.on;
      if (typeof d.relay === 'string' && d.relay.length >= 24) p.relay = d.relay;
      p.exec = exec;
      p.subs = Number(d.subs) || 0;
      p.error = '';
    } catch (e) { p.error = errMsg(e).slice(0, 160); }
    touch(S, slug);
    return p;
  }
  async function pushSyncAll(S) {
    const out = {};
    let key = null;
    for (const slug of Object.keys(S.coaches).sort()) {
      const p = S.coaches[slug].push || {};
      if (!p.on && !p.active) continue;
      if (key === null) key = await hubVapid(S);
      out[slug] = await pushSync(S, slug, key);
    }
    return out;
  }
  async function pushSet(S, slug, on) {
    if (!slugOk(slug) || !S.coaches[slug]) throw new Error('Coach tidak terdaftar.');
    if (on && S.coaches[slug].out) throw new Error('Coach ini sudah keluar. Tekan "Aktifkan lagi" dulu.');
    const key = await hubVapid(S);
    if (on && !key) throw new Error('Kunci publik hub belum ada. Jalankan workflow Push XNK di repo hub dengan aksi "kunci" dulu.');
    S.coaches[slug].push = Object.assign(S.coaches[slug].push || {}, { on: !!on });
    touch(S, slug);
    const r = await pushSync(S, slug, key);
    if (r.error) throw new Error('Pilihan disimpan, tetapi coach belum menerimanya: ' + r.error);
    return pushView(S.coaches[slug]);
  }
  function pushTargets(S) {
    return Object.keys(S.coaches).sort().map((slug) => {
      const c = S.coaches[slug], p = c.push || {};
      if (c.out) return null;
      return p.on && p.active && p.relay && isExec(p.exec) ? { slug, exec: p.exec, relay: p.relay } : null;
    }).filter(Boolean);
  }
  function pusatPushTargets(S, pushSecret) {
    const want = setting(S, 'PUSAT_PUSH_SECRET');
    if (want.length < 32 || !eq(String(pushSecret == null ? '' : pushSecret), want)) throw new Error('Permintaan tidak valid.');
    return { coaches: pushTargets(S) };
  }
  async function pushKick(S) {
    const hour = new Date(now() + WIB).getUTCHours();
    if (hour < P.PUSHKICK_HOURS[0] || hour >= P.PUSHKICK_HOURS[1]) return { skipped: 'jam' };
    if (!setting(S, 'GITHUB_TOKEN')) return { skipped: 'token' };
    if (!pushTargets(S).length) return { skipped: 'mati' };
    let code = 0;
    try {
      const r = await http(S, 'https://api.github.com/repos/' + setting(S, 'HUB_REPO', 'xnkzzxd/xnk-template-site') + '/actions/workflows/push.yml/dispatches',
        { method: 'POST', headers: gh(S), body: JSON.stringify({ ref: 'main', inputs: { aksi: 'kirim' } }) });
      code = r.status;
    } catch (e) { code = -1; }
    setSet(S, 'PUSHKICK_LAST', code !== 204 ? { at: iso(), code } : null);
    return { started: code === 204, code };
  }

  // ── Rename ─────────────────────────────────────────────────────────────────────────────────────────────────

  async function siteSync(S, slug) {
    const c = S.coaches[slug], url = c.siteq;
    if (!url) return { ok: true };
    try {
      const j = await ask(S, await execOf(S, slug), { fn: 'hubSiteUrl', args: [c.secret, url] });
      if (j && j.code === 'unknown_fn') throw new Error('Library coach belum punya hubSiteUrl; perbarui coach (dicoba lagi besok pagi).');
      if (!j || !j.ok) throw new Error(j && j.error ? j.error : 'tanpa jawaban');
      c.siteq = ''; touch(S, slug);
      return { ok: true, siteUrl: url };
    } catch (e) { return { error: errMsg(e).slice(0, 160) }; }
  }

  async function pusatRename(S, token, oldSlug, newSlug) {
    await requireOwner(S, token);
    const from = String(oldSlug == null ? '' : oldSlug).trim(), to = String(newSlug == null ? '' : newSlug).trim().toLowerCase();
    if (!slugOk(to)) throw new Error('Nama baru tidak valid: huruf kecil, angka dan tanda hubung, 3 sampai 30 karakter.');
    if (P.PUSAT_RESERVED.indexOf(to) !== -1) throw new Error('Nama "' + to + '" dipakai sistem; pilih nama lain.');
    if (to === from) throw new Error('Nama baru sama dengan nama sekarang.');
    const hc = await hubCoaches(S);
    const mine = hc.filter(x => x && (x.slug === from || (x.slug === to && (x.aliases || []).indexOf(from) !== -1)))[0];
    hc.forEach((x) => {
      if (!x || x === mine) return;
      if (x.slug === to || (x.aliases || []).indexOf(to) !== -1) throw new Error('Nama "' + to + '" sudah dipakai coach "' + x.slug + '" di hub.');
    });
    if (!slugOk(from) || !S.coaches[from]) throw new Error('Coach tidak terdaftar.');
    if (S.coaches[to]) throw new Error('Nama "' + to + '" sudah terdaftar di XNK HQ.');
    [S.coaches, S.subs, S.plans, S.hist].forEach((m) => { if (m[from] !== undefined) { m[to] = m[from]; delete m[from]; } });
    S.renamed.push([from, to]);
    S.coaches[to].siteq = hubUrl(S) + '/' + to;
    touch(S, to);
    if (S.histDirty.delete(from)) S.histDirty.add(to);
    const out = { slug: to, from, site: 'ok', folder: 'ok', hub: 'ok' };
    try { out.folder = (await oldAsk(S, 'rename', from, { to })).folder || 'ok'; await oldInfo(S, true); }
    catch (e) { out.folder = 'Backup di Apps Script lama belum ikut ganti nama (' + errMsg(e).slice(0, 100) + ').'; }
    const r = await siteSync(S, to);
    if (r.error) out.site = r.error + ' Dicoba lagi tiap pagi.';
    if (mine && mine.slug === to) out.hub = 'hub.json sudah memakai nama baru.';
    else if (!setting(S, 'GITHUB_TOKEN')) out.hub = 'Jalankan sendiri: repo hub → Actions → Hub XNK → aksi ganti-slug, slug ' + from + ', slug_baru ' + to + '.';
    else {
      try { await hubDispatch(S, { aksi: 'ganti-slug', slug: from, slug_baru: to }); }
      catch (e) { out.hub = errMsg(e).slice(0, 100) + '. Jalankan sendiri: Hub XNK → aksi ganti-slug, slug ' + from + ', slug_baru ' + to + '.'; }
    }
    return out;
  }

  // ── Subscriptions and payments ───────────────────────────────────────────────────────────────────────────────

  /** Subscription with the same defaults as subState_ (no row = Komplimen). */
  function sub(S, slug) {
    const s = S.subs[slug] || {};
    const tier = P.PUSAT_TIER_KEYS.indexOf(s.tier) !== -1 ? s.tier : 'gratis';
    const cycle = P.PUSAT_CYCLES.indexOf(s.cycle) !== -1 ? s.cycle : 'bulanan';
    const su = s.setup && typeof s.setup === 'object' ? s.setup : {};
    return {
      tier, cycle, plan: P.planOf_(tier, cycle), price: Math.max(0, Math.floor(Number(s.price) || 0)),
      due: P.validDate_(s.due) ? s.due : '', email: String(s.email || ''), ro: s.ro === 'on' || s.ro === 'off' ? s.ro : 'auto',
      setup: { kind: su.kind === 'standar' || su.kind === 'custom' ? su.kind : 'none', price: Math.max(0, Math.floor(Number(su.price) || 0)), paidAt: P.validDate_(su.paidAt) ? su.paidAt : '' },
      pay: Array.isArray(s.pay) ? s.pay.filter(x => x && typeof x === 'object') : [],
      sent: s.sent && typeof s.sent === 'object' ? s.sent : {},
      pushed: s.pushed && typeof s.pushed === 'object' ? s.pushed : null,
      thanks: s.thanks && typeof s.thanks === 'object' ? s.thanks : null,
      trial: P.validDate_(s.trial) ? s.trial : '',   // T-3180: sign-up trial (Pro until this WIB date, then Free)
      cur: s.cur === 'USD' ? 'USD' : 'IDR',   // Phase AM (T-3406): a foreign coach's plan price and payments are US cents
    };
  }
  function subPut(S, slug, s) {
    S.subs[slug] = { tier: s.tier, cycle: s.cycle, price: s.price, due: s.due || '', email: s.email || '', ro: s.ro, setup: s.setup, sent: s.sent || {}, pushed: s.pushed || null, thanks: s.thanks || null, trial: s.trial || '', pay: (s.pay || []).slice(-P.PUSAT_PAY_KEEP) };
    if (s.cur === 'USD') S.subs[slug].cur = 'USD';
    touch(S, slug);
  }
  const plan = (S, slug) => S.plans[slug] || {};
  function planPut(S, slug, p) { S.plans[slug] = p; touch(S, slug); }
  function tierPrice(S, slug, tier, cycle) {
    const row = P.PUSAT_TIERS[tier];
    if (!row || row[cycle] == null) return undefined;
    const lim = tier === 'studio' ? (plan(S, slug).limits || {}).coaches : 0;
    return row[cycle] + (lim > 5 ? (lim - 5) * P.PUSAT_EXTRA_COACH * P.PUSAT_CYCLE_X[cycle] : 0);
  }
  const subHistory = s => (s.pay || []).filter(p => p.kind === 'langganan').map(p => ({ at: p.at, due: p.due || '', next: p.next || '', price: p.amount }));
  const subStatus = s => P.subStatus_(s, today());
  function subView(S, slug) {
    const s = sub(S, slug), st = subStatus(s);
    return {
      plan: s.plan, tier: s.tier, tierName: (P.PUSAT_TIERS[s.tier] || {}).name || (s.tier === 'lain' ? 'Lainnya' : 'Komplimen'), cycle: s.cycle,
      price: s.price, due: s.due, email: s.email, ro: s.ro, thanks: s.thanks,
      state: st.state, days: st.days, graceLeft: st.graceLeft, readonly: st.readonly,
      setup: s.setup, pay: s.pay.slice(-10), history: subHistory(s).slice(-6),
      pushed: s.pushed ? { on: !!s.pushed.on, at: s.pushed.at || '', error: s.pushed.error || '' } : null,
    };
  }
  /** hq2 rules context of one coach. */
  function rctx(S, slug, s) {
    return { today: today(), sub: s || sub(S, slug), plan: plan(S, slug), perks: S.perks[slug] || {}, uses: S.uses[slug] || [],
      pay: payInfo(S), wa: setting(S, 'PUSAT_WA'), inactive: !!S.coaches[slug].inactive };
  }
  function roWant(S, slug, s) {
    if (S.coaches[slug].out) return { on: true, note: P.PUSAT_OUT_NOTE, left: true };
    s = s || sub(S, slug);
    if (RU) { const w = RU.roOverride(rctx(S, slug, s)); if (w) return w; }   // nonaktif (panel only) / free access
    const st = subStatus(s);
    return { on: st.readonly, note: P.subNote_(s, st), left: false };
  }
  async function subSync(S, slug, force) {
    const c = S.coaches[slug];
    let s = sub(S, slug);
    const w = roWant(S, slug, s), p = s.pushed;
    const need = !p ? w.on : (!!p.on !== w.on || (p.note || '') !== w.note || !!p.left !== w.left || !!p.panel !== !!w.panel || !!p.error || (force && (s.plan === 'bulanan' || p.on)));
    if (!need) return null;
    const out = { on: w.on, note: w.note, left: w.left, at: iso(), error: '' };
    if (w.panel) out.panel = true;
    try {
      // panel = true (hq2 nonaktif): only the coach panel is read-only, clients keep working (Langganan.gs).
      const args = w.left ? [c.secret, w.on, w.note, true] : w.panel ? [c.secret, w.on, w.note, false, true] : [c.secret, w.on, w.note];
      const j = await ask(S, await execOf(S, slug), { fn: 'hubReadonly', args });
      if (j && j.code === 'unknown_fn') throw new Error('Library coach belum punya hubReadonly; perbarui coach.');
      if (!j || !j.ok) throw new Error(j && j.error ? j.error : 'tanpa jawaban');
      if (!!(j.data && j.data.on) !== w.on) throw new Error('Coach menjawab keadaan lain.');
    } catch (e) { out.error = errMsg(e).slice(0, 160); }
    s = sub(S, slug);
    s.pushed = out;
    subPut(S, slug, s);
    return out;
  }
  async function sendMail(to, subject, text) {
    if (!mail) throw new Error('Email belum diatur (RESEND_API_KEY).');
    if (!to) throw new Error('Alamat email pemilik belum diatur.');
    await mail.send({ to, subject, text });
  }
  async function subRemind(S, slug) {
    if (S.coaches[slug].out) return '';
    const s = sub(S, slug), st = subStatus(s);
    if (s.plan !== 'bulanan' || !s.due || st.days == null || st.days < 0) return '';
    if (RU && RU.quietBill(rctx(S, slug, s))) return '';   // nonaktif, or free access that ends after the due day
    const R = P.PUSAT_SUB_REMIND;
    const kind = st.days <= R[1] ? R[1] : st.days <= R[0] ? R[0] : 0;
    if (!kind) return '';
    const key = s.due + '|' + kind;
    if (s.sent[key]) return '';
    if (kind === R[0] && s.sent[s.due + '|' + R[1]]) return '';
    const to = s.email || ownerTo(S);
    const name = String(((await hubCoaches(S)).filter(x => x && x.slug === slug)[0] || {}).name || slug);
    const when = st.days === 0 ? 'hari ini' : st.days === 1 ? 'besok' : st.days + ' hari lagi';
    const paket = (P.PUSAT_TIERS[s.tier] || {}).name ? ' (paket ' + P.PUSAT_TIERS[s.tier].name + ', ' + s.cycle + ')' : s.cycle === 'tahunan' ? ' (tahunan)' : '';
    const body = 'Halo ' + name + ',\n\nLangganan XNK Coach' + paket + ' untuk ' + hubUrl(S) + '/' + slug + '/ jatuh tempo ' + when + ' (' + s.due + ')' +
      (s.price ? ', sebesar Rp ' + s.price.toLocaleString('id-ID') : '') + '.\n\n' +
      'Setelah jatuh tempo ada masa tenggang ' + P.PUSAT_SUB_GRACE_DAYS + ' hari. Bila belum diperpanjang, akun pindah ke paket Free: ' +
      'semua data tetap aman dan tidak pernah dihapus, fitur berbayar disembunyikan, dan klien aktif dibatasi 3. Bayar kapan saja untuk mengembalikan semuanya.\n\nTerima kasih.\nXNK';
    await sendMail(to, 'XNK: langganan ' + name + ' jatuh tempo ' + when, body);
    s.sent[key] = iso();
    Object.keys(s.sent).forEach((k) => { if (!P.validDate_(k.slice(0, 10)) || P.dayDiff_(k.slice(0, 10), today()) > 60) delete s.sent[k]; });
    subPut(S, slug, s);
    return to;
  }
  // Masa coba (sign-up): email ke coach H-3 dan H-1 sebelum masa coba Pro selesai (Zan 2026-12-17: pita + push + email).
  const TRIAL_REMIND = [3, 1];
  async function trialRemind(S, slug) {
    if (S.coaches[slug].out) return '';
    const s = sub(S, slug);
    if (s.tier !== 'free' || !P.validDate_(s.trial)) return '';
    const days = P.dayDiff_(today(), s.trial);
    if (days < 0) return '';
    const kind = days <= TRIAL_REMIND[1] ? TRIAL_REMIND[1] : days <= TRIAL_REMIND[0] ? TRIAL_REMIND[0] : 0;
    if (!kind) return '';
    const key = s.trial + '|coba' + kind;
    if (s.sent[key] || (kind === TRIAL_REMIND[0] && s.sent[s.trial + '|coba' + TRIAL_REMIND[1]])) return '';
    const to = s.email || ownerTo(S);
    const name = String(((await hubCoaches(S)).filter(x => x && x.slug === slug)[0] || {}).name || slug);
    const when = days === 0 ? 'hari ini' : days === 1 ? 'besok' : days + ' hari lagi';
    const body = 'Halo ' + name + ',\n\nMasa coba Pro XNK Coach Anda selesai ' + when + ' (' + s.trial + ').\n\n' +
      'Setelah itu akun pindah ke paket Free: semua data tetap aman dan tidak pernah dihapus, fitur Pro disembunyikan, dan klien aktif dibatasi 3. ' +
      'Untuk tetap memakai Pro, buka panel lalu tekan Bayar di pita atas (atau Pengaturan → Akun → Paket Anda).\n\nTerima kasih.\nXNK';
    await sendMail(to, 'XNK: masa coba ' + name + ' selesai ' + when, body);
    s.sent[key] = iso();
    subPut(S, slug, s);
    return to;
  }
  async function subDaily(S) {
    const out = {};
    for (const slug of Object.keys(S.coaches).sort()) {
      const probs = [], o = S.coaches[slug].out;
      if ((o && o.done) || closed(S.coaches[slug])) continue;
      try { await subRemind(S, slug); } catch (e) { probs.push('Email pengingat langganan gagal (' + errMsg(e).slice(0, 100) + ').'); }
      try { await trialRemind(S, slug); } catch (e) { probs.push('Email pengingat masa coba gagal (' + errMsg(e).slice(0, 100) + ').'); }
      const r = await subSync(S, slug, true);
      if (r && r.error) probs.push('Mode baca saja belum diterima coach: ' + r.error);
      const pr = await planSync(S, slug, true);
      if (pr && pr.error) probs.push('Paket belum diterima coach: ' + pr.error);
      const st = subStatus(sub(S, slug));
      if (!o && st.state === 'turun') probs.push('Langganan lewat tenggang; coach memakai paket Free.');
      if (!o && st.state === 'tenggang') probs.push('Langganan lewat jatuh tempo; masa tenggang ' + st.graceLeft + ' hari lagi.');
      if (probs.length) out[slug] = probs;
    }
    return out;
  }
  function needCoach(S, slug, leftMsg) {
    if (!slugOk(slug) || !S.coaches[slug]) throw new Error('Coach tidak terdaftar.');
    if (leftMsg !== false && S.coaches[slug].out) throw new Error(leftMsg || 'Coach ini sudah keluar; langganan tidak bisa diubah. Tekan "Aktifkan lagi" dulu.');
  }
  const rupiah = (v, what) => {
    const n = Number(String(v == null ? '' : v).replace(/[.\s]/g, '') || 0);
    if (!isFinite(n) || n < 0 || Math.floor(n) !== n || n > 100000000) throw new Error(what + ' harus bilangan bulat Rp.');
    return n;
  };
  function thanksApply(s) {
    const t = s.thanks;
    if (!t || !t.pending || s.plan !== 'bulanan' || !s.due) return;
    s.due = P.addMonths_(s.due, t.months);
    t.pending = false; t.appliedAt = today();
  }

  async function pusatSubSave(S, token, slug, data) {
    await requireOwner(S, token);
    slug = String(slug || '');
    needCoach(S, slug);
    data = data && typeof data === 'object' ? data : {};
    let tier;
    const cycle = P.PUSAT_CYCLES.indexOf(data.cycle) !== -1 ? data.cycle : 'bulanan', s0 = sub(S, slug);
    if (data.tier != null && data.tier !== '') {
      if (P.PUSAT_TIER_KEYS.indexOf(data.tier) === -1) throw new Error('Pilih paket: Komplimen, Free, Starter, Pro 30, Pro Unlimited, Studio atau lainnya.');
      tier = data.tier;
    } else if (data.plan === 'gratis') tier = 'gratis';
    else if (data.plan === 'bulanan') tier = null;
    else throw new Error('Pilih paket: gratis atau bulanan.');
    const priceRaw = String(data.price == null ? '' : data.price).trim();
    let price = rupiah(priceRaw, 'Harga');
    if (tier === null) tier = P.tierFromPrice_(price);
    if (cycle === 'putus' && s0.cycle !== 'putus') throw new Error('Beli putus tidak dijual lagi; pilih bulanan, tahunan, atau lifetime.');
    if (!priceRaw && tierPrice(S, slug, tier, cycle) != null) price = tierPrice(S, slug, tier, cycle);
    const pl = P.planOf_(tier, cycle);
    const due = String(data.due || '').trim();
    if (due && !P.validDate_(due)) throw new Error('Tanggal jatuh tempo tidak valid.');
    if (pl === 'bulanan' && !due) throw new Error('Isi tanggal jatuh tempo untuk paket ' + cycle + '.');
    const email = String(data.email || '').trim();
    if (email && (email.length > 120 || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email))) throw new Error('Email coach tidak valid.');
    const s = sub(S, slug);
    if (data.setupKind != null) {
      const sk = data.setupKind === 'standar' || data.setupKind === 'custom' ? data.setupKind : data.setupKind === 'none' || data.setupKind === '' ? 'none' : null;
      if (!sk) throw new Error('Jenis setup tidak dikenal.');
      const spRaw = String(data.setupPrice == null ? '' : data.setupPrice).trim();
      if (sk === 'standar' && s.setup.kind !== 'standar') throw new Error('Setup Standar tidak dijual lagi; pilih Custom.');
      s.setup = { kind: sk, price: sk === 'none' ? 0 : spRaw ? rupiah(spRaw, 'Biaya setup') : sk === s.setup.kind ? s.setup.price : P.PUSAT_SETUP[sk], paidAt: sk === 'none' ? '' : s.setup.paidAt };
    }
    const wasMonthly = s.plan === 'bulanan';
    Object.assign(s, { tier, cycle, plan: pl, price, due: pl === 'bulanan' ? due : '', email });
    if (!wasMonthly) thanksApply(s);
    subPut(S, slug, s);
    await subSync(S, slug, false);
    await planSync(S, slug, false);
    await brandSync(S, slug);
    return overview(S);
  }

  async function pusatThanks(S, token, apply) {
    await requireOwner(S, token);
    const list = [];
    for (const slug of Object.keys(S.coaches).sort()) {
      if (S.coaches[slug].out) continue;
      const s = sub(S, slug);
      if (s.thanks) continue;
      const kind = s.setup.kind;
      const paid = s.setup.paidAt || s.pay.some(p => p.kind === 'setup');
      if (!P.PUSAT_THANKS_MONTHS[kind] || !paid) continue;
      const months = P.PUSAT_THANKS_MONTHS[kind], nowDue = s.plan === 'bulanan' && !!s.due;
      const row = { slug, kind, months, due: s.due, newDue: nowDue ? P.addMonths_(s.due, months) : '', pending: !nowDue };
      list.push(row);
      if (!apply) continue;
      s.thanks = { months, kind, at: today(), pending: !nowDue };
      if (nowDue) { s.due = row.newDue; s.thanks.appliedAt = today(); }
      subPut(S, slug, s);
      await subSync(S, slug, false);
      await planSync(S, slug, false);
    }
    const out = { list };
    if (apply) out.overview = await overview(S);
    return out;
  }

  async function subPay(S, slug, data) {
    needCoach(S, slug);
    const kind = data.kind || 'langganan';
    if (P.PUSAT_PAY_KINDS.indexOf(kind) === -1) throw new Error('Jenis pembayaran tidak dikenal.');
    const s = sub(S, slug);
    if (kind === 'langganan' && (s.plan !== 'bulanan' || !s.due)) throw new Error('Atur paket bulanan atau tahunan dan jatuh tempo dulu.');
    if (kind === 'setup' && s.setup.kind === 'none') throw new Error('Atur jenis setup (Standar / Custom) dulu.');
    if ((kind === 'lifetime' || kind === 'putus') && s.cycle !== kind) throw new Error('Cara bayar coach ini bukan ' + (kind === 'putus' ? 'beli putus' : 'lifetime') + '.');
    const raw = String(data.amount == null ? '' : data.amount).trim();
    // hq2: a subscription bill costs the price after the coach discount and the promo code (stacked, rules.bill).
    const bill = RU && kind === 'langganan' && s.cur !== 'USD' ? RU.bill(rctx(S, slug, s), s.price) : null;   // discounts and codes are rupiah
    const amount = raw ? Number(raw.replace(/[.\s]/g, '')) : kind === 'setup' ? s.setup.price : bill ? bill.price : s.price;
    if (!isFinite(amount) || amount < 0 || Math.floor(amount) !== amount || amount > 1000000000 || (amount === 0 && !(bill && bill.price === 0 && !raw))) throw new Error('Jumlah harus bilangan bulat Rp lebih dari 0.');
    const date = String(data.date || '').trim() || today();
    if (!P.validDate_(date) || P.dayDiff_(today(), date) > 1) throw new Error('Tanggal bayar tidak valid.');
    const note = String(data.note || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const entry = { at: iso(), date, amount, kind, note };
    if (s.cur === 'USD') entry.cur = 'USD';
    if (['transfer', 'qris', 'tunai'].indexOf(data.method) !== -1) entry.method = data.method;
    if (/^[A-Z0-9-]{3,20}$/.test(String(data.code || ''))) entry.code = String(data.code);
    if (bill && bill.src) entry.disc = bill.src;
    if (kind === 'langganan') {
      entry.due = s.due; entry.next = P.addMonths_(s.due, s.cycle === 'tahunan' ? 12 : 1);
      s.due = entry.next; s.ro = 'auto';
    } else if (kind === 'setup') s.setup.paidAt = date;
    s.pay.push(entry);
    subPut(S, slug, s);
    await brandSync(S, slug);
    const r = await subSync(S, slug, false);
    const pr = await planSync(S, slug, false);
    if (pr && pr.error) return 'Pembayaran dicatat, tetapi coach belum menerima paketnya: ' + pr.error + ' (dicoba lagi besok pagi).';
    return r && r.error ? 'Pembayaran dicatat, tetapi coach belum menerima keadaan baca saja: ' + r.error + ' (dicoba lagi besok pagi).' : '';
  }
  async function pusatSubPay(S, token, slug, data) {
    await requireOwner(S, token);
    const notice = await subPay(S, String(slug || ''), data && typeof data === 'object' ? data : {});
    const ov = await overview(S);
    if (notice) ov.notice = notice;
    return ov;
  }
  // ── Plan payments from the coach's panel (T-3176, D63) ──────────────────────────────────────────────────────
  // The coach sends a proof photo (src/BayarPaket.gs, Script Property PLAN_PAY_REQ, photo in the coach's private Drive /
  // Storage). Engine coaches are read straight from the props table (one query, so the dashboard and the 5-minute tick
  // see a new proof at once); Apps Script coaches through the daily hubStatus (status.data.payReq). The photo is only
  // fetched when the owner opens it (hubPayProof). Confirm = the same bookkeeping as "Catat bayar" + plan push.

  /** Bank / QRIS shown to coaches, or null. Setting PAY_INFO = {bank, account, holder, qris}. */
  function payInfo(S) {
    const v = S.set.PAY_INFO;
    if (!v || typeof v !== 'object') return null;
    const out = { bank: String(v.bank || ''), account: String(v.account || ''), holder: String(v.holder || '') };
    if (/^https:\/\/[^\s"'<>]+$/.test(String(v.qris || ''))) out.qris = String(v.qris);
    const u = S.set.PAY_INFO_USD;   // Phase AM (T-3406): how coaches who pay in dollars pay. Zan 25 Dec: BRI with SWIFT (no PayPal/Wise)
    if (u && typeof u === 'object' && (u.paypal || u.wise || (u.swift && out.account))) {
      out.usd = { paypal: String(u.paypal || ''), wise: String(u.wise || '') };
      if (u.swift && out.account) out.usd.swift = String(u.swift);
    }
    return out.account || out.qris || out.usd ? out : null;
  }
  async function pusatPayInfoSave(S, token, info) {
    await requireOwner(S, token);
    info = info && typeof info === 'object' ? info : {};
    const t = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
    const v = { bank: t(info.bank, 40), account: t(info.account, 40), holder: t(info.holder, 60), qris: t(info.qris, 400) };
    if (v.account && !/^[\d\s-]{4,40}$/.test(v.account)) throw new Error('Nomor rekening hanya angka.');
    if (v.qris && !/^https:\/\/[^\s"'<>]+$/.test(v.qris)) throw new Error('Link gambar QRIS harus diawali https://.');
    setSet(S, 'PAY_INFO', v.account || v.qris ? v : null);
    if (info.paypal != null || info.wise != null || info.swift != null) {
      const u = { paypal: t(info.paypal, 200), wise: t(info.wise, 80), swift: t(info.swift, 11).toUpperCase() };
      if (u.swift && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(u.swift)) throw new Error('Kode SWIFT harus 8 atau 11 huruf/angka, contoh BRINIDJA.');
      if (u.paypal && !/^https:\/\/[^\s"'<>]+$/.test(u.paypal)) throw new Error('Link PayPal harus diawali https://.');
      if (u.wise && /[<>"']/.test(u.wise)) throw new Error('Isian Wise tidak valid.');
      setSet(S, 'PAY_INFO_USD', u.paypal || u.wise || u.swift ? u : null);
    }
    for (const slug of Object.keys(S.coaches).sort()) { if (!S.coaches[slug].out) await planSync(S, slug, false); }
    return overview(S);
  }
  const engineTenant = exec => { const m = String(exec || '').match(ENGINE_EXEC_RE) ? String(exec).split('/').pop() : ''; return m; };
  /** Open proofs waiting for the owner: [{slug, id, at, tier, name, cycle, amount}]. */
  async function payReqs(S) {
    const out = [], byTenant = {};
    for (const slug of Object.keys(S.coaches)) {
      const c = S.coaches[slug];
      if (c.out) continue;
      const t = engineTenant(await execOf(S, slug));
      if (t) byTenant[t] = slug;
      else {
        const r = c.status && c.status.data && c.status.data.payReq;
        if (r && r.status === 'menunggu') out.push(Object.assign({ slug }, r));
      }
    }
    const tenants = Object.keys(byTenant);
    if (tenants.length) {
      let rows = [];
      try { rows = await sql`select tenant_id, value from props where key = 'PLAN_PAY_REQ' and tenant_id = any(${tenants})`; } catch (e) { rows = []; }
      for (const r of rows) {
        let v = null;
        try { v = JSON.parse(r.value); } catch (e) { v = null; }
        if (!v || v.status !== 'menunggu' || !v.id) continue;
        out.push({ slug: byTenant[r.tenant_id], id: String(v.id), at: String(v.at || ''), tier: String(v.tier || ''), name: (P.PUSAT_TIERS[v.tier] || {}).name || String(v.tier || ''),
          cycle: String(v.cycle || ''), amount: Number(v.amount) || 0, cur: v.cur === 'USD' ? 'USD' : 'IDR', status: 'menunggu' });
      }
    }
    return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }
  async function pusatPayProof(S, token, slug) {
    await requireOwner(S, token);
    slug = String(slug || '');
    needCoach(S, slug, false);
    const j = await ask(S, await execOf(S, slug), { fn: 'hubPayProof', args: [S.coaches[slug].secret] });
    if (j && j.code === 'unknown_fn') throw new Error('Server coach belum punya bayar paket; perbarui coach.');
    if (!j || !j.ok) throw new Error(j && j.error ? j.error : 'Server coach tidak menjawab.');
    return j.data;
  }
  /** Turn on the plan a coach paid for and record the payment. r = {tier, cycle, amount, cur, method?, code?, months?, note?}. */
  async function applyPlanPay(S, slug, r) {
    // Custom plan (Zan 2026-12-17): the coach renews their own custom plan; it stays custom ('lain') at its own price.
    const custom = r.tier === 'custom' ? (plan(S, slug).custom || null) : null;
    if (r.tier === 'custom' ? !custom : (!P.PUSAT_PLAN_TIER[r.tier] || r.tier === 'free')) throw new Error('Paket di permintaan tidak dikenal.');
    if (['bulanan', 'tahunan', 'lifetime'].indexOf(r.cycle) === -1) throw new Error('Cara bayar di permintaan tidak dikenal.');
    const s = sub(S, slug), key = custom ? 'lain' : r.tier, usd = r.cur === 'USD';
    s.cur = usd ? 'USD' : 'IDR';
    s.tier = key; s.cycle = r.cycle; s.plan = P.planOf_(key, r.cycle); s.trial = '';
    // A dollar request carries the coach's own list price in cents (src/BayarPaket.gs PLAN_PRICES_USD); HQ's tier table is rupiah.
    const price = custom ? Math.max(0, Math.floor(Number(custom.price) || 0)) || undefined : usd ? Math.max(1, Math.floor(Number(r.amount) || 0)) : tierPrice(S, slug, r.tier, r.cycle);
    s.price = price != null ? price : Math.max(0, Math.floor(Number(r.amount) || 0));
    if (s.plan === 'bulanan' && (!s.due || s.due < today())) s.due = today();   // trial / Free / lapsed: the paid period starts today
    if (s.plan !== 'bulanan') s.due = '';
    subPut(S, slug, s);
    const pl = plan(S, slug); if (!custom) delete pl.features; planPut(S, slug, pl);
    let notice = await subPay(S, slug, { kind: s.plan === 'bulanan' ? 'langganan' : 'lifetime', amount: String(Math.max(1, Number(r.amount) || 0)), note: r.note || 'Bukti dari panel', method: r.method, code: r.code });
    if (r.months && s.plan === 'bulanan') {   // a code with free months: added after the paid period
      const n = sub(S, slug); n.due = P.addMonths_(n.due, r.months); subPut(S, slug, n);
      const e = await planSync(S, slug, false);
      if (e && e.error && !notice) notice = 'Coach belum menerima paketnya: ' + e.error + ' (dicoba lagi besok pagi).';
    }
    return notice;
  }
  /** A proof photo of the same coach still waiting: the money is in, so it is accepted too. */
  async function closeProof(S, slug) {
    try {
      const row = (await S.tx`select value from props where tenant_id = ${slug} and key = 'PLAN_PAY_REQ'`)[0], r = row ? JSON.parse(row.value) : null;
      if (r && r.status === 'menunggu' && r.id) await ask(S, await execOf(S, slug), { fn: 'hubPayDecide', args: [S.coaches[slug].secret, r.id, true, ''] });
    } catch (e) { /* it stays in Tunggu, marked as already paid */ }
  }
  async function pusatPayDecide(S, token, slug, id, ok, note) {
    await requireOwner(S, token);
    slug = String(slug || ''); id = String(id || '');
    needCoach(S, slug);
    const c = S.coaches[slug], exec = await execOf(S, slug);
    const j = await ask(S, exec, { fn: 'hubPayProof', args: [c.secret] });
    if (!j || !j.ok) throw new Error(j && j.error ? j.error : 'Server coach tidak menjawab.');
    const r = j.data && j.data.req;
    if (!r || r.id !== id) throw new Error('Permintaan ini sudah diganti atau dibatalkan coach. Muat ulang.');
    if (r.status !== 'menunggu') throw new Error('Permintaan ini sudah diputus.');
    note = String(note == null ? '' : note).replace(/\s+/g, ' ').trim().slice(0, 200);
    if (ok !== true && !note) throw new Error('Tulis alasan penolakan untuk coach.');
    let notice = '';
    if (ok === true) {
      notice = await applyPlanPay(S, slug, r);
      // A QR of the same coach that is still open was paid with this proof: its money must not count twice (T-4207).
      await S.tx`update hq_pay_orders set status = 'bukti' where slug = ${slug} and status = 'open'`;
    }
    try {
      const d = await ask(S, exec, { fn: 'hubPayDecide', args: [c.secret, id, ok === true, note] });
      if (!d || !d.ok) throw new Error(d && d.error ? d.error : 'tanpa jawaban');
    } catch (e) { notice = (notice ? notice + ' ' : '') + 'Coach belum menerima keputusan: ' + errMsg(e).slice(0, 120) + '.'; }
    const sent = Object.assign({}, S.set.PAYQ_SENT || {}); delete sent[id]; setSet(S, 'PAYQ_SENT', sent);
    const ov = await overview(S);
    if (notice) ov.notice = notice;
    return ov;
  }
  /** 5-minute tick: one email to the owner per new proof. */
  async function payNotify(S) {
    const list = await payReqs(S), was = S.set.PAYQ_SENT || {}, keep = {};
    const fresh = list.filter(r => !was[r.id]);
    list.forEach((r) => { keep[r.id] = was[r.id] || iso(); });
    if (JSON.stringify(keep) !== JSON.stringify(was)) setSet(S, 'PAYQ_SENT', keep);
    if (!fresh.length) return { sent: 0 };
    const lines = fresh.map(r => '• ' + r.slug + ': ' + r.name + ' ' + r.cycle + ', ' + money(r.amount, r.cur));
    try { await sendMail(ownerTo(S), 'XNK HQ: ' + fresh.length + ' bukti bayar paket menunggu', lines.join('\n') + '\n\nCek bukti dan konfirmasi: ' + hubUrl(S) + '/adminxnk/'); }
    catch (e) { fresh.forEach((r) => { delete keep[r.id]; }); setSet(S, 'PAYQ_SENT', keep); return { sent: 0, mail: errMsg(e) }; }
    return { sent: fresh.length };
  }

  function payFind(S, slug, at) {
    needCoach(S, slug);
    const s = sub(S, slug);
    let i = -1;
    s.pay.forEach((x, k) => { if (i < 0 && at && String(x.at || '') === at) i = k; });
    if (i < 0) throw new Error('Pembayaran tidak ditemukan.');
    return { s, i };
  }
  async function pusatPayEdit(S, token, slug, at, data) {
    await requireOwner(S, token);
    data = data && typeof data === 'object' ? data : {};
    slug = String(slug || '');
    const f = payFind(S, slug, String(at || '')), p = f.s.pay[f.i];
    const raw = String(data.amount == null ? '' : data.amount).trim();
    const amount = Number(raw.replace(/[.\s]/g, ''));
    if (!raw || !isFinite(amount) || amount <= 0 || Math.floor(amount) !== amount || amount > 1000000000) throw new Error('Jumlah harus bilangan bulat Rp lebih dari 0.');
    const date = String(data.date || '').trim() || p.date;
    if (!P.validDate_(date) || P.dayDiff_(today(), date) > 1) throw new Error('Tanggal bayar tidak valid.');
    const oldDate = p.date;
    p.amount = amount; p.date = date; p.note = String(data.note || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (data.method != null) { if (['transfer', 'qris', 'tunai'].indexOf(data.method) !== -1) p.method = data.method; else delete p.method; }
    if (p.kind === 'setup' && f.s.setup.paidAt === oldDate) f.s.setup.paidAt = date;
    subPut(S, slug, f.s);
    return overview(S);
  }
  async function pusatPayDelete(S, token, slug, at) {
    await requireOwner(S, token);
    slug = String(slug || '');
    const f = payFind(S, slug, String(at || '')), st = f.s, p = st.pay[f.i];
    if (p.kind === 'langganan') {
      let last = -1; st.pay.forEach((x, i) => { if (x.kind === 'langganan') last = i; });
      if (last !== f.i) throw new Error('Hanya pembayaran langganan terakhir yang bisa dihapus.');
      if (P.validDate_(p.due)) st.due = p.due;
    }
    st.pay.splice(f.i, 1);
    if (p.kind === 'setup' && !st.pay.some(x => x.kind === 'setup')) st.setup.paidAt = '';
    subPut(S, slug, st);
    return overview(S);
  }
  async function subAction(S, action, slug) {
    needCoach(S, slug);
    const s = sub(S, slug);
    if (action === 'sub-paid') return subPay(S, slug, { kind: 'langganan' });
    if (action === 'sub-ro-on') s.ro = 'on';
    else if (action === 'sub-ro-off') s.ro = 'off';
    else if (action === 'sub-ro-auto') s.ro = 'auto';
    else throw new Error('Aksi tidak dikenal.');
    subPut(S, slug, s);
    const r = await subSync(S, slug, false);
    return r && r.error ? 'Pilihan disimpan, tetapi coach belum menerimanya: ' + r.error + ' (dicoba lagi besok pagi).' : '';
  }

  function moneyView(S) {
    const t = today(), monthKey = t.slice(0, 7), months = [];
    for (let i = 5; i >= 0; i--) months.push({ key: P.addMonths_(monthKey + '-01', -i).slice(0, 7), amount: 0 });
    const byKey = {}; months.forEach((m) => { byKey[m.key] = m; });
    const out = { mrr: 0, monthIn: 0, monthKey, months, upcoming: [], setupUnpaid: [], payments: [] };
    Object.keys(S.coaches).sort().forEach((slug) => {
      const s = sub(S, slug), left = !!S.coaches[slug].out;
      if (!left && s.plan === 'bulanan') {
        out.mrr += s.cycle === 'tahunan' ? Math.round(s.price / 12) : s.price;
        if (s.due) { const st = subStatus(s); out.upcoming.push({ slug, due: s.due, amount: s.price, cycle: s.cycle, state: st.state, days: st.days }); }
      }
      if (!left && s.setup.kind !== 'none' && !s.setup.paidAt) out.setupUnpaid.push(slug);
      s.pay.forEach((p, i) => {
        const d = P.validDate_(p.date) ? p.date : String(p.at || '').slice(0, 10), amt = Number(p.amount) || 0;
        if (!P.validDate_(d)) return;
        if (byKey[d.slice(0, 7)]) byKey[d.slice(0, 7)].amount += amt;
        if (d.slice(0, 7) === monthKey) out.monthIn += amt;
        out.payments.push({ slug, date: d, at: String(p.at || ''), amount: amt, kind: p.kind || 'langganan', note: p.note || '', i });
      });
    });
    out.upcoming.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
    out.payments.sort((a, b) => { const x = a.date + a.at, y = b.date + b.at; return x < y ? 1 : x > y ? -1 : b.i - a.i; });
    out.payments.forEach((p) => { delete p.i; });
    out.payments = out.payments.slice(0, 20);
    return out;
  }

  // ── Plans and features ───────────────────────────────────────────────────────────────────────────────────────

  function planWant(S, slug, s) {
    s = s || sub(S, slug);
    if (!RU) return planWantBase(S, slug, s);
    const ctx = rctx(S, slug, s);
    const want = RU.planOverride(ctx) || planWantBase(S, slug, s);   // free access / custom plan first
    if (want.bill && !want.trialUntil) want.bill.price = RU.bill(ctx, want.bill.price).price;
    return want;
  }
  function planWantBase(S, slug, s) {
    const p = plan(S, slug), st = subStatus(s);
    const tier = P.PUSAT_PLAN_TIER[s.tier] ? s.tier : 'gratis';
    if (tier === 'gratis') return { tier: 'gratis' };
    const pay = payInfo(S);
    if (st.state === 'turun') return Object.assign({ tier: 'free', upgradeWa: setting(S, 'PUSAT_WA') }, pay ? { pay } : {});
    if (tier === 'free' && s.trial && today() <= s.trial) {   // T-3180: sign-up trial, the coach drops to Free by itself
      const t = { tier: 'pro', trialUntil: s.trial, after: 'free' };
      if (setting(S, 'PUSAT_WA')) t.upgradeWa = setting(S, 'PUSAT_WA');
      if (pay) t.pay = pay;
      return t;
    }
    const want = { tier };
    if (pay) want.pay = pay;   // T-3176: bank / QRIS for "Bayar / naik paket" in the coach's panel
    if (s.plan === 'bulanan' && s.due) want.bill = { cycle: s.cycle, due: s.due, price: s.price };
    else if (s.plan === 'sekali') want.bill = { cycle: 'lifetime', due: '', price: s.price };
    if (want.bill && s.cur === 'USD') want.bill.cur = 'USD';
    if (Array.isArray(p.features) && (s.cycle === 'lifetime' || s.cycle === 'putus')) want.features = p.features.slice();
    if (p.add && p.add.length) want.add = p.add.slice();
    if (p.off && p.off.length) want.off = p.off.slice();
    if (p.limits && (p.limits.clients != null || p.limits.coaches != null)) want.limits = p.limits;
    if (p.enforceFrom) want.enforceFrom = p.enforceFrom;
    if (setting(S, 'PUSAT_WA')) want.upgradeWa = setting(S, 'PUSAT_WA');
    return want;
  }
  async function planSync(S, slug, force) {
    const c = S.coaches[slug];
    let p = plan(S, slug);
    const want = planWant(S, slug), key = JSON.stringify(want), was = p.pushed;
    if (!was && want.tier === 'gratis') return null;
    if (was && was.key === key && !was.error && !force) return null;
    const out = { key, at: iso(), error: '' };
    try {
      const exec = await execOf(S, slug);
      let j = await ask(S, exec, { fn: 'hubPlan', args: [c.secret, want] });
      if (j && !j.ok && /Paket tidak dikenal/.test(String(j.error || '')) && P.PUSAT_PLAN_OLD_LIB[want.tier]) {
        j = await ask(S, exec, { fn: 'hubPlan', args: [c.secret, P.PUSAT_PLAN_OLD_LIB[want.tier](want)] });
      }
      if (j && j.code === 'unknown_fn') throw new Error('Library coach belum punya hubPlan; perbarui coach.');
      if (!j || !j.ok) throw new Error(j && j.error ? j.error : 'tanpa jawaban');
      if (j.data && j.data.plan) out.usage = { clients: j.data.plan.clients || null, coaches: j.data.plan.coaches || null };
    } catch (e) { out.error = errMsg(e).slice(0, 160); }
    p = plan(S, slug);
    p.pushed = out;
    planPut(S, slug, p);
    return out;
  }
  function planView(S, slug, s) {
    const p = plan(S, slug), want = planWant(S, slug, s), base = P.PUSAT_PLAN_TIER[want.tier];
    const st = S.coaches[slug].status, live = st && st.plan ? st.plan : null;
    const on = !base ? P.PUSAT_PLAN_FEATURES.slice() : P.PUSAT_PLAN_FEATURES.filter((f) => {
      let b = (want.features || base.features).indexOf(f) !== -1;
      if ((want.add || []).indexOf(f) !== -1) b = true;
      if ((want.off || []).indexOf(f) !== -1) b = false;
      return b;
    });
    return {
      tier: want.tier, lapse: want.tier === 'free' && !!s && s.tier !== 'free', frozen: !!want.features,
      base: base ? base.features : P.PUSAT_PLAN_FEATURES, on, add: p.add || [], off: p.off || [],
      limits: { clients: p.limits && p.limits.clients != null ? p.limits.clients : null, coaches: p.limits && p.limits.coaches != null ? p.limits.coaches : null },
      tierLimits: base ? { clients: base.clients, coaches: base.coaches } : null,
      brand: { ok: P.brandOk_(s || sub(S, slug)), pushed: p.brand || null },
      enforceFrom: p.enforceFrom || '',
      usage: live ? { clients: live.clients || null, coaches: live.coaches || null } : (p.pushed && p.pushed.usage) || null,
      pushed: p.pushed ? { at: p.pushed.at, error: p.pushed.error || '' } : null,
      labels: P.PUSAT_PLAN_LABELS, features: P.PUSAT_PLAN_FEATURES,
      tiers: P.PUSAT_PLAN_TIER, cycle: (s || sub(S, slug)).cycle || '',
    };
  }
  async function pusatPlanSave(S, token, slug, data) {
    await requireOwner(S, token);
    slug = String(slug || '');
    needCoach(S, slug, 'Coach ini sudah keluar. Tekan "Aktifkan lagi" dulu.');
    data = data && typeof data === 'object' ? data : {};
    const s = sub(S, slug);
    if (data.tier != null && data.tier !== s.tier) {
      if (!P.PUSAT_PLAN_TIER[data.tier]) throw new Error('Pilih paket Free, Starter, Pro 30, Pro Unlimited atau Studio.');
      s.tier = data.tier; s.cycle = s.cycle || 'bulanan'; s.plan = P.planOf_(s.tier, s.cycle);
      if (s.cycle === 'putus') { s.cycle = 'lifetime'; s.plan = 'sekali'; }
      s.price = tierPrice(S, slug, s.tier, s.cycle);
      if (s.plan === 'bulanan' && !s.due) { s.due = P.addMonths_(today(), 1); thanksApply(s); }
      subPut(S, slug, s);
      const pp = plan(S, slug); delete pp.features; planPut(S, slug, pp);
    }
    const base = P.PUSAT_PLAN_TIER[s.tier];
    if (!base) throw new Error('Pilih paket Free, Starter, Pro 30, Pro Unlimited atau Studio di Langganan dulu.');
    const p = plan(S, slug);
    const lifetime = s.cycle === 'lifetime' || s.cycle === 'putus';
    if (lifetime && !Array.isArray(p.features)) p.features = base.features.slice();
    const ref = lifetime ? p.features : base.features;
    if (data.on != null) {
      if (!Array.isArray(data.on)) throw new Error('Daftar fitur tidak valid.');
      const on = data.on.map(String);
      on.forEach((f) => { if (P.PUSAT_PLAN_FEATURES.indexOf(f) === -1) throw new Error('Fitur tidak dikenal: ' + f); });
      p.add = on.filter(f => ref.indexOf(f) === -1);
      p.off = ref.filter(f => on.indexOf(f) === -1);
    }
    const num = (v, what) => {
      const t = String(v == null ? '' : v).trim();
      if (t === '') return null;
      const n = Number(t);
      if (!isFinite(n) || n < 0 || Math.floor(n) !== n || n > 10000) throw new Error(what + ' harus bilangan bulat 0–10000.');
      return n;
    };
    const priceBefore = tierPrice(S, slug, s.tier, s.cycle);
    p.limits = { clients: num(data.clients, 'Batas klien'), coaches: num(data.coaches, 'Batas coach') };
    if (data.enforceFrom === 'warn') p.enforceFrom = P.addDays_(today(), P.PUSAT_PLAN_WARN_DAYS);
    else if (data.enforceFrom != null) {
      const d = String(data.enforceFrom).trim();
      if (d && !P.validDate_(d)) throw new Error('Tanggal mulai berlaku tidak valid.');
      p.enforceFrom = d;
    }
    planPut(S, slug, p);
    const priceAfter = tierPrice(S, slug, s.tier, s.cycle);
    if (priceBefore != null && s.price === priceBefore && priceAfter !== priceBefore) { s.price = priceAfter; subPut(S, slug, s); }
    await subSync(S, slug, false);
    await planSync(S, slug, false);
    return overview(S);
  }
  async function brandSync(S, slug) {
    const p = plan(S, slug), want = P.brandOk_(sub(S, slug)), was = p.brand || null;
    if (was && was.on === want && !was.error) return '';
    if (!was && !want && sub(S, slug).setup.kind !== 'custom') return '';
    const out = { on: want, at: iso(), error: '' };
    const manual = 'Jalankan sendiri: repo hub → Actions → Hub XNK → aksi simpan, slug ' + slug + ', merek ' + (want ? 'ya' : 'tidak') + '.';
    if (!setting(S, 'GITHUB_TOKEN')) out.error = manual;
    else try { await hubDispatch(S, { aksi: 'simpan', slug, warna: 'tetap', merek: want ? 'ya' : 'tidak' }); } catch (e) { out.error = errMsg(e).slice(0, 100) + '. ' + manual; }
    p.brand = out;
    planPut(S, slug, p);
    return out.error || 'ok';
  }

  // ── Training place ───────────────────────────────────────────────────────────────────────────────────────────

  function hubPlace(slug, hc) {
    const hit = (hc || []).filter(x => x && x.slug === slug)[0];
    const r = hit ? P.cleanPlace_(hit.place) : { place: null };
    return r.place || null;
  }
  async function pusatSetPlace(S, token, slug, name, city) {
    await requireOwner(S, token);
    slug = String(slug == null ? '' : slug).trim();
    if (!slugOk(slug)) throw new Error('Nama di alamat tidak valid.');
    const r = P.cleanPlace_({ name, city });
    if (r.error) throw new Error(r.error);
    if (!(await hubCoaches(S)).some(x => x && x.slug === slug)) throw new Error('Coach "' + slug + '" belum ada di hub.json. Tambahkan dulu lewat Hub XNK (aksi simpan).');
    const p = r.place;
    const inputs = { aksi: 'simpan', slug, warna: 'tetap', tempat: p ? p.name : '-', kota: p ? p.city : '' };
    const manual = 'Jalankan sendiri: repo hub → Actions → Hub XNK → aksi simpan, slug ' + slug + ', tempat ' + inputs.tempat + (inputs.kota ? ', kota ' + inputs.kota : '') + '.';
    const out = { slug, place: p, hub: 'ok' };
    if (!setting(S, 'GITHUB_TOKEN')) { out.hub = manual; return out; }
    try { await hubDispatch(S, inputs); } catch (e) { out.hub = errMsg(e).slice(0, 100) + '. ' + manual; }
    return out;
  }

  // ── Coach leaves ─────────────────────────────────────────────────────────────────────────────────────────────

  async function outView(S, slug, hc) {
    const hit = (hc || []).filter(x => x && x.slug === slug)[0];
    const o = S.coaches[slug].out, inactive = !!(hit && hit.inactive === true);
    if (!o) return inactive ? { hubInactive: true } : null;
    const left = P.dayDiff_(today(), o.deleteOn), f = (await oldInfo(S)).final[slug] || o.final || {};
    return {
      at: o.at, day: o.day, deleteOn: o.deleteOn, daysLeft: left, done: o.done || '', hub: o.hub || '', hubInactive: inactive, kind: o.kind || '',
      canUndo: !o.done && left > 0,
      final: { state: f.state || '', dirUrl: f.dirUrl || '', fileUrl: f.fileUrl || '', xlsxUrl: f.xlsxUrl || '', xlsxError: f.xlsxError || '', error: f.error || '', at: f.at || '' },
    };
  }
  async function pusatLeave(S, token, slug, confirm) {
    await requireOwner(S, token);
    slug = String(slug == null ? '' : slug).trim();
    needCoach(S, slug, false);
    if (String(confirm == null ? '' : confirm).trim() !== slug) throw new Error('Ketik "' + slug + '" persis untuk memastikan coach ini keluar.');
    const c = S.coaches[slug];
    if (c.out) throw new Error('Coach "' + slug + '" sudah ditandai keluar.');
    const day = today();
    if (c.source === 'signup') return dropSignup(S, slug, day);
    c.out = { at: iso(), day, deleteOn: P.addDays_(day, P.PUSAT_OUT_DAYS), done: '', hub: '', final: { state: 'antre', dir: '', dirUrl: '', fileUrl: '', xlsxUrl: '', error: '' } };
    touch(S, slug);
    const res = { slug, day, deleteOn: c.out.deleteOn, dirUrl: '', readonly: 'ok', push: 'ok', backup: 'ok', hub: 'ok' };
    const r = await subSync(S, slug, true);
    if (r && r.error) res.readonly = r.error + ' Dicoba lagi tiap pagi.';
    const p = c.push || {};
    if (p.on || p.active) {
      p.on = false; c.push = p;
      const pr = await pushSync(S, slug, await hubVapid(S));
      if (pr.error) res.push = pr.error + ' Dicoba lagi tiap pagi.';
    }
    try { res.dirUrl = (await oldAsk(S, 'leave', slug, { at: c.out.at, day: c.out.day, deleteOn: c.out.deleteOn })).dirUrl || ''; await oldInfo(S, true); }
    catch (e) { res.backup = 'Backup akhir belum bisa diminta (' + errMsg(e).slice(0, 100) + '); coba "Backup sekarang".'; }
    res.hub = await hubSet(S, slug, 'nonaktif');
    c.out.hub = res.hub;
    return res;
  }
  // ── Hapus coach (T-3173): a coach who signed up on xnkcoach.id/daftar ─────────────────────────────────────────
  // At once: blocked on the engine (no panel, no portal, no sign-in), off the coach lists of xnkcoach.id and
  // app.xnkcoach.id, read-only for good, push off. The nightly Drive backup keeps running until day 30, and its last
  // copies stay in XNK Backup/<slug>/Malam. On day 30 the daily check deletes the coach's data, files and HQ rows for
  // good. "Aktifkan lagi" undoes it until then.
  async function setBlocked(slug, on) {
    if (!(await sql`select to_regclass('tenants') is not null as ok`)[0].ok) return;
    await sql`update tenants set blocked = ${!!on} where tenant_id = ${slug}`;
  }
  async function rebuild() {
    if (!rebuildApp) return 'Daftar coach di xnkcoach.id diperbarui saat situs dibangun lagi.';
    try { await rebuildApp(); return 'ok'; } catch (e) { return 'Situs belum dibangun ulang (' + errMsg(e).slice(0, 100) + ').'; }
  }
  async function dropSignup(S, slug, day) {
    const c = S.coaches[slug];
    c.out = { at: iso(), day, deleteOn: P.addDays_(day, P.PUSAT_OUT_DAYS), done: '', hub: '', kind: 'hapus' };
    touch(S, slug);
    const res = { slug, day, deleteOn: c.out.deleteOn, dirUrl: '', readonly: 'ok', push: 'ok', backup: 'ok', hub: 'ok', kind: 'hapus' };
    await setBlocked(slug, true);
    const r = await subSync(S, slug, true);
    if (r && r.error) res.readonly = r.error + ' Dicoba lagi tiap pagi.';
    const p = c.push || {};
    if (p.on || p.active) {
      p.on = false; c.push = p;
      const pr = await pushSync(S, slug, await hubVapid(S));
      if (pr.error) res.push = pr.error + ' Dicoba lagi tiap pagi.';
    }
    res.hub = await rebuild();
    c.out.hub = res.hub;
    return res;
  }
  /** Day 30: everything the engine holds for this coach goes, then the HQ rows. Run from the daily check only. */
  async function purgeSignup(S, slug) {
    let files = 0;
    if (purgeFiles) files = await purgeFiles(slug);
    await sql.begin(async (tx) => {
      for (const t of ['sheet_rows', 'sheet_meta', 'props', 'cache', 'move_stage', 'gcal_links', 'gcal_states', 'tenant_state', 'tenants']) {
        if ((await tx`select to_regclass(${t}) is not null as ok`)[0].ok) await tx`delete from ${tx(t)} where tenant_id = ${slug}`;
      }
      if ((await tx`select to_regclass('signups') is not null as ok`)[0].ok) await tx`delete from signups where slug = ${slug}`;
    });
    delete S.coaches[slug]; delete S.subs[slug]; delete S.plans[slug]; delete S.hist[slug];
    S.dropped.push(slug);
    S.dirty.add(slug);
    await rebuild();
    return files;
  }

  async function leaveUndo(S, slug) {
    needCoach(S, slug, false);
    const o = S.coaches[slug].out;
    if (!o) throw new Error('Coach ini tidak sedang keluar.');
    if (o.kind === 'hapus') {
      if (P.dayDiff_(today(), o.deleteOn) <= 0) throw new Error('Lewat ' + P.PUSAT_OUT_DAYS + ' hari; data coach ini sudah dijadwalkan dihapus.');
      S.coaches[slug].out = null;
      touch(S, slug);
      await setBlocked(slug, false);
      const notes = [];
      const r = await subSync(S, slug, true);
      if (r && r.error) notes.push('Baca saja belum dimatikan di coach: ' + r.error + ' (dicoba lagi tiap pagi).');
      const h = await rebuild();
      if (h !== 'ok') notes.push(h);
      return notes.join(' ');
    }
    if (o.done) throw new Error('Akun Google coach ini sudah ditandai dihapus; tidak bisa diaktifkan lagi.');
    if (P.dayDiff_(today(), o.deleteOn) <= 0) throw new Error('Lewat ' + P.PUSAT_OUT_DAYS + ' hari (jadwal hapus akun ' + o.deleteOn + '); tidak bisa diaktifkan lagi dari sini.');
    S.coaches[slug].out = null;
    touch(S, slug);
    const notes = [];
    try { await oldAsk(S, 'leave-undo', slug); await oldInfo(S, true); } catch (e) { notes.push('Backup akhir di Apps Script lama belum dibatalkan: ' + errMsg(e).slice(0, 100) + '.'); }
    const r = await subSync(S, slug, true);
    if (r && r.error) notes.push('Baca saja belum dimatikan di coach: ' + r.error + ' (dicoba lagi tiap pagi).');
    const h = await hubSet(S, slug, 'aktifkan');
    if (h !== 'ok') notes.push('Situs: ' + h);
    return notes.join(' ');
  }
  async function leaveDone(S, slug) {
    const o = S.coaches[slug] && S.coaches[slug].out;
    if (!slugOk(slug) || !o) throw new Error('Coach ini tidak sedang keluar.');
    if (o.kind === 'hapus') throw new Error('Data coach ini dihapus otomatis pada ' + o.deleteOn + '.');
    if (!o.done) { o.done = today(); touch(S, slug); }
    try { await oldAsk(S, 'leave-done', slug); } catch (e) { return 'Apps Script lama belum diberi tahu (' + errMsg(e).slice(0, 100) + ').'; }
    return '';
  }
  async function outDaily(S) {
    const out = {}, t = today();
    let hc = null;
    const info = await oldInfo(S);
    for (const slug of Object.keys(S.coaches).sort()) {
      const o = S.coaches[slug].out;
      if (!o || o.done) continue;
      const probs = [], left = P.dayDiff_(t, o.deleteOn);
      if (o.kind === 'hapus') {   // T-3173: sign-up coach, deleted by us on day 30
        if (left <= 0) {
          try { const n = await purgeSignup(S, slug); out[slug] = ['Data coach dihapus permanen hari ini (' + n + ' berkas). Salinan malam terakhir tetap di Drive XNK Backup/' + slug + '/Malam.']; }
          catch (e) { out[slug] = ['Hapus data gagal (' + errMsg(e).slice(0, 120) + '); dicoba lagi besok.']; }
        } else if (left <= P.PUSAT_OUT_WARN) out[slug] = ['Data coach dihapus permanen pada ' + o.deleteOn + ' (' + left + ' hari lagi). Batalkan dengan "Aktifkan lagi" di /adminxnk.'];
        continue;
      }
      if (left <= P.PUSAT_OUT_WARN) {
        probs.push('Hapus akun Google coach ' + slug + ' (' + (left > 0 ? 'jadwal ' + o.deleteOn + ', ' + left + ' hari lagi' : left === 0 ? 'jadwal hari ini, ' + o.deleteOn : 'lewat jadwal ' + o.deleteOn) +
          '). Manual oleh pemilik: masuk ke akun Google coach → myaccount.google.com → Data & privasi → Hapus akun Google. Lalu tekan "Akun sudah dihapus" di /adminxnk.');
      }
      const fin = info.final[slug] || o.final;
      if (fin && fin.state === 'gagal') probs.push('Backup akhir gagal (' + (fin.error || '-') + '); dicoba lagi otomatis.');
      if (hc === null) hc = await hubCoaches(S);
      const hit = hc.filter(x => x && x.slug === slug)[0];
      if (hit && hit.inactive !== true && P.dayDiff_(o.day, t) >= 1) probs.push('Situs coach masih aktif di hub.json. Jalankan Hub XNK aksi nonaktif, slug ' + slug + '.');
      if (probs.length) out[slug] = probs;
    }
    return out;
  }

  // ── Dashboard ────────────────────────────────────────────────────────────────────────────────────────────────

  async function overview(S) {
    const hub = hubUrl(S), hc = await hubCoaches(S), coaches = [];
    for (const slug of Object.keys(S.coaches).sort()) {
      const c = S.coaches[slug], s = sub(S, slug);
      // Sign-up coaches: panel on coach.xnkcoach.id, portal on app.xnkcoach.id (owner 2026-12-16: separate apps).
      const site = c.source === 'signup' ? 'https://app.xnkcoach.id' : hub, panelSite = c.source === 'signup' ? 'https://coach.xnkcoach.id' : hub;
      coaches.push({ slug, exec: c.exec, registeredAt: c.at, panel: panelSite + '/' + slug + '/', klien: site + '/' + slug + '/klien/', source: c.source || '', status: c.status || null,
        hist: S.hist[slug] || [], backup: await backupView(S, slug), push: pushView(c), sub: subView(S, slug), plan: planView(S, slug, s), out: await outView(S, slug, hc) });
    }
    return {
      hub, latest: await latestLib(S), canAct: !!setting(S, 'GITHUB_TOKEN'), quotaLimits: quotaLimits(S), fetchToday: fetchToday(S),
      push: { secret: setting(S, 'PUSAT_PUSH_SECRET').length >= 32 },
      pushStats: pushStats ? await pushStats().catch(() => ({})) : {},   // Fase AL Wave 5: every coach on this engine
      places: hc.reduce((m, x) => { if (x && P.PUSAT_SLUG_RE.test(String(x.slug))) m[x.slug] = hubPlace(x.slug, hc); return m; }, {}),
      coaches, setup: await setupState(S), money: moneyView(S),
      tiers: P.PUSAT_TIERS, setupPrices: P.PUSAT_SETUP, extraCoach: P.PUSAT_EXTRA_COACH, thanksMonths: P.PUSAT_THANKS_MONTHS,
      payReqs: await payReqs(S), payInfo: S.set.PAY_INFO && typeof S.set.PAY_INFO === 'object' ? S.set.PAY_INFO : null,   // T-3176
    };
  }

  async function pusatAction(S, token, action, slug) {
    await requireOwner(S, token);
    action = String(action || '');
    if (action === 'backup') return backupNow(S, String(slug || ''));
    if (action === 'setup') throw new Error('XNK HQ di server baru tidak perlu disiapkan. Backup Drive berjalan di XNK HQ lama; buka editornya bila pita ini tetap tampil.');
    if (action === 'push-on' || action === 'push-off') { await pushSet(S, String(slug || ''), action === 'push-on'); return overview(S); }
    if (action === 'leave-undo' || action === 'leave-done') {
      const note = action === 'leave-undo' ? await leaveUndo(S, String(slug || '')) : await leaveDone(S, String(slug || ''));
      const ov = await overview(S);
      if (note) ov.notice = note;
      return ov;
    }
    if (/^sub-/.test(action)) {
      const err = await subAction(S, action, String(slug || ''));
      const ov = await overview(S);
      if (err) ov.notice = err;
      return ov;
    }
    if (!setting(S, 'GITHUB_TOKEN')) throw new Error('Token GitHub belum diatur di XNK HQ (GITHUB_TOKEN).');
    slug = String(slug || '');
    let wf, inputs;
    if (action === 'bangun') { wf = 'hub.yml'; inputs = { aksi: 'bangun' }; }
    else if (action === 'perbarui' || action === 'hubungkan') {
      if (slug && !slugOk(slug)) throw new Error('Nama di alamat tidak valid.');
      if (action === 'hubungkan' && !slug) throw new Error('Pilih coach.');
      wf = 'coach.yml'; inputs = { aksi: action, slug };
    } else throw new Error('Aksi tidak dikenal.');
    const r = await http(S, 'https://api.github.com/repos/' + setting(S, 'HUB_REPO', 'xnkzzxd/xnk-template-site') + '/actions/workflows/' + wf + '/dispatches',
      { method: 'POST', headers: gh(S), body: JSON.stringify({ ref: 'main', inputs }) });
    if (r.status !== 204) throw new Error('GitHub menolak (' + r.status + '). Periksa token GitHub di XNK HQ.');
    return { started: action, slug };
  }

  /**
   * Hapus akun (docs/platform/HapusAkun.md): a client's deletion request still open on day 28 is emailed to the platform
   * owner too, once per request. The coach's own day-28 email goes through the coach's settings (none on Free), and real
   * deletion waits for the owner. Coach, date and request ID only: no client name leaves the coach's account.
   * The owner's own coach account is left out, its own email already reaches the owner.
   */
  async function deletionRemind(S) {
    if (!(await sql`select to_regclass('sheet_rows') is not null as ok`)[0].ok) return 0;
    // DataRequests columns (DATAREQ_HEADERS in HapusAkun.gs): 0 ID · 2 Jenis · 3 Status · 5 Diminta Pada
    const rows = await sql`select r.tenant_id as slug, r.cells->>0 as id, r.cells->>3 as status, r.cells->>5 as at,
        coalesce((select p.value from props p where p.tenant_id = r.tenant_id and p.key = 'HAPUS_AKUN_LIVE'), '') = 'true' as live
      from sheet_rows r where r.sheet = 'DataRequests' and r.row_no > 1 and r.cells->>2 = 'hapus' and r.cells->>3 in ('minta', 'siap')
        and r.tenant_id <> ${ownerTenant} and r.tenant_id not like 'demo%' and r.tenant_id <> 'restore-test'
        and not exists (select 1 from props p where p.tenant_id = r.tenant_id and p.key = 'XNK_REHEARSAL' and p.value = 'true')
      order by r.cells->>5`;
    const due = rows.map(r => Object.assign({ key: r.slug + ':' + r.id, day: Math.floor((now() - Date.parse(r.at)) / 86400000) }, r))
      .filter(r => r.day >= DELETE_OWNER_DAY);
    const old = S.set.DELETE_SENT || {}, sent = {};
    due.forEach((r) => { if (old[r.key]) sent[r.key] = old[r.key]; });   // closed requests drop out
    const fresh = due.filter(r => !sent[r.key]);
    if (fresh.length) {
      const lines = fresh.map(r => '• Coach ' + r.slug + ': diminta ' + new Date(Date.parse(r.at) + WIB).toISOString().slice(0, 10) + ' (hari ke-' + r.day + '), ' +
        (r.status === 'siap' ? 'coach sudah setuju' : 'coach belum mengonfirmasi') + '. ' +
        (r.live ? 'Data dihapus otomatis pada hari ke-30.' : 'Data BELUM akan dihapus: penghapusan menunggu persetujuan Anda (HAPUS_AKUN_LIVE).') + ' ID ' + r.id);
      await sendMail(ownerTo(S), 'XNK HQ: ' + fresh.length + ' permintaan hapus akun hampir 30 hari',
        lines.join('\n') + '\n\nHalaman Privasi menjanjikan data klien dihapus paling lambat hari ke-30.');
      fresh.forEach((r) => { sent[r.key] = today(); });
    }
    if (JSON.stringify(sent) !== JSON.stringify(old)) setSet(S, 'DELETE_SENT', sent);
    return fresh.length;
  }

  // ── Daily check (06:00 WIB) and the push kick (every 10 minutes) ─────────────────────────────────────────────

  async function daily(S) {
    const res = await checkAll(S);
    const add = (s, msg) => { if (!res[s]) res[s] = { ok: true, problems: [] }; res[s].problems = res[s].problems.concat(msg); res[s].ok = false; };
    for (const s of Object.keys(S.coaches)) {
      if (!S.coaches[s].siteq) continue;
      const r = await siteSync(S, s);
      if (r.error) add(s, 'Alamat baru belum diterima coach: ' + r.error);
    }
    const push = await pushSyncAll(S);
    Object.keys(push).forEach((s) => { if (push[s].error) add(s, 'Notifikasi push: ' + push[s].error); });
    const subP = await subDaily(S);
    Object.keys(subP).forEach(s => add(s, subP[s]));
    const outP = await outDaily(S);
    Object.keys(outP).forEach(s => add(s, outP[s]));
    try { await deletionRemind(S); } catch (e) { add('_hapus', 'Email permintaan hapus akun gagal (' + errMsg(e).slice(0, 100) + ').'); }
    const info = await oldInfo(S, true);
    if (info.error) add('_backup', 'Pembantu Google (backup) tidak menjawab: ' + info.error);
    Object.keys(S.coaches).forEach((s) => {
      const b = info.backups[s];
      if (b && b.fails >= 2) add(s, 'Backup gagal ' + b.fails + ' kali berturut-turut (' + (b.error || '-') + ').');
    });
    const bad = Object.keys(res).sort().filter(s => !res[s].ok);
    if (!bad.length) return { problems: 0 };
    const lines = bad.map(s => '• ' + s + ': ' + res[s].problems.join(' '));
    try { await sendMail(ownerTo(S), 'XNK HQ: ' + bad.length + ' coach perlu dicek', lines.join('\n') + '\n\nDasbor: ' + hubUrl(S) + '/adminxnk/'); }
    catch (e) { return { problems: bad.length, mail: errMsg(e) }; }
    return { problems: bad.length };
  }

  /** Called from the engine's 5-minute tick. Does nothing until HQ was copied in (session key present). */
  async function tick() {
    return withState(async (S) => {
      if (setting(S, 'SESSION_SECRET').length < 32) return { skipped: 'belum' };
      // A rehearsal copy must not send the daily email, subscription reminders or push kicks twice: only the final copy
      // (importProps(…, {live: true})) switches the timers on; until then the old HQ does that work.
      if (setting(S, 'LIVE') !== '1') return { skipped: 'gladi' };
      const out = {};
      const wib = new Date(now() + WIB), d = wib.toISOString().slice(0, 10);
      if (wib.getUTCHours() >= DAILY_HOUR && setting(S, 'DAILY_DAY') !== d) {
        setSet(S, 'DAILY_DAY', d);
        out.daily = await daily(S);
      }
      out.pay = await payNotify(S);   // T-3176
      const last = Number(setting(S, 'PUSHKICK_AT') || 0);
      if (now() - last >= P.PUSHKICK_EVERY_MIN * 60 * 1000 - 30 * 1000) {
        setSet(S, 'PUSHKICK_AT', now());
        out.pushKick = await pushKick(S);
      }
      return out;
    });
  }

  // ── One-time copy from the old HQ (pusatMoveExport answer = its Script Properties, no client data) ───────────

  const J = (v, d) => { try { const x = typeof v === 'string' ? JSON.parse(v) : v; return x == null ? d : x; } catch (e) { return d; } };

  async function importProps(props, opts) {
    const live = !!(opts && opts.live === true);
    if (!props || typeof props !== 'object') throw new Error('Salinan XNK HQ kosong.');
    const all = J(props.COACHES, {});
    return sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${LOCK})`;
      const keepSession = (await tx`select value from hq_settings where key = 'SESSION_SECRET'`)[0];
      // Sign-up coaches (T-3176) never came from the old HQ: the copy keeps them.
      const keep = (await tx`select slug from hq_coaches where source = 'signup'`).map(r => r.slug);
      await tx`delete from hq_history where not (slug = any(${keep}))`; await tx`delete from hq_payments where not (slug = any(${keep}))`;
      await tx`delete from hq_plans where not (slug = any(${keep}))`; await tx`delete from hq_subs where not (slug = any(${keep}))`;
      await tx`delete from hq_coaches where not (slug = any(${keep}))`;
      await tx`delete from hq_settings`;
      const S = { coaches: {}, subs: {}, plans: {}, hist: {}, set: {}, dirty: new Set(), setDirty: new Set(), histDirty: new Set(), fetches: 0, dropped: [] };
      Object.keys(all).forEach((slug) => {
        const c = all[slug] || {};
        if (!slugOk(slug) || !isExec(c.exec) || String(c.secret || '').length < 32) return;
        S.coaches[slug] = { exec: c.exec, secret: c.secret, at: c.at || iso(), status: J(props['ST_' + slug], null), push: J(props['PUSH_' + slug], {}), out: J(props['OUT_' + slug], null), siteq: props['SITEQ_' + slug] || '' };
        S.dirty.add(slug);
        const sraw = J(props['SUB_' + slug], null);
        if (sraw) {
          // subState_ reads old shapes ({plan, price, history}); keep the same reading.
          const price = Math.max(0, Math.floor(Number(sraw.price) || 0));
          const tier = P.PUSAT_TIER_KEYS.indexOf(sraw.tier) !== -1 ? sraw.tier : sraw.plan === 'bulanan' ? P.tierFromPrice_(price) : 'gratis';
          const pay = Array.isArray(sraw.pay) ? sraw.pay : (Array.isArray(sraw.history) ? sraw.history : []).map(h => ({ at: String(h.at || ''), date: String(h.at || '').slice(0, 10), amount: Math.max(0, Math.floor(Number(h.price) || 0)), kind: 'langganan', due: h.due || '', next: h.next || '', note: '' }));
          S.subs[slug] = Object.assign({}, sraw, { tier, price, pay, setup: sraw.setup && typeof sraw.setup === 'object' ? sraw.setup : { kind: 'none', price: 0, paidAt: '' } });
          S.subs[slug] = (function () { const n = sub(S, slug); return { tier: n.tier, cycle: n.cycle, price: n.price, due: n.due, email: n.email, ro: n.ro, setup: n.setup, sent: n.sent, pushed: n.pushed, thanks: n.thanks, pay: n.pay }; })();
        }
        const praw = J(props['PLAN_' + slug], null), braw = J(props['BRAND_' + slug], null);
        if (praw || braw) S.plans[slug] = Object.assign({ add: [], off: [], enforceFrom: '' }, praw || {}, { brand: braw || null });
        const h = J(props['HIST_' + slug], []);
        if (Array.isArray(h) && h.length) { S.hist[slug] = h.filter(r => Array.isArray(r) && /^\d{4}-\d{2}-\d{2}$/.test(String(r[0]))); S.histDirty.add(slug); }
      });
      SETTINGS_PLAIN.forEach((k) => { if (props[k] != null && props[k] !== '') { S.set[k] = String(props[k]); S.setDirty.add(k); } });
      if (props.LATEST_LIB) { S.set.LATEST_LIB = J(props.LATEST_LIB, null); S.setDirty.add('LATEST_LIB'); }
      if (String(props.PUSAT_PIN || '').length >= 8) { S.set.PIN_HASH = await hashSecret(props.PUSAT_PIN); S.setDirty.add('PIN_HASH'); }
      if (String(props.PUSAT_ENROLL_CODE || '').length >= 8) { S.set.ENROLL_HASH = await hashSecret(props.PUSAT_ENROLL_CODE); S.setDirty.add('ENROLL_HASH'); }
      S.set.SESSION_SECRET = keepSession ? keepSession.value : randomHex(32); S.setDirty.add('SESSION_SECRET');
      if (live) { S.set.LIVE = '1'; S.setDirty.add('LIVE'); }
      if (new Date(now() + WIB).getUTCHours() >= DAILY_HOUR) { S.set.DAILY_DAY = today(); S.setDirty.add('DAILY_DAY'); }   // the old HQ already checked today
      await save(tx, S, []);
      return { coaches: Object.keys(S.coaches).length, subs: Object.keys(S.subs).length, payments: Object.keys(S.subs).reduce((n, s) => n + S.subs[s].pay.length, 0), plans: Object.keys(S.plans).length, history: Object.keys(S.hist).reduce((n, s) => n + S.hist[s].length, 0), settings: Object.keys(S.set).length };
    });
  }

  // ── Door ─────────────────────────────────────────────────────────────────────────────────────────────────────

  const API = {
    pusatLogin, pusatRegister, pusatPushTargets,
    pusatOverview: async (S, token) => { await requireOwner(S, token); return overview(S); },
    pusatCheck: async (S, token, slug) => { await requireOwner(S, token); if (slug && !S.coaches[slug]) throw new Error('Coach tidak terdaftar.'); await checkAll(S, slug || ''); return overview(S); },
    pusatAction, pusatRename, pusatSubSave, pusatSubPay, pusatThanks, pusatPayEdit, pusatPayDelete, pusatSetPlace, pusatLeave, pusatPlanSave,
    pusatPayInfoSave, pusatPayProof, pusatPayDecide,   // T-3176
  };

  /** body = '{"fn": …, "args": […]}' → {ok, data} | {ok:false, error, auth}. Same contract as the old doPost. */
  async function handle(body) {
    try {
      const raw = String(body || '');
      if (!raw || raw.length > 20000) throw new Error('Permintaan tidak valid.');
      const req = JSON.parse(raw);
      if (typeof req.fn !== 'string' || !Object.prototype.hasOwnProperty.call(API, req.fn)) throw new Error('Permintaan tidak valid.');
      const args = Array.isArray(req.args) ? req.args : [];
      const data = await withState(S => API[req.fn](S, ...args));
      return { ok: true, data };
    } catch (err) {
      const msg = errMsg(err);
      return { ok: false, error: msg.replace(/^AUTH: /, ''), auth: msg.indexOf('AUTH: ') === 0 };
    }
  }

  /** For hq2: run one old HQ function as the owner (token checked by it) and return its data, or throw. */
  async function call(fn, ...args) {
    if (!Object.prototype.hasOwnProperty.call(API, fn)) throw new Error('Permintaan tidak valid.');
    return withState(S => API[fn](S, ...args));
  }
  /** For hq2: send plan + read-only state to one coach now (after hq2 changed its rows). */
  async function syncCoach(slug, force) {
    return withState(async (S) => {
      if (!S.coaches[slug] || (S.coaches[slug].out && S.coaches[slug].out.done)) return null;
      const ro = await subSync(S, slug, !!force), pl = await planSync(S, slug, !!force);
      return { ro: ro ? ro.error || 'ok' : '', plan: pl ? pl.error || 'ok' : '' };
    });
  }
  /** For adapters/hq-pay.js: one transaction over the loaded state, with the steps that turn a plan on or back. */
  const payTools = {
    applyPlanPay, closeProof,
    addUse: (S, slug, r) => { (S.uses[slug] = S.uses[slug] || []).push(RU.useRow(r)); },
    dropUse: (S, slug, id) => { S.uses[slug] = (S.uses[slug] || []).filter(u => Number(u.id) !== Number(id)); },
    resync: async (S, slug) => {
      touch(S, slug);
      const errs = [await subSync(S, slug, false), await planSync(S, slug, false)].filter(x => x && x.error).map(x => x.error);
      return errs.length ? 'Tersimpan, tetapi coach belum menerimanya: ' + errs.join(' · ') + ' (dicoba lagi besok pagi).' : '';
    },
  };
  const tx = fn => withState(S => fn(S, S.tx, payTools));
  return { handle, tick, tx, renew, importProps, hashSecret, call, syncCoach, payReqs: () => withState(S => payReqs(S)), planWant: slug => withState(S => planWant(S, slug)) };
}

module.exports = { createHq, pure };
