'use strict';
// Phase V (T-3134 part 2): usage watch for the Supabase Free plan (Design §8b) and grouped error alerts (D48).
// record()      counts every Edge Function call and the bytes it answered (egress estimate) per WIB day.
// recordError() notes a failed request or cron run (where + tenant only, never a message or data).
// watch()       runs on the cron tick: once a WIB day from WATCH_HOUR it measures database size, Storage size, calls
//               and egress this month and the size per coach; when any metric reaches 70 % or 90 % of its Free limit
//               for the first time this month it emails the owner. Errors since the last alert go out at most once
//               every 30 minutes, grouped. The owner's address lives only in Vault (xnk_owner_email).
// health()      D112 health email: 07:00 WIB every day for 14 days after any coach's move, then Mondays: yesterday's
//               calls and errors (stopped ticks included), Free-plan usage, and per moved coach the last reminder run,
//               emails sent and the last nightly copy back to the Sheet.
// Only numbers and coach names ever go into an alert.

const MB = 1024 * 1024;
const LIMITS = { db: 500 * MB, storage: 1024 * MB, calls: 500000, egress: 5 * 1024 * MB };
const LABEL = { db: 'Database', storage: 'Storage (foto, bukti)', calls: 'Panggilan fungsi bulan ini', egress: 'Data keluar bulan ini (perkiraan)' };
const LEVELS = [70, 90];
const WATCH_HOUR = 8;               // WIB
const ERROR_GAP_MS = 30 * 60 * 1000;
const HEALTH_HOUR = 7;              // WIB
const HEALTH_DAILY_DAYS = 14;       // D112: daily for two weeks after a move, then Mondays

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

