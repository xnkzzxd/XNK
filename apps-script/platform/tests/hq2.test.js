'use strict';
// New XNK HQ, wave 1 (adapters/hq2.js, docs/platform/HQ2.md). Pure rules always; the server on Postgres (XNK_PG_URL,
// like CI) in its own schema, so it never races tests/hq.test.js. The old HQ (adapters/hq.js) runs for real next to it:
// it sends the plan and read-only state to fake engine coaches, so the tests see exactly what a coach would receive.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createHq, pure } = require('../adapters/hq.js');
const { createHq2, rules, INACTIVE_NOTE, USE_FEATURES } = require('../adapters/hq2.js');
const { createHealth, errorsJumped, dailyLate, serverFile } = require('../adapters/health.js');
const U = require('../adapters/usage.js');
const { exportDone } = require('../adapters/move.js');
const { applySql } = require('./pg-schema.js');

const PUSAT = fs.readFileSync(path.join(__dirname, '..', '..', 'xnk-pusat', 'src', 'Pusat.gs'), 'utf8');
const SCHEMA = fs.readFileSync(path.join(__dirname, '..', 'adapters', 'schema.sql'), 'utf8');
const HQ_SQL = fs.readFileSync(path.join(__dirname, '..', 'adapters', 'hq.sql'), 'utf8');
const P = pure(PUSAT);
const R = rules(P);
const ENG = s => 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/' + s;
const SECRET = n => String(n).repeat(40);
const T0 = Date.UTC(2026, 11, 16, 3, 0);   // 10:00 WIB, Wed 16 Dec 2026
const day = (t, d) => new Date(t + 7 * 3600e3 + (d || 0) * 864e5).toISOString().slice(0, 10);

// ── Pure rules ────────────────────────────────────────────────────────────────────────────────────────────────────

const ctx = (x) => Object.assign({ today: '2026-12-16', perks: {}, uses: [], plan: {}, inactive: false,
  sub: { tier: 'pro', cycle: 'bulanan', plan: 'bulanan', price: 399000, due: '2027-01-10', ro: 'auto', pay: [] } }, x);

test('rules: coach discount first, then the promo code on what is left; never below Rp 0', () => {
  const perks = { discount: { id: 1, discKind: 'pct', discValue: 20, bills: 2 } };
  const uses = [{ id: 5, code: 'HEMAT', kind: 'rp', value: 50000, bills: null, plans: [] }];
  const b = R.bill(ctx({ perks, uses }), 399000);
  assert.deepEqual([b.normal, b.price, b.src], [399000, 269200, 'perk:1,code:5']);   // 399000 − 79800 = 319200 − 50000
  assert.deepEqual(b.parts.map(p => p.cut), [79800, 50000]);
  assert.equal(R.bill(ctx({ uses: [{ id: 6, code: 'X', kind: 'rp', value: 500000, bills: null, plans: [] }] }), 399000).price, 0);
  assert.equal(R.bill(ctx({ perks: { discount: { id: 2, discKind: 'pct', discValue: 100, bills: null } } }), 399000).price, 0);
  // Two bills used the discount → it no longer applies; the code (every bill) still does.
  const pay = [{ kind: 'langganan', disc: 'perk:1,code:5' }, { kind: 'langganan', disc: 'perk:1,code:5' }];
  const c = ctx({ perks, uses }); c.sub.pay = pay;
  assert.deepEqual([R.bill(c, 399000).price, R.bill(c, 399000).src], [349000, 'code:5']);
  // A code for other plans, and a free-months code, never cut a bill.
  assert.equal(R.bill(ctx({ uses: [{ id: 7, code: 'S', kind: 'pct', value: 50, bills: null, plans: ['starter'] }] }), 399000).price, 399000);
  assert.equal(R.bill(ctx({ uses: [{ id: 8, code: 'M', kind: 'months', value: 1, bills: null, plans: [] }] }), 399000).price, 399000);
});

test('rules: free access, custom plan and nonaktif decide what the coach gets', () => {
  const free = { free: { id: 3, tier: 'studio', until: '2027-03-15', after: 'bill' } };
  const s = { tier: 'pro30', cycle: 'bulanan', plan: 'bulanan', price: 249000, due: '2027-03-16', ro: 'auto', pay: [] };
  const w = R.planOverride(ctx({ perks: free, sub: s, pay: { bank: 'BRI', account: '123', holder: 'X' } }));
  assert.deepEqual([w.tier, w.trialUntil, w.after, w.bill.due, w.bill.price, w.pay.bank], ['studio', '2027-03-15', 'pro30', '2027-03-16', 249000, 'BRI']);
  assert.equal(R.quietBill(ctx({ perks: free, sub: s })), false, 'the bill after free access is announced (H-7, H-1)');
  assert.equal(R.quietBill(ctx({ perks: free, sub: Object.assign({}, s, { due: '2027-02-01' }) })), true, 'no due-day email while free access covers it');
  assert.deepEqual(R.roOverride(ctx({ perks: free, sub: Object.assign({}, s, { due: '2026-11-01' }) })), { on: false, note: '', left: false });
  assert.equal(R.planOverride(ctx({ perks: { free: { id: 4, tier: 'pro', until: '2026-12-15', after: 'free' } } })), null, 'ended yesterday');
  const forever = R.planOverride(ctx({ perks: { free: { id: 4, tier: 'pro', until: '', after: 'free' } } }));
  assert.deepEqual([forever.tier, forever.trialUntil], ['pro', undefined]);
  // Custom plan: base tier by coach count, own features and limits, its own price on the bill.
  const custom = { name: 'Gym Andi', clients: 50, coaches: 3, price: 500000, features: ['finance', 'financeBasic', 'classes'] };
  const cw = R.planOverride(ctx({ plan: { custom }, sub: { tier: 'lain', cycle: 'bulanan', plan: 'bulanan', price: 500000, due: '2027-01-01', ro: 'auto', pay: [] } }));
  assert.deepEqual(cw, { tier: 'studio', features: ['finance', 'financeBasic', 'classes'], limits: { clients: 50, coaches: 3 }, custom: { name: 'Gym Andi' }, bill: { cycle: 'bulanan', due: '2027-01-01', price: 500000 } });
  const lapsed = R.planOverride(ctx({ plan: { custom }, sub: { tier: 'lain', cycle: 'bulanan', plan: 'bulanan', price: 500000, due: '2026-11-01', ro: 'auto', pay: [] } }));
  assert.equal(lapsed.tier, 'free', 'past grace = Free, like every plan');
  assert.deepEqual(R.roOverride(ctx({ inactive: true })), { on: true, note: INACTIVE_NOTE, left: false, panel: true });
  assert.equal(R.roOverride(ctx({})), null);
});

test('health rules: error jump, late daily job, stopped clock, what counts as a server change, last export part', () => {
  assert.equal(errorsJumped(12, 12), true);
  assert.equal(errorsJumped(9, 9), false, 'too few');
  assert.equal(errorsJumped(12, 12 + 23 * 5), false, 'a steady 5 an hour is not a jump from 12');
  assert.equal(dailyLate('2026-12-16', T0), false);
  assert.equal(dailyLate('2026-12-15', T0), true, '10:00: today has not run');
  assert.equal(dailyLate('2026-12-15', T0 - 5 * 3600e3), false, '05:00: not due yet');
  assert.equal(dailyLate('', T0), false, 'never ran = nothing to compare');
  assert.deepEqual(U.clockState({ start: T0 - 40 * 60e3, end: T0 - 21 * 60e3 }, T0, 20), { last: T0 - 21 * 60e3, stopped: true });
  assert.equal(U.clockState({ end: T0 - 19 * 60e3 }, T0, 20).stopped, false);
  assert.equal(U.clockState(null, T0, 20).stopped, false, 'a new database has no clock yet');
  assert.equal(serverFile('apps-script/pt-scheduler/src/Kode.gs'), true);
  assert.equal(serverFile('apps-script/platform/worker/index.ts'), true);
  assert.equal(serverFile('docs/README.md'), false);
  const snap = { sheets: { A: [[1]], B: [[1]], Kosong: [] } };
  assert.equal(exportDone(snap, { sheet: 'B' }, { next: 0 }), true);
  assert.equal(exportDone(snap, { sheet: 'B' }, { next: 500 }), false, 'more rows to come');
  assert.equal(exportDone(snap, { sheet: 'A' }, { next: 0 }), false, 'more sheets to come');
  assert.equal(exportDone(snap, null, null), false, 'only the list was asked');
});

test('chat: numbers, built-in templates (tone, known fields) and the counted names', () => {
  const H = require('../adapters/hq2.js');
  assert.deepEqual(['0812-3456-7890', '+62 812 3456 7890', '81234567890', '+44 7700 900123', '12', ''].map(H.waDigits), ['6281234567890', '6281234567890', '6281234567890', '447700900123', '', '']);
  for (const b of H.CHAT_BITS) assert.ok(!/\b(nggak|udah|banget|Anda|kamu|jangan)\b/i.test(b.text), b.key);
  for (const t of H.CHAT_TPL) {
    assert.match(t.text, /^Halo Coach \{nama\}, saya Zan dari XNK\./);
    assert.ok(!/\b(nggak|udah|banget|Anda|kamu|jangan)\b/i.test(t.text), t.key);
    for (const f of t.text.match(/\{[^}]*\}/g)) assert.ok(H.CHAT_FIELDS.includes(f.slice(1, -1)), f);
  }
  const admins = U.adminNames(require('fs').readFileSync(require('path').join(__dirname, '../../pt-scheduler/src/Api.gs'), 'utf8'));
  assert.ok(admins.size > 150 && admins.has('getAdminBootstrap') && !admins.has('getPortalBootstrap'));
  assert.deepEqual(['getAdminBootstrap', 'getNotifCenter', 'getPortalBootstrap', 'getPriceListPublic', ''].map(f => U.useName(f, admins)), ['getAdminBootstrap', '', '~klien', '', '']);
});

