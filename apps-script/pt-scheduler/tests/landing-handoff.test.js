'use strict';
// Phase V: the landing (xnkbooking.my.id) carries the client's login and picked hour to the portal on another site
// through #handoff=… (LandingScript.html bookingHref → Scripts.html receiver).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.join(__dirname, '..', 'src');
const landing = fs.readFileSync(path.join(SRC, 'LandingScript.html'), 'utf8');
const scripts = fs.readFileSync(path.join(SRC, 'Scripts.html'), 'utf8');

function store(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m };
}
const b64 = { btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary') };

function sender(ls, cfg) {
  const fnSrc = /  function bookingHref\(\) \{[\s\S]*?\n  \}\n/.exec(landing)[0];
  const urlSrc = /  var BOOKING_URL = [^\n]+\n/.exec(landing)[0];
  const ctx = Object.assign({ window: { XNK_CONFIG: cfg }, MEMBER_TOKEN_KEY: 'xnk_member_token', PENDING_SLOT_KEY: 'xnk_pending_slot',
    _lsGet: k => ls.getItem(k), unescape, encodeURIComponent }, b64);
  vm.runInNewContext(urlSrc + fnSrc + 'out = bookingHref();', ctx);
  return ctx.out;
}

function receiver(url, ls) {
  const iife = /    \(function \(\) \{\n      if \(typeof location === 'undefined'\) return;[\s\S]*?\n    \}\)\(\);\n/.exec(scripts)[0];
  const u = new URL(url);
  const ctx = Object.assign({ location: { hash: u.hash, pathname: u.pathname, search: u.search }, history: { state: null, replaceState() {} },
    _lsGet: k => ls.getItem(k), _lsSet: (k, v) => (v ? ls.setItem(k, v) : ls.removeItem(k)), decodeURIComponent, escape, JSON }, b64);
  vm.runInNewContext(iife, ctx);
}

test('landing booking: login and picked hour reach the portal on the new site', () => {
  const slot = JSON.stringify({ date: '2026-12-20', time: '09:00', coachId: 'C1', at: 1 });
  const from = store({ xnk_member_token: 'tok.abc-123', xnk_pending_slot: slot, xnk_admin_token: 'never' });
  const url = sender(from, { booking: 'https://app.xnkcoach.id/xnk/klien/' });
  assert.match(url, /^https:\/\/app\.xnkcoach\.id\/xnk\/klien\/#handoff=[A-Za-z0-9_-]+$/);
  const to = store();
  receiver(url, to);
  assert.equal(to.getItem('xnk_member_token'), 'tok.abc-123');
  assert.equal(to.getItem('xnk_pending_slot'), slot);
  assert.equal(to.getItem('xnk_admin_token'), null, 'only the member login and the hour are sent');
});

test('landing booking: nothing stored = plain address; no config = old portal address', () => {
  assert.equal(sender(store(), { booking: 'https://app.xnkcoach.id/xnk/klien/' }), 'https://app.xnkcoach.id/xnk/klien/');
  assert.equal(sender(store(), {}), 'https://book.xnkbooking.my.id');
  assert.equal(sender(store(), { booking: 'javascript:alert(1)' }), 'https://book.xnkbooking.my.id');
});

test('receiver keeps a login already on the new site', () => {
  const url = sender(store({ xnk_member_token: 'new' }), { booking: 'https://app.xnkcoach.id/xnk/klien/' });
  const to = store({ xnk_member_token: 'mine' });
  receiver(url, to);
  assert.equal(to.getItem('xnk_member_token'), 'mine');
});
