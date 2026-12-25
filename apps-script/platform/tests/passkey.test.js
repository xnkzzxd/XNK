'use strict';
// T-3700: passkey login on the engine, with a software authenticator (node:crypto) in place of the phone.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const P = require('../adapters/passkey.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv, ADMIN_PIN } = require('../../pt-scheduler/tests/fixtures.js');

const T = 'coach-pk', HOST = 'coach.xnkcoach.id', ORIGIN = 'https://' + HOST;
const ANDROID = 'android:apk-key-hash:' + Buffer.from(require('../app/android.json').sha256[0].replace(/:/g, ''), 'hex').toString('base64url');
const b64 = b => Buffer.from(b).toString('base64url');
const sha = b => crypto.createHash('sha256').update(b).digest();

async function setup(props) {
  const env = seededEnv(), sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  const store = createMemoryStore(), state = { now: Date.now() };
  await store.put(T, { sheets, props: Object.assign({}, env.props, { PASSKEY_ENABLED: 'true' }, props) });
  const eng = createEngine(gsSource(), { store });
  const call = async (fn, ...args) => JSON.parse((await eng.handle(T, JSON.stringify({ fn, args }))).text);
  const ok = async (fn, ...args) => { const r = await call(fn, ...args); assert.equal(r.ok, true, fn + ': ' + r.error); return r.data; };
  return { call, ok, store, state, token: (await ok('adminLogin', ADMIN_PIN)).token };
}

