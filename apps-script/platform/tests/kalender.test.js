'use strict';
// Phase AY (T-4101): adapters/kalender.js against a pretend Google, on a real Postgres (XNK_PG_URL) with the real server code.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { applySql } = require('./pg-schema.js');
const { createKalender, SCOPE_OUT, SCOPE_BUSY } = require('../adapters/kalender.js');
const Z = require('../adapters/sandi.js');
const { createEngine } = require('../adapters/engine.js');
const { createPgStore } = require('../adapters/pg-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv, KEY_A, ADMIN_PIN } = require('../../pt-scheduler/tests/fixtures.js');

const ENC = require('crypto').randomBytes(32).toString('base64');
const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

test('sandi: a secret comes back only with its own key', async () => {
  const a = await Z.encrypt('rahasia', ENC), b = await Z.encrypt('rahasia', ENC);
  assert.notEqual(a, b);
  assert.equal(await Z.decrypt(a, ENC), 'rahasia');
  await assert.rejects(Z.decrypt(a, require('crypto').randomBytes(32).toString('base64')));
  await assert.rejects(Z.encrypt('x', 'pendek'), /Kunci enkripsi/);
});

const PG = process.env.XNK_PG_URL;
if (!PG) test('kalender on postgres: skipped without XNK_PG_URL', () => {});
else {
  const postgres = require('postgres');
  const SCH = 'kaltest', T = 'kal-coach';
  const sql = postgres(PG, { max: 6, onnotice: () => {}, connection: { search_path: SCH } });
  test.after(() => sql.end());
  const GS = gsSource();
  const H = 3600000, D = 86400000;
  const day = n => new Date(Date.now() + n * D).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const at = (n, hm, z) => new Date(day(n) + 'T' + hm + ':00' + (z || '+07:00')).toISOString();
  const plus = (iso, min) => new Date(Date.parse(iso) + min * 60000).toISOString();

  /** Google as far as this app uses it: one account, calendars, events (a deleted id is never free again), busy times. */
  function google() {
    const g = { log: [], cals: {}, busy: [], tokens: {}, n: 0, scope: SCOPE_OUT + ' ' + SCOPE_BUSY, revoked: false, fail: null, slow: 0 };
    const res = (status, data) => ({ status, text: async () => (data === undefined ? '' : JSON.stringify(data)) });
    g.fetch = async (url, init) => {
      const u = new URL(url), m = init.method, p = u.pathname;
      g.log.push(m + ' ' + p.replace(/^\/calendar\/v3/, ''));
      if (init.signal && g.slow) await new Promise((ok, no) => { const t = setTimeout(ok, g.slow); init.signal.addEventListener('abort', () => { clearTimeout(t); no(new Error('aborted')); }); });
      if (u.host === 'oauth2.googleapis.com') {
        const q = new URLSearchParams(init.body);
        if (p === '/revoke') { g.revoked = true; return res(200, {}); }
        assert.equal(q.get('client_secret'), 'SECRET');
        if (q.get('grant_type') === 'authorization_code') {
          if (q.get('code') !== 'good') return res(400, { error: 'invalid_grant' });
          g.revoked = false; g.tokens['at' + ++g.n] = 1;
          return res(200, { access_token: 'at' + g.n, refresh_token: '1--fake-refresh-key', expires_in: 3599, scope: g.scope });
        }
        assert.equal(q.get('refresh_token'), '1--fake-refresh-key');
        if (g.revoked) return res(400, { error: 'invalid_grant' });
        g.tokens['at' + ++g.n] = 1;
        return res(200, { access_token: 'at' + g.n, expires_in: 3599 });
      }
      if (g.fail) { const f = g.fail(m, p); if (f) return res(f[0], { error: { errors: [{ reason: f[1] || '' }] } }); }
      if (!g.tokens[String(init.headers.authorization).slice(7)] || g.revoked) return res(401, {});
      const body = init.body ? JSON.parse(init.body) : null, x = p.replace('/calendar/v3', '').split('/').filter(Boolean).map(decodeURIComponent);
      if (x[0] === 'freeBusy') return res(200, { calendars: { primary: { busy: g.busy } } });
      if (x.length === 1 && m === 'POST') { const id = 'cal' + ++g.n + '@group'; g.cals[id] = { body, ev: {} }; return res(200, { id }); }
      const cal = g.cals[x[1]];
      if (!cal) return res(404, {});
      if (x.length === 2) { if (m === 'DELETE') { delete g.cals[x[1]]; return res(204); } return res(200, { id: x[1] }); }
      const id = x[3] || body.id;
      assert.match(id, /^[a-v0-9]{5,1024}$/, 'an id Google accepts');
      if (m === 'POST') { if (cal.ev[id]) return res(409, {}); cal.ev[id] = body; return res(200, body); }
      if (!cal.ev[id]) return res(404, {});
      if (m === 'PUT') { cal.ev[id] = body; return res(200, body); }
      if (cal.ev[id].status === 'cancelled') return res(410, {});
      cal.ev[id] = { status: 'cancelled' };
      return res(204);
    };
    g.events = () => Object.values(g.cals).flatMap(c => Object.values(c.ev)).filter(e => e.status !== 'cancelled');
    g.titles = () => g.events().map(e => e.summary).sort();
    return g;
  }

  async function setup(o) {
    o = o || {};
    await sql.unsafe('create schema if not exists ' + SCH);
    await applySql(sql, 'set search_path to ' + SCH + ';\n' + read('adapters', 'schema.sql') + '\n' + read('adapters', 'kalender.sql') + '\n' + read('adapters', 'kalender.sql'));
    for (const t of ['gcal_events', 'gcal_links', 'gcal_states', 'tenants', 'cache', 'props', 'sheet_rows', 'sheet_meta', 'tenant_state']) await sql.unsafe('delete from ' + SCH + '.' + t);
    const env = seededEnv(), sheets = {};
    env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
    sheets.Schedules.length = 1;
    const store = createPgStore(sql);
    await store.put(T, { sheets, props: Object.assign({}, env.props, { GCAL_ENABLED: 'true', BUSINESS_HOURS_JSON: JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, [6, 21]]))) }, o.props) });
    const engine = createEngine(GS, { store, tz: 'Asia/Jakarta' });
    const G = google(), logs = [], lost = [];
    let t = null, jobs = [];
    const K = createKalender({ sql, fetch: G.fetch, now: () => t || Date.now(), clientId: 'CID', clientSecret: 'SECRET', encKey: ENC, redirect: 'https://coach.xnkcoach.id/kalender/',
      events: (x, c) => engine.read(x, '_kalEvents_', [c]), save: (x, c, l) => engine.call(x, '_kalBusySave_', [c, l]),
      lost: async (x, c) => { lost.push(c); await engine.call(x, '_kalLost_', [c]); }, later: (p) => { jobs.push(p); }, log: s => logs.push(s) });
    const settle = async () => { while (jobs.length) { const j = jobs; jobs = []; await Promise.all(j); } };
    const raw = async (fn, args) => {   // what worker/index.ts does
      const body = JSON.stringify({ fn, args });
      const r = (await K.bridge((a, b) => engine.handle(a, b), T, body)) || await engine.handle(T, body);
      if (r.stats.kal) jobs.push(K.kick(T));
      await settle();
      return JSON.parse(r.text);
    };
    const call = async (fn, ...args) => { const r = await raw(fn, args); if (!r.ok) throw new Error(r.error); return r.data; };
    const admin = (await call('adminLogin', ADMIN_PIN)).token, member = (await call('memberLoginByKey', KEY_A)).token;
    const begin = async () => new URL((await call('startCalendarSync', admin)).url);
    const back = async (q) => { const r = await K.back(JSON.stringify(q)); await settle(); return r; };
    const connect = async () => { const u = await begin(); return back({ fn: 'finish', state: u.searchParams.get('state'), code: 'good' }); };
    const book = (n, hm) => call('clientBookSchedule', member, { start: at(n, hm), end: plus(at(n, hm), 60) }, { soft: true });
    const add = (n, hm, x) => call('addSchedule', admin, Object.assign({ memberId: 'PT-B', memberName: 'Budi', phone: '0812', start: at(n, hm), end: plus(at(n, hm), 60), notes: '' }, x));
    const free = async (n, hour) => (await call('getOpenSlots', { days: 9 })).find(d => d.date === day(n)).hours.find(h => h.hour === hour).free;
    return { K, G, engine, store, raw, call, admin, member, begin, back, connect, book, add, free, logs, lost, settle, clock: x => { t = x; },
      link: async () => (await sql`select * from gcal_links`)[0], status: () => call('getCalendarSync', admin) };
  }

  test('connect: two permissions, a one-time state, the key stored encrypted, sessions and busy hours on the first go', async () => {
    const s = await setup();
    await s.add(2, '09:00');
    assert.deepEqual(await s.status(), { ready: true, linked: false });
    const u = await s.begin(), state = u.searchParams.get('state');
    assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.deepEqual(u.searchParams.get('scope').split(' '), [SCOPE_OUT, SCOPE_BUSY]);
    assert.equal(u.searchParams.get('access_type'), 'offline');
    assert.equal(u.searchParams.get('prompt'), 'consent');
    assert.equal((await sql`select count(*)::int as n from gcal_states where id = ${state}`)[0].n, 0, 'only its hash is stored');
    s.G.busy = [{ start: at(3, '10:30'), end: at(3, '12:00') }];
    const info = await s.back({ fn: 'info', state });
    assert.equal(info.account, T);
    assert.ok(info.name);
    assert.deepEqual(await s.back({ fn: 'finish', state, code: 'good' }), { done: true, out: true, busy: true });
    await assert.rejects(s.back({ fn: 'finish', state, code: 'good' }), /tidak berlaku/, 'used once');
    const l = await s.link();
    assert.ok(!JSON.stringify(l).includes('1--fake-refresh-key'), 'never in the clear');
    assert.equal(await Z.decrypt(l.token_enc, ENC), '1--fake-refresh-key');
    assert.equal(s.G.events().length, 1);
    assert.match(s.G.titles()[0], /^Budi/);
    assert.doesNotMatch(JSON.stringify(s.G.events()), /0812|628/, 'no phone number');
    assert.deepEqual([await s.free(3, 9), await s.free(3, 10), await s.free(3, 11), await s.free(3, 12)], [1, 0, 0, 1]);
    const v = await s.status();
    assert.deepEqual([v.linked, v.out, v.busy, v.lost], [true, true, true, false]);
    assert.ok(v.outAt && v.busyAt);
    assert.doesNotMatch(JSON.stringify(v), /RT|token|cal\d/, 'nothing secret reaches the browser');
  });

  test('a made-up, old or refused answer connects nothing', async () => {
    const s = await setup();
    await assert.rejects(s.back({ fn: 'finish', state: 'f'.repeat(64), code: 'good' }), /tidak berlaku/);
    await assert.rejects(s.back({ fn: 'info', state: "x' or 1=1" }), /tidak berlaku/);
    await assert.rejects(s.K.back('bukan json'), /tidak valid/);
    const old = (await s.begin()).searchParams.get('state');
    s.clock(Date.now() + 11 * 60000);
    await assert.rejects(s.back({ fn: 'finish', state: old, code: 'good' }), /tidak berlaku/);
    s.clock(null);
    const a = (await s.begin()).searchParams.get('state'), b = (await s.begin()).searchParams.get('state');
    await assert.rejects(s.back({ fn: 'info', state: a }), /tidak berlaku/, 'a new start replaces the old one');
    await assert.rejects(s.back({ fn: 'finish', state: b, code: 'bad' }), /belum memberi izin/);
    s.G.scope = 'openid';
    await assert.rejects(s.connect(), /Belum ada izin/);
    assert.equal(await s.link(), undefined);
    const r = await s.raw('startCalendarSync', ['bukan-token']);
    assert.equal(r.ok, false);
  });

  test('only one box ticked at Google: only that direction runs', async () => {
    const s = await setup();
    await s.add(2, '09:00');
    s.G.scope = SCOPE_BUSY;
    s.G.busy = [{ start: at(3, '10:00'), end: at(3, '11:00') }];
    assert.deepEqual(await s.connect(), { done: true, out: false, busy: true });
    assert.equal(Object.keys(s.G.cals).length, 0);
    assert.equal(await s.free(3, 10), 0);
    const v = await s.status();
    assert.deepEqual([v.out, v.busy, v.canOut, v.canBusy], [false, true, false, true]);
  });

  test('move, cancel and repeat: changes follow, nothing doubles, nothing is sent twice', async () => {
    const s = await setup();
    await s.connect();
    const r = await s.add(2, '09:00'), id = r.id || r.schedule.id;
    assert.equal(s.G.events().length, 1, 'sent right after the answer');
    await s.call('updateScheduleData', s.admin, { id, start: at(2, '13:00'), end: plus(at(2, '13:00'), 60) });
    assert.equal(s.G.events().length, 1);
    assert.equal(new Date(s.G.events()[0].start.dateTime).toISOString(), at(2, '13:00'));
    s.G.log.length = 0;
    await s.K.syncOut(T, 'C-1');
    assert.deepEqual(s.G.log, [], 'nothing changed: no call to Google');
    // the coach deletes the event in Google: the session stays, and comes back only when it changes
    const cal = Object.values(s.G.cals)[0]; for (const k in cal.ev) cal.ev[k] = { status: 'cancelled' };
    await sql`update gcal_events set hash = ''`;
    await s.K.syncOut(T, 'C-1');
    assert.equal(s.G.events().length, 1);
    // our list is lost: the same ids are used again
    await sql`delete from gcal_events`;
    await s.K.syncOut(T, 'C-1');
    assert.equal(s.G.events().length, 1, '409 becomes an update');
    await s.call('deleteSchedule', s.admin, id);
    assert.equal(s.G.events().length, 0);
    assert.equal(Object.keys(s.G.cals).length, 1);
  });

  test('the "XNK" calendar deleted in Google is made again', async () => {
    const s = await setup();
    await s.connect();
    await s.add(2, '09:00');
    s.G.cals = {};
    await s.add(2, '11:00', { memberId: 'PT-A', memberName: 'Ani' });
    assert.equal(Object.keys(s.G.cals).length, 1);
    assert.equal(s.G.events().length, 2);
  });

  test('Google busy or broken: nothing is lost, the next round finishes', async () => {
    const s = await setup();
    await s.connect();
    s.G.fail = (m, p) => (/events/.test(p) ? [429, 'rateLimitExceeded'] : null);
    await s.add(2, '09:00');
    assert.equal(s.G.events().length, 0);
    assert.match(s.logs.join('\n'), /429/);
    s.G.fail = null;
    const r = await s.K.tick();
    assert.deepEqual([r.links, r.out, r.errors], [1, 1, 0]);
    assert.equal(s.G.events().length, 1);
    s.G.log.length = 0;
    await s.K.tick();
    assert.deepEqual(s.G.log, ['POST /freeBusy'], 'a quiet round only asks for busy hours');
    // an access token that stopped working is replaced once
    s.G.tokens = {};
    await s.add(2, '11:00', { memberId: 'PT-A', memberName: 'Ani' });
    assert.equal(s.G.events().length, 2);
  });

  test('two syncs at the same time send once', async () => {
    const s = await setup();
    await s.connect();
    await s.engine.handle(T, JSON.stringify({ fn: 'addSchedule', args: [s.admin, { memberId: 'PT-B', memberName: 'Budi', phone: '0812', start: at(2, '09:00'), end: at(2, '10:00'), notes: '' }] }));
    const r = await Promise.all([s.K.syncOut(T, 'C-1'), s.K.syncOut(T, 'C-1')]);
    assert.equal(r.filter(x => x.skipped).length, 1);
    assert.equal(s.G.log.filter(x => /^POST .*events$/.test(x)).length, 1);
  });

  test('client booking asks Google first; a slow Google does not hold it up', async () => {
    const s = await setup();
    await s.connect();
    s.clock(Date.now() + 60000);
    s.G.busy = [{ start: at(3, '10:00'), end: at(3, '11:00') }];
    const c = await s.book(3, '10:00');
    assert.equal(c.status, 'conflict');
    s.clock(Date.now() + 120000);
    s.G.busy = []; s.G.slow = 2500;
    const t0 = Date.now();
    await s.K.fresh(T, 300);
    assert.ok(Date.now() - t0 < 1500, 'gave up waiting');
    await s.settle();
    s.G.slow = 0;
    assert.equal((await s.book(3, '10:00')).status, 'success');
    assert.equal(s.G.events().length, 1, 'the client’s booking reached the coach’s calendar');
  });

  test('permission withdrawn in Google: hours open again, one message, the panel says so, connecting again works', async () => {
    const s = await setup();
    s.G.busy = [{ start: at(3, '10:00'), end: at(3, '11:00') }];
    await s.connect();
    assert.equal(await s.free(3, 10), 0);
    s.G.revoked = true;
    await s.K.tick(); await s.K.tick();
    assert.deepEqual(s.lost, ['C-1']);
    assert.equal(await s.free(3, 10), 1);
    assert.equal((await s.status()).lost, true);
    await s.add(2, '09:00');
    await s.connect();
    assert.equal((await s.status()).lost, false);
    assert.equal(s.G.events().length, 1);
    assert.equal(Object.keys(s.G.cals).length, 1, 'the old calendar is used again');
  });

  test('a day without an answer from Google: the old busy hours go', async () => {
    const s = await setup();
    s.G.busy = [{ start: at(3, '10:00'), end: at(3, '11:00') }];
    await s.connect();
    s.G.fail = () => [503];
    await s.K.tick();
    assert.equal(await s.free(3, 10), 0, 'a short break changes nothing');
    await sql`update gcal_links set busy_at = now() - interval '25 hours'`;
    await s.K.tick();
    assert.equal(await s.free(3, 10), 1);
  });

  test('the two switches and disconnecting, with or without the calendar', async () => {
    const s = await setup();
    s.G.busy = [{ start: at(3, '10:00'), end: at(3, '11:00') }];
    await s.connect();
    await s.add(2, '09:00');
    let v = await s.call('setCalendarSync', s.admin, { out: true, busy: false });
    assert.deepEqual([v.out, v.busy], [true, false]);
    assert.equal(await s.free(3, 10), 1);
    await s.K.tick();
    assert.equal(await s.free(3, 10), 1, 'stays off');
    v = await s.call('setCalendarSync', s.admin, { out: false, busy: true });
    assert.equal(await s.free(3, 10), 0);
    assert.equal(s.G.events().length, 0, 'switched off = taken out of Google');
    await s.call('setCalendarSync', s.admin, { out: true, busy: true });
    assert.equal(s.G.events().length, 1);
    assert.deepEqual(await s.call('stopCalendarSync', s.admin, false), { ready: true, linked: false, wiped: true });
    assert.equal(s.G.events().length, 1, 'kept');
    assert.equal(s.G.revoked, true);
    assert.equal(await s.free(3, 10), 1);
    await s.connect();
    await s.call('stopCalendarSync', s.admin, true);
    assert.equal(Object.keys(s.G.cals).length, 1, 'only the calendar of this connection is deleted');
    assert.equal((await sql`select count(*)::int as n from gcal_events`)[0].n, 0);
  });

  test('switched off or a rehearsal copy: Google is left alone', async () => {
    const s = await setup();
    await s.connect();
    await s.add(2, '09:00');
    await sql`update props set value = 'false' where key = 'GCAL_ENABLED'`;
    await sql`update tenant_state set version = version + 1`;
    s.G.log.length = 0;
    await s.K.tick();
    await s.K.syncOut(T, 'C-1');
    assert.deepEqual(s.G.log, []);
    assert.equal(s.G.events().length, 1, 'what was sent stays');
    assert.match((await s.raw('getCalendarSync', [s.admin])).error, /belum aktif/);
    await sql`update props set value = 'true' where key = 'GCAL_ENABLED'`;
    await sql`insert into props (tenant_id, key, value) values (${T}, 'XNK_REHEARSAL', 'true')`;
    await sql`update tenant_state set version = version + 1`;
    await s.K.tick();
    assert.deepEqual(s.G.log, []);
    assert.deepEqual(await s.status(), { ready: false, linked: false });
  });

  test('another time zone: the same moment in Google, the coach’s own hour closed', async () => {
    const s = await setup({ props: { COACH_TZ: 'Asia/Makassar' } });
    s.G.busy = [{ start: at(3, '10:00', '+08:00'), end: at(3, '11:00', '+08:00') }];
    await s.connect();
    await s.add(4, '09:00', { start: at(4, '09:00', '+08:00'), end: at(4, '10:00', '+08:00') });
    assert.deepEqual([await s.free(3, 9), await s.free(3, 10), await s.free(3, 11)], [1, 0, 1]);
    assert.equal(new Date(s.G.events()[0].start.dateTime).toISOString(), at(4, '09:00', '+08:00'));
    assert.equal(Object.values(s.G.cals)[0].body.timeZone, 'Asia/Makassar');
  });

  test('before the tables exist nothing breaks', async () => {
    const s = await setup();
    await sql.unsafe('drop table ' + SCH + '.gcal_events, ' + SCH + '.gcal_links, ' + SCH + '.gcal_states');
    assert.deepEqual(await s.K.tick(), { links: 0, out: 0, busy: 0, errors: 0 });
    await s.K.kick(T);
    assert.equal((await s.book(3, '10:00')).status, 'success');
  });
}
