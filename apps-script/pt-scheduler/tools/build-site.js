'use strict';
// Assembles the whole xnk.my.id site for GitHub Pages "GitHub Actions" deploys (Phase AAA, T-1713):
// the files Pages publishes today (a whitelist, see PUBLISHED) plus the static builds of the app under
// /next/ and of the landing under /next/landing/. Output goes to dist/ (not committed).
//   node apps-script/pt-scheduler/tools/build-site.js [outDir] [--exec URL]
//
// The panel (static app) is the page at / (T-1722). The old iframe wrapper, whose source stays index.html at the
// repo root, is published at /legacy/ and, as a one-variable rollback, at / again when the repo variable
// ROOT_LEGACY is "true" (or buildSite({ rootLegacy: true })): set it, re-run the Pages workflow, done.
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { build, write } = require('./build-static');
const { redirectPage, killWorker } = require('./build-redirect');

const ROOT = path.join(__dirname, '..', '..', '..');

// Everything at the repo root that the live site serves. A new root file or folder must be listed here
// or in NOT_PUBLISHED (tests/build-site.test.js fails otherwise), so an Actions deploy can't silently drop it.
const PUBLISHED = [
  'CNAME', '404.html', 'robots.txt', 'favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'badge-96.png',
  'logo.png', 'manifest.webmanifest', 'index.html', 'sw.js', 'offline.js', 'offline-host.js', 'offline.css',
  'app', 'demo', 'exercises', 'figure', 'foods',
];
const NOT_PUBLISHED = [
  '.git', '.github', '.gitignore', '.nojekyll', 'CLAUDE.md', 'README.md', '_config.yml',
  'apple-touch-icon-coach.png', 'icon-coach-192.png', 'icon-coach-512.png', 'icon-coach-maskable-512.png',   // coach panel icons, app.xnkcoach.id only (platform/tools/build-app.js)
  'host-local.js',   // source of the static pages' local host; build-static.js ships it hashed under next/
  'new-version.js',   // "Versi baru siap": build-static.js ships it inside host-local, build-hq.js inside hq.js
  'apps-script', 'docs', 'android', 'android-dana-test', 'ios', 'capacitor', 'dist', 'node_modules', '.DS_Store', '.gitattributes',
  '.claude', 'promo', 'XNK.apk', 'XNK.ipa',   // local-only on the owner's machine (untracked or in .git/info/exclude)
];

const OFFLINE_HOST_TAG = '<script src="/offline-host.js"></script>';
// /legacy/ is the wrapper without offline-host.js. That script registers /sw.js with the scope "/", which would replace the
// panel's own service worker (sw-app.js) every time /legacy/ is opened. As the root page (rollback) the wrapper stays whole.
function legacyWrapper() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  if (!html.includes(OFFLINE_HOST_TAG)) throw new Error('index.html no longer loads /offline-host.js: update build-site.js (legacyWrapper)');
  return html.replace(OFFLINE_HOST_TAG, '<!-- /legacy/: no offline-host.js here, it would register /sw.js over the panel worker (see tools/build-site.js) -->');
}

// Phase V (T-3131): the switch for the owner's move night. While apps-script/platform/moved.json says {"on": true}, the
// pages of this site and the portal folder become redirect pages to the new addresses (tools/build-redirect.js) and
// their service workers remove themselves. Everything else is built as before, so turning it off again is the way back.
const MOVED_FILE = path.join(ROOT, 'apps-script', 'platform', 'moved.json');
function movedConfig(opts) {
  if (opts && opts.moved !== undefined) return opts.moved || null;
  // T-3133: on move night the workflow "Move night switch" makes branch moved-switch, and pages.yml then sets
  // XNK_MOVED_ON=true (main is protected, so the night does not depend on pushing to it); same config, forced on.
  const force = (opts && opts.env ? opts.env : process.env).XNK_MOVED_ON === 'true';
  try { const j = JSON.parse(fs.readFileSync(MOVED_FILE, 'utf8')); return j && (j.on === true || force) ? Object.assign({}, j, { on: true }) : null; } catch (e) { return null; }
}
function applyMoved(out, mv) {
  const page = to => redirectPage({ to });
  fs.writeFileSync(path.join(out, 'index.html'), page(mv.panel));
  for (const d of ['next', 'legacy']) fs.writeFileSync(path.join(out, d, 'index.html'), page(mv.panel));
  for (const f of ['sw.js', 'sw-app.js', path.join('next', 'sw-app.js')]) fs.writeFileSync(path.join(out, f), killWorker());
  // T-3135: the old offline app (app/, "XNK Catat") saved to the old system, read-only since the move. Its source stays in
  // the repo; only its page and worker are replaced on the site.
  if (mv.client && mv.landingExec) {
    fs.writeFileSync(path.join(out, 'app', 'index.html'), redirectPage({ to: mv.client, catat: mv.landingExec }));
    fs.writeFileSync(path.join(out, 'app', 'sw.js'), killWorker());
  }
}

