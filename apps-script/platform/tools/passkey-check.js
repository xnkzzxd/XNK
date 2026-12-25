'use strict';
// T-3700: passkey login end to end. The real panel (static build) at https://coach.xnkcoach.id/xnk/ (routed, nothing leaves
// this machine), the real engine in this process, and Chrome's virtual authenticator in place of a fingerprint reader.
//   NODE_PATH=$(npm root -g) node apps-script/platform/tools/passkey-check.js
//   SHOTS_DIR=dir   also save screenshots (phone + desktop, light + dark); ASSETS_DIR=dir as in browser-check.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const G = require('../adapters/google.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('./gs-source.js');
const { build } = require('../../pt-scheduler/tools/build-static.js');

const EXEC = 'https://engine.test/xnk', HOME = 'https://coach.xnkcoach.id/xnk/', PIN = '123456';
const SHOTS = process.env.SHOTS_DIR || '', ASSETS = process.env.ASSETS_DIR || '';
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'out', 'demo-seed.json'), 'utf8'));
const site = build({ site: 'app', exec: EXEC });
const TYPE = { js: 'application/javascript', css: 'text/css', html: 'text/html', json: 'application/json' };
const ICONS = "window.lucide={icons:new Proxy({},{get:()=>[['circle',{cx:12,cy:12,r:9}]]}),createElement:(n,a)=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const k in a||{})s.setAttribute(k,a[k]);return s}};";
let failures = 0;
const check = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) failures++; };

function makeEngine(on) {
  const store = createMemoryStore(), sheets = {};
  Object.keys(seed.sheets).forEach(n => { sheets[n] = seed.sheets[n].map(r => G.decodeRow(r)); });
  store.put('xnk', { sheets, props: Object.assign({}, seed.props, on ? { PASSKEY_ENABLED: 'true' } : {}) });
  return createEngine(gsSource(), { store });
}
async function open(browser, eng, o) {
  o = Object.assign({ width: 390, height: 844, scheme: 'light', auth: true }, o);
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: o.width, height: o.height }, colorScheme: o.scheme, deviceScaleFactor: SHOTS ? 2 : 1, userAgent: o.ua, reducedMotion: 'reduce', timezoneId: 'Asia/Jakarta' });
  await context.addInitScript(() => { try { localStorage.setItem('xnk_baru', '99999999'); } catch (e) {} });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.href.startsWith(EXEC)) return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: (await eng.handle('xnk', route.request().postData() || '')).text });
    if (url.href.startsWith(HOME)) {
      const f = url.pathname.slice('/xnk/'.length) || 'index.html';
      return site[f] !== undefined ? route.fulfill({ contentType: TYPE[f.split('.').pop()] || 'text/plain', body: site[f] }) : route.fulfill({ status: 404, body: '' });
    }
    const asset = n => ASSETS && fs.existsSync(path.join(ASSETS, n)) ? fs.readFileSync(path.join(ASSETS, n)) : null;
    if (url.href.includes('unpkg.com/lucide')) return route.fulfill({ contentType: TYPE.js, body: asset('lucide.min.js') || ICONS });
    if (url.href.includes('fonts.googleapis.com/css') && asset('inter-latin-wght-normal.woff2')) return route.fulfill({ contentType: TYPE.css, body: "@font-face{font-family:'Inter';font-weight:100 900;src:url(https://assets.test/inter.woff2) format('woff2')}" });
    if (url.href === 'https://assets.test/inter.woff2') return route.fulfill({ contentType: 'font/woff2', headers: { 'Access-Control-Allow-Origin': '*' }, body: asset('inter-latin-wght-normal.woff2') });
    return route.fulfill({ status: 204, body: '' });
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  let cdp = null, authenticatorId = '';
  if (o.auth) {
    cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    ({ authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }));
  }
  await page.goto(HOME);
  await page.waitForSelector('#admin-login:not(.hide)');
  await page.waitForTimeout(500);
  return { page, context, errors, cdp, authenticatorId };
}
const shown = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return !!e && !!e.getClientRects().length; }, sel);
async function pinLogin(page, pin) {
  await page.fill('#admin-pin', pin || PIN);
  await page.click('#admin-login-btn');
  await page.waitForSelector('#admin-login', { state: 'hidden' });
}
async function logout(page) {
  await page.evaluate(() => { localStorage.removeItem('xnk_admin_token'); });
  await page.reload();
  await page.waitForSelector('#admin-login:not(.hide)');
  await page.waitForTimeout(500);
}
async function toSecurity(page) {
  await page.evaluate(() => { window.navigate('settings'); });
  await page.waitForTimeout(900);
  await page.evaluate(() => { window.settingsOpen('keamanan'); });
  await page.waitForTimeout(600);
}
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };

