'use strict';
// New XNK HQ, wave 2 (docs/platform/HQ2.md): the owner's page at xnkcoach.id/adminxnk/, built from apps-script/platform/hq/
// (index.html, hq.css, hq.js) into three static files. The page calls the engine route <engine>hq with {fn, args}; the
// plans, prices and feature names come from Pusat.gs (one source with the server), written into hq.js at build time.
// build-xnkcoach.js adds these files only with --hq (repo variable HQ2_PAGE), so nothing changes on the live site until
// the switch (wave 4).
//   node apps-script/platform/tools/build-hq.js [outDir] [--engine https://<ref>.supabase.co/functions/v1/xnk-engine/]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HERE = path.join(__dirname, '..');
const SRC = path.join(HERE, 'hq');
const ENGINE = 'https://fzxwcdlhxylzffmgfesu.supabase.co/functions/v1/xnk-engine/';
const ENGINE_RE = /^(https:\/\/[a-z0-9]+\.supabase\.co|http:\/\/(?:localhost|127\.0\.0\.1):\d+)\/functions\/v1\/xnk-engine\/$/;

/** Plans as the page needs them, read from Pusat.gs (the same table the server prices bills with). */
function plans() {
  const { pure } = require(path.join(HERE, 'adapters', 'hq.js'));
  const P = pure(fs.readFileSync(path.join(HERE, '..', 'xnk-pusat', 'src', 'Pusat.gs'), 'utf8'));
  const order = ['free', 'starter', 'pro30', 'pro', 'studio'];
  const tiers = {}, limits = {};
  order.forEach((t) => {
    const r = P.PUSAT_TIERS[t], l = P.PUSAT_PLAN_TIER[t];
    tiers[t] = { name: r.name, bulanan: r.bulanan, tahunan: r.tahunan, lifetime: r.lifetime };
    limits[t] = { clients: l.clients, coaches: l.coaches, features: l.features.slice() };
  });
  return { order, tiers, limits, features: P.PUSAT_PLAN_FEATURES.slice(), labels: Object.assign({}, P.PUSAT_PLAN_LABELS) };
}

/** { files: { 'adminxnk/index.html', 'adminxnk/hq.css', 'adminxnk/hq.js' } }. opts.engine = engine base (ends in /xnk-engine/). */
function hqFiles(opts) {
  const o = opts || {};
  const engine = String(o.engine || ENGINE).replace(/\/?$/, '/');
  if (!ENGINE_RE.test(engine)) throw new Error('build-hq: alamat engine tidak valid: ' + engine);
  const read = n => fs.readFileSync(path.join(SRC, n), 'utf8');
  const css = read('hq.css');
  // The Android app's update card (T-3550) rides in front of the page script (CSP: one same-origin script).
  const card = fs.readFileSync(path.join(HERE, 'app', 'app-card.js'), 'utf8');
  // "Versi baru siap" for a page left open (same file as the panel and portal).
  const newVersion = fs.readFileSync(path.join(HERE, '..', '..', 'new-version.js'), 'utf8');
  // T-3551: the owner's own apps (not on the public download page). A held app is not listed.
  const DL = require('./build-aplikasi.js').DL;
  const mine = require(path.join(HERE, '..', '..', 'android', 'apps.json')).apps.filter(a => ['hq', 'konten'].includes(a.key) && !a.hold)
    .map(a => ({ name: a.name, files: [['Android', a.apk], ['Windows', a.desktop && a.desktop.msi], ['Mac', a.desktop && a.desktop.dmg]].filter(x => x[1]).map(x => [x[0], DL + x[1]]) }));
  const js = card + '\n' + newVersion + '\n' + read('hq.js').split('__PLANS__').join(JSON.stringify(plans())).split('__APPS__').join(JSON.stringify(mine));
  if (/__[A-Z]+__/.test(js)) throw new Error('build-hq: penanda tersisa di hq.js.');
  const v = crypto.createHash('sha256').update(css + js).digest('hex').slice(0, 10);
  const origin = engine.replace(/^(https?:\/\/[^/]+).*$/, '$1');
  const csp = ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
    "img-src 'self' data:", "connect-src 'self' " + origin, "base-uri 'none'", "form-action 'none'", "manifest-src 'self'"].join('; ');
  let html = read('index.html');
  const map = { __CSP__: csp, __ENGINE__: engine + 'hq', __V__: v };
  for (const [k, val] of Object.entries(map)) html = html.split(k).join(val);
  const left = html.match(/__[A-Z]+__/);
  if (left) throw new Error('build-hq: ' + left[0] + ' tidak terisi.');
  return { files: { 'adminxnk/index.html': html, 'adminxnk/hq.css': css, 'adminxnk/hq.js': js }, version: v };
}

module.exports = { hqFiles, plans };

if (require.main === module) {
  const args = process.argv.slice(2);
  const ei = args.indexOf('--engine');
  const engine = ei >= 0 ? args.splice(ei, 2)[1] : undefined;
  const out = path.resolve(args[0] || path.join(HERE, '..', '..', 'dist', 'hq'));
  const { files } = hqFiles({ engine });
  for (const [n, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(out, n)), { recursive: true });
    fs.writeFileSync(path.join(out, n), body);
  }
  console.log('hq: ' + path.relative(process.cwd(), out));
}
