// xnkcoach.id/xnk/: the same static panel as xnk.my.id, under a sub-folder, with its own manifest and service worker scope.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildXnkcoach } = require('../tools/build-xnkcoach.js');

test('builds the panel under /xnk/ with its own manifest, worker and the live backend (moved.json off)', () => {
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), exec: 'https://script.google.com/macros/s/TEST/exec', moved: null });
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
  assert.deepEqual(w.assets, { directory: '.', not_found_handling: '404-page' });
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
  assert.match(html, /"xnk":\{"panel":"https:\/\/coach\.xnkcoach\.id\/xnk\/","klien":"https:\/\/app\.xnkcoach\.id\/xnk\/klien\/"\}/);
  assert.equal(html.includes("'xnk.web.id/' + last.s"), false);
  // xnkcoach.id is the site's own address: canonical, share preview, structured data; the demo lives here too.
  assert.match(html, /<link rel="canonical" href="https:\/\/xnkcoach\.id\/">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/xnkcoach\.id\/img\/og\/xnkcoach\.jpg">/);
  assert.match(html, /"@type":"WebSite","@id":"https:\/\/xnkcoach\.id\/#website"/);
  assert.equal(html.includes('xnk.my.id/demo'), false);
  assert.match(html, /href="\/demo\/\?klien"/);
  assert.ok(fs.existsSync(path.join(out, 'demo', 'index.html')));
  const city = fs.readFileSync(path.join(out, 'personal-trainer', 'bandung', 'index.html'), 'utf8');
  assert.match(city, /<a class="btn" href="\/contoh\/">/);
  assert.match(city, /"url":"https:\/\/xnkcoach\.id\/contoh\/","name":"Coach Contoh"/);
  assert.match(city, /<link rel="canonical" href="https:\/\/xnkcoach\.id\/personal-trainer\/bandung\/">/);
  const redirects = fs.readFileSync(path.join(out, '_redirects'), 'utf8');
  assert.equal(/^\/ /m.test(redirects), false);
  assert.match(redirects, /^\/xnk https:\/\/xnkbooking\.my\.id\/ 302$/m);
  assert.match(redirects, /^\/xnk\/ https:\/\/xnkbooking\.my\.id\/ 302$/m);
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
  assert.equal(fs.existsSync(path.join(out, 'xnk', 'index.html')), false, 'xnkcoach.id/xnk is the public page, never the panel');
});

