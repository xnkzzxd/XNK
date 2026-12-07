'use strict';
// The new domain (Phase V, 2026-12-06). xnkcoach.id/ is the XNK Coach landing page (the hub landing, built from the hub
// repo's hub.json; coach links go to xnk.web.id until each coach moves). xnkcoach.id/xnk/ serves the same static app as
// xnk.my.id; --exec picks its backend (owner's choice until the move night: the rehearsal copy on Supabase).
// Output: dist/xnkcoach (not committed). Workflow xnkcoach.yml pushes it to the branch site-xnkcoach, which Cloudflare
// publishes as it is (no build on Cloudflare).
//   node apps-script/pt-scheduler/tools/build-xnkcoach.js [outDir] [--exec URL] [--hub <hub repo dir>]
// Each address keeps its own logins and device copies (browser storage is per address), so people log in once there.
const fs = require('fs');
const path = require('path');
const { build, write } = require('./build-static');

const ROOT = path.join(__dirname, '..', '..', '..');
const BASE = '/xnk/';
const HUB_ORIGIN = 'https://xnk.web.id';
const ROOT_FILES = ['favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'logo.png'];

const CLIENT = BASE + 'klien/';   // the client portal (T-3131: book.xnkbooking.my.id redirects here after the move)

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
  write(app, build({ site: 'app', exec: opts.exec, manifest: BASE + 'manifest.webmanifest' }));
  fs.writeFileSync(path.join(app, 'manifest.webmanifest'), JSON.stringify(manifest(BASE), null, 2) + '\n');
  const klien = path.join(out, CLIENT);
  write(klien, build({ site: 'client', exec: opts.exec, manifest: CLIENT + 'manifest.webmanifest' }));
  fs.writeFileSync(path.join(klien, 'manifest.webmanifest'), JSON.stringify(manifest(CLIENT), null, 2) + '\n');
  // The landing page at the front (hub repo checked out in opts.hub). Without it the front opens the panel, as before.
  let redirects = '/xnk /xnk/ 301\n/xnk/klien /xnk/klien/ 301\n';
  if (opts.hub) {
    const hubBuild = require(path.join(ROOT, 'apps-script', 'xnk-library', 'tools', 'build-hub.js'));
    const cfg = JSON.parse(fs.readFileSync(path.join(opts.hub, 'hub.json'), 'utf8'));
    const files = hubBuild.landingFiles(hubBuild.readHub(cfg, { baseDir: opts.hub }), { base: HUB_ORIGIN });
    for (const [n, body] of Object.entries(files)) {
      if (n === 'robots.txt' || n === 'sitemap.xml') continue;   // they list xnk.web.id pages
      fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true });
      fs.writeFileSync(path.join(out, n), body);
    }
  } else {
    redirects = '/ /xnk/ 302\n' + redirects;
  }
  fs.writeFileSync(path.join(out, '_redirects'), redirects);
  fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nDisallow: /xnk/\n');
  // Cloudflare may publish the branch as a Worker with static assets (what its "Create" screen makes by default) or as
  // Pages. This config makes "npx wrangler deploy" serve the files as they are, with no build step; Pages ignores it.
  fs.writeFileSync(path.join(out, 'wrangler.jsonc'), JSON.stringify({
    name: 'xnkcoach', compatibility_date: '2026-12-01', assets: { directory: '.' },
  }, null, 2) + '\n');
  fs.writeFileSync(path.join(out, '.assetsignore'), 'wrangler.jsonc\n.assetsignore\n.git\n');
  return out;
}

module.exports = { buildXnkcoach, BASE, CLIENT };

if (require.main === module) {
  const args = process.argv.slice(2);
  const ei = args.indexOf('--exec');
  const exec = ei >= 0 ? args.splice(ei, 2)[1] || undefined : undefined;
  const hi = args.indexOf('--hub');
  const hub = hi >= 0 ? path.resolve(args.splice(hi, 2)[1]) : undefined;
  const out = buildXnkcoach({ outDir: args[0] ? path.resolve(args[0]) : undefined, exec, hub });
  console.log('xnkcoach: ' + path.relative(process.cwd(), out));
}
