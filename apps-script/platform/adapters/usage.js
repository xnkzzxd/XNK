'use strict';
// Phase V (T-3134 part 2): usage watch for the Supabase Free plan (Design §8b) and grouped error alerts (D48).
// record()      counts every Edge Function call and the bytes it answered (egress estimate) per WIB day.
// recordError() notes a failed request or cron run (where + tenant only, never a message or data).
// watch()       runs on the cron tick: once a WIB day from WATCH_HOUR it measures database size, Storage size, calls
//               and egress this month and the size per coach; when any metric reaches 70 % or 90 % of its Free limit
//               for the first time this month it emails the owner. Errors since the last alert go out at most once
//               every 30 minutes, grouped. The owner's address lives only in Vault (xnk_owner_email).
// Only numbers and coach names ever go into an alert.

const MB = 1024 * 1024;
const LIMITS = { db: 500 * MB, storage: 1024 * MB, calls: 500000, egress: 5 * 1024 * MB };
const LABEL = { db: 'Database', storage: 'Storage (foto, bukti)', calls: 'Panggilan fungsi bulan ini', egress: 'Data keluar bulan ini (perkiraan)' };
const LEVELS = [70, 90];
const WATCH_HOUR = 8;               // WIB
const ERROR_GAP_MS = 30 * 60 * 1000;

/** WIB day, month and hour of a moment (Jakarta is UTC+7, no daylight saving). */
function wib(now) {
  const d = new Date(now.getTime() + 7 * 3600 * 1000);
  const day = d.toISOString().slice(0, 10);
  return { day, month: day.slice(0, 7), hour: d.getUTCHours() };
}

/** Percent of each Free limit and the highest level (70 / 90, else 0) it reached. */
function levels(nums, limits) {
  const L = limits || LIMITS;
  return Object.keys(L).map(key => {
    const used = Math.max(0, Number(nums[key]) || 0);
    const pct = Math.round((used / L[key]) * 1000) / 10;
    let level = 0;
    LEVELS.forEach(x => { if (pct >= x) level = x; });
    return { key, used, limit: L[key], pct, level };
  });
}

/** The metrics whose level is higher than what was already sent this month. */
function toAlert(items, sent) {
  return items.filter(x => x.level > (Number((sent || {})[x.key]) || 0));
}

const human = (key, n) => (key === 'calls' ? Math.round(n).toLocaleString('en-US') : (n / MB).toFixed(n < 10 * MB ? 1 : 0) + ' MB');

/** Email text for a usage alert. coaches = [{tenant, bytes}] largest first. */
function usageMail(items, all, coaches, day) {
  const top = items.reduce((m, x) => Math.max(m, x.level), 0);
  const lines = [
    'Pemakaian Supabase (paket Free) ' + day + ':',
    '',
    ...all.map(x => (items.indexOf(x) >= 0 ? '! ' : '  ') + LABEL[x.key] + ': ' + human(x.key, x.used) + ' dari ' + human(x.key, x.limit) + ' (' + x.pct + ' %)'),
    '',
    'Ukuran per coach (data sheet):',
    ...(coaches || []).slice(0, 10).map(c => '  ' + c.tenant + ': ' + human('db', c.bytes)),
    '',
    'Pilihan: rapikan data lama (Claude bisa bantu), atau naik ke paket berbayar. Belum ada yang berubah.',
  ];
  return { subject: 'XNK: pemakaian Supabase ' + top + ' %', text: lines.join('\n') };
}

/** Email text for grouped errors. rows = [{where, tenant, n}]. */
function errorMail(rows, since, now) {
  const n = rows.reduce((m, r) => m + r.n, 0);
  return {
    subject: 'XNK: ' + n + ' kesalahan di mesin baru',
    text: ['Kesalahan sejak ' + since.toISOString() + ' sampai ' + now.toISOString() + ':', '',
      ...rows.map(r => '  ' + r.where + ' · ' + (r.tenant || '-') + ': ' + r.n + '×'), '',
      'Rinciannya ada di log fungsi xnk-engine (Supabase → Edge Functions → Logs).'].join('\n'),
  };
}

