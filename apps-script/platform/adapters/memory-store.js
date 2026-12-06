// Phase V (T-3111): in-memory store with the same API and the same save rules as pg-store.js (tests, local runs).
// Data is kept encoded exactly like the jsonb in Postgres, so every load decodes a fresh copy (dates included).
'use strict';
const G = require('./google.js');

function createMemoryStore(opts) {
  const o = opts || {};
  const now = o.now || (() => Date.now());
  const tenants = {};
  const T = id => tenants[id] || (tenants[id] = { version: 0, sheets: {}, props: {}, cache: {}, triggers: [], triggerLast: {}, mailSent: {}, lock: Promise.resolve() });
  const stats = { loads: 0, commits: 0, conflicts: 0 };

  function load(tenant) {
    const t = T(tenant), sheets = {}, cache = {};
    stats.loads++;
    Object.keys(t.sheets).forEach(n => { sheets[n] = G.padRows(t.sheets[n].map(r => G.decodeRow(r))); });
    Object.keys(t.cache).forEach(k => { const e = t.cache[k]; if (e.expires > now()) cache[k] = { value: e.value, expires: e.expires }; });
    return Promise.resolve({ version: t.version, sheets, props: Object.assign({}, t.props), cache, triggers: t.triggers.slice(), triggerLast: Object.assign({}, t.triggerLast), mailSent: Object.assign({}, t.mailSent) });
  }
  function apply(t, d) {
    Object.keys(d.sheets).forEach(n => {
      const s = d.sheets[n], rows = t.sheets[n] ? t.sheets[n].slice() : [];
      Object.keys(s.rows).forEach(r => { rows[r - 1] = s.rows[r]; });
      rows.length = s.length;
      for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
      t.sheets[n] = rows;
    });
    Object.keys(d.props.set).forEach(k => { t.props[k] = d.props.set[k]; });
    d.props.del.forEach(k => { delete t.props[k]; });
    if (d.triggers) t.triggers = d.triggers.slice();
    t.version++;
    stats.commits++;
  }
  function commit(tenant, d, expectVersion) {
    const t = T(tenant);
    if (d.triggerLast) Object.assign(t.triggerLast, d.triggerLast);
    if (d.mailSent) t.mailSent = { day: d.mailSent.day, n: (t.mailSent.day === d.mailSent.day ? t.mailSent.n : 0) + d.mailSent.add };
    if (d.metaOnly) return Promise.resolve(true);
    if (expectVersion != null && t.version !== expectVersion) { stats.conflicts++; return Promise.resolve(false); }
    apply(t, d);
    return Promise.resolve(true);
  }
  function saveCache(tenant, c) {
    const t = T(tenant);
    Object.keys(c.set).forEach(k => { t.cache[k] = { value: c.set[k].value, expires: c.set[k].expires }; });
    c.del.forEach(k => { delete t.cache[k]; });
    return Promise.resolve();
  }
  // One holder at a time per coach (like pg_advisory_xact_lock).
  function locked(tenant, fn) {
    const t = T(tenant);
    const run = t.lock.then(() => fn({ load, commit }));
    t.lock = run.then(() => {}, () => {});
    return run;
  }
  /** Seed a coach's data (encoded like the database). */
  function put(tenant, data) {
    const t = T(tenant);
    Object.keys(data.sheets || {}).forEach(n => { t.sheets[n] = data.sheets[n].map(r => G.encodeRow(G.trimRow(r))); });
    Object.assign(t.props, data.props || {});
    if (data.triggers) t.triggers = data.triggers.slice();
    t.version++;
  }
  const tenantsWithTriggers = () => Promise.resolve(Object.keys(tenants).filter(k => tenants[k].triggers.length || String(tenants[k].props.PUSH_VAPID_PUBLIC || '')).sort());
  return { load, commit, saveCache, locked, put, tenantsWithTriggers, stats, _tenants: tenants };
}

module.exports = { createMemoryStore };
