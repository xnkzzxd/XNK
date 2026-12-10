'use strict';
// T-3170: every browser-callable function has a verdict for the new engine, and docs/platform/Parity.md is current.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { build } = require('../tools/parity.js');

test('parity: every public function that reaches fetch has a verdict, and Parity.md is current', () => {
  const { md, problems } = build();
  assert.deepStrictEqual(problems, []);
  const file = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'platform', 'Parity.md'), 'utf8');
  assert.strictEqual(file, md, 'run node apps-script/platform/tools/parity.js');
});

test('parity: Telegram senders are leaves, so their fetch is not the caller\'s', () => {
  const { rows } = build();
  const r = rows.find(x => x.n === 'addSchedule');
  assert.ok(r.keys.includes('telegram'));
  assert.ok(!r.keys.includes('fetch'));
});
