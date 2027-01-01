#!/usr/bin/env node
// Phase V (T-3114): Rule #1 check. The same static app is shown twice from the same data: once answered by
// today's engine (the test harness = Apps Script's model) and once by the new engine (adapters + store, a
// database round trip on every call). Every screen is captured on phone, tablet and desktop, light and dark,
// and compared pixel by pixel. Any differing pixel fails, and its picture is written to OUT_DIR.
//   NODE_PATH=$(npm root -g) node apps-script/platform/tools/pixel-diff.js
// Env: OUT_DIR (default /tmp/xnk-pixel-diff), ONLY=<screen id substring>, SIZE=phone|tablet|desktop (only that size;
// CI runs the three sizes as three processes, each with its own two backends).
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { chromium } = require('playwright');

const PT = path.join(__dirname, '..', '..', 'pt-scheduler');
const OUT = process.env.OUT_DIR || '/tmp/xnk-pixel-diff';
const EXEC = 'https://script.google.com/macros/s/TEST_DEPLOYMENT/exec';
const ORIGIN = 'https://xnk.test';
const SEED = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'out', 'demo-seed.json'), 'utf8'));
const DEMO_PIN = '123456', DEMO_KEY = 'd'.repeat(32);

const G = require('../adapters/google.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('./gs-source.js');
const { build } = require(path.join(PT, 'tools', 'build-static.js'));

// ── The two backends, same data ───────────────────────────────────────────────────────────────────────────
function oldBackend() {
  delete process.env.XNK_ENGINE;
  const { createEnv } = require(path.join(PT, 'tests', 'harness.js'));
  const env = createEnv();
  const D = vm.runInContext('Date', env.context);
  Object.keys(SEED.sheets).forEach(n => env.ss.seed(n, SEED.sheets[n].map(r => G.decodeRow(r, D))));
  Object.assign(env.props, SEED.props);
  return { name: 'old', post: async raw => env.call('doPost', { postData: { contents: raw } }).content };
}
function newBackend() {
  const store = createMemoryStore();
  store.put('demo', { sheets: Object.fromEntries(Object.keys(SEED.sheets).map(n => [n, SEED.sheets[n].map(r => G.decodeRow(r))])), props: SEED.props });
  const eng = createEngine(gsSource(), { store });
  return { name: 'new', post: async raw => (await eng.handle('demo', raw)).text };
}
async function call(b, fn, args) { return JSON.parse(await b.post(JSON.stringify({ fn, args }))); }

// ── Screens ───────────────────────────────────────────────────────────────────────────────────────────────
const SIZES = { phone: { width: 390, height: 844 }, tablet: { width: 820, height: 1180 }, desktop: { width: 1440, height: 900 } };
if (process.env.SIZE && !SIZES[process.env.SIZE]) { console.error('SIZE must be one of ' + Object.keys(SIZES).join(', ') + ', got ' + process.env.SIZE); process.exit(1); }
const SCREENS = [
  { id: 'panel-dashboard', who: 'admin', view: 'dashboard' },
  { id: 'panel-calendar', who: 'admin', view: 'calendar' },
  { id: 'panel-clients', who: 'admin', view: 'clients' },
  { id: 'portal-today', who: 'member', view: 'public-dashboard' },
  { id: 'portal-training', who: 'member', view: 'public-program' },
  { id: 'portal-progress', who: 'member', view: 'public-progress' },
  { id: 'portal-more', who: 'member', view: 'public-more' },
];

const STATIC = build({ site: 'app', exec: EXEC });
const TYPE = { js: 'application/javascript', css: 'text/css', json: 'application/json' };
const FIXED_NOW = new Date();
// Same on both sides; removes the GPU blur and blinking caret, which can differ by a few pixels between any two runs.
const STILL = '*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;caret-color:transparent!important;transition:none!important;animation:none!important}';
const quiet = console.log; console.log = (...a) => { if (!/^speed /.test(String(a[0]))) quiet(...a); };

async function shoot(browser, backend, token, screen, size, scheme) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: SIZES[size], colorScheme: scheme, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const key = screen.who === 'admin' ? 'xnk_admin_token' : 'xnk_member_token';
  await ctx.addInitScript(([k, v, exec]) => { localStorage.setItem(k, v); localStorage.setItem('xnk_baru', '99999999'); window.XNK_CONFIG = Object.assign(window.XNK_CONFIG || {}, { exec }); }, [key, token, EXEC]);
  await ctx.route('**/*', async route => {
    const req = route.request(), url = req.url();
    if (url.startsWith(EXEC) && req.method() === 'POST') {
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: await backend.post(req.postData() || '') });
    }
    if (url.startsWith(ORIGIN)) {
      const p = new URL(url).pathname;
      if (p === '/' || p === '/Index') return route.fulfill({ contentType: 'text/html', body: STATIC['index.html'] });
      const f = p.slice(1);
      if (STATIC[f] !== undefined) return route.fulfill({ contentType: TYPE[f.split('.').pop()] || 'text/plain', body: STATIC[f] });
    }
    // Fonts, icons, libraries and pictures: the same empty answer for both sides (the check is about the data path).
    return route.fulfill({ status: 204, body: '' });
  });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(FIXED_NOW);
  await page.goto(ORIGIN + (screen.who === 'admin' ? '/Index' : '/Index?view=public'));
  await page.addStyleTag({ content: STILL });
  await page.waitForTimeout(1500);
  // A client with new badges first gets a celebration sheet; close it like tools/browser-check.js does.
  await page.evaluate(() => { const b = document.getElementById('sheet-badge'); if (b && !b.classList.contains('hide') && window.closeModal) window.closeModal(); }).catch(() => {});
  await page.waitForTimeout(600);
  await page.evaluate(v => { if (window.navigate) window.navigate(v); }, screen.view).catch(() => {});
  await page.waitForTimeout(1200);
  await page.evaluate(() => { document.querySelectorAll('.toast').forEach(t => t.remove()); }).catch(() => {});
  // The logo is a CSS mask with an SVG picture: Chromium decodes it lazily, so a screenshot taken too early can miss
  // it (old against old showed it). Wait until every mask picture on the page is decoded, then two frames.
  await page.evaluate(async () => {
    const urls = new Set();
    document.querySelectorAll('*').forEach(el => {
      const m = getComputedStyle(el).webkitMaskImage || getComputedStyle(el).maskImage || '';
      (m.match(/url\("?([^")]+)"?\)/g) || []).forEach(u => urls.add(u.replace(/^url\("?|"?\)$/g, '')));
    });
    await Promise.all([...urls].map(u => { const i = new Image(); i.src = u; return i.decode().catch(() => {}); }));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  }).catch(() => {});
  await page.waitForTimeout(300);
  const png = await page.screenshot({ fullPage: false });
  await ctx.close();
  return png;
}

