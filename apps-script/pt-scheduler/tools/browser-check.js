#!/usr/bin/env node
// End-to-end check of the real Index.html (panel PT, portal klien) and Landing.html
// (xnkbooking.my.id: phone & desktop layouts, animations, WebGL, flows) in headless Chromium.
// google.script.run is bridged to the real server code (src/*.gs) running in
// the Node test harness, so this runs fully offline. Not part of CI (needs
// Playwright + Chromium):
//
//   NODE_PATH=$(npm root -g) node apps-script/pt-scheduler/tools/browser-check.js
//
// Optional:
//   ASSETS_DIR=dir  use real lucide.min.js, fullcalendar.global.min.js,
//                   cropper.min.js/.css, inter-latin-wght-normal.woff2, and for the
//                   Landing gsap.min.js, ScrollTrigger.min.js, SplitText.min.js,
//                   lenis.min.js, anton-latin-400-normal.woff2, hero-cutout.webp,
//                   hero-normal.webp from that folder instead of tiny stubs / empty
//                   responses (for realistic screenshots and the animated Landing)
//   SHOTS_DIR=dir   save screenshots of every main screen there
//   VIDEO_DIR=dir   record the Landing scroll-through (desktop + phone) as .webm
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { seededEnv, KEY_A, KEY_B, ADMIN_PIN, inDays, wibSlot } = require('../tests/fixtures');

const SRC = path.join(__dirname, '..', 'src');
const ORIGIN = 'https://gas.test';
const SHOTS = process.env.SHOTS_DIR || '';
const ASSETS = process.env.ASSETS_DIR || '';
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const DESKTOP_W = DESKTOP.width;
let failures = 0;
const check = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) failures++; };
// One section throwing (a selector that never shows, a timeout) counts as a failure but does not hide the sections after it.
const sectionCrash = e => { failures++; console.log('  ✗ section stopped: ' + String((e && e.stack) || e).split('\n').slice(0, 6).join('\n      ')); };

// The sections are independent (own data, own browser context), so they can be split over processes and machines:
//   SHARD=2/6   run only part 2 of 6;  WORKERS=4   run this (part of the) check in 4 processes at once.
// Every section starts with `if (mine('Name', seconds))`. Each part walks the same list and gives a section to the part with
// the least work so far, so a section always runs in exactly one part; the seconds only balance the parts (a guess is fine).
const [SHARD_NO, SHARD_N] = (process.env.SHARD || '1/1').split('/').map(Number);
const WORKERS = Number(process.env.WORKERS || 1);
if (!(Number.isInteger(SHARD_NO) && Number.isInteger(SHARD_N) && SHARD_NO >= 1 && SHARD_NO <= SHARD_N)) { console.error('SHARD must look like 2/6, got ' + process.env.SHARD); process.exit(1); }
if (!(Number.isInteger(WORKERS) && WORKERS >= 1)) { console.error('WORKERS must be a whole number from 1, got ' + process.env.WORKERS); process.exit(1); }
const shardLoad = new Array(SHARD_N).fill(0), sectionNames = new Set();
let sectionsRun = 0;
function mine(name, seconds) {
  if (sectionNames.has(name)) throw new Error('two sections are called "' + name + '"');
  sectionNames.add(name);
  const to = shardLoad.indexOf(Math.min(...shardLoad));
  shardLoad[to] += seconds;
  if (to !== SHARD_NO - 1) return false;
  sectionsRun++;
  console.log(name);
  return true;
}
// WORKERS > 1: this process only starts the others and prints each one's output in one piece when it ends.
async function runWorkers() {
  const { spawn } = require('child_process');
  const codes = await Promise.all(Array.from({ length: WORKERS }, (_, w) => new Promise(done => {
    const shard = ((SHARD_NO - 1) * WORKERS + w + 1) + '/' + (SHARD_N * WORKERS), t0 = Date.now();
    const p = spawn(process.execPath, [__filename], { env: Object.assign({}, process.env, { SHARD: shard, WORKERS: '1' }), stdio: ['ignore', 'pipe', 'pipe'] });
    const out = [];
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => out.push(d));
    p.on('error', e => out.push(Buffer.from(String(e))));
    p.on('close', code => {
      const text = Buffer.concat(out).toString('utf8');
      console.log('\n═══ part ' + shard + ' · ' + Math.round((Date.now() - t0) / 1000) + ' s · ' + (code === 0 ? 'passed' : 'FAILED') + ' ═══\n' + text);
      done({ shard, code, bad: text.split('\n').filter(l => l.startsWith('  ✗ ')) });
    });
  })));
  const failed = codes.filter(c => c.code !== 0);
  failed.forEach(c => console.log('\npart ' + c.shard + ' FAILED' + (c.bad.length ? ':\n' + c.bad.join('\n') : ' (stopped early, see its output above)')));
  if (!failed.length) console.log('\nAll ' + WORKERS + ' parts passed');
  process.exitCode = failed.length ? 1 : 0;
}

function render(page) {
  const read = f => fs.readFileSync(path.join(SRC, f.endsWith('.html') ? f : f + '.html'), 'utf8');
  return read(page).replace(/<\?!=\s*include\('([^']+)'\)\s*\?>/g, (_, f) => read(f));
}

const STUBS = {
  'cdn.tailwindcss.com': 'window.tailwind = window.tailwind || {};',
  // Like lucide 1.x: createIcons swaps EVERY [data-lucide] element (also svgs drawn before, they keep data-lucide) for a
  // new <svg>; createElement / icons draw one icon. An empty stub hid the endless redraw loop that heated phones (2026-11-20).
  'unpkg.com/lucide': `(function () {
    var NS = 'http://www.w3.org/2000/svg';
    function el(node, attrs) {
      var s = document.createElementNS(NS, 'svg');
      Object.keys(attrs || {}).forEach(function (k) { s.setAttribute(k, attrs[k]); });
      (node || []).forEach(function (c) { var e = document.createElementNS(NS, c[0]); Object.keys(c[1] || {}).forEach(function (k) { e.setAttribute(k, c[1][k]); }); s.appendChild(e); });
      window.__iconDraws = (window.__iconDraws || 0) + 1;
      return s;
    }
    var icons = new Proxy({}, { get: function (t, k) { return typeof k === 'string' ? [['circle', { cx: 12, cy: 12, r: 10 }]] : undefined; } });
    window.lucide = { icons: icons, createElement: el, createIcons: function () {
      document.querySelectorAll('[data-lucide]').forEach(function (n) {
        var a = {}; for (var i = 0; i < n.attributes.length; i++) a[n.attributes[i].name] = n.attributes[i].value;
        a['class'] = 'lucide lucide-' + a['data-lucide'] + (n.getAttribute('class') ? ' ' + n.getAttribute('class') : '');
        if (n.parentNode) n.parentNode.replaceChild(el(icons.X, a), n);
      });
    } };
  })();`,
  'fullcalendar': `window.FullCalendar = { Calendar: function(el, opts) {
      window.__calendarOpts = opts; this.render = function() { el.setAttribute('data-fc', 'stub'); }; this.destroy = function() {}; } };`,
  'cropper.min.js': 'window.Cropper = function() { return { destroy: function() {}, getCroppedCanvas: function() { return document.createElement("canvas"); } }; };',
};
const REAL = {
  'unpkg.com/lucide': ['lucide.min.js', 'application/javascript'],
  'fullcalendar': ['fullcalendar.global.min.js', 'application/javascript'],
  'cropper.min.js': ['cropper.min.js', 'application/javascript'],
  'cropper.min.css': ['cropper.min.css', 'text/css'],
  'assets.test/inter.woff2': ['inter-latin-wght-normal.woff2', 'font/woff2'],
  'assets.test/anton.woff2': ['anton-latin-400-normal.woff2', 'font/woff2'],
  'dist/gsap.min.js': ['gsap.min.js', 'application/javascript'],
  'dist/ScrollTrigger.min.js': ['ScrollTrigger.min.js', 'application/javascript'],
  'dist/SplitText.min.js': ['SplitText.min.js', 'application/javascript'],
  'dist/lenis.min.js': ['lenis.min.js', 'application/javascript'],
  'xnkbooking.my.id/img/hero-cutout.webp': ['hero-cutout.webp', 'image/webp'],
  'xnkbooking.my.id/img/hero-normal.webp': ['hero-normal.webp', 'image/webp'],
};
const CDN_ANIMATION = ['dist/gsap.min.js', 'dist/ScrollTrigger.min.js', 'dist/SplitText.min.js', 'dist/lenis.min.js'];
const INTER_CSS = "@font-face{font-family:'Inter';font-style:normal;font-weight:100 900;font-display:swap;src:url(https://assets.test/inter.woff2) format('woff2');}" +
  "@font-face{font-family:'Anton';font-style:normal;font-weight:400;font-display:swap;src:url(https://assets.test/anton.woff2) format('woff2');}";

// How the page reaches the server (Phase AAA). Default `fetch`: the page has no google.script, it posts to
// XNK_CONFIG.exec like the static GitHub Pages build and the answer comes from the real doPost (src/Kode.gs).
// RPC_MODE=gas keeps the old google.script.run bridge, the fallback when Apps Script serves the page.
const RPC_MODE = process.env.RPC_MODE === 'gas' ? 'gas' : 'fetch';
const EXEC = 'https://script.google.com/macros/s/TEST_DEPLOYMENT/exec';
// PAGES=static serves the pages from the static build (tools/build-static.js: separate hashed css/js files and
// config.js) instead of rendering the Apps Script templates from src/. Needs the fetch mode (the page reads
// its server address from config.js, built here with EXEC). The landing's assets live under /landing-assets/
// because both sites have their own config.js.
const PAGES = process.env.PAGES === 'static' ? 'static' : 'src';
if (PAGES === 'static' && RPC_MODE !== 'fetch') { console.error('PAGES=static needs RPC_MODE=fetch'); process.exit(1); }
const STATIC = PAGES === 'static' && WORKERS === 1 ? (() => {
  const { build } = require('./build-static');
  const app = build({ site: 'app', exec: EXEC }), landing = build({ site: 'landing', exec: EXEC });
  const landingHtml = landing['index.html'].replace(/(src|href)="([a-z]+(?:\.[0-9a-f]{10})?\.(?:js|css))"/g, '$1="/landing-assets/$2"');
  return { app, landing, landingHtml };
})() : null;
const ASSET_TYPE = { js: 'application/javascript', css: 'text/css' };
function staticResponse(pathname) {
  if (!STATIC) return null;
  if (pathname === '/Landing') return { contentType: 'text/html', body: STATIC.landingHtml };
  if (pathname.startsWith('/landing-assets/')) {
    const f = pathname.slice('/landing-assets/'.length);
    return STATIC.landing[f] !== undefined ? { contentType: ASSET_TYPE[f.split('.').pop()], body: STATIC.landing[f] } : null;
  }
  if (pathname === '/' || pathname === '/Index') return { contentType: 'text/html', body: STATIC.app['index.html'] };
  const f = pathname.slice(1);
  return f !== 'index.html' && STATIC.app[f] !== undefined ? { contentType: ASSET_TYPE[f.split('.').pop()], body: STATIC.app[f] } : null;
}
if (WORKERS === 1) console.log('pages: ' + PAGES + ', rpc mode: ' + RPC_MODE + (SHARD_N > 1 ? ', part ' + process.env.SHARD : ''));

// Runs in the page before any app script (fetch mode): server address + window.open capture.
function fetchShim(exec) {
  window.XNK_CONFIG = { exec };
  window.__opened = [];
  window.open = url => {
    const w = { location: { href: url || '' }, closed: false, close() { this.closed = true; } };
    window.__opened.push(w);
    return w;
  };
}

// Runs in the page before any app script: google.script.* bridge + window.open capture.
function gasShim() {
  const params = {};
  new URLSearchParams(location.search).forEach((v, k) => { params[k] = v; });
  const makeRunner = (ok, fail) => new Proxy({}, {
    get(_, prop) {
      if (prop === 'withSuccessHandler') return fn => makeRunner(fn, fail);
      if (prop === 'withFailureHandler') return fn => makeRunner(ok, fn);
      if (prop === 'withUserObject') return () => makeRunner(ok, fail);
      return (...args) => {
        window.__gasCall(prop, JSON.stringify(args)).then(raw => {
          const res = JSON.parse(raw);
          if (res.ok) { if (ok) ok(res.value); } else if (fail) fail(new Error(res.error));
        });
      };
    },
  });
  window.google = { script: {
    run: makeRunner(null, null),
    url: { getLocation: cb => setTimeout(() => cb({ parameter: params, hash: '' }), 0) },
  } };
  window.__opened = [];
  window.open = url => {
    const w = { location: { href: url || '' }, closed: false, close() { this.closed = true; } };
    window.__opened.push(w);
    return w;
  };
}

async function openPage(browser, env, pagePath, calls, storage, opts) {
  opts = opts || {};
  // serviceWorkers: 'block' - the static page registers sw-app.js; a worker would answer library requests (exercises, foods,
  // figure) before this file's page.route stubs see them. The worker itself is checked by tools/host-check.js.
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: opts.viewport || MOBILE, colorScheme: opts.colorScheme || 'light', reducedMotion: opts.reducedMotion || 'no-preference',
    hasTouch: !!opts.touch, isMobile: !!opts.touch, timezoneId: opts.timezoneId,
    recordVideo: opts.video ? { dir: opts.video, size: opts.viewport || MOBILE } : undefined,
  });
  // The one-time "Yang baru" sheet stays away from every section except its own (opts.baru).
  if (!opts.baru) storage = Object.assign({ xnk_baru: '99999999' }, storage);
  if (storage) await context.addInitScript(s => { for (const k in s) localStorage.setItem(k, s[k]); }, storage);
  if (RPC_MODE === 'gas') {
    await context.exposeFunction('__gasCall', async (name, argsJson) => {
      calls.push(name);
      if (opts.net && opts.net.down) return JSON.stringify({ ok: false, error: 'NetworkError: Connection failure' });   // tanpa sinyal
      if (opts.delay && opts.delay[name]) await new Promise(r => setTimeout(r, opts.delay[name]));
      try {
        if (env.__serverFault) env.__serverFault(name, JSON.parse(argsJson));   // a test can make one call fail (see openPage)
        const value = env.call(name, ...JSON.parse(argsJson));
        return JSON.stringify({ ok: true, value: env.__engine ? env.__engine(name, value) : value });
      } catch (e) {
        return JSON.stringify({ ok: false, error: e.message });
      }
    });
    await context.addInitScript(gasShim);
  } else {
    await context.addInitScript(fetchShim, EXEC);
  }
  const navigations = [];
  await context.route('**/*', route => {
    const url = route.request().url();
    if (RPC_MODE === 'fetch' && url.startsWith(EXEC) && route.request().method() === 'POST') {
      const raw = route.request().postData() || '';
      let fn = ''; try { fn = JSON.parse(raw).fn; } catch (e) {}
      calls.push(fn);
      if ((opts.net && opts.net.down) || context.__netDown) return route.abort('failed');   // tanpa sinyal
      return (async () => {
        if (opts.delay && opts.delay[fn]) await new Promise(r => setTimeout(r, opts.delay[fn]));
        if (env.__serverFault) {
          try { env.__serverFault(fn, JSON.parse(raw).args); }   // a test can make one call fail, answered like doPost's catch
          catch (e) { return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ ok: false, error: e.message, auth: false, v: 1 }) }); }
        }
        const out = env.call('doPost', { postData: { contents: raw } });   // the real gateway, allow-list and all
        // A test can make the server save and then lose the answer (signal gone, 60 s timeout): the page sees a network error.
        if (env.__serverLate && env.__serverLate(fn)) return route.abort('failed');
        // A test can stand in for what the Supabase worker fills in after the server code (adapters/kalender.js).
        if (env.__engine) { const o = JSON.parse(out.content); if (o.ok) { o.data = env.__engine(fn, o.data); out.content = JSON.stringify(o); } }
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: out.content });
      })();
    }
    if (route.request().isNavigationRequest()) navigations.push(url);
    if (url.startsWith(ORIGIN)) {
      const st = staticResponse(new URL(url).pathname);
      if (st) return route.fulfill(st);
      const page = new URL(url).pathname.replace('/', '') || 'Index';
      return route.fulfill({ contentType: 'text/html', body: render(page) });
    }
    if (opts.blockCdn && CDN_ANIMATION.some(k => url.includes(k))) return route.fulfill({ status: 404, body: '' });
    if (ASSETS) {
      if (url.includes('fonts.googleapis.com/css')) return route.fulfill({ contentType: 'text/css', body: INTER_CSS });
      const real = Object.keys(REAL).find(k => url.includes(k));
      if (real && fs.existsSync(path.join(ASSETS, REAL[real][0]))) {
        return route.fulfill({ contentType: REAL[real][1], headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(path.join(ASSETS, REAL[real][0])) });
      }
    }
    // Fase U (T-1610): our own muscle figure, served from the repo copy.
    if (url.includes('xnk.my.id/figure/rig.min.json')) return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(path.join(__dirname, '..', '..', '..', 'figure', 'rig.min.json')) });
    if (url.includes('xnk.my.id/figure/figure.min.json')) return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(path.join(__dirname, '..', '..', '..', 'figure', 'figure.min.json')) });
    const stub = Object.keys(STUBS).find(k => url.includes(k));
    if (stub) return route.fulfill({ contentType: 'application/javascript', body: STUBS[stub] });
    return route.fulfill({ status: 204, body: '' }); // fonts, images, analytics
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  if (opts.clock) await page.clock.install();
  await page.goto(ORIGIN + pagePath);
  await page.waitForTimeout(opts.wait || 900);
  if (pagePath.includes('view=public') && !opts.keepCelebration) {
    // A client with new badges gets a celebration sheet on the home screen; other flows don't care about it.
    await page.waitForTimeout(500);
    await page.evaluate(() => { const b = document.getElementById('sheet-badge'); if (b && !b.classList.contains('hide') && window.closeModal) window.closeModal(); }).catch(() => {});
    await page.waitForTimeout(500);
  }
  return { page, context, errors, navigations };
}

// Average brightness (0–255) of a small screenshot area, read back through a canvas.
// Signal lost / back, in the middle of a page's life (both rpc modes).
async function setNetDown(page, down) {
  if (RPC_MODE === 'fetch') { page.context().__netDown = !!down; return; }
  await page.evaluate(d => {
    if (d) { window.__gasReal = window.__gasCall; window.__gasCall = () => Promise.resolve(JSON.stringify({ ok: false, error: 'NetworkError: Connection failure due to HTTP 0' })); }
    else window.__gasCall = window.__gasReal;
  }, !!down);
}

async function brightness(page, x, y) {
  const png = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 6, height: 6 } });
  return page.evaluate(b64 => new Promise(res => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = 6; c.height = 6; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, 6, 6).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += (d[i] + d[i + 1] + d[i + 2]) / 3; res(t / 36); };
    img.src = 'data:image/png;base64,' + b64;
  }), png.toString('base64'));
}
const overflowX = page => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
// Overflow inside one element (.main and the detail panel clip their content, so overflowX misses it).
const elOverflow = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.scrollWidth - e.clientWidth : -1; }, sel);
const gridTracks = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); const g = e ? getComputedStyle(e).gridTemplateColumns : 'none'; return g === 'none' ? 0 : g.split(' ').length; }, sel);
const visible = (page, sel) => page.locator(sel).first().isVisible();
async function shot(page, name) {
  if (!SHOTS) return;
  await page.waitForTimeout(700); // let entrance animations finish
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}
// A screen nobody touches must stop working: no icon redraws and no new elements over and over (the icon loop of
// 2026-11-20 redrew every icon ~46 times a second and heated phones). 12 slices of 250 ms; a render or two is fine.
async function idleCheck(page, label) {
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => new Promise(res => {
    let added = 0, busy = 0, last = [window.__iconDraws || 0, 0], n = 0, hidden = 0, same = 0;
    const shown = el => !!el && el.getClientRects().length > 0;
    // Text a timer rewrites: into elements not on screen (another tab) or with the same text = work for nothing.
    const mo = new MutationObserver(list => list.forEach(m => {
      if (m.type === 'characterData') { if (!shown(m.target.parentElement)) hidden++; if (m.oldValue === m.target.data) same++; return; }
      const add = [...m.addedNodes], rem = [...m.removedNodes];
      add.forEach(x => { if (x.nodeType === 1) added++; });
      if ((add.length || rem.length) && add.concat(rem).every(x => x.nodeType === 3)) {
        if (!shown(m.target)) hidden++;
        if (add.map(x => x.data).join('') === rem.map(x => x.data).join('')) same++;
      }
    }));
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, characterDataOldValue: true });
    const t = setInterval(() => {
      const now = [window.__iconDraws || 0, added];
      if (now[0] !== last[0] || now[1] !== last[1]) busy++;
      last = now;
      if (++n === 12) { clearInterval(t); mo.disconnect(); res({ busy: busy, added: added, hidden: hidden, same: same, undrawn: document.querySelectorAll('i[data-lucide]').length }); }
    }, 250);
  }));
  check(r.busy <= 3, label + ': an untouched screen stops working (busy in ' + r.busy + ' of 12 slices, ' + r.added + ' new elements)');
  check(r.undrawn === 0, label + ': every icon is drawn (' + r.undrawn + ' left as <i>)');
  check(r.hidden === 0 && r.same === 0, label + ': timers write no text off-screen and no unchanged text (' + r.hidden + ' off-screen, ' + r.same + ' unchanged in 3 s)');
}
// No endless animation that repaints every frame (anything but transform / opacity, or inside an SVG) or runs off-screen.
async function animCheck(page, label) {
  const bad = await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.target && a.effect.getTiming().iterations === Infinity).map(a => {
    const t = a.effect.target, props = [...new Set(a.effect.getKeyframes().flatMap(k => Object.keys(k).filter(x => !/^(offset|easing|composite|computedOffset)$/.test(x))))];
    const gpu = props.length > 0 && props.every(p => p === 'transform' || p === 'opacity') && !(t instanceof SVGElement && t.tagName.toLowerCase() !== 'svg');
    const b = t.getBoundingClientRect(), on = t.getClientRects().length > 0 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth;
    const cls = String(t.className && t.className.baseVal != null ? t.className.baseVal : t.className || '').trim().split(/\s+/).slice(0, 2).join('.');
    return gpu && on ? null : (a.animationName || 'animation') + ' on ' + t.tagName.toLowerCase() + (cls ? '.' + cls : '') + (a.effect.pseudoElement || '') + (gpu ? ' (off-screen)' : ' (' + props.join('+') + ')');
  }).filter(Boolean));
  check(bad.length === 0, label + ': no endless animation that repaints every frame or runs off-screen' + (bad.length ? ' ' + JSON.stringify(bad.slice(0, 5)) : ''));
}
async function shownUrls(page, navigations) {
  const opened = await page.evaluate(() => window.__opened.map(w => w.location.href));
  return opened.concat(navigations).map(u => { try { return decodeURIComponent(u); } catch (e) { return u; } });
}
const noScriptGoogle = urls => !urls.some(u => u.includes('script.google'));
const noErrors = errors => check(errors.length === 0, 'no JavaScript errors' + (errors.length ? ': ' + errors.join(' | ') : ''));

// Extra seed so every dashboard block has something to show.
function richEnv() {
  const env = seededEnv();
  const at = (days, h, m) => { const d = new Date(Date.now() + days * 86400000); d.setHours(h, m || 0, 0, 0); return d.toISOString(); };
  const plusH = (iso, h) => new Date(new Date(iso).getTime() + h * 3600000).toISOString();
  const rows = env.sheet('Schedules').rows;
  const add = (id, member, name, phone, start, notes, status, coach, coachName, completedAt) =>
    rows.push([id, member, name, phone, start, plusH(start, 1), notes, status, coach, coachName, completedAt || '', '']);
  add('SCH-T1', 'PT-B', 'Budi', '081222222222', at(0, 7), 'Upper body', 'completed', 'C-1', 'Rizky', at(0, 8));
  add('SCH-T2', 'PT-A', 'Ani Anggraini', '6281111111111', at(0, 17), 'Cardio', 'read', 'C-1', 'Rizky');
  add('SCH-T3', 'PT-C', 'Citra', '6283333333333', at(0, 19), '', 'unread', '', '');
  for (let i = 1; i <= 10; i++) add('SCH-H' + i, 'PT-A', 'Ani Anggraini', '6281111111111', at(-i * 3, 7 + (i % 3) * 5), '', 'completed', 'C-1', 'Rizky', at(-i * 3, 9));
  env.ss.seed('Members', [
    ['ID Transaksi', 'ID Member', 'Tanggal', 'Jenis', 'Paket ID', 'Nama Paket', 'Jumlah Sesi', 'Coach ID', 'Nama Coach', 'Catatan'],
    ['T1', 'PT-A', (() => { const d = new Date(); return '1/' + (d.getMonth() + 1) + '/' + d.getFullYear(); })(), 'Baru', 'P1', 'Regular 8', 8, '', '', ''],
    ['T2', 'PT-B', (() => { const d = new Date(); return '2/' + (d.getMonth() + 1) + '/' + d.getFullYear(); })(), 'Perpanjang', 'P2', 'Flex', 1, '', '', ''],
  ]);
  return env;
}

// WCAG contrast of the theme tokens, read from the rendered page.
async function contrastReport(page) {
  return page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const hex = v => v.trim();
    const lum = h => {
      const m = h.replace('#', '');
      const c = [0, 2, 4].map(i => parseInt(m.substr(i, 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a, b) => { const x = lum(hex(css.getPropertyValue(a))), y = lum(hex(css.getPropertyValue(b))); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    return {
      fgOnBg: ratio('--fg', '--bg'),
      mutedOnSurface: ratio('--fg-muted', '--surface'),
      mutedOnBg: ratio('--fg-muted', '--bg'),
      mutedOnSurface2: ratio('--fg-muted', '--surface-2'),
      onInk: ratio('--on-ink', '--ink'),
      onInkMuted: ratio('--on-ink-muted', '--ink'),
    };
  });
}

(async () => {
  if (WORKERS > 1) return runWorkers();
  const browser = await chromium.launch();

  // ── Panel PT, HP ──────────────────────────────────────────────────────────
  if (mine('Panel PT · HP', 16)) await (async () => {
    const env = richEnv();
    env.memberRow('PT-B')[1] = '<img src=x onerror="window.__xss=1">Budi';
    const calls = [];
    const { page, context, errors } = await openPage(browser, env, '/Index', calls);

    check(await visible(page, '#admin-login'), 'no token → PIN login screen');
    check(!calls.includes('getAdminBootstrap') && !calls.includes('getMembers') && !calls.includes('getSchedules'), 'no client data requested before login');
    await shot(page, 'admin-mobile-login');
    await page.fill('#admin-pin', '000000');
    await page.click('#admin-login-btn');
    await page.waitForTimeout(500);
    check((await page.textContent('#admin-login-error')).includes('PIN salah'), 'wrong PIN → "PIN salah."');
    await page.fill('#admin-pin', ADMIN_PIN);
    await page.click('#admin-login-btn');
    await page.waitForTimeout(1200);
    check(!(await visible(page, '#admin-login')), 'right PIN → login screen closes');
    check((await page.evaluate(() => window.members.length)) === 3, 'clients loaded after login');
    check(!!(await page.evaluate(() => localStorage.getItem('xnk_admin_token'))), 'admin token stored on this device');
    check(await visible(page, '#tabbar'), 'floating bottom bar visible on phone');
    check(!(await visible(page, '#sidebar')), 'sidebar hidden on phone');
    check((await page.textContent('#view-dashboard')).includes('Perlu perhatian'), 'dashboard shows "Perlu perhatian"');
    const revenueText = await page.evaluate(() => document.querySelector('#kpi-revenue-tile').textContent);
    check(revenueText.includes('Rp'), 'revenue KPI loaded');
    check(revenueText.includes('65% dari harga paket'), 'revenue KPI says it is 65% of the package price');
    await idleCheck(page, 'panel');
    await animCheck(page, 'panel Dashboard');   // new-booking dots: a GPU ring, four pulses, then still
    check(await page.evaluate(() => !document.getElementById('unread-badge').classList.contains('hide')), 'new-booking badge shown');
    await shot(page, 'admin-mobile-dashboard');

    await page.click('#client-booking-fab');
    await page.waitForTimeout(400);
    check(await visible(page, '#sheet-quick'), '"+" opens the quick-add sheet');
    await shot(page, 'admin-mobile-quick');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);

    await page.evaluate(() => window.navigate('clients'));
    await page.waitForTimeout(500);
    check((await page.evaluate(() => window.__xss)) === undefined, 'client name with <img onerror> is not executed');
    check((await page.textContent('#client-list')).includes('<img src=x'), 'client name is shown as plain text');
    // S7 / Fase AC: tanpa ubin dan tanpa kartu hitam ringkasan (angkanya di band), cari + urutkan satu baris, "Perlu perhatian" chip kedua,
    // klien pertama di layar pertama.
    const s7 = await page.evaluate(() => {
      const srch = document.querySelector('.cl-bar .input-search'), sort = document.getElementById('sort-client'), first = document.querySelector('#client-list .client-card');
      const a = srch.getBoundingClientRect(), b = sort.getBoundingClientRect(), f = first.getBoundingClientRect();
      const bar = document.getElementById('tabbar').getBoundingClientRect();
      const fl = document.getElementById('filter-client'), c = fl.getBoundingClientRect();
      const chips = Array.from(fl.options).map(o => o.value);
      return { tiles: document.querySelectorAll('#view-clients .stat-tile, #view-clients .client-tiles').length, inkCards: document.querySelectorAll('#view-clients .insight-hero, #view-clients .card-ink').length,
        sub: (document.getElementById('cl-sub') || {}).textContent || '', oneRow: Math.abs(c.top - b.top) < 4 && a.bottom <= c.top, chip2: chips[1], noChips: document.querySelectorAll('#view-clients .chip').length === 0, firstTop: Math.round(f.top), firstBottom: Math.round(f.bottom), barTop: Math.round(bar.top) };
    });
    check(s7.tiles === 0 && s7.inkCards === 0 && /\d+ klien/.test(s7.sub) && s7.oneRow && s7.chip2 === 'low' && s7.noChips && s7.firstBottom <= s7.barTop, 'Klien (phone): no summary tiles and no black summary card (numbers in the band), search on its own row, filter (a select, no chips) and sort in one row below, "Klien aktif" first and "Hampir habis" second, first client fully on the first screen ' + JSON.stringify(s7));
    const phoneList = await page.evaluate(() => {
      const l = document.querySelector('#client-list > .list'), cards = Array.from(document.querySelectorAll('#client-list .client-card:not(.muted-item)')), c = cards[0];
      const seen = n => cards.filter(x => (n = x.querySelector('.cc-next')) && n.getClientRects().length && n.scrollWidth <= n.clientWidth + 1).length;
      return { list: getComputedStyle(l).display + '/' + getComputedStyle(l).flexDirection, card: getComputedStyle(c).display, nextWhole: seen() === cards.length,
        meta: Array.from(document.querySelectorAll('#client-list .cc-meta')).filter(e => e.getClientRects().length).length,
        dashed: cards.filter(x => Array.from(x.querySelectorAll('*')).some(e => getComputedStyle(e).borderStyle === 'dashed')).length };
    });
    check(phoneList.list === 'flex/column' && phoneList.card === 'flex' && phoneList.nextWhole && phoneList.meta === 0 && phoneList.dashed === 0, 'phone: one-column list, the next session is never cut off, no desktop details, no stray dashed box (meter state class) ' + JSON.stringify(phoneList));
    await shot(page, 'admin-mobile-clients');
    await page.fill('#search-client', 'citra');
    await page.waitForTimeout(200);
    check((await page.locator('#client-list .client-card').count()) === 1, 'search narrows the client list');
    await page.fill('#search-client', '');
    await page.evaluate(() => window.filterClients());

    await page.evaluate(() => window.openProfile('PT-C'));
    await page.waitForTimeout(700);
    const box = await page.locator('#detail-panel').boundingBox();
    check(!!box && box.width >= MOBILE.width - 1, 'client detail opens full-screen on phone');
    // S9 / Fase AC: kepala = nama klien; satu kartu hitam pendek dengan empat aksi sebaris; tab terang rendah; kartu pertama Ringkasan di layar pertama.
    // Batas kartu 250 px (2026-11-25, pemilik): baris Paket + Perpanjang ikut di kartu.
    await page.waitForTimeout(400);
    const s9 = await page.evaluate(() => {
      const r = q => { const e = document.querySelector('#detail-body ' + q); return e ? e.getBoundingClientRect() : null; };
      const card = r('.cp-card'), tabs = r('.cp-tabs'), first = r('#cp-highlight .cp-next');
      const acts = Array.from(document.querySelectorAll('#detail-body .cp-acts .btn')).map(b => b.getBoundingClientRect());
      return card && tabs && first ? { card: Math.round(card.height), acts: acts.length, actsRow: new Set(acts.map(a => Math.round(a.top))).size === 1, actsTall: acts.every(a => a.height >= 44 && a.width >= 44),
        tab: Math.round(tabs.height), first: Math.round(first.top), over: document.scrollingElement.scrollWidth - innerWidth,
        renew: !!document.querySelector('#detail-body .cp-card #profile-renew'),
        name: document.getElementById('detail-title').textContent === (window.members.find(m => m.id === 'PT-C') || {}).name } : null;
    });
    check(!!s9 && s9.card <= 250 && s9.acts === 4 && s9.actsRow && s9.actsTall && s9.renew && s9.tab <= 52 && s9.first < 700 && s9.over <= 1 && s9.name,
      'client page (phone): head shows the name, one short black card with the four actions in one row (≥ 44 px) and the package row with Perpanjang, low light tabs, "Sesi berikutnya" on the first screen ' + JSON.stringify(s9));
    const phoneProf = await page.evaluate(() => ({
      tabs: document.querySelectorAll('#detail-body [data-cptab]').length,
      tabRows: new Set(Array.from(document.querySelectorAll('#detail-body [data-cptab]')).map(b => Math.round(b.getBoundingClientRect().top))).size,
      cols: Array.from(document.querySelectorAll('#detail-body .cp-col')).map(e => getComputedStyle(e).display),
      pad: parseFloat(getComputedStyle(document.getElementById('detail-body')).paddingBottom),
      ink: Array.from(document.querySelectorAll('#detail-body .card-ink, #detail-body .insight-hero')).filter(e => e.getClientRects().length && getComputedStyle(e).backgroundColor === getComputedStyle(document.querySelector('#detail-body .cp-card')).backgroundColor).length,
    }));
    check(phoneProf.tabs === 5 && phoneProf.tabRows === 1 && phoneProf.cols.length >= 2 && phoneProf.cols.every(d => d === 'contents') && phoneProf.pad >= 100 && phoneProf.ink === 1,
      'phone: the client page keeps the phone layout (five tabs on one row, one column, room for the tab bar, one black card only) ' + JSON.stringify(phoneProf));
    const detail = await page.textContent('#detail-panel');
    check(detail.includes('Citra') && !detail.includes('Kirim Link') && !detail.includes('Link Baru'), 'client detail shows the client, no member-link buttons');
    await shot(page, 'admin-mobile-client-detail');
    await page.evaluate(() => window.closeDetail());

    await page.evaluate(() => window.navigate('calendar'));
    await page.waitForTimeout(500);
    check(await visible(page, '#month-cal'), 'schedule shows the month calendar');
    check(!(await visible(page, '#sched-seg')), 'week view switch is desktop-only');
    await shot(page, 'admin-mobile-calendar');

    // Book from the "+" sheet: pick the client, save.
    await page.evaluate(() => window.openBookingSheet({}));
    await page.waitForTimeout(400);
    check(await visible(page, '#sch-member'), 'admin booking asks which client');
    await page.selectOption('#sch-member', 'PT-B');
    await page.fill('#edit-sch-date', inDays(4).slice(0, 10));
    await page.fill('#edit-sch-time', '09:00');
    await page.fill('#edit-sch-notes', 'Admin booking');
    await page.click('#form-edit-schedule button[type="submit"]');
    await page.waitForTimeout(600);
    const adminBooked = env.sheet('Schedules').rows.find(r => r[6] === 'Admin booking');
    check(!!adminBooked && adminBooked[1] === 'PT-B', 'admin booking saved for the chosen client');

    // Session survives a reload; a changed PIN logs every device out.
    const token = await page.evaluate(() => localStorage.getItem('xnk_admin_token'));
    const reload = await openPage(browser, env, '/Index', [], { xnk_admin_token: token });
    check(!(await visible(reload.page, '#admin-login')), 'reload with saved token → straight into the panel');
    env.props.ADMIN_PIN = '99999999';
    const revoked = await openPage(browser, env, '/Index', [], { xnk_admin_token: token });
    check(await visible(revoked.page, '#admin-login'), 'ADMIN_PIN changed → saved token rejected, login shown');
    check((await revoked.page.textContent('#admin-login-error')).includes('Sesi admin berakhir'), 'explains why the PIN is needed again');
    noErrors(errors.concat(reload.errors, revoked.errors));
    await context.close(); await reload.context.close(); await revoked.context.close();
  })().catch(sectionCrash);

  // ── Lanjut dari layar terakhir (T-3680) ──────────
  if (mine('Lanjut dari layar terakhir', 75)) await (async () => {
    const env = richEnv();
    env.props.FIN_ENABLED = 'true';
    const oldTok = env.call('_issueToken_', { r: 'admin', v: env.call('_adminPinVersion_'), exp: Date.now() + 5 * 86400000 });
    const reload = async (page, ageMs) => {
      await page.waitForTimeout(500);
      if (ageMs) {   // the leaving save runs first, then its time is moved back
        await page.evaluate(ms => { const back = () => { const s = JSON.parse(localStorage.getItem('xnk_lanjut')); if (Date.now() - s.at < 60000) { s.at -= ms; localStorage.setItem('xnk_lanjut', JSON.stringify(s)); } }; window.addEventListener('pagehide', back); document.addEventListener('visibilitychange', back); }, ageMs);
      }
      await page.reload();
      await page.waitForTimeout(2200);
    };
    const away = (page, ms) => page.evaluate(async n => {
      const set = v => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => v === 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); };
      const real = Date.now;
      set('hidden'); Date.now = () => real() + n; set('visible'); Date.now = real;
      await new Promise(r => setTimeout(r, 900));
    }, ms);
    const view = page => page.evaluate(() => window.currentView);
    const HOUR = 3600000;
    for (const [name, vp] of [['phone', MOBILE], ['desktop', DESKTOP]]) {
      const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: oldTok }, { viewport: vp, wait: 2500 });
      const p = await page.evaluate(() => JSON.parse(atob(localStorage.getItem('xnk_admin_token').split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))));
      check(p.exp - Date.now() > 85 * 86400000, name + ': opening the panel renews the login');
      await page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-A'); window.cpTab('progres'); window.cpPgSeg('ukuran'); });
      await reload(page);
      const st = await page.evaluate(() => ({ v: window.currentView, open: document.getElementById('detail-panel').classList.contains('open'), who: String(window.selectedMemberId),
        tab: (document.querySelector('#detail-body [data-cptab].active') || { getAttribute() {} }).getAttribute('data-cptab'), seg: (document.querySelector('#detail-body [data-cpseg].active') || { getAttribute() {} }).getAttribute('data-cpseg') }));
      check(st.v === 'clients' && st.open && st.who === 'PT-A' && st.tab === 'progres' && st.seg === 'ukuran', name + ': reopened within the hour = same client, tab and part ' + JSON.stringify(st));
      await shot(page, 'lanjut-klien-' + name);
      if (vp === MOBILE) {
        check(await page.evaluate(() => window.xnkBack()) === 1, 'back button: closes the client page first');
        await page.waitForTimeout(700);
        check(!(await visible(page, '#detail-panel.open')) && await view(page) === 'clients', 'back button: the list stays');
        await page.evaluate(() => window.xnkBack()); await page.waitForTimeout(700);
        check(await view(page) === 'dashboard' && await page.evaluate(() => window.xnkBack()) === 2, 'back button: then the Dashboard, where the app hides');
      }
      await page.evaluate(() => { window.closeDetail(); window.navigate('settings'); }); await page.waitForTimeout(900);
      await page.evaluate(() => window.settingsOpen('keamanan'));
      await reload(page); await page.waitForTimeout(900);
      check(await view(page) === 'settings' && (await page.textContent('#settings-pane-title')) === 'Keamanan', name + ': a Pengaturan section comes back');
      await page.evaluate(() => window.navigate('finance')); await page.waitForTimeout(1200);
      await page.evaluate(() => window.finTab('pays'));
      const finSec = () => page.evaluate(() => JSON.parse(localStorage.getItem('xnk_lanjut')).fin);
      await reload(page);
      await page.evaluate(() => document.body.click()); await page.waitForTimeout(900);
      check(await view(page) === 'finance' && await finSec() === 'pays', name + ': a Keuangan section comes back');
      await page.evaluate(() => { window.navigate('calendar'); window.openScheduleDetail('SCH-T2'); });
      await reload(page);
      check(await view(page) === 'calendar' && await page.evaluate(() => window.selectedScheduleDetailId) === 'SCH-T2', name + ': an open session comes back');
      await reload(page, HOUR + 1000);
      check(await view(page) === 'dashboard' && !(await visible(page, '#detail-panel.open')), name + ': after more than an hour = Dashboard');
      await page.evaluate(() => window.navigate('clients'));
      await away(page, HOUR - 60000);
      check(await view(page) === 'clients', name + ': app still alive, back within the hour: nothing moves');
      await page.evaluate(() => window.openAddMemberModal()); await page.waitForTimeout(500);
      await away(page, HOUR + 1000);
      check(await view(page) === 'clients' && await visible(page, '#modal-add-member'), name + ': an open form stays after an hour');
      await page.evaluate(() => window.closeModal()); await page.waitForTimeout(600);
      await away(page, HOUR + 1000);
      check(await view(page) === 'dashboard', name + ': any other screen goes to the Dashboard after an hour');
      await page.evaluate(() => { window.navigate('clients'); window.wlStart({ mode: 'admin', memberId: 'PT-A', hari: '', fresh: true }); }); await page.waitForTimeout(1500);
      await away(page, HOUR + 1000);
      check(await visible(page, '#wl-screen'), name + ': a running workout stays after an hour');
      await reload(page);
      check(await visible(page, '#wl-screen'), name + ': a running workout reopens after the app was closed');
      await page.evaluate(() => window.wlDiscard(true)); await page.waitForTimeout(500);
      noErrors(errors);
      await context.close();
    }
    const memberTok = env.memberToken(KEY_A);
    const pub = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: memberTok }, { viewport: MOBILE, wait: 2500 });
    await pub.page.evaluate(() => { window.navigate('public-progress'); window.setPgSeg('ukuran'); });
    const seg = await pub.page.evaluate(() => (document.querySelector('#pg-seg .active') || { getAttribute() {} }).getAttribute('data-pgseg'));
    await reload(pub.page);
    check(await view(pub.page) === 'public-progress' && await pub.page.evaluate(() => (document.querySelector('#pg-seg .active') || { getAttribute() {} }).getAttribute('data-pgseg')) === seg, 'client: Progres comes back with its part (' + seg + ')');
    await shot(pub.page, 'lanjut-portal');
    check(await pub.page.evaluate(() => window.xnkBack()) === 1, 'client: back goes one step back'); await pub.page.waitForTimeout(700);
    check(await view(pub.page) === 'public-more', 'client: Progres goes back to Saya');
    await pub.page.evaluate(() => window.xnkBack()); await pub.page.waitForTimeout(700);
    check(await view(pub.page) === 'public-dashboard' && await pub.page.evaluate(() => window.xnkBack()) === 2, 'client: Hari ini is the last step');
    await pub.page.evaluate(() => window.navigate('public-pack'));
    await reload(pub.page, HOUR + 1000);
    check(await view(pub.page) === 'public-dashboard', 'client: after more than an hour = Hari ini');
    noErrors(pub.errors);
    await pub.context.close();
    const none = await openPage(browser, env, '/Index', [], null, { viewport: MOBILE, wait: 1500 });
    check(await none.page.evaluate(() => window.xnkBack()) === 0, 'not logged in: the back button keeps its usual meaning');
    await none.context.close();
  })().catch(sectionCrash);

  // ── Buka tanpa menunggu (2026-11-28): layar yang sering dibuka tidak memanggil server lagi ──────────
  if (mine('Buka tanpa menunggu (panggilan server saat dibuka lagi)', 20)) await (async () => {
    const env = richEnv();
    const adminTok = env.adminToken(), memberTok = env.memberToken(KEY_A);
    const calls = [];
    const since = (mark, fn) => calls.slice(mark).filter(x => x === fn).length;
    const adm = await openPage(browser, env, '/Index', calls, { xnk_admin_token: adminTok }, { viewport: MOBILE, wait: 2500 });
    const page = adm.page;
    await page.evaluate(() => window.navigate('settings'));
    await page.waitForTimeout(1200);
    let m = calls.length;
    await page.evaluate(() => window.settingsOpen('paket'));
    await page.waitForTimeout(900);
    check(since(m, 'getPriceListAdmin') === 0 && await page.locator('#pkg-list .pkg-row').count() > 0, 'Paket & Harga shows the prefetched packages with no new call');
    m = calls.length;
    await page.evaluate(() => window.settingsOpen('pengingat'));
    await page.waitForTimeout(1200);
    check(since(m, 'previewReminderText') === 0, 'Pengingat opens with no previewReminderText call (was one per reminder type)');
    const pv = await page.$$eval('#settings-body .wa-bubble', els => els.map(e => e.textContent.trim()));
    check(pv.length >= 10 && pv.every(t => t && t !== '…'), 'every reminder preview is filled at once (' + pv.length + ')');
    const tplWas = await page.evaluate(() => document.getElementById('set-job-sesi-besok-tpl').value);
    await page.evaluate(() => { const el = document.getElementById('set-job-sesi-besok-tpl'); el.value = 'Halo {nama}, jam {jam}.'; el.dispatchEvent(new Event('input', { bubbles: true })); });   // di dalam lipatan tertutup
    await page.waitForTimeout(1200);
    check((await page.textContent('#pv-sesi-besok')).includes('jam 07:00'), 'a newly typed template is still previewed by the server');
    await page.evaluate(v => { const el = document.getElementById('set-job-sesi-besok-tpl'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, tplWas);   // isian kembali seperti semula: bagian lain bisa dibuka tanpa "Buang perubahan?"
    await page.evaluate(() => window.settingsOpen('latihan'));
    await page.waitForTimeout(1500);
    m = calls.length;
    await page.evaluate(() => window.settingsOpen('latihan'));
    await page.waitForTimeout(900);
    check(since(m, 'getGymCatalog') + since(m, 'getManualExercises') === 0 && await page.locator('#gym-cat .li-sub:has-text("Memuat")').count() === 0, 'Latihan & Alat opened again: drawn from memory, no call');
    await page.evaluate(() => window.navigate('dashboard'));
    await page.evaluate(() => window.openHoursPage());
    await page.waitForTimeout(1200);
    m = calls.length;
    await page.evaluate(() => { window.closeDetail(); window.openHoursPage(); });
    check(await visible(page, '#detail-panel.open') && (await page.textContent('#detail-body')).includes('Jam kerja'), 'Jam kerja & cuti opened again shows at once');
    await page.waitForTimeout(800);
    check(since(m, 'getCoachAvailability') === 0, 'Jam kerja & cuti opened again within a minute makes no call');
    await page.evaluate(() => window.closeDetail());
    await page.evaluate(() => window.openProgramEditor('PT-A'));
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(500);
    m = calls.length;
    await page.evaluate(() => window.openProgramEditor('PT-A'));
    await page.waitForTimeout(800);
    check(since(m, 'getProgramTemplates') === 0, 'program editor opened again makes no getProgramTemplates call');
    noErrors(adm.errors);
    await adm.context.close();

    const pcalls = [];
    const pub = await openPage(browser, env, '/Index?view=public', pcalls, { xnk_member_token: memberTok }, { viewport: MOBILE, wait: 2000 });
    const cid = await pub.page.evaluate(() => String((window.coaches[0] || {}).id || ''));
    await pub.page.evaluate(id => window.openCoachSheet(id), cid);
    check(!(await pub.page.textContent('#coach-sheet-body')).includes('Memuat profil'), 'coach profile draws at once from the coach list (no "Memuat profil…")');
    await pub.page.waitForTimeout(1200);
    await pub.page.evaluate(() => window.closeModal());
    await pub.page.waitForTimeout(500);
    const pm = pcalls.length;
    await pub.page.evaluate(id => window.openCoachSheet(id), cid);
    await pub.page.waitForTimeout(800);
    check(pcalls.slice(pm).filter(x => x === 'getMyCoach').length === 0 && (await pub.page.textContent('#coach-sheet-body')).length > 20, 'coach profile opened again within 5 minutes makes no call');
    noErrors(pub.errors);
    await pub.context.close();
  })().catch(sectionCrash);

  // ── Fase AD (T-2403): tombol ? di tiap ukuran tubuh → lembar cara mengukur, kembali ke form ───────
  if (mine('Cara ukur (portal + assessment coach)', 13)) await (async () => {
    const env = richEnv();
    const adminTok = env.adminToken(), memberTok = env.memberToken(KEY_A);
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const pub = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: memberTok }, { viewport: vp, wait: 1500 });
      const page = pub.page;
      await page.evaluate(() => window.pgOpenEntry('member'));
      await page.waitForTimeout(500);
      const keys = await page.$$eval('#sheet-progress .help-btn[onclick*="ukurOpen"]', bs => bs.map(b => (b.getAttribute('onclick').match(/'([^']+)'/) || [])[1]));
      check(keys.length === 9 && ['berat', 'pinggang', 'pinggul', 'pahaKiri'].every(k => keys.includes(k)), 'portal ' + label + ': every measure (9, Pinggul included) has a ? button');
      check(await page.locator('#pg-more #pg-pinggul').count() === 1, 'portal ' + label + ': Pinggul input is in the entry sheet (under "Lingkar badan lainnya")');
      const box = await page.locator('#sheet-progress .help-btn').first().boundingBox();
      check(box && box.width >= 44 && box.height >= 44, 'portal ' + label + ': ? button is a 44 px touch target');
      await page.fill('#pg-pinggang', '81');
      await page.click('#sheet-progress .help-btn[onclick*="pinggang"]');
      await page.waitForTimeout(700);
      check(await visible(page, '#sheet-ukur') && (await page.textContent('#uk-title')).includes('pinggang'), 'portal ' + label + ': the guide opens on the tapped measure');
      check(await page.locator('#uk-body .uk-svg .ukl').count() === 1, 'portal ' + label + ': the figure shows one tape line');
      check((await page.textContent('#uk-body')).includes('tulang rusuk paling bawah'), 'portal ' + label + ': waist steps follow the WHO protocol');
      await page.click('#uk-body .uk-chips button:has-text("Berat")');
      check(await page.locator('#uk-body .uk-svg').count() === 0 && (await page.textContent('#uk-title')).includes('berat'), 'portal ' + label + ': Berat shows the scale rules, no tape line');
      check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'portal ' + label + ': guide causes no sideways scroll');
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(600);
      check(await visible(page, '#sheet-progress') && (await page.inputValue('#pg-pinggang')) === '81', 'portal ' + label + ': closing the guide returns to the entry sheet with the typed value');
      noErrors(pub.errors);
      await pub.context.close();
    }
    const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: MOBILE, wait: 1500 });
    await adm.page.evaluate(() => window.openAssessment('PT-A'));
    await adm.page.waitForTimeout(500);
    check(await adm.page.locator('#modal-care-assess .help-btn').count() === 9 && await visible(adm.page, '#as-pinggul'), 'assessment: 9 ? buttons and Pinggul with the other measures');
    await adm.page.click('#modal-care-assess .help-btn[onclick*="pahaKiri"]');
    await adm.page.waitForTimeout(700);
    check((await adm.page.textContent('#uk-title')).includes('paha kiri') && (await adm.page.textContent('#uk-body')).includes('Ukur sisi kiri'), 'assessment: left thigh guide names the side');
    await adm.page.evaluate(() => window.closeModal());
    await adm.page.waitForTimeout(600);
    check(await visible(adm.page, '#modal-care-assess'), 'assessment: closing the guide returns to the assessment');
    noErrors(adm.errors);
    await adm.context.close();
  })().catch(sectionCrash);

  // ── Fase AI Rilis 2a (T-2908): video gerakan milik kita — diputar hanya saat terlihat, berhenti saat ditutup ───────
  if (mine('Video gerakan (pustaka v5)', 37)) await (async () => {
    const env = richEnv();
    const ROOTX = path.join(__dirname, '..', '..', '..');
    const lib = { v: 5, base: 'data:image/gif;base64,', credit: 'test', pm: {}, pa: {}, items: [
      { id: '0739', n: 'Leg Press (Machine)', r: 'sled 45 leg press', o: 'Leg Press (45°)', b: 'upper legs', q: 'sled machine', t: 'glutes', g: 'R0lGODlhAQABAAAAACw=', v: '0739', p: 'leg-press', m: [['quads', 'glutes'], ['adductors']] },
      { id: '7744', n: 'Face Pull', r: 'face pull', b: 'shoulders', q: 'cable', t: 'delts', v: '7744', p: 'rear-delt', m: [['delts'], ['upper back']] }] };
    const routeLib = async page => {
      await page.route('https://xnk.my.id/exercises/exercises.min.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(lib) }));
      await page.route('https://xnk.my.id/exercises/howto.min.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ '0739': ['Sit in the machine.', 'Push the platform away.'], '7744': ['Pull the rope to your face.'] }) }));
      await page.route(/https:\/\/xnk\.my\.id\/exercises\/media\/\w+\.(mp4|jpg)$/, r => {
        const f = path.join(ROOTX, 'exercises', 'media', r.request().url().split('/').pop());
        return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: /mp4$/.test(f) ? 'video/mp4' : 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' });
      });
    };
    const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: MOBILE, wait: 1500 });
    const page = adm.page;
    await routeLib(page);
    await page.evaluate(() => window.exView('0739'));
    await page.waitForTimeout(1500);
    check(await visible(page, '#sheet-gerak') && await page.locator('#gerak-body video.ex-vid').count() === 1, 'exercise sheet: our own video for a Hevy item');
    check(await page.evaluate(() => { const v = document.querySelector('#gerak-body video.ex-vid'); return !!v && !v.paused && v.muted && v.loop && v.currentTime > 0; }), 'video plays muted and looping while the sheet is open');
    check(/Push the platform away/.test(await page.textContent('#gerak-body')), 'steps load when the sheet opens');
    check(!/test/.test(await page.textContent('#gerak-body .ex-credit').catch(() => '')), 'no dataset credit under our own video');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(900);
    check(await page.evaluate(() => { const v = document.querySelector('#gerak-body video.ex-vid'); return !v || v.paused; }), 'video stops when the sheet closes');
    // Thumbnail in a list: a still poster, never a video.
    const th = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = window.exThumbBtn({ exId: '7744', n: 'Face Pull' }, 'wl-thumb', window.exItem('7744')); return d.innerHTML; });
    check(/media\/7744\.jpg/.test(th) && !/<video/.test(th), 'list thumbnail is the poster image');
    // Reduced motion: no autoplay, a play button.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => window.exView('7744'));
    await page.waitForTimeout(900);
    check(await page.locator('#gerak-body .ex-play').count() === 1 && await page.evaluate(() => document.querySelector('#gerak-body video.ex-vid').paused), 'reduced motion: video waits for the play button');
    await page.click('#gerak-body .ex-play');
    await page.waitForTimeout(700);
    check(await page.evaluate(() => !document.querySelector('#gerak-body video.ex-vid').paused), 'play button starts the video');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(600);
    // Video unreachable (offline): falls back to the GIF / poster image.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.route(/media\/0739\.mp4$/, r => r.abort());
    await page.evaluate(() => window.exView('0739'));
    await page.waitForTimeout(1200);
    check(await page.locator('#gerak-body video').count() === 0 && await page.locator('#gerak-body .ex-big img').count() === 1, 'no video signal: the sheet shows the still image instead');
    await page.evaluate(() => window.closeModal());
    noErrors(adm.errors.filter(e => !/0739\.mp4|ERR_FAILED/.test(e)));
    await adm.context.close();
  })().catch(sectionCrash);

  // ── Fase AH (T-2807): kunci fitur klien — portal (abu + gembok, lembar, tanpa scroll samping) dan panel (kartu, paket, saklar) ───────
  if (mine('Kunci klien (portal + panel)', 52)) await (async () => {
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const env = richEnv();
      env.props.CLIENT_LOCK_ENABLED = 'true';
      const adminTok = env.adminToken(), memberTok = env.memberToken(KEY_A);
      env.call('setMemberLocks', adminTok, 'PT-A', ['makan', 'latihan']);
      const pub = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: memberTok }, { viewport: vp, wait: 2000 });
      const pg = pub.page;
      const nav = vp === MOBILE ? '#tabbar .tab' : '#side-nav .nav-item';
      check(await pg.locator(nav + '[data-view="public-program"].is-locked .lk-badge').count() === 1, 'portal ' + label + ': Latihan is greyed with a lock');
      check(await pg.locator(nav + '[data-view="public-food"].is-locked .lk-badge').count() === 1, 'portal ' + label + ': Makan is greyed with a lock');
      check(await pg.locator(nav + '[data-view="public-progress"].is-locked').count() === 0 && await pg.locator(nav + '[data-view="public-dashboard"].is-locked').count() === 0, 'portal ' + label + ': Hari ini and Progres stay open');
      const before = await pg.evaluate(() => window.currentView);
      await pg.click(nav + '[data-view="public-food"]');
      await pg.waitForTimeout(500);
      check(await visible(pg, '#sheet-lock') && (await pg.textContent('#lk-title')).includes('Makan dikunci'), 'portal ' + label + ': tapping a locked tab opens the lock sheet');
      check((await pg.evaluate(() => window.currentView)) === before, 'portal ' + label + ': the page does not change');
      check(await pg.locator('#lk-body button:has-text("Hubungi coach")').count() === 1, 'portal ' + label + ': sheet has the WhatsApp button to the coach');
      check(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'portal ' + label + ': no sideways scroll');
      await pg.evaluate(() => window.closeModal());
      await pg.waitForFunction(() => document.getElementById('sheet-layer').classList.contains('hide'), null, { timeout: 10000 });   // really closed, also on a busy machine
      await pg.waitForTimeout(500);
      await pg.evaluate(() => window.lockNote({ code: 'locked', lockKey: 'latihan' }, 'logMyWorkout'));   // jawaban server "locked" membuka lembar yang sama
      await pg.waitForTimeout(500);
      check(await visible(pg, '#sheet-lock') && (await pg.textContent('#lk-title')).includes('Latihan dikunci'), 'portal ' + label + ': a server "locked" answer opens the same sheet');
      noErrors(pub.errors);
      await pub.context.close();
      // saklar mati: tidak ada yang berubah
      env.props.CLIENT_LOCK_ENABLED = 'false';
      const off = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: memberTok }, { viewport: vp, wait: 2000 });
      check(await off.page.locator('.is-locked, .lk-badge').count() === 0, 'portal ' + label + ': switch off = nothing greyed');
      noErrors(off.errors);
      await off.context.close();
    }
    // T-2809: a client with locks must not keep the screen busy when nobody touches it (the observer of part 28 only works for locked clients).
    for (const [kind, vp, label] of [['kunci', MOBILE, 'phone'], ['habis', MOBILE, 'phone'], ['kunci', DESKTOP, 'desktop']]) {
      const env = richEnv();
      env.props.CLIENT_LOCK_ENABLED = 'true';
      const adminTok = env.adminToken();
      let tok;
      if (kind === 'kunci') { env.call('setMemberLocks', adminTok, 'PT-A', ['makan', 'latihan']); tok = env.memberToken(KEY_A); }
      else {
        env.call('addMember', adminTok, { name: 'Klien Habis', phone: '6281299990002', goal: 'x', packageId: '', totalSessions: 2, usedSessions: 2 });
        tok = env.call('memberLoginByPhone', '6281299990002').token;
      }
      const pub = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: tok }, { viewport: vp, wait: 2200 });
      const pg = pub.page;
      if (kind === 'habis') check(await pg.locator('#lk-expired').count() === 1, 'portal ' + label + ': expired client sees the "Paket habis" card');
      else check(await pg.locator('.is-locked .lk-badge, .lk-badge').count() >= 1, 'portal ' + label + ': locked client has lock badges');
      await idleCheck(pg, 'portal ' + (kind === 'habis' ? 'expired' : 'locked') + ' ' + label);
      await animCheck(pg, 'portal ' + (kind === 'habis' ? 'expired' : 'locked') + ' ' + label + ' Hari ini');
      noErrors(pub.errors);
      await pub.context.close();
    }
    {
      const env = richEnv();
      env.props.CLIENT_LOCK_ENABLED = 'true';
      const adminTok = env.adminToken();
      env.call('setMemberLocks', adminTok, 'PT-A', ['makan']);
      const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: MOBILE, wait: 1800 });
      const page = adm.page;
      await page.evaluate(() => window.openProfile('PT-A'));
      await page.waitForTimeout(800);
      await page.evaluate(() => window.cpTab('data'));
      await page.waitForTimeout(500);
      check(await visible(page, '#profile-lock-wrap') && await page.locator('#profile-lock-list input[data-lock]').count() === 5, 'panel: client Data tab has the "Fitur klien" card with five switches');
      check(await page.locator('#profile-lock-list input[data-lock="makan"]:not(:checked)').count() === 1 && await page.locator('#profile-lock-list input[data-lock="latihan"]:checked').count() === 1, 'panel: on = the client has the feature (Makan is locked, Latihan open)');
      await page.evaluate(() => document.querySelector('#profile-lock-list input[data-lock="latihan"]').click());   // the card sits under the tab bar: click the input itself
      await page.waitForTimeout(1500);
      check(String((env.memberRow('PT-A') || [])[48]) === 'makan,latihan', 'panel: turning a feature off saves the lock on the server');
      await page.evaluate(() => window.cpMore('PT-A'));
      await page.waitForTimeout(400);
      check(await visible(page, '#cpm-body .cpm-row:has-text("Fitur klien")'), 'panel: the client menu has a "Fitur klien" row');
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(400);
      await page.evaluate(() => { window.closeDetail && window.closeDetail(); window.navigate('settings'); });
      await page.waitForTimeout(800);
      await page.evaluate(() => window.settingsOpen('paket'));
      await page.waitForTimeout(800);
      await page.evaluate(() => window.pkgEdit('P1'));
      await page.waitForTimeout(600);
      await page.click('#pkg-fold-more');
      check(await visible(page, '#pkg-lock-group') && await page.locator('#pkg-lock-list input[data-pkglock]').count() === 5 && (await page.textContent('#pkg-lock-group')).includes('Fitur untuk klien baru'), 'panel: package sheet has "Fitur untuk klien baru" with five switches');
      check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'panel: no sideways scroll');
      noErrors(adm.errors);
      await adm.context.close();
      // saklar mati: kartu dan kelompok tersembunyi
      env.props.CLIENT_LOCK_ENABLED = 'false';
      const adm2 = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: MOBILE, wait: 1800 });
      await adm2.page.evaluate(() => window.openProfile('PT-A'));
      await adm2.page.waitForTimeout(800);
      await adm2.page.evaluate(() => window.cpTab('data'));
      await adm2.page.waitForTimeout(500);
      check(await adm2.page.locator('#profile-lock-wrap').count() === 0, 'panel: switch off = no "Fitur klien" card');
      noErrors(adm2.errors);
      await adm2.context.close();
    }
  })().catch(sectionCrash);

  // ── Fase AD1 (T-2408, T-2411): klien ditahan — panel (lembar, pil, filter, pita, akhiri) dan portal (ajukan, kartu) ───────
  if (mine('Google Kalender', 45)) await (async () => {
    const LINKED = { ready: true, linked: true, lost: false, out: true, busy: true, canOut: true, canBusy: true, outAt: new Date().toISOString(), busyAt: new Date().toISOString() };
    for (const [vp, label, scheme] of [[MOBILE, 'phone', 'light'], [MOBILE, 'phone-dark', 'dark'], [DESKTOP, 'desktop', 'light'], [DESKTOP, 'desktop-dark', 'dark']]) {
      const env = seededEnv(), full = /^(phone|desktop)$/.test(label);
      let st = { ready: true, linked: false };
      env.__engine = (fn, d) => {   // the worker's answers (adapters/kalender.js), which the server code does not know
        if (fn === 'startCalendarSync') return { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=' + 'a'.repeat(64) };
        if (fn === 'setCalendarSync') st = Object.assign({}, st, { out: d.out, busy: d.busy });
        if (fn === 'stopCalendarSync') st = { ready: true, linked: false, wiped: true };
        return /CalendarSync$/.test(fn) ? st : d;
      };
      const open = () => openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: vp, colorScheme: scheme, wait: 1500 });
      const hours = async page => { await page.evaluate(() => { window.navigate('coaches'); window.openHoursPage(); }); await page.waitForTimeout(900); };
      let o = await open(), page = o.page;
      if (full) {
        await hours(page);
        check(!(await visible(page, '#gk-card')) && !(await page.textContent('#detail-body')).includes('Google'), label + ': switched off, nothing new is shown');
      }
      noErrors(o.errors); await o.context.close();
      env.props.GCAL_ENABLED = 'true';
      o = await open(); page = o.page;
      await hours(page);
      check((await page.textContent('#gk-card')).includes('Belum tersambung'), label + ': not connected yet');
      await page.locator('#gk-card').scrollIntoViewIfNeeded();
      await shot(page, 'gkal-1-belum-' + label);
      await page.click('#gk-go');
      await page.waitForSelector('#gk-open', { timeout: 5000 });
      await page.waitForTimeout(500);
      const a = await page.locator('#gk-open').evaluate(el => [el.target, el.href]);
      check(a[0] === '_blank' && a[1].startsWith('https://accounts.google.com/'), label + ': Google opens outside the app');
      await shot(page, 'gkal-2-lembar-' + label);
      // Back from the browser with permission given.
      await page.evaluate(() => window.gkOpened());
      st = LINKED;
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.waitForTimeout(1200);
      check(!(await visible(page, '#sheet-gk')) && await page.isChecked('#gk-out') && await page.isChecked('#gk-busy'), label + ': the card notices the connection by itself');
      await page.locator('#gk-card').scrollIntoViewIfNeeded();
      await page.waitForTimeout(2500);
      await shot(page, 'gkal-3-tersambung-' + label);
      if (full) {
        await page.click('#gk-card .help-btn'); await page.waitForTimeout(200);
        check(await visible(page, '#gk-tip'), label + ': the explanation is behind the ?');
        await shot(page, 'gkal-4-tanya-' + label);
        await page.click('#gk-card label.toggle:has(#gk-busy)');
        await page.waitForTimeout(900);
        check(st.busy === false && st.out === true && !(await page.isChecked('#gk-busy')), label + ': one direction can be switched off');
        st = Object.assign({}, LINKED, { lost: true, out: false, busy: false });
        await page.evaluate(() => window.gkLoad(true)); await page.waitForTimeout(700);
        check((await page.textContent('#gk-card')).includes('Sambungkan lagi'), label + ': withdrawn permission asks to connect again');
        await shot(page, 'gkal-5-dicabut-' + label);
        st = LINKED;
        await page.evaluate(() => window.gkLoad(true)); await page.waitForTimeout(700);
        await page.click('#gk-stop'); await page.waitForTimeout(600);
        await shot(page, 'gkal-6-putuskan-' + label);
        await page.click('#gk-wipe'); await page.waitForTimeout(900);
        check((await page.textContent('#gk-card')).includes('Belum tersambung') && !(await visible(page, '#sheet-gk')), label + ': disconnect');
        const w = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        check(w <= 0, label + ': no sideways scroll');
      }
      noErrors(o.errors); await o.context.close();
    }
  })().catch(sectionCrash);
  if (mine('Ganti coach (portal + Dashboard pemilik)', 48)) await (async () => {
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const env = seededEnv();
      env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman'],
        ['C-1', 'Rizky', '6281112223334', 'Strength', '', 'Bio', '3 Tahun'], ['C-2', 'Dina', '6281112223335', 'Cardio', '', 'Bio', '2 Tahun']]);
      const md = id => env.sheet('MemberData').rows.find(r => r[0] === id);
      md('PT-A')[10] = 'C-1'; md('PT-A')[11] = 'Rizky'; md('PT-B')[10] = '';
      const book = async page => {
        const next = page.locator('#bk-next');
        const nextMonth = async () => { if (!(await page.locator('#bk-screen .bk-day:not(.off):not(.today)').count())) await page.click('#bk-screen [aria-label="Bulan berikutnya"]'); };
        await nextMonth();
        await page.locator('#bk-screen .bk-day:not(.off):not(.today)').first().click();
        if (vp === MOBILE) await next.click();
        await page.locator('#bk-screen .bk-slot:not(.off)').first().click();
        if (vp === MOBILE) await next.click();
        await next.click();
        await page.waitForTimeout(1500);
      };
      const sess = id => env.sheet('Schedules').rows.filter(r => r[1] === id);
      const pub = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_A) }, { viewport: vp, wait: 1800 });
      let page = pub.page;
      await page.evaluate(() => window.navigate('calendar'));
      await page.waitForTimeout(700);
      check(await visible(page, '#view-calendar .gc-row') && !(await visible(page, '#calendar-coach-filter')) && (await page.textContent('#view-calendar .gc-row')).includes('Rizky'), 'portal ' + label + ': Jadwal shows the own coach');
      // Jam coach lain bisa dilihat; mengetuk jamnya = permintaan, bukan booking.
      await page.evaluate(() => { const d = new Date(Date.now() + 2 * 864e5); window.selectDate(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')); });
      await page.selectOption('#gc-look', 'C-2');
      await page.waitForTimeout(700);
      check(await visible(page, '.gc-hint') && (await page.locator('#day-panel .slot-grid .slot:not([disabled])').count()) > 0, 'portal ' + label + ': another coach\'s free hours are shown');
      await shot(page, 'ganti-coach-lihat-' + label);
      const n0 = sess('PT-A').length;
      await page.locator('#day-panel .slot-grid .slot:not([disabled])').first().click();
      await page.waitForTimeout(700);
      check(await visible(page, '#sheet-gcoach') && !(await visible(page, '#bk-screen')) && sess('PT-A').length === n0, 'portal ' + label + ': tapping such an hour opens the request, nothing is booked');
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(500);
      await page.evaluate(() => window.bkOpen());
      await page.waitForTimeout(700);
      check(!(await page.textContent('#bk-screen')).includes('Dina') && (await visible(page, '#bk-screen .gc-row')), 'portal ' + label + ': booking offers only the own coach');
      const before = sess('PT-A').length;
      await book(page);
      const mine = sess('PT-A');
      check(mine.length === before + 1 && mine[mine.length - 1][8] === 'C-1', 'portal ' + label + ': the booking lands on the own coach');
      await page.evaluate(() => { if (document.querySelector('#sheet-layer > .sheet:not(.hide)')) window.closeModal(); });
      await page.waitForTimeout(500);
      await page.evaluate(() => window.openRenewSheet());
      await page.waitForTimeout(500);
      await page.evaluate(() => window.bpGo('orang'));
      await page.waitForTimeout(200);
      check((await page.locator('#renew-body .bp-who').count()) === 2 && (await page.getAttribute('#renew-body .bp-who[aria-pressed="true"]', 'data-id')) === 'C-1', 'portal ' + label + ': renewal offers every coach, the own one picked');
      await shot(page, 'ganti-coach-perpanjang-' + label);
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(500);
      await page.evaluate(() => window.openCoachSheet('C-2'));
      await page.waitForTimeout(900);
      check(!/Booking/.test(await page.textContent('#coach-sheet-body .ch-acts')), 'portal ' + label + ': another coach\'s profile has no Booking button');
      await page.click('#coach-sheet-body .ch-acts button:has-text("Minta ganti")');
      await page.waitForTimeout(900);
      check(await visible(page, '#sheet-gcoach') && (await page.locator('#gc-list .bk-opt.on').count()) === 1, 'portal ' + label + ': "Minta ganti" opens the request with that coach picked');
      check(await page.evaluate(() => [...document.querySelectorAll('#sheet-gcoach button')].filter(b => b.offsetParent).every(b => b.offsetHeight >= (matchMedia('(pointer: fine)').matches ? 28 : 44))), 'portal ' + label + ': touch targets');
      await page.fill('#gc-why', 'Jam lebih cocok');
      await page.click('#gc-send');
      await page.waitForTimeout(1200);
      const rq = () => (env.sheet('CoachRequests') ? env.sheet('CoachRequests').rows.slice(1) : []);
      check(rq().length === 1 && rq()[0][3] === 'C-2' && rq()[0][5] === 'minta' && md('PT-A')[10] === 'C-1', 'portal ' + label + ': the request is saved, the coach has not changed');
      await page.evaluate(() => window.navigate('calendar'));
      await page.waitForTimeout(500);
      check((await page.textContent('#view-calendar .gc-row')).includes('menunggu'), 'portal ' + label + ': the row says the request is waiting');
      await page.click('#view-calendar .gc-row');
      await page.waitForTimeout(500);
      check(await visible(page, '#gc-cancel') && !(await visible(page, '#gc-send')), 'portal ' + label + ': only one request at a time');
      check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'portal ' + label + ': no sideways scroll');
      noErrors(pub.errors);
      await pub.context.close();

      const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: vp, wait: 1800 });
      page = adm.page;
      check(await visible(page, '#gcreq-card') && (await page.textContent('#gcreq-card')).includes('Rizky → Dina') && (await page.textContent('#gcreq-card')).includes('Jam lebih cocok'), 'panel ' + label + ': Dashboard shows the request');
      check(!(await page.evaluate(() => localStorage.getItem('xnk_admin_cache') || '')).includes('Jam lebih cocok'), 'panel ' + label + ': the reason is not kept on the device');
      await shot(page, 'ganti-coach-panel-' + label);
      await page.evaluate(() => { window.renewals = [{ id: 'REN-X', memberId: 'PT-A', name: 'Klien A', packageName: 'Paket', harga: 1000, status: 'menunggu', coachId: 'C-2', createdAt: new Date().toISOString() }]; window.renderDashboard(); });
      check((await page.textContent('#renewals-card')).includes('Rizky → Dina'), 'panel ' + label + ': a renewal that changes the coach says so');
      await page.click('#gcreq-card .btn-primary');
      await page.waitForTimeout(600);
      check((await page.textContent('#sheet-mcoach .bk-opt.on, #sheet-mcoach [aria-checked="true"]')).includes('Dina'), 'panel ' + label + ': Setujui opens Pindah coach with the asked coach picked');
      await page.click('#sheet-mcoach .btn-primary:visible');
      await page.waitForTimeout(1500);
      check(md('PT-A')[10] === 'C-2' && rq()[0][5] === 'ok' && !(await visible(page, '#gcreq-card')), 'panel ' + label + ': saved, request closed, card gone');
      noErrors(adm.errors);
      await adm.context.close();

      // Klien tanpa coach: memilih sekali saat booking pertama, sesudah itu tetap.
      const nw = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_B) }, { viewport: vp, wait: 1800 });
      page = nw.page;
      await page.evaluate(() => window.bkOpen());
      await page.waitForTimeout(600);
      await page.click('#bk-screen [data-id="C-2"]');
      if (vp === MOBILE) await page.click('#bk-next');
      await page.waitForTimeout(600);
      await book(page);
      check(md('PT-B')[10] === 'C-2' && (await page.evaluate(() => window.gcOwn())) === 'C-2', 'portal ' + label + ': the first booking sets the coach');
      noErrors(nw.errors);
      await nw.context.close();
    }
  })().catch(sectionCrash);

  if (mine('Dietisien dan asesmen gizi (pemilik, klien, dietisien)', 112)) await (async () => {
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const env = seededEnv();
      env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman'], ['C-1', 'Rizky', '6281112223334', 'Strength', '', 'Bio', '3 Tahun']]);
      const wait = (page, ms) => page.waitForTimeout(ms || 700);
      const fits = async (page, what) => {
        const o = await page.evaluate(() => { const b = document.querySelector('#sheet-layer .sheet:not(.hide) .sheet-body'); return [document.documentElement.scrollWidth - innerWidth, b ? b.scrollWidth - b.clientWidth : 0]; });
        check(o[0] <= 0 && o[1] <= 0, label + ': ' + what + ' has no sideways scroll');
      };
      const step = async (page, i) => { await page.locator('.ag-steps button').nth(i).click(); await wait(page, 200); };
      const admin = () => openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: vp, wait: 1500 });

      // Mati (bawaan): tidak ada yang berubah di panel.
      let o = await admin(), page = o.page;
      await page.evaluate(() => { window.navigate('coaches'); window.coachTab('coach'); });
      await wait(page);
      const offCoach = await page.locator('#gz-sec').count();
      await page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-A'); });
      await wait(page, 1000);
      check(offCoach === 0 && !(await page.textContent('#detail-body')).includes('ietisien') && !(await page.textContent('#detail-body')).includes('Asesmen gizi'), label + ': switched off, the panel shows nothing new');
      noErrors(o.errors); await o.context.close();

      // Pemilik: tambah dietisien, PIN, tetapkan klien, minta klien mengisi.
      env.props.DIETISIEN_ENABLED = 'true';
      o = await admin(); page = o.page;
      await page.evaluate(() => { window.navigate('coaches'); window.coachTab('coach'); });
      await wait(page);
      await page.click('#gz-sec .cp-link');
      await wait(page);
      await page.fill('#gz-name', 'Sinta Ayu'); await page.fill('#gz-gelar', 'S.Gz'); await page.fill('#gz-phone', '6281234567890');
      await page.click('#gz-save');
      await page.waitForSelector('#sheet-cpin:not(.hide)');
      await wait(page);
      await page.fill('#cpin-pin', '555555');
      await page.click('#cpin-save');
      await wait(page, 1200);
      check((await page.textContent('#gz-sec + .cards-grid')).includes('Bisa login'), label + ': owner adds a dietitian and the PIN sheet follows at once');
      await page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-A'); });
      await wait(page, 1000);
      await page.click('#profile-gizi-pick');
      await wait(page);
      await page.locator('#sheet-gzpick button:has-text("Sinta Ayu")').click();
      await page.locator('#sheet-gzpick button:has-text("Simpan")').click();
      await wait(page, 900);
      check((await page.textContent('#cp-card-wrap')).includes('Dietisien Sinta Ayu') && env.sheet('MemberData').rows.find(r => r[0] === 'PT-A').some(v => /^GIZI-/.test(String(v))), label + ': the client card shows the dietitian, the server saved it');
      await page.evaluate(() => window.agOpen('PT-A'));
      await wait(page);
      await page.locator('#agv-foot button:has-text("Minta klien isi")').click();
      await wait(page, 1000);
      check((await page.textContent('#agv-body')).includes('Menunggu klien mengisi'), label + ': asking the client shows the waiting state');
      noErrors(o.errors); await o.context.close();

      // Klien: persetujuan wajib, data dasar, kirim.
      o = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_A) }, { viewport: vp, wait: 1800 }); page = o.page;
      check(await visible(page, '.todo-row[data-id="asesmen"]'), label + ': the client sees the form in Tugas hari ini');
      await page.click('.todo-row[data-id="asesmen"]');
      await wait(page);
      await page.click('#ag-next');
      await wait(page, 200);
      check(await visible(page, '#ag-consent'), label + ': without the tick the client cannot go on');
      await page.check('#ag-consent');
      await page.click('#ag-next');
      await page.fill('#ag-f-lahir', '1995-04-02'); await page.click('[data-f="jk"][data-v="P"]');
      await page.click('#ag-next');
      await page.fill('#ag-f-tinggi', '160'); await page.fill('#ag-f-berat', '64,5');
      await fits(page, 'client form');
      await page.click('#sheet-ag .help-btn');
      await wait(page);
      const guide = await visible(page, '#sheet-ukur');
      await page.evaluate(() => window.closeModal());
      await wait(page);
      check(guide && (await visible(page, '#sheet-ag')) && (await page.inputValue('#ag-f-berat')) === '64,5', label + ': the measuring guide returns to the form, values kept');
      await page.click('#ag-next');
      await page.click('[data-f="alergi"][data-v="telur"]'); await page.click('[data-f="ptm"][data-v="diabetes"]'); await page.click('[data-f="ptm"][data-v="tidak-ada"]');
      const tiles = await page.evaluate(() => Array.from(document.querySelectorAll('.ag-tiles [aria-pressed="true"]')).map(b => b.dataset.v));
      check(tiles.length === 2 && tiles.includes('telur') && tiles.includes('tidak-ada'), label + ': "Tidak ada" clears the other illnesses only');
      const small = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-ag button, #sheet-ag label')).filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 40); }).map(b => b.className + ' ' + b.textContent.slice(0, 20)));
      check(!small.length, label + ': every control is at least 44 px high' + (small.length ? ' (' + small.slice(0, 4).join(', ') + ')' : ''));
      while (await page.locator('#ag-next').count()) await page.click('#ag-next');
      await page.click('#ag-save');
      await wait(page, 1500);
      check(!(await visible(page, '#sheet-ag')) && !(await page.locator('.todo-row[data-id="asesmen"]').count()), label + ': sent, the task is gone');
      const sent = env.sheet('AsesmenGizi').rows, H = sent[0], last = () => { const r = env.sheet('AsesmenGizi').rows; return r[r.length - 1]; };
      check(String(last()[H.indexOf('Berat (kg)')]) === '64.5' && last()[H.indexOf('Status')] === 'isi', label + ': the answers are saved');
      check(!env.sheet('MemberData').rows.some(r => r.some(v => /tidak-ada/.test(String(v)))), label + ': "Tidak ada" never reaches the food profile');
      noErrors(o.errors); await o.context.close();

      // Dietisien: login sungguhan, hanya kliennya, melengkapi, tombol kembali. Login staf hanya lewat doPost (gerbang di Lingkup.gs).
      if (RPC_MODE === 'fetch') {
      const calls = [];
      o = await openPage(browser, env, '/Index', calls, {}, { viewport: vp, wait: 1200 }); page = o.page;
      await page.route('https://xnk.my.id/foods/foods.min.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(__dirname, '../../../foods/foods.min.json'), 'utf8') }));
      const tok = env.call('adminLogin', '555555').token;
      await o.context.addInitScript(t => localStorage.setItem('xnk_admin_token', t), tok);
      await page.reload(); await wait(page, 1800);
      const tabs = () => page.evaluate(() => Array.from(document.querySelectorAll(window.innerWidth < 768 ? '#tabbar button' : '#sidebar button')).filter(b => b.getClientRects().length).map(b => b.textContent.trim()).filter(t => t && t !== 'Keluar').join('|'));
      const home = await page.evaluate(() => ({ view: window.currentView, todo: Array.from(document.querySelectorAll('.gzh-t[data-t]')).map(b => b.dataset.t).join() }));
      check(home.view === 'dashboard' && home.todo === 'isi' && (vp.width < 768 ? /Dashboard\|Jadwal\|Klien\|Menu\|Profil/ : /Dashboard\|Jadwal\|Klien\|Menu\|Keuangan\|Profil/).test(await tabs()), label + ': the dietitian lands on a Dashboard with the form to check, and has every page (Keuangan sits in Profil on a phone)');
      await fits(page, 'dietitian Dashboard'); await shot(page, 'dietisien-dashboard-' + label);
      await page.click('.gzh-t[data-t="isi"]'); await wait(page, 1500);
      check(await visible(page, '#sheet-ag') || await visible(page, '#sheet-agv'), label + ': the task opens the assessment');
      await page.evaluate(() => window.closeModal()); await wait(page, 900);
      await page.evaluate(() => window.navigate('gizi-menu')); await wait(page, 1500);
      await fits(page, 'dietitian Menu');
      await page.click('.gzm-seg [data-t="food"]'); await page.fill('#gzm-q', 'nasi putih'); await wait(page, 300);
      const foods = await page.locator('#gzm-f .gzh-r').count();
      await page.locator('#gzm-f .gzh-r').first().click(); await wait(page);
      check(foods > 0 && foods < 20 && await visible(page, '#sheet-gzx') && /Protein/.test(await page.textContent('#gzx-body')), label + ': the food list searches and opens the numbers');
      await fits(page, 'food sheet');
      await page.evaluate(() => window.closeModal()); await wait(page, 700);
      await page.evaluate(() => window.navigate('gizi-me')); await wait(page);
      check(/Sinta|Dietisien/.test(await page.textContent('#view-gizi-me')) && await visible(page, '#gzp-out'), label + ': Profil shows the dietitian and Keluar');
      await fits(page, 'dietitian Profil');
      // Jadwal (T-3886): atur jam, booking klien, selesai.
      await page.evaluate(() => window.navigate('gizi-jadwal')); await wait(page);
      await page.click('#view-gizi-jadwal .kg-set'); await wait(page);
      for (const d of [0, 1, 2, 3, 4, 5, 6]) await page.evaluate(k => window.kgaDay(k), d);
      const kgSmall = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-kga button, #sheet-kga select, #sheet-kga input')).filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 40); }).length);
      check(!kgSmall, label + ': consultation hours: every control is at least 44 px');
      await fits(page, 'consultation hours'); await page.click('#kga-ok'); await wait(page, 900);
      check(/link Google Meet/.test(await page.textContent('#toast-msg')) && await visible(page, '#sheet-kga'), label + ': online hours need a Meet link, and the sheet stays open');
      await page.fill('#kga-body input[type=url]', 'meet.google.com/abc-defg-hij'); await page.click('#kga-ok'); await wait(page, 1200);
      check(!(await page.locator('#view-gizi-jadwal .kg-set').count()) && !(await visible(page, '#sheet-kga')), label + ': hours saved, Jadwal is open for booking');
      await page.click('#view-gizi-jadwal .kg-ib.ink'); await wait(page);
      await page.locator('#gzx-body .gzh-r').first().click(); await wait(page, 1200);
      await page.locator('.kg-hr button:not([disabled])').first().click(); await fits(page, 'consultation booking');
      await page.click('#kg-ok'); await wait(page, 1200);
      check(env.sheet('KonsulGizi').rows.length === 2 && await page.locator(vp.width < 900 ? '.kg-dl.on .kg-r' : '.kg-ev').count() === 1, label + ': the dietitian books a consultation and sees it in Jadwal');
      await fits(page, 'dietitian Jadwal'); await shot(page, 'dietisien-jadwal-' + label);
      env.sheet('KonsulGizi').rows.splice(1);
      await page.evaluate(() => window.navigate('finance')); await wait(page);
      check((await page.evaluate(() => window.currentView)) === 'dashboard', label + ': a page of the owner sends the dietitian to the Dashboard');
      await page.evaluate(() => window.navigate('clients')); await wait(page);
      const list = await page.evaluate(() => ({ cards: document.querySelectorAll('#client-list .client-card').length, add: Array.from(document.querySelectorAll('#view-clients button')).some(b => /Klien baru/.test(b.textContent) && b.getClientRects().length) }));
      check(list.cards === 1 && !list.add, label + ': Klien shows only the assigned client, without "Klien baru"');
      check(await page.locator('.gzc-s button').count() === 4 && await page.locator('#client-list .gzc-t i').count() === 3, label + ': Klien filters by step and shows three step icons per client');
      await page.locator('#client-list .client-card').first().click();
      await wait(page, 1200);
      const acts = await page.textContent('.cp-acts');
      const cp = await page.evaluate(() => ({ tabs: Array.from(document.querySelectorAll('.cp-tab')).map(b => b.textContent.trim()).join('|'), on: document.querySelector('.cp-tab.active').dataset.cptab, steps: document.querySelectorAll('.gzk-s button').length, card: document.querySelector('.gzk').textContent, act: Math.min.apply(null, Array.from(document.querySelectorAll('.gzk .cp-act')).map(b => b.offsetWidth)), over: (() => { const r = q => document.querySelector(q).getBoundingClientRect(), a = r('.gzk .cp-id .grow'), b = r('.gzk-n'); return a.right > b.left + 1 && a.bottom > b.top + 1; })() }));
      check(cp.act >= 72 && !cp.over, label + ': the client card keeps its numbers and buttons apart');
      check(cp.tabs === 'Gizi|Progres|Data|Latihan' && cp.on === 'gizi' && cp.steps === 3 && !/sesi|Paket|Hampir habis/i.test(cp.card), label + ': the client page is a dietitian\'s: nutrition first, three steps, no package');
      check(/Chat/.test(acts) && !/Booking|Mulai latihan/.test(acts) && !(await visible(page, '#profile-renew')), label + ': no booking, workout or renewal buttons');
      for (const t of ['progres', 'latihan', 'data', 'gizi']) { await page.evaluate(k => window.cpTab(k), t); await wait(page, 300); await fits(page, 'dietitian client ' + t); }
      check((await page.locator('#toast-wrap .toast, .toast.show').filter({ hasText: /tidak|gagal|pemilik/i }).count()) === 0, label + ': no refused call on any tab');
      await page.locator('.gzk-s button').first().click();
      await wait(page);
      await page.locator('#agv-foot button.btn-primary').click();
      await wait(page);
      await step(page, 5);
      await page.fill('#ag-f-jamMakan', '07.00, 12.30, 19.00');
      await step(page, 7);
      await page.fill('#ag-note', 'Catatan rahasia');
      await fits(page, 'dietitian form');
      await page.click('#ag-finish');
      await wait(page, 1500);
      const view = await page.textContent('#agv-body');
      check(await visible(page, '#sheet-agv') && view.includes('07.00, 12.30, 19.00') && view.includes('Catatan rahasia') && last()[H.indexOf('Status')] === 'selesai' && String(last()[H.indexOf('Berat (kg)')]) === '64.5', label + ': the dietitian completes it, the client\'s answers stay');
      await fits(page, 'assessment view');
      // "Ubah" satu bagian: hanya bagian itu, simpan kembali ke halaman baca dan status tetap selesai.
      if (vp === MOBILE) { await page.click('.ag-card[data-s="badan"] .ag-tg'); await page.click('.ag-card[data-s="badan"] .ag-edb'); } else await page.click('.ag-card[data-s="badan"] .ag-go.ed');
      await wait(page);
      const one = await page.locator('.ag-steps').count() === 0 && await page.inputValue('#ag-f-berat') === '64,5';
      await page.fill('#ag-f-lengan', '27'); await page.click('#ag-save'); await wait(page, 1500);
      check(one && await visible(page, '#sheet-agv') && String(last()[H.indexOf('Berat (kg)')]) === '64.5' && last()[H.indexOf('Status')] === 'selesai' && (await page.textContent('#agv-body')).includes('27'), label + ': editing one part saves it and returns to the record');
      await shot(page, 'asesmen-' + label);
      if (vp === MOBILE) { await page.goBack(); await wait(page); await page.goBack(); await wait(page); }   // lapisan 'kembali' hanya di HP
      else await page.evaluate(() => window.closeModal());
      await wait(page);
      check(!(await visible(page, '#sheet-agv')) && (await page.evaluate(() => window.currentView)) === 'clients', label + ': back closes the sheet, then the client, and stays on Klien');
      noErrors(o.errors); await o.context.close();
      }

      // Pemilik juga bisa mengisi semuanya sendiri, tanpa dietisien.
      o = await admin(); page = o.page;
      await page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-B'); });
      await wait(page, 1000);
      await page.evaluate(() => window.agOpen('PT-B')); await wait(page);
      await page.locator('#agv-foot button:has-text("Isi sendiri")').click(); await wait(page);
      await step(page, 1); await page.fill('#ag-f-berat', '80');
      await step(page, 7); await page.check('#ag-consent');
      await page.click('#ag-save'); await wait(page, 1500);
      check((await page.textContent('#agv-body')).includes('80') && last()[H.indexOf('Member ID')] === 'PT-B', label + ': the owner fills in an assessment for a client without a dietitian');
      noErrors(o.errors); await o.context.close();
    }
  })().catch(sectionCrash);

  if (mine('Rencana gizi: hitungan, diagnosis, sasaran, slide', 43)) await (async () => {
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const env = seededEnv(), wait = (page, ms) => page.waitForTimeout(ms || 600);
      const fits = async (page, what) => {
        const o = await page.evaluate(() => { const b = document.querySelector('#sheet-layer .sheet:not(.hide) :is(.sheet-body, .rgs-stage)'); return [document.documentElement.scrollWidth - innerWidth, b ? b.scrollWidth - b.clientWidth : 0]; });
        const small = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-layer .sheet:not(.hide) :is(button, select)')).filter(b => { const r = b.getBoundingClientRect(); return r.width && !b.matches('.help-btn, .rg-arx *') && (r.height < 43.5 || r.width < 40); }).map(b => b.className + ' ' + b.textContent.trim().slice(0, 20)));
        check(o[0] <= 0 && o[1] <= 0 && !small.length, label + ': ' + what + ' has no sideways scroll and 44 px controls' + (small.length ? ' (' + small.slice(0, 4).join(', ') + ')' : ''));
      };
      const admin = () => openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: vp, wait: 1500 });
      const rows = () => (env.sheet('RencanaGizi') || { rows: [] }).rows;

      let o = await admin(), page = o.page;
      await page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-A'); });
      await wait(page, 1000);
      await page.evaluate(() => window.cpTab('gizi'));
      await wait(page, 300);
      check(!(await visible(page, '#rg-entry')), label + ': switched off, the Gizi tab shows no Rencana gizi');
      noErrors(o.errors); await o.context.close();

      env.props.DIETISIEN_ENABLED = 'true';
      const T = env.adminToken();
      env.call('saveNutAssessment', T, 'PT-A', { consent: 'lisan', done: true, note: 'Catatan rahasia', data: { lahir: '1991-04-12', jk: 'P', tinggi: 162, berat: 70, pinggang: 84, ptm: ['hipertensi'] } });
      env.call('saveClientNutrition', T, 'PT-A', { goal: 'turun', jk: 'P', tinggi: '162' });
      o = await admin(); page = o.page;
      await page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-A'); });
      await wait(page, 1000);
      await page.evaluate(() => window.cpTab('gizi'));
      await page.click('#rg-entry button');
      await wait(page);
      await fits(page, 'nutrition plan');

      // Hitungan: rumus lain, pengurangan besar, peringatan harus dicentang.
      await page.click('[aria-label="Ubah perhitungan"]');
      await wait(page);
      const before = await page.textContent('#rgc-rail');
      await page.click('#rgc-f [data-k="harris"]');
      await wait(page, 800);
      check((await page.textContent('#rgc-rail')) !== before, label + ': another formula changes the result at once');
      await page.fill('#rgc-ar', '-24');
      await wait(page, 900);
      check((await page.inputValue('#rgc-ar')) === '-24' && await visible(page, '#rgc-w .rg-warn'), label + ': a large cut shows a warning, the typed value stays');
      await fits(page, 'calculation');
      await page.click('#rgc-save');
      await wait(page, 500);
      check(!rows().some(r => r[3] === 'hitung'), label + ': without the tick nothing is saved');
      await page.click('#rgc-ok');
      await page.click('#rgc-save');
      await wait(page, 1200);
      check(rows().some(r => r[3] === 'hitung') && (await page.textContent('#rgv-body')).includes('Harris-Benedict'), label + ': the ticked plan is saved and shown');

      // Diagnosis empat langkah.
      await page.click('[aria-label="Tambah diagnosis"]');
      await wait(page);
      await page.click('.rg-o[data-v="serat-kurang"]');
      await wait(page, 200);
      await page.click('#rgd-next');
      check((await page.textContent('#rgd-body')).includes('Penyebab') , label + ': a cause is required');
      await page.locator('.rg-o').first().click(); await page.click('#rgd-next');
      await wait(page, 200);
      await fits(page, 'diagnosis');
      await page.locator('.rg-o').first().click(); await page.fill('#rgd-add', 'cepat lelah'); await page.click('#rgd-next');
      await wait(page, 200);
      const txt = await page.inputValue('#rgd-teks');
      check(/^Asupan serat kurang berkaitan dengan .+, ditandai dengan .+ dan cepat lelah\.$/.test(txt), label + ': the sentence is written from the choices');
      await page.click('#rgd-save');
      await wait(page, 1000);
      check((await page.textContent('#rgv-body')).includes(txt), label + ': the diagnosis is on the plan');

      // Slide: panah, geser ke akhir, bagikan.
      await page.evaluate(() => window.rgPlay('rencana'));
      await wait(page);
      await fits(page, 'slides');
      await page.keyboard.press('ArrowRight');
      await wait(page, 200);
      check((await page.textContent('.rgs-c')).startsWith('2 /'), label + ': the arrow key goes to the next slide');
      for (const j of ['hasil', 'rencana']) {
        await page.evaluate(k => window.rgPlay(k), j);
        let bad = '';
        for (let i = 0; i < 12; i++) {
          bad += await page.evaluate(() => { const s = document.getElementById('rgs-stage'); return s.scrollWidth > s.clientWidth || (innerWidth > 900 && s.scrollHeight > s.clientHeight) ? s.querySelector('h2').textContent + ' ' : ''; });
          const nx = page.locator('#rgs-bar [aria-label="Slide berikutnya"]');
          if (await nx.isDisabled()) break;
          await nx.click();
        }
        check(!bad, label + ': every ' + j + ' slide fits' + (bad ? ' (' + bad + ')' : ''));
      }
      await page.evaluate(() => window.rgsClose());
      await wait(page);
      await page.locator('.rg-talk').nth(1).locator('button:has-text("Bagikan")').click();
      await wait(page, 1000);
      check((await page.locator('.rg-talk').nth(1).textContent()).includes('Dibagikan'), label + ': shared with the client');
      noErrors(o.errors); await o.context.close();

      o = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_A) }, { viewport: vp, wait: 1800 }); page = o.page;
      await page.evaluate(() => { window.navigate('public-food'); });
      await wait(page, 300);
      const mine = await page.evaluate(() => document.querySelectorAll('#rg-mine button').length);
      await page.evaluate(() => window.rgMine('rencana'));
      await wait(page);
      const seen = await page.textContent('#sheet-rgs');
      check(mine === 1 && seen.includes('Rencana diet') && !seen.includes('Ubah angka') && !JSON.stringify(await page.evaluate(() => window.myPaparan)).includes('Catatan rahasia'), label + ': the client opens only what was shared, without edit buttons or private notes');
      noErrors(o.errors); await o.context.close();
    }
  })().catch(sectionCrash);

  if (mine('Rencana makan: editor, kirim, klien', 55)) await (async () => {
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const env = seededEnv(), wait = (page, ms) => page.waitForTimeout(ms || 600);
      env.props.DIETISIEN_ENABLED = 'true';
      const T = env.adminToken();
      env.call('saveNutAssessment', T, 'PT-A', { consent: 'lisan', done: true, data: { lahir: '1991-04-12', jk: 'P', tinggi: 162, berat: 70, pinggang: 84 } });
      env.call('saveClientNutrition', T, 'PT-A', { goal: 'turun', jk: 'P', tinggi: '162' });
      env.call('setMemberDietitian', T, 'PT-A', env.call('saveDietitian', T, { name: 'Rani Kusuma' }).id);
      const fits = async (page, what) => {
        const o = await page.evaluate(() => { const b = document.querySelector('#sheet-layer .sheet:not(.hide) .sheet-body'), r = Array.from(document.querySelectorAll('#sheet-layer .sheet:not(.hide) button')).filter(x => { const c = x.getBoundingClientRect(); return c.width && !x.matches('.help-btn') && c.height < 43.5; }); return [document.documentElement.scrollWidth - innerWidth, b ? b.scrollWidth - b.clientWidth : 0, r.map(x => x.className + ' ' + x.textContent.trim().slice(0, 20))]; });
        check(o[0] <= 0 && o[1] <= 0 && !o[2].length, label + ': ' + what + ' has no sideways scroll and 44 px controls' + (o[2].length ? ' (' + o[2].slice(0, 4).join(', ') + ')' : ''));
      };
      const foods = page => page.route('https://xnk.my.id/foods/foods.min.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(__dirname, '../../../foods/foods.min.json'), 'utf8') }));
      let o = await openPage(browser, env, '/Index', [], { xnk_admin_token: T }, { viewport: vp, wait: 1500 }), page = o.page;
      await foods(page);
      await page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-A'); });
      await wait(page, 1000);
      await page.evaluate(() => { window.rgOpen('PT-A'); });
      await wait(page);
      await page.evaluate(() => window.mgOpen('PT-A'));
      await wait(page, 1000);
      await page.evaluate(() => document.getElementById('mg-auto').click());
      await wait(page, 1800);
      check(await page.evaluate(() => { const p = window.mgState().plan; return p && p.hari.every(d => p.waktu.every(w => d[w.k] && d[w.k].it.length)); }), label + ': the app drafts every meal');
      await fits(page, 'meal plan editor');
      const kal = () => page.textContent('#mge-rail .rg-kal'), b0 = await kal();
      await page.locator('.mg-m .mg-add').first().click();
      await wait(page);
      await fits(page, 'food picker');
      await page.locator('#sheet-mgp .mg-p').first().click();
      await wait(page, 300);
      await page.evaluate(() => { if (!document.getElementById('sheet-mgp').classList.contains('hide')) window.closeModal(); });
      await wait(page);
      check((await kal()) !== b0 && await visible(page, '#sheet-mge'), label + ': an added food changes the day total, back returns to the editor');
      // Gelombang 4: bahan sendiri dari pemilih makanan, aturan menu, penukar.
      await page.locator('.mg-m .mg-add').first().click();
      await wait(page);
      await page.locator('#sheet-mgp .mf-new button').first().click();
      await wait(page);
      await fits(page, 'food editor');
      await page.fill('#mfe-n', 'Granola rumah');
      await page.evaluate(() => { const f = document.querySelectorAll('#mfe-body .mf-nu input'); ['220', '5', '30', '9'].forEach((v, i) => { f[i].value = v; f[i].dispatchEvent(new Event('input', { bubbles: true })); }); });
      await page.evaluate(() => window.closeModal());
      await wait(page, 300);
      check(await visible(page, '#sheet-mfe'), label + ': leaving an unsaved food asks first');
      await page.locator('#mfe-body .mf-tl button').first().click();
      await page.click('#mfe-save');
      await wait(page, 1200);
      check(await visible(page, '#sheet-mgp') && (await page.textContent('#mgp-body')).includes('Granola rumah') && await page.evaluate(() => { const p = window.mgState().plan; return p.hari.some(d => Object.keys(d).some(k => d[k].it.some(i => /^MB-/.test(i[0])))); }), label + ': an own food is saved and added to the meal');
      await page.evaluate(() => window.closeModal());
      await wait(page);
      await page.evaluate(() => window.mfRules());
      await wait(page);
      await fits(page, 'menu rules');
      await page.evaluate(() => window.mfRule('goreng', 2));
      await page.click('#mfr-ok');
      await wait(page, 1000);
      check(env.sheet('RencanaGizi').rows.some(r => r[3] === 'aturan') && await visible(page, '#sheet-mge'), label + ': menu rules are saved, back to the editor');
      await page.evaluate(() => window.mgSendOpen());
      await wait(page);
      await page.click('#mg-go-send');
      await wait(page, 1500);
      check(env.sheet('RencanaGizi').rows.some(r => r[3] === 'menu-kirim'), label + ': the plan is sent to the client');
      noErrors(o.errors); await o.context.close();

      o = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_A) }, { viewport: vp, wait: 2000 }); page = o.page;
      await foods(page);
      await page.evaluate(() => window.navigate('public-plan'));
      await wait(page, 1500);
      check((await page.locator('.mg-mine .mg-m').count()) > 0 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ': the client sees the written plan, no sideways scroll');
      check(!/penukar/i.test(await page.textContent('.mg-mine')) && await page.evaluate(() => !Array.from(document.querySelectorAll('.mg-mine button, .mg-mine span')).some(e => { const r = e.getBoundingClientRect(), b = parseFloat(getComputedStyle(e).borderTopLeftRadius); return r.width > r.height * 1.5 && r.height > 14 && b >= r.height / 2; })), label + ': real food names, no pill shapes');
      await page.locator('.mg-mine [aria-label^="Tukar "]').first().click();
      await wait(page, 700);
      if (label === 'phone') await fits(page, 'swap picker');
      await page.locator('#mfo-l button').first().click();
      await wait(page, 700);
      check(env.sheet('TukarMenu').rows.length > 1, label + ': the client swaps a food');
      const n = env.sheet('FoodLog') ? env.sheet('FoodLog').rows.length : 0;
      await page.locator('.mg-mine .mg-m footer button, .mg-mine .mg-m button:has-text("Catat semua")').first().click();
      await wait(page, 2000);
      check(env.sheet('FoodLog') && env.sheet('FoodLog').rows.length > n, label + ': Catat semua logs the meal');
      noErrors(o.errors); await o.context.close();
    }
  })().catch(sectionCrash);

  if (mine('Tujuan harian dan cek rutin gizi', 47)) await (async () => {
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const env = seededEnv(), wait = (page, ms) => page.waitForTimeout(ms || 600);
      env.props.DIETISIEN_ENABLED = 'true';
      const T = env.adminToken();
      env.call('saveNutAssessment', T, 'PT-A', { consent: 'lisan', done: true, data: { lahir: '1991-04-12', jk: 'P', tinggi: 162, berat: 70, pinggang: 84 } });
      env.call('saveClientNutrition', T, 'PT-A', { goal: 'turun', jk: 'P', tinggi: '162' });
      env.call('setMemberDietitian', T, 'PT-A', env.call('saveDietitian', T, { name: 'Rani Kusuma' }).id);
      const fits = async (page, what) => {
        const o = await page.evaluate(() => { const b = document.querySelector('#sheet-layer .sheet:not(.hide) .sheet-body'), r = Array.from(document.querySelectorAll('#sheet-layer .sheet:not(.hide) button, .ptg button, .ptg-t')).filter(x => { const c = x.getBoundingClientRect(); return c.width && !x.matches('.help-btn') && c.height < 43.5; }); return [document.documentElement.scrollWidth - innerWidth, b ? b.scrollWidth - b.clientWidth : 0, r.map(x => x.className + ':' + x.textContent.trim().slice(0, 12))]; });
        check(o[0] <= 0 && o[1] <= 0 && !o[2].length, label + ': ' + what + ' has no sideways scroll and 44 px controls' + (o[2].length ? ' (' + o[2].slice(0, 4).join(', ') + ')' : ''));
      };
      const rows = k => (env.sheet('RencanaGizi') ? env.sheet('RencanaGizi').rows : []).filter(r => r[3] === k).length;
      let o = await openPage(browser, env, '/Index', [], { xnk_admin_token: T }, { viewport: vp, wait: 1500 }), page = o.page;
      await page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-A'); });
      await wait(page, 1000);
      await page.evaluate(() => window.rgOpen('PT-A'));
      await wait(page, 900);
      check(await visible(page, '#rgv-body .ptg'), label + ': Rencana gizi shows Pantau');
      await fits(page, 'Pantau');
      await page.evaluate(() => window.ptgGoals('PT-A'));
      await wait(page);
      await fits(page, 'goal editor');
      for (const t of ['Minum air', 'Sayur']) await page.locator('.ptt button:has-text("' + t + '")').click();
      await page.locator('.ptt .own').click();
      check(await page.evaluate(() => Array.from(document.querySelectorAll('.ptt button[aria-pressed="false"], .ptt .own')).every(b => b.disabled)), label + ': no fourth goal');
      await page.locator('#gzx-body .mf-rl input').last().fill('Makan malam sebelum jam 7');
      await page.locator('#sheet-gzx button:has-text("Simpan")').click();
      await wait(page, 1200);
      check(rows('tujuan') === 1 && (await page.locator('#rgv-body .ptg-t').count()) === 3, label + ': three goals are saved and shown');
      await page.evaluate(() => window.ptgSched('PT-A'));
      await wait(page);
      await fits(page, 'check-in schedule');
      await page.locator('#sheet-gzx button:has-text("Simpan")').waitFor();
      const today = env.callRaw('_todayWib_');
      await page.fill('#pts-d', today);
      await page.locator('#sheet-gzx button:has-text("Simpan")').click();
      await wait(page, 1200);
      check(rows('cek') === 1 && (await page.textContent('#rgv-body .ptg')).includes('Menunggu klien'), label + ': check-ins are on, the first one waits for the client');
      noErrors(o.errors); await o.context.close();

      o = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_A) }, { viewport: vp, wait: 2000 }); page = o.page;
      check((await page.locator('#pub-goals .ptg-t').count()) === 3 && /Cek rutin gizi/.test(await page.textContent('#pub-todo')), label + ': Hari ini shows the goals and the check-in task');
      await page.locator('#pub-goals .ptg-t').first().click();
      await wait(page, 900);
      check(await page.locator('#pub-goals .ptg-t').first().getAttribute('aria-pressed') === 'true' && env.sheet('TujuanHarian').rows.length > 1, label + ': one tap ticks a goal and saves it');
      await page.evaluate(() => window.ptgMineOpen());
      await wait(page);
      await fits(page, 'check-in form');
      await page.click('#ptf-ok');
      await wait(page, 400);
      check(!env.sheet('CekGizi') || env.sheet('CekGizi').rows.length < 2, label + ': an empty check-in is not sent');
      await page.fill('#ptf-berat', '69,2');
      await page.evaluate(() => window.ptfLv(4));
      await page.locator('.ptf-k button').first().click();
      await page.click('#ptf-ok');
      await wait(page, 1500);
      check(env.sheet('CekGizi').rows.length === 2 && !/Cek rutin gizi/.test(await page.evaluate(() => { window.navigate('public-dashboard'); return document.getElementById('pub-todo').textContent; })), label + ': the check-in is sent and leaves the list');
      noErrors(o.errors); await o.context.close();

      o = await openPage(browser, env, '/Index', [], { xnk_admin_token: T }, { viewport: vp, wait: 1500 }); page = o.page;
      await page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-A'); });
      await wait(page, 1000);
      await page.evaluate(() => window.rgOpen('PT-A'));
      await wait(page, 900);
      check(/69,2/.test(await page.textContent('#rgv-body .ptg-c')), label + ': the new check-in is next to the targets');
      await page.locator('#rgv-body .ptg-c [aria-label="Tulis jawaban"]').click();
      await page.locator('#rgv-body .ptg-c form input').fill('Bagus, tambah sayur ya');
      await page.locator('#rgv-body .ptg-c form button').click();
      await wait(page, 1200);
      check((await page.locator('#rgv-body [aria-label="Tulis jawaban"]').count()) === 0 && (await page.textContent('#rgv-body .ptg')).includes('tambah sayur'), label + ': the answer is saved');
      noErrors(o.errors); await o.context.close();

      o = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_A) }, { viewport: vp, wait: 2000 }); page = o.page;
      await page.evaluate(() => window.navigate('public-food'));
      await wait(page, 900);
      check(/tambah sayur/.test(await page.textContent('#ptg-said')), label + ': the client reads the answer under Makan');
      noErrors(o.errors); await o.context.close();
    }
  })().catch(sectionCrash);

  if (mine('Tahan klien (panel + portal)', 29)) await (async () => {
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const env = richEnv();
      const adminTok = env.adminToken(), memberTok = env.memberToken(KEY_A);
      const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: vp, wait: 1500 });
      const page = adm.page;
      await page.evaluate(() => window.openProfile('PT-A'));
      await page.waitForTimeout(800);
      await page.evaluate(() => window.cpMore('PT-A'));
      await page.waitForTimeout(400);
      check(await visible(page, '#cpm-body .cpm-row:has-text("Tahan klien")'), 'panel ' + label + ': "Tahan klien" in the client menu');
      await page.click('#cpm-body .cpm-row:has-text("Tahan klien")');
      await page.waitForTimeout(600);
      check(await visible(page, '#sheet-hold') && (await page.textContent('#hd-hint')).includes('Aktif lagi otomatis'), 'panel ' + label + ': hold sheet opens with Cuti and an automatic end');
      await page.fill('#hd-note', 'Ke Bali');
      await page.click('#sheet-hold .sheet-foot button');
      await page.waitForTimeout(1500);
      const rows = env.sheet('ClientHolds') ? env.sheet('ClientHolds').rows.slice(1) : [];
      check(rows.length === 1 && rows[0][1] === 'PT-A' && rows[0][2] === 'cuti' && rows[0][5] === 'Ke Bali', 'panel ' + label + ': the hold is saved on the server');
      check(await visible(page, '#hold-band-wrap .hold-band'), 'panel ' + label + ': band under the client hero');
      const cache = await page.evaluate(() => localStorage.getItem('xnk_admin_cache') || '');
      check(!cache.includes('Ke Bali'), 'panel ' + label + ': the private note never lands in xnk_admin_cache');
      await page.evaluate(() => { window.navigate('clients'); });
      await page.waitForTimeout(600);
      await page.evaluate(() => window.setClientFilter('held'));
      await page.waitForTimeout(400);
      check((await page.evaluate(() => document.querySelector('#filter-client option[value="held"]').textContent)).includes('1') && (await page.locator('#client-list .cc-st.held').count()) === 1 && /^Cuti/.test(await page.textContent('#client-list .cc-st.held')), 'panel ' + label + ': Ditahan filter lists the client with its hold status');
      check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'panel ' + label + ': no sideways scroll');
      await page.evaluate(() => window.openProfile('PT-A'));
      await page.waitForTimeout(800);
      await page.click('#hold-band-wrap .hb-act .btn-secondary');
      await page.waitForTimeout(300);
      await page.click('#btn-confirm-modal-yes');
      await page.waitForTimeout(1500);
      check(!(await visible(page, '#hold-band-wrap .hold-band')), 'panel ' + label + ': Akhiri removes the band');
      noErrors(adm.errors);
      await adm.context.close();

      const pub = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: memberTok }, { viewport: vp, wait: 1500 });
      await pub.page.evaluate(() => window.cutiOpen());
      await pub.page.waitForTimeout(500);
      check(await visible(pub.page, '#sheet-cuti'), 'portal ' + label + ': "Ajukan cuti" sheet opens');
      await pub.page.click('#sheet-cuti .sheet-foot button');
      await pub.page.waitForTimeout(1500);
      const req = env.sheet('ClientHolds').rows.slice(1).find(r => r[6] === 'minta');
      check(!!req && req[1] === 'PT-A' && req[7] === 'klien', 'portal ' + label + ': the request reaches the server');
      await pub.page.evaluate(() => window.navigate('public-dashboard'));
      await pub.page.waitForTimeout(600);
      check((await pub.page.textContent('#pub-hold-card').catch(() => '')).includes('Menunggu jawaban coach'), 'portal ' + label + ': Hari ini shows the waiting request');
      noErrors(pub.errors);
      await pub.context.close();
    }
  })().catch(sectionCrash);

  // ── Fase AD3 (T-2429): alat catat coach — setelan & cue, selesaikan sesi dari logger, catat makanan klien, tanggapan ───────
  if (mine('Catat coach (logger + Gizi)', 17)) await (async () => {
    const env = richEnv();
    const adminTok = env.adminToken();
    const rows = env.sheet('Schedules').rows;
    const now = new Date(Date.now() - 20 * 60000).toISOString(), end = new Date(Date.now() + 40 * 60000).toISOString();
    rows.push(['SCH-AD3', 'PT-A', 'Ani Anggraini', '6281111111111', now, end, '', 'read', 'C-1', 'Rizky', '', '']);
    env.call('saveMemberProgram', adminTok, 'PT-A', '# Hari A\nSquat | 3x10\nPlank | 3x30 detik');
    const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: MOBILE, wait: 1500 });
    const page = adm.page;
    await page.route('https://xnk.my.id/foods/foods.min.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: require('fs').readFileSync(require('path').join(__dirname, '../../../foods/foods.min.json'), 'utf8') }));
    await page.evaluate(s => window.workoutOpenAdmin('PT-A', 'SCH-AD3', s), now);
    await page.waitForTimeout(1200);
    const n = await page.locator('#wl-screen .wl-ex').count();
    await page.evaluate(() => window.wlTopMenu());
    await page.waitForTimeout(400);
    check((await page.textContent('#wls-body').catch(() => '')).includes('Ganti klien'), 'logger (coach): top menu offers "Ganti klien"');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    if (n) {
      await page.evaluate(() => window.wlSetupOpen(0));
      await page.waitForTimeout(400);
      await page.fill('#wl-setup-alat', 'Kursi 4');
      await page.evaluate(() => window.wlSetupSave(0));
      await page.waitForTimeout(1200);
      const ex = env.sheet('ExerciseNotes');
      check(!!ex && ex.rows.length === 2 && ex.rows[1][3] === 'Kursi 4', 'logger (coach): setelan alat saved on the server');
      check((await page.textContent('#wl-screen .wl-ex .wl-setup').catch(() => '')).includes('Kursi 4'), 'logger (coach): the setup line shows on the exercise card');
      await page.evaluate(() => window.wlTickAll(0));
      await page.evaluate(() => window.wlFinish());
      await page.waitForTimeout(500);
      check(await page.locator('#wl-complete:checked').count() === 1, 'finish sheet: "Selesaikan sesi juga" is offered and on');
      await page.evaluate(() => window.wlSubmit());
      await page.waitForTimeout(2500);
      const sch = env.sheet('Schedules').rows.find(r => r[0] === 'SCH-AD3');
      check(sch && String(sch[7]).toLowerCase() === 'completed', 'finish sheet: the session is completed after the workout is saved');
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(500);
    } else check(false, 'logger (coach): the session opens with exercises from the program');
    await page.evaluate(() => { window.openProfile('PT-A'); });
    await page.waitForTimeout(700);
    await page.evaluate(() => window.cpTab('gizi'));
    await page.waitForTimeout(1500);
    check(await visible(page, '#cf-add'), 'Gizi tab: "Catat" for the coach');
    await page.click('#cf-add');
    await page.waitForTimeout(1200);
    await page.fill('#cf-q', 'telur');
    await page.waitForTimeout(400);
    await page.click('#cf-list .list-item');
    await page.waitForTimeout(300);
    await page.evaluate(() => window.cfSave());
    await page.waitForTimeout(1500);
    const fl = env.sheet('FoodLog').rows.slice(1).filter(r => r[1] === 'PT-A' && /^coach-/.test(String(r[14] || '')));
    check(fl.length === 1, 'Gizi tab: the coach logs a food for the client (marked coach)');
    await page.waitForTimeout(500);
    await page.evaluate(() => { document.querySelectorAll('#profile-nut-wrap details.cp-diary').forEach(f => { f.open = true; }); });
    const chip = page.locator('#profile-nut-wrap .cp-diary .cf-fb .chip').first();
    if (await chip.count()) {
      await chip.click();
      await page.waitForTimeout(1200);
      const fb = env.sheet('FoodFeedback');
      check(!!fb && fb.rows.length === 2 && fb.rows[1][3] === 'pas', 'Gizi tab: a day mark is saved as feedback');
    } else check(false, 'Gizi tab: each logged day has feedback chips');
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Gizi tab: no sideways scroll');
    noErrors(adm.errors);
    await adm.context.close();
  })().catch(sectionCrash);

  // ── Kolom SEBELUMNYA (2026-12-06, protes coach): latihan kosong + Tambah gerakan menemukan catatan lama walau barisnya
  //    memakai ID lain untuk gerakan bernama sama (wlLastOf) ───────
  if (mine('Logger · nilai sebelumnya', 53)) await (async () => {
    const env = richEnv();
    const adminTok = env.adminToken();
    env.call('_workoutSheet_');
    const wk = env.sheet('WorkoutLog');
    wk.rows = wk.rows.filter((r, i) => i === 0 || r[1] !== 'PT-A');
    const past = env.call('_addDaysIso_', env.call('_todayWib_'), -3), at = new Date().toISOString();
    // Baris lama: ID yang tidak dikenal pustaka sekarang, nama sama dengan gerakan pustaka 0085.
    [1, 2, 3].forEach(n => wk.rows.push(['WKL-OLD-' + n, 'PT-A', past, '', '', '', 'zz01', 'Romanian Deadlift (Barbell)', 'upper legs', 'hamstrings', n, 15, 12, '', '', '', '', 'admin', at, '', '']));
    const lib = { v: 5, base: 'data:image/gif;base64,', credit: 'test', pm: {}, pa: {}, items: [
      { id: '0085', n: 'Romanian Deadlift (Barbell)', r: 'barbell romanian deadlift', b: 'upper legs', q: 'barbell', t: 'hamstrings', g: 'R0lGODlhAQABAAAAACw=' },
      { id: '0585', n: 'Leg Extension (Machine)', r: 'lever leg extension', b: 'upper legs', q: 'leverage machine', t: 'quads', g: 'R0lGODlhAQABAAAAACw=' }] };
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: vp, wait: 1500 });
      const page = adm.page;
      await page.route('https://xnk.my.id/exercises/exercises.min.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(lib) }));
      await page.evaluate(() => window.wlStart({ mode: 'admin', memberId: 'PT-A', hari: '', fresh: true }));
      await page.waitForTimeout(1800);
      await page.evaluate(() => window.wlAddOpen());
      await page.waitForTimeout(800);
      await page.evaluate(() => { window.exsToggle('0085'); window.exsToggle('0585'); window.exsAdd(); });
      await page.waitForTimeout(800);
      const prev = await page.$$eval('#wl-screen .wl-ex', els => els.map(s => Array.from(s.querySelectorAll('.wl-prev')).map(b => b.textContent.trim())));
      check(prev.length === 2 && prev[0].length === 3 && prev[0].every(t => /15 kg × 12/.test(t)), 'logger ' + label + ': SEBELUMNYA shows the old record logged under another ID with the same name (' + JSON.stringify(prev[0] || []) + ')');
      check(prev[1] && prev[1].every(t => t === '–'), 'logger ' + label + ': an exercise without history stays "–"');
      check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'logger ' + label + ': no sideways scroll');
      // Gerakan yang sudah ada di latihan tidak ditawarkan lagi: hilang dari "Gerakan terakhir", mati di daftar pustaka; yang dilewati boleh dipilih.
      await page.evaluate(() => window.wlAddOpen()); await page.waitForTimeout(400);
      const again = await page.evaluate(() => ({ recent: document.getElementById('exs-list').textContent.includes('Gerakan terakhir'), off: [...document.querySelectorAll('#exs-list .ex-pick')].filter(b => b.disabled && b.textContent.includes('Sudah di latihan ini')).length }));
      check(!again.recent && again.off === 2, 'logger ' + label + ': exercises already in the workout cannot be picked again');
      await page.evaluate(() => { window.closeModal(); window.wlSkip(1); }); await page.waitForTimeout(400);
      await page.evaluate(() => { window.wlAddOpen(); window.exsToggle('0585'); window.exsAdd(); }); await page.waitForTimeout(400);
      check((await page.locator('#wl-screen .wl-ex').count()) === 2 && !(await page.locator('#wl-screen .wl-ex.skipped').count()), 'logger ' + label + ': picking a skipped exercise brings it back');
      // Program diubah di tengah latihan: dikecilkan, gerakan ditambah di editor program, dilanjutkan → gerakan baru ikut masuk.
      const mid = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const k = Object.keys(localStorage).find(x => /^xnk_wl_adm:/.test(x)), keep = localStorage.getItem(k);
        const it = (id, n) => ({ exId: id, gerakan: n, set: 3, repMin: 8, repMax: 12, kg: '', rest: '', ss: '', jenis: 'beban', skema: [], catatan: '', video: '' });
        window.programSetAdmin('PT-A', { days: [{ hari: 'Uji', items: [it('0085', 'Romanian Deadlift (Barbell)')] }], text: '' });
        window.wlStart({ mode: 'admin', memberId: 'PT-A', hari: 'Uji', fresh: true }); await wait(900);
        const n = () => document.querySelectorAll('#wl-screen .wl-ex').length, one = n();
        window.wlClose(); await wait(400);
        window.programSetAdmin('PT-A', { days: [{ hari: 'Uji', items: [it('0085', 'Romanian Deadlift (Barbell)'), it('0585', 'Leg Extension (Machine)')] }], text: '' });
        window.wlStart({ mode: 'admin', memberId: 'PT-A' }); await wait(900);
        const two = n();
        window.wlClose(); await wait(400); window.wlStart({ mode: 'admin', memberId: 'PT-A' }); await wait(900);
        const again = n();
        window.wlClose(); await wait(400); localStorage.setItem(k, keep); window.wlStart({ mode: 'admin', memberId: 'PT-A' }); await wait(700);
        return [one, two, again];
      });
      check(mid.join() === '1,2,2', 'logger ' + label + ': an exercise added to the program during the workout joins it once (' + mid.join() + ')');
      // Draf yang dilanjutkan tanpa catatan terakhir, dan muat riwayat pertama gagal: kolom terisi setelah dicoba lagi.
      const draft = await page.evaluate(() => { const k = Object.keys(localStorage).find(x => /^xnk_wl_adm:/.test(x)); const d = JSON.parse(localStorage.getItem(k)); d.entries.forEach(e => { e.last = null; }); return [k, JSON.stringify(d)]; });
      noErrors(adm.errors);
      await adm.context.close();
      let fails = 0;
      env.__serverFault = fn => { if ((fn === 'getClientBundle' || fn === 'getWorkoutLog') && fails++ < 2) throw new Error('Service error: Spreadsheets'); };
      const re = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok, [draft[0]]: draft[1] }, { viewport: vp, wait: 1500 });
      await re.page.route('https://xnk.my.id/exercises/exercises.min.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(lib) }));
      await re.page.evaluate(() => window.wlStart({ mode: 'admin', memberId: 'PT-A' }));
      await re.page.waitForTimeout(14000);
      env.__serverFault = null;
      const prev2 = await re.page.$$eval('#wl-screen .wl-ex .wl-prev', els => els.slice(0, 3).map(b => b.textContent.trim()));
      check((RPC_MODE !== 'fetch' || fails >= 2) && prev2.length === 3 && prev2.every(t => /15 kg × 12/.test(t)), 'logger ' + label + ': a resumed draft fills SEBELUMNYA after a failed history load is retried (' + JSON.stringify(prev2) + ')');
      await re.page.evaluate(() => window.wlDiscard(true));
      await re.context.close();
    }
  })().catch(sectionCrash);

  // ── Sinkron latihan (T-3000…T-3004): lihat latihan, detail sesi tanpa catat ulang, kartu bagikan ikut angka baru ───────
  if (mine('Lihat latihan (sinkron coach ↔ klien)', 25)) await (async () => {
    const env = richEnv();
    const adminTok = env.adminToken(), memberTok = env.memberToken(KEY_A);
    const wk = env.sheet('WorkoutLog');
    if (wk) wk.rows = wk.rows.filter((r, i) => i === 0 || r[1] !== 'PT-A');
    const today = env.call('_todayWib_');
    const rows = env.sheet('Schedules').rows;
    // The session must fall on today's WIB date (the log is saved for `today`): between 00:00 and 02:00 WIB "two hours
    // ago" is still yesterday, so start no earlier than 00:01 WIB today.
    const dayStart = Date.parse(today + 'T00:01:00+07:00');
    const stMs = Math.max(Date.now() - 2 * 3600000, dayStart);
    const st = new Date(stMs).toISOString(), en = new Date(Math.max(Date.now() - 3600000, stMs + 1800000)).toISOString();
    const y0 = new Date(Date.parse(today + 'T09:00:00+07:00') - 86400000).toISOString(), y1 = new Date(Date.parse(today + 'T10:00:00+07:00') - 86400000).toISOString();
    rows.push(['SCH-SY1', 'PT-A', 'Ani Anggraini', '6281111111111', st, en, '', 'completed', 'C-1', 'Rizky', '', '']);
    rows.push(['SCH-SY2', 'PT-A', 'Ani Anggraini', '6281111111111', y0, y1, '', 'completed', 'C-1', 'Rizky', '', '']);
    const bench = n => [{ exId: '0025', gerakan: 'Bench press', bodyPart: 'chest', target: 'pectorals', sets: Array(n).fill({ berat: 40, rep: 10 }) }];
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      env.call('saveWorkoutLog', adminTok, 'PT-A', today, 'SCH-SY1', bench(4));   // tiap ukuran mulai dari 4 set
      const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: vp, wait: 1500 });
      const page = adm.page;
      await page.evaluate(() => window.openScheduleDetail('SCH-SY1'));
      await page.waitForTimeout(1500);
      const t1 = (await page.textContent('#detail-workout').catch(() => '')) || '';
      check(t1.includes('Detail latihan') && !t1.includes('Catat latihan') && t1.includes('Bench') && t1.includes('4 set'), label + ': a done + logged session shows the workout, not "Catat latihan"');
      await page.click('#btn-sess-wk');
      await page.waitForTimeout(500);
      check(await visible(page, '#sheet-wkday') && (await page.locator('#wd-body .wd-tbl tbody tr').count()) === 4 && await visible(page, '#wd-edit') && (await page.textContent('#wd-foot')).includes('Edit'), label + ': "Detail latihan" opens the read-only view with Edit');
      check(await page.evaluate(() => { const b = document.getElementById('wd-body'); return b.scrollWidth <= b.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1; }), label + ': the workout view has no sideways scroll');
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(400);
      await page.evaluate(() => window.openScheduleDetail('SCH-SY2'));
      await page.waitForTimeout(1500);
      const t2 = (await page.textContent('#detail-workout').catch(() => '')) || '';
      check(t2.includes('belum dicatat') && t2.includes('Catat latihan'), label + ': a done session without a log offers "Catat latihan"');
      check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), label + ': session detail has no sideways scroll');
      if (vp === MOBILE) {
        await page.evaluate(() => window.openProfile('PT-A'));
        await page.waitForTimeout(1200);
        await page.evaluate(() => window.cpTab('latihan'));
        await page.waitForTimeout(800);
        await page.click('#cp-wk-hist button.wd-hrow');
        await page.waitForTimeout(500);
        check(await visible(page, '#sheet-wkday') && (await page.locator('#wd-body .wd-ex').count()) === 1, 'client page: a history row opens the view, not the editor');
        await page.evaluate(() => window.closeModal());
        await page.waitForTimeout(400);
        await page.evaluate(() => window.workoutOpenAdmin('PT-A'));
        await page.waitForTimeout(600);
        check(await visible(page, '#sheet-wkday') && await visible(page, '#wd-more') && !(await visible(page, '#wl-screen')) && (await page.textContent('#wd-foot')).includes('Lanjutkan latihan'), '"Mulai latihan" with today logged shows today first (Lanjutkan latihan)');
        await page.evaluate(() => window.closeModal());
        await page.waitForTimeout(400);
        // Kartu bagikan: angka periode 4 set → diubah jadi 2 di perangkat lain → cek versi → kartu 2 set.
        const sets1 = await page.evaluate(d => window.shareSrcFor('PT-A').loadPeriod('tanggal:' + d).then(r => r.workout.sets), today);
        env.call('saveWorkoutLog', adminTok, 'PT-A', today, 'SCH-SY1', bench(2));
        await page.evaluate(() => window.panelVerCheck(true));
        await page.waitForTimeout(2500);
        const sets2 = await page.evaluate(d => window.shareSrcFor('PT-A').loadPeriod('tanggal:' + d).then(r => r.workout.sets), today);
        check(sets1 === 4 && sets2 === 2, 'share card: 4 sets edited to 2 shows 2 (got ' + sets1 + ' → ' + sets2 + ')');
        check(await page.evaluate(d => window.wkdDay('admin', 'PT-A', d).items[0].sets.length, today) === 2, 'client page: the newer log arrives through the version check');
      }
      noErrors(adm.errors);
      await adm.context.close();
    }
    const pub = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: memberTok }, { viewport: MOBILE, wait: 2500 });
    const n0 = await pub.page.evaluate(d => { const w = window.myWorkout && window.myWorkout.data; const x = w && w.days.find(y => y.tanggal === d); return x ? x.items[0].sets.length : -1; }, today);
    env.call('saveWorkoutLog', adminTok, 'PT-A', today, 'SCH-SY1', bench(3));
    await pub.page.evaluate(() => window.portalVerCheck(true));
    await pub.page.waitForTimeout(2500);
    const n1 = await pub.page.evaluate(d => { const w = window.myWorkout && window.myWorkout.data; const x = w && w.days.find(y => y.tanggal === d); return x ? x.items[0].sets.length : -1; }, today);
    check(n0 === 4 && n1 === 3, 'portal: a coach save reaches the open portal without reload (got ' + n0 + ' → ' + n1 + ')');
    noErrors(pub.errors);
    await pub.context.close();
  })().catch(sectionCrash);

  // ── Fase AN (T-3502): susun program satu layar — jumlah ketukan, salin, urungkan, draf, seret, papan ketik, kontras ───────
  if (mine('Susun program (satu layar)', 34)) await (async () => {
    const PARTS = [['chest', 'h-press'], ['back', 'v-pull'], ['upper legs', 'squat'], ['shoulders', 'v-press']];
    const LIB = { v: 5, base: 'data:image/gif;base64,', credit: 'test', pm: {}, pa: {}, items: PARTS.flatMap((x, a) => Array.from({ length: 6 }, (_, k) => ({ id: '9' + a + '0' + k, n: x[0] + ' lift ' + 'ABCDEF'[k], r: x[0] + ' ' + k, b: x[0], q: 'barbell', t: 'x', p: x[1], m: [['x'], []], g: 'R0lGODlhAQABAAAAACw=' }))) };
    const lib = page => page.route('https://xnk.my.id/exercises/exercises.min.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(LIB) }));
    const env = richEnv(), tok = env.adminToken();
    const it = (n, x) => Object.assign({ gerakan: n, set: 4, jenis: 'beban', repMin: 6, repMax: 10, kg: 40, rest: 120 }, x);
    env.call('saveMemberProgram', tok, 'PT-B', [
      { hari: 'Push', items: [it('chest lift A', { exId: '9000', kg: 62.5, catatan: 'Siku rapat', ss: 'C' }), it('shoulders lift A', { exId: '9300', ss: 'C' }), it('Kursi dinding coach', { jenis: 'waktu', repMin: 45, repMax: '', kg: '' })] },
      { hari: 'Legs', items: [it('upper legs lift A', { exId: '9200', skema: [{ rep: 10, kg: 40, w: 1 }, { rep: 5, kg: 80, w: 0 }] })] }]);
    env.call('setClientProgramAuto', tok, 'PT-A', { auto: false, pantangan: ['lutut'] });
    const rowsOf = id => env.sheet('ProgramItems').rows.slice(1).filter(r => r[1] === id && !r[19]).map(r => r.filter((x, k) => k !== 0 && k !== 10));
    const S = '#modal-program ', item = (d, i) => S + '.pf-item[data-d="' + d + '"][data-i="' + i + '"]';
    const names = page => page.evaluate(() => [...document.querySelectorAll('#prg-form .pf-day')].map(d => [...d.querySelectorAll('.pf-sum b')].map(b => b.textContent)));
    const undo = async page => { await page.evaluate(() => window.pbUndo()); await page.waitForTimeout(150); };
    const calls = [];
    const { page, context, errors } = await openPage(browser, env, '/Index', calls, { xnk_admin_token: tok }, { viewport: { width: 1366, height: 768 }, wait: 1200, reducedMotion: 'reduce' });
    await lib(page);
    let taps = 0;
    const tap = async sel => { taps++; await page.click(sel); await page.waitForTimeout(120); };
    const openAt = async id => { await page.evaluate(x => { window.navigate('clients'); window.openProfile(x); window.cpTab('latihan'); }, id); await page.waitForTimeout(700); };
    const editor = async () => { await tap('#profile-program-wrap .cp-link:has-text("Atur program")'); await page.waitForTimeout(250); await tap('#cpp-body .cpm-row >> nth=0'); await page.waitForTimeout(400); };
    // 1. Program 4 hari, 20 gerakan.
    await openAt('PT-A');
    await editor();
    await tap(S + '.pb-nums button >> nth=3');
    for (let d = 0; d < 4; d++) {
      await tap(S + '.pf-day[data-d="' + d + '"] .pb-add'); await page.waitForTimeout(250);
      taps++; await page.selectOption('#exs-part', PARTS[d][0]); await page.waitForTimeout(150);
      for (let i = 0; i < 5; i++) await tap('#exs-list .ex-pick >> nth=' + i);
      if (!d) { const b = await page.locator('#ex-search').boundingBox(), lit = await brightness(page, b.x + 6, b.y + b.height / 2); check(lit > 230, 'program builder: the search sheet lies above the dim layer (brightness ' + Math.round(lit) + ')'); }
      await tap('#exs-add'); await page.waitForTimeout(200);
    }
    const nm = await names(page);
    const board = await page.evaluate(() => { const b = document.getElementById('prg-form').getBoundingClientRect(); return [...document.querySelectorAll('#prg-form .pf-day')].every(d => { const r = d.getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1 && r.bottom <= b.bottom + 1; }); });
    check(nm.length === 4 && nm.every(x => x.length === 5) && board, 'program builder: 4 days with 5 exercises each, all days in view on a laptop');
    check((await page.locator(S + '.pf-item.open').count()) === 0 && (await page.textContent(item(0, 0))).includes('3 × 8–12'), 'program builder: new exercises stay closed lines with a start value');
    check((await page.textContent(item(2, 0))).includes('Pantangan lutut') && !(await page.textContent(item(0, 0))).includes('Pantangan'), 'program builder: an exercise on the avoid list is marked on its line');
    check((await page.textContent('#prg-who')).endsWith('Tersimpan di perangkat'), 'program builder: the line under the title says the draft is kept on the device');
    // 2. Draf tetap ada setelah halaman dimuat ulang (belum disimpan ke server).
    await page.waitForTimeout(100);
    await page.reload(); await page.waitForTimeout(1200);
    await openAt('PT-A');
    check((await page.evaluate(() => { window.openProgramEditor('PT-A'); return 1; })) && (await page.waitForTimeout(500), JSON.stringify(await names(page)) === JSON.stringify(nm)) && rowsOf('PT-A').length === 0 && (await page.textContent('#pb-note')).includes('Melanjutkan draf'), 'program builder: the draft is back after a reload, nothing was sent yet');
    await tap('#prg-save'); await page.waitForTimeout(500);
    // A busy CI runner may need longer than 0.5 s to close the sheet; the checks below stay the same.
    await page.waitForFunction(() => !localStorage.getItem('xnk_prog_draft:PT-A') && document.getElementById('modal-program').classList.contains('hide'), null, { timeout: 5000 }).catch(() => {});
    check(taps <= 40 && rowsOf('PT-A').length === 20 && rowsOf('PT-A').every(r => r[14] === 90 || r[13] === 90), 'program builder: 4 days and 20 exercises (sets, reps, rest) saved in ' + taps + ' taps (limit 40, old editor 79)');
    check(!(await page.evaluate(() => localStorage.getItem('xnk_prog_draft:PT-A'))) && !(await visible(page, '#modal-program')), 'program builder: saving closes the screen and clears the draft');
    // 3. Simpan tanpa mengubah apa pun = baris yang sama.
    const same0 = JSON.stringify(rowsOf('PT-B'));
    await page.evaluate(() => window.openProgramEditor('PT-B')); await page.waitForTimeout(500);
    await page.click('#prg-save'); await page.waitForTimeout(500);
    check(JSON.stringify(rowsOf('PT-B')) === same0 && rowsOf('PT-B').length === 4, 'program builder: an unchanged program is stored as the same rows (superset, set scheme, 62.5 kg, note)');
    // 4. Salin hari, duplikat, urungkan.
    await page.evaluate(() => window.openProgramEditor('PT-A')); await page.waitForTimeout(500);
    const n0 = JSON.stringify(await names(page));
    await page.click(S + 'button[aria-label="Menu Hari A"]'); await page.waitForTimeout(300);
    await page.click('#sheet-prog .cpm-row:has-text("Salin ke hari lain")'); await page.waitForTimeout(150);
    check((await page.textContent('#pbs-body')).includes('Mengganti 5 gerakan'), 'copy day: the list says what will be replaced');
    await page.click('#sheet-prog .cpm-row:has-text("Hari C")'); await page.waitForTimeout(300);
    let now = await names(page);
    check(JSON.stringify(now[2]) === JSON.stringify(now[0]) && (await visible(page, '#modal-program')), 'copy day: Hari A is now also in Hari C');
    await undo(page);
    check(JSON.stringify(await names(page)) === n0, 'undo: Hari C is back');
    await page.evaluate(() => window.pbDayDup(0)); await page.waitForTimeout(200);
    now = await names(page);
    check(now.length === 5 && JSON.stringify(now[1]) === JSON.stringify(now[0]) && (await page.locator(S + '.pf-hari').evaluateAll(l => l.map(x => x.value))).join() === 'Hari A,Hari E,Hari B,Hari C,Hari D', 'duplicate day: a new day with its own name next to the first');
    await undo(page);
    // 5. Hapus + urungkan sepuluh langkah, terapkan ke semua.
    for (let k = 0; k < 11; k++) { const d = k < 5 ? 0 : (k < 10 ? 1 : 2); await page.evaluate(x => window.pfDel(x, 0), d); }
    let u = 0; while (u < 20 && await page.evaluate(() => !document.querySelector('#modal-program .pb-undo').disabled)) { await page.evaluate(() => window.pbUndo()); u++; }
    now = await names(page);
    check(u === 10 && now[0].length === 4 && now[1].length === 5, 'undo: the last ten steps come back');
    await page.evaluate(() => window.pbDrop()); await page.waitForTimeout(200);
    check(JSON.stringify(await names(page)) === n0, 'discard: back to the saved program');
    await page.click(item(0, 1) + ' .pf-sum'); await page.waitForTimeout(150);
    await page.fill(S + '[data-pf="d0i1.set"]', '5'); await page.fill(S + '[data-pf="d0i1.rest"]', '75');
    await page.click(item(0, 1) + ' button:has-text("Samakan semua")'); await page.waitForTimeout(300);
    await page.click('#sheet-prog button[type=submit]'); await page.waitForTimeout(300);
    check((await page.locator(S + '.pf-day[data-d="0"] .pf-sumtxt').allTextContents()).every(x => x === '5 × 8–12') && (await page.textContent(item(1, 0))).includes('3 ×'), 'apply to all: sets, reps and rest go to the whole day only');
    // 6. Seret dan papan ketik.
    const grip = async (d, i) => { const b = await page.locator(item(d, i) + ' .drag-grip').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const drag = async (from, to, dy) => { const a = await grip(...from), b = await grip(...to); await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move(a[0] + 5, a[1] + 5); await page.mouse.move(b[0], b[1] + dy, { steps: 6 }); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(150); };
    if (await page.locator(S + '.pf-item.open').count()) { await page.click(S + '.pf-item.open .pf-sum'); await page.waitForTimeout(120); }
    let b4 = await names(page);
    await drag([0, 0], [0, 2], 12); now = await names(page);
    check(now[0].join() === [b4[0][1], b4[0][2], b4[0][0], b4[0][3], b4[0][4]].join(), 'drag: an exercise moves inside its day');
    b4 = now; await drag([0, 0], [1, 1], -12); now = await names(page);
    check(now[0].length === 4 && now[1].length === 6 && now[1][1] === b4[0][0], 'drag: an exercise moves to another day at the dropped place');
    b4 = now; await page.focus(item(1, 1) + ' .pf-sum');
    await page.keyboard.press('Alt+ArrowUp'); await page.waitForTimeout(120);
    await page.keyboard.press('Alt+ArrowRight'); await page.waitForTimeout(120); now = await names(page);
    check(now[1].length === 5 && now[2][now[2].length - 1] === b4[1][1] && (await page.evaluate(() => document.activeElement.classList.contains('pf-sum') && document.activeElement.closest('.pf-item').dataset.d)) === '2', 'keyboard: Alt + arrows move an exercise up and to the next day, focus follows');
    await page.click(item(2, 0) + ' .pf-sum'); await page.waitForTimeout(120);
    await page.selectOption(item(2, 0) + ' select.pf-to', '3'); await page.waitForTimeout(150);
    check((await names(page))[3].length === 6, 'select: "Pindah ke…" moves an exercise to another day');
    // 7. Salin dari klien lain: tanpa beban, tanpa superset rusak, bisa diurungkan.
    b4 = JSON.stringify(await names(page));
    await page.click(S + '.pb-coach:has-text("Salin dari")'); await page.waitForTimeout(300);
    await page.click('#sheet-prog .cpm-row:has-text("Klien lain")'); await page.waitForTimeout(150);
    await page.fill('#pbs-q', 'bud'); await page.click('#pbs-list .cpm-row'); await page.waitForTimeout(500);
    now = await names(page);
    const txt = await page.textContent('#prg-form');
    check(now.length === 2 && now[0].length === 3 && !/\d kg/.test(txt) && txt.includes('4 × 6–10') && txt.includes('Superset') && (await page.textContent('body')).includes('disalin tanpa beban'), 'copy from a client: days, sets, reps and superset, never the weights');
    await undo(page);
    check(JSON.stringify(await names(page)) === b4, 'copy from a client: one undo brings the old program back');
    // 7b. Tombol Template + cari: menemukan template di semua level dan alat, dimuat ke papan.
    await page.click('#pb-tpl-open'); await page.waitForSelector('#pbs-tpl .pb-two');
    await page.selectOption('#pbs-tpl select[aria-label="Level"]', 'lanjutan');
    await page.type('#pbs-tq', 'legs push'); await page.waitForTimeout(150);
    const found = await page.locator('#pbs-tpl .pb-two ~ .cpm-list .cpm-row b').allTextContents();
    check(found.length >= 2 && found.every(x => x.startsWith('Push Pull Legs')) && await page.evaluate(() => document.activeElement.id === 'pbs-tq' && document.querySelector('#pbs-tpl select').value === ''), 'templates: the search finds every level, words in any order, and keeps the keyboard open ' + JSON.stringify(found));
    await page.fill('#pbs-tq', 'zzz'); check((await page.textContent('#pbs-tpl')).includes('Tidak ada template yang cocok.'), 'templates: a search without results says so');
    await page.fill('#pbs-tq', 'di rumah'); await page.waitForTimeout(100);
    const home = await page.textContent('#pbs-tpl .pb-two ~ .cpm-list .cpm-row');
    await page.click('#pbs-tpl .pb-two ~ .cpm-list .cpm-row'); await page.waitForTimeout(500);
    check(/Badan & band|Dumbbell di rumah/.test(home) && (await names(page)).length > 0 && JSON.stringify(await names(page)) !== b4 && !(await visible(page, '#sheet-prog')), 'templates: a home template shows its equipment and loads with it');
    await undo(page);
    check(JSON.stringify(await names(page)) === b4, 'templates: one undo brings the old program back');
    // 8. Salin ke klien lain: bertanya dulu bila programnya diganti.
    await page.click(S + 'button[aria-label="Menu program"]'); await page.waitForTimeout(300);
    await page.click('#sheet-prog .cpm-row:has-text("Salin ke klien lain")'); await page.waitForTimeout(150);
    await page.fill('#pbs-q', 'bud'); await page.click('#pbs-list .cpm-row'); await page.waitForTimeout(500);
    const ask = await page.textContent('#pbs-body'), kept = JSON.stringify(rowsOf('PT-B')) === same0;
    await page.click('#pbs-go'); await page.waitForTimeout(500);
    const sent = rowsOf('PT-B');
    check(ask.includes('diganti') && kept && sent.length === 20 && sent.every(r => r[13] === '' || r[13] === 90 || r[13] === 75) && sent.every(r => r[12] === ''), 'copy to a client: says the program is replaced, writes only after the tap, without weights ' + JSON.stringify(sent[0]));
    await page.evaluate(() => window.pbDrop());
    // 9. Kontras, ukuran teks, target sentuh: PC dan HP, terang dan gelap, dengan satu gerakan terbuka.
    const look = async (pg, label) => {
      await pg.evaluate(() => window.pfToggle(0, 0)); await pg.waitForTimeout(200);
      const r = await pg.evaluate(() => {
        const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgb = v => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = v; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
        const mix = (a, b) => [0, 1, 2].map(k => a[k] * a[3] + b[k] * (1 - a[3]));
        const lum = c => { const k = c.slice(0, 3).map(x => x / 255).map(x => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
        const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const bgOf = el => { const st = []; for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] > 0) st.push(c); if (c[3] > 0.98) break; } return st.reverse().reduce((b, c) => mix(c, b), [255, 255, 255]); };
        const root = document.getElementById('modal-program'), out = { main: 99, small: 99, font: 99, edge: 99, touch: 99, bad: [], pill: 0 };
        root.querySelectorAll('*').forEach(el => {
          const b = el.getBoundingClientRect(), cs = getComputedStyle(el);
          if (!b.width || !b.height || cs.visibility === 'hidden' || el.closest('svg') || el.disabled || el.tagName === 'OPTION') return;
          const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || /^(INPUT|SELECT)$/.test(el.tagName);
          if (own) {
            const bg = bgOf(el), q = ratio(mix(rgb(cs.color), bg), bg), fs = parseFloat(cs.fontSize), small = fs < 14 || cs.color === 'rgb(255, 0, 0)' || el.classList.contains('pb-warn');
            out.font = Math.min(out.font, fs); if (small) out.small = Math.min(out.small, q); else out.main = Math.min(out.main, q);
            if (q < (small ? 4.5 : 7) || fs < 13) out.bad.push(el.tagName + '.' + el.className + ' ' + q.toFixed(1) + ' ' + fs);
          }
          if (el.matches('.pf-day, .pf-num .input, .pb-add, .pb-tools .btn, .pf-line .select')) { const q = ratio(rgb(cs.borderTopColor), bgOf(el.parentElement)); out.edge = Math.min(out.edge, q); if (q < 3) out.bad.push('edge ' + el.className + ' ' + q.toFixed(1)); }
          if (el.tagName === 'BUTTON') { out.touch = Math.min(out.touch, b.height, b.width); if (Math.min(b.height, b.width) < 43.5) out.bad.push('touch ' + el.className); if (parseFloat(cs.borderTopLeftRadius) >= b.height / 2 && b.width > b.height * 1.3) { out.pill++; out.bad.push('pill ' + el.className); } }
        });
        return out;
      });
      check(!r.bad.length && (await overflowX(pg)) <= 0 && (await pg.evaluate(() => document.getElementById('modal-program').scrollWidth - document.getElementById('modal-program').clientWidth)) <= 0,
        'program builder look, ' + label + ': text ' + r.main.toFixed(1) + ':1, small ' + r.small.toFixed(1) + ':1, smallest ' + r.font + ' px, edges ' + r.edge.toFixed(1) + ':1, touch ' + Math.round(r.touch) + ' px, no pills, no sideways scroll ' + r.bad.slice(0, 6).join(' | '));
      await shot(pg, 'admin-program-builder-' + label.replace(/\W+/g, '-'));
    };
    await look(page, 'laptop light');
    // 10. Keluar menghapus semua draf.
    await page.evaluate(() => { window.pfDel(0, 0); window.pbClose(); }); await page.waitForTimeout(400);
    const d1 = await page.evaluate(() => !!localStorage.getItem('xnk_prog_draft:PT-A'));
    await page.evaluate(() => window.pbForget());
    check(d1 && !(await page.evaluate(() => Object.keys(localStorage).some(k => k.indexOf('xnk_prog_draft:') === 0))), 'program builder: closing keeps the draft, logging out removes it');
    check(errors.length === 0, 'program builder: no page errors (' + errors.join(' | ') + ')');
    // Program otomatis yang diubah coach: status di halaman klien langsung "Program coach".
    env.call('regenerateProgram', tok, 'PT-B');
    await page.reload(); await page.waitForTimeout(1200); await openAt('PT-B');
    const pillOf = () => page.textContent('#profile-program-wrap .cp-sec-r .pill');
    const pill0 = await pillOf();
    await page.evaluate(() => window.openProgramEditor('PT-B')); await page.waitForTimeout(500);
    await page.click('#prg-save'); await page.waitForTimeout(600);
    check(pill0.startsWith('Otomatis') && (await pillOf()) === 'Program coach', 'program builder: an automatic program saved by the coach is shown as "Program coach" at once');
    await context.close();
    await Promise.all([['laptop dark', { width: 1366, height: 768 }, 'dark', false], ['phone light', MOBILE, 'light', true], ['phone dark', MOBILE, 'dark', true]].map(async ([label, viewport, colorScheme, touch]) => {
      const o = await openPage(browser, env, '/Index', [], { xnk_admin_token: tok }, { viewport, colorScheme, touch, wait: 1200, reducedMotion: 'reduce' });
      await lib(o.page);
      await o.page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-A'); window.cpTab('latihan'); }); await o.page.waitForTimeout(700);
      await o.page.evaluate(() => window.openProgramEditor('PT-A')); await o.page.waitForTimeout(600);
      await look(o.page, label);
      if (touch && colorScheme === 'light') {
        await o.page.evaluate(() => window.pbJump(3)); await o.page.waitForTimeout(300);
        check(await o.page.evaluate(() => { const a = document.querySelector('.pf-day[data-d="3"]').getBoundingClientRect(), b = document.getElementById('prg-form').getBoundingClientRect(); return a.top < b.bottom - 80 && a.bottom > b.top; }), 'program builder phone: the days stack and every day can be reached');
        await o.page.evaluate(() => window.pfAddTo(0)); await o.page.waitForTimeout(400);
        await o.page.tap('#exs-list .ex-pick >> nth=0'); await o.page.tap('#exs-list .ex-pick >> nth=1'); await o.page.tap('.exs-day >> nth=2'); await o.page.waitForTimeout(100);
        check(/2 .*Hari A, C/.test(await o.page.textContent('#exs-add')), 'add many: the button names the count and the days (' + (await o.page.textContent('#exs-add')) + ')');
        const had = await names(o.page); await o.page.tap('#exs-add'); await o.page.waitForTimeout(400); const got = await names(o.page);
        check(got[0].length === had[0].length + 2 && got[2].length === had[2].length + 2 && got[1].length === had[1].length, 'add many: two exercises land in both chosen days');
      }
      check(o.errors.length === 0, 'program builder ' + label + ': no page errors (' + o.errors.join(' | ') + ')');
      await o.context.close();
    }));
  })().catch(sectionCrash);

  // ── T-3506: lembar "Yang baru", sekali per perangkat, hanya panel coach ───────────────────────
  if (mine('Yang baru (sekali per perangkat)', 28)) await (async () => {
    const env = richEnv();
    Object.assign(env.props, { FIN_ENABLED: 'true', KABAR_KLIEN: 'true', PUSH_VAPID_PUBLIC: 'B'.repeat(87), PUSH_RELAY_SECRET: 'r'.repeat(32) });
    const store = { xnk_admin_token: env.adminToken() };
    // One layer at a time, like a person: the back stack moves asynchronously.
    const home = async page => {
      for (const step of ["if (!document.getElementById('sheet-layer').classList.contains('hide')) window.closeModal()", 'window.closeDetail()', "window.navigate('dashboard')"]) {
        await page.evaluate(step); await page.waitForTimeout(700);
      }
    };
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const o = await openPage(browser, env, '/Index', [], store, { viewport: vp, wait: 1500, baru: true }), page = o.page;
      await page.waitForSelector('#sheet-baru:not(.hide)', { timeout: 8000 });
      await page.waitForTimeout(500);
      const st = await page.evaluate(() => ({ rows: document.querySelectorAll('#baru-body .nb-row').length, seen: Number(localStorage.getItem('xnk_baru')),
        low: [...document.querySelectorAll('#baru-body .btn')].filter(b => b.getBoundingClientRect().height < 44).length,
        wide: document.getElementById('baru-body').scrollWidth > document.getElementById('baru-body').clientWidth }));
      check(st.rows === 2 && st.seen > 0 && !st.low && !st.wide, label + ': "Yang baru" opens by itself with its items, 44 px buttons, no sideways scroll (' + JSON.stringify(st) + ')');
      await shot(page, 'yang-baru-' + label);
      const where = [];
      for (let i = 0; i < 2; i++) {
        if (i) { await home(page); await page.evaluate(() => window.baruOpen()); }
        await page.waitForTimeout(500);
        await page.click('#baru-body .nb-row:nth-child(' + (i + 1) + ') .btn');
        await page.waitForTimeout(900);
        where.push(await page.evaluate(() => [document.getElementById('sheet-awal').classList.contains('hide') ? '' : 'laporan', document.getElementById('km-lemak').getBoundingClientRect().height >= 43.5 ? 'timbangan' : ''].join('|')));
      }
      check(where[0] === 'laporan|' && where[1] === '|timbangan',
        label + ': each Lihat opens its own screen (' + where.join('  ') + ')');
      await home(page);
      check(page.url().startsWith(ORIGIN), label + ': closing everything stays inside the app');
      await page.evaluate(() => window.baruMaybe());
      await page.waitForTimeout(2200);
      check(await page.evaluate(() => document.getElementById('sheet-layer').classList.contains('hide') || document.getElementById('sheet-baru').classList.contains('hide')), label + ': it does not come back on this device');
      noErrors(o.errors);
      await o.context.close();
    }
    const pub = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_A) }, { viewport: MOBILE, wait: 4000, baru: true });
    check(await pub.page.evaluate(() => { const e = document.getElementById('sheet-baru'); return !!window.publicLoggedMember && (!e || e.classList.contains('hide')); }), 'a client never sees it');
    await pub.context.close();
  })().catch(sectionCrash);

  // ── Fase AS Wave 2 (T-3751): spanduk pesan, rekor dengan pelat, struk, lonceng klien, pesan kecil ─────────────
  if (mine('Pesan di aplikasi klien', 57)) await (async () => {
    for (const [vp, label, scheme] of [[MOBILE, 'phone', 'light'], [MOBILE, 'phone dark', 'dark'], [DESKTOP, 'desktop', 'light']]) {
      const env = richEnv();
      Object.assign(env.props, { KABAR_KLIEN: 'true', PUSH_VAPID_PUBLIC: 'B'.repeat(87), PUSH_RELAY_SECRET: 'r'.repeat(32) });
      const o = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_A) }, { viewport: vp, colorScheme: scheme, wait: 3500 }), page = o.page;
      const box = sel => page.evaluate(q => { const e = document.querySelector(q), r = e && e.getBoundingClientRect(); return r && { l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight }; }, sel);
      const inside = b => !!b && b.l >= 0 && b.r <= b.w && b.t >= 0 && b.b <= b.h;
      await page.evaluate(() => window.pesanShow({ title: window.coachLabel(window.coaches[0].name), body: 'Sesi baru: Rab 30 Des jam 10.00\nBawa sepatu datar ya', url: '' }));
      await page.waitForTimeout(1900);
      check(inside(await box('#bn')) && /Bawa sepatu datar ya/.test(await page.textContent('#bn')) && (await page.locator('#bn .avatar').count()) === 1, label + ': the message banner fits and ends on the coach photo');
      await shot(page, 'pesan-spanduk-' + label.replace(' ', '-'));
      await page.waitForFunction(() => !document.getElementById('bn'), null, { timeout: 7000 });
      check(true, label + ': the banner leaves by itself');
      const plates = await page.evaluate(() => [102.5, 60, 20, 61, 300].map(k => window.rekorPlates(k)));
      check(JSON.stringify(plates) === JSON.stringify([[25, 15, 1.25], [20], null, null, [25, 25, 25, 25, 25, 15]]), label + ': plates add up to the weight, or the number climbs alone (' + JSON.stringify(plates) + ')');
      const url = page.url();
      await page.evaluate(() => { window.__next = 0; window.rekorShow({ id: 'uji|1', g: 'Bench Press (Barbell)', kg: 102.5, rep: 5, dari: 100, n: 1, bar: true }, { close: () => { window.__next++; } }); });
      await page.waitForTimeout(3300);
      check(inside(await box('.rk-card')) && (await page.textContent('.rk-num')).replace(/\s+/g, ' ').trim() === '102,5 kg' && (await page.locator('.rk-pl').count()) === 6, label + ': the record ends on its weight with every plate on the bar');
      check(!(await page.evaluate(() => window.rekorNew({ id: 'uji|1' }))), label + ': one record is celebrated once');
      check(await page.evaluate(() => [...document.querySelectorAll('.rk button')].every(b => b.getBoundingClientRect().height >= 44)), label + ': record buttons are 44 px');
      await shot(page, 'pesan-rekor-' + label.replace(' ', '-'));
      if (vp === MOBILE) await page.goBack(); else await page.keyboard.press('Escape');
      await page.waitForTimeout(700);
      check(!(await page.locator('#rk').count()) && (await page.evaluate(() => window.__next)) === 1 && page.url() === url, label + ': back / Esc closes only the record and opens what follows');
      await page.evaluate(() => window.showToast('Gagal: jam itu sudah diambil klien lain.'));
      await page.waitForTimeout(4200);
      const toast = await page.evaluate(() => { const e = document.getElementById('toast'); return [e.classList.contains('show'), parseFloat(getComputedStyle(e).borderTopLeftRadius)]; });
      check(toast[0] && toast[1] <= 14, label + ': a refusal stays longer, and the small message is not a pill (' + toast + ')');
      noErrors(o.errors);
      await o.context.close();
    }
  })().catch(sectionCrash);

  if (mine('Notifikasi coach dan istirahat di layar kunci', 28)) await (async () => {
    for (const [vp, label, scheme] of [[MOBILE, 'phone', 'light'], [MOBILE, 'phone dark', 'dark'], [DESKTOP, 'desktop', 'light']]) {
      const env = richEnv();
      Object.assign(env.props, { PUSH_VAPID_PUBLIC: 'B'.repeat(87), PUSH_RELAY_SECRET: 'r'.repeat(32) });
      const o = await openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: vp, colorScheme: scheme, wait: 3500 }), page = o.page;
      const say = (kind, senyap) => page.evaluate(a => window.xnkPesan({ title: 'Ani booking sesi', body: 'Rab 30 Des 10:00', url: '/?buka=jadwal', kind: a[0], senyap: a[1] }), [kind, senyap]);
      check(!(await say('ulasan', true)) && !(await say('tes', false)), label + ': silent alerts and the test stay normal notifications');
      check(await say('booking', false), label + ': a new booking opens the banner in the panel');
      await page.waitForTimeout(1900);
      const b = await page.evaluate(() => { const r = document.getElementById('bn').getBoundingClientRect(), g = document.querySelector('#bn .bn-g svg'); return { in: r.left >= 0 && r.right <= innerWidth && r.top >= 0, icon: !!g, wide: document.documentElement.scrollWidth > innerWidth }; });
      check(b.in && b.icon && !b.wide, label + ': it fits and shows the icon of its type');
      await shot(page, 'coach-spanduk-' + label.replace(' ', '-'));
      await page.click('#bn'); await page.waitForTimeout(900);
      check((await page.evaluate(() => window.currentView)) === 'calendar', label + ': a tap opens the schedule');
      noErrors(o.errors);
      await o.context.close();
    }
    // Istirahat: aplikasi Android palsu mencatat apa yang diminta halaman.
    const env = richEnv();
    const o = await openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: MOBILE, wait: 3000 }), page = o.page;
    await page.evaluate(() => { window.__r = []; window.XNKRest = { start: j => { window.__r.push(JSON.parse(j)); return '1'; }, stop: () => { window.__r.push('stop'); } };
      window.__vis = v => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }; });
    await page.evaluate(() => window.wlStart({ mode: 'admin', memberId: 'PT-A', hari: '', fresh: true })); await page.waitForTimeout(1500);   // data klien ikut dimuat
    await page.evaluate(() => {
      window.programSetAdmin('PT-A', { days: [{ hari: 'Uji', items: [{ exId: '', gerakan: 'Bench Press (Barbell)', set: 3, repMin: 8, repMax: 12, kg: '60', rest: '', ss: '', jenis: 'beban', skema: [], catatan: '', video: '' }] }], text: '' });
      window.wlStart({ mode: 'admin', memberId: 'PT-A', hari: 'Uji', fresh: true });
    });
    await page.waitForTimeout(2500);
    const got = () => page.evaluate(() => window.__r.splice(0));
    const ready = await page.evaluate(() => !!document.querySelector('#wl-screen .wl-ck'));
    check(ready, 'the logger shows sets to tick');
    if (ready) {
      await page.evaluate(() => { window.wlTimerGo(60); });
      check((await got()).length === 0, 'rest starts: nothing on the lock screen while the page is open');
      await page.evaluate(() => window.__vis('hidden'));
      let r = await got();
      check(r.length === 1 && r[0].judul === 'Istirahat' && /^Bench Press \(Barbell\) · set 1/.test(r[0].berikut) && r[0].akhir > Date.now() + 50000 && r[0].akhir < Date.now() + 61000, 'page hidden: the phone gets the end time and the next set (' + JSON.stringify(r) + ')');
      await page.evaluate(() => window.istirahatDari('tambah'));
      const r2 = await got();
      check(r2.length === 1 && Math.abs(r2[0].akhir - r[0].akhir - 15000) < 50, '+15 detik from the lock screen');
      await page.evaluate(() => window.__vis('visible'));
      check(JSON.stringify(await got()) === '["stop"]', 'page open again: the lock screen timer goes away');
      await page.evaluate(() => { window.__vis('hidden'); window.istirahatDari('lewati'); });
      r = await got();
      check(r.length === 2 && r[1] === 'stop', 'Lewati from the lock screen ends the rest');
      await page.evaluate(() => { window.__vis('visible'); });
    }
    noErrors(o.errors);
    await o.context.close();
  })().catch(sectionCrash);

  // ── T-3181: panduan langkah pertama coach baru (klien, jam kerja, bagikan halaman) ───────────────────────────
  // T-4002: satu baris "Halaman Anda 2 dari 6" di Coach → Profil, lembar enam isian, hilang bila semua terisi.
  if (mine('Halaman Anda', 20)) await (async () => {
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const env = richEnv(); env.props.PUBLIC_URL = 'https://xnkcoach.id/uji/';
      const o = await openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: vp, wait: 1500 }), page = o.page;
      const go = async () => { await page.evaluate(() => { window.navigate('coaches'); window.coachTab('coach'); }); await page.waitForTimeout(500); };
      const left = () => page.evaluate(() => { const e = document.getElementById('coach-check'); return e ? e.textContent.trim() : ''; });
      await go();
      const first = await left();
      check(/^Halaman Anda [0-5] dari 6$/.test(first), label + ': one line says how complete the page is (' + first + ')');
      await page.click('#coach-check'); await page.waitForTimeout(500);
      const rows = await page.evaluate(() => [...document.querySelectorAll('#page-check button')].map(b => ({ h: b.getBoundingClientRect().height, i: !!b.querySelector('svg'), w: document.documentElement.scrollWidth > innerWidth })));
      check(rows.length === 6 && rows.every(r => r.h >= 44 && r.i && !r.w), label + ': six items with an icon (' + JSON.stringify(rows) + ')');
      await shot(page, 'halaman-anda-1-' + label);
      await page.click('#page-check [data-k="kota"]'); await page.waitForTimeout(900);
      check(await page.evaluate(() => document.activeElement.id) === 'coach-towns', label + ': one tap opens the right field');
      await shot(page, 'halaman-anda-2-' + label);
      await page.fill('#coach-towns', 'Banjarnegara, Purbalingga'); await page.selectOption('#coach-home', 'ya');
      await page.click('#modal-add-coach button[type=submit]'); await page.waitForTimeout(1500);
      const c = env.call('getCoaches').find(x => x.towns);
      check(c && c.towns.length === 2 && c.homeVisit === 'ya' && !c.woman, label + ': towns and home visits are stored, "Coach wanita" stays off');
      await go();
      check(Number((await left()).replace(/\D*(\d).*/, '$1')) === Number(first.replace(/\D*(\d).*/, '$1')) + 2, label + ': the count goes up by two');
      await page.click('#coach-check'); await page.waitForTimeout(500); await page.click('#page-check [data-k="harga"]'); await page.waitForTimeout(1200);
      check(await visible(page, '#pkg-root'), label + ': Harga paket opens Paket & Harga');
      await page.evaluate(() => { const x = window.coachesAll.find(y => y.id === window.coachSelfId); Object.assign(x, { photo: 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=', bio: 'Bio', specialty: 'Kekuatan' }); if (!window.priceListData.some(p => p.harga > 0)) window.priceListData.push({ id: 'x', harga: 1000 }); });
      await go();
      check(await left() === '', label + ': the line is gone when all six are filled');
      const old = await page.evaluate(() => { const x = window.coachesAll; x.forEach(c => { delete c.towns; c.bio = ''; }); window.openEditCoachModal(x[0].id);
        return [...document.querySelectorAll('#modal-add-coach [data-halaman]')].filter(e => e.offsetParent).length; });
      await go();
      check(old === 0 && await left() === '', label + ': a server that cannot store the new fields shows neither them nor the line');
      noErrors(o.errors); await o.context.close();
    }
  })().catch(sectionCrash);

  if (mine('Panduan coach baru', 42)) await (async () => {
    const shown = page => page.waitForSelector('#tour-layer:not(.hide)', { timeout: 12000 });
    const hidden = page => page.evaluate(() => document.getElementById('tour-layer').classList.contains('hide'));
    const state = page => page.evaluate(() => { const c = document.getElementById('tour-card').getBoundingClientRect(), s = document.getElementById('tour-spot').getBoundingClientRect();
      return { t: document.getElementById('tour-title').textContent, n: document.querySelector('.tour-n').textContent, low: [...document.querySelectorAll('#tour-card button')].filter(b => b.getBoundingClientRect().height < 44).length,
        fits: c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight, over: !(c.top >= s.bottom || c.bottom <= s.top), wide: document.documentElement.scrollWidth > innerWidth }; });
    const good = (st, t, n) => st.t === t && st.n === n && !st.low && st.fits && !st.over && !st.wide;
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const env = richEnv(); env.props.COACH_TOUR = 'baru'; env.props.PUBLIC_URL = 'https://xnkcoach.id/uji/';
      const store = { xnk_admin_token: env.adminToken() };
      const o = await openPage(browser, env, '/Index', [], store, { viewport: vp, wait: 1500 }), page = o.page;
      await shown(page);
      let st = await state(page);
      check(good(st, 'Tambah klien pertama', '1/3'), label + ': the guide starts with the first client (' + JSON.stringify(st) + ')');
      await shot(page, 'panduan-coach-1-' + label);
      await page.click('#tour-spot'); await page.waitForTimeout(600);
      check(await visible(page, '#modal-add-member') && await hidden(page), label + ': the lit button opens the real form and the guide steps aside');
      await page.evaluate(() => window.closeModal()); await shown(page);
      check((await state(page)).n === '1/3', label + ': closing the form without saving keeps the same step');
      await page.click('#tour-spot'); await page.waitForTimeout(600);
      await page.fill('#member-name', 'Rina Uji'); await page.fill('#member-phone', '81299990001'); await page.click('#member-submit');
      await page.waitForTimeout(1200);
      if (await page.locator('#wa-prompt').count()) { check(await hidden(page), label + ': the guide waits while the WhatsApp offer is open'); await page.click('#wa-prompt button'); }
      await shown(page); st = await state(page);
      check(good(st, 'Atur jam kerja', '2/3') && /^baru\|klien$/.test(env.props.COACH_TOUR), label + ': next is the working hours, and the server knows the step (' + JSON.stringify(st) + ')');
      await page.click('#tour-spot');
      await page.waitForFunction(() => document.getElementById('detail-panel').classList.contains('open') && !document.getElementById('tour-layer').classList.contains('hide'), null, { timeout: 8000 });
      await page.click('#tour-go'); await page.waitForTimeout(600);
      check(await visible(page, '#modal-coach-hours'), label + ': Ubah opens the hours editor');
      await page.evaluate(() => window.saveHours());
      await page.waitForFunction(() => document.getElementById('tour-title') && document.getElementById('tour-title').textContent === 'Bagikan halaman' && !document.getElementById('tour-layer').classList.contains('hide'), null, { timeout: 12000 });
      st = await state(page);
      check(good(st, 'Bagikan halaman', '3/3'), label + ': last is sharing the page (' + JSON.stringify(st) + ')');
      await page.click('#tour-spot'); await page.waitForTimeout(600);
      check(await visible(page, '#sheet-cp-more'), label + ': it opens Halaman saya');
      await page.evaluate(() => window.closeModal()); await page.waitForTimeout(1800);
      check(await hidden(page) && env.props.COACH_TOUR === 'selesai' && await page.evaluate(() => window.currentView) === 'dashboard', label + ': the guide ends on the Dashboard and is stored as finished');
      check(page.url().startsWith(ORIGIN), label + ': the back stack stays inside the app');
      await page.evaluate(() => window.loadAllData()); await page.waitForTimeout(2000);
      check(await hidden(page) && await page.evaluate(() => window.tourCardHtml().includes('tour-replay')), label + ': it does not start again, and Pengaturan → Akun can open it');
      noErrors(o.errors); await o.context.close();
    }
    // Esc = later, x = done for good, Lewati = next step; accounts without the guide see nothing.
    const env = richEnv(); env.props.COACH_TOUR = 'baru'; env.props.PUBLIC_URL = 'https://xnkcoach.id/uji/';
    const store = { xnk_admin_token: env.adminToken() };
    let o = await openPage(browser, env, '/Index', [], store, { viewport: MOBILE, wait: 1500 });
    await shown(o.page); await o.page.click('#tour-card .btn-outline'); await o.page.waitForTimeout(900); await shown(o.page);
    check((await state(o.page)).n === '2/3', 'Lewati goes to the next step');
    await o.page.keyboard.press('Escape'); await o.page.waitForTimeout(1200);
    check(await hidden(o.page) && env.props.COACH_TOUR === 'baru|klien', 'Esc hides it for now, nothing more is stored');
    await o.context.close();
    o = await openPage(browser, env, '/Index', [], store, { viewport: MOBILE, wait: 1500 });
    await shown(o.page);
    check((await state(o.page)).n === '2/3', 'the next visit goes on where it stopped');
    await o.page.click('#tour-card .icon-btn'); await o.page.waitForTimeout(1200);
    check(await hidden(o.page) && env.props.COACH_TOUR === 'selesai', 'x closes it for good');
    noErrors(o.errors); await o.context.close();
    delete env.props.COACH_TOUR;
    o = await openPage(browser, env, '/Index', [], store, { viewport: MOBILE, wait: 3500 });
    check(await hidden(o.page) && await o.page.evaluate(() => window.tourCardHtml() === '' && window.currentView === 'dashboard'), 'an account without the guide sees nothing of it');
    await o.context.close();
  })().catch(sectionCrash);

  // ── Fase AK: rating klien di profil coach, lembar semua ulasan, sembunyikan, tab Ulasan ───────
  if (mine('Rating coach (profil, ulasan, tab Ulasan)', 50)) await (async () => {
    const env = richEnv();
    const adminTok = env.adminToken(), memberTok = env.memberToken(KEY_A);
    const day = n => new Date(Date.now() - n * 86400000).toISOString();
    const texts = ['Latihannya terarah dan jelas.', 'Coach sabar menjelaskan.', '', 'Jadwalnya fleksibel.', 'Rahasia, jangan ditampilkan.'];
    env.ss.seed('SessionRatings', [['ID', 'Schedule ID', 'Member ID', 'Tanggal', 'Bintang', 'Komentar', 'Izin Testimoni', 'Dibuat Pada']].concat(
      [1, 2, 3, 4, 5].map((i, k) => ['RT-' + i, 'SCH-H' + i, 'PT-A', day(i * 3).slice(0, 10), [5, 5, 4, 5, 3][k], texts[k], k === 4 ? '' : 'ya', day(i * 3)])));
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const pub = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: memberTok }, { viewport: vp, wait: 2500 });
      const page = pub.page;
      await page.evaluate(() => window.navigate('public-coaches'));
      await page.waitForTimeout(1800);
      const txt = (await page.textContent('#coach-profile-page').catch(() => '')) || '';
      check(txt.includes('Rating klien') && txt.includes('4,4') && txt.includes('5 ulasan'), label + ': coach profile shows ★ 4,4 · 5 ulasan and the Rating klien card');
      check(!txt.includes('Rahasia'), label + ': an unconsented comment never shows on the profile');
      check(await page.evaluate(() => !document.querySelector('#coach-profile-page .rv-card .btn, #coach-profile-page .rv-card .chip') && !!document.querySelector('#coach-profile-page .rv-card .section-head .cp-link')), label + ': Rating klien has no pill or block buttons, only the head link');
      check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), label + ': coach profile has no sideways scroll');
      await page.click('#coach-profile-page .rv-hero-stat');
      await page.waitForTimeout(1500);
      const sh = (await page.textContent('#rv-body').catch(() => '')) || '';
      check(await visible(page, '#sheet-reviews') && sh.includes('Latihannya terarah') && !sh.includes('Rahasia'), label + ': tapping ★ opens all reviews (consented only)');
      check(await page.evaluate(() => { const b = document.getElementById('rv-body'); return b.scrollWidth <= b.clientWidth + 1; }), label + ': reviews sheet has no sideways scroll');
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(400);
      await idleCheck(page, 'rating ' + label + ' portal coach');
      await animCheck(page, 'rating ' + label + ' portal coach');
      noErrors(pub.errors);
      await pub.context.close();

      const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: vp, wait: 2000 });
      const ap = adm.page;
      await ap.evaluate(() => window.navigate('coaches'));
      await ap.waitForTimeout(1500);
      check(await ap.evaluate(() => !!document.getElementById('coach-seg-ulasan')), label + ': coach hub has the Ulasan tab');
      await ap.evaluate(() => window.coachTab('ulasan'));
      await ap.waitForTimeout(2000);
      const ul = (await ap.textContent('#ct-ulasan').catch(() => '')) || '';
      check(ul.includes('Rahasia') && ul.includes('4,4'), label + ': the Ulasan report shows every review to the coach, unconsented too');
      check(await ap.evaluate(() => !document.querySelector('#ct-ulasan .chip, #ct-ulasan .btn-ghost, #ct-ulasan .btn-outline, #ct-ulasan .pill')), label + ': Ulasan tab has no pill buttons');
      await ap.locator('#ct-ulasan .rv-seg button', { hasText: '3★' }).click();
      await ap.waitForTimeout(300);
      check(await ap.locator('#ct-ulasan .rv-list .rv-item').count() === 1, label + ': the star bar filters the list (3★ = 1 review)');
      await ap.locator('#ct-ulasan .rv-list .rv-item').first().click();
      await ap.waitForTimeout(500);
      const ri = (await ap.textContent('#ri-body').catch(() => '')) || '';
      check(await visible(ap, '#sheet-rv-item') && ri.includes('Rahasia') && ri.includes('tidak mengizinkan') && !(await ap.locator('#ri-show').count()), label + ': tapping an unconsented review opens its sheet without the switch');
      await ap.evaluate(() => window.closeModal());
      await ap.waitForTimeout(300);
      await ap.locator('#ct-ulasan .rv-seg button', { hasText: 'Semua' }).click();
      await ap.waitForTimeout(300);
      check(await ap.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), label + ': Ulasan tab has no sideways scroll');
      await ap.evaluate(() => window.coachTab('klien'));
      await ap.waitForTimeout(300);
      await ap.evaluate(() => window.openCoachPreview());
      await ap.waitForTimeout(1800);
      const n0 = await ap.locator('#coach-preview-body .quote-card.rv-tap').count();
      check(n0 >= 1 && !(await ap.locator('#coach-preview-body .rv-hide-btn, #coach-preview-body .quote-card .btn').count()), label + ': preview quotes are tappable cards without buttons (' + n0 + ')');
      if (n0) {
        await ap.locator('#coach-preview-body .quote-card.rv-tap').first().click();
        await ap.waitForTimeout(500);
        check(await visible(ap, '#sheet-rv-item') && await ap.isChecked('#ri-show'), label + ': a quote opens its sheet with "Tampil di profil" on');
        await ap.click('#sheet-rv-item label.toggle');
        await ap.waitForTimeout(2500);
        await ap.evaluate(() => window.closeModal());
        await ap.waitForTimeout(600);
        const hid = env.sheet('SessionRatings').rows.filter(r => r[8] === 'ya').length;
        check(hid === 1 && await ap.locator('#coach-preview-body .rv-hidden').count() === 1, label + ': hiding a comment saves it and moves it to "Disembunyikan"');
        env.sheet('SessionRatings').rows.forEach((r, i) => { if (i) r[8] = ''; });
        env.call('_bustShared_');
      }
      await ap.evaluate(() => window.closeModal());
      noErrors(adm.errors);
      await adm.context.close();
    }
  })().catch(sectionCrash);

  // ── T-2251: mode baca saja (langganan coach di hub) — pita tenang di panel dan portal ───────
  if (mine('Mode baca saja (pita panel + portal)', 13)) await (async () => {
    const env = richEnv();
    const adminTok = env.adminToken(), memberTok = env.memberToken(KEY_A);
    const off = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { wait: 1500 });
    check(!(await visible(off.page, '#ro-band')), 'read-only off (default): no banner on the panel');
    await off.context.close();
    env.props.HUB_SECRET = 'h'.repeat(40);
    env.call('hubReadonly', 'h'.repeat(40), true, 'Langganan lewat jatuh tempo 2026-11-01.');
    for (const [vp, label] of [[MOBILE, 'phone'], [DESKTOP, 'desktop']]) {
      const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: vp, wait: 1500 });
      const t = (await adm.page.textContent('#ro-band').catch(() => '')) || '';
      check(await visible(adm.page, '#ro-band') && t.includes('Mode baca saja') && t.includes('jatuh tempo 2026-11-01'), 'panel ' + label + ': read-only banner with the owner note');
      check(await adm.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'panel ' + label + ': banner causes no sideways scroll');
      noErrors(adm.errors);
      await adm.context.close();
      const pub = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: memberTok }, { viewport: vp, wait: 1500 });
      const p = (await pub.page.textContent('#ro-band').catch(() => '')) || '';
      check(await visible(pub.page, '#ro-band') && p.includes('hanya bisa dilihat') && !p.includes('jatuh tempo') && !p.includes('Langganan'), 'portal ' + label + ': calm banner, no subscription story for clients');
      noErrors(pub.errors);
      await pub.context.close();
    }
    env.call('hubReadonly', 'h'.repeat(40), false);
    const back = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { wait: 1500 });
    check(!(await visible(back.page, '#ro-band')), 'read-only switched off: banner gone');
    noErrors(back.errors);
    await back.context.close();
  })().catch(sectionCrash);

  // ── Atur dashboard (T-3830) ────────────────────────────────────────────────
  if (mine('Atur dashboard', 17)) await (async () => {
    const setup = () => {
      const env = richEnv();
      env.props.COACH_TARGET_PENDAPATAN = '12000000';
      env.call('requestRenewal', env.memberToken(KEY_A), 'P1', 'C-1');
      return env;
    };
    const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText : ''; }, sel);
    const order = page => page.evaluate(() => Array.from(document.querySelectorAll('#view-dashboard .section-title')).filter(e => e.offsetParent).map(e => e.textContent.trim()));
    // Four sizes side by side, each with its own server.
    await Promise.all([[360, 800, 'light'], [430, 932, 'dark'], [1280, 800, 'light'], [1440, 900, 'dark']].map(async ([w, ht, scheme]) => {
      const env = setup(), adminTok = env.adminToken();
      const calls = [];
      const { page, context, errors } = await openPage(browser, env, '/Index', calls, { xnk_admin_token: adminTok }, { viewport: { width: w, height: ht }, colorScheme: scheme, wait: 1800 });
      const at = 'dashboard ' + w + ' ' + scheme + ': ';
      const first = await order(page);
      check(first.includes('Statistik') && !first.includes('Target bulan ini') && !first.includes('Ulasan klien'), at + 'standard cards, the extra ones are off');
      check(/Rp\s?\d/.test(await text(page, '#kpi-revenue-tile')), at + 'the amount shows at first');
      check(/Rp\s?\d/.test(await text(page, '#renewals-card')), at + 'the renewal request shows its price');
      await page.click('#dash-eye');
      check(!/Rp\s?\d/.test(await text(page, '#view-dashboard')) && (await text(page, '#kpi-revenue-tile')).includes('•••'), at + 'the eye hides every amount on the Dashboard');
      const box = await page.evaluate(() => { const r = document.getElementById('dash-eye').getBoundingClientRect(); const a = getComputedStyle(document.getElementById('dash-eye'), '::after'); return [Math.max(r.width, parseFloat(a.width) || 0), Math.max(r.height, parseFloat(a.height) || 0)]; });
      check(box[0] >= 44 && box[1] >= 44, at + 'the eye is at least 44 px to tap (' + box.map(Math.round) + ')');

      await page.evaluate(() => window.dashOpen());
      await page.waitForTimeout(500);
      check(await page.evaluate(() => { const b = document.getElementById('dash-body'); return b.scrollWidth <= b.clientWidth + 1; }), at + 'the edit sheet has no sideways scroll');
      check(await page.evaluate(() => Array.from(document.querySelectorAll('#dash-body .dash-row')).every(e => e.offsetHeight >= 40) && Array.from(document.querySelectorAll('#dash-body [data-mv]')).every(e => e.offsetHeight >= 44)), at + 'rows and arrows are big enough to tap');
      check((await text(page, '#dash-body')).includes('Permintaan klien') && !(await page.locator('[data-dash="requests"]').count()), at + 'client requests have no switch');
      const n = calls.length;
      await page.evaluate(() => { window.dashSet('stats', false); window.dashSet('t:rate', false); window.dashSet('target', true); window.dashSet('workouts', true); window.dashSet('reviews', true); window.dashMove('today', -1); window.dashMove('today', -1); });
      await page.waitForTimeout(1800);
      check(calls.slice(n).every(c => c === 'saveDashLayout'), at + 'only the layout is saved, nothing is loaded again (' + calls.slice(n).join() + ')');
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(500);
      const now = await order(page);
      check(!now.includes('Statistik') && ['Target bulan ini', 'Latihan klien (7 hari)', 'Ulasan klien'].every(x => now.includes(x)), at + 'cards switched off and on (' + now.join(' | ') + ')');
      check(!(await text(page, '#view-dashboard')).toLowerCase().includes('tingkat selesai'), at + 'one number tile switched off');
      check((await text(page, '#dash-target')).includes('•••') && !/Rp\s?\d/.test(await text(page, '#dash-target')), at + 'the target card hides its amounts too');
      check(await page.evaluate(() => { const v = document.getElementById('view-dashboard').getBoundingClientRect(); return Array.from(document.querySelectorAll('#view-dashboard .card, #view-dashboard .kpi')).every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= v.left - 1 && r.right <= v.right + 1); }); }), at + 'every card stays inside the page');
      await shot(page, 'dashboard-custom-' + w + '-' + scheme);
      await page.evaluate(() => window.navigate('coaches'));
      await page.waitForTimeout(600);
      check(!/Rp\s?\d/.test(await text(page, '#hub-wrap')), at + 'the eye also hides the target on the Coach page');
      noErrors(errors);
      await context.close();

      // Another device with the same login: same layout, amounts visible (the eye is per device).
      const two = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: { width: w, height: ht }, wait: 1800 });
      check(JSON.stringify(await order(two.page)) === JSON.stringify(now), at + 'a second device gets the same layout');
      check(/Rp\s?\d/.test(await text(two.page, '#kpi-revenue-tile')), at + 'the eye is not shared between devices');
      await two.page.evaluate(() => { window.dashOpen(); window.dashReset(); window.closeModal(); });
      await two.page.waitForTimeout(1200);
      check(JSON.stringify(await order(two.page)) === JSON.stringify(first) && !env.props.DASH_LAYOUT, at + '"Kembalikan ke awal" brings the standard Dashboard back');
      noErrors(two.errors);
      await two.context.close();
    }));

    const env = setup(), adminTok = env.adminToken();
    env.call('setCoachPin', adminTok, 'C-1', '654321');
    const coachTok = env.call('adminLogin', '654321').token;
    // Doors: Pengaturan → Tampilan for the owner, the own profile for a coach PIN login with a layout of its own.
    const own = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { wait: 1500 });
    await own.page.evaluate(() => { window.navigate('settings'); });
    await own.page.waitForTimeout(1200);
    await own.page.evaluate(() => { window.settingsOpen('tampilan'); });
    await own.page.waitForSelector('#dash-open', { timeout: 8000 }).catch(() => {});
    check((await own.page.locator('#dash-open').count()) === 1, 'owner: Atur dashboard is in Pengaturan → Tampilan');
    noErrors(own.errors);
    await own.context.close();
    // A coach PIN login works only through doPost (deny by default, src/Lingkup.gs), so the old google.script.run
    // bridge must refuse it; the coach's own layout can only be checked in fetch mode.
    if (RPC_MODE !== 'fetch') {
      let refused = '';
      try { env.call('getAdminBootstrap', coachTok); } catch (e) { refused = e.message; }
      check(!!refused, 'coach login: refused outside doPost (' + refused + ')');
      return;
    }
    const co = await openPage(browser, env, '/Index', [], { xnk_admin_token: coachTok }, { wait: 1800 });
    await co.page.waitForFunction(() => (window.coaches || []).length && window.adminMe, null, { timeout: 8000 }).catch(() => {});
    await co.page.evaluate(() => { window.openCoachProfile('C-1'); });
    await co.page.waitForSelector('#dash-open', { timeout: 8000 }).catch(() => {});
    check(await visible(co.page, '#dash-open'), 'coach login: Atur dashboard is on the own profile');
    await co.page.click('#dash-open');
    await co.page.waitForTimeout(400);
    check(!(await co.page.locator('[data-dash="target"]').count()), 'coach login: the owner target is not offered');
    await co.page.evaluate(() => window.dashSet('stats', false));
    await co.page.waitForTimeout(1200);
    check(!!env.props['DASH_LAYOUT_C-1'] && !env.props.DASH_LAYOUT, 'coach login: the layout is saved for that coach only');
    await shot(co.page, 'dashboard-custom-coach');
    noErrors(co.errors);
    await co.context.close();
  })().catch(sectionCrash);

  // ── Panel PT, HP: satu loading, tarik untuk muat ulang, tombol back ───────
  if (mine('Panel PT · HP (login, tarik, back)', 14)) await (async () => {
    const env = richEnv();
    const calls = [];
    const { page, context, errors } = await openPage(browser, env, '/Index', calls, undefined, { touch: true });
    await page.waitForFunction(() => document.getElementById('global-loader').classList.contains('gone'));
    await page.evaluate(() => {
      window.__splashShown = false;
      const el = document.getElementById('global-loader');
      new MutationObserver(() => { if (!el.classList.contains('gone')) window.__splashShown = true; }).observe(el, { attributes: true, attributeFilter: ['class'] });
    });
    await page.fill('#admin-pin', ADMIN_PIN);
    await page.click('#admin-login-btn');
    await page.waitForTimeout(1500);
    check(!(await page.evaluate(() => window.__splashShown)), 'login: only the button loads, the full-screen splash never shows');
    check(!(await visible(page, '#admin-login')) && (await page.evaluate(() => window.members.length)) === 3, 'login: dashboard is ready when the login box closes');
    check(calls.filter(c => c === 'getAdminBootstrap').length === 1 && calls.includes('getAdminMore'), 'login: one call for the first screen, one for the secondary data');
    // Pengaturan diisi di latar setelah getAdminMore selesai (#149): tiga panggilan itu bukan bagian dari layar pertama.
    const PREFETCH = ['getSettingsBundle'];   // Fase AC: satu panggilan untuk Pengaturan (dulu tiga)
    // T-3700: the login page itself asks once whether to show the passkey button, before the PIN is sent.
    const asked = calls.filter(c => c === 'getPasskeyLogin').length;
    check(asked <= 1 && calls.indexOf('getPasskeyLogin') < calls.indexOf('adminLogin'), 'login: the passkey question is asked at most once, on the login page');
    const gets = () => calls.filter(c => /^get/.test(c) && c !== 'getPasskeyLogin');
    check(gets().slice(0, 2).join() === 'getAdminBootstrap,getAdminMore' && gets().slice(2).every(c => PREFETCH.includes(c)) && gets().length <= 3, 'fast: the panel opens with exactly two server calls, settings are fetched only after them in one call (' + calls.join(',') + ')');
    const getsBefore = gets().length;
    await page.evaluate(() => window.openProfile('PT-A'));
    await page.waitForTimeout(700);
    const prof = gets().slice(getsBefore).filter(c => !PREFETCH.includes(c));
    await page.evaluate(() => window.closeDetail());
    await page.waitForTimeout(300);
    check(prof.length === 1 && prof[0] === 'getClientBundle', 'fast: opening a client page makes one call (' + prof.join(',') + ')');
    // Salinan halaman klien (2026-10): gambar ulang tidak memanggil lagi; salinan ada di perangkat.
    await page.evaluate(() => window.openProfile('PT-A'));
    await page.waitForTimeout(300);
    for (let i = 0; i < 3; i++) { await page.evaluate(() => window.updateUI()); await page.waitForTimeout(150); }
    check(calls.filter(c => c === 'getClientBundle').length === 1, 'cache: reopening and redrawing a client page makes no new call (' + calls.filter(c => c === 'getClientBundle').length + ' bundle calls)');
    const ccStore = await page.evaluate(() => JSON.parse(localStorage.getItem('xnk_client_cache') || 'null'));
    const admCache = await page.evaluate(() => localStorage.getItem('xnk_admin_cache') || '');
    check(!!ccStore && !!ccStore.items['PT-A'] && ccStore.order[0] === 'PT-A' && !admCache.includes('foodLog'), 'cache: the client page is kept in xnk_client_cache, not in the admin cache');
    // Tombol Perpanjang di halaman klien: lembar Klien baru terisi, nomor terkunci (addMember = perpanjang).
    await page.click('#profile-renew');
    await page.waitForTimeout(400);
    const rn = await page.evaluate(() => { const m = window.members.find(x => x.id === 'PT-A'); return { open: !document.getElementById('modal-add-member').classList.contains('hide'), title: document.getElementById('add-member-title').textContent, ro: document.getElementById('member-phone').readOnly, phoneOk: sanitizePhone(document.getElementById('member-phone').value) === sanitizePhone(m.phone), name: document.getElementById('member-name').value === m.name, pkg: document.getElementById('member-package').value === String(m.packageId || ''), used: document.getElementById('member-used-sessions').value }; });
    check(rn.open && rn.title === 'Perpanjang paket' && rn.ro && rn.phoneOk && rn.name && rn.pkg && rn.used === '0', 'renew: the client page button opens a prefilled renew sheet with the number locked (' + JSON.stringify(rn) + ')');
    await page.evaluate(() => { window.closeModal(); window.openAddMemberModal(); });
    await page.waitForTimeout(300);
    check(await page.evaluate(() => document.getElementById('add-member-title').textContent === 'Klien baru' && !document.getElementById('member-phone').readOnly && !document.getElementById('member-phone').value), 'renew: "Klien baru" afterwards opens an empty sheet again');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(300);
    await page.evaluate(() => window.closeDetail());
    await page.waitForTimeout(300);

    // Buka lagi dengan token: panel langsung terisi dari salinan, tanpa cek sesi terpisah
    const token = await page.evaluate(() => localStorage.getItem('xnk_admin_token'));
    const cache = await page.evaluate(() => localStorage.getItem('xnk_admin_cache'));
    check(!!cache && JSON.parse(cache).members.length === 3, 'open: a copy of the last data is kept on this device');
    const calls2 = [];
    const again = await openPage(browser, env, '/Index', calls2, { xnk_admin_token: token, xnk_admin_cache: cache }, { touch: true, wait: 700 });
    check(!calls2.includes('checkAdminSession'), 'open: no separate session check before loading data');
    check((await again.page.evaluate(() => window.members.length)) === 3 && !(await visible(again.page, '#admin-login')), 'open: the dashboard shows right away');
    await again.context.close();
    // Buka lagi dengan salinan halaman klien: progres tampil tanpa "Memuat", server lambat.
    const ccRaw = await page.evaluate(() => localStorage.getItem('xnk_client_cache'));
    const calls2b = [];
    const again2 = await openPage(browser, env, '/Index', calls2b, { xnk_admin_token: token, xnk_admin_cache: cache, xnk_client_cache: ccRaw }, { touch: true, wait: 700, delay: { getClientBundle: 3000 } });
    await again2.page.evaluate(() => window.openProfile('PT-A'));
    await again2.page.waitForTimeout(200);
    check(!(await again2.page.textContent('#profile-progress-wrap')).includes('Memuat'), 'cache: after reopening the app a client page shows from the device copy, no loading text');
    await again2.page.evaluate(() => window.logoutCurrent());
    await again2.page.waitForTimeout(400);
    await again2.page.evaluate(() => window.handleConfirmModalYes());
    await again2.page.waitForTimeout(600);
    check(!(await again2.page.evaluate(() => localStorage.getItem('xnk_client_cache'))), 'cache: logging out removes the client-page copy');
    await again2.context.close();

    // Tarik ke bawah
    const before = calls.filter(c => c === 'getAdminBootstrap').length;
    const touch = (type, y) => page.evaluate(([type, y]) => {
      const sc = document.getElementById('main-scroll-area');
      const t = new Touch({ identifier: 1, target: sc, clientX: 100, clientY: y });
      sc.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true }));
    }, [type, y]);
    await touch('touchstart', 200); await touch('touchmove', 230); await touch('touchmove', 280);
    const mid = await page.evaluate(() => ({ t: document.getElementById('main-scroll-area').style.transform, o: +getComputedStyle(document.querySelector('.ptr')).opacity }));
    check(/translate3d/.test(mid.t) && mid.o > 0, 'pull down: the page follows the finger and the indicator fades in');
    await shot(page, 'admin-mobile-pulling');
    await touch('touchmove', 420);
    check(await page.evaluate(() => document.querySelector('.ptr').classList.contains('armed')), 'pull down: the indicator flips when the pull is long enough');
    await touch('touchend', 420);
    await page.waitForTimeout(250);
    check(await page.evaluate(() => document.querySelector('.ptr').classList.contains('spinning')), 'pull down: spins while loading');
    await shot(page, 'admin-mobile-refreshing');
    // The check mark lives only ~1 s (spin ≥ 700 ms, then 520 ms + 460 ms reset), so poll for it instead of sleeping.
    const sawOk = await page.waitForFunction(() => document.querySelector('.ptr').classList.contains('ok'), null, { polling: 50, timeout: 3000 }).then(() => true, () => false);
    check(sawOk, 'pull down: ends with a check mark');
    const settled = await page.waitForFunction(() => document.getElementById('main-scroll-area').style.transform === '' && document.querySelector('.ptr').className === 'ptr', null, { polling: 50, timeout: 3000 }).then(() => true, () => false);
    check(settled, 'pull down: the page settles back and the indicator resets');
    check(calls.filter(c => c === 'getAdminBootstrap').length === before + 1, 'pull down: data is reloaded in place');
    check((await page.evaluate(() => window.currentView)) === 'dashboard', 'pull down: stays on the same page');

    // Tombol back
    await page.evaluate(() => window.navigate('clients'));
    await page.waitForTimeout(150);
    await page.evaluate(() => window.openNotificationModal());
    await page.waitForTimeout(450);
    await page.goBack();
    await page.waitForTimeout(700);
    check(!(await page.evaluate(() => document.getElementById('sheet-layer').classList.contains('open'))), 'back: closes the open sheet first');
    check((await page.evaluate(() => window.currentView)) === 'clients', 'back: the page stays on Klien after closing the sheet');
    await page.goBack();
    await page.waitForTimeout(400);
    check((await page.evaluate(() => window.currentView)) === 'dashboard', 'back: from another page returns to the dashboard');
    const hist = await page.evaluate(() => history.length);
    await page.evaluate(() => window.navigate('clients'));
    await page.evaluate(() => window.navigate('dashboard'));
    await page.waitForTimeout(500);
    check((await page.evaluate(() => history.length)) <= hist + 1, 'back: tab switches do not pile up history entries');
    check(errors.length === 0, 'no page errors: ' + errors.join(' | '));
    await context.close();
  })().catch(sectionCrash);

  // ── Panel PT, desktop (terang & gelap) ────────────────────────────────────
  for (const scheme of ['light', 'dark']) {
    if (!mine('Panel PT · desktop · ' + scheme, 96)) continue;
    const env = richEnv();
    const calls = [];
    const token = env.adminToken();
    const { page, context, errors } = await openPage(browser, env, '/Index', calls, { xnk_admin_token: token }, { viewport: DESKTOP, colorScheme: scheme, wait: 1400 });
    check(await visible(page, '#sidebar'), 'sidebar visible on desktop');
    check(!(await visible(page, '#tabbar')), 'bottom bar hidden on desktop');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const dark = /rgb\((\d+), (\d+), (\d+)\)/.exec(bg);
    const luma = dark ? (Number(dark[1]) + Number(dark[2]) + Number(dark[3])) / 3 : 255;
    check(scheme === 'dark' ? luma < 40 : luma > 200, scheme + ' theme follows the device (' + bg + ')');
    const c = await contrastReport(page);
    check(c.fgOnBg >= 7 && c.onInk >= 7, 'text contrast ≥ 7:1 (' + c.fgOnBg.toFixed(1) + ', ink ' + c.onInk.toFixed(1) + ')');
    check(c.mutedOnSurface >= 4.5 && c.mutedOnBg >= 4.5 && c.mutedOnSurface2 >= 4.5, 'muted text contrast ≥ 4.5:1 (' + [c.mutedOnSurface, c.mutedOnBg, c.mutedOnSurface2].map(x => x.toFixed(1)).join(', ') + ')');
    check(c.onInkMuted >= 4.5, 'muted text on black cards ≥ 4.5:1 (' + c.onInkMuted.toFixed(1) + ')');
    await shot(page, 'admin-desktop-' + scheme + '-dashboard');
    const hero = await page.evaluate(() => {
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = v => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = v; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const lum = c => { const k = c.slice(0, 3).map(x => x / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
      const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] > 0.9) return c; } return [255, 255, 255]; };
      const card = [...document.querySelectorAll('.card-ink')].find(x => /Sesi berikutnya/.test(x.textContent));
      if (!card) return null;
      const cardBg = rgb(getComputedStyle(card).backgroundColor), pageBg = rgb(getComputedStyle(document.body).backgroundColor);
      const parts = [...card.querySelectorAll('.eyebrow, .muted, .pill, .btn')].map(el => ({ t: el.textContent.trim(), r: ratio(rgb(getComputedStyle(el).color), bgOf(el)) }));
      return { lift: ratio(cardBg, pageBg), parts };
    });
    const sa = await page.evaluate(() => {
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = v => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = v; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const lum = c => { const k = c.slice(0, 3).map(x => x / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
      const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const row = (document.querySelector('.sess-actions .btn-primary') || {}).parentElement;
      if (!row) return null;
      const btns = [...row.querySelectorAll('.btn')];
      const prim = row.querySelector('.btn-primary');
      const rr = row.getBoundingClientRect(), card = row.parentElement.getBoundingClientRect();
      return { n: btns.length, tall: btns.every(b => b.getBoundingClientRect().height >= 44), prim: !!prim && /Selesai/.test(prim.textContent), contrast: prim ? ratio(rgb(getComputedStyle(prim).color), rgb(getComputedStyle(prim).backgroundColor)) : 0, right: card.right - rr.right < 40 || [...btns].pop().getBoundingClientRect().right >= card.right - 40 };
    });
    check(!!sa && sa.prim && sa.tall && sa.contrast >= 4.5, 'session row: solid "Selesai" first, 44 px buttons, contrast ≥ 4.5:1 (' + (sa ? sa.contrast.toFixed(1) : 'none') + ')');
    check(!!sa && sa.right, 'session row buttons sit on the right on desktop');
    check(!!hero, 'dashboard has the "Sesi berikutnya" card');
    if (hero) {
      check(scheme === 'light' || hero.lift >= 1.1, 'next-session card is lighter than the page (' + hero.lift.toFixed(2) + ')');
      const low = hero.parts.filter(x => x.r < 4.5);
      check(low.length === 0, 'next-session card text ≥ 4.5:1 (' + (low.map(x => x.t + ' ' + x.r.toFixed(1)).join(', ') || 'ok') + ')');
    }

    // ── Klien di PC: grid kartu → profil lebar + daftar nama ringkas ─────────────
    await page.evaluate(() => window.navigate('clients'));
    await page.waitForTimeout(600);
    const sideW = (await page.locator('#sidebar').boundingBox()).width;
    const cards0 = await page.evaluate(() => Array.from(document.querySelectorAll('#client-list .client-card')).map(c => { const r = c.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top) }; }));
    check((await gridTracks(page, '#client-list > .list')) >= 3 && cards0.length >= 3 && cards0[0].y === cards0[1].y && cards0[0].x !== cards0[1].x, 'Klien on PC: clients are a grid of cards, three or more per row');
    const meta0 = await page.evaluate(() => ({
      shown: Array.from(document.querySelectorAll('#client-list .cc-meta')).filter(e => e.getClientRects().length).length,
      cards: document.querySelectorAll('#client-list .client-card[data-key]').length,
      times: Array.from(document.querySelectorAll('#client-list .cc-next')).filter(e => /\d{2}\.\d{2}/.test(e.textContent)).length,
      coach: document.querySelectorAll('#client-list .cc-coach').length, solo: window.isSoloCoach(),
    }));
    check(meta0.shown === meta0.cards && meta0.times >= 1 && meta0.coach === (meta0.solo ? 0 : meta0.cards), 'Klien on PC: each card shows the next session, last activity (and coach only with 2+ coaches) ' + JSON.stringify(meta0));
    check((await elOverflow(page, '#client-list')) <= 1, 'Klien on PC: the card grid has no sideways overflow');
    await shot(page, 'admin-desktop-' + scheme + '-clients-grid');

    await page.evaluate(() => window.openProfile('PT-A'));
    await page.waitForTimeout(900);
    const panel = await page.locator('#detail-panel').boundingBox();
    const listBox = await page.locator('#client-list').boundingBox();
    check(await page.evaluate(() => document.getElementById('app').classList.contains('detail-wide')) && !!panel && panel.width >= 0.55 * (DESKTOP_W - sideW) && Math.abs(panel.x + panel.width - DESKTOP_W) <= 1 && listBox.width >= 340,
      'client detail opens as a wide right-hand column (' + Math.round(panel.width) + ' px), the list keeps ' + Math.round(listBox.width) + ' px');
    check(await visible(page, '#client-list'), 'client list stays visible next to the detail');
    check((await page.locator('#client-list .selected').count()) === 1, 'selected client is highlighted in the list');
    // Fase AC: daftar di samping profil = baris ringkas; cari tetap lebar, filter jadi pilihan, kepala daftar satu baris.
    const compact = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('#client-list .client-card')), sc = document.getElementById('main-scroll-area').getBoundingClientRect();
      const sel = document.querySelector('#client-list .selected').getBoundingClientRect();
      const vis = q => Array.from(document.querySelectorAll(q)).filter(e => e.getClientRects().length).length;
      const head = document.querySelector('#view-clients .cl-head'), title = head.querySelector('.page-title').getBoundingClientRect(), nb = head.querySelector('.cl-new').getBoundingClientRect();
      const filt = document.getElementById('filter-client');
      return { lefts: new Set(cards.map(c => Math.round(c.getBoundingClientRect().left))).size, meta: vis('#client-list .cc-meta, #client-list .cc-pkg'),
        chips: vis('#view-clients .cl-chips'), filter: !!filt && filt.getClientRects().length > 0, search: Math.round(document.querySelector('.cl-bar .input-search').getBoundingClientRect().width),
        headOne: Math.abs(nb.top - title.top) < 30, selIn: sel.top >= sc.top && sel.bottom <= sc.bottom };
    });
    check(compact.lefts === 1 && compact.meta === 0 && compact.chips === 0 && compact.filter && compact.search >= 200 && compact.headOne && compact.selIn,
      'open client: the list becomes one column of compact rows, the filter is a select, the search keeps ≥ 200 px, the list head stays on one line, the open client is in view ' + JSON.stringify(compact));
    check((await elOverflow(page, '#detail-body')) <= 1 && (await elOverflow(page, '#client-list')) <= 1, 'open client: nothing overflows sideways in the panel or the list');
    const wideProf = await page.evaluate(() => {
      const r = s => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
      const main = r('#detail-body .cp-col-main'), side = r('#detail-body .cp-col-side'), id = r('#detail-body .cp-id'), left = r('#detail-body .cp-left');
      const acts = Array.from(document.querySelectorAll('#detail-body .client-hero-actions .btn'));
      return { cols: !!main && !!side && side.left >= main.right && Math.abs(side.top - main.top) <= 2, card: !!id && !!left && left.left >= id.right - 1,
        btns: acts.length === 4 && acts.every(b => b.getBoundingClientRect().width < 200), actsRow: new Set(acts.map(b => Math.round(b.getBoundingClientRect().top))).size === 1,
        tabs: new Set(Array.from(document.querySelectorAll('#detail-body [data-cptab]')).map(b => Math.round(b.getBoundingClientRect().top))).size,
        tabBg: getComputedStyle(document.querySelector('#detail-body .cp-tabs')).backgroundColor === getComputedStyle(document.getElementById('detail-panel')).backgroundColor,
        name: document.getElementById('detail-title').textContent === (window.members.find(m => m.id === 'PT-A') || {}).name,
        head: Math.round(r('.detail-head').height) === Math.round((r('#topbar').height || r('#view-clients .page-head').height)), pad: parseFloat(getComputedStyle(document.getElementById('detail-body')).paddingBottom) };
    });
    check(wideProf.cols && wideProf.card && wideProf.btns && wideProf.actsRow && wideProf.tabs === 1 && wideProf.tabBg && wideProf.name && wideProf.head && wideProf.pad <= 48,
      'open client: two-column Ringkasan, card with identity left and sessions right, the four actions in one row, one row of light tabs, the head shows the client name and lines up with the top bar ' + JSON.stringify(wideProf));
    await shot(page, 'admin-desktop-' + scheme + '-clients');

    // ↑/↓ in the list opens the neighbouring client; arrows inside the panel keep scrolling it.
    await page.focus('#client-list .selected');
    const order = await page.evaluate(() => Array.from(document.querySelectorAll('#client-list [data-key^="client:"]')).map(e => e.getAttribute('data-key')));
    const at = order.indexOf('client:PT-A'), dir = at < order.length - 1 ? 'ArrowDown' : 'ArrowUp', back = dir === 'ArrowDown' ? 'ArrowUp' : 'ArrowDown';
    const nb = order[at + (dir === 'ArrowDown' ? 1 : -1)];
    await page.keyboard.press(dir);
    await page.waitForTimeout(500);
    const k1 = await page.evaluate(() => ({ sel: (document.querySelector('#client-list .selected') || {}).getAttribute && document.querySelector('#client-list .selected').getAttribute('data-key'), act: document.activeElement && document.activeElement.getAttribute('data-key') }));
    await page.keyboard.press(back);
    await page.waitForTimeout(500);
    const k2 = await page.evaluate(() => document.querySelector('#client-list .selected').getAttribute('data-key'));
    check(k1.sel === nb && k1.act === nb && k2 === 'client:PT-A', 'keyboard: ' + dir + ' opens the next client in the list, ' + back + ' goes back ' + JSON.stringify([k1, k2]));
    await page.click('#detail-body .cp-id');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(400);
    check((await page.evaluate(() => document.querySelector('#client-list .selected').getAttribute('data-key'))) === 'client:PT-A', 'keyboard: arrows pressed inside the panel do not switch clients');

    // Data refresh keeps the open tab, the search text and caret, and the summary tile state.
    await page.evaluate(() => window.cpTab('progres'));
    await page.evaluate(() => window.updateUI());
    await page.waitForTimeout(500);
    check(await page.evaluate(() => document.querySelector('#detail-body [data-cptab="progres"]').classList.contains('active') && !document.querySelector('#detail-body [data-cppane="progres"]').classList.contains('hide') && document.querySelector('#detail-body [data-cppane="ringkasan"]').classList.contains('hide')),
      'client page: a data refresh keeps the open tab (no jump back to Ringkasan)');
    await page.evaluate(() => window.closeDetail());
    await page.waitForTimeout(600);
    await page.evaluate(() => window.openProfile('PT-A'));
    await page.waitForTimeout(700);
    await page.evaluate(() => window.updateUI());
    await page.waitForTimeout(400);
    check(await page.evaluate(() => document.querySelector('#detail-body [data-cptab="ringkasan"]').classList.contains('active')), 'client page: reopening a client starts at Ringkasan and a refresh keeps it there (no stale tab)');
    await page.focus('#search-client');
    await page.keyboard.type('an');
    await page.evaluate(() => window.updateUI());
    await page.waitForTimeout(300);
    const caretState = await page.evaluate(() => ({ id: document.activeElement && document.activeElement.id, v: document.getElementById('search-client').value, s: document.getElementById('search-client').selectionStart }));
    check(caretState.id === 'search-client' && caretState.v === 'an' && caretState.s === 2, 'Klien: a background refresh keeps typing in the search box ' + JSON.stringify(caretState));
    await page.fill('#search-client', '');
    await page.evaluate(() => window.filterClients());
    await page.evaluate(() => window.setClientFilter('low'));
    const kLow = await page.inputValue('#filter-client');
    await page.evaluate(() => window.setClientFilter('all'));
    check(kLow === 'low' && (await page.inputValue('#filter-client')) === 'all' && (await page.locator('#view-clients .chip').count()) === 0, 'Klien: the filter select follows the chosen filter, no chips');
    // S8: judul grup mengikuti urutan dan menyebut dasar pengelompokan; tanpa pembagi bila hanya satu grup.
    const grp = async sort => { await page.evaluate(v => window.setClientSort(v), sort); await page.waitForTimeout(200); return page.evaluate(() => Array.from(document.querySelectorAll('#client-list .month-divider span')).map(e => e.textContent)); };
    const gSisa = await grp('sisa'), gNama = await grp('nama'), gNew = await grp('terbaru');
    const gNewOk = gNew.length !== 1 && gNew.every(t => /^Terakhir aktif · /.test(t));
    const sOrder = ['Sisa sesi · Habis', 'Sisa sesi · Hampir habis', 'Sisa sesi · Masih ada'], gSisaOk = gSisa.length !== 1 && gSisa.every((t, i) => sOrder.indexOf(t) !== -1 && (!i || sOrder.indexOf(t) > sOrder.indexOf(gSisa[i - 1])));
    check(gSisaOk && gNama.length !== 1 && gNama.every(t => /^Nama · /.test(t)) && gNewOk, 'Klien: group labels name what they group by and follow the sort (one group = no divider) ' + JSON.stringify({ gSisa, gNama, gNew }));

    // Closing returns to the grid; a profile opened from another page keeps the normal 420 px panel.
    await page.click('.detail-head .icon-btn[aria-label="Tutup detail"]');
    await page.waitForTimeout(700);
    check(!(await page.evaluate(() => document.getElementById('app').classList.contains('detail-wide'))) && (await gridTracks(page, '#client-list > .list')) >= 3, 'closing the client returns to the card grid');
    await page.evaluate(() => window.navigate('dashboard'));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.openProfile('PT-A'));
    await page.waitForTimeout(900);
    const dPanel = await page.locator('#detail-panel').boundingBox();
    const dTabs = await page.evaluate(() => { const t = Array.from(document.querySelectorAll('#detail-body [data-cptab]')), bar = document.querySelector('#detail-body .cp-tabs');
      return { n: t.length, wide: t.length > 0 && t[0].parentElement.clientWidth >= 500, rows: new Set(t.map(b => Math.round(b.getBoundingClientRect().top))).size, over: t.map(b => b.scrollWidth - b.clientWidth).filter(x => x > 1).length, scrolls: bar.scrollWidth > bar.clientWidth + 1 }; });
    check(!(await page.evaluate(() => document.getElementById('app').classList.contains('detail-wide'))) && dPanel.width > 380 && dPanel.width < 460 && dTabs.n === 5 && dTabs.rows === 1 && dTabs.over === 0 && !dTabs.scrolls,
      'a client opened from the dashboard keeps the 420 px panel, five tabs on one row without scrolling ' + JSON.stringify(dTabs));
    await page.evaluate(() => window.closeDetail());
    await page.waitForTimeout(600);

    // 1280 × 720: the list keeps room, the profile falls back to one column where two would not fit.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => window.navigate('clients'));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.openProfile('PT-A'));
    await page.waitForTimeout(900);
    const p1280 = await page.locator('#detail-panel').boundingBox(), l1280 = await page.locator('#client-list').boundingBox();
    const one1280 = await page.evaluate(() => getComputedStyle(document.querySelector('#detail-body [data-cppane="ringkasan"]')).display);
    const bar1280 = await page.evaluate(() => ({ search: Math.round(document.querySelector('.cl-bar .input-search').getBoundingClientRect().width), filter: document.getElementById('filter-client').getClientRects().length > 0,
      headOne: Math.abs(document.querySelector('#view-clients .cl-new').getBoundingClientRect().top - document.querySelector('#view-clients .cl-head .page-title').getBoundingClientRect().top) < 30 }));
    check(p1280.width >= 0.55 * (1280 - sideW) && l1280.width >= 340 && (await elOverflow(page, '#detail-body')) <= 1 && (await elOverflow(page, '#client-list')) <= 1 && one1280 === 'flex' && bar1280.search >= 200 && bar1280.filter && bar1280.headOne,
      '1280 × 720: wide panel ' + Math.round(p1280.width) + ' px, list ' + Math.round(l1280.width) + ' px (search ' + bar1280.search + ' px, filter select, head on one line), Ringkasan in one column (' + one1280 + ')');
    await shot(page, 'admin-desktop-' + scheme + '-clients-1280');
    await page.evaluate(() => window.closeDetail());
    await page.setViewportSize(DESKTOP);
    await page.waitForTimeout(600);

    await page.evaluate(() => window.navigate('calendar'));
    await page.waitForTimeout(500);
    check(await visible(page, '#sched-seg'), 'desktop has the Bulan | Minggu switch');
    await shot(page, 'admin-desktop-' + scheme + '-calendar');
    await page.evaluate(() => window.setSchedMode('week'));
    await page.waitForTimeout(700);
    check(await page.evaluate(() => !!window.calendarInstance), 'week tab builds the drag-and-drop calendar');
    await shot(page, 'admin-desktop-' + scheme + '-week');
    await page.evaluate(() => { window.setSchedMode('month'); window.openScheduleDetail('SCH-T3'); });
    await page.waitForTimeout(700);
    check((await page.textContent('#detail-panel')).includes('Tandai selesai'), 'session detail has the complete action');
    check(env.sheet('Schedules').rows.find(r => r[0] === 'SCH-T3')[7] !== 'unread', 'opening a new booking marks it read');
    await shot(page, 'admin-desktop-' + scheme + '-session');

    await page.evaluate(() => window.navigate('coaches'));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.openCoachProfile('C-1'));
    await page.waitForTimeout(600);
    check((await page.textContent('#detail-panel')).includes('Rizky'), 'coach detail opens');
    await shot(page, 'admin-desktop-' + scheme + '-coach');
    check(await page.evaluate(() => window.isSoloCoach()), 'one active coach = solo mode');
    check((await page.textContent('#detail-panel')).includes('Nonaktifkan coach'), 'coach detail offers Nonaktifkan');
    await page.evaluate(() => { window.closeDetail(); window.openEditCoachModal('C-1'); });
    await page.waitForTimeout(500);
    check(await visible(page, '#coach-headline') && await visible(page, '#coach-instagram'), 'coach editor has the new profile fields');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.evaluate(() => window.navigate('calendar'));
    await page.waitForTimeout(400);
    check(!(await visible(page, '#calendar-coach-filter')), 'solo mode hides the calendar coach filter');
    await page.evaluate(() => window.navigate('coaches'));
    await page.waitForTimeout(400);
    await page.waitForTimeout(500);
    check((await page.textContent('#view-coaches')).includes('Hari ini'), 'coach hub shows Hari ini');
    check((await page.textContent('#view-coaches')).includes('Atur target'), 'coach hub offers to set targets');
    // S14: angka ringkas di tile Keuangan.
    const s14 = await page.evaluate(() => typeof window.finRpShort === 'function' ? [850, 2350000, -1250000, 12000000, 1500000000].map(window.finRpShort).join('|') : 'none');
    check(s14 === 'Rp 850|Rp 2,4 jt|−Rp 1,3 jt|Rp 12 jt|Rp 1,5 M', 'finance tiles use short amounts (' + s14 + ')');
    // S13: "Perlu perhatian" satu baris per jenis; "Nanti" hanya di dalam daftar yang dibuka; tab hub bernama Hari ini | Profil.
    const s13 = await page.evaluate(() => { const g = Array.from(document.querySelectorAll('#view-coaches .care-group')), seg = Array.from(document.querySelectorAll('#coach-seg button')).map(b => b.textContent.trim()).join('|'); const nanti = g[0] ? Array.from(g[0].querySelectorAll('.btn')).filter(b => /Nanti/.test(b.textContent)) : []; const before = !!g[0] && g[0].open; const vis = e => { const r = e.getBoundingClientRect(); return r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }); }; const hiddenBefore = nanti.length > 0 && !vis(nanti[0]); if (g[0]) g[0].open = true; const after = nanti.length > 0 && vis(nanti[0]); return { groups: g.length, seg, before, hiddenBefore, after }; });
    check(s13.groups >= 1 && s13.seg === 'Hari ini|Profil|Ulasan' && !s13.before && s13.hiddenBefore && s13.after, 'coach hub: care list grouped per type, "Nanti" only inside an opened group, tabs Hari ini | Profil | Ulasan ' + JSON.stringify(s13));
    // Program otomatis di hub (T-1607b): peristiwa terbaru, nama depan saja; dihapus lagi sesudahnya.
    env.props.PG_HUB_EVENTS = JSON.stringify([{ id: 'PT-A', jenis: 'baru', tanggal: env.call('_todayWib_'), level: 'pemula-banget' }]);
    await page.evaluate(() => { window._hubAt = 0; window.navigate('dashboard'); window.navigate('coaches'); });
    await page.waitForTimeout(900);
    const hubTxt = (await visible(page, '#hub-autoprog')) ? await page.textContent('#hub-autoprog') : '';
    check(hubTxt.includes('Program baru') && hubTxt.includes('Pemula banget') && (await overflowX(page)) <= 0, 'coach hub: the automatic-program card lists a new program without sideways scroll');
    delete env.props.PG_HUB_EVENTS;
    // Catatan sesi (Fase I2): sheet bawah, RPE angka, simpan & kirim WA membuka WhatsApp dengan pesan pasca-sesi.
    await page.evaluate(() => { window.__wa = []; window.sendToParentWA = (ph, text) => window.__wa.push({ ph, text }); window.openSessionNote('SCH-A1', true); });
    await page.waitForTimeout(500);
    check(await visible(page, '#sn-dilatih') && (await page.textContent('#sn-title')).includes('Sesi selesai'), 'session note: the sheet opens after "Selesai"');
    check((await page.getAttribute('#sn-rpe', 'inputmode')) === 'numeric', 'session note: RPE uses the numeric keypad');
    const snBtn = await page.locator('#modal-session-note .sheet-foot .btn').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.height < 43.5).length);
    check(snBtn === 0 && (await overflowX(page)) <= 0, 'session note: buttons are at least 44 px and nothing scrolls sideways');
    await page.fill('#sn-rpe', '12');
    await page.click('#sn-wa-btn');
    check((await page.textContent('#sn-err')).includes('RPE harus bilangan bulat 1 sampai 10'), 'session note: a bad RPE is refused before saving');
    await page.fill('#sn-dilatih', 'Squat 3x10');
    await page.fill('#sn-fokus', 'Teknik squat');
    await page.fill('#sn-rpe', '7');
    await page.click('#sn-wa-btn');
    await page.waitForTimeout(900);
    const sentWa = await page.evaluate(() => window.__wa);
    check(sentWa.length === 1 && sentWa[0].text.includes('terima kasih untuk sesi hari ini') && sentWa[0].text.includes('Squat 3x10') && sentWa[0].text.includes('Teknik squat'), 'session note: "Simpan & kirim WA" hands the ready message to WhatsApp');
    const snRow = env.sheet('SessionNotes').rows.find(r => r[1] === 'SCH-A1');
    check(!!snRow && snRow[2] === 'PT-A' && snRow[6] === 7, 'session note: saved for the right client with RPE 7');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    // Konten untuk klien (Fase J3): halaman Konten di panel.
    check(await visible(page, '#side-nav .nav-item[data-view="content"]') || (await page.locator('#side-nav .nav-item[data-view="content"]').count()) === 1, 'content: the panel sidebar has Konten');
    await page.evaluate(() => window.navigate('content'));
    await page.waitForTimeout(800);
    check((await page.textContent('#view-content')).includes('Belum ada konten'), 'content: the page starts with a friendly empty state');
    await page.evaluate(() => window.openContentEditor(''));
    await page.waitForTimeout(500);
    check(await visible(page, '#cn-judul') && (await page.locator('#cn-tipe .chip').count()) === 3, 'content: the editor offers three types');
    await page.click('#cn-save');
    await page.waitForTimeout(500);
    check((await page.textContent('#cn-err')).includes('Judul wajib'), 'content: saving without a title is refused in Indonesian');
    await page.click('#cn-tipe .chip[data-v="video"]');
    await page.fill('#cn-judul', 'Teknik squat');
    await page.fill('#cn-url', 'http://tidak-aman.id/v');
    await page.click('#cn-save');
    await page.waitForTimeout(500);
    check((await page.textContent('#cn-err')).includes('Link harus diawali https'), 'content: a non-https link is refused');
    await page.fill('#cn-url', 'https://youtu.be/squat');
    await page.fill('#cn-kategori', 'Latihan');
    await page.check('#cn-sematkan');
    const cnBad = await page.locator('#modal-content .sheet-foot .btn, #cn-tipe .chip').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width && r.height < 43.5).length);
    check(cnBad === 0 && (await overflowX(page)) <= 0, 'content: editor buttons are at least 44 px and nothing scrolls sideways');
    await page.click('#cn-save');
    await page.waitForTimeout(900);
    check((await page.textContent('#view-content')).includes('Teknik squat') && (await page.textContent('#view-content')).includes('Tayang') && env.sheet('Content').rows.length === 2, 'content: the saved item is listed as "Tayang"');
    await page.evaluate(() => window.navigate('dashboard'));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.openTargetsSheet());
    await page.waitForTimeout(400);
    check(await visible(page, '#tg-sesi'), 'targets sheet opens');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.evaluate(() => window.openHoursPage());
    await page.waitForTimeout(700);
    check((await page.textContent('#detail-panel')).includes('Ikut jam studio'), 'hours page says the coach follows studio hours when nothing is saved');
    await page.evaluate(() => window.openHoursEditor());
    await page.waitForTimeout(500);
    check(await visible(page, '#coach-hours-rows'), 'hours editor opens');
    await page.evaluate(() => { window.hoursCopyStudio(); window.saveHours(); });
    await page.waitForTimeout(900);
    check((await page.textContent('#detail-panel')).includes('Jam kerja'), 'hours saved and the page reloads');
    await page.evaluate(() => window.openTimeOffSheet());
    await page.waitForTimeout(500);
    check(await visible(page, '#off-from'), 'time-off sheet opens');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);

    // Closing a sheet stacked on top of the detail panel must not leave a full-viewport
    // ghost overlay eating the very next click (was: #sheet-layer kept pointer-events:auto
    // for ~280ms after .open was removed, silently swallowing clicks meant for whatever
    // was underneath, incl. the detail panel's own close button).
    await page.evaluate(() => window.navigate('clients'));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.openProfile('PT-A'));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.openSheet('modal-edit-schedule'));
    await page.waitForTimeout(400);
    const detailCloseBox = await page.locator('.detail-head .icon-btn[aria-label="Tutup detail"]').boundingBox();
    await page.click('#modal-edit-schedule .icon-btn');
    check((await page.evaluate(() => getComputedStyle(document.getElementById('sheet-layer')).pointerEvents)) === 'none',
      'closing a sheet drops pointer-events on #sheet-layer immediately (no ghost overlay)');
    await page.mouse.click(detailCloseBox.x + detailCloseBox.width / 2, detailCloseBox.y + detailCloseBox.height / 2);
    check(!(await page.evaluate(() => document.getElementById('detail-panel').classList.contains('open'))),
      'a click right under a just-closed sheet reaches the detail panel\'s own close button (not swallowed by a ghost overlay)');
    await page.waitForTimeout(500);

    // Same ghost-overlay check for the confirm modal ("Yakin?").
    await page.evaluate(() => window.showConfirmModal('Yakin?'));
    await page.waitForTimeout(300);
    await page.click('#btn-confirm-modal-no');
    check((await page.evaluate(() => getComputedStyle(document.getElementById('modal-confirm')).pointerEvents)) === 'none',
      'closing the confirm modal drops pointer-events immediately (no ghost overlay)');
    await page.waitForTimeout(500);

    // ── Pengaturan (halaman penuh): daftar + bagian berdampingan di desktop ───
    await page.click('#side-foot .nav-item[data-view="settings"]');
    await page.waitForTimeout(600);
    check(await visible(page, '#view-settings'), 'sidebar "Pengaturan" opens the full settings page');
    check(await visible(page, '#settings-nav') && await visible(page, '#settings-pane'), 'desktop shows the section list and the open section side by side');
    check((await page.locator('#settings-nav .settings-nav-item').count()) === 9, 'settings list has 9 sections');
    check(!(await visible(page, '#settings-savebar')), 'no save bar until something changes');
    await page.click('.settings-nav-item[data-section="notifikasi"]');
    check(await page.locator('#set-tgToken, #set-tgChat, [data-k="tgEnabled"], #btn-telegram-test').count() === 0, 'Notifikasi has no Telegram fields (the server cannot reach Telegram)');
    check(await page.locator('#set-emailRmd option').count() === 2, 'email digest is a plain on / off choice');
    await page.fill('#set-email', 'not-an-email');
    check(await visible(page, '#settings-savebar'), 'changing a typed field shows the save bar');
    check(await page.locator('[data-fk="email"].has-error').count() === 1 && await page.isDisabled('#settings-save-btn'), 'invalid email shows an error and blocks saving');
    await page.fill('#set-email', 'gym-owner@example.com');
    check(await page.locator('[data-fk="email"].has-error').count() === 0, 'fixing the email clears the error');
    await page.click('#settings-save-btn');
    await page.waitForTimeout(500);
    check(env.props.NOTIF_EMAIL === 'gym-owner@example.com', 'notification email is saved');
    check(env.props.TELEGRAM_BOT_TOKEN === '1:x', 'saving Notifikasi leaves the stored token alone');
    check((await page.textContent('#toast-msg')).includes('disimpan'), 'a confirmation toast is shown after saving');
    check(!(await visible(page, '#settings-savebar')), 'save bar hides after saving');
    await page.fill('#set-email', 'owner2@example.com');

    // Jam operasional
    await page.click('.settings-nav-item[data-section="jam"]');   // dirty (email) → confirm
    await page.waitForTimeout(400);
    check(await visible(page, '#modal-confirm'), 'leaving a section with unsaved changes asks first');
    await page.click('#btn-confirm-modal-no');
    await page.waitForTimeout(500);
    check((await page.inputValue('#set-email')) === 'owner2@example.com', 'Batal on the question keeps the unsaved edit');
    await page.click('#settings-savebar .btn-secondary');
    check((await page.inputValue('#set-email')) === 'gym-owner@example.com', 'Batal on the save bar restores the saved value');
    await page.click('.settings-nav-item[data-section="jam"]');
    check((await page.inputValue('[data-k="h1s"]')) === '6' && (await page.inputValue('[data-k="h1e"]')) === '21', 'Settings pre-fills today\'s business hours (Senin 06–21)');
    const jam = (day, line, side, v) => page.selectOption('[data-jam="s|' + day + '|' + line + '|' + side + '"]', v);
    await page.click('[data-jamhead="s|0"]');
    await jam(0, 0, 0, '12');
    check((await page.inputValue('[data-k="h0e"]')) === '13' && (await page.locator('[data-jam="s|0|0|1"] option[value="12"]').count()) === 0, 'closing time always stays after opening time');
    await jam(0, 0, 0, '8'); await jam(0, 0, 1, '11');
    await page.click('#settings-save-btn');
    await page.waitForTimeout(500);
    check(JSON.parse(env.props.BUSINESS_HOURS_JSON)['0'][0] === 8 && JSON.parse(env.props.BUSINESS_HOURS_JSON)['0'][1] === 11, 'business hours override is saved');
    check(env.props.NOTIF_EMAIL === 'gym-owner@example.com', 'saving Jam Operasional leaves other settings alone');
    // T-3507: istirahat dan tutup seharian
    await page.click('[data-jamhead="s|1"]');
    check(await page.locator('[data-jam="s|0|0|0"]').count() === 0 && await page.locator('[data-jam="s|1|2|0"]').count() === 0, 'one day is open at a time, a second break row waits for the first');
    const box = await page.locator('[data-jam="s|1|1|0"]').boundingBox();
    check(!!box && box.height >= 44, 'hour dropdowns are 44 px tap targets');
    await jam(1, 1, 0, '12');
    check((await page.inputValue('[data-jam="s|1|1|1"]')) === '13' && await visible(page, '#settings-savebar'), 'picking a break start fills 12–13 and shows the save bar');
    check((await page.locator('[data-jam="s|1|1|1"] option[value="21"]').count()) === 0, 'a break cannot reach closing time');
    await jam(1, 1, 1, '14');
    check((await page.textContent('[data-jamhead="s|1"]')).includes('06–12, 14–21'), 'the day row shows the open hours around the break');
    await page.click('[data-jamhead="s|2"]');
    await jam(2, 1, 0, '12');
    check((await page.inputValue('[data-jam="s|2|1|1"]')) === '14', 'the next day ends the break at the same hour');
    await jam(2, 1, 0, '');
    check((await page.inputValue('[data-k="h2b"]')) === '' && (await page.textContent('[data-jamhead="s|2"]')).includes('06–21'), 'Tidak ada removes the break');
    await page.click('[data-jamhead="s|0"]');
    await jam(0, 0, 0, '');
    check((await page.textContent('[data-jamhead="s|0"]')).includes('Tutup seharian') && await page.locator('[data-jam="s|0|0|1"]').count() === 0, 'Tutup seharian closes the day and hides its hours');
    check(JSON.parse(env.props.BUSINESS_HOURS_JSON)['0'][0] === 8, 'nothing is saved before Simpan');
    await page.click('#settings-save-btn');
    await page.waitForTimeout(500);
    check(env.props.BUSINESS_HOURS_JSON === JSON.stringify({ 0: [0, 0], 1: [6, 21, [[12, 14]]], 2: [6, 21], 3: [6, 21], 4: [6, 21], 5: [6, 21], 6: [6, 21] }), 'the break and the closed day are saved ' + env.props.BUSINESS_HOURS_JSON);
    check((await page.textContent('[data-jamhead="s|1"]')).includes('06–12, 14–21') && (await page.textContent('[data-jamhead="s|0"]')).includes('Tutup seharian') && (await page.textContent('.settings-nav-item[data-section="jam"]')).includes('6 hari'), 'the saved break and closed day show again, the list says 6 hari');

    // Keamanan
    await page.click('.settings-nav-item[data-section="keamanan"]');
    check((await page.getAttribute('#set-loginMaxFails', 'placeholder')) === 'Bawaan 10' && (await page.inputValue('#set-loginMaxFails')) === '', 'a default number shows as the "Bawaan" placeholder');
    await page.fill('#set-loginMaxFails', '4');
    await page.click('#settings-save-btn');
    await page.waitForTimeout(500);
    check(env.props.LOGIN_MAX_FAILS === '4', 'login lockout threshold is saved');
    await page.fill('#set-loginMaxFails', '');
    await page.click('#settings-save-btn');
    await page.waitForTimeout(500);
    check(env.props.LOGIN_MAX_FAILS === undefined, 'clearing a number returns to the default');

    // Pengingat
    await page.click('.settings-nav-item[data-section="pengingat"]');
    await page.waitForTimeout(500);
    check((await page.locator('#settings-body .card-flat .toggle').count()) >= 5, 'Pengingat has a master switch and a card per reminder type (incl. makan pagi/sore)');
    check((await page.locator('#rmd-status').count()) === 0 && !/[Tt]rigger/.test(await page.textContent('#settings-body')), 'Pengingat shows no Apps Script trigger row');
    check((await page.locator('.rmd-acc').count()) >= 13 && (await page.locator('.rmd-acc[open]').count()) === 0, 'each reminder type folds its hour, message and test into a closed accordion');
    await page.click('#rmd-acc-makan-pagi > summary');
    check(await page.isVisible('[data-k="job-makan-pagi-hour"]'), 'tapping the accordion shows the hour field');
    await page.click('[data-k="job-makan-pagi-enabled"]');
    await page.fill('[data-k="job-makan-pagi-hour"]', '7');
    await page.click('#settings-save-btn');
    await page.waitForTimeout(500);
    check(env.props.RMD_MAKAN_PAGI_ENABLED === 'false' && env.props.RMD_MAKAN_PAGI_HOUR === '7', 'meal reminders (on by default) can be switched off and timed from the panel');

    // ── Pesan ke klien: template + pratinjau, dan saklar per klien ────────────
    await page.click('.settings-nav-item[data-section="pengingat"]');
    await page.waitForTimeout(700);
    await page.evaluate(() => document.querySelectorAll('.rmd-acc').forEach(d => { d.open = true; }));
    check(await page.locator('[data-k="job-sesi-besok-enabled"]').count() === 1, 'Pengingat has a "Sesi besok" card');
    check((await page.locator('#settings-body textarea[data-k$="-tpl"]').count()) === 14, 'every reminder type has an editable client message (14 with Kembali latihan, Fase AD1)');
    check((await page.textContent('#pv-pr')).startsWith('Halo Kak Budi, pengingat PR Kakak'), 'the preview shows the default client message with sample data');
    check((await page.locator('[data-k="job-rekap-bulanan-enabled"]:not(:checked), [data-k="job-selamat-milestone-enabled"]:not(:checked), [data-k="job-waktunya-ukur-enabled"]:not(:checked)').count()) === 3, 'the three new message types (rekap, milestone, ukur) start switched off');
    check((await page.textContent('#pv-rekap-bulanan')).includes('rekap latihan bulan September') && (await page.textContent('#pv-selamat-milestone')).includes('badge 25 sesi') && (await page.textContent('#pv-waktunya-ukur')).includes('waktunya mencatat progres'), 'the new types show a preview of their client message');
    await page.click('[data-k="job-waktunya-ukur-enabled"]');   // saklar langsung tersimpan (tanpa tombol Simpan)
    await page.waitForTimeout(900);
    check(env.props.RMD_WAKTUNYA_UKUR_ENABLED === 'true', 'a new message type can be switched on from Pengaturan');
    await page.fill('#set-job-pr-tpl', 'Hai {nama}, PR: {pr}');
    await page.waitForTimeout(800);
    check((await page.textContent('#pv-pr')).startsWith('Hai Budi, PR: •'), 'the preview updates while typing');
    await page.fill('#set-job-pr-tpl', 'Hai {foo}');
    check((await page.locator('[data-fk="job-pr-tpl"].has-error').count()) === 1 && await page.isDisabled('#settings-save-btn'), 'an unknown placeholder shows an error and blocks saving');
    await page.fill('#set-job-pr-tpl', 'Hai {nama}, PR: {pr}');
    await page.click('#settings-save-btn');
    await page.waitForTimeout(700);
    check(env.props.RMD_TPL_PR === 'Hai {nama}, PR: {pr}', 'the message template is saved');
    await page.click('#set-job-pr-tpl ~ .link-btn');
    check((await page.inputValue('#set-job-pr-tpl')).startsWith('Halo Kak {nama}'), '"Kembalikan pesan bawaan" restores the default text');
    await page.click('#settings-save-btn');
    await page.waitForTimeout(600);
    check(env.props.RMD_TPL_PR === undefined, 'saving the default text stores no override');

    // ── Paket & Harga (desktop) ───────────────────────────────────────────────
    await page.click('.settings-nav-item[data-section="paket"]');
    await page.waitForTimeout(600);
    check((await page.locator('#pkg-list .pkg-row').count()) === 2, 'Paket & Harga lists the 2 active packages by default');
    await page.click('#pkg-show-inactive');
    check((await page.locator('#pkg-list .pkg-row').count()) === 3 && (await page.locator('.pkg-inactive').count()) === 1, '"Nonaktif" opens and adds the inactive package, marked as such');
    check(!(await visible(page, '#pkg-filter')) && (await page.locator('#pkg-list .pkg-h').count()) >= 1, 'packages sit in groups, and the category bar stays away with 8 packages or fewer');
    await page.click('#pkg-add');
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-package'), '"+ Paket" opens the editor');
    await page.click('#pkg-save-btn');
    check((await page.locator('#pkg-f-name.has-error').count()) === 1 && (await page.locator('#pkg-f-price.has-error').count()) === 1, 'saving an empty form shows errors on name and price');
    await page.fill('#pkg-name', 'Pro 12');
    await page.selectOption('#pkg-cat', 'premium');
    await page.fill('#pkg-price', '1200000');
    check((await page.inputValue('#pkg-price')) === '1.200.000', 'price is formatted with thousand separators as you type');
    await page.click('#pkg-flex');
    check(await page.isDisabled('#pkg-sessions'), '"Fleksibel" disables the sessions field');
    await page.click('#pkg-flex');
    await page.fill('#pkg-sessions', '12');
    await page.click('#pkg-f-sessions [aria-label="Tambah sesi"]');
    await page.click('#pkg-f-sessions [aria-label="Kurangi sesi"]');
    check((await page.inputValue('#pkg-sessions')) === '12', 'the − and + buttons change the sessions by one');
    await page.fill('#pkg-dur-n', '2');
    await page.selectOption('#pkg-dur-u', '1');
    check((await page.inputValue('#pkg-duration')) === '2 Minggu', 'the length is kept as text (number and unit)');
    await page.selectOption('#pkg-dur-u', 'x');
    check(await visible(page, '#pkg-duration'), '"Lainnya" takes a free length');
    await page.selectOption('#pkg-dur-u', '2');
    await page.fill('#pkg-dur-n', '1');
    await page.click('#pkg-fold-benefit');
    await page.fill('#pkg-benefit-input', '1-on-1');
    await page.press('#pkg-benefit-input', 'Enter');
    await page.fill('#pkg-benefit-input', 'Diet');
    await page.click('#form-package .pkg-benefit-add .btn');
    check((await page.locator('#pkg-benefits .pkg-b').count()) === 2, 'Enter and "Tambah" add benefits');
    const pv = await page.textContent('#pkg-preview');
    check(['Pro 12', '1.200.000', '12 sesi · 1 Bulan', '1-on-1', 'Diet'].every(t => pv.includes(t)), 'the card on top shows what the client will see: ' + pv);
    await page.click('#pkg-save-btn');
    await page.waitForTimeout(700);
    const newRow = env.sheet('PriceList').rows.find(r => r[1] === 'Pro 12');
    check(!!newRow && newRow[3] === 1200000 && newRow[4] === 12 && newRow[5] === '1 Bulan' && newRow[7] === '1-on-1, Diet' && newRow[8] === false, 'new package is saved to the sheet (inactive, price as a number, benefits joined)');
    check(/^PKG-\d{8}-/.test(newRow[0]), 'the package ID is generated by the server');
    check(!(await visible(page, '#sheet-package')), 'the editor closes after saving');
    check(!(await page.evaluate(() => window.priceListData.some(p => p.namaPaket === 'Pro 12'))), 'an inactive package is not in the public price list');
    await page.click('#pkg-list [data-pkg-row="' + newRow[0] + '"]');
    await page.waitForTimeout(500);
    await page.click('#sheet-package .toggle:has(#pkg-active)');
    await page.click('#pkg-save-btn');
    await page.waitForTimeout(900);
    check(await page.evaluate(() => window.priceListData.some(p => p.namaPaket === 'Pro 12')), 'switching a package on updates the price list in the panel without a reload');
    check(env.call('getPriceList').some(p => p.namaPaket === 'Pro 12'), 'and it appears on the public price list');
    await page.click('[data-pkg-row="P1"]');
    await page.waitForTimeout(500);
    await page.click('#pkg-fold-more');
    check(await page.isDisabled('#pkg-delete') && (await page.textContent('#pkg-delete-note')).includes('Dipakai 2 klien'), 'a package in use cannot be deleted, and the reason is shown');
    await page.click('#sheet-package .sheet-head .icon-btn');
    await page.waitForTimeout(500);

    // ── Saklar pengingat per klien (halaman klien) ─────────────────────────────
    await page.evaluate(() => window.navigate('clients', { force: true }));
    await page.waitForTimeout(400);
    check((await page.locator('#view-clients .stat-tile').count()) === 0 && (await page.locator('#view-clients .insight-hero, #view-clients .card-ink').count()) === 0 && /\d+ klien/.test(await page.textContent('#cl-sub')),
      'Klien list: no summary card and no count tiles; the numbers are in the band (S7, Fase AC)');
    await page.evaluate(() => { window.navigate('clients'); window.openProfile('PT-A'); });
    await page.waitForTimeout(700);
    // Fase AC: pengingat WhatsApp ada di tab Data → ubin → lembar sendiri.
    await page.evaluate(() => window.cpTab('data'));
    await page.waitForTimeout(300);
    await page.click('#profile-care-wrap .cp-tile:has-text("Pengingat WhatsApp")');
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-cp-remind') && (await page.locator('#profile-remind-prefs input[data-remind]:checked').count()) === 10, 'client page: Data → Pengingat WhatsApp opens a sheet with all nine reminder switches on');
    await page.click('#profile-remind-prefs input[data-remind="pr"]');
    await page.waitForTimeout(600);
    check(env.memberRow('PT-A')[15] === 'pr', 'client page: switching PR off is saved for that client (MemberData column P)');
    await page.click('#profile-remind-prefs input[data-remind="pr"]');
    await page.waitForTimeout(500);
    check(env.memberRow('PT-A')[15] === '', 'client page: switching it back on clears it');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.evaluate(() => window.cpTab('ringkasan'));

    // ── Progres di halaman klien (panel) ───────────────────────────────────────
    check(await visible(page, '.client-hero') && (await page.locator('#detail-body [data-cptab]').count()) === 5, 'client page: black client card and five tabs (Ringkasan, Progres, Latihan, Gizi, Data)');
    const tabBox = await page.evaluate(() => { const t = document.querySelector('#detail-body .cp-tabs'), d = document.querySelector('#detail-body'); if (!t || !d) return null; const r = t.getBoundingClientRect(), dr = d.getBoundingClientRect(); return { l: Math.round(r.left - dr.left), r: Math.round(dr.right - r.right), over: t.scrollWidth - t.clientWidth, chips: Array.from(t.children).map(c => Math.round(c.scrollWidth - c.clientWidth)) }; });
    check(!!tabBox && tabBox.l >= 0 && tabBox.r >= 0 && tabBox.over <= 1 && tabBox.chips.every(x => x <= 1), 'client page: the tab pills stay inside the panel (no bleed) ' + JSON.stringify(tabBox));
    await page.evaluate(() => { const b = document.querySelector('#detail-body'); if (b) b.scrollTop = 0; });
    await shot(page, 'admin-client-tabs');
    await page.evaluate(() => window.cpTab('progres'));
    await page.waitForTimeout(300);
    check(await visible(page, '#detail-body .cp-pgseg') && (await page.locator('#detail-body .cp-pgseg [data-cpseg]').count()) === 4 && await visible(page, '#cp-ph-progress'), 'client page: Progres opens on its Ringkasan sub-tab (Ringkasan, Ukuran, Tes, Foto)');
    await page.evaluate(() => window.cpPgSeg('ukuran'));
    await page.waitForTimeout(150);
    check(await visible(page, '#profile-progress-wrap') && (await page.textContent('#profile-progress-wrap')).includes('Belum ada catatan'), 'client page: a Progres section is shown');
    await page.waitForTimeout(500);
    check((await page.textContent('#profile-tests-wrap')).includes('Tes kebugaran'), 'client page: fitness tests are in the Progres tab (Fase AC)');
    await page.evaluate(() => window.cpTab('perawatan'));   // nama lama → tab Data
    await page.waitForTimeout(300);
    const careTxt = await page.textContent('#profile-care-wrap');
    check(await visible(page, '#profile-care-wrap') && ['Profil', 'Kesehatan', 'Assessment', 'Catatan privat', 'Masukan klien', 'Pengingat WhatsApp'].every(t => careTxt.includes(t)), 'client page: the Data tab (old name "perawatan") is a hub: profile, health, assessment, private notes, feedback, reminders');
    await page.evaluate(() => window.cpTab('gizi'));
    await page.waitForTimeout(400);
    const gzCols = await page.evaluate(() => Array.from(document.querySelectorAll('#profile-nut-wrap > .cp-col')).map(c => { const r = c.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }));
    check(gzCols.length === 2 && gzCols[1][0] > gzCols[0][0] && Math.abs(gzCols[1][1] - gzCols[0][1]) <= 2 && (await elOverflow(page, '#detail-body')) <= 1, 'wide client page: the Gizi tab has the numbers on the left and the coach inputs on the right ' + JSON.stringify(gzCols));
    // Fase AC (Wave 4): satu tautan "Ubah data gizi" di kepala Data & dasar; tanpa tombol bagikan atau deretan tombol di tab.
    const gzBtns = await page.evaluate(() => Array.from(document.querySelectorAll('#detail-body [data-cppane="gizi"] button')).filter(b => !b.classList.contains('cp-row') && !b.closest('summary') && b.getClientRects().length).map(b => b.textContent.trim()));
    check(gzBtns.length <= 4 && gzBtns.includes('Ubah data gizi') && (await page.locator('#detail-body [data-cppane="gizi"] [onclick*="shareCard"]').count()) === 0, 'Gizi tab: one "Ubah data gizi" link, no share buttons or button rows ' + JSON.stringify(gzBtns));
    // The coach can type an age for the client (Gizi → Ubah data gizi).
    await page.click('#profile-nut-wrap .cp-link:has-text("Ubah data gizi")');
    await page.waitForTimeout(600);
    check(await visible(page, '#nut-umur') && (await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('nut-umur')).fontSize))) >= 16, 'umur: the Gizi edit sheet has an age field (16 px)');
    await page.fill('#nut-umur', '29');
    await page.fill('#nut-tinggi', '170');
    await page.selectOption('#nut-jk', 'P');
    await page.selectOption('#nut-goal', 'jaga');
    await page.click('#modal-nut-edit button[type=submit]');
    await page.waitForTimeout(1200);
    check((await page.textContent('#profile-nut-wrap')).includes('29 tahun (manual)'), 'umur: the typed age shows on the Gizi tab');
    await page.evaluate(() => window.cpTab('data'));
    await page.waitForTimeout(300);
    const careCols = await page.evaluate(() => { const t = Array.from(document.querySelectorAll('#profile-care-wrap .cp-tile')).map(c => Math.round(c.getBoundingClientRect().top)); return { tiles: t.length, perRow: t.filter(x => x === t[0]).length }; });
    check(careCols.tiles === 6 && careCols.perRow === 3 && (await page.evaluate(() => getComputedStyle(document.querySelector('#detail-body [data-cppane="ringkasan"]')).display)) === 'none',
      'wide client page: Data hub tiles three per row, hidden tabs stay hidden ' + JSON.stringify(careCols));
    await page.evaluate(() => window.openCareTests('PT-A'));
    await page.waitForTimeout(500);
    check(await visible(page, '#ft-pushup') && (await page.getAttribute('#ft-pushup', 'inputmode')) === 'decimal', 'fitness test sheet opens with a decimal keypad');
    // Timer 1 menit di tes kebugaran: hitung mundur, jeda, ulang, selesai (jam sistem digeser), plank = stopwatch.
    check(!(await visible(page, '#ft-timer')) && (await page.locator('#ft-fields .tm-start').count()) === 3, 'fitness tests: push-up, squat and plank each get a timer button');
    await page.click('#ft-pushup >> xpath=following-sibling::button');
    check(await visible(page, '#ft-timer') && (await page.textContent('#ft-timer-time')) === '1:00' && (await page.textContent('#ft-timer-label')).includes('Push-up'), 'timer: opens for push-up at 1:00');
    await page.click('#ft-timer-toggle');
    await page.waitForTimeout(1300);
    const running = await page.textContent('#ft-timer-time');
    check(/^0:5[7-9]$/.test(running), 'timer: counts down from 1:00 (' + running + ')');
    await page.click('#ft-timer-toggle');
    const paused = await page.textContent('#ft-timer-time');
    await page.waitForTimeout(800);
    check((await page.textContent('#ft-timer-time')) === paused && (await page.textContent('#ft-timer-toggle')) === 'Lanjut', 'timer: pause holds the time and offers "Lanjut"');
    await page.click('#ft-timer-toggle');
    await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 61000; });
    await page.waitForTimeout(500);
    check((await page.textContent('#ft-timer-time')) === '0:00' && (await page.locator('#ft-timer.done').count()) === 1, 'timer: finishes at 0:00');
    check(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'ft-pushup', 'timer: focus moves to the push-up field when time is up');
    const tmBtn = await page.locator('#ft-timer .btn, #ft-fields .tm-start').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width && r.height < 43.5).length);
    check(tmBtn === 0, 'timer: every timer button is at least 44 px');
    await page.click('#ft-timer .btn-outline');
    check((await page.textContent('#ft-timer-time')) === '1:00', 'timer: "Ulang" returns to 1:00');
    await page.click('#ft-plank >> xpath=following-sibling::button');
    await page.click('#ft-timer-toggle');
    await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 42000; });
    await page.waitForTimeout(400);
    await page.click('#ft-timer-toggle');
    check(parseInt(await page.inputValue('#ft-plank'), 10) >= 42, 'timer: the plank stopwatch writes its seconds into the field');
    check((await overflowX(page)) <= 0, 'fitness tests sheet: no sideways scroll on the phone');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.evaluate(() => window.openAssessment('PT-A'));
    await page.waitForTimeout(500);
    check(await visible(page, '#as-goal'), 'assessment sheet opens');
    check((await page.locator('#modal-care-assess input[inputmode=decimal]').count()) === 10, 'assessment: weight, waist, six body measures, body fat and hip');
    check(!(await page.locator('#as-chest').count()) && (await page.locator('#as-lenganKanan').count()) === 1, 'assessment: the old chest and arm fields are replaced by right/left arm, abdomen, thighs and chest');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    // Program latihan (Fase J2 → Fase M): tab Program di halaman klien, editor form, template.
    await page.evaluate(() => window.cpTab('program'));
    await page.waitForTimeout(300);
    check((await page.textContent('#profile-program-wrap')).includes('Belum ada program') && (await page.locator('#profile-program-wrap .cp-link:has-text("Atur program")').count()) === 1, 'client page: the Latihan tab starts with an empty Program section and its "Atur program" link');
    // Fase AC (Wave 3): tidak ada tombol di bagian Program selain tautan "Atur program" (Mulai latihan di kartu klien, sisanya di lembar).
    check((await page.locator('#profile-program-wrap button:not(.ex-th-btn):not(.help-btn)').count()) === 1, 'client page: the Program section has one link, no button rows, at most a "?" (Mulai latihan is in the client card)');
    check(await page.evaluate(() => { const w = document.getElementById('profile-program-wrap'), c = document.getElementById('cp-ins-latihan'); return !!(w && c && (w.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)); }), 'client page: the Program card comes before the insight cards on the Latihan tab');
    await page.click('#profile-program-wrap .cp-link:has-text("Atur program")');
    await page.waitForTimeout(400);
    check(await visible(page, '#sheet-cp-prog') && (await page.textContent('#cpp-body')).includes('Buat program'), 'Atur program: one sheet holds the program settings');
    check((await page.locator('#cpp-body .chip').count()) === 0 && (await page.locator('#cpp-body .cpm-row').count()) >= 1, 'Atur program: settings rows with switches, no pill buttons');
    // Fase AI (T-2940): Template XNK from Atur program — list, preview with weekly sets and sources, apply to a client.
    {
      check((await page.textContent('#cpp-body')).includes('Pakai Template XNK'), 'Template XNK: Atur program offers the built-in templates');
      await page.evaluate(() => window.xtOpen('PT-B'));
      await page.waitForTimeout(1200);
      check((await page.textContent('#wls-body')).includes('Full Body 3-Day — Beginner') && (await overflowX(page)) <= 0, 'Template XNK: the sheet lists templates with level chips and no sideways scroll');
      await page.click('#wls-body .xt-row:has-text("Full Body 3-Day — Beginner")');
      await page.waitForTimeout(1000);
      const xtTxt = await page.textContent('#wls-body');
      check(xtTxt.includes('Set per otot per minggu') && xtTxt.includes('Sumber:') && xtTxt.includes('Pakai untuk klien') && xtTxt.includes('Salin ke template saya'), 'Template XNK: the preview shows days, weekly sets per muscle, sources and both actions');
      await shot(page, 'admin-xnk-template');
      await page.click('#wls-body button:has-text("Pakai untuk klien")');
      await page.waitForTimeout(1200);
      check(env.sheet('ProgramItems').rows.some(r => String(r[1]) === 'PT-B' && String(r[21]) === 'tpl:fb3-beginner'), 'Template XNK: "Pakai untuk klien" writes the client program marked tpl:<id>');
      await page.click('#profile-program-wrap .cp-link:has-text("Atur program")');
      await page.waitForTimeout(400);
    }
    await page.click('#cpp-body button:has-text("Buat program")');
    await page.waitForTimeout(700);
    check(await visible(page, '#prg-form') && !(await page.locator('#prg-text').count()), 'program editor: opens as a form (the text box is gone)');
    check((await page.locator('#prg-form .pb-nums button').count()) === 7, 'program form: an empty program asks how many days a week');
    await page.click('#prg-form .pb-nums button >> nth=0');
    await page.waitForTimeout(200);
    check((await page.locator('#prg-form .pf-day').count()) === 1 && (await page.inputValue('#prg-form .pf-hari')) === 'Hari A', 'program form: "1 hari" adds Hari A');
    await page.route('https://xnk.my.id/exercises/exercises.min.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ v: 2, base: 'data:image/gif;base64,', credit: 'test', items: [{ id: '0025', n: 'Bench Press (Barbell)', r: 'barbell bench press', b: 'chest', q: 'barbell', t: 'pectorals', g: 'R0lGODlhAQABAAAAACw=' }, { id: '0026', n: 'Goblet Squat (Dumbbell)', r: 'goblet squat', b: 'upper legs', q: 'dumbbell', t: 'quads', g: 'R0lGODlhAQABAAAAACw=' }, { id: '0030', n: 'Push Up', r: 'push-up', b: 'chest', q: 'body weight', t: 'pectorals', g: 'R0lGODlhAQABAAAAACw=' }] }) }));
    await page.click('#prg-form .pf-day button:has-text("Gerakan")');
    await page.waitForTimeout(400);
    check(await visible(page, '#ex-search') && (await page.textContent('#exs-title')).includes('Hari A') && (await page.locator('#exs-part').count()) === 1 && (await page.locator('#modal-program.under[inert]').count()) === 1, 'search: "+ Gerakan" opens its own search sheet with a body-part dropdown, the program stays behind it (not reachable)');
    await page.fill('#exs-q', 'squat');
    await page.waitForTimeout(500);
    check((await page.locator('#exs-list .ex-li').count()) === 2 && (await page.locator('#exs-list img.ex-th, #exs-list .ex-th.rig-th').count()) === 1 && (await overflowX(page)) <= 0, 'search: filters the library, offers the typed name, shows the picture (our figure for Goblet Squat), no sideways scroll');
    await shot(page, 'admin-ex-search');
    await page.click('#exs-list .ex-pick >> nth=1');
    await page.waitForTimeout(200);
    check(await visible(page, '#exs-foot') && (await page.textContent('#exs-add')).includes('Tambah gerakan') && (await page.locator('#exs-list .ex-li.on').count()) === 1, 'search: a tap selects the row and shows the "Tambah" button');
    await page.click('#exs-add');
    await page.waitForTimeout(300);
    check(await visible(page, '#modal-program') && !(await visible(page, '#ex-search')) && (await page.locator('#prg-form .pf-item').count()) === 1 && (await page.textContent('#prg-form .pf-item')).includes('Goblet Squat (Dumbbell)') && (await page.textContent('#prg-form .pf-item')).includes('3 × 8–12'), 'search: picking returns to the program sheet with a 3 × 8–12 row');
    check(!(await page.locator('#prg-form .pf-item.open').count()), 'program form: a new exercise stays one closed line');
    await page.click('#prg-form .pf-item .pf-sum');
    await page.waitForTimeout(200);
    const pfFont = await page.locator('#prg-form .pf-edit input.input, #prg-form .pf-edit select').evaluateAll(els => els.filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length);
    check(pfFont === 0 && (await page.locator('#prg-form .pf-edit select.pf-kind').count()) === 1 && (await page.inputValue('#prg-form [data-pf="d0i0.rest"]')) === '90' && !(await page.locator('#prg-form .pf-more[open]').count()), 'program form: kind is a dropdown, "Lainnya" starts closed, rest starts at 90 s, 16 px fields');
    await page.fill('#prg-form [data-pf="d0i0.kg"]', '20');
    await page.fill('#prg-form [data-pf="d0i0.rest"]', '60');
    await page.click('#prg-form .pf-day button:has-text("Gerakan")');
    await page.waitForTimeout(400);
    check((await page.textContent('#exs-list .exs-lbl >> nth=0')) === 'Gerakan terakhir' && (await page.textContent('#exs-list .ex-li >> nth=0')).includes('Goblet Squat (Dumbbell)'), 'search: the exercise just picked shows first under "Gerakan terakhir"');
    await page.fill('#exs-q', 'Bench press');
    await page.waitForTimeout(400);
    await page.click('#exs-list .ex-pick >> nth=0');
    await page.click('#exs-add');
    await page.waitForTimeout(300);
    check((await page.locator('#prg-form .pf-item').count()) === 2 && (await page.textContent('#prg-form .pf-item >> nth=1')).includes('Bench press') && (await page.textContent('#prg-form .pf-item >> nth=0')).includes('20 kg'), 'search: "Pakai nama" adds a free exercise and earlier fields are kept');
    await page.click('#prg-form .pf-item >> nth=1 >> .pf-sum');
    await page.waitForTimeout(200);
    await page.fill('#prg-form [data-pf="d0i1.repMin"]', '');
    await page.click('#prg-save');
    await page.waitForTimeout(600);
    check((await page.textContent('#prg-err')).includes('Hari A, Bench press: isi rep'), 'program form: the server names the day and exercise of a bad field');
    await page.fill('#prg-form [data-pf="d0i1.repMin"]', '10');
    await page.click('#pb-day-add');
    await page.waitForTimeout(200);
    await page.click('#prg-form .pf-day >> nth=1 >> button:has-text("Gerakan")');
    await page.waitForTimeout(400);
    await page.selectOption('#exs-part', 'chest');
    await page.waitForTimeout(300);
    check((await page.locator('#exs-list .ex-li').count()) === 2 && (await page.locator('#exs-equip').count()) === 1, 'search: the body-part dropdown filters without typing; an equipment dropdown sits next to it');
    await page.click('#exs-list .ex-pick:has-text("Push Up")');
    await page.click('#exs-add');
    await page.waitForTimeout(300);
    check((await page.textContent('#prg-form .pf-day >> nth=1')).includes('Push Up') && (await page.textContent('#prg-form .pf-day >> nth=1')).includes('3 × 8–12') && !(await page.textContent('#prg-form .pf-day >> nth=1')).includes('kg'), 'program form: a bodyweight exercise gets reps only');
    await page.click('#prg-form .pf-day >> nth=0 >> .pf-item >> nth=1 >> .pf-sum');
    await page.waitForTimeout(200);
    await page.click('#prg-form .pf-day >> nth=0 >> .pf-item >> nth=1 >> button[aria-label^="Naikkan"]');
    await page.waitForTimeout(200);
    check((await page.textContent('#prg-form .pf-day >> nth=0 >> .pf-item >> nth=0')).includes('Bench press'), 'program form: ↑ moves an exercise up');
    await page.click('#prg-form .pf-day >> nth=0 >> .pf-item >> nth=0 >> button[aria-label^="Turunkan"]');
    await page.waitForTimeout(200);
    await page.click('#prg-form .pf-day >> nth=0 >> .pf-item >> nth=1 >> .pf-more > summary');
    await page.check('#prg-form [data-join="0.1"]');
    await page.waitForTimeout(200);
    check((await page.locator('#prg-form .pf-item.joined').count()) === 1 && (await page.locator('#prg-form .pf-item.open .pf-more[open]').count()) === 1, 'program form: "Superset dengan gerakan di atas" (under Lainnya) joins the rows and Lainnya stays open');
    await shot(page, 'admin-program-form');
    await page.click('#modal-program button[aria-label="Menu program"]');
    await page.waitForTimeout(400);
    await page.click('#sheet-prog .cpm-row:has-text("Simpan sebagai template")');
    await page.waitForTimeout(200);
    await page.fill('#prg-tpl-name', 'Pemula 2 hari');
    await page.check('#prg-tpl-pub');
    await page.click('#prg-tpl-save');
    await page.waitForTimeout(700);
    check(env.sheet('ProgramItems').rows.some(r => !r[1] && r[2] === 'Pemula 2 hari' && r[20] === 1), 'program editor: "Simpan template" stores a reusable template, shown in the clients\' Jelajahi when ticked');
    const prgBad = await page.locator('#modal-program button:visible').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width && r.height < 43.5).length);
    check(prgBad === 0 && (await overflowX(page)) <= 0, 'program editor: buttons are at least 44 px and nothing scrolls sideways');
    await page.click('#prg-save');
    await page.waitForTimeout(800);
    const prgRows = env.sheet('ProgramItems').rows.filter(r => r[1] === 'PT-A');
    check((await page.textContent('#profile-program-wrap')).includes('Hari A') && (await page.locator('#profile-program-wrap .cp-day .prg-ex').count()) === 3 && prgRows.length === 3, 'program: saved for the client and summarised on the client page');
    check(prgRows[0][16] === 'A' && prgRows[1][16] === 'A' && prgRows[0][14] === 20 && prgRows[0][15] === 60 && prgRows[2][17] === 'badan', 'program: superset, target kg, rest and kind are stored ' + JSON.stringify(prgRows.map(r => r.slice(12, 18))));
    // Mode latihan (Fase M), coach di PC: dua kolom, superset bergantian, simpan dengan rasa.
    check((await page.locator('#profile-program-wrap .cp-day.is-next .pill:has-text("Berikutnya")').count()) === 1, 'program: the next day is marked "Berikutnya"');
    await page.click('#detail-body .cp-card .cp-act:has-text("Mulai latihan")');
    await page.waitForTimeout(900);
    check(await visible(page, '#wl-screen') && (await page.locator('#wl-screen .wl-ex').count()) === 2, 'live workout (PC): the day\'s two exercises as compact cards');
    const cardTops = await page.locator('#wl-screen .wl-ex').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
    check(cardTops.length === 2 && cardTops[0] === cardTops[1], 'live workout (PC): cards sit side by side in a grid ' + JSON.stringify(cardTops));
    check((await page.textContent('#wl-title')).startsWith('Hari A') && (await page.locator('#wl-screen .wl-ex >> nth=0 >> .wl-tr:not(.wl-th)').count()) === 3 && (await page.textContent('#wl-screen .wl-ex >> nth=0 >> .wl-th')).includes('SEBELUMNYA'), 'live workout: the first exercise shows its three planned sets as table rows (SET | SEBELUMNYA | KG | REP | ✓)');
    check(await visible(page, '#wl-stats') && (await page.textContent('#wl-stats')).includes('Volume') && (await page.locator('#wl-stats svg.wl-mm').count()) === 1, 'live workout: duration, volume, sets and the muscle map sit under the top bar');
    // The 250 ms timer must only touch text that changed (each write = a layout; phones ran hot during a workout).
    const wlWrites = await page.evaluate(() => new Promise(res => {
      const n = { sub: 0, dur: 0 }, sub = document.getElementById('wl-sub'), dur = document.getElementById('wl-st-dur');
      const mo = new MutationObserver(list => list.forEach(m => { const t = m.target.nodeType === 3 ? m.target.parentNode : m.target; if (t === sub) n.sub++; else if (t === dur) n.dur++; }));
      if (sub) mo.observe(sub, { childList: true, characterData: true, subtree: true });
      if (dur) mo.observe(dur, { childList: true, characterData: true, subtree: true });
      setTimeout(() => { mo.disconnect(); res(Object.assign(n, { live: !!dur })); }, 2100);
    }));
    check(wlWrites.live && wlWrites.sub === 0 && wlWrites.dur <= 3, 'live workout: the timer writes the clock only when it changes (≤ 3 in 2 s, header untouched) ' + JSON.stringify(wlWrites));
    await shot(page, 'admin-live-workout');
    const kg0 = '#wl-screen .wl-in[data-i="0"][data-j="0"][data-f="berat"]';
    check((await page.textContent('#wl-screen .wl-ex >> nth=0')).includes('Goblet Squat (Dumbbell)') && (await page.getAttribute(kg0, 'placeholder')) === '20' && (await page.inputValue(kg0)) === '', 'live workout: rows start grey from the coach\'s target weight');
    {   // Keyboard HP (Android) mengecilkan tinggi layar: kolom yang diketik harus tetap fokus (tidak dirender ulang).
      const vp = page.viewportSize();
      await page.focus(kg0);
      await page.setViewportSize({ width: vp.width, height: Math.round(vp.height * 0.6) });
      await page.waitForTimeout(400);
      check(await page.evaluate(sel => document.activeElement === document.querySelector(sel), kg0), 'live workout: a height-only resize (phone keyboard) keeps the typed field focused');
      await page.setViewportSize(vp);
      await page.waitForTimeout(300);
    }
    await page.fill(kg0, '25');
    await page.waitForTimeout(100);
    check((await page.getAttribute('#wl-screen .wl-in[data-i="0"][data-j="2"][data-f="berat"]', 'placeholder')) === '25', 'table: a typed weight carries to the next untouched sets');
    await page.click('#wl-screen .wl-ex >> nth=0 >> .wl-ck >> nth=0');
    await page.waitForTimeout(400);
    check((await page.locator('#wl-screen .wl-ex >> nth=0 >> .wl-tr.done').count()) === 1 && (await page.textContent('#wl-stats')).includes('200 kg'), 'table: ✓ ticks the row and the volume counts it (25 × 8)');
    check((await page.locator('#wl-stats svg.mm-fig').count()) === 1 && (await page.locator('#wl-stats svg.mm-fig .mmf.on').count()) > 0 && (await page.locator('#wl-stats svg.mm-fig .mmf.half').count()) > 0, 'muscle map: our own figure marks the ticked exercise\'s main muscle dark and helpers light');
    await animCheck(page, 'live workout (muscle map)');   // main muscles pulse three times, not for the whole workout
    check((await page.textContent('#wl-screen .wl-ex.cur')).includes('Bench press') && !(await visible(page, '#wl-rest')), 'superset: after a squat set the logger jumps to the bench press without rest');
    await page.click('#wl-screen .wl-ex >> nth=1 >> .wl-ck >> nth=0');
    await page.waitForTimeout(400);
    check((await page.textContent('#wl-screen .wl-ex.cur')).includes('Goblet Squat (Dumbbell)') && await visible(page, '#wl-rest') && (await page.textContent('#wl-rest')).includes('Istirahat'), 'superset: after one round the rest timer starts and the first exercise returns');
    const restBox = await page.locator('#wl-rest').boundingBox();
    check(restBox && restBox.y + restBox.height <= DESKTOP.height, 'rest timer: sits on screen');
    await page.click('#wl-rest button:has-text("Lewati")');
    const wlTouch = await page.locator('#wl-screen button:visible').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width && r.height < 43.5).length);
    check(wlTouch === 0 && (await overflowX(page)) <= 0, 'live workout (PC): every button is at least 44 px, no sideways scroll');
    await page.click('#wl-finish-btn');
    await page.waitForTimeout(400);
    check(await visible(page, '#modal-wl') && (await page.textContent('#wls-title')) === 'Selesai latihan' && (await page.locator('#wls-body .wl-face').count()) === 5, 'finish: summary with five feeling faces');
    await page.click('#wls-body .wl-face >> nth=3');
    await page.click('#wl-save-btn');
    await page.waitForTimeout(1200);
    const wlRows = (env.sheet('WorkoutLog') ? env.sheet('WorkoutLog').rows : []).filter(r => r[1] === 'PT-A');
    check(wlRows.length === 2 && wlRows.some(r => r[7] === 'Goblet Squat (Dumbbell)' && r[11] === 25) && wlRows.some(r => r[7] === 'Bench press'), 'finish: only the ticked sets are saved ' + JSON.stringify(wlRows.map(r => [r[7], r[11], r[12]])));
    const sesRow = env.sheet('WorkoutSessions') && env.sheet('WorkoutSessions').rows.find(r => r[1] === 'PT-A');
    check(!!sesRow && sesRow[8] === 4 && sesRow[4] === 'Hari A' && sesRow[10] === 'admin', 'finish: the workout row keeps the day, feeling and who logged it');
    check(!(await visible(page, '#wl-screen')) && await visible(page, '#sheet-share'), 'finish: the screen closes and the share card opens straight away');
    await page.waitForFunction(() => { const i = document.getElementById('share-img'); return i && i.src && i.naturalWidth > 0; }, null, { timeout: 5000 }).catch(() => {});
    const shareDims = await page.evaluate(() => { const i = document.getElementById('share-img'); return i ? [i.naturalWidth, i.naturalHeight] : [0, 0]; });
    check(shareDims[0] === 1080 && shareDims[1] >= 1080, 'finish: the share card is a real 1080 px PNG ' + shareDims.join('x'));
    await page.click('#share-summary');
    check(await visible(page, '#modal-wl') && (await page.textContent('#wls-foot')).includes('Kirim ringkasan WA'), 'finish: "Ringkasan" shows the saved summary with the WhatsApp summary');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(500);
    check((await page.textContent('#profile-program-wrap')).includes('Terakhir dicatat'), 'workout: the client page shows the last logged day');
    await page.evaluate(() => window.cpMore('PT-A'));
    await page.waitForTimeout(400);
    check((await page.textContent('#cpm-body')).includes('Ringkasan latihan'), 'workout: after logging the coach can send the day summary by WhatsApp (⋯ → Ringkasan latihan)');
    check(!(await page.textContent('#cpm-body')).includes('Bagikan'), '⋯ menu: sharing is not repeated here (one home: the header icon)');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(300);
    await page.click('#detail-head .cp-share-btn, .detail-head .cp-share-btn');
    await page.waitForTimeout(900);
    check(await visible(page, '#sheet-share') && /latihan/i.test(await page.textContent('#share-title')), 'header share icon: on the Latihan tab it opens the share editor on the Latihan card (' + (await page.textContent('#share-title')) + ')');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(500);
    check((await page.locator('#cp-ins-latihan svg.pg-chart').count()) >= 1 && (await overflowX(page)) <= 0, 'workout charts: the Latihan tab shows weekly volume without sideways scroll');
    check((await page.textContent('#cp-wk-hist')).includes('Riwayat latihan') && (await page.locator('#cp-wk-hist button.wd-hrow[aria-label^="Detail latihan"]').count()) === 1, 'workout history: the logged day is a row that opens the view (Sinkron T-3005)');
    check((await page.locator('#detail-body .cp-pane[data-cppane="latihan"] [onclick*="shareCard"]').count()) === 0, 'Latihan tab: no share buttons inside the tab (Bagikan is the header icon)');
    const latCols = await page.evaluate(() => { const a = document.getElementById('profile-program-wrap').getBoundingClientRect(), b = document.getElementById('cp-ph-latihan').getBoundingClientRect(); return [Math.round(a.left), Math.round(a.top), Math.round(b.left), Math.round(b.top)]; });
    check(latCols[0] < latCols[2] && Math.abs(latCols[1] - latCols[3]) <= 4, 'wide client page: Latihan splits into two columns, program and history left, numbers right ' + JSON.stringify(latCols));
    await page.click('#cp-wk-hist button.wd-hrow[aria-label^="Detail latihan"]');
    await page.waitForTimeout(600);
    check(await visible(page, '#sheet-wkday'), 'workout history: tapping a row opens the read-only view');
    await page.click('#wd-edit');
    await page.waitForTimeout(900);
    check(await visible(page, '#wl-screen'), 'workout history: Edit in the view reopens that day in the logger');
    await page.evaluate(() => window.wlDiscard(true));
    await page.waitForTimeout(600);
    await page.evaluate(() => { window.cpTab('progres'); window.cpPgSeg('ringkasan'); });
    await page.waitForTimeout(300);
    const pgPane = '#detail-body [data-cppane="progres"]';
    check((await page.textContent(pgPane)).includes('Sesi selesai') && (await page.textContent(pgPane)).includes('Minggu beruntun') && (await page.textContent('#cp-pg-foto')).includes('10 sesi'), 'client page: streak, completed sessions and earned badges are summarised');
    // Fase AC Wave 2: sub-tab tanpa panggilan; tombol per sub-tab sedikit (baris yang bisa diketuk tidak dihitung); tanpa tombol bagikan.
    const callsPg = calls.length, pgCtl = {};
    for (const k of ['ukuran', 'tes', 'foto', 'ringkasan']) {
      await page.evaluate(x => window.cpPgSeg(x), k);
      await page.waitForTimeout(120);
      pgCtl[k] = await page.evaluate(() => Array.from(document.querySelectorAll('#detail-body [data-cppane="progres"] button, #detail-body [data-cppane="progres"] select, #detail-body [data-cppane="progres"] input')).filter(e => !e.closest('.cp-row') && !e.classList.contains('cp-row') && e.getClientRects().length && e.getBoundingClientRect().width > 0).length);
    }
    check(calls.length === callsPg, 'progres: switching sub-tabs makes no server call (' + calls.slice(callsPg).join(',') + ')');
    check(Object.values(pgCtl).every(n => n <= 8), 'progres: at most 8 controls per sub-tab, rows aside ' + JSON.stringify(pgCtl));
    check((await page.locator('#detail-body .cp-pane [onclick*="shareCard"]').count()) === 0, 'client page: no share buttons inside the tabs (Bagikan is the header icon)');
    await page.click('#detail-body .cp-card .cp-act:has-text("Catat ukuran")');
    await page.waitForTimeout(600);
    check(await visible(page, '#pg-date-field'), 'client page: the coach can choose the date');
    await page.fill('#pg-berat', '73');
    await page.click('#pg-save-btn');
    await page.waitForTimeout(800);
    const crow = env.sheet('Progress').rows.find(r => r[1] === 'PT-A' && r[5] === 'coach');
    check(!!crow && crow[3] === 73, 'client page: a coach entry is saved and marked "coach"');
    await page.evaluate(() => window.cpPgSeg('ukuran'));
    await page.waitForTimeout(200);
    check((await page.textContent('#cp-pg-hist')).includes('coach') && (await page.textContent('#cp-pg-hist')).includes('73'), 'client page: the entry and its author are listed');
    const chartW = await page.evaluate(() => { const c = document.querySelector('#profile-progress-wrap .pg-chart'); return c ? Math.round(c.getBoundingClientRect().width) : 0; });
    check(chartW >= 200 && chartW <= 420, 'wide client page: the progress chart keeps a sensible size (' + chartW + ' px)');
    check((await page.locator('#profile-progress-wrap .pg-chart').count()) === 1, 'progres: one chart at a time, picked with the measure chips');
    await page.click('#cp-pg-hist .cp-row:has-text("coach")');
    await page.waitForTimeout(400);
    check(await visible(page, '#sheet-cp-row') && (await page.textContent('#cpr-body')).includes('73'), 'progres: tapping a measurement row opens its sheet with the values');
    await page.click('#cpr-body .cp-danger');
    await page.waitForTimeout(400);
    await page.click('#btn-confirm-modal-yes');
    await page.waitForTimeout(900);
    check(!env.sheet('Progress').rows.some(r => r[1] === 'PT-A' && r[5] === 'coach'), 'client page: a coach can delete an entry');
    // Foto: baris foto membuka penampil privat (satu getMemberProgressPhoto), tanpa Hapus untuk coach; tutup = kembali ke sub-tab.
    env.call('uploadMyProgressPhoto', env.memberToken(KEY_A), 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'image/png', 'depan');
    await page.evaluate(() => window.loadClientBundle('PT-A', { force: true }));
    await page.waitForTimeout(900);
    await page.evaluate(() => window.cpPgSeg('foto'));
    await page.waitForTimeout(200);
    const callsF = calls.length;
    await page.click('#cp-pg-foto .cp-row');
    await page.waitForTimeout(900);
    check(calls.slice(callsF).join() === 'getMemberProgressPhoto' && ((await page.getAttribute('#pg-view-img', 'src')) || '').startsWith('data:image/'), 'progres: a Foto row opens the private viewer with one call (' + calls.slice(callsF).join(',') + ')');
    check(await page.evaluate(() => document.getElementById('pg-view-del').classList.contains('hide')), 'progres: the coach can view a photo but not delete it');
    await page.evaluate(() => window.pgClosePhotoView());
    await page.waitForTimeout(500);
    check(!(await visible(page, '#sheet-photo-view')) && !(await visible(page, '#sheet-progress-photos')) && await visible(page, '#cp-pg-foto'), 'progres: closing the photo returns to the Foto sub-tab');
    await shot(page, 'admin-client-progres-foto');
    noErrors(errors);
    await context.close();
  }

  // ── Keuangan · HP (touch, terang & gelap) + desktop ───────────────────────
  for (const scheme of ['light', 'dark']) {
    if (!mine('Keuangan · HP · ' + scheme, 30)) continue;
    const env = richEnv();
    const token = env.adminToken();
    const wib = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    env.call('updateAppSettings', token, { finance: { enabled: true } });
    env.call('addMember', token, { name: 'Budi Keuangan', phone: '081399990001', goal: 'Fit', packageId: 'P1' });
    env.call('saveExpense', token, { amount: 250000, date: wib, category: 'Sewa tempat', method: 'Tunai', note: 'Sewa gym' });
    const { page, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token, xnk_fin_on: '1' }, { timezoneId: 'Asia/Jakarta', touch: true, colorScheme: scheme, wait: 1400 });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const small = sel => page.evaluate(s => {
      const bad = [];
      document.querySelectorAll(s).forEach(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') return;
        if (r.height < 43.5) bad.push((el.className || el.tagName) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
      });
      return bad;
    }, sel);
    check((await page.evaluate(() => !!document.querySelector('.fin-tile:not(.hide)'))), 'phone: the + sheet offers Pembayaran and Pengeluaran when Keuangan is on');
    await page.evaluate(() => window.navigate('finance'));
    await page.waitForTimeout(900);
    check(await visible(page, '#view-finance'), 'phone: the Keuangan page opens');
    check(((await page.textContent('#fin-head')) || '').includes('Belum dibayar'), 'phone: the dark money card is shown');
    // T-3800: layar pertama = satu layar, satu baris per jenis pekerjaan; nama baru muncul di lembar.
    check(await page.evaluate(() => !document.querySelector('#fin-list .fin-bill') && document.querySelectorAll('#fin-list .fr-job').length > 0), 'phone: the first screen shows one row per kind of job, no bill list');
    check(await page.evaluate(() => { const a = document.getElementById('main-scroll-area'); return a.scrollHeight - a.clientHeight <= 8; }), 'phone: the first Keuangan screen needs no scrolling');
    check((await small('.fr-job, .fr-tile, .fr-hero button')).length === 0, 'phone: job rows, tiles and the eye are at least 44 px');
    await page.click('#fin-list .fr-job');
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-fin-job') && ((await page.textContent('#fr-job-body')) || '').includes('Budi Keuangan'), 'phone: a job row opens the sheet with its clients');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.evaluate(() => window.frEye());
    check(await page.evaluate(() => /•••/.test(document.getElementById('fin-head').textContent) && !/Rp\s?\d/.test(document.getElementById('view-finance').textContent)), 'phone: the eye hides every amount on the first screen');
    await page.evaluate(() => { window.frEye(); window.finTab('bills'); });
    await page.waitForTimeout(400);
    check(((await page.textContent('#fin-list')) || '').includes('Budi Keuangan'), 'phone: the open bill is listed on Tagihan');
    check((await overflow()) <= 0, 'phone: Keuangan has no sideways scroll');
    check((await small('#view-finance button.chip, #view-finance .list-item, #view-finance .btn')).length === 0, 'phone: Keuangan touch targets are at least 44 px (' + (await small('#view-finance button.chip, #view-finance .list-item, #view-finance .btn')).join(', ') + ')');
    await shot(page, 'finance-mobile-' + scheme);
    // detail tagihan + bayar
    await page.click('#fin-list .list-item');
    await page.waitForTimeout(700);
    check(((await page.textContent('#detail-body')) || '').includes('Jatuh tempo'), 'phone: the bill detail shows when it is due');
    check(await page.evaluate(() => /Sisa/.test(document.querySelector('.fp-owe').textContent) && !!document.querySelector('.fp-owe .fp-track') && document.querySelectorAll('.fp-acts .btn').length === 3), 'phone: the bill shows Sisa with its bar and three buttons');
    check((await small('#detail-body .btn, #detail-body summary')).length === 0, 'phone: bill detail targets are at least 44 px');
    await page.click('#detail-body .fp-acts .btn:has-text("Bayar")');
    await page.waitForTimeout(600);
    check(await visible(page, '#sheet-fin-payment'), 'phone: Bayar opens the payment sheet');
    await page.selectOption('#fin-pay-method', 'Tunai');
    check((await page.getAttribute('#fin-pay-amount', 'inputmode')) === 'numeric', 'phone: the amount field uses the numeric keyboard');
    check((await small('#sheet-fin-payment .chip, #sheet-fin-payment .btn, #sheet-fin-payment input:not([type=file]), #sheet-fin-payment select')).length === 0, 'phone: payment sheet targets are at least 44 px (' + (await small('#sheet-fin-payment .chip, #sheet-fin-payment .btn, #sheet-fin-payment input:not([type=file]), #sheet-fin-payment select')).join(', ') + ')');
    await page.fill('#fin-pay-amount', '300000');
    check((await page.inputValue('#fin-pay-amount')) === '300.000', 'phone: the amount shows thousand separators while typing');
    await shot(page, 'finance-payment-mobile-' + scheme);
    await page.click('#fin-pay-save');
    await page.waitForTimeout(900);
    check(!(await visible(page, '#sheet-fin-payment')), 'phone: a saved payment closes the sheet');
    check(((await page.textContent('#detail-body')) || '').includes('dibayar Rp'), 'phone: the bill shows what is paid after a part payment');
    // Keuangan gelombang 4: invoice / kuitansi dari panel tagihan (digambar di perangkat).
    check(((await page.textContent('#fd-row')) || '').includes('INV-'), 'phone: the bill panel offers the invoice with its number');
    await page.click('#fd-row');
    await page.waitForSelector('#sheet-fd img.fd-page', { timeout: 8000 }).catch(() => {});
    check(await visible(page, '#sheet-fd img.fd-page'), 'phone: the invoice is drawn and shown in the sheet');
    check((await page.$$('#sheet-fd .fd-seg button')).length === 2, 'phone: a DP bill offers Invoice and Kuitansi');
    check(!(await page.evaluate(() => document.getElementById('fd-wa').disabled)), 'phone: Kirim WA is ready once drawn');
    check((await small('#sheet-fd .btn, #sheet-fd .fd-seg button')).length === 0, 'phone: invoice sheet targets are at least 44 px');
    check((await overflow()) <= 0, 'phone: the invoice sheet has no sideways scroll');
    await shot(page, 'finance-invoice-mobile-' + scheme);
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    // pengeluaran + laporan
    await page.evaluate(() => window.closeDetail());
    await page.waitForTimeout(500);
    await page.evaluate(() => window.finTab('pays'));
    await page.waitForTimeout(700);
    check(await page.evaluate(() => /Sewa gym/.test(document.getElementById('fin-list').textContent) && /Budi Keuangan/.test(document.getElementById('fin-list').textContent)), 'phone: Transaksi lists money in and out together');
    await page.click('#fin-tools .fp-seg [data-k="in"]');
    await page.waitForTimeout(200);
    check(!((await page.textContent('#fin-list')) || '').includes('Sewa gym'), 'phone: Transaksi · Masuk leaves expenses out');
    await page.click('#fin-tools .fp-seg [data-k="out"]');
    await page.waitForTimeout(200);
    check(((await page.textContent('#fin-list')) || '').includes('Sewa gym') && !((await page.textContent('#fin-list')) || '').includes('Budi Keuangan'), 'phone: Transaksi · Keluar shows expenses only');
    check((await small('#view-finance .btn, #view-finance .list-item, #view-finance .fp-seg button, #view-finance .fr-job')).length === 0, 'phone: Transaksi targets are at least 44 px');
    // Laporan: satu baris satu angka, tiap baris punya halamannya, kembali = satu langkah
    await page.evaluate(() => window.finBack());
    await page.waitForTimeout(500);
    await page.evaluate(() => window.finTab('report'));
    await page.waitForTimeout(700);
    check(await page.evaluate(() => { const s = document.getElementById('main-scroll-area'); return s.scrollHeight <= s.clientHeight + 1; }), 'phone: Laporan fits one screen');
    check(await page.evaluate(() => !!document.querySelector('#fin-list .fan-bars') && document.querySelectorAll('#fin-list .fr-job[data-rep]').length === 7), 'phone: Laporan = the 12-month chart and seven rows');
    check((await small('#fin-list .fr-job')).length === 0, 'phone: Laporan rows are at least 44 px');
    check((await overflow()) <= 0, 'phone: the report tab has no sideways scroll');
    await shot(page, 'finance-report-mobile-' + scheme);
    for (const [rep, word] of [['compare', 'Laba'], ['cash', 'Kas'], ['client', 'Budi Keuangan'], ['pack', 'Paket'], ['cost', 'Sewa tempat'], ['share', 'Bagi hasil'], ['export', 'Tagihan']]) {
      await page.click('#fin-list .fr-job[data-rep="' + rep + '"]');
      await page.waitForTimeout(350);
      check(await page.evaluate(w => !document.querySelector('.fp-reps') && document.getElementById('fin-list').textContent.includes(w), word) && (await overflow()) <= 0, 'phone: report "' + rep + '" opens its own page');
      if (rep === 'export') check((await small('#fin-list .btn, #fin-list input')).length === 0, 'phone: export targets are at least 44 px');
      await page.goBack();
      await page.waitForTimeout(350);
      check(await page.evaluate(() => !!document.querySelector('.fp-reps')), 'phone: back from "' + rep + '" returns to Laporan');
    }
    // Mata: semua halaman Keuangan tanpa angka uang
    await page.evaluate(() => window.finBack());
    await page.waitForTimeout(500);
    await page.evaluate(() => window.frEye());
    for (const sec of ['bills', 'pays', 'report']) {
      await page.evaluate(k => window.finTab(k), sec);
      await page.waitForTimeout(400);
      check(await page.evaluate(() => /•••/.test(document.getElementById('fin-list').textContent) && !/Rp\s?\d/.test(document.getElementById('view-finance').textContent)), 'phone: the eye hides every amount on ' + sec);
      await page.evaluate(() => window.finBack());
      await page.waitForTimeout(400);
    }
    await page.evaluate(() => window.frEye());
    // Uang masuk: pilih klien, jumlah terisi, metode, simpan (T-3804); Pemasukan lain tanpa klien
    await page.click('#fin-head .btn:has-text("Uang masuk")');
    await page.waitForTimeout(600);
    check(((await page.textContent('#fr-in-list')) || '').includes('Budi Keuangan'), 'phone: Uang masuk lists the unpaid clients');
    await page.fill('#fr-in-q', 'zzz');
    await page.waitForTimeout(150);
    check(((await page.textContent('#fr-in-list')) || '').includes('Tidak ada yang cocok') && await page.evaluate(() => document.activeElement.id === 'fr-in-q'), 'phone: Uang masuk searches by name and keeps the focus');
    await page.fill('#fr-in-q', 'budi');
    await page.waitForTimeout(150);
    await page.click('#fr-in-list .fr-row');
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-fin-payment') && Number((await page.inputValue('#fin-pay-amount')).replace(/\D/g, '')) > 0 && ((await page.textContent('#fin-pay-for')) || '').includes('Budi Keuangan'), 'phone: picking a client fills the amount that is left');
    const nPay = env.sheet('Pembayaran').rows.length;
    await page.click('#fin-pay-save');
    await page.waitForTimeout(300);
    check(await visible(page, '#sheet-fin-payment') && env.sheet('Pembayaran').rows.length === nPay, 'phone: a payment without a method is not saved');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(500);
    await page.evaluate(() => window.finOpenPayment(null));
    await page.waitForTimeout(500);
    await page.fill('#fin-pay-amount', '75000');
    await page.selectOption('#fin-pay-method', 'Tunai');
    await page.click('#fin-pay-save');
    await page.waitForTimeout(900);
    check(env.sheet('Pembayaran').rows.length === nPay + 1 && env.sheet('Pembayaran').rows[nPay][1] === '', 'phone: Pemasukan lain is saved without a bill');
    // Keuangan gelombang 2: tagihan manual, pilih banyak + lunasi sekaligus, pengeluaran rutin
    await page.evaluate(() => window.finTab('bills'));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.finNbOpen());
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-fin-nb'), 'phone: + Tagihan opens the manual bill sheet');
    check((await small('#sheet-fin-nb .btn, #sheet-fin-nb input, #sheet-fin-nb select')).length === 0, 'phone: manual bill sheet targets are at least 44 px');
    await page.selectOption('#fin-nb-member', { label: 'Budi Keuangan' });
    await page.fill('#fin-nb-what', 'Kaos');
    await page.fill('#fin-nb-amount', '120000');
    await page.click('#fin-nb-save');
    await page.waitForTimeout(900);
    check(((await page.textContent('#fin-list')) || '').includes('Kaos'), 'phone: the manual bill shows in Belum bayar at once');
    check(env.sheet('Tagihan').rows.some(r => r[5] === 'Kaos' && r[1] === ''), 'phone: the server saved the manual bill without a transaction');
    await page.evaluate(() => { window.finSelOn(); window.finSelAll(); });
    await page.waitForTimeout(300);
    check(await visible(page, '.fin-bulk-bar'), 'phone: select mode shows the action bar');
    const barBox = await page.evaluate(() => { const r = document.querySelector('.fin-bulk-bar').getBoundingClientRect(), t = document.querySelector('#bottom-nav, .tabbar, nav.tabbar'); return { b: r.bottom, h: innerHeight, t: t ? t.getBoundingClientRect().top : innerHeight }; });
    check(barBox.b <= barBox.t + 1 && barBox.b <= barBox.h, 'phone: the action bar sits above the tab bar (' + JSON.stringify(barBox) + ')');
    check((await small('.fin-bulk-bar button')).length === 0, 'phone: action bar buttons are at least 44 px');
    check((await overflow()) <= 0, 'phone: select mode has no sideways scroll');
    await shot(page, 'finance-select-mobile-' + scheme);
    await page.evaluate(() => window.finBulkLunas());
    await page.waitForTimeout(500);
    check(await page.evaluate(() => document.getElementById('fin-bulk-go').disabled), 'phone: Lunasi sekaligus waits for a method');
    await page.selectOption('#fin-bulk-method', { index: 1 });
    await page.click('#fin-bulk-go');
    await page.waitForTimeout(1200);
    check(((await page.textContent('#fin-list')) || '').includes('Tidak ada yang menunggu'), 'phone: every selected bill is paid at once');
    check(env.sheet('Tagihan').rows.slice(1).every(r => r[10] === 'Lunas'), 'phone: the server marked every bill Lunas');
    await page.evaluate(() => window.finTab('exps'));
    await page.waitForTimeout(500);
    check(await page.evaluate(() => document.querySelector('#fin-tools .fp-seg .active').getAttribute('data-k') === 'out'), 'phone: the old Pengeluaran link opens Transaksi · Keluar');
    await page.click('#fin-list .fr-pro:has-text("Rutin tiap bulan")');
    await page.waitForTimeout(500);
    await page.click('#fr-job-body .fin-more');
    await page.waitForTimeout(600);
    check(await page.evaluate(() => document.getElementById('fin-exp-rutin').checked), 'phone: Tambah pengeluaran rutin opens the expense sheet with Ulangi tiap bulan on');
    await page.fill('#fin-exp-amount', '450000');
    await page.fill('#fin-exp-note', 'Internet');
    await page.click('#fin-exp-save');
    await page.waitForTimeout(1200);
    check(await visible(page, '#sheet-fin-job') && ((await page.textContent('#fr-job-body')) || '').includes('Tiap tanggal'), 'phone: the recurring expense is listed under Rutin tiap bulan');
    check(env.sheet('PengeluaranRutin') && env.sheet('PengeluaranRutin').rows.length === 2, 'phone: the server saved the recurring rule');
    // Pengaturan → Keuangan
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.evaluate(() => window.navigate('settings', { force: true }));
    await page.waitForTimeout(500);
    await page.click('.settings-nav-item[data-section="keuangan"]');
    await page.waitForTimeout(900);
    check(((await page.textContent('#settings-body')) || '').includes('Metode bayar'), 'phone: Pengaturan → Keuangan shows methods, categories and coach share');
    check((await overflow()) <= 0, 'phone: Pengaturan → Keuangan has no sideways scroll');
    check(errors.length === 0, 'Keuangan: no page errors (' + errors.join(' | ') + ')');
    await page.context().close();
  }
  if (mine('Keuangan · desktop', 3)) await (async () => {
    const env = richEnv();
    const token = env.adminToken();
    env.call('updateAppSettings', token, { finance: { enabled: true } });
    const { page, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token, xnk_fin_on: '1' }, { timezoneId: 'Asia/Jakarta', viewport: DESKTOP, wait: 1400 });
    check(await visible(page, '#side-nav .nav-item[data-view="finance"]'), 'desktop: the sidebar has Keuangan');
    await page.click('#side-nav .nav-item[data-view="finance"]');
    await page.waitForTimeout(800);
    check(await visible(page, '#view-finance'), 'desktop: Keuangan opens');
    await shot(page, 'finance-desktop');
    check(errors.length === 0, 'desktop Keuangan: no page errors (' + errors.join(' | ') + ')');
    await page.context().close();
  })().catch(sectionCrash);
  // ── Keuangan cepat (2026-11, keluhan coach: lama load, detail lama, lunasi lama, refresh malah reload semua) ──
  // Server lambat 2,5 s. Satu panggilan getFinancePage; render ulang tidak mengosongkan layar; detail dan Lunasi tanpa
  // menunggu server; tarik-untuk-segarkan di Keuangan hanya memuat Keuangan; buka lagi langsung dari salinan perangkat.
  if (mine('Keuangan cepat · server lambat', 25)) await (async () => {
    const env = richEnv();
    const token = env.adminToken();
    env.call('updateAppSettings', token, { finance: { enabled: true } });
    env.call('addMember', token, { name: 'Cici Cepat', phone: '081399990002', goal: 'Fit', packageId: 'P1' });
    const calls = [];
    const slow = { getFinancePage: 2500, savePayment: 2500 };
    const { page, errors } = await openPage(browser, env, '/Index', calls, { xnk_admin_token: token, xnk_fin_on: '1' }, { timezoneId: 'Asia/Jakarta', touch: true, delay: slow, wait: 1400 });
    const count = fn => calls.filter(c => c === fn).length;
    const skels = () => page.locator('#view-finance .skeleton').count();
    await page.evaluate(() => window.navigate('finance'));
    await page.waitForTimeout(3600);
    check(await page.evaluate(() => document.querySelectorAll('#fin-list .fr-job').length > 0), 'fast finance: the job rows show after the first load');
    await page.evaluate(() => window.finTab('bills'));
    await page.waitForTimeout(300);
    check(((await page.textContent('#fin-list')) || '').includes('Cici Cepat'), 'fast finance: the open bill is listed after the first load');
    check(count('getFinancePage') === 1 && count('getBills') === 0 && count('getFinanceOverview') === 0, 'fast finance: the page opens with one call (getFinancePage ' + count('getFinancePage') + ', getBills ' + count('getBills') + ', getFinanceOverview ' + count('getFinanceOverview') + ')');
    await page.evaluate(() => { window.updateUI(); window.updateUI(); window.updateUI(); });
    check((await skels()) === 0 && ((await page.textContent('#fin-list')) || '').includes('Cici Cepat'), 'fast finance: a re-render keeps the data on screen (no skeletons)');
    await page.waitForTimeout(300);
    check(count('getFinancePage') === 1, 'fast finance: a re-render does not fetch again (' + count('getFinancePage') + ')');
    // detail langsung lengkap
    await page.click('#fin-list .fin-bill');
    await page.waitForTimeout(150);
    const det = (await page.textContent('#detail-body')) || '';
    check(det.includes('Lunasi') && det.includes('Bayar'), 'fast finance: the bill detail shows Lunasi and Bayar at once');
    check(count('getBillDetail') === 0, 'fast finance: the detail needs no server call');
    // Lunasi: lembar terbuka seketika, tagihan langsung lunas di layar
    await page.click('#detail-body .fin-lunas-btn');
    await page.waitForTimeout(150);
    check(await visible(page, '#sheet-fin-lunas'), 'fast finance: Lunasi opens the one-tap confirmation at once');
    check(count('getFinanceCategories') === 0, 'fast finance: the sheet needs no categories call');
    check(await page.evaluate(() => document.getElementById('fin-lunas-go').disabled && document.getElementById('fin-lunas-text').textContent.includes('Cici Cepat')), 'fast finance: Ya, lunasi waits until a method is picked; the question names the client');
    check(await page.evaluate(() => !document.querySelector('.sheet[id^="sheet-fin"] .chip, #view-finance button.chip')), 'Keuangan gelombang 2: no chip buttons in finance sheets (methods are a select)');
    await page.selectOption('#fin-lunas-method', { index: 2 });
    await page.click('#fin-lunas-go');
    await page.waitForTimeout(400);
    check(((await page.textContent('#detail-body')) || '').includes('Lunas'), 'fast finance: the bill shows Lunas before the server answers');
    check(!((await page.textContent('#fin-list')) || '').includes('Cici Cepat'), 'fast finance: the paid bill leaves Belum bayar at once');
    check(await page.evaluate(() => { const r = window.finTotals; return typeof r === 'function'; }), 'fast finance: totals helper is exposed');
    const cici = env.sheet('Tagihan').rows.find(r => r[3] === 'Cici Cepat');
    const ciciPays = () => (env.sheet('Pembayaran') ? env.sheet('Pembayaran').rows.slice(1) : []).filter(r => r[1] === cici[0]).length;
    check(ciciPays() === 0, 'fast finance: the server has not answered yet (slow server)');
    await page.waitForTimeout(3200);
    check(ciciPays() === 1 && cici[10] === 'Lunas', 'fast finance: the server saved one payment and the bill is Lunas');
    check((await skels()) === 0, 'fast finance: no skeletons after the save');
    // tarik-untuk-segarkan di Keuangan: hanya Keuangan
    const boot0 = count('getAdminBootstrap'), more0 = count('getAdminMore'), page0 = count('getFinancePage');
    await page.evaluate(() => window.closeDetail());
    const pulled = page.evaluate(() => window.refreshAll());
    await page.waitForTimeout(200);
    check((await skels()) === 0, 'fast finance: pull to refresh keeps the data on screen');
    await pulled;
    check(count('getAdminBootstrap') === boot0 && count('getAdminMore') === more0 && count('getFinancePage') > page0, 'fast finance: pull to refresh on Keuangan loads Keuangan only');
    // buka lagi: langsung dari salinan perangkat
    check(await page.evaluate(() => !!localStorage.getItem('xnk_fin_cache') && !JSON.stringify(JSON.parse(localStorage.getItem('xnk_admin_cache') || '{}')).includes('remaining')), 'fast finance: the copy lives in xnk_fin_cache, never in xnk_admin_cache');
    await page.reload();
    await page.waitForTimeout(1600);
    await page.evaluate(() => { window.navigate('finance'); window.finTab('bills'); window.finFilter('Lunas'); });
    await page.waitForTimeout(150);
    check(((await page.textContent('#fin-list')) || '').includes('Cici Cepat') && (await skels()) === 0, 'fast finance: reopening shows the device copy at once');
    // foto nota: lembar tertutup seketika, foto diunggah di belakang setelah ada id
    await page.evaluate(() => { window.finTab('exps'); window.finOpenExpense(null); });
    await page.waitForTimeout(300);
    await page.fill('#fin-exp-amount', '45000');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    await page.setInputFiles('#fin-exp-proof', { name: 'nota.png', mimeType: 'image/png', buffer: png });
    await page.waitForTimeout(500);
    await page.click('#fin-exp-save');
    await page.waitForTimeout(600);   // lembar selesai menutup; server belum perlu menjawab
    check(!(await visible(page, '#sheet-fin-expense')) && ((await page.textContent('#fin-list')) || '').includes('45.000'), 'fast finance: an expense with a photo shows at once');
    await page.waitForTimeout(2500);
    const exp = env.call('getExpenses', token, {}).find(e => e.amount === 45000);
    check(!!exp && exp.hasProof, 'fast finance: the photo is uploaded in the background');
    await page.evaluate(() => window.clearFinCache());
    check(await page.evaluate(() => localStorage.getItem('xnk_fin_cache') === null), 'fast finance: clearFinCache removes the copy');
    check(errors.length === 0, 'fast finance: no page errors (' + errors.join(' | ') + ')');
    await page.context().close();
    // siapkan di latar: tanpa membuka Keuangan, datanya sudah dimuat; menu Keuangan langsung berisi
    const calls2 = [];
    const second = await openPage(browser, env, '/Index', calls2, { xnk_admin_token: token, xnk_fin_on: '1' }, { timezoneId: 'Asia/Jakarta', touch: true, delay: { getFinancePage: 300 }, wait: 1400 });
    await second.page.waitForTimeout(4500);
    check(calls2.indexOf('getFinancePage') !== -1, 'fast finance: the page data is prepared in the background');
    await second.page.evaluate(() => { window.navigate('finance'); window.finTab('bills'); window.finFilter('Lunas'); });
    await second.page.waitForTimeout(100);
    check(((await second.page.textContent('#fin-list')) || '').includes('Cici Cepat') && !(await second.page.locator('#view-finance .skeleton').count()), 'fast finance: the first tap on Keuangan is already filled');
    await second.page.context().close();
  })().catch(sectionCrash);
  // ── Keuangan UI (gelombang 2): cari, kelompok status, Lunasi di baris, geser, riwayat klien, laporan ─────────
  if (mine('Keuangan · UI gelombang 2', 16)) await (async () => {
    const env = richEnv();
    const token = env.adminToken();
    env.call('updateAppSettings', token, { finance: { enabled: true } });
    env.call('addMember', token, { name: 'Dodi Telat', phone: '081399990003', goal: 'Fit', packageId: 'P1' });
    env.call('addMember', token, { name: 'Eka Baru', phone: '081399990004', goal: 'Fit', packageId: 'P1' });
    env.call('addMember', token, { name: 'Fani Baru', phone: '081399990005', goal: 'Fit', packageId: 'P1' });
    const late = env.sheet('Tagihan').rows.find(r => r[3] === 'Dodi Telat');
    late[7] = new Date(Date.now() - 9 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const dueCol = env.sheet('Tagihan').rows[0].indexOf('Jatuh Tempo');
    if (dueCol >= 0) late[dueCol] = '';   // jatuh tempo ikut tanggal tagihan + 3 hari
    const { page, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token, xnk_fin_on: '1' }, { timezoneId: 'Asia/Jakarta', touch: true, wait: 1400 });
    await page.evaluate(() => window.navigate('finance'));
    await page.waitForTimeout(1500);
    const list = () => page.textContent('#fin-list').then(t => t || '');
    await page.evaluate(() => window.finTab('bills'));
    await page.waitForTimeout(400);
    check(/Telat 6 hari/.test(await list()) && (await list()).includes('Dodi Telat') && !(await list()).includes('Eka Baru'), 'ui: Tagihan opens on Telat when somebody is late, one group at a time');
    check(/Telat\s*1/.test(await page.textContent('#fin-tools')) && /Belum bayar\s*2/.test(await page.textContent('#fin-tools')), 'ui: the switch shows how many bills wait in each group');
    check(await page.evaluate(() => !!document.querySelector('#fin-head .fin-hero')), 'ui: the dark money card sits on top');
    const firstBill = await page.evaluate(() => { const r = document.querySelector('#fin-list .fin-bill'); return r ? r.getBoundingClientRect().top < window.innerHeight : false; });
    check(firstBill, 'ui: the first bill is visible without scrolling on a phone');
    // Muat ulang di belakang dengan data yang sama tidak mengganti tombol: ketukan yang sedang berjalan tidak hilang.
    check(await page.evaluate(async () => {
      const b = document.querySelector('#fin-tools [data-k="unpaid"]'), r = document.querySelector('#fin-list .fin-bill');
      await window.finRefresh(); await new Promise(x => setTimeout(x, 600));
      return b.isConnected && r.isConnected;
    }), 'ui: a background reload with the same data keeps the buttons in place');
    await page.click('#fin-tools [data-k="unpaid"]');
    await page.waitForTimeout(150);
    await page.fill('#fin-q', 'eka');
    await page.waitForTimeout(150);
    check((await list()).includes('Eka Baru') && !(await list()).includes('Dodi Telat'), 'ui: search filters by name');
    check(await page.evaluate(() => document.activeElement && document.activeElement.id === 'fin-q'), 'ui: the search box keeps focus while typing');
    await page.fill('#fin-q', '');
    await page.waitForTimeout(150);
    await page.click('#fin-list .fin-bill:has-text("Eka Baru") [data-act="lunas"]');
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-fin-lunas') && !(await visible(page, '#detail-panel.open')), 'ui: Lunasi on a row opens the confirmation, not the detail');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(500);
    // WA tagih (T-3805): membuka wa.me, lalu baris ingat harinya dan server menyimpannya
    await page.click('#fin-tools [data-k="late"]');
    await page.waitForTimeout(150);
    await page.evaluate(() => { window.__wa = ''; window.open = u => { window.__wa = u; return null; }; });
    await page.click('#fin-list .fin-bill:has-text("Dodi Telat") [data-act="wa"]');
    await page.waitForTimeout(900);
    check(await page.evaluate(() => window.__wa.indexOf('https://wa.me/') === 0) && (await list()).includes('Ditagih hari ini') && !(await visible(page, '#detail-panel.open')), 'ui: WA opens the chat and the row says Ditagih hari ini');
    const askedCol = env.sheet('Tagihan').rows[0].indexOf('Ditagih Pada');
    check(!!env.sheet('Tagihan').rows.find(r => r[3] === 'Dodi Telat')[askedCol], 'ui: the reminder day is saved');
    // riwayat klien + laporan
    await page.evaluate(() => { window.finOpenBill(document.querySelector('#fin-list .fin-bill').getAttribute('data-key').slice(5)); });
    await page.waitForTimeout(600);
    check(!((await page.textContent('#detail-body')) || '').includes('Tagihan lain'), 'ui: no history row for a client with one bill');
    await page.evaluate(() => window.closeDetail());
    await page.waitForTimeout(500);
    // arsip tagihan dan Pulihkan (di tab Lunas)
    await page.evaluate(() => { window.finOpenBill(document.querySelector('#fin-list .fin-bill').getAttribute('data-key').slice(5)); window.finBillArchive(); });
    await page.waitForTimeout(400);
    if (await visible(page, '#modal-confirm')) await page.click('#modal-confirm .btn-primary, #modal-confirm .btn-danger');
    await page.waitForTimeout(900);
    await page.click('#fin-tools [data-k="Lunas"]');
    await page.waitForTimeout(200);
    await page.click('#fin-list .fr-pro:has-text("Arsip")');
    await page.waitForTimeout(500);
    check(((await page.textContent('#fr-job-body')) || '').includes('Dodi Telat'), 'ui: an archived bill is in Arsip');
    await page.click('#fr-job-body .btn:has-text("Pulihkan")');
    await page.waitForTimeout(900);
    check(((await page.textContent('#fr-job-body')) || '').includes('Arsip kosong'), 'ui: Pulihkan brings the bill back');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    check((await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, 'ui: no sideways scroll');
    check(errors.length === 0, 'ui: no page errors (' + errors.join(' | ') + ')');
    await page.context().close();
    // desktop: dua panel, ↑/↓
    const d = await openPage(browser, env, '/Index', [], { xnk_admin_token: token, xnk_fin_on: '1' }, { timezoneId: 'Asia/Jakarta', viewport: DESKTOP, wait: 1400 });
    await d.page.click('#side-nav .nav-item[data-view="finance"]');
    await d.page.waitForTimeout(1500);
    check(await d.page.evaluate(() => !document.querySelector('#detail-panel.open') && !!document.querySelector('#fin-tabs .active') && !!document.querySelector('.fr-split .fr-chart') && !!document.querySelector('.fr-split .fr-who')), 'desktop: Ringkasan shows jobs, chart, names and the latest transactions side by side');
    await d.page.evaluate(() => { window.finTab('bills'); window.finFilter('unpaid'); });
    await d.page.waitForTimeout(1200);
    const k0 = await d.page.evaluate(() => document.querySelector('#detail-panel.open') && document.querySelector('#fin-list .fin-bill.selected') ? document.querySelector('#fin-list .fin-bill.selected').getAttribute('data-key') : '');
    check(!!k0, 'desktop: on Tagihan the first bill opens on the right by itself');
    await d.page.evaluate(() => document.activeElement && document.activeElement.blur());
    await d.page.keyboard.press('ArrowDown');
    await d.page.waitForTimeout(300);
    const k1 = await d.page.evaluate(() => (document.querySelector('#fin-list .fin-bill.selected') || {}).getAttribute ? document.querySelector('#fin-list .fin-bill.selected').getAttribute('data-key') : '');
    check(k1 && k1 !== k0, 'desktop: ↓ moves to the next bill');
    check(d.errors.length === 0, 'desktop ui: no page errors (' + d.errors.join(' | ') + ')');
    await d.page.context().close();
  })().catch(sectionCrash);
  if (mine('Keuangan mati: menu tersembunyi', 2)) await (async () => {
    const env = richEnv();
    const { page } = await openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: DESKTOP, wait: 1200 });
    check(!(await visible(page, '#side-nav .nav-item[data-view="finance"]')), 'off by default: no Keuangan in the sidebar');
    check(!(await page.evaluate(() => !!document.querySelector('.fin-tile:not(.hide)'))), 'off by default: no finance tiles in the + sheet');
    await page.context().close();
  })().catch(sectionCrash);

  // ── Pengaturan · HP (touch, terang & gelap) ───────────────────────────────
  for (const scheme of ['light', 'dark']) {
    if (!mine('Pengaturan · HP · ' + scheme, 25)) continue;
    const env = richEnv();
    const token = env.adminToken();
    const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token }, { touch: true, colorScheme: scheme, wait: 1400 });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    // Tombol/kolom yang bisa disentuh di bagian yang terbuka harus ≥ 44 px
    const smallTargets = () => page.evaluate(() => {
      const bad = [];
      document.querySelectorAll('#settings-pane button, #settings-pane input:not([type=hidden]), #settings-pane textarea, #settings-nav button').forEach(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') return;
        if (r.height < 43.5 || r.width < 43.5) bad.push((el.getAttribute('data-k') || el.className || el.tagName) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
      });
      return bad;
    });

    await page.click('#topbar-actions .icon-btn[aria-label="Pengaturan"]');
    await page.waitForTimeout(700);
    check(await visible(page, '#view-settings') && await visible(page, '#settings-nav'), 'phone: the gear opens Pengaturan with the section list');
    check(!(await visible(page, '#settings-pane')), 'phone: only the list is shown until a section is chosen');
    check(await visible(page, '#tabbar'), 'phone: the bottom bar stays visible');
    check((await overflow()) <= 0, 'phone: settings list has no sideways scroll');
    // S3: the app must sit at x = 0 (not scrolled sideways), the black band under the top bar, nothing wider than the screen.
    const settingsGeom = () => page.evaluate(() => {
      const L = sel => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect() : null; };
      const top = L('#topbar'), head = L('#view-settings .page-head'), app = document.getElementById('app');
      return { appScroll: app.scrollLeft, topLeft: top && Math.round(top.left), bandOk: !!head && !!top && Math.abs(head.top - top.bottom) <= 1 && Math.round(head.left) === 0 && Math.round(head.width) === window.innerWidth,
        wide: Array.from(document.querySelectorAll('#view-settings *')).filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > window.innerWidth + 1 || r.left < -1); }).length };
    });
    const geomOk = g => g.appScroll === 0 && g.topLeft === 0 && g.bandOk && g.wide === 0;
    for (const w of [360, 390, 430]) {
      await page.setViewportSize({ width: w, height: 844 });
      await page.waitForTimeout(400);
      const g = await settingsGeom();
      check(geomOk(g), 'phone ' + w + ': settings list sits at x=0 under the black band, nothing wider than the screen ' + JSON.stringify(g));
    }
    await page.setViewportSize(MOBILE);
    await page.waitForTimeout(300);
    check((await smallTargets()).length === 0, 'phone: list rows are at least 44 px tall (' + (await smallTargets()).join(', ') + ')');
    await shot(page, 'settings-mobile-list-' + scheme);

    for (const id of ['tampilan', 'paket', 'pengingat', 'notifikasi', 'jam', 'keamanan', 'akun']) {
      await page.click('.settings-nav-item[data-section="' + id + '"]');
      await page.waitForTimeout(500);
      check(await visible(page, '#settings-pane') && !(await visible(page, '#settings-nav')), 'phone: "' + id + '" opens full-width with the list hidden');
      check((await overflow()) <= 0, 'phone: "' + id + '" has no sideways scroll');
      const gs = await settingsGeom();
      check(geomOk(gs), 'phone: "' + id + '" sits at x=0 under the black band ' + JSON.stringify(gs));
      const bad = await smallTargets();
      check(bad.length === 0, 'phone: "' + id + '" touch targets ≥ 44 px' + (bad.length ? ' — ' + bad.join(', ') : ''));
      const fs = await page.evaluate(() => Array.from(document.querySelectorAll('#settings-body input.input, #settings-body textarea')).filter(e => e.getBoundingClientRect().width).map(e => parseFloat(getComputedStyle(e).fontSize)));
      check(fs.every(x => x >= 16), 'phone: "' + id + '" inputs are 16 px (no iOS zoom)');
      if (id === 'jam') await shot(page, 'settings-mobile-jam-' + scheme);
      if (id === 'pengingat') await shot(page, 'settings-mobile-pengingat-' + scheme);
      await page.goBack();
      await page.waitForTimeout(400);
      check(await visible(page, '#settings-nav') && !(await visible(page, '#settings-pane')), 'phone: back gesture from "' + id + '" returns to the list');
    }

    // Paket & Harga di HP
    await page.click('.settings-nav-item[data-section="paket"]');
    await page.waitForTimeout(600);
    const spare = await page.evaluate(() => { const b = document.getElementById('pkg-show-inactive'); b.click(); return document.querySelector('.pkg-inactive').getAttribute('data-pkg-row'); });
    await page.click('[data-pkg-row="' + spare + '"]');
    await page.waitForTimeout(600);
    await page.click('#sheet-package .toggle:has(#pkg-active)');
    await page.click('#pkg-save-btn');
    await page.waitForTimeout(1200);
    check((await overflow()) <= 0, 'phone: the package list fits the screen');
    await page.click('#pkg-reorder-btn');
    check((await page.locator('#pkg-list .icon-btn[aria-label^="Turunkan"]').count()) >= 2, 'phone: "Urutkan" shows up/down buttons (no drag on phones)');
    const arrows = await page.evaluate(() => Array.from(document.querySelectorAll('#pkg-list .icon-btn')).map(e => e.getBoundingClientRect()).filter(r => r.width).every(r => r.width >= 44 && r.height >= 44));
    check(arrows, 'phone: reorder buttons are at least 44 px');
    const first = await page.evaluate(() => document.querySelector('#pkg-list .icon-btn[aria-label^="Turunkan"]:not([disabled])').closest('.pkg-row').getAttribute('data-pkg-row'));
    const spot = () => page.evaluate(id => [...document.querySelectorAll('#pkg-list .pkg-row')].findIndex(r => r.getAttribute('data-pkg-row') === id), first), before = await spot();
    await page.click('#pkg-list .icon-btn[aria-label^="Turunkan"]:not([disabled])');
    await page.waitForTimeout(600);
    check((await spot()) === before + 1, 'phone: moving a package down changes the order');
    check(env.sheet('PriceList').rows.find(r => r[0] === first)[9] === 2, 'phone: the new order is saved (Urutan)');
    await page.click('#pkg-reorder-btn');
    await page.click('[data-pkg-row="P1"]');
    await page.waitForTimeout(900);
    const sheet = await page.locator('#sheet-package').boundingBox();
    check(!!sheet && sheet.height >= MOBILE.height * 0.9, 'phone: the editor is a full-height sheet (' + Math.round(sheet && sheet.height) + ' px)');
    const foot = await page.locator('#sheet-package .sheet-foot').boundingBox();
    check(!!foot && foot.y + foot.height <= MOBILE.height + 1, 'phone: "Simpan paket" stays visible at the bottom of the sheet');
    check((await page.getAttribute('#pkg-price', 'inputmode')) === 'numeric' && (await page.getAttribute('#pkg-sessions', 'inputmode')) === 'numeric', 'phone: price and sessions open the numeric keypad');
    await page.evaluate(() => { window.pkgFold('benefit', true); window.pkgFold('more', true); });
    const sheetBad = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-package button, #sheet-package input:not([type=checkbox]), #sheet-package select, #sheet-package textarea, #sheet-package .pkg-flex')).map(e => ({ n: e.id || e.className, r: e.getBoundingClientRect() })).filter(x => x.r.width && x.r.height && (x.r.height < 43.5 || x.r.width < 43.5)).map(x => x.n + ' ' + Math.round(x.r.width) + '×' + Math.round(x.r.height)));
    check(sheetBad.length === 0, 'phone: editor touch targets ≥ 44 px' + (sheetBad.length ? ' — ' + sheetBad.join(', ') : ''));
    const fsz = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-package input.input, #sheet-package textarea, #sheet-package select')).map(e => parseFloat(getComputedStyle(e).fontSize)));
    check(fsz.every(x => x >= 16), 'phone: editor inputs are 16 px (no iOS zoom)');
    check((await overflow()) <= 0, 'phone: the editor has no sideways scroll');
    await shot(page, 'settings-mobile-paket-editor-' + scheme);
    await page.click('#sheet-package .sheet-head .icon-btn');
    await page.waitForTimeout(600);
    await page.goBack();
    await page.waitForTimeout(400);

    // Keyboards
    await page.click('.settings-nav-item[data-section="jam"]');
    const jamBox = await page.evaluate(() => {
      document.querySelector('[data-jamhead="s|1"]').click();
      const c = document.createElement('canvas').getContext('2d');
      return Array.from(document.querySelectorAll('[data-jam^="s|1|"]')).map(e => {
        const st = getComputedStyle(e); c.font = st.fontWeight + ' ' + st.fontSize + ' ' + st.fontFamily;
        return { h: e.getBoundingClientRect().height, f: parseFloat(st.fontSize), fit: e.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) - c.measureText(e.selectedOptions[0].text).width };
      });
    });
    check(jamBox.length >= 3 && jamBox.every(b => b.h >= 44 && b.f >= 16 && b.fit >= 0), 'phone: hour dropdowns are ≥ 44 px, 16 px text, nothing cut off' + (jamBox.every(b => b.fit >= 0) ? '' : ' — ' + JSON.stringify(jamBox)));
    await page.goBack(); await page.waitForTimeout(300);
    await page.click('.settings-nav-item[data-section="notifikasi"]');
    check((await page.getAttribute('#set-email', 'type')) === 'email', 'phone: email field opens the email keyboard');
    await page.goBack(); await page.waitForTimeout(300);

    // Bar simpan di atas bar bawah, tidak menutup kolom terakhir
    await page.click('.settings-nav-item[data-section="keamanan"]');
    await page.waitForTimeout(300);
    await page.fill('#set-adminSessionDays', '14');
    check(await visible(page, '#settings-savebar'), 'phone: editing shows the save bar');
    await page.evaluate(() => { const m = document.getElementById('main-scroll-area'); m.scrollTo({ top: m.scrollHeight }); });
    await page.waitForTimeout(300);
    const geo = await page.evaluate(() => {
      const r = id => document.getElementById(id).getBoundingClientRect();
      const inputs = Array.from(document.querySelectorAll('#settings-body .input')).filter(e => e.getBoundingClientRect().width);
      const last = inputs[inputs.length - 1].getBoundingClientRect();
      return { barTop: r('settings-savebar').top, barBottom: r('settings-savebar').bottom, tabTop: r('tabbar').top, lastBottom: last.bottom };
    });
    check(geo.barBottom <= geo.tabTop, 'phone: the save bar sits above the bottom bar (' + Math.round(geo.barBottom) + ' ≤ ' + Math.round(geo.tabTop) + ')');
    check(geo.lastBottom <= geo.barTop, 'phone: the save bar does not cover the last field (' + Math.round(geo.lastBottom) + ' ≤ ' + Math.round(geo.barTop) + ')');
    await shot(page, 'settings-mobile-savebar-' + scheme);

    // Gerakan kembali dengan perubahan belum disimpan → tanya dulu
    await page.goBack();
    await page.waitForTimeout(500);
    check(await visible(page, '#modal-confirm'), 'phone: back gesture with unsaved changes asks before leaving');
    check(await visible(page, '#settings-pane'), 'phone: the section stays open while the question is shown');
    await page.click('#btn-confirm-modal-yes');
    await page.waitForTimeout(700);
    check(await visible(page, '#settings-nav') && !(await visible(page, '#settings-pane')), 'phone: confirming discards the edit and returns to the list');
    check(env.props.ADMIN_SESSION_DAYS === undefined, 'phone: the discarded edit was never saved');

    // Pindah tab saat ada perubahan belum disimpan
    await page.click('.settings-nav-item[data-section="keamanan"]');
    await page.fill('#set-adminSessionDays', '9');
    await page.click('#tabbar .tab[data-view="dashboard"]');
    await page.waitForTimeout(400);
    check(await visible(page, '#modal-confirm'), 'phone: switching tab with unsaved changes asks first');
    await page.click('#btn-confirm-modal-no');
    await page.waitForTimeout(500);
    check((await page.evaluate(() => window.currentView)) === 'settings', 'phone: choosing Batal stays on Pengaturan');

    // Pesan ke klien & saklar per klien di HP
    await page.evaluate(() => window.navigate('dashboard', { force: true }));
    await page.waitForTimeout(300);
    await page.evaluate(() => window.navigate('settings', { force: true }));
    await page.waitForTimeout(500);
    await page.click('.settings-nav-item[data-section="pengingat"]');
    await page.waitForTimeout(700);
    await page.click('#rmd-acc-pr > summary');
    await page.waitForTimeout(200);
    const bub = await page.locator('#pv-pr').boundingBox();
    check(!!bub && bub.width <= 322 && (await overflow()) <= 0, 'phone: the message preview is a WhatsApp-style bubble (' + Math.round(bub && bub.width) + ' px wide) without sideways scroll');
    check(((await page.textContent('#pv-pr')) || '').startsWith('Halo Kak Budi'), 'phone: the preview text is loaded');
    await page.evaluate(() => window.navigate('clients', { force: true }));
    await page.evaluate(() => window.openProfile('PT-A'));
    await page.waitForTimeout(800);
    await page.evaluate(() => window.cpRemind('PT-A'));
    await page.waitForTimeout(500);
    const remind = await page.evaluate(() => Array.from(document.querySelectorAll('#profile-remind-prefs .list-item')).map(e => Math.round(e.getBoundingClientRect().height)));
    check(remind.length === 10 && remind.every(x => x >= 44), 'phone: client reminder switches are 44 px+ rows (' + remind.join(', ') + ')');
    const hit = await page.evaluate(() => Array.from(document.querySelectorAll('#profile-remind-prefs input[data-remind]')).map(e => e.getBoundingClientRect()).every(r => r.height >= 43.5 && r.width >= 43.5));
    check(hit, 'phone: the switch touch area is at least 44 × 44 px');
    await shot(page, 'client-reminders-mobile-' + scheme);
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    check((await overflow()) <= 0, 'phone: the client page has no sideways scroll');
    for (const tab of ['ringkasan', 'progres', 'latihan', 'gizi', 'data']) {
      await page.evaluate(t => { window.cpTab(t); const b = document.querySelector('#detail-body'); if (b) b.scrollTop = 0; }, tab);
      await page.waitForTimeout(250);
      if (tab === 'gizi') {
        const gz = await page.evaluate(() => { const w = document.getElementById('profile-nut-wrap'); return { txt: w ? w.textContent : '', over: w ? w.scrollWidth - w.clientWidth : 99, tabs: new Set(Array.from(document.querySelectorAll('#detail-body [data-cptab]')).map(b => Math.round(b.getBoundingClientRect().top))).size }; });
        check(/Data & dasar/.test(gz.txt) && /Lengkapi data|Hari ini/.test(gz.txt) && gz.over <= 1, 'phone ' + scheme + ': the Gizi tab shows the summary and what is missing, no sideways scroll ' + JSON.stringify({ over: gz.over, tabRows: gz.tabs }));
      }
      await shot(page, 'phone-client-' + tab + '-' + scheme);
    }
    await page.evaluate(() => { window.cpTab('ringkasan'); window.closeDetail(); window.navigate('clients', { force: true }); });
    await page.waitForTimeout(500);
    await shot(page, 'phone-klien-' + scheme);
    noErrors(errors);
    await context.close();
  }

  // ── Perpanjang paket (Fase D3): klien minta di HP, admin menyetujui di desktop ───
  if (mine('Perpanjang paket · portal HP + panel desktop', 11)) await (async () => {
    const env = richEnv();
    env.memberRow('PT-A')[9] = 9;                     // 1 session left
    const memberToken = env.memberToken(KEY_A);
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: memberToken }, { wait: 1500 });
    check(await visible(page, '#pub-quota-warning') && (await page.textContent('#pub-quota-warning-text')).includes('Sisa 1 sesi'), 'renewal: with 1 session left the home screen offers to renew');
    await shot(page, 'renew-mobile-notice');
    await page.click('#pub-renew-btn');
    await page.waitForTimeout(600);
    check(await visible(page, '#sheet-renew') && (await page.locator('#renew-body .bp-sum').count()) === 1 && (await page.textContent('#renew-go')).includes('Perpanjang'), 'renewal: the sheet opens on the summary with the current package already picked');
    check((await page.textContent('#renew-body .bp-total')).includes('Rp'), 'renewal: the summary shows the total');
    await shot(page, 'renew-mobile-sheet');
    await page.evaluate(() => window.bpGo('paket', 'latihan'));
    await page.waitForTimeout(300);
    check((await page.locator('#bp-list > *').count()) >= 1 && (await page.textContent('#bp-list')).includes('Rp'), 'renewal: "Ganti paket" shows the same cards as the package page');
    check((await overflowX(page)) <= 0, 'renewal: the sheet has no sideways scroll');
    await shot(page, 'renew-mobile-packages');
    await page.click('#bp-next');
    await page.waitForTimeout(300);
    await page.click('#renew-go');
    check(await visible(page, '#wa-prompt') && (await page.textContent('#pub-renew-slot')).includes('Menunggu konfirmasi'), 'renewal: one tap shows the pending status and WhatsApp button right away');
    await page.waitForTimeout(900);
    const req = env.sheet('RenewalRequests') && env.sheet('RenewalRequests').rows[1];
    check(!!req && req[1] === 'PT-A' && req[3] === 'menunggu', 'renewal: the request is recorded for this client');
    check(await visible(page, '#wa-prompt') && ((await page.getAttribute('#wa-prompt a', 'href')) || '').startsWith('https://wa.me/') && decodeURIComponent(await page.getAttribute('#wa-prompt a', 'href')).includes('perpanjang paket'), 'renewal: a WhatsApp button with the typed order appears');
    check((await page.textContent('#pub-renew-slot')).includes('Menunggu konfirmasi'), 'renewal: the home screen now says "Menunggu konfirmasi"');
    check(env.fetches.some(f => JSON.parse(f.options.payload).text.includes('MINTA PERPANJANG')), 'renewal: the owner gets a Telegram notice');
    await shot(page, 'renew-mobile-pending');
    await page.reload();
    await page.waitForTimeout(1600);
    check((await page.textContent('#pub-renew-slot')).includes('Menunggu konfirmasi'), 'renewal: the pending status survives a reload');
    noErrors(errors);
    await context.close();

    const adminToken = env.adminToken();
    const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminToken }, { viewport: DESKTOP, wait: 1500 });
    check(await visible(adm.page, '#renewals-card') && (await adm.page.textContent('#renewals-card')).includes('Ani Anggraini'), 'renewal: the dashboard shows "Minta perpanjang" with the client');
    await adm.page.evaluate(() => window.navigate('clients'));
    await adm.page.waitForTimeout(400);
    check((await adm.page.textContent('#client-list [data-key="client:PT-A"] .cc-flags')).includes('Minta perpanjang'), 'renewal: the client\'s card on the Klien page says "Minta perpanjang"');
    await adm.page.evaluate(() => window.navigate('dashboard'));
    await adm.page.waitForTimeout(400);
    await adm.page.click('#renewals-card .btn-primary');
    await adm.page.waitForTimeout(400);
    check(await visible(adm.page, '#modal-confirm'), 'renewal: approving asks for confirmation first');
    await adm.page.click('#btn-confirm-modal-yes');
    await adm.page.waitForTimeout(1200);
    check(env.memberRow('PT-A')[9] === 0 && env.memberRow('PT-A')[8] === 8, 'renewal: approving resets the client\'s sessions to the new package');
    check(env.sheet('RenewalRequests').rows[1][3] === 'disetujui', 'renewal: the request is marked as approved');
    check(!(await visible(adm.page, '#renewals-card')), 'renewal: the card disappears once nothing is pending');
    check(env.sheet('Members').rows.some(r => r[1] === 'PT-A' && r[3] === 'Perpanjang' && r[10] === 800000), 'renewal: the transaction is logged with the package price');
    noErrors(adm.errors);
    await adm.context.close();
  })().catch(sectionCrash);

  // Fase AT gelombang 6: paket latihan dan gizi, klien memilih coach / dietisien (daftar, perpanjang, landing, panel).
  if (mine('Pilih paket: latihan dan gizi, coach dan dietisien', 15)) await (async () => {
    const env = richEnv(), admin = env.adminToken();
    env.props.DIETISIEN_ENABLED = 'true';
    env.ss.seed('Coaches', [
      ['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman'],
      ['C-1', 'Rizky', '6281112223334', 'Strength', '', 'Bio', '3 Tahun'],
      ['C-2', 'Dina', '6281112223335', 'Cardio', '', 'Bio', '2 Tahun'],
    ]);
    const sinta = env.call('saveDietitian', admin, { name: 'Sinta Ayu', title: 'S.Gz', phone: '081299990000' }).id;
    env.call('saveDietitian', admin, { name: 'Bagas', title: 'RD' });
    const meal = env.call('savePackage', admin, { namaPaket: 'Meal Plan', kategori: 'premium', harga: 400000, jumlahSesi: 4, durasi: '1 Bulan', deskripsi: '', benefit: ['Rencana makan'], jenis: 'gizi', aktif: true }).id;
    const small = page => page.evaluate(() => [...document.querySelectorAll('.sheet:not(.hide) button, #reg-step-2 button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 40).map(b => b.className + ' ' + b.textContent.trim().slice(0, 20)));

    // Klien lama membeli paket gizi: memilih dietisien, paket latihan tidak berubah.
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_A) }, { wait: 1500 });
    const gym = JSON.stringify(env.memberRow('PT-A').slice(6, 11));
    await page.evaluate(id => window.openRenewSheet(id), meal);
    await page.waitForTimeout(600);
    check((await page.textContent('#renew-title')).includes('dietisien') && (await page.locator('#renew-body .bp-who').count()) === 2, 'gizi: buying a nutrition package asks for a dietitian');
    await page.click('#renew-body .bp-who[data-id="' + sinta + '"]');
    await page.click('#bp-next');
    await page.waitForTimeout(300);
    check(/400\.000/.test(await page.textContent('#renew-body .bp-total')) && (await page.textContent('#renew-body')).includes('Sinta Ayu'), 'gizi: the summary names the dietitian and the price');
    check((await overflowX(page)) <= 0 && !(await small(page)).length, 'gizi: no sideways scroll, buttons are big enough ' + JSON.stringify(await small(page)));
    await shot(page, 'paket-gizi-ringkasan');
    await page.click('#renew-go');
    await page.waitForTimeout(1000);
    const req = env.call('getRenewalRequests', admin)[0];
    check(!!req && req.dietitianName === 'Sinta Ayu' && req.giziName === 'Meal Plan', 'gizi: the request carries the package and the dietitian');
    noErrors(errors); await context.close();

    // Panel: menyetujui menambah paket gizi di samping paket latihan.
    const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: admin }, { wait: 1500 });
    check((await adm.page.textContent('#renewals-card')).includes('Meal Plan') && (await adm.page.textContent('#renewals-card')).includes('Sinta Ayu'), 'gizi: the request card shows the nutrition package and the dietitian');
    await adm.page.click('#renewals-card .btn-primary');
    await adm.page.waitForTimeout(400);
    await adm.page.click('#btn-confirm-modal-yes');
    await adm.page.waitForTimeout(1200);
    check(JSON.stringify(env.memberRow('PT-A').slice(6, 11)) === gym, 'gizi: approving leaves the training package as it was');
    await adm.page.evaluate(() => window.openProfile('PT-A'));
    await adm.page.waitForTimeout(1000);
    check((await adm.page.textContent('#gzpk')).includes('Meal Plan') && (await overflowX(adm.page)) <= 0, 'gizi: the client page shows both packages');
    await shot(adm.page, 'paket-gizi-panel');
    noErrors(adm.errors); await adm.context.close();

    // Landing: daftar dengan latihan dan gizi sekaligus.
    for (const [w, vp, touch] of [['hp', MOBILE, true], ['desktop', DESKTOP, false]]) {
      const l = await openPage(browser, env, '/Landing', [], null, { touch, viewport: vp, wait: 1200 }), p = l.page;
      await p.evaluate(() => openRegistration());
      await p.waitForTimeout(400);
      await p.fill('#reg-name', 'Putri ' + w);
      await p.fill('#reg-wa', touch ? '81533333333' : '81544444444');
      await p.selectOption('#reg-goal', 'Weight Loss');
      await p.evaluate(() => doRegisterStep1());
      await p.waitForTimeout(400);
      check((await p.locator('.reg-kind').count()) === 2, 'landing ' + w + ': choose Latihan or Gizi');
      await p.locator('#reg-packages .reg-pkg-card').first().click();
      await p.evaluate(() => doRegisterStep2());
      check((await p.textContent('#reg-step2-error')).includes('Pilih coach'), 'landing ' + w + ': a training package needs a coach');
      await p.click('.reg-w[data-id="C-2"]');
      await p.locator('.reg-kind').nth(1).click();
      await p.locator('#reg-packages .reg-pkg-card').first().click();
      await p.evaluate(() => doRegisterStep2());
      check((await p.textContent('#reg-step2-error')).includes('Pilih dietisien'), 'landing ' + w + ': a nutrition package needs a dietitian');
      await p.click('.reg-w[data-id="' + sinta + '"]');
      check((await p.textContent('#reg-total')).includes('+ Meal Plan') && !(await small(p)).length && (await overflowX(p)) <= 0, 'landing ' + w + ': one total, no sideways scroll, big buttons ' + JSON.stringify(await small(p)));
      await shot(p, 'paket-gizi-landing-' + w);
      await p.evaluate(() => doRegisterStep2());
      await p.waitForTimeout(700);
      const row = env.sheet('MemberData').rows.find(x => x[1] === 'Putri ' + w);
      check(!!row && await visible(p, '#reg-gizi-note') && env.call('getRenewalRequests', admin).some(x => x.memberId === row[0] && x.dietitianName === 'Sinta Ayu'), 'landing ' + w + ': the account exists and the nutrition package waits for confirmation');
      noErrors(l.errors); await l.context.close();
    }
  })().catch(sectionCrash);

  // T-3831: menu + → Libur dan Klien cuti.
  if (mine('Libur dan klien cuti dari menu +', 20)) await (async () => {
    for (const [w, ht, theme] of [[390, 844, 'light'], [1440, 900, 'dark']]) {
      const env = seededEnv(), admin = env.adminToken(), at = 'libur ' + w + ': ';
      env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman'], ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', ''], ['C-2', 'Dewi', '6281112229999', 'Yoga', '', '', '']]);
      const a = await openPage(browser, env, '/Index', [], { xnk_admin_token: admin, xnk_theme: theme }, { viewport: { width: w, height: ht }, touch: w < 768, wait: 1500 }), p = a.page;
      await p.evaluate(() => window.openSheet('sheet-quick')); await p.waitForTimeout(500);
      await shot(p, 'libur-menu-' + w);
      await p.click('#sheet-quick .action-tile:has-text("Libur")'); await p.waitForTimeout(700);
      check(await p.locator('#off-who option').allTextContents().then(t => t.length === 3 && t[2] === 'Semua coach'), at + 'the owner picks a coach or everyone');
      await shot(p, 'libur-lembar-' + w);
      await p.selectOption('#off-who', 'C-2');
      await p.click('#form-timeoff button[type=submit]'); await p.waitForTimeout(1200);
      const rows = () => (env.sheet('CoachTimeOff') ? env.sheet('CoachTimeOff').rows.slice(1) : []);
      check(rows().length === 1 && rows()[0][1] === 'C-2' && !(await visible(p, '#modal-coach-timeoff')) && !(await visible(p, '#hours-edit')), at + 'saved for the picked coach, and the screen stays where it was');
      await p.evaluate(() => window.openHoursPage()); await p.waitForTimeout(900);
      check((await p.textContent('#detail-panel')).includes('Belum ada cuti'), at + 'the own hours page does not show the other coach\'s day off');
      await p.selectOption('#hours-who', 'C-2'); await p.waitForTimeout(900);
      check((await p.locator('#detail-panel [aria-label="Hapus cuti"]').count()) === 1, at + 'the other coach\'s day off is one pick away');
      await p.click('#detail-panel [aria-label="Hapus cuti"]'); await p.waitForTimeout(1200);
      check(rows().length === 0 && (await p.inputValue('#hours-who')) === 'C-2', at + 'deleted there, and the page stays on that coach');
      await p.evaluate(() => window.closeDetail()); await p.waitForTimeout(600);

      await p.evaluate(() => window.openSheet('sheet-quick')); await p.waitForTimeout(500);
      await p.click('#sheet-quick .action-tile:has-text("Klien cuti")'); await p.waitForTimeout(700);
      await p.click('#sheet-hold button[type=submit]');
      check((await p.textContent('#hd-err')).includes('Pilih klien dulu'), at + 'a client break needs a client');
      await p.selectOption('#hd-who', 'PT-A'); await p.waitForTimeout(200);
      check((await p.locator('#hd-sessions .hd-cancel').count()) === 1 && (await overflowX(p)) <= 0, at + 'picking the client lists the sessions in the break');
      await shot(p, 'libur-klien-' + w);
      await p.click('#sheet-hold button[type=submit]'); await p.waitForTimeout(1200);
      check(env.sheet('ClientHolds').rows.some(r => r.includes('PT-A')), at + 'the client break is saved');
      await p.evaluate(() => window.openHoldSheet('PT-B')); await p.waitForTimeout(600);
      check(!(await visible(p, '#hd-who')) && (await p.textContent('#hd-name')).includes('Budi'), at + 'from a client page the sheet is as before');
      noErrors(a.errors); await a.context.close();

      if (RPC_MODE !== 'fetch') continue;   // login coach hanya lewat doPost
      env.call('setCoachPin', admin, 'C-2', '654321');
      const tok = env.call('adminLogin', '654321').token;
      const c = await openPage(browser, env, '/Index', [], { xnk_admin_token: tok }, { viewport: { width: w, height: ht }, touch: w < 768, wait: 1800 }), q = c.page;
      await q.evaluate(() => window.openTimeOffSheet({ quick: true })); await q.waitForTimeout(500);
      check(!(await visible(q, '#off-who')), at + 'a coach login has no coach to pick');
      await q.click('#form-timeoff button[type=submit]'); await q.waitForTimeout(1200);
      check(rows().length === 1 && rows()[0][1] === 'C-2', at + 'a coach login saves its own day off');
      await q.evaluate(() => window.openHoursPage()); await q.waitForTimeout(1000);
      check((await q.locator('#detail-panel [aria-label="Hapus cuti"]').count()) === 1 && !(await visible(q, '#hours-who')), at + 'a coach login sees its own hours page');
      noErrors(c.errors); await c.context.close();
    }
  })().catch(sectionCrash);

  // Fase AT gelombang 6 (T-3888): bagian dietisien di Keuangan pemilik dan di login dietisien; paket gabungan.
  if (mine('Bagian dietisien: pemilik membayar, dietisien melihat bagiannya', 19)) await (async () => {
    const env = richEnv(), admin = env.adminToken();
    env.props.DIETISIEN_ENABLED = 'true'; env.props.FIN_ENABLED = 'true';
    env.ss.seed('Coaches', [['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman'], ['C-1', 'Rizky', '6281112223334', 'Strength', '', 'Bio', '3 Tahun']]);
    const sinta = env.call('saveDietitian', admin, { name: 'Sinta Ayu', title: 'S.Gz', phone: '081299990000' }).id;
    env.call('setCoachPin', admin, sinta, '555555');
    const today = env.call('_todayWib_'), [y, mo] = today.split('-').map(Number);
    const base = { kategori: 'premium', harga: 400000, jumlahSesi: 4, durasi: '1 Bulan', deskripsi: '', benefit: [], aktif: true };
    const meal = env.call('savePackage', admin, { ...base, namaPaket: 'Meal Plan', jenis: 'gizi', bagian: 250000 }).id;
    env.call('addGiziPackage', admin, 'PT-A', { packageId: meal, dietitianId: sinta });
    const row = () => env.call('getFinancePage', admin, mo, y, true).dietPay[0];
    env.call('savePayment', admin, { billId: row().billId, amount: 400000, date: today, method: 'Transfer bank' });

    const a = await openPage(browser, env, '/Index', [], { xnk_admin_token: admin }, { viewport: MOBILE, touch: true, wait: 1500 }), p = a.page;
    // Pemilik membuat paket gabungan dari formulir paket.
    await p.evaluate(() => window.navigate('settings')); await p.waitForTimeout(700);
    await p.evaluate(() => window.settingsOpen('paket')); await p.waitForTimeout(1200);
    await p.evaluate(() => window.pkgEdit(null)); await p.waitForTimeout(500);
    await p.click('#pkg-f-kind [data-kind="keduanya"]');
    check(await visible(p, '#pkg-cut') && await visible(p, '#pkg-kons'), 'pay: a combined package asks for the dietitian amount and the consultations');
    await p.fill('#pkg-name', 'PT + Gizi'); await p.fill('#pkg-price', '2000000'); await p.fill('#pkg-cut', '500000'); await p.fill('#pkg-sessions', '12'); await p.fill('#pkg-kons', '2');
    check((await overflowX(p)) <= 0, 'pay: the package form has no sideways scroll');
    await p.evaluate(() => window.pkgSave(new Event('submit'))); await p.waitForTimeout(1200);
    const duo = env.call('getPriceListAdmin', admin).packages.find(x => x.namaPaket === 'PT + Gizi');
    check(!!duo && duo.jenis === 'keduanya' && duo.bagian === 500000 && duo.konsultasi === 2, 'pay: the combined package is saved with its amounts');
    env.call('setPackageActive', admin, duo.id, true);
    // Pemilik membayar bagian dietisien.
    await p.evaluate(() => window.navigate('finance')); await p.waitForTimeout(1600);
    check((await p.textContent('#view-finance')).includes('Bagian dietisien'), 'pay: Keuangan shows the amount that is open');
    await p.evaluate(() => window.frJobOpen('diet')); await p.waitForTimeout(700);
    await shot(p, 'bagian-dietisien-tugas');
    await p.locator('#fr-job-body .fr-row').first().click(); await p.waitForTimeout(700);
    check(/250\.000/.test(await p.textContent('#gzu-sum')) && (await overflowX(p)) <= 0, 'pay: the sheet adds up the paid packages');
    await p.click('#gzu-go'); await p.waitForTimeout(1200);
    check(row().status === 'dibayar', 'pay: Sudah dibayar is saved');
    check(env.call('getFinancePage', admin, mo, y, true).expenses.some(x => x.category === 'Dietisien' && x.amount === 250000), 'pay: it is added to the expenses');
    noErrors(a.errors); await a.context.close();

    // Dietisien melihat bagiannya saja, tidak pernah harga paket.
    const tok = env.call('adminLogin', '555555').token;
    if (RPC_MODE === 'fetch') for (const [w, vp] of [['hp', MOBILE], ['desktop', DESKTOP]]) {
      const d = await openPage(browser, env, '/Index', [], { xnk_admin_token: tok }, { viewport: vp, touch: w === 'hp', wait: 1500 });
      await d.page.evaluate(() => window.navigate('gizi-uang')); await d.page.waitForTimeout(1300);
      const t = await d.page.textContent('#view-gizi-uang');
      check(/250\.000/.test(t) && !/400\.000/.test(t) && (await overflowX(d.page)) <= 0, 'pay ' + w + ': the dietitian sees only their own amount, no sideways scroll');
      await shot(d.page, 'bagian-dietisien-' + w);
      noErrors(d.errors); await d.context.close();
    }

    // Landing 360 px: tiga pilihan muat, paket gabungan perlu coach dan dietisien.
    const l = await openPage(browser, env, '/Landing', [], null, { touch: true, viewport: { width: 360, height: 780 }, wait: 1200 }), q = l.page;
    await q.evaluate(() => openRegistration()); await q.waitForTimeout(400);
    await q.fill('#reg-name', 'Putri Duo'); await q.fill('#reg-wa', '81533333339'); await q.selectOption('#reg-goal', 'Weight Loss');
    await q.evaluate(() => doRegisterStep1()); await q.waitForTimeout(400);
    check((await q.locator('.reg-kind').count()) === 3 && (await q.evaluate(() => [...document.querySelectorAll('.reg-kind')].every(b => b.scrollWidth <= b.clientWidth + 1))), 'landing: Latihan, Gizi and Keduanya fit on 360 px');
    await q.locator('.reg-kind').nth(2).click();
    await q.locator('#reg-packages .reg-pkg-card').first().click(); await q.waitForTimeout(300);
    check((await q.locator('.reg-w[data-id="C-1"]').count()) + (await q.locator('.reg-w[data-id="' + sinta + '"]').count()) >= 1, 'landing: the combined package asks who the client works with');
    for (const id of ['C-1', sinta]) if (await q.locator('.reg-w[data-id="' + id + '"]').count()) await q.click('.reg-w[data-id="' + id + '"]');
    await shot(q, 'paket-gabungan-landing');
    await q.evaluate(() => doRegisterStep2()); await q.waitForTimeout(700);
    const nr = env.sheet('MemberData').rows.find(x => x[1] === 'Putri Duo');
    check(!!nr && env.call('getRenewalRequests', admin).some(x => x.memberId === nr[0] && x.dietitianName === 'Sinta Ayu'), 'landing: the request carries the dietitian');
    noErrors(l.errors); await l.context.close();
  })().catch(sectionCrash);

  // ── Daftar lima langkah (Fase X, T-1910): nomor baru → nama → paket (akun dibuat) → jadwal → tubuh → kesehatan ──
  if (mine('Daftar klien baru · lima langkah', 10)) await (async () => {
    const env = richEnv();
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public', [], {}, { wait: 1500 });
    await page.evaluate(() => window.navigate('public-login'));
    await page.waitForTimeout(400);
    await page.fill('#login-phone', '89911112222');
    await page.click('#login-submit-btn');
    await page.waitForTimeout(900);
    check(await visible(page, '#modal-not-member') && await visible(page, '#nm-register'), 'daftar: an unknown number is offered registration with that number');
    await page.click('#nm-register');
    await page.waitForTimeout(600);
    check(await visible(page, '#sheet-reg') && (await page.textContent('#reg-x-title')).includes('Langkah 1 dari 5') && (await page.locator('#reg-x-bar i.on').count()) === 1, 'daftar: step 1 of 5 asks for the name');
    await page.click('#reg-x-next');
    check((await page.textContent('#reg-x-err')).includes('Nama wajib'), 'daftar: an empty name is refused');
    await page.fill('#reg-x-name', 'Wulan Baru');
    await page.fill('#reg-x-goal', 'Lebih bugar');
    await page.click('#reg-x-next');
    await page.waitForTimeout(300);
    check((await page.textContent('#reg-x-title')).includes('Langkah 2 dari 5') && (await page.locator('#bp-list > *').count()) > 0, 'daftar: step 2 lists the packages');
    await page.click('#bp-next');
    check((await page.textContent('#reg-x-err')).includes('Pilih paket'), 'daftar: a package must be picked');
    await page.locator('#bp-list [onclick*="bpPick"]').first().click();
    await page.click('#bp-next');
    await page.waitForTimeout(300);
    if (await page.locator('#reg-x-body .bp-who').count()) { await page.click('#reg-x-body .bp-who >> nth=0'); await page.click('#bp-next'); await page.waitForTimeout(300); }
    check(await visible(page, '#reg-x-body .bp-sum'), 'daftar: the summary shows before the account is created');
    await page.click('#reg-x-next');
    await page.waitForTimeout(1500);
    const newRow = env.sheet('MemberData').rows.find(r => r.some(c => String(c) === 'Wulan Baru'));
    check(!!newRow && (await page.textContent('#reg-x-title')).includes('Langkah 3 dari 5') && (await page.evaluate(() => !!window.publicLoggedMember)), 'daftar: the account is created at step 2 and the client is logged in');
    check(!(await visible(page, '#guide-layer .welcome')), 'daftar: the welcome cards wait until registration is finished');
    await page.click('#reg-later');
    await page.waitForTimeout(300);
    check((await page.textContent('#reg-x-title')).includes('Langkah 4 dari 5'), 'daftar: "Nanti saja" skips the first schedule');
    await page.click('#reg-later');
    await page.waitForTimeout(300);
    check((await page.textContent('#reg-x-title')).includes('Langkah 5 dari 5') && (await page.locator('#reg-x-bar i.on').count()) === 5 && (await overflowX(page)) <= 0, 'daftar: step 5 is the health form');
    await page.click('#reg-later');
    await page.waitForTimeout(1600);
    check(!(await visible(page, '#sheet-reg')) && (await page.evaluate(() => window.currentView)) === 'public-dashboard', 'daftar: skipping the last step lands on Hari ini');
    check(errors.length === 0, 'daftar: no page errors' + (errors.length ? ' — ' + errors[0] : ''));
    await context.close();
  })().catch(sectionCrash);

  // ── Panduan klien baru (portal): layar gelap, satu tombol disorot ─────────
  if (mine('Panduan klien baru · portal HP', 42)) await (async () => {
    const env = richEnv();
    const reg = env.call('registerNewClient', { name: 'Nadia Baru', phone: '6289900000001', goal: 'Weight Loss', packageId: 'P1' });
    const guideCol = () => String(env.memberRow(reg.id)[22] || '');
    const tipTitle = page => page.textContent('#guide-title').catch(() => '');
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: reg.token }, { wait: 1500 });
    await page.waitForTimeout(900);
    check(await visible(page, '#guide-layer .welcome'), 'welcome: a new client sees the welcome cards on first open');
    check((await tipTitle(page)) === 'Jadwal di genggaman' && (await page.textContent('#guide-layer')).includes('1 dari 3'), 'welcome: the first card is about the schedule');
    const wgeo = await page.evaluate(() => {
      const w = document.querySelector('#guide-layer .welcome').getBoundingClientRect();
      const btns = Array.from(document.querySelectorAll('#guide-layer button')).map(b => Math.round(b.getBoundingClientRect().height));
      const next = document.getElementById('welcome-next').getBoundingClientRect();
      return { full: w.left <= 0 && w.top <= 0 && w.right >= innerWidth && w.bottom >= innerHeight, btns, nextIn: next.bottom <= innerHeight && next.top >= 0 };
    });
    check(wgeo.full, 'welcome: the card covers the whole screen');
    check(wgeo.btns.every(x => x >= 44) && wgeo.nextIn, 'welcome: buttons are big enough and on screen (' + wgeo.btns.join(', ') + ' px)');
    check((await overflowX(page)) <= 0, 'welcome: no sideways scroll');
    await shot(page, 'welcome-mobile-1');
    await page.click('#welcome-next'); await page.waitForTimeout(250);
    check((await tipTitle(page)) === 'Latihan dan makan tiap hari', 'welcome: Lanjut shows the second card');
    await page.click('#welcome-next'); await page.waitForTimeout(250);
    check((await tipTitle(page)) === 'Profil yang menunjukkan diri' && (await page.textContent('#welcome-next')).trim() === 'Mulai', 'welcome: the last card ends with "Mulai"');
    check(guideCol() === 'baru', 'welcome: nothing is recorded until the cards are finished');
    await page.click('#welcome-next'); await page.waitForTimeout(700);
    check(!(await visible(page, '#guide-layer')), 'welcome: "Mulai" closes the cards');
    check(guideCol() === 'selesai', 'welcome: finishing is recorded on the server (' + guideCol() + ')');
    await page.evaluate(() => window.navigate('public-program')); await page.waitForTimeout(1100);
    check(!(await visible(page, '#guide-layer')), 'welcome: it does not come back on another tab');
    await page.reload(); await page.waitForTimeout(2200);
    check(!(await visible(page, '#guide-layer')), 'welcome: it does not come back after a reload');
    noErrors(errors);
    await context.close();

    // Lewati on the first card also records it; Esc, the arrow keys and Android back work.
    const reg2 = env.call('registerNewClient', { name: 'Oka Baru', phone: '6289900000002', goal: 'Strength', packageId: 'P1' });
    const sk = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: reg2.token }, { wait: 1500 });
    await sk.page.waitForTimeout(900);
    await sk.page.keyboard.press('ArrowRight'); await sk.page.waitForTimeout(250);
    check((await tipTitle(sk.page)) === 'Latihan dan makan tiap hari', 'welcome: the right arrow key goes on');
    await sk.page.keyboard.press('ArrowLeft'); await sk.page.waitForTimeout(250);
    check((await tipTitle(sk.page)) === 'Jadwal di genggaman', 'welcome: the left arrow key goes back');
    await sk.page.click('#welcome-skip'); await sk.page.waitForTimeout(700);
    check(!(await visible(sk.page, '#guide-layer')) && String(env.memberRow(reg2.id)[22]) === 'selesai', 'welcome: "Lewati" closes and records it');
    noErrors(sk.errors);
    await sk.context.close();
    env.memberRow(reg2.id)[22] = 'baru';   // reused below for the owner switch

    const reg3 = env.call('registerNewClient', { name: 'Putu Baru', phone: '6289900000003', goal: 'Strength', packageId: 'P1' });
    for (const scheme of ['light', 'dark']) {
      const dk = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: reg3.token }, { viewport: DESKTOP, colorScheme: scheme, wait: 1500 });
      await dk.page.waitForTimeout(900);
      check(await visible(dk.page, '#guide-layer .welcome'), 'welcome desktop (' + scheme + '): the cards show');
      const ratio = await dk.page.evaluate(() => {
        const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
        const w = document.querySelector('#guide-layer .welcome'), t = w.querySelector('h2');
        const a = lum(getComputedStyle(t).color), b = lum(getComputedStyle(w).backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      check(ratio >= 4.5, 'welcome desktop (' + scheme + '): the title is readable (' + ratio.toFixed(1) + ':1)');
      await shot(dk.page, 'welcome-desktop-' + scheme);
      await dk.page.keyboard.press('Escape'); await dk.page.waitForTimeout(500);
      check(!(await visible(dk.page, '#guide-layer')), 'welcome desktop (' + scheme + '): Esc closes the cards');
      noErrors(dk.errors);
      await dk.context.close();
      env.memberRow(reg3.id)[22] = 'baru';   // show it again for the other theme
    }

    // An existing client logging in by WhatsApp never sees the guide.
    const old = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: env.memberToken(KEY_A) }, { wait: 1500 });
    await old.page.waitForTimeout(900);
    check(!(await visible(old.page, '#guide-layer')), 'welcome: an existing client does not see the cards');
    noErrors(old.errors);
    await old.context.close();

    // Owner switch in Pengaturan → Tampilan.
    const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: DESKTOP, wait: 1500 });
    await adm.page.evaluate(() => window.navigate('settings'));
    await adm.page.waitForTimeout(1200);
    await adm.page.evaluate(() => window.settingsOpen('tampilan'));
    await adm.page.waitForTimeout(600);
    check(await adm.page.isChecked('#set-client-guide'), 'guide: Pengaturan → Tampilan shows "Panduan klien baru" switched on');
    await adm.page.click('#set-client-guide');
    await adm.page.waitForTimeout(800);
    check(env.props.CLIENT_GUIDE_ENABLED === 'false', 'guide: switching it off is saved');
    // Gizi & catat makan (Phase P): global switch in the same section.
    check(await adm.page.isChecked('#set-nutrition'), 'gizi: Pengaturan → Tampilan shows "Gizi & catat makan" switched on');
    const nutBox = await adm.page.locator('#set-nutrition').evaluate(e => { const r = e.closest('.toggle').getBoundingClientRect(); return Math.round(r.height); });
    check(nutBox >= 28, 'gizi: the switch is a normal-sized control ' + nutBox);
    await adm.page.click('#set-nutrition');
    await adm.page.waitForTimeout(800);
    check(env.props.NUTRITION_ENABLED === 'false' && !(await adm.page.isChecked('#set-nutrition')), 'gizi: switching it off is saved');
    // Fase U (T-1603): Pengaturan → Latihan & Alat lists manual exercise names with a guessed muscle; picking one saves an alias.
    // Relative date: the server refuses workouts older than 90 days.
    env.call('saveWorkoutLog', env.adminToken(), 'PT-A', new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10), '', [{ gerakan: 'Lat pulldown', sets: [{ berat: 35, rep: 10 }] }]);
    await adm.page.evaluate(() => window.settingsOpen('latihan'));
    await adm.page.waitForTimeout(900);
    const alTxt = await adm.page.textContent('#exal-list');
    check(alTxt.includes('Lat pulldown') && alTxt.includes('Lats') && alTxt.includes('≈ Lat Pulldown (Cable)'), 'latihan & alat: a manual name shows its closest library exercise and muscle');
    await adm.page.click('#exal-list .exal-row:has-text("Lat pulldown")');
    await adm.page.waitForTimeout(500);
    await adm.page.selectOption('#exal-tg', 'upper back');
    await adm.page.waitForTimeout(900);
    check((await adm.page.textContent('#exal-list')).includes('Semua nama sudah dikenali'), 'latihan & alat: a confirmed name leaves the "Perlu dipastikan" view');
    await adm.page.click('#exal-meta button:has-text("Semua (")');
    check(env.sheet('ExerciseAlias').rows.length === 2 && env.sheet('ExerciseAlias').rows[1][4] === 'upper back' && (await adm.page.textContent('#exal-list')).includes('Upper Back') && await adm.page.locator('#exal-list .exal-ok').count() === 1, 'latihan & alat: choosing a muscle saves the alias');
    const gymTxt = await adm.page.textContent('#gym-cat');
    check(gymTxt.includes('Leg Press (45°)') && /Pemula banget\s*14\//.test(gymTxt) === false && /Pemula banget\s*11\//.test(gymTxt) && /Menengah\s*0\//.test(gymTxt) && /\d+\/\d+ aktif/.test(await adm.page.textContent('#gym-meta')), 'latihan & alat: the gym list shows the owner\'s beginner set active and later levels off');
    await adm.page.fill('#gym-q', 'Chest Press');
    await adm.page.check('#gym-cat input[aria-label="Alat Chest Press (Machine) ada di gym"]');
    await adm.page.waitForTimeout(800);
    check(env.sheet('GymExercises').rows.some(r => r[0] === 'gym:chest-press-machine' && r[13] === 'ya'), 'latihan & alat: switching an item on saves it');
    await adm.page.click('#gym-cat .gym-tools button[aria-label="Tambah gerakan"]');
    await adm.page.fill('#gym-n', 'Leg Curl (Machine)');
    await adm.page.click('#gym-pk-otot');
    await adm.page.click('#gym-pk-list .gym-mus[data-t="hamstrings"]');
    check((await adm.page.textContent('#gym-pk-list .gym-mus[data-t="hamstrings"]')).includes('Utama'), 'latihan & alat: tapping a muscle makes it Utama');
    await adm.page.click('#modal-wl button:has-text("Selesai")');
    await adm.page.waitForTimeout(400);
    await adm.page.click('#gym-cat button[type="submit"]');
    await adm.page.waitForTimeout(800);
    check(env.sheet('GymExercises').rows.some(r => r[1] === 'Leg Curl (Machine)' && r[5] === 'hamstrings') && (await adm.page.textContent('#gym-cat')).includes('Leg Curl (Machine)'), 'latihan & alat: a new gym exercise is saved and listed');
    // T-2255: Pengaturan → Akun → "Unduh data saya" builds an .xlsx in the browser (read-only on the server).
    await adm.page.evaluate(() => window.settingsOpen('akun'));
    await adm.page.waitForTimeout(500);
    const unduhH = await adm.page.locator('#unduh-btn').evaluate(e => Math.round(e.getBoundingClientRect().height));
    check(unduhH >= 44, 'unduh: the button is at least 44 px tall (' + unduhH + ')');
    const mdBefore = JSON.stringify(env.sheet('MemberData').rows);
    const [dl] = await Promise.all([adm.page.waitForEvent('download', { timeout: 30000 }), adm.page.click('#unduh-btn')]);
    const dlPath = await dl.path();
    const dlBuf = require('fs').readFileSync(dlPath);
    check(/^data-saya-\d{4}-\d{2}-\d{2}\.xlsx$/.test(dl.suggestedFilename()) && dlBuf.readUInt32LE(0) === 0x04034b50, 'unduh: an .xlsx (zip) is downloaded ' + dl.suggestedFilename());
    await adm.page.waitForTimeout(300);
    const unduhTxt = await adm.page.textContent('#unduh-prog');
    check(/Selesai: \d+ sheet/.test(unduhTxt) && !(await adm.page.isDisabled('#unduh-btn')), 'unduh: progress ends with "Selesai" and the button is usable again (' + unduhTxt + ')');
    check(JSON.stringify(env.sheet('MemberData').rows) === mdBefore, 'unduh: the download changes nothing in the sheets');
    await adm.page.evaluate(() => window.settingsOpen('tampilan'));
    await adm.page.waitForTimeout(600);
    await adm.page.click('#set-nutrition');
    await adm.page.waitForTimeout(800);
    check(env.props.NUTRITION_ENABLED === undefined && (await adm.page.isChecked('#set-nutrition')), 'gizi: switching it on again removes the override (back to the default)');
    noErrors(adm.errors);
    await adm.context.close();
    const off = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: reg2.token }, { wait: 1500 });
    await off.page.waitForTimeout(900);
    check(!(await visible(off.page, '#guide-layer')), 'welcome: with the switch off, new clients see no cards');
    noErrors(off.errors);
    await off.context.close();
  })().catch(sectionCrash);

  // ── Jalur tulis: booking lalu langsung Selesai + catatan sesi (keluhan coach 2026-11-20) ──
  // Server lambat (2,5 s untuk addSchedule). Sebelumnya "Selesai" mengirim id sementara (tmp-…) → "Jadwal tidak ditemukan"
  // dan semuanya dibatalkan. Sekarang aksi menunggu di jalur tulis dan memakai id asli.
  if (mine('Jalur tulis · booking lalu langsung Selesai', 7)) await (async () => {
    const env = seededEnv();
    const token = env.adminToken();
    const calls = [];
    const usedBefore = env.call('getMembers', token).find(m => m.id === 'PT-A').usedSessions;
    const { page, context, errors } = await openPage(browser, env, '/Index', calls, { xnk_admin_token: token }, { delay: { addSchedule: 2500 } });
    const tmp = await page.evaluate(() => {
      const d = new Date(Date.now() + 86400000);
      const ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      window.openBookingSheet({ date: ymd, time: '10:00' });
      const sel = document.getElementById('sch-member'); if (sel) sel.value = 'PT-A';
      document.getElementById('edit-sch-date').value = ymd; document.getElementById('edit-sch-time').value = '10:00';
      document.getElementById('edit-sch-date').form.requestSubmit();
      const row = window.schedules.find(s => s.pending);
      return row ? row.id : '';
    });
    check(/^tmp-/.test(tmp), 'booking shows at once with a temporary id');
    await page.evaluate(id => window.openScheduleDetail(id), tmp);   // detail terbuka selagi booking disimpan
    await page.evaluate(() => window.markSessionCompleted());
    await page.click('#btn-confirm-modal-yes');
    await page.waitForTimeout(600);   // lembar catatan sesi terbuka sendiri, booking masih di server
    check(calls.indexOf('completeSession') === -1, 'Selesai waits in line while the booking is still saving');
    await page.fill('#sn-dilatih', 'Squat, bench');
    await page.evaluate(() => window.sessionNoteSave(null, false));
    await page.waitForTimeout(4500);
    const real = await page.evaluate(() => window.schedules.filter(s => s.memberId === 'PT-A' && s.status === 'completed' && !/^tmp-/.test(s.id)).map(s => String(s.id)));
    const server = env.call('getSchedules', token).find(s => real.indexOf(String(s.id)) !== -1);
    check(!!server && String(server.status).toLowerCase() === 'completed', 'server: the new session is completed');
    check(env.call('getMembers', token).find(m => m.id === 'PT-A').usedSessions === usedBefore + 1, 'server: one session taken from the quota');
    check(!!server && env.call('getSessionNote', token, server.id).dilatih === 'Squat, bench', 'server: the session note is saved on the real id');
    check(calls.indexOf('addSchedule') < calls.indexOf('completeSession') && calls.indexOf('completeSession') < calls.indexOf('saveSessionNote'), 'server got booking → selesai → catatan in tap order');
    check(!(await page.evaluate(() => window.schedules.some(s => /^tmp-/.test(s.id)))), 'no temporary id left on screen');
    check((await page.evaluate(() => window.selectedScheduleDetailId)) === (server && server.id), 'open session detail follows the real id');
    check(!(await page.locator('#modal-confirm, .confirm-modal').filter({ hasText: 'Gagal menyimpan' }).first().isVisible().catch(() => false)), 'no "Gagal menyimpan" pop-up');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);

  // ── Antrean simpan "buku catatan" (2026-11-20): pengguna web tidak melihat galat untuk gangguan sementara ──
  // Nomor pesanan (cid) hanya lewat jalur fetch → doPost, jadi bagian ini hanya untuk RPC_MODE=fetch.
  if (RPC_MODE === 'fetch') {
    if (mine('Antrean simpan · Google ramai, jawaban hilang, ditolak, tanpa sinyal, muat ulang', 30)) await (async () => {
      const env = seededEnv();
      const token = env.adminToken();
      const nSched = () => env.call('getSchedules', token).filter(s => s.memberId === 'PT-A').length;
      const tRows = () => (env.sheet('Tasks') ? Math.max(0, env.sheet('Tasks').getLastRow() - 1) : 0);   // data rows (the sheet appears with its header on the first task)
      const book = (page, time) => page.evaluate(t => {
        const d = new Date(Date.now() + 2 * 86400000);
        const ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        window.openBookingSheet({ date: ymd, time: t });
        const sel = document.getElementById('sch-member'); if (sel) sel.value = 'PT-A';
        document.getElementById('edit-sch-date').value = ymd; document.getElementById('edit-sch-time').value = t;
        document.getElementById('edit-sch-date').form.requestSubmit();
      }, time);
      const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token }, { touch: true });
      const popup = () => page.locator('#modal-confirm').isVisible();

      // 1. Google ramai sekali ("We're sorry…"): tanpa pop-up, booking tetap tampil, tersimpan sekali setelah dicoba lagi.
      let n = 0;
      env.__serverFault = fn => { if (fn === 'addSchedule' && ++n === 1) throw new Error("We're sorry, a server error occurred. Please wait a bit and try again."); };
      const s0 = nSched();
      await book(page, '10:00');
      await page.waitForTimeout(1500);
      check(!(await popup()), 'Google busy: no "Gagal menyimpan" pop-up');
      check(await page.evaluate(() => window.schedules.some(s => s.pending)), 'Google busy: the booking stays on screen');
      await page.waitForTimeout(6500);
      check(nSched() === s0 + 1, 'Google busy: saved once after the quiet retry');
      env.__serverFault = null;

      // 2. Server menyimpan lalu jawabannya hilang: kirim ulang dengan nomor yang sama → tetap satu baris.
      let late = 0;
      env.__serverLate = fn => fn === 'addSchedule' && ++late === 1;
      await book(page, '12:00');
      await page.waitForTimeout(7500);
      check(nSched() === s0 + 2, 'answer lost after the save: resend with the same number, still one new row');
      check(!(await page.evaluate(() => window.schedules.some(s => /^tmp-/.test(s.id)))), 'answer lost: temporary id replaced by the real one');
      check(!(await popup()), 'answer lost: no pop-up');
      env.__serverLate = null;

      // 3. Ditolak server: lencana, bukan pop-up; daftar menunjukkan alasannya; Buang membersihkan.
      env.__serverFault = fn => { if (fn === 'addTask') throw new Error('Judul terlalu panjang.'); };
      await page.evaluate(() => window.optimistic({ q: { mode: 'admin', fn: 'addTask', args: [{ memberId: 'PT-A', title: 'X', category: 'aktivitas' }] }, label: 'PR', ok: false }));
      await page.waitForTimeout(1200);
      check(!(await popup()), 'rejected: no pop-up');
      check(await page.isVisible('#sync-badge') && /Belum tersimpan/.test(await page.textContent('#sync-badge')), 'rejected: badge says "Belum tersimpan"');
      const chip = await page.locator('#sync-badge').boundingBox();
      check(!!chip && chip.height >= 44, 'badge is a 44 px touch target');
      check((await overflowX(page)) <= 0, 'phone: no sideways scroll with the badge');
      await page.click('#sync-badge');
      await page.waitForTimeout(500);
      check(await page.isVisible('#sheet-sync'), 'badge opens the list');
      check((await page.textContent('#sync-list')).includes('Judul terlalu panjang'), 'list shows the server reason');
      await page.locator('#sync-list button', { hasText: 'Buang' }).first().click();
      await page.waitForTimeout(500);
      check(!(await page.isVisible('#sync-badge')), 'Buang clears the badge');
      env.__serverFault = null;

      // 4. Tanpa sinyal: tetap di perangkat, terkirim sekali saat sinyal kembali.
      const t0 = tRows();
      await context.setOffline(true);
      await page.evaluate(() => { window.optimistic({ q: { mode: 'admin', fn: 'addTask', args: [{ memberId: 'PT-A', title: 'Jalan kaki 20 menit', category: 'aktivitas' }] }, label: 'PR', ok: false }); });   // tidak ditunggu: tanpa sinyal janji ini belum selesai
      await page.waitForTimeout(800);
      check(await page.isVisible('#sync-badge'), 'offline: badge shows the change waiting on this device');
      check(tRows() === t0, 'offline: nothing sent yet');
      await context.setOffline(false);
      await page.waitForTimeout(2500);
      check(tRows() === t0 + 1, 'back online: saved once');
      check(!(await page.isVisible('#sync-badge')), 'back online: badge hidden again');
      noErrors(errors);
      await context.close();

      // 5. Pesanan yang tertinggal (tab ditutup sebelum terkirim) dikirim saat aplikasi dibuka lagi.
      const sig = t => { let x = 5381; for (let i = 0; i < t.length; i++) x = ((x << 5) + x + t.charCodeAt(i)) | 0; return String(x); };
      const item = { id: 'creload-0001', mode: 'admin', fn: 'addTask', args: [{ memberId: 'PT-A', title: 'Dari antrean', category: 'aktivitas' }], sig: sig(token), label: 'PR', at: Date.now(), tries: 0, nextAt: 0, state: 'pending', err: '' };
      const t1 = tRows();
      const re = await openPage(browser, env, '/Index', [], { xnk_admin_token: token, xnk_sync: JSON.stringify([item]) }, { touch: true, wait: 3500 });
      check(tRows() === t1 + 1, 'reopen: a change left in the device queue is sent');
      await re.context.close();
      const re2 = await openPage(browser, env, '/Index', [], { xnk_admin_token: token, xnk_sync: JSON.stringify([Object.assign({}, item, { tries: 1 })]) }, { touch: true, wait: 3500 });
      check(tRows() === t1 + 1, 'reopen again with the same number: server replays, no second task');
      await re2.context.close();
    })().catch(sectionCrash);

    // Gelombang 2: simpanan panel coach yang dulu menunggu (spinner) sekarang langsung; server lambat 2 dtk membuktikannya.
    if (mine('Antrean simpan · panel coach langsung (hapus sesi, PR, pengingat, ditolak)', 17)) await (async () => {
      const env = seededEnv();
      const token = env.adminToken();
      const task = env.call('addTask', token, { memberId: 'PT-A', title: 'Jalan pagi', category: 'aktivitas' });
      const taskId = task.id || (task.task && task.task.id);
      const slow = { deleteSchedule: 2000, updateTask: 2000, setMemberMealReminder: 2000, deleteTask: 2000 };
      const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token }, { touch: true, delay: slow });
      const popup = () => page.locator('#modal-confirm').isVisible();
      const onServer = id => env.call('getSchedules', token).some(s => String(s.id) === id);

      // Hapus sesi: hilang dari layar seketika, server menyusul.
      await page.evaluate(() => window.openScheduleDetail('SCH-A1'));
      await page.waitForTimeout(400);
      await page.evaluate(() => window.deleteScheduleFromDetail());
      await page.click('#btn-confirm-modal-yes');
      await page.waitForTimeout(300);
      check(!(await page.evaluate(() => window.schedules.some(s => s.id === 'SCH-A1'))), 'delete session: gone from the screen at once');
      check(onServer('SCH-A1'), 'delete session: server not reached yet (slow server)');
      await page.waitForTimeout(2600);
      check(!onServer('SCH-A1'), 'delete session: removed on the server');
      check(!(await popup()), 'delete session: no pop-up');

      // PR selesai di halaman klien: centang langsung, tersimpan sesudahnya.
      await page.evaluate(() => window.openProfile('PT-A'));
      await page.waitForTimeout(1500);
      await page.evaluate(() => window.loadMemberTasks('PT-A', true));
      await page.waitForTimeout(600);
      await page.evaluate(id => window.toggleTaskDone(id, 'PT-A'), taskId);
      await page.waitForTimeout(200);
      check((await page.evaluate(id => { const c = window.memberTasks['PT-A']; const t = c && c.list.find(x => String(x.id) === String(id)); return t && t.status; }, taskId)) === 'done', 'task done: ticked at once');
      await page.waitForTimeout(2600);
      check(env.call('getTasksForMember', token, 'PT-A').some(t => String(t.id) === String(taskId) && t.status === 'done'), 'task done: saved on the server');

      // Pengingat makan: tombol langsung berubah.
      await page.evaluate(() => window.toggleMealReminder('PT-A', { checked: false, isConnected: false }));
      check((await page.evaluate(() => window.members.find(m => m.id === 'PT-A').mealReminder)) === false, 'meal reminder: switched at once');
      await page.waitForTimeout(2600);
      check(env.call('getMembers', token).find(m => m.id === 'PT-A').mealReminder === false, 'meal reminder: saved on the server');

      // Ditolak server: PR kembali, lencana, tanpa pop-up.
      env.__serverFault = fn => { if (fn === 'deleteTask') throw new Error('PR ini sedang dipakai.'); };
      await page.evaluate(id => window.deleteTaskItem(id, 'PT-A'), taskId);
      await page.click('#btn-confirm-modal-yes');
      await page.waitForTimeout(300);
      check(!(await page.evaluate(id => window.memberTasks['PT-A'].list.some(x => String(x.id) === String(id)), taskId)), 'delete task: gone at once');
      await page.waitForTimeout(2600);
      check(await page.evaluate(id => window.memberTasks['PT-A'].list.some(x => String(x.id) === String(id)), taskId), 'delete task refused: task comes back');
      check(await page.isVisible('#sync-badge') && /Belum tersimpan/.test(await page.textContent('#sync-badge')), 'delete task refused: badge, not a pop-up');
      check(!(await popup()), 'delete task refused: no pop-up');
      env.__serverFault = null;
      noErrors(errors);
      await context.close();
    })().catch(sectionCrash);

    if (mine('Antrean simpan · panel coach langsung (perpanjangan, saklar Pengaturan, kalimat tenang)', 9)) await (async () => {
      const env = seededEnv();
      const token = env.adminToken();
      const req = env.call('requestRenewal', env.memberToken(KEY_A), 'P1');
      const rid = req.id || (req.request && req.request.id);
      const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token }, { touch: true, wait: 2500, delay: { decideRenewal: 2000, updateAppSettings: 2000 } });
      const status = () => { const sh = env.sheet('RenewalRequests'); return sh ? sh.getDataRange().getValues().filter(r => String(r[0]) === String(rid)).map(r => r.join('|')).join('') : ''; };
      check(await page.evaluate(id => (window.renewals || []).some(r => r.id === id), rid), 'renewal card on the dashboard');
      await page.evaluate(id => window.renewalDecide(id, false), rid);
      await page.click('#btn-confirm-modal-yes');
      await page.waitForTimeout(300);
      check(!(await page.evaluate(id => (window.renewals || []).some(r => r.id === id), rid)), 'renewal decided: card gone at once');
      check(!/ditolak/.test(status()), 'renewal decided: server not reached yet (slow server)');
      await page.waitForTimeout(2800);
      check(/ditolak/.test(status()), 'renewal decided: saved on the server');

      await page.evaluate(() => window.setFeedback({ checked: false, isConnected: false }));
      check(env.props.FEEDBACK_ENABLED !== 'false', 'settings switch: server not reached yet');
      await page.waitForTimeout(2600);
      check(env.props.FEEDBACK_ENABLED === 'false', 'settings switch: saved on the server');
      check(!(await page.locator('#modal-confirm').isVisible()), 'no pop-up');

      const calm = await page.evaluate(() => [window.waitErr(new Error("We're sorry, a server error occurred."), 'Gagal: '), window.waitErr(new Error('Nomor sudah terdaftar.'), 'Gagal: ')]);
      check(calm[0] === 'Belum tersambung. Coba lagi sebentar.', 'waiting saves: Google hiccup gets the calm sentence');
      check(calm[1] === 'Gagal: Nomor sudah terdaftar.', 'waiting saves: a real refusal keeps its reason');
      noErrors(errors);
      await context.close();
    })().catch(sectionCrash);

    // Gelombang 3: portal klien.
    if (mine('Antrean simpan · portal klien langsung (perpanjang, PR, latihan & makan di lencana)', 11)) await (async () => {
      const env = seededEnv();
      const admin = env.adminToken();
      const task = env.call('addTask', admin, { memberId: 'PT-A', title: 'Minum air 2 liter', category: 'lain' });
      const taskId = task.id || (task.task && task.task.id);
      const { page, context, errors } = await openPage(browser, env, '/Index?view=public&k=' + KEY_A, [], null, { wait: 1500, delay: { requestRenewal: 2000, completeMyTask: 2000 } });
      const renewRows = () => { const sh = env.sheet('RenewalRequests'); return sh ? sh.getLastRow() - 1 : 0; };

      // Minta perpanjang: "Menunggu konfirmasi" sekarang, satu baris di server, salinan perangkat ikut.
      const r0 = renewRows();
      await page.evaluate(() => { window.openRenewSheet(); });
      await page.waitForTimeout(500);
      await page.evaluate(() => window.renewGo());
      await page.waitForTimeout(300);
      check((await page.evaluate(() => window.myRenewal && window.myRenewal.status)) === 'menunggu', 'renewal: waiting state at once');
      check(renewRows() === r0, 'renewal: server not reached yet (slow server)');
      check((await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('xnk_portal_cache')).more.renewal.status; } catch (e) { return ''; } })) === 'menunggu', 'renewal: device copy updated at once');
      await page.waitForTimeout(2600);
      check(renewRows() === r0 + 1, 'renewal: exactly one request on the server');

      // PR selesai: tercentang sekarang, tersimpan sesudahnya.
      await page.evaluate(() => window.loadMyTasks(true));
      await page.waitForTimeout(800);
      await page.evaluate(id => { window.taskDoneId = id; const n = document.getElementById('task-done-note'); if (n) n.value = ''; window.submitTaskDone({ preventDefault() {} }); }, taskId);
      await page.waitForTimeout(200);
      check((await page.evaluate(id => { const t = window.myTasks.list.find(x => String(x.id) === String(id)); return t && t.status; }, taskId)) === 'done', 'task done: ticked at once');
      await page.waitForTimeout(2600);
      check(env.call('getTasksForMember', admin, 'PT-A').some(t => String(t.id) === String(taskId) && t.status === 'done'), 'task done: saved on the server');

      // Latihan dan makan yang ditolak server muncul di lencana yang sama (antreannya sendiri tidak diubah).
      await page.evaluate(() => {
        const t = localStorage.getItem('xnk_member_token') || '';
        let x = 5381; for (let i = 0; i < t.length; i++) x = ((x << 5) + x + t.charCodeAt(i)) | 0;
        const sc = 'm:' + String(x);
        localStorage.setItem('xnk_wl_queue', JSON.stringify([{ id: 'wq-test-1', scope: sc, mode: 'client', date: '2026-11-19', hari: 'Hari A', entries: [], at: Date.now(), tries: 1, err: 'Tanggal latihan tidak valid.', retry: false }]));
        localStorage.setItem('xnk_food_failed', JSON.stringify([{ kind: 'fq', id: 'fq-test-1', scope: sc, label: 'Nasi putih · 2026-11-19', err: 'Porsi tidak valid.', at: Date.now() }]));
        window.syncPaint();
      });
      check(await page.isVisible('#sync-badge') && /Belum tersimpan/.test(await page.textContent('#sync-badge')), 'refused workout / food: badge shows');
      await page.click('#sync-badge');
      await page.waitForTimeout(500);
      const list = await page.textContent('#sync-list');
      check(/Hari A/.test(list) && /Tanggal latihan tidak valid/.test(list), 'badge list: refused workout with its reason');
      check(/Nasi putih/.test(list) && /Porsi tidak valid/.test(list), 'badge list: refused food entry with its reason');
      await page.evaluate(() => { window.syncWlDrop('wq-test-1'); window.syncFqDrop('fq-test-1'); });
      await page.waitForTimeout(300);
      check(!(await page.isVisible('#sync-badge')), 'Buang / Tutup clears the badge');
      check(!(await page.locator('#modal-confirm').isVisible()), 'no pop-up');
      noErrors(errors);
      await context.close();
    })().catch(sectionCrash);

    // 6. Portal: memuat gagal (Google kehabisan kuota) dengan salinan di perangkat → jadwal tetap tampil, salinan tidak dikosongkan.
    if (mine('Antrean simpan · portal tidak mengosongkan salinan saat gagal memuat', 7)) await (async () => {
      const env = seededEnv();
      const first = await openPage(browser, env, '/Index?view=public&k=' + KEY_A, []);
      await first.page.waitForTimeout(1500);
      const st = await first.page.evaluate(() => ({ t: localStorage.getItem('xnk_member_token'), c: localStorage.getItem('xnk_portal_cache') }));
      await first.context.close();
      const nBefore = JSON.parse(st.c || '{}').schedules ? JSON.parse(st.c).schedules.length : 0;
      check(nBefore > 0, 'portal copy holds own sessions');
      env.__serverFault = fn => { if (fn === 'getPortalBootstrap') throw new Error('Service invoked too many times for one day: urlfetch.'); };
      const p = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: st.t, xnk_portal_cache: st.c }, { wait: 2000 });
      check((await p.page.evaluate(() => window.schedules.length)) === nBefore, 'failed load: sessions still on screen');
      const after = await p.page.evaluate(() => { try { return JSON.parse(localStorage.getItem('xnk_portal_cache')).schedules.length; } catch (e) { return -1; } });
      check(after === nBefore, 'failed load: device copy not emptied');
      check(await p.page.isVisible('#sync-badge') && /Data/.test(await p.page.textContent('#sync-badge')), 'failed load: badge shows the copy time');
      noErrors(p.errors);
      await p.context.close();
    })().catch(sectionCrash);
  }

  // ── T-3180: paket coach turun — pita, pilih klien yang tetap aktif, klien ditahan ──────────
  for (const vp of [MOBILE, DESKTOP]) if (mine('Pilih klien (paket turun) · ' + vp.width, 6)) await (async () => {
    const env = seededEnv(), adminTok = env.adminToken();
    env.props.HUB_SECRET = 'h'.repeat(40);
    for (const [id, name, n] of [['PT-D', 'Dodi', '4'], ['PT-E', 'Eka', '5']]) env.sheet('MemberData').rows.push([id, name, '628' + n.repeat(10), '', '1/1/2026', '', 'P1', 'Regular 8', 8, 1, '', '', '1/1/2026', n.repeat(32)]);
    env.props.XNK_PLAN = JSON.stringify({ tier: 'pro', trialUntil: new Date(Date.now() + 7 * 3600000 - 86400000).toISOString().slice(0, 10), after: 'free' });
    const calls = [];
    const { page, context, errors } = await openPage(browser, env, '/Index', calls, { xnk_admin_token: adminTok }, { viewport: vp, wait: 2500 });
    check(/Pilih 3 klien/.test(await page.textContent('#pb-band')) && await visible(page, '#pb-pay'), vp.width + ': the line on the dashboard asks for 3 clients');
    await page.click('#pb-pay');
    await page.waitForTimeout(500);
    const on = () => page.locator('#sheet-pk .pk-row[aria-pressed="true"]').evaluateAll(els => els.map(e => e.getAttribute('data-pk')));
    const first = await on();
    check(await page.locator('#sheet-pk .pk-row').count() === 5 && first.length === 3, vp.width + ': five clients, three already ticked');
    const off = await page.locator('#sheet-pk .pk-row[aria-pressed="false"]').first().getAttribute('data-pk');
    await page.click('#sheet-pk [data-pk="' + off + '"]');
    check((await on()).length === 3, vp.width + ': a fourth client is refused');
    await page.click('#sheet-pk [data-pk="' + first[0] + '"]');
    check(await page.isDisabled('#pk-save'), vp.width + ': two ticked = Simpan is off');
    await page.click('#sheet-pk [data-pk="' + off + '"]');
    const fit = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('#sheet-pk button')].filter(e => e.getBoundingClientRect().height < 43.5).length }));
    check(fit.wide <= 1 && !fit.small, vp.width + ': no sideways scroll, buttons at least 44 px');
    await page.click('#pk-save');
    await page.waitForTimeout(400);
    await page.click('#btn-confirm-modal-yes');
    await page.waitForTimeout(1500);
    const held = env.sheet('ClientHolds').rows.slice(1).filter(r => r[2] === 'paket').map(r => r[1]);
    check(held.length === 2 && held.includes(first[0]) && !held.includes(off), vp.width + ': the server holds the two clients not picked');
    check(!(await visible(page, '#pb-pay')) || !/Pilih/.test(await page.textContent('#pb-band')), vp.width + ': the line no longer asks');
    await page.evaluate(id => window.openProfile(id), first[0]);
    await page.waitForTimeout(700);
    check(await visible(page, '.hold-band[data-hold="paket"]'), vp.width + ': the client page says Ditahan');
    const n = calls.length;
    await page.evaluate(id => window.openRenewMember(id), first[0]);
    await page.waitForTimeout(300);
    check(!(await visible(page, '#modal-add-member')) && calls.length === n, vp.width + ': renewing a held client is stopped');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);

  // ── T-3180 (D77): ajak coach — baris di Coach → Profil, lembar bagikan, tanpa janji bila tidak ada hadiah ──────────
  if (mine('Ajak coach', 2)) await (async () => {
    const env = seededEnv(), adminTok = env.adminToken();
    const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: MOBILE, wait: 1500 });
    await page.evaluate(() => { window.navigate('coaches'); window.coachTab('coach'); });
    check(!(await page.$('#coach-invite')), 'no answer from XNK HQ = no row');
    const show = v => page.evaluate(x => { window.hqInvite = x; window.updateCoachUI(); }, Object.assign({ link: 'https://xnkcoach.id/daftar?ajak=budi', invited: 2, paid: 1, free: 1 }, v));
    await show({ reward: '' });
    check(!/gratis/.test(await page.textContent('#coach-invite')), 'lifetime coach: no free month promised');
    await show({ reward: 'pro' });
    check(/1 bulan Pro gratis/.test(await page.textContent('#coach-invite')), 'coach without a paid plan: a month of Pro');
    await page.click('#coach-invite');
    await page.waitForTimeout(400);
    const s = await page.evaluate(() => ({ t: document.getElementById('cpm-body').textContent, wide: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('#cpm-body button, #cpm-body a')].filter(e => e.getBoundingClientRect().height < 43.5).length }));
    check(/2Diajak1Bayar1Bulan gratis/.test(s.t) && /daftar\?ajak=budi/.test(s.t), 'sheet: counts and the coach\'s own link');
    check(s.wide <= 1 && !s.small, 'sheet: no sideways scroll, rows at least 44 px');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);

  // ── T-3501: halaman klien — lima tab × tujuh lebar × dua tema, semua grafik terlihat ──────────
  if (mine('Halaman klien (T-3501): lebar, tema, kontras', 65)) await (async () => {
    const audit = ()=>{
    const body=document.getElementById('detail-body'),pane=[...body.querySelectorAll('[data-cppane]')].find(x=>!x.classList.contains('hide'));
    const out=[];const seen=new Set();const add=m=>{if(!seen.has(m)){seen.add(m);out.push(m)}};
    if(body.scrollWidth-body.clientWidth>1)add('sideways scroll '+(body.scrollWidth-body.clientWidth));
    const rgb=c=>{const d=document.createElement('canvas');d.width=d.height=1;const g=d.getContext('2d',{willReadFrequently:true});g.fillStyle=c;g.fillRect(0,0,1,1);return g.getImageData(0,0,1,1).data};
    const lum=c=>[0,1,2].map(i=>c[i]/255).map(x=>x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);
    const bgOf=e=>{for(;e;e=e.parentElement){const c=rgb(getComputedStyle(e).backgroundColor);if(c[3]>200)return c}return rgb(getComputedStyle(document.body).backgroundColor)};
    for(const el of body.querySelector('.cp').querySelectorAll('*')){
     if(el.closest('.hide,svg,.week-x i,.avatar')||!el.getClientRects().length)continue;
     const tx=[...el.childNodes].filter(n=>n.nodeType===3&&n.textContent.trim()).map(n=>n.textContent.trim()).join(' ');if(!tx)continue;
     const cs=getComputedStyle(el),rc=el.getBoundingClientRect();if(rc.width<2)continue;
     const card=el.closest('.card,.card-ink,.px-tile,details.fold');
     if(card&&!el.closest('.truncate,.fold-m')){const c=card.getBoundingClientRect();if(rc.right>c.right+1||rc.left<c.left-1)add('outside card: '+tx.slice(0,30))}
     if(parseFloat(cs.fontSize)<12.9)add('small '+cs.fontSize+' '+el.className+': '+tx.slice(0,20));
     const f=rgb(cs.color),g=bgOf(el),x=lum(f),y=lum(g),ratio=(Math.max(x,y)+.05)/(Math.min(x,y)+.05);
     if(ratio<4.5)add('contrast '+ratio.toFixed(1)+' '+el.tagName+'.'+el.className+': '+tx.slice(0,20));
    }
    const cols=[...pane.children].filter(c=>c.getClientRects().length&&c.getBoundingClientRect().height>0);
    if(getComputedStyle(pane).display==='grid'){const by={};cols.forEach(c=>{const r=c.getBoundingClientRect(),k=Math.round(r.left);if(r.width<pane.getBoundingClientRect().width*.7)by[k]=(by[k]||0)+r.height});const v=Object.values(by);if(v.length===2&&Math.min(...v)/Math.max(...v)<.4)add('unbalanced '+v.map(Math.round))}
    return {h:body.scrollHeight,out};
   };
    const env = richEnv(), adminTok = env.adminToken();
    env.call('saveMyProgramProfile', env.memberToken(KEY_A), { level: 'pemula-banget', hari: 3, durasi: 45, tujuan: 'fatloss', fokus: [] });
    env.call('saveMemberProgram', adminTok, 'PT-A', '# Hari A\nSquat | 3x10\nPlank | 3x30 detik\n\n# Hari B\nBench press | 4x8');
    [[-40, 0], [0, 1]].forEach(([d, k]) => env.call('saveMemberMeasurement', adminTok, 'PT-A', { tanggal: new Date(Date.now() + 7 * 3600000 + d * 86400000).toISOString().slice(0, 10), berat: 78 - 4 * k, pinggang: 90 - 5 * k, perut: 94 - 6 * k, pinggul: 102 - 3 * k, dada: 94 - 2 * k, lenganKanan: 29 + 2 * k, lenganKiri: 28.5 + 2 * k, pahaKanan: 57 - 2 * k, pahaKiri: 56.5 - k }));
    for (const [w, ht] of [[390, 844], [600, 800], [716, 767], [900, 800], [1200, 800], [1366, 768], [1920, 1080]]) {
      for (const scheme of ['light', 'dark']) {
        const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: adminTok }, { viewport: { width: w, height: ht }, colorScheme: scheme, reducedMotion: 'reduce', wait: 1500 });
        await page.evaluate(() => window.navigate('clients'));
        await page.evaluate(() => window.openProfile('PT-A'));
        await page.waitForTimeout(1200);
        // Pemilik 23 Des: level, tujuan, hari dan durasi di tab Latihan = ubin, bukan satu kalimat yang pecah baris.
        const prof = await page.evaluate(async () => {
          window.cpTab('latihan'); await new Promise(r => setTimeout(r, 200));
          const sec = document.querySelector('#profile-program-wrap .cp-sec'), t = Array.from(document.querySelectorAll('.cp-prof .mtile'));
          return { n: t.length, wide: t.length > 0 && t[0].parentElement.clientWidth >= 500, rows: new Set(t.map(x => x.offsetTop)).size, one: t.every(x => { const v = x.querySelector('.v'); return v.scrollWidth <= v.clientWidth && v.offsetHeight < 30; }), head: sec.scrollWidth <= sec.clientWidth };
        });
        check(prof.n === 4 && prof.rows === (prof.wide ? 1 : 2) && prof.one && prof.head, 'client page Latihan ' + w + ' ' + scheme + ': level, goal, days and minutes are four one-line tiles (' + JSON.stringify(prof) + ')');
        // Pemilik 23 Des: grafik tidak boleh hilang dari halaman klien.
        const g = await page.evaluate(async () => {
          const see = s => { const e = document.querySelector('#detail-body ' + s); return !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().height > 8; }, out = {}, pts = s => (document.querySelector(s).getAttribute('points') || '').split(' ').length;
          window.cpTab('progres'); await new Promise(r => setTimeout(r, 200));
          Object.assign(out, { radar: see('.cp-rd'), tiles: see('.mtile'), axes: pts('.cp-rd .rd-b') === 8 && pts('.cp-rd .rd-r') === 8 });
          const sv = document.querySelector('.cp-rd').getBoundingClientRect(); out.labels = Array.from(document.querySelectorAll('.cp-rd text')).every(x => { const r = x.getBoundingClientRect(); return r.left >= sv.left - 1 && r.right <= sv.right + 1 && r.top >= sv.top - 1 && r.bottom <= sv.bottom + 1; });
          const tip = document.querySelector('#cp-radar .help-btn'), tr = tip.getBoundingClientRect(), txt = document.getElementById('cp-rd-tip'); out.help = tr.width >= 44 && tr.height >= 44 && txt.hidden; tip.click(); out.helpOpen = !txt.hidden && /ANSUR II/.test(txt.textContent); tip.click();
          window.cpPgSeg('ukuran'); await new Promise(r => setTimeout(r, 200)); out.chart = see('.pg-chart');
          // Pemilik 24 Des: Lingkar & simetri = kartu kiri | kanan dengan angka besar yang sejajar, ukuran tunggal selebar halaman.
          window.setInsRange('all');
          { const R = e => e.getBoundingClientRect(), sy = document.querySelector('#cp-ins-measures .sy'), nums = Array.from(sy.querySelectorAll('.sy-c:not(.sy-one) .sy-n'));
            out.simetri = nums.length === 2 && nums.every(n => { const b = Array.from(n.querySelectorAll('b')); return b.length === 2 && Math.abs(R(b[0]).top - R(b[1]).top) <= 1 && b.every(x => parseFloat(getComputedStyle(x).fontSize) >= 28 && x.scrollWidth <= x.clientWidth); }) && Math.abs(R(sy.querySelector('.sy-one')).width - R(sy).width) <= 1 &&
              Array.from(sy.querySelectorAll('.sy-c:not(.sy-one)')).every(c => { const b = Array.from(c.querySelectorAll('.sy-n b')).map(x => parseFloat(x.textContent.replace(',', '.'))), t = R(c.querySelector('.sy-b')), i = R(c.querySelector('.sy-b i')), off = (i.left + i.right) / 2 - (t.left + t.right) / 2; return Math.sign(b[1] - b[0]) * off >= 0 && (b[0] === b[1] || Math.abs(off) >= 1); }); }
          window.setInsRange('w4');
          window.cpPgSeg('ringkasan');
          window.cpTab('latihan'); await new Promise(r => setTimeout(r, 200));
          out.latihan = see('[data-cppane="latihan"] .cp-day');
          return out;
        });
        check(Object.values(g).every(Boolean), w + ' px ' + scheme + ': the graphics of the original page are there, eight-axis body radar with its labels inside ' + JSON.stringify(g));
        const bad = [];
        for (const tab of ['ringkasan', 'progres', 'latihan', 'gizi', 'data']) {
          await page.evaluate(t => { window.cpTab(t); document.querySelectorAll('#detail-body details').forEach(d => { d.open = true; }); }, tab);
          await page.waitForTimeout(150);
          (await page.evaluate(audit)).out.forEach(x => bad.push(tab + ': ' + x));
        }
        check(!bad.length, w + ' px ' + scheme + ': no sideways scroll, no text outside its card, text >= 13 px and >= 4.5:1, columns balanced ' + bad.slice(0, 6).join(' | '));
        noErrors(errors);
        await context.close();
      }
    }
  })().catch(sectionCrash);

  // ── Tema manual ───────────────────────────────────────────────────────────
  if (mine('Tema manual', 2)) await (async () => {
    const env = seededEnv();
    const token = env.adminToken();
    const { page, context } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token }, { viewport: DESKTOP, colorScheme: 'dark' });
    await page.evaluate(() => window.setTheme('light'));
    check((await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'light', 'switch to light while the device is dark');
    check((await page.evaluate(() => localStorage.getItem('xnk_theme'))) === 'light', 'theme choice saved on the device');
    await context.close();
    const again = await openPage(browser, env, '/Index', [], { xnk_admin_token: token, xnk_theme: 'light' }, { viewport: DESKTOP, colorScheme: 'dark', wait: 100 });
    check((await again.page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'light', 'saved theme applied before the page draws');
    await again.context.close();
  })().catch(sectionCrash);

  // ── Portal klien ──────────────────────────────────────────────────────────
  if (mine('Portal klien · HP', 152)) await (async () => {
    const env = richEnv();
    const calls = [];
    const { page, context, errors, navigations } = await openPage(browser, env, '/Index?view=public', calls);
    const adminCalls = ['getAdminBootstrap', 'getAdminExtras', 'getAdminMore', 'getMembers', 'getSchedules', 'getMemberTransactionLog', 'getPackageTrendStats', 'getRevenueSummary', 'checkAdminSession'];
    check(!calls.some(c => adminCalls.includes(c)), 'no admin functions called: ' + calls.join(','));
    check(!(await visible(page, '#admin-login')), 'admin PIN screen never appears in the client portal');
    check((await page.evaluate(() => window.members.length)) === 0, 'no client list in the browser');
    const leaked = await page.evaluate(() => JSON.stringify(window.schedules));
    check(!leaked.includes('Ani') && !leaked.includes('Rahasia') && !leaked.includes('62811'), 'public calendar data has no names, notes or phone numbers');
    check(calls.filter(c => c === 'getPortalBootstrap').length === 1 && !calls.includes('getPublicSchedules'), 'portal opens with one server call: ' + calls.join(','));
    check(await visible(page, '#login-phone'), 'login page asks for the WhatsApp number');
    await shot(page, 'portal-mobile-login');

    await page.fill('#login-phone', '89999999999');
    await page.click('#login-submit-btn');
    await page.waitForTimeout(600);
    check((await page.textContent('#member-link-message')).includes('tidak ditemukan'), 'unknown number → "Nomor WhatsApp tidak ditemukan"');
    await page.evaluate(() => window.closeModal && window.closeModal());   // the unknown-number prompt leaves a backdrop
    await page.waitForTimeout(500);
    await page.fill('#login-phone', '81111111111');
    await page.click('#login-submit-btn');
    await page.waitForTimeout(1400);
    check((await page.evaluate(() => window.publicLoggedMember && window.publicLoggedMember.id)) === 'PT-A', 'registered WhatsApp number logs the client in');
    check((await page.evaluate(() => window.currentView)) === 'public-dashboard' && (await page.textContent('#page-title')).trim() === 'Hari ini', 'opens "Hari ini"');
    await page.evaluate(() => window.navigate('public-more'));
    await page.waitForTimeout(400);
    check((await page.textContent('#pub-dash-name')).includes('Ani') && await visible(page, '#pub-athlete'), 'the Saya tab shows the client\'s own name on the athlete card');
    await page.evaluate(() => window.navigate('public-dashboard'));
    await page.waitForTimeout(400);
    check((await page.evaluate(() => window.members.length)) === 0, 'still no client list in the browser after login');
    const own = await page.evaluate(() => window.schedules.find(s => s.id === 'SCH-A1'));
    check(own && own.notes === 'Rahasia Ani', 'own bookings include their details');
    check(((await page.textContent('#pub-next-countdown')) || '').trim().length > 0, 'next-session countdown is filled');
    await page.evaluate(() => window.navigate('public-progress'));
    await page.waitForTimeout(500);
    check((await page.textContent('#pub-consistency-score')).includes('%'), 'consistency insight shown on the Progres tab');
    await page.evaluate(() => window.navigate('public-dashboard'));
    await page.waitForTimeout(400);
    await shot(page, 'portal-mobile-home');
    await idleCheck(page, 'portal');
    await animCheck(page, 'portal Hari ini');
    await page.evaluate(() => window.navigate('public-share'));
    await page.waitForTimeout(1200);
    await animCheck(page, 'portal Kartu saya');
    await page.evaluate(() => window.navigate('public-dashboard'));
    await page.waitForTimeout(400);


    // ── Streak, badge dan perayaan (Fase D2) ───────────────────────────────────
    check(await visible(page, '#sheet-badge'), 'portal: a newly earned badge is celebrated when the client opens the home screen');
    check((await page.textContent('#pg-badge-list')).includes('10 sesi'), 'portal: the celebration names the badge (10 sesi)');
    check((await page.locator('#sheet-badge .confetti i').count()) === 16, 'portal: the celebration has confetti');
    check((env.memberRow('PT-A')[16] || '').includes('sesi-10'), 'portal: the badge is marked as seen right away, so it is celebrated only once');
    const shareBad = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-badge .btn')).map(e => e.getBoundingClientRect()).filter(r => r.height < 43.5).length);
    check(shareBad === 0, 'portal: celebration buttons are at least 44 px');
    await page.click('#pg-badge-share');
    await page.waitForTimeout(300);
    const shared = await page.evaluate(() => window.__opened.map(w => w.location.href).pop() || '');
    check(shared === '' && await visible(page, '#sheet-share') && (await page.textContent('#share-title')).includes('badge'), 'portal: "Bagikan" on the celebration opens the badge share card');
    // Editor kartu (Phase T2): pratinjau besar, tab, geser ganti kartu, set; desktop dua kolom.
    await page.waitForFunction(() => { const i = document.getElementById('share-img'); return i && i.naturalWidth > 0; }, null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    const shBox = await page.evaluate(() => { const r = document.getElementById('share-box').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.height / innerHeight * 100)]; });
    check(shBox[2] >= 60 && Math.abs(shBox[1] / shBox[0] - 1920 / 1080) < 0.03, 'share editor (phone): the preview is the main area (' + shBox[0] + 'x' + shBox[1] + ', ' + shBox[2] + '% of the height) with the card ratio');
    check((await page.locator('#share-tabs .sh-tool').allTextContents()).map(t => t.trim()).join(',') === 'Kartu,Gaya,Ukuran,Isi,Privasi,Lainnya' && !(await page.locator('#share-body .sh-pane').count()), 'share editor (phone): five main tools plus Lainnya, no panel until a tool is tapped');
    await page.click('#share-tabs [data-tool="privasi"]');
    await page.waitForTimeout(200);
    check(await visible(page, '#share-body [data-pane="privasi"]') && (await page.textContent('#share-body')).includes('tidak diunggah'), 'share editor: Privasi gathers the privacy controls');
    await page.click('#share-tabs [data-tool="lainnya"]');
    await page.waitForTimeout(200);
    check((await page.locator('#share-body .sh-more .sh-tool').count()) === 4, 'share editor: Lainnya holds Template, Tata letak, Teks and Ekspor');
    await page.click('#share-body .sh-more [data-tool="teks"]');
    await page.waitForTimeout(200);
    check(await visible(page, '#share-body [data-pane="teks"]') && (await page.getAttribute('#share-tabs [data-tool="lainnya"]', 'aria-selected')) === 'true', 'share editor: a tool from Lainnya opens and keeps Lainnya lit');
    await page.click('#share-tabs [data-tool="lainnya"]');
    await page.waitForTimeout(200);
    if (await page.locator('#share-body .sh-pane').count()) { await page.click('#share-tabs [data-tool="lainnya"]'); await page.waitForTimeout(200); }
    check((await overflowX(page)) <= 0, 'share editor (phone): no sideways scroll');
    await page.click('#share-tabs [data-tool="kartu"]');
    await page.waitForTimeout(200);
    const kindsN = await page.locator('#share-body .sh-kind').count();
    check(kindsN >= 5, 'share editor: the client can pick from ' + kindsN + ' cards');
    const withPanel = await page.evaluate(() => Math.round(document.getElementById('share-box').getBoundingClientRect().height / innerHeight * 100));
    check(withPanel >= 40, 'share editor (phone): with a tool open the preview still has ' + withPanel + '% of the height');
    await page.click('#share-tabs [data-tool="kartu"]');
    await page.waitForTimeout(200);
    check(!(await page.locator('#share-body .sh-pane').count()), 'share editor (phone): tapping the tool again closes its panel');
    const t0 = await page.textContent('#share-title');
    const bb = await page.locator('#share-box').boundingBox();
    await page.mouse.move(bb.x + bb.width * 0.8, bb.y + bb.height / 2); await page.mouse.down(); await page.mouse.move(bb.x + bb.width * 0.2, bb.y + bb.height / 2, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(300);
    check((await page.textContent('#share-title')) !== t0, 'share editor: swiping the preview changes the card (' + t0 + ' → ' + (await page.textContent('#share-title')) + ')');
    await page.click('#share-tabs [data-tool="gaya"]');
    check(await visible(page, '#share-body [data-pane="gaya"]') && !(await page.locator('#share-body [data-pane="kartu"]').count()), 'share editor (phone): a tool shows only its own controls');
    const smallTargets = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-share .chip, #sheet-share .sh-tool, #share-foot .btn')).filter(e => e.offsetParent).map(e => e.getBoundingClientRect()).filter(r => r.height < 39.5).length);
    check(smallTargets === 0, 'share editor (phone): chips, tools and buttons are touch-sized');
    await page.click('#share-body [data-pane="gaya"] .chip:has-text("Gelap")');
    await page.waitForTimeout(300);
    // Fase T3: Efek in Gaya; Animasi, Durasi and "Putar pratinjau" in Ekspor (under Lainnya on phones, no new top-level tool).
    check((await page.locator('#share-body [data-pane="gaya"] .chip:has-text("Grain + cahaya")').count()) === 1, 'share editor: dark card offers the grain + light effect');
    check((await page.locator('#share-tabs .sh-tool').count()) === 6, 'share editor (phone): still five main tools + Lainnya');
    await page.click('#share-tabs [data-tool="lainnya"]');
    await page.waitForTimeout(200);
    await page.click('#share-body .sh-more [data-tool="ekspor"]');
    await page.waitForTimeout(200);
    check(!(await page.locator('#share-body .chip:has-text("Kinetic")').count()), 'share editor: animation options stay hidden for images');
    if (await page.locator('#share-body .sh-seg button:has-text("Video")').count()) {
      await page.click('#share-body .sh-seg button:has-text("Video")');
      await page.waitForTimeout(200);
      check((await page.locator('#share-body .chip:has-text("Kinetic")').count()) === 1 && (await page.locator('#share-body .chip:has-text("15 dtk")').count()) === 1, 'share editor (video): Animasi Minimal/Kinetic and Durasi 6/10/15 dtk');
      await page.click('#share-body .chip:has-text("Kinetic")');
      await page.waitForTimeout(200);
      await shot(page, 'portal-mobile-share-ekspor');
      check((await overflowX(page)) <= 0, 'share editor (phone, Ekspor): no sideways scroll');
      await page.click('#share-play');
      await page.waitForTimeout(700);
      check((await page.locator('#share-box canvas.sh-anim').count()) === 1, 'share editor (video): "Putar pratinjau" plays the animation in the preview');
      await page.click('#share-play');
      await page.waitForTimeout(200);
      check(!(await page.locator('#share-box canvas.sh-anim').count()), 'share editor (video): a second tap stops it');
      await page.click('#share-body .chip:has-text("Minimal")');
      await page.click('#share-body .sh-seg button:has-text("Gambar")');
      await page.waitForTimeout(200);
    }
    await page.click('#share-tabs [data-tool="gaya"]');
    await page.waitForTimeout(300);
    await page.click('#share-foot .sh-add:visible');
    await page.waitForTimeout(400);
    check((await page.locator('#share-foot .sh-thumb').count()) === 1, 'share editor: "+ Set" adds the card to the multi-card tray');
    await shot(page, 'portal-mobile-share-editor');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(400);
    const cols = await page.evaluate(() => { const a = document.querySelector('#sheet-share .sh-stage').getBoundingClientRect(), b = document.querySelector('#sheet-share .sh-side').getBoundingClientRect(); return [Math.round(a.width), Math.round(b.width), Math.round(a.top), Math.round(b.top), document.querySelectorAll('#share-body .sh-pane').length]; });
    check(cols[0] > cols[1] * 2 && Math.abs(cols[2] - cols[3]) < 4 && cols[4] === 1, 'share editor (desktop): a large preview and a slim tool column on the right ' + JSON.stringify(cols));
    await shot(page, 'portal-desktop-share-editor');
    await page.setViewportSize(MOBILE);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.shareTrayClear());
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(700);
    check(!(await visible(page, '#sheet-badge')), 'portal: the celebration closes');
    // Info & Tips (Fase J3): konten dari pemilik, titik "baru".
    env.call('saveContent', env.adminToken(), { tipe: 'pengumuman', judul: 'Studio libur 17 Agustus', isi: 'Kami libur di hari kemerdekaan.', sematkan: true });
    env.call('saveContent', env.adminToken(), { tipe: 'tips', judul: 'Minum cukup', isi: 'Minum 2 liter air tiap hari.', kategori: 'Nutrisi' });
    env.call('saveContent', env.adminToken(), { tipe: 'video', judul: 'Teknik squat', url: 'https://youtu.be/squat', kategori: 'Latihan' });
    env.call('saveContent', env.adminToken(), { tipe: 'tips', judul: 'Rahasia nanti', isi: 'x', mulai: '2099-01-01' });
    await page.evaluate(() => { try { localStorage.removeItem('xnk_info_seen'); } catch (e) {} });
    await page.evaluate(() => window.refreshPortalSchedules().then(() => window.updateUI()));
    await page.waitForTimeout(700);
    check(await visible(page, '#tab-more-new'), 'info: the Saya tab shows a dot when there is new content');
    await page.evaluate(() => window.refreshPortalMore(true));
    await page.waitForTimeout(700);
    check(await visible(page, '#bell-count') && Number(await page.textContent('#bell-count')) >= 1 && (await page.evaluate(() => window.myX.notif.items.some(x => x.kind === 'info' && x.fresh))), 'info: the bell counts the new info from the coach');
    // ── Tab klien (Fase X): bar bawah Hari ini · Latihan · + · Makan · Saya ───────────────
    check((await page.locator('#tabbar .tab').allTextContents()).map(t => t.trim()).join(',') === 'Hari ini,Latihan,Makan,Saya' && (await page.locator('#tabbar .tab-fab').count()) === 1, 'nav: the phone bar is Hari ini · Latihan · + · Makan · Saya');
    check((await page.locator('#side-nav .nav-item').allTextContents()).map(t => t.trim()).join(',') === 'Hari ini,Latihan,Makan,Progres,Jadwal,Saya,Paket saya,Coach,Info & Tips,Kartu saya' && (await page.locator('#side-nav .nav-group').count()) === 1, 'nav: the desktop sidebar lists the main pages and the Akun group');
    check(!(await page.locator('#view-public-dashboard #pub-progress-wrap, #view-public-dashboard #pub-tasks-wrap, #view-public-dashboard #pub-meal-slot').count()) && (await page.locator('#pub-todo .todo-row').count()) >= 2, 'nav: Hari ini is a short to-do list, the detail cards live on their own tabs');
    await page.click('#tabbar .tab[data-view="public-more"]');
    await page.waitForTimeout(500);
    const tileN = await page.locator('#view-public-more .px-tile').count();
    check((await page.evaluate(() => window.currentView)) === 'public-more' && tileN >= 8, 'nav: Saya opens the athlete card and a grid of ' + tileN + ' tiles');
    const moreBad = await page.locator('#view-public-more .px-tile, #view-public-more .btn').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.height < 43.5 || r.right > window.innerWidth + 1).length);
    check(moreBad === 0 && (await overflowX(page)) <= 0, 'nav: Saya tiles and buttons are at least 44 px and fit the phone');
    check((await page.getAttribute('#tabbar .tab[data-view="public-more"]', 'aria-current')) === 'page', 'nav: the Saya tab is lit on its own page');
    await page.click('#view-public-more .px-tile:has-text("Progres")');
    await page.waitForTimeout(600);
    check((await page.evaluate(() => window.currentView)) === 'public-progress' && (await page.getAttribute('#tabbar .tab[data-view="public-more"]', 'aria-current')) === 'page', 'nav: Progres opens from Saya and the Saya tab stays lit');
    check(await visible(page, '#topbar-back'), 'nav: a second-level page has a back button in the top bar');
    check(await page.evaluate(() => { const e = document.querySelector('#view-public-progress .empty .empty-icon, .empty .empty-icon'); return !e || getComputedStyle(e, '::before').content !== 'none'; }), 'grafis: empty states in the portal carry the ring graphic');
    check(await visible(page, '#pub-journey-card') && (await page.textContent('#pub-journey-card .px-hero-t')).trim().length > 0 && await visible(page, '#journey-add') && (await overflowX(page)) <= 0, 'progres: the page opens with the journey card (headline and Catat ukuran)');
    await page.click('#journey-add');
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-progress') && (await page.locator('#sheet-progress .pg-step button').count()) === 2, 'progres: the entry sheet asks for weight first, with minus and plus buttons');
    await page.fill('#pg-berat', '70');
    await page.click('#sheet-progress .pg-step button >> nth=1');
    check((await page.inputValue('#pg-berat')) === '70,1', 'progres: plus adds 0,1 kg');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.click('#topbar-back');
    await page.waitForTimeout(500);
    check((await page.evaluate(() => window.currentView)) === 'public-more' && !(await visible(page, '#topbar-back')), 'nav: back returns to Saya');
    // Ubah profil (T-1908): warna aksen, nama panggilan, statistik; batal = kembali, simpan = masuk MemberData kolom 46.
    await page.click('#pub-athlete button:has-text("Ubah")');
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-profile-edit') && (await page.locator('#pc-body .sw').count()) === 7 && (await page.locator('#pc-preview #pub-athlete').count()) === 0, 'profil: the editor opens with a preview card and seven accent colours');
    await page.click('#pc-body .sw-biru');
    await page.waitForTimeout(200);
    check((await page.getAttribute('html', 'data-accent')) === 'biru', 'profil: picking a colour shows it at once');
    const swBad = await page.locator('#pc-body .sw, #pc-body .pc-opt, #pc-body .pc-row').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.height < 36 || r.right > window.innerWidth + 1).length);
    check(swBad === 0, 'profil: the editor controls fit the phone');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(500);
    check(!(await page.getAttribute('html', 'data-accent')), 'profil: closing without saving puts the old colour back');
    await page.click('#pub-athlete button:has-text("Ubah")');
    await page.waitForTimeout(500);
    await page.click('#pc-body .sw-biru');
    await page.fill('#pc-panggilan', 'Anoy');
    await page.fill('#pc-motto', 'Pelan asal jalan');
    await page.click('#pc-body .pc-opt:has-text("Garis")');
    await page.click('#pc-save');
    await page.waitForTimeout(900);
    const pfRow = env.sheet('MemberData').rows.find(r => String(r[43]) === 'Anoy');
    check(!!pfRow && String(pfRow[44]) === 'Pelan asal jalan' && /biru/.test(String(pfRow[45])) && /garis/.test(String(pfRow[45])), 'profil: nickname, motto, colour and card style are saved in the account');
    check((await page.getAttribute('html', 'data-accent')) === 'biru' && (await page.textContent('#pub-dash-name')).includes('Anoy') && (await page.locator('#pub-athlete.st-garis').count()) === 1 && !(await visible(page, '#sheet-profile-edit')), 'profil: the athlete card and the whole portal follow the saved choice');
    const lvNow = await page.evaluate(() => (window.myX.level || {}).level || 0);
    if (lvNow > 1) {
      await page.evaluate(() => { const o = {}; o[String(window.publicLoggedMember.id)] = window.myX.level.level - 1; localStorage.setItem('xnk_lv_seen', JSON.stringify(o)); window.renderPortalX(); });
      await page.waitForTimeout(1900);
      check(await visible(page, '#lv-up') && (await page.textContent('#lv-up')).includes('Level ' + lvNow), 'level: reaching a new level shows the celebration once');
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(500);
      await page.evaluate(() => window.renderPortalX());
      await page.waitForTimeout(1600);
      check(!(await visible(page, '#lv-up')), 'level: the celebration does not repeat');
    }
    if (await page.locator('#ath-share').count()) {
      await page.click('#ath-share');
      await page.waitForTimeout(1200);
      check(await visible(page, '#sheet-share') && /atlet/i.test(await page.textContent('#share-title')), 'bagikan: the athlete card opens the share editor on the Atlet card');
      await page.click('#share-tabs [data-tool="gaya"]');
      await page.waitForTimeout(200);
      check(await visible(page, '#share-body [data-pane="gaya"] .chip:has-text("Warna aksen")') && (await page.evaluate(() => window.shareCheck.opts().accent || '')).length > 0, 'bagikan: with an accent colour the cards offer the "Warna aksen" style');
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(500);
    }
    await page.click('#view-public-more .px-tile:has-text("Tampilan")');
    await page.waitForTimeout(500);
    check(await visible(page, '#set-accent .sw-biru.on'), 'tampilan: the settings sheet shows the accent colours with the saved one picked');
    await page.click('#set-accent .sw-hitam');
    await page.waitForTimeout(900);
    check(!(await page.getAttribute('html', 'data-accent')) && /hitam/.test(String(pfRow[45])) === false || /hitam/.test(String(env.sheet('MemberData').rows.find(r => String(r[43]) === 'Anoy')[45])), 'tampilan: the colour changes back to black from the settings sheet');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.click('#view-public-more .px-tile:has-text("Paket saya")');
    await page.waitForTimeout(500);
    check((await page.evaluate(() => window.currentView)) === 'public-pack' && await visible(page, '#pack-hero') && await visible(page, '#pack-renew') && (await overflowX(page)) <= 0, 'paket saya: the page shows the active package and a renew button');
    await page.click('#pack-renew');
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-renew'), 'paket saya: Perpanjang opens the renew sheet');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.click('#topbar-back');
    await page.waitForTimeout(500);
    await page.click('#tabbar .tab[data-view="public-program"]');
    await page.waitForTimeout(600);
    check(await visible(page, '#pub-tasks-wrap') && (await page.textContent('#view-public-program')).includes('PR'), 'nav: the Latihan tab holds the PR card');
    check(await visible(page, '#pub-lat-hero') && (await page.locator('#pub-lat-hero #lat-empty').count()) === 1 && (await page.evaluate(() => { const a = document.getElementById('pub-lat-hero'), b = document.getElementById('pub-program-wrap'), c = document.getElementById('ph-latihan'); return a.getBoundingClientRect().top < b.getBoundingClientRect().top && b.getBoundingClientRect().top < c.getBoundingClientRect().top; })), 'latihan: the next-routine card comes first, then the routines, then the weekly insight');
    await page.evaluate(() => window.navigate('public-info'));
    await page.waitForTimeout(900);
    check(await visible(page, '#view-public-info') && (await page.textContent('#view-public-info')).includes('Info & Tips'), 'nav: the Info & Tips tab opens');
    check((await page.locator('#pub-info-wrap .cn-card').count()) === 3 && !(await page.textContent('#pub-info-wrap')).includes('Rahasia nanti'), 'info: three items show; scheduled content stays hidden');
    check((await page.locator('#pub-info-wrap .cn-card').first().getAttribute('data-tipe')) === 'pengumuman', 'info: the pinned announcement comes first');
    const vrel = await page.getAttribute('#pub-info-wrap a[href="https://youtu.be/squat"]', 'rel');
    check(!!vrel && vrel.includes('noopener') && (await page.textContent('#pub-info-wrap')).includes('Tonton video'), 'info: the video opens outside with rel=noopener');
    await page.selectOption('#pub-info-wrap .cn-filter', 'Nutrisi');
    check((await page.locator('#pub-info-wrap .cn-card').count()) === 1, 'info: the topic dropdown filters the list');
    check((await overflowX(page)) <= 0, 'info: no sideways scroll');
    check(!(await visible(page, '#tab-more-new')), 'info: the dot is gone after reading');
    await page.evaluate(() => window.navigate('public-dashboard'));
    await page.waitForTimeout(400);
    await page.click('#tabbar .tab[data-view="public-food"]');
    await page.waitForTimeout(500);
    check((await page.evaluate(() => window.currentView)) === 'public-food' && (await page.getAttribute('#tabbar .tab[data-view="public-food"]', 'aria-current')) === 'page' && !(await page.getAttribute('#tabbar .tab[data-view="public-more"]', 'aria-current')), 'nav: the Makan tab is lit alone');
    // ＋ : empat aksi
    await page.click('#client-booking-fab');
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-quick-client') && (await page.locator('#quick-client-body .px-tile').allTextContents()).map(t => t.split(/Sisa|Berikutnya|Rutinitas|Buku|Berat|Pilih/)[0].trim()).join(',') === 'Booking sesi,Mulai latihan,Catat makan,Catat ukuran', 'plus: the sheet offers booking, workout, food and measurement');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(500);
    // Lonceng
    await page.click('#nav-bell-btn');
    await page.waitForTimeout(500);
    check(await visible(page, '#sheet-notif') && (await page.locator('#notif-body .notif-row').count()) >= 1, 'bell: opens a list of notices');
    await page.waitForTimeout(600);
    check(!(await visible(page, '#bell-count')) && String(env.memberRow('PT-A')[46] || '').length > 10, 'bell: opening it clears the count and records the time on the server');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(500);
    await page.click('#tabbar .tab[data-view="public-dashboard"]');
    await page.waitForTimeout(500);
    // Program latihan di portal: kartu per hari, centang tersimpan.
    env.call('saveMemberProgram', env.adminToken(), 'PT-A', '# Hari A\nBench press | 3x10 | turun pelan | https://youtu.be/abc\nPush-up | 3x12\n\n# Hari B\nSquat | 4x8');
    await page.evaluate(() => { window.myProgram = null; window.loadMyProgram(true); });
    await page.waitForTimeout(500);
    await page.evaluate(() => window.navigate('public-program'));
    await page.waitForTimeout(900);
    check((await page.locator('#pub-program-wrap .rt-card').count()) === 2 && (await page.textContent('#pub-program-wrap .rt-card >> nth=0')).includes('Bench press, Push-up') && await visible(page, '#pub-lat-hero #lat-empty') && await visible(page, '#pub-lat-hero #lat-start'), 'latihan: one routine card per program day with its exercise names; the hero starts the next routine or an empty workout');
    const rtBad = await page.locator('#pub-program-wrap button:visible').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width && r.height < 43.5).length);
    check(rtBad === 0 && (await overflowX(page)) <= 0, 'latihan: buttons are at least 44 px and nothing scrolls sideways');
    await shot(page, 'portal-mobile-latihan');
    // Fase U (T-1607): kartu program otomatis. Klien dengan program coach ditawari; data 3 langkah, lalu "Coba".
    await page.evaluate(() => window.refreshPortalMore(true));
    await page.waitForTimeout(900);
    await page.evaluate(() => window.navigate('public-program'));
    await page.waitForTimeout(600);
    check((await page.textContent('#pub-autoprog')).includes('Coba program otomatis') === false && (await page.textContent('#pub-autoprog')).includes('Buat program latihanmu'), 'program otomatis: a client without a training profile is invited to build one');
    await page.click('#pub-autoprog button:has-text("Mulai")');
    await page.waitForTimeout(400);
    await page.click('#pg-profile-body button:has-text("Pemula banget")');
    await page.click('#pg-onb-next');
    await page.click('#pg-profile-body button:has-text("Bentuk otot")');
    await page.click('#pg-onb-next');
    check(!(await page.textContent('#pg-profile-body')).includes('5 hari'), 'program otomatis: 5–6 days are offered only from Menengah up');
    await page.click('#pg-profile-body button:has-text("2 hari")');
    await page.click('#pg-profile-body button:has-text("45 mnt")');
    await page.click('#pg-onb-next');
    check((await page.textContent('#pg-profile-body')).includes('Cek dulu') && (await page.textContent('#pg-profile-body')).includes('Pemula banget') && (await page.textContent('#pg-profile-body')).includes('45 menit'), 'program otomatis: step 4 shows a summary before the program is built');
    const pgBad = await page.locator('#pg-profile-body button:visible').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width && r.height < 43.5).length);
    await page.click('#pg-onb-next');
    await page.waitForTimeout(1000);
    check((await page.textContent('#pub-autoprog')).includes('program dari coach') && pgBad === 0, 'program otomatis: the 3-step profile saves (44 px targets) and a coach program is not replaced, only offered');
    await page.click('#pub-autoprog button:has-text("Coba")');
    await page.waitForTimeout(300);
    await page.click('#btn-confirm-modal-yes');
    await page.waitForTimeout(1200);
    check((await page.textContent('#pub-autoprog')).includes('blok 1') && (await page.textContent('#pub-program-wrap')).includes('Full Body A') && (await page.textContent('#pub-program-wrap')).includes('Hari A'), 'program otomatis: accepting builds Full Body days and keeps the coach days as own routines');
    await shot(page, 'portal-mobile-autoprog');
    // Fase AI (T-2921): a level suggestion waits for the client (never automatic); Terima sets the level and rebuilds.
    {
      const mid = await page.evaluate(() => window.publicLoggedMember && window.publicLoggedMember.id);
      const mr = env.sheet('MemberData').rows.find(r => String(r[0]).trim() === mid);
      while (mr.length < 51) mr.push('');
      mr[50] = JSON.stringify({ dir: 'naik', from: 'pemula-banget', to: 'pemula', why: 'Weekly sets at the top of your range.', status: 'baru', at: '2026-10-01' });
      await page.evaluate(() => { const g = window.myProgramGen; g.lv = Object.assign({}, g.lv, { saran: { dir: 'naik', from: 'pemula-banget', to: 'pemula', why: 'Weekly sets at the top of your range.' } }); window.navigate('public-program'); });
      await page.waitForTimeout(500);
      check((await page.textContent('#pub-autoprog')).includes('Saran level') && (await page.textContent('#pub-autoprog')).includes('Pemula banget → Pemula'), 'level suggestion: the portal card shows the suggestion with Terima / Nanti');
      await page.click('#pub-autoprog .pg-saran button:has-text("Terima")');
      await page.waitForTimeout(1200);
      check(String(env.sheet('MemberData').rows.find(r => String(r[0]).trim() === mid)[32]) === 'pemula' && !(await page.textContent('#pub-autoprog')).includes('Saran level'), 'level suggestion: Terima sets the level and the card goes away');
    }
    // Fase AI Rilis 6 (T-2954): tukar gerakan. Detail rutinitas sendiri: ⇄ → 5 pilihan → ditulis ulang di server.
    // Logger: ⋯ → Ganti gerakan → Hari ini saja = hanya kartu di perangkat, server tidak berubah.
    {
      const mid = await page.evaluate(() => window.publicLoggedMember && window.publicLoggedMember.id);
      const ownFirst = () => { const r = env.sheet('ProgramItems').rows.filter(x => String(x[1]).trim() === mid && x[19] === 'klien' && x[3] === 'Hari A'); return r.length ? r.sort((a, b) => Number(a[4]) - Number(b[4]))[0][5] : ''; };
      const before = ownFirst();
      await page.evaluate(() => window.rtOpen('own', 'Hari A'));
      await page.waitForTimeout(700);
      const tkBtns = await page.locator('#modal-wl .rt-ex .tk-btn:visible, #detail .rt-ex .tk-btn:visible').count();
      check(tkBtns >= 1, 'tukar gerakan: routine detail shows ⇄ on each lifting exercise');
      await page.locator('#modal-wl .rt-ex .tk-btn:visible, #detail .rt-ex .tk-btn:visible').first().click();
      await page.waitForTimeout(1200);
      const nOpt = await page.locator('#tk-body .tk-opt').count();
      const tkBad = await page.locator('#tk-body button:visible').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width && r.height < 43.5).length);
      check(nOpt >= 1 && nOpt <= 5 && (await page.locator('#tk-body .chip').count()) === 4 && tkBad === 0 && (await overflowX(page)) <= 0, 'tukar gerakan: the sheet offers up to 5 choices and 4 reason chips (44 px, no sideways scroll)');
      await shot(page, 'portal-mobile-tukar');
      const pickName = (await page.locator('#tk-body .tk-opt b').first().textContent()).trim();
      await page.locator('#tk-body .tk-opt').first().click();
      await page.waitForTimeout(1500);
      check(ownFirst() === pickName && ownFirst() !== before, 'tukar gerakan: picking one rewrites the own routine on the server');
      await page.evaluate(() => window.closeModal && window.closeModal());
      await page.waitForTimeout(400);
      const colBefore = String(env.sheet('MemberData').rows.find(r => String(r[0]).trim() === mid)[51] || '');
      const day = await page.evaluate(() => window.myProgram.data.days[0].hari);
      await page.evaluate(d => window.workoutOpenClient(d), day);
      await page.waitForTimeout(1200);
      await page.evaluate(() => window.wlMenu(0));
      await page.waitForTimeout(500);
      check(await page.locator('#modal-wl button:has-text("Ganti gerakan")').count() === 1, 'tukar gerakan: the logger card menu offers "Ganti gerakan"');
      await page.click('#modal-wl button:has-text("Ganti gerakan")');
      await page.waitForTimeout(1000);
      check(await page.locator('#tk-body button:has-text("Hari ini saja")').count() === 1 && await page.locator('#tk-body button:has-text("Seterusnya")').count() === 1, 'tukar gerakan: the logger asks "Hari ini saja" or "Seterusnya"');
      await page.click('#tk-body button:has-text("Hari ini saja")');
      await page.waitForTimeout(200);
      const wlPick = (await page.locator('#tk-body .tk-opt b').first().textContent()).trim();
      await page.locator('#tk-body .tk-opt').first().click();
      await page.waitForTimeout(800);
      check((await page.textContent('#wl-screen')).includes(wlPick) && String(env.sheet('MemberData').rows.find(r => String(r[0]).trim() === mid)[51] || '') === colBefore, 'tukar gerakan: "Hari ini saja" swaps the logger card only, nothing is saved to the program');
      await page.evaluate(() => window.wlDiscard(true));
      await page.waitForTimeout(500);
    }
    // Animasi gerakan sendiri (T-1611): gerakan gym → pola, figur tergambar di dalam kotak, bergerak hanya dengan transform.
    {
      await page.evaluate(() => window.rigEnsure());
      const rg = await page.evaluate(() => {
        const pats = Object.keys(window.rigSync().pats);
        const box = document.createElement('div'); box.className = 'rig-big'; box.id = 'rig-test'; document.body.appendChild(box);
        const out = pats.map(function (p) {
          box.innerHTML = window.rigSvg(p, { anim: true });
          const svg = box.querySelector('svg'), r = svg.getBoundingClientRect(), sc = r.width / 200;
          const out = Array.from(svg.querySelectorAll('g')).filter(g => /^rg-(torso|thigh|shin|foot|head|ua|fa)[LR]?$/.test(g.getAttribute('class'))).some(g => { const b = g.getBoundingClientRect(); return b.left < r.left - 2 || b.right > r.right + 2 || b.top < r.top - 2 || b.bottom > r.bottom + 2; });
          return { p: p, ok: !!svg && !out && svg.querySelectorAll('.mmf.on').length > 0 && /@keyframes/.test(svg.innerHTML), anim: getComputedStyle(svg.querySelector('[class^="rg-shin"]')).animationName };
        });
        box.remove();
        return { out: out, map: [window.rigPatOf({ exId: '0739' }), window.rigPatOf({ gerakan: 'Squat (Machine)' }), window.rigPatOf({ gerakan: 'Hip Thrust (Machine)' }), window.rigPatOf({ exId: '0025' })] };
      });
      check(rg.out.every(x => x.ok && x.anim && x.anim !== 'none'), 'exercise animation: every pattern draws inside the box with main muscles dark and a CSS animation ' + JSON.stringify(rg.out.filter(x => !x.ok).map(x => x.p)));
      check(rg.map.join(',') === 'leg-press,squat-machine,hip-thrust-machine,', 'exercise animation: library ID and gym names pick the pattern; other lifts keep their picture');
    }
    check((await overflowX(page)) <= 0, 'program otomatis: nothing scrolls sideways');
    await page.setViewportSize(DESKTOP);
    await page.waitForTimeout(400);
    check(await visible(page, '#pub-autoprog') && (await overflowX(page)) <= 0, 'program otomatis: the card fits at 1440 px too');
    await page.setViewportSize(MOBILE);
    await page.waitForTimeout(300);
    // Back to the coach program for the checks below.
    env.call('_programWrite_', 'PT-A', null, [], { own: true });
    env.call('saveMemberProgram', env.adminToken(), 'PT-A', '# Hari A\nBench press | 3x10 | turun pelan | https://youtu.be/abc\nPush-up | 3x12\n\n# Hari B\nSquat | 4x8');
    await page.evaluate(() => { window.myProgram = null; window.loadMyProgram(true); });
    await page.waitForTimeout(600);
    // Makan (Phase P): segmen di tab Latihan, isi data tiga langkah, target + menu.
    {
      check(await visible(page, '#tabbar .tab[data-view="public-food"]'), 'makan: Makan has its own tab');
      await page.evaluate(() => window.setLatSeg('makan'));
      await page.waitForTimeout(400);
      check(await visible(page, '#pub-makan-pane') && !(await visible(page, '#pub-latihan-pane')) && (await page.textContent('#pub-makan-pane')).includes('Lengkapi data'), 'makan: a new client is asked to complete the data first');
      await page.click('#pub-makan-pane .btn-primary');
      await page.waitForTimeout(500);
      check(await visible(page, '#modal-nut-onb') && (await page.textContent('#nut-onb-title')).includes('Langkah 1 dari 3'), 'makan: the data sheet opens on step 1 of 3');
      const px = await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('nut-o-tinggi')).fontSize));
      check(px >= 16, 'makan: inputs are 16 px (no iOS zoom)');
      await page.fill('#nut-o-tinggi', '170');
      await page.fill('#nut-o-berat', '70');
      await page.click('#nut-onb-body .seg button >> nth=1');
      await page.fill('#nut-o-birth', '1996-03-10');
      await page.click('#nut-onb-next');
      await page.click('#nut-onb-body .btn-lg >> nth=0');
      await page.click('#nut-onb-next');
      await page.click('#nut-onb-body .chip >> nth=0');
      await page.click('#nut-onb-next');
      await page.waitForTimeout(1200);
      const paneInfo = id => page.evaluate(i => { const w = document.getElementById(i); return { txt: w.textContent, ring: !!w.querySelector('.ring-wrap'), bars: w.querySelectorAll('.meter').length, meals: w.querySelectorAll('.meal-blk .list-item').length, days: w.querySelectorAll('.meal-day').length, over: w.scrollWidth - w.clientWidth, small: Array.from(w.querySelectorAll('button')).filter(b => { const r = b.getBoundingClientRect(); return r.width && r.height && r.height < 43.5 && !b.classList.contains('btn-sm'); }).length }; }, id);
      const fd = await paneInfo('pub-makan-pane');
      check(fd.ring && fd.bars === 3 && fd.days === 4 && /Buku harian/.test(fd.txt) && /Menu hari ini/.test(fd.txt) && fd.over <= 1, 'makan: the tab shows the calorie ring, three macro bars, today\'s recommended menu and a diary with four meals, no sideways scroll ' + JSON.stringify({ bars: fd.bars, days: fd.days, over: fd.over }));
      check(/Saran menu:/.test(fd.txt), 'makan: an empty meal shows the suggested menu');
      await page.click('#pub-makan-pane [aria-label="Pengaturan menu"]');
      await page.waitForTimeout(400);
      check(await visible(page, '#modal-nut-gaya') && (await page.locator('#nut-gaya-list .list-item').count()) === 4, 'makan: the menu settings sheet offers four menu styles');
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(400);
      check(fd.small === 0, 'makan: tap targets are at least 44 px ' + fd.small);
      await page.click('#makan-plan-link');
      await page.waitForTimeout(500);
      const mk = await paneInfo('pub-plan-pane');
      check((await page.evaluate(() => window.currentView)) === 'public-plan' && (await page.getAttribute('#tabbar .tab[data-view="public-more"]', 'aria-current')) === 'page' && await visible(page, '#topbar-back'), 'rencana makan: opens as a page under Saya with a back button');
      check(await visible(page, '#plan-target') && mk.meals >= 6 && /Menu hari ini/.test(mk.txt) && /Aturan makan/.test(mk.txt) && /Angka tubuh/.test(mk.txt) && mk.over <= 1, 'rencana makan: target, today\'s menu, body numbers and the rules show ' + JSON.stringify({ meals: mk.meals, over: mk.over }));
      check(mk.small === 0, 'rencana makan: tap targets are at least 44 px ' + mk.small);
      // The menu changes with the date, and a few foods (e.g. E47 or BR013 as karbo) have no allowed swap, which
      // shows "Tidak ada pengganti…". Try the next menu item then, so the check doesn't fail on some days only.
      let swapOk = false;
      for (let i = 0; i < Math.min(mk.meals, 6) && !swapOk; i++) {
        if (i) { await page.evaluate(() => window.closeModal()); await page.waitForTimeout(400); }
        await page.click('#pub-plan-pane .meal-blk .list-item >> nth=' + i);
        await page.waitForTimeout(700);
        swapOk = await visible(page, '#modal-nut-swap') && (await page.locator('#nut-swap-list .list-item').count()) >= 1;
      }
      check(swapOk, 'makan: tapping a menu item offers replacements');
      await page.click('#nut-swap-list .list-item >> nth=0');
      await page.waitForTimeout(800);
      check(!(await visible(page, '#modal-nut-swap')), 'makan: picking a replacement closes the sheet');
      await page.evaluate(() => window.nutInfo('protein'));
      await page.waitForTimeout(300);
      check(await visible(page, '#modal-nut-info') && (await page.textContent('#nut-info-src')).includes('ISSN'), 'makan: the (i) button explains the number and names the source');
      await page.evaluate(() => window.closeModal());
      await page.click('#pub-plan-pane .btn-sm:has-text("Belanja")');
      await page.waitForTimeout(900);
      check(await visible(page, '#modal-nut-shop') && (await page.locator('#nut-shop-list .eyebrow').count()) >= 3, 'makan: the shopping list shows groups');
      await shot(page, 'portal-mobile-makan');
      // Catat makan (T-1020)
      await page.route('https://xnk.my.id/foods/foods.min.json', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: require('fs').readFileSync(require('path').join(__dirname, '../../../foods/foods.min.json'), 'utf8') }));
      await page.evaluate(() => window.closeModal());
      await page.waitForTimeout(700);
      await page.evaluate(() => window.navigate('public-food'));
      await page.waitForTimeout(500);
      await page.click('#nut-log-card button:has-text("Tambah") >> nth=1');   // makan siang
      await page.waitForTimeout(700);
      check(await visible(page, '#modal-nut-add') && (await page.textContent('#nut-add-title')).includes('Makan siang'), 'catat: the add sheet opens for the chosen meal');
      await page.fill('#nut-add-q', 'tempe');
      await page.waitForTimeout(400);
      check((await page.locator('#nut-add-res .list-item').count()) >= 2, 'catat: searching lists matching foods');
      const pxq = await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('nut-add-q')).fontSize));
      check(pxq >= 16, 'catat: the search box is 16 px (no iOS zoom)');
      await page.click('#nut-add-res .list-item >> nth=0');
      await page.waitForTimeout(300);
      check(await visible(page, '#nut-pick-save') && (await page.textContent('#nut-pick-sum')).includes('kkal'), 'catat: choosing a food shows the portion with calories');
      await page.click('button[aria-label="Tambah"]');
      await page.waitForTimeout(200);
      check((await page.textContent('#nut-pick-n')).trim() === '1,5', 'catat: the stepper adds half a portion');
      await page.click('#nut-pick-save');
      await page.waitForTimeout(1200);
      check(!(await visible(page, '#modal-nut-add')) && (await page.textContent('#nut-log-card')).toLowerCase().includes('tempe') && /(Sisa|Lebih) [0-9]/.test(await page.textContent('#nut-eaten-line')), 'catat: the food is logged and the eaten line updates');
      await page.evaluate(() => window.navigate('public-plan'));
      await page.waitForTimeout(400);
      await page.click('#pub-plan-pane .icon-btn[aria-label^="Catat"] >> nth=0');
      await page.waitForTimeout(1200);
      await page.evaluate(() => window.navigate('public-food'));
      await page.waitForTimeout(400);
      check((await page.locator('#nut-log-card button[aria-label^="Hapus"]').count()) === 2, 'catat: the check button on the plan logs a menu item in one tap');
      await page.click('#nut-log-card button:has-text("Tambah") >> nth=3');
      await page.waitForTimeout(600);
      await page.click('#modal-nut-add button:has-text("Buat makanan sendiri")');
      await page.fill('#nut-own-n', 'Keripik singkong');
      await page.fill('#nut-own-kal', '150');
      await page.click('#nut-own-save');
      await page.waitForTimeout(1200);
      check((await page.locator('#nut-log-card .meal-row[data-nama="Keripik singkong"] .mf-me[aria-label="Buatan sendiri"]').count()) === 1, 'catat: own food is saved and marked');
      const bad2 = await page.evaluate(() => Array.from(document.querySelectorAll('#nut-log-card button')).filter(b => { const r = b.getBoundingClientRect(); return r.width && r.height && r.height < 43.5 && !b.classList.contains('btn-sm'); }).length);
      check(bad2 === 0 && (await overflowX(page)) <= 0, 'catat: buttons are at least 44 px and nothing scrolls sideways ' + bad2);
      await page.click('#nut-log-card button[aria-label^="Hapus"] >> nth=0');
      await page.waitForTimeout(900);
      check((await page.locator('#nut-log-card button[aria-label^="Hapus"]').count()) === 2, 'catat: deleting removes the row');
      // Fase X: saran menu satu ketuk dan pilih banyak di layar tambah.
      await page.click('#nut-log-card button:has-text("Tambah") >> nth=2');   // makan malam
      await page.waitForTimeout(700);
      check(await visible(page, '#nut-add-saran') && (await page.textContent('#nut-add-saran')).includes('Catat semua'), 'catat: the add sheet suggests today\'s menu for that meal');
      const selN = await page.locator('#nut-add-body .nut-sel').count();
      check(selN >= 2, 'catat: recent foods can be ticked (' + selN + ' boxes)');
      await page.click('#nut-add-body .nut-sel >> nth=0');
      await page.click('#nut-add-body .nut-sel >> nth=1');
      check((await page.textContent('#nut-sel-save')).includes('Tambah 2 makanan'), 'catat: ticking two foods offers "Tambah 2 makanan"');
      const logBefore = env.sheet('FoodLog').rows.length;
      await page.click('#nut-sel-save');
      await page.waitForTimeout(1500);
      check(env.sheet('FoodLog').rows.length === logBefore + 2 && env.sheet('FoodLog').rows.slice(-2).every(r => r[3] === 'malam'), 'catat: both foods are saved to that meal in one go');
      await page.click('#nut-log-card button:has-text("Tambah") >> nth=0');   // sarapan
      await page.waitForTimeout(600);
      const beforeMeal = env.sheet('FoodLog').rows.length;
      await page.click('#nut-add-saran .btn');
      await page.waitForTimeout(1800);
      check(env.sheet('FoodLog').rows.length > beforeMeal && !(await visible(page, '#modal-nut-add')), 'catat: "Catat semua" logs the whole suggested meal (' + (env.sheet('FoodLog').rows.length - beforeMeal) + ' foods)');
      await shot(page, 'portal-mobile-catat');
      await page.evaluate(() => { window.closeModal(); window.setLatSeg('latihan'); });
      // The weight typed in the data sheet must not leak into the Progres checks that follow.
      env.sheet('Progress').rows.length = 1;
      if (env.sheet('FoodLog')) env.sheet('FoodLog').rows.length = 1;
      env.sheet('MemberData').rows.forEach(r => { if (r[0] === 'PT-A') for (let i = 23; i < r.length; i++) r[i] = ''; });
      await page.evaluate(() => { window.myNutrition = undefined; return window.refreshPortalMore(true); });
      await page.waitForTimeout(900);
    }
    await page.click('#pub-program-wrap .rt-card >> nth=0 >> .rt-open');
    await page.waitForTimeout(500);
    check(await visible(page, '#modal-wl') && (await page.textContent('#wls-title')) === 'Hari A' && (await page.locator('#wls-body .rt-ex').count()) === 2 && (await page.textContent('#wls-body')).includes('Grafik muncul'), 'routine: the card opens its detail with each exercise and a chart placeholder');
    const vid = await page.getAttribute('#wls-body a[href^="https://youtu.be/abc"]', 'rel');
    check(!!vid && vid.includes('noopener'), 'routine: the video link opens outside with rel=noopener');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    check((await page.locator('#pub-tasks-wrap').count()) === 1 && (await page.locator('#pub-meal-slot').count()) === 1, 'latihan: PR and meal cards live in the same tab');
    // Rutinitas sendiri: buat dari lembar form (tanpa bagian khusus coach), lalu muncul di "Rutinitas saya".
    await page.click('#pub-program-wrap .rt-act:has-text("Buat rutinitas")');
    await page.waitForTimeout(500);
    check(await visible(page, '#modal-program') && (await page.textContent('#prg-title')) === 'Rutinitas baru' && !(await visible(page, '#pb-day-add')) && !(await visible(page, '#prg-who')), 'own routine: the form opens without the coach-only parts');
    await page.fill('#pf-own-name', 'Cardio pagi');
    await page.click('#prg-form button:has-text("Tambah gerakan")');
    await page.waitForTimeout(400);
    await page.click('#exs-create');
    await page.fill('#exs-new-n', 'Plank');
    await page.selectOption('#exs-new-k', 'waktu');
    await page.click('.exs-new button[type=submit]');
    await page.waitForTimeout(400);
    check(await visible(page, '#modal-program') && (await page.textContent('#prg-form')).includes('Plank') && (await page.textContent('#prg-form')).includes('dtk'), 'own routine: "Buat" adds a custom timed exercise and returns to the form');
    await page.click('#prg-save');
    await page.waitForTimeout(800);
    check(env.sheet('ProgramItems').rows.some(r => r[1] === 'PT-A' && r[3] === 'Cardio pagi' && r[19] === 'klien') && (await page.locator('#pub-program-wrap .rt-card').count()) === 3 && (await page.textContent('#pub-program-wrap')).includes('Rutinitas saya (1)'), 'own routine: saved as the client\'s own and shown under "Rutinitas saya"');
    await page.click('#pub-program-wrap .rt-act:has-text("Galeri")');
    await page.waitForTimeout(400);
    check(await visible(page, '#modal-wl') && (await page.textContent('#wls-body')).includes('Galeri masih kosong'), 'Galeri: says so when the coach shares nothing');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    // Mode latihan (Fase M → O), sisi klien di HP: mulai dari kartu rutinitas, centang set, istirahat, draf, selesai.
    await page.click('#pub-program-wrap .rt-card >> nth=1 >> .rt-go');
    await page.waitForTimeout(900);
    check(await visible(page, '#wl-screen') && (await page.textContent('#wl-title')) === 'Hari B' && (await page.locator('#wl-screen .wl-ex').count()) === 1 && (await page.locator('#wl-screen .wl-ex .wl-tr:not(.wl-th)').count()) === 4, 'live workout (phone): full screen, Hari B with its four planned sets as rows');
    const wlBox = await page.locator('#wl-screen').boundingBox();
    check(wlBox && Math.round(wlBox.width) === MOBILE.width && Math.round(wlBox.height) === MOBILE.height, 'live workout (phone): covers the whole screen, tab bar included');
    const cellFont = await page.locator('#wl-screen .wl-in').evaluateAll(els => els.filter(e => parseFloat(getComputedStyle(e).fontSize) < 16 || e.getBoundingClientRect().height < 43.5).length);
    check(cellFont === 0 && (await elOverflow(page, '#wl-body')) <= 0 && (await overflowX(page)) <= 0, 'table (phone): 16 px number cells, 44 px tall, the rows fit without sideways scroll');
    check((await page.getAttribute('#wl-screen .wl-in[data-j="0"][data-f="berat"]', 'inputmode')) === 'decimal', 'table: the weight cell opens the decimal keypad');
    await page.fill('#wl-screen .wl-in[data-j="0"][data-f="berat"]', '80');
    await page.click('#wl-screen .wl-ck >> nth=0');
    await page.waitForTimeout(400);
    check((await page.locator('#wl-screen .wl-in[data-f="berat"][placeholder="80"]').count()) === 4 && (await page.locator('#wl-screen .wl-tr.done').count()) === 1, 'table: 80 kg carries to all four sets and ✓ ticks the first');
    const restPh = await page.locator('#wl-rest').boundingBox();
    check(await visible(page, '#wl-rest') && restPh && restPh.y + restPh.height <= MOBILE.height && restPh.x >= 0 && restPh.x + restPh.width <= MOBILE.width, 'rest timer (phone): starts after a tick and sits on screen');
    await page.evaluate(() => { window.__realNow = Date.now; Date.now = () => window.__realNow() + 100000; });
    await page.waitForTimeout(700);
    check(/set berikutnya/i.test(await page.textContent('#wl-rest')), 'rest timer: says "Set berikutnya" when it ends');
    await page.evaluate(() => { Date.now = window.__realNow; });
    await page.click('#wl-screen .wl-ck >> nth=1');
    await page.waitForTimeout(300);
    await page.click('#wl-screen .wl-ck >> nth=1');
    await page.waitForTimeout(300);
    check((await page.locator('#wl-screen .wl-tr.done').count()) === 1, 'table: tapping ✓ on a ticked row again undoes it');
    await page.click('#wl-screen .wl-ck >> nth=1');
    await page.waitForTimeout(300);
    const wlTouchPh = await page.locator('#wl-screen button:visible').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width && r.height < 43.5).length);
    check(wlTouchPh === 0 && (await overflowX(page)) <= 0, 'live workout (phone): every button is at least 44 px, no sideways scroll');
    await shot(page, 'portal-mobile-live-workout');
    // Tutup → draf tersimpan → bar "Lanjut" → kembali dengan dua set tercentang.
    await page.click('#wl-screen .wl-top .icon-btn');
    await page.waitForTimeout(500);
    check(!(await visible(page, '#wl-screen')) && await visible(page, '#wl-resume') && (await page.textContent('#wl-resume')).includes('Hari B'), 'draft: closing keeps the workout and shows the resume bar');
    await shot(page, 'portal-mobile-resume');
    check(await page.evaluate(() => Object.keys(localStorage).some(k => k.indexOf('xnk_wl_m:') === 0)), 'draft: kept on the device');
    const resBox = await page.locator('#wl-resume').boundingBox(), tabBox = await page.locator('#tabbar').boundingBox();
    check(resBox && tabBox && resBox.y + resBox.height <= tabBox.y + 1, 'draft: the resume bar sits above the tab bar');
    await page.click('#wl-resume button:has-text("Lanjut")');
    await page.waitForTimeout(600);
    check(await visible(page, '#wl-screen') && (await page.locator('#wl-screen .wl-tr.done').count()) === 2, 'draft: "Lanjut" brings back the two ticked sets');
    await page.click('#wl-screen .wl-ck >> nth=2');
    await page.click('#wl-screen .wl-ck >> nth=3');
    await page.waitForTimeout(300);
    await page.click('#wl-finish-btn');
    await page.waitForTimeout(400);
    const faceBad = await page.locator('#wls-body .wl-face').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width < 43.5 || r.height < 43.5).length);
    check(faceBad === 0 && (await overflowX(page)) <= 0, 'finish (phone): the five faces are big enough and fit');
    await shot(page, 'portal-mobile-finish');
    await page.click('#wls-body .wl-face >> nth=4');
    await page.click('#wl-save-btn');
    await page.waitForTimeout(1200);
    check(env.sheet('WorkoutLog') && env.sheet('WorkoutLog').rows.filter(r => r[1] === 'PT-A' && r[7] === 'Squat').length === 4, 'workout: the client saves four sets');
    const cSes = env.sheet('WorkoutSessions').rows.find(r => r[1] === 'PT-A' && r[10] === 'klien');
    check(!!cSes && cSes[8] === 5 && cSes[4] === 'Hari B' && cSes[7] !== '', 'workout: the client workout keeps day, feeling and duration');
    check(await visible(page, '#sheet-share'), 'finish: the client sees the share card first');
    await page.click('#share-summary');
    check(await visible(page, '#modal-wl') && (await page.textContent('#wls-foot')).includes('Kirim ke coach'), 'finish: the client can send the workout to the coach on WhatsApp');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(500);
    check(!(await visible(page, '#wl-resume')), 'draft: the resume bar is gone after saving');
    // Sinyal hilang: simpan masuk antrean, bar "belum terkirim", kirim ulang berhasil.
    await setNetDown(page, true);
    await page.evaluate(() => window.workoutOpenClient(undefined, true));
    await page.waitForTimeout(800);
    check(await visible(page, '#wl-screen') && (await page.textContent('#wl-sub')).startsWith('Catat ') && !(await page.textContent('#wl-sub')).includes(':'), 'backfill: yesterday, no stopwatch clock');
    await page.click('#wl-more-btn');
    await page.waitForTimeout(300);
    check((await page.textContent('#wls-body')).includes('Ganti tanggal') && (await page.textContent('#wls-body')).includes('Pengaturan latihan') && (await page.textContent('#wls-body')).includes('Buang latihan'), 'top menu: routine, date, add, settings and discard live behind ⋯');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.click('#wl-screen .wl-ex button:has-text("Centang semua")');
    await page.waitForTimeout(300);
    await page.click('#wl-finish-btn');
    await page.waitForTimeout(400);
    await page.click('#wl-save-btn');
    await page.waitForTimeout(900);
    check(await visible(page, '#wl-resume') && (await page.textContent('#wl-resume')).includes('belum terkirim') && (await page.evaluate(() => JSON.parse(localStorage.getItem('xnk_wl_queue') || '[]').length)) === 1, 'offline: the save waits in the queue with a "belum terkirim" bar');
    await setNetDown(page, false);
    await page.waitForTimeout(3200);
    await page.click('#wl-resume button:has-text("Kirim ulang")');
    await page.waitForTimeout(1200);
    const yIso = env.call('_addDaysIso_', env.call('_todayWib_'), -1);
    check(env.sheet('WorkoutLog').rows.some(r => r[1] === 'PT-A' && r[2] === yIso) && (await page.evaluate(() => localStorage.getItem('xnk_wl_queue'))) === null, 'offline: "Kirim ulang" sends the queued workout and clears the queue');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.evaluate(() => window.navigate('public-dashboard'));
    await page.waitForTimeout(500);
    check(await visible(page, '#pub-today-wl') && (await page.textContent('#pub-today-wl')).includes('Tercatat'), 'Beranda: "Latihan hari ini" shows today as logged');
    await page.evaluate(() => window.navigate('public-progress'));
    await page.waitForTimeout(600);
    check((await page.locator('#pub-workout-wrap .wk-sum').count()) === 1 && (await page.locator('#pub-workout-wrap svg.pg-chart').count()) >= 1 && (await page.textContent('#pub-workout-wrap')).includes('Squat') && (await overflowX(page)) <= 0, 'workout charts: Progres shows the strength picker and weekly volume, no sideways scroll');
    await page.evaluate(() => window.navigate('public-program'));
    await page.waitForTimeout(400);
    await page.evaluate(() => window.navigate('public-dashboard'));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.navigate('public-progress'));
    await page.waitForTimeout(500);
    await page.evaluate(() => window.loadMyProgress(true));
    await page.waitForTimeout(800);
    check(!(await visible(page, '#sheet-badge')), 'portal: the same badge is not celebrated again');
    await page.evaluate(() => window.setPgSeg('riwayat'));   // badge dan tantangan ada di sub-tab Riwayat
    check(await visible(page, '#pub-badges-wrap') && (await page.locator('#pub-badges-wrap .pg-badge').count()) === 11 && (await overflowX(page)) <= 0, 'portal: the Pencapaian card shows all 11 badges without sideways scroll');
    check((await page.locator('#pub-badges-wrap .pg-badge.earned').count()) >= 1 && (await page.locator('#pub-badges-wrap .pg-badge.locked').count()) >= 1, 'portal: earned badges are solid and locked ones are faded');
    const streakTxt = await page.textContent('#pub-badges-wrap');
    check(streakTxt.includes('berturut-turut') || streakTxt.includes('Mulai streak'), 'portal: the streak line is shown');
    const lockedOpacity = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#pub-badges-wrap .pg-badge.locked')).opacity));
    check(lockedOpacity < 0.6, 'portal: locked badges are visibly faded');
    check((await overflowX(page)) <= 0, 'portal: the Pencapaian card has no sideways scroll');
    check(!(await page.textContent('#pub-insights-card, body').then(t => t.includes('Selesaikan 24 sesi')).catch(() => false)), 'portal: the old separate badge tiles are gone');
    check((await page.textContent('#pub-badges-wrap')).includes('Tantangan bulan ini') && await visible(page, '#pub-badges-wrap .challenge-bar'), 'portal: the monthly challenge card shows on the Progres tab');

    // ── Penilaian cepat dan evaluasi paket (Fase I3) ────────────────────────────
    // Data uji: SCH-H1 selesai 3 hari lalu (paling baru), jadi portal menanyakan penilaiannya.
    await page.evaluate(() => window.navigate('public-dashboard'));
    await page.waitForTimeout(400);
    const fbRefresh = async () => { await page.evaluate(() => window.refreshPortalSchedules().then(() => window.updateUI())); await page.waitForTimeout(700); };
    await fbRefresh();
    check(await visible(page, '#pub-feedback-card') && (await page.textContent('#pub-feedback-card')).includes('Bagaimana sesi tadi?'), 'feedback: a recently finished session asks "Bagaimana sesi tadi?"');
    const starBox = await page.locator('#pub-feedback-card .star').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width < 43.5 || r.height < 43.5).length);
    check(starBox === 0 && (await page.locator('#pub-feedback-card .star').count()) === 5, 'feedback: five stars, each at least 44 px');
    check((await overflowX(page)) <= 0, 'feedback: the card has no sideways scroll');
    await page.click('#pub-feedback-card .star[data-v="5"]');
    await page.waitForTimeout(700);
    const rrow = env.sheet('SessionRatings').rows.find(r => r[1] === 'SCH-H1');
    check(!!rrow && rrow[2] === 'PT-A' && rrow[4] === 5, 'feedback: one tap on the fifth star saves a 5-star rating');
    check(await visible(page, '#fb-comment') && (await page.textContent('#pub-feedback-card')).includes('Terima kasih'), 'feedback: after the tap the card thanks and offers an optional sentence');
    await page.fill('#fb-comment', 'Latihannya seru');
    await page.waitForTimeout(3300);   // the server keeps a 3 s gap between two saves of the same client
    await page.click('#fb-send');
    await page.waitForTimeout(900);
    check(env.sheet('SessionRatings').rows.find(r => r[1] === 'SCH-H1')[5] === 'Latihannya seru' && !(await visible(page, '#pub-feedback-card')), 'feedback: the sentence is saved and the card goes away');
    // Paket habis: kartu evaluasi paket membuka lembar dengan ringkasan, bintang per aspek, dan Perpanjang.
    const usedBefore = env.memberRow('PT-A')[9];
    env.memberRow('PT-A')[9] = env.memberRow('PT-A')[8];
    await fbRefresh();
    check(await visible(page, '#pub-feedback-card') && (await page.textContent('#pub-feedback-card')).includes('Evaluasi paket'), 'evaluation: a finished package shows the "Evaluasi paket" card');
    await page.click('#pub-feedback-card .btn-primary');
    await page.waitForTimeout(900);
    check(await visible(page, '#modal-pkg-eval') && (await page.locator('#pe-body .stars').count()) === 5, 'evaluation: the sheet shows five rated aspects');
    await page.click('#pe-send');
    check((await page.textContent('#pe-err')).includes('Beri bintang untuk motivasi'), 'evaluation: sending without stars names what is missing');
    for (const key of ['motivasi', 'keselamatan', 'kepuasan', 'komunikasi', 'profesionalisme']) await page.click('#pe-st-' + key + ' .star[data-v="4"]');
    await page.fill('#pe-comment', 'Terima kasih coach');
    check((await overflowX(page)) <= 0, 'evaluation: the sheet has no sideways scroll on the phone');
    const peBtn = await page.locator('#pe-foot .btn').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.height < 43.5).length);
    check(peBtn === 0, 'evaluation: footer buttons are at least 44 px');
    await page.click('#pe-send');
    await page.waitForTimeout(900);
    const erow = env.sheet('PackageEvaluations').rows[1];
    check(!!erow && erow[1] === 'PT-A' && erow[4] === 4 && erow[9] === 'Terima kasih coach', 'evaluation: the answers are saved for the right client');
    check(!(await page.textContent('#pub-feedback-slot')).includes('Evaluasi paket'), 'evaluation: the package card is gone once the package is evaluated');
    // Saklar: dimatikan, kartu hilang untuk sisa pengecekan.
    env.memberRow('PT-A')[9] = usedBefore;
    env.props.FEEDBACK_ENABLED = 'false';
    await fbRefresh();
    check(!(await visible(page, '#pub-feedback-card')), 'feedback: the owner switch hides the cards');

    // ── Tambah ke kalender (Fase I4) ───────────────────────────────────────────
    const calId = await page.evaluate(() => (window.schedules.filter(s => new Date(s.start) > new Date())[0] || {}).id);
    check(!!calId && (await page.locator('#pub-next-cal').count()) === 1, 'calendar: the next-session card has a calendar button');
    await page.evaluate(id => window.openAddToCalendar([id]), calId);
    await page.waitForTimeout(500);
    check(await visible(page, '#modal-add-cal') && await visible(page, '#cal-google') && await visible(page, '#cal-ics'), 'calendar: the sheet offers Google Kalender and .ics');
    const gUrl = await page.getAttribute('#cal-google', 'href');
    check(/^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&text=Sesi%20latihan%20XNK&dates=\d{8}T\d{6}Z\/\d{8}T\d{6}Z/.test(gUrl), 'calendar: the Google link carries the title and UTC start/end');
    const calBtn = await page.locator('#modal-add-cal .btn').evaluateAll(els => els.map(e => e.getBoundingClientRect()).filter(r => r.width && r.height < 43.5).length);
    check(calBtn === 0 && (await overflowX(page)) <= 0, 'calendar: buttons are at least 44 px and nothing scrolls sideways');
    const dl = page.waitForEvent('download');
    await page.click('#cal-ics');
    const download = await dl;
    const icsText = fs.readFileSync(await download.path(), 'utf8');
    check(download.suggestedFilename() === 'sesi-xnk.ics' && icsText.startsWith('BEGIN:VCALENDAR\r\n') && icsText.includes('\r\nEND:VCALENDAR\r\n'), 'calendar: the .ics file downloads with CRLF lines');
    check(icsText.includes('UID:' + calId + '@xnk.my.id') && /DTSTART:\d{8}T\d{6}Z/.test(icsText) && icsText.includes('SUMMARY:Sesi latihan XNK') && icsText.includes('TRIGGER:-PT1H'), 'calendar: the event has a stable UID, UTC times, a title and a 1-hour alarm');
    const multi = await page.evaluate(() => window.buildIcs([{ id: 'A', start: '2030-01-07T00:00:00.000Z', end: '2030-01-07T01:00:00.000Z', coachName: 'Rizky, "Coach"; Satu' }, { id: 'B', start: '2030-01-08T00:00:00.000Z' }], new Date('2030-01-01T00:00:00Z')));
    check((multi.match(/BEGIN:VEVENT/g) || []).length === 2 && multi.includes('DTSTART:20300107T000000Z') && multi.includes('DTEND:20300108T010000Z'), 'calendar: several sessions make one file, a missing end defaults to one hour');
    check(multi.split('\r\n').every(l => l.length <= 75), 'calendar: long lines are folded to 75 characters');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);

    // ── Progres klien (Fase D1) ────────────────────────────────────────────────
    await page.evaluate(() => { window.navigate('public-progress'); window.setPgSeg('ukuran'); });   // grafik dan tombol Catat ada di sub-tab Ukuran
    await page.waitForTimeout(600);
    check(await visible(page, '#pub-progress-wrap') && (await page.textContent('#pub-progress-wrap')).includes('Belum ada catatan'), 'portal: the Progres card starts with a friendly empty state');
    await page.evaluate(() => window.navigate('public-dashboard'));
    await page.waitForTimeout(600);
    check(await page.evaluate(() => window.myX.notif.items.some(x => x.id === 'kesehatan')), 'portal: the bell asks for the health form until one is submitted');
    await page.evaluate(() => window.navigate('public-more'));
    await page.waitForTimeout(400);
    await page.click('#view-public-more .px-tile:has-text("Coach")');
    await page.waitForTimeout(700);
    check((await page.evaluate(() => window.currentView)) === 'public-coaches' && (await page.textContent('#view-public-coaches')).includes('Rizky'), 'the Coach tile on Saya opens the coach page');
    await page.evaluate(() => window.navigate('public-dashboard'));
    await page.waitForTimeout(500);
    const homeOrder = await page.evaluate(() => ['pub-next-session-card', 'pub-todo', 'pub-weekx', 'pub-pack-card'].map(id => { const e = document.getElementById(id); return e ? Math.round(e.getBoundingClientRect().top + document.getElementById('main-scroll-area').scrollTop) : -1; }));
    check(homeOrder.every((y, i) => y >= 0 && (i === 0 || y > homeOrder[i - 1])) && (await page.locator('#pub-weekx .week-x > div').count()) === 7, 'portal home: next session, to-do list, week strip, package card in that order ' + JSON.stringify(homeOrder));
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'portal home: no sideways page scroll');
    await shot(page, 'portal-mobile-home-premium');
    await page.evaluate(() => window.openMyProfile());
    await page.waitForTimeout(600);
    check((await page.textContent('#sheet-my-profile')).includes('Keluar') && (await page.textContent('#sheet-my-profile')).includes('Sisa sesi'), 'portal: "Profil saya" sheet shows identity, numbers and logout');
    await shot(page, 'portal-mobile-my-profile');
    // Kartu hitam tidak boleh diperas oleh kolom flex sheet (nama, paket, Ganti foto ikut terlihat).
    const pfHero = await page.evaluate(() => {
      const hero = document.querySelector('#my-profile-body .portal-hero'), last = hero && hero.lastElementChild;
      if (!hero) return null;
      const hr = hero.getBoundingClientRect(), lr = last.getBoundingClientRect();
      return { fits: lr.bottom <= hr.bottom + 1, body: document.getElementById('my-profile-body').scrollWidth <= document.getElementById('my-profile-body').clientWidth + 1 };
    });
    check(pfHero && pfHero.fits && pfHero.body, 'portal: "Profil saya" hero card is not squeezed (button inside the card, no sideways scroll)');
    await page.evaluate(() => window.closeModal());
    await page.waitForTimeout(400);
    await page.evaluate(() => window.navigate('calendar'));
    await page.waitForTimeout(500);
    check(await visible(page, '#pub-sched-hero.gfx-geo') && (await page.locator('#pub-sched-hero .ath-stats > div').count()) >= 2, 'portal Jadwal: black summary card with the geometric graphic above the calendar');
    await page.evaluate(() => window.navigate('public-progress'));
    await page.waitForTimeout(400);
    await page.click('#pub-progress-wrap .btn-primary');
    await page.waitForTimeout(600);
    check(await visible(page, '#sheet-progress'), 'portal: "Catat hari ini" opens the entry sheet');
    check((await page.getAttribute('#pg-berat', 'inputmode')) === 'decimal' && (await page.getAttribute('#pg-pinggang', 'inputmode')) === 'decimal', 'portal: weight and waist open the decimal keypad');
    check(!(await visible(page, '#pg-date-field')), 'portal: a client cannot pick the date (always today)');
    await page.click('#pg-save-btn');
    check((await page.textContent('#pg-err')).includes('Isi minimal satu ukuran'), 'portal: saving an empty form explains what to fill');
    await page.fill('#pg-berat', '10');
    await page.click('#pg-save-btn');
    check((await page.textContent('#pg-err')).includes('antara 20 dan 300'), 'portal: an impossible weight is refused with a clear message');
    await page.fill('#pg-berat', '');
    check(!(await visible(page, '#pg-lenganKiri')), 'portal: the extra body measures start folded away');
    await page.click('#pg-more > summary');
    await page.fill('#pg-lenganKiri', '5');
    await page.click('#pg-save-btn');
    check((await page.textContent('#pg-err')).includes('Lengan kiri harus antara 10 dan 80') && (await page.evaluate(() => document.getElementById('pg-more').open)), 'portal: a bad arm value is refused and the extra measures open');
    await page.fill('#pg-lenganKiri', '');
    await page.fill('#pg-berat', '');
    const bigFont = await page.evaluate(() => ['pg-berat', 'pg-pinggang'].every(id => parseFloat(getComputedStyle(document.getElementById(id)).fontSize) >= 16));
    check(bigFont, 'portal: entry fields are 16 px or larger (no iOS zoom)');
    const pastDay = env.call('_addDaysIso_', env.call('_todayWib_'), -6);
    env.call('saveMemberMeasurement', env.adminToken(), 'PT-A', { tanggal: pastDay, berat: 74.5, pinggang: 84 });
    await page.fill('#pg-berat', '72,4');
    await page.fill('#pg-pinggang', '80');
    await page.click('#pg-save-btn');
    await page.waitForTimeout(700);
    const prow = env.sheet('Progress').rows.find(r => r[2] === env.call('_todayWib_') && r[1] === 'PT-A');
    check(!!prow && prow[3] === 72.4 && prow[4] === 80 && prow[5] === 'klien', 'portal: the entry is saved for the logged-in client (72,4 kg, comma accepted)');
    await page.evaluate(() => window.loadMyProgress(true));
    await page.waitForTimeout(500);
    const ptxt = await page.textContent('#pub-progress-wrap');
    check(ptxt.includes('72,4') && ptxt.includes('−2,1 kg sejak'), 'portal: shows the latest value and the change since the first entry');
    check((await page.locator('#pub-progress-wrap svg.pg-chart').count()) === 2, 'portal: a line chart for weight and one for waist');
    const chartBox = await page.locator('#pub-progress-wrap svg.pg-chart').first().boundingBox();
    check(!!chartBox && chartBox.width <= MOBILE.width && chartBox.height > 60, 'portal: the chart fits the phone width (' + Math.round(chartBox && chartBox.width) + ' px)');
    await page.locator('#pub-progress-wrap .pg-block').first().locator('.pg-dot').last().click();
    check((await page.textContent('#toast-msg')).includes('72,4'), 'portal: tapping a dot shows its value');
    // Foto
    await page.click('#pub-progress-wrap .btn-outline');
    await page.waitForTimeout(600);
    check(await visible(page, '#sheet-progress-photos') && (await page.textContent('#pg-photo-list')).includes('Belum ada foto'), 'portal: the photo sheet opens with an empty list and a privacy note');
    const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    await page.click('#pg-side-samping');
    await page.setInputFiles('#pg-photo-input', { name: 'foto.png', mimeType: 'image/png', buffer: PNG1 });
    await page.waitForTimeout(1200);
    check(env.files.length === 1 && env.files[0].sharing === null, 'portal: the photo is uploaded to Drive and is not shared by link');
    check(env.sheet('ProgressPhotos').rows[1][3] === 'samping' && env.sheet('ProgressPhotos').rows[1][1] === 'PT-A', 'portal: the photo is recorded for this client on the chosen side');
    check((await page.textContent('#pg-photo-list')).includes('Samping'), 'portal: the new photo appears in the list');
    const photoBad = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-progress-photos button, #sheet-progress-photos .chip')).map(e => e.getBoundingClientRect()).filter(r => r.width && (r.height < 43.5 || r.width < 43.5)).length);
    check(photoBad === 0, 'portal: photo sheet buttons are at least 44 px');
    await page.click('#pg-photo-list .btn');
    await page.waitForTimeout(800);
    check(((await page.getAttribute('#pg-view-img', 'src')) || '').startsWith('data:image/'), 'portal: viewing a photo loads it as a private data URL');
    await page.click('#pg-view-del');
    await page.waitForTimeout(300);
    await page.click('#btn-confirm-modal-yes');
    await page.waitForTimeout(800);
    check(env.files[0].trashed === true && env.sheet('ProgressPhotos').rows.length === 1, 'portal: deleting a photo trashes the Drive file');
    check((await overflowX(page)) <= 0, 'portal: Progres screens have no sideways scroll');
    await shot(page, 'portal-mobile-progress');
    await page.click('#sheet-progress-photos .icon-btn').catch(() => {});
    await page.waitForTimeout(500);

    // Book through a free time slot on the Jadwal tab.
    await page.evaluate(() => window.navigate('calendar'));
    await page.waitForTimeout(400);
    const day = inDays(5).slice(0, 10);
    await page.evaluate(d => window.selectDate(d), day);
    await page.waitForTimeout(400);
    check((await page.locator('#day-panel .slot:not([disabled])').count()) > 0, 'free time slots listed for the chosen day');
    await shot(page, 'portal-mobile-calendar');
    const mineRows = () => env.sheet('Schedules').rows.filter(r => r[1] === 'PT-A').length;
    const rowsBefore = mineRows();
    await page.locator('#day-panel .slot:not([disabled])').first().click();
    await page.waitForTimeout(500);
    check(await visible(page, '#bk-screen') && (await page.textContent('#bk-title')).includes('Booking sesi') && (await page.textContent('#bk-screen .bk-count')).includes('3 dari 3'), 'tapping a slot opens the booking screen on its last step (day and hour already chosen)');
    const dayLabel = new Date(day + 'T12:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
    check((await page.textContent('#bk-summary')).includes(dayLabel), 'booking: the summary shows the chosen date (' + dayLabel + ')');
    const bkBtns = await page.locator('#bk-screen button').evaluateAll(els => els.filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().height)));
    check(bkBtns.every(x => x >= 44) && (await overflowX(page)) <= 0, 'booking: buttons are at least 44 px and nothing scrolls sideways (' + bkBtns.join(', ') + ')');
    await shot(page, 'portal-mobile-booking');
    const callsBeforeBook = calls.length;
    await page.click('#bk-next');
    await page.waitForTimeout(700);
    check(mineRows() === rowsBefore + 1 && !(await visible(page, '#bk-screen')), 'booking is saved for the logged-in client and the booking screen closes');
    const booked = env.sheet('Schedules').rows.filter(r => r[1] === 'PT-A').pop();
    check(!!booked && booked[7] === 'unread' && new Date(booked[4]).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }) === day, 'booking: the new row is on the chosen day and marked new for the coach');
    await page.waitForTimeout(600); await page.evaluate(() => { const s = document.getElementById('modal-add-cal'); if (s && !s.classList.contains('hide')) window.closeModal(); }); await page.waitForTimeout(350);   // booking offers "Tambah ke kalender" (I4)
    const bookCalls = calls.slice(callsBeforeBook).filter(c => c !== 'getOpenSlots');
    check(bookCalls.length === 1 && bookCalls[0] === 'clientBookSchedule', 'booking is one server call (no pre-check, no reload afterwards): ' + bookCalls.join(','));
    check(await page.evaluate(id => window.schedules.some(s => s.id === id && s.memberId === 'PT-A'), booked && booked[0]), 'the new booking is on screen straight from the answer');
    check((await page.textContent('#toast-msg')).includes('Booking terkirim'), 'booking: "Booking terkirim ke coach!"');

    // "+" → Booking sesi walks the three steps: day, hour, check.
    const day6 = inDays(6).slice(0, 10);
    await page.evaluate(() => window.handleFabClick());
    await page.waitForTimeout(500);
    check(await visible(page, '#bk-screen') && (await page.textContent('#bk-screen .bk-count')).includes('1 dari 3') && (await page.locator('#bk-screen .step-bar i.on').count()) === 1, 'booking: "+" opens step 1 of 3 (Pilih hari)');
    await page.click('#bk-next');
    await page.waitForTimeout(300);
    check((await page.textContent('#bk-screen .bk-count')).includes('1 dari 3') && (await page.textContent('#toast-msg')).includes('Pilih hari'), 'booking: Lanjut without a day asks for one');
    // The calendar shows one month from today, so near the end of a month only a few days are left to tap
    // (27 Nov: 27–30). Check the rule itself against the client's own free hours, not a fixed count.
    const cal = await page.evaluate(() => {
      const map = window.openSlotsByDate || {};
      const free = k => !(window.myHoldBlocks && window.myHoldBlocks(k)) && Object.values(map[k] || {}).some(n => n > 0);
      const cells = [...document.querySelectorAll('#bk-screen .bk-day')];
      const taps = cells.filter(c => !c.classList.contains('off'));
      const dates = taps.map(b => ((b.getAttribute('onclick') || '').match(/'(\d{4}-\d{2}-\d{2})'/) || [])[1] || '');
      const month = (dates[0] || '').slice(0, 7);
      const key = c => month + '-' + String(c.textContent.trim()).padStart(2, '0');
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
      const inMonth = cells.map(key), past = inMonth.filter(k => k < today);
      return { taps: taps.length, expected: inMonth.filter(free).length, tapsFree: dates.every(d => d && free(d)),
        offNotFree: cells.filter(c => c.classList.contains('off')).every(c => !free(key(c))),
        pastOff: past.every(k => cells.find(c => key(c) === k).classList.contains('off')) };
    });
    check(cal.taps >= 1 && cal.taps === cal.expected && cal.tapsFree && cal.offNotFree && cal.pastOff, 'booking: days with free hours can be tapped, past or full days cannot ' + JSON.stringify(cal));
    await page.evaluate(d => window.bkPick('hari', d), day6);
    await page.waitForTimeout(200);
    check((await page.textContent('#bk-day-note')).includes('jam kosong'), 'booking: the chosen day shows how many hours are free');
    await shot(page, 'portal-mobile-booking-hari');
    await page.click('#bk-next');
    await page.waitForTimeout(300);
    check((await page.textContent('#bk-screen .bk-count')).includes('2 dari 3') && (await page.locator('#bk-screen .bk-slot:not(.off)').count()) >= 1, 'booking: step 2 lists the free hours of that day');
    await shot(page, 'portal-mobile-booking-jam');
    await page.click('#bk-screen .bk-slot:has-text("10.00")');
    await page.click('#bk-next');
    await page.waitForTimeout(300);
    check((await page.textContent('#bk-summary')).includes('10.00 – 11.00') && (await page.textContent('#bk-next')).trim() === 'Booking', 'booking: step 3 shows the day and hour to confirm');
    await page.click('#bk-back');
    await page.waitForTimeout(300);
    check((await page.textContent('#bk-screen .bk-count')).includes('2 dari 3'), 'booking: back returns to the previous step');
    await page.click('#bk-next');
    await page.waitForTimeout(300);
    await page.click('#bk-next');
    await page.waitForTimeout(700);
    check(!!env.sheet('Schedules').rows.find(r => r[1] === 'PT-A' && String(r[4]).startsWith(day6 + 'T03:00')), '"+" booking is saved at the chosen day and hour');
    await page.waitForTimeout(600); await page.evaluate(() => { const s = document.getElementById('modal-add-cal'); if (s && !s.classList.contains('hide')) window.closeModal(); }); await page.waitForTimeout(350);   // booking offers "Tambah ke kalender" (I4)
    // "Ubah" on an own session opens the same screen with the old time shown.
    const upId = await page.evaluate(() => (window.schedules.filter(s => s.memberId === 'PT-A' && new Date(s.start) > new Date(Date.now() + 86400000 * 2))[0] || {}).id);
    await page.evaluate(id => window.openRescheduleModal(id), upId);
    await page.waitForTimeout(400);
    check(await visible(page, '#bk-screen') && (await page.textContent('#bk-title')).includes('Ubah jadwal') && (await page.textContent('#bk-screen .bk-body')).includes('Jadwal lama'), 'reschedule: "Ubah" opens the same three steps and shows the old time');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    check(!(await visible(page, '#bk-screen')), 'booking: Esc closes the screen');

    await page.evaluate(() => window.navigate('public-coaches'));
    await page.waitForTimeout(400);
    await page.waitForTimeout(500);
    const coachPage = await page.textContent('#view-public-coaches');
    check(coachPage.includes('Rizky') && coachPage.includes('Booking'), 'portal Coach tab is one profile page in solo mode');
    check(await visible(page, '#coach-profile-page .card-ink.coach-hero'), 'portal coach page: ink hero');
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'portal coach page: no sideways page scroll');
    check((await page.locator('#coach-profile-page .btn-row .btn').evaluateAll(els => els.every(e => e.getBoundingClientRect().height >= 44))), 'portal coach page: buttons are 44 px or taller');
    await shot(page, 'portal-mobile-coach-premium');
    await page.locator('#coach-profile-page .btn-inverse').first().click();
    check(await page.evaluate(() => window.coachWa('6281112223334')) === '6281112223334', "client WhatsApp to a coach goes to that coach's own number (owner 2026-12-17)");
    check(await page.evaluate(() => window.coachWa('')) === '6288221254305', "xnk.my.id: a coach without a number falls back to the owner's number");
    const waTo = await page.evaluate(() => window.coachPhoneById((window.coaches[0] || {}).id));
    check((await page.evaluate(() => window.__opened.map(w => w.location.href))).some(u => u.startsWith('https://wa.me/' + waTo)), '"Chat WA" on the coach page opens WhatsApp to the coach\'s number');
    await shot(page, 'portal-mobile-coaches');
    await page.evaluate(() => window.navigate('public-catalog'));
    await page.waitForTimeout(400);
    check((await page.locator('#pricelist-container .btn').count()) > 0, 'package catalog lists packages');
    await shot(page, 'portal-mobile-catalog');
    // Banyak jenis paket: bar digeser di dalam, tidak kepotong tepi layar (Zan 2026-12-31).
    await page.evaluate(() => {
      window.__pl = window.priceListData;
      window.priceListData = ['student', 'college', 'regular', 'premium', 'couple', 'core'].map((k, i) => Object.assign({}, window.__pl[0], { id: 'Z' + i, kategori: k, namaPaket: k }));
      window.renderPriceCategories();
    });
    await page.waitForTimeout(200);
    const catBar = () => page.evaluate(() => { const e = document.getElementById('category-button-container'), r = e.getBoundingClientRect(), a = e.querySelector('.active').getBoundingClientRect(); return { fit: r.left >= 0 && r.right <= window.innerWidth, scroll: e.scrollWidth > e.clientWidth, seen: a.left >= r.left - 1 && a.right <= r.right + 1 }; });
    const cb1 = await catBar();
    await page.locator('#category-button-container .cat-btn').last().click();
    await page.waitForTimeout(700);
    const cb2 = await catBar();
    check(cb1.fit && cb1.scroll && cb2.fit && cb2.seen, 'package types: the bar stays inside the screen, slides sideways and shows the picked type (' + JSON.stringify([cb1, cb2]) + ')');
    await page.evaluate(() => { window.priceListData = window.__pl; window.renderPriceCategories(); });
    check(noScriptGoogle(await shownUrls(page, navigations)), 'no script.google link shown to the client');

    // Next visit on the same phone: straight in. Changed session key: asked to log in again.
    const token = await page.evaluate(() => localStorage.getItem('xnk_member_token'));
    const again = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: token });
    check((await again.page.evaluate(() => window.publicLoggedMember && window.publicLoggedMember.id)) === 'PT-A', 'next visit on this phone logs in automatically');
    env.memberRow('PT-A')[13] = 'e'.repeat(32);
    const revoked = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: token });
    check(!(await revoked.page.evaluate(() => window.publicLoggedMember)), 'changed session key → old session no longer works');
    check((await revoked.page.textContent('#member-link-message')).includes('nomor WhatsApp'), 'client is told to log in with the WhatsApp number');
    noErrors(errors.concat(again.errors, revoked.errors));
    await context.close(); await again.context.close(); await revoked.context.close();
  })().catch(sectionCrash);
  if (mine('Portal klien · cepat (Fase K): panggilan, salinan, kerangka', 28)) await (async () => {
    const env = richEnv();
    const tokA = env.memberToken(KEY_A), tokB = env.memberToken(KEY_B);
    const TK = 'xnk_member_token', CK = 'xnk_portal_cache';
    // 1) Pembukaan dingin: tepat dua panggilan (bootstrap + more), tidak ada panggilan per-kartu.
    const calls1 = [];
    const cold = await openPage(browser, env, '/Index?view=public', calls1, { [TK]: tokA });
    await cold.page.waitForTimeout(800);
    const reads1 = () => calls1.filter(n => /^get/.test(n) && n !== 'getMyCoach');
    check(reads1().length === 2 && calls1.includes('getPortalBootstrap') && calls1.includes('getPortalMore'), 'fast: opening the portal makes exactly two server calls (' + calls1.join(',') + ')');
    for (const v of ['public-progress', 'public-program', 'public-info', 'public-more', 'public-catalog', 'public-coaches', 'public-dashboard']) {
      await cold.page.evaluate(x => window.navigate(x), v);
      await cold.page.waitForTimeout(350);
    }
    check(reads1().length === 2, 'fast: switching through all seven tabs reads nothing more from the server (' + calls1.join(',') + ')');
    check((await cold.page.textContent('#pub-tasks-wrap, #pub-todo')).length > 0 && (await cold.page.evaluate(() => !!window.myProgram && window.myProgram.state === 'ok' && !!window.myContent && !!window.myTasks)), 'fast: every tab already has its data from the one call');
    const store = await cold.page.evaluate(() => Object.assign({}, localStorage));
    check(!!store[CK] && store[CK].includes('Ani') && !store[CK].includes('openSlots'), 'fast: a copy is kept on the device (own data only, no free-hours grid)');
    await cold.context.close();
    // 2) Salinan ada: layar terisi SEBELUM server menjawab (server sengaja diperlambat 4 detik).
    const calls2 = [];
    const warm = await openPage(browser, env, '/Index?view=public', calls2, store, { delay: { getPortalBootstrap: 4000, getPortalMore: 4000 }, wait: 200, keepCelebration: true });
    await warm.page.waitForTimeout(700);
    check((await warm.page.locator('#pub-todo .todo-row').count()) >= 1 && !(await visible(warm.page, '#global-loader')), 'fast: with a copy, Hari ini shows the client\'s own to-do list while the server is still answering');
    check((await warm.page.locator('#view-public-dashboard .next-x').count()) === 1 && !(await warm.page.locator('#view-public-dashboard .skel').count()), 'fast: the home screen is filled from the copy, no skeletons');
    await warm.page.evaluate(() => window.navigate('public-more'));
    check((await warm.page.textContent('#pub-dash-name')).includes('Ani'), 'fast: the athlete card shows the client\'s own name from the copy');
    await warm.page.evaluate(() => window.navigate('public-program'));
    await warm.page.waitForTimeout(300);
    check((await warm.page.textContent('#pub-program-wrap')).includes('Rutinitas') && !(await warm.page.locator('#pub-program-wrap .skel').count()), 'fast: other tabs also open filled while the server is slow');
    check(!(await visible(warm.page, '#sheet-badge')), 'fast: a badge celebration never comes from the copy, only from fresh data');
    await warm.page.waitForTimeout(4500);
    check(calls2.length === 1 && calls2[0] === 'getPortalBootstrap', 'fast: with an up-to-date copy only the bootstrap is called (' + calls2.join(',') + ')');
    // 2b) Ada perubahan di server (versi berbeda): getPortalMore dipanggil lagi.
    env.call('saveMyMeasurement', tokA, { berat: 71 });
    const calls2b = [];
    const changed = await openPage(browser, env, '/Index?view=public', calls2b, Object.assign({}, store, await warm.page.evaluate(() => Object.assign({}, localStorage))), { wait: 1200, keepCelebration: true });
    check(calls2b.includes('getPortalMore'), 'cache: after a change on the server the portal fetches the data again (' + calls2b.join(',') + ')');
    // 2c) Tanpa sinyal: catat makan tampil "belum terkirim", lalu terkirim sekali saat sinyal kembali.
    await changed.context.close();
    // Data gizi lengkap supaya kartu "Dimakan hari ini" tampil.
    env.call('saveMyNutritionProfile', tokA, { tinggi: '160', jk: 'P', goal: 'turun', pantangan: [], anggaran: 'standar', birthDate: '1995-01-01' });
    const net = { down: false };
    const calls2c = [];
    const off = await openPage(browser, env, '/Index?view=public', calls2c, await warm.page.evaluate(() => Object.assign({}, localStorage)), { wait: 1200, keepCelebration: true, net: net });
    net.down = true;
    await off.page.evaluate(() => { window.navigate('public-program'); window.setLatSeg('makan'); });
    await off.page.waitForTimeout(300);
    const queued = await off.page.evaluate(() => { const n = window.myNutrition; return n && n.log ? null : 'no food log in the portal data'; });
    if (!queued) {
      await off.page.evaluate(() => { window.closeModal(); window.openNutAdd('siang'); });
      await off.page.waitForTimeout(600);   // daftar makanan selesai dimuat (atau gagal) dulu
      await off.page.evaluate(() => window.nutAddOwn(true));
      await off.page.waitForTimeout(300);
      if (!(await visible(off.page, '#nut-own-n'))) console.log('    debug:', await off.page.evaluate(() => ({ body: (document.getElementById('nut-add-body') || { innerHTML: 'none' }).innerHTML.slice(0, 200), open: Array.from(document.querySelectorAll('.sheet.open, .modal.open, [aria-hidden=false]')).map(x => x.id).join(',') })));
      await off.page.fill('#nut-own-n', 'Bakso uji', { timeout: 5000 });
      await off.page.fill('#nut-own-kal', '300');
      await off.page.evaluate(() => window.nutOwnSave());
      await off.page.waitForTimeout(500);
      check((await off.page.textContent('#nut-log-card')).includes('Bakso uji') && (await off.page.textContent('#nut-log-card')).includes('belum terkirim'), 'offline: a food log shows at once, marked as not sent yet');
      net.down = false;
      await off.page.evaluate(() => window.fqFlush());
      await off.page.waitForTimeout(1200);
      check(env.sheet('FoodLog').rows.filter(r => r[5] === 'Bakso uji').length === 1, 'offline: when the signal is back the entry is sent once');
      check(!(await off.page.textContent('#nut-log-card')).includes('belum terkirim'), 'offline: the "not sent" mark goes away');
      // Catatan dari layar offline pembungkus (Tahap 2) masuk antrean aplikasi dan terkirim sekali.
      const tgl = await off.page.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()));
      const item = { id: 'fq-wrap1', kind: 'food', sig: '', date: tgl, entry: { waktu: 'malam', custom: { nama: 'Sate uji', kal: 250 }, jumlah: 1, cid: 'fq-wrap1', tanggal: tgl }, view: { nama: 'Sate uji', porsi: '1 porsi', kal: 250, p: 0, l: 0, k: 0, waktu: 'malam' } };
      await off.page.evaluate(it => { window.offlineImport([it, it]); }, item);
      await off.page.waitForTimeout(1200);
      check(env.sheet('FoodLog').rows.filter(r => r[5] === 'Sate uji').length === 1, 'offline screen: a note made in the wrapper is sent once by the app');
      await off.page.evaluate(it => window.offlineImport([Object.assign({}, it, { id: 'fq-wrap2', sig: 'other-account' })]), item);
      check(!(await off.page.evaluate(() => (localStorage.getItem('xnk_food_queue') || '').includes('fq-wrap2'))), 'offline screen: notes from another account are not imported');
    } else check(false, 'offline: food log check could not run (' + queued + ')');
    await off.context.close();
    // 3) Keluar menghapus salinan.
    await warm.page.evaluate(() => window.logoutPublic());
    await warm.page.waitForTimeout(500);
    check(!(await warm.page.evaluate(k => localStorage.getItem(k), CK)), 'fast: logging out removes the copy from the device');
    await warm.context.close();
    // 4) Salinan akun lain tidak dipakai.
    const calls3 = [];
    const other = await openPage(browser, env, '/Index?view=public', calls3, { [TK]: tokB, [CK]: store[CK] }, { delay: { getPortalBootstrap: 1500, getPortalMore: 1500 }, wait: 300, keepCelebration: true });
    await other.page.waitForTimeout(300);
    const nm = await other.page.evaluate(() => { if (window.publicLoggedMember) window.navigate('public-more'); return (document.getElementById('pub-dash-name') || {}).textContent || ''; });
    check(!nm.includes('Ani'), 'fast: a copy that belongs to another login is never shown');
    await other.page.waitForTimeout(3000);
    await other.page.evaluate(() => window.navigate('public-more'));
    check((await other.page.textContent('#pub-dash-name')).includes('Budi'), 'fast: the right client appears once the server answers');
    await other.context.close();
    // 5) Tanpa salinan: kerangka abu muncul di tab selagi data menyusul.
    const calls4 = [];
    const skel = await openPage(browser, env, '/Index?view=public', calls4, { [TK]: tokA }, { delay: { getPortalMore: 3000 }, wait: 300, keepCelebration: true });
    await skel.page.waitForTimeout(500);
    await skel.page.evaluate(() => window.navigate('public-program'));
    await skel.page.waitForTimeout(300);
    check((await skel.page.locator('#pub-program-wrap .skel').count()) > 0, 'fast: without a copy the Latihan tab shows grey skeletons while the data comes');
    await skel.page.evaluate(() => window.navigate('public-progress'));
    await skel.page.waitForTimeout(300);
    check((await skel.page.locator('#pub-progress-wrap .skel').count()) > 0 && (await overflowX(skel.page)) <= 0, 'fast: the Progres tab shows skeletons too, with no sideways scroll');
    await skel.page.waitForTimeout(3500);
    check(!(await skel.page.locator('#pub-progress-wrap .skel').count()), 'fast: the skeletons are replaced when the data arrives');
    await skel.context.close();
  })().catch(sectionCrash);
  if (mine('Portal klien · tablet sentuh (Fase Y)', 3)) await (async () => {
    const env = richEnv();
    const token = env.memberToken(KEY_A);
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: token }, { viewport: { width: 834, height: 1194 }, touch: true, wait: 1300 });
    const t = await page.evaluate(() => ({ desk: document.documentElement.classList.contains('desk'), rail: Math.round(document.getElementById('sidebar').getBoundingClientRect().width), tab: getComputedStyle(document.getElementById('tabbar')).display, coarse: matchMedia('(pointer: coarse)').matches,
      small: Array.from(document.querySelectorAll('#sidebar .nav-item, #topbar-actions .icon-btn, #topbar-actions .btn')).filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5).length, over: document.documentElement.scrollWidth - innerWidth }));
    check(t.desk && t.rail <= 80 && t.tab === 'none' && t.small === 0 && t.over <= 1, 'tablet (touch, 834×1194): desktop frame with an icon rail, no phone tab bar, touch targets ≥ 44 px ' + JSON.stringify(t));
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);

  for (const scheme of ['light', 'dark']) {
    if (!mine('Portal klien · desktop · ' + scheme, 15)) continue;
    const env = richEnv();
    const token = env.memberToken(KEY_A);
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: token }, { viewport: DESKTOP, colorScheme: scheme, wait: 1300 });
    const homeW = await page.evaluate(() => { const w = document.querySelector('#view-public-dashboard .px-wrap'); return [Math.round(w.getBoundingClientRect().width), getComputedStyle(w).gridTemplateColumns.split(' ').length, document.documentElement.scrollWidth <= innerWidth + 1]; });
    check(homeW[0] <= 1240 && homeW[1] === 2 && homeW[2], scheme + ': Hari ini uses two columns, at most 1240 px wide, on desktop ' + JSON.stringify(homeW));
    if (scheme === 'light') {
      // Fase Y: bingkai ala Mac — sidebar, bilah judul, menu ＋, popover lonceng, klik kanan, Esc.
      check(await page.evaluate(() => document.documentElement.classList.contains('desk') && getComputedStyle(document.getElementById('sidebar')).display !== 'none' && getComputedStyle(document.getElementById('topbar')).height === '52px' && document.getElementById('page-title').textContent === 'Hari ini' && !!document.querySelector('#topbar-actions .desk-tb')), 'desk: Mac-style sidebar and a 52 px title bar with the page title and toolbar buttons');
      await page.click('#nav-plus-btn');
      await page.waitForTimeout(200);
      check((await page.locator('.desk-menu .desk-mi').count()) >= 4 && !(await visible(page, '#sheet-quick-client')), 'desk: ＋ opens a pull-down menu instead of the phone sheet');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      check((await page.locator('.desk-menu').count()) === 0, 'desk: Esc closes the menu');
      await page.click('#nav-bell-btn');
      await page.waitForTimeout(250);
      check(await visible(page, '#desk-notif-pop') && !(await visible(page, '#sheet-notif')), 'desk: the bell opens a popover under the title bar');
      await page.click('#nav-bell-btn');
      await page.waitForTimeout(200);
      check((await page.locator('#desk-notif-pop').count()) === 0, 'desk: clicking the bell again closes the popover');
      await page.evaluate(() => window.navigate('public-program'));
      await page.waitForTimeout(400);
      const rtBox = (await page.locator('#pub-program-wrap .rt-card').count()) ? await page.locator('#pub-program-wrap .rt-card').first().boundingBox() : null;
      if (rtBox) {
        await page.mouse.click(rtBox.x + 40, rtBox.y + 30, { button: 'right' });
        await page.waitForTimeout(200);
        const labels = (await page.locator('.desk-menu .desk-mi').allTextContents()).map(t => t.trim());
        check(labels[0] === 'Mulai' && labels.indexOf('Lihat detail') !== -1, 'desk: right-clicking a routine opens its menu ' + JSON.stringify(labels));
        await page.mouse.click(rtBox.x + rtBox.width + 400, 20);
        await page.waitForTimeout(150);
        check((await page.locator('.desk-menu').count()) === 0, 'desk: clicking outside closes the menu');
      }
      await page.evaluate(() => window.navigate('calendar'));
      await page.waitForTimeout(500);
      if (await page.locator('#pub-upcoming-list .list-item').count()) {
        await page.click('#pub-upcoming-list .list-item .li-title');
        await page.waitForTimeout(500);
        check(await page.evaluate(() => document.getElementById('detail-panel').classList.contains('open') && document.getElementById('detail-title').textContent === 'Sesi latihan' && !!document.querySelector('#pub-upcoming-list .list-item.desk-sel')), 'desk: clicking a session opens it in the right-hand panel and marks the row');
        await page.evaluate(() => window.closeDetail());
        await page.waitForTimeout(500);
        check(!(await page.locator('.desk-sel').count()), 'desk: closing the panel clears the selection');
      }
      await page.evaluate(() => window.bkOpen({}));
      await page.waitForTimeout(600);
      check(await page.evaluate(() => { const w = document.querySelector('#bk-screen .bk-win'); const p = w && w.querySelectorAll('.bk-pane'); return !!w && p.length === 2 && document.getElementById('bk-next').disabled; }), 'desk: booking opens as one two-pane window (calendar | hours), Booking disabled until a day and hour are picked');
      const bkDay = page.locator('#bk-screen .bk-day:not(.off)').first();
      if (await bkDay.count()) {
        await bkDay.click(); await page.waitForTimeout(250);
        const bkSlot = page.locator('#bk-screen .bk-slot:not(.off)').first();
        if (await bkSlot.count()) { await bkSlot.click(); await page.waitForTimeout(250); check(!(await page.evaluate(() => document.getElementById('bk-next').disabled)) && /–/.test(await page.textContent('#bk-sum')), 'desk: picking a day and an hour fills the summary and enables Booking'); }
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      // T-2008…T-2011: halaman tingkat dua di desktop berkolom, tanpa ruang kosong besar.
      await page.evaluate(() => window.navigate('public-pack'));
      await page.waitForTimeout(300);
      check(await page.evaluate(() => { const o = document.getElementById('pack-others'), r = document.getElementById('pack-recent'), hero = document.getElementById('pack-hero'); if (!o || !r || !hero) return false; const a = r.getBoundingClientRect(), b = hero.getBoundingClientRect(); return a.width > 200 && a.left > b.right && o.getBoundingClientRect().top > b.bottom; }), 'desk: Paket saya shows other packages under the hero and recent sessions on the right');
      await page.evaluate(() => window.navigate('public-progress'));
      await page.waitForTimeout(300);
      check(await page.evaluate(() => { const c = document.getElementById('pub-journey-card'), st = c && c.querySelector('.ath-stats'); if (!st) return true; const t = c.querySelector('.px-hero-t').getBoundingClientRect(), s2 = st.getBoundingClientRect(); return s2.left > t.left + 200 && c.getBoundingClientRect().height < 220; }), 'desk: the journey card is a compact strip with numbers beside the headline');
      await page.evaluate(() => window.navigate('public-plan'));
      await page.waitForTimeout(400);
      check(await page.evaluate(() => { const m = document.getElementById('plan-menu'), t = document.getElementById('plan-target'); if (!m || !t) return true; return t.getBoundingClientRect().left > m.getBoundingClientRect().right; }), 'desk: Rencana makan puts the menu left and the target right');
      await page.evaluate(() => window.navigate('public-coaches'));
      await page.waitForTimeout(800);
      check(await page.evaluate(() => { const g = document.querySelector('#coach-profile-page > .stack'); return !!g && getComputedStyle(g).display === 'grid' && getComputedStyle(g).gridTemplateColumns.split(' ').length === 2; }), 'desk: the coach page is two columns');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(300);
      check(await page.evaluate(() => !document.querySelector('.desk-x') || Array.from(document.querySelectorAll('.desk-x')).every(e => getComputedStyle(e).display === 'none')), 'desk: desktop-only blocks are hidden at phone width');
      check(await page.evaluate(() => !document.documentElement.classList.contains('desk') && getComputedStyle(document.getElementById('tabbar')).display !== 'none'), 'desk: narrowing the window to phone width switches back to the phone layout');
      await page.setViewportSize(DESKTOP);
      await page.waitForTimeout(300);
      await page.evaluate(() => window.navigate('public-dashboard'));
      await page.waitForTimeout(300);
      // Tablet, laptop, PC, layar sangat lebar: judul halaman, satu atau dua kolom sesuai lebar isi, tidak ada geser samping.
      for (const vp of [[768, 1024, 1], [1024, 768, 1], [1180, 820, 1], [1280, 720, 2], [1366, 768, 2], [1920, 1080, 2], [2560, 1080, 2]]) {
        await page.setViewportSize({ width: vp[0], height: vp[1] });
        for (const v of ['public-dashboard', 'public-more', 'public-pack', 'public-program', 'public-progress', 'public-food']) {
          await page.evaluate(v => window.navigate(v), v);
          await page.waitForTimeout(250);
          const r = await page.evaluate(v => {
            const view = document.getElementById('view-' + v), head = document.getElementById('page-title'), wrap = view.querySelector('.px-2col');
            const hr = head && document.documentElement.classList.contains('desk') && getComputedStyle(head).opacity === '1' && head.getBoundingClientRect(), cols = wrap ? getComputedStyle(wrap).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
            const widest = Math.max.apply(null, Array.from(view.children).map(c => c.classList.contains('page-head') ? 0 : c.getBoundingClientRect().width));
            return { head: !!(hr && hr.height > 0), cols: wrap ? (getComputedStyle(wrap).display === 'grid' ? cols : 1) : null, widest: Math.round(widest), over: document.documentElement.scrollWidth - innerWidth };
          }, v);
          const okCols = r.cols === null || r.cols === vp[2];
          check(r.head && okCols && r.widest <= 1273 && r.over <= 1, 'layar ' + vp[0] + '×' + vp[1] + ' ' + v + ': title in the desktop title bar, ' + (r.cols === null ? 'grid' : r.cols + ' column(s)') + ', no sideways scroll ' + JSON.stringify(r));
        }
      }
      await page.setViewportSize(DESKTOP);
      await page.evaluate(() => window.navigate('public-dashboard'));
      await page.waitForTimeout(300);
    }
    await shot(page, 'portal-desktop-' + scheme + '-home');
    // Makan on a wide screen (Phase P): two columns, nothing overflows, at 1440 and 1280.
    env.call('saveMyMeasurement', token, { berat: 70, pinggang: 80 });
    env.call('saveMyNutritionProfile', token, { tinggi: '170', jk: 'P', goal: 'turun', pantangan: [], anggaran: 'standar', birthDate: '1996-03-10' });
    await page.evaluate(() => { window.navigate('public-program'); return window.refreshPortalMore(true); });
    await page.waitForTimeout(1000);
    for (const w of [1440, 1280]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.evaluate(() => window.setLatSeg('makan'));
      await page.waitForTimeout(500);
      const mk = await page.evaluate(() => { const p = document.getElementById('pub-makan-pane'); const cs = getComputedStyle(p.querySelector(':scope > .stack') || p.firstElementChild); const cards = Array.from(p.querySelectorAll(':scope > .stack > *')).map(c => c.getBoundingClientRect()); return { cols: cs.display === 'grid' ? String(cs.gridTemplateColumns.split(' ').filter(Boolean).length) : cs.columnCount, over: p.scrollWidth - p.clientWidth, widest: Math.round(Math.max.apply(null, cards.map(r => r.width))), lefts: new Set(cards.map(r => Math.round(r.left))).size, ring: !!p.querySelector('.ring-wrap'), bars: p.querySelectorAll('.meter').length }; });
      check(mk.cols === '2' && mk.over <= 1 && mk.lefts === 2 && mk.ring && mk.bars === 3, scheme + ' ' + w + ': Makan flows in two columns without overflow ' + JSON.stringify(mk));
      if (w === 1440) await shot(page, 'portal-desktop-' + scheme + '-makan');
    }
    await page.setViewportSize(DESKTOP);
    await page.evaluate(() => window.setLatSeg('latihan'));
    await page.evaluate(() => window.navigate('calendar'));
    await page.waitForTimeout(500);
    await shot(page, 'portal-desktop-' + scheme + '-calendar');
    await page.evaluate(() => window.logoutPublic());
    await page.waitForTimeout(700);
    await shot(page, 'portal-desktop-' + scheme + '-login');
    noErrors(errors);
    await context.close();
  }
  // ── Portal: jam yang baru saja terisi → saran jam di dalam sheet (HP) ─────
  if (mine('Portal klien · booking bentrok · HP', 11)) await (async () => {
    const env = seededEnv();
    const calls = [];
    const token = env.memberToken(KEY_A);
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public', calls, { xnk_member_token: token }, { timezoneId: 'Asia/Jakarta', wait: 1300 });
    const slot = wibSlot(4);                       // 10.00–11.00 WIB, 4 hari lagi
    const day = new Date(slot.start).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    await page.evaluate(() => window.navigate('calendar'));
    await page.waitForTimeout(400);
    await page.evaluate(d => window.selectDate(d), day);
    await page.waitForTimeout(400);
    const hour10 = page.locator('#day-panel .slot-grid .slot', { hasText: '10.00' }).first();
    check(await hour10.isEnabled(), 'conflict: 10.00 shows as free in the grid');
    check(/\d+ jam kosong · diperbarui \d{2}\.\d{2}/.test((await page.textContent('#slots-meta')) || ''), 'Jadwal: header says how many hours are free and when the list was updated');
    // Someone else books 10.00 after this screen loaded (the grid still shows it free).
    env.sheet('Schedules').rows.push(['SCH-X1', 'PT-B', 'Budi', '081222222222', slot.start, slot.end, '', 'unread', 'C-1', 'Rizky', '', '']);
    await hour10.click();
    await page.waitForTimeout(500);
    check(await visible(page, '#bk-screen') && (await page.textContent('#bk-summary')).includes('10.00 – 11.00'), 'conflict: tapping the hour opens the booking screen with that hour');
    const callsBefore = calls.length;
    await page.click('#bk-next');
    await page.waitForTimeout(900);
    const conflictCalls = calls.slice(callsBefore).filter(c => c !== 'getOpenSlots');
    check(conflictCalls.join(',') === 'clientBookSchedule', 'conflict: one server call, no pre-check: ' + conflictCalls.join(','));
    check(!(await visible(page, '#bk-screen')), 'conflict: the booking screen makes way for the notice');
    check(await visible(page, '#modal-edit-schedule .conflict-panel'), 'conflict: the sheet stays open with a notice');
    check(((await page.textContent('.conflict-panel .li-title')) || '').includes('Jam 10.00 baru saja terisi'), 'conflict: "Jam 10.00 baru saja terisi"');
    check(!env.sheet('Schedules').rows.some(r => r[1] === 'PT-A' && new Date(r[4]).getTime() === new Date(slot.start).getTime()), 'conflict: nothing was saved for the taken hour');
    const chips = page.locator('.conflict-panel .slot');
    check((await chips.count()) >= 1 && (await chips.count()) <= 3, 'conflict: 1 to 3 other hours are offered (' + (await chips.count()) + ')');
    check(await visible(page, '.conflict-panel [data-act="all"]'), 'conflict: "Lihat semua jam" is offered');
    const small = await page.evaluate(() => Array.from(document.querySelectorAll('.conflict-panel button')).map(b => b.getBoundingClientRect()).filter(r => r.width && r.height < 43.5).length);
    check(small === 0, 'conflict: chips and buttons are at least 44 px');
    check((await overflowX(page)) <= 0, 'conflict: no sideways scroll');
    check(await page.evaluate(() => !document.getElementById('modal-edit-schedule').querySelector('input:disabled, select:disabled, textarea:disabled')), 'conflict: the form is usable again');
    check(await page.evaluate(d => window.openSlotsByDate[d] && window.openSlotsByDate[d]['10:00'] === 0, day), 'conflict: the answer updates the hour grid (10.00 now full)');
    await shot(page, 'portal-mobile-booking-conflict');
    await chips.first().click();
    await page.waitForTimeout(200);
    const btnText = ((await page.textContent('#sch-submit-btn')) || '').trim();
    check(/^Booking .+ · \d{2}\.00$/.test(btnText), 'conflict: tapping a suggestion only selects it; the button reads "' + btnText + '"');
    check(await page.evaluate(() => document.querySelector('.conflict-panel .slot.active') !== null), 'conflict: the chosen suggestion is highlighted');
    const pick = { date: await page.inputValue('#edit-sch-date'), time: await page.inputValue('#edit-sch-time') };
    check(!env.sheet('Schedules').rows.some(r => r[1] === 'PT-A' && r[0] !== 'SCH-A1'), 'conflict: selecting a suggestion does not book yet');
    const callsBefore2 = calls.length;
    await page.click('#form-edit-schedule button[type="submit"]');
    await page.waitForTimeout(900);
    const pickIso = new Date(pick.date + 'T' + pick.time + ':00+07:00').getTime();
    const saved = env.sheet('Schedules').rows.find(r => r[1] === 'PT-A' && new Date(r[4]).getTime() === pickIso);
    check(!!saved && saved[7] === 'unread', 'conflict: the suggested hour is booked (' + pick.date + ' ' + pick.time + ')');
    await page.waitForTimeout(600); await page.evaluate(() => { const s = document.getElementById('modal-add-cal'); if (s && !s.classList.contains('hide')) window.closeModal(); }); await page.waitForTimeout(350);   // booking offers "Tambah ke kalender" (I4)
    check(calls.slice(callsBefore2).join(',') === 'clientBookSchedule', 'conflict: booking the suggestion is one more call: ' + calls.slice(callsBefore2).join(','));
    check(!(await page.evaluate(() => document.getElementById('sheet-layer').classList.contains('open'))), 'conflict: the sheet closes after booking');
    check((await page.textContent('#toast-msg')).includes('Booking terkirim'), 'conflict: "Booking terkirim ke coach!"');

    // Jadwal berulang: tanggal yang sudah terisi → "Lewati tanggal penuh".
    await page.evaluate(d => window.openBookingSheet({ date: d, time: '10:00' }), day);
    await page.waitForTimeout(500);
    check(!(await visible(page, '#modal-edit-schedule .conflict-panel')), 'a new booking sheet starts without the old notice');
    await page.evaluate(() => { const t = document.getElementById('edit-sch-recurring-toggle'); t.checked = true; window.toggleRecurringOptions(); });
    const dow = new Date(day + 'T12:00:00+07:00').getUTCDay();
    await page.click('.recurring-day-btn[data-day="' + dow + '"]');
    await page.fill('#edit-sch-recurring-occurrences', '2');
    const rowsBefore = env.sheet('Schedules').rows.length;
    await page.click('#form-edit-schedule button[type="submit"]');
    await page.waitForTimeout(900);
    check(await visible(page, '.conflict-panel[data-kind="series"]') && ((await page.textContent('.conflict-panel .li-title')) || '').includes('1 dari 2 tanggal sudah terisi'), 'recurring: "1 dari 2 tanggal sudah terisi" and nothing is written');
    check(env.sheet('Schedules').rows.length === rowsBefore, 'recurring: no session is created on a clash');
    const skip = page.locator('.conflict-panel [data-act="skip"]');
    check(((await skip.textContent().catch(() => '')) || '').includes('Lewati tanggal penuh (1 sesi)'), 'recurring: "Lewati tanggal penuh (1 sesi)" is offered');
    check((await overflowX(page)) <= 0, 'recurring: no sideways scroll');
    await skip.click().catch(() => {});
    await page.waitForTimeout(900);
    check(env.sheet('Schedules').rows.length === rowsBefore + 1, 'recurring: "Lewati" books only the free date');
    check((await page.textContent('#toast-msg')).includes('1 sesi dibuat, 1 tanggal dilewati'), 'recurring: "1 sesi dibuat, 1 tanggal dilewati."');
    await page.waitForTimeout(600); await page.evaluate(() => { const s = document.getElementById('modal-add-cal'); if (s && !s.classList.contains('hide')) window.closeModal(); }); await page.waitForTimeout(350);   // booking offers "Tambah ke kalender" (I4)
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);
  // ── T-3504: coach dengan lama sesi 45 menit (panel + portal, HP) ──────────
  if (mine('Lama sesi 45 menit · panel dan portal · HP', 30)) await (async () => {
    const env = seededEnv();
    const admin = env.adminToken();
    const coachId = env.call('getCoachAvailability', admin).coachId;
    const week = {}; ['senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu'].forEach(d => { week[d] = d === 'minggu' ? [] : [[8, 11], [16, 18]]; });
    env.call('saveCoachAvailability', admin, coachId, week);
    const adm = await openPage(browser, env, '/Index', [], { xnk_admin_token: admin }, { timezoneId: 'Asia/Jakarta', wait: 1500 });
    await adm.page.evaluate(() => window.openHoursPage());
    await adm.page.waitForTimeout(700);
    await adm.page.evaluate(() => window.openHoursEditor());
    await adm.page.waitForTimeout(400);
    await adm.page.selectOption('#coach-sesi-dur', '45');
    check(((await adm.page.textContent('#coach-sesi-line')) || '').includes(': 08.00, 08.45, 09.30, 10.15, 16.00, …'), '45/0: the editor lists the start times');
    check((await overflowX(adm.page)) <= 0, '45/0: the hours editor has no sideways scroll');
    await adm.page.click('[data-jamhead="c|senin"]');
    check((await adm.page.inputValue('[data-jam="c|senin|1|0"]')) === '16' && (await adm.page.locator('[data-jam="c|senin|2|0"]').count()) === 1, 'Jam kerja: both ranges are dropdowns, with an empty row for a third');
    await adm.page.selectOption('[data-jam="c|senin|2|0"]', '19');
    check((await adm.page.textContent('[data-jamhead="c|senin"]')).includes('08–11, 16–18, 19–21'), 'Jam kerja: a new range runs to closing time');
    await adm.page.selectOption('[data-jam="c|senin|2|0"]', '');
    check((await adm.page.textContent('[data-jamhead="c|senin"]')).includes('08–11, 16–18') && (await overflowX(adm.page)) <= 0, 'Jam kerja: Tidak ada removes the range');
    await adm.page.click('#btn-save-hours');
    await adm.page.waitForTimeout(1200);
    check(env.call('getCoachAvailability', admin).sesi.dur === 45, '45/0: saved from the panel');
    await adm.page.evaluate(() => { window.closeDetail(); window.openBookingSheet({}); });
    await adm.page.waitForTimeout(400);
    check((await adm.page.inputValue('#edit-sch-duration')) === '45', 'panel booking form starts on the coach\'s 45 minutes');
    check((await adm.page.locator('#edit-sch-duration option').allTextContents()).join(',') === [30, 45, 60, 75, 90, 120].map(n => n + ' menit').join(','), 'panel offers 30–120 minutes');
    await adm.context.close();

    let day = '';
    for (let n = 4; !day || new Date(day + 'T12:00:00+07:00').getUTCDay() === 0; n++) day = new Date(wibSlot(n).start).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const at = t => new Date(day + 'T' + t + ':00+07:00').getTime();
    const calls = [];
    const pub = await openPage(browser, env, '/Index?view=public', calls, { xnk_member_token: env.memberToken(KEY_A) }, { timezoneId: 'Asia/Jakarta', wait: 1500 });
    const page = pub.page;
    await page.evaluate(() => window.navigate('calendar'));
    await page.waitForTimeout(400);
    await page.evaluate(d => window.selectDate(d), day);
    await page.waitForTimeout(400);
    const grid = (await page.locator('#day-panel .slot-grid .slot').allTextContents()).map(x => x.trim());
    check(grid.join(',') === '08.00,08.45,09.30,10.15,16.00,16.45', 'portal Jadwal shows the start times: ' + grid.join(','));
    await page.locator('#day-panel .slot-grid .slot', { hasText: '08.45' }).click();
    await page.waitForTimeout(500);
    const sum = (await page.textContent('#bk-summary')) || '';
    check(sum.includes('08.45 – 09.30') && sum.includes('45 menit'), 'the summary shows 08.45 – 09.30, 45 menit');
    await page.click('#bk-next');
    await page.waitForTimeout(1200);
    const mine = () => env.sheet('Schedules').rows.find(r => r[1] === 'PT-A' && new Date(r[4]).getTime() === at('08:45'));
    check(!!mine() && new Date(mine()[5]).getTime() === at('09:30'), 'booked 08.45–09.30');
    const id = mine() && mine()[0];
    await page.evaluate(() => { const s = document.getElementById('modal-add-cal'); if (s && !s.classList.contains('hide')) window.closeModal(); });
    await page.waitForTimeout(400);
    env.sheet('Schedules').rows.push(['SCH-X45', 'PT-B', 'Budi', '081222222222', new Date(at('10:15')).toISOString(), new Date(at('11:00')).toISOString(), '', 'unread', coachId, 'Rizky', '', '']);
    await page.evaluate(i => window.openRescheduleModal(i, true), id);
    await page.waitForTimeout(400);
    await page.fill('#edit-sch-time', '10:15');
    check((await page.inputValue('#edit-sch-duration')) === '45' && await page.isDisabled('#edit-sch-duration'), 'client: the length is the coach\'s, not a choice');
    await page.click('#form-edit-schedule button[type="submit"]');
    await page.waitForTimeout(1500);
    check(((await page.textContent('.conflict-panel .li-title').catch(() => '')) || '').includes('Jam 10.15 baru saja terisi'), 'moving to a taken 10.15 gives a soft conflict');
    check(((await page.textContent('.conflict-panel .li-sub').catch(() => '')) || '').includes('45 menit'), 'the choices keep 45 minutes');
    const chips = (await page.locator('.conflict-panel .slot').allTextContents()).map(x => x.split('· ')[1]);
    check(chips.length >= 1 && chips.every(c => ['08.00', '08.45', '09.30', '10.15', '16.00', '16.45'].includes(c)), 'choices are the coach\'s start times: ' + chips.join(','));
    check(!!mine(), 'the old session is kept');
    noErrors(pub.errors);
    await pub.context.close();

    const adm2 = await openPage(browser, env, '/Index', [], { xnk_admin_token: admin }, { timezoneId: 'Asia/Jakarta', wait: 1800 });
    await adm2.page.evaluate(i => window.openScheduleDetail(i), id);
    await adm2.page.waitForTimeout(500);
    check(((await adm2.page.textContent('#detail-body')) || '').includes('08.45 – 09.30'), 'the panel shows the session at 08.45 – 09.30');
    noErrors(adm2.errors);
    await adm2.context.close();

    const land = await openPage(browser, env, '/Landing', [], null, { timezoneId: 'Asia/Jakarta', wait: 2000 });
    let times = [];
    for (let i = 1; i < 7 && !times.length; i++) {
      await land.page.locator('#slot-days .slot-day').nth(i).click();
      await land.page.waitForTimeout(500);
      times = (await land.page.locator('#slot-hours .slot-h').allTextContents()).map(x => x.trim());
    }
    check(times.length > 0 && times.every(t => ['08.00', '08.45', '09.30', '10.15', '16.00', '16.45'].includes(t)), 'landing shows the coach\'s start times: ' + times.join(','));
    noErrors(land.errors);
    await land.context.close();
  })().catch(sectionCrash);
  if (mine('Lama sesi 45 menit · panel dan portal · HP (2)', 5)) await (async () => {
    // Pindah jadwal ke jam yang terisi: tetap di sheet (tanpa "Lihat semua jam"), saran jam memindahkan sesi yang sama.
    const env = seededEnv();
    const token = env.memberToken(KEY_A);
    const own = wibSlot(5), taken = wibSlot(6);
    const mine = env.call('clientBookSchedule', token, { start: own.start, end: own.end, notes: '' }, { soft: true });
    env.sheet('Schedules').rows.push(['SCH-X2', 'PT-B', 'Budi', '081222222222', taken.start, taken.end, '', 'unread', 'C-1', 'Rizky', '', '']);
    for (const k of Object.keys(env.cache)) if (k.indexOf('openslots') === 0) delete env.cache[k];
    const calls = [];
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public', calls, { xnk_member_token: token }, { timezoneId: 'Asia/Jakarta', wait: 1300 });
    await page.evaluate(id => window.openRescheduleModal(id, true), mine.id);   // the form behind the three steps
    await page.waitForTimeout(500);
    const takenDay = new Date(taken.start).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    await page.fill('#edit-sch-date', takenDay);
    await page.fill('#edit-sch-time', '10:00');
    const rowsBefore = env.sheet('Schedules').rows.length;
    await page.click('#form-edit-schedule button[type="submit"]');
    await page.waitForTimeout(900);
    check(await visible(page, '.conflict-panel'), 'reschedule: a taken hour shows the conflict notice in the sheet');
    check(((await page.textContent('.conflict-panel')) || '').includes('tetap aman'), 'reschedule: the notice says the old session is safe');
    check((await page.locator('.conflict-panel [data-act="all"]').count()) === 0 && (await page.locator('.conflict-panel [data-act="time"]').count()) === 1,
      'reschedule: "Ganti jam" instead of "Lihat semua jam" (the grid would book an extra session)');
    await page.locator('.conflict-panel .slot[data-i]').first().click();
    check(((await page.textContent('#sch-submit-btn')) || '').startsWith('Pindah ke '), 'reschedule: a suggestion makes the button "Pindah ke …"');
    await page.click('#form-edit-schedule button[type="submit"]');
    await page.waitForTimeout(900);
    const row = env.sheet('Schedules').rows.find(r => r[0] === mine.id);
    check(env.sheet('Schedules').rows.length === rowsBefore && !!row && new Date(row[4]).toISOString() !== new Date(own.start).toISOString(),
      'reschedule: the same session moved, no extra session');
    check((await page.locator('.conflict-panel [data-act="time"]').count()) === 0 && (await page.textContent('#toast-msg')).includes('Jadwal dipindah'), 'reschedule: "Jadwal dipindah …"');
    await page.waitForTimeout(600); await page.evaluate(() => { const s = document.getElementById('modal-add-cal'); if (s && !s.classList.contains('hide')) window.closeModal(); }); await page.waitForTimeout(350);   // booking offers "Tambah ke kalender" (I4)
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);

  if (mine('Lama sesi 45 menit · panel dan portal · HP (3)', 5)) await (async () => {
    const env = seededEnv();
    const old = await openPage(browser, env, '/Index?view=public&k=' + KEY_A, []);
    check((await old.page.evaluate(() => window.publicLoggedMember && window.publicLoggedMember.id)) === 'PT-A', 'an old ?k= link still logs in');
    const bad = await openPage(browser, env, '/Index?view=public&k=' + 'f'.repeat(32), []);
    check((await bad.page.evaluate(() => window.currentView)) === 'public-login', 'unknown link → login page');
    check((await bad.page.textContent('#member-link-message')).includes('nomor WhatsApp'), 'unknown link → asked to log in with the number');
    await old.context.close(); await bad.context.close();
  })().catch(sectionCrash);

  // ── iPhone / Safari (Fase N): zona aman, tab bar menempel, keyboard, Layar Utama ──
  // Elements that stick out past the right edge make iOS stretch the iframe and
  // shrink the whole page ("everything is tiny"). Rows that scroll sideways on
  // purpose (chips) are fine: their own overflow clips them.
  const wideElements = page => page.evaluate(() => {
    const vw = window.innerWidth, out = [];
    const clipped = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== 'visible') return true; } return false; };
    document.querySelectorAll('body *').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width || r.right <= vw + 1) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.position === 'fixed' && r.left >= vw) return;
      if (el.closest('.hide, [hidden]') || clipped(el)) return;
      out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ' → ' + Math.round(r.right));
    });
    return out.slice(0, 5);
  });
  const IPHONE = { insets: { t: 47, r: 0, b: 34, l: 0 }, ios: true, standalone: false, kb: 0, v: 1, xnk: 'host' };
  if (mine('iPhone / Safari · portal + panel', 18)) await (async () => {
    const env = seededEnv();
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public&k=' + KEY_A, [], null, { touch: true });
    for (const v of ['public-dashboard', 'calendar', 'public-progress', 'public-program', 'public-info', 'public-more']) {
      await page.evaluate(v => window.navigate(v), v);
      await page.waitForTimeout(350);
      const wide = await wideElements(page);
      check(wide.length === 0 && (await overflowX(page)) <= 0, 'portal ' + v + ': nothing wider than the phone' + (wide.length ? ' (' + wide.join(', ') + ')' : ''));
    }
    await page.evaluate(() => window.navigate('public-dashboard'));
    check(!(await page.evaluate(() => document.documentElement.classList.contains('ios'))), 'no host message → no iPhone layout');
    const floating = await page.locator('#tabbar').boundingBox();
    check(floating && Math.round(MOBILE.height - floating.y - floating.height) === 14 && floating.width < MOBILE.width, 'no host message → tab bar still floats (Android, desktop unchanged)');

    await page.evaluate(d => window.applyHostInfo(d), IPHONE);
    await page.waitForTimeout(500);
    const bar = await page.locator('#tabbar').boundingBox();
    check(bar && Math.round(bar.y + bar.height) === MOBILE.height && Math.round(bar.width) === MOBILE.width && Math.round(bar.height) === 68 + 34, 'iPhone: tab bar sits flat on the bottom edge and covers the home bar (' + JSON.stringify(bar) + ')');
    const tabBox = await page.locator('#tabbar .tab').first().boundingBox();
    check(tabBox && tabBox.y + tabBox.height <= MOBILE.height - 34 + 1, 'iPhone: tab buttons stay above the home bar');
    const top = await page.locator('#topbar').boundingBox();
    const title = await page.locator('#topbar .topbar-actions').boundingBox();
    check(top && Math.round(top.height) === 64 + 47 && (!title || title.y >= 47), 'iPhone: top bar makes room for the notch');
    await page.evaluate(() => window.showToast('Tes'));
    await page.waitForTimeout(400);
    const toast = await page.locator('#toast').boundingBox().catch(() => null);
    check(!toast || toast.y + toast.height <= bar.y, 'iPhone: toast shows above the docked tab bar');

    // "Tambahkan ke Layar Utama": once, after login, not in Home Screen mode
    await page.evaluate(() => window.navigate('public-progress'));
    await page.waitForTimeout(2900);
    check(await visible(page, '#a2hs'), 'iPhone Safari: install hint shows once after login');
    const hint = await page.locator('#a2hs').boundingBox();
    check(hint && hint.y + hint.height <= bar.y, 'install hint sits above the tab bar');
    await page.click('#a2hs .btn-on-ink');
    check(!(await visible(page, '#a2hs')) && (await page.evaluate(() => localStorage.getItem('xnk_a2hs'))) === 'ok', '"Mengerti" hides it for good on this device');
    noErrors(errors);
    await context.close();

    const again = await openPage(browser, env, '/Index?view=public&k=' + KEY_A, [], { xnk_a2hs: 'ok' }, { touch: true });
    await again.page.evaluate(d => window.applyHostInfo(d), IPHONE);
    await again.page.evaluate(() => window.navigate('public-progress'));
    await again.page.waitForTimeout(2900);
    check(!(await visible(again.page, '#a2hs')), 'install hint does not come back');
    await again.page.evaluate(d => window.applyHostInfo(Object.assign({}, d, { standalone: true })), IPHONE);
    check(await again.page.evaluate(() => document.documentElement.classList.contains('standalone')), 'Home Screen mode is marked (edge swipe back on)');
    await again.context.close();
  })().catch(sectionCrash);
  if (mine('iPhone / Safari · portal + panel (2)', 5)) await (async () => {
    const env = seededEnv();
    const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken(), xnk_a2hs: 'ok' }, { touch: true });
    for (const v of ['dashboard', 'calendar', 'clients', 'settings']) {
      await page.evaluate(v => window.navigate(v), v);
      await page.waitForTimeout(400);
      const wide = await wideElements(page);
      check(wide.length === 0 && (await overflowX(page)) <= 0, 'panel ' + v + ': nothing wider than the phone' + (wide.length ? ' (' + wide.join(', ') + ')' : ''));
    }
    await page.evaluate(() => window.navigate('dashboard'));
    await page.evaluate(d => window.applyHostInfo(d), IPHONE);
    await page.evaluate(() => { document.getElementById('fin-exp-more').open = true; window.openSheet('sheet-fin-expense'); });
    await page.waitForTimeout(600);
    const bdf = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('#sheet-layer .backdrop')); return (s.backdropFilter || 'none') + '|' + (s.webkitBackdropFilter || 'none'); });
    check(bdf === 'none|none', 'iPhone: an open sheet only dims the page, no full-screen blur for Safari to redo (' + bdf + ')');
    const date = await page.locator('#fin-exp-date').boundingBox();
    const form = await page.locator('#form-fin-exp').boundingBox();
    check(date && form && date.x + date.width <= form.x + form.width + 1, 'iPhone: date field stays inside the form');
    await page.focus('#fin-exp-date').catch(() => {});
    await page.evaluate(d => window.applyHostInfo(Object.assign({}, d, { kb: 300 })), IPHONE);
    await page.waitForTimeout(600);
    const sheet = await page.locator('#sheet-fin-expense').boundingBox();
    check(sheet && sheet.y + sheet.height <= MOBILE.height - 300 + 1 && sheet.y >= 47 - 1, 'keyboard open: the sheet sits above the keyboard and below the notch (' + JSON.stringify(sheet) + ')');
    check(!(await visible(page, '#tabbar')), 'keyboard open: tab bar steps aside');
    const foot = await page.locator('#fin-exp-save').boundingBox();
    check(foot && foot.y + foot.height <= MOBILE.height - 300 + 1, 'keyboard open: "Simpan" stays reachable');
    await page.evaluate(d => window.applyHostInfo(d), IPHONE);
    await page.waitForTimeout(500);
    check(await visible(page, '#tabbar') && !(await page.evaluate(() => document.documentElement.classList.contains('kb-open'))), 'keyboard closed: everything comes back');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);

  // ── S17: layar admin di 5 ukuran × terang/gelap: halaman tidak pernah bergeser ke samping ──
  if (mine('Panel admin · S17 ukuran layar', 43)) await (async () => {
    const env = seededEnv(), token = env.adminToken();
    for (const scheme of ['light', 'dark']) for (const vp of [{ width: 360, height: 780 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1280, height: 800 }, { width: 1440, height: 900 }]) {
      const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token }, { viewport: vp, colorScheme: scheme, wait: 1200 });
      const bad = [];
      for (const v of ['dashboard', 'calendar', 'clients', 'coaches', 'settings']) {
        await page.evaluate(x => window.navigate(x), v);
        await page.waitForTimeout(500);
        const r = await page.evaluate(() => ({ over: document.scrollingElement.scrollWidth - innerWidth, app: document.getElementById('app').scrollLeft, main: document.getElementById('main-scroll-area').scrollLeft }));
        if (r.over > 1 || r.app || r.main) bad.push(v + ' ' + JSON.stringify(r));
      }
      check(!bad.length, 'admin ' + vp.width + '×' + vp.height + ' ' + scheme + ': no sideways scroll on Dashboard, Jadwal, Klien, Coach, Pengaturan' + (bad.length ? ' ' + bad.join('; ') : ''));
      if (vp.width < 768) {
        await page.evaluate(() => window.navigate('clients'));
        await page.waitForTimeout(500);
        const fc = await page.evaluate(() => { const c = document.querySelector('#client-list .client-card'), b = document.getElementById('tabbar'); if (!c) return null; const r = c.getBoundingClientRect(); return { bottom: Math.round(r.bottom), bar: Math.round(b.getBoundingClientRect().top) }; });
        check(!!fc && fc.bottom <= fc.bar, 'admin ' + vp.width + ' ' + scheme + ': first client card fully above the tab bar ' + JSON.stringify(fc));
      }
      noErrors(errors);
      await context.close();
    }
  })().catch(sectionCrash);

  // ── Notifikasi (Fase X): kartu di Lainnya (klien) dan Pengaturan → Notifikasi (coach) ──
  // Browser tanpa service worker di tes ini: tumpukan push dipalsukan di halaman (YANG diuji: kartu, saklar, panggilan ke server).
  if (mine('Klien · daftar klien (T-3500)', 22)) await (async () => {
    const many = () => {
      const day = 86400000, M = [], S = [];
      for (let i = 0; i < 30; i++) {
        M.push({ id: 'PT-T' + i, name: (i === 25 ? 'Zulfa Lama' : 'Klien ' + String(100 + i)), phone: '62812000' + (1000 + i), totalSessions: 8, usedSessions: i < 14 ? 2 : 8, packageName: 'Regular 8', lastActivityDate: new Date(Date.now() - i * day).toISOString().slice(0, 10) });
        if (i === 3 || i === 20) { const t = new Date(Date.now() + 2 * day); S.push({ id: 'S-T' + i, memberId: 'PT-T' + i, title: 'x', start: t.toISOString(), end: new Date(+t + 3600000).toISOString(), status: 'read' }); }
      }
      window.members = M; window.schedules = S; window.memberArchive = []; window.renewals = []; window.clientSignals = { byId: {}, totals: { sesiMinggu: 0, konsisten: 0 } };
      window.updateUI();
    };
    for (const [vp, scheme, min] of [[MOBILE, 'light', 5], [MOBILE, 'dark', 5], [{ width: 1366, height: 768 }, 'light', 9], [{ width: 1366, height: 768 }, 'dark', 9]]) {
      const env = seededEnv(), label = vp.width + ' ' + scheme;
      const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: env.adminToken() }, { viewport: vp, colorScheme: scheme, touch: vp.width < 768, wait: 1500 });
      await page.evaluate(() => window.navigate('clients'));
      await page.waitForTimeout(500);
      await page.evaluate(many);
      await page.waitForTimeout(700);
      const r = await page.evaluate(() => {
        const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgb = v => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = v; cv.fillRect(0, 0, 1, 1); return cv.getImageData(0, 0, 1, 1).data; };
        const lum = v => { const k = Array.from(rgb(v)).slice(0, 3).map(x => x / 255).map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
        const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const rows = Array.from(document.querySelectorAll('#client-list .client-card')), bar = document.getElementById('tabbar');
        const limit = bar && bar.getClientRects().length ? bar.getBoundingClientRect().top : innerHeight;
        const view = document.querySelector('#client-list > .list').classList.contains('cl-view-list') ? 'list' : 'card', bg = getComputedStyle(rows[0]).backgroundColor;
        const text = rows.slice(0, 6).flatMap(c => Array.from(c.querySelectorAll('.li-title, .cc-next, .cc-pkg, .cc-count b, .cc-count span, .cc-st, .cc-line span, .cc-wd, .flag, .cc-pr'))).filter(e => e.getClientRects().length && e.textContent.trim());
        const next = rows.map(c => c.querySelector('.cc-next').textContent);
        return { n: rows.length, fit: rows.filter(c => c.getBoundingClientRect().bottom <= limit + 0.5).length, h: Math.min(...rows.map(c => c.getBoundingClientRect().height)),
          text: Math.min(...text.map(e => ratio(getComputedStyle(e).color, bg))), size: Math.min(...text.map(e => parseFloat(getComputedStyle(e).fontSize))),
          view, edge: ratio(getComputedStyle(rows[1]).borderTopColor, bg), line: parseFloat(getComputedStyle(rows[1]).borderTopWidth),
          sub: document.getElementById('cl-sub').textContent, done: (document.getElementById('cl-done-toggle') || {}).textContent, open: (document.getElementById('cl-done-toggle') || {}).getAttribute('aria-expanded'),
          first: next[0] !== 'Belum ada jadwal', sisa: rows[0].querySelector('.cc-count').textContent, bar: ratio(getComputedStyle(rows[0].querySelector('.cc-meter > i')).backgroundColor, bg), barW: rows[0].querySelector('.cc-meter > i').style.width, over: document.documentElement.scrollWidth - innerWidth };
      });
      check(r.view === 'card' && r.n === 15 && r.done === 'Selesai (15)' && r.open === 'false' && r.sub === '15 klien aktif' && r.first && r.sisa === '6/8' && r.barW === '75%' && r.bar >= 4.5, label + ': opens on cards, active and booked clients, soonest session first, "Selesai" closed below ' + JSON.stringify(r));
      check(r.fit >= min && r.h >= 56 && r.over <= 0, label + ': at least ' + min + ' cards on the first screen, 56 px or taller, no sideways scroll (' + r.fit + ')');
      check(r.text >= 4.5 && r.size >= 13 && r.edge >= 3 && r.line >= 1, label + ': card text ' + r.text.toFixed(1) + ':1 at ' + r.size + ' px, edges ' + r.edge.toFixed(1) + ':1');
      await page.click('#cl-done-toggle');
      await page.waitForTimeout(200);
      check((await page.locator('#client-list .client-card').count()) === 30, label + ': "Selesai" opens in place');
      await page.click('#cl-done-toggle');
      await page.fill('#search-client', 'zulfa');
      await page.waitForTimeout(200);
      check((await page.locator('#client-list .client-card').count()) === 1, label + ': search finds a finished client');
      await page.fill('#search-client', '');
      await page.evaluate(() => window.filterClients());
      await page.selectOption('#filter-client', 'selesai');
      await page.selectOption('#sort-client', 'nama');
      await page.reload();
      await page.waitForTimeout(1500);
      await page.evaluate(() => window.navigate('clients'));
      await page.waitForTimeout(500);
      check((await page.inputValue('#filter-client')) === 'selesai' && (await page.inputValue('#sort-client')) === 'nama', label + ': filter and sort survive a reload');
      check(errors.length === 0, label + ': no page errors ' + errors.join(' | '));
      await context.close();
    }
  })().catch(sectionCrash);
  const pushStubs = () => {
    window.XNK_CONFIG = window.XNK_CONFIG || {};   // Apps Script mode (RPC_MODE=gas) has no XNK_CONFIG
    window.XNK_CONFIG.sw = 'sw-app.js';
    const state = { sub: null, perm: 'default' };
    const fake = { endpoint: 'https://fcm.googleapis.com/fcm/send/pagetest', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } }; }, unsubscribe() { state.sub = null; return Promise.resolve(true); } };
    const reg = { pushManager: { getSubscription: () => Promise.resolve(state.sub), subscribe: () => { state.sub = fake; return Promise.resolve(fake); } } };
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(reg) }, configurable: true });
    Object.defineProperty(Notification, 'permission', { get: () => state.perm, configurable: true });
    Notification.requestPermission = () => { state.perm = 'granted'; return Promise.resolve('granted'); };
  };
  const pushOn = env => { env.props.PUSH_VAPID_PUBLIC = 'P'.repeat(87); env.props.PUSH_RELAY_SECRET = 's'.repeat(32); return env; };
  if (mine('Notifikasi · klien (Lainnya) dan coach (Pengaturan)', 13)) {
    const env = seededEnv();
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public&k=' + KEY_A, [], null, { touch: true });
    await page.evaluate(pushStubs);
    await page.evaluate(() => window.navigate('public-more'));
    await page.waitForTimeout(500);
    check(await page.locator('.push-wrap .toggle').count() === 0, 'client: no key on the server, no notification card');
    await context.close();
  }
  if (mine('Notifikasi · klien (Lainnya) dan coach (Pengaturan) (2)', 5)) {
    const env = pushOn(seededEnv());
    const { page, context, errors } = await openPage(browser, env, '/Index?view=public&k=' + KEY_A, [], null, { touch: true });
    await page.evaluate(pushStubs);
    await page.evaluate(() => window.navigate('public-more'));
    await page.waitForTimeout(600);
    check(await visible(page, '.push-wrap .toggle'), 'client: Lainnya shows the notification card once the server has a key');
    check(!(await page.locator('.push-wrap .toggle input').first().isChecked()), 'client: off until the client turns it on');
    const box = await page.locator('.push-wrap .toggle').first().boundingBox();
    check(box && box.height >= 24 && box.width >= 40, 'client: the switch is easy to hit');
    await page.locator('.push-wrap .toggle').first().click();
    await page.waitForTimeout(800);
    check(await page.locator('.push-wrap .toggle input').first().isChecked(), 'client: turning it on subscribes this device');
    const subs = env.sheet('PushSubs') ? env.sheet('PushSubs').rows.slice(1) : [];
    check(subs.length === 1 && subs[0][1] === 'member' && subs[0][2] === 'PT-A' && /Chrome|Browser|Linux/.test(subs[0][6]), 'client: the server stored the device for the logged-in client (' + JSON.stringify(subs.map(r => [r[1], r[2], r[6]])) + ')');
    // Fase AL: jenis notifikasi tampil langsung (tanpa tautan "Pilih jenis").
    check(await page.locator('.push-wrap .link-btn').count() === 0 && await visible(page, '.push-wrap .px-test'), 'client: the kinds and Kirim tes show at once');
    const rowsTxt = await page.locator('.push-wrap').innerText();
    check(/Sesi/.test(rowsTxt) && /PR/.test(rowsTxt) && /Makan/.test(rowsTxt) && !/Perpanjangan/.test(rowsTxt), 'client: the kinds are Sesi, PR and Makan');
    await page.locator('.push-wrap .row-between', { hasText: 'Makan' }).locator('.toggle').click();
    await page.waitForTimeout(600);
    check(env.sheet('PushSubs').rows[1][9] === 'makan', 'client: switching a kind off is saved on the server');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(wide <= 0, 'client: the card does not widen the page');
    await page.locator('.push-wrap .toggle').first().click();
    await page.waitForTimeout(800);
    check(env.sheet('PushSubs').rows.length === 1 && !(await page.locator('.push-wrap .toggle input').first().isChecked()), 'client: turning it off removes the device');
    await page.evaluate(d => window.applyHostInfo(d), IPHONE);
    await page.evaluate(() => window.navigate('public-dashboard')); await page.evaluate(() => window.navigate('public-more'));
    await page.waitForTimeout(500);
    check(/Layar Utama/.test(await page.locator('.push-wrap').innerText()) && await page.locator('.push-wrap .toggle input').first().isDisabled(), 'iPhone in Safari: the card asks for Home Screen first and the switch is off-limits');
    noErrors(errors);
    await context.close();
  }
  if (mine('Notifikasi · klien (Lainnya) dan coach (Pengaturan) (3)', 5)) {
    const env = pushOn(richEnv());
    const token = env.adminToken();
    const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token }, { touch: true, wait: 1400 });
    await page.evaluate(pushStubs);
    await page.click('#topbar-actions .icon-btn[aria-label="Pengaturan"]');
    await page.waitForTimeout(500);
    await page.click('.settings-nav-item[data-section="notifikasi"]');
    await page.waitForTimeout(900);
    check(await visible(page, '.push-wrap .toggle'), 'coach: Pengaturan → Notifikasi Admin shows the notification card');
    await page.locator('.push-wrap .toggle').first().click();
    await page.waitForTimeout(900);
    const subs = env.sheet('PushSubs') ? env.sheet('PushSubs').rows.slice(1) : [];
    check(subs.length === 1 && subs[0][1] === 'admin' && subs[0][2] === 'admin', 'coach: the device is stored as a coach device');
    await page.waitForTimeout(600);
    check(await visible(page, '.push-wrap .px-quiet'), 'coach: quiet hours picker shows once the device is on');
    const t = await page.locator('.push-wrap').innerText();
    check(/Sesi/.test(t) && /Perpanjangan/.test(t) && !/Makan/.test(t), 'coach: the kinds are Sesi and Perpanjangan');
    check(/Booking/.test(t) && /Keamanan/.test(t) && /Aktivitas lain/.test(t), 'coach: Fase AL alert types are listed');
    check(!(await page.evaluate(() => document.getElementById('settings-pane').classList.contains('has-bar'))), 'coach: the card does not mark the settings form as changed');
    noErrors(errors);
    await context.close();
  }

  if (mine('Lonceng coach · Kirim pengingat (Fase AL Wave 3)', 6)) {
    const env = richEnv();
    const token = env.adminToken();
    const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    env.context.kirimNotifTelegram_('x', { type: 'batal', push: { title: 'Jadwal dihapus', body: 'Budi · Rab 16 Des 18:00' }, url: '/?buka=dashboard' });
    env.callRaw('_notifLogSheet_').appendRow(['P-sesi-besok-x', new Date().toISOString(), '', 'pengingat', 'Sesi besok', 'Sesi besok · 2 klien', '/?buka=pengingat&id=P-sesi-besok-x',
      JSON.stringify({ d: today, l: 'Besok', np: 0, i: [{ n: 'Ani', f: '07:00', u: 'https://wa.me/6281200000001?text=Halo' }, { n: 'Budi', f: '08:00', u: 'https://wa.me/6281200000002?text=Halo' }] }), '']);
    const { page, context, errors } = await openPage(browser, env, '/Index', [], { xnk_admin_token: token }, { touch: true, wait: 1400 });
    await page.evaluate(() => window.navigate('dashboard'));
    await page.waitForTimeout(900);
    check(await page.locator('#nb-card').count() === 0, 'dashboard: unchanged (owner: lists live in the bell only)');
    await page.click('#notification-btn');
    await page.waitForTimeout(900);
    const t = await page.locator('#nb-body').innerText();
    check(/Kirim pengingat/i.test(t) && /Sesi besok/.test(t) && /Jadwal dihapus/.test(t), 'bell: reminder lists and recent alerts');
    check(!(await page.evaluate(() => /wa\.me/.test(localStorage.getItem('xnk_admin_cache') || ''))), 'bell: no wa.me links in the device copy');
    await page.click('#nb-body [data-rmd]');
    await page.waitForTimeout(800);
    await page.evaluate(() => { window.__opened = 0; window.open = function () { window.__opened++; return null; }; });
    await page.click('#nbr-foot .btn-primary');
    await page.waitForTimeout(1200);
    check((await page.evaluate(() => window.__opened)) === 1, 'Kirim ke: opens WhatsApp once');
    const row = env.sheet('NotifLog').rows.find(r => r[0] === 'P-sesi-besok-x');
    check(String(row[8]) === '0', 'Kirim ke: the client is marked sent on the server (' + row[8] + ')');
    check(/Kirim ke Budi/.test(await page.locator('#nbr-foot').innerText()), 'Kirim ke: the button moves to the next client');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(wide <= 0, 'bell: no sideways scroll');
    noErrors(errors);
    await context.close();
  }

  // ── Pembungkus xnk.my.id: jembatan host (zona aman, keyboard, warna tema) ──
  if (mine('Pembungkus xnk.my.id · host bridge', 2)) await (async () => {
    const wrapper = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'index.html'), 'utf8');
    const APP = 'https://n-test-0lu-script.googleusercontent.com';
    const context = await browser.newContext({ viewport: MOBILE, hasTouch: true, isMobile: true });
    await context.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith('https://xnk.my.id/')) {
        // Berkas statis pembungkus (layar offline) dari root repo; sisanya halaman itu sendiri.
        const f = path.join(__dirname, '..', '..', '..', new URL(url).pathname);
        if (/\.(js|css)$/.test(url) && fs.existsSync(f)) return route.fulfill({ contentType: url.endsWith('.css') ? 'text/css' : 'application/javascript', body: fs.readFileSync(f) });
        return route.fulfill({ contentType: 'text/html', body: wrapper });
      }
      // Apps Script page → our HTML in a googleusercontent frame (as in production)
      if (url.startsWith('https://script.google.com/')) return route.fulfill({ contentType: 'text/html', body: '<iframe src="' + APP + '/userCodeAppPanel" style="border:0;width:100%;height:100%"></iframe>' });
      if (url.startsWith(APP)) return route.fulfill({ contentType: 'text/html', body: '<script>window.got=[];addEventListener("message",e=>{if(e.source===window.top)got.push({origin:e.origin,data:e.data})});top.postMessage({xnk:"host?"},"*");top.postMessage({xnk:"theme",color:"#0a0a0a"},"*");top.postMessage({xnk:"theme",color:"red;x"},"*");</script>' });
      return route.fulfill({ status: 204, body: '' });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('https://xnk.my.id/');
    await page.waitForTimeout(800);
    const app = page.frames().find(f => f.url().startsWith(APP));
    const got = app ? await app.evaluate(() => window.got) : [];
    const msg = got[0] || {};
    check(got.length >= 1 && msg.origin === 'https://xnk.my.id' && msg.data.xnk === 'host' && msg.data.v === 1 && typeof msg.data.insets.b === 'number' && msg.data.kb === 0, 'wrapper answers the app frame with safe-area numbers only (' + JSON.stringify(msg.data) + ')');
    check(Object.keys(msg.data || {}).sort().join(',') === 'insets,ios,kb,share,standalone,v,xnk', 'wrapper sends nothing else (safe area, keyboard, iOS flags and the Phase T share flag)');
    check((await page.getAttribute('meta[name="theme-color"]', 'content')) === '#0a0a0a', 'wrapper takes the app theme colour for the Safari bars (bad values ignored)');
    check((await page.getAttribute('meta[name="viewport"]', 'content')).includes('minimum-scale=1'), 'wrapper never zooms out (iOS "everything tiny")');
    const ifr = await page.locator('#app').boundingBox();
    check(ifr && Math.round(ifr.width) === MOBILE.width && Math.round(ifr.height) === MOBILE.height, 'wrapper iframe fills the phone exactly');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);

  // ── Landing xnkbooking.my.id ─────────────────────────────────────────────
  const scrollLanding = async (page, y, wait) => {
    await page.evaluate(top => {
      const l = window.__landing && window.__landing.lenis();
      if (l) l.scrollTo(top, { immediate: true, force: true }); else window.scrollTo(0, top);
    }, y);
    await page.waitForTimeout(wait || 1400); // scrub:1 menghaluskan ±1 detik
  };
  const sectionY = (page, sel) => page.evaluate(s => document.querySelector(s).getBoundingClientRect().top + window.pageYOffset, sel);
  const LANDING_WAIT = ASSETS ? 3200 : 1200; // intro 00–100

  if (mine('Landing · HP', 29)) await (async () => {
    const env = seededEnv();
    const calls = [];
    const { page, context, errors, navigations } = await openPage(browser, env, '/Landing', calls, null, { touch: true, wait: LANDING_WAIT });
    check(await visible(page, '#hero-m'), 'typographic hero on the phone');
    check((await page.locator('#hero-m img').count()) === 0, 'no photo in the phone hero');
    check(!(await visible(page, '#hero-desk')), 'desktop hero (photo + JIZDAN) hidden on the phone');
    check(await visible(page, '#m-bar'), 'sticky bottom bar with "Mulai Sekarang" + WhatsApp');
    check(await visible(page, '#burger') && !(await visible(page, '.nav-links')), 'burger menu instead of desktop links');
    check(!(await page.evaluate(() => document.body.classList.contains('has-cursor'))), 'no custom cursor on the phone');
    check((await page.locator('#pricing-track .price').count()) === 1, 'packages from the Price List (active only, per category)');
    check((await page.locator('.toggle-btn').count()) === 2, 'category switch only lists categories that have packages');
    check((await page.locator('#testimonial-grid .testi, #testimonial-grid .empty-note').count()) > 0, 'testimonials section rendered');
    check((await page.locator('#slot-days .slot-day').count()) === 7, 'free-slot strip shows the next 7 days');
    check((await page.locator('#slot-hours .slot-band').count()) > 0, 'hours grouped into time-of-day bands (Pagi/Siang/Sore/Malam)');
    check((await page.locator('#slot-hours .slot-h:not(.taken):not(.past)').count()) > 0, 'free hours listed');
    check(!calls.includes('getMembers') && !calls.includes('getSchedules'), 'no client list or admin schedule requested');
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing sticks out sideways on the phone');
    check(!(await page.getAttribute('#figure-desk', 'data-gl')), 'no WebGL on the phone');
    check(await page.evaluate(() => getComputedStyle(document.body, '::after').content === 'none'), 'no film-grain layer on the phone');
    check(!(await page.evaluate(() => [...document.querySelectorAll('.sec')].some(el => getComputedStyle(el).position === 'sticky'))), 'sections scroll normally (no stacked sticky cards)');
    await shot(page, 'landing-mobile-hero');

    await scrollLanding(page, await sectionY(page, '#coach'), 900);
    await shot(page, 'landing-mobile-coach');
    await scrollLanding(page, await sectionY(page, '#program'), 900);
    await shot(page, 'landing-mobile-program');
    await scrollLanding(page, await sectionY(page, '#paket'), 900);
    await shot(page, 'landing-mobile-paket');

    // Menu.
    await page.click('#burger');
    await page.waitForTimeout(900);
    check(await page.evaluate(() => document.body.classList.contains('menu-open')), 'burger opens the full-screen menu');
    await shot(page, 'landing-mobile-menu');
    await page.click('#m-menu [data-go="jadwal"]');
    await page.waitForTimeout(1200);
    check(!(await page.evaluate(() => document.body.classList.contains('menu-open'))), 'menu link closes the menu');

    // Slot → saved for the portal → "Sudah member?".
    await page.locator('#slot-hours .slot-h:not(.taken):not(.past)').first().click();
    await page.waitForTimeout(700);
    const pending = await page.evaluate(() => JSON.parse(localStorage.getItem('xnk_pending_slot') || 'null'));
    check(!!pending && /^\d{4}-\d{2}-\d{2}$/.test(pending.date) && /^\d{2}:00$/.test(pending.time), 'picking an hour saves it for the booking page');
    check((await page.textContent('#member-check-modal')).includes('Jam dipilih'), 'modal shows the chosen hour');
    await shot(page, 'landing-mobile-slot-modal');

    // Member lama.
    await page.evaluate(() => goToBooking('existing'));
    await page.waitForTimeout(300);
    check(await visible(page, '#verify-phone'), '"Member lama" asks for the WhatsApp number');
    await page.fill('#verify-phone', '0899 9999 9999');
    await page.click('#verify-btn');
    await page.waitForTimeout(500);
    check((await page.textContent('#verify-error')).includes('tidak ditemukan'), 'unknown number → clear message');
    await page.fill('#verify-phone', '081111111111');
    await page.click('#verify-btn');
    await page.waitForTimeout(500);
    const card = await page.textContent('#member-check-modal');
    check(card.includes('Ani Anggraini') && card.includes('Sisa Sesi') && card.includes('5'), 'registered number → member card with remaining sessions');
    const saved = await page.evaluate(() => localStorage.getItem('xnk_member_token'));
    check(!!saved && env.call('getMemberProfile', saved).id === 'PT-A', 'member session saved for the booking site');
    await shot(page, 'landing-mobile-member');

    // Closing and reopening starts at the "Sudah member?" chooser again.
    await page.evaluate(() => closeMemberCheck());
    await page.waitForTimeout(600);
    check(!(await visible(page, '#member-check-modal')), 'modal closes');
    await page.evaluate(() => openMemberCheck());
    await page.waitForTimeout(300);
    check((await page.textContent('#member-check-modal')).includes('Sudah member?'), 'reopening shows the chooser again');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
    check(!(await visible(page, '#member-check-modal')), 'Esc closes the modal');

    await page.evaluate(() => { openMemberCheck(); showMemberCard({ name: 'Ani Anggraini', id: 'PT-A', totalSessions: 10, usedSessions: 5 }); });
    await page.click('#member-card-booking');
    await page.waitForTimeout(300);
    check(navigations.some(u => u.startsWith('https://book.xnkbooking.my.id')), '"Lanjut Booking" goes to book.xnkbooking.my.id');
    noErrors(errors);
    await context.close();

    // The portal opens the booking form at the hour picked on the Landing.
    const portal = await openPage(browser, env, '/Index?view=public', [], { xnk_member_token: saved, xnk_pending_slot: JSON.stringify(pending) }, { wait: 1800 });
    check(await visible(portal.page, '#bk-screen') && (await portal.page.textContent('#bk-screen .bk-count')).includes('3 dari 3'), 'booking page opens the booking screen for the picked hour, ready to confirm');
    check((await portal.page.textContent('#bk-summary')).includes(pending.time.replace(':', '.')), 'booking screen has the picked hour (' + pending.time + ')');
    check((await portal.page.evaluate(() => localStorage.getItem('xnk_pending_slot'))) === null, 'picked hour is used once');
    noErrors(portal.errors);
    await portal.context.close();
  })().catch(sectionCrash);
  if (mine('Landing · HP (2)', 5)) await (async () => {
    // No polling: the free hours load once; time passing alone sends no new request.
    const env = seededEnv();
    const calls = [];
    const { page, context, errors } = await openPage(browser, env, '/Landing', calls, null, { touch: true, clock: true, wait: LANDING_WAIT });
    const first = calls.filter(c => c === 'getOpenSlots').length;
    await page.clock.runFor(20000);
    await page.waitForTimeout(400);
    const later = calls.filter(c => c === 'getOpenSlots').length;
    check(first === 1 && later === first, 'Landing: free hours load once, no getOpenSlots after 20 s (' + first + ' → ' + later + ')');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);
  if (mine('Landing · HP (3)', 5)) await (async () => {
    // The first load fails: "Coba lagi" in the box loads the hours (no polling otherwise).
    const env = seededEnv();
    let failOnce = true;
    env.__serverFault = name => { if (name === 'getOpenSlots' && failOnce) { failOnce = false; throw new Error('Server error'); } };
    const calls = [];
    const { page, context, errors } = await openPage(browser, env, '/Landing', calls, null, { touch: true, wait: LANDING_WAIT });
    check(await visible(page, '#slot-hours .slot-retry'), 'Landing: a failed first load shows "Coba lagi"');
    const box = await page.locator('#slot-hours .slot-retry').boundingBox();
    check(!!box && box.height >= 44, 'Landing: "Coba lagi" is a 44 px tap target');
    await page.click('#slot-hours .slot-retry');
    await page.waitForTimeout(600);
    check((await page.locator('#slot-hours .slot-h').count()) > 0, 'Landing: "Coba lagi" loads the free hours');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);
  if (mine('Landing · HP (4)', 5)) await (async () => {
    // Pick within 2 minutes: checked on screen, no call. After 2 minutes: one reload; a taken hour offers nearby free hours.
    const env = seededEnv();
    const calls = [];
    const { page, context, errors } = await openPage(browser, env, '/Landing', calls, null, { touch: true, clock: true, wait: LANDING_WAIT });
    const count = () => calls.filter(c => c === 'getOpenSlots').length;
    await page.click('#slot-days [data-day="1"]');
    await page.waitForTimeout(200);
    const free = await page.locator('#slot-hours .slot-h:not(.taken):not(.past)').evaluateAll(els => els.map(e => Number(e.getAttribute('data-t').slice(0, 2))));
    check(free.length >= 3, 'Landing: tomorrow has free hours to pick (' + free.length + ')');
    const before = count();
    await page.locator('#slot-hours .slot-h[data-t="' + String(free[0]).padStart(2, '0') + ':00"]').first().click();
    await page.waitForTimeout(200);
    check(count() === before && await visible(page, '#member-check-modal'), 'Landing: a pick within 2 minutes opens the member check with no server call');
    await page.keyboard.press('Escape');
    await page.clock.runFor(600);
    check(count() === before, 'Landing: closing the member check within 2 minutes sends no call');
    // Someone books the next free hour; the server cache is cleared as an app write would do.
    const h = free[1];
    const day = new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const st = new Date(day + 'T' + String(h).padStart(2, '0') + ':00:00+07:00');
    env.sheet('Schedules').rows.push(['SCH-LT', 'PT-B', 'Budi', '081222222222', st.toISOString(), new Date(st.getTime() + 3600000).toISOString(), '', 'read', 'C-1', 'Rizky', '', '']);
    for (const k of Object.keys(env.cache)) if (k.indexOf('openslots') === 0) delete env.cache[k];
    await page.clock.runFor(121000);
    await page.locator('#slot-hours .slot-h[data-t="' + String(h).padStart(2, '0') + ':00"]').first().click();
    await page.waitForTimeout(600);
    const msg = (await page.textContent('#slot-msg')) || '';
    check(count() === before + 1, 'Landing: a pick after 2 minutes reloads the hours once (' + before + ' → ' + count() + ')');
    check(msg.includes('Jam ' + String(h).padStart(2, '0') + '.00 sudah terisi') && (await page.locator('#slot-msg .slot-alt').count()) >= 1, 'Landing: a taken hour shows "sudah terisi" with nearby free hours: ' + msg.trim());
    const altBox = await page.locator('#slot-msg .slot-alt').first().boundingBox();
    check(!!altBox && altBox.height >= 44, 'Landing: alternative hours are 44 px tap targets');
    await page.click('#slot-days [data-day="2"]');
    await page.waitForTimeout(200);
    check(await page.locator('#slot-msg').evaluate(el => el.hidden), 'Landing: switching day clears the "sudah terisi" message');
    // A second hour is taken; after 2 minutes, picking it reloads once and offers hours for that same day.
    const h2 = free[2];
    const st2 = new Date(day + 'T' + String(h2).padStart(2, '0') + ':00:00+07:00');
    env.sheet('Schedules').rows.push(['SCH-LT2', 'PT-C', 'Citra', '6283333333333', st2.toISOString(), new Date(st2.getTime() + 3600000).toISOString(), '', 'read', 'C-1', 'Rizky', '', '']);
    for (const k of Object.keys(env.cache)) if (k.indexOf('openslots') === 0) delete env.cache[k];
    await page.clock.runFor(121000);
    await page.click('#slot-days [data-day="1"]');
    await page.waitForTimeout(200);
    await page.locator('#slot-hours .slot-h[data-t="' + String(h2).padStart(2, '0') + ':00"]').first().click();
    await page.waitForTimeout(600);
    const altH = Number((await page.locator('#slot-msg .slot-alt').first().getAttribute('data-t')).slice(0, 2));
    await page.locator('#slot-msg .slot-alt').first().click();
    await page.waitForTimeout(300);
    check(await visible(page, '#member-check-modal'), 'Landing: tapping an alternative hour opens the member check');
    const pick = JSON.parse((await page.evaluate(() => localStorage.getItem('xnk_pending_slot'))) || '{}');
    check(pick.date === day && pick.time === String(altH).padStart(2, '0') + ':00' && pick.at > 0, 'Landing: the picked alternative keeps its own day and hour (' + JSON.stringify(pick) + ')');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);
  if (mine('Landing · HP (5)', 5)) await (async () => {
    const env = seededEnv();
    const { page, context, errors, navigations } = await openPage(browser, env, '/Landing', [], null, { touch: true });
    await page.evaluate(() => openRegistration());
    await page.waitForTimeout(400);
    await page.fill('#reg-name', 'Fajar');
    await page.fill('#reg-wa', '81577777777');
    await page.selectOption('#reg-goal', 'Weight Loss');
    await shot(page, 'landing-mobile-register');
    await page.evaluate(() => doRegisterStep1());
    await page.evaluate(() => doRegisterStep2());
    check((await page.textContent('#reg-step2-error')).includes('Pilih paket'), 'Landing: a package must be picked');
    await page.locator('#reg-packages .reg-pkg-card').first().click();
    check((await page.textContent('#reg-total')).includes('Rp'), 'Landing: the total shows once a package is picked');
    await page.evaluate(() => doRegisterStep2());
    await page.waitForTimeout(500);
    const row = env.sheet('MemberData').rows.find(r => r[1] === 'Fajar');
    check(!!row && row[13] && /^[a-f0-9]{32}$/.test(row[13]), 'registration creates the client with a session key');
    check(await visible(page, '#reg-step-3'), 'shows "Registrasi Berhasil!"');
    const saved = await page.evaluate(() => localStorage.getItem('xnk_member_token'));
    check(!!saved && env.call('getMemberProfile', saved).name === 'Fajar', 'new client is logged in on this device');
    await page.click('#reg-open-member');
    await page.waitForTimeout(300);
    check(navigations.some(u => u.startsWith('https://book.xnkbooking.my.id')), '"Lanjut Booking" goes to book.xnkbooking.my.id');
    check(noScriptGoogle(await shownUrls(page, navigations)), 'no script.google link shown to the client');

    // Program card → registration with that goal preselected.
    await page.evaluate(() => { closeMemberCheck(); });
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('[data-goal="Muscle Building"]').click());
    await page.evaluate(() => goToBooking('new'));
    await page.waitForTimeout(300);
    check((await page.inputValue('#reg-goal')) === 'Muscle Building', 'program card preselects the training goal');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);
  if (mine('Landing · HP (6)', 5)) await (async () => {
    // HTML in the Price List is shown as text, never run.
    const env = seededEnv();
    env.sheet('PriceList').rows.push(['P9', '<img src=x onerror="window.__xss=1">', 'regular', 1, 1, '<b>x</b>', '<img src=x onerror="window.__xss=2">', 'a', true]);
    const { page, context, errors } = await openPage(browser, env, '/Landing', [], null, { touch: true });
    check(!(await page.evaluate(() => window.__xss)), 'package names/descriptions are escaped');
    check((await page.locator('#pricing-track img').count()) === 0, 'no HTML injected into package cards');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);

  if (mine('Landing · desktop', 9)) await (async () => {
    const env = seededEnv();
    const { page, context, errors } = await openPage(browser, env, '/Landing', [], null, { viewport: DESKTOP, wait: LANDING_WAIT });
    check(await visible(page, '#hero-desk'), 'desktop hero visible');
    check((await page.textContent('.giant')).replace(/\s/g, '') === 'JIZDAN', 'giant "JIZDAN" behind the body');
    check(!(await page.locator('.callout, .hero-tag').count()), 'no muscle labels or tagline');
    check(!(await visible(page, '#hero-m')) && !(await visible(page, '#m-bar')), 'phone hero and bottom bar hidden on desktop');
    check(await visible(page, '.nav-links'), 'desktop nav links visible');
    check(await page.evaluate(() => {
      const f = document.getElementById('figure-desk').getBoundingClientRect();
      return Math.abs(f.left + f.width / 2 - window.innerWidth / 2) < 4;
    }), 'photo centred');
    if (ASSETS) {
      check(await page.evaluate(() => document.documentElement.classList.contains('js-motion')), 'scroll animations active');
      check(await page.evaluate(() => document.body.classList.contains('has-cursor')), 'custom cursor on desktop');
      check(['on', 'fallback'].includes(await page.getAttribute('#figure-desk', 'data-gl')), 'WebGL muscle light (' + (await page.getAttribute('#figure-desk', 'data-gl')) + ')');
      await page.mouse.move(900, 300);
      await page.waitForTimeout(900);
    }
    await shot(page, 'landing-desktop-hero');

    // Program latihan: a plain slider (native drag/scroll), never scroll-jacked —
    // holds regardless of whether the animation libraries loaded.
    check(await page.evaluate(() => getComputedStyle(document.getElementById('program-track')).transform === 'none'), 'the program cards are never transformed by JS (native slider, not scroll-jacked)');
    check(await page.evaluate(() => getComputedStyle(document.querySelector('.program-viewport')).overflowX === 'auto'), 'the program slider can be scrolled/dragged sideways');
    await page.evaluate(() => { const vp = document.getElementById('program-viewport'); vp.scrollLeft = vp.scrollWidth; vp.dispatchEvent(new Event('scroll')); });
    await page.waitForTimeout(200);
    check((await page.textContent('#program-idx')) === '04', 'the "01/04" counter follows manual scrolling of the slider');
    await page.evaluate(() => { const vp = document.getElementById('program-viewport'); vp.scrollLeft = 0; vp.dispatchEvent(new Event('scroll')); });
    await page.waitForTimeout(200);

    // Program latihan: prev/next buttons next to the "01/04" counter.
    check(await page.evaluate(() => document.getElementById('program-prev').disabled), 'previous-program button disabled at the first card');
    check(!(await page.evaluate(() => document.getElementById('program-next').disabled)), 'next-program button enabled when more cards remain');
    await page.click('#program-next');
    await page.waitForTimeout(600);
    check((await page.textContent('#program-idx')) !== '01', 'clicking the next-program button advances the slider');
    await page.click('#program-prev');
    await page.waitForTimeout(600);
    check((await page.textContent('#program-idx')) === '01', 'clicking the previous-program button goes back');
    await page.evaluate(() => { const vp = document.getElementById('program-viewport'); vp.scrollLeft = vp.scrollWidth; vp.dispatchEvent(new Event('scroll')); });
    await page.waitForTimeout(200);
    check(await page.evaluate(() => document.getElementById('program-next').disabled), 'next-program button disabled at the last card');
    await page.evaluate(() => { const vp = document.getElementById('program-viewport'); vp.scrollLeft = 0; vp.dispatchEvent(new Event('scroll')); });
    await page.waitForTimeout(200);

    if (ASSETS) {
      const ty = () => page.evaluate(() => getComputedStyle(document.getElementById('figure-desk')).getPropertyValue('--ty'));
      const initialTy = await ty();
      await scrollLanding(page, 900 * 0.8);
      check((await ty()) !== initialTy, 'the photo gets a subtle parallax while scrolling past the hero (no pin)');
      await shot(page, 'landing-desktop-scroll');
      await scrollLanding(page, (await sectionY(page, '#program')) + 40);
      await shot(page, 'landing-desktop-program');

      // Proses & FAQ live on the info page (overlay), not as sections of the landing.
      check(!(await page.evaluate(() => !!document.getElementById('method') || !!document.getElementById('faq') || !!document.querySelector('.marquee'))), 'landing no longer has the process, FAQ and ticker sections');
      await page.evaluate(() => document.querySelector('[data-info="proses"]').click());
      await page.waitForTimeout(200);
      check(await page.evaluate(() => !document.getElementById('info-page').hidden && document.querySelectorAll('#steps .step').length === 4), 'info page opens on the process tab with 4 steps');
      await page.evaluate(() => document.querySelector('[data-info-tab="faq"]').click());
      check(await page.evaluate(() => !document.querySelector('[data-info-pane="faq"]').hidden && document.querySelector('[data-info-pane="proses"]').hidden), 'info page FAQ tab shows the FAQ');
      await shot(page, 'landing-desktop-info');
      await page.evaluate(() => document.querySelector('[data-info-close]').click());
      check(await page.evaluate(() => document.getElementById('info-page').hidden), 'info page closes');
    }
    await scrollLanding(page, await sectionY(page, '#paket'));
    await shot(page, 'landing-desktop-paket');
    await scrollLanding(page, await sectionY(page, '#jadwal'));
    await shot(page, 'landing-desktop-jadwal');
    await scrollLanding(page, await sectionY(page, '#cta'));
    await shot(page, 'landing-desktop-cta');
    await page.evaluate(() => document.querySelector('#pricing-track .price').click());
    await page.waitForTimeout(900);
    check((await page.textContent('#member-check-modal')).includes('Sudah member?'), 'package card opens "Sudah member?"');
    await shot(page, 'landing-desktop-modal');
    await page.evaluate(() => goToBooking('new'));
    await page.waitForTimeout(400);
    await page.fill('#reg-name', 'Gita');
    await page.fill('#reg-wa', '81566666666');
    await page.selectOption('#reg-goal', 'Weight Loss');
    await page.evaluate(() => doRegisterStep1());
    await page.waitForTimeout(300);
    check((await page.locator('#reg-packages .reg-pkg-card[aria-pressed="true"]').count()) === 1, 'the clicked package is preselected');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);

  if (mine('Landing · slot kosong (kapasitas per coach, bukan sekadar hitung kepala)', 3)) await (async () => {
    const env = seededEnv();
    env.ss.seed('Coaches', [
      ['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman'],
      ['C-1', 'Rizky', '6281112223334', 'Strength', '', 'Bio', '3 Tahun'],
      ['C-2', 'Dina', '6281112223335', 'Cardio', '', 'Bio', '2 Tahun'],
    ]);
    // Jam dihitung di WIB, seperti mesin slot server (mesin ini tidak harus berzona waktu WIB).
    const wibDate = days => new Date(Date.now() + days * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const at = (days, h) => new Date(wibDate(days) + 'T' + ('0' + h).slice(-2) + ':00:00+07:00').toISOString();
    const plusH = (iso, h) => new Date(new Date(iso).getTime() + h * 3600000).toISOString();
    const rows = env.sheet('Schedules').rows;
    // Hari ke-4: cuma C-1 sibuk jam 10 — C-2 masih bisa, jadi jam itu HARUS tetap kosong
    // (dulu, kalau ada coach terdaftar lain yang jadi hantu/tidak dipakai, ini akan salah dianggap penuh).
    rows.push(['SCH-M1', 'PT-A', 'Ani Anggraini', '6281111111111', at(4, 10), plusH(at(4, 10), 1), '', 'read', 'C-1', 'Rizky', '', '']);
    // Hari ke-5: C-1 sibuk + 1 booking yang belum ditugaskan admin (coachId kosong) jam 10 —
    // dua "kursi" dari dua coach terpakai, jadi jam itu HARUS penuh (booking tanpa coach dulu tidak menghalangi apa-apa).
    rows.push(['SCH-M2', 'PT-B', 'Budi', '081222222222', at(5, 10), plusH(at(5, 10), 1), '', 'read', 'C-1', 'Rizky', '', '']);
    rows.push(['SCH-M3', 'PT-C', 'Citra', '6283333333333', at(5, 10), plusH(at(5, 10), 1), '', 'unread', '', '']);
    const { page, context, errors } = await openPage(browser, env, '/Landing', [], null, { viewport: DESKTOP, wait: LANDING_WAIT });

    // Dua coach aktif: pilih coach dulu, jam baru muncul.
    check((await page.textContent('#slot-hours')).includes('Pilih coach dulu'), 'dua coach aktif: jam tidak ditampilkan sebelum coach dipilih');
    await page.click('#slot-coaches .slot-coach[data-coach="C-2"]');
    await page.waitForSelector('#slot-days [data-day="4"]');
    await page.click('#slot-days [data-day="4"]');
    await page.waitForTimeout(300);
    check(!(await page.locator('#slot-hours .slot-h[data-t="10:00"]').first().evaluate(el => el.disabled)),
      'hari ke-4: jam 10 tetap kosong karena coach lain (C-2) masih bisa — bukan sekadar hitung kepala booking');

    await page.click('#slot-days [data-day="5"]');
    await page.waitForTimeout(300);
    check(await page.locator('#slot-hours .slot-h[data-t="10:00"]').first().evaluate(el => el.disabled && el.classList.contains('taken')),
      'hari ke-5: jam 10 penuh — booking tanpa coach tetap makan satu kursi kapasitas');
    await shot(page, 'landing-desktop-slot-multicoach');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);

  if (mine('Landing · slot kosong (jam kerja asli coach, CoachAvailability)', 5)) await (async () => {
    const env = seededEnv();
    const dow = new Date(new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }) + 'T12:00:00+07:00').getUTCDay();
    const dayNames = ['minggu', 'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu'];
    env.ss.seed('CoachAvailability', [
      ['Coach ID', 'Hari', 'Jam Mulai', 'Jam Selesai'],
      ['C-1', dayNames[dow], '08:00', '10:00'],
    ]);
    const { page, context, errors } = await openPage(browser, env, '/Landing', [], null, { viewport: DESKTOP, wait: LANDING_WAIT });
    await page.click('#slot-days [data-day="1"]');
    await page.waitForTimeout(300);
    const hours = await page.locator('#slot-hours .slot-h').evaluateAll(els => els.map(e => String(Number(e.getAttribute('data-t').slice(0, 2)))).sort());
    check(hours.length === 2 && hours.includes('8') && hours.includes('9'),
      'jam kerja asli coach (08–10, diisi admin di CoachAvailability) mempersempit jendela hari itu, bukan jam buka default (' + hours.join(',') + ')');
    await shot(page, 'landing-desktop-slot-envelope');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);
  if (mine('Landing · slot kosong (jam kerja asli coach, CoachAvailability) (2)', 5)) await (async () => {
    // Sheet CoachAvailability masih kosong (kondisi nyata saat ini, belum ada UI admin untuk isi) →
    // tidak boleh ada regresi: jendela jam tetap DAY_HOURS seperti sebelumnya.
    const env = seededEnv();
    const { page, context, errors } = await openPage(browser, env, '/Landing', [], null, { viewport: DESKTOP, wait: LANDING_WAIT });
    await page.click('#slot-days [data-day="1"]');
    await page.waitForTimeout(300);
    const hours = await page.locator('#slot-hours .slot-h').evaluateAll(els => els.map(e => Number(e.getAttribute('data-t').slice(0, 2))));
    const dow = new Date(new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }) + 'T12:00:00+07:00').getUTCDay();
    const expected = ({ 0: [6, 12], 1: [6, 21], 2: [6, 21], 3: [6, 21], 4: [6, 21], 5: [6, 21], 6: [6, 21] })[dow];
    check(hours.length === expected[1] - expected[0], 'no CoachAvailability rules → falls back to the default opening hours, no regression (' + hours.length + ' jam)');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);
  if (mine('Landing · jam operasional dari Pengaturan admin (BUSINESS_HOURS_JSON)', 9)) await (async () => {
    const env = seededEnv();
    const dow = new Date(new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }) + 'T12:00:00+07:00').getUTCDay();   // WIB, like the server
    const hoursMap = { 0: [6, 12], 1: [6, 21], 2: [6, 21], 3: [6, 21], 4: [6, 21], 5: [6, 21], 6: [6, 21] };
    hoursMap[dow] = [9, 12];
    env.props.BUSINESS_HOURS_JSON = JSON.stringify(hoursMap);
    const { page, context, errors } = await openPage(browser, env, '/Landing', [], null, { viewport: DESKTOP, wait: LANDING_WAIT });
    await page.click('#slot-days [data-day="1"]');
    await page.waitForTimeout(300);
    const hours = await page.locator('#slot-hours .slot-h').evaluateAll(els => els.map(e => Number(e.getAttribute('data-t').slice(0, 2))).sort((a, b) => a - b));
    check(hours.length === 3 && hours[0] === 9 && hours[hours.length - 1] === 11,
      'jam operasional yang diatur admin lewat Pengaturan (09–12) dipakai Landing, bukan jam buka default (' + hours.join(',') + ')');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);
  // Hero text never overlaps the giant JIZDAN, also on short laptop screens.
  for (const vp of [DESKTOP, { width: 1366, height: 657 }, { width: 1280, height: 720 }, { width: 1024, height: 640 }]) {
    if (!mine('Landing · desktop · teks hero ' + vp.width + '×' + vp.height, 3)) continue;
    const env = seededEnv();
    const { page, context, errors } = await openPage(browser, env, '/Landing', [], null, { viewport: vp, wait: LANDING_WAIT });
    const hit = await page.evaluate(() => {
      const r = sel => document.querySelector(sel).getBoundingClientRect();
      const cross = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const g = r('.giant');
      const labels = [...document.querySelectorAll('.hero-labels span')].map(e => e.getBoundingClientRect());
      return ['.hero-labels', '.hero-copy', '.hero-side'].filter(sel => cross(r(sel), g))
        .concat(cross(labels[0], labels[1]) ? ['labels'] : []);
    });
    check(!hit.length, vp.width + '×' + vp.height + ': hero text does not overlap JIZDAN' + (hit.length ? ' (' + hit.join(', ') + ')' : ''));
    if (vp.height < 700) await shot(page, 'landing-desktop-hero-' + vp.width + 'x' + vp.height);
    noErrors(errors);
    await context.close();
  }
  if (mine('Landing · jam operasional dari Pengaturan admin (BUSINESS_HOURS_JSON) (2)', 5)) await (async () => {
    // Reduced motion: no intro, no scroll animations, static photo.
    const env = seededEnv();
    const { page, context, errors } = await openPage(browser, env, '/Landing', [], null, { viewport: DESKTOP, reducedMotion: 'reduce' });
    check(!(await page.locator('#intro').count()), 'reduced motion: no intro');
    check(!(await page.evaluate(() => document.documentElement.classList.contains('js-motion'))), 'reduced motion: no scroll animations');
    check(!(await page.getAttribute('#figure-desk', 'data-gl')), 'reduced motion: static photo');
    noErrors(errors);
    await context.close();
  })().catch(sectionCrash);
  if (ASSETS) {
    // Animation libraries unreachable: page still works (static).
    const env = seededEnv();
    const { page, context, errors } = await openPage(browser, env, '/Landing', [], null, { viewport: DESKTOP, blockCdn: true, wait: 5200 });
    check(!(await visible(page, '#intro')), 'without GSAP the intro still goes away');
    check((await page.locator('#pricing-track .price').count()) > 0, 'without GSAP the content still loads');
    await page.evaluate(() => { openMemberCheck(); goToBooking('existing'); });
    await page.waitForTimeout(300);
    check(await visible(page, '#verify-phone'), 'without GSAP the member flow still works');
    noErrors(errors);
    await context.close();
  }
  if (process.env.VIDEO_DIR) {
    // Scroll-through recordings for review.
    for (const [name, opts] of [['landing-desktop', { viewport: DESKTOP }], ['landing-mobile', { touch: true }]]) {
      const env = seededEnv();
      const dir = path.join(process.env.VIDEO_DIR, name);
      const { page, context } = await openPage(browser, env, '/Landing', [], null, Object.assign({ video: dir, wait: 3600 }, opts));
      const h = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
      if (opts.viewport) { for (let x = 300; x <= 1100; x += 40) { await page.mouse.move(x, 250 + (x % 200)); await page.waitForTimeout(25); } }
      for (let y = 0; y <= h; y += opts.viewport ? 60 : 45) {
        await page.evaluate(top => { const l = window.__landing.lenis(); if (l) l.scrollTo(top, { immediate: true, force: true }); else window.scrollTo(0, top); }, y);
        await page.waitForTimeout(40);
      }
      await page.waitForTimeout(1200);
      await context.close();
      const file = fs.readdirSync(dir).find(f => f.endsWith('.webm'));
      if (file) fs.renameSync(path.join(dir, file), path.join(process.env.VIDEO_DIR, name + '.webm'));
    }
  }

  await browser.close();
  console.log('\n' + sectionsRun + ' of ' + sectionNames.size + ' sections in this part');
  if (!sectionsRun) { console.log('  ✗ this part has no section: more parts than sections'); failures++; }
  console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll browser checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
