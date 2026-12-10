'use strict';
// T-3171 (Wave 8, D57): app.xnkcoach.id, the app for every moved coach. One Cloudflare Worker with static assets
// (name xnkcoach-app), no code running at Cloudflare:
//   /                 app start page (app/index.html): Coach or Klien + the coach's address; remembers the last choice on
//                     this device and opens it at once when that login is still there.
//   /<slug>/          that coach's panel     ┐ the same static app as xnk.my.id (own) or the Library build (lib, hub
//   /<slug>/klien/    that coach's portal    ┘ coaches, Wave 5), calling the engine at <engine>/<slug>.
// Every coach shares one origin, so each coach page gets the hub's storage prefix (xnk-library/hub-site/storage-prefix.js,
// inline at the top of <head>) and its own service-worker cache prefix xnk-page-<slug>~panel~ / ~klien~ (Phase AB).
// The coach list is app/coaches.json; a coach is added there on their move night.
//   node apps-script/platform/tools/build-app.js [outDir] [--engine https://<ref>.supabase.co/functions/v1/xnk-engine/]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..', '..');
const HERE = path.join(__dirname, '..');
const STATIC = require(path.join(ROOT, 'apps-script', 'pt-scheduler', 'tools', 'build-static.js'));
const SHIM = path.join(ROOT, 'apps-script', 'xnk-library', 'hub-site', 'storage-prefix.js');
const ENGINE = 'https://fzxwcdlhxylzffmgfesu.supabase.co/functions/v1/xnk-engine/';
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/;
// Folders of the Worker itself and words kept for later pages: never a coach address.
const RESERVED = ['app', 'api', 'admin', 'adminxnk', 'klien', 'daftar', 'masuk', 'cari', 'kota', 'demo', 'fonts', 'assets', 'static', 'sw', 'www'];
const ROOT_FILES = ['favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

function readCoaches(file) {
  const cfg = JSON.parse(fs.readFileSync(file || path.join(HERE, 'app', 'coaches.json'), 'utf8'));
  const seen = new Set();
  return (cfg.coaches || []).map(c => {
    const slug = String(c.slug || '');
    if (!SLUG_RE.test(slug) || /--/.test(slug)) throw new Error('coaches.json: slug "' + slug + '" tidak valid.');
    if (RESERVED.includes(slug)) throw new Error('coaches.json: "' + slug + '" kata cadangan.');
    if (seen.has(slug)) throw new Error('coaches.json: "' + slug + '" dua kali.');
    seen.add(slug);
    if (c.build !== 'own') throw new Error('coaches.json: "' + slug + '": build "' + c.build + '" belum didukung (lib datang di Wave 5).');
    const brand = String(c.brand || '').trim();
    if (!brand || brand.length > 60) throw new Error('coaches.json: "' + slug + '": brand wajib, maksimal 60 huruf.');
    const pl = c.place || {};
    const place = { name: String(pl.name || '').trim().slice(0, 60), city: String(pl.city || '').trim().slice(0, 40) };
    return { slug, build: c.build, brand, place };
  });
}

/** The hub's per-coach storage prefix, plus: remember this coach as the last one opened (raw key, read by the start page). */
function shimFor(slug, kind) {
  const body = fs.readFileSync(SHIM, 'utf8').replace(/\/\*[\s\S]*?\*\//, '').trim().split('__SLUG__').join(slug);
  if (body.includes('__SLUG__')) throw new Error('build-app: __SLUG__ tersisa');
  const last = JSON.stringify({ s: slug, d: kind === 'klien' ? 'klien' : 'coach' });
  return `try{localStorage.setItem('xnk_app_last',${JSON.stringify(last)});}catch(e){}\n` + body;
}

/** Storage prefix at the top of <head>, and a service-worker cache prefix no other coach's can start with. */
function isolate(files, slug, kind) {
  const shim = shimFor(slug, kind);
  if (!/<head>\n/.test(files['index.html'])) throw new Error('build-app: <head> tidak ditemukan');
  files['index.html'] = files['index.html'].replace('<head>\n', '<head>\n<script>' + shim + '</script>\n');
  let sw = files['sw-app.js'], n = 0;
  if (typeof sw !== 'string') throw new Error('build-app: sw-app.js tidak ada');
  sw = sw.replace(/^var PREFIX = .*$/m, () => { n++; return 'var PREFIX = ' + JSON.stringify('xnk-page-' + slug + '~' + kind + '~') + ';'; });
  if (n !== 1) throw new Error('build-app: baris PREFIX di sw-app.js tidak ditemukan.');
  n = 0;
  sw = sw.replace(/^var HASH = "([0-9a-f]+)";$/m, (m, h) => { n++; return 'var HASH = "' + sha(h + shim) + '";'; });
  if (n !== 1) throw new Error('build-app: baris HASH di sw-app.js tidak ditemukan.');
  files['sw-app.js'] = sw;
  return files;
}

function manifest(start, name) {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  return JSON.stringify(Object.assign(m, { id: start, start_url: start, scope: start }, name ? { name, short_name: name.slice(0, 12) } : {}), null, 2) + '\n';
}

/** Returns { files: { path: text|Buffer } } for the whole Worker. */
function build(opts) {
  opts = opts || {};
  const engine = String(opts.engine || ENGINE).replace(/\/?$/, '/');
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/xnk-engine\/$/.test(engine)) throw new Error('build-app: alamat engine tidak valid: ' + engine);
  const coaches = readCoaches(opts.coaches);
  const files = {};
  for (const c of coaches) {
    const exec = engine + c.slug;
    for (const [dir, site, kind] of [['', 'app', 'panel'], ['klien/', 'client', 'klien']]) {
      const base = '/' + c.slug + '/' + dir;
      const out = isolate(STATIC.build({ site, exec, manifest: base + 'manifest.webmanifest' }), c.slug, kind);
      out['manifest.webmanifest'] = manifest(base);
      for (const [n, t] of Object.entries(out)) files[c.slug + '/' + dir + n] = t;
    }
  }
  // The start page is the coach panel's login (owner's rule: every login / start page uses that look), so it loads the
  // panel's own theme file, copied to the root under the same content-hashed name.
  const panel = STATIC.build({ site: 'app', exec: engine + 'x' });
  const theme = Object.keys(panel).find(n => /^theme\.[0-9a-f]+\.css$/.test(n));
  if (!theme) throw new Error('build-app: theme.<hash>.css tidak ada di build panel.');
  files[theme] = panel[theme];
  let page = fs.readFileSync(path.join(HERE, 'app', 'index.html'), 'utf8');
  if (page.split('__COACHES__').length !== 3) throw new Error('build-app: app/index.html harus memuat __COACHES__ dua kali.');
  if (page.split('__THEME__').length !== 2) throw new Error('build-app: app/index.html harus memuat __THEME__ sekali.');
  page = page.split('__THEME__').join('/' + theme);
  // The coach list (like xnk.web.id): one row per coach, tap to open; a search field from two coaches on.
  const sorted = coaches.slice().sort((a, b) => a.brand.localeCompare(b.brand, 'id'));
  const rows = sorted.map(c => {
    const where = [c.place.name, c.place.city].filter(Boolean).join(', ');
    const t = [c.brand, c.slug, c.place.name, c.place.city].join(' ').toLowerCase();
    return '<a class="app-coach" data-s="' + c.slug + '" data-t="' + esc(t) + '" href="/' + c.slug + '/klien/">' +
      '<span class="av" aria-hidden="true">' + esc((c.brand.match(/[A-Za-z0-9]/) || ['X'])[0].toUpperCase()) + '</span>' +
      '<div><b>' + esc(c.brand) + '</b><span>' + esc(where || 'app.xnkcoach.id/' + c.slug) + '</span></div>' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></a>';
  }).join('');
  const find = coaches.length >= 2 ? '<input class="input app-find" id="app-q" type="search" autocomplete="off" placeholder="Cari nama coach, tempat, atau kota" aria-label="Cari coach">' : '';
  if (!page.includes('<!--ROWS-->') || !page.includes('<!--FIND-->')) throw new Error('build-app: <!--ROWS--> / <!--FIND--> tidak ada di app/index.html.');
  page = page.replace('<!--ROWS-->', () => rows).replace('<!--FIND-->', () => find);
  files['index.html'] = page.split('__COACHES__').join(JSON.stringify(coaches.map(c => c.slug)));
  // Unknown addresses go back to the start page (Cloudflare serves 404.html with status 404).
  files['404.html'] = '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>XNK Coach</title>' +
    '<meta http-equiv="refresh" content="0; url=/?pilih"><a href="/?pilih">Buka XNK Coach</a>\n';
  files['manifest.webmanifest'] = manifest('/', 'XNK Coach');
  files['robots.txt'] = 'User-agent: *\nDisallow: /\n';   // the app is for logged-in people; xnkcoach.id is the public site
  for (const f of ROOT_FILES) files[f] = fs.readFileSync(path.join(ROOT, f));
  files['wrangler.jsonc'] = JSON.stringify({
    name: 'xnkcoach-app', compatibility_date: '2026-12-01',
    assets: { directory: '.', not_found_handling: '404-page', html_handling: 'auto-trailing-slash' },
    routes: [{ pattern: 'app.xnkcoach.id', custom_domain: true }],
  }, null, 2) + '\n';
  files['.assetsignore'] = 'wrangler.jsonc\n.assetsignore\n.git\n';
  for (const [n, t] of Object.entries(files)) {
    if (typeof t === 'string' && /script\.google\.com\/macros\/s\//.test(t) && /config\.js$/.test(n)) throw new Error('build-app: ' + n + ' masih memanggil Apps Script.');
  }
  return { files, coaches };
}

function write(outDir, files) {
  fs.rmSync(outDir, { recursive: true, force: true });
  for (const [n, t] of Object.entries(files)) {
    const p = path.join(outDir, n);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, t);
  }
}

module.exports = { build, write, readCoaches, isolate, RESERVED, ENGINE };

if (require.main === module) {
  const args = process.argv.slice(2);
  const ei = args.indexOf('--engine');
  const engine = ei >= 0 ? args.splice(ei, 2)[1] : undefined;
  const out = path.resolve(args[0] || path.join(ROOT, 'dist', 'xnkcoach-app'));
  const r = build({ engine });
  write(out, r.files);
  console.log('app.xnkcoach.id: ' + Object.keys(r.files).length + ' files, coaches ' + r.coaches.map(c => c.slug).join(', ') + ' → ' + path.relative(process.cwd(), out));
}
