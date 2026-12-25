'use strict';
// XNK HQ on tables (T-3177, docs/platform/HQ.md). Needs Postgres (XNK_PG_URL, like CI). The same Script Properties are
// loaded into the old Apps Script HQ (Pusat.gs in a vm with fake Google services) and copied into the new tables;
// both answer the dashboard from the same fake coach servers, and the answers must match.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { createHq, pure } = require('../adapters/hq.js');
const { applySql } = require('./pg-schema.js');

const PUSAT = fs.readFileSync(path.join(__dirname, '..', '..', 'xnk-pusat', 'src', 'Pusat.gs'), 'utf8');
const HQ_SQL = fs.readFileSync(path.join(__dirname, '..', 'adapters', 'hq.sql'), 'utf8');
const EXEC = n => `https://script.google.com/macros/s/AKfycb${String(n).repeat(30)}/exec`;
const OLD = 'https://script.google.com/macros/s/AKfycbOLDHQ' + 'o'.repeat(30) + '/exec';
const SECRET = n => String(n).repeat(40);
const PS = 'p'.repeat(40), VAPID = 'B' + 'v'.repeat(86);
const SHA_NEW = 'c'.repeat(40);
const wib = d => new Date(Date.now() + 7 * 3600 * 1000 + (d || 0) * 864e5).toISOString().slice(0, 10);

test('out/worker-hq.js is built from the current hq.js and Pusat.gs (node apps-script/platform/tools/build-worker.js)', () => {
  const { hqBundle } = require('../tools/build-worker.js');
  assert.equal(fs.readFileSync(path.join(__dirname, '..', 'out', 'worker-hq.js'), 'utf8'), hqBundle());
});

test('pure: Pusat.gs tables and rules load without Google services', () => {
  const P = pure(PUSAT);
  assert.equal(P.PUSAT_TIERS.pro.bulanan > 0, true);
  assert.equal(P.subStatus_({ plan: 'bulanan', due: '2026-12-20', ro: 'auto', pay: [] }, '2026-12-12').state, 'aktif');
  assert.deepEqual(P.cleanPlace_({ name: 'Gym A', city: 'Bandung' }), { place: { name: 'Gym A', city: 'Bandung' } });
  assert.equal(P.addMonths_('2026-01-31', 1), '2026-02-28');
});

// ── One fake network for both servers ───────────────────────────────────────────────────────────────────────────
function network() {
  const N = { calls: [], coaches: {}, dispatches: [], helper: [], hub: { coaches: [{ slug: 'claudia', name: 'Claudia', exec: EXEC(1), place: { name: 'Gym A', city: 'Bandung' } }, { slug: 'vinna', name: 'Vinna', exec: EXEC(2) }], vapidPublic: VAPID } };
  N.coach = (n, extra) => {
    const st = { readonly: false, plan: null, push: false, site: '' };
    const status = () => Object.assign({ at: 'x', lib: { hash: 'h', commit: SHA_NEW }, api: 1, triggers: { runReminderTick: 1 }, reminders: { enabled: false, lastTickAt: '' },
      clients: { total: 10 + n, active30d: 5 + n }, sessions: { done7d: 9, next7d: 5 }, quota: { mail: 3, fetch: 40, triggerMin: 0.02 }, readonly: st.readonly }, extra || {});
    N.coaches[EXEC(n)] = { st, fn: (req) => {
      if (req.args[0] !== SECRET(n)) return { ok: false, error: 'Permintaan tidak valid.' };
      if (req.fn === 'hubStatus') return { ok: true, data: status() };
      if (req.fn === 'hubReadonly') { st.readonly = !!req.args[1]; return { ok: true, data: { on: st.readonly } }; }
      if (req.fn === 'hubPlan') { st.plan = req.args[1]; return { ok: true, data: { plan: { clients: 4, coaches: 1 } } }; }
      if (req.fn === 'hubPushKey') { st.push = !!req.args[2]; return { ok: true, data: { on: st.push, relay: 'r'.repeat(30) + n, subs: 2 } }; }
      if (req.fn === 'hubSiteUrl') { st.site = req.args[1]; return { ok: true, data: {} }; }
      return { ok: false, code: 'unknown_fn' };
    } };
  };
  N.coach(1); N.coach(2);
  // Old HQ as Google helper (answers pusatOld) — only used by the new HQ.
  N.helperFn = (req) => {
    if (req.fn !== 'pusatOld' || req.args[0] !== PS) return { ok: false, error: 'Permintaan tidak valid.' };
    N.helper.push(req.args.slice(1));
    const op = req.args[1];
    if (op === 'info') return { ok: true, data: { backups: { claudia: { at: '', okAt: '2026-12-01T00:00:00Z', fileUrl: 'https://docs.google.com/x', rows: 9, error: '', fails: 0, queued: false, running: false } }, final: {} } };
    if (op === 'leave') return { ok: true, data: { dirUrl: 'https://drive.google.com/drive/folders/akhir' } };
    if (op === 'rename') return { ok: true, data: { folder: 'ok' } };
    return { ok: true, data: { queued: true } };
  };
  // Apps Script: POST /exec answers 302 to an echo address; GET echo returns the JSON.
  const echoes = {};
  N.route = (url, method, body) => {
    N.calls.push({ url, method, body });
    if (url.includes('/matching-refs/tags/lib-v')) return [200, [{ ref: 'refs/tags/lib-v11', object: { type: 'tag', sha: 't11' } }]];
    if (url.endsWith('/git/tags/t11')) return [200, { object: { sha: SHA_NEW } }];
    if (url.includes('/dispatches')) { N.dispatches.push({ url, inputs: JSON.parse(body).inputs }); return [204, '']; }
    if (url.startsWith('https://raw.githubusercontent.com/')) return [200, N.hub];
    const srv = url === OLD ? N.helperFn : N.coaches[url] && N.coaches[url].fn;
    if (srv && method === 'POST') { const k = 'https://script.googleusercontent.com/macros/echo?k=' + N.calls.length; echoes[k] = srv(JSON.parse(body)); return [302, '', k]; }
    if (echoes[url] && method === 'GET') return [200, echoes[url]];
    return [404, 'Not Found'];
  };
  N.fetch = async (url, init) => {
    init = init || {};
    const [status, body, loc] = N.route(url, init.method || 'GET', init.body);
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return { status, ok: status >= 200 && status < 300, headers: { get: k => (k.toLowerCase() === 'location' ? loc || null : null) }, text: async () => text };
  };
  return N;
}

