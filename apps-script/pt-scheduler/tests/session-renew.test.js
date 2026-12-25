'use strict';
// Logins stay alive while the app is used (owner 2026-12-25): the bootstraps hand out a renewed token.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { seededEnv } = require('./fixtures');

const DAY = 86400000;
const body = t => JSON.parse(Buffer.from(t.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
const djb = t => { let x = 5381; for (let i = 0; i < t.length; i++) x = ((x << 5) + x + t.charCodeAt(i)) | 0; return String(x); };
const aged = (env, tok, days) => { const p = body(tok); p.exp -= days * DAY; return env.call('_issueToken_', p); };

test('panel: a fresh login is not renewed, one from two days ago gets a full 90 days again', () => {
  const env = seededEnv();
  const tok = env.call('adminLogin', '246810').token;
  assert.equal(Math.round((body(tok).exp - Date.now()) / DAY), 90);
  assert.equal(env.call('getAdminBootstrap', tok).renew, '');
  const old = aged(env, tok, 2), next = env.call('getAdminBootstrap', old).renew;
  assert.ok(next);
  assert.equal(Math.round((body(next).exp - Date.now()) / DAY), 90);
  assert.equal(env.call('getAdminBootstrap', next).renew, '');
});

test('panel: not opened for 90 days = login ended; changing the PIN ends renewed logins too', () => {
  const env = seededEnv();
  const tok = env.call('adminLogin', '246810').token;
  assert.throws(() => env.call('getAdminBootstrap', aged(env, tok, 91)), /AUTH_REQUIRED/);
  const next = env.call('getAdminBootstrap', aged(env, tok, 5)).renew;
  env.call('changeAdminPin', next, '246810', '135791');
  assert.throws(() => env.call('getAdminBootstrap', next), /AUTH_REQUIRED/);
  assert.throws(() => env.call('getAdminBootstrap', aged(env, next, 5)), /AUTH_REQUIRED/);
});

test('panel: a short session length from Pengaturan slides as well', () => {
  const env = seededEnv();
  env.props.ADMIN_SESSION_DAYS = '1';
  const tok = env.call('adminLogin', '246810').token;
  assert.equal(env.call('getAdminBootstrap', tok).renew, '');
  assert.ok(env.call('getAdminBootstrap', aged(env, tok, 0.5)).renew);
});

test('the device copies, queues and save numbers keep belonging to the renewed login', () => {
  const env = seededEnv();
  const old = aged(env, env.call('adminLogin', '246810').token, 3);
  const one = env.call('getAdminBootstrap', old).renew;
  const two = env.call('getAdminBootstrap', aged(env, one, 3)).renew;
  assert.equal(body(two).g, djb(old));
  assert.equal(env.call('_idemKey_', 'cid-123456', [two]), env.call('_idemKey_', 'cid-123456', [old]));
  assert.notEqual(env.call('_idemKey_', 'cid-123456', [two]), env.call('_idemKey_', 'cid-123456', [env.call('_issueToken_', { r: 'admin', v: 'x', exp: Date.now() + DAY })]));
  const part = fs.readFileSync(path.join(__dirname, '..', 'parts', 'app', '03-navigasi.part'), 'utf8');
  const src = part.slice(part.indexOf('  const sigMemo = {};'), part.indexOf('  let portalMoreRaw'));
  const ctx = vm.createContext({ atob, window: {}, _lsGet: () => null, _lsSet: () => {} });
  const sig = vm.runInContext('(function () {' + src + '; return tokenSig; })()', ctx);
  assert.equal(sig(old), djb(old));
  assert.equal(sig(two), djb(old));
  assert.equal(sig('not-a-token'), djb('not-a-token'));
});

test('portal: a client login renews the same way, and never without a valid token', () => {
  const env = seededEnv();
  const tok = env.call('memberLoginByPhone', '6281111111111').token;
  assert.equal(env.call('getPortalBootstrap', tok).renew, '');
  const next = env.call('getPortalBootstrap', aged(env, tok, 10)).renew;
  assert.equal(body(next).m, body(tok).m);
  assert.equal(env.call('getPortalBootstrap', next).profile.id, body(tok).m);
  assert.equal(env.call('getPortalBootstrap', '').renew, '');
  assert.equal(env.call('getPortalBootstrap', aged(env, tok, 91)).renew, '');
});