const cbor = v => {
  const head = (m, n) => n < 24 ? Buffer.from([m << 5 | n]) : n < 256 ? Buffer.from([m << 5 | 24, n]) : Buffer.from([m << 5 | 25, n >> 8, n & 255]);
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error('cbor');
};
function device(alg) {
  const pair = alg === 'RS256' ? crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }) : crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = pair.publicKey.export({ format: 'jwk' }), id = crypto.randomBytes(32), B = s => Buffer.from(s, 'base64url');
  const cose = alg === 'RS256' ? new Map([[1, 3], [3, -257], [-1, B(jwk.n)], [-2, B(jwk.e)]]) : new Map([[1, 2], [3, -7], [-1, 1], [-2, B(jwk.x)], [-3, B(jwk.y)]]);
  const client = (type, ch, o) => Buffer.from(JSON.stringify({ type, challenge: b64(ch), origin: o.origin || ORIGIN, crossOrigin: !!o.cross }));
  const authData = (flags, count, o) => { const c = Buffer.alloc(4); c.writeUInt32BE(count); return Buffer.concat([sha(o.rp || HOST), Buffer.from([o.flags == null ? flags : o.flags]), c]); };
  return {
    id: b64(id),
    create(ch, o) {
      o = o || {};
      const len = Buffer.from([0, id.length]);
      const auth = Buffer.concat([authData(0x45, 0, o), Buffer.alloc(16), len, id, cbor(cose)]);
      return { client: b64(client('webauthn.create', ch, o)), att: b64(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', auth]]))), name: 'Tes <b>' };
    },
    get(ch, o) {
      o = o || {};
      const auth = authData(0x05, o.count || 0, o), c = client(o.type || 'webauthn.get', ch, o);
      return { id: b64(id), client: b64(c), auth: b64(auth), sig: b64(crypto.sign('sha256', Buffer.concat([auth, sha(c)]), pair.privateKey)) };
    },
  };
}
const add = async (s, d, tok, o) => s.ok('addPasskey', tok || s.token, d.create((await s.ok('getPasskeys', tok || s.token)).challenge, o));
const login = async (s, d, o) => s.call('passkeyLogin', d.get((await s.ok('getPasskeyLogin')).challenge, o));

for (const alg of ['ES256', 'RS256']) {
  test('add a passkey, log in with it, remove it (' + alg + ')', async () => {
    const s = await setup(), d = device(alg);
    assert.deepEqual(await s.ok('getPasskeyLogin'), { on: false }, 'no button before the first passkey');
    const r = await add(s, d);
    assert.equal(r.list.length, 1);
    assert.equal(r.list[0].name, 'Tes b');
    for (let i = 0; i < 5; i++) {   // signatures vary in DER length
      const l = await login(s, d);
      assert.equal(l.ok, true, l.error);
      assert.equal((await s.ok('getAdminBootstrap', l.data.token)).passkey.n, 1);
    }
    assert.equal((await s.ok('removePasskey', s.token, r.list[0].id)).list.length, 0);
    assert.deepEqual(await s.ok('getPasskeyLogin'), { on: false });
  });
}

test('the Android app (its own origin) works', async () => {
  const s = await setup(), d = device();
  await add(s, d, null, { origin: ANDROID });
  assert.equal((await login(s, d, { origin: ANDROID })).ok, true);
});

test('off without the switch: no list, no login, no bootstrap part', async () => {
  const s = await setup({ PASSKEY_ENABLED: '' });
  assert.deepEqual(await s.ok('getPasskeyLogin'), { on: false });
  assert.equal((await s.ok('getAdminBootstrap', s.token)).passkey, null);
  assert.equal((await s.call('addPasskey', s.token, device().create('x'))).ok, false);
  assert.equal((await s.call('passkeyLogin', device().get('x'))).ok, false);
});

test('forged or replayed logins are refused', async () => {
  const s = await setup(), d = device(), other = device();
  await add(s, d);
  const ch = async () => (await s.ok('getPasskeyLogin')).challenge;
  const bad = async (what, res) => { const r = await s.call('passkeyLogin', res); assert.equal(r.ok, false, what); assert.equal(r.data, undefined); };
  const good = d.get(await ch());
  await bad('wrong key', Object.assign(other.get(await ch()), { id: d.id }));
  await bad('unknown passkey', other.get(await ch()));
  await bad('broken signature', Object.assign({}, good, { sig: good.sig.slice(0, -4) + 'AAAA' }));
  await bad('other site', d.get(await ch(), { origin: 'https://evil.example' }));
  await bad('look-alike', d.get(await ch(), { origin: ORIGIN + '.evil.example' }));
  await bad('other address of the passkey', d.get(await ch(), { rp: 'evil.example' }));
  await bad('no finger, face or screen lock', d.get(await ch(), { flags: 1 }));
  await bad('inside another page', d.get(await ch(), { cross: true }));
  await bad('not a login answer', d.get(await ch(), { type: 'webauthn.create' }));
  await bad('made-up challenge', d.get('zzzzzzzzz.abc.def'));
  await bad('challenge for adding', d.get((await s.ok('getPasskeys', s.token)).challenge));
  for (const x of [null, {}, { id: d.id }, { id: d.id, client: '!!', auth: '', sig: '' }]) await bad('rubbish', x);
  assert.equal((await s.call('passkeyLogin', good)).ok, true);
  await bad('the same answer twice', good);
  assert.equal((await login(s, d, { count: 5 })).ok, true);
  await bad('counter went back', d.get(await ch(), { count: 5 }));
});

test('an expired challenge is refused', async () => {
  const s = await setup(), d = device();
  await add(s, d);
  const c = (await s.ok('getPasskeyLogin')).challenge, real = Date.now;
  Date.now = () => real() + 6 * 60000;
  try { assert.match((await s.call('passkeyLogin', d.get(c))).error, /Waktu habis/); } finally { Date.now = real; }
});

test('changing the PIN ends every passkey of that login, also when the old PIN comes back', async () => {
  const s = await setup(), d = device();
  await add(s, d);
  const t2 = (await s.ok('changeAdminPin', s.token, ADMIN_PIN, '975310')).token;
  assert.equal((await s.ok('getPasskeys', t2)).list.length, 0);
  assert.deepEqual(await s.ok('getPasskeyLogin'), { on: false });
  await s.ok('changeAdminPin', t2, '975310', ADMIN_PIN);
  assert.deepEqual(await s.ok('getPasskeyLogin'), { on: false });
});

test('a team coach: own passkeys only, coach role after login, gone with the coach PIN', async () => {
  const s = await setup(), mine = device(), theirs = device();
  await add(s, mine);
  await s.ok('setCoachPin', s.token, 'C-1', '111111');
  const tok = (await s.ok('adminLogin', '111111')).token;
  await add(s, theirs, tok);
  assert.equal((await s.ok('getPasskeys', tok)).list.length, 1);
  const ownerKey = (await s.ok('getPasskeys', s.token)).list[0].id;
  await s.ok('removePasskey', tok, ownerKey);
  assert.equal((await s.ok('getPasskeys', s.token)).list.length, 1, 'a coach cannot remove the owner\'s passkey');
  assert.equal((await s.call('addPasskey', tok, device().create((await s.ok('getPasskeys', s.token)).challenge))).ok, false, 'a challenge belongs to one login');
  const l = await login(s, theirs);
  assert.equal(l.data.me.coachId, 'C-1');
  assert.equal((await s.call('getSettingsBundle', l.data.token)).ok, false);
  await s.ok('setCoachPin', s.token, 'C-1', '222222');
  assert.equal((await login(s, theirs)).ok, false);
  assert.equal((await login(s, mine)).data.me, undefined);
});

test('allowed addresses: the shared one and the coach\'s own, never the client app', async () => {
  const s = await setup({ SITE_URL: 'https://coachvin.my.id', PANEL_URL: '' });
  assert.deepEqual((await s.ok('getPasskeys', s.token)).hosts, [HOST, 'coachvin.my.id']);
  const d = device();
  await add(s, d, null, { origin: 'https://coachvin.my.id', rp: 'coachvin.my.id' });
  assert.equal((await login(s, d)).ok, false, 'a passkey belongs to one address');
  assert.equal((await login(s, d, { origin: 'https://coachvin.my.id', rp: 'coachvin.my.id' })).ok, true);
  const t = await setup({ SITE_URL: 'https://app.xnkcoach.id/xnk' });
  assert.deepEqual((await t.ok('getPasskeys', t.token)).hosts, [HOST]);
});

test('DER signatures: strict', () => {
  assert.throws(() => P.derToRaw(Uint8Array.from([0x30, 6, 2, 1, 1, 2, 1])));
  assert.equal(P.derToRaw(Uint8Array.from([0x30, 6, 2, 1, 1, 2, 1, 2]))[63], 2);
});