async function record(sql, now, bytes) {
  const day = wib(now).day;
  await sql`insert into usage_daily (day, calls, bytes) values (${day}, 1, ${Math.max(0, bytes | 0)})
            on conflict (day) do update set calls = usage_daily.calls + 1, bytes = usage_daily.bytes + excluded.bytes`;
}

async function recordError(sql, where, tenant, now) {
  await sql`insert into usage_errors (at, where_, tenant) values (${now || new Date()}, ${String(where).slice(0, 40)}, ${String(tenant || '').slice(0, 40)})`;
}

async function getState(sql, key) {
  const r = await sql`select value from usage_state where key = ${key}`;
  return r.length ? r[0].value : null;
}
async function setState(sql, key, value) {
  await sql`insert into usage_state (key, value) values (${key}, ${sql.json(value)})
            on conflict (key) do update set value = excluded.value`;
}

/** The numbers: database and Storage size now, calls and answered bytes this WIB month, sheet bytes per coach. */
async function measure(sql, month, hasStorage) {
  const db = Number((await sql`select pg_database_size(current_database()) as n`)[0].n);
  let storage = 0;
  if (hasStorage) {
    const s = await sql`select coalesce(sum((metadata->>'size')::bigint), 0) as n from storage.objects`;
    storage = Number(s[0].n);
  }
  const u = await sql`select coalesce(sum(calls), 0) as calls, coalesce(sum(bytes), 0) as bytes
                      from usage_daily where to_char(day, 'YYYY-MM') = ${month}`;
  const c = await sql`select tenant_id, sum(pg_column_size(cells) + 40) as n from sheet_rows group by tenant_id order by n desc`;
  return {
    nums: { db, storage, calls: Number(u[0].calls), egress: Number(u[0].bytes) },
    coaches: c.map(x => ({ tenant: String(x.tenant_id), bytes: Number(x.n) })),
  };
}

/**
 * Called on every cron tick. o = { now, send(msg) (Resend, may be missing), to (owner address), hasStorage, limits? }.
 * Returns what it did: { usage?: {items, alerted}, errors?: n }.
 */
async function watch(sql, o) {
  const now = o.now || new Date();
  const w = wib(now);
  const out = {};
  const canMail = !!(o.send && o.to);

  // Daily usage check.
  const st = (await getState(sql, 'usage')) || {};
  if (w.hour >= WATCH_HOUR && st.day !== w.day) {
    const m = await measure(sql, w.month, o.hasStorage);
    const all = levels(m.nums, o.limits);
    const sent = st.month === w.month ? (st.sent || {}) : {};
    const hot = toAlert(all, sent);
    let alerted = false;
    if (hot.length && canMail) {
      await o.send(Object.assign({ to: o.to }, usageMail(hot, all, m.coaches, w.day)));
      hot.forEach(x => { sent[x.key] = x.level; });
      alerted = true;
    }
    await setState(sql, 'usage', { day: w.day, month: w.month, sent, nums: m.nums, coaches: m.coaches.slice(0, 20) });
    await sql`delete from usage_daily where day < (${w.day}::date - 400)`;
    out.usage = { items: all, alerted };
  }

  // Grouped errors, at most one email every 30 minutes.
  const es = (await getState(sql, 'errors')) || {};
  const last = es.at ? new Date(es.at) : new Date(0);
  if (now.getTime() - last.getTime() >= ERROR_GAP_MS) {
    const rows = await sql`select where_, tenant, count(*) as n from usage_errors where at > ${last}
                           group by where_, tenant order by n desc limit 20`;
    if (rows.length && canMail) {
      const list = rows.map(r => ({ where: String(r.where_), tenant: String(r.tenant), n: Number(r.n) }));
      await o.send(Object.assign({ to: o.to }, errorMail(list, es.at ? last : new Date(now.getTime() - 86400000), now)));
      await setState(sql, 'errors', { at: now.toISOString() });
      out.errors = list.reduce((s, r) => s + r.n, 0);
    }
    await sql`delete from usage_errors where at < ${new Date(now.getTime() - 7 * 86400000)}`;
  }
  return out;
}

module.exports = { LIMITS, LEVELS, WATCH_HOUR, ERROR_GAP_MS, wib, levels, toAlert, usageMail, errorMail, record, recordError, measure, watch };
