'use strict';
// The assembled GitHub Pages site (tools/build-site.js). It replaces the branch deploy, so it must
// publish exactly what the live site serves today, plus /next/.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildSite, legacyWrapper, PUBLISHED, NOT_PUBLISHED, ROOT } = require('../tools/build-site');

test('every root file or folder of the repo is either published or deliberately not', () => {
  const known = new Set([...PUBLISHED, ...NOT_PUBLISHED]);
  const unknown = fs.readdirSync(ROOT).filter(n => !known.has(n));
  assert.deepEqual(unknown, [], 'new root entries must be added to PUBLISHED or NOT_PUBLISHED in tools/build-site.js: ' + unknown.join(', '));
});

test('the site holds the published files and the two static builds, and nothing private', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xnk-site-'));
  try {
    buildSite({ outDir: dir, exec: 'https://script.test/exec', moved: null });
    const has = p => fs.existsSync(path.join(dir, p));
    for (const p of PUBLISHED) assert.ok(has(p), p + ' missing');
    assert.equal(fs.readFileSync(path.join(dir, 'CNAME'), 'utf8').trim(), 'xnk.my.id');
    assert.ok(has('.nojekyll'));
    for (const p of ['next/index.html', 'next/config.js', 'next/landing/index.html', 'next/landing/config.js']) assert.ok(has(p), p);
    assert.match(fs.readFileSync(path.join(dir, 'next', 'config.js'), 'utf8'), /"site":"app"/);
    assert.match(fs.readFileSync(path.join(dir, 'next', 'landing', 'config.js'), 'utf8'), /"site":"landing"/);
    for (const p of ['docs', 'apps-script', 'android', 'android-dana-test', 'ios', 'capacitor', '.github', 'CLAUDE.md', 'README.md', '_config.yml', '.git']) assert.ok(!has(p), p + ' must not be published');
    // the root page is the static panel; the old wrapper is kept at /legacy/ (source: index.html at the repo root)
    const rootHtml = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    assert.match(rootHtml, /<script src="config\.js"><\/script>/);
    assert.match(rootHtml, /<script src="host-local\.[0-9a-f]{10}\.js"><\/script>/);
    assert.ok(rootHtml.includes('<link rel="manifest" href="/manifest.webmanifest">'), 'the root page carries the Home Screen manifest');
    assert.ok(!fs.readFileSync(path.join(dir, 'next', 'index.html'), 'utf8').includes('manifest.webmanifest'), '/next/ stays without it');
    assert.ok(has('sw-app.js') && has('config.js') && fs.readdirSync(dir).some(n => /^app\.[0-9a-f]{10}\.js$/.test(n)), 'the root page has its hashed files and its worker next to it');
    const legacy = fs.readFileSync(path.join(dir, 'legacy', 'index.html'), 'utf8');
    assert.equal(legacy, legacyWrapper());
    assert.ok(!legacy.includes('<script src="/offline-host.js">') && legacy.includes('iframe id="app"'), '/legacy/ is the wrapper without the script that would register /sw.js over the panel worker');
    // the files the old wrapper loads from the root are still there, so /legacy/ works
    for (const f of ['offline.js', 'offline-host.js', 'offline.css', 'sw.js', 'logo.png', 'icon-192.png']) assert.ok(has(f), f + ' (used by /legacy/)');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the site build is repeatable', () => {
  const a = fs.mkdtempSync(path.join(os.tmpdir(), 'xnk-site-a-')), b = fs.mkdtempSync(path.join(os.tmpdir(), 'xnk-site-b-'));
  try {
    buildSite({ outDir: a, exec: 'https://script.test/exec', moved: null }); buildSite({ outDir: b, exec: 'https://script.test/exec' });
    const list = d => fs.readdirSync(d, { recursive: true }).sort();
    assert.deepEqual(list(a), list(b));
  } finally { fs.rmSync(a, { recursive: true, force: true }); fs.rmSync(b, { recursive: true, force: true }); }
});

