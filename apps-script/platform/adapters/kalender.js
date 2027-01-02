// Phase AY (T-4101, docs/kalender/README.md): a coach's Google Calendar, both ways.
//   XNK → Google: the coach's sessions in a separate calendar "XNK" (after a change, and checked every 5 minutes).
//   Google → XNK: only when the coach is busy (freeBusy: no titles, no guests), which closes those hours for clients.
// What should be in the calendar and what a busy hour means is decided by the server code (pt-scheduler/src/Kalender.gs);
// this file only keeps the permission and talks to Google. Deleting or moving an event in Google never changes a session.
// Two permissions, nothing else: calendar.app.created (only calendars this app made) and calendar.events.freebusy.
// Node and Deno.
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./sandi.js') : root.XNK_SANDI);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.XNK_KALENDER = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Z) {
  'use strict';
  const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth', TOKEN = 'https://oauth2.googleapis.com/token', REVOKE = 'https://oauth2.googleapis.com/revoke';
  const API = 'https://www.googleapis.com/calendar/v3';
  const SCOPE_OUT = 'https://www.googleapis.com/auth/calendar.app.created', SCOPE_BUSY = 'https://www.googleapis.com/auth/calendar.events.freebusy';
  const MIN = 60000, DAY = 86400000;
  const STATE_MS = 10 * MIN, LEASE_MS = 90000, BUSY_DAYS = 63, STALE_MS = DAY;
  const CALLS_MAX = 80, WIDTH = 4, CALL_MS = 8000;

  /** Google said the permission is gone. */
  class Lost extends Error { constructor() { super('Izin Google sudah dicabut.'); this.lost = true; } }
  const fail = (m) => Object.assign(new Error(m), { say: true });   // say = a sentence the coach may read

  async function pool(list, n, fn) {
    let k = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (k < list.length) await fn(list[k++]); }));
  }
  const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');

  /**
   * o: sql, fetch, now, encKey, clientId, clientSecret, redirect,
   *    events(tenant, coachId) → [{key, title, start, end}] | null (null = switched off or a smaller plan: leave Google alone),
   *    save(tenant, coachId, [[start, end]]) (busy hours into the coach's data), lost(tenant, coachId) (tell the coach),
   *    later(promise), log(text).
   */
  function createKalender(o) {
    const sql = o.sql, now = o.now || Date.now, log = o.log || (() => {}), later = o.later || ((p) => p);
    const doFetch = o.fetch || ((u, i) => fetch(u, i));
    const ready = () => !!(o.clientId && o.clientSecret && o.redirect && Z.keyOk(o.encKey));
    const access = new Map();   // link → { token, until }, this instance only
    const linkMemo = new Map();   // tenant → { at, n }
    let noTable = 0;
    const idOf = (l) => l.tenant_id + '|' + l.coach_id;

    async function call(url, init, ms) {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || CALL_MS);
      try {
        const r = await doFetch(url, Object.assign({ signal: ac.signal }, init));
        const text = await r.text();
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        return { status: r.status, data };
      } finally { clearTimeout(t); }
    }
    const form = (x) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(x).toString() });

    async function tokenOf(l, ms) {
      const m = access.get(idOf(l));
      if (m && m.until > now()) return m.token;
      const r = await call(TOKEN, form({ client_id: o.clientId, client_secret: o.clientSecret, grant_type: 'refresh_token', refresh_token: await Z.decrypt(l.token_enc, o.encKey) }), ms);
      if (r.status === 400 && r.data && r.data.error === 'invalid_grant') throw new Lost();
      if (r.status !== 200 || !r.data || !r.data.access_token) throw new Error('token ' + r.status);
      access.set(idOf(l), { token: r.data.access_token, until: now() + Math.max(60, (Number(r.data.expires_in) || 3600) - 120) * 1000 });
      return r.data.access_token;
    }
    /** One call to Google Calendar. Throws only when trying again later makes sense (429, 5xx, no answer) or when the permission is gone. */
    async function google(l, method, path, body, ms) {
      for (let i = 0; ; i++) {
        const token = await tokenOf(l, ms);
        const r = await call(API + path, { method, headers: Object.assign({ authorization: 'Bearer ' + token }, body ? { 'content-type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined }, ms);
        if (r.status === 401 && i === 0) { access.delete(idOf(l)); continue; }
        const why = r.data && r.data.error && r.data.error.errors && r.data.error.errors[0] ? String(r.data.error.errors[0].reason || '') : '';
        if (r.status === 401 || r.status === 429 || r.status >= 500 || (r.status === 403 && /rateLimit|quota/i.test(why))) throw new Error('google ' + r.status + ' ' + why);
        return r;
      }
    }

    async function link(tenant, coach) { return (await sql`select * from gcal_links where tenant_id = ${tenant} and coach_id = ${coach}`)[0] || null; }
    async function setLost(l) {
      access.delete(idOf(l));
      const r = await sql`update gcal_links set status = 'lost', busy_hash = '', lease_until = null where tenant_id = ${l.tenant_id} and coach_id = ${l.coach_id} and status = 'ok' returning 1`;
      if (!r.length) return;
      await o.save(l.tenant_id, l.coach_id, []);
      if (o.lost) await Promise.resolve(o.lost(l.tenant_id, l.coach_id)).catch((e) => log('lost: ' + (e && e.message || e)));
    }
    /** Runs fn; a withdrawn permission marks the link instead of failing. */
    async function guard(l, fn) {
      try { return await fn(); } catch (e) {
        if (e && e.lost) { await setLost(l); return { lost: true }; }
        throw e;
      }
    }

    // ── XNK → Google ──
    async function makeCalendar(l) {
      const tz = (await sql`select value from props where tenant_id = ${l.tenant_id} and key = 'COACH_TZ'`)[0];
      const r = await google(l, 'POST', '/calendars', { summary: 'XNK', timeZone: String(tz && tz.value || 'Asia/Jakarta') });
      if (r.status !== 200 || !r.data || !r.data.id) throw new Error('calendar ' + r.status);
      await sql`delete from gcal_events where tenant_id = ${l.tenant_id} and coach_id = ${l.coach_id}`;
      await sql`update gcal_links set calendar_id = ${r.data.id} where tenant_id = ${l.tenant_id} and coach_id = ${l.coach_id}`;
      l.calendar_id = r.data.id;
    }
    /** Saves one event. Returns 'gone' when the whole calendar was deleted in Google. */
    async function put(l, e, known) {
      const base = '/calendars/' + encodeURIComponent(l.calendar_id) + '/events', body = { id: e.id, status: 'confirmed', summary: e.title, start: { dateTime: e.start }, end: { dateTime: e.end } };
      let r = known ? await google(l, 'PUT', base + '/' + e.id, body) : await google(l, 'POST', base, body);
      if (known && (r.status === 404 || r.status === 410)) r = await google(l, 'POST', base, body);
      else if (!known && r.status === 409) r = await google(l, 'PUT', base + '/' + e.id, body);   // sent before, or deleted in Google: an id is never free again
      if (r.status === 404 || r.status === 410) return 'gone';
      if (r.status !== 200) throw new Error('event ' + r.status);
      return 'ok';
    }
    async function sendOut(l) {
      const t = l.tenant_id, c = l.coach_id, at = now();
      const ver = Number(((await sql`select version from tenant_state where tenant_id = ${t}`)[0] || {}).version || 0);   // before reading the data
      const want = l.out_on && l.can_out ? await o.events(t, c) : [];
      if (!want) return { off: true, ver };
      const have = new Map((await sql`select event_id, hash, start_at from gcal_events where tenant_id = ${t} and coach_id = ${c}`).map((r) => [r.event_id, r]));
      if (!l.calendar_id) { if (!want.length) return { sent: 0, ver }; await makeCalendar(l); have.clear(); }
      const jobs = [], keep = new Set();
      for (const e of want) {
        const id = (await Z.sha256(t + '|' + c + '|' + e.key)).slice(0, 40), hash = (await Z.sha256(e.title + '|' + e.start + '|' + e.end)).slice(0, 24);
        keep.add(id);
        if (!have.has(id) || have.get(id).hash !== hash) jobs.push({ put: { id, title: e.title, start: e.start, end: e.end, hash }, known: have.has(id) });
      }
      for (const [id, r] of have) {
        if (keep.has(id)) continue;
        if (new Date(r.start_at).getTime() < at - DAY + 5 * MIN) await sql`delete from gcal_events where tenant_id = ${t} and coach_id = ${c} and event_id = ${id}`;   // over: stays in Google, no longer followed
        else jobs.push({ del: id });
      }
      let gone = false;
      await pool(jobs.slice(0, CALLS_MAX), WIDTH, async (j) => {
        if (gone) return;
        if (j.del) {
          const r = await google(l, 'DELETE', '/calendars/' + encodeURIComponent(l.calendar_id) + '/events/' + j.del);
          if (![200, 204, 404, 410].includes(r.status)) throw new Error('delete ' + r.status);
          await sql`delete from gcal_events where tenant_id = ${t} and coach_id = ${c} and event_id = ${j.del}`;
          return;
        }
        if (await put(l, j.put, j.known) === 'gone') { gone = true; return; }
        await sql`insert into gcal_events (tenant_id, coach_id, event_id, hash, start_at) values (${t}, ${c}, ${j.put.id}, ${j.put.hash}, ${j.put.start})
                  on conflict (tenant_id, coach_id, event_id) do update set hash = excluded.hash, start_at = excluded.start_at`;
      });
      if (gone) {   // the coach deleted the "XNK" calendar: made again on the next round
        await sql`delete from gcal_events where tenant_id = ${t} and coach_id = ${c}`;
        await sql`update gcal_links set calendar_id = '', out_ver = -1 where tenant_id = ${t} and coach_id = ${c}`;
        return { gone: true };
      }
      return { sent: Math.min(jobs.length, CALLS_MAX), more: jobs.length > CALLS_MAX, ver };
    }
    const dayOf = (t) => new Date(t + 7 * 3600000).toISOString().slice(0, 10);
    /** One sync at a time per link; a change that arrives meanwhile is picked up by the second round or the next tick. */
    async function syncOut(tenant, coach) {
      const got = await sql`update gcal_links set lease_until = ${new Date(now() + LEASE_MS)} where tenant_id = ${tenant} and coach_id = ${coach} and status = 'ok'
                            and (lease_until is null or lease_until < ${new Date(now())}) returning *`;
      if (!got.length) return { skipped: true };
      const l = got[0];
      let r = {};
      try {
        r = await guard(l, async () => {
          for (let i = 0; ; i++) {
            const x = await sendOut(l);
            if (x.gone && i < 2) { l.calendar_id = ''; continue; }
            if (x.gone) return x;
            const done = x.more ? -1 : x.ver;
            await sql`update gcal_links set out_ver = ${done}, out_day = ${dayOf(now())}, out_at = ${x.off ? l.out_at : new Date(now())} where tenant_id = ${tenant} and coach_id = ${coach}`;
            const v = Number(((await sql`select version from tenant_state where tenant_id = ${tenant}`)[0] || {}).version || 0);
            if (v === x.ver || i >= 1) return x;
          }
        });
      } finally { await sql`update gcal_links set lease_until = null where tenant_id = ${tenant} and coach_id = ${coach}`; }
      return r;
    }

    // ── Google → XNK ──
    async function syncBusy(l, ms) {
      return guard(l, async () => {
        const t = now(), r = await google(l, 'POST', '/freeBusy', { timeMin: new Date(t).toISOString(), timeMax: new Date(t + BUSY_DAYS * DAY).toISOString(), items: [{ id: 'primary' }] }, ms);
        const p = r.data && r.data.calendars && (r.data.calendars.primary || Object.values(r.data.calendars)[0]);
        if (r.status !== 200 || !p || (p.errors && p.errors.length) || !Array.isArray(p.busy)) throw new Error('freebusy ' + r.status + (p && p.errors && p.errors[0] ? ' ' + p.errors[0].reason : ''));
        const list = p.busy.map((b) => [new Date(b.start).getTime(), new Date(b.end).getTime()]).filter((b) => b[1] > t);
        const hash = (await Z.sha256(JSON.stringify(list.map((b) => [Math.max(b[0], 0) <= t ? 0 : b[0], b[1]])))).slice(0, 24);
        if (hash !== l.busy_hash) await o.save(l.tenant_id, l.coach_id, list);
        // Switched off or disconnected while Google was answering: the hours must not come back.
        const still = await sql`update gcal_links set busy_at = ${new Date(now())}, busy_hash = ${hash} where tenant_id = ${l.tenant_id} and coach_id = ${l.coach_id} and busy_on and status = 'ok' returning 1`;
        if (!still.length && hash !== l.busy_hash) await o.save(l.tenant_id, l.coach_id, []);
        return { busy: list.length };
      });
    }
    /** Right before a client books: fresh busy hours, or the last ones when Google is slow. Never fails, never waits longer than ms. */
    async function fresh(tenant, ms) {
      if (!(await any(tenant))) return;
      try {
        const ls = await sql`select * from gcal_links where tenant_id = ${tenant} and status = 'ok' and busy_on and can_busy and (busy_at is null or busy_at < ${new Date(now() - 15000)})`;
        if (!ls.length) return;
        const job = Promise.all(ls.map((l) => syncBusy(l, 5000).catch((e) => log('busy ' + tenant + ': ' + (e && e.message || e)))));
        let t;
        await Promise.race([job, new Promise((r) => { t = setTimeout(r, ms || 1500); })]);
        clearTimeout(t);
        later(job);
      } catch (e) { log('fresh ' + tenant + ': ' + (e && e.message || e)); }
    }
    /** After a saved change of sessions or clients. */
    async function kick(tenant) {
      if (!(await any(tenant))) return;
      const ls = await sql`select coach_id from gcal_links where tenant_id = ${tenant} and status = 'ok' and out_on and can_out`;
      for (const l of ls) await syncOut(tenant, l.coach_id).catch((e) => log('out ' + tenant + ': ' + (e && e.message || e)));
    }
    /** Does this coach account have a connection? Remembered for a minute; false where the tables do not exist yet. */
    async function any(tenant) {
      if (!ready() || noTable > now()) return false;
      const m = linkMemo.get(tenant);
      if (m && now() - m.at < MIN) return m.n > 0;
      try {
        const n = Number((await sql`select count(*)::int as n from gcal_links where tenant_id = ${tenant}`)[0].n);
        linkMemo.set(tenant, { at: now(), n });
        return n > 0;
      } catch (e) { if (e && e.code === '42P01') noTable = now() + 10 * MIN; else log('any: ' + (e && e.message || e)); return false; }
    }
    /** Every 5 minutes, all coaches. Only accounts with the switch on; a rehearsal copy never talks to Google. */
    async function tick(opts) {
      const budget = (opts && opts.budgetMs) || 40000, t0 = Date.now(), out = { links: 0, out: 0, busy: 0, errors: 0 };
      if (!ready() || noTable > now()) return out;
      let ls;
      try {
        await sql`delete from gcal_states where created_at < ${new Date(now() - STATE_MS)}`;
        ls = await sql`select l.*, s.version as now_ver, exists (select 1 from gcal_events e where e.tenant_id = l.tenant_id and e.coach_id = l.coach_id) as sent
                       from gcal_links l join tenant_state s on s.tenant_id = l.tenant_id
                       where l.status = 'ok' and not exists (select 1 from tenants t where t.tenant_id = l.tenant_id and t.blocked)
                         and exists (select 1 from props p where p.tenant_id = l.tenant_id and p.key = 'GCAL_ENABLED' and p.value = 'true')
                         and not exists (select 1 from props p where p.tenant_id = l.tenant_id and p.key = 'XNK_REHEARSAL' and p.value = 'true')
                       order by l.busy_at nulls first`;
      } catch (e) { if (e && e.code === '42P01') { noTable = now() + 10 * MIN; return out; } throw e; }
      out.links = ls.length;
      let runs = 0;
      await pool(ls, 3, async (l) => {
        if (Date.now() - t0 > budget) return;
        const name = l.tenant_id + '/' + l.coach_id;
        if (l.busy_on && l.can_busy) {
          try { await syncBusy(l); out.busy++; } catch (e) {
            out.errors++; log('busy ' + name + ': ' + (e && e.message || e));
            // A day without an answer: old busy hours must not close the coach's day for ever.
            if (l.busy_hash && (!l.busy_at || now() - new Date(l.busy_at).getTime() > STALE_MS)) {
              await o.save(l.tenant_id, l.coach_id, []);
              await sql`update gcal_links set busy_hash = '' where tenant_id = ${l.tenant_id} and coach_id = ${l.coach_id}`;
            }
          }
        }
        // Reading a coach's data costs CPU, so only when something was saved since (or the day changed), at most 8 per tick.
        const due = l.out_on && l.can_out ? Number(l.now_ver) !== Number(l.out_ver) || l.out_day !== dayOf(now()) : l.sent;
        if (due && runs++ < 8) {
          try { await syncOut(l.tenant_id, l.coach_id); out.out++; } catch (e) { out.errors++; log('out ' + name + ': ' + (e && e.message || e)); }
        }
      });
      return out;
    }

    // ── Panel (the server code checked the token and named the coach: g = its answer) ──
    async function view(tenant, coach) {
      const l = await link(tenant, coach);
      const iso = (d) => (d ? new Date(d).toISOString() : '');
      if (!l) return { ready: ready(), linked: false };
      return { ready: ready(), linked: true, lost: l.status === 'lost', out: l.out_on && l.can_out, busy: l.busy_on && l.can_busy, canOut: l.can_out, canBusy: l.can_busy, outAt: iso(l.out_at), busyAt: iso(l.busy_at) };
    }
    async function panel(tenant, fn, g) {
      const c = String(g.coachId);
      if (fn === 'getCalendarSync') return view(tenant, c);
      if (!ready()) throw fail('Google Calendar belum siap di server.');
      if (fn === 'startCalendarSync') {
        const state = hex(32);
        await sql`delete from gcal_states where tenant_id = ${tenant} and coach_id = ${c}`;
        await sql`insert into gcal_states (id, tenant_id, coach_id, label, created_at) values (${await Z.sha256(state)}, ${tenant}, ${c}, ${String(g.coach || tenant).slice(0, 60)}, ${new Date(now())})`;
        return { url: AUTH + '?' + new URLSearchParams({ client_id: o.clientId, redirect_uri: o.redirect, response_type: 'code', scope: SCOPE_OUT + ' ' + SCOPE_BUSY, access_type: 'offline', prompt: 'consent', state }).toString() };
      }
      const l = await link(tenant, c);
      if (!l) return { ready: true, linked: false };
      if (fn === 'setCalendarSync') {
        await sql`update gcal_links set out_on = ${!!g.out}, busy_on = ${!!g.busy}, out_ver = -1 where tenant_id = ${tenant} and coach_id = ${c}`;
        if (!g.busy && l.busy_on) { await o.save(tenant, c, []); await sql`update gcal_links set busy_hash = '' where tenant_id = ${tenant} and coach_id = ${c}`; }
        if (l.status === 'ok') {
          const n = await link(tenant, c);
          if (g.busy && !l.busy_on && l.can_busy) await syncBusy(n, 5000).catch((e) => log('busy ' + tenant + ': ' + (e && e.message || e)));
          if (!!g.out !== l.out_on) later(syncOut(tenant, c).catch((e) => log('out ' + tenant + ': ' + (e && e.message || e))));
        }
        return view(tenant, c);
      }
      // stopCalendarSync: the connection ends here even when Google does not answer.
      let wiped = !g.wipe || !l.calendar_id;
      if (g.wipe && l.calendar_id && l.status === 'ok') {
        try { const r = await google(l, 'DELETE', '/calendars/' + encodeURIComponent(l.calendar_id)); wiped = [200, 204, 404, 410].includes(r.status); } catch (e) { wiped = false; }
      }
      try { await call(REVOKE, form({ token: await Z.decrypt(l.token_enc, o.encKey) })); } catch (e) { log('revoke ' + tenant + ': ' + (e && e.message || e)); }
      await sql`delete from gcal_links where tenant_id = ${tenant} and coach_id = ${c}`;
      access.delete(idOf(l)); linkMemo.delete(tenant);
      await o.save(tenant, c, []);
      return { ready: true, linked: false, wiped };
    }

    // ── The page Google sends the coach back to (coach.xnkcoach.id/kalender/) ──
    const GONE = 'Tautan ini sudah tidak berlaku. Buka Jam kerja & cuti, lalu ketuk Sambungkan lagi.';
    async function back(body) {
      let q = {};
      try { q = JSON.parse(body) || {}; } catch (e) { throw fail('Permintaan tidak valid.'); }
      const state = String(q.state || '');
      if (!ready() || !/^[0-9a-f]{64}$/.test(state)) throw fail(GONE);
      const id = await Z.sha256(state), since = new Date(now() - STATE_MS);
      if (q.fn === 'info') {   // whose account this is: the coach compares it before saying yes
        const s = (await sql`select tenant_id, label from gcal_states where id = ${id} and created_at > ${since}`)[0];
        if (!s) throw fail(GONE);
        return { name: s.label, account: s.tenant_id };
      }
      if (q.fn !== 'finish') throw fail('Permintaan tidak valid.');
      const s = (await sql`delete from gcal_states where id = ${id} and created_at > ${since} returning *`)[0];   // once
      if (!s) throw fail(GONE);
      const r = await call(TOKEN, form({ client_id: o.clientId, client_secret: o.clientSecret, grant_type: 'authorization_code', code: String(q.code || ''), redirect_uri: o.redirect }));
      if (r.status !== 200 || !r.data || !r.data.refresh_token) { log('code ' + s.tenant_id + ': ' + r.status + ' ' + String(r.data && r.data.error || '')); throw fail('Google belum memberi izin. Buka Jam kerja & cuti, lalu ketuk Sambungkan lagi.'); }
      const scopes = String(r.data.scope || '').split(' '), canOut = scopes.includes(SCOPE_OUT), canBusy = scopes.includes(SCOPE_BUSY);
      if (!canOut && !canBusy) throw fail('Belum ada izin yang dicentang di Google. Ketuk Sambungkan lagi dan centang keduanya.');
      const enc = await Z.encrypt(r.data.refresh_token, o.encKey);
      await sql`insert into gcal_links (tenant_id, coach_id, token_enc, can_out, can_busy) values (${s.tenant_id}, ${s.coach_id}, ${enc}, ${canOut}, ${canBusy})
                on conflict (tenant_id, coach_id) do update set token_enc = excluded.token_enc, can_out = excluded.can_out, can_busy = excluded.can_busy,
                  out_on = true, busy_on = true, status = 'ok', out_ver = -1, busy_hash = '', lease_until = null`;
      const l = await link(s.tenant_id, s.coach_id);
      access.set(idOf(l), { token: r.data.access_token, until: now() + Math.max(60, (Number(r.data.expires_in) || 3600) - 120) * 1000 });
      linkMemo.delete(s.tenant_id);
      if (l.calendar_id) {   // connected before: the old "XNK" calendar is used again when this Google account still has it
        const k = canOut ? await google(l, 'GET', '/calendars/' + encodeURIComponent(l.calendar_id)).catch(() => null) : null;
        if (canOut && k && k.status !== 200) {
          await sql`delete from gcal_events where tenant_id = ${l.tenant_id} and coach_id = ${l.coach_id}`;
          await sql`update gcal_links set calendar_id = '' where tenant_id = ${l.tenant_id} and coach_id = ${l.coach_id}`;
        }
      }
      later((async () => {
        if (canBusy) await syncBusy(l).catch((e) => log('busy ' + s.tenant_id + ': ' + (e && e.message || e)));
        else await o.save(l.tenant_id, l.coach_id, []);
        if (canOut) await syncOut(s.tenant_id, s.coach_id).catch((e) => log('out ' + s.tenant_id + ': ' + (e && e.message || e)));
      })());
      return { done: true, out: canOut, busy: canBusy };
    }

    /**
     * One panel call or client booking. handle(tenant, body) = the engine. The server code answers first (token, plan,
     * whose calendar), this fills in the real answer. null = not ours, the engine handles it as always.
     */
    async function bridge(handle, tenant, body) {
      let q = {};
      try { q = JSON.parse(body) || {}; } catch (e) { return null; }
      if (BOOK_FNS.includes(q.fn)) { await fresh(tenant); return null; }
      if (!PANEL_FNS.includes(q.fn)) return null;
      const gate = await handle(tenant, body), g = JSON.parse(gate.text);
      if (!g || g.ok !== true || !g.data) return gate;
      const answer = (x) => ({ text: JSON.stringify(Object.assign({}, g, x)), stats: gate.stats });
      try {
        if (await rehearsal(tenant)) return answer({ data: { ready: false, linked: false } });
        return answer({ data: await panel(tenant, q.fn, g.data) });
      } catch (e) {
        if (!(e && e.say)) log(q.fn + ' ' + tenant + ': ' + (e && e.message || e));
        const r = answer({ ok: false, error: e && e.say ? e.message : 'Google belum menjawab. Coba lagi sebentar.' });
        const d = JSON.parse(r.text); delete d.data; r.text = JSON.stringify(d);
        return r;
      }
    }
    /** A copy made for testing holds real clients: it never talks to Google. */
    async function rehearsal(tenant) {
      return (await sql`select 1 from props where tenant_id = ${tenant} and key = 'XNK_REHEARSAL' and value = 'true'`).length > 0;
    }

    return { ready, bridge, panel, back, fresh, kick, tick, syncOut, syncBusy: async (t, c) => { const l = await link(t, c); return l ? syncBusy(l) : null; } };
  }

  const PANEL_FNS = ['getCalendarSync', 'startCalendarSync', 'setCalendarSync', 'stopCalendarSync'];
  const BOOK_FNS = ['clientBookSchedule', 'clientRescheduleSchedule', 'clientBookRecurring'];
  return { createKalender, PANEL_FNS, BOOK_FNS, SCOPE_OUT, SCOPE_BUSY };
});
