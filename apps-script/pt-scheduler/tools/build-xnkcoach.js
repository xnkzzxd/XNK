'use strict';
// The new domain (Phase V, 2026-12-06). xnkcoach.id/ is the XNK Coach landing page (the hub landing, built from the hub
// repo's hub.json). Its canonical, share preview, llms.txt and sitemap name xnkcoach.id; hub coaches still open on
// xnk.web.id, coaches whose apps moved (movedDest: the owner's xnk) open here; the demo is xnkcoach.id/demo/. xnkcoach.id/xnk/ serves the same static app as
// xnk.my.id; --exec picks its backend (owner's choice until the move night: the rehearsal copy on Supabase).
// Output: dist/xnkcoach (not committed). Workflow xnkcoach.yml pushes it to the branch site-xnkcoach, which Cloudflare
// publishes as it is (no build on Cloudflare).
//   node apps-script/pt-scheduler/tools/build-xnkcoach.js [outDir] [--exec URL] [--hub <hub repo dir>] [--engine URL] [--sitekey KEY] [--signups FILE] [--release FILE] [--en-site]
// Each address keeps its own logins and device copies (browser storage is per address), so people log in once there.
const fs = require('fs');
const path = require('path');
const { build, write } = require('./build-static');

const ROOT = path.join(__dirname, '..', '..', '..');
const BASE = '/xnk/';
const HUB_ORIGIN = 'https://xnk.web.id';
const ROOT_FILES = ['favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'logo.png'];

const OWNER_PAGE = 'https://xnkbooking.my.id/';   // the owner's public page (hub.json infoUrl)
const CLIENT = BASE + 'klien/';   // the client portal (T-3131: book.xnkbooking.my.id redirects here after the move)
const ORIGIN = 'https://xnkcoach.id';   // this site's own address: canonical, share preview, llms.txt, sitemap
const DEMO = '/demo/';
// Folders of this site itself: never a coach page (the hub's RESERVED list already refuses them as slugs).
const OWN_DIRS = ['xnk', 'demo', 'aplikasi', 'bantuan', 'fitur', 'en', 'img', 'fonts', 'personal-trainer', 'tentang', 'artikel', 'cari', 'kota'];

// Coaches whose panel and portal no longer live on the hub: the owner's xnk (moved.json, live since 2026-12-09) and any
// hub coach with its own panelUrl / klienUrl or "moved" (T-3140) in hub.json. Masuk and "Lanjutkan" on the landing open these directly.
// Owner 2026-12-16: on app.xnkcoach.id only the client portals stay; each panel moved to coach.xnkcoach.id/<slug>/.
function coachPanel(u) { return String(u).replace(/^https:\/\/app\.xnkcoach\.id\//, COACH_ORIGIN + '/'); }

function movedDest(cfg) {
  const dest = {};
  for (const c of (cfg && cfg.coaches) || []) {
    if (!c.inactive && c.panelUrl && c.klienUrl) dest[c.slug] = { panel: coachPanel(c.panelUrl), klien: c.klienUrl };
    // T-3140: a hub coach that moved to app.xnkcoach.id (moved.app = the panel, the portal is under klien/).
    else if (!c.inactive && c.moved && c.moved.app) dest[c.slug] = { panel: coachPanel(c.moved.app), klien: c.moved.app + 'klien/' };
  }
  let mv = null;
  try { mv = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps-script', 'platform', 'moved.json'), 'utf8')); } catch (e) { /* none */ }
  if (mv && mv.on && mv.panel && mv.client) dest.xnk = { panel: mv.panel, klien: mv.client };
  return dest;
}

// T-3173: coaches who signed up (engine GET _coaches, saved by xnkcoach.yml). Since 2026-12-18 (Zan) they are page
// coaches like the moved hub coaches: a public page at xnkcoach.id/<slug>/ (the hub's info page, data from the engine
// under their slug), a card in the Masuk search, city pages, sitemap and llms.txt; their portal is app.xnkcoach.id/<slug>/klien/
// and their panel coach.xnkcoach.id/<slug>/. Blocked and hidden coaches are never in that list. A bad row is skipped, never a failed build.
const APP_ORIGIN = 'https://app.xnkcoach.id';
const COACH_ORIGIN = 'https://coach.xnkcoach.id';
const ENGINE = 'https://fzxwcdlhxylzffmgfesu.supabase.co/functions/v1/xnk-engine/';   // xnk-prod (same default as build-signup.js)

// "depok" → "Depok", "Kota Yogyakarta" → "Yogyakarta", so one city gets one city page.
function cityName(s) {
  let c = String(s || '').replace(/\s+/g, ' ').trim().replace(/^(kota|kabupaten|kab\.?)\s+/i, '').slice(0, 40);
  if (c && c === c.toLowerCase()) c = c.replace(/(^|[\s-])\S/g, m => m.toUpperCase());
  return c;
}

function signupCoaches(file, engine) {
  if (!file) return [];
  let j = null;
  try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return []; }
  const base = String(engine || ENGINE).replace(/\/?$/, '/');
  const RESERVED = require(path.join(ROOT, 'apps-script', 'platform', 'adapters', 'signup.js')).RESERVED;
  const execRe = require(path.join(ROOT, 'apps-script', 'xnk-library', 'tools', 'build-hub.js')).MOVED_EXEC_RE;
  const out = [];
  for (const c of (j && j.coaches) || []) {
    const slug = String(c && c.slug || '');
    if (!/^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/.test(slug) || /--/.test(slug) || OWN_DIRS.includes(slug) || RESERVED.includes(slug)) continue;
    const brand = String(c.brand || '').replace(/\s+/g, ' ').trim().slice(0, 60) || slug;
    const pl = c.place || {}, city = cityName(pl.city);
    const exec = base + slug;
    if (!execRe.test(exec)) continue;
    out.push(Object.assign({ slug, brand, storageSlug: slug, aliases: [], signup: true,
      place: city ? { name: String(pl.name || '').replace(/\s+/g, ' ').trim().slice(0, 60), city } : null,
      moved: { app: APP_ORIGIN + '/' + slug + '/', exec } },
      // T-3406: country (non-Indonesian only) and the "I also coach online" switch feed the coach search filters.
      /^[A-Z]{2}$/.test(String(c.country || '')) && c.country !== 'ID' ? { country: c.country } : {},
      c.online === true ? { online: true } : {}));
  }
  return out;
}

// The hub's coaches plus the sign-up coaches (a hub coach with the same slug wins).
// A coach who typed the province as the city ("Tanjung Pinang" in "Kepulauan Riau"): people search by city, so the place
// name becomes the city. The old city page address leads to the new one (provinceRedirects).
const PROVINCES = /^(aceh|sumatera (utara|barat|selatan)|riau|kepulauan riau|kepri|jambi|bengkulu|lampung|kepulauan bangka belitung|banten|jawa (barat|tengah|timur)|bali|nusa tenggara (barat|timur)|kalimantan (barat|tengah|selatan|timur|utara)|sulawesi (utara|tengah|selatan|tenggara|barat)|gorontalo|maluku( utara)?|papua.*)$/i;
function cityPlace(c) {
  const p = c.place;
  return p && p.name && PROVINCES.test(p.city) ? Object.assign({}, c, { place: { name: '', city: p.name } }) : c;
}
function provinceRedirects(hub, citySlug) {
  const gone = new Map(), kept = new Set();
  for (const c of hub.coaches) if (c.place) { const d = cityPlace(c); if (d !== c) gone.set(citySlug(c.place.city), citySlug(d.place.city)); else kept.add(citySlug(c.place.city)); }
  return [...gone].filter(([a]) => !kept.has(a)).map(([a, b]) => `/personal-trainer/${a}/ /personal-trainer/${b}/ 301\n`).join('');
}

function withSignups(hub, signed) {
  const have = new Set(hub.coaches.map(c => c.slug));
  return Object.assign({}, hub, { coaches: hub.coaches.concat(signed.filter(c => !have.has(c.slug))).map(cityPlace) });
}

// The owner's apps left xnkcoach.id/xnk/ when moved.json points elsewhere (opts.moved: a config, or null = stay here).
function ownerAway(opts) {
  let mv = opts.moved;
  if (mv === undefined) { try { mv = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps-script', 'platform', 'moved.json'), 'utf8')); } catch (e) { mv = null; } }
  if (!mv || !mv.on || !mv.panel || !mv.client) return null;
  const here = u => String(u).indexOf(ORIGIN + BASE) === 0;
  return here(mv.panel) && here(mv.client) ? null : { panel: mv.panel, client: mv.client };
}

function manifest(base) {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  return Object.assign(m, { id: base, start_url: base, scope: base });
}

function buildXnkcoach(opts) {
  opts = opts || {};
  const out = opts.outDir || path.join(ROOT, 'dist', 'xnkcoach');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const f of ROOT_FILES) fs.copyFileSync(path.join(ROOT, f), path.join(out, f));
  const app = path.join(out, BASE);
  const klien = path.join(out, CLIENT);
  const away = ownerAway(opts);
  if (away) {
    // Owner 2026-12-16: the owner's panel lives on coach.xnkcoach.id/xnk/ and the portal on app.xnkcoach.id/xnk/klien/
    // (moved.json). /xnk/ itself opens the owner's public page (_redirects below). The old folders here carry the login across (#handoff) and remove their own workers and caches.
    const R = require('./build-redirect');
    fs.mkdirSync(app, { recursive: true });
    fs.writeFileSync(path.join(app, 'sw-app.js'), R.killWorker());
    for (const [dir, to] of [[klien, away.client]]) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'index.html'), R.redirectPage({ to, scope: '/xnk/', caches: 'xnk-page-xnk-', title: 'XNK pindah ke ' + to.replace(/^https:\/\//, '').replace(/\/$/, '') }));
      fs.writeFileSync(path.join(dir, 'sw-app.js'), R.killWorker());
    }
  } else {
    write(app, build({ site: 'app', exec: opts.exec, manifest: BASE + 'manifest.webmanifest' }));
    fs.writeFileSync(path.join(app, 'manifest.webmanifest'), JSON.stringify(manifest(BASE), null, 2) + '\n');
    write(klien, build({ site: 'client', exec: opts.exec, manifest: CLIENT + 'manifest.webmanifest' }));
    fs.writeFileSync(path.join(klien, 'manifest.webmanifest'), JSON.stringify(manifest(CLIENT), null, 2) + '\n');
  }
  // The landing page at the front (hub repo checked out in opts.hub). Without it the front opens the panel, as before.
  // Owner 2026-12-31: xnkcoach.id/<slug> is a coach's public page; the owner's is the landing xnkbooking.my.id.
  let redirects = (away ? `/xnk ${OWNER_PAGE} 302\n/xnk/ ${OWNER_PAGE} 302\n` : '/xnk /xnk/ 301\n') + '/xnk/klien /xnk/klien/ 301\n';
  if (opts.hub) {
    const hubBuild = require(path.join(ROOT, 'apps-script', 'xnk-library', 'tools', 'build-hub.js'));
    const cfg = JSON.parse(fs.readFileSync(path.join(opts.hub, 'hub.json'), 'utf8'));
    const signed = signupCoaches(opts.signups, opts.engine);
    const hub = withSignups(hubBuild.readHub(cfg, { baseDir: opts.hub }), signed);
    const dest = movedDest(cfg);
    // Masuk with a typed name, a stored login or "Lanjutkan" opens a signed-up coach's app too (panel on coach.xnkcoach.id).
    for (const c of signed) if (!dest[c.slug]) dest[c.slug] = { panel: coachPanel(c.moved.app), klien: c.moved.app + 'klien/' };
    // Wave 8: the coach pages and the coach search live here. Each active coach's public page is xnkcoach.id/<slug>/
    // (the hub's info page, same look; data from that coach's own backend), and the landing's coach cards, city pages,
    // sitemap and llms.txt point at it. Booking buttons open the coach's portal: the new app for moved coaches, the hub
    // for the rest.
    const klienOf = c => (dest[c.slug] && dest[c.slug].klien) || c.klienUrl || c.url || HUB_ORIGIN + '/' + c.slug + '/klien/';
    const files = Object.assign(hubBuild.landingFiles(hub, { base: HUB_ORIGIN, origin: ORIGIN, dest, demo: DEMO, pages: true, signup: '/daftar/' }),
      hubBuild.coachPageFiles(hub, { origin: ORIGIN, klienOf, data: opts.coachData }));
    // Zan 2027-01-01: city pages with real content and the page of the app's maker (platform/tools/build-kota.js).
    const kota = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-kota.js'));
    Object.assign(files, kota.kotaFiles(hub, { origin: ORIGIN, data: opts.coachData }), kota.makerFiles({ origin: ORIGIN }));
    // Zan 2027-01-01: the free plan, studios, and the articles (platform/tools/build-halaman.js).
    Object.assign(files, require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-halaman.js')).halamanFiles({ origin: ORIGIN, hub, data: opts.coachData }));
    redirects += '/artikel /artikel/ 301\n';
    redirects += `/tentang /${kota.MAKER}/ 301\n/tentang/ /${kota.MAKER}/ 301\n`;
    redirects += provinceRedirects(hubBuild.readHub(cfg, { baseDir: opts.hub }), hubBuild.citySlug);
    for (const n of Object.keys(files)) {
      const top = n.split('/')[0];
      if (n.includes('/') && OWN_DIRS.includes(top)) {
        if (!/^(img|fonts|personal-trainer|tentang|artikel|aplikasi)$/.test(top)) throw new Error('build-xnkcoach: coach "' + top + '" bertabrakan dengan folder situs.');
      }
    }
    for (const [n, body] of Object.entries(files)) {
      if (n === 'robots.txt') continue;   // the hub's lists /<slug>/ folders; this site writes its own below
      fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true });
      fs.writeFileSync(path.join(out, n), body);
    }
    // The demo (D: demo moves to xnkcoach.id/demo): the same built page as xnk.my.id/demo/, state in memory only.
    fs.mkdirSync(path.join(out, 'demo'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'demo', 'index.html'), path.join(out, 'demo', 'index.html'));
  } else {
    redirects = '/ /xnk/ 302\n' + redirects;
  }
  // T-3173: coach sign-up (/daftar/) with its Syarat Layanan and Kebijakan Privasi, and the hub's taken addresses.
  const signup = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-signup.js'));
  const hubCfg = opts.hub ? JSON.parse(fs.readFileSync(path.join(opts.hub, 'hub.json'), 'utf8')) : null;
  const su = signup.signupFiles({ engine: opts.engine, sitekey: opts.sitekey, contact: hubCfg && hubCfg.contactUrl, hub: hubCfg });
  for (const [n, body] of Object.entries(su.files)) {
    fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true });
    fs.writeFileSync(path.join(out, n), body);
  }
  redirects += '/daftar /daftar/ 301\n/syarat /syarat/ 301\n/privasi /privasi/ 301\n';
  // T-3181 (D72): short answers for coaches at /bantuan/ (platform/tools/build-bantuan.js).
  const bantuan = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-bantuan.js'));
  for (const [n, body] of Object.entries(bantuan.bantuanFiles({ origin: ORIGIN, contact: hubCfg && hubCfg.contactUrl }))) {
    fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true });
    fs.writeFileSync(path.join(out, n), body);
  }
  redirects += '/bantuan /bantuan/ 301\n';
  // Zan 2027-01-01: one page per main feature (Indonesian; English with the English site) and a real "not found" page.
  const fitur = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-fitur.js'));
  if (opts.hub) {
    for (const [n, body] of Object.entries(Object.assign({ '404.html': fitur.notFoundPage() }, fitur.fiturFiles({ origin: ORIGIN, en: !!opts.enSite, harga: require(path.join(ROOT, 'apps-script', 'xnk-library', 'tools', 'hub-harga.js')) })))) {
      fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true });
      fs.writeFileSync(path.join(out, n), body);
    }
    redirects += '/fitur /#fitur 301\n/fitur/ /#fitur 301\n' + (opts.enSite ? '/en/features /en/#fitur 301\n/en/features/ /en/#fitur 301\n' : '');
  }
  // T-3551: the download page (and its English copy). Sizes and version come from the release's version.json (--release).
  const aplikasi = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-aplikasi.js'));
  for (const [n, body] of Object.entries(aplikasi.aplikasiFiles({ origin: ORIGIN, release: aplikasi.readRelease(opts.release) }))) {
    fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true });
    fs.writeFileSync(path.join(out, n), body);
  }
  // Zan 2026-12-31: the install link in the coach's "Kirim aplikasi" message. The page itself is on app.xnkcoach.id, where it can
  // tell the Android app (same browser storage) which coach to open.
  redirects += '/:slug/pasang https://app.xnkcoach.id/:slug/pasang/ 302\n/:slug/pasang/ https://app.xnkcoach.id/:slug/pasang/ 302\n';
  redirects += '/aplikasi /aplikasi/ 301\n/en/aplikasi /en/aplikasi/ 301\n';
  // New XNK HQ (docs/platform/HQ2.md, wave 2): the owner's page at /adminxnk/, only with --hq (repo variable HQ2_PAGE)
  // until the switch (wave 4); without it the site is unchanged.
  if (opts.hq) {
    const hq = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-hq.js')).hqFiles({ engine: opts.engine });
    for (const [n, body] of Object.entries(hq.files)) {
      fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true });
      fs.writeFileSync(path.join(out, n), body);
    }
    redirects += '/adminxnk /adminxnk/ 301\n';
  }
  // SEO + GEO (2026-12-14): share images, meta, structured data, sitemap, robots, llms.txt on this site only. The coach
  // and city images start as the front image; xnk-library/tools/build-og.js draws them from og-jobs.json (workflow).
  if (opts.hub) {
    const hubBuild = require(path.join(ROOT, 'apps-script', 'xnk-library', 'tools', 'build-hub.js'));
    const hub = withSignups(hubBuild.readHub(hubCfg, { baseDir: opts.hub }), signupCoaches(opts.signups, opts.engine));
    require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'seo-xnkcoach.js')).seoXnkcoach(out, {
      origin: ORIGIN, hub, data: opts.coachData, en: !!opts.enSite, harga: require(path.join(ROOT, 'apps-script', 'xnk-library', 'tools', 'hub-harga.js')) });
  }
  // Phase AM Wave 6 (T-3406): the English front page at /en/, made from the finished Indonesian one (prices in USD,
  // text from i18n/site-en.json). Only with --en-site (repo variable XNK_EN_SITE) until Zan opens it; without it
  // both pages stay exactly as before.
  if (opts.hub && opts.enSite) {
    const en = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-en-site.js'));
    const idHtml = en.idWithEn(fs.readFileSync(path.join(out, 'index.html'), 'utf8'), ORIGIN);
    const r = en.enLanding(idHtml, { origin: ORIGIN, harga: require(path.join(ROOT, 'apps-script', 'xnk-library', 'tools', 'hub-harga.js')) });
    if (r.missing.length) throw new Error('build-xnkcoach: English text missing in i18n/site-en.json: ' + r.missing.slice(0, 5).join(' | '));
    fs.writeFileSync(path.join(out, 'index.html'), idHtml);
    fs.mkdirSync(path.join(out, 'en'), { recursive: true });
    fs.writeFileSync(path.join(out, 'en', 'index.html'), r.html);
    if (fs.existsSync(path.join(out, 'sitemap.xml'))) {
      const sm = fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
      if (!sm.includes(`<loc>${ORIGIN}/en/</loc>`)) fs.writeFileSync(path.join(out, 'sitemap.xml'), sm.replace(`  <url><loc>${ORIGIN}/</loc></url>\n`, m => m + `  <url><loc>${ORIGIN}/en/</loc></url>\n`));
    }
    // The English sign-up page (same five steps, country list, every call in English).
    const su = en.enSignup(fs.readFileSync(path.join(out, 'daftar', 'index.html'), 'utf8'), { origin: ORIGIN });
    if (su.missing.length) throw new Error('build-xnkcoach: English sign-up text missing in i18n/site-en.json: ' + su.missing.slice(0, 5).join(' | '));
    fs.mkdirSync(path.join(out, 'en', 'signup'), { recursive: true });
    fs.writeFileSync(path.join(out, 'en', 'signup', 'index.html'), su.html);
    // English Terms, Privacy Policy and DPA (support email from the build, never from code).
    const legal = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-signup.js')).legalEnFiles({ support: opts.support, contact: hubCfg && hubCfg.contactUrl });
    for (const [f, body] of Object.entries(legal)) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), body); }
    // The English help page: the `en` block of the same Bantuan builder (lost PIN → the support email).
    const help = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-bantuan.js')).helpEnFiles({ origin: ORIGIN, support: opts.support, contact: hubCfg && hubCfg.contactUrl });
    for (const [f, body] of Object.entries(help)) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), body); }
    if (fs.existsSync(path.join(out, 'sitemap.xml'))) {
      const sm = fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
      const add = ['/en/terms/', '/en/privacy/', '/en/dpa/', '/en/help/'].filter(u => !sm.includes(`<loc>${ORIGIN}${u}</loc>`)).map(u => `  <url><loc>${ORIGIN}${u}</loc></url>\n`).join('');
      if (add) fs.writeFileSync(path.join(out, 'sitemap.xml'), sm.replace('</urlset>', add + '</urlset>'));
    }
    redirects += '/en /en/ 301\n/en/signup /en/signup/ 301\n/en/terms /en/terms/ 301\n/en/privacy /en/privacy/ 301\n/en/dpa /en/dpa/ 301\n/en/help /en/help/ 301\n';
    require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'seo-xnkcoach.js')).seoEnglish(out, { origin: ORIGIN });
  }
  // The market's planned addresses (Open.md §2) lead to the existing search: the coach list in the landing's Masuk sheet (#masuk opens it) and the city pages.
  if (opts.hub) redirects += '/cari /#masuk 301\n/cari/ /#masuk 301\n/kota/:city /personal-trainer/:city/ 301\n/kota/:city/ /personal-trainer/:city/ 301\n';
  fs.writeFileSync(path.join(out, '_redirects'), redirects);
  fs.writeFileSync(path.join(out, '_headers'), require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-app.js')).HEADERS);
  if (!opts.hub) fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nDisallow: /xnk/\nDisallow: /demo/\n');
  // Cloudflare may publish the branch as a Worker with static assets (what its "Create" screen makes by default) or as
  // Pages. This config makes "npx wrangler deploy" serve the files as they are, with no build step; Pages ignores it.
  fs.writeFileSync(path.join(out, 'wrangler.jsonc'), JSON.stringify({
    name: 'xnkcoach', compatibility_date: '2026-12-01', assets: { directory: '.', not_found_handling: '404-page' },
  }, null, 2) + '\n');
  fs.writeFileSync(path.join(out, '.assetsignore'), 'wrangler.jsonc\n.assetsignore\n.git\nog-jobs.json\n');
  return out;
}