/** The old Apps Script HQ on the same network, with these Script Properties. */
function oldHq(N, props) {
  const cache = {}, mails = [];
  const reply = (code, body, loc) => ({ getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)), getHeaders: () => (loc ? { Location: loc } : {}) });
  const ctx = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), getProperties: () => Object.assign({}, props), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: (k) => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { getUuid: () => crypto.randomUUID(), computeHmacSha256Signature: (s, k) => [...crypto.createHmac('sha256', k).update(s).digest()], base64EncodeWebSafe: b => Buffer.from(b.map(x => x & 255)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_') },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ content: t, setMimeType() { return this; } }) },
    MailApp: { sendEmail: (to, subject, body) => mails.push({ to, subject, body }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'pemilik@contoh.id' }) },
    ScriptApp: { getProjectTriggers: () => [], getOAuthToken: () => 'tok', getScriptId: () => 'S' },
    UrlFetchApp: { fetch: (url, o) => { o = o || {}; const [c, b, loc] = N.route(url, String(o.method || 'get').toUpperCase(), o.payload); return reply(c, b, loc); } },
  };
  vm.createContext(ctx);
  vm.runInContext(PUSAT, ctx);
  const call = (fn, ...args) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ fn, args }) } }).content);
  return { ctx, props, call, mails };
}

function seedProps() {
  return {
    PUSAT_PIN: 'pin-rahasia-1', PUSAT_ENROLL_CODE: 'kode-daftar-9', SESSION_SECRET: 's'.repeat(64), GITHUB_TOKEN: 'gh', PUSAT_PUSH_SECRET: PS, PUSAT_EMAIL: 'pemilik@contoh.id',
    COACHES: JSON.stringify({ claudia: { exec: EXEC(1), secret: SECRET(1), at: '2026-11-01T00:00:00.000Z' }, vinna: { exec: EXEC(2), secret: SECRET(2), at: '2026-11-02T00:00:00.000Z' } }),
    SUB_claudia: JSON.stringify({ tier: 'pro', cycle: 'bulanan', price: 399000, due: wib(20), email: 'c@contoh.id', ro: 'auto', setup: { kind: 'custom', price: 2100000, paidAt: wib(-40) },
      pay: [{ at: '2026-11-05T01:00:00.000Z', date: wib(-40), amount: 2100000, kind: 'setup', note: '' }, { at: '2026-11-06T01:00:00.000Z', date: wib(-10), amount: 399000, kind: 'langganan', due: wib(-10), next: wib(20), note: 'transfer' }] }),
    SUB_vinna: JSON.stringify({ plan: 'bulanan', price: 149000, due: wib(3), history: [{ at: '2026-10-01T00:00:00.000Z', due: wib(-27), next: wib(3), price: 149000 }] }),
    PLAN_claudia: JSON.stringify({ add: [], off: ['templates'], limits: { clients: 40, coaches: null } }),
    BRAND_claudia: JSON.stringify({ on: true, at: '2026-11-05T00:00:00.000Z', error: '' }),
    HIST_claudia: JSON.stringify([[wib(-2), 6, 11, 8, 4, 2, 30, 1, 1], [wib(-1), 6, 11, 9, 5, 3, 35, 2, 1]]),
    PUSH_vinna: JSON.stringify({ on: true, active: true, relay: 'r'.repeat(30) + '2', exec: EXEC(2), subs: 3, at: '2026-12-01T00:00:00.000Z', error: '' }),
    ST_claudia: JSON.stringify({ at: '2026-12-11T23:00:00.000Z', ok: true, problems: [], data: { clients: { total: 11 } } }),
    LATEST_LIB: JSON.stringify({ version: 11, commit: SHA_NEW, at: Date.now() }),
  };
}

