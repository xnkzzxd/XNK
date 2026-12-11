// Phase V (T-3111): run one doPost request of the unchanged server code (pt-scheduler/src/*.gs) over a store.
// Flow per request: load a snapshot (async) → run the synchronous server code on fresh Google services → save
// what changed (async). Store-agnostic: memory-store.js (tests) and pg-store.js (Supabase Postgres) share one API:
//   load(tenant)                         → { version, sheets, props, cache, triggers }
//   commit(tenant, diff, expectVersion)  → true, or false when the tenant version moved (optimistic save)
//   locked(tenant, fn)                   → runs fn({ load, commit }) holding the coach's write lock
//   saveCache(tenant, cacheDiff)         → cache changes are saved even for reads (no version check)
// Files (T-3120, files.js): new files are saved before the rows, trash and sharing after. When the code reads a file
// that is not loaded yet, the engine loads it and runs the request again (at most MAX_FILE_PASSES times).
// Concurrency: write functions (_apiWrites_()) take the coach's lock before loading, so they run one at a time,
// like Apps Script's script lock. A read that still writes something (a migration, a memo in Script Properties)
// is saved optimistically; when another request saved first, it runs again under the lock.
// Runs in Node and Deno (no Node or Deno APIs).
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.XNK_ENGINE = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports && typeof require === 'function';
  const G = node ? require('./google.js') : root.XNK_GOOGLE;
  const F = node ? require('./files.js') : root.XNK_FILES;
  const C = node ? require('./cron.js') : root.XNK_CRON;
  const P = node ? require('./push.js') : root.XNK_PUSH;
  const PUSH_ROUNDS = 5, PUSH_POOL = 6, PUSH_PULL_LIMIT = 60;
  const MAX_FILE_PASSES = 4;
  const MAX_FETCH_PASSES = 40;   // XNK HQ: hub.json, GitHub tags, one hubStatus per coach … (T-3177)

  // Date: local time = Jakarta (google.js makeLocalDate), as in Apps Script; the machine may be in UTC.
  const SERVICE_NAMES = ['Date', 'SpreadsheetApp', 'PropertiesService', 'CacheService', 'LockService', 'Utilities', 'Session', 'MailApp',
    'UrlFetchApp', 'DriveApp', 'ScriptApp', 'HtmlService', 'ContentService', 'Logger'];

  /**
   * gsSource: all src/*.gs joined (build-worker.js makes it).
   * opts: { store, files (files.js; default in memory), tz, execUrl, effectiveUser, now, fetch, mail, log,
   *         push: { fetch, subject, hubPublic, hubPrivate } (Web Push sender, push.js; off when missing),
   *         mailer: { send(msg) } (mail.js; without it email is skipped and the quota reads 0), mailCap (per coach per WIB day, default 100),
   *         variants: { name: source | async () => source } (other server builds, picked by prop XNK_BUILD; T-3188),
   *         fetchBuilds: ['hq'] + fetchAsync: async (url, opts) => {code, text, headers} (network for those builds; T-3177) }.
   */
  function createEngine(gsSource, opts) {
    const o = opts || {};
    const store = o.store;
    // Trigger handlers this host does not run (the worker passes runWarmTick: the warm cache only prefills answers
    // that Supabase serves in 40–350 ms anyway, and its ~3 s of work broke the 2 s CPU limit of the 5-minute tick).
    const skipTriggers = Array.isArray(o.skipTriggers) ? o.skipTriggers : [];
    if (!store) throw new Error('engine: store missing');
    const files = o.files || F.createMemoryFiles();
    // Compiled once per isolate; calling it makes a fresh instance (new top-level variables = one Apps Script execution).
    const compile = src => new Function(SERVICE_NAMES.join(','), src + '\n;return function (n) { try { return eval(n); } catch (e) { return undefined; } };');
    const factory = compile(gsSource);
    // T-3188: other server builds, picked per coach by prop XNK_BUILD (e.g. 'lib' = the hub coaches' Library build, with
    // their brand, address and plan rules). o.variants: { name: source string | async () => source }, compiled on first use.
    const variants = o.variants || {};
    const compiled = {};
    const buildOf = props => { const b = String((props || {}).XNK_BUILD || ''); return b && Object.prototype.hasOwnProperty.call(variants, b) ? b : ''; };
    async function ready(props) {
      const b = buildOf(props);
      if (!b || compiled[b]) return;
      const v = variants[b];
      compiled[b] = compile(typeof v === 'function' ? await v() : String(v));
    }
    function factoryOf(props) {
      const b = buildOf(props);
      if (!b) return factory;
      if (!compiled[b]) throw new Error('Build ' + b + ' belum dimuat.');
      return compiled[b];
    }
    let writes = null;
    const LocalDate = G.makeLocalDate(Date, o.tzOffsetMin == null ? 420 : o.tzOffsetMin);

    // Session.getEffectiveUser(): Apps Script ran as the coach's Google account, so emails "to the owner" (reminder
    // lists, daily email, session alerts) went there. o.effectiveUser is that address, or a function (tenant, props).
    function userOf(snap) {
      const u = typeof o.effectiveUser === 'function' ? o.effectiveUser(snap.tenant, snap.props || {}) : o.effectiveUser;
      return u ? String(u) : '';
    }
    function instance(snap) {
      const g = G.makeServices({
        tenant: snap.tenant, tz: o.tz, sheets: snap.sheets, props: snap.props, cache: snap.cache, triggers: snap.triggers,
        files: snap.files, filesPublicBase: snap.tenant ? files.publicBase(snap.tenant) : '',
        Date: LocalDate, now: o.now, execUrl: o.execUrl, effectiveUser: userOf(snap), fetch: snap.fetch || o.fetch, mail: o.mail, log: o.log,
        mailQuota: mailLeft(snap.mailSent),
      });
      const lookup = factoryOf(snap.props).apply(null, SERVICE_NAMES.map(n => (n === 'Date' ? LocalDate : g.services[n])));
      return { lookup, diff: g.diff };
    }
    // Email quota: Resend has no "remaining today" like MailApp, so the engine counts what it sent per coach and WIB day.
    const wibDay = () => C.wib((o.now || Date.now)()).day;
    function mailLeft(sent) {
      if (!o.mailer) return 0;
      const cap = o.mailCap == null ? 100 : o.mailCap;
      return Math.max(0, cap - (sent && sent.day === wibDay() ? Number(sent.n) || 0 : 0));
    }
    // Rehearsal copy (T-3127): a coach copied in for testing (prop XNK_REHEARSAL=true) holds the clients' real push
    // subscriptions and addresses, so it never sends a push, and email goes only to the coach's own NOTIF_EMAIL.
    const rehearsal = props => String((props || {}).XNK_REHEARSAL) === 'true';
    function rehearsalMail(list, props) {
      const own = String((props || {}).NOTIF_EMAIL || '').trim().toLowerCase();
      return list.filter(m => {
        const to = String(m.to || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
        return !!own && to.length > 0 && to.every(x => x === own) && !m.cc && !m.bcc;
      });
    }
    /** Send the run's emails after its rows are saved; count the ones that went out. */
    async function sendMail(tenant, d, stats) {
      let list = d.mail || [];
      if (!list.length || !o.mailer) return;
      const snap = await store.load(tenant);
      if (rehearsal(snap.props)) {
        const keep = rehearsalMail(list, snap.props);
        if (stats && keep.length < list.length) stats.mailHeld = list.length - keep.length;
        list = keep;
        if (!list.length) return;
      }
      let ok = 0;
      for (const m of list) {
        try { await o.mailer.send(m); ok++; } catch (e) { if (o.log) o.log('mail: ' + (e && e.message || e)); }
      }
      if (stats) { stats.mail = ok; if (ok < list.length) stats.mailFailed = list.length - ok; }
      if (ok) await store.commit(tenant, { mailSent: { day: wibDay(), add: ok }, metaOnly: true }, null).catch(e => { if (o.log) o.log('mail count: ' + (e && e.message || e)); });
    }

    function writeSet() {
      if (!writes) {
        const fn = instance({ tenant: '_', sheets: {}, props: {}, cache: {} }).lookup('_apiWrites_');
        writes = typeof fn === 'function' ? fn() : {};
      }
      return writes;
    }
    function fnOf(body) { try { const r = JSON.parse(body); return r && typeof r.fn === 'string' ? r.fn : ''; } catch (e) { return ''; } }

    // T-3177: network for the builds in o.fetchBuilds only (XNK HQ asks the coaches' servers and GitHub). Every other
    // build keeps UrlFetchApp off, so a coach's old Telegram settings never start sending from the engine.
    const fetchBuilds = Array.isArray(o.fetchBuilds) ? o.fetchBuilds : [];
    const netOn = props => !!o.fetchAsync && fetchBuilds.indexOf(buildOf(props)) >= 0;
    // Replay by order: the n-th request of a pass gets the n-th saved answer when it asks the same method and address
    // (a body that differs only by a timestamp still matches, so a request with an effect is never made twice); a new
    // request at the end is made by the engine before the next pass. A request that differs in method or address from
    // the saved one means the code took another path: stop instead of guessing.
    function replay(saved) {
      let n = 0;
      return (url, opts) => {
        const k = G.fetchKey(url, opts), i = n++;
        if (i >= saved.length) return null;
        const s = saved[i];
        if (s.url !== k.url || s.opts.method !== k.opts.method) throw new Error('Urutan permintaan berubah di tengah jalan.');
        return s.ans;
      };
    }

    // Runs fn(inst) on the snapshot; while the code asked for files that are not loaded, loads them and runs again.
    // Same for network requests (T-3177), one new request per pass, at most MAX_FETCH_PASSES.
    async function pass(tenant, snap, fn) {
      await ready(snap.props);
      const loaded = {};
      const net = netOn(snap.props), saved = [];
      let filePasses = 0;
      for (let i = 1; ; i++) {
        const inst = instance(Object.assign({ tenant }, snap, { files: loaded }, net ? { fetch: replay(saved) } : {}));
        let out, err = null;
        try { out = fn(inst); } catch (e) { err = e; }
        const d = inst.diff();
        // A run cut short only because a file or an answer is still missing is run again; any other error stands.
        if (err && !d.need.length && !(d.needFetch && d.needFetch.length)) throw err;
        const wantFiles = d.need.length > 0 && filePasses < MAX_FILE_PASSES - 1;
        const wantNet = net && d.needFetch && d.needFetch.length > 0 && saved.length < MAX_FETCH_PASSES;
        if (!wantFiles && !wantNet) { if (err) throw err; return { out, diff: d, passes: i, fetches: saved.length }; }
        if (wantFiles) { filePasses++; await Promise.all(d.need.map(async id => { loaded[id] = await files.get(tenant, id); })); }
        if (wantNet) {
          const req = d.needFetch[0];
          let ans;
          try { ans = await o.fetchAsync(req.url, req.opts); }
          catch (e) { ans = { code: 0, text: '', headers: {}, error: String(e && e.message || e) }; }
          if (ans && ans.error && ans.code === 0) ans = { code: 599, text: String(ans.error).slice(0, 300), headers: {} };
          saved.push({ url: req.url, opts: req.opts, ans });
        }
      }
    }
    function run(tenant, snap, body) {
      return pass(tenant, snap, inst => {
        const res = inst.lookup('doPost')({ postData: { contents: String(body || '') } });
        return res && res.content;
      }).then(r => ({ text: r.out, diff: r.diff, passes: r.passes, fetches: r.fetches }));
    }
    function stripCache(diff) { const c = diff.cache; diff.cache = { set: {}, del: [] }; return c; }
    async function saveCache(tenant, c) { if (Object.keys(c.set).length || c.del.length) await store.saveCache(tenant, c); }
    // New files first (rows that point at them are saved only after), so a saved row never points at a missing file.
    async function saveFiles(tenant, d) { await Promise.all(d.files.put.map(rec => files.put(tenant, rec))); }
    // After the rows: a failed trash leaves an extra file, never a row pointing at nothing.
    async function afterFiles(tenant, d) {
      for (const id of d.files.share) await files.share(tenant, id);
      for (const id of d.files.trash) await files.trash(tenant, id).catch(e => { if (o.log) o.log('trash ' + id + ': ' + e); });
    }

    // The emails go out after the lock is released: sendMail saves the day's count with its own
    // store.commit, which waits for the same coach lock, so calling it inside would wait on itself.
    async function runLocked(tenant, body, stats) {
      let sent = null;
      const text = await store.locked(tenant, async tx => {
        const snap = await tx.load(tenant);
        const r = await run(tenant, snap, body);
        if (r.passes > 1) stats.filePasses = r.passes;
        if (r.fetches) stats.fetches = r.fetches;
        const cache = stripCache(r.diff);
        await saveFiles(tenant, r.diff);
        if (r.diff.dirty) { await tx.commit(tenant, r.diff, null); stats.saved = true; }
        if (r.diff.sheets.PushOutbox) stats.push = true;   // a message waits: the function sends it after answering
        await saveCache(tenant, cache);
        await afterFiles(tenant, r.diff);
        sent = r.diff;
        return r.text;
      });
      if (sent) await sendMail(tenant, sent, stats);
      return text;
    }

    /** One doPost request. Returns { text, stats: { fn, write, locked, reran, saved } }. */
    async function handle(tenant, body) {
      const fn = fnOf(body);
      const stats = { fn, write: false, locked: false, reran: false, saved: false };
      if (fn && Object.prototype.hasOwnProperty.call(writeSet(), fn)) {
        stats.write = stats.locked = true;
        return { text: await runLocked(tenant, body, stats), stats };
      }
      const snap = await store.load(tenant);
      if (netOn(snap.props)) {   // T-3177: a run that makes requests is never run twice (a rerun would repeat them)
        stats.locked = true;
        return { text: await runLocked(tenant, body, stats), stats };
      }
      const r = await run(tenant, snap, body);
      if (r.passes > 1) stats.filePasses = r.passes;
      const cache = stripCache(r.diff);
      const touchesFiles = r.diff.files.put.length || r.diff.files.trash.length || r.diff.files.share.length;
      if (touchesFiles) {   // a read that changes files: save it like a write, under the lock
        stats.reran = stats.locked = true;
        return { text: await runLocked(tenant, body, stats), stats };
      }
      if (r.diff.dirty) {
        const ok = await store.commit(tenant, r.diff, snap.version);
        if (!ok) {   // someone saved in between: run again on fresh data, holding the lock
          stats.reran = stats.locked = true;
          return { text: await runLocked(tenant, body, stats), stats };
        }
        stats.saved = true;
        if (r.diff.sheets.PushOutbox) stats.push = true;
      }
      await saveCache(tenant, cache);
      await sendMail(tenant, r.diff, stats);
      return { text: r.text, stats };
    }

    /** Call a trigger handler (runReminderTick, runWarmTick …) under the lock, like a time-driven trigger.
     *  key (from tick): saved with the run as the trigger's last run, in the same transaction. */
    async function trigger(tenant, name, key) {
      return (await callLocked(tenant, name, [], key, 'Trigger tidak dikenal: ')).dirty;
    }
    /** Call a server function by name under the coach's lock and save what it changed. Returns { dirty, value }. */
    async function callLocked(tenant, name, args, key, unknownMsg) {
      let sent = null;
      const res = await store.locked(tenant, async tx => {
        const snap = await tx.load(tenant);
        const r = await pass(tenant, snap, inst => {
          const f = inst.lookup(name);
          if (typeof f !== 'function') throw new Error((unknownMsg || 'Fungsi tidak dikenal: ') + name);
          return f.apply(null, args || []);
        });
        const d = r.diff;
        const cache = stripCache(d);
        await saveFiles(tenant, d);
        if (key) d.triggerLast = { [key]: (o.now || Date.now)() };
        if (d.dirty) await tx.commit(tenant, d, null);
        else if (key) await tx.commit(tenant, { triggerLast: d.triggerLast, metaOnly: true }, null);
        await saveCache(tenant, cache);
        await afterFiles(tenant, d);
        sent = d;
        return { dirty: d.dirty, value: r.out };
      });
      if (sent) await sendMail(tenant, sent, null);   // after the lock: the reminder digest emails never hold it
      return res;
    }

    /** Send the coach's waiting Web Push messages (T-3122): the same outbox rules as the GitHub relay
     *  (_pushRelayPullImpl_ / _pushRelayAckImpl_ in Push.gs), but signed and encrypted here. */
    async function sendPush(tenant) {
      const total = { sent: 0, gone: 0, failed: 0, rounds: 0 };
      if (!o.push) { total.skipped = 'tanpa-pengirim'; return total; }
      if (rehearsal((await store.load(tenant)).props)) { total.skipped = 'gladi'; return total; }
      for (let round = 0; round < PUSH_ROUNDS; round++) {
        const pulled = (await callLocked(tenant, '_pushRelayPullImpl_', [])).value || {};
        const msgs = Array.isArray(pulled.messages) ? pulled.messages : [];
        if (!msgs.length) break;
        // A hub coach's server never hands out the private key; the hub key (Vault) is used only for the hub public key.
        const priv = pulled.privateKey || (o.push.hubPublic && pulled.key === o.push.hubPublic ? o.push.hubPrivate : '');
        if (!pulled.key || !priv) { total.skipped = 'tanpa-kunci'; break; }
        const vapid = { publicKey: pulled.key, privateKey: priv, subject: o.push.subject || 'https://xnk.web.id' };
        total.rounds++;
        const results = await P.pool(msgs, PUSH_POOL, async m => ({ id: m.id, s: await P.send(m, vapid, o.push.fetch) }));
        results.forEach(r => { if (r.s === 'ok') total.sent++; else if (r.s === 'gone') total.gone++; else total.failed++; });
        await callLocked(tenant, '_pushRelayAckImpl_', [results]);
        if (msgs.length < PUSH_PULL_LIMIT) break;
      }
      return total;
    }

    /** One cron tick for a coach: runs every trigger that is due (cron.js), one after another.
     *  A failing trigger is reported and still counts as run, so it waits for its next turn instead of every tick. */
    async function tick(tenant) {
      const now = (o.now || Date.now)();
      const snap = await store.load(tenant);
      const list = C.due(snap.triggers, snap.triggerLast, now);
      const ran = [];
      for (const t of list) {
        const t0 = Date.now();
        if (skipTriggers.includes(t.h)) {   // not run here (o.skipTriggers); counts as run so it is not due every tick
          await store.commit(tenant, { triggerLast: { [t.key]: now }, metaOnly: true }, null).catch(() => {});
          ran.push({ h: t.h, skipped: true, ms: 0 });
          continue;
        }
        try { ran.push({ h: t.h, saved: await trigger(tenant, t.h, t.key), ms: Date.now() - t0 }); }
        catch (e) {
          ran.push({ h: t.h, error: String(e && e.message || e), ms: Date.now() - t0 });
          await store.commit(tenant, { triggerLast: { [t.key]: now }, metaOnly: true }, null).catch(() => {});
        }
      }
      let push = null;
      if (o.push && pushOn(snap.props)) {
        try { push = await sendPush(tenant); } catch (e) { push = { error: String(e && e.message || e) }; }
      }
      return { tenant, ran, push };
    }
    /** One cron call for every coach (T-3128, Free plan: one Edge Function call per 5 minutes whatever the number
     *  of coaches). Coaches run a few at a time; one coach's failure never stops the others. When the run nears
     *  budgetMs no new coach is started; the ones left are reported and go first on the next call. */
    let tickNext = [];
    async function tickAll(opts) {
      const budget = (opts && opts.budgetMs) || 100000, width = (opts && opts.pool) || 3;
      const t0 = Date.now();
      const all = await store.tenantsWithTriggers();
      const first = tickNext.filter(t => all.includes(t));
      const list = first.concat(all.filter(t => !first.includes(t)));
      const done = [], left = [];
      let k = 0;
      async function lane() {
        while (k < list.length) {
          const t = list[k++];
          if (Date.now() - t0 > budget) { left.push(t); continue; }
          const s = Date.now();
          try { done.push(Object.assign(await tick(t), { ms: Date.now() - s })); }
          catch (e) { done.push({ tenant: t, error: String(e && e.message || e), ms: Date.now() - s }); }
        }
      }
      await Promise.all(Array.from({ length: Math.min(width, list.length) }, lane));
      tickNext = left.slice();
      return { coaches: list.length, done, left, ms: Date.now() - t0 };
    }
    // Same test as _pushOn_ in Push.gs, on the loaded Script Properties (no run needed when push is off).
    function pushOn(props) {
      const p = k => String((props || {})[k] || '').trim();
      return !!(p('PUSH_VAPID_PUBLIC') && p('PUSH_RELAY_SECRET').length >= 24 && p('PUSH_ENABLED') !== 'false');
    }

    return { handle, trigger, tick, tickAll, sendPush, pushOn, call: (tenant, name, args) => callLocked(tenant, name, args), writeSet, instance, ready, files };
  }

  return { createEngine, SERVICE_NAMES };
});