module.exports = { ENGINE, buildXnkcoach, movedDest, signupCoaches, cityName, BASE, CLIENT, ORIGIN };

if (require.main === module) {
  const args = process.argv.slice(2);
  const ei = args.indexOf('--exec');
  const exec = ei >= 0 ? args.splice(ei, 2)[1] || undefined : undefined;
  const hi = args.indexOf('--hub');
  const hub = hi >= 0 ? path.resolve(args.splice(hi, 2)[1]) : undefined;
  const flag = k => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] || undefined : undefined; };
  const engine = flag('--engine');     // T-3173: engine base for the sign-up page (default xnk-prod)
  const sitekey = flag('--sitekey');   // Turnstile site key (default Cloudflare's test key)
  const signups = flag('--signups');   // engine's _coaches answer saved to a file (sign-up coaches in the Masuk list)
  const release = flag('--release');   // T-3551: version.json of release app-latest (sizes on /aplikasi/)
  const hqi = args.indexOf('--hq');      // New XNK HQ at /adminxnk/ (wave 2; on from the switch)
  const hq = hqi >= 0 ? !!args.splice(hqi, 1) : false;
  const eni = args.indexOf('--en-site');  // T-3406: English front page at /en/ (off until Zan opens it)
  const enSite = eni >= 0 ? !!args.splice(eni, 1) : process.env.XNK_EN_SITE === 'true';
  const support = process.env.XNK_SUPPORT_EMAIL || '';   // Zan 24 Dec: the support address on English pages
  // Public coach data for the HTML (platform/tools/coach-data.js); a missing or broken file = pages fill themselves in the browser.
  const dataFile = flag('--coach-data');
  let coachData = null;
  try { if (dataFile) coachData = JSON.parse(fs.readFileSync(path.resolve(dataFile), 'utf8')); } catch (e) { console.log('coach-data: tidak terbaca, dilewati'); }
  const out = buildXnkcoach({ coachData, outDir: args[0] ? path.resolve(args[0]) : undefined, exec, hub, engine, sitekey, signups: signups && path.resolve(signups), hq, enSite, support, release: release && path.resolve(release) });
  console.log('xnkcoach: ' + path.relative(process.cwd(), out));
}
