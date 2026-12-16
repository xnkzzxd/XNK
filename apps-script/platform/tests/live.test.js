'use strict';
// T-3184: live "changed" signals (adapters/live.js) on the engine.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const L = require('../adapters/live.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv, KEY_A, ADMIN_PIN, wibSlot } = require('../../pt-scheduler/tests/fixtures.js');

const GS = gsSource();
const T = 'coach-live';
const LIVE = { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'anon-key', salt: 'salt-for-tests' };
const post = (eng, fn, args) => eng.handle(T, JSON.stringify({ fn, args: args || [] })).then(r => ({ res: JSON.parse(r.text), stats: r.stats }));
async function setup(live) {
  const env = seededEnv(), sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  const store = createMemoryStore();
  await store.put(T, { sheets, props: Object.assign({}, env.props) });
  return createEngine(GS, { store, live });
}

test('topic names and token hash match the browser (WebCrypto SHA-256 / HMAC-SHA256)', () => {
  assert.equal(L.topic('s', 'xnk', 'a'), 'xl-' + crypto.createHmac('sha256', 's').update('xnk|a').digest('hex').slice(0, 40));
  assert.equal(L.sig('tok-ü'), crypto.createHash('sha256').update('tok-ü').digest('hex').slice(0, 12));
  assert.equal(L.sig(''), '');
  assert.notEqual(L.topic('s', 'xnk', 'm:PT-A'), L.topic('s', 'xnk', 'm:PT-B'));
  assert.notEqual(L.topic('s', 'xnk', 'a'), L.topic('s', 'other', 'a'));
});

test('scopes come only from the cache versions of a saved run', () => {
  const d = k => ({ dirty: true, cache: { set: Object.fromEntries(k.map(x => [x, {}])) } });
  assert.deepEqual(L.scopes(d(['adm:ver', 'mv:PT-A', 'am:x'])).sort(), ['a', 'm:PT-A']);
  assert.deepEqual(L.scopes(d(['mv:*', 'openslots:ver', 'shared:ver'])), ['all']);
  assert.deepEqual(L.scopes(Object.assign(d(['adm:ver']), { dirty: false })), []);
});

test('bootstraps carry their own topics; other answers and failures are untouched', async () => {
  const eng = await setup(LIVE);
  const tok = (await post(eng, 'adminLogin', [ADMIN_PIN])).res.data.token;
  const boot = await post(eng, 'getAdminBootstrap', [tok]);
  assert.deepEqual(boot.res.data.live, { url: LIVE.url, key: 'anon-key', ch: [L.topic(LIVE.salt, T, 'a')] });
  const mt = (await post(eng, 'memberLoginByKey', [KEY_A])).res.data.token;
  const pb = await post(eng, 'getPortalBootstrap', [mt]);
  const id = String(pb.res.data.profile.id);
  assert.deepEqual(pb.res.data.live.ch, [L.topic(LIVE.salt, T, 'all'), L.topic(LIVE.salt, T, 'm:' + id)]);
  const anon = await post(eng, 'getPortalBootstrap', ['']);
  assert.equal(anon.res.ok, true);
  assert.equal('live' in anon.res.data, false, 'not logged in: no live topics');
  const bad = await post(eng, 'getAdminBootstrap', ['nope']);
  assert.equal(bad.res.ok, false);
  assert.equal(JSON.stringify(bad.res).includes('xl-'), false);
});

