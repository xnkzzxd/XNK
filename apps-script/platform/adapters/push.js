// Phase V (T-3122): Web Push sent by the new engine itself (Apps Script could not sign or encrypt a push, so a
// GitHub Actions workflow did it with the `web-push` package; moved coaches no longer need that relay).
// Standards: VAPID (RFC 8292, ES256 JWT) and message encryption aes128gcm (RFC 8291 / RFC 8188).
// Web Crypto only, so it runs in Deno (Supabase) and Node 20+. No keys are stored here: the caller passes them in.
'use strict';

const enc = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;
const TTL_SECONDS = 4 * 3600;   // same as tools/push-send.js

function b64u(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(s) {
  const t = String(s).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(t + '='.repeat((4 - t.length % 4) % 4)), c => c.charCodeAt(0));
}
function cat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  parts.forEach(p => { out.set(p, o); o += p.length; });
  return out;
}
async function hmac(key, data) {
  const k = await subtle().importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle().sign('HMAC', k, data));
}

/** VAPID header for one push service origin. pub / priv: base64url (65-byte public point, 32-byte private d). */
async function vapidHeader(endpoint, pub, priv, subject, nowSec) {
  const P = unb64u(pub);
  if (P.length !== 65 || P[0] !== 4) throw new Error('Kunci publik VAPID tidak valid.');
  const key = await subtle().importKey('jwk', { kty: 'EC', crv: 'P-256', d: priv, x: b64u(P.slice(1, 33)), y: b64u(P.slice(33)), ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: (nowSec || Math.floor(Date.now() / 1000)) + 12 * 3600, sub: subject })));
  const sig = new Uint8Array(await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body)));   // raw r||s, as JWS wants
  return 'vapid t=' + head + '.' + body + '.' + b64u(sig) + ', k=' + pub;
}

/** Encrypt one payload for one browser subscription (aes128gcm). Returns the request body. */
async function encrypt(payload, p256dh, auth, opts) {
  const o = opts || {};
  const ua = unb64u(p256dh), secret = unb64u(auth);
  if (ua.length !== 65 || secret.length < 16) throw new Error('Kunci perangkat tidak valid.');
  const eph = o.ephemeral || await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await subtle().exportKey('raw', eph.publicKey));
  const uaKey = await subtle().importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const prkKey = await hmac(secret, ecdh);
  const ikm = await hmac(prkKey, cat(enc.encode('WebPush: info\0'), ua, asPub, new Uint8Array([1])));
  const salt = o.salt || globalThis.crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const plain = cat(enc.encode(payload), new Uint8Array([2]));   // one record, delimiter 0x02
  if (plain.length > 4000) throw new Error('Pesan push terlalu panjang.');
  const k = await subtle().importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: nonce }, k, plain));
  const rs = new Uint8Array([0, 0, 16, 0]);   // record size 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

/** 'ok' | 'gone' (404/410: remove the device) | 'fail' (try again later), like tools/push-send.js classify(). */
const classify = status => (status >= 200 && status < 300 ? 'ok' : status === 404 || status === 410 ? 'gone' : 'fail');

/**
 * Send one message. m = { endpoint, p256dh, auth, payload }, vapid = { publicKey, privateKey, subject }.
 * Only endpoints of real push services are allowed (the server checked them when saving; checked again here).
 */
