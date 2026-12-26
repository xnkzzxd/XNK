// Phase V (T-3122): the new engine signs (VAPID) and encrypts (aes128gcm) Web Push itself.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const nodeCrypto = require('crypto');
const P = require('../adapters/push.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { seededEnv, ADMIN_PIN, KEY_A } = require('../../pt-scheduler/tests/fixtures.js');

const subtle = globalThis.crypto.subtle;
const hmac = (k, d) => nodeCrypto.createHmac('sha256', k).update(d).digest();

// A browser's side: its key pair and auth secret, and the RFC 8291 decryption.
function browser() {
  const ecdh = nodeCrypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = nodeCrypto.randomBytes(16);
  return {
    p256dh: P.b64u(new Uint8Array(ecdh.getPublicKey())), auth: P.b64u(new Uint8Array(auth)),
    decrypt(body) {
      const b = Buffer.from(body);
      const salt = b.subarray(0, 16), rs = b.readUInt32BE(16), idlen = b[20], asPub = b.subarray(21, 21 + idlen), ct = b.subarray(21 + idlen);
      assert.equal(rs, 4096);
      const secret = ecdh.computeSecret(asPub);
      const ikm = hmac(hmac(auth, secret), Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), asPub, Buffer.from([1])]));
      const prk = hmac(salt, ikm);
      const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
      const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);
      const d = nodeCrypto.createDecipheriv('aes-128-gcm', cek, nonce);
      d.setAuthTag(ct.subarray(ct.length - 16));
      const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
      assert.equal(plain[plain.length - 1], 2, 'last-record delimiter');
      return plain.subarray(0, plain.length - 1).toString('utf8');
    },
  };
}
async function vapidKeys() {
  const k = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await subtle.exportKey('jwk', k.privateKey);
  return { publicKey: P.b64u(new Uint8Array(await subtle.exportKey('raw', k.publicKey))), privateKey: jwk.d, verifyKey: k.publicKey };
}

test('encryption: a browser decrypts what the engine sends', async () => {
  const b = browser();
  const body = await P.encrypt(JSON.stringify({ title: 'Halo', body: 'Sesi besok 07:00' }), b.p256dh, b.auth);
  assert.deepEqual(JSON.parse(b.decrypt(body)), { title: 'Halo', body: 'Sesi besok 07:00' });
});

test('VAPID: ES256 JWT for the push service origin, signed with the private key', async () => {
  const v = await vapidKeys();
  const h = await P.vapidHeader('https://fcm.googleapis.com/fcm/send/abc', v.publicKey, v.privateKey, 'https://xnk.web.id', 1000);
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
  assert.ok(m, h);
  assert.equal(m[4], v.publicKey);
  const claims = JSON.parse(Buffer.from(m[2], 'base64url').toString());
  assert.deepEqual(claims, { aud: 'https://fcm.googleapis.com', exp: 1000 + 12 * 3600, sub: 'https://xnk.web.id' });
  const ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, v.verifyKey, P.unb64u(m[3]), new TextEncoder().encode(m[1] + '.' + m[2]));
  assert.equal(ok, true);
});

test('send: status codes map like the relay (ok / gone / fail); unknown push hosts are never called', async () => {
  const v = Object.assign(await vapidKeys(), { subject: 'https://xnk.web.id' });
  const b = browser();
  const msg = endpoint => ({ endpoint, p256dh: b.p256dh, auth: b.auth, payload: { title: 't' } });
  const called = [];
  const fake = code => async url => { called.push(url); return { status: code, arrayBuffer: async () => new ArrayBuffer(0) }; };
  assert.equal(await P.send(msg('https://fcm.googleapis.com/fcm/send/x'), v, fake(201)), 'ok');
  assert.equal(await P.send(msg('https://fcm.googleapis.com/fcm/send/x'), v, fake(410)), 'gone');
  assert.equal(await P.send(msg('https://fcm.googleapis.com/fcm/send/x'), v, fake(500)), 'fail');
  assert.equal(await P.send(msg('https://evil.example/x'), v, fake(201)), 'gone');
  assert.equal(called.length, 3);
});

