'use strict';
// T-3171 (Wave 8, D57): the apps for every moved coach, as two Cloudflare Workers with static assets (no code running at
// Cloudflare). Owner 2026-12-16: coaches and clients get separate apps, so clients never land on a coach login.
//   app.xnkcoach.id   (Worker xnkcoach-app, clients)   /  client start page (app/index.html, role klien): pick the coach
//                                                       /<slug>/klien/  that coach's portal
//                                                       /<slug>/        the same portal (redirect to klien/, owner 2026-12-31)
//   coach.xnkcoach.id (Worker xnkcoach-coach, coaches) /  coach start page (same file, role coach)
//                                                       /<slug>/        that coach's panel
// The panel and portal are the same static app as xnk.my.id (own) or the Library build (lib, hub coaches, Wave 5),
// calling the engine at <engine>/<slug>. Every coach shares one origin per site, so each coach page gets the hub's
// storage prefix (xnk-library/hub-site/storage-prefix.js, inline at the top of <head>) and its own service-worker cache
// prefix xnk-page-<slug>~panel~ / ~klien~ (Phase AB). The coach list is app/coaches.json; a coach is added there on
// their move night.
//   node apps-script/platform/tools/build-app.js [outDir] [--coach <dir>] [--engine https://<ref>.supabase.co/functions/v1/xnk-engine/] [--signups <file>] [--domains <dir>] [--release <file>]
// A coach with "domain" in coaches.json (own domain) also gets <dir>/<domain>/: a third kind of Worker, see buildDomains.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..', '..');
const HERE = path.join(__dirname, '..');
const STATIC = require(path.join(ROOT, 'apps-script', 'pt-scheduler', 'tools', 'build-static.js'));
const SHIM = path.join(ROOT, 'apps-script', 'xnk-library', 'hub-site', 'storage-prefix.js');
const ENGINE = 'https://fzxwcdlhxylzffmgfesu.supabase.co/functions/v1/xnk-engine/';
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/;
const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
// Folders of the Worker itself and words kept for later pages: never a coach address.
const RESERVED = ['app', 'api', 'admin', 'adminxnk', 'konten', 'klien', 'kalender', 'aplikasi', 'daftar', 'masuk', 'cari', 'kota', 'demo', 'fonts', 'assets', 'static', 'sw', 'www'];
const ROOT_FILES = ['favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'badge-96.png',
  'apple-touch-icon-coach.png', 'icon-coach-192.png', 'icon-coach-512.png', 'icon-coach-maskable-512.png'];
