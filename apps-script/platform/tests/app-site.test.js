'use strict';
// T-3171: app.xnkcoach.id build (tools/build-app.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('../tools/build-app.js');

test('builds the start page and each coach on the engine, with its own storage and cache prefix', () => {
  const { files, coaches } = A.build({});
  assert.deepStrictEqual(coaches.map(c => c.slug), ['xnk']);
  assert.match(files['index.html'], /var C = \["xnk"\];/);
  assert.ok(!/__[A-Z]+__/.test(files['index.html']));
  const th = /href="\/(theme\.[0-9a-f]+\.css)"/.exec(files['index.html']);
  assert.ok(th && files[th[1]] && files[th[1]] === files['xnk/' + th[1]], 'start page uses the panel theme');
  assert.ok(files['index.html'].includes('class="auth-form"'), 'panel login markup');
  assert.ok(files['index.html'].includes('<a class="app-coach" data-s="xnk"'), 'coach row');
  assert.ok(files['index.html'].includes('Wellness Gym, Purwokerto'));
  assert.ok(!files['index.html'].includes('id="app-q"'), 'no search for one coach');
  for (const [dir, kind, site] of [['xnk/', 'panel', 'app'], ['xnk/klien/', 'klien', 'client']]) {
    const conf = files[dir + 'config.js'];
    assert.ok(conf.includes('"exec":"' + A.ENGINE + 'xnk"'), dir + ' calls the engine');
    assert.ok(conf.includes('"site":"' + site + '"'));
    const html = files[dir + 'index.html'];
    assert.ok(/^<!DOCTYPE html>\n<html[^>]*>\n<head>\n<script>try\{localStorage\.setItem\('xnk_app_last'/i.test(html), dir + ' storage shim first in <head>');
    assert.ok(html.includes("var P = 'xnk:';"));
    assert.ok(files[dir + 'sw-app.js'].includes('var PREFIX = "xnk-page-xnk~' + kind + '~";'));
    assert.strictEqual(JSON.parse(files[dir + 'manifest.webmanifest']).scope, '/' + dir);
  }
  const w = JSON.parse(files['wrangler.jsonc']);
  assert.strictEqual(w.name, 'xnkcoach-app');
  assert.deepStrictEqual(w.routes, [{ pattern: 'app.xnkcoach.id', custom_domain: true }]);
  assert.match(files['robots.txt'], /Disallow: \//);
});

test('refuses bad coach lists and engine addresses', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-'));
  const f = path.join(dir, 'c.json');
  const row = (slug, build) => ({ slug, build, brand: 'Coach ' + slug });
  const bad = list => { fs.writeFileSync(f, JSON.stringify({ coaches: list })); return () => A.build({ coaches: f }); };
  assert.throws(bad([row('klien', 'own')]), /cadangan/);
  assert.throws(bad([row('Ab', 'own')]), /tidak valid/);
  assert.throws(bad([row('ab', 'own'), row('ab', 'own')]), /dua kali/);
  assert.throws(bad([row('ab', 'lib')]), /Wave 5/);
  assert.throws(bad([{ slug: 'ab', build: 'own' }]), /brand/);
  fs.writeFileSync(f, JSON.stringify({ coaches: [row('ab', 'own'), { slug: 'cd', build: 'own', brand: '<b>Cd</b>' }] }));
  const two = A.build({ coaches: f }).files['index.html'];
  assert.ok(two.includes('id="app-q"'), 'search from two coaches');
  assert.ok(two.includes('&lt;b&gt;Cd&lt;/b&gt;') && !two.includes('<b><b>'), 'names escaped');
  assert.throws(() => A.build({ engine: 'https://script.google.com/x' }), /engine/);
});
