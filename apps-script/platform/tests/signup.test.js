'use strict';
// T-3173: coach sign-up at xnkcoach.id/daftar (adapters/signup.js), end to end on the engine with the Library build.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../adapters/signup.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { libSource } = require('../tools/build-worker.js');

let LIB = null;
function rig(opts) {
  const o = opts || {};
  LIB = LIB || libSource();
  const store = o.store || createMemoryStore();
  const engine = createEngine(gsSource(), { store, variants: { lib: async () => LIB.gs } });
  const mails = [];
  const clock = { t: Date.now() };   // the coach app reads the real clock, so a fixed date made the trial end one day
  const db = o.db || S.memoryDb();
  const su = S.createSignup({
    db, store, engine, now: () => clock.t, open: o.open !== false, tour: o.tour, vapidPublic: 'BPUB',
    turnstile: async (tok) => tok === 'ok',
    taken: async (slug) => ['claudia', 'vinna'].includes(slug),
    sendMail: async (m) => { mails.push(m); },
  });
  const post = (t, fn, args) => engine.handle(t, JSON.stringify({ fn, args: args || [] })).then(r => JSON.parse(r.text));
  return { su, db, store, engine, mails, clock, post };
}
const FORM = { name: 'Budi Santoso', wa: '0812-3456-7890', email: 'Budi@Example.com', slug: 'budi-fit', place: 'Gym Sehat', city: 'Purwokerto', pin: '482913', agree: true, turnstile: 'ok' };
const TRIAL_END = new Date(Date.now() + 7 * 3600e3 + 14 * 86400e3).toISOString().slice(0, 10);   // WIB, 14 days
const codeOf = m => /Kode daftar XNK Coach: (\d{6})/.exec(m.subject)[1];
const keyOf = m => /daftar\/\?k=([0-9a-f.]+)/.exec(m.text)[1];

test('signup: address rules — reserved, rude, taken, shape; suggestion from a name', async () => {
  const { su } = rig();
  assert.equal((await su.check('budi-fit')).free, true);
  for (const s of ['daftar', 'syarat', 'privasi', 'adminxnk', 'cari', 'kota', 'xnk']) assert.match((await su.check(s)).why, /dipakai sistem/, s);
  assert.match((await su.check('claudia')).why, /sudah dipakai/);
  assert.match((await su.check('coach-anjing')).why, /tidak bisa dipakai/);
  assert.equal((await su.check('pantai-fit')).free, true, 'a short rude word inside another word is fine');
  assert.match((await su.check('tai-gym')).why, /tidak bisa dipakai/);
  for (const s of ['ab', '-budi', 'budi-', 'bu--di', 'Budi', 'budi_fit', 'a'.repeat(31)]) assert.equal((await su.check(s)).free, s === 'Budi' ? true : false, s);
  assert.equal(S.slugFrom('Coach Budi Santoso'), 'budi-santoso');
  assert.equal(S.waNorm('0812 3456 7890'), '6281234567890');
  assert.equal(S.waNorm('12345'), '');
  assert.match(S.pinError('111111'), /mudah/);
  assert.match(S.pinError('123456'), /mudah/);
  assert.match(S.pinError('12345'), /6 angka/);
  assert.equal(S.pinError('482913'), '');
});

test('signup: the form is checked before anything is stored or sent', async () => {
  const { su, db, mails } = rig();
  const bad = async (patch, re) => { await assert.rejects(su.start(Object.assign({}, FORM, patch), '1.1.1.1'), re); };
  await bad({ name: 'B' }, /Nama/);
  await bad({ wa: '123' }, /WhatsApp/);
  await bad({ email: 'budi@' }, /email/);
  await bad({ slug: 'daftar' }, /dipakai sistem/);
  await bad({ city: '' }, /kota/);
  await bad({ pin: '000000' }, /mudah/);
  await bad({ agree: false }, /Syarat Layanan/);
  await bad({ turnstile: 'robot' }, /keamanan/);
  assert.equal(Object.keys(db._pend).length, 0);
  assert.equal(mails.length, 0);
});

