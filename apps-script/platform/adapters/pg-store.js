// Phase V (T-3111): the engine's store on Postgres (Supabase), tables in schema.sql.
// Uses the `postgres` package (works in Node and in Deno via npm:postgres). The isolate keeps the last loaded
// sheets in memory and asks Postgres only for sheets whose version changed, so a warm request reads three small
// queries (tenant version, Script Properties when changed, cache index) instead of every sheet.
'use strict';
const G = require('./google.js');

const CACHE_INLINE = 2048;   // cache values up to this size come with every load; larger ones from isolate memory when the hash matches

function createPgStore(sql, opts) {
  const o = opts || {};
  const mem = {};   // tenant → { version, sheets: {name: {version, rows}}, order: [], props, triggers, big: {key: {hash, value}} }
  const M = t => mem[t] || (mem[t] = { version: -1, sheets: {}, order: [], props: {}, triggers: [], big: {} });
  const stats = { loads: 0, sheetLoads: 0, commits: 0, conflicts: 0 };

  async function load(tenant, db) {
    const q = db || sql, m = M(tenant);
    stats.loads++;
    const st = await q`select version, triggers, trigger_last, mail_sent from tenant_state where tenant_id = ${tenant}`;
    const version = st.length ? Number(st[0].version) : 0;
    if (version !== m.version) {
      const meta = await q`select sheet, version, n_rows from sheet_meta where tenant_id = ${tenant} order by created_at, sheet`;
      const want = meta.filter(r => !m.sheets[r.sheet] || m.sheets[r.sheet].version !== Number(r.version)).map(r => r.sheet);
      const fresh = {};
      if (want.length) {
        stats.sheetLoads += want.length;
        const rows = await q`select sheet, row_no, cells from sheet_rows where tenant_id = ${tenant} and sheet = any(${want}) order by sheet, row_no`;
        rows.forEach(r => { (fresh[r.sheet] || (fresh[r.sheet] = []))[r.row_no - 1] = G.decodeRow(r.cells); });
      }
      const sheets = {};
      meta.forEach(r => {
        if (want.indexOf(r.sheet) < 0) { sheets[r.sheet] = m.sheets[r.sheet]; return; }
        const arr = fresh[r.sheet] || [];
        arr.length = r.n_rows;
        for (let i = 0; i < arr.length; i++) if (!arr[i]) arr[i] = [];
        G.padRows(arr);
        sheets[r.sheet] = { version: Number(r.version), rows: arr };
      });
      const pr = await q`select key, value from props where tenant_id = ${tenant}`;
      const props = {};
      pr.forEach(r => { props[r.key] = r.value; });
      m.sheets = sheets; m.order = meta.map(r => r.sheet); m.props = props;
      m.triggers = st.length ? (st[0].triggers || []) : [];
      m.version = version;
    }
    const cr = await q`select key, hash, (extract(epoch from expires_at) * 1000)::float8 as exp,
                         case when length(value) <= ${CACHE_INLINE} then value end as value
                       from cache where tenant_id = ${tenant} and expires_at > now()`;
    const cache = {};
    cr.forEach(r => {
      let v = r.value;
      if (v == null) { const b = m.big[r.key]; if (b && b.hash === r.hash) v = b.value; }
      if (v != null) cache[r.key] = { value: v, expires: Number(r.exp) };   // a large value not in memory = a miss, the code rebuilds it
    });
    const sheets = {};
    m.order.forEach(n => { sheets[n] = m.sheets[n].rows; });   // shared, never mutated (google.js copies on write)
    return { version, sheets, props: Object.assign({}, m.props), cache, triggers: m.triggers.slice(), triggerLast: st.length ? (st[0].trigger_last || {}) : {}, mailSent: st.length ? (st[0].mail_sent || {}) : {} };
  }

  async function commitTx(tx, tenant, d, expectVersion) {
    await tx`insert into tenant_state (tenant_id) values (${tenant}) on conflict do nothing`;
    if (d.triggerLast && Object.keys(d.triggerLast).length) {   // when cron.js last ran a trigger; not data, no version bump
      await tx`update tenant_state set trigger_last = trigger_last || ${JSON.stringify(d.triggerLast)}::text::jsonb where tenant_id = ${tenant}`;
    }
    if (d.mailSent) {   // emails sent today (engine.js quota); not data, no version bump
      await tx`update tenant_state set mail_sent = case when mail_sent->>'day' = ${d.mailSent.day}
                 then jsonb_build_object('day', ${d.mailSent.day}::text, 'n', coalesce((mail_sent->>'n')::int, 0) + ${d.mailSent.add}::int)
                 else jsonb_build_object('day', ${d.mailSent.day}::text, 'n', ${d.mailSent.add}::int) end
               where tenant_id = ${tenant}`;
    }
    if (d.metaOnly) return true;
    const st = await tx`select version from tenant_state where tenant_id = ${tenant} for update`;
    const version = Number(st[0].version);
    if (expectVersion != null && version !== expectVersion) { stats.conflicts++; return false; }
    for (const name of Object.keys(d.sheets)) {
      const s = d.sheets[name];
      const rows = Object.keys(s.rows).map(r => [Number(r), s.rows[r]]);
      if (rows.length) {
        await tx`insert into sheet_rows (tenant_id, sheet, row_no, cells)
                 select ${tenant}, ${name}, (e->>0)::int, e->1 from jsonb_array_elements(${JSON.stringify(rows)}::text::jsonb) e
                 on conflict (tenant_id, sheet, row_no) do update set cells = excluded.cells`;
      }
      await tx`delete from sheet_rows where tenant_id = ${tenant} and sheet = ${name} and row_no > ${s.length}`;
      await tx`insert into sheet_meta (tenant_id, sheet, version, n_rows) values (${tenant}, ${name}, 1, ${s.length})
               on conflict (tenant_id, sheet) do update set version = sheet_meta.version + 1, n_rows = excluded.n_rows`;
      if (mem[tenant] && mem[tenant].sheets[name]) mem[tenant].sheets[name].version = -1;
    }
    const set = Object.keys(d.props.set).map(k => [k, d.props.set[k]]);
    if (set.length) {
      await tx`insert into props (tenant_id, key, value)
               select ${tenant}, e->>0, e->>1 from jsonb_array_elements(${JSON.stringify(set)}::text::jsonb) e
               on conflict (tenant_id, key) do update set value = excluded.value`;
    }
    if (d.props.del.length) await tx`delete from props where tenant_id = ${tenant} and key = any(${d.props.del})`;
    if (d.triggers) await tx`update tenant_state set triggers = ${JSON.stringify(d.triggers)}::text::jsonb where tenant_id = ${tenant}`;
    await tx`update tenant_state set version = version + 1, updated_at = now() where tenant_id = ${tenant}`;
    stats.commits++;
    return true;
  }
  const lockOf = tx => tenant => tx`select pg_advisory_xact_lock(hashtext(${'xnk:' + tenant}))`;

  async function commit(tenant, d, expectVersion) {
    const r = await sql.begin(async tx => { await lockOf(tx)(tenant); return commitTx(tx, tenant, d, expectVersion); });
    if (!r && mem[tenant]) mem[tenant].version = -1;
    return r;
  }
  async function locked(tenant, fn) {
    return sql.begin(async tx => {
      await lockOf(tx)(tenant);
      return fn({ load: t => load(t, tx), commit: (t, d, v) => commitTx(tx, t, d, v) });
    });
  }
  async function saveCache(tenant, c) {
    const m = M(tenant);
    const set = Object.keys(c.set).map(k => { const v = c.set[k].value, h = G.fnv(v); if (v.length > CACHE_INLINE) m.big[k] = { hash: h, value: v }; else delete m.big[k]; return [k, v, h, c.set[k].expires]; });
    if (set.length) {
      await sql`insert into cache (tenant_id, key, value, hash, expires_at)
                select ${tenant}, e->>0, e->>1, e->>2, to_timestamp((e->>3)::float8 / 1000) from jsonb_array_elements(${JSON.stringify(set)}::text::jsonb) e
                on conflict (tenant_id, key) do update set value = excluded.value, hash = excluded.hash, expires_at = excluded.expires_at`;
    }
    if (c.del.length) { await sql`delete from cache where tenant_id = ${tenant} and key = any(${c.del})`; c.del.forEach(k => { delete m.big[k]; }); }
    if (Math.random() < (o.purgeChance == null ? 0.02 : o.purgeChance)) await sql`delete from cache where tenant_id = ${tenant} and expires_at < now()`;
  }
  /** Seed or replace a coach's data in one transaction (tests, and the cutover copy in T-3125). */
  async function put(tenant, data) {
    await sql.begin(async tx => {
      await lockOf(tx)(tenant);
      await tx`delete from sheet_rows where tenant_id = ${tenant}`;
      await tx`delete from sheet_meta where tenant_id = ${tenant}`;
      await tx`delete from props where tenant_id = ${tenant}`;
      const d = { sheets: {}, props: { set: data.props || {}, del: [] }, triggers: data.triggers || null };
      Object.keys(data.sheets || {}).forEach(n => {
        const rows = {};
        data.sheets[n].forEach((r, i) => { rows[i + 1] = G.encodeRow(G.trimRow(r)); });
        d.sheets[n] = { rows, length: data.sheets[n].length };
      });
      for (const n of Object.keys(d.sheets)) {   // keep the given sheet order
        await tx`insert into sheet_meta (tenant_id, sheet, version, n_rows) values (${tenant}, ${n}, 0, 0)`;
      }
      await commitTx(tx, tenant, d, null);
    });
    delete mem[tenant];
  }
  async function drop(tenant) {
    await sql.begin(async tx => {
      for (const t of ['sheet_rows', 'sheet_meta', 'props', 'cache', 'tenant_state']) await tx`delete from ${tx(t)} where tenant_id = ${tenant}`;
    });
    delete mem[tenant];
  }
  /** Coaches with at least one trigger (the cron job ticks only these). */
  // Coaches the cron tick must visit: with triggers, or with a Web Push key (the tick also sends waiting pushes).
  async function tenantsWithTriggers() {
    return (await sql`select st.tenant_id from tenant_state st
                      where jsonb_array_length(st.triggers) > 0
                         or exists (select 1 from props p where p.tenant_id = st.tenant_id and p.key = 'PUSH_VAPID_PUBLIC' and p.value <> '')
                      order by st.tenant_id`).map(r => r.tenant_id);
  }
  return { load: t => load(t), commit, locked, saveCache, put, drop, tenantsWithTriggers, stats, _mem: mem };
}

module.exports = { createPgStore };
