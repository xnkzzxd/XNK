// Phase V (T-3111): run one doPost request of the unchanged server code (pt-scheduler/src/*.gs) over a store.
// Flow per request: load a snapshot (async) → run the synchronous server code on fresh Google services → save
// what changed (async). Store-agnostic: memory-store.js (tests) and pg-store.js (Supabase Postgres) share one API:
//   load(tenant)                         → { version, sheets, props, cache, triggers }
//   commit(tenant, diff, expectVersion)  → true, or false when the tenant version moved (optimistic save)
//   locked(tenant, fn)                   → runs fn({ load, commit }) holding the coach's write lock
//   saveCache(tenant, cacheDiff)         → cache changes are saved even for reads (no version check)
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
  const G = typeof module === 'object' && module.exports && typeof require === 'function' ? require('./google.js') : root.XNK_GOOGLE;

  // Date: local time = Jakarta (google.js makeLocalDate), as in Apps Script; the machine may be in UTC.
  const SERVICE_NAMES = ['Date', 'SpreadsheetApp', 'PropertiesService', 'CacheService', 'LockService', 'Utilities', 'Session', 'MailApp',
    'UrlFetchApp', 'DriveApp', 'ScriptApp', 'HtmlService', 'ContentService', 'Logger'];

  /**
   * gsSource: all src/*.gs joined (build-worker.js makes it). opts: { store, tz, execUrl, effectiveUser, now, fetch, mail, log }.
   */
  function createEngine(gsSource, opts) {
    const o = opts || {};
    const store = o.store;
    if (!store) throw new Error('engine: store missing');
    // Compiled once per isolate; calling it makes a fresh instance (new top-level variables = one Apps Script execution).
    const factory = new Function(SERVICE_NAMES.join(','), gsSource + '\n;return function (n) { try { return eval(n); } catch (e) { return undefined; } };');
    let writes = null;
    const LocalDate = G.makeLocalDate(Date, o.tzOffsetMin == null ? 420 : o.tzOffsetMin);

    function instance(snap) {
      const g = G.makeServices({
        tenant: snap.tenant, tz: o.tz, sheets: snap.sheets, props: snap.props, cache: snap.cache, triggers: snap.triggers,
        Date: LocalDate, now: o.now, execUrl: o.execUrl, effectiveUser: o.effectiveUser, fetch: o.fetch, mail: o.mail, log: o.log,
      });
      const lookup = factory.apply(null, SERVICE_NAMES.map(n => (n === 'Date' ? LocalDate : g.services[n])));
      return { lookup, diff: g.diff };
    }
    function writeSet() {
      if (!writes) {
        const fn = instance({ tenant: '_', sheets: {}, props: {}, cache: {} }).lookup('_apiWrites_');
        writes = typeof fn === 'function' ? fn() : {};
      }
      return writes;
    }
    function fnOf(body) { try { const r = JSON.parse(body); return r && typeof r.fn === 'string' ? r.fn : ''; } catch (e) { return ''; } }

    function run(tenant, snap, body) {
      const inst = instance(Object.assign({ tenant }, snap));
      const doPost = inst.lookup('doPost');
      const res = doPost({ postData: { contents: String(body || '') } });
      return { text: res && res.content, diff: inst.diff() };
    }
    function stripCache(diff) { const c = diff.cache; diff.cache = { set: {}, del: [] }; return c; }
    async function saveCache(tenant, c) { if (Object.keys(c.set).length || c.del.length) await store.saveCache(tenant, c); }

    async function runLocked(tenant, body, stats) {
      return store.locked(tenant, async tx => {
        const snap = await tx.load(tenant);
        const r = run(tenant, snap, body);
        const cache = stripCache(r.diff);
        if (r.diff.dirty) { await tx.commit(tenant, r.diff, null); stats.saved = true; }
        await saveCache(tenant, cache);
        return r.text;
      });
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
      const r = run(tenant, snap, body);
      const cache = stripCache(r.diff);
      if (r.diff.dirty) {
        const ok = await store.commit(tenant, r.diff, snap.version);
        if (!ok) {   // someone saved in between: run again on fresh data, holding the lock
          stats.reran = stats.locked = true;
          return { text: await runLocked(tenant, body, stats), stats };
        }
        stats.saved = true;
      }
      await saveCache(tenant, cache);
      return { text: r.text, stats };
    }

    /** Call a trigger handler (runReminderTick, runWarmTick …) under the lock, like a time-driven trigger. */
    async function trigger(tenant, name) {
      return store.locked(tenant, async tx => {
        const snap = await tx.load(tenant);
        const inst = instance(Object.assign({ tenant }, snap));
        const f = inst.lookup(name);
        if (typeof f !== 'function') throw new Error('Trigger tidak dikenal: ' + name);
        f();
        const d = inst.diff();
        const cache = stripCache(d);
        if (d.dirty) await tx.commit(tenant, d, null);
        await saveCache(tenant, cache);
        return d.dirty;
      });
    }

    return { handle, trigger, writeSet, instance };
  }

  return { createEngine, SERVICE_NAMES };
});
