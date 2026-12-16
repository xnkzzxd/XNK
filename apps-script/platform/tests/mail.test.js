// Phase V (T-3123): email on the new engine goes through Resend after the rows are saved, with a per-coach daily cap.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createResendMail, recipients } = require('../adapters/mail.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv } = require('../../pt-scheduler/tests/fixtures.js');

async function setup(opts) {
  const env = seededEnv();
  const sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  const store = createMemoryStore();
  await store.put('c1', { sheets, props: Object.assign({}, env.props) });
  const sent = [];
  const mailer = opts.noMailer ? undefined : { send: async m => { if (opts.fail) throw new Error('down'); sent.push(m); return 'ok'; } };
  const eng = createEngine(gsSource(), Object.assign({ store, mailer }, opts.engine || {}));
  return { store, eng, sent };
}
const msg = i => ({ to: 'coach@example.com', subject: 'Tes ' + i, htmlBody: '<p>Halo</p>' });

test('email is sent after the save, counted per WIB day, and the code\'s own reserve keeps working', async () => {
  const { eng, sent, store } = await setup({ engine: { mailCap: 13 } });   // MAIL_RESERVE 10: only 3 may go out
  const results = [];
  for (let i = 1; i <= 5; i++) results.push((await eng.call('c1', '_mailSend_', [msg(i)])).value);
  assert.deepEqual(results, [true, true, true, false, false]);
  assert.deepEqual(sent.map(m => m.subject), ['Tes 1', 'Tes 2', 'Tes 3']);
  assert.equal(sent[0].html, '<p>Halo</p>');
  assert.equal((await store.load('c1')).mailSent.n, 3);
  const snap = await store.load('c1');
  assert.match(JSON.stringify(snap.props), /mailSkipped/, 'Kuota.gs counted the skipped ones, as on Apps Script');
});

test('without a mail provider nothing is sent and the quota reads 0 (the code skips quietly)', async () => {
  const { eng } = await setup({ noMailer: true });
  assert.equal((await eng.call('c1', '_mailSend_', [msg(1)])).value, false);
});

test('a provider failure is not counted and does not break the request', async () => {
  const { eng, store } = await setup({ fail: true });
  assert.equal((await eng.call('c1', '_mailSend_', [msg(1)])).value, true);
  assert.equal((await store.load('c1')).mailSent.n, undefined);
});

test('Resend request: recipients list, from name, html, key only in the header', async () => {
  const calls = [];
  const m = createResendMail({ key: 're_test_key', from: 'XNK <notif@xnkcoach.id>', fetch: async (url, o) => { calls.push({ url, o }); return { ok: true, status: 200, text: async () => '{"id":"1"}' }; } });
  await m.send({ to: 'a@x.id, bad, b@y.co.id', subject: 'Halo', html: '<b>x</b>', name: 'Coach Vinna' });
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].o.headers.authorization, 'Bearer re_test_key');
  const body = JSON.parse(calls[0].o.body);
  assert.deepEqual(body, { from: 'Coach Vinna <notif@xnkcoach.id>', to: ['a@x.id', 'b@y.co.id'], subject: 'Halo', html: '<b>x</b>' });
  assert.equal(calls[0].o.body.indexOf('re_test_key'), -1);
  assert.deepEqual(recipients('x'), []);
  await assert.rejects(() => m.send({ to: 'nobody', subject: 's', text: 't' }), /no valid recipient/);
  const bad = createResendMail({ key: 'k', fetch: async () => ({ ok: false, status: 422, text: async () => 'invalid' }) });
  await assert.rejects(() => bad.send({ to: 'a@x.id', subject: 's', text: 't' }), /422/);
});

// A write that emails runs under the coach lock; the day's count is saved with its own commit, which
// takes the same lock. On Postgres that waited on itself until the request timed out (live, 2026-12-06),
// so the count was never saved. The emails now go out after the lock is released.
if (process.env.XNK_PG_URL) {
  const postgres = require('postgres');
  const { createPgStore } = require('../adapters/pg-store.js');
  const { applySchema } = require('./pg-schema.js');
  const sql = postgres(process.env.XNK_PG_URL, { max: 4, onnotice: () => {} });
  test('postgres store: a write that sends an email saves the day\'s count (no wait on its own lock)', async () => {
    await applySchema(sql);
    const store = createPgStore(sql);
    const T = 'mail-pg';
    await store.drop(T);
    const env = seededEnv();
    const sheets = {};
    env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
    await store.put(T, { sheets, props: Object.assign({}, env.props, { NOTIF_EMAIL: 'coach@example.com' }) });
    const sent = [];
    const eng = createEngine(gsSource(), { store, mailer: { send: async m => { sent.push(m); return 'ok'; } }, log: () => {} });
    const price = sheets.PriceList[1][0];
    const body = JSON.stringify({ fn: 'registerNewClient', args: [{ consent: true, name: 'Tes Surel', phone: '081299988877', packageId: price }] });
    const r = await Promise.race([eng.handle(T, body), new Promise((_, no) => setTimeout(() => no(new Error('waited on its own lock')), 8000))]);
    assert.equal(JSON.parse(r.text).ok, true, r.text);
    assert.equal(r.stats.mail, 1);
    assert.equal(sent.length, 1);
    assert.equal((await store.load(T)).mailSent.n, 1);
    await store.drop(T);
  });
  test.after(() => sql.end());
}
