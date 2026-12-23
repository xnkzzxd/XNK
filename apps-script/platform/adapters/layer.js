// T-3554 (docs/apps/T-3554-design.md): the published content of the Content Manager (tips, exercise fixes, program
// templates), read by the coach engine. One row in hq_content_live = { v, data }, stored once for every coach.
// Each request asks only for the version (one small query beside the coach's own rows) and takes the content again
// only when the version changed, so "Terbit" and "Tarik" count from the next request on every isolate.
// No table (production before go-live) or a database error = the last good content, or none: the built-in content shows.
// Runs in Node and Deno.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.XNK_LAYER = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const NO_TABLE_MS = 60e3;
  function freeze(x) {
    if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.keys(x).forEach(k => freeze(x[k])); }
    return x;
  }
  /** async () => { v, data } | null. Never throws. */
  function createLayer(sql, opts) {
    const o = opts || {}, now = o.now || (() => Date.now());
    let last = null, offUntil = 0;
    return async function layer() {
      if (now() < offUntil) return null;
      try {
        const r = (await sql`select v, case when v <> ${last ? last.v : 0} then data end as data from hq_content_live where id = 1`)[0];
        if (!r) return (last = null);
        const v = Number(r.v);
        if (!last || last.v !== v) last = r.data && typeof r.data === 'object' ? freeze({ v, data: r.data }) : null;
        return last;
      } catch (e) {
        if (e && e.code === '42P01') { offUntil = now() + NO_TABLE_MS; last = null; } else if (o.log) o.log('layer: ' + (e && e.message || e));
        return last;
      }
    };
  }
  return { createLayer };
});
