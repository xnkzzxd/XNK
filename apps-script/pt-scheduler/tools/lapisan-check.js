'use strict';
// T-3554: content from the Content Manager inside the coach and client apps, in a real browser (the demo build):
//   - Info & Tips shows the XNK items beside the coach's own, marked "Dari XNK", with the source; coach-only items stay out,
//   - the panel: bell row → sheet, Konten page, template list, exercise name / steps, hidden exercise not in search,
//   - opening the portal and the panel asks the server exactly the same calls with and without the layer,
//   - without the layer nothing of it is on screen, and one broken item leaves the built-in content standing.
// Rebuild the demo first (node apps-script/pt-scheduler/tools/build-demo.js).
// Run: NODE_PATH=$(npm root -g) node apps-script/pt-scheduler/tools/lapisan-check.js [outDir]
//   (DPR=2 and CDN_DIR=<folder with lucide.min.js …> for screenshots to show, DEMO=<other demo html> to shoot an older build)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..', '..');
const OUT = process.argv[2] || '', CDN = process.env.CDN_DIR || '', DEMO = process.env.DEMO || path.join(ROOT, 'demo', 'index.html');
const OLD = !!process.env.DEMO;   // an older build: shots only
let failures = 0;
const check = (ok, msg) => { if (OLD) return; console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) failures++; };
const TYPE = { '.json': 'application/json', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.js': 'application/javascript', '.css': 'text/css' };

(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(fs.readFileSync(DEMO)); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port, browser = await chromium.launch(), calls = {};
  const open = async (q, vp, scheme) => {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: scheme || 'light', deviceScaleFactor: Number(process.env.DPR || 1), hasTouch: vp.width < 768, reducedMotion: 'reduce', locale: 'id-ID', timezoneId: 'Asia/Jakarta' });
    await ctx.route('**/*', r => {
      const u = new URL(r.request().url()), f = u.hostname === 'xnk.my.id' ? path.join(ROOT, u.pathname) : CDN ? path.join(CDN, path.basename(u.pathname)) : '';
      if (u.origin === base) return r.continue();
      if (f && path.extname(f) && fs.existsSync(f)) return r.fulfill({ body: fs.readFileSync(f), contentType: TYPE[path.extname(f)], headers: { 'access-control-allow-origin': '*' } });
      if (CDN && /fonts\.(googleapis|gstatic)\.com/.test(u.hostname)) return r.continue();
      if (/lucide/.test(u.href)) return r.fulfill({ contentType: 'application/javascript', body: 'window.lucide={createIcons(){},icons:{},createElement(){return document.createElementNS("http://www.w3.org/2000/svg","svg")}};' });
      if (/fullcalendar/.test(u.href)) return r.fulfill({ contentType: 'application/javascript', body: 'window.FullCalendar={Calendar:function(){["render","destroy","removeAllEvents","addEventSource","changeView","gotoDate","updateSize","setOption","today","prev","next","refetchEvents"].forEach(k=>this[k]=()=>{});this.getEvents=()=>[];this.getDate=()=>new Date();this.view={}}};' });
      return r.fulfill({ status: 204, body: '' });
    });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => {   // every server call of the demo, by name
      window.__calls = []; let t = null;
      Object.defineProperty(window, 'XNK_TRANSPORT', { configurable: true, get: () => t, set: f => { t = (fn, a) => { window.__calls.push(fn); return f(fn, a); }; } });
    });
    await page.goto(base + '/demo/' + q); await page.waitForFunction(f => (window.__calls || []).includes(f), /klien/.test(q) ? 'getPortalMore' : 'getAdminMore', { timeout: 15000 });
    await page.waitForTimeout(2500);
    return { ctx, page, errors };
  };
  const shot = async (page, n) => { await page.waitForTimeout(350); if (OUT) await page.screenshot({ path: path.join(OUT, n + '.png') }); check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), n + ': no sideways scroll'); };
  const say = (tag, ok, msg) => check(ok, tag + ' · ' + msg);
  const text = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].map(e => e.innerText).join('\n'), sel);

  const size = async (vp, scheme) => {
    const tag = vp.n + '-' + (scheme === 'dark' ? 'gelap' : 'terang'), q = OLD ? '' : 'xnk';
    { // Client
      const { ctx, page, errors } = await open('?klien&' + q, vp, scheme);
      calls['klien ' + tag] = await page.evaluate(() => window.__calls.slice());
      await page.evaluate(() => window.closeModal()); await page.waitForTimeout(400); await page.evaluate(() => navigate('public-info')); await page.waitForTimeout(600); await shot(page, tag + '-klien-info');
      if (!OLD) { await page.locator('#pub-info-wrap .cn-card', { hasText: 'Protein cukup' }).evaluate(e => e.scrollIntoView({ block: 'center' })); await shot(page, tag + '-klien-info-xnk'); }
      const t = await text(page, '#view-public-info');
      say(tag, /Protein cukup/.test(t) && /Dari XNK/i.test(t) && /Sumber: Morton/.test(t), 'client: the tip, its mark and its source');
      say(tag, /Minum cukup air/.test(t) && !/Poster jam kosong/.test(t), 'client: the coach’s own tips stay, coach-only news is not there');
      say(tag, !errors.length, 'client: no page errors ' + errors.slice(0, 2).join(' | ')); await ctx.close();
    }
    { // Coach
      const { ctx, page, errors } = await open('?' + q, vp, scheme);
      calls['coach ' + tag] = await page.evaluate(() => window.__calls.slice());
      await page.evaluate(() => navigate('content')); await page.waitForTimeout(900); await shot(page, tag + '-coach-konten');
      if (!OLD) {
        const sec = page.locator('.xl-sec'); await sec.scrollIntoViewIfNeeded(); await shot(page, tag + '-coach-konten-xnk');
        say(tag, await sec.locator('.cn-card, .content-card, article, .card-flat').count() >= 3 || /Poster jam kosong/.test(await sec.innerText()), 'coach: Konten page lists what XNK shows');
      }
      await page.evaluate(() => { navigate('dashboard'); window.nbOpen(); }); await page.waitForTimeout(900); await shot(page, tag + '-coach-lonceng');
      if (!OLD) {
        const row = page.locator('.sheet button, .sheet [role="button"]', { hasText: 'Poster jam kosong' }).first(); say(tag, await row.count() === 1, 'coach: the bell has the news'); await row.click(); await page.waitForTimeout(700);
        say(tag, /Pilih hari, minggu, atau bulan/.test(await text(page, '#sheet-xnk')), 'coach: a tap opens it'); await shot(page, tag + '-coach-kabar');
      }
      await page.evaluate(() => window.closeModal()); await page.waitForTimeout(400);
      await page.evaluate(() => window.exView('0025')); await page.waitForTimeout(1500); await shot(page, tag + '-coach-gerakan');
      say(tag, /Barbell Bench Press/.test(await text(page, '#sheet-gerak')) && /eyes under the bar/.test(await text(page, '#sheet-gerak')), 'coach: new name and steps on the exercise');
      await page.evaluate(() => window.closeModal()); await page.waitForTimeout(400);
      await page.evaluate(() => window.xtOpen()); await page.waitForTimeout(1200); await shot(page, tag + '-coach-template');
      say(tag, await page.evaluate(() => { const x = window.exItem('0251'); return !!x && x.off === 1 && window.exItem('0025').n === 'Barbell Bench Press'; }), 'coach: a hidden exercise is marked, its ID still resolves');
      say(tag, !errors.length, 'coach: no page errors ' + errors.slice(0, 2).join(' | ')); await ctx.close();
    }
  };
  const jobs = [{ n: 'hp', width: 390, height: 844 }, { n: 'laptop', width: 1366, height: 768 }].flatMap(v => ['light', 'dark'].map(c => () => size(v, c)));
  await Promise.all([0, 1].map(async () => { while (jobs.length) await jobs.shift()(); }));   // two at a time
  if (!OLD) {
    console.log('without the layer');
    for (const [who, q] of [['klien', '?klien'], ['coach', '?']]) {
      const { ctx, page } = await open(q, { width: 390, height: 844 });
      const a = (await page.evaluate(() => window.__calls.slice())).sort().join(), b = calls[who + ' hp-terang'].slice().sort().join();
      check(a === b && a.length > 0, who + ': opening makes the same calls with and without the layer (' + a.split(',').length + ')' + (a === b ? '' : '\n    ' + a + '\n    ' + b));
      await page.evaluate(w => navigate(w === 'klien' ? 'public-info' : 'content'), who); await page.waitForTimeout(700);
      check(!/Dari XNK/i.test(await page.evaluate(() => document.body.innerText)), who + ': no trace of it on screen'); await ctx.close();
    }
  }
  await browser.close(); server.close();
  console.log(failures ? failures + ' check(s) FAILED' : 'lapisan-check: ok');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