async function setup(props) {
  const env = seededEnv();
  const sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  const store = createMemoryStore();
  await store.put('c1', { sheets, props: Object.assign({}, env.props, props) });
  const sent = [];
  const eng = createEngine(gsSource(), { store, push: { subject: 'https://xnk.web.id', fetch: async (url, opt) => { sent.push({ url, opt }); return { status: 201, arrayBuffer: async () => new ArrayBuffer(0) }; } } });
  const post = (fn, args) => eng.handle('c1', JSON.stringify({ fn, args })).then(r => ({ res: JSON.parse(r.text), stats: r.stats }));
  return { store, eng, post, sent };
}

test('engine: a coach alert is planned by the unchanged server code, sent here, and acknowledged', async () => {
  const v = await vapidKeys();
  const { eng, post, sent, store } = await setup({ PUSH_VAPID_PUBLIC: v.publicKey, PUSH_VAPID_PRIVATE: v.privateKey, PUSH_RELAY_SECRET: 'r'.repeat(32) });
  const tok = (await post('adminLogin', [ADMIN_PIN])).res.data.token;
  const b = browser();
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/device-1', keys: { p256dh: b.p256dh, auth: b.auth } };
  assert.equal((await post('saveAdminPush', [tok, sub, 'HP'])).res.ok, true);
  await eng.call('c1', '_pushEvent_', [{ target: 'admin', kind: 'perpanjangan', slot: 'R1', title: 'Minta perpanjang paket', body: 'Sari minta perpanjang.' }]);
  const r = await eng.sendPush('c1');
  assert.deepEqual({ sent: r.sent, gone: r.gone, failed: r.failed }, { sent: 1, gone: 0, failed: 0 });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, sub.endpoint);
  assert.match(sent[0].opt.headers.authorization, /^vapid t=/);
  const payload = JSON.parse(b.decrypt(sent[0].opt.body));
  assert.equal(payload.title, 'Minta perpanjang paket');
  assert.equal(payload.kind, 'perpanjangan');
  const out = (await store.load('c1')).sheets.PushOutbox;
  assert.equal(out[1][8], 'terkirim', 'acknowledged in the outbox like the relay did');
  assert.equal((await eng.sendPush('c1')).sent, 0, 'nothing sent twice');
});

test('engine: a hub coach (no private key on its server) uses the hub key only for the hub public key', async () => {
  const hub = await vapidKeys(), other = await vapidKeys();
  for (const [pub, expectSent] of [[hub.publicKey, 1], [other.publicKey, 0]]) {
    const { eng, post, store } = await setup({ PUSH_VAPID_PUBLIC: pub, PUSH_VAPID_PRIVATE: other.privateKey, PUSH_RELAY_SECRET: 'r'.repeat(32), HUB_SECRET: 'h'.repeat(32) });
    const tok = (await post('adminLogin', [ADMIN_PIN])).res.data.token;
    const b = browser();
    await post('saveAdminPush', [tok, { endpoint: 'https://fcm.googleapis.com/fcm/send/d2', keys: { p256dh: b.p256dh, auth: b.auth } }, 'HP']);
    await eng.call('c1', '_pushEvent_', [{ target: 'admin', kind: 'perpanjangan', slot: 'R2', title: 'T', body: 'B' }]);
    const got = [];
    const hubEng = createEngine(gsSource(), { store, push: { hubPublic: hub.publicKey, hubPrivate: hub.privateKey,
      fetch: async (u, o) => { got.push(o); return { status: 201, arrayBuffer: async () => new ArrayBuffer(0) }; } } });
    const r = await hubEng.sendPush('c1');
    assert.equal(r.sent, expectSent, pub === hub.publicKey ? 'hub key matches' : 'never signs with a key that does not match');
    if (expectSent) assert.match(got[0].headers.authorization, new RegExp('k=' + hub.publicKey + '$'));
    else assert.equal(r.skipped, 'tanpa-kunci');
  }
});

