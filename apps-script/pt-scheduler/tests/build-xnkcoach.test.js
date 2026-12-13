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
  // Wave 8: the coach card opens the coach's page on this site, and shows this site's address.
  assert.match(html, /<a class="card coach" href="\/contoh\/"/);
  assert.equal(html.includes('xnk.web.id/contoh/info/'), false);
  assert.match(html, /<span>xnkcoach\.id\/contoh<\/span>/);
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
  assert.match(city, /<a href="\/contoh\/"><b>/);
  assert.match(city, /"url":"https:\/\/xnkcoach\.id\/contoh\/","name":"Coach Contoh"/);
  assert.match(city, /<link rel="canonical" href="https:\/\/xnkcoach\.id\/personal-trainer\/bandung\/">/);
  const redirects = fs.readFileSync(path.join(out, '_redirects'), 'utf8');
  assert.equal(/^\/ /m.test(redirects), false);
  assert.match(redirects, /^\/xnk \/xnk\/ 301$/m);
  const sitemap = fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/xnkcoach\.id\/<\/loc>/);
  assert.equal(sitemap.includes('xnk.web.id'), false);
  assert.match(sitemap, /<loc>https:\/\/xnkcoach\.id\/contoh\/<\/loc>/);
  // The planned market addresses lead to the existing search (Open.md §2).
  assert.match(redirects, /^\/cari \/#masuk 301$/m);
  assert.match(redirects, /^\/kota\/:city \/personal-trainer\/:city\/ 301$/m);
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

test('Wave 8: each coach page lives at xnkcoach.id/<slug>/ with the hub page look; booking opens the coach portal', () => {
  const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'xnkhub-'));
  fs.writeFileSync(path.join(hub, 'hub.json'), JSON.stringify({ coaches: [
    { slug: 'contoh', brand: 'Coach Contoh', exec: 'https://script.google.com/macros/s/AKfycbContoh123456789/exec', place: { name: 'Gym Contoh', city: 'Bandung' } },
    { slug: 'pindah', brand: 'Coach Pindah', exec: 'https://script.google.com/macros/s/AKfycbPindah1234567890/exec',
      panelUrl: 'https://app.xnkcoach.id/pindah/', klienUrl: 'https://app.xnkcoach.id/pindah/klien/', url: 'https://app.xnkcoach.id/pindah/' },
    { slug: 'pemilik', brand: 'Pemilik', exec: 'https://script.google.com/macros/s/AKfycbPemilik12345678/exec', url: 'https://contoh.my.id/', infoUrl: 'https://contoh.my.id/' },
    { slug: 'keluar', brand: 'Coach Keluar', exec: 'https://script.google.com/macros/s/AKfycbKeluar123456789/exec', inactive: true }] }));
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), exec: 'https://example.supabase.co/functions/v1/xnk-engine/xnk', hub });
  const page = fs.readFileSync(path.join(out, 'contoh', 'index.html'), 'utf8');
  const hubPage = require('../../xnk-library/tools/build-hub.js').build(JSON.parse(fs.readFileSync(path.join(hub, 'hub.json'), 'utf8')), { baseDir: hub }).files['contoh/info/index.html'];
  // Same page as the hub's /contoh/info/, only the address, the share preview origin and the CSP hash differ.
  const norm = s => s.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '').split('https://xnkcoach.id/contoh/').join('U').split('https://xnk.web.id/contoh/info/').join('U')
    .replace(/"klien":"[^"]*"/, '').replace(/href="https:\/\/xnk\.web\.id\/contoh\/klien\/"|href="\/contoh\/klien\/"/g, 'K');
  assert.equal(norm(page), norm(hubPage));
  assert.match(page, /<link rel="canonical" href="https:\/\/xnkcoach\.id\/contoh\/">/);
  assert.match(page, /"klien":"https:\/\/xnk\.web\.id\/contoh\/klien\/"/);   // still on Apps Script: portal on the hub
  assert.match(page, /connect-src 'self' https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com;/);
  assert.ok(fs.existsSync(path.join(out, 'contoh', 'icon.svg')));
  // A coach whose apps moved: booking opens its new portal.
  const moved = fs.readFileSync(path.join(out, 'pindah', 'index.html'), 'utf8');
  assert.match(moved, /"klien":"https:\/\/app\.xnkcoach\.id\/pindah\/klien\/"/);
  // Own page elsewhere (the owner) and coaches who left: no page here, and no card for those who left.
  assert.equal(fs.existsSync(path.join(out, 'pemilik')), false);
  assert.equal(fs.existsSync(path.join(out, 'keluar')), false);
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(html, /<a class="card coach" href="https:\/\/contoh\.my\.id\/"/);
  assert.equal(html.includes('Coach Keluar'), false);
});

