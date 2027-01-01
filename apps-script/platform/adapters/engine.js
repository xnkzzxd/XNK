// Phase V (T-3111): run one doPost request of the unchanged server code (pt-scheduler/src/*.gs) over a store.
// Flow per request: load a snapshot (async) → run the synchronous server code on fresh Google services → save
// what changed (async). Store-agnostic: memory-store.js (tests) and pg-store.js (Supabase Postgres) share one API:
//   load(tenant)                         → { version, sheets, props, cache, triggers }
//   commit(tenant, diff, expectVersion)  → true, or false when the tenant version moved (optimistic save)
//   locked(tenant, fn)                   → runs fn({ load, commit }) holding the coach's write lock
//   saveCache(tenant, cacheDiff)         → cache changes are saved even for reads (no version check)
// Files (T-3120, files.js): new files are saved before the rows, trash and sharing after. When the code reads a file
// that is not loaded yet, the engine loads it and runs the request again (at most MAX_FILE_PASSES times).
// Concurrency: write functions (_apiWrites_()) and logins (LOGIN_FNS) take the coach's lock before loading, so they run one at a time,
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
  const L = node ? require('./live.js') : root.XNK_LIVE;
  const PK = node ? require('./passkey.js') : root.XNK_PASSKEY;
  const PUSH_ROUNDS = 5, PUSH_POOL = 6, PUSH_PULL_LIMIT = 60;
  const MAX_FILE_PASSES = 4;
  // Logins write to the cache, so they run one at a time too. They stay out of _apiWrites_(): read-only mode must
  // keep letting people in.
  const LOGIN_FNS = ['adminLogin', 'passkeyLogin', 'memberLoginByPhone', 'memberLoginByKey'];

  // Date: local time = Jakarta (google.js makeLocalDate), as in Apps Script; the machine may be in UTC.
  const SERVICE_NAMES = ['Date', 'SpreadsheetApp', 'PropertiesService', 'CacheService', 'LockService', 'Utilities', 'Session', 'MailApp',
    'UrlFetchApp', 'DriveApp', 'ScriptApp', 'HtmlService', 'ContentService', 'Logger', 'XnkLayer', 'XnkVerify'];   // not Google services: XnkLayer see o.layer, XnkVerify see passkey.js

  /**
   * gsSource: all src/*.gs joined (build-worker.js makes it).
   * opts: { store, files (files.js; default in memory), tz, execUrl, effectiveUser, now, fetch, mail, log,
   *         push: { fetch, subject, hubPublic, hubPrivate, fcm, stats(tenant, {sent, failed, gone}) } (Web Push sender, push.js; off when missing; fcm =
   *         Firebase service account {projectId, clientEmail, privateKey} for Android app devices "fcm:<token>"),
   *         mailer: { send(msg) } (mail.js; without it email is skipped and the quota reads 0), mailCap (per coach per WIB day, default 100),
   *         variants: { name: source | async () => source } (other server builds, picked by prop XNK_BUILD; T-3188),
   *         live: { url, key, salt } (T-3184, live.js: bootstraps get their Realtime topics, saved runs list stats.live),
   *         layer: async () => { v, data } | null (T-3554, layer.js: the published content of the Content Manager; the server code reads it
   *         as XnkLayer, src/LapisanXnk.gs. Read before the coach's lock, so a waiting save never holds a second connection) }.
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
    const layerOf = async () => (o.layer ? o.layer() : null);
    let writes = null;
    const LocalDate = G.makeLocalDate(Date, o.tzOffsetMin == null ? 420 : o.tzOffsetMin);
    // Phase AM (Wave 4b): a coach's own zone (Script Property COACH_TZ, IANA). Unset, unknown or Asia/Jakarta = the
    // engine's default above, unchanged. One Date class per zone, kept for the engine's life.
    const zoneDates = {};
    const zoneOf = props => {
      const z = String((props || {}).COACH_TZ || '').trim();
      return z && z !== (o.tz || 'Asia/Jakarta') && G.zoneOffsetFn(z) ? z : '';
    };
    const dateFor = props => {
      const z = zoneOf(props);
      if (!z) return LocalDate;
      return zoneDates[z] || (zoneDates[z] = G.makeLocalDate(Date, z));
    };

    // Session.getEffectiveUser(): Apps Script ran as the coach's Google account, so emails "to the owner" (reminder
    // lists, daily email, session alerts) went there. o.effectiveUser is that address, or a function (tenant, props).
    function userOf(snap) {
      const u = typeof o.effectiveUser === 'function' ? o.effectiveUser(snap.tenant, snap.props || {}) : o.effectiveUser;
      return u ? String(u) : '';
    }
    function instance(snap) {
      const D = dateFor(snap.props), z = zoneOf(snap.props);
      const g = G.makeServices({
        tenant: snap.tenant, tz: z || o.tz, sheets: snap.sheets, props: snap.props, cache: snap.cache, triggers: snap.triggers,
        files: snap.files, filesPublicBase: snap.tenant ? files.publicBase(snap.tenant) : '',
        Date: D, now: o.now, execUrl: o.execUrl, effectiveUser: userOf(snap), fetch: o.fetch, mail: o.mail, log: o.log,
        mailQuota: mailLeft(snap.mailSent),
      });
      const lookup = factoryOf(snap.props).apply(null, SERVICE_NAMES.map(n => (n === 'Date' ? D : n === 'XnkLayer' ? snap.layer || undefined : n === 'XnkVerify' ? snap.verify || undefined : g.services[n])));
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

    // Runs fn(inst) on the snapshot; while the code asked for files that are not loaded, or for a passkey signature that is
    // not checked yet (passkey.js), gets them and runs again.
    async function pass(tenant, snap, fn) {
      await ready(snap.props);
      const loaded = {}, pk = PK.session();
      for (let i = 1; ; i++) {
        const inst = instance(Object.assign({ tenant }, snap, { files: loaded, verify: pk.service }));
        const out = fn(inst);
        const d = inst.diff();
        if ((!(await pk.settle()) && !d.need.length) || i >= MAX_FILE_PASSES) return { out, diff: d, passes: i };
        await Promise.all(d.need.map(async id => { loaded[id] = await files.get(tenant, id); }));
      }
    }
    function run(tenant, snap, body) {
      return pass(tenant, snap, inst => {
        const res = inst.lookup('doPost')({ postData: { contents: String(body || '') } });
        return res && res.content;
      }).then(r => ({
        // T-3184: topics are read from the cache versions before stripCache empties them; sent only when the run is saved.
        text: L.decorate(fnOf(body), r.out, tenant, o.live), diff: r.diff, passes: r.passes, live: L.messages(o.live, tenant, r.diff, body),
      }));
    }
    const touchesKal = d => !!(d.sheets.Schedules || d.sheets.MemberData);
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
      const layer = await layerOf();
      const text = await store.locked(tenant, async tx => {
        const snap = Object.assign({ layer }, await tx.load(tenant));
        const r = await run(tenant, snap, body);
        if (r.passes > 1) stats.filePasses = r.passes;
        const cache = stripCache(r.diff);
        await saveFiles(tenant, r.diff);
        if (r.diff.dirty) { await tx.commit(tenant, r.diff, null); stats.saved = true; if (r.live.length) stats.live = r.live; }
        if (r.diff.sheets.PushOutbox) stats.push = true;   // a message waits: the function sends it after answering
        if (touchesKal(r.diff)) stats.kal = true;   // Phase AY: sessions changed: Google Calendar follows after the answer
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
      if (LOGIN_FNS.includes(fn)) {
        stats.locked = true;
        return { text: await runLocked(tenant, body, stats), stats };
      }
      const [rows, layer] = await Promise.all([store.load(tenant), layerOf()]);
      const snap = Object.assign({ layer }, rows);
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
        if (r.live.length) stats.live = r.live;
        if (r.diff.sheets.PushOutbox) stats.push = true;
        if (touchesKal(r.diff)) stats.kal = true;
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
      const layer = await layerOf();
      const res = await store.locked(tenant, async tx => {
        const snap = Object.assign({ layer }, await tx.load(tenant));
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

    /** Call a server function that only reads, without the lock; anything it would save is dropped. */
    async function read(tenant, name, args) {
      const [snap, layer] = await Promise.all([store.load(tenant), layerOf()]);
      const r = await pass(tenant, Object.assign({ layer }, snap), inst => {
        const f = inst.lookup(name);
        if (typeof f !== 'function') throw new Error('Fungsi tidak dikenal: ' + name);
        return f.apply(null, args || []);
      });
      return r.out;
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
        const results = await P.pool(msgs, PUSH_POOL, async m => ({ id: m.id, s: await P.send(m, vapid, o.push.fetch, o.push.fcm) }));
        results.forEach(r => { if (r.s === 'ok') total.sent++; else if (r.s === 'gone') total.gone++; else total.failed++; });
        await callLocked(tenant, '_pushRelayAckImpl_', [results]);
        if (msgs.length < PUSH_PULL_LIMIT) break;
      }
      // Fase AL Wave 5: delivery numbers for XNK HQ (usage.pushSeen); never blocks or fails the send.
      if (total.rounds && typeof o.push.stats === 'function') { try { await o.push.stats(tenant, total); } catch (e) { /* numbers only */ } }
      return total;
    }

    /** One cron tick for a coach: runs every trigger that is due (cron.js), one after another.
     *  A failing trigger is reported and still counts as run, so it waits for its next turn instead of every tick. */
    async function tick(tenant) {
      const now = (o.now || Date.now)();
      const snap = await store.load(tenant);
      const list = C.due(snap.triggers, snap.triggerLast, now, zoneOf(snap.props));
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
      const skip = (opts && opts.skip) || [];   // T-3173: blocked coaches (Hapus coach) send nothing
      const all = (await store.tenantsWithTriggers()).filter(t => !skip.includes(t));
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

    return { handle, trigger, tick, tickAll, sendPush, pushOn, call: (tenant, name, args) => callLocked(tenant, name, args), read, writeSet, instance, ready, files };
  }

  return { createEngine, SERVICE_NAMES };
});