test('engine: a request that queues a push says so (the function sends right after answering)', async () => {
  const v = await vapidKeys();
  const { post } = await setup({ PUSH_VAPID_PUBLIC: v.publicKey, PUSH_VAPID_PRIVATE: v.privateKey, PUSH_RELAY_SECRET: 'r'.repeat(32) });
  const tok = (await post('adminLogin', [ADMIN_PIN])).res.data.token;
  const b = browser();
  const save = await post('saveAdminPush', [tok, { endpoint: 'https://fcm.googleapis.com/fcm/send/d3', keys: { p256dh: b.p256dh, auth: b.auth } }, 'HP']);
  assert.equal(save.stats.push, undefined, 'saving a device queues nothing');
  const mt = (await post('memberLoginByKey', [KEY_A])).res.data.token;
  const req = await post('requestRenewal', [mt, 'P1']);
  assert.equal(req.res.ok, true, JSON.stringify(req.res));
  assert.equal(req.stats.push, true, 'a client asking to renew queues the coach alert');
});

// Fase AL Wave 4b: Android app devices ("fcm:<token>") go through FCM HTTP v1 with a service account.
async function fcmAccount() {
  const k = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const der = Buffer.from(await subtle.exportKey('pkcs8', k.privateKey)).toString('base64');
  const pem = '-----BEGIN PRIVATE KEY-----\n' + der.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
  return { fcm: { projectId: 'xnk-test-push', clientEmail: 'sender' + Math.random().toString(36).slice(2) + '@x.iam.gserviceaccount.com', privateKey: pem }, verifyKey: k.publicKey };
}
const FCM_TOK = 'dQw4w9WgXcQ:APA91b' + 'y'.repeat(140);

test('FCM: signed OAuth token (cached), one v1 message with text only; unregistered tokens are gone', async () => {
  const { fcm, verifyKey } = await fcmAccount();
  const calls = [];
  let sendStatus = 200, sendBody = {};
  const fetchImpl = async (url, opt) => {
    calls.push({ url, opt });
    if (url === 'https://oauth2.googleapis.com/token') return { ok: true, status: 200, json: async () => ({ access_token: 'at-1', expires_in: 3600 }) };
    return { ok: sendStatus === 200, status: sendStatus, json: async () => sendBody };
  };
  const m = { endpoint: 'fcm:' + FCM_TOK, p256dh: '', auth: '', payload: { title: 'Sesi besok', body: 'Sari 07:00', url: '/?buka=sesi', tag: 'sesi-besok', kind: 'sesi-besok' } };
  assert.equal(await P.send(m, {}, fetchImpl, fcm), 'ok');
  const jwt = new URLSearchParams(calls[0].opt.body).get('assertion').split('.');
  const claims = JSON.parse(Buffer.from(jwt[1], 'base64url').toString());
  assert.equal(claims.iss, fcm.clientEmail);
  assert.equal(claims.scope, 'https://www.googleapis.com/auth/firebase.messaging');
  assert.equal(await subtle.verify('RSASSA-PKCS1-v1_5', verifyKey, Buffer.from(jwt[2], 'base64url'), Buffer.from(jwt[0] + '.' + jwt[1])), true);
  assert.equal(calls[1].url, 'https://fcm.googleapis.com/v1/projects/xnk-test-push/messages:send');
  assert.equal(calls[1].opt.headers.authorization, 'Bearer at-1');
  const msg = JSON.parse(calls[1].opt.body).message;
  assert.equal(msg.token, FCM_TOK);
  assert.deepEqual(msg.notification, { title: 'Sesi besok', body: 'Sari 07:00' });
  assert.equal(msg.data.url, '/?buka=sesi');
  assert.equal(msg.android.notification.tag, 'sesi-besok');
  assert.equal(await P.send(m, {}, fetchImpl, fcm), 'ok');
  assert.equal(calls.filter(c => c.url.includes('oauth2')).length, 1, 'access token reused');
  sendStatus = 404; sendBody = { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } };
  assert.equal(await P.send(m, {}, fetchImpl, fcm), 'gone');
  sendStatus = 503; sendBody = {};
  assert.equal(await P.send(m, {}, fetchImpl, fcm), 'fail');
  assert.equal(await P.send(m, {}, fetchImpl, undefined), 'fail', 'no service account yet: kept, not sent');
  assert.equal(await P.send({ endpoint: 'fcm:bad token' }, {}, fetchImpl, fcm), 'gone');
});

