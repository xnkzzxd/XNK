// Phase V (T-3127): a rehearsal copy holds the clients' real push subscriptions and addresses, so it never sends a
// push, and email goes only to the coach's own NOTIF_EMAIL.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv } = require('../../pt-scheduler/tests/fixtures.js');

async function setup(props) {
  const env = seededEnv();
  const sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  const store = createMemoryStore();
  await store.put('c1', { sheets, props: Object.assign({}, env.props, props) });
  const sent = [], pushed = [];
  const eng = createEngine(gsSource(), {
    store, mailer: { send: async m => { sent.push(m); return 'ok'; } },
    push: { subject: 'https://x', fetch: async (u) => { pushed.push(u); return { status: 201, text: async () => '' }; } },
  });
  return { eng, sent, pushed };
}
const mail = to => ({ to, subject: 'Tes', body: 'Halo' });

test('rehearsal copy: email only to the coach\'s own address, never to anyone else', async () => {
  const { eng, sent } = await setup({ XNK_REHEARSAL: 'true', NOTIF_EMAIL: 'Coach@Example.com' });
  await eng.call('c1', '_mailSend_', [mail('coach@example.com')]);
  await eng.call('c1', '_mailSend_', [mail('client@example.com')]);
  await eng.call('c1', '_mailSend_', [mail('coach@example.com, client@example.com')]);
  assert.deepEqual(sent.map(m => m.to), ['coach@example.com']);
});

test('rehearsal copy without NOTIF_EMAIL sends no email at all', async () => {
  const { eng, sent } = await setup({ XNK_REHEARSAL: 'true', NOTIF_EMAIL: '' });
  await eng.call('c1', '_mailSend_', [mail('coach@example.com')]);
  assert.equal(sent.length, 0);
});

test('rehearsal copy never sends a push; a live coach does', async () => {
  const r = await setup({ XNK_REHEARSAL: 'true', PUSH_VAPID_PUBLIC: 'B' + 'x'.repeat(86) });
  assert.equal((await r.eng.sendPush('c1')).skipped, 'gladi');
  assert.equal(r.pushed.length, 0);
  const live = await setup({});
  assert.notEqual((await live.eng.sendPush('c1')).skipped, 'gladi');
});

test('without the flag, email goes to whoever the code addresses (unchanged)', async () => {
  const { eng, sent } = await setup({ NOTIF_EMAIL: 'coach@example.com' });
  await eng.call('c1', '_mailSend_', [mail('client@example.com')]);
  assert.deepEqual(sent.map(m => m.to), ['client@example.com']);
});
