// Phase V (T-3177): XNK HQ (xnk-pusat/src/Pusat.gs) on the engine as the tenant "hq" (prop XNK_BUILD=hq).
// HQ asks other servers (the coaches' Apps Script, GitHub) with UrlFetchApp, which is synchronous; the engine replays:
// it makes each new request between passes and runs the code again with the saved answers.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { createFetch, init } = require('../adapters/net.js');
const { gsSource } = require('../tools/gs-source.js');
const { hqBundle } = require('../tools/build-worker.js');

const HQ_GS = (() => { const g = {}; new Function('globalThis', hqBundle())(g); return g.XNK_WORKER_HQ.GS; })();
const EXEC = n => `https://script.google.com/macros/s/AKfycb${String(n).repeat(30)}/exec`;
const SECRET = n => String(n).repeat(40);
const SHA = 'c'.repeat(40);
const PUSH = 'p'.repeat(40);
const status = () => ({ at: 'x', lib: { hash: 'h', commit: SHA }, api: 1, triggers: { runReminderTick: 1 }, reminders: { enabled: false, lastTickAt: '' }, clients: { total: 12, active30d: 7 }, sessions: { done7d: 9, next7d: 5 } });

/** A fake internet: GitHub tags, hub.json, and coaches answering like Apps Script (POST → 302 → GET echo). */
function internet() {
  const log = [], echoes = {};
  const old = [];
  const coaches = {
    [EXEC(1)]: req => (req.fn === 'hubStatus' && req.args[0] === SECRET(1) ? { ok: true, data: status() } : { ok: false, error: 'Permintaan tidak valid.' }),
    // The old Apps Script HQ after the move: only the Google helper (Drive backups), guarded by the push secret.
    [EXEC(9)]: req => {
      if (req.fn !== 'pusatOld' || req.args[0] !== PUSH) return { ok: false, error: 'Permintaan tidak valid.' };
      old.push(req.args.slice(1));
      if (req.args[1] === 'info') return { ok: true, data: { backups: { claudia: { at: '2026-12-08T19:00:00Z', okAt: '2026-12-08T19:00:00Z', fileUrl: 'https://docs.google.com/b', rows: 321, error: '', fails: 0, queued: false, running: false } }, final: {} } };
      return { ok: true, data: { started: 'backup', slug: req.args[2], queued: true } };
    },
  };
  const hub = { coaches: [{ slug: 'claudia', exec: EXEC(1) }] };
  async function fetchAsync(url, o) {
    log.push({ url, o });
    const r = (code, body, headers) => ({ code, text: typeof body === 'string' ? body : JSON.stringify(body), headers: headers || {} });
    if (url.includes('/matching-refs/tags/lib-v')) return r(200, [{ ref: 'refs/tags/lib-v11', object: { type: 'commit', sha: SHA } }]);
    if (url.startsWith('https://raw.githubusercontent.com/')) return r(200, hub);
    if (url.includes('/dispatches')) return r(204, '');
    if (coaches[url]) {
      if (o.followRedirects !== false) return r(200, '<!DOCTYPE html><html>Google</html>');
      const key = 'https://script.googleusercontent.com/macros/echo?k=' + log.length;
      echoes[key] = coaches[url](JSON.parse(o.payload));
      return r(302, '', { Location: key });
    }
    if (echoes[url] && o.method === 'get') return r(200, echoes[url]);
    return r(404, 'Not Found');
  }
  return { log, fetchAsync, old };
}

async function hqEngine(extraProps) {
  const store = createMemoryStore();
  const props = Object.assign({ XNK_BUILD: 'hq', PUSAT_PIN: 'pin-rahasia-1', PUSAT_ENROLL_CODE: 'kode-daftar-9', GITHUB_TOKEN: 'gh-test',
    PUSAT_PUSH_SECRET: PUSH, PUSAT_OLD_URL: EXEC(9),
    COACHES: JSON.stringify({ claudia: { exec: EXEC(1), secret: SECRET(1), at: '2026-11-17T00:00:00.000Z' } }) }, extraProps || {});
  await store.put('hq', { sheets: {}, props });
  const net = internet();
  const eng = createEngine(gsSource(), { store, variants: { hq: HQ_GS }, fetchBuilds: ['hq'], fetchAsync: net.fetchAsync });
  await eng.call('hq', 'setupPusat_', []);
  const post = (fn, args) => eng.handle('hq', JSON.stringify({ fn, args: args || [] })).then(r => Object.assign(JSON.parse(r.text), { stats: r.stats }));
  return { store, net, eng, post };
}