const HOST_OK = [/(^|\.)fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
async function send(m, vapid, fetchImpl, fcm) {
  if (/^fcm:/.test(String(m.endpoint || ''))) return sendFcm(m, fcm, fetchImpl);
  let u;
  try { u = new URL(m.endpoint); } catch (e) { return 'gone'; }
  if (u.protocol !== 'https:' || !HOST_OK.some(r => r.test(u.hostname))) return 'gone';
  try {
    const body = await encrypt(JSON.stringify(m.payload), m.p256dh, m.auth);
    const r = await (fetchImpl || fetch)(m.endpoint, {
      method: 'POST', body,
      headers: { authorization: await vapidHeader(m.endpoint, vapid.publicKey, vapid.privateKey, vapid.subject),
        'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(TTL_SECONDS), urgency: 'normal' },
    });
    try { await r.arrayBuffer(); } catch (e) { /* body not needed */ }
    return classify(r.status);
  } catch (e) { return 'fail'; }
}

// ---- Fase AL Wave 4b: FCM HTTP v1 for the Android app on phones without a TWA browser -------------------------
// The server stores such a device as endpoint "fcm:<token>" (_pushCleanSub_). fcm = { projectId, clientEmail, privateKey }
// from a Firebase service account (Supabase secret, never in the repo). OAuth token: RS256 JWT → oauth2, kept ~50 min.
const FCM_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const fcmCache = new Map();

function pemBytes(pem) {
  const b = String(pem || '').replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(b), c => c.charCodeAt(0));
}

async function fcmJwt(fcm, nowSec) {
  const head = b64u(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const body = b64u(enc.encode(JSON.stringify({ iss: fcm.clientEmail, scope: FCM_SCOPE, aud: FCM_TOKEN_URL, iat: nowSec, exp: nowSec + 3600 })));
  const key = await subtle().importKey('pkcs8', pemBytes(fcm.privateKey), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await subtle().sign('RSASSA-PKCS1-v1_5', key, enc.encode(head + '.' + body)));
  return head + '.' + body + '.' + b64u(sig);
}

async function fcmAccess(fcm, fetchImpl, now) {
  const t = (now || Date.now)();
  const hit = fcmCache.get(fcm.clientEmail);
  if (hit && hit.until > t) return hit.token;
  const jwt = await fcmJwt(fcm, Math.floor(t / 1000));
  const r = await (fetchImpl || fetch)(FCM_TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + jwt });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('FCM: token gagal (' + r.status + ').');
  fcmCache.set(fcm.clientEmail, { token: j.access_token, until: t + 50 * 60 * 1000 });
  return j.access_token;
}

/** The plain message parts from our payload (or Safari's declarative form). Text only, like the web push. */
// v2 (Fase AS Wave 3): the app draws the notification itself (own sound, coach photo, hours-and-names picture), so the
// whole payload travels as data. FCM allows 4 KB: too long = without the picture, still too long = the plain form.
function fcmMessage(token, payload, v2) {
  const p = payload && payload.notification ? { title: payload.notification.title, body: payload.notification.body,
    tag: payload.notification.tag, url: '' } : (payload || {});
  const data = { url: String(p.url || '/'), kind: String(p.kind || '') };
  if (v2 && !(payload && payload.notification)) {
    const full = q => JSON.stringify(q);
    let d = full(p);
    if (d.length > 3500) d = full(Object.assign({}, p, { x: undefined }));
    if (enc.encode(d).length <= 3800) return { message: { token, data: Object.assign({ v: '2', d }, data), android: { priority: 'high', ttl: TTL_SECONDS + 's' } } };
  }
  const note = { channel_id: 'xnk', icon: 'ic_notif' };
  if (p.tag) note.tag = String(p.tag).slice(0, 64);
  return { message: { token, notification: { title: String(p.title || ''), body: String(p.body || '') }, data,
    android: { priority: 'high', ttl: TTL_SECONDS + 's', notification: note } } };
}

/** 'ok' | 'gone' (token no longer valid) | 'fail'. */
async function sendFcm(m, fcm, fetchImpl, now) {
  const token = String(m.endpoint).slice(4);
  if (!/^[A-Za-z0-9_:-]{100,300}$/.test(token)) return 'gone';
  if (!fcm || !fcm.projectId || !fcm.clientEmail || !fcm.privateKey) return 'fail';
  try {
    const access = await fcmAccess(fcm, fetchImpl, now);
    const r = await (fetchImpl || fetch)('https://fcm.googleapis.com/v1/projects/' + encodeURIComponent(fcm.projectId) + '/messages:send', {
      method: 'POST', headers: { authorization: 'Bearer ' + access, 'content-type': 'application/json' },
      body: JSON.stringify(fcmMessage(token, m.payload, m.p256dh === 'v2')) });
    let err = '';
    if (!r.ok) { try { err = JSON.stringify(await r.json()); } catch (e) { /* no body */ } }
    if (r.ok) return 'ok';
    if (r.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(err)) return 'gone';
    if (r.status === 400 && /INVALID_ARGUMENT/.test(err) && /token/i.test(err)) return 'gone';
    if (r.status === 401) fcmCache.delete(fcm.clientEmail);
    return 'fail';
  } catch (e) { return 'fail'; }
}

async function pool(items, n, worker) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await worker(items[i]); }
  }));
  return out;
}

module.exports = { vapidHeader, encrypt, send, sendFcm, fcmMessage, fcmJwt, classify, pool, b64u, unb64u, TTL_SECONDS };
