// T-3552 (docs/apps/T-3552-owner-health.md): the Kesehatan page of XNK HQ and its email alert.
// report()     what the page shows: clock, errors, backups, versions, requests, notifications. Numbers, coach names and
//              function names only; never a client name, a message or a secret.
// problems()   the things that need the owner (red on the page). No outside request, so Beranda can ask it too.
// alertCheck() one email per new incident (clock stopped, backup too old, errors jumping). Off until the owner turns it
//              on (hq_settings HEALTH_ALERT). Called from the 5-minute tick and, when the tick has stopped, from ordinary
//              requests (worker/index.ts), because a stopped clock cannot report itself.
'use strict';

/** Every threshold of the page and the alert. */
const HEALTH = {
  clockStopMin: 20,        // no finished tick for this long = stopped
  backupOldHours: 48,      // a coach's newest backup older than this = red
  errorsPerHour: 10,       // "errors jump": at least this many in the last hour …
  errorsJumpTimes: 3,      // … and at least this many times the hourly average of the 23 hours before
  capacityPct: 90,         // share of a Free-plan limit
  pushFailMin: 10,         // a coach's failed pushes (7 days): at least this many and more than were sent
  dailyHour: 7,            // WIB hour by which today's daily checks must have run
  resendHours: 6,          // the same incident is not mailed again within this time
  versionCacheMin: 10,     // how long the version check (outside requests) is reused
};

const HOUR = 3600000, DAY = 86400000, WIB = 7 * HOUR;
const SHA_RE = /^[0-9a-f]{7,40}$/;

const wibDay = ms => new Date(ms + WIB).toISOString().slice(0, 10);
const wibHour = ms => new Date(ms + WIB).getUTCHours();
const wibTime = ms => new Date(ms + WIB).toISOString().slice(11, 16);
const short = s => (SHA_RE.test(String(s || '')) ? String(s).slice(0, 7) : '');
const ago = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return m + ' menit';
  const h = Math.floor(m / 60);
  return h < 48 ? h + ' jam' : Math.floor(h / 24) + ' hari';
};

/** Errors jumped? h1 = last hour, d1 = last 24 hours (h1 included). */
function errorsJumped(h1, d1, t) {
  const T = t || HEALTH;
  const base = Math.max(0, d1 - h1) / 23;
  return h1 >= T.errorsPerHour && h1 >= T.errorsJumpTimes * base;
}

/** A daily job that ran last on WIB day `day`: late when today's run (after dailyHour) or yesterday's is missing. */
function dailyLate(day, nowMs) {
  if (!day) return false;
  const expected = wibDay(nowMs - (wibHour(nowMs) >= HEALTH.dailyHour ? 0 : DAY));
  return String(day) < expected;
}

/** Which of the changed files mean the server (the engine) has something waiting. */
const serverFile = f => /^apps-script\/platform\/(out|worker|adapters)\/|^apps-script\/(pt-scheduler|xnk-library|xnk-pusat)\/src\//.test(String(f));

/**
 * o = { sql, now?, usage (adapters/usage.js: getState, setState, pushView, clockState), mail?, ownerEmail?,
 *       fetch?, engineSha?, sites?: [{key, url}], androidUrl?, repo? }.
 */