test('signup: code by email → coach on the Library build, 14-day Pro trial, coach row, triggers', async () => {
  const { su, store, mails, post } = rig();
  const s = await su.start(FORM, '1.1.1.1');
  assert.equal(s.email, 'bu••@example.com');
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'budi@example.com');
  assert.ok(!JSON.stringify(mails[0]).includes('482913'), 'the PIN is never emailed');
  await assert.rejects(su.verify({ id: s.id, code: codeOf(mails[0]) === '000000' ? '111111' : '000000' }), /Kode salah. Sisa 4/);
  const r = await su.verify({ id: s.id, code: codeOf(mails[0]) });
  assert.deepEqual(r, { slug: 'budi-fit', panel: 'https://coach.xnkcoach.id/budi-fit/', klien: 'https://app.xnkcoach.id/budi-fit/klien/', trialUntil: TRIAL_END, coach: true });

  const t = await store.load('budi-fit');
  assert.equal(t.props.XNK_BUILD, 'lib');
  assert.equal(t.props.ADMIN_PIN, '482913');
  assert.ok(t.props.HUB_SECRET.length >= 32);
  assert.deepEqual(JSON.parse(t.props.XNK_PLAN), { tier: 'pro', trialUntil: TRIAL_END, after: 'free' });
  assert.equal(t.props.BRAND_NAME, 'Budi Santoso');
  assert.equal(t.props.SITE_URL, 'https://app.xnkcoach.id/budi-fit');
  assert.equal(t.props.PANEL_URL, 'https://coach.xnkcoach.id/budi-fit/');
  assert.equal(t.props.PUSH_VAPID_PUBLIC, 'BPUB');
  assert.deepEqual(t.triggers.map(x => x.h), ['runReminderTick', 'runPushTick']);

  // The coach logs in with their PIN on their own server (Library build: lock switch on, plan = Pro trial).
  const login = await post('budi-fit', 'adminLogin', ['482913']);
  assert.equal(login.ok, true, JSON.stringify(login));
  const boot = await post('budi-fit', 'getAdminBootstrap', [login.data.token]);
  assert.equal(boot.ok, true);
  assert.equal(boot.data.lockOn, true, 'Library build');
  assert.equal(boot.data.plan.tier, 'pro');
  assert.equal(boot.data.plan.trialUntil, TRIAL_END);
  const coaches = (await post('budi-fit', 'getCoaches', [])).data;
  assert.equal(coaches.length, 1);
  assert.equal(coaches[0].name, 'Budi Santoso');
  assert.equal(coaches[0].location, 'Gym Sehat, Purwokerto');
  // Clients can open the portal and the coach can add a first client.
  assert.equal((await post('budi-fit', 'getPortalBootstrap', [])).ok, true);
  const add = await post('budi-fit', 'addMember', [login.data.token, { name: 'Sari', phone: '081211112222', goal: 'x' }]);
  assert.equal(add.ok, true, JSON.stringify(add));

  // The same email or address cannot sign up again; a used code is gone.
  await assert.rejects(su.start(Object.assign({}, FORM, { slug: 'budi-dua' }), '2.2.2.2'), /sudah punya akun/);
  assert.match((await su.check('budi-fit')).why, /sudah dipakai/);
  await assert.rejects(su.verify({ id: s.id, code: codeOf(mails[0]) }), /tidak berlaku|sudah selesai/);
});

test('signup: the email link works alone; an older link stops after a new code', async () => {
  const { su, mails, clock } = rig();
  const s = await su.start(FORM, '1.1.1.1');
  await assert.rejects(su.resend(s.id), /Tunggu sebentar/);
  clock.t += 61000;
  await su.resend(s.id);
  assert.equal(mails.length, 2);
  await assert.rejects(su.verify({ k: keyOf(mails[0]) }), /lebih baru/);
  assert.equal((await su.verify({ k: keyOf(mails[1]) })).slug, 'budi-fit');
});

test('signup: wrong codes, expiry, limits per IP and per email, closed switch', async () => {
  let { su, mails, clock } = rig();
  const s = await su.start(FORM, '1.1.1.1');
  const wrong = codeOf(mails[0]) === '000000' ? '111111' : '000000';
  for (let i = 0; i < 4; i++) await assert.rejects(su.verify({ id: s.id, code: wrong }), /Kode salah/);
  await assert.rejects(su.verify({ id: s.id, code: wrong }), /terlalu sering/);
  await assert.rejects(su.verify({ id: s.id, code: codeOf(mails[0]) }), /terlalu sering/, 'even the right code after 5 wrong ones');

  ({ su, mails, clock } = rig());
  const s2 = await su.start(FORM, '1.1.1.1');
  clock.t += 31 * 60e3;
  await assert.rejects(su.verify({ id: s2.id, code: codeOf(mails[0]) }), /tidak berlaku/);

  ({ su } = rig());
  for (let i = 0; i < 3; i++) await su.start(Object.assign({}, FORM, { slug: 'budi-' + i }), '9.9.9.' + i);
  await assert.rejects(su.start(Object.assign({}, FORM, { slug: 'budi-x' }), '9.9.9.9'), /Terlalu banyak/, '3 forms per email per day');
  ({ su } = rig());
  for (let i = 0; i < 5; i++) await su.start(Object.assign({}, FORM, { slug: 'c-' + i, email: 'c' + i + '@example.com' }), '5.5.5.5');
  await assert.rejects(su.start(Object.assign({}, FORM, { slug: 'c-x', email: 'cx@example.com' }), '5.5.5.5'), /Terlalu banyak/, '5 forms per IP per hour');

  // An address waiting for someone else's code is held for 30 minutes.
  ({ su } = rig());
  await su.start(FORM, '1.1.1.1');
  assert.match((await su.check('budi-fit')).why, /sudah dipakai/);

  ({ su } = rig({ open: false }));
  await assert.rejects(su.start(FORM, '1.1.1.1'), /belum dibuka/);
});