test('T-3131: the client portal under /xnk/klien/ (target of book.xnkbooking.my.id after the move), own manifest and worker', () => {
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), exec: 'https://x.supabase.co/functions/v1/xnk-engine/xnk', moved: null });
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
  // SEO (2026-12-14): share tags and structured data differ on purpose (own image, xnkcoach.id addresses).
  // Icon links too (Zan 2027-01-01: the XNK icon on every coach page here, the hub keeps its letter).
  const norm = s => s.replace(/<link rel="(icon|apple-touch-icon)"[^>]*>\n?/g, '').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
    .replace(/<meta (property|name)="(og:image[a-z:]*|twitter:(card|image))" content="[^"]*">\n?/g, '').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/g, '').split('https://xnkcoach.id/contoh/').join('U').split('https://xnk.web.id/contoh/info/').join('U')
    .replace(/"klien":"[^"]*"/, '').replace(/href="https:\/\/xnk\.web\.id\/contoh\/klien\/"|href="\/contoh\/klien\/"/g, 'K');
  assert.equal(norm(page), norm(hubPage));
  assert.match(page, /<link rel="canonical" href="https:\/\/xnkcoach\.id\/contoh\/">/);
  assert.match(page, /"klien":"https:\/\/xnk\.web\.id\/contoh\/klien\/"/);   // still on Apps Script: portal on the hub
  assert.match(page, /connect-src 'self' https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com;/);
  assert.match(page, /<link rel="icon" href="\/favicon\.ico" sizes="any">/);
  assert.match(page, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png">/);
  assert.equal(fs.existsSync(path.join(out, 'contoh', 'icon.svg')), false);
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

test('T-3173 / 2026-12-18: coaches who signed up get a public page at xnkcoach.id/<slug>/, a Masuk card, city page, sitemap and llms.txt; bad rows are skipped', () => {
  const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'xnkhub-'));
  fs.writeFileSync(path.join(hub, 'hub.json'), JSON.stringify({ coaches: [
    { slug: 'contoh', brand: 'Coach Contoh', exec: 'https://script.google.com/macros/s/AKfycbContoh123456789/exec', place: { name: 'Gym Contoh', city: 'Bandung' } }] }));
  const su = path.join(hub, 'signups.json');
  fs.writeFileSync(su, JSON.stringify({ coaches: [
    { slug: 'budi-fit', build: 'lib', brand: 'Budi <Fit>', place: { name: '', city: 'kota bandung' } },
    { slug: 'sari', build: 'lib', brand: 'Sari', place: { name: 'Gym Sari', city: 'depok' } },
    { slug: 'contoh', build: 'lib', brand: 'Tabrakan' }, { slug: 'xnk', brand: 'Folder situs' }, { slug: 'daftar', brand: 'Kata cadangan' }, { slug: 'Bad Slug', brand: 'x' }] }));
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), hub, signups: su });
  const rd = f => fs.readFileSync(path.join(out, f), 'utf8');
  const html = rd('index.html');
  assert.match(html, /<a class="card coach" href="\/budi-fit\/" data-city="bandung"/);   // "kota bandung" = Bandung (one city page)
  assert.match(html, /<b>Budi &lt;Fit&gt;<\/b><span class="pl">[\s\S]*?<span>Bandung<\/span><\/span><span>xnkcoach\.id\/budi-fit<\/span>/);
  for (const bad of ['Tabrakan', 'Folder situs', 'Kata cadangan', 'Bad Slug']) assert.equal(html.includes(bad), false, bad);
  assert.match(html, /Semua kota \(3\)/);
  assert.match(html, /"budi-fit":\{"panel":"https:\/\/coach\.xnkcoach\.id\/budi-fit\/","klien":"https:\/\/app\.xnkcoach\.id\/budi-fit\/klien\/"\}/);   // typed name opens the app
  // The page: the hub's info page, data from the engine under the coach's slug, booking in the coach's portal.
  const page = rd('budi-fit/index.html');
  assert.match(page, /"exec":"https:\/\/fzxwcdlhxylzffmgfesu\.supabase\.co\/functions\/v1\/xnk-engine\/budi-fit"/);
  assert.match(page, /"klien":"https:\/\/app\.xnkcoach\.id\/budi-fit\/klien\/"/);
  assert.match(page, /<link rel="canonical" href="https:\/\/xnkcoach\.id\/budi-fit\/">/);
  assert.match(page, /connect-src 'self' https:\/\/fzxwcdlhxylzffmgfesu\.supabase\.co/);
  assert.match(page, /"@type":\["LocalBusiness"/);
  assert.match(page, /<span>Bandung<\/span>/);   // no place name: the city alone, never ", Bandung"
  assert.equal(/, Bandung|Bandung \(\)/.test(page), false);
  assert.match(rd('sari/index.html'), /Gym Sari · Depok/);
  assert.match(rd('sitemap.xml'), /<loc>https:\/\/xnkcoach\.id\/budi-fit\/<\/loc>/);
  assert.match(rd('personal-trainer/bandung/index.html'), /<h2>Budi &lt;Fit&gt;<\/h2>[\s\S]*?<span>Bandung<\/span>[\s\S]*?href="\/budi-fit\/"/);
  assert.match(rd('personal-trainer/depok/index.html'), /<h2>Sari<\/h2>[\s\S]*?<span>Gym Sari, Depok<\/span>/);
  assert.match(rd('llms.txt'), /\[Budi <Fit>\]\(https:\/\/xnkcoach\.id\/budi-fit\/\): personal trainer — Bandung;/);
  assert.equal(fs.existsSync(path.join(out, 'contoh', 'index.html')) && rd('contoh/index.html').includes('Tabrakan'), false);   // the hub coach wins
  // Without the file (or with an unreadable one) the build is as before.
  fs.writeFileSync(su, 'not json');
  const out2 = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), hub, signups: su });
  assert.equal(fs.readFileSync(path.join(out2, 'index.html'), 'utf8').includes('budi-fit'), false);
  assert.equal(fs.existsSync(path.join(out2, 'budi-fit')), false);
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
    assert.match(html, /aplikasi\/\?untuk=coach#android/);
  }
});