test('a client booking signals the coach and that client, with the saving token hash; without live config nothing changes', async () => {
  const eng = await setup(LIVE);
  const mt = (await post(eng, 'memberLoginByKey', [KEY_A])).res.data.token;
  const id = String((await post(eng, 'getPortalBootstrap', [mt])).res.data.profile.id);
  const book = await post(eng, 'clientBookSchedule', [mt, wibSlot(5)]);
  assert.equal(book.res.ok, true, JSON.stringify(book.res));
  const topics = book.stats.live.map(m => m.topic);
  assert.ok(topics.includes(L.topic(LIVE.salt, T, 'a')), 'coach panel');
  assert.ok(topics.includes(L.topic(LIVE.salt, T, 'm:' + id)), 'own portal (other devices)');
  assert.ok(topics.includes(L.topic(LIVE.salt, T, 'all')), 'free hours changed for every client');
  book.stats.live.forEach(m => { assert.equal(m.event, 'c'); assert.deepEqual(m.payload, { s: L.sig(mt) }); });
  // Reads never signal.
  assert.equal((await post(eng, 'getPortalBootstrap', [mt])).stats.live, undefined);

  const plain = await setup(undefined);
  const mt2 = (await post(plain, 'memberLoginByKey', [KEY_A])).res.data.token;
  const pb = await post(plain, 'getPortalBootstrap', [mt2]);
  assert.equal('live' in pb.res.data, false);
  assert.equal((await post(plain, 'clientBookSchedule', [mt2, wibSlot(6)])).stats.live, undefined);
});

test('send: Realtime REST broadcast with the service key only', async () => {
  const calls = [];
  const fake = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 202 }; };
  const n = await L.send(Object.assign({ serviceKey: 'svc' }, LIVE), [{ topic: 'xl-1', event: 'c', payload: { s: 'x' } }], fake);
  assert.equal(n, 1);
  assert.equal(calls[0].url, LIVE.url + '/realtime/v1/api/broadcast');
  assert.equal(calls[0].init.headers.apikey, 'svc');
  assert.deepEqual(JSON.parse(calls[0].init.body), { messages: [{ topic: 'xl-1', event: 'c', payload: { s: 'x' } }] });
  assert.equal(await L.send(LIVE, [{ topic: 'x' }], fake), 0, 'no service key: nothing sent');
});

test('perpanjang: the client asks → the coach panel is signalled; the coach approves → that client is signalled', async () => {
  const eng = await setup(LIVE);
  const mt = (await post(eng, 'memberLoginByKey', [KEY_A])).res.data.token;
  const id = String((await post(eng, 'getPortalBootstrap', [mt])).res.data.profile.id);
  const ask = await post(eng, 'requestRenewal', [mt, 'P1', '']);
  assert.equal(ask.res.ok, true, JSON.stringify(ask.res));
  assert.ok(ask.stats.live.some(m => m.topic === L.topic(LIVE.salt, T, 'a')), 'coach panel');
  const tok = (await post(eng, 'adminLogin', [ADMIN_PIN])).res.data.token;
  const rid = (await post(eng, 'getAdminMore', [tok, 1, 2027])).res.data.renewals.find(r => String(r.memberId) === id).id;
  const ok = await post(eng, 'decideRenewal', [tok, rid, true]);
  assert.equal(ok.res.ok, true, JSON.stringify(ok.res));
  assert.ok(ok.stats.live.some(m => m.topic === L.topic(LIVE.salt, T, 'm:' + id)), 'client portal');
  assert.ok(ok.stats.live.every(m => m.payload.s === L.sig(tok)));
});

test('a coach save of panel-only data (no version bump) still signals the other coach devices; a client one does not', async () => {
  const eng = await setup(LIVE);
  const tok = (await post(eng, 'adminLogin', [ADMIN_PIN])).res.data.token;
  assert.equal(L.isAdminToken(tok), true);
  const r = await post(eng, 'markSchedulesAsRead', [tok]);
  assert.equal(r.res.ok, true, JSON.stringify(r.res));
  if (r.stats.saved) assert.deepEqual(r.stats.live.map(m => m.topic), [L.topic(LIVE.salt, T, 'a')]);
  const mt = (await post(eng, 'memberLoginByKey', [KEY_A])).res.data.token;
  assert.equal(L.isAdminToken(mt), false);
  const fake = { dirty: true, cache: { set: {} } };
  assert.deepEqual(L.messages(LIVE, T, fake, JSON.stringify({ fn: 'markGuideSeen', args: [mt] })), []);
  assert.equal(L.messages(LIVE, T, fake, JSON.stringify({ fn: 'x', args: [tok] }))[0].topic, L.topic(LIVE.salt, T, 'a'));
});
