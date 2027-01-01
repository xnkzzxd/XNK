'use strict';
// XNK Konten (docs/apps/T-3553-content-social.md): the owner's Content Manager, built from apps-script/platform/konten/
// into static files with relative addresses. The look is hq/hq.css (one source) plus konten.css; the script is rules.js
// (shared with the server) + slides.js (design rules) + poster.js + konten.js. poster.js gets the canvas text helpers of the coach posters
// (pt-scheduler/parts/app/27-poster.part) and the prices of hub-harga.js, so neither exists twice.
// Calls only <engine>konten. Deployed by xnkcoach.yml as its own Worker (xnkcoach-konten) on konten.xnkcoach.id
// (Zan's yes 2026-12-24). The earlier app (repo xnk-konten) stays on its Cloudflare Pages project as the way back.
//   node apps-script/platform/tools/build-konten.js [outDir] [--engine https://<ref>.supabase.co/functions/v1/xnk-engine/]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HERE = path.join(__dirname, '..');
const ROOT = path.join(HERE, '..', '..');
const SRC = path.join(HERE, 'konten');
const ENGINE = 'https://fzxwcdlhxylzffmgfesu.supabase.co/functions/v1/xnk-engine/';
const ENGINE_RE = /^(https:\/\/[a-z0-9]+\.supabase\.co|http:\/\/(?:localhost|127\.0\.0\.1):\d+)\/functions\/v1\/xnk-engine\/$/;
const ICONS = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'badge-96.png'];
const FONTS = ['montserrat-latin-800-normal.woff2', 'montserrat-latin-900-normal.woff2', 'kalam-latin-700-normal.woff2'];   // carousel slides (SIL Open Font License)
const CUT = 'latar-1';   // background remover (konten/latar.js), loaded only at first use; licences in LISENSI.txt
const FROM = '// ── warna:', TO = '// ── isi tiap jenis ──';

/** The drawing helpers of the coach posters: the block between two headings, taken as it is. */
function helpers() {
  const s = fs.readFileSync(path.join(ROOT, 'apps-script', 'pt-scheduler', 'parts', 'app', '27-poster.part'), 'utf8');
  const a = s.indexOf(FROM), b = s.indexOf(TO);
  if (a < 0 || b < a) throw new Error('build-konten: judul blok pembantu gambar di 27-poster.part berubah.');
  return s.slice(a, b);
}
function prices() {
  const { TIERS } = require(path.join(ROOT, 'apps-script', 'xnk-library', 'tools', 'hub-harga.js'));
  return TIERS.map(t => ({ key: t.key, name: t.name, limit: t.limit, bulanan: t.bulanan, tahunan: t.tahunan, items: t.items, popular: !!t.popular }));
}

