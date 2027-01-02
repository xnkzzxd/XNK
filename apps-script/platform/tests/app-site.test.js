'use strict';
// T-3171: app.xnkcoach.id build (tools/build-app.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('../tools/build-app.js');

test('builds the start page and each coach on the engine, with its own storage and cache prefix', () => {
  const { files: app, coachFiles, coaches } = A.build({});
  // panel files from coach.xnkcoach.id, portal and start page from app.xnkcoach.id
  const files = Object.assign({}, app, coachFiles, { 'index.html': app['index.html'] });
  const listed = require('../app/coaches.json').coaches.map(c => c.slug);   // hub coaches join at their move (T-3140)
  assert.deepStrictEqual(coaches.map(c => c.slug), listed);
  assert.strictEqual(listed[0], 'xnk');
  assert.ok(files['index.html'].includes('var C = ' + JSON.stringify(listed) + ', R = window.XNK_ROLE;'));
  assert.ok(!/__[A-Z]+__/.test(files['index.html']));
  const th = /href="\/(theme\.[0-9a-f]+\.css)"/.exec(files['index.html']);
  assert.ok(th && files[th[1]] && files[th[1]] === files['xnk/' + th[1]], 'start page uses the panel theme');
  assert.ok(files['index.html'].includes('class="auth-form"'), 'panel login markup');
  assert.ok(files['index.html'].includes('var XNK_ROLE = "klien";') && coachFiles['index.html'].includes('var XNK_ROLE = "coach";'));
  assert.ok(/C\.indexOf\(cs\) !== -1[\s\S]*return go\(cs\)/.test(files['index.html']), 'invite link ?c=<slug> opens that coach');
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
  const w = JSON.parse(app['wrangler.jsonc']), cw = JSON.parse(coachFiles['wrangler.jsonc']);
  assert.strictEqual(w.name, 'xnkcoach-app');
  assert.deepStrictEqual(w.routes, [{ pattern: 'app.xnkcoach.id', custom_domain: true }]);
  assert.strictEqual(cw.name, 'xnkcoach-coach');
  assert.deepStrictEqual(cw.routes, [{ pattern: 'coach.xnkcoach.id', custom_domain: true }]);
  assert.match(app['robots.txt'], /Disallow: \//);
  assert.match(coachFiles['robots.txt'], /Disallow: \//);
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
  const r = A.build({ coaches: f });
  const files = Object.assign({}, r.coachFiles, r.files, { 'claudia/index.html': r.coachFiles['claudia/index.html'], 'claudia/sw-app.js': r.coachFiles['claudia/sw-app.js'] });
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
  const r0 = buildApp({ signups: f });
  const r = { coaches: r0.coaches, files: Object.assign({}, r0.files, r0.coachFiles, { 'index.html': r0.files['index.html'], '404.html': r0.files['404.html'] }) };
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

test('Fase AL Wave 4: assetlinks.json lets the Android apps open the sites as a Trusted Web Activity', () => {
  const { files } = A.build({});
  const a = JSON.parse(files['.well-known/assetlinks.json']);
  const cfg = require('../app/android.json');
  assert.deepStrictEqual(a.map(x => x.target.package_name), ['id.my.xnkbooking.book', 'id.my.xnk.panel', 'id.web.xnk.app', 'id.xnkcoach.coach',
    'id.xnkcoach.hq', 'id.xnkcoach.konten', 'id.my.coachvin.coach', 'id.my.coachvin.klien']);
  for (const x of a) {
    assert.deepStrictEqual(x.relation, ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds']);
    assert.strictEqual(x.target.namespace, 'android_app');
    assert.deepStrictEqual(x.target.sha256_cert_fingerprints, cfg.sha256);
  }
  assert.ok(!/\.well-known/.test(files['.assetsignore']), 'the Worker uploads .well-known');
  const bad = path.join(os.tmpdir(), 'xnk-android-bad.json');
  fs.writeFileSync(bad, JSON.stringify({ packages: ['x'], sha256: ['AB:CD'] }));
  assert.throws(() => A.assetLinks(bad), /sidik jari/);
});

test('owner 2026-12-16: the coach panel installs as "XNK Coach" with the inverted icon, the client app stays "XNK"', () => {
  const r = A.build({});
  const files = Object.assign({}, r.files, r.coachFiles);
  const pm = JSON.parse(files['xnk/manifest.webmanifest']), km = JSON.parse(files['xnk/klien/manifest.webmanifest']);
  assert.strictEqual(pm.name, 'XNK Coach');
  assert.strictEqual(pm.short_name, 'XNK Coach');
  assert.ok(pm.icons.length === 3 && pm.icons.every(i => /^\/icon-coach-/.test(i.src) && files[i.src.slice(1)]), 'panel icons are served');
  assert.strictEqual(km.short_name, 'XNK');
  assert.ok(km.icons.every(i => !/coach/.test(i.src)), 'client keeps the black icon');
  const ph = files['xnk/index.html'], kh = files['xnk/klien/index.html'];
  assert.ok(ph.includes('<meta name="apple-mobile-web-app-title" content="XNK Coach">'));
  assert.ok(ph.includes('<link rel="apple-touch-icon" href="/apple-touch-icon-coach.png">') && files['apple-touch-icon-coach.png']);
  assert.ok(kh.includes('<meta name="apple-mobile-web-app-title" content="XNK">') && !kh.includes('coach.png'));
  assert.notStrictEqual(/var HASH = "(\w+)"/.exec(files['xnk/sw-app.js'])[1], /var HASH = "(\w+)"/.exec(files['xnk/klien/sw-app.js'])[1]);
  // Pushes: the panel worker shows the coach icon, the client worker keeps the black one.
  assert.match(files['xnk/sw-app.js'], /^var NOTIF_ICON = '\/icon-coach-192\.png'/m);
  assert.match(files['xnk/klien/sw-app.js'], /^var NOTIF_ICON = '\/icon-192\.png'/m);
});

test('owner 2026-12-16: coaches on coach.xnkcoach.id, clients on app.xnkcoach.id; the short address opens the portal (2026-12-31)', () => {
  const { files: app, coachFiles: coach, coaches } = A.build({});
  for (const c of coaches) {
    assert.ok(coach[c.slug + '/config.js'] && !coach[c.slug + '/klien/index.html'], c.slug + ': panel only on the coach site');
    assert.ok(app[c.slug + '/klien/config.js'] && !app[c.slug + '/config.js'], c.slug + ': portal only on the client site');
    const sw = app[c.slug + '/sw-app.js'];
    assert.ok(!app[c.slug + '/index.html'], c.slug + ': no coach page on the client site');
    for (const from of ['/' + c.slug, '/' + c.slug + '/']) assert.ok(app['_redirects'].split('\n').includes(from + ' /' + c.slug + '/klien/ 302'), from);
    assert.ok(sw.includes("Response.redirect(SCOPE + 'klien/'"), c.slug + ': without signal the portal, not the panel');
    assert.ok(sw.includes('var TO = "https://coach.xnkcoach.id/' + c.slug + '/"') && sw.includes('"xnk-page-' + c.slug + '~panel~"'), c.slug + ': clean-up worker');
    assert.ok(!/__[A-Z]+__/.test(sw.replace(/\/\*[\s\S]*?\*\//g, '')));
  }
  assert.ok(!coach['_redirects'], 'the coach site keeps /<slug>/ as the panel');
  // Start pages: one role each, no Coach/Klien switch, a link to the other site.
  const k = app['index.html'], ch = coach['index.html'];
  assert.ok(!/role="radiogroup"|data-d="coach"/.test(k) && !/role="radiogroup"/.test(ch), 'no role switch');
  assert.ok(k.includes('Masuk klien') && !k.includes('Masuk coach') && k.includes('href="https://coach.xnkcoach.id/"'));
  assert.ok(ch.includes('Masuk coach') && !ch.includes('Masuk klien') && ch.includes('href="https://app.xnkcoach.id/"'));
  assert.ok(ch.includes('apple-touch-icon-coach.png') && !k.includes('apple-touch-icon-coach.png'));
  assert.ok(!/<!--(coach|klien):/.test(k + ch));
  assert.strictEqual(JSON.parse(app['manifest.webmanifest']).short_name, 'XNK');
  assert.strictEqual(JSON.parse(coach['manifest.webmanifest']).short_name, 'XNK Coach');
  assert.ok(coach['.well-known/assetlinks.json'] && app['.well-known/assetlinks.json']);
  for (const f of ['icon-coach-192.png', 'apple-touch-icon-coach.png', 'badge-96.png']) assert.ok(coach[f] && app[f], f);
});

test('owner 2026-12-16: the start pages send a link for the other role to the other site and open only their own logins', () => {
  const vm = require('vm');
  const { files: app, coachFiles: coach } = A.build({});
  const head = html => /<script>var XNK_ROLE[^<]*<\/script>\s*<script>([\s\S]*?)<\/script>/.exec(html);
  function run(html, search, store) {
    const m = head(html), role = /var XNK_ROLE = "(\w+)"/.exec(html)[1];
    let to = null;
    const ls = { _: Object.assign({}, store), getItem(k) { return k in this._ ? this._[k] : null; }, setItem(k, v) { this._[k] = String(v); }, key(i) { return Object.keys(this._)[i]; }, get length() { return Object.keys(this._).length; } };
    vm.runInNewContext(m[1], { window: { XNK_ROLE: role }, URLSearchParams, localStorage: ls, addEventListener() {}, location: { search, hash: '', replace(u) { to = u; } } });
    return to;
  }
  assert.strictEqual(run(app['index.html'], '?c=xnk&d=coach', {}), 'https://coach.xnkcoach.id/xnk/');
  assert.strictEqual(run(app['index.html'], '?c=xnk', {}), '/xnk/klien/');
  assert.strictEqual(run(coach['index.html'], '?c=xnk', {}), '/xnk/');
  assert.strictEqual(run(coach['index.html'], '?d=klien&c=xnk', {}), 'https://app.xnkcoach.id/xnk/klien/');
  assert.strictEqual(run(app['index.html'], '?d=coach', {}), 'https://coach.xnkcoach.id/');
  // A coach token on the client site never opens the panel there, and the other way round.
  assert.strictEqual(run(app['index.html'], '', { 'xnk:xnk_admin_token': 't' }), null);
  assert.strictEqual(run(app['index.html'], '', { 'xnk:xnk_member_token': 't' }), '/xnk/klien/');
  assert.strictEqual(run(coach['index.html'], '', { 'xnk:xnk_member_token': 't' }), null);
  assert.strictEqual(run(coach['index.html'], '', { 'xnk:xnk_admin_token': 't' }), '/xnk/');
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
  // Installable: panel as "XNK Coach" (white icon), portal with the coach's brand (black icon).
  const pm = JSON.parse(files['manifest.webmanifest']), km = JSON.parse(files['klien/manifest.webmanifest']);
  assert.strictEqual(pm.name, 'XNK Coach'); assert.strictEqual(pm.scope, '/'); assert.ok(/icon-coach/.test(pm.icons[0].src));
  assert.strictEqual(km.name, 'Vinna'); assert.strictEqual(km.scope, '/klien/'); assert.ok(!/coach/.test(km.icons[0].src));
  assert.ok(files['index.html'].includes('<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon-coach.png">'));
  assert.ok(files['klien/index.html'].includes('<link rel="manifest" href="/klien/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png">'));
  assert.ok(files['icon-coach-512.png'] && files['icon-512.png']);
  // Phase AO: the client app is "Vinna" on the iPhone home screen too, and the domain serves the Android app links.
  assert.ok(files['klien/index.html'].includes('<meta name="apple-mobile-web-app-title" content="Vinna">'));
  assert.ok(JSON.parse(files['.well-known/assetlinks.json']).some(x => x.target.package_name === 'id.my.coachvin.klien'));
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

test('Phase AM: English copies at <folder>en/ only when asked, one service worker and one login for both', () => {
  const plain = A.build({});
  assert.ok(!Object.keys(plain.coachFiles).some(n => /\/en\//.test(n)) && !Object.keys(plain.files).some(n => /\/en\//.test(n)), 'off by default');
  assert.ok(!plain.coachFiles['xnk/config.js'].includes('langs'), 'no picker without copies');
  const { files, coachFiles } = A.build({ en: ['xnk', 'claudia'] });
  assert.ok(!Object.keys(coachFiles).some(n => n.startsWith('vinna/en/')), 'only listed coaches');
  const vm = require('vm');
  for (const [out, dir, kind] of [[coachFiles, 'xnk/', 'panel'], [files, 'xnk/klien/', 'klien'], [coachFiles, 'claudia/', 'panel'], [files, 'claudia/klien/', 'klien']]) {
    const id = out[dir + 'index.html'], en = out[dir + 'en/index.html'];
    assert.ok(en && /<html lang="en"/.test(en), dir + ' English page');
    assert.ok(!out[dir + 'en/sw-app.js'], dir + ' no second worker');
    const shim = /<head>\n<script>([\s\S]*?)<\/script>\n/.exec(id)[1];
    assert.ok(en.includes('<head>\n<script>' + shim + '</script>\n<script>try{var l=localStorage'), dir + ' same storage prefix, guard after it');
    assert.ok(id.includes(shim + "</script>\n<script>try{if(localStorage.getItem('xnk_lang')==='en')"), dir + ' Indonesian page opens en/ when picked');
    const cfgOf = t => { const c = {}; vm.runInNewContext(t, { window: c }); return JSON.parse(JSON.stringify(c.XNK_CONFIG)); };
    const ci = cfgOf(out[dir + 'config.js']), ce = cfgOf(out[dir + 'en/config.js']);
    assert.deepStrictEqual(ci.langs, ['id', 'en']);
    assert.deepStrictEqual(ce.langs, ['id', 'en']);
    assert.strictEqual(ce.lang, 'en');
    assert.strictEqual(ci.lang, undefined);
    assert.strictEqual(ce.exec, ci.exec, dir + ' same engine');
    if (ci.sw) assert.strictEqual(ce.sw, '../' + ci.sw, dir + ' English page registers the Indonesian worker');
    const sw = out[dir + 'sw-app.js'];
    assert.ok(/^var PAGES = \["en\/"\];/m.test(sw), dir + ' worker serves en/');
    const assets = JSON.parse(/^var ASSETS = (\[.*\]);/m.exec(sw)[1]);
    for (const n of Object.keys(out).filter(k => k.startsWith(dir + 'en/') && !k.endsWith('index.html'))) assert.ok(assets.includes(n.slice(dir.length)), dir + ' precaches ' + n);
    for (const a of assets) assert.ok(out[dir + a] !== undefined, dir + ' asset exists: ' + a);
    assert.notStrictEqual(/^var HASH = "(\w+)"/m.exec(sw)[1], /^var HASH = "(\w+)"/m.exec(plain[kind === 'panel' ? 'coachFiles' : 'files'][dir + 'sw-app.js'])[1], dir + ' worker updates');
  }
});

test('T-3685: every coach has an install page for clients: own name, own app, no coach / client choice', () => {
  const { files, coachFiles, coaches } = A.build({});
  for (const c of coaches) {
    const html = files[c.slug + '/pasang/index.html'];
    assert.ok(html.includes('<p class="eyebrow">' + c.brand + '</p>'), c.slug);
    assert.ok(html.includes('"home":"/' + c.slug + '/klien/"') && html.includes('"client":{"last":"' + c.slug + '"}'));
    assert.ok(!/data-role="(coach|klien)" aria-pressed/.test(html) && !html.includes('XNK-Coach-Android.apk'));
    assert.ok(!coachFiles[c.slug + '/pasang/index.html']);
  }
  assert.match(files['index.html'], /last\.p \|\| ls\.getItem/, 'the start page opens the coach of the install page');
  const own = A.buildDomains({})['coachvin.my.id'].files['pasang/index.html'];
  assert.ok(own.includes('Vinna-Android.apk') && own.includes('"home":"/klien/"'));
});

test('Phase AY: coach.xnkcoach.id/kalender/ is the address Google returns to; no coach may take it, and it loads nothing from outside', () => {
  const r = A.build({}), h = r.coachFiles['kalender/index.html'];
  assert.match(h, /functions\/v1\/xnk-engine\/_gcal"/);
  assert.match(h, /name="referrer" content="no-referrer"/);
  assert.doesNotMatch(h, /__[A-Z]+__|<script src|href="https?:/);
  assert.equal(r.files['kalender/index.html'], undefined, 'not on the client site');
  assert.ok(A.RESERVED.includes('kalender'));
});
