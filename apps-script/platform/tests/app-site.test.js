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
  assert.ok(/C\.indexOf\(cs\) !== -1[\s\S]*return go\(cs, dd\)/.test(files['index.html']), 'invite link ?c=<slug> opens that coach');
  assert.ok(files['index.html'].includes('var D = [{"s":"xnk","n":"XNK Personal Training","w":"Wellness Gym, Purwokerto","c":"Purwokerto"}];'), 'coach data');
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
  assert.throws(bad([row('ab', 'web')]), /tidak dikenal/);   // T-3173: lib is supported now
  assert.throws(bad([{ slug: 'ab', build: 'own' }]), /brand/);
  fs.writeFileSync(f, JSON.stringify({ coaches: [row('ab', 'own'), { slug: 'cd', build: 'own', brand: '<b>Cd</b>' }] }));
  const two = A.build({ coaches: f }).files['index.html'];
  assert.ok(two.includes('"n":"\\u003cb>Cd\\u003c/b>"') && !two.includes('<b>Cd'), 'names cannot close the script');
  assert.throws(() => A.build({ engine: 'https://script.google.com/x' }), /engine/);
});

test('app.xnkcoach.id: signed-up coaches (T-3173) get the Library build on the engine; a bad row never breaks the build', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { build: buildApp } = require('../tools/build-app.js');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'su-')), 'signups.json');
  fs.writeFileSync(f, JSON.stringify({ coaches: [
    { slug: 'budi-fit', build: 'lib', brand: 'Budi Santoso', place: { name: 'Gym Sehat', city: 'Purwokerto' } },
    { slug: 'daftar', build: 'lib', brand: 'x' }, { slug: 'xnk', build: 'lib', brand: 'clash' }, { slug: 'Bad Slug', build: 'lib', brand: 'y' },
  ] }));
  const r = buildApp({ signups: f });
  assert.deepEqual(r.coaches.map(c => c.slug), ['xnk', 'budi-fit']);
  const idx = r.files['budi-fit/index.html'], cfg = r.files['budi-fit/config.js'];
  assert.match(cfg, /xnk-engine\/budi-fit/);
  assert.match(cfg, /"brand":"Budi Santoso"/);
  assert.match(idx, /<title>Budi Santoso<\/title>/, 'Library brand head');
  assert.match(idx, /budi-fit:/, 'own storage prefix');
  assert.match(r.files['budi-fit/sw-app.js'], /xnk-page-budi-fit~panel~/);
  assert.match(r.files['budi-fit/klien/sw-app.js'], /xnk-page-budi-fit~klien~/);
  assert.ok(!r.files['budi-fit/lib-latest.json'] && !r.files['daftar/index.html']);
  assert.ok(r.files['index.html'].includes('"s":"budi-fit"'), 'listed on the start page');
  // A coach opening /<slug>/?baru before the rebuild is live waits; any other unknown address still goes to the start page.
  assert.match(r.files['404.html'], /baru/);
  assert.match(r.files['404.html'], /location\.replace\("\/\?pilih"\)/);
});
