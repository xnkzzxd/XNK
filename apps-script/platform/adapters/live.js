// Phase V (T-3184, owner 2026-12-16: "real time for EVERYTHING"): live "changed" signals over Supabase Realtime Broadcast.
// The server code already marks what a save changed in its cache versions (Kode.gs): `adm:ver` (anything the coach panel
// shows), `mv:<memberId>` (one client's data), `mv:*` (every client), `openslots:ver` (free hours) and `shared:ver`
// (coaches, prices, content). After a saved request the engine turns those keys into Broadcast topics:
//   a      the coach panel(s) of this tenant            ← adm:ver
//   m:<id> one client's portal                          ← mv:<id>
//   all    every client's portal                        ← mv:*, openslots:ver, shared:ver
// D99: only a signal travels, never data. The message is {s}: a short hash of the saving login's token, so the device
// that saved does not reload its own save. Topic names are HMACs with a per-project salt (unguessable per tenant and
// client); the app learns its own topics from getAdminBootstrap / getPortalBootstrap (field `live`, added here, after
// the server code ran, so Apps Script and the old sites never see it). The browser then re-reads through the engine with
// its normal login checks (parts/app/40-langsung.part).
// Runs in Node and Deno (no Node or Deno APIs).
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.XNK_LIVE = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports && typeof require === 'function';
  const G = node ? require('./google.js') : root.XNK_GOOGLE;
  const enc = s => new TextEncoder().encode(String(s));
  const hex = b => Array.from(b).map(x => (x & 255).toString(16).padStart(2, '0')).join('');

  /** Topic name for one scope ('a', 'all', 'm:<id>') of a tenant. */
  function topic(salt, tenant, scope) {
    return 'xl-' + hex(G.hmac(enc(salt), enc(tenant + '|' + scope))).slice(0, 40);
  }
  /** Short hash of a login token (the browser computes the same with crypto.subtle). '' without a token. */
  function sig(token) {
    const t = String(token || '');
    return t ? hex(G.sha256(enc(t))).slice(0, 12) : '';
  }
  function tokenOf(body) {
    try { const r = JSON.parse(body); const a = r && Array.isArray(r.args) ? r.args[0] : ''; return typeof a === 'string' ? a : ''; } catch (e) { return ''; }
  }

  /** Scopes a saved run touched, from its cache diff. Only for runs that saved rows or settings (diff.dirty). */
  function scopes(diff) {
    if (!diff || !diff.dirty) return [];
    const keys = Object.keys((diff.cache && diff.cache.set) || {});
    const out = new Set();
    for (const k of keys) {
      if (k === 'adm:ver') out.add('a');
      else if (k === 'mv:*' || k === 'openslots:ver' || k === 'shared:ver') out.add('all');
      else if (k.indexOf('mv:') === 0 && k.length > 3) out.add('m:' + k.slice(3));
    }
    return Array.from(out);
  }

  /** Adds `live` to a bootstrap answer (only on success; other answers are returned untouched). */
  function decorate(fn, text, tenant, cfg) {
    if (!cfg || !cfg.url || !cfg.key || !cfg.salt) return text;
    if (fn !== 'getAdminBootstrap' && fn !== 'getPortalBootstrap') return text;
    let r;
    try { r = JSON.parse(text); } catch (e) { return text; }
    if (!r || r.ok !== true || !r.data || typeof r.data !== 'object') return text;
    let ch;
    if (fn === 'getAdminBootstrap') ch = [topic(cfg.salt, tenant, 'a')];
    else {
      const id = r.data.profile && r.data.profile.id != null ? String(r.data.profile.id).trim() : '';
      if (!id) return text;   // not logged in: no live updates
      ch = [topic(cfg.salt, tenant, 'all'), topic(cfg.salt, tenant, 'm:' + id)];
    }
    r.data.live = { url: String(cfg.url).replace(/\/+$/, ''), key: cfg.key, ch };
    return JSON.stringify(r);
  }

  /** True when the token's (unverified) payload says coach / owner login. Only picks a fallback signal; the run itself
   *  already checked the token, and a saved run with a bad token does not happen. */
  function isAdminToken(t) {
    try {
      const b = String(t || '').split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
      const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b + '==='.slice((b.length + 3) % 4)), c => c.charCodeAt(0))));
      return !!p && p.r === 'admin';
    } catch (e) { return false; }
  }
  /** Broadcast messages for a saved run: [{topic, event:'c', payload:{s}}]. A coach save that bumped no version
   *  (panel-only data: PR templates, reminder switches, read marks, coach targets …) still tells the other coach devices. */
  function messages(cfg, tenant, diff, body) {
    if (!cfg || !cfg.salt) return [];
    const tok = tokenOf(body), s = sig(tok);
    let sc = scopes(diff);
    if (!sc.length && diff && diff.dirty && isAdminToken(tok)) sc = ['a'];
    return sc.map(x => ({ topic: topic(cfg.salt, tenant, x), event: 'c', payload: { s } }));
  }

  /** Send through the Realtime REST API with the function's own service key (never sent to a browser). */
  async function send(cfg, msgs, fetchFn) {
    if (!msgs.length || !cfg || !cfg.url || !cfg.serviceKey) return 0;
    const f = fetchFn || root.fetch;
    const res = await f(String(cfg.url).replace(/\/+$/, '') + '/realtime/v1/api/broadcast', {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: cfg.serviceKey },
      body: JSON.stringify({ messages: msgs }),
    });
    if (!res.ok) throw new Error('broadcast ' + res.status);
    return msgs.length;
  }

  return { topic, sig, scopes, decorate, messages, send, tokenOf, isAdminToken };
});