test('T-3173: coaches who signed up get a card in Masuk that opens their portal on app.xnkcoach.id; bad rows are skipped', () => {
  const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'xnkhub-'));
  fs.writeFileSync(path.join(hub, 'hub.json'), JSON.stringify({ coaches: [
    { slug: 'contoh', brand: 'Coach Contoh', exec: 'https://script.google.com/macros/s/AKfycbContoh123456789/exec', place: { name: 'Gym Contoh', city: 'Bandung' } }] }));
  const su = path.join(hub, 'signups.json');
  fs.writeFileSync(su, JSON.stringify({ coaches: [
    { slug: 'budi-fit', build: 'lib', brand: 'Budi <Fit>', place: { name: '', city: 'Bandung' } },
    { slug: 'contoh', build: 'lib', brand: 'Tabrakan' }, { slug: 'xnk', brand: 'Folder situs' }, { slug: 'Bad Slug', brand: 'x' }] }));
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), hub, signups: su });
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(html, /<a class="card coach" href="https:\/\/app\.xnkcoach\.id\/budi-fit\/klien\/" data-city="bandung"/);
  assert.match(html, /<b>Budi &lt;Fit&gt;<\/b><span class="pl">[\s\S]*?<span>Bandung<\/span><\/span><span>app\.xnkcoach\.id\/budi-fit<\/span>/);
  assert.equal(html.includes('Tabrakan'), false);
  assert.equal(html.includes('Folder situs'), false);
  assert.equal(html.includes('Bad Slug'), false);
  assert.match(html, /Semua kota \(2\)/);
  assert.match(html, /"budi-fit":\{"panel":"https:\/\/app\.xnkcoach\.id\/budi-fit\/","klien":"https:\/\/app\.xnkcoach\.id\/budi-fit\/klien\/"\}/);   // typed name opens the app
  assert.equal(fs.existsSync(path.join(out, 'budi-fit')), false);   // no page at xnkcoach.id/<slug>/ yet (T-3174)
  // Without the file (or with an unreadable one) the build is as before.
  fs.writeFileSync(su, 'not json');
  const out2 = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), hub, signups: su });
  assert.equal(fs.readFileSync(path.join(out2, 'index.html'), 'utf8').includes('app.xnkcoach.id/budi-fit'), false);
});

test('the landing on xnkcoach.id sends coaches to self sign-up (Pro 14 days free) and tells what shipped; the WhatsApp form is gone', () => {
  for (const contactUrl of ['https://wa.me/6281234567890', 'https://instagram.com/xnk']) {
    const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'xnkhub-'));
    fs.writeFileSync(path.join(hub, 'hub.json'), JSON.stringify({ contactUrl, coaches: [
      { slug: 'contoh', brand: 'Coach Contoh', exec: 'https://script.google.com/macros/s/AKfycbContoh123456789/exec' }] }));
    const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), hub });
    const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.equal(html.includes('id="df"'), false);
    assert.equal(html.includes('± 3 hari'), false);
    assert.equal(html.includes('xnk.web.id/namaanda'), false);
    assert.match(html, /<a class="btn daftar" href="\/daftar\/">Daftar<\/a>/);
    assert.match(html, /<a class="btn big" href="\/daftar\/">Daftar sekarang/);
    assert.match(html, /href="\/daftar\/" data-plan="pro30"/);
    assert.equal(html.includes('href="#daftar" data-plan'), false);
    assert.match(html, /<dt>Coba Pro<\/dt><dd>14 hari gratis<\/dd>/);
    assert.match(html, /Bagaimana cara bayar paket\?/);
    assert.match(html, /<b>Cadangan tiap malam<\/b>/);
    assert.match(html, /<span>xnkcoach\.id\/<\/span><input id="slug"/);
    assert.match(html, /Aplikasi membuka app\.xnkcoach\.id/);
  }
});