const DAY_MS = 86400000;
const wibTime = ms => (ms ? new Date(ms + 7 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' WIB' : 'belum pernah');

/** Is the health email due on WIB day w? moves = ms of each coach's finished move. */
function healthDue(w, now, moves) {
  if (w.hour < HEALTH_HOUR) return false;
  const recent = (moves || []).some(t => t && now.getTime() - t < HEALTH_DAILY_DAYS * DAY_MS);
  return recent || new Date(w.day + 'T00:00:00Z').getUTCDay() === 1;
}

/**
 * Health email text. x = { day, yesterday, calls, bytes, errors: [{where, tenant, n}], items (levels()),
 * coaches: [{tenant, reminder (ms), mails (today), copy (ms)}] }.
 */
function healthMail(x) {
  const n = (x.errors || []).reduce((m, r) => m + r.n, 0);
  const hot = (x.items || []).filter(i => i.level > 0);
  const ok = !n && !hot.length;
  const lines = [
    'Kesehatan mesin baru, ' + x.day + (ok ? ': semua baik.' : ': ada yang perlu dilihat.'),
    '',
    'Kemarin (' + x.yesterday + '):',
    '  Panggilan: ' + Math.round(x.calls || 0).toLocaleString('en-US') + ', data keluar ' + human('db', x.bytes || 0),
    '  Kesalahan: ' + (n ? n + '×' : 'tidak ada'),
    ...(x.errors || []).map(r => '    ' + r.where + ' · ' + (r.tenant || '-') + ': ' + r.n + '×'),
    '',
    'Paket Free Supabase:',
    ...(x.items || []).map(i => (i.level ? '! ' : '  ') + LABEL[i.key] + ': ' + i.pct + ' %'),
    '',
    'Per coach:',
    ...(x.coaches || []).map(c => '  ' + c.tenant + ': pengingat terakhir ' + wibTime(c.reminder) + ', email hari ini ' +
      (c.mails || 0) + ', salinan ke Sheet ' + wibTime(c.copy)),
    ...(x.backups && x.backups.n ? ['', 'Cadangan malam coach baru: ' + x.backups.fresh + ' dari ' + x.backups.n + ' coach diambil dalam 26 jam' +
      (x.backups.fresh < x.backups.n ? ' (! tertua ' + wibTime(x.backups.oldest) + ')' : '') + '.'] : []),
    '',
    'Email ini harian selama 14 hari setelah pindah, lalu tiap Senin.',
  ];
  return { subject: 'XNK: kesehatan ' + x.day + (ok ? ' · baik' : ' · ' + (n ? n + ' kesalahan' : 'pemakaian tinggi')), text: lines.join('\n') };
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
    if ((await sql`select to_regclass('hq_use') is not null as ok`)[0].ok) await sql`delete from hq_use where day < to_char(${w.day}::date - 400, 'YYYY-MM-DD')`;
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

/** D112: send the health email once a WIB day when due (healthDue). o = { now, send, to, hasStorage, limits? }. */
async function health(sql, o) {
  const now = o.now || new Date();
  const w = wib(now);
  if (!(o.send && o.to)) return null;
  const st = (await getState(sql, 'health')) || {};
  if (st.day === w.day) return null;
  const cut = await sql`select tenant_id, value from props where key = 'XNK_CUTOVER'`;
  const moves = cut.map(r => { try { const v = JSON.parse(r.value); const log = (v && v.done && v.log) || []; return log.length ? Date.parse(log[log.length - 1].t) : 0; } catch (e) { return 0; } });
  if (!healthDue(w, now, moves)) return null;
  const yesterday = new Date(Date.parse(w.day + 'T00:00:00Z') - DAY_MS).toISOString().slice(0, 10);
  const from = new Date(Date.parse(yesterday + 'T00:00:00+07:00')), to = new Date(from.getTime() + DAY_MS);
  const u = await sql`select calls, bytes from usage_daily where day = ${yesterday}`;
  const er = await sql`select where_, tenant, count(*) as n from usage_errors where at >= ${from} and at < ${to}
                       group by where_, tenant order by n desc limit 20`;
  const m = await measure(sql, w.month, o.hasStorage);
  const live = await sql`select p.tenant_id, max(case when p.key = 'RMD_LAST_tick' then p.value end) as rmd,
                                bool_or(p.key = 'XNK_LIVE' and p.value = 'true') as live
                         from props p where p.key in ('RMD_LAST_tick', 'XNK_LIVE') group by p.tenant_id`;
  const coaches = [];
  for (const r of live.filter(x => x.live)) {
    const t = String(r.tenant_id);
    const ms = await sql`select mail_sent from tenant_state where tenant_id = ${t}`;
    const sent = ms.length ? ms[0].mail_sent || {} : {};
    const copy = (await getState(sql, 'export:' + t)) || {};
    coaches.push({ tenant: t, reminder: Number(r.rmd) || 0, mails: sent.day === w.day ? Number(sent.n) || 0 : 0, copy: Number(copy.at) || 0 });
  }
  // Signed-up coaches' nightly backups (the helper's pulls): how many in the last 26 hours, and the oldest one.
  const bk = await sql`select value from usage_state where key like 'backup:%'`;
  const bkAt = bk.map(r => Number((r.value || {}).at) || 0);
  const backups = { n: bkAt.length, fresh: bkAt.filter(t => now.getTime() - t < 26 * 3600 * 1000).length, oldest: bkAt.length ? Math.min.apply(null, bkAt) : 0 };
  const x = {
    day: w.day, yesterday, backups, calls: u.length ? Number(u[0].calls) : 0, bytes: u.length ? Number(u[0].bytes) : 0,
    errors: er.map(r => ({ where: String(r.where_), tenant: String(r.tenant), n: Number(r.n) })),
    items: levels(m.nums, o.limits), coaches,
  };
  await o.send(Object.assign({ to: o.to }, healthMail(x)));
  await setState(sql, 'health', { day: w.day });
  return { sent: true, errors: x.errors.length };
}

/** A tick that started but never finished (CPU limit, crash) is counted as an error by the next tick. */
async function tickStart(sql, now) {
  const st = (await getState(sql, 'tick')) || {};
  if (st.start && !(st.end >= st.start)) await recordError(sql, 'tick-stopped', '', now);
  await setState(sql, 'tick', Object.assign({ start: (now || new Date()).getTime() }, st.end ? { end: st.end } : {}));   // the last finished one stays (T-3552)
}
async function tickEnd(sql, now) {
  const st = (await getState(sql, 'tick')) || {};
  await setState(sql, 'tick', { start: st.start || 0, end: (now || new Date()).getTime() });
}

/** T-3552: the clock as the tick left it: {last: ms of the last finished tick (or start), stopped}. */
function clockState(st, nowMs, stopMin) {
  const last = Number(st && (st.end || st.start)) || 0;
  return { last, stopped: last > 0 && nowMs - last > stopMin * 60000 };
}

/** The helper took a signed-up coach's nightly backup (backupRoute, adapters/night.js): remember when. */
async function backupSeen(sql, tenant, now) {
  await setState(sql, 'backup:' + String(tenant).slice(0, 40), { at: (now || new Date()).getTime() });
}

/** The nightly copy back to the coach's Sheet asked for data (exportRoute): remember when.
 *  full = this answer handed over the last part, so the whole store was pulled (T-3552). */
async function exportSeen(sql, tenant, now, full) {
  const key = 'export:' + String(tenant).slice(0, 40), t = (now || new Date()).getTime();
  const st = (await getState(sql, key)) || {};
  await setState(sql, key, Object.assign({ at: t }, full ? { full: t } : st.full ? { full: st.full } : {}));
}

// ── Fase AL Wave 5: push delivery per coach (numbers only) ─────────────────────────────────────────────────────
// engine.sendPush reports each run here (o.push.stats); XNK HQ shows the last 7 days next to the devices per coach.
// Stored in usage_state 'push:<tenant>' = {days: {'YYYY-MM-DD': [sent, failed, gone]}}, 14 WIB days kept. Two runs of
// the same coach at the same moment may lose one count; these are health numbers, not a bill.
const PUSH_KEEP_DAYS = 14;

/** Pure: add one run to the day map and drop days beyond PUSH_KEEP_DAYS. */
function pushAdd(days, day, r) {
  const out = Object.assign({}, days && typeof days === 'object' ? days : {});
  const d = Array.isArray(out[day]) ? out[day] : [0, 0, 0];
  out[day] = [(d[0] | 0) + (r.sent | 0), (d[1] | 0) + (r.failed | 0), (d[2] | 0) + (r.gone | 0)];
  Object.keys(out).sort().slice(0, -PUSH_KEEP_DAYS).forEach(k => { delete out[k]; });
  return out;
}

/** Pure: totals of the 7 WIB days up to and including `today`. */
function pushWeek(days, today) {
  const from = new Date(Date.parse(today + 'T00:00:00Z') - 6 * 86400000).toISOString().slice(0, 10);
  const t = { sent: 0, failed: 0, gone: 0 };
  Object.keys(days || {}).forEach((k) => {
    if (k < from || k > today || !Array.isArray(days[k])) return;
    t.sent += days[k][0] | 0; t.failed += days[k][1] | 0; t.gone += days[k][2] | 0;
  });
  return t;
}

async function pushSeen(sql, tenant, r, now) {
  if (!r || !((r.sent | 0) + (r.failed | 0) + (r.gone | 0))) return;
  const key = 'push:' + String(tenant).slice(0, 40);
  const st = (await getState(sql, key)) || {};
  await setState(sql, key, { days: pushAdd(st.days, wib(now || new Date()).day, r) });
}

/** Per coach: devices (coach, client, Android app) and the last 7 days of delivery. XNK HQ shows it (o.pushStats). */
async function pushView(sql, now) {
  const today = wib(now || new Date()).day, out = {};
  const blank = () => ({ coach: 0, client: 0, app: 0, sent: 0, failed: 0, gone: 0 });
  const subs = await sql`select tenant_id, count(*) filter (where cells->>1 = 'admin')::int as coach,
      count(*) filter (where cells->>1 = 'member')::int as client, count(*) filter (where cells->>3 like 'fcm:%')::int as app
    from sheet_rows where sheet = 'PushSubs' and row_no > 1 and coalesce(cells->>0, '') <> '' group by tenant_id`;
  subs.forEach((r) => { out[r.tenant_id] = Object.assign(blank(), { coach: r.coach, client: r.client, app: r.app }); });
  const st = await sql`select key, value from usage_state where key like 'push:%'`;
  st.forEach((r) => {
    const t = String(r.key).slice(5);
    out[t] = Object.assign(out[t] || blank(), pushWeek(r.value && r.value.days, today));
  });
  return out;
}

// ── What coaches really use (XNK HQ, T-3670) ─────────────────────────────────────────────────────────────────────────
// Panel calls the app makes by itself while it is only left open (bell, version check, banner): not use.
const USE_SKIP = ['getNotifCenter', 'getMemberDataVer', 'getMyDataVer', 'getAdminPushStatus', 'getHqInfo', 'checkAdminSession'];
/** Admin function names from the generated list in src/Api.gs. */
function adminNames(gs) {
  const m = /function _apiAdmin_\(\) \{\s*return \{([^}]*)\}/.exec(String(gs || ''));
  return new Set(m ? (m[1].match(/[A-Za-z0-9_]+(?=\s*:)/g) || []) : []);
}
/** The name counted for one answered call: the function (panel), '~klien' (any client call) or '' (not counted). */
function useName(fn, admins) {
  if (!fn || USE_SKIP.indexOf(fn) !== -1) return '';
  if (admins.has(fn)) return fn;
  return /^(getPortalBootstrap|getPortalMore|logMyWorkout|logMyFood|clientBookSchedule|clientBookRecurring|clientRescheduleSchedule|saveMyProgress|rateSession)$/.test(fn) ? '~klien' : '';
}
/** One more use today. Only for coaches in HQ; a name and a number, never arguments. */
async function useSeen(sql, tenant, name, now) {
  if (!name) return;
  await sql`insert into hq_use (slug, day, fn, n, last_at) select slug, ${wib(now || new Date()).day}, ${String(name).slice(0, 40)}, 1, ${now || new Date()} from hq_coaches where slug = ${tenant}
            on conflict (slug, day, fn) do update set n = hq_use.n + 1, last_at = excluded.last_at`;
}

module.exports = { adminNames, useName, useSeen, clockState, pushAdd, pushView, pushWeek, pushSeen, PUSH_KEEP_DAYS, getState, setState, HEALTH_HOUR, HEALTH_DAILY_DAYS, healthDue, healthMail, health, tickStart, tickEnd, exportSeen, backupSeen, LIMITS, LEVELS, WATCH_HOUR, ERROR_GAP_MS, wib, levels, toAlert, usageMail, errorMail, record, recordError, measure, watch };