test('hq: login, overview and a check that asks the coach through the 302 hop, saved once', async () => {
  const { store, net, post } = await hqEngine();
  const login = await post('pusatLogin', ['pin-rahasia-1']);
  assert.equal(login.ok, true, JSON.stringify(login));
  const token = login.data.token;

  const ov = await post('pusatOverview', [token]);
  assert.equal(ov.ok, true, ov.error);
  assert.deepEqual(ov.data.coaches.map(c => c.slug), ['claudia']);
  assert.equal(ov.data.latest.version, 11, 'GitHub tags read through the replay');

  net.log.length = 0;
  const ck = await post('pusatCheck', [token, 'claudia']);
  assert.equal(ck.ok, true, ck.error);
  const st = ck.data.coaches[0].status;
  assert.equal(st.ok, true, JSON.stringify(st.problems));
  assert.equal(st.data.clients.active30d, 7);
  const posts = net.log.filter(f => f.url === EXEC(1));
  assert.equal(posts.length, 1, 'the coach is asked exactly once although the code ran several passes');
  assert.equal(JSON.parse(posts[0].o.payload).args[0], SECRET(1));
  assert.ok(ck.stats.fetches >= 2, 'POST + echo GET');
  const saved = (await store.load('hq')).props;
  assert.equal(JSON.parse(saved.ST_claudia).ok, true, 'status saved after the last pass');
  assert.equal(JSON.parse(saved.HIST_claudia).length, 1);
});

test('hq: a GitHub action with an effect is sent once', async () => {
  const { net, post } = await hqEngine();
  const token = (await post('pusatLogin', ['pin-rahasia-1'])).data.token;
  net.log.length = 0;
  const r = await post('pusatAction', [token, 'bangun', '']);
  assert.equal(r.ok, true, r.error);
  assert.equal(net.log.filter(f => f.url.includes('/dispatches')).length, 1);
});

test('hq: the daily check runs as a trigger on the engine and emails nothing when all is well', async () => {
  const { eng, store } = await hqEngine();
  const t = (await store.load('hq')).triggers.map(x => x.h).sort();
  assert.ok(t.includes('runPusatDaily') && t.includes('runPusatPushKick'), JSON.stringify(t));
  await eng.trigger('hq', 'runPusatDaily');
  assert.equal(JSON.parse((await store.load('hq')).props.ST_claudia).ok, true);
});

test('hq: coaches (other builds) never get the network', async () => {
  const store = createMemoryStore();
  await store.put('own', { sheets: {}, props: {} });
  let calls = 0;
  const eng = createEngine(gsSource(), { store, variants: { hq: HQ_GS }, fetchBuilds: ['hq'], fetchAsync: async () => { calls++; return { code: 200, text: '', headers: {} }; } });
  const inst = eng.instance({ tenant: 'own', sheets: {}, props: {}, cache: {} });
  assert.throws(() => inst.lookup('UrlFetchApp').fetch('https://example.com'), /belum tersedia/);
  assert.equal(calls, 0);
});

test('net: UrlFetchApp options become one fetch, the answer comes back like UrlFetchApp reports it', async () => {
  assert.deepEqual(init({ method: 'post', payload: '{"a":1}', contentType: 'text/plain', headers: { A: 'b' }, followRedirects: false }),
    { method: 'POST', headers: { A: 'b', 'content-type': 'text/plain' }, redirect: 'manual', body: '{"a":1}' });
  assert.deepEqual(init({}), { method: 'GET', headers: {}, redirect: 'follow' });
  const f = createFetch(async (url, o) => ({ status: 302, headers: new Map([['location', 'https://x/echo']]), text: async () => '' }));
  const r = await f('https://a/exec', { method: 'post', followRedirects: false });
  assert.equal(r.code, 302);
  assert.equal(r.headers.Location, 'https://x/echo');
  await assert.rejects(f('http://a/'), /https/);
});

test('hq: Drive backups stay on the old Apps Script HQ; status and the button go there, setup shows all fine', async () => {
  const { net, post, store } = await hqEngine();
  const trig = (await store.load('hq')).triggers.map(x => x.h);
  assert.ok(!trig.includes('runPusatBackup'), 'no Drive trigger on the engine');
  const token = (await post('pusatLogin', ['pin-rahasia-1'])).data.token;
  const ov = await post('pusatOverview', [token]);
  assert.equal(ov.data.coaches[0].backup.rows, 321);
  assert.equal(ov.data.setup.ok, true, JSON.stringify(ov.data.setup));
  const again = await post('pusatOverview', [token]);
  assert.equal(again.data.coaches[0].backup.rows, 321);
  assert.equal(net.old.filter(x => x[0] === 'info').length, 1, 'old HQ asked once, then the 10-minute copy');
  const b = await post('pusatAction', [token, 'backup', 'claudia']);
  assert.equal(b.ok, true, b.error);
  assert.deepEqual(net.old.filter(x => x[0] === 'backup').map(x => x[1]), ['claudia']);
});
