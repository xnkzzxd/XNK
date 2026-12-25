// T-3700: passkey signature check with WebCrypto, for the server code's XnkVerify (pt-scheduler/src/Passkey.gs).
// The server code is synchronous and WebCrypto is not: a run asks through XnkVerify, engine.js checks the answer here and
// runs the request again with the result known (the same way it loads files). Runs in Node and Deno.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.XNK_PASSKEY = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const subtle = globalThis.crypto.subtle;
  function bytes(s) {
    const t = String(s || '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, ''), bin = atob(t + '==='.slice((t.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  /** ES256 signature: DER (authenticators) → r || s, 64 bytes (WebCrypto). Throws on anything that is not strict DER. */
  function derToRaw(d) {
    if (d.length < 8 || d.length > 72 || d[0] !== 0x30 || d[1] !== d.length - 2) throw new Error('der');
    const out = new Uint8Array(64);
    let at = 2;
    for (let k = 0; k < 2; k++) {
      const len = d[at + 1];
      if (d[at] !== 2 || !len || len > 33 || at + 2 + len > d.length) throw new Error('der');
      let part = d.subarray(at + 2, at + 2 + len);
      if (part.length === 33) { if (part[0] !== 0) throw new Error('der'); part = part.subarray(1); }
      out.set(part, 32 * (k + 1) - part.length);
      at += 2 + len;
    }
    if (at !== d.length) throw new Error('der');
    return out;
  }
  /** q = { key: JWK, sig, auth, client } (base64url). True only for a good signature over auth || SHA-256(client). */
  async function verify(q) {
    try {
      const k = q.key || {}, auth = bytes(q.auth), hash = new Uint8Array(await subtle.digest('SHA-256', bytes(q.client)));
      const data = new Uint8Array(auth.length + hash.length);
      data.set(auth); data.set(hash, auth.length);
      if (k.kty === 'EC') {
        const key = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: k.x, y: k.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
        return await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(bytes(q.sig)), data);
      }
      if (k.kty === 'RSA') {
        const key = await subtle.importKey('jwk', { kty: 'RSA', n: k.n, e: k.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
        return await subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(q.sig), data);
      }
    } catch (e) { /* malformed input = not verified */ }
    return false;
  }
  /** One request: `service` is the server code's XnkVerify; `settle()` checks what it asked, true when a new run is needed. */
  function session() {
    const known = {}, wait = {};
    const service = q => {
      const id = JSON.stringify([q.key, q.sig, q.auth, q.client]);
      if (Object.prototype.hasOwnProperty.call(known, id)) return known[id];
      wait[id] = JSON.parse(JSON.stringify(q));
      throw new Error('XnkVerify: waiting');
    };
    async function settle() {
      const ids = Object.keys(wait);
      for (const id of ids) { known[id] = await verify(wait[id]); delete wait[id]; }
      return ids.length > 0;
    }
    return { service, settle };
  }
  return { verify, session, derToRaw };
});