async function diff(page, a, b) {
  return page.evaluate(([x, y]) => new Promise(res => {
    const load = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s; });
    Promise.all([load(x), load(y)]).then(([ia, ib]) => {
      const w = ia.width, h = ia.height;
      if (w !== ib.width || h !== ib.height) return res({ size: true, n: -1 });
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      g.drawImage(ia, 0, 0); const da = g.getImageData(0, 0, w, h);
      g.drawImage(ib, 0, 0); const db = g.getImageData(0, 0, w, h);
      let n = 0;
      for (let i = 0; i < da.data.length; i += 4) {
        const same = da.data[i] === db.data[i] && da.data[i + 1] === db.data[i + 1] && da.data[i + 2] === db.data[i + 2];
        if (!same) { n++; db.data[i] = 255; db.data[i + 1] = 0; db.data[i + 2] = 0; } else { const v = (da.data[i] + da.data[i + 1] + da.data[i + 2]) / 3 * 0.35 + 166; db.data[i] = db.data[i + 1] = db.data[i + 2] = v; }
      }
      g.putImageData(db, 0, 0);
      res({ n, total: w * h, img: n ? c.toDataURL('image/png').split(',')[1] : '' });
    });
  }), [a.toString('base64'), b.toString('base64')]);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  // SELF=1: old engine against itself, to see how much a screen moves between two runs with nothing changed.
  const back = process.env.SELF === '1' ? [oldBackend(), oldBackend()] : [oldBackend(), newBackend()];
  const tokens = {};
  for (const b of back) {
    const a = await call(b, 'adminLogin', [DEMO_PIN]), m = await call(b, 'memberLoginByKey', [DEMO_KEY]);
    if (!a.ok || !m.ok) throw new Error(b.name + ' login failed: ' + JSON.stringify(a.ok ? m : a));
    tokens[b.name + back.indexOf(b)] = { admin: a.data.token, member: m.data.token };
  }
  const browser = await chromium.launch();
  const cmp = await (await browser.newContext()).newPage();
  let fails = 0, count = 0;
  for (const s of SCREENS.filter(x => !process.env.ONLY || x.id.includes(process.env.ONLY))) {
    for (const size of Object.keys(SIZES).filter(x => !process.env.SIZE || x === process.env.SIZE)) {
      for (const scheme of ['light', 'dark']) {
        const name = `${s.id}-${size}-${scheme}`;
        // A few edge pixels (title-bar corners) can still differ between two runs even with the same engine (SELF=1
        // shows it). A real difference repeats in every shot, noise does not: up to TRIES shots per side, and the
        // screen passes as soon as any old shot equals any new shot exactly.
        const max = Number(process.env.TRIES) || 4, olds = [], news = [];
        let shots, r, tries = 0, best = null;
        while (tries < max) {
          olds.push(await shoot(browser, back[0], tokens[back[0].name + 0][s.who], s, size, scheme));
          news.push(await shoot(browser, back[1], tokens[back[1].name + 1][s.who], s, size, scheme));
          tries++;
          const i = tries - 1, pairs = news.map(n => [olds[i], n]).concat(olds.slice(0, i).map(o => [o, news[i]]));   // only pairs not compared yet
          for (const [a, b] of pairs) {
            const d = await diff(cmp, a, b);
            if (!best || d.n < best.r.n) best = { r: d, shots: [a, b] };
            if (d.n === 0) break;
          }
          if (best.r.n === 0) break;
        }
        r = best.r; shots = best.shots;
        count++;
        if (r.n !== 0) {
          fails++;
          fs.writeFileSync(path.join(OUT, name + '-old.png'), shots[0]);
          fs.writeFileSync(path.join(OUT, name + '-new.png'), shots[1]);
          if (r.img) fs.writeFileSync(path.join(OUT, name + '-diff.png'), Buffer.from(r.img, 'base64'));
          console.log(`  ✗ ${name}: ${r.size ? 'different size' : r.n + ' of ' + r.total + ' pixels differ'} (pictures in ${OUT})`);
        } else console.log(`  ✓ ${name}: identical` + (tries > 1 ? ` (try ${tries})` : ''));
      }
    }
  }
  await browser.close();
  console.log(`\n${count - fails} of ${count} screens identical on the new engine.`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
