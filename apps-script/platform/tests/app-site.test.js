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
  const listed = require('../app/coaches.json').coaches.map(c => c.slug);   // hub coaches join at their move (T-3140)
  assert.deepStrictEqual(coaches.map(c => c.slug), listed);
  assert.strictEqual(listed[0], 'xnk');
  assert.ok(files['index.html'].includes('var C = ' + JSON.stringify(listed) + ';'));
  assert.ok(!/__[A-Z]+__/.test(files['index.html']));
  const th = /href="\/(theme\.[0-9a-f]+\.css)"/.exec(files['index.html']);
  assert.ok(th && files[th[1]] && files[th[1]] === files['xnk/' + th[1]], 'start page uses the panel theme');
  assert.ok(files['index.html'].includes('class="auth-form"'), 'panel login markup');
  assert.ok(/C\.indexOf\(cs\) !== -1[\s\S]*return go\(cs, dd\)/.test(files['index.html']), 'invite link ?c=<slug> opens that coach');
  assert.ok(files['index.html'].includes('{"s":"xnk","n":"XNK Personal Training","w":"Wellness Gym, Purwokerto","c":"Purwokerto"}'), 'coach data');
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

test('T-3140: a moved hub coach gets the Library pages on the engine, under its own prefixes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-'));
  const f = path.join(dir, 'c.json');
  fs.writeFileSync(f, JSON.stringify({ coaches: [{ slug: 'xnk', build: 'own', brand: 'XNK Personal Training' }, { slug: 'claudia', build: 'lib', brand: 'Claudia' }] }));
  const { files } = A.build({ coaches: f });
  assert.ok(files['claudia/icon.svg'], 'letter icon');
  for (const [dir2, kind] of [['claudia/', 'panel'], ['claudia/klien/', 'klien']]) {
    const conf = files[dir2 + 'config.js'];
    assert.ok(conf.includes('"exec":"' + A.ENGINE + 'claudia"'), dir2 + ' calls the engine');
    assert.ok(conf.includes('"brand":"Claudia"'), dir2 + ' brand');
    const html = files[dir2 + 'index.html'];
    assert.ok(html.includes("var P = 'claudia:';"), dir2 + ' storage prefix = the hub\'s');
    assert.ok(html.includes('<title>Claudia</title>') && !html.includes('XNK Personal Training'), dir2 + ' Library identity');
    assert.ok(files[dir2 + 'sw-app.js'].includes('var PREFIX = "xnk-page-claudia~' + kind + '~";'));
    assert.ok(!/script\.google\.com\/macros/.test(conf));
  }
  assert.ok(!files['claudia/lib-latest.json'] && !files['claudia/.nojekyll']);
  assert.ok(files['xnk/config.js'].includes('"exec":"' + A.ENGINE + 'xnk"'), 'the owner unchanged');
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
  assert.deepEqual(r.coaches.map(c => c.slug), [...require('../app/coaches.json').coaches.map(c => c.slug), 'budi-fit']);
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

test('Fase AL Wave 4: assetlinks.json lets the three Android apps open the site as a Trusted Web Activity', () => {
  const { files } = A.build({});
  const a = JSON.parse(files['.well-known/assetlinks.json']);
  const cfg = require('../app/android.json');
  assert.deepStrictEqual(a.map(x => x.target.package_name), ['id.my.xnkbooking.book', 'id.my.xnk.panel', 'id.web.xnk.app']);
  for (const x of a) {
    assert.deepStrictEqual(x.relation, ['delegate_permission/common.handle_all_urls']);
    assert.strictEqual(x.target.namespace, 'android_app');
    assert.deepStrictEqual(x.target.sha256_cert_fingerprints, cfg.sha256);
  }
  assert.ok(!/\.well-known/.test(files['.assetsignore']), 'the Worker uploads .well-known');
  const bad = path.join(os.tmpdir(), 'xnk-android-bad.json');
  fs.writeFileSync(bad, JSON.stringify({ packages: ['x'], sha256: ['AB:CD'] }));
  assert.throws(() => A.assetLinks(bad), /sidik jari/);
});

test('own domain: Vinna is also served at the root of coachvin.my.id by its own Worker, without a storage prefix', () => {
  const d = A.buildDomains({});
  assert.deepStrictEqual(Object.keys(d), ['coachvin.my.id']);
  const { slug, files } = d['coachvin.my.id'];
  assert.strictEqual(slug, 'vinna');
  for (const [dir, site] of [['', 'app'], ['klien/', 'client']]) {
    const conf = files[dir + 'config.js'];
    assert.ok(conf.includes('"exec":"' + A.ENGINE + 'vinna"'), dir + ' calls the engine');
    assert.ok(conf.includes('"site":"' + site + '"'));
    assert.ok(!files[dir + 'index.html'].includes("var P = 'vinna:';"), dir + ' keeps the logins already on the domain');
  }
  const w = JSON.parse(files['wrangler.jsonc']);
  assert.strictEqual(w.name, 'xnkcoach-d-vinna');
  assert.deepStrictEqual(w.routes.map(r => r.pattern), ['coachvin.my.id', 'www.coachvin.my.id']);
  assert.ok(files['404.html'] && !files['.nojekyll']);
  // The same coach stays on app.xnkcoach.id/vinna/ (Zan: both addresses work).
  assert.ok(A.build({}).files['vinna/klien/index.html'].includes("var P = 'vinna:';"));
});

test('refuses a bad own domain', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-'));
  const f = path.join(dir, 'c.json');
  for (const [c, re] of [
    [{ slug: 'a', build: 'lib', brand: 'A', domain: 'not a domain' }, /domain/],
    [{ slug: 'a', build: 'lib', brand: 'A', domain: 'x.xnkcoach.id' }, /domain/],
    [{ slug: 'a', build: 'own', brand: 'A', domain: 'a.my.id' }, /build lib/],
  ]) {
    fs.writeFileSync(f, JSON.stringify({ coaches: [c] }));
    assert.throws(() => A.readCoaches(f), re);
  }
});