test('SEO + GEO on xnkcoach.id: share images, structured data, sitemap, robots, llms.txt (2026-12-14)', () => {
  const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'xnkhub-'));
  fs.writeFileSync(path.join(hub, 'hub.json'), JSON.stringify({ instagramUrl: 'https://instagram.com/xnkcoach', coaches: [
    { slug: 'contoh', brand: 'Coach Contoh', exec: 'https://script.google.com/macros/s/AKfycbContoh123456789/exec', place: { name: 'Gym Contoh', city: 'Bandung' } }] }));
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), exec: 'https://example.supabase.co/functions/v1/xnk-engine/xnk', hub });
  const rd = f => fs.readFileSync(path.join(out, f), 'utf8');
  const lds = h => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
  // Every image the pages name exists (coach and city start as the front image until build-og.js draws them).
  for (const f of ['index.html', 'contoh/index.html', 'daftar/index.html', 'privasi/index.html', 'syarat/index.html', 'personal-trainer/index.html', 'personal-trainer/bandung/index.html']) {
    const h = rd(f);
    const imgs = [...h.matchAll(/<meta (?:property|name)="(?:og|twitter):image" content="https:\/\/xnkcoach\.id\/([^"]+)">/g)].map(m => m[1]);
    assert.equal(imgs.length, 2, f);
    imgs.forEach(i => assert.ok(fs.existsSync(path.join(out, i)), f + ' → ' + i));
    assert.match(h, /<meta name="twitter:card" content="summary_large_image">/, f);
    assert.equal((h.match(/property="og:image"/g) || []).length, 1, f);
    lds(h).forEach(o => assert.equal(JSON.stringify(o).includes('xnk.web.id'), false, f));
  }
  assert.ok(fs.existsSync(path.join(out, 'img/og/c/contoh.jpg')));
  const jobs = JSON.parse(rd('og-jobs.json'));
  assert.deepEqual(jobs.map(j => j.out).sort(), ['img/og/c/contoh.jpg', 'img/og/kota.jpg', 'img/og/kota/bandung.jpg']);
  assert.match(rd('.assetsignore'), /^og-jobs\.json$/m);
  // Front page: offer in the description, answer-first FAQ with prices from hub-harga.js, richer app + org data.
  const home = rd('index.html');
  assert.match(home, /<meta name="description" content="[^"]*Free untuk 3 klien\.">/);
  const ld = lds(home), app = ld.find(o => o['@type'] === 'SoftwareApplication'), org = ld.find(o => o['@type'] === 'Organization');
  assert.equal(app.publisher['@id'], 'https://xnkcoach.id/#org');
  assert.ok(app.featureList.length >= 5 && app.screenshot.length >= 2);
  assert.deepEqual(org.sameAs, ['https://instagram.com/xnkcoach']);
  const faq = ld.find(o => o['@type'] === 'FAQPage').mainEntity.map(q => q.name);
  assert.deepEqual(faq.slice(0, 2), ['Apa itu XNK Coach?', 'Berapa harga XNK Coach?']);
  assert.match(home, /Starter Rp99\.000 per bulan/);
  assert.equal(home.includes('<code>xnk.web.id/</code>'), false);
  // Coach page: its own business data on this site.
  const coach = lds(rd('contoh/index.html')).find(o => /#coach$/.test(o['@id']));
  assert.equal(coach.image, 'https://xnkcoach.id/img/og/c/contoh.jpg');
  assert.equal(coach.isPartOf['@id'], 'https://xnkcoach.id/#website');
  assert.ok(lds(rd('daftar/index.html')).some(o => o['@type'] === 'WebPage'));
  // Sitemap, robots (answer engines keep the private folders closed), llms.txt with prices.
  assert.match(rd('sitemap.xml'), /<loc>https:\/\/xnkcoach\.id\/daftar\/<\/loc>/);
  const robots = rd('robots.txt');
  assert.match(robots, /User-agent: OAI-SearchBot\n[\s\S]*?Allow: \/\nDisallow: \/xnk\/\nDisallow: \/demo\//);
  assert.equal((robots.match(/Disallow: \/xnk\//g) || []).length, 2);
  const llms = rd('llms.txt');
  assert.match(llms, /Starter: Rp99\.000/);
  assert.match(llms, /\[Daftar sebagai coach\]\(https:\/\/xnkcoach\.id\/daftar\/\)/);
  assert.equal(/pendaftaran lewat WhatsApp/.test(llms), false);
});

test('share image template: brand rules (black/white, Anton + Inter, corners ≤ 4 px, no gradient)', () => {
  const { ogHtml } = require('../../xnk-library/tools/build-og.js');
  for (const spec of [{ kind: 'home' }, { kind: 'signup' }, { kind: 'city', city: 'Bandung', count: 2, url: 'x' }, { kind: 'cities', count: 3, url: 'x' },
    { kind: 'coach', name: 'Coach <b>Contoh</b>', city: 'Bandung', place: 'Gym', url: 'x', initial: 'C' }]) {
    const h = ogHtml(spec);
    assert.equal(/gradient/i.test(h), false);
    for (const m of h.matchAll(/border-radius:(\d+)px/g)) assert.ok(+m[1] <= 4);
    assert.equal(h.includes('<b>Contoh</b>'), false);   // escaped
    assert.match(h, /font-family:Anton/);
  }
});

test('coach share image: the coach photo, the XNK logo without one, never a letter (owner, 2027-01-01)', () => {
  const { ogHtml } = require('../../xnk-library/tools/build-og.js');
  const h = ogHtml({ kind: 'coach', name: 'Coach', url: 'x', initial: 'Q' });
  assert.match(h, /<svg class="xm" viewBox="0 0 948 895"/);
  assert.equal(/class="n">Q</.test(h), false);
  assert.equal(/<img class="ph"/.test(h), false);
  const p = ogHtml({ kind: 'coach', name: 'Coach', url: 'x', photo: 'data:image/jpeg;base64,AAAA', facts: [['50K', 'mulai per sesi']] });
  // The whole photo, never cropped (owner, 2027-01-01: faces and bodies were cut off).
  assert.match(p, /<img class="ph" src="data:image\/jpeg;base64,AAAA"/);
  assert.match(p, /\.ph\{[^}]*object-fit:contain/);
  assert.equal(p.includes('<svg class="xm"'), false);
  assert.match(p, /<b>50K<\/b><span>mulai per sesi<\/span>/);
});

test('owner 2026-12-16: with moved.json on coach / app, /xnk/klien/ is a redirect page that carries the login, and both old workers go; /xnk/ is the public page (2026-12-31)', () => {
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), exec: 'https://x.supabase.co/functions/v1/xnk-engine/xnk' });
  const rd = f => fs.readFileSync(path.join(out, f), 'utf8');
  assert.match(rd('_redirects'), /^\/xnk\/ https:\/\/xnkbooking\.my\.id\/ 302$/m);
  assert.match(rd('xnk/klien/index.html'), /"https:\/\/app\.xnkcoach\.id\/xnk\/klien\/"/);
  assert.match(rd('xnk/klien/index.html'), /handoff/);
  for (const f of ['xnk/sw-app.js', 'xnk/klien/sw-app.js']) assert.match(rd(f), /unregister/, f);
  assert.equal(fs.existsSync(path.join(out, 'xnk', 'config.js')), false, 'no app left at the old address');
});