test('rollback: with rootLegacy (repo variable ROOT_LEGACY=true) the old wrapper is the root page again', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xnk-site-rb-'));
  try {
    buildSite({ outDir: dir, exec: 'https://script.test/exec', moved: null, rootLegacy: true });
    const wrapper = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), wrapper);
    assert.equal(fs.readFileSync(path.join(dir, 'legacy', 'index.html'), 'utf8'), legacyWrapper());
    assert.ok(wrapper.includes('/offline-host.js'), 'the root wrapper (rollback) keeps its offline host');
    assert.ok(!fs.existsSync(path.join(dir, 'sw-app.js')) && !fs.existsSync(path.join(dir, 'config.js')), 'no static-page files at the root');
    assert.ok(fs.existsSync(path.join(dir, 'next', 'index.html')), '/next/ is still there');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('rollback: the ROOT_LEGACY environment variable does the same as the option', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xnk-site-env-'));
  const keep = process.env.ROOT_LEGACY;
  try {
    process.env.ROOT_LEGACY = 'true';
    buildSite({ outDir: dir, exec: 'https://script.test/exec', moved: null });
    assert.equal(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
    process.env.ROOT_LEGACY = 'false';
    buildSite({ outDir: dir, exec: 'https://script.test/exec', moved: null });
    assert.notEqual(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
  } finally { if (keep === undefined) delete process.env.ROOT_LEGACY; else process.env.ROOT_LEGACY = keep; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('pull-based publishing: client/ and landing-pub/ carry a manifest with the sha256 of every file', () => {
  const crypto = require('crypto');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xnk-site-'));
  try {
    buildSite({ outDir: dir, exec: 'https://script.test/exec', moved: null });
    for (const [folder, site] of [['client', 'client'], ['landing-pub', 'landing']]) {
      const m = JSON.parse(fs.readFileSync(path.join(dir, folder, 'manifest.json'), 'utf8'));
      assert.equal(m.v, 1);
      assert.equal(m.site, site);
      assert.ok(m.files['index.html'] && m.files['config.js']);
      const onDisk = fs.readdirSync(path.join(dir, folder)).filter(n => n !== 'manifest.json').sort();
      assert.deepEqual(Object.keys(m.files).sort(), onDisk);
      for (const [n, h] of Object.entries(m.files)) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, folder, n))).digest('hex'), h, n);
      assert.match(fs.readFileSync(path.join(dir, folder, 'config.js'), 'utf8'), new RegExp('"site":"' + site + '"'));
    }
    assert.ok(fs.existsSync(path.join(dir, 'client', 'sw-app.js')) && !fs.existsSync(path.join(dir, 'landing-pub', 'sw-app.js')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ── Phase V (T-3131): the move-night switch ─────────────────────────────────────────────────────────────────────
const { redirectPage, killWorker, HANDOFF_KEYS } = require('../tools/build-redirect');
const { movedConfig } = require('../tools/build-site');

test('moved.json is on in the repo since the owner\'s move (2026-12-09) and keeps its targets', () => {
  const on = movedConfig({ env: {} });
  assert.equal(on && on.on, true, 'the move happened: the repo switch is on');
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps-script', 'platform', 'moved.json'), 'utf8'));
  assert.equal(j.on, true);
  assert.match(j.panel, /^https:\/\/coach\.xnkcoach\.id\/xnk\/$/, 'owner 2026-12-16: coach and client apps apart');
  assert.match(j.client, /^https:\/\/app\.xnkcoach\.id\/xnk\/klien\/$/);
  assert.match(j.landingExec, /^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/xnk-engine\/xnk$/);
  assert.equal(movedConfig({ moved: null }), null, 'the way back: an explicit null turns it off for a build');
});

test('moved: the pages and the portal folder become redirect pages, workers remove themselves, the rest is built as before', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xnk-site-'));
  try {
    const mv = { on: true, panel: 'https://xnkcoach.id/xnk/', client: 'https://xnkcoach.id/xnk/klien/', landingExec: 'https://engine.test/functions/v1/xnk-engine/xnk' };
    buildSite({ outDir: dir, exec: 'https://script.test/exec', moved: mv });
    const rd = f => fs.readFileSync(path.join(dir, f), 'utf8');
    for (const f of ['index.html', 'next/index.html', 'legacy/index.html']) assert.match(rd(f), /"https:\/\/xnkcoach\.id\/xnk\/"/, f);
    assert.match(rd('client/index.html'), /"https:\/\/xnkcoach\.id\/xnk\/klien\/"/);
    for (const f of ['sw.js', 'sw-app.js', 'next/sw-app.js', 'client/sw-app.js']) assert.match(rd(f), /registration\.unregister\(\)/, f);
    // T-3135: the old offline app's page sends its unsent entries to the engine, then opens the portal.
    assert.match(rd('app/index.html'), /"https:\/\/xnkcoach\.id\/xnk\/klien\/"/);
    assert.ok(rd('app/index.html').includes('"https://engine.test/functions/v1/xnk-engine/xnk"') && !rd('app/index.html').includes('xnk_admin_token'));
    assert.match(rd('app/sw.js'), /registration\.unregister\(\)/);
    const man = JSON.parse(rd('client/manifest.json'));
    assert.equal(man.files['index.html'], require('crypto').createHash('sha256').update(rd('client/index.html')).digest('hex'));
    assert.ok(fs.existsSync(path.join(dir, 'landing-pub', 'index.html')));
    assert.doesNotMatch(rd('landing-pub/index.html'), /handoff/, 'the landing is not redirected by this switch');
    const lc = rd('landing-pub/config.js');
    assert.match(lc, /"booking":"https:\/\/xnkcoach\.id\/xnk\/klien\/"/, 'landing booking buttons go straight to the new portal');
    assert.match(lc, /"exec":"https:\/\/engine\.test\/functions\/v1\/xnk-engine\/xnk"/);
    assert.ok(rd('landing-pub/config.js').includes('engine.test/functions/v1/xnk-engine/xnk'), 'T-3133: the landing talks to the new engine');
    assert.ok(!rd('landing-pub/config.js').includes('script.test/exec'));
    assert.ok(rd('client/config.js').includes('script.test/exec'), 'the portal folder keeps its build (its index is the redirect)');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('redirect page: carries only the login and unsent-save keys, in the fragment; refuses a target that is not https', () => {
  const html = redirectPage({ to: 'https://xnkcoach.id/xnk/' });
  assert.deepEqual(HANDOFF_KEYS, ['xnk_admin_token', 'xnk_member_token', 'xnk_admin_me', 'xnk_sync', 'xnk_wl_queue', 'xnk_food_queue']);
  assert.match(html, /#handoff=/);
  assert.match(html, /location\.search/);
  assert.match(html, /<meta http-equiv="refresh"/);
  assert.match(html, /noindex/);
  assert.throws(() => redirectPage({ to: 'http://xnkcoach.id/xnk/' }), /bad target/);
  assert.throws(() => redirectPage({ to: 'javascript:alert(1)' }), /bad target/);
  assert.match(killWorker(), /caches\.delete/);
  assert.throws(() => redirectPage({ to: 'https://a.b/c/', catat: 'http://a.b/c' }), /engine/);
  assert.doesNotMatch(html, /xnk-catat/, 'the default page is unchanged');
  // T-3140: a hub coach's page reads and clears only its own prefix, scope and caches; same default page otherwise.
  const hubPage = redirectPage({ to: 'https://app.xnkcoach.id/claudia/', prefix: 'claudia:', scope: '/claudia/', caches: 'xnk-page-claudia~', brand: 'Claudia' });
  assert.ok(hubPage.includes('localStorage.getItem("claudia:" + k)') && hubPage.includes("getItem('claudia:xnk_theme')"));
  assert.ok(hubPage.includes('<title>Claudia pindah ke alamat baru</title>') && !hubPage.includes('fonts.googleapis'));
  assert.throws(() => redirectPage({ to: 'https://a.b/c/', prefix: 'x"' }), /prefix/);
  assert.match(killWorker('xnk-page-claudia~'), /k\.indexOf\("xnk-page-claudia~"\) === 0/);
});

test('new page: Scripts.html stores a #handoff only under the allowed keys, never over an existing login, and drops the fragment', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'Scripts.html'), 'utf8');
  const start = src.indexOf('    (function () {\n      if (typeof location === \'undefined\') return;\n      var m = /[#&]handoff=');
  const end = src.indexOf('    })();\n', start) + '    })();\n'.length;
  assert.ok(start > 0 && end > start, 'handoff block not found in Scripts.html');
  const block = src.slice(start, end);
  const run = (hash, store) => {
    const ls = Object.assign({}, store);
    let replaced = null;
    const ctx = {
      location: { hash, pathname: '/xnk/', search: '?view=public' },
      history: { state: null, replaceState: (s, t, u) => { replaced = u; } },
      atob: s => Buffer.from(s, 'base64').toString('binary'), escape, decodeURIComponent,
      _lsGet: k => (k in ls ? ls[k] : null), _lsSet: (k, v) => { ls[k] = v; }, JSON, Object,
    };
    require('vm').runInNewContext(block, ctx);
    return { ls, replaced };
  };
  const enc = o => Buffer.from(unescape(encodeURIComponent(JSON.stringify(o))), 'binary').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const r = run('#handoff=' + enc({ xnk_admin_token: 'A', xnk_member_token: 'M', xnk_secret: 'no', xnk_sync: '[{"t":"é"}]' }), { xnk_member_token: 'mine' });
  assert.deepEqual(r.ls, { xnk_admin_token: 'A', xnk_member_token: 'mine', xnk_sync: '[{"t":"é"}]' });
  assert.equal(r.replaced, '/xnk/?view=public');
  assert.deepEqual(run('#handoff=%%%', {}).ls, {});
  assert.equal(run('', {}).replaced, null);
});