function buildSite(opts) {
  opts = opts || {};
  const out = opts.outDir || path.join(ROOT, 'dist', 'site');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const rootLegacy = opts.rootLegacy !== undefined ? !!opts.rootLegacy : process.env.ROOT_LEGACY === 'true';
  for (const name of PUBLISHED) {
    if (name === 'index.html' && !rootLegacy) continue;   // the root page is the static app, built below
    const from = path.join(ROOT, name);
    if (!fs.existsSync(from)) throw new Error('published file is missing from the repo: ' + name);
    fs.cpSync(from, path.join(out, name), { recursive: true });
  }
  fs.writeFileSync(path.join(out, '.nojekyll'), '');   // no Jekyll: files and folders starting with _ are served as they are
  // The old wrapper stays reachable: as the rollback target and for anyone with its address.
  fs.mkdirSync(path.join(out, 'legacy'), { recursive: true });
  fs.writeFileSync(path.join(out, 'legacy', 'index.html'), legacyWrapper());
  if (!rootLegacy) write(out, build({ site: 'app', exec: opts.exec, root: true }));
  write(path.join(out, 'next'), build({ site: 'app', exec: opts.exec }));
  write(path.join(out, 'next', 'landing'), build({ site: 'landing', exec: opts.exec }));
  // Pull-based publishing (T-1727): the portal repo (BookingPT-Client) and the landing repo (BookingPT) fetch these folders
  // with their own workflow. manifest.json lists every file and its sha256, so a puller can tell what changed and verify it.
  const mv = movedConfig(opts);
  for (const [dir, site] of [['client', 'client'], ['landing-pub', 'landing']]) {
    // T-3133: after the move the landing (xnkbooking.my.id) stays and talks to the new engine (owner, 2026-12-07).
    const ex = mv && site === 'landing' && /^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9\/_-]+$/.test(String(mv.landingExec || '')) ? mv.landingExec : opts.exec;
    const files = build({ site, exec: ex });
    // The landing's booking buttons go straight to the new portal (one hop; login + picked hour carried in #handoff).
    if (mv && site === 'landing' && /^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9\/_-]*$/.test(String(mv.client || ''))) {
      const m = /^window\.XNK_CONFIG = (\{[\s\S]*\});\s*$/.exec(files['config.js'] || '');
      if (!m) throw new Error('landing config.js not recognised');
      files['config.js'] = 'window.XNK_CONFIG = ' + JSON.stringify(Object.assign(JSON.parse(m[1]), { booking: mv.client })) + ';\n';
    }
    if (mv && site === 'client') { files['index.html'] = redirectPage({ to: mv.client }); files['sw-app.js'] = killWorker(); }
    write(path.join(out, dir), files);
    const list = {};
    for (const n of Object.keys(files).sort()) list[n] = crypto.createHash('sha256').update(files[n]).digest('hex');
    fs.writeFileSync(path.join(out, dir, 'manifest.json'), JSON.stringify({ v: 1, site, files: list }, null, 1) + '\n');
  }
  if (mv) applyMoved(out, mv);
  return out;
}

module.exports = { buildSite, legacyWrapper, movedConfig, PUBLISHED, NOT_PUBLISHED, ROOT };

if (require.main === module) {
  const args = process.argv.slice(2);
  const ei = args.indexOf('--exec');
  const exec = ei >= 0 ? args.splice(ei, 2)[1] : undefined;
  const out = buildSite({ outDir: args[0] ? path.resolve(args[0]) : undefined, exec });
  const count = d => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(d, e.name)) : 1), 0);
  console.log('site: ' + count(out) + ' files in ' + path.relative(process.cwd(), out));
}