const PG = process.env.XNK_PG_URL;
if (!PG) test('hq on postgres: skipped without XNK_PG_URL', () => {});
else {
  const postgres = require('postgres');
  const sql = postgres(PG, { max: 2, onnotice: () => {} });
  test.after(() => sql.end());

  const P = pure(PUSAT);
  async function fresh(N, props, opts) {
    await applySql(sql, HQ_SQL);
    const mails = [];
    const hq = createHq(Object.assign({ sql, pure: P, fetch: N.fetch, ownerEmail: 'vault@contoh.id', mail: { send: async (m) => { mails.push(m); return 'ok'; } } }, opts || {}));
    const r = await hq.importProps(Object.assign({}, props, { PUSAT_OLD_URL: OLD }), { live: !(opts && opts.rehearsal) });
    const call = async (fn, ...args) => hq.handle(JSON.stringify({ fn, args }));
    const login = await call('pusatLogin', 'pin-rahasia-1');
    assert.equal(login.ok, true, login.error);
    return { hq, r, call, tok: login.data.token, mails };
  }
  // Fields that differ by design: timestamps of this run, backup + setup (Google helper), the fetch counter.
  const strip = (ov) => {
    const x = JSON.parse(JSON.stringify(ov));
    delete x.setup; delete x.fetchToday; delete x.latest; delete x.payReqs; delete x.payInfo; delete x.pushStats;   // T-3176, Fase AL Wave 5: new HQ only
    x.coaches.forEach((c) => { delete c.backup; delete c.source; if (c.status) delete c.status.at; if (c.sub.pushed) delete c.sub.pushed.at; if (c.plan.pushed) delete c.plan.pushed.at; if (c.plan.brand.pushed) delete c.plan.brand.pushed.at; if (c.push) delete c.push.at; });
    return x;
  };

  test('hq: copy from the old HQ, PIN login, overview answers like the old HQ', async () => {
    const N = network(), props = seedProps();
    const { r, call, tok } = await fresh(N, props);
    assert.deepEqual(r, { coaches: 2, subs: 2, payments: 3, plans: 1, history: 2, settings: r.settings });
    assert.equal((await call('pusatLogin', 'salah')).error, 'PIN salah.');
    assert.equal((await call('pusatOverview', 'x.y')).auth, true);
    const neu = await call('pusatOverview', tok);
    assert.equal(neu.ok, true, neu.error);
    const old = oldHq(network(), Object.assign({}, props));
    const otok = old.call('pusatLogin', 'pin-rahasia-1').data.token;
    const was = old.call('pusatOverview', otok);
    assert.equal(was.ok, true, was.error);
    assert.deepEqual(strip(neu.data), strip(was.data));
    // backup status comes from the Google helper
    assert.equal(neu.data.coaches[0].backup.rows, 9);
    assert.deepEqual(neu.data.pushStats, {}, 'Wave 5: no push stats without the engine hook');
    const hq2 = createHq({ sql, pure: P, fetch: N.fetch, pushStats: async () => ({ xnk: { coach: 1, client: 3, app: 1, sent: 9, failed: 1, gone: 0 } }) });
    assert.equal((await hq2.handle(JSON.stringify({ fn: 'pusatOverview', args: [tok] }))).data.pushStats.xnk.sent, 9);
    assert.equal(neu.data.setup.ok, true);
    // no PIN in plain text anywhere
    const s = await sql`select key, value from hq_settings`;
    assert.ok(!JSON.stringify(s).includes('pin-rahasia-1'));
    assert.ok(!JSON.stringify(s).includes('kode-daftar-9'));
  });

  test('hq: five wrong PINs close the login for 15 minutes; other changes of a failed call are not kept', async () => {
    let clock = Date.now();
    const { call, tok } = await fresh(network(), seedProps(), { now: () => clock });
    for (let i = 0; i < 5; i++) assert.equal((await call('pusatLogin', 'salah')).error, 'PIN salah.');
    assert.match((await call('pusatLogin', 'pin-rahasia-1')).error, /Terlalu banyak percobaan/);
    assert.equal((await call('pusatOverview', tok)).ok, true, 'an open session keeps working');
    clock += 15 * 60 * 1000 + 1;
    assert.equal((await call('pusatLogin', 'pin-rahasia-1')).ok, true);
  });

  test('hq: check, payment, plan, read-only and place act like the old HQ (same coach calls, same answers)', async () => {
    const props = seedProps();
    const N = network(), { call, tok } = await fresh(N, props);
    const O = network(), old = oldHq(O, Object.assign({}, props)), otok = old.call('pusatLogin', 'pin-rahasia-1').data.token;
    const both = async (fn, ...args) => {
      const a = await call(fn, tok, ...args), b = old.call(fn, otok, ...args);
      assert.equal(a.ok, b.ok, fn + ': ' + (a.error || b.error));
      if (!a.ok) assert.equal(a.error, b.error);
      return [a, b];
    };
    let [a, b] = await both('pusatCheck', '');
    assert.deepEqual(strip(a.data), strip(b.data));
    assert.equal(a.data.coaches[0].hist.length, 3);
    [a, b] = await both('pusatSubPay', 'vinna', { kind: 'langganan', amount: '', note: 'qris' });
    const money = d => Object.assign({}, d.money, { payments: d.money.payments.map(p => Object.assign({}, p, { at: '' })) });
    assert.deepEqual(money(a.data), money(b.data));
    assert.equal(a.data.coaches[1].sub.due, P.addMonths_(wib(3), 1));
    [a, b] = await both('pusatPlanSave', 'claudia', { on: ['finance', 'nutrition'], clients: '25', coaches: '' });
    assert.deepEqual(a.data.coaches[0].plan.on, b.data.coaches[0].plan.on);
    const noBill = p => { const x = Object.assign({}, p); delete x.bill; delete x.pay; return x; };   // T-3176: the new HQ also sends the bill
    assert.deepEqual(noBill(N.coaches[EXEC(1)].st.plan), O.coaches[EXEC(1)].st.plan);
    assert.deepEqual(N.coaches[EXEC(1)].st.plan.bill, { cycle: 'bulanan', due: a.data.coaches[0].sub.due, price: a.data.coaches[0].sub.price });
    [a, b] = await both('pusatAction', 'sub-ro-on', 'claudia');
    assert.equal(N.coaches[EXEC(1)].st.readonly, true);
    assert.equal(O.coaches[EXEC(1)].st.readonly, true);
    [a, b] = await both('pusatSubSave', 'claudia', { tier: 'studio', cycle: 'tahunan', price: '', due: wib(100), email: '' });
    assert.deepEqual(a.data.coaches[0].sub.price, b.data.coaches[0].sub.price);
    [a, b] = await both('pusatSetPlace', 'claudia', 'Gym B', 'Jakarta');
    assert.deepEqual(a.data, b.data);
    assert.deepEqual(N.dispatches.at(-1).inputs, O.dispatches.at(-1).inputs);
    // A wrong edit is refused with the same text.
    [a, b] = await both('pusatPayEdit', 'vinna', 'no-such', { amount: '1' });
    assert.equal(a.error, 'Pembayaran tidak ditemukan.');
    // Edit + delete the last payment by its time key.
    const pays = (await call('pusatOverview', tok)).data.money.payments.filter(p => p.slug === 'vinna');
    assert.equal((await call('pusatPayEdit', tok, 'vinna', pays[0].at, { amount: '150.000', note: 'x' })).ok, true);
    const del = await call('pusatPayDelete', tok, 'vinna', pays[0].at);
    assert.equal(del.ok, true, del.error);
    assert.equal(del.data.coaches[1].sub.due, wib(3));
  });

  test('hq: rename moves every table row; the Google helper renames the backup folder', async () => {
    const N = network(), { call, tok } = await fresh(N, seedProps());
    const r = await call('pusatRename', tok, 'claudia', 'claudia-fit');
    assert.equal(r.ok, true, r.error);
    assert.equal(r.data.folder, 'ok');
    assert.equal(N.coaches[EXEC(1)].st.site, 'https://xnk.web.id/claudia-fit');
    assert.deepEqual(N.dispatches.at(-1).inputs, { aksi: 'ganti-slug', slug: 'claudia', slug_baru: 'claudia-fit' });
    assert.deepEqual(N.helper.at(-2), ['rename', 'claudia', { to: 'claudia-fit' }]);
    const counts = await sql`select (select count(*) from hq_subs where slug = 'claudia-fit')::int s, (select count(*) from hq_payments where slug = 'claudia-fit')::int p,
      (select count(*) from hq_history where slug = 'claudia-fit')::int h, (select count(*) from hq_coaches where slug = 'claudia')::int old`;
    assert.deepEqual({ ...counts[0] }, { s: 1, p: 2, h: 2, old: 0 });
    assert.match((await call('pusatRename', tok, 'vinna', 'admin')).error, /dipakai sistem/);
  });

  test('hq: coach leaves (read-only for good, push off, final backup on the helper, hub inactive) and comes back', async () => {
    const N = network(), { call, tok } = await fresh(N, seedProps());
    assert.match((await call('pusatLeave', tok, 'vinna', 'salah')).error, /Ketik "vinna"/);
    const r = await call('pusatLeave', tok, 'vinna', 'vinna');
    assert.equal(r.ok, true, r.error);
    assert.equal(r.data.dirUrl, 'https://drive.google.com/drive/folders/akhir');
    assert.equal(N.coaches[EXEC(2)].st.readonly, true);
    assert.equal(N.coaches[EXEC(2)].st.push, false);
    assert.deepEqual(N.dispatches.at(-1).inputs, { aksi: 'nonaktif', slug: 'vinna' });
    const t = await call('pusatPushTargets', PS);
    assert.deepEqual(t.data.coaches, []);
    assert.match((await call('pusatSubPay', tok, 'vinna', {})).error, /sudah keluar/);
    const u = await call('pusatAction', tok, 'leave-undo', 'vinna');
    assert.equal(u.ok, true, u.error);
    assert.equal(N.coaches[EXEC(2)].st.readonly, false);
    assert.deepEqual(N.helper.map(h => h[0]).filter(x => x.startsWith('leave')), ['leave', 'leave-undo']);
  });

  test('hq: a rehearsal copy answers the dashboard but sends nothing on the timer (no double email or push kick)', async () => {
    const N = network();
    const t = Date.UTC(2026, 11, 13, 2, 0);   // 09:00 WIB, past the daily hour
    const { hq, call, tok, mails } = await fresh(N, seedProps(), { now: () => t, rehearsal: true });
    assert.equal((await call('pusatOverview', tok)).ok, true);
    assert.deepEqual(await hq.tick(), { skipped: 'gladi' });
    assert.equal(mails.length, 0);
  });

  test('hq: push targets for the hub workflow need the push secret; the kick runs every 10 minutes in WIB hours', async () => {
    const N = network();
    let t = Date.UTC(2026, 11, 12, 1, 0);   // 08:00 WIB
    const { hq, call } = await fresh(N, seedProps(), { now: () => t });
    assert.equal((await call('pusatPushTargets', 'x'.repeat(40))).ok, false);
    assert.deepEqual((await call('pusatPushTargets', PS)).data.coaches, [{ slug: 'vinna', exec: EXEC(2), relay: 'r'.repeat(30) + '2' }]);
    let r = await hq.tick();
    assert.equal(r.daily, undefined, 'copied today: the old HQ already checked');
    assert.equal(r.pushKick.started, true);
    r = await hq.tick();
    assert.equal(r.pushKick, undefined);
    t += 10 * 60 * 1000;
    assert.equal((await hq.tick()).pushKick.started, true);
    t = Date.UTC(2026, 11, 12, 17, 0);   // 00:00 WIB next day: no kick
    assert.equal((await hq.tick()).pushKick.skipped, 'jam');
  });

  test('hq: daily check at 06:00 WIB emails the owner only on problems (reminder H-7/H-1 to the coach)', async () => {
    const N = network();
    N.coach(1, { lib: { hash: 'h', commit: 'engine' } });   // not the newest Library tag: not a problem any more
    N.coach(2, { triggers: { runReminderTick: 0 } });
    let t = Date.UTC(2026, 11, 13, 22, 30);   // 05:30 WIB
    const props = seedProps();
    const P2 = JSON.parse(props.SUB_vinna); P2.due = '2026-12-15'; props.SUB_vinna = JSON.stringify(P2);
    const { hq, mails } = await fresh(N, props, { now: () => t });
    assert.equal((await hq.tick()).daily, undefined);
    t = Date.UTC(2026, 11, 13, 23, 5);    // 06:05 WIB, 14 Dec
    const r = await hq.tick();
    assert.equal(r.daily.problems, 1);
    const owner = mails.filter(m => m.to === 'pemilik@contoh.id' && /perlu dicek/.test(m.subject));
    assert.equal(owner.length, 1);
    assert.match(owner[0].text, /vinna: Trigger pengingat tidak terpasang/);
    assert.doesNotMatch(owner[0].text, /Library|claudia:/);
    assert.ok(mails.some(m => /jatuh tempo besok/.test(m.subject)), 'H-1 reminder');
    assert.equal((await hq.tick()).daily, undefined, 'once a day');
    const h = await sql`select count(*)::int n from hq_history where day = '2026-12-14'`;
    assert.equal(h[0].n, 2);
  });

  test('hq: coach setup wizard registers with the enrol code; GitHub actions are dispatched', async () => {
    const N = network(), { call, tok } = await fresh(N, seedProps());
    N.coach(3);
    N.coaches[EXEC(3)].fn = req => (req.fn === 'getServerInfo' ? { ok: true, data: {} } : { ok: false });
    assert.equal((await call('pusatRegister', 'salah-kode', 'fani', EXEC(3), SECRET(3))).error, 'Kode daftar XNK HQ salah.');
    const r = await call('pusatRegister', 'kode-daftar-9', 'fani', EXEC(3), SECRET(3));
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(N.helper.at(-1), ['coach', 'fani', { exec: EXEC(3), secret: SECRET(3), at: N.helper.at(-1)[2].at }]);
    assert.equal((await call('pusatRegister', 'kode-daftar-9', 'fani2', EXEC(3), SECRET(4))).error, 'Link /exec itu sudah terdaftar untuk coach lain.');
    const ov = (await call('pusatOverview', tok)).data;
    assert.deepEqual(ov.coaches.map(c => c.slug), ['claudia', 'fani', 'vinna']);
    assert.ok(!JSON.stringify(ov).includes(SECRET(3)), 'coach secrets never reach the dashboard');
    assert.deepEqual((await call('pusatAction', tok, 'perbarui', 'fani')).data, { started: 'perbarui', slug: 'fani' });
    assert.deepEqual(N.dispatches.at(-1), { url: 'https://api.github.com/repos/xnkzzxd/xnk-template-site/actions/workflows/coach.yml/dispatches', inputs: { aksi: 'perbarui', slug: 'fani' } });
    assert.deepEqual((await call('pusatAction', tok, 'backup', 'fani')).data, { queued: true });
    assert.deepEqual(N.helper.at(-2), ['backup', 'fani']);
  });

  test('hq: trial coach gets one email H-3 and one H-1 before the trial ends (Zan 2026-12-17)', async () => {
    const N = network();
    let t = Date.UTC(2026, 11, 13, 22, 30);   // 05:30 WIB, 14 Dec (the copy day: no daily check yet)
    const props = seedProps();
    const { hq, mails } = await fresh(N, props, { now: () => t });
    await sql`update hq_subs set tier = 'free', price = 0, due = '', trial = '2026-12-17' where slug = 'vinna'`;   // a sign-up trial
    await hq.tick();
    t = Date.UTC(2026, 11, 13, 23, 5);    // 06:05 WIB
    await hq.tick();
    const trial = () => mails.filter(m => /masa coba/.test(m.subject));
    assert.equal(trial().length, 1, 'H-3');
    assert.match(trial()[0].subject, /selesai 3 hari lagi/);
    assert.match(trial()[0].text, /Bayar/);
    t += 864e5; await hq.tick();
    assert.equal(trial().length, 1, 'H-2: nothing');
    t += 864e5; await hq.tick();
    assert.equal(trial().length, 2);
    assert.match(trial()[1].subject, /selesai besok/);
    t += 864e5; await hq.tick();
    assert.equal(trial().length, 2, 'once per step');
  });

  test('hq: a deletion request still open on day 28 is emailed to the platform owner once, without the client name (Zan 2026-12-24)', async () => {
    const gs = fs.readFileSync(path.join(__dirname, '..', '..', 'pt-scheduler', 'src', 'HapusAkun.gs'), 'utf8');
    assert.match(gs, /ownerDay: 28,/);
    assert.match(gs, /DATAREQ_HEADERS = \['ID', 'Member ID', 'Jenis', 'Status', 'Isi', 'Diminta Pada'/);
    let t = Date.UTC(2026, 11, 13, 22, 30);   // 05:30 WIB: the copy, before the daily check
    let fail = false;
    const mails = [];
    const { hq } = await fresh(network(), seedProps(), { now: () => t, mail: { send: async (m) => { if (fail && /hapus akun/.test(m.subject)) throw new Error('mati'); mails.push(m); } } });
    await applySql(sql, fs.readFileSync(path.join(__dirname, '..', 'adapters', 'schema.sql'), 'utf8'));
    t = Date.UTC(2026, 11, 13, 23, 5);       // 06:05 WIB, 14 Dec
    const ids = ['dq-a', 'dq-b', 'dq-c'];
    const clean = async () => { for (const tb of ['sheet_rows', 'props']) await sql`delete from ${sql(tb)} where tenant_id = any(${ids})`; await sql`delete from sheet_rows where tenant_id = 'xnk' and sheet = 'DataRequests'`; };
    const ago = d => new Date(t - d * 864e5 - 1000).toISOString();
    const put = (tn, n, id, jenis, status, at) => sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values (${tn}, 'DataRequests', ${n}, ${sql.json([id, 'M1', jenis, status, 'Budi Rahasia', at, '', '', '', '', '', ''])})`;
    const got = () => mails.filter(m => /hapus akun/.test(m.subject));
    await clean();
    try {
      await put('dq-a', 1, 'ID', 'Jenis', 'Status', 'Diminta Pada');
      await put('dq-a', 2, 'R-OLD', 'hapus', 'minta', ago(28));
      await put('dq-a', 3, 'R-NEW', 'hapus', 'minta', ago(26));
      await put('dq-a', 4, 'R-FIX', 'perbaiki', 'minta', ago(40));
      await put('dq-a', 5, 'R-DONE', 'hapus', 'selesai', ago(40));
      await put('dq-b', 2, 'R-OK', 'hapus', 'siap', ago(29));
      await sql`insert into props (tenant_id, key, value) values ('dq-b', 'HAPUS_AKUN_LIVE', 'true'), ('dq-c', 'XNK_REHEARSAL', 'true')`;
      await put('dq-c', 2, 'R-GLADI', 'hapus', 'minta', ago(29));
      await put('xnk', 2, 'R-OWN', 'hapus', 'minta', ago(29));
      fail = true; await hq.tick();
      assert.equal(got().length, 0);
      assert.ok(mails.some(m => /Email permintaan hapus akun gagal/.test(m.text)), 'a failed email is reported');
      fail = false; t += 864e5; await hq.tick();   // tried again the next day
      assert.equal(got().length, 1);
      const m = got()[0];
      assert.equal(m.to, 'pemilik@contoh.id');
      assert.match(m.text, /Coach dq-a: .*hari ke-29.*belum mengonfirmasi.*BELUM akan dihapus.*R-OLD/);
      assert.match(m.text, /Coach dq-b: .*sudah setuju.*dihapus otomatis.*R-OK/);
      assert.ok(!/R-NEW|R-FIX|R-DONE|R-GLADI|R-OWN|Rahasia/.test(m.text));
      t += 864e5; await hq.tick();                 // the newer one reaches day 28; the first two are not repeated
      assert.equal(got().length, 2);
      assert.match(got()[1].text, /R-NEW/);
      assert.ok(!/R-OLD|R-OK/.test(got()[1].text));
      t += 864e5; await hq.tick();
      assert.equal(got().length, 2);
    } finally { await clean(); }
  });

  test('hq: nothing runs before the copy; unknown functions and bad input are refused', async () => {
    await applySql(sql, HQ_SQL); await sql`delete from hq_settings`; await sql`delete from hq_coaches`;
    const hq = createHq({ sql, pure: P, fetch: network().fetch });
    assert.deepEqual(await hq.tick(), { skipped: 'belum' });
    assert.equal((await hq.handle('{"fn":"setupPusat","args":[]}')).error, 'Permintaan tidak valid.');
    assert.equal((await hq.handle('not json')).ok, false);
    assert.equal((await hq.handle(JSON.stringify({ fn: 'pusatLogin', args: ['x'] }))).error, 'PIN XNK HQ belum diatur.');
  });
  test('hq: plan payments from the panel (T-3176): sign-up coach registered, proofs listed, confirm pushes the plan, refuse needs a reason', async () => {
    const N = network(), props = seedProps();
    const { hq, call, tok, mails } = await fresh(N, props);
    await applySql(sql, fs.readFileSync(path.join(__dirname, '..', 'adapters', 'schema.sql'), 'utf8'));
    const { pgDb } = require('../adapters/signup.js');
    const ENG = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/budi';
    await sql`delete from props where tenant_id = 'budi'`;
    assert.equal(await pgDb(sql).registerHq({ slug: 'budi', exec: ENG, secret: SECRET(7), email: 'budi@contoh.id', trial: wib(10) }), true);
    // Fake engine coach: proof + decision, and its PLAN_PAY_REQ lives in the props table like on the engine.
    const req = { id: 'pp1', at: '2026-12-12T03:00:00.000Z', tier: 'pro30', name: 'Pro 30', cycle: 'bulanan', amount: 249000, status: 'menunggu', note: '', decidedAt: '' };
    await sql`insert into props (tenant_id, key, value) values ('budi', 'PLAN_PAY_REQ', ${JSON.stringify(Object.assign({ file: 'f1' }, req))})`;
    const got = { plan: null, decide: null };
    N.coaches[ENG] = { fn: (q) => {
      if (q.args[0] !== SECRET(7)) return { ok: false, error: 'Permintaan tidak valid.' };
      if (q.fn === 'hubPayProof') return { ok: true, data: { req, dataUrl: 'data:image/jpeg;base64,AAAA' } };
      if (q.fn === 'hubPayDecide') { got.decide = q.args.slice(1); req.status = q.args[2] ? 'ok' : 'tolak'; return { ok: true, data: { req } }; }
      if (q.fn === 'hubPlan') { got.plan = q.args[1]; return { ok: true, data: { plan: { clients: 1, coaches: 1 } } }; }
      if (q.fn === 'hubReadonly') return { ok: true, data: { on: !!q.args[1] } };
      return { ok: false, code: 'unknown_fn' };
    } };
    let ov = (await call('pusatOverview', tok)).data;
    const budi = ov.coaches.filter(c => c.slug === 'budi')[0];
    assert.equal(budi.source, 'signup');
    assert.equal(budi.panel, 'https://coach.xnkcoach.id/budi/');
    assert.equal(budi.plan.tier, 'pro', 'trial shows as Pro');
    assert.deepEqual(ov.payReqs.map(r => [r.slug, r.id, r.amount]), [['budi', 'pp1', 249000]]);
    assert.ok(!JSON.stringify(ov).includes(SECRET(7)));
    // Bank / QRIS reach every coach with the plan (trial included).
    const saved = await call('pusatPayInfoSave', tok, { bank: 'BCA', account: '123 456 7890', holder: 'XNK', qris: 'https://xnkcoach.id/qris.png' });
    assert.equal(saved.ok, true, saved.error);
    assert.deepEqual(got.plan, { tier: 'pro', trialUntil: wib(10), after: 'free', pay: { bank: 'BCA', account: '123 456 7890', holder: 'XNK', qris: 'https://xnkcoach.id/qris.png' } });
    assert.equal((await call('pusatPayInfoSave', tok, { account: 'abc' })).error, 'Nomor rekening hanya angka.');
    // The 5-minute tick emails the owner once per proof.
    await hq.tick(); await hq.tick();
    assert.equal(mails.filter(m => /bukti bayar paket/.test(m.subject)).length, 1);
    const proof = await call('pusatPayProof', tok, 'budi');
    assert.equal(proof.data.dataUrl, 'data:image/jpeg;base64,AAAA');
    assert.equal((await call('pusatPayDecide', tok, 'budi', 'pp1', false, '')).error, 'Tulis alasan penolakan untuk coach.');
    assert.equal((await call('pusatPayDecide', tok, 'budi', 'pp0', true)).error, 'Permintaan ini sudah diganti atau dibatalkan coach. Muat ulang.');
    const ok = await call('pusatPayDecide', tok, 'budi', 'pp1', true, '');
    assert.equal(ok.ok, true, ok.error);
    assert.deepEqual(got.decide, ['pp1', true, '']);
    const b2 = ok.data.coaches.filter(c => c.slug === 'budi')[0];
    assert.equal(b2.sub.tier, 'pro30');
    assert.equal(b2.sub.due, P.addMonths_(wib(0), 1), 'paid month starts today after the trial');
    assert.equal(b2.sub.pay.at(-1).amount, 249000);
    assert.equal(got.plan.tier, 'pro30');
    assert.equal(got.plan.trialUntil, undefined);
    assert.deepEqual(got.plan.bill, { cycle: 'bulanan', due: b2.sub.due, price: 249000 });
    await sql`update props set value = ${JSON.stringify(req)} where tenant_id = 'budi' and key = 'PLAN_PAY_REQ'`;   // what the engine coach stored
    assert.deepEqual((await call('pusatOverview', tok)).data.payReqs, []);
    // An Apps Script coach's proof comes with its daily status.
    N.coach(1, { payReq: { id: 'ppA', at: '2026-12-12T04:00:00.000Z', tier: 'starter', name: 'Starter', cycle: 'tahunan', amount: 990000, status: 'menunggu' } });
    ov = (await call('pusatCheck', tok, 'claudia')).data;
    assert.deepEqual(ov.payReqs.map(r => r.slug), ['claudia']);
    // The final copy from the old HQ keeps sign-up coaches.
    await hq.importProps(Object.assign({}, props, { PUSAT_OLD_URL: OLD }), { live: true });
    assert.equal((await sql`select count(*)::int n from hq_coaches where slug = 'budi'`)[0].n, 1);
    assert.equal((await sql`select tier from hq_subs where slug = 'budi'`)[0].tier, 'pro30');
    await sql`delete from props where tenant_id = 'budi'`;
    await sql`delete from hq_coaches where slug = 'budi'`;
  });

  test('hq: a foreign coach pays in dollars (Phase AM): cents kept, PayPal / Wise sent, dollar email, no rupiah discount', async () => {
    const N = network(), props = seedProps();
    const { hq, call, tok, mails } = await fresh(N, props);
    await applySql(sql, fs.readFileSync(path.join(__dirname, '..', 'adapters', 'schema.sql'), 'utf8'));
    const { pgDb } = require('../adapters/signup.js');
    const ENG = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/ann';
    await sql`delete from props where tenant_id = 'ann'`;
    assert.equal(await pgDb(sql).registerHq({ slug: 'ann', exec: ENG, secret: SECRET(8), email: 'ann@example.com', trial: wib(10) }), true);
    const req = { id: 'pu1', at: '2026-12-12T03:00:00.000Z', tier: 'pro30', cycle: 'bulanan', amount: 3900, cur: 'USD', status: 'menunggu', note: '', decidedAt: '' };
    await sql`insert into props (tenant_id, key, value) values ('ann', 'PLAN_PAY_REQ', ${JSON.stringify(Object.assign({ file: 'f1' }, req))})`;
    const got = { plan: null };
    N.coaches[ENG] = { fn: (q) => {
      if (q.args[0] !== SECRET(8)) return { ok: false, error: 'Permintaan tidak valid.' };
      if (q.fn === 'hubPayProof') return { ok: true, data: { req, dataUrl: 'data:image/jpeg;base64,AAAA' } };
      if (q.fn === 'hubPayDecide') { req.status = q.args[2] ? 'ok' : 'tolak'; return { ok: true, data: { req } }; }
      if (q.fn === 'hubPlan') { got.plan = q.args[1]; return { ok: true, data: { plan: { clients: 1, coaches: 1 } } }; }
      if (q.fn === 'hubReadonly') return { ok: true, data: { on: !!q.args[1] } };
      return { ok: false, code: 'unknown_fn' };
    } };
    const saved = await call('pusatPayInfoSave', tok, { bank: 'BCA', account: '1234567', holder: 'XNK', paypal: 'https://paypal.me/contoh', wise: 'pay@example.com' });
    assert.equal(saved.ok, true, saved.error);
    assert.deepEqual(got.plan.pay.usd, { paypal: 'https://paypal.me/contoh', wise: 'pay@example.com' });
    assert.equal((await call('pusatPayInfoSave', tok, { paypal: 'http://paypal.me/x' })).error, 'Link PayPal harus diawali https://.');
    assert.equal((await call('pusatPayInfoSave', tok, { account: '1234567', swift: 'BRI' })).error, 'Kode SWIFT harus 8 atau 11 huruf/angka, contoh BRINIDJA.');
    const sw = await call('pusatPayInfoSave', tok, { bank: 'BRI', account: '1234567', holder: 'XNK', swift: 'brinidja' });   // Zan 25 Dec: BRI + SWIFT
    assert.equal(sw.ok, true, sw.error);
    assert.deepEqual(got.plan.pay.usd, { paypal: '', wise: '', swift: 'BRINIDJA' });
    await hq.tick();
    assert.ok(mails.some(m => /bukti bayar paket/.test(m.subject) && /\$39/.test(m.body || m.text || '')), 'owner email shows dollars');
    const ok = await call('pusatPayDecide', tok, 'ann', 'pu1', true, '');
    assert.equal(ok.ok, true, ok.error);
    const a = ok.data.coaches.filter(c => c.slug === 'ann')[0];
    assert.equal(a.sub.price, 3900, 'price stays in cents');
    assert.equal(a.sub.pay.at(-1).amount, 3900);
    assert.deepEqual(got.plan.bill, { cycle: 'bulanan', due: a.sub.due, price: 3900, cur: 'USD' });
    assert.equal((await sql`select cur from hq_subs where slug = 'ann'`)[0].cur, 'USD');
    assert.deepEqual((await sql`select amount, cur from hq_payments where slug = 'ann'`).map(r => [Number(r.amount), r.cur]), [[3900, 'USD']]);
    await sql`delete from props where tenant_id = 'ann'`;
    await sql`delete from hq_coaches where slug = 'ann'`;
  });

  test('hq: a moved coach is asked on the engine, never on the old Apps Script copy', async () => {
    const N = network();
    const ENG = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/claudia';
    N.hub.coaches[0].moved = { app: 'https://app.xnkcoach.id/claudia/', exec: ENG };
    let t = Date.UTC(2026, 11, 13, 5, 0);
    const got = { plan: null, fns: [] };
    N.coaches[ENG] = { fn: (q) => {
      if (q.args[0] !== SECRET(1)) return { ok: false, error: 'Permintaan tidak valid.' };
      got.fns.push(q.fn);
      if (q.fn === 'hubPlan') { got.plan = q.args[1]; return { ok: true, data: { plan: { clients: 4, coaches: 1 } } }; }
      if (q.fn === 'hubReadonly') return { ok: true, data: { on: !!q.args[1] } };
      if (q.fn === 'hubPushKey') return { ok: true, data: { on: !!q.args[2], relay: 'r'.repeat(30) + '1', subs: 1 } };
      if (q.fn === 'hubStatus') return { ok: true, data: { lib: { commit: 'engine' }, triggers: { runReminderTick: 1 }, clients: { total: 7, active30d: 6 } } };
      return { ok: false, code: 'unknown_fn' };
    } };
    const props = seedProps();
    props.SUB_claudia = JSON.stringify({ plan: 'bulanan', tier: 'pro30', cycle: 'bulanan', price: 99000, due: '2026-12-12', ro: 'auto', email: '', pay: [] });
    const { hq } = await fresh(N, props, { now: () => t });
    N.calls.length = 0;
    t = Date.UTC(2026, 11, 13, 23, 5);    // 06:05 WIB, 14 Dec
    assert.ok((await hq.tick()).daily);
    assert.ok(got.fns.includes('hubStatus'));
    assert.equal(got.plan.tier, 'pro30', 'within the grace period the plan stays');
    assert.equal(got.plan.bill.due, '2026-12-12');
    assert.ok(!N.calls.some(c => c.url === EXEC(1)), 'the old copy is not called');
    assert.equal((await sql`select exec from hq_coaches where slug = 'claudia'`)[0].exec, ENG, 'the engine address is kept');
    // hub.json gone: still the engine.
    N.hub = {}; t += 86400000; N.calls.length = 0;
    assert.ok((await hq.tick()).daily);
    assert.ok(!N.calls.some(c => c.url === EXEC(1)));
  });

  test('hq: Hapus coach for a sign-up coach (T-3173): blocked at once, undo until day 30, then data, files and HQ rows go', async () => {
    const N = network(), props = seedProps();
    let t = Date.UTC(2026, 11, 13, 3, 0);   // 10:00 WIB, 13 Dec
    const got = { rebuilt: 0, purged: [], ro: [] };
    const { hq, call, tok, mails } = await fresh(N, props, { now: () => t, rebuildApp: async () => { got.rebuilt++; },
      purgeFiles: async (s) => { got.purged.push(s); return 3; } });
    await applySql(sql, fs.readFileSync(path.join(__dirname, '..', 'adapters', 'schema.sql'), 'utf8'));
    const { pgDb } = require('../adapters/signup.js');
    const ENG = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/budi';
    for (const tb of ['props', 'tenant_state', 'tenants', 'sheet_rows', 'sheet_meta']) await sql`delete from ${sql(tb)} where tenant_id = 'budi'`;
    await sql`delete from hq_coaches where slug = 'budi'`;
    await sql`insert into tenant_state (tenant_id) values ('budi')`;
    await sql`insert into props (tenant_id, key, value) values ('budi', 'BRAND_NAME', 'Budi Fit')`;
    await sql`insert into tenants (tenant_id, brand, email) values ('budi', 'Budi Fit', 'budi@contoh.id')`;
    assert.equal(await pgDb(sql).registerHq({ slug: 'budi', exec: ENG, secret: SECRET(7), email: 'budi@contoh.id', trial: '2026-12-27' }), true);
    N.coaches[ENG] = { fn: (q) => {
      if (q.args[0] !== SECRET(7)) return { ok: false, error: 'Permintaan tidak valid.' };
      if (q.fn === 'hubReadonly') { got.ro.push(q.args.slice(1)); return { ok: true, data: { on: !!q.args[1] } }; }
      if (q.fn === 'hubPlan') return { ok: true, data: { plan: { clients: 1, coaches: 1 } } };
      if (q.fn === 'hubStatus') return { ok: true, data: { triggers: ['runReminderTick'] } };
      return { ok: false, code: 'unknown_fn' };
    } };
    const blocked = async () => (await sql`select blocked from tenants where tenant_id = 'budi'`)[0].blocked;
    assert.match((await call('pusatLeave', tok, 'budi', 'bud')).error, /Ketik "budi"/);
    const r = await call('pusatLeave', tok, 'budi', 'budi');
    assert.equal(r.ok, true, r.error);
    assert.equal(r.data.kind, 'hapus');
    assert.equal(r.data.deleteOn, '2027-01-12');
    assert.equal(r.data.hub, 'ok');
    assert.equal(await blocked(), true);
    assert.equal(got.rebuilt, 1);
    assert.deepEqual(got.ro.at(-1).slice(0, 1), [true], 'read-only for good');
    assert.ok(!N.helper.some(h => h[0] === 'leave' && h[1] === 'budi'), 'no Google helper backup: the nightly copy covers it');
    let budi = (await call('pusatOverview', tok)).data.coaches.filter(c => c.slug === 'budi')[0];
    assert.equal(budi.out.kind, 'hapus');
    assert.equal(budi.out.canUndo, true);
    assert.match((await call('pusatAction', tok, 'leave-done', 'budi')).error, /dihapus otomatis pada 2027-01-12/);
    // Undo: unblocked, back in the lists.
    const u = await call('pusatAction', tok, 'leave-undo', 'budi');
    assert.equal(u.ok, true, u.error);
    assert.equal(await blocked(), false);
    assert.equal(got.rebuilt, 2);
    assert.equal(u.data.coaches.filter(c => c.slug === 'budi')[0].out, null);
    // Again, then the daily check warns 3 days before and deletes on day 30.
    assert.equal((await call('pusatLeave', tok, 'budi', 'budi')).ok, true);
    // A closed coach's server refuses every call: no daily noise about it until 3 days before the deletion.
    const open = N.coaches[ENG].fn;
    N.coaches[ENG].fn = () => ({ ok: false, error: 'Akun coach ini sudah ditutup.' });
    t = Date.UTC(2027, 0, 5, 0, 0);
    const n0 = mails.length;
    assert.ok((await hq.tick()).daily, 'the daily check ran');
    assert.ok(!mails.slice(n0).some(m => /budi/.test(m.text)));
    N.coaches[ENG].fn = open;
    t = Date.UTC(2027, 0, 9, 0, 0);   // 07:00 WIB, 9 Jan (3 days left)
    await hq.tick();
    assert.ok(mails.some(m => /perlu dicek/.test(m.subject) && /budi: .*Data coach dihapus permanen pada 2027-01-12/.test(m.text)));
    assert.equal(got.purged.length, 0);
    t = Date.UTC(2027, 0, 12, 0, 0);  // 07:00 WIB, 12 Jan
    await hq.tick();
    assert.deepEqual(got.purged, ['budi']);
    for (const tb of ['props', 'tenant_state', 'tenants']) assert.equal((await sql`select count(*)::int n from ${sql(tb)} where tenant_id = 'budi'`)[0].n, 0, tb);
    assert.equal((await sql`select count(*)::int n from hq_coaches where slug = 'budi'`)[0].n, 0);
    assert.equal((await sql`select count(*)::int n from hq_subs where slug = 'budi'`)[0].n, 0);
    assert.ok(mails.some(m => /budi: .*Data coach dihapus permanen hari ini \(3 berkas\)/.test(m.text)));
    assert.equal(got.rebuilt, 4);
    const tok2 = (await call('pusatLogin', 'pin-rahasia-1')).data.token;   // a month later: new session
    const last = await call('pusatOverview', tok2);
    assert.equal(last.ok, true, last.error);
    assert.ok(!last.data.coaches.some(c => c.slug === 'budi'));
  });
}
