// AES-GCM for secrets kept in a table (Fase AY: Google Calendar permissions; Phase AO: the AI keys of XNK Konten).
// The key is a base64 32-byte secret from Supabase Vault or a function secret, never in the code. Node and Deno.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.XNK_SANDI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const b64 = (u8) => btoa(String.fromCharCode(...u8));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  function keyOk(secretB64) { try { return unb64(secretB64 || '').length === 32; } catch (e) { return false; } }
  async function aesKey(secretB64) {
    if (!keyOk(secretB64)) throw new Error('Kunci enkripsi belum disiapkan di server.');
    return crypto.subtle.importKey('raw', unb64(secretB64), 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  async function encrypt(text, secretB64) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secretB64), new TextEncoder().encode(text)));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv);
    out.set(ct, 12);
    return b64(out);
  }
  async function decrypt(enc, secretB64) {
    const all = unb64(enc);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await aesKey(secretB64), all.slice(12));
    return new TextDecoder().decode(pt);
  }
  async function sha256(text) {
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    return [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  return { encrypt, decrypt, keyOk, sha256 };
});
