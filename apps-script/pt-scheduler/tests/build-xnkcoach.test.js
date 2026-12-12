// xnkcoach.id/xnk/: the same static panel as xnk.my.id, under a sub-folder, with its own manifest and service worker scope.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildXnkcoach } = require('../tools/build-xnkcoach.js');

test('builds the panel under /xnk/ with its own manifest, worker and the live backend', () => {
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), exec: 'https://script.google.com/macros/s/TEST/exec' });
  const html = fs.readFileSync(path.join(out, 'xnk', 'index.html'), 'utf8');
  assert.match(html, /<link rel="manifest" href="\/xnk\/manifest.webmanifest">/);
  assert.equal(html.includes('href="/manifest.webmanifest"'), false);
  const m = JSON.parse(fs.readFileSync(path.join(out, 'xnk', 'manifest.webmanifest'), 'utf8'));
  assert.deepEqual([m.id, m.start_url, m.scope], ['/xnk/', '/xnk/', '/xnk/']);
  m.icons.forEach(i => assert.ok(fs.existsSync(path.join(out, i.src)), i.src));
  const cfg = fs.readFileSync(path.join(out, 'xnk', 'config.js'), 'utf8');
  assert.match(cfg, /"exec":"https:\/\/script.google.com\/macros\/s\/TEST\/exec"/);
  assert.match(cfg, /"sw":"sw-app.js"/);   // relative: the worker's scope is /xnk/
  assert.ok(fs.existsSync(path.join(out, 'xnk', 'sw-app.js')));
  assert.match(fs.readFileSync(path.join(out, '_redirects'), 'utf8'), /^\/ \/xnk\/ 302$/m);
  assert.equal(fs.existsSync(path.join(out, 'CNAME')), false);
  // Also deployable as a Cloudflare Worker with static assets: no build step, the config itself is not served.
  const w = JSON.parse(fs.readFileSync(path.join(out, 'wrangler.jsonc'), 'utf8'));
  assert.deepEqual(w.assets, { directory: '.' });
  assert.equal(w.main, undefined);
  assert.match(fs.readFileSync(path.join(out, '.assetsignore'), 'utf8'), /^wrangler\.jsonc$/m);
});

test('with the hub repo, the front page is the XNK Coach landing at xnkcoach.id; hub coaches open on xnk.web.id, moved ones here', () => {
  const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'xnkhub-'));
  fs.writeFileSync(path.join(hub, 'hub.json'), JSON.stringify({ coaches: [
    { slug: 'contoh', brand: 'Coach Contoh', exec: 'https://script.google.com/macros/s/AKfycbContoh123456789/exec', place: { name: 'Gym Contoh', city: 'Bandung' } }] }));
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), exec: 'https://example.supabase.co/functions/v1/xnk-engine/xnk', hub });
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(html, /href="https:\/\/xnk\.web\.id\/contoh\/info\/"/);
  assert.equal(/href="\/contoh\//.test(html), false);
  // Opening a coach (stored login, Masuk, Lanjutkan) goes to the hub, except coaches whose apps moved off it.
  assert.match(html, /location\.replace\(XU\(MAP\[s\] \|\| s, klien\)\)/);
  assert.match(html, /location\.href = XU\(s, d === 'klien'\)/);
  assert.match(html, /"https:\/\/xnk\.web\.id" \+ '\/' \+ s \+ '\/'/);
  assert.match(html, /"xnk":\{"panel":"https:\/\/xnkcoach\.id\/xnk\/","klien":"https:\/\/xnkcoach\.id\/xnk\/klien\/"\}/);
  assert.equal(html.includes("'xnk.web.id/' + last.s"), false);
  // xnkcoach.id is the site's own address: canonical, share preview, structured data; the demo lives here too.
  assert.match(html, /<link rel="canonical" href="https:\/\/xnkcoach\.id\/">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/xnkcoach\.id\/img\/og\.jpg">/);
  assert.match(html, /"@type":"WebSite","@id":"https:\/\/xnkcoach\.id\/#website"/);
  assert.equal(html.includes('xnk.my.id/demo'), false);
  assert.match(html, /href="\/demo\/\?klien"/);
  assert.ok(fs.existsSync(path.join(out, 'demo', 'index.html')));
  const city = fs.readFileSync(path.join(out, 'personal-trainer', 'bandung', 'index.html'), 'utf8');
  assert.match(city, /href="https:\/\/xnk\.web\.id\/contoh\/info\/"/);
  assert.match(city, /<link rel="canonical" href="https:\/\/xnkcoach\.id\/personal-trainer\/bandung\/">/);
  const redirects = fs.readFileSync(path.join(out, '_redirects'), 'utf8');
  assert.equal(/^\/ /m.test(redirects), false);
  assert.match(redirects, /^\/xnk \/xnk\/ 301$/m);
  const sitemap = fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/xnkcoach\.id\/<\/loc>/);
  assert.equal(sitemap.includes('xnk.web.id'), false);
  assert.match(fs.readFileSync(path.join(out, 'llms.txt'), 'utf8'), /\[XNK Coach\]\(https:\/\/xnkcoach\.id\/\)/);
  const robots = fs.readFileSync(path.join(out, 'robots.txt'), 'utf8');
  assert.match(robots, /Disallow: \/xnk\//);
  assert.match(robots, /Sitemap: https:\/\/xnkcoach\.id\/sitemap\.xml/);
  assert.match(fs.readFileSync(path.join(out, 'xnk', 'config.js'), 'utf8'), /example\.supabase\.co/);
});

test('T-3131: the client portal under /xnk/klien/ (target of book.xnkbooking.my.id after the move), own manifest and worker', () => {
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), exec: 'https://x.supabase.co/functions/v1/xnk-engine/xnk' });
  const html = fs.readFileSync(path.join(out, 'xnk', 'klien', 'index.html'), 'utf8');
  assert.match(html, /<link rel="manifest" href="\/xnk\/klien\/manifest.webmanifest">/);
  assert.equal(html.includes('href="/manifest.webmanifest"'), false);
  const m = JSON.parse(fs.readFileSync(path.join(out, 'xnk', 'klien', 'manifest.webmanifest'), 'utf8'));
  assert.deepEqual([m.id, m.start_url, m.scope], ['/xnk/klien/', '/xnk/klien/', '/xnk/klien/']);
  const cfg = fs.readFileSync(path.join(out, 'xnk', 'klien', 'config.js'), 'utf8');
  assert.match(cfg, /"site":"client"/);
  assert.match(cfg, /xnk-engine\/xnk"/);
  assert.ok(fs.existsSync(path.join(out, 'xnk', 'klien', 'sw-app.js')));
  assert.match(fs.readFileSync(path.join(out, '_redirects'), 'utf8'), /^\/xnk\/klien \/xnk\/klien\/ 301$/m);
});
