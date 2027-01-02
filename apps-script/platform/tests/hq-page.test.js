'use strict';
// New XNK HQ, wave 2: the page at xnkcoach.id/adminxnk/ (apps-script/platform/hq/, tools/build-hq.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { hqFiles, plans } = require('../tools/build-hq');

const SRC = path.join(__dirname, '..', 'hq');
const read = n => fs.readFileSync(path.join(SRC, n), 'utf8');
const ADAPTERS = path.join(__dirname, '..', 'adapters');

test('build: three files, no leftover markers, strict CSP, engine meta', () => {
  const { files } = hqFiles({ engine: 'https://abc.supabase.co/functions/v1/xnk-engine/' });
  assert.deepStrictEqual(Object.keys(files).sort(), ['adminxnk/hq.css', 'adminxnk/hq.js', 'adminxnk/index.html']);
  for (const [n, s] of Object.entries(files)) assert.ok(!/__[A-Z]+__/.test(s), 'marker left in ' + n);
  const html = files['adminxnk/index.html'];
  assert.match(html, /connect-src 'self' https:\/\/abc\.supabase\.co;/);
  assert.match(html, /script-src 'self';/);
  assert.match(html, /content="https:\/\/abc\.supabase\.co\/functions\/v1\/xnk-engine\/hq"/);
  assert.ok(!/<script>/.test(html), 'no inline script');
  assert.throws(() => hqFiles({ engine: 'https://evil.example.com/functions/v1/xnk-engine/' }));
});

test('every fn the page calls exists on the engine route', () => {
  const js = read('hq.js');
  const names = [...new Set((js.match(/'(hq|pusat)[A-Z][A-Za-z]*'/g) || []).map(s => s.slice(1, -1)))];
  assert.ok(names.length > 20);
  const hq2 = fs.readFileSync(path.join(ADAPTERS, 'hq2.js'), 'utf8');
  const api2 = hq2.slice(hq2.indexOf('const API = {'), hq2.indexOf('};', hq2.indexOf('const API = {')));
  const pay = fs.readFileSync(path.join(ADAPTERS, 'hq-pay.js'), 'utf8');   // T-4207: joins the hq2 API
  const apiPay = (pay.match(/return \{ API: \{([^}]*)\}/) || [])[1];
  const hq1 = fs.readFileSync(path.join(ADAPTERS, 'hq.js'), 'utf8');
  const api1 = hq1.slice(hq1.indexOf('const API = {'), hq1.indexOf('\n  };', hq1.indexOf('const API = {')));
  for (const n of names) {
    const api = n.startsWith('hq') ? api2 + apiPay : api1;
    assert.ok(new RegExp('\\b' + n + '\\b').test(api), n + ' is not on the engine route');
  }
});

test('plans come from Pusat.gs', () => {
  const p = plans();
  assert.deepStrictEqual(p.order, ['free', 'starter', 'pro30', 'pro', 'studio']);
  assert.strictEqual(p.tiers.starter.bulanan, 99000);
  assert.ok(hqFiles().files['adminxnk/hq.js'].includes(JSON.stringify(p)));
});

test('owner UI rules: no pill/chip classes, motion stops under reduced motion', () => {
  const all = (read('hq.css') + read('hq.js') + read('index.html')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/\b(pill|chip)s?\b/i.test(all), 'pill/chip found');
  assert.match(read('hq.css'), /prefers-reduced-motion/);
  assert.ok(!/infinite/.test(read('hq.css')), 'endless animation');
});

test('xnkcoach build adds /adminxnk only with hq', () => {
  const { buildXnkcoach } = require('../../pt-scheduler/tools/build-xnkcoach');
  const exec = 'https://x.supabase.co/functions/v1/xnk-engine/xnk';
  const off = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'hq-off-')), exec });
  assert.ok(!fs.existsSync(path.join(off, 'adminxnk')));
  const on = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'hq-on-')), exec, hq: true });
  assert.ok(fs.existsSync(path.join(on, 'adminxnk', 'index.html')));
  assert.match(fs.readFileSync(path.join(on, '_redirects'), 'utf8'), /^\/adminxnk \/adminxnk\/ 301$/m);
});