/** { files: { 'index.html', 'konten.css', 'konten.js', 'sw.js', 'manifest.webmanifest', icons } }. */
function kontenFiles(opts) {
  const o = opts || {};
  const engine = String(o.engine || ENGINE).replace(/\/?$/, '/');
  if (!ENGINE_RE.test(engine)) throw new Error('build-konten: alamat engine tidak valid: ' + engine);
  const read = n => fs.readFileSync(path.join(SRC, n), 'utf8');
  const css = fs.readFileSync(path.join(HERE, 'hq', 'hq.css'), 'utf8') + '\n' + read('konten.css');
  const card = path.join(HERE, 'app', 'app-card.js');   // T-3550: "Aplikasi Android" card, empty outside the app
  const newVersion = fs.readFileSync(path.join(ROOT, 'new-version.js'), 'utf8');   // T-3550: "Versi baru siap" on a page left open
  const js = [read('rules.js'), read('wa.js'), read('slides.js'), read('poster.js').split('__PRICES__').join(JSON.stringify(prices())).split('/*__POSTER_HELPERS__*/').join(helpers()),
    fs.existsSync(card) ? fs.readFileSync(card, 'utf8') : '', newVersion, read('formula.js'), read('layar.js'), read('rencana-data.js'), read('konten.js').split('/*__ISI__*/').join(read('isi.js')).split('/*__RISET__*/').join(read('riset.js')).split('/*__SUARA__*/').join(read('suara.js')).split('/*__ALUR__*/').join(read('alur.js')).split('/*__HASIL__*/').join(read('hasil.js')).split('/*__IDE__*/').join(read('ide.js')).split('/*__PENA__*/').join(read('pena.js')).split('/*__BENTUK__*/').join(read('bentuk.js')).split('/*__RENCANA__*/').join(read('rencana.js')).split('/*__SERET__*/').join(read('seret.js')).split('/*__LATAR__*/').join(read('latar.js'))].filter(Boolean).join('\n');
  if (/__[A-Z]+__/.test(js.replace('window.__TAURI__', ''))) throw new Error('build-konten: penanda tersisa di konten.js.');
  const v = crypto.createHash('sha256').update(css + js).digest('hex').slice(0, 10);
  const origin = engine.replace(/^(https?:\/\/[^/]+).*$/, '$1');
  const csp = ["default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: " + origin + ' https://xnk.my.id', "media-src 'self' blob: " + origin + ' https://xnk.my.id', "connect-src 'self' " + origin + ' https://xnk.my.id', "worker-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'"].join('; ');
  let html = read('index.html');
  for (const [k, val] of Object.entries({ __CSP__: csp, __ENGINE__: engine + 'konten', __V__: v })) html = html.split(k).join(val);
  const left = html.match(/__[A-Z]+__/);
  if (left) throw new Error('build-konten: ' + left[0] + ' tidak terisi.');
  const manifest = { name: 'XNK Konten', short_name: 'XNK Konten', lang: 'id', start_url: './', scope: './', display: 'standalone', background_color: '#000000', theme_color: '#000000',
    icons: [['icon-192.png', '192x192', 'any'], ['icon-512.png', '512x512', 'any'], ['icon-maskable-512.png', '512x512', 'maskable']].map(i => ({ src: i[0], sizes: i[1], type: 'image/png', purpose: i[2] })) };
  const files = { 'index.html': html, 'konten.css': css, 'konten.js': js, 'sw.js': read('sw.js'), 'manifest.webmanifest': JSON.stringify(manifest, null, 2) + '\n',
    'wrangler.jsonc': JSON.stringify({ name: 'xnkcoach-konten', compatibility_date: '2026-12-01',
      routes: [{ pattern: 'konten.xnkcoach.id', custom_domain: true }],
      assets: { directory: '.', not_found_handling: 'single-page-application' }}, null, 2) + '\n',
    '.assetsignore': 'wrangler.jsonc\n.assetsignore\n.git\n',
    'robots.txt': 'User-agent: *\nDisallow: /\n',
    '_headers': '/*\n  X-Robots-Tag: noindex, nofollow\n  X-Frame-Options: DENY\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n/index.html\n  Cache-Control: no-cache\n/sw.js\n  Cache-Control: no-cache\n/' + CUT + '/*\n  Cache-Control: public, max-age=31536000, immutable\n/layar/index.json\n  Cache-Control: no-cache\n' };
  for (const n of ICONS) files[n] = fs.readFileSync(path.join(ROOT, n));
  for (const n of FONTS) files['fonts/' + n] = fs.readFileSync(path.join(SRC, 'fonts', n));
  for (const n of fs.readdirSync(path.join(SRC, CUT))) files[CUT + '/' + n] = fs.readFileSync(path.join(SRC, CUT, n));
  return { files, version: v };
}

module.exports = { kontenFiles, helpers, prices };

if (require.main === module) {
  const args = process.argv.slice(2);
  const ei = args.indexOf('--engine');
  const engine = ei >= 0 ? args.splice(ei, 2)[1] : undefined;
  const out = path.resolve(args[0] || path.join(ROOT, 'dist', 'konten'));
  const { files } = kontenFiles({ engine });
  fs.mkdirSync(out, { recursive: true });
  for (const [n, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true }); fs.writeFileSync(path.join(out, n), body); }
  console.log('konten: ' + path.relative(process.cwd(), out));
}