test('engine: a client with the Android app gets the reminder through FCM', async () => {
  const v = await vapidKeys();
  const { fcm } = await fcmAccount();
  const env = seededEnv();
  const sheets = {};
  env.ss.sheets.forEach(s => { sheets[s.name] = s.rows; });
  const store = createMemoryStore();
  await store.put('c1', { sheets, props: Object.assign({}, env.props, { PUSH_VAPID_PUBLIC: v.publicKey, PUSH_VAPID_PRIVATE: v.privateKey, PUSH_RELAY_SECRET: 'r'.repeat(32) }) });
  const sent = [];
  const fetchImpl = async (url, opt) => {
    sent.push({ url, opt });
    return url.includes('oauth2') ? { ok: true, status: 200, json: async () => ({ access_token: 'at' }) } : { ok: true, status: 200, json: async () => ({}) };
  };
  const stats = [];
  const eng = createEngine(gsSource(), { store, push: { subject: 'https://xnk.web.id', fetch: fetchImpl, fcm, stats: async (t, r) => { stats.push([t, r.sent, r.failed, r.gone]); } } });
  const post = (fn, args) => eng.handle('c1', JSON.stringify({ fn, args })).then(r => JSON.parse(r.text));
  const tok = (await post('adminLogin', [ADMIN_PIN])).data.token;
  assert.equal((await post('saveAdminPush', [tok, { fcm: FCM_TOK }, 'Aplikasi Android'])).ok, true);
  await eng.call('c1', '_pushEvent_', [{ target: 'admin', kind: 'perpanjangan', slot: 'R2', title: 'Minta perpanjang paket', body: 'Sari minta perpanjang.' }]);
  const r = await eng.sendPush('c1');
  assert.equal(r.sent, 1);
  const send = sent.find(s => s.url.includes('messages:send'));
  assert.equal(JSON.parse(send.opt.body).message.notification.title, 'Minta perpanjang paket');
  assert.deepEqual(stats, [['c1', 1, 0, 0]], 'Wave 5: one stats call per run with something sent');
  await eng.sendPush('c1');
  assert.equal(stats.length, 1, 'an empty run reports nothing');
});

test('Fase AS Wave 3: a phone with the updated app gets the whole payload as data; the picture goes first when it is too long', () => {
  const p = { title: 'Sari booking sesi', body: 'Sen 28 Des 08.00', url: '/?buka=sesi&id=S1', tag: 'booking-S1', kind: 'booking', x: { pic: { t: 'hari', l: [['06:00', 'Sari']], m: 0 } } };
  const m = P.fcmMessage('t', p, true).message;
  assert.equal(m.notification, undefined, 'the app draws it, not Android');
  assert.deepEqual(JSON.parse(m.data.d), p); assert.equal(m.data.v, '2'); assert.equal(m.android.priority, 'high');
  const big = P.fcmMessage('t', Object.assign({}, p, { x: { pic: 'x'.repeat(4000) } }), true).message;
  assert.equal(JSON.parse(big.data.d).x, undefined); assert.equal(JSON.parse(big.data.d).title, p.title);
  assert.equal(P.fcmMessage('t', Object.assign({}, p, { body: 'x'.repeat(4000) }), true).message.notification.title, p.title, 'still too long: the older form');
  assert.equal(P.fcmMessage('t', p).message.notification.title, p.title);
  assert.equal(P.fcmMessage('t', p).message.data.d, undefined);
});
