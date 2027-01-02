'use strict';
// New XNK HQ, wave 2: walks the page served by tools/hq-dev.js on a phone (390 × 844) and a PC (1440 × 900), light and
// dark, checks the basics (no sideways scroll, no console errors, every screen draws) and saves screenshots.
//   node apps-script/platform/tools/hq-check.js [baseUrl] [outDir]
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:8790/adminxnk/';
const OUT = path.resolve(process.argv[3] || 'dist/hq-shots');
const PIN = '123456';

async function run() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const problems = [];
  const jobs = [], last = [];   // the four runs go side by side; ending every login comes after all of them
  for (const dev of [{ n: 'hp', w: 390, h: 844 }, { n: 'pc', w: 1440, h: 900 }]) {
    for (const scheme of ['light', 'dark']) jobs.push((async () => {
      const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: Number(process.env.DPR || 1), colorScheme: scheme, hasTouch: dev.n === 'hp', isMobile: dev.n === 'hp' });
      const page = await ctx.newPage();
      page.on('pageerror', e => problems.push(dev.n + '/' + scheme + ': ' + e.message));
      page.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) problems.push(dev.n + '/' + scheme + ': ' + m.text()); });
      const tag = dev.n + (scheme === 'dark' ? '-gelap' : '');
      const shot = async (name) => {
        await page.waitForTimeout(250);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        if (wide) problems.push(tag + ' ' + name + ': sideways scroll');
        await page.screenshot({ path: path.join(OUT, tag + '-' + name + '.png') });
      };
      await page.goto(BASE);
      if (scheme === 'light' && dev.n === 'hp') await shot('0-masuk');
      const login = async () => { await page.fill('#pin', PIN); await page.click('#login-go'); };
      await login();
      await page.waitForSelector('.hero');
      await page.waitForFunction(() => !document.querySelector('.skel'));
      await shot('1-beranda');
      const full = async (name) => {   // the whole page in one picture, tab bar at its end
        const tall = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.getElementById('main').scrollHeight));
        await page.setViewportSize({ width: dev.w, height: Math.max(dev.h, tall) }); await shot(name); await page.setViewportSize({ width: dev.w, height: dev.h });
      };
      await full('1b-beranda-penuh');
      // T-4201: one line per coach, and the common jobs in at most 2 taps from here.
      const who = await page.$$eval('.next .next-t', a => a.map(x => x.dataset.slug));
      if (who.length !== new Set(who).size || who.length > 5) problems.push(tag + ': Hari ini lines ' + who.join());
      const close = async () => { await page.click('.sheet-head [data-act="close"]'); await page.waitForSelector('#sheet', { state: 'hidden' }); };
      await page.locator('.next [data-act="chat"]').first().click(); await page.waitForSelector('#ch-text'); await close();
      for (const [act, sel] of [['plan', '#pl-cycle'], ['free', '#fr-tier']]) {
        await page.locator('[data-act="next-more"]').nth(1).click(); if (act === 'plan') await shot('1c-baris-lainnya');
        await page.click('#sheet-body [data-act="' + act + '"]'); await page.waitForSelector(sel, { state: 'attached' }); await close();
      }
      await page.click('.next [data-act="disc"]'); await page.waitForSelector('#ds-value'); await shot('1d-diskon-free'); await close();
      await page.click('[data-act="week"]'); await shot('1e-ringkasan'); await close();
      await page.click('[data-act="step"][data-k="klien"]'); await page.waitForSelector('#filter'); await shot('1f-langkah');
      await page.selectOption('#filter', 'all');
      await page.click('[data-act="tab"][data-tab="coach"] >> visible=true');
      await page.waitForSelector('[data-act="coach"] >> visible=true');
      await shot('2-coach');
      await page.click('[data-act="coach"][data-slug="vinna"] >> visible=true');
      await page.waitForSelector('.hero .plan');
      await page.waitForFunction(() => !document.querySelector('.skel'));
      await shot('3-detail'); await full('3a-detail-penuh');
      if (dev.n === 'hp') { if (await page.$('#nt-x, .pick')) problems.push(tag + ': usage starts open on a phone'); await page.click('[data-k="note"]'); await page.click('[data-k="use"]'); await page.click('[data-act="fold"][data-k="more"]'); await full('3c-detail-terbuka'); await page.click('[data-act="fold"][data-k="more"]'); }
      if (dev.n === 'hp') { await page.evaluate(() => document.getElementById('main').scrollIntoView()); await page.mouse.wheel(0, 900); await shot('3b-detail-bawah'); }
      await page.evaluate(() => { document.getElementById('main').scrollTop = 0; window.scrollTo(0, 0); });
      await page.click('.hero [data-act="chat"]'); await page.waitForSelector('#ch-text'); 
      const t0 = await page.inputValue('#ch-text'), bit = page.locator('#ch-bits [data-k="angka"]');
      await page.locator('#ch-bits [data-k="fitur"]').waitFor();
      await bit.click(); await page.click('#ch-bits [data-k="diskon"]'); await shot('16-chat');
      if (!/klien dan \d+ sesi selesai/.test(await page.inputValue('#ch-text'))) problems.push(tag + ': sentence not added');
      await bit.click(); await page.click('#ch-bits [data-k="diskon"]');
      if (await page.inputValue('#ch-text') !== t0) problems.push(tag + ': sentences not taken out again');
      const href = await page.getAttribute('#ch-go', 'href');
      if (!/^https:\/\/wa\.me\/62\d+\?text=Halo%20Coach%20Vinna/.test(href || '')) problems.push(tag + ' chat link: ' + href);
      await page.selectOption('#ch-tpl', 'kabar');
      if (await page.getAttribute('#ch-go', 'href')) problems.push(tag + ': a text with {kabar} left can be opened');
      await page.click('.sheet-head [data-act="close"]');
      await page.waitForSelector('.feats'); await page.evaluate(() => document.querySelector('.pick').scrollIntoView({ block: 'center' })); await page.evaluate(() => window.scrollBy(0, innerWidth < 900 ? 170 : 0)); await shot('22-pemakaian');
      await page.locator('[data-act="act"][data-k="klien"]').click(); if (!await page.locator('[data-k="klien"][aria-pressed="true"]').count()) problems.push(tag + ': use number not picked');
      await page.locator('[data-act="note"][data-id]').first().click(); await page.waitForSelector('#nt-follow'); await shot('20-catatan');
      await page.click('.sheet-head [data-act="close"]');
      const pack = async (act) => { await page.click('[data-act="pack"]'); if (act === 'plan') await shot('4a-paket'); await page.click('#sheet-body [data-act="' + act + '"]'); };
      await pack('plan'); await page.waitForSelector('#pl-cycle');
      await shot('4-ubah-paket');
      await page.click('[data-act="pick-tier"][data-tier="custom"]'); await shot('4b-custom');
      await page.click('.sheet-head [data-act="close"]');
      await pack('disc'); await page.waitForSelector('#ds-value'); await shot('5-diskon');
      await page.click('.sheet-head [data-act="close"]');
      await pack('free'); await page.waitForSelector('#fr-tier'); await shot('6-gratis');
      await page.click('.sheet-head [data-act="close"]');
      await page.click('[data-act="tab"][data-tab="money"] >> visible=true');
      await page.waitForSelector('.seg'); await page.waitForFunction(() => !document.querySelector('.skel'));
      await shot('7-uang');
      await page.click('[data-act="money-in"] >> visible=true'); await page.waitForSelector('#mi-slug'); await shot('22-uang-belum-cocok'); await close();
      await page.click('[data-act="auto-done"] >> visible=true'); await page.waitForSelector('[data-act="auto-undo"]'); await shot('23-lunas-otomatis'); await close();
      await page.click('[data-act="proof"] >> visible=true'); await page.waitForSelector('#pf-img img'); await shot('8-bukti');
      await page.click('.sheet-head [data-act="close"]');
      await page.click('[data-act="seg"][data-seg="due"]'); await shot('9-tempo');
      await page.click('[data-act="seg"][data-seg="code"]'); await shot('10-kode');
      await page.click('[data-act="seg"][data-seg="stat"]'); await page.waitForSelector('.months'); await shot('21-grafik');
      await page.locator('[data-act="mon"]').nth(10).click(); if (await page.locator('[data-act="mon"][aria-pressed="true"]').getAttribute('data-i') !== '10') problems.push(tag + ': month not picked');
      await page.click('[data-act="seg"][data-seg="code"]');
      await page.click('[data-act="code"][data-code="FOUNDING20"]'); await page.waitForSelector('#cd-code'); await shot('11-kode-ubah');
      await page.click('.sheet-head [data-act="close"]');
      await page.click('[data-act="tab"][data-tab="sys"] >> visible=true');
      await page.waitForSelector('.meter'); await shot('12-sistem');
      await page.click('[data-act="auto"]'); await page.waitForSelector('[data-act="qris"]'); await shot('24-bayar-otomatis'); await close();
      await page.click('[data-act="health"] >> visible=true'); await page.waitForSelector('.hero .stats');
      await page.waitForFunction(() => !document.querySelector('.skel'));
      await shot('15-kesehatan');
      // a window as tall as the content shows the whole page, with the tab bar at its end (PC scrolls inside .main)
      const tall = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.getElementById('main').scrollHeight));
      await page.setViewportSize({ width: dev.w, height: Math.max(dev.h, tall) });
      await page.screenshot({ path: path.join(OUT, tag + '-15-kesehatan-penuh.png'), fullPage: true });
      await page.setViewportSize({ width: dev.w, height: dev.h });
      await page.click('#back'); await page.waitForSelector('[data-act="payinfo"]');
      await page.click('[data-act="plus"] >> visible=true'); await shot('13-tambah');
      await page.click('[data-act="add"]'); await page.fill('#ad-name', 'Bima Fitness'); await page.fill('#ad-email', 'bima@contoh.id'); await shot('14-coach-baru');
      await page.click('.sheet-head [data-act="close"]');
      await page.click('[data-act="plus"] >> visible=true'); await page.click('[data-act="bulk"]'); await page.waitForSelector('#bk-list .row');
      if (await page.$('#bk-list a[href]')) problems.push(tag + ' bulk: links open before the news is typed');
      await page.fill('#bk-news', 'program bisa dikirim sebagai PDF'); await shot('17-chat-banyak');
      if (await page.$$eval('#bk-list a[href]', a => a.length) !== 6) problems.push(tag + ' bulk: expected 6 links');
      await page.$eval('#bk-list', e => e.scrollIntoView({ block: 'end' })); await shot('17b-chat-banyak-bawah');
      await page.click('.sheet-head [data-act="close"]');
      await page.click('[data-act="tpls"]'); await page.waitForSelector('[data-act="tpl"]'); await shot('18-template');
      await page.click('[data-act="tpl"][data-key="tempo"]'); await page.waitForSelector('#tp-text'); await shot('19-template-ubah');
      await page.click('.sheet-head [data-act="close"]');
      last.push(async () => {
        // One login per device: a new tab opens without the PIN; "Keluar di semua perangkat" closes it there too.
        await page.reload(); await page.waitForTimeout(600); if (await page.isVisible('#login')) await login();   // an earlier run ended it
        const tab2 = await ctx.newPage(); await tab2.goto(BASE); await tab2.waitForSelector('.hero');
        if (await tab2.isVisible('#login')) problems.push(tag + ': a new tab asks for the PIN');
        await page.click('[data-act="tab"][data-tab="sys"] >> visible=true');
        await page.click('.row[data-act="logout-all"]'); await shot('16-keluar-semua');
        await page.click('[data-act="logout-all-go"]'); await page.waitForSelector('#login:not(.hide)');
        await tab2.reload(); await tab2.waitForSelector('#login:not(.hide)'); await tab2.close();
        await ctx.close();
      });
    })());
  }
  await Promise.all(jobs);
  for (const f of last) await f();
  await browser.close();
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; } else console.log('hq-check: ok, shots in ' + path.relative(process.cwd(), OUT));
}
run().catch((e) => { console.error(e); process.exit(1); });
