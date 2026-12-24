'use strict';
// Phase AP (T-3600, T-3602): how-to steps for the program file, and the plan gate for clients.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const L = require('../tools/build-langkah');

test('langkah.min.json is built from tools/langkah (rerun tools/build-langkah.js)', () => {
  assert.strictEqual(fs.readFileSync(L.OUT, 'utf8'), L.build());
});

test('steps are plain text, and the way the breath goes is never both in and out in one line', () => {
  const d = JSON.parse(fs.readFileSync(L.OUT, 'utf8'));
  for (const [id, both] of Object.entries(d)) for (const line of both.flat()) {
    assert.ok(/[.!]$/.test(line) && !/[<>]|https?:/.test(line), id + ': ' + line);
    assert.ok(!(/tarik napas/.test(line) && /buang napas/.test(line)), id + ': ' + line);
  }
});

test('a client gets the program file only when the coach plan has it', () => {
  const { seededEnv, KEY_A } = require('./fixtures');
  for (const [tier, want] of [['', true], ['starter', false], ['pro', true]]) {
    const env = seededEnv();
    if (tier) { env.props.HUB_SECRET = 'x'.repeat(40); assert.ok(env.call('hubPlan', env.props.HUB_SECRET, { tier }).ok !== false); }
    assert.strictEqual(env.call('getPortalMore', env.memberToken(KEY_A)).program.file, want, tier || 'production');
  }
});