test('signup: Turnstile siteverify call and the test secret stays off production', async () => {
  const calls = [];
  const ts = S.turnstileWith('sec', async (url, init) => { calls.push([url, String(init.body)]); return { json: async () => ({ success: true }) }; });
  assert.equal(await ts('tok', '1.2.3.4'), true);
  assert.equal(calls[0][0], 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  assert.match(calls[0][1], /secret=sec&response=tok&remoteip=1.2.3.4/);
  assert.equal(await S.turnstileWith('')('tok'), false, 'no secret = no sign-up');
  assert.equal(await ts(''), false);
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'worker', 'index.ts'), 'utf8');
  assert.match(src, /noDemo \? '' : W\.signup\.TURNSTILE_TEST_SECRET/, 'production never falls back to the test secret');
});

if (process.env.XNK_PG_URL) {
  test('signup on Postgres: pgDb limits, the form is emptied after the account opens, public list has no email', async () => {
    const postgres = require('postgres');
    const { applySchema } = require('./pg-schema.js');
    const { createPgStore } = require('../adapters/pg-store.js');
    const sql = postgres(process.env.XNK_PG_URL, { max: 4, onnotice: () => {} });
    try {
      await applySchema(sql);
      await sql`delete from signups where email like '%@pg.example.com'`;
      await sql`delete from tenants where email like '%@pg.example.com'`;
      const store = createPgStore(sql);
      await store.drop('pg-budi');
      const { su, mails } = rig({ db: S.pgDb(sql), store });
      const form = Object.assign({}, FORM, { slug: 'pg-budi', email: 'budi@pg.example.com' });
      const s = await su.start(form, '7.7.7.7');
      assert.match((await su.check('pg-budi')).why, /sudah dipakai/, 'held while the code waits');
      const r = await su.verify({ id: s.id, code: codeOf(mails[0]) });
      assert.equal(r.slug, 'pg-budi');
      const left = await sql`select data, code_hash from signups where id = ${s.id}`;
      assert.deepEqual(left[0].data, {}, 'the form (PIN included) is gone once the account exists');
      await assert.rejects(su.verify({ id: s.id, code: codeOf(mails[0]) }), /sudah selesai/);
      await assert.rejects(su.start(Object.assign({}, form, { slug: 'pg-dua' }), '7.7.7.8'), /sudah punya akun/);
      const list = await S.publicCoaches(sql);
      const me = list.find(c => c.slug === 'pg-budi');
      assert.deepEqual(me, { slug: 'pg-budi', build: 'lib', brand: 'Budi Santoso', place: { name: 'Gym Sehat', city: 'Purwokerto' } });
      assert.ok(!JSON.stringify(list).includes('@'), 'no email in the public list');
      assert.equal((await store.load('pg-budi')).props.ADMIN_PIN, '482913');
    } finally {
      await sql.end();
    }
  });
}

test('signup: the first-steps guide goes only to coaches who sign up while its switch is on (T-3181)', async () => {
  for (const tour of [false, true]) {
    const { su, store, mails } = rig({ tour });
    const s = await su.start(FORM, '1.1.1.1');
    await su.verify({ id: s.id, code: codeOf(mails[0]) });
    assert.equal((await store.load('budi-fit')).props.COACH_TOUR, tour ? 'baru' : undefined);
  }
});

test('signup: code count', async () => {
  const { su, mails } = rig();
  const s = await su.start(FORM, '1.1.1.1');
  const right = codeOf(mails[0]);
  const wrong = Array.from({ length: 30 }, (_, i) => String(100000 + i)).filter(c => c !== right);
  const r = await Promise.all(wrong.map(code => su.verify({ id: s.id, code }).then(() => 'ok', e => e.message)));
  assert.equal(r.filter(m => /Sisa \d kali/.test(m)).length, 4);
  assert.equal(r.filter(m => m === 'ok').length, 0);
  await assert.rejects(su.verify({ id: s.id, code: right }), /terlalu sering/);
});
