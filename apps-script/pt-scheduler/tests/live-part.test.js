'use strict';
// T-3184: the browser side of live updates (parts/app/40-langsung.part) in a vm with a fake WebSocket.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'parts', 'app', '40-langsung.part'), 'utf8').replace(/(\}\)\(\);\s*)?(<\/script>\s*)?$/, '');

function makeWorld(mode) {
  const sockets = [], timers = [], listeners = {};
  class FakeWS {
    constructor(url) { this.url = url; this.readyState = 1; this.sent = []; sockets.push(this); }
    send(s) { this.sent.push(JSON.parse(s)); }
    close() { this.readyState = 3; this.closed = true; }
    recv(o) { this.onmessage({ data: JSON.stringify(o) }); }
  }
  const store = { ADM: mode === 'admin' ? 'tok-admin' : '', MEM: mode === 'portal' ? 'tok-member' : '' };
  const calls = [];
  const win = {
    WebSocket: FakeWS, crypto: crypto.webcrypto, TextEncoder,
    isPublicView: mode === 'portal', currentView: 'dashboard',
    wqBusy: () => false, wqOnIdle: (k, f) => f(),
    loadAllData: () => { calls.push('loadAllData'); return Promise.resolve(); },
    panelVerCheck: f => calls.push('panelVerCheck:' + f),
    portalLiveRefresh: () => { calls.push('portalLiveRefresh'); return Promise.resolve(); },
    addEventListener: (k, f) => { listeners[k] = f; },
  };
  const ctx = vm.createContext({
    window: win, WebSocket: FakeWS, ui: { mode: mode === 'admin' ? 'admin' : 'public' }, navigator: { onLine: true },
    document: { visibilityState: 'visible', addEventListener: (k, f) => { listeners['doc:' + k] = f; } },
    ADMIN_TOKEN_KEY: 'ADM', MEMBER_TOKEN_KEY: 'MEM', _lsGet: k => store[k] || null,
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: () => {},
    setInterval: () => 1, clearInterval: () => {}, Promise, JSON, Math, Date, Array, Uint8Array, String, encodeURIComponent, TextEncoder, crypto: crypto.webcrypto,
  });
  vm.runInContext('(function () {\n' + SRC + '\n})();', ctx);
  const flush = async () => { await new Promise(r => setImmediate(r)); while (timers.length) { const t = timers.shift(); t.f(); await new Promise(r => setImmediate(r)); } };
  return { win, sockets, calls, flush, ctx, listeners };
}
const INFO = { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'anon', ch: ['xl-aaa'] };
const sigOf = t => crypto.createHash('sha256').update(t).digest('hex').slice(0, 12);

test('no live info (Apps Script): no socket', () => {
  const w = makeWorld('admin');
  w.win.liveSet(null, 'admin');
  w.win.liveSet({ url: 'http://x', key: 'k', ch: ['a'] }, 'admin');
  assert.equal(w.sockets.length, 0);
});

test('coach panel: joins its topic, reloads on another device\'s save, ignores its own', async () => {
  const w = makeWorld('admin');
  w.win.liveSet(INFO, 'admin');
  assert.equal(w.sockets.length, 1);
  const ws = w.sockets[0];
  assert.equal(ws.url, 'wss://abcdefghijklmnopqrst.supabase.co/realtime/v1/websocket?apikey=anon&vsn=1.0.0');
  ws.onopen();
  assert.equal(ws.sent[0].event, 'phx_join');
  assert.equal(ws.sent[0].topic, 'realtime:xl-aaa');
  assert.equal(ws.sent[0].payload.config.private, false);
  ws.recv({ topic: 'realtime:xl-aaa', event: 'phx_reply', payload: { status: 'ok' } });
  await new Promise(r => setTimeout(r, 20));   // WebCrypto hash of the own token
  ws.recv({ topic: 'realtime:xl-aaa', event: 'broadcast', payload: { event: 'c', payload: { s: sigOf('tok-admin') } } });
  await w.flush();
  assert.deepEqual(w.calls, [], 'own save: no reload');
  ws.recv({ topic: 'realtime:xl-aaa', event: 'broadcast', payload: { event: 'c', payload: { s: 'someoneelse' } } });
  await w.flush();
  assert.deepEqual(w.calls, ['loadAllData', 'panelVerCheck:true']);
  assert.equal(w.win.liveState().runs, 1);
  // Same info again: same socket.
  w.win.liveSet(INFO, 'admin');
  assert.equal(w.sockets.length, 1);
  w.win.liveStop();
  assert.equal(ws.closed, true);
});

test('portal: a coach save reloads the portal; a dropped socket reconnects and catches up once', async () => {
  const w = makeWorld('portal');
  w.win.liveSet({ url: INFO.url, key: 'anon', ch: ['xl-all', 'xl-me'] }, 'portal');
  const ws = w.sockets[0];
  ws.onopen();
  assert.deepEqual(ws.sent.filter(m => m.event === 'phx_join').map(m => m.topic), ['realtime:xl-all', 'realtime:xl-me']);
  ws.recv({ topic: 'realtime:xl-all', event: 'phx_reply', payload: { status: 'ok' } });
  ws.recv({ topic: 'realtime:xl-me', event: 'broadcast', payload: { event: 'c', payload: { s: 'coach' } } });
  await w.flush();
  assert.deepEqual(w.calls, ['portalLiveRefresh']);
  ws.onclose();
  await w.flush();   // reconnect timer
  assert.equal(w.sockets.length, 2);
  const ws2 = w.sockets[1];
  ws2.onopen();
  ws2.recv({ topic: 'realtime:xl-all', event: 'phx_reply', payload: { status: 'ok' } });
  await w.flush();
  assert.deepEqual(w.calls, ['portalLiveRefresh', 'portalLiveRefresh'], 'catch-up after reconnect');
});

test('hidden for a minute closes the socket; visible again reopens it', async () => {
  const w = makeWorld('admin');
  w.win.liveSet(INFO, 'admin');
  const doc = w.ctx.document;
  doc.visibilityState = 'hidden'; w.listeners['doc:visibilitychange']();
  await w.flush();
  assert.equal(w.sockets[0].closed, true);
  doc.visibilityState = 'visible'; w.listeners['doc:visibilitychange']();
  assert.equal(w.sockets.length, 2);
});