// Owner 2026-12-16: the coach panel and the client app must look different on the Home Screen. The panel installs as
// "XNK Coach" with the inverted icon (white tile, black X); the client app stays "XNK" with the black icon.
const PANEL_NAME = 'XNK Coach';
const CLIENT_NAME = 'XNK';
const APP_ORIGIN = 'https://app.xnkcoach.id';
const COACH_ORIGIN = 'https://coach.xnkcoach.id';
const PANEL_ICONS = [
  { src: '/icon-coach-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: '/icon-coach-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: '/icon-coach-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
];

let tenantMod = null;
const TENANT = () => tenantMod || (tenantMod = require(path.join(ROOT, 'apps-script', 'xnk-library', 'tools', 'build-tenant.js')));
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

// T-3173: coaches who signed up on xnkcoach.id/daftar come from the engine's public list (GET <engine>_coaches, saved to
// a file by xnkcoach.yml and passed as --signups); they run the Library build. coaches.json wins on a clash.
function readCoaches(file, signupsFile) {
  const cfg = JSON.parse(fs.readFileSync(file || path.join(HERE, 'app', 'coaches.json'), 'utf8'));
  const list = (cfg.coaches || []).slice();
  if (signupsFile) {
    const extra = JSON.parse(fs.readFileSync(signupsFile, 'utf8'));
    const have = new Set(list.map(c => String(c.slug)));
    for (const c of (extra && extra.coaches) || []) {
      if (!c || have.has(String(c.slug)) || c.build !== 'lib') continue;
      if (!SLUG_RE.test(String(c.slug)) || RESERVED.includes(String(c.slug))) continue;   // never break the build for one row
      list.push(Object.assign({ slug: String(c.slug), build: 'lib', brand: String(c.brand || '').trim().slice(0, 60) || String(c.slug), place: c.place || {} },
        c.lang === 'en' ? { lang: 'en' } : {}));   // Phase AM: an English sign-up also gets the English copies
      have.add(String(c.slug));
    }
  }
  const seen = new Set();
  return list.map(c => {
    const slug = String(c.slug || '');
    if (!SLUG_RE.test(slug) || /--/.test(slug)) throw new Error('coaches.json: slug "' + slug + '" tidak valid.');
    if (RESERVED.includes(slug)) throw new Error('coaches.json: "' + slug + '" kata cadangan.');
    if (seen.has(slug)) throw new Error('coaches.json: "' + slug + '" dua kali.');
    seen.add(slug);
    if (c.build !== 'own' && c.build !== 'lib') throw new Error('coaches.json: "' + slug + '": build "' + c.build + '" tidak dikenal.');
    const brand = String(c.brand || '').trim();
    if (!brand || brand.length > 60) throw new Error('coaches.json: "' + slug + '": brand wajib, maksimal 60 huruf.');
    const pl = c.place || {};
    const place = { name: String(pl.name || '').trim().slice(0, 60), city: String(pl.city || '').trim().slice(0, 40) };
    // Own domain (owner 2026-12-16, Vinna: coachvin.my.id): the coach's Library pages also served at the root of their
    // own domain by a separate assets-only Worker (buildDomains), deployed with this one.
    const domain = c.domain == null ? '' : String(c.domain).trim().toLowerCase();
    if (domain && (!DOMAIN_RE.test(domain) || /xnkcoach\.id$|xnk\.(my|web)\.id$/.test(domain))) throw new Error('coaches.json: "' + slug + '": domain "' + domain + '" tidak valid.');
    if (domain && c.build !== 'lib') throw new Error('coaches.json: "' + slug + '": domain sendiri hanya untuk build lib.');
    const out = { slug, build: c.build, brand, place };
    if (domain) out.domain = domain;
    // Phase AO (T-3550): on an own domain the client app may carry its own name, so it and the coach panel don't both
    // install as "Coach Vinna".
    const clientName = String(c.clientName || '').trim().slice(0, 30);
    if (clientName) out.clientName = clientName;
    if (c.lang === 'en') out.lang = 'en';
    return out;
  });
}

/**
 * Own-domain sites: { <domain>: { files } }, one assets-only Worker each (name xnkcoach-d-<slug>, routes <domain> and
 * www.<domain>). The files are exactly what build-tenant.js gave the coach's GitHub Pages site (panel at /, portal at
 * /klien/, storage without a prefix), so logins and offline copies already on that domain stay. Needs the domain's zone
 * on the same Cloudflare account; until then the deploy step in xnkcoach.yml only warns.
 */
function buildDomains(opts) {
  opts = opts || {};
  const engine = String(opts.engine || ENGINE).replace(/\/?$/, '/');
  const out = {};
  for (const c of readCoaches(opts.coaches, opts.signups)) {
    if (!c.domain) continue;
    const files = Object.assign({}, TENANT().build({ exec: engine + c.slug, brand: c.brand }, { engine: true }).files);
    delete files['.nojekyll'];
    // Installable like the xnkcoach.id apps: the panel (/) as "XNK Coach" with the white icon, the portal (/klien/) with
    // the coach's brand and the black client icon. Only <head> links and new files; the app code is untouched.
    for (const [dir, name, icons, touch] of [['', PANEL_NAME, PANEL_ICONS, '/apple-touch-icon-coach.png'],
      ['klien/', c.clientName || c.brand, null, '/apple-touch-icon.png']]) {
      const at = dir + 'index.html', icon = dir ? '<link rel="icon" href="../icon.svg" type="image/svg+xml">' : '<link rel="icon" href="icon.svg" type="image/svg+xml">';
      if (typeof files[at] !== 'string' || files[at].split(icon).length !== 2) throw new Error('build-app: ' + c.domain + '/' + at + ' tanpa ' + icon);
      files[at] = files[at].replace(icon, icon + '<link rel="manifest" href="/' + dir + 'manifest.webmanifest"><link rel="apple-touch-icon" href="' + touch + '">');
      const title = '<meta name="apple-mobile-web-app-title" content="' + c.brand.replace(/"/g, '&quot;') + '">';
      files[at] = files[at].replace(title, () => '<meta name="apple-mobile-web-app-title" content="' + (dir ? name : PANEL_NAME).replace(/"/g, '&quot;') + '">');
      files[dir + 'manifest.webmanifest'] = manifest('/' + dir, name, icons);
    }
    // T-3551: the coach's own download page (Vinna's apps, keys "<slug>-coach" and "<slug>" in android/apps.json).
    const APL = require('./build-aplikasi.js');
    const apps = require(path.join(ROOT, 'android', 'apps.json')).apps;
    if (apps.some(a => a.key === c.slug) && apps.some(a => a.key === c.slug + '-coach')) {
      const css = APL.themeFile();
      files['aplikasi/' + css.name] = css.body;
      files['aplikasi/index.html'] = APL.page({ lang: 'id', keys: [['coach', c.slug + '-coach'], ['klien', c.slug]],
        release: APL.readRelease(opts.release), url: 'https://' + c.domain + '/aplikasi/', brand: c.brand, logo: '/icon-192.png', theme: '/aplikasi/' + css.name });
      files['pasang/index.html'] = installPage(c, { key: c.slug, release: opts.release, url: 'https://' + c.domain + '/pasang/', logo: '/icon-192.png', theme: '/aplikasi/' + css.name, home: '/klien/' });
    }
    for (const f of ROOT_FILES) files[f] = fs.readFileSync(path.join(ROOT, f));
    files['.well-known/assetlinks.json'] = assetLinks();   // Phase AO: the coach's Android apps open it full screen
    files['robots.txt'] = 'User-agent: *\nDisallow: /\n';
    files['_headers'] = HEADERS;
    files['wrangler.jsonc'] = JSON.stringify({
      name: 'xnkcoach-d-' + c.slug, compatibility_date: '2026-12-01',
      assets: { directory: '.', not_found_handling: '404-page', html_handling: 'auto-trailing-slash' },
      routes: [{ pattern: c.domain, custom_domain: true }, { pattern: 'www.' + c.domain, custom_domain: true }],
    }, null, 2) + '\n';
    files['.assetsignore'] = 'wrangler.jsonc\n.assetsignore\n.git\n';
    if (!files['404.html']) files['404.html'] = '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>' +
      c.brand.replace(/[<>&"]/g, '') + '</title><meta http-equiv="refresh" content="0; url=/">\n';
    for (const [n, t] of Object.entries(files)) {
      if (typeof t === 'string' && /script\.google\.com\/macros\/s\//.test(t) && /config\.js$/.test(n)) throw new Error('build-app: ' + c.domain + '/' + n + ' masih memanggil Apps Script.');
    }
    out[c.domain] = { slug: c.slug, files };
  }
  return out;
}

/** The own build's panel page: Home Screen name and icons of the coach app instead of the client app's. */
function panelHead(html) {
  const swaps = [
    ['<meta name="apple-mobile-web-app-title" content="XNK">', '<meta name="apple-mobile-web-app-title" content="' + PANEL_NAME + '">'],
    ['<link rel="icon" type="image/png" sizes="192x192" href="https://xnk.my.id/icon-192.png">', '<link rel="icon" type="image/png" sizes="192x192" href="/icon-coach-192.png">'],
    ['<link rel="apple-touch-icon" href="https://xnk.my.id/apple-touch-icon.png">', '<link rel="apple-touch-icon" href="/apple-touch-icon-coach.png">'],
  ];
  for (const [a, b] of swaps) {
    if (html.split(a).length !== 2) throw new Error('build-app: panel <head> tidak memuat ' + a);
    html = html.replace(a, b);
  }
  return html;
}

/** Phase AY: where Google sends a coach back after its permission screen (docs/kalender/README.md). */
function kalenderPage(engine, theme) {
  const page = fs.readFileSync(path.join(HERE, 'app', 'kalender.html'), 'utf8');
  for (const k of ['__THEME__', '__ENGINE__']) if (page.split(k).length !== 2) throw new Error('build-app: app/kalender.html harus memuat ' + k + ' sekali.');
  return page.replace('__THEME__', '/' + theme).replace('__ENGINE__', JSON.stringify(engine + '_gcal'));
}

/** One start page per site: 'klien' on app.xnkcoach.id, 'coach' on coach.xnkcoach.id (app/index.html). */
function startPage(role, coaches, theme) {
  let page = fs.readFileSync(path.join(HERE, 'app', 'index.html'), 'utf8');
  for (const k of ['__COACHES__', '__THEME__', '__DATA__', '__ROLE__']) {
    if (page.split(k).length !== 2) throw new Error('build-app: app/index.html harus memuat ' + k + ' sekali.');
  }
  page = page.split('__THEME__').join('/' + theme);
  // Coach picker (owner 2026-12-10: no typing of addresses, and no endless list once there are many coaches): the page
  // carries every coach's public name, place and city; up to LIST_ALL coaches are listed at once, above that the page is
  // search-first and shows the best LIST_MAX matches (app/index.html). Data is escaped for a <script> block.
  const data = coaches.slice().sort((a, b) => a.brand.localeCompare(b.brand, 'id'))
    .map(c => ({ s: c.slug, n: c.brand, w: [c.place.name, c.place.city].filter(Boolean).join(', '), c: c.place.city }));
  page = page.replace('__DATA__', () => JSON.stringify(data).replace(/</g, '\\u003c'));
  page = page.replace('__ROLE__', JSON.stringify(role));
  // Role-specific head and copy: <!--coach:…--> / <!--klien:…--> blocks keep only the ones for this site.
  page = page.replace(/<!--(coach|klien):([\s\S]*?)-->/g, (m, r, body) => (r === role ? body : ''));
  if (/<!--(coach|klien):/.test(page)) throw new Error('build-app: blok peran tersisa di app/index.html.');
  return page.split('__COACHES__').join(JSON.stringify(coaches.map(c => c.slug)));
}

/**
 * app.xnkcoach.id/<slug>/ held the coach panel until 2026-12-16. Owner 2026-12-31: app = clients only, so the short
 * address opens that coach's client portal (clientShort, a redirect by Cloudflare, ?query kept). Phones that opened the
 * old panel still have its worker there: app/moved-sw.js replaces it and removes the old panel's caches.
 */
function oldPanelWorker(slug) {
  const sw = fs.readFileSync(path.join(HERE, 'app', 'moved-sw.js'), 'utf8')
    .split('__TO__').join(JSON.stringify(COACH_ORIGIN + '/' + slug + '/')).split('__PREFIX__').join(JSON.stringify('xnk-page-' + slug + '~panel~'));
  if (/__[A-Z]+__/.test(sw)) throw new Error('build-app: penanda tersisa di ' + slug + '/sw-app.js');
  return { [slug + '/sw-app.js']: sw };
}
/** Cloudflare _redirects: /<slug> and /<slug>/ → /<slug>/klien/ (302, so a browser never remembers it for good). */
function clientShort(coaches) {
  return coaches.map(c => `/${c.slug} /${c.slug}/klien/ 302\n/${c.slug}/ /${c.slug}/klien/ 302\n`).join('');
}

/** The install page for one coach's clients (Zan 2026-12-31): coach's name, only this phone's steps, their own app. */
function installPage(c, o) {
  const APL = require('./build-aplikasi.js');
  return APL.page({ lang: c.lang === 'en' ? 'en' : 'id', keys: [['klien', o.key || 'xnk']], release: APL.readRelease(o.release), url: o.url,
    brand: o.brand || c.brand, logo: o.logo, theme: o.theme, client: { home: o.home, last: o.last } });
}

function shimFor(slug, kind) {
  const body = fs.readFileSync(SHIM, 'utf8').replace(/\/\*[\s\S]*?\*\//, '').trim().split('__SLUG__').join(slug);
  if (body.includes('__SLUG__')) throw new Error('build-app: __SLUG__ tersisa');
  const last = JSON.stringify({ s: slug, d: kind === 'klien' ? 'klien' : 'coach' });
  return `try{localStorage.setItem('xnk_app_last',${JSON.stringify(last)});}catch(e){}\n` + body;
}

/** Storage prefix at the top of <head>, and a service-worker cache prefix no other coach's can start with. */
function isolate(files, slug, kind, salt) {
  const shim = shimFor(slug, kind);
  if (!/<head>\n/.test(files['index.html'])) throw new Error('build-app: <head> tidak ditemukan');
  files['index.html'] = files['index.html'].replace('<head>\n', '<head>\n<script>' + shim + '</script>\n');
  let sw = files['sw-app.js'], n = 0;
  if (typeof sw !== 'string') throw new Error('build-app: sw-app.js tidak ada');
  sw = sw.replace(/^var PREFIX = .*$/m, () => { n++; return 'var PREFIX = ' + JSON.stringify('xnk-page-' + slug + '~' + kind + '~') + ';'; });
  if (n !== 1) throw new Error('build-app: baris PREFIX di sw-app.js tidak ditemukan.');
  n = 0;
  sw = sw.replace(/^var HASH = "([0-9a-f]+)";$/m, (m, h) => { n++; return 'var HASH = "' + sha(h + shim + (salt || '')) + '";'; });
  if (n !== 1) throw new Error('build-app: baris HASH di sw-app.js tidak ditemukan.');
  // Owner 2026-12-16 ("the notification is ugly"): coach pushes show the coach app's icon (white tile, black X), not the
  // client app's black one. Older Library builds may lack the line; the own build must have it.
  if (kind === 'panel') {
    n = 0;
    sw = sw.replace(/^var NOTIF_ICON = '\/icon-192\.png'/m, () => { n++; return "var NOTIF_ICON = '/icon-coach-192.png'"; });
    if (n !== 1 && /^var NOTIF_ICON/m.test(sw)) throw new Error('build-app: baris NOTIF_ICON di sw-app.js tidak dikenal.');
  }
  files['sw-app.js'] = sw;
  return files;
}

// Phase AM (docs/world/README.md): an English copy of a page folder at <folder>en/, only for coaches in opts.en (off by
// default). Both copies share the coach's storage prefix (one login) and ONE service worker: the Indonesian folder's worker
// also serves en/ (PAGES, extra ASSETS), so a device never holds two push subscriptions. A tiny script right after the
// storage shim opens the copy picked in localStorage `xnk_lang` (part 41 sets it) before the app starts.
// Cloudflare sends these with every page: other sites cannot show ours inside a frame, and files keep their type.
const HEADERS = '/*\n  X-Frame-Options: SAMEORIGIN\n  X-Content-Type-Options: nosniff\n';
const ID_GUARD = "try{if(localStorage.getItem('xnk_lang')==='en'){document.documentElement.style.visibility='hidden';location.replace('en/'+location.search+location.hash);}}catch(e){}";
const EN_GUARD = "try{var l=localStorage.getItem('xnk_lang');if(l==='id'){document.documentElement.style.visibility='hidden';location.replace('../'+location.search+location.hash);}else if(l!=='en')localStorage.setItem('xnk_lang','en');}catch(e){}";
function patchConfig(text, fn) {
  const m = /^window\.XNK_CONFIG = (\{[\s\S]*\});\s*$/.exec(String(text || ''));
  if (!m) throw new Error('build-app: config.js tidak dikenali');
  const c = JSON.parse(m[1]);
  fn(c);
  return 'window.XNK_CONFIG = ' + JSON.stringify(c) + ';\n';
}
/** idOut: an isolated Indonesian folder (names relative to it); enRaw: the same folder translated (STATIC.toEnglish).
 * Returns the English files (names relative to en/) and changes idOut in place. */
function addEnglish(idOut, enRaw, slug, kind) {
  const shim = '<script>' + shimFor(slug, kind) + '</script>\n';
  if (!idOut['index.html'].includes(shim)) throw new Error('build-app: shim tidak ditemukan di ' + slug + '/' + kind);
  const en = {};
  for (const [n, v] of Object.entries(enRaw)) if (n !== 'sw-app.js') en[n] = v;
  en['index.html'] = en['index.html'].replace('<head>\n', () => '<head>\n' + shim + '<script>' + EN_GUARD + '</script>\n');
  if (!en['index.html'].includes(EN_GUARD)) throw new Error('build-app: <head> tidak ditemukan di salinan en');
  en['config.js'] = patchConfig(en['config.js'], c => { if (c.sw) c.sw = '../sw-app.js'; c.langs = ['id', 'en']; });
  idOut['index.html'] = idOut['index.html'].replace(shim, () => shim + '<script>' + ID_GUARD + '</script>\n');
  idOut['config.js'] = patchConfig(idOut['config.js'], c => { c.langs = ['id', 'en']; });
  let sw = idOut['sw-app.js'], n = 0;
  sw = sw.replace(/^var PAGES = \[\];/m, () => { n++; return 'var PAGES = ["en/"];'; });
  sw = sw.replace(/^var ASSETS = (\[.*\]);/m, (m, list) => { n++; return 'var ASSETS = ' + JSON.stringify(JSON.parse(list).concat(Object.keys(en).filter(k => k !== 'index.html').sort().map(k => 'en/' + k))) + ';'; });
  const enHash = sha(Object.keys(en).sort().map(k => k + en[k]).join('\n'));
  sw = sw.replace(/^var HASH = "([0-9a-f]+)";$/m, (m, h) => { n++; return 'var HASH = "' + sha(h + enHash) + '";'; });
  if (n !== 3) throw new Error('build-app: sw-app.js tidak bisa diberi salinan en (' + slug + '/' + kind + ')');
  idOut['sw-app.js'] = sw;
  return en;
}

function manifest(start, name, icons) {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  return JSON.stringify(Object.assign(m, { id: start, start_url: start, scope: start }, name ? { name, short_name: name.slice(0, 12) } : {}, icons ? { icons } : {}), null, 2) + '\n';
}

/** Returns { files: { path: text|Buffer } } for the whole Worker. */
function build(opts) {
  opts = opts || {};
  const engine = String(opts.engine || ENGINE).replace(/\/?$/, '/');
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/xnk-engine\/$/.test(engine)) throw new Error('build-app: alamat engine tidak valid: ' + engine);
  const coaches = readCoaches(opts.coaches, opts.signups);
  const files = {}, coachFiles = {};
  const enOwn = new Set(coaches.filter(c => c.lang === 'en').map(c => c.slug));
  const wantEn = slug => opts.en === true || (Array.isArray(opts.en) && opts.en.includes(slug)) || enOwn.has(slug);
  for (const c of coaches) {
    const exec = engine + c.slug;
    // Owner 2026-12-16: the panel lives on coach.xnkcoach.id/<slug>/ (coachFiles), the client portal stays on
    // app.xnkcoach.id/<slug>/klien/ (files); app.xnkcoach.id/<slug>/ opens that portal too (clientShort).
    Object.assign(files, oldPanelWorker(c.slug));
    if (c.build === 'lib') {   // T-3173: the hub coaches' Library build (brand, "Didukung XNK"), calling the engine
      const t = TENANT().build({ exec, brand: c.brand }, { engine: true }).files;
      for (const [dir, kind, out] of [['', 'panel', coachFiles], ['klien/', 'klien', files]]) {
        const part = {};
        for (const [n, v] of Object.entries(t)) {
          if (n === 'lib-latest.json' || n === '.nojekyll') continue;
          if (dir ? n.startsWith(dir) : !n.startsWith('klien/')) part[dir ? n.slice(dir.length) : n] = v;
        }
        const raw = wantEn(c.slug) ? STATIC.toEnglish(Object.assign({}, part)) : null;
        const idOut = isolate(part, c.slug, kind);
        if (raw) for (const [n, v] of Object.entries(addEnglish(idOut, raw, c.slug, kind))) out[c.slug + '/' + dir + 'en/' + n] = v;
        for (const [n, v] of Object.entries(idOut)) out[c.slug + '/' + dir + n] = v;
      }
      // The portal points at ../icon.svg (the panel folder on the Library's own sites): keep a copy on this site.
      if (t['icon.svg']) files[c.slug + '/icon.svg'] = t['icon.svg'];
      continue;
    }
    for (const [dir, site, kind, dest] of [['', 'app', 'panel', coachFiles], ['klien/', 'client', 'klien', files]]) {
      const base = '/' + c.slug + '/' + dir;
      const built = STATIC.build({ site, exec, manifest: base + 'manifest.webmanifest' });
      if (kind === 'panel') built['index.html'] = panelHead(built['index.html']);
      const raw = wantEn(c.slug) ? STATIC.toEnglish(Object.assign({}, built)) : null;
      const out = isolate(built, c.slug, kind, kind === 'panel' ? 'coach-icon-2' : '');
      if (raw) for (const [n, t] of Object.entries(addEnglish(out, raw, c.slug, kind))) dest[c.slug + '/' + dir + 'en/' + n] = t;
      out['manifest.webmanifest'] = kind === 'panel' ? manifest(base, PANEL_NAME, PANEL_ICONS) : manifest(base, CLIENT_NAME);
      for (const [n, t] of Object.entries(out)) dest[c.slug + '/' + dir + n] = t;
    }
  }
  // The start pages are the coach panel's login (owner's rule: every login / start page uses that look), so they load
  // the panel's own theme file, copied to each site's root under the same content-hashed name.
  const panel = STATIC.build({ site: 'app', exec: engine + 'x' });
  const theme = Object.keys(panel).find(n => /^theme\.[0-9a-f]+\.css$/.test(n));
  if (!theme) throw new Error('build-app: theme.<hash>.css tidak ada di build panel.');
  files[theme] = coachFiles[theme] = panel[theme];
  for (const c of coaches) files[c.slug + '/pasang/index.html'] = installPage(c, { release: opts.release, url: 'https://app.xnkcoach.id/' + c.slug + '/pasang/', theme: '/' + theme, home: '/' + c.slug + '/klien/', last: c.slug });
  files['index.html'] = startPage('klien', coaches, theme);
  coachFiles['index.html'] = startPage('coach', coaches, theme);
  coachFiles['kalender/index.html'] = kalenderPage(engine, theme);   // Phase AY
  // Unknown addresses go back to the start page (Cloudflare serves 404.html with status 404).
  // T-3173: a coach who just signed up opens /<slug>/?baru before the rebuild that adds them is live: wait here and open
  // the app as soon as it answers (checked every 15 s, at most 15 minutes).
  files['404.html'] = coachFiles['404.html'] = '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>XNK Coach</title>' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<noscript><meta http-equiv="refresh" content="0; url=/?pilih"></noscript>' +
    '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:1rem/1.5 system-ui,sans-serif;background:#fafaf9;color:#0b0b0b;padding:1.5rem;text-align:center}' +
    '@media (prefers-color-scheme:dark){body{background:#0b0b0b;color:#f5f5f3}}p{max-width:24rem;margin:.4rem auto}b{font-size:1.25rem}</style>' +
    '<div id="w" hidden><p><b>Aplikasi Anda sedang disiapkan</b></p><p>Biasanya selesai dalam beberapa menit. Halaman ini terbuka sendiri saat siap.</p></div>' +
    '<a id="a" href="/?pilih">Buka halaman masuk</a>' +
    '<script>(function(){var p=location.pathname,m=/^\\/[a-z0-9-]+\\/(klien\\/)?$/.test(p);' +
    'if(!m||!/[?&]baru\\b/.test(location.search)){location.replace("/?pilih");return;}' +
    'document.getElementById("w").hidden=false;document.getElementById("a").hidden=true;var n=0;' +
    'function t(){if(++n>60){location.replace("/?pilih");return;}fetch(p,{cache:"no-store"}).then(function(r){if(r.ok)location.replace(p);else setTimeout(t,15000);},function(){setTimeout(t,15000);});}' +
    'setTimeout(t,15000);})();</script>\n';
  files['_redirects'] = clientShort(coaches);
  files['manifest.webmanifest'] = manifest('/', CLIENT_NAME);
  coachFiles['manifest.webmanifest'] = manifest('/', PANEL_NAME, PANEL_ICONS);
  for (const [out, name, host] of [[files, 'xnkcoach-app', 'app.xnkcoach.id'], [coachFiles, 'xnkcoach-coach', 'coach.xnkcoach.id']]) {
    out['robots.txt'] = 'User-agent: *\nDisallow: /\n';
    out['_headers'] = HEADERS;
    out['.well-known/assetlinks.json'] = assetLinks();   // the apps are for logged-in people; xnkcoach.id is the public site
    for (const f of ROOT_FILES) out[f] = fs.readFileSync(path.join(ROOT, f));
    out['wrangler.jsonc'] = JSON.stringify({
      name, compatibility_date: '2026-12-01',
      assets: { directory: '.', not_found_handling: '404-page', html_handling: 'auto-trailing-slash' },
      routes: [{ pattern: host, custom_domain: true }],
    }, null, 2) + '\n';
    out['.assetsignore'] = 'wrangler.jsonc\n.assetsignore\n.git\n';
    for (const [n, t] of Object.entries(out)) {
      if (typeof t === 'string' && /script\.google\.com\/macros\/s\//.test(t) && /config\.js$/.test(n)) throw new Error('build-app: ' + n + ' masih memanggil Apps Script.');
    }
  }
  return { files, coachFiles, coaches };
}

// Fase AL Wave 4 (T-3304): the Android apps (app/android.json) may open this site as a Trusted Web Activity.
function assetLinks(file) {
  const a = JSON.parse(fs.readFileSync(file || path.join(HERE, 'app', 'android.json'), 'utf8'));
  const fp = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
  if (!a.sha256.length || a.sha256.some(x => !fp.test(x))) throw new Error('build-app: sidik jari Android salah.');
  return JSON.stringify(a.packages.map(p => ({
    relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'],   // T-3700: passkeys in the apps' WebView
    target: { namespace: 'android_app', package_name: p, sha256_cert_fingerprints: a.sha256 },
  })), null, 2) + '\n';
}

function write(outDir, files) {
  fs.rmSync(outDir, { recursive: true, force: true });
  for (const [n, t] of Object.entries(files)) {
    const p = path.join(outDir, n);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, t);
  }
}

module.exports = { HEADERS, build, buildDomains, write, readCoaches, isolate, addEnglish, assetLinks, RESERVED, ENGINE, APP_ORIGIN, COACH_ORIGIN };

if (require.main === module) {
  const args = process.argv.slice(2);
  const ei = args.indexOf('--engine');
  const engine = ei >= 0 ? args.splice(ei, 2)[1] : undefined;
  const si = args.indexOf('--signups');
  const signups = si >= 0 ? path.resolve(args.splice(si, 2)[1]) : undefined;
  const ci = args.indexOf('--coach');
  const coachOut = path.resolve(ci >= 0 ? args.splice(ci, 2)[1] : path.join(ROOT, 'dist', 'xnkcoach-coach'));
  const rl = args.indexOf('--release');   // T-3551: version.json of release app-latest (own-domain download page)
  const release = rl >= 0 ? path.resolve(args.splice(rl, 2)[1]) : undefined;
  const di = args.indexOf('--domains');
  const domDir = di >= 0 ? path.resolve(args.splice(di, 2)[1]) : undefined;
  const ni = args.indexOf('--en');   // Phase AM: English copies, `all` or slugs a,b (also env XNK_EN); off by default
  const enArg = ni >= 0 ? args.splice(ni, 2)[1] : (process.env.XNK_EN || '');
  const en = enArg === 'all' ? true : enArg ? enArg.split(',').map(x => x.trim()).filter(Boolean) : undefined;
  const out = path.resolve(args[0] || path.join(ROOT, 'dist', 'xnkcoach-app'));
  const r = build({ engine, signups, en, release });
  // T-3552: the build stamp XNK HQ → Kesehatan reads (which commit each site is on).
  r.files['version.json'] = r.coachFiles['version.json'] = JSON.stringify({ commit: process.env.GITHUB_SHA || '', built: new Date().toISOString() }) + '\n';
  write(out, r.files);
  write(coachOut, r.coachFiles);
  if (domDir) {
    fs.rmSync(domDir, { recursive: true, force: true });
    for (const [d, x] of Object.entries(buildDomains({ engine, signups, release }))) {
      write(path.join(domDir, d), x.files);
      console.log(d + ': ' + Object.keys(x.files).length + ' files (' + x.slug + ')');
    }
  }
  console.log('app.xnkcoach.id: ' + Object.keys(r.files).length + ' files, coach.xnkcoach.id: ' + Object.keys(r.coachFiles).length +
    ' files, coaches ' + r.coaches.map(c => c.slug).join(', ') + ' → ' + path.relative(process.cwd(), out) + ', ' + path.relative(process.cwd(), coachOut));
}