function createHealth(o) {
  const sql = o.sql, U = o.usage;
  const now = o.now || (() => Date.now());

  async function setGet(k) { const r = await sql`select value from hq_settings where key = ${k}`; return r.length ? r[0].value : null; }
  async function setPut(k, v) { await sql`insert into hq_settings (key, value) values (${k}, ${sql.json(v)}) on conflict (key) do update set value = excluded.value`; }

  async function clock() {
    const t = now();
    const c = U.clockState(await U.getState(sql, 'tick'), t, HEALTH.clockStopMin);
    const live = String(await setGet('HQ2_LIVE') || '') === '1';
    const use = (await U.getState(sql, 'usage')) || {};
    const daily = [
      { key: 'hq', name: 'Cek harian HQ', day: String(await setGet('DAILY_DAY') || '') },
      { key: 'perks', name: 'Akses gratis & diskon', day: live ? String(await setGet('HQ2_DAY') || '') : '' },
      { key: 'usage', name: 'Cek pemakaian', day: String(use.day || '') },
    ].filter(d => d.day).map(d => Object.assign(d, { late: dailyLate(d.day, t) }));
    return { last: c.last, stopped: c.stopped, daily };
  }

  async function errors(full) {
    const t = now();
    const n = (await sql`select count(*) filter (where at > ${new Date(t - HOUR)})::int as h1,
        count(*) filter (where at > ${new Date(t - DAY)})::int as d1, count(*)::int as d7
      from usage_errors where at > ${new Date(t - 7 * DAY)}`)[0];
    const out = { h1: n.h1, d1: n.d1, d7: n.d7, jumped: errorsJumped(n.h1, n.d1) };
    if (full) {
      const rows = await sql`select where_, tenant, count(*) filter (where at > ${new Date(t - DAY)})::int as d1,
          count(*)::int as d7, max(at) as last
        from usage_errors where at > ${new Date(t - 7 * DAY)} group by where_, tenant order by d1 desc, d7 desc limit 20`;
      out.rows = rows.map(r => ({ where: String(r.where_), tenant: String(r.tenant), d1: r.d1, d7: r.d7, last: new Date(r.last).getTime() }));
    }
    return out;
  }

  /**
   * Per live coach: when the last backup left the engine. Coaches with their own old project pull the store (export:,
   * `full` = the last complete pull), signed-up coaches are pulled by the helper (backup:). Closed, demo, drill and
   * rehearsal copies are left out. The Drive copy itself is checked by the job that makes it (it emails when it fails).
   */
  async function backups() {
    const t = now();
    const rows = await sql`select s.tenant_id as id, t.created_at, coalesce(t.blocked, false) as blocked,
        exists (select 1 from props p where p.tenant_id = s.tenant_id and p.key = 'XNK_REHEARSAL' and p.value = 'true') as reh
      from tenant_state s left join tenants t on t.tenant_id = s.tenant_id order by s.tenant_id`;
    const seen = {};
    for (const r of await sql`select key, value from usage_state where key like 'backup:%' or key like 'export:%'`) {
      const i = String(r.key).indexOf(':'), id = String(r.key).slice(i + 1), v = r.value || {};
      const at = Number(String(r.key).startsWith('export:') && v.full ? v.full : v.at) || 0;
      seen[id] = Math.max(seen[id] || 0, at);
    }
    return rows.filter(r => !r.blocked && !r.reh && !/^demo/.test(r.id) && r.id !== 'restore-test').map((r) => {
      const at = seen[r.id] || 0;
      const born = r.created_at ? new Date(r.created_at).getTime() : 0;
      const fresh = !at && born > 0 && t - born < HEALTH.backupOldHours * HOUR;   // signed up just now: not due yet
      return { slug: String(r.id), at, fresh, bad: !fresh && (!at || t - at > HEALTH.backupOldHours * HOUR) };
    }).sort((a, b) => (b.bad - a.bad) || (a.at - b.at));
  }

  async function push() {
    const view = await U.pushView(sql, new Date(now()));
    const coaches = Object.keys(view).sort().map((slug) => {
      const v = view[slug];
      return { slug, devices: v.coach + v.client, sent: v.sent, failed: v.failed, gone: v.gone,
        bad: v.failed >= HEALTH.pushFailMin && v.failed > v.sent };
    });
    const sum = k => coaches.reduce((n, c) => n + c[k], 0);
    return { coaches, total: { devices: sum('devices'), sent: sum('sent'), failed: sum('failed'), gone: sum('gone') } };
  }

  async function requests() {
    const from = wibDay(now() - 6 * DAY);
    const by = {};
    for (const r of await sql`select to_char(day, 'YYYY-MM-DD') as d, calls from usage_daily where day >= ${from}`) by[r.d] = Number(r.calls);
    const days = [];
    for (let i = 6; i >= 0; i--) { const d = wibDay(now() - i * DAY); days.push({ day: d, calls: by[d] || 0 }); }
    return days;
  }

  // ── Versions: what runs, and what on main has not reached it yet ──────────────────────────────────────────────
  async function getJson(url) {
    const r = await o.fetch(url, { headers: { accept: 'application/json', 'user-agent': 'xnk-engine' },
      signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async function checkVersions() {
    const soft = p => p.then(v => v, () => null);
    const sha = SHA_RE.test(String(o.engineSha || '')) ? String(o.engineSha) : '';
    const [diff, android, ...sites] = await Promise.all([
      sha && o.repo ? soft(getJson('https://api.github.com/repos/' + o.repo + '/compare/' + sha + '...main')) : null,
      o.androidUrl ? soft(getJson(o.androidUrl)) : null,
      ...(o.sites || []).map(s => soft(getJson(s.url))),
    ]);
    const commits = diff && Array.isArray(diff.commits) ? diff.commits : [];
    const head = diff ? String(commits.length ? commits[commits.length - 1].sha : sha) : '';
    const ahead = diff ? Number(diff.ahead_by) || 0 : null;
    const serverWaits = diff ? (diff.files || []).some(f => serverFile(f.filename)) : null;
    return {
      server: { sha: short(sha), waits: serverWaits },
      sites: (o.sites || []).map((s, i) => {
        const v = sites[i], c = v ? String(v.commit || '') : '';
        return { key: s.key, sha: short(c), at: v ? Date.parse(v.built) || 0 : 0,
          waits: c && head ? c !== head : null };
      }),
      android: android && android.code ? { code: Number(android.code) || 0, at: Date.parse(android.at) || 0 } : null,
      ahead,
    };
  }
  async function versions() {
    if (!o.fetch) return null;
    const c = await U.getState(sql, 'health:versions');
    if (c && c.sha === short(o.engineSha) && now() - c.at < HEALTH.versionCacheMin * 60000) return c.data;
    const data = await checkVersions();
    await U.setState(sql, 'health:versions', { at: now(), sha: short(o.engineSha), data });
    return data;
  }

  // ── Problems ──────────────────────────────────────────────────────────────────────────────────────────────────
  function problemList(x) {
    const out = [], t = now();
    if (x.clock.stopped) out.push({ key: 'clock', text: 'Server berhenti sejak ' + wibTime(x.clock.last) + ' WIB (' + ago(t - x.clock.last) + ')' });
    x.clock.daily.filter(d => d.late).forEach(d => out.push({ key: 'daily:' + d.key, text: d.name + ' tidak jalan sejak ' + d.day }));
    if (x.errors.jumped) out.push({ key: 'errors', text: 'Kesalahan melonjak: ' + x.errors.h1 + ' dalam 1 jam' });
    x.backups.filter(b => b.bad).forEach(b => out.push({ key: 'backup:' + b.slug, slug: b.slug,
      text: b.at ? 'Cadangan ' + b.slug + ' sudah ' + ago(t - b.at) : 'Cadangan ' + b.slug + ' belum pernah ada' }));
    (x.capacity || []).filter(c => c.pct >= HEALTH.capacityPct).forEach(c => out.push({ key: 'capacity:' + c.key, text: c.name + ' ' + Math.round(c.pct) + '% dari batas' }));
    ((x.push && x.push.coaches) || []).filter(c => c.bad).forEach(c => out.push({ key: 'push:' + c.slug, slug: c.slug, text: 'Notifikasi ' + c.slug + ' banyak gagal' }));
    return out;
  }

  /** capacity = hq2's capacity() answer (array, {error} or null). */
  async function problems(capacity) {
    return problemList({ clock: await clock(), errors: await errors(false), backups: await backups(),
      capacity: Array.isArray(capacity) ? capacity : [], push: await push() });
  }

  async function alertState() {
    return { on: String(await setGet('HEALTH_ALERT') || '') === '1', to: String(await setGet('PUSAT_EMAIL') || o.ownerEmail || '') };
  }

  async function report(capacity) {
    const [c, e, b, p, r, v] = [await clock(), await errors(true), await backups(), await push(), await requests(), await versions()];
    return {
      at: now(), clock: c, errors: e, backups: b, push: p, requests: r, versions: v, capacity,
      problems: problemList({ clock: c, errors: e, backups: b, capacity: Array.isArray(capacity) ? capacity : [], push: p }),
      alert: await alertState(),
    };
  }

  async function setAlert(on) {
    await setPut('HEALTH_ALERT', on === true ? '1' : '');
    if (on !== true) await setPut('HEALTH_SENT', {});
    return alertState();
  }

  // ── Alert ─────────────────────────────────────────────────────────────────────────────────────────────────────
  /** Returns { skipped } or { sent: [keys] }. Safe to call from several instances at once. */
  async function alertCheck() {
    const a = await alertState();
    if (!a.on || !a.to || !o.mail) return { skipped: 'mati' };
    const c = await clock(), e = await errors(false), b = await backups();
    const probs = problemList({ clock: c, errors: e, backups: b }).filter(p => p.key === 'clock' || p.key === 'errors' || p.key.startsWith('backup:'));
    const t = now();
    // Claim the new incidents under a lock, then send; a failed send gives the claim back.
    const fresh = await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(7178)`;
      const r = await tx`select value from hq_settings where key = 'HEALTH_SENT'`;
      const sent = Object.assign({}, r.length ? r[0].value : {});
      const live = new Set(probs.map(p => p.key));
      Object.keys(sent).forEach((k) => { if (!live.has(k) && t - sent[k] >= HEALTH.resendHours * HOUR) delete sent[k]; });
      const list = probs.filter(p => !sent[p.key]);
      list.forEach((p) => { sent[p.key] = t; });
      await tx`insert into hq_settings (key, value) values ('HEALTH_SENT', ${tx.json(sent)}) on conflict (key) do update set value = excluded.value`;
      return list;
    });
    if (!fresh.length) return { sent: [] };
    try {
      await o.mail.send({ to: a.to, subject: 'XNK: ' + (fresh.length === 1 ? fresh[0].text : fresh.length + ' hal perlu dilihat'),
        text: fresh.map(p => '• ' + p.text).join('\n') + '\n\nBuka XNK HQ → Sistem → Kesehatan: https://xnkcoach.id/adminxnk/' });
    } catch (err) {
      const sent = Object.assign({}, await setGet('HEALTH_SENT') || {});
      fresh.forEach((p) => { delete sent[p.key]; });
      await setPut('HEALTH_SENT', sent);
      throw err;
    }
    return { sent: fresh.map(p => p.key) };
  }

  return { report, problems, alertCheck, setAlert };
}

module.exports = { HEALTH, createHealth, errorsJumped, dailyLate, serverFile };