async function flow(browser, o, tag) {
  console.log('Passkey · ' + tag);
  const eng = makeEngine(true), t = await open(browser, eng, o), page = t.page;
  check(!(await shown(page, '#admin-passkey-btn')), 'no passkey button before the first passkey');
  await shot(page, tag + '-0-sebelum');
  await pinLogin(page);
  await page.waitForSelector('#sheet-psk:not(.hide)', { timeout: 10000 });
  check((await page.textContent('#psk-title')) === 'Masuk tanpa PIN?', 'the offer comes once after a PIN login');
  await shot(page, tag + '-2-tawaran');
  await page.click('#psk-add');
  await page.waitForSelector('#sheet-psk', { state: 'hidden' });
  check((await t.cdp.send('WebAuthn.getCredentials', { authenticatorId: t.authenticatorId })).credentials.length === 1, 'the device holds one passkey');
  await toSecurity(page);
  check(/1 perangkat/.test(await page.textContent('#psk-row')), 'Pengaturan → Keamanan shows the count');
  await shot(page, tag + '-3-keamanan');
  await page.click('#psk-row button');
  await page.waitForSelector('#psk-body .nb-row');
  await shot(page, tag + '-4-daftar');
  const small = await page.$$eval('#psk-body button', l => l.filter(b => b.getBoundingClientRect().height < 44).map(b => b.className));
  check(!small.length || !(o.width < 768), 'touch targets are at least 44 px ' + small.join(','));
  await page.click('#psk-add');
  await page.waitForFunction(() => /sudah punya/.test((document.querySelector('#psk-body .form-error') || {}).textContent || ''));
  check(true, 'a second one on the same device is explained');
  await logout(page);
  check(await shown(page, '#admin-passkey-btn'), 'the login page shows the passkey button');
  await shot(page, tag + '-1-masuk');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
  await page.click('#admin-passkey-btn');
  await page.waitForSelector('#admin-login', { state: 'hidden' });
  check(await page.evaluate(() => window.currentView === 'dashboard' && window.members.length > 0), 'passkey opens the panel with its data');
  await page.waitForTimeout(1500);
  check(!(await shown(page, '#sheet-psk')), 'no second offer');
  await logout(page);
  await t.cdp.send('WebAuthn.setUserVerified', { authenticatorId: t.authenticatorId, isUserVerified: false });
  await page.click('#admin-passkey-btn');
  await page.waitForSelector('#admin-login-error:not(.hide)', { timeout: 70000 });
  check(await shown(page, '#admin-login-btn'), 'a refused fingerprint leaves the PIN: ' + (await page.textContent('#admin-login-error')));
  await t.cdp.send('WebAuthn.setUserVerified', { authenticatorId: t.authenticatorId, isUserVerified: true });
  await pinLogin(page);
  await toSecurity(page);
  await page.click('#psk-row button');
  await page.click('#psk-body .nb-row button');
  await page.click('#btn-confirm-modal-yes');
  await page.waitForSelector('#psk-body .nb-row', { state: 'detached' });
  await logout(page);
  check(!(await shown(page, '#admin-passkey-btn')), 'removed: the button is gone from the login page');
  check(!t.errors.length, 'no page errors ' + t.errors.join(' | '));
  await t.context.close();
}
// A team coach has no Pengaturan: the row sits in their own profile, and only their own passkeys are in it.
async function team(browser, o, tag) {
  const eng = makeEngine(true), rpc = async (fn, args) => JSON.parse((await eng.handle('xnk', JSON.stringify({ fn, args }))).text);
  const owner = (await rpc('adminLogin', [PIN])).data.token;
  const made = await rpc('setCoachPin', [owner, 'C-1', '654321']);
  const t = await open(browser, eng, o), page = t.page;
  if (!made.ok) throw new Error('setCoachPin: ' + JSON.stringify(made));
  await pinLogin(page, '654321');
  await page.waitForSelector('#sheet-psk:not(.hide)', { timeout: 10000 });
  await page.click('#psk-add');
  await page.waitForSelector('#sheet-psk', { state: 'hidden' });
  await page.evaluate(() => { window.navigate('coaches'); window.coachTab('coach'); window.openCoachProfile('C-1'); });
  await page.waitForTimeout(1200);
  const row = await page.$('#psk-row');
  check(!!row && await row.isVisible(), 'team coach: the row is in their own profile');
  if (row) { await row.scrollIntoViewIfNeeded(); check(/1 perangkat/.test(await row.textContent()), 'team coach: one passkey'); }
  await shot(page, tag);
  check((await rpc('getPasskeys', [owner])).data.list.length === 0, 'the owner does not see the team coach\'s passkey as their own');
  check(!t.errors.length, 'no page errors ' + t.errors.join(' | '));
  await t.context.close();
}
async function hidden(browser, what, o, on) {
  const eng = makeEngine(on !== false), t = await open(browser, eng, o), page = t.page;
  if (o.shell) await page.evaluate(() => { window.__TAURI__ = {}; });
  await pinLogin(page);
  await page.waitForTimeout(1500);
  await toSecurity(page);
  check(!(await shown(page, '#sheet-psk')) && !(await shown(page, '#psk-row')), what + ': no offer and no row');
  check(!t.errors.length, 'no page errors ' + t.errors.join(' | '));
  await t.context.close();
}
(async () => {
  const browser = await chromium.launch();
  const jobs = [flow(browser, {}, 'hp-terang'), flow(browser, { width: 1440, height: 900 }, 'pc-terang')];
  if (SHOTS) jobs.push(flow(browser, { scheme: 'dark' }, 'hp-gelap'), flow(browser, { width: 1440, height: 900, scheme: 'dark' }, 'pc-gelap'));
  const A = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36 XNKAndroid', M = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
  jobs.push(team(browser, {}, 'hp-terang-5-coach-tim'));
  jobs.push(hidden(browser, 'feature off', {}, false), hidden(browser, 'old Android app', { ua: A }), hidden(browser, 'Mac app', { ua: M, shell: true, width: 1280 }));
  for (const r of await Promise.allSettled(jobs)) if (r.status === 'rejected') check(false, String(r.reason && r.reason.stack || r.reason).slice(0, 700));
  await browser.close();
  console.log(failures ? failures + ' failed' : 'all passed');
  process.exit(failures ? 1 : 0);
})();
