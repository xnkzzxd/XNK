'use strict';
// The owner's panel on the new domain (Phase V, 2026-12-06): xnkcoach.id/xnk/ serves the same static app as xnk.my.id,
// talking to the same live Apps Script backend, so both addresses work on the same data while the move to Supabase is
// prepared. Output: dist/xnkcoach (not committed). The Pages workflow pushes it to the branch site-xnkcoach, which
// Cloudflare Pages publishes as it is (no build on Cloudflare), after the backend deploy of the same commit.
//   node apps-script/pt-scheduler/tools/build-xnkcoach.js [outDir] [--exec URL]
// Each address keeps its own logins and device copies (browser storage is per address), so people log in once there.
const fs = require('fs');
const path = require('path');
const { build, write } = require('./build-static');

const ROOT = path.join(__dirname, '..', '..', '..');
const BASE = '/xnk/';
const ROOT_FILES = ['favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'logo.png'];

function manifest() {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  return Object.assign(m, { id: BASE, start_url: BASE, scope: BASE });
}

function buildXnkcoach(opts) {
  opts = opts || {};
  const out = opts.outDir || path.join(ROOT, 'dist', 'xnkcoach');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const f of ROOT_FILES) fs.copyFileSync(path.join(ROOT, f), path.join(out, f));
  const app = path.join(out, BASE);
  write(app, build({ site: 'app', exec: opts.exec, manifest: BASE + 'manifest.webmanifest' }));
  fs.writeFileSync(path.join(app, 'manifest.webmanifest'), JSON.stringify(manifest(), null, 2) + '\n');
  // Cloudflare Pages rules: the domain's front page opens the owner's panel for now (the hub landing comes later).
  fs.writeFileSync(path.join(out, '_redirects'), '/ /xnk/ 302\n/xnk /xnk/ 301\n');
  fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nDisallow: /xnk/\n');
  // Cloudflare may publish the branch as a Worker with static assets (what its "Create" screen makes by default) or as
  // Pages. This config makes "npx wrangler deploy" serve the files as they are, with no build step; Pages ignores it.
  fs.writeFileSync(path.join(out, 'wrangler.jsonc'), JSON.stringify({
    name: 'xnkcoach', compatibility_date: '2026-12-01', assets: { directory: '.' },
  }, null, 2) + '\n');
  fs.writeFileSync(path.join(out, '.assetsignore'), 'wrangler.jsonc\n.assetsignore\n.git\n');
  return out;
}

module.exports = { buildXnkcoach, BASE };

if (require.main === module) {
  const args = process.argv.slice(2);
  const ei = args.indexOf('--exec');
  const exec = ei >= 0 ? args.splice(ei, 2)[1] : undefined;
  const out = buildXnkcoach({ outDir: args[0] ? path.resolve(args[0]) : undefined, exec });
  console.log('xnkcoach: ' + path.relative(process.cwd(), out));
}
