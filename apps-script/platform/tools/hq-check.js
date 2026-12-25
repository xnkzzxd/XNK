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
  for (const dev of [{ n: 'hp', w: 390, h: 844 }, { n: 'pc', w: 1440, h: 900 }]) {
    for (const scheme of ['light', 'dark']) {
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
      await page.fill('#pin', PIN); await page.click('#login-go');
      await page.waitForSelector('.hero');
      await page.waitForFunction(() => !document.querySelector('.skel'));
      await shot('1-beranda');
      await page.click('[data-act="tab"][data-tab="coach"] >> visible=true');
      await page.waitForSelector('[data-act="coach"] >> visible=true');
      await shot('2-coach');
      await page.click('[data-act="coach"][data-slug="vinna"] >> visible=true');
      await page.waitForSelector('.hero .plan');
      await page.waitForFunction(() => !document.querySelector('.skel'));
      await shot('3-detail');
      if (dev.n === 'hp') { await page.evaluate(() => document.getElementById('main').scrollIntoView()); await page.mouse.wheel(0, 900); await shot('3b-detail-bawah'); }
      await page.evaluate(() => { document.getElementById('main').scrollTop = 0; window.scrollTo(0, 0); });
      await page.click('.hero [data-act="chat"]'); await page.waitForSelector('#ch-text'); await shot('16-chat');
      const href = await page.getAttribute('#ch-go', 'href');
      if (!/^https:\/\/wa\.me\/62\d+\?text=Halo%20Coach%20Vinna/.test(href || '')) problems.push(tag + ' chat link: ' + href);
      await page.selectOption('#ch-tpl', 'kabar');
      if (await page.getAttribute('#ch-go', 'href')) problems.push(tag + ': a text with {kabar} left can be opened');
      await page.click('.sheet-head [data-act="close"]');
      await page.waitForSelector('.feats'); await page.evaluate(() => document.querySelector('.pick').scrollIntoView({ block: 'center' })); await page.evaluate(() => window.scrollBy(0, innerWidth < 900 ? 170 : 0)); await shot('22-pemakaian');
      await page.locator('[data-act="act"][data-k="klien"]').click(); if (!await page.locator('[data-k="klien"][aria-pressed="true"]').count()) problems.push(tag + ': use number not picked');
      await page.locator('[data-act="note"][data-id]').first().click(); await page.waitForSelector('#nt-follow'); await shot('20-catatan');
      await page.click('.sheet-head [data-act="close"]');
      await page.click('[data-act="plan"]'); await page.waitForSelector('#pl-cycle');
      await shot('4-ubah-paket');
      await page.click('[data-act="pick-tier"][data-tier="custom"]'); await shot('4b-custom');
      await page.click('.sheet-head [data-act="close"]');
      await page.click('[data-act="disc"]'); await page.waitForSelector('#ds-value'); await shot('5-diskon');
      await page.click('.sheet-head [data-act="close"]');
      await page.click('[data-act="free"]'); await page.waitForSelector('#fr-tier'); await shot('6-gratis');
      await page.click('.sheet-head [data-act="close"]');
      await page.click('[data-act="tab"][data-tab="money"] >> visible=true');
      await page.waitForSelector('.seg'); await page.waitForFunction(() => !document.querySelector('.skel'));
      await shot('7-uang');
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
      // One login per device: a new tab opens without the PIN; "Keluar di semua perangkat" closes it there too.
      const tab2 = await ctx.newPage(); await tab2.goto(BASE); await tab2.waitForSelector('.hero');
      if (await tab2.isVisible('#login')) problems.push(tag + ': a new tab asks for the PIN');
      await page.click('[data-act="tab"][data-tab="sys"] >> visible=true');
      await page.click('.row[data-act="logout-all"]'); await shot('16-keluar-semua');
      await page.click('[data-act="logout-all-go"]'); await page.waitForSelector('#login:not(.hide)');
      await tab2.reload(); await tab2.waitForSelector('#login:not(.hide)'); await tab2.close();
      await ctx.close();
    }
  }
  await browser.close();
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; } else console.log('hq-check: ok, shots in ' + path.relative(process.cwd(), OUT));
}
run().catch((e) => { console.error(e); process.exit(1); });