// ── Server on Postgres ────────────────────────────────────────────────────────────────────────────────────────────

const { createPay, qrisRead, qrisAmount, pickAmount, crc16 } = require('../adapters/hq-pay.js');
// A made-up static QRIS (nobody's real one): tag + length + value, then the checksum.
const QT = (t, v) => t + String(v.length).padStart(2, '0') + v;
const QRIS = (() => { const b = QT('00', '01') + QT('01', '11') + QT('26', QT('00', 'ID.CONTOH.WWW') + QT('01', '936000000000000001')) + QT('52', '7999') + QT('53', '360') + QT('58', 'ID') + QT('59', 'TOKO CONTOH') + QT('60', 'KOTA') + '6304'; return b + crc16(b); })();

test('QRIS: the amount is written in and the checksum is right; anything else is refused (T-4207)', () => {
  assert.equal(crc16('123456789'), '29B1', 'CRC16-CCITT check value');
  const q = qrisAmount(QRIS, 248963), tags = {};
  for (let i = 0; i < q.length;) { const n = Number(q.slice(i + 2, i + 4)); tags[q.slice(i, i + 2)] = q.slice(i + 4, i + 4 + n); i += 4 + n; }
  assert.deepEqual([tags['01'], tags['54'], tags['59'], tags['63']], ['12', '248963', 'TOKO CONTOH', crc16(q.slice(0, -4))]);
  assert.ok(q.indexOf('5303360' + '5406248963' + '5802ID') > 0, 'tags stay in order');
  assert.equal(qrisRead(QRIS + '\n').merchant, 'TOKO CONTOH');
  for (const x of ['', 'halo', QRIS.slice(0, -1) + 'X', QRIS.slice(5), q, null]) assert.throws(() => qrisRead(x));
  assert.throws(() => qrisAmount(QRIS, 1.5));
});
test('amounts: 1 to 499 below the price, never one that is taken, none left = 0', () => {
  const all = Array.from({ length: 499 }, (_, i) => 249000 - 1 - i);
  assert.equal(pickAmount(249000, [], () => 0), 248999);
  assert.equal(pickAmount(249000, [], () => 0.9999), 248501);
  assert.equal(pickAmount(249000, all.filter(x => x !== 248700).map(String), () => 0.5), 248700);
  assert.equal(pickAmount(249000, all, Math.random), 0);
});
const PG = process.env.XNK_PG_URL;
if (!PG) test('hq2 on postgres: skipped without XNK_PG_URL', () => {});
else {
  const postgres = require('postgres');
  const SCH = 'hq2t';
  const sql = postgres(PG, { max: 3, onnotice: () => {}, connection: { search_path: SCH } });
  test.after(() => sql.end());

  async function setup(opts) {
    opts = opts || {};
    await sql.unsafe('create schema if not exists ' + SCH);
    await applySql(sql, 'set search_path to ' + SCH + ';\n' + SCHEMA + '\n' + HQ_SQL);
    for (const t of ['hq_pay_in', 'hq_pay_orders', 'hq_chat_templates', 'hq_notes', 'hq_use', 'hq_log', 'hq_banners', 'hq_referrals', 'hq_code_uses', 'hq_codes', 'hq_perks', 'hq_history', 'hq_payments', 'hq_plans', 'hq_subs', 'hq_coaches', 'hq_settings', 'props', 'tenant_state', 'tenants', 'sheet_meta', 'sheet_rows', 'usage_daily', 'usage_errors', 'usage_state']) {
      await sql.unsafe('delete from ' + SCH + '.' + t);
    }
    let t = opts.now || T0;
    const clock = { now: () => t, set: (x) => { t = x; } };
    const mails = [], got = {};
    const coach = (slug, n) => {
      got[slug] = { plan: [], ro: [] };
      return { slug, exec: ENG(slug), secret: SECRET(n) };
    };
    const C = [coach('budi', 1), coach('ani', 2), coach('cici', 3)];
    const fetch = async (url, init) => {
      init = init || {};
      const c = C.filter(x => x.exec === url)[0];
      let body = { ok: false, code: 'unknown_fn' }, status = c ? 200 : 404;
      if (c && init.method === 'POST') {
        const q = JSON.parse(init.body);
        if (q.args[0] !== c.secret) body = { ok: false, error: 'Permintaan tidak valid.' };
        else if (q.fn === 'hubPlan') { got[c.slug].plan.push(q.args[1]); body = { ok: true, data: { plan: { clients: { used: 3, max: 30 }, coaches: { used: 1, max: 1 } } } }; }
        else if (q.fn === 'hubReadonly') { got[c.slug].ro.push(q.args.slice(1)); body = { ok: true, data: { on: q.args[1] === true } }; }
      }
      const text = JSON.stringify(body);
      return { status, ok: status === 200, headers: { get: () => null }, text: async () => text };
    };
    const send = async (m) => { mails.push(m); return 'ok'; };
    const legacy = createHq({ sql, pure: P, fetch, mail: { send }, ownerEmail: 'pemilik@contoh.id', now: clock.now, rules: R });
    const pin = await legacy.hashSecret('pin-rahasia-1');
    await sql`insert into hq_settings (key, value) values ('SESSION_SECRET', ${sql.json('s'.repeat(64))}), ('PIN_HASH', ${sql.json(pin)}), ('LIVE', ${sql.json('1')}),
      ('PAY_INFO', ${sql.json({ bank: 'BRI', account: '0123 4567', holder: 'XNK' })})`;
    for (const [i, c] of C.entries()) {
      await sql`insert into hq_coaches (slug, exec, secret, source, registered_at) values (${c.slug}, ${c.exec}, ${c.secret}, 'signup', ${new Date(t - (20 - i) * 864e5)})`;
      await sql`insert into tenants (tenant_id, brand, email, created_at) values (${c.slug}, ${c.slug[0].toUpperCase() + c.slug.slice(1)}, ${c.slug + '@contoh.id'}, ${new Date(t - (20 - i) * 864e5)})`;
      await sql`insert into tenant_state (tenant_id, version, updated_at) values (${c.slug}, 5, ${new Date(t - i * 864e5)})`;
      await sql`insert into sheet_meta (tenant_id, sheet, version, n_rows) values (${c.slug}, 'MemberData', 1, ${4 + i})`;
      await sql`insert into props (tenant_id, key, value) values (${c.slug}, 'ADMIN_PIN', '111111')`;
    }
    // budi: Pro Unlimited monthly; ani: Free on a trial; cici: Pro 30 monthly due in 5 days.
    await sql`insert into hq_subs (slug, tier, cycle, price, due, email) values ('budi', 'pro', 'bulanan', 399000, ${day(t, 25)}, 'budi@contoh.id')`;
    await sql`insert into hq_subs (slug, tier, cycle, price, due, email, trial) values ('ani', 'free', 'bulanan', 0, '', 'ani@contoh.id', ${day(t, 5)})`;
    await sql`insert into hq_subs (slug, tier, cycle, price, due, email) values ('cici', 'pro30', 'bulanan', 249000, ${day(t, 5)}, 'cici@contoh.id')`;
    const added = [];
    const healthOf = (x) => createHealth(Object.assign({ sql, usage: U, mail: { send }, ownerEmail: 'pemilik@contoh.id', now: clock.now }, x));
    const health = opts.health ? healthOf(opts.health) : null;
    const hq2 = createHq2({ sql, pure: P, legacy, mail: { send }, now: clock.now, health, createPay, ownerEmail: 'pemilik@contoh.id',
      addCoach: async (f) => { added.push(f); await sql`insert into hq_coaches (slug, exec, secret, source) values (${f.slug}, ${ENG(f.slug)}, ${SECRET(9)}, 'signup')`;
        await sql`insert into hq_subs (slug, tier, email, trial) values (${f.slug}, 'free', ${f.email}, ${day(t, 14)})`; C.push(coach(f.slug, 9)); return { slug: f.slug, pin: '482915' }; },
      measure: async () => ({ nums: { db: 200 * 1024 * 1024, storage: 10, calls: 1000, egress: 5 }, coaches: [] }), limits: { db: 500 * 1024 * 1024, storage: 1024, calls: 500000, egress: 100 } });
    const tok = (await legacy.handle(JSON.stringify({ fn: 'pusatLogin', args: ['pin-rahasia-1'] }))).data.token;
    const call = async (fn, ...args) => {
      const fresh = (await legacy.handle(JSON.stringify({ fn: 'pusatLogin', args: ['pin-rahasia-1'] }))).data.token;   // the clock moves in tests
      const r = await hq2.handle(JSON.stringify({ fn, args: [fresh].concat(args) }));
      if (!r.ok) throw new Error(r.error);
      return r.data;
    };
    return { hq2, legacy, call, tok, mails, got, clock, added, health, healthOf };
  }

  /** n completed sessions (made-up ids) on the day of ms. */
  const sessions = async (slug, n, ms, from) => { for (let i = 0; i < n; i++) await sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values (${slug}, 'Schedules', ${(from || 2) + i}, ${sql.json(['s' + i, 'm1', 'Rahasia Nama', '0812', new Date(ms - 36e5).toISOString(), '', '', 'completed'])})`; };
  const clients = async (slug, n, dmy) => {
    await sql`update sheet_meta set n_rows = ${n + 1} where tenant_id = ${slug} and sheet = 'MemberData'`;
    for (let i = 0; i < n; i++) await sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values (${slug}, 'MemberData', ${i + 2}, ${sql.json(['m' + i, 'Rahasia Nama', '0812', '', dmy])}) on conflict do nothing`;
  };

  test('Hari ini: one line per coach, most important first; steps, Nanti, the week and the summary (T-4200)', async () => {
    const H = require('../adapters/hq2.js');
    assert.deepEqual([[0, 0], [2, 9], [3, 3], [9, 2], [0, 1]].map(x => H.stepOf({ clients: x[0], sessions: x[1] })), ['daftar', 'klien', 'mulai', 'klien', 'klien']);
    assert.equal(H.stepOf({ paying: true, clients: 0, sessions: 0 }), 'bayar');
    const { call, clock } = await setup(), DAY = 864e5, T = clock.now();
    const list = async () => (await call('hqHome')).todo.map(t => t.kind + ':' + t.slug + (t.more ? '+' + t.more : ''));
    await clients('ani', 3, '31/2/2026'); await clients('budi', 2, '1/12/2026'); await clients('cici', 0);
    await sessions('ani', 3, T); await sessions('ani', 2, T - 8 * DAY, 10);
    assert.deepEqual(await list(), ['siap:ani', 'kosong:cici+1', 'sesi:budi'], 'cici also has a bill within a week');
    let h = await call('hqHome');
    assert.match(h.todo[0].why, /^3 klien, 5 sesi · trial sampai \d+ \w+\. Siap bayar$/);
    assert.deepEqual(h.path, { daftar: 0, klien: 0, mulai: 1, bayar: 2 });
    assert.deepEqual([h.week.sessions, h.week.before, h.week.first.slug], [3, 2, 'ani']);
    assert.ok(!/Rahasia|0812|"m1"/.test(JSON.stringify([h, await call('hqCoach', 'ani'), await call('hqCoaches')])), 'no client data');
    const c = await call('hqCoach', 'ani');
    assert.deepEqual([c.next.kind, c.path.step, c.path.week, c.path.before, c.sum[0]], ['siap', 'mulai', 3, 2, '3 sesi dalam 7 hari, naik dari 2.']);
    // Nanti: that line rests a week; something more important still shows.
    await call('hqLater', 'ani', 'siap');
    assert.deepEqual(await list(), ['kosong:cici+1', 'sesi:budi']);
    assert.equal((await call('hqCoach', 'ani')).next.kind, 'siap', 'the coach page still says it');
    await sql`insert into props (tenant_id, key, value) values ('ani', 'PLAN_PAY_REQ', ${JSON.stringify({ id: 'r1', status: 'menunggu', tier: 'pro30', cycle: 'bulanan', amount: 249000, at: new Date(T).toISOString() })})`;
    assert.equal((await list())[0], 'bukti:ani');
    await assert.rejects(call('hqLater', 'ani', 'bukti'), /tidak bisa ditunda/);
    await sql`delete from props where key = 'PLAN_PAY_REQ'`;
    clock.set(T + 7 * DAY);
    assert.ok((await list())[0].startsWith('telat:cici'));
    assert.ok((await list()).some(x => x.startsWith('siap:ani')), 'back after a week');
    // A chat rests the soft lines, never a late bill.
    await call('hqChatLog', 'ani', 'Siap bayar'); await call('hqChatLog', 'cici', 'Telat bayar');
    const l = await list(); assert.ok(l[0].startsWith('telat:cici')); assert.ok(!l.some(x => x.includes('ani')));
    // The owner's own account is not a customer.
    await sql`update hq_coaches set slug = 'xnk' where slug = 'budi'`;
    h = await call('hqHome');
    assert.ok(!h.todo.some(t => t.slug === 'xnk')); assert.equal(h.path.bayar, 1);
  });

  test('hq2 login: 90 days from the last visit; "Keluar di semua perangkat" ends every login', async () => {
    const { hq2, legacy, clock } = await setup();
    const login = async () => (await legacy.handle(JSON.stringify({ fn: 'pusatLogin', args: ['pin-rahasia-1'] }))).data.token;
    const ask = (fn, tok) => hq2.handle(JSON.stringify({ fn, args: [tok] }));
    const t0 = clock.now(), a = await login();
    assert.equal((await ask('hqHome', a)).token, undefined);
    clock.set(t0 + 89 * 864e5);
    const b = (await ask('hqHome', a)).token;
    assert.ok(b && b !== a);
    clock.set(t0 + 91 * 864e5);
    const gone = await ask('hqHome', a); assert.deepEqual([gone.ok, gone.auth, gone.token], [false, true, undefined]);
    assert.ok((await ask('hqHome', b)).ok);
    assert.equal((await ask('hqLogoutAll', 'x')).auth, true);
    assert.ok((await ask('hqHome', b)).ok, 'a bad token changes nothing');
    const out = await ask('hqLogoutAll', b); assert.deepEqual([out.ok, out.token], [true, undefined]);
    assert.equal((await ask('hqHome', b)).auth, true);
    assert.ok((await ask('hqHome', await login())).ok, 'the PIN still opens it');
  });

  test('chat: contact from the coach profile, templates change, reset, add and delete, log, last use', async () => {
    const { call, clock } = await setup();
    await sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values
      ('budi', 'Coaches', 1, ${sql.json(['ID', 'Nama Coach', 'No WA', 'Status Aktif'])}), ('budi', 'Coaches', 2, ${sql.json(['a', 'Coach Lama', '0811111111', false])}),
      ('budi', 'Coaches', 3, ${sql.json(['b', 'Coach Tono', '0822222222', true])}), ('budi', 'Coaches', 4, ${sql.json(['c', 'Budi Raharjo', '0812-3456-7890', true])})`;
    await sql`insert into props (tenant_id, key, value) values ('budi', 'COACH_SELF_ID', 'c'), ('budi', 'SITE_URL', 'https://coachbudi.id')`;
    await sql`update tenants set wa = '+44 7700 900123' where tenant_id = 'ani'`;
    let d = await call('hqCoaches');
    const by = s => d.coaches.find(c => c.slug === s);
    assert.deepEqual(by('budi').chat, { name: 'Budi Raharjo', wa: '6281234567890', url: 'https://coachbudi.id' });
    assert.deepEqual(by('ani').chat, { name: '', wa: '447700900123', url: 'https://coach.xnkcoach.id/ani/' });
    assert.equal(by('cici').chat.wa, '');
    assert.equal(by('budi').last, '', 'a background write is not use');
    assert.equal(d.chat.length, 9);

    await U.useSeen(sql, 'budi', 'getAdminBootstrap', new Date(clock.now()));
    await U.useSeen(sql, 'budi', 'getAdminBootstrap', new Date(clock.now() + 1000));
    await U.useSeen(sql, 'cici', '~klien', new Date(clock.now()));
    await U.useSeen(sql, 'demo-x', 'getAdminBootstrap', new Date(clock.now()));   // not in HQ: ignored
    assert.deepEqual((await sql`select slug, fn, n from hq_use order by slug`).map(r => [r.slug, r.fn, r.n]), [['budi', 'getAdminBootstrap', 2], ['cici', '~klien', 1]]);
    d = await call('hqCoaches');
    assert.equal(by('budi').last, new Date(clock.now() + 1000).toISOString());
    assert.equal(by('cici').last, '', 'client use is not the coach');

    let c = (await call('hqChatSave', { key: 'halo', name: 'Halo', text: 'Hai {nama}' })).chat;
    assert.deepEqual([c[0].text, c[0].changed], ['Hai {nama}', true]);
    c = (await call('hqChatDelete', 'halo')).chat;
    assert.match(c[0].text, /bergabung/); assert.ok(!c[0].changed);
    c = (await call('hqChatSave', { name: 'Lebaran', text: 'Halo {nama}\nLibur ya' })).chat;
    assert.equal(c.length, 10); assert.ok(c[9].own); assert.equal(c[9].text, 'Halo {nama}\nLibur ya');
    assert.equal((await call('hqChatDelete', c[9].key)).chat.length, 9);
    await assert.rejects(call('hqChatSave', { name: 'X', text: 'Hai {nomor}' }), /tidak dikenal/);
    await assert.rejects(call('hqChatSave', { key: 'xzz', name: 'X', text: 'Hai' }), /tidak ditemukan/);

    await call('hqChatLog', 'budi', 'Jatuh tempo');
    assert.equal((await call('hqCoach', 'budi')).log[0].what, 'Chat WhatsApp: Jatuh tempo');
  });

  test('follow-up: notes with a day, no client, quiet coaches, rest after a chat', async () => {
    const { call, clock } = await setup();
    for (const s of ['budi', 'ani']) await sessions(s, 1, clock.now());   // past the "no session yet" line
    await sql`update hq_subs set due = ${day(clock.now(), 90)} where slug = 'cici'`;
    await sql`update sheet_meta set n_rows = 2 where tenant_id = 'ani'`;   // not full on Free
    const DAY = 864e5, kinds = async () => (await call('hqHome')).todo.filter(t => ['ikuti', 'sepi', 'kosong'].includes(t.kind)).map(t => t.kind + ':' + t.slug).sort();
    assert.deepEqual(await kinds(), [], 'nothing counted yet: nobody is called quiet');
    await U.useSeen(sql, 'budi', 'getAdminBootstrap', new Date(clock.now()));
    await sql`update sheet_meta set n_rows = 1 where tenant_id = 'cici'`;
    assert.deepEqual(await kinds(), ['kosong:cici']);

    let c = (await call('hqNoteSave', 'budi', { text: 'Telepon lagi', follow: day(clock.now(), 1) })).coach;
    assert.deepEqual([c.notes[0].text, c.notes[0].done], ['Telepon lagi', false]);
    const id = c.notes[0].id;
    assert.deepEqual(await kinds(), ['kosong:cici'], 'not yet');
    await assert.rejects(call('hqNoteSave', 'budi', { text: ' ' }), /Isi catatan/);
    await assert.rejects(call('hqNoteSave', 'budi', { text: 'x', follow: '2026-99-01' }), /tidak valid/);
    await assert.rejects(call('hqNoteSave', 'ani', { id, text: 'x' }), /tidak ditemukan/);

    clock.set(clock.now() + 2 * DAY);
    assert.ok((await call('hqHome')).todo.some(t => t.kind === 'trial' && t.slug === 'ani'), 'trial: 3 days left');
    clock.set(clock.now() + 6 * DAY);
    assert.deepEqual(await kinds(), ['ikuti:budi', 'kosong:cici', 'sepi:ani'], 'an open follow-up stands for the quiet row');
    await call('hqNoteDone', 'budi', id);
    assert.deepEqual(await kinds(), ['kosong:cici', 'sepi:ani', 'sepi:budi']);
    await sql`insert into hq_log (at, slug, what, by, notified) values (${new Date(clock.now())}, 'budi', 'Chat WhatsApp: Lama tidak aktif', 'owner', false)`;
    assert.deepEqual(await kinds(), ['kosong:cici', 'sepi:ani'], 'just contacted: rests a week');
    clock.set(clock.now() + 8 * DAY);
    assert.ok((await kinds()).includes('sepi:budi'));
    c = (await call('hqNoteDelete', 'budi', id)).coach;
    assert.equal(c.notes.length, 0);
  });

  test('hq2: list, detail, home, money and system read the tables; bad token and unknown functions are refused', async () => {
    const { hq2, call, tok } = await setup();
    const list = (await call('hqCoaches')).coaches;
    assert.deepEqual(list.map(c => [c.slug, c.tag, c.plan]), [['budi', 'aktif', 'Pro Unlimited'], ['ani', 'trial', 'Pro trial'], ['cici', 'aktif', 'Pro 30']]);
    assert.deepEqual(list[0].clients, { used: 3, max: 0 });   // MemberData rows minus the header until the coach answers a plan push
    assert.equal(list[0].name, 'Budi');
    const home = await call('hqHome');
    assert.deepEqual([home.counts.bayar, home.counts.trial, home.counts.all], [2, 1, 3]);
    assert.deepEqual(home.todo.map(x => x.kind + ':' + x.slug).sort(), ['sesi:ani', 'sesi:budi', 'sesi:cici'], 'one line per coach; a trial shows from 3 days before its end');
    assert.equal(home.money.next30, 399000 + 249000);
    assert.deepEqual(home.growth.weeks.reduce((a, b) => a + b, 0), 3);
    assert.equal(home.capacity[0].pct, 40);
    const sys = await call('hqSystem');
    assert.equal(sys.payInfo.bank, 'BRI');
    assert.ok(!JSON.stringify([list, home, sys]).includes(SECRET(1)), 'coach secrets never reach the page');
    assert.equal((await hq2.handle(JSON.stringify({ fn: 'hqHome', args: ['1.x'] }))).auth, true);
    assert.equal((await hq2.handle(JSON.stringify({ fn: 'pusatOverview', args: [tok] }))).error, 'Permintaan tidak valid.');
    assert.equal(hq2.owns('hqHome'), true);
    assert.equal(hq2.owns('pusatLogin'), false);
  });

  test('hq2: custom plan goes to the coach and the log; tell-the-coach switch emails the coach', async () => {
    const { call, got, mails } = await setup();
    const custom = { name: 'Gym Budi', clients: 60, coaches: 2, price: 550000, features: ['finance', 'nutrition', 'classes'] };
    const r = await call('hqPlanSave', 'budi', { tier: 'custom', cycle: 'bulanan', custom }, true);
    assert.equal(r.coach.plan, 'Gym Budi');
    assert.deepEqual([r.coach.tier, r.coach.price, r.notified], ['lain', 550000, true]);
    const sent = got.budi.plan.at(-1);
    assert.deepEqual([sent.tier, sent.limits, sent.features.sort(), sent.bill.price], ['studio', { clients: 60, coaches: 2 }, ['classes', 'finance', 'financeBasic', 'nutrition'], 550000]);
    assert.ok(mails.some(m => m.to === 'budi@contoh.id' && /paket Anda diubah/.test(m.subject)));
    assert.deepEqual(r.coach.log.map(l => [l.what.slice(0, 15), l.notified]), [['Paket: Gym Budi', true]]);
    // Back to a normal plan: custom gone, price from the table, not told.
    const n = await call('hqPlanSave', 'budi', { tier: 'pro30', cycle: 'tahunan' }, false);
    assert.deepEqual([n.coach.tier, n.coach.price, n.coach.custom, n.notified], ['pro30', 2490000, null, false]);
    assert.equal(got.budi.plan.at(-1).tier, 'pro30');
    await assert.rejects(call('hqPlanSave', 'budi', { tier: 'custom', custom: { name: '' } }), /nama paket custom/);
    await assert.rejects(call('hqPlanSave', 'zz', { tier: 'pro' }), /tidak terdaftar/);
  });

  test('hq2: discount and promo code stack on the bill and the payment; used-up discount ends on the daily tick', async () => {
    const { call, got, hq2, clock } = await setup();
    await call('hqDiscSave', 'budi', { kind: 'pct', value: 20, bills: 2 }, false);
    await call('hqCodeSave', { code: 'hemat50', kind: 'rp', value: 50000, maxUses: 1, plans: ['pro'] });
    const a = await call('hqCodeApply', 'budi', 'HEMAT50', false);
    assert.deepEqual([a.coach.bill, a.coach.billParts.map(p => p.cut)], [269200, [79800, 50000]]);
    assert.equal(got.budi.plan.at(-1).bill.price, 269200, 'the coach panel shows the price to pay');
    await assert.rejects(call('hqCodeApply', 'cici', 'HEMAT50'), /habis dipakai/);
    const q = await call('hqQuote', 'cici', 'pro', 'bulanan', '');
    assert.equal(q.price, 399000);
    // Payment without an amount = the bill after both cuts, and the bill records what it used.
    const p1 = await call('hqPaySave', 'budi', { method: 'qris' }, false);
    assert.deepEqual([p1.coach.pays[0].amount, p1.coach.pays[0].method], [269200, 'qris']);
    await call('hqPaySave', 'budi', {}, false);
    const after = await call('hqCoach', 'budi');
    assert.deepEqual([after.bill, after.discount.left], [349000, 0]);
    clock.set(T0 + 864e5);
    const t = await hq2.tick({ force: true });
    assert.deepEqual(t.ended, [{ slug: 'budi', kind: 'discount' }]);
    assert.equal((await call('hqCoach', 'budi')).discount, null);
    // Codes: once per coach, plan list, end date, and a used code is turned off instead of deleted.
    await call('hqCodeSave', { code: 'BULAN1', kind: 'months', value: 1 });
    const before = (await call('hqCoach', 'cici')).due;
    const m = await call('hqCodeApply', 'cici', 'BULAN1');
    assert.equal(m.coach.due, P.addMonths_(before, 1));
    await assert.rejects(call('hqCodeApply', 'cici', 'BULAN1'), /sudah pernah dipakai/);
    await assert.rejects(call('hqCodeApply', 'ani', 'BULAN1'), /hanya untuk paket berbayar/);
    const d = await call('hqCodeDelete', 'BULAN1');
    assert.match(d.notice, /dimatikan/);
    assert.equal(d.codes.filter(c => c.code === 'BULAN1')[0].on, false);
    await assert.rejects(call('hqCodeSave', { code: 'x', kind: 'pct', value: 5 }), /3–20/);
  });

  test('hq2: free access with an end action; the coach is never read-only during it; the tick ends it', async () => {
    const { call, got, hq2, clock, mails } = await setup();
    const r = await call('hqFreeSave', 'cici', { tier: 'studio', months: 3, after: 'bill', reason: 'Founding coach' }, true);
    const until = P.addDays_(P.addMonths_(day(T0), 3), -1);
    assert.deepEqual([r.coach.tag, r.coach.free.until, r.coach.tier, r.coach.due], ['gratis', until, 'studio', P.addDays_(until, 1)]);
    const sent = got.cici.plan.at(-1);
    assert.deepEqual([sent.tier, sent.trialUntil, sent.after, sent.bill.due], ['studio', until, 'studio', P.addDays_(until, 1)]);
    assert.ok(mails.some(m => m.to === 'cici@contoh.id' && /akses gratis/.test(m.subject)));
    assert.equal((await call('hqMoney')).due.filter(d => d.slug === 'cici' && d.kind === 'tagihan').length, 0, 'no bill shown while free');
    // After: back to Free.
    await call('hqFreeSave', 'budi', { tier: 'pro', until: day(T0, 2), after: 'free' }, false);
    assert.deepEqual((await call('hqCoach', 'budi')).tier, 'free');
    clock.set(T0 + 3 * 864e5);
    const t = await hq2.tick({ force: true });
    assert.deepEqual(t.ended, [{ slug: 'budi', kind: 'free' }]);
    const b = await call('hqCoach', 'budi');
    assert.deepEqual([b.free, b.tag, got.budi.plan.at(-1).tier], [null, 'free', 'free']);
    assert.match(b.log[0].what, /Akses gratis selesai, lanjut paket Free/);
    // Stop early: the bill that waited for the end is due today.
    const s = await call('hqFreeStop', 'cici', false);
    assert.deepEqual([s.coach.free, s.coach.due], [null, day(T0, 3)]);
    await assert.rejects(call('hqFreeSave', 'budi', { tier: 'free' }), /Free sudah gratis/);
  });

  test('hq2: Uang → Grafik: months, next month, per plan, who stopped', async () => {
    const { call, clock } = await setup();
    const t = day(T0), first = t.slice(0, 8) + '01', next = P.addMonths_(first, 1);
    const pay = (slug, d, amount, cur) => sql`insert into hq_payments (slug, at, date, amount, kind, cur) values (${slug}, ${d + 'T03:00:00.000Z'}, ${d}, ${amount}, 'langganan', ${cur || 'IDR'})`;
    await sql`delete from hq_payments`;
    await pay('budi', first, 399000); await pay('budi', P.addMonths_(first, -1), 300000); await pay('budi', P.addMonths_(first, -12), 1);
    await pay('ani', P.addMonths_(first, -2), 99000); await pay('ani', first, 1500, 'USD');
    await sql`update hq_subs set due = ${next.slice(0, 8) + '10'}, cycle = 'tahunan', price = 1200000 where slug = 'budi'`;
    await sql`update hq_subs set due = ${day(T0, 1)} where slug = 'cici'`;
    let x = (await call('hqMoney')).stats;
    assert.equal(x.months.length, 12);
    assert.deepEqual(x.months.slice(-3).map(m => [m.in, m.usd]), [[99000, 0], [300000, 0], [399000, 1500]], 'the 13th month back is left out');
    assert.deepEqual([x.next.month, x.next.in, x.next.n], [next.slice(0, 7), 1449000, 2], 'a monthly bill rolls into next month');
    assert.deepEqual(x.plans.map(p => [p.n, p.month]), [[1, 249000], [1, 100000]], 'a yearly price counts a twelfth');
    assert.deepEqual(x.stopped.map(c => c.slug), ['ani'], 'paid before, Free now');
    clock.set(T0 + 5 * 864e5);
    x = (await call('hqMoney')).stats;
    assert.deepEqual([x.plans.length, x.stopped.map(c => c.slug).join()], [1, 'ani'], 'late but in the grace days: neither');
    clock.set(T0 + 12 * 864e5);
    x = (await call('hqMoney')).stats;
    assert.ok(x.stopped.some(c => c.slug === 'cici' && c.since === day(T0, 1)), 'past the grace days');
  });

  test('hq2: Pemakaian: weeks and features as numbers only', async () => {
    const { call } = await setup(), t = day(T0);
    const put = (sheet, n, cells) => sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values ('budi', ${sheet}, ${n}, ${sql.json(cells)})`;
    const ses = (n, who, iso, st) => put('Schedules', n, ['s' + n, who, 'Rahasia Nama', '0812', iso, '', '', st]);
    await put('Schedules', 1, ['ID', 'Member ID', 'Nama Member', 'No WA', 'Waktu Mulai', 'Waktu Selesai', 'Catatan', 'Status']);
    await ses(2, 'm1', new Date(T0 - 36e5).toISOString(), 'completed'); await ses(3, 'm2', new Date(T0 - 36e5).toISOString(), 'read');
    await ses(4, 'm1', day(T0, -8) + 'T18:00:00.000Z', 'completed');   // 01:00 WIB on day -7: the week before
    await ses(5, 'm1', new Date(T0 - 60 * 864e5).toISOString(), 'completed'); await ses(6, 'm1', '', 'completed');
    await put('WorkoutLog', 1, ['ID', 'Member ID', 'Tanggal']);
    await put('WorkoutLog', 2, ['a', 'm3', t]); await put('WorkoutLog', 3, ['b', 'm3', t]); await put('WorkoutLog', 4, ['', 'm4', t]);
    await sql`insert into hq_use (slug, day, fn, n) values ('budi', ${t}, 'saveWorkoutLog', 3), ('budi', ${day(T0, -1)}, 'saveWorkoutLog', 1), ('budi', ${t}, 'getFinancePage', 9)`;
    const c = await call('hqCoach', 'budi'), a = c.act;
    assert.deepEqual(a.weeks.slice(-2).map(w => [w.ses, w.lat, w.klien]), [[1, 0, 1], [1, 1, 2]]);
    assert.equal(a.weeks.reduce((n, w) => n + w.ses, 0), 2);
    assert.deepEqual([a.weeks[7].from, a.since], [day(T0, -6), day(T0, -1)]);
    const days = n => a.use.find(u => u.name === n).days;
    assert.deepEqual([days('Catat latihan'), days('Keuangan')], [2, 0], 'a page loaded ahead is not use');
    assert.ok(!/Rahasia|0812|m1/.test(JSON.stringify(a)));
    const admin = U.adminNames(require('fs').readFileSync(require('path').join(__dirname, '../../pt-scheduler/src/Api.gs'), 'utf8'));
    USE_FEATURES.forEach(([n, fns]) => fns.forEach(f => assert.ok(admin.has(f), n + ': ' + f)));
  });

  test('hq2: nonaktif = panel read-only only; trial edit; extend; hide; reset PIN; add coach', async () => {
    const { call, got, mails, added } = await setup();
    const off = await call('hqActive', 'budi', false, true);
    assert.deepEqual(got.budi.ro.at(-1), [true, INACTIVE_NOTE, false, true]);
    assert.deepEqual([off.coach.tag, off.coach.inactive], ['nonaktif', true]);
    await call('hqActive', 'budi', true, false);
    assert.deepEqual(got.budi.ro.at(-1).slice(0, 1), [false]);
    // Trial: +7 days, then end.
    const tr = await call('hqTrialSave', 'ani', { add: 7 }, true);
    assert.equal(tr.coach.trial, day(T0, 12));
    assert.equal(got.ani.plan.at(-1).trialUntil, day(T0, 12));
    const end = await call('hqTrialSave', 'ani', { end: true }, false);
    assert.deepEqual([end.coach.trial, end.coach.tag], ['', 'free']);
    await assert.rejects(call('hqTrialSave', 'budi', { add: 7 }), /paket Free/);
    // Extend one month for free.
    const ex = await call('hqExtend', 'cici', false);
    assert.equal(ex.coach.due, P.addMonths_(day(T0, 5), 1));
    // Hide from the coach search list.
    await call('hqHidden', 'cici', true);
    assert.equal((await sql`select hidden from tenants where tenant_id = 'cici'`)[0].hidden, true);
    // Reset PIN: new PIN in the coach's props, version bumped (warm engines reload), emailed to the coach, not shown.
    const rp = await call('hqResetPin', 'budi');
    const pin = (await sql`select value from props where tenant_id = 'budi' and key = 'ADMIN_PIN'`)[0].value;
    assert.match(pin, /^\d{6}$/);
    assert.notEqual(pin, '111111');
    assert.equal(Number((await sql`select version from tenant_state where tenant_id = 'budi'`)[0].version), 6);
    assert.equal(rp.pin, undefined);
    assert.ok(mails.some(m => m.to === 'budi@contoh.id' && m.text.includes(pin) && m.text.includes('Pengaturan → Keamanan')));
    // Add a coach: account through the sign-up code, then the chosen plan; PIN emailed.
    const a = await call('hqCoachAdd', { name: 'Dodi Fit', slug: 'dodi', email: 'dodi@contoh.id', start: 'starter' });
    assert.deepEqual(added, [{ slug: 'dodi', name: 'Dodi Fit', email: 'dodi@contoh.id' }]);
    assert.deepEqual([a.coach.tier, a.coach.price, a.notified], ['starter', 99000, true]);
    assert.ok(mails.some(m => m.to === 'dodi@contoh.id' && m.text.includes('482915') && m.text.includes('Pengaturan → Keamanan')));
    await assert.rejects(call('hqCoachAdd', { name: 'X', slug: 'Bad Slug', email: 'x@contoh.id' }), /huruf kecil/);
  });

  test('hq2: referral gives the inviter one free month after the first paid bill; banner by target; change log', async () => {
    const { call, hq2, clock } = await setup();
    assert.equal(await hq2.refRecord('ani', 'budi'), true);
    assert.equal(await hq2.refRecord('ani', 'cici'), false, 'one inviter per coach');
    assert.equal(await hq2.refRecord('budi', 'budi'), false);
    let t = await hq2.tick({ force: true });
    assert.deepEqual(t.refs, [], 'not paid yet');
    await call('hqPlanSave', 'ani', { tier: 'starter', cycle: 'bulanan' }, false);
    await call('hqPaySave', 'ani', {}, false);
    const due = (await call('hqCoach', 'budi')).due;
    clock.set(T0 + 864e5);
    t = await hq2.tick({ force: true });
    assert.deepEqual(t.refs, [{ inviter: 'budi', invited: 'ani' }]);
    const b = await call('hqCoach', 'budi');
    assert.deepEqual([b.due, b.invite.invited, b.invite.paid, b.invite.free], [P.addMonths_(due, 1), 1, 1, 1]);
    assert.equal((await hq2.tick({ force: true })).refs.length, 0, 'given once');
    // Banner: one at a time, by target.
    await call('hqBannerSave', { text: 'Malam ini 22:00 ada perawatan 15 menit.', target: 'paid' });
    assert.deepEqual(await hq2.bannerFor('budi'), { id: (await call('hqSystem')).banners[0].id, text: 'Malam ini 22:00 ada perawatan 15 menit.' });
    assert.notEqual(await hq2.bannerFor('ani'), null, 'ani pays now');
    await call('hqBannerSave', { text: 'Coba fitur Pro', target: 'trial' });
    assert.equal(await hq2.bannerFor('budi'), null, 'a trial banner is not for a paying coach');
    const bs = await call('hqBannerSave', { text: 'Untuk semua', target: 'all' });
    assert.equal(bs.banners.length, 1);
    await call('hqBannerStop', bs.banners[0].id);
    assert.equal(await hq2.bannerFor('budi'), null);
    const log = (await call('hqLog', '', 100)).log;
    assert.ok(log.some(l => l.slug === 'budi' && /Bonus undangan ani/.test(l.what) && l.by === 'sistem'));
    assert.ok(log.some(l => /Banner dihentikan/.test(l.what)));
  });

  test('hq2: referral for a coach without a paid plan = one month of Pro; trial first; lapsed plan from today; lifetime nothing', async () => {
    const { call, hq2, clock } = await setup();
    const refs = async () => (await hq2.tick({ force: true })).refs.map(r => r.invited);
    const paid = async (slug, inviter) => {
      await call('hqCoachAdd', { name: slug, slug, email: slug + '@contoh.id', start: 'starter' });
      await hq2.refRecord(slug, inviter);
      await call('hqPaySave', slug, {}, false);
    };
    const until = async s => (await call('hqCoach', s)).free;
    // Free: Pro at once, ends by itself, back to Free.
    await call('hqPlanSave', 'ani', { tier: 'free' }, false);
    assert.equal((await hq2.coachInfo('ani', {})).invite.reward, 'pro');
    await paid('satu', 'ani');
    assert.deepEqual(await refs(), ['satu']);
    const end = P.addDays_(P.addMonths_(day(T0), 1), -1);
    let f = await until('ani');
    assert.deepEqual([f.tier, f.until, f.after], ['pro', end, 'free']);
    assert.deepEqual(await refs(), [], 'given once');
    // A second paying invite adds a month to the same Pro period.
    await paid('dua', 'ani');
    assert.deepEqual(await refs(), ['dua']);
    assert.equal((await until('ani')).until, P.addMonths_(end, 1));
    // Trial: waits, then starts on the last trial day without a gap.
    const last = day(T0, 3);
    await call('hqPlanSave', 'budi', { tier: 'free' }, false);
    await call('hqTrialSave', 'budi', { until: last }, false);
    await paid('tiga', 'budi');
    assert.deepEqual(await refs(), [], 'trial still running');
    clock.set(T0 + 3 * 864e5);
    assert.deepEqual(await refs(), ['tiga']);
    f = await call('hqCoach', 'budi');
    assert.deepEqual([f.free.tier, f.free.until, f.trial], ['pro', P.addMonths_(last, 1), '']);
    // A plan past its grace days: the free month counts from today.
    await call('hqPlanSave', 'satu', { tier: 'starter', cycle: 'bulanan', due: '2026-10-01' }, false);
    await paid('empat', 'satu');
    assert.deepEqual(await refs(), ['empat']);
    assert.equal((await call('hqCoach', 'satu')).due, P.addMonths_(day(T0, 3), 1));
    // Lifetime: no promise and nothing given.
    await call('hqPlanSave', 'dua', { tier: 'pro', cycle: 'lifetime' }, false);
    assert.equal((await hq2.coachInfo('dua', {})).invite.reward, '');
    await paid('lima', 'dua');
    assert.deepEqual(await refs(), []);
  });

  test('hq2: coach panel info (wave 3): prices with the coach discount, a code in or out, banner, invite link', async () => {
    const { hq2, call } = await setup();
    await call('hqDiscSave', 'budi', { kind: 'pct', value: 20, bills: 2 }, false);
    await call('hqCodeSave', { code: 'HEMAT50', kind: 'rp', value: 50000, plans: ['pro'] });
    await call('hqBannerSave', { text: 'Perawatan 22:00.', target: 'all' });
    const a = await hq2.coachInfo('budi', { quotes: true });
    assert.equal(a.on, true);
    assert.deepEqual([a.quotes.pro.bulanan.normal, a.quotes.pro.bulanan.price], [399000, 319200]);
    assert.deepEqual([a.quotes.starter.bulanan.normal, a.quotes.starter.bulanan.price], [99000, 79200]);
    assert.equal(a.code, null);
    assert.equal(a.banner.text, 'Perawatan 22:00.');
    assert.match(a.invite.link, /daftar\?ajak=budi$/);
    // The code stacks on the discount for its own plan; for another plan the answer still prices, and says why only if no plan took it.
    const b = await hq2.coachInfo('budi', { quotes: true, code: 'hemat50' });
    assert.deepEqual([b.code.ok, b.quotes.pro.bulanan.price, b.quotes.pro.bulanan.code], [true, 269200, true]);
    assert.deepEqual([b.quotes.starter.bulanan.price, b.quotes.starter.bulanan.code], [79200, false]);
    const c = await hq2.coachInfo('budi', { quotes: true, code: 'SALAH' });
    assert.deepEqual([c.code.ok, c.code.msg, c.quotes.pro.bulanan.price], [false, 'Kode promo tidak dikenal.', 319200]);
    // Nothing is recorded by looking: the code is still unused.
    assert.equal((await call('hqCodes')).codes.find(x => x.code === 'HEMAT50').uses, 0);
    assert.deepEqual(await hq2.coachInfo('budi', {}), { on: true, banner: a.banner, invite: a.invite });
    assert.deepEqual(a.invite, { link: 'https://xnkcoach.id/daftar?ajak=budi', invited: 0, paid: 0, free: 0, reward: 'bill' });
  });

  test('hq2: the daily tick waits for the switch (HQ2_LIVE) and 06:00 WIB, once a day', async () => {
    const { hq2, clock } = await setup({ now: Date.UTC(2026, 11, 15, 22, 0) });   // 05:00 WIB
    assert.deepEqual(await hq2.tick(), { skipped: 'belum' });
    await sql`insert into hq_settings (key, value) values ('HQ2_LIVE', ${sql.json('1')})`;
    assert.deepEqual(await hq2.tick(), {});
    clock.set(Date.UTC(2026, 11, 15, 23, 5));   // 06:05 WIB
    assert.ok('ended' in (await hq2.tick()));
    assert.deepEqual(await hq2.tick(), {});
  });

  // ── T-3552: Kesehatan ──────────────────────────────────────────────────────────────────────────────────────────
  const MIN = 60e3, H = 3600e3;
  const tickAt = t => U.setState(sql, 'tick', { start: t, end: t + 1000 });
  const backedUp = async (t) => { for (const s of ['budi', 'ani', 'cici']) await U.setState(sql, 'export:' + s, { at: t, full: t }); };

  test('hq2 health: only the owner can read it or switch the alert', async () => {
    const { hq2 } = await setup({ health: {} });
    for (const q of [{ fn: 'hqHealth', args: ['bukan-token'] }, { fn: 'hqHealth', args: [] }, { fn: 'hqHealthAlert', args: ['bukan-token', true] }]) {
      const r = await hq2.handle(JSON.stringify(q));
      assert.equal(r.ok, false, q.fn);
      assert.equal(r.data, undefined);
    }
    assert.equal((await sql`select 1 from hq_settings where key = 'HEALTH_ALERT'`).length, 0);
  });

  test('hq2 health: an empty database has no problems and no alert', async () => {
    const { call, mails } = await setup({ health: {} });
    for (const t of ['hq_subs', 'hq_coaches', 'tenant_state', 'tenants', 'sheet_meta', 'props']) await sql.unsafe('delete from ' + SCH + '.' + t);
    const h = await call('hqHealth');
    assert.deepEqual(h.clock, { last: 0, stopped: false, daily: [] });
    assert.deepEqual([h.errors.h1, h.errors.d1, h.errors.d7, h.errors.jumped, h.errors.rows], [0, 0, 0, false, []]);
    assert.deepEqual([h.backups, h.push.coaches, h.problems, h.versions], [[], [], [], null]);
    assert.equal(h.requests.length, 7);
    assert.ok(h.requests.every(d => d.calls === 0));
    assert.deepEqual(h.alert, { on: false, to: 'pemilik@contoh.id' });
    assert.equal(mails.length, 0);
  });

  test('hq2 health: each red state shows, with numbers, coach and function names only', async () => {
    const { call } = await setup({ health: {} });
    await tickAt(T0 - 41 * MIN);
    await sql`insert into hq_settings (key, value) values ('DAILY_DAY', ${sql.json('2026-12-14')})`;
    await U.setState(sql, 'export:budi', { at: T0 - H, full: T0 - 3 * H });
    await U.setState(sql, 'backup:ani', { at: T0 - 60 * H });
    for (const [id, at] of [['baru', T0 - H], ['demo-x', T0 - 900 * H], ['tutup', T0 - 900 * H]]) {
      await sql`insert into tenants (tenant_id, brand, email, created_at, blocked) values (${id}, ${id}, ${id + '@contoh.id'}, ${new Date(at)}, ${id === 'tutup'})`;
      await sql`insert into tenant_state (tenant_id, version, updated_at) values (${id}, 1, ${new Date(at)})`;
    }
    for (let i = 0; i < 12; i++) await U.recordError(sql, 'fn:getPortalMore', 'ani', new Date(T0 - 5 * MIN));
    await U.recordError(sql, 'tick', 'budi', new Date(T0 - 50 * H));
    await U.setState(sql, 'push:budi', { days: { [day(T0)]: [2, 12, 0] } });
    await sql`insert into usage_daily (day, calls, bytes) values (${day(T0)}, 1240, 10)`;

    const h = await call('hqHealth');
    assert.deepEqual(h.problems.map(p => p.key), ['clock', 'daily:hq', 'errors', 'backup:cici', 'backup:ani', 'push:budi']);
    assert.equal(h.clock.stopped, true);
    assert.deepEqual([h.errors.h1, h.errors.d1, h.errors.d7, h.errors.jumped], [12, 12, 13, true]);
    assert.deepEqual(h.errors.rows.map(r => [r.where, r.tenant, r.d1, r.d7]), [['fn:getPortalMore', 'ani', 12, 12], ['tick', 'budi', 0, 1]]);
    assert.deepEqual(h.backups.map(b => [b.slug, b.bad, b.fresh]),
      [['cici', true, false], ['ani', true, false], ['baru', false, true], ['budi', false, false]], 'blocked and demo copies are left out');
    assert.equal(h.backups[3].at, T0 - 3 * H, 'the last complete pull counts, not a half one');
    assert.deepEqual(h.push.total, { devices: 0, sent: 2, failed: 12, gone: 0 });
    assert.equal(h.requests[6].calls, 1240);
    const text = JSON.stringify(h);
    for (const secret of [SECRET(1), SECRET(2), '111111', 'budi@contoh.id']) assert.equal(text.includes(secret), false);
    // The same list reaches Beranda, first in "Perlu tindakan" (capacity comes from the same measure as the Sistem page).
    const todo = (await call('hqHome')).todo[0];
    assert.deepEqual([todo.kind, todo.n], ['sehat', 6]);
  });

  test('hq2 health: a full Free-plan limit is a problem', async () => {
    const { health } = await setup({ health: {} });
    await backedUp(T0);
    const p = await health.problems([{ key: 'db', name: 'Database', pct: 93.4 }, { key: 'storage', name: 'Storage', pct: 50 }]);
    assert.deepEqual(p.map(x => [x.key, x.text]), [['capacity:db', 'Database 93% dari batas']]);
    assert.deepEqual(await health.problems({ error: 'x' }), []);
  });

  test('hq2 health alert: off until switched on; a stopped clock is mailed once, and again only after it recovered', async () => {
    const { call, health, clock, mails } = await setup({ health: {} });
    await backedUp(T0);
    await tickAt(T0);
    clock.set(T0 + 21 * MIN);
    assert.deepEqual(await health.alertCheck(), { skipped: 'mati' });
    assert.equal(mails.length, 0);
    assert.deepEqual(await call('hqHealthAlert', true), { alert: { on: true, to: 'pemilik@contoh.id' } });
    const two = await Promise.all([health.alertCheck(), health.alertCheck()]);   // two instances at once
    assert.deepEqual(two.map(r => r.sent).sort((a, b) => b.length - a.length), [['clock'], []]);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, 'pemilik@contoh.id');
    assert.match(mails[0].subject, /^XNK: Server berhenti sejak 10:00 WIB \(21 menit\)$/);
    clock.set(T0 + 2 * H);
    assert.deepEqual((await health.alertCheck()).sent, [], 'still the same stop');
    await tickAt(T0 + 7 * H);
    clock.set(T0 + 7 * H + MIN);
    assert.deepEqual((await health.alertCheck()).sent, [], 'running again');
    clock.set(T0 + 7 * H + 30 * MIN);
    assert.deepEqual((await health.alertCheck()).sent, ['clock']);
    assert.equal(mails.length, 2);
    await call('hqHealthAlert', false);
    clock.set(T0 + 20 * H);
    assert.deepEqual(await health.alertCheck(), { skipped: 'mati' });
  });

  test('hq2 health alert: a send that fails is tried again', async () => {
    const x = await setup({ health: {} });
    await tickAt(T0);
    await sql`insert into hq_settings (key, value) values ('HEALTH_ALERT', ${sql.json('1')})`;
    const broken = x.healthOf({ mail: { send: async () => { throw new Error('mail down'); } } });
    await assert.rejects(broken.alertCheck(), /mail down/);   // three coaches never backed up
    assert.deepEqual((await x.health.alertCheck()).sent.sort(), ['backup:ani', 'backup:budi', 'backup:cici']);
    assert.equal(x.mails.length, 1);
    assert.match(x.mails[0].subject, /3 hal perlu dilihat/);
  });

  test('hq2 health: versions say what waits to go live, and are reused for a while', async () => {
    const asked = [];
    let down = false;
    const data = {
      'https://api.github.com/repos/o/r/compare/aaaaaaa1111111...main': { ahead_by: 2, commits: [{ sha: 'b'.repeat(40) }, { sha: 'c'.repeat(40) }], files: [{ filename: 'apps-script/pt-scheduler/src/Kode.gs' }] },
      'https://app.test/version.json': { commit: 'c'.repeat(40), built: '2026-12-16T01:00:00Z' },
      'https://coach.test/version.json': { commit: 'b'.repeat(40), built: '2026-12-15T01:00:00Z' },
      'https://apk.test/version.json': { code: 34, sha: 'x', at: '2026-12-15T02:00:00Z' },
    };
    const fetch = async (url) => { asked.push(url); if (down || !data[url]) return { ok: false, status: 404 }; return { ok: true, json: async () => data[url] }; };
    const x = await setup({ health: { fetch, engineSha: 'aaaaaaa1111111', repo: 'o/r', androidUrl: 'https://apk.test/version.json',
      sites: [{ key: 'klien', url: 'https://app.test/version.json' }, { key: 'coach', url: 'https://coach.test/version.json' }] } });
    const v = (await x.call('hqHealth')).versions;
    assert.deepEqual(v.server, { sha: 'aaaaaaa', waits: true });
    assert.deepEqual(v.sites.map(s => [s.key, s.sha, s.waits]), [['klien', 'ccccccc', false], ['coach', 'bbbbbbb', true]]);
    assert.deepEqual([v.android.code, v.ahead], [34, 2]);
    await x.call('hqHealth');
    assert.equal(asked.length, 4, 'reused');
    down = true;
    x.clock.set(T0 + 11 * MIN);
    const off = (await x.call('hqHealth')).versions;
    assert.deepEqual([off.server.waits, off.sites[0].sha, off.sites[0].waits, off.android], [null, '', null, null], 'unknown, not wrong');
  });

  test('hq2 health: the tick keeps the last finished time; a half export does not count as a backup', async () => {
    await setup();
    await U.tickStart(sql, new Date(T0));
    await U.tickEnd(sql, new Date(T0 + 1000));
    await U.tickStart(sql, new Date(T0 + 5 * MIN));
    assert.equal((await U.getState(sql, 'tick')).end, T0 + 1000, 'a tick in progress does not reset the clock');
    await U.exportSeen(sql, 'budi', new Date(T0), true);
    await U.exportSeen(sql, 'budi', new Date(T0 + H), false);
    assert.deepEqual(await U.getState(sql, 'export:budi'), { at: T0 + H, full: T0 });
  });

  // ── T-4207: pay with the QR, the phone reports the amount, the plan turns on ───────────────────────────────────
  const fp = n => String(n).padStart(32, 'a');
  async function paySetup() {
    const x = await setup(), { call } = x;
    assert.equal((await call('hqSystem')).pay.auto, false);
    await assert.rejects(call('hqPaySet', { on: true }), /Isi QRIS dulu/);
    await assert.rejects(call('hqPaySet', { qris: 'salah' }), /tidak terbaca/);
    await call('hqPaySet', { qris: QRIS });
    await assert.rejects(call('hqPaySet', { on: true }), /Sambungkan HP dulu/);
    const key = (await call('hqPayReader', true)).key;
    x.key = key;
    x.send = async (items, more) => { const r = await x.hq2.handle(JSON.stringify({ fn: 'hqPayIn', args: [key, Object.assign({ ok: true, items }, more)] })); if (!r.ok) throw new Error(r.error); return r.data; };
    await call('hqPaySet', { on: true });
    x.sub = async slug => (await sql`select tier, cycle, price::int as price, due, trial from hq_subs where slug = ${slug}`)[0];
    x.pays = async slug => (await sql`select amount::int as amount, method, code, next from hq_payments where slug = ${slug} order by id`).map(r => Object.assign({}, r));
    return x;
  }

  test('pay: QR with its own amount → reported once → plan on, receipt, owner told, Batalkan brings everything back', async () => {
    const x = await paySetup(), { hq2, call, send, sub, pays, mails, got, clock } = x;
    assert.equal(await hq2.pay.order('ani', { tier: 'pro30', cycle: 'bulanan' }), null, 'phone never reported: proof photo first');
    assert.equal((await hq2.coachInfo('ani', { quotes: true })).auto, false);
    await send([]);
    assert.equal((await hq2.coachInfo('ani', { quotes: true })).auto, true);
    const o = await hq2.pay.order('ani', { tier: 'pro30', cycle: 'bulanan' }), b = await hq2.pay.order('budi', { tier: 'pro30', cycle: 'bulanan' });
    assert.ok(o.amount < 249000 && o.amount >= 248501 && o.amount !== b.amount);
    assert.ok(o.qr.indexOf('5406' + o.amount) > 0 && o.merchant === 'TOKO CONTOH');
    assert.equal((await hq2.pay.order('ani', { tier: 'pro30', cycle: 'bulanan' })).id, o.id, 'opening again gives the same QR');
    assert.equal(await hq2.pay.orderStatus('budi', o.id), null, 'only the own payment');
    await assert.rejects(hq2.pay.order('ani', { tier: 'free', cycle: 'bulanan' }));
    await assert.rejects(hq2.pay.order('ani', { tier: 'pro30', cycle: 'bulanan', code: 'SALAH' }), /tidak dikenal/);
    const before = await sub('ani');
    mails.length = 0;
    const r = await send([{ fp: fp(1), amount: o.amount, at: clock.now() }]);
    assert.deepEqual(r.done, [fp(1)]);
    assert.match(r.say[0].title, /^Rp 248\.\d{3} dari Ani$/);
    const due = P.addMonths_(day(T0), 1);
    assert.deepEqual(Object.assign({}, await sub('ani')), { tier: 'pro30', cycle: 'bulanan', price: 249000, due, trial: '' });
    assert.deepEqual(await pays('ani'), [{ amount: o.amount, method: 'qris', code: '', next: due }]);
    assert.equal(got.ani.plan[got.ani.plan.length - 1].tier, 'pro30', 'the coach has the plan at once');
    assert.deepEqual([(await hq2.pay.orderStatus('ani', o.id)).status, (await hq2.pay.orderStatus('ani', o.id)).due], ['paid', due]);
    assert.deepEqual(mails.map(m => m.to).sort(), ['ani@contoh.id', 'pemilik@contoh.id'], 'a receipt and an alert');
    // The same report again (bad signal), and a second payment with the same amount.
    assert.deepEqual((await send([{ fp: fp(1), amount: o.amount, at: clock.now() }])).say, []);
    assert.match((await send([{ fp: fp(2), amount: o.amount, at: clock.now() }])).say[0].title, /belum cocok/);
    assert.equal((await pays('ani')).length, 1);
    let m = await call('hqMoney');
    assert.deepEqual([m.auto.in.length, m.auto.done[0].id, m.auto.open.map(q => q.slug)], [1, o.id, ['budi']]);
    assert.equal((await call('hqHome')).todo[0].kind, 'uang');
    await call('hqPayHide', m.auto.in[0].id);
    assert.equal((await call('hqMoney')).auto.in.length, 0);
    // Batalkan.
    await call('hqPayUndo', o.id);
    assert.deepEqual(await sub('ani'), before);
    assert.deepEqual(await pays('ani'), []);
    assert.equal(got.ani.plan[got.ani.plan.length - 1].tier, 'pro', 'trial again');
    await assert.rejects(call('hqPayUndo', o.id), /sudah dibatalkan/);
    // The money is back in the waiting list and goes to budi with one choice.
    m = await call('hqMoney');
    assert.equal(m.auto.in[0].guess[0].slug, 'budi');
    await call('hqPayAssign', m.auto.in[0].id, { order: m.auto.in[0].guess[0].id });
    assert.equal((await sub('budi')).tier, 'pro30');
    assert.equal((await sub('budi')).due, P.addMonths_(day(T0, 25), 1), 'added after the paid period');
  });

  test('pay: wrong amount, expired, replaced, unknown key, garbage: nothing turns on', async () => {
    const x = await paySetup(), { hq2, call, send, pays, clock } = x;
    await send([]);
    const o = await hq2.pay.order('ani', { tier: 'starter', cycle: 'bulanan' });
    await send([{ fp: fp(1), amount: o.price, at: clock.now() }, { fp: 'x', amount: o.amount }, { fp: fp(3), amount: -5 }, null]);
    const o2 = await hq2.pay.order('ani', { tier: 'pro', cycle: 'bulanan' });   // picked another plan: the first QR no longer counts by itself
    await send([{ fp: fp(4), amount: o.amount, at: clock.now() }]);
    clock.set(T0 + 25 * 36e5);
    assert.equal((await hq2.pay.orderStatus('ani', o2.id)).status, 'habis');
    await send([{ fp: fp(5), amount: o2.amount, at: clock.now() }]);
    assert.deepEqual(await pays('ani'), []);
    const list = (await call('hqMoney')).auto.in;
    assert.equal(list.length, 3);
    assert.ok(list.every(i => i.guess.some(g => g.slug === 'ani')), 'one tap each');
    // Paid in time, but the phone had no signal until the next day.
    clock.set(T0);
    const late = await hq2.pay.order('budi', { tier: 'pro', cycle: 'tahunan' });
    clock.set(T0 + 40 * 36e5);
    await send([{ fp: fp(6), amount: late.amount, at: T0 + 36e5 }]);
    assert.equal((await pays('budi')).length, 1);
    for (const k of ['', 'x'.repeat(64), x.tok]) assert.equal((await hq2.handle(JSON.stringify({ fn: 'hqPayIn', args: [k, { ok: true, items: [{ fp: fp(9), amount: 1, at: T0 }] }] }))).ok, false);
    for (const fn of ['hqPayUndo', 'hqPayAssign', 'hqPayHide', 'hqPaySet', 'hqPayReader', 'hqMoney']) assert.equal((await hq2.handle(JSON.stringify({ fn, args: [x.key, 1] }))).auth, true, fn + ': the phone key opens nothing else');
    await call('hqPayReader', false);
    await assert.rejects(send([]), /tidak dikenal/);
  });

  test('pay: promo codes are used once and come back with Batalkan; free months go on top', async () => {
    const x = await paySetup(), { hq2, call, send, sub, pays, clock } = x;
    await send([]);
    await call('hqCodeSave', { code: 'HEMAT50', kind: 'pct', value: 50, bills: 1 });
    await call('hqCodeSave', { code: 'BONUS2', kind: 'months', value: 2 });
    const o = await hq2.pay.order('ani', { tier: 'pro', cycle: 'bulanan', code: 'hemat50' });
    assert.ok(o.price === 199500 && o.amount < 199500);
    await send([{ fp: fp(1), amount: o.amount, at: clock.now() }]);
    assert.equal((await pays('ani'))[0].code, 'HEMAT50');
    await assert.rejects(hq2.pay.order('ani', { tier: 'pro', cycle: 'bulanan', code: 'HEMAT50' }), /sudah pernah/);
    assert.equal((await hq2.coachInfo('ani', { quotes: true })).quotes.pro.bulanan.price, 399000, 'one bill only');
    await call('hqPayUndo', o.id);
    assert.equal((await sql`select 1 from hq_code_uses where slug = 'ani'`).length, 0);
    const b = await hq2.pay.order('ani', { tier: 'pro', cycle: 'bulanan', code: 'BONUS2' });
    await send([{ fp: fp(2), amount: b.amount, at: clock.now() }]);
    assert.equal((await sub('ani')).due, P.addMonths_(day(T0), 3));
    await assert.rejects(hq2.pay.order('budi', { tier: 'pro', cycle: 'lifetime', code: 'BONUS2' }), /lifetime/);
    await call('hqPlanSave', 'ani', { tier: 'starter', cycle: 'bulanan' });
    await assert.rejects(call('hqPayUndo', b.id), /sudah berubah/);
  });

  test('pay: the phone silent for 24 hours: one warning, coaches send a proof again; back to normal when it reports', async () => {
    const x = await paySetup(), { hq2, send, mails, clock } = x;
    await send([]);
    mails.length = 0;
    assert.deepEqual(await hq2.pay.tick(), {});
    clock.set(T0 + 25 * 36e5);
    assert.deepEqual(await hq2.pay.tick(), { silent: true });
    await hq2.pay.tick();
    assert.equal(mails.length, 1);
    assert.equal((await hq2.coachInfo('ani', { quotes: true })).auto, false);
    await send([], { ok: false });
    assert.equal(await hq2.pay.ready(), false, 'the app runs but may not read notifications');
    await send([]);
    assert.equal(await hq2.pay.ready(), true);
  });
}
