'use strict';
// XNK Konten in a real browser (T-3553): the page of tools/konten-dev.js on a phone, half a window and a laptop, light and
// dark. Checks what a person does (write, plan, pictures, poster, posting, reminder link, no signal, helper) and the look
// rules: no sideways scroll, small text ≥ 13 px and ≥ 7:1 (≥ 4.5:1 when secondary), touch targets ≥ 44 px, no errors.
//   XNK_PG_URL=postgres://… node apps-script/platform/tools/konten-check.js [outDir]      (DPR=2 for screenshots to show)
//   ONLY=hp, setengah or laptop runs one size; with a PORT of its own each, sizes can run at the same time.
const path = require('path');
const fs = require('fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start, day, KEYS } = require('./konten-dev.js');
const OUT = path.resolve(process.argv[2] || 'dist/konten-shots');
const PNG = (w, h, rgb, figure) => { // a flat picture, made without a library; figure = a dark shape in the middle, for a cut-out
  const zlib = require('zlib'), row = Buffer.alloc(1 + w * 3); for (let i = 0; i < w; i++) { row[1 + i * 3] = rgb[0]; row[2 + i * 3] = rgb[1] + (i * 60 / w | 0); row[3 + i * 3] = rgb[2]; }
  const raw = zlib.deflateSync(Buffer.concat(Array.from({ length: h }, (_, y) => { if (!figure || y < h / 5) return row; const f = Buffer.from(row); f.fill(40, 1 + (w / 4 | 0) * 3, 1 + (w * 3 / 4 | 0) * 3); return f; })));
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4), l = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32 ? zlib.crc32(b) : crc(b)); return Buffer.concat([l, b, c]); };
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xEDB88320 : c >>> 1; } return ~c >>> 0; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', raw), chunk('IEND', Buffer.alloc(0))]);
};
/** In the page: contrast, size and target rules for what is on screen. */
function audit() {
  const out = [], lum = c => { const f = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = s => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = s; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const band = document.querySelector('.band');
  const bgOf = (e) => { const r = e.getBoundingClientRect(), b = band && band.getBoundingClientRect(); if (b && e.closest('#view > *') && !e.closest('.card, .hero, .seg') && r.bottom <= b.bottom + 2) return rgba(getComputedStyle(band).backgroundColor); for (; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > .95) return c; } return [255, 255, 255, 1]; };
  const root = document.querySelector('#layers > .sheet:last-child .sheet-card') || (document.querySelector('#app.hide') ? document.querySelector('#login') : document.querySelector('#app'));
  const seen = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && !e.closest('[hidden], .sr, .hide'); };
  root.querySelectorAll('*').forEach((e) => {
    if (!seen(e)) return;
    const own = [].some.call(e.childNodes, n => n.nodeType === 3 && n.textContent.trim());
    if (own && !e.closest('svg, option')) {
      const s = getComputedStyle(e), px = parseFloat(s.fontSize), f = rgba(s.color), b = bgOf(e), a = lum(f) + .05, z = lum(b) + .05, k = a > z ? a / z : z / a;
      const nav = e.closest('.tabbar'), min = e.matches('.sub, .soft, .lbl, .kicker, .tag.mut, .wordsub, .val, .legend *, .dow, .seg button, .help i, .fld > span, .empty, .err, .ev, .cnt') || nav || e.closest('button[disabled]') ? 4.5 : 7;
      if (k < min) out.push('kontras ' + k.toFixed(1) + ': ' + e.textContent.trim().slice(0, 30));
      if (px < (nav ? 12 : 13)) out.push('huruf ' + px + ' px: ' + e.textContent.trim().slice(0, 30));
    }
    if (e.matches('button, a, input:not([type=file]):not([type=range]), select, textarea') && !e.matches('.sheet-scrim, .ev, .sw')) { const r = e.getBoundingClientRect(); if (r.height < 43.5) out.push('sasaran ' + Math.round(r.height) + ' px: ' + (e.textContent.trim() || e.id || e.getAttribute('aria-label') || '').slice(0, 30)); }
    if (e.matches('button, .tag') && parseFloat(getComputedStyle(e).borderRadius) * 2 >= e.getBoundingClientRect().height && !e.matches('.sw, .day, .help')) out.push('pil: ' + e.textContent.trim().slice(0, 30));
  });
  if (document.documentElement.scrollWidth > innerWidth + 1 || root.scrollWidth > root.clientWidth + 1) out.push('geser ke samping');
  return [...new Set(out)];
}

async function run() {
  fs.mkdirSync(OUT, { recursive: true });
  const problems = [], own = (n, png) => (process.env[n] ? fs.readFileSync(process.env[n]) : png);   // real pictures for screenshots to show: SHOW_SCREEN, SHOW_PHOTO, SHOW_MEME
  const screen = own('SHOW_SCREEN', PNG(390, 844, [40, 90, 120])), photo = own('SHOW_PHOTO', PNG(900, 1200, [150, 110, 90])), meme = own('SHOW_MEME', PNG(1000, 800, [90, 90, 60])), lepas = own('SHOW_CUT', PNG(800, 900, [240, 180, 240], true)), busy = own('SHOW_BUSY', null);   // null = drawn in the page (scene below)
  const SIZES = [{ n: 'hp', w: 390, h: 844 }, { n: 'setengah', w: 716, h: 767 }, { n: 'laptop', w: 1366, h: 768 }];
  if (process.env.ONLY) SIZES.splice(0, 3, ...SIZES.filter(x => x.n === process.env.ONLY));
  const one = async (dev, scheme, port) => {
    const D = await start(port, { web: { 'https://gambar.example/kucing-besar.png': meme } }), phone = dev.n === 'hp', tag = dev.n + (scheme === 'dark' ? '-gelap' : '-terang');
    const browser = await chromium.launch();   // one per run: runs side by side in one browser share the clipboard
    const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: Number(process.env.DPR || 1), colorScheme: scheme, hasTouch: phone, isMobile: phone, locale: 'id-ID', permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
    await ctx.addInitScript(() => { if (matchMedia('(pointer: coarse)').matches) { navigator.canShare = () => true; navigator.share = (o) => { window.__shared = o.files.map(f => f.name + ' ' + f.type + ' ' + f.size); return Promise.resolve(); }; } });
    const page = await ctx.newPage(), calls = [];
    let quiet = false;
    page.on('pageerror', e => problems.push(tag + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !quiet && !/fonts\.g|ERR_CERT|ERR_NAME|ERR_CONN/.test(m.text())) problems.push(tag + ': ' + m.text()); });
    page.on('request', (r) => { if (r.method() === 'POST') calls.push(JSON.parse(r.postData()).fn); });
    const vis = s => page.locator(s + ':visible').last(), tap = s => vis(s).click(), sheet = s => page.locator('#layers > .sheet').last().locator(s);
    const idle = () => page.waitForFunction(() => !localStorage.getItem('xnkkonten:queue') && !document.querySelector('.pics .up'));
    // A sheet opens with a short scale, and on a slow machine that is still running after 300 ms: a 44 px button then measures 43.
    const still = () => page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter(x => x.effect && isFinite(x.effect.getComputedTiming().endTime)).map(x => x.finished.catch(() => 0))), new Promise(r => setTimeout(r, 3000))]).then(() => 0));
    const shot = async (name) => { await page.waitForTimeout(300); await still(); for (const x of await page.evaluate(audit)) problems.push(tag + ' ' + name + ': ' + x); await page.screenshot({ path: path.join(OUT, tag + '-' + name + '.png') }); };
    try {
      await page.goto(D.url); await shot('0-masuk');
      await page.fill('#pin', '1'); await tap('#login-go'); await page.waitForFunction(() => /PIN salah/.test(document.getElementById('login-err').textContent));
      await page.fill('#pin', '123456'); await tap('#login-go'); await page.waitForSelector('.next-t');
      assert.deepEqual(calls.filter(c => c !== 'kontenLogin'), ['kontenBoot'], 'one call opens the page');
      await page.waitForTimeout(400); await shot('1-beranda');

      // A new post from the calendar: written, pictures uploaded, a poster made, planned, saved by closing.
      await tap('[data-tab="cal"]'); await shot('2-kalender');
      await tap('[data-act="day"][data-day="' + day(1).slice(0, 7) + '-' + day(1).slice(8) + '"]').catch(() => {});
      await tap('[data-act="new"]'); await sheet('#e-title').fill('Post dari tes');
      await sheet('#e-day').fill(day(1)); await sheet('#e-time').selectOption('19:00');
      await sheet('[data-act="status"][data-v="siap"]').click();
      assert.match(await page.textContent('#toast'), /caption atau gambar/, 'Siap waits for text or a picture');
      await sheet('#e-caption').fill('Halo coach.\n\nIni caption dari tes.'); await sheet('#e-hashtags').fill('#satu #dua #tiga #empat #lima #enam');
      assert.match(await sheet('#e-nets').textContent(), /6 hashtag, maks\. 5/);
      await sheet('#e-hashtags').fill('#satu #dua');
      await sheet('#e-file').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: photo }, { name: 'b.png', mimeType: 'image/png', buffer: PNG(1200, 900, [60, 80, 120]) }]);
      await page.waitForFunction(() => document.querySelectorAll('.pics [data-act="pic"]').length === 2);
      await sheet('[data-act="maker"]').click(); await page.waitForTimeout(500); await shot('3-pilih-poster');
      await sheet('[data-v="foto"]').click(); await sheet('[data-kf="title"]').fill('Judul poster dari tes'); await sheet('#k-file').setInputFiles({ name: 'c.png', mimeType: 'image/png', buffer: photo });
      await page.waitForFunction(() => document.getElementById('k-ph').textContent === 'Ganti foto');
      const cv = await sheet('#k-cv').boundingBox(), hash = () => page.evaluate(() => { const c = document.getElementById('k-cv'), d = c.getContext('2d').getImageData(200, 100, 600, 400).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0; return h; });
      await sheet('#k-zoom').fill('1.8'); await page.waitForTimeout(150); const h1 = await hash();
      await page.mouse.move(cv.x + cv.width / 2, cv.y + 60); await page.mouse.down(); await page.mouse.move(cv.x + cv.width / 2 - 60, cv.y + 40, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(150);
      assert.notEqual(await hash(), h1, 'dragging moves the photo');
      await shot('4-poster');
      await sheet('[data-act="k-save"]').click();
      await page.waitForFunction(() => document.querySelectorAll('.pics [data-act="pic"]').length === 3 && !document.querySelector('.pics .up'));
      await sheet('[data-act="status"][data-v="siap"]').click(); await page.evaluate(() => { document.querySelector('#layers .sheet:last-child .sheet-body').scrollTop = 0; }); await shot('5-post');
      // The poster opens again with its texts; a copy becomes the next slide.
      await sheet('[data-act="pic"]').nth(2).click(); await page.waitForTimeout(200); await shot('6-gambar');
      await sheet('[data-act="pic-copy"]').click(); await page.waitForSelector('#k-cv'); assert.equal(await sheet('[data-kf="title"]').inputValue(), 'Judul poster dari tes');
      await sheet('[data-kf="title"]').fill('Slide kedua'); await sheet('[data-act="k-save"]').click();
      await page.waitForFunction(() => document.querySelectorAll('.pics [data-act="pic"]').length === 4 && !document.querySelector('.pics .up'));
      await sheet('[data-act="pic"]').nth(3).click(); await sheet('[data-act="pic-left"]').click(); await page.waitForFunction(() => document.querySelectorAll('#layers .sheet').length === 1);
      await sheet('.foot [data-act="close"]').click(); await idle();
      let p = (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.title === 'Post dari tes')[0];
      assert.deepEqual([p.status, p.day, p.time, p.nMedia, p.approved, p.networks.join()], ['siap', day(1), '19:00', 4, true, 'instagram,tiktok']);
      assert.deepEqual(p.media.map(m => m.poster), [false, false, true, true]);

      // Undo, list view, reload from the device copy.
      await page.reload(); await page.waitForSelector('.next-t'); await tap('[data-tab="cal"]'); await tap('[data-act="calview"][data-v="daftar"]');
      if (day(1).slice(0, 7) !== day(0).slice(0, 7)) await tap('[data-act="mon"][data-n="1"]');
      await shot('7-daftar');
      await page.locator('#view [data-act="post"]', { hasText: 'Post dari tes' }).click(); await sheet('#e-title').fill('Judul baru'); await page.keyboard.press('Escape');
      await page.waitForFunction(() => /Disimpan/.test(document.getElementById('toast').textContent)); await tap('#toast button'); await idle(); await page.waitForTimeout(100);
      assert.ok((await D.ask(D.tok, 'kontenBoot')).posts.some(x => x.title === 'Post dari tes'), 'undo');

      // On the day: one tap copies the caption and hands over the pictures; then Terbit.
      await page.goto(D.url + '?buka=' + p.id); await page.waitForSelector('#g-share:not([disabled])'); await page.waitForTimeout(200); await shot('8-posting');
      const down = phone ? null : page.waitForEvent('download');
      await tap('#g-share'); await page.waitForFunction(() => /Caption tersalin/.test(document.getElementById('toast').textContent));
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'Halo coach.\n\nIni caption dari tes.\n\n#satu #dua');
      if (phone) { const s = await page.evaluate(() => window.__shared); assert.equal(s.length, 4); assert.match(s[0], /^xnk-.*-01\.jpg image\/jpeg/); } else assert.match((await down).suggestedFilename(), /^xnk-.*-01\.jpg$/);
      await tap('[data-act="g-done"]'); await idle();
      assert.equal((await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.id === p.id)[0].status, 'terbit');

      // Results (T-3956): a week later the numbers are asked for; typed once, compared only when there are enough posts.
      await D.sql`update hq_content set posted_at = now() - interval '8 days' where status = 'terbit'`; await D.sql`delete from hq_content_results`; await D.sql`update hq_content set no_result = false`;
      await page.goto(D.url); await page.waitForSelector('#view [data-act="hs-open"]'); const nDue = await page.locator('#view [data-act="hs-open"]').count(); assert.ok(nDue >= 2); await page.locator('#view [data-act="hs-open"]').first().scrollIntoViewIfNeeded(); await shot('65-isi-hasil');
      await page.locator('#view [data-act="hs-open"]').first().click(); await sheet('.help').first().click(); await sheet('[data-r="instagram.views"]').fill('12.300'); await sheet('[data-r="instagram.saves"]').fill('abc'); await sheet('[data-act="hs-save"]').click(); assert.match(await page.textContent('#toast'), /angka saja/);
      await sheet('[data-r="instagram.saves"]').fill('410'); await sheet('[data-r="instagram.shares"]').fill('95'); await shot('66-hasil'); await sheet('[data-act="hs-save"]').click(); await page.waitForFunction(() => /Hasil disimpan/.test(document.getElementById('toast').textContent) && !document.querySelector('#layers .sheet'));
      assert.equal(await page.locator('#view [data-act="hs-open"]').count(), nDue - 1); assert.match(await page.locator('#view [data-act="hs-works"]').first().textContent(), /Belum cukup data/);
      await page.locator('#view [data-act="hs-open"]').first().click(); await sheet('[data-act="hs-skip"]').click(); await page.waitForFunction(() => /Dilewati/.test(document.getElementById('toast').textContent) && !document.querySelector('#layers .sheet')); assert.equal(await page.locator('#view [data-act="hs-open"]').count(), nDue - 2);
      // Twelve older posts with numbers: now there is a winner. Removed again, so the rest of the check sees the same posts.
      await D.sql`insert into hq_content (cid, title, day, time, networks, status, pillar, kind, hook, hook_style, posted_at) select 'rs' || g, 'Post lama ' || g, '', '', 'instagram', 'terbit', case when g % 2 = 0 then 'data' else 'start' end, 'coach', case when g % 2 = 0 then 'Gym 2x seminggu, cukup nggak?' else 'Kardio tiap hari itu boros' end, case when g % 2 = 0 then 'tanya' else 'opini' end, now() - interval '60 days' from generate_series(1, 12) g`;
      await D.sql`insert into hq_content_results (post_id, net, views, saves, shares) select id, 'instagram', 1000, case when hook_style = 'tanya' then 40 else 18 end, 3 from hq_content where cid like 'rs%'`;
      await page.reload(); await page.waitForFunction(() => /2× dari Opini.*Pertanyaan/.test((document.querySelector('#view [data-act="hs-works"]') || {}).textContent)); await page.locator('#view [data-act="hs-works"]').first().scrollIntoViewIfNeeded(); await shot('67-berhasil'); await page.locator('#view [data-act="hs-works"]').first().click(); await shot('68-berhasil-isi'); await page.keyboard.press('Escape'); await page.waitForSelector('#layers .sheet', { state: 'detached' });
      await D.sql`delete from hq_content where cid like 'rs%'`; await page.reload(); await page.waitForSelector('.next-t'); await page.locator('#view [data-act="post"]', { hasText: 'Post dari tes' }).first().click(); await sheet('[data-act="hs-open"]').click(); await page.waitForSelector('#hs-save:not([disabled])'); await page.keyboard.press('Escape'); await page.waitForTimeout(250); await sheet('.foot [data-act="close"]').click(); await idle();

      // No signal: the change is on screen, kept on the device, sent later once.
      quiet = true; D.st.down = true; await tap('[data-tab="home"]'); await tap('[data-act="new"]'); await sheet('#e-title').fill('Ide tanpa sinyal'); await sheet('.foot [data-act="close"]').click();
      await page.waitForFunction(() => /Belum tersambung/.test(document.getElementById('toast').textContent)); assert.ok(await page.locator('#view', { hasText: 'Ide tanpa sinyal' }).count());
      await page.reload(); await page.waitForSelector('.next-t'); assert.ok(await page.locator('#view', { hasText: 'Ide tanpa sinyal' }).count(), 'still there after a reload');
      D.st.down = false; await page.waitForSelector('#sync:not([hidden])'); await tap('#sync'); await idle(); quiet = false;
      assert.equal((await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.title === 'Ide tanpa sinyal').length, 1);

      // Poster tab: save into a new post. Every template on every size and tone draws inside its canvas.
      await tap('[data-tab="poster"]'); await page.waitForTimeout(500); await shot('9-poster');
      await tap('[data-v="harga"]'); await page.waitForTimeout(300); await shot('10-harga');
      await sheet('[data-act="k-save"]').click(); await shot('11-simpan-ke'); await sheet('[data-act="k-to"][data-k=""]').click();
      await page.waitForFunction(() => document.querySelectorAll('.pics [data-act="pic"]').length === 1 && !document.querySelector('.pics .up')); await sheet('.foot [data-act="close"]').click(); await idle();
      await tap('[data-tab="set"]'); await tap('[data-act="help"]'); await shot('12-setelan');
      assert.equal(await page.evaluate(() => history.state.d), 0);

      // AI keys: pasted, tested and set up by the server; the key itself never comes back.
      await tap('[data-act="ai-keys"]'); await page.waitForSelector('#i-key'); await shot('14-kunci-kosong');
      for (const x of KEYS.slice(0, 2)) { const n = await page.locator('[data-act="i-one"]').count(); await sheet('#i-key').fill(x); await sheet('[data-act="i-add"]').click(); await page.waitForFunction(c => document.querySelectorAll('[data-act="i-one"]').length === c + 1, n); }
      assert.ok(!(await page.content()).includes(KEYS[0])); await page.waitForTimeout(200); await shot('15-kunci');
      const main = sheet('[data-step="caption"][data-side="main"]'), keyOf = await main.evaluate(e => [...e.options].filter(x => x.value && !x.selected)[0].value);
      await sheet('[data-step="caption"][data-side="backup"]').selectOption(''); await page.waitForFunction(() => /Langkah diganti/.test(document.getElementById('toast').textContent)); await main.selectOption(keyOf); await page.waitForTimeout(400);
      assert.equal((await D.ask(D.tok, 'kontenAiInfo')).steps.filter(x => x.id === 'caption')[0].main, keyOf);
      await sheet('[data-act="i-one"]').first().click(); await page.waitForTimeout(200); await shot('16-satu-kunci'); await page.keyboard.press('Escape'); await page.waitForTimeout(200); await page.keyboard.press('Escape'); await page.waitForSelector('#layers .sheet', { state: 'detached' });
      // Kata-kataku (T-3950): paste two texts, a WhatsApp chat (only the own messages leave the device), one interview answer, switch off, delete.
      await D.sql`delete from hq_content_voice`; await tap('[data-act="v-open"]'); await page.waitForSelector('[data-act="v-paste"]'); await shot('50-kata-kosong');
      await sheet('[data-act="v-paste"]').click(); await sheet('#v-text').fill('Nggak usah buru-buru nambah beban. Aku dulu juga gitu, ujungnya pinggang sakit dua minggu.\n\nPelan aja dulu.\n---\nProtein itu penting, tapi santai aja. Telur, tempe, ayam, udah cukup kok buat kebanyakan orang.'); assert.match(await sheet('#v-n').textContent(), /2 tulisan/); await shot('51-tempel');
      await sheet('[data-act="v-save"]').click(); await page.waitForFunction(() => document.querySelectorAll('[data-act="v-one"]').length === 2);
      const sentTo = []; page.on('request', r => { if (r.method() === 'POST' && /kontenVoice/.test(r.postData())) sentTo.push(r.postData()); });
      await sheet('[data-act="v-wa"]').click(); await page.waitForSelector('#w-file', { state: 'attached' }); await shot('52-wa');
      const chat = ['12/12/26, 10.11 - Pesan dan panggilan dienkripsi secara end-to-end.', '12/12/26, 10.12 - Zan: Santai aja, minggu ini kita turunin bebannya dulu ya', '12/12/26, 10.13 - Rahasia Klien: maag aku kambuh lagi coach, tolong jangan bilang siapa-siapa', '12/12/26, 10.14 - Zan: Oke kak, kita ganti latihannya sama yang duduk dulu aja', '12/12/26, 10.15 - Rahasia Klien: makasih', '12/12/26, 10.16 - Zan: Yang penting datang dulu, sisanya urusan aku kok hehe'].join('\n');
      await page.setInputFiles('#w-file', { name: 'chat.txt', mimeType: 'text/plain', buffer: Buffer.from(chat) }); await sheet('#w-me').selectOption('Zan'); await page.waitForSelector('[data-act="v-tick"]'); assert.equal(await sheet('[data-act="v-tick"]').count(), 3); assert.equal(await sheet('#w-go').isDisabled(), true, 'nothing is chosen for you'); await sheet('[data-act="v-every"]').click(); assert.match(await sheet('#w-go').textContent(), /3 pesan/); await sheet('[data-act="v-tick"]').first().click(); assert.match(await sheet('#w-go').textContent(), /2 pesan/); assert.equal(await sheet('#w-every').textContent(), 'Pilih semua'); await shot('53-wa-pilih');
      await sheet('#w-go').click(); await page.waitForFunction(() => document.querySelectorAll('[data-act="v-one"]').length === 4); assert.ok(sentTo.length && !/Rahasia|maag|makasih/.test(sentTo.join()), 'other people never leave the device');
      await sheet('[data-act="v-ask"]').click(); await page.waitForSelector('#q-text'); await shot('54-wawancara'); await sheet('#q-text').fill('Aku kesal sama saran kardio tiap hari biar cepat kurus, padahal latihan beban juga bantu.'); await sheet('[data-act="v-answer"]').click(); await page.waitForFunction(() => /jadi coach/.test(document.querySelector('.vo-q').textContent)); await sheet('[data-act="v-skip"]').click();
      await page.keyboard.press('Escape'); await page.waitForFunction(() => document.querySelectorAll('[data-act="v-one"]').length === 5 && !document.querySelector('#q-box')); await page.waitForTimeout(300); await shot('55-kata');
      await sheet('[data-act="v-one"]').first().click(); await sheet('[data-act="v-on"]').click(); await shot('56-satu'); await sheet('[data-act="v-del"]').click(); await sheet('[data-act="v-del"]').click(); await page.waitForFunction(() => document.querySelectorAll('[data-act="v-one"]').length === 4 && /dihapus/.test(document.getElementById('toast').textContent));
      await page.keyboard.press('Escape'); await page.waitForSelector('#layers .sheet', { state: 'detached' });
      await tap('[data-act="ai-style"]'); await page.waitForSelector('#y-suara'); await sheet('#y-suara').fill('aku, santai, jujur'); await sheet('#y-larangan').fill('gila, wajib'); await sheet('#y-cta').fill('Coba gratis di xnkcoach.id/daftar'); await shot('17-gaya');
      await sheet('.foot [data-act="close"]').click(); await page.waitForFunction(() => /Gaya disimpan/.test(document.getElementById('toast').textContent));
      await tap('[data-act="screens"]'); await page.waitForSelector('[data-act="s-add"]'); await sheet('#s-file').setInputFiles([{ name: 'Jadwal klien.png', mimeType: 'image/png', buffer: screen }, { name: 'Beranda coach.png', mimeType: 'image/png', buffer: photo }]);
      await page.waitForFunction(() => document.querySelectorAll('[data-act="s-one"]:not([data-k^="app:"])').length === 2); await shot('18-layar');
      await sheet('[data-act="s-one"]:not([data-k^="app:"])').first().click(); await sheet('#s-name').fill('Beranda coach 2'); await sheet('[data-act="s-save"]').click(); await page.waitForFunction(() => /Beranda coach 2/.test(document.getElementById('s-list').textContent)); await sheet('[data-act="s-one"]:not([data-k^="app:"])').first().click(); await sheet('#s-name').fill('Beranda coach'); await sheet('[data-act="s-save"]').click(); await page.waitForFunction(() => !/coach 2/.test(document.getElementById('s-list').textContent)); await page.keyboard.press('Escape'); await page.waitForSelector('#layers .sheet', { state: 'detached' });

      // The plain shape with a number of slides of one's own; other formulas are checked further down.
      const plain = async (n) => { await sheet('[data-act="id-fm"]').click(); await sheet('[data-act="id-fm1"][data-v="tanya"]').click(); await page.waitForSelector('#a-n'); await sheet('#a-n').selectOption(String(n)); };
      // The AI writes a carousel, its caption and the Threads text into a new post; slides stay editable.
      const slidesIn = () => page.waitForFunction(() => !document.querySelector('#a-go') && !document.querySelector('.pics .up'), null, { timeout: 60000 });
      await tap('[data-tab="home"]'); await tap('[data-act="new"]'); await sheet('[data-act="kind"][data-v="xnk"]').click(); await sheet('[data-act="net"][data-v="threads"]').click(); await sheet('[data-act="ai"]').click();
      await sheet('[data-act="help"]').click(); await shot('19-ai'); await sheet('#a-idea').fill('Klien booking sendiri, coach tidak perlu chat'); await sheet('#a-go').click();
      await page.waitForSelector('[data-q]'); assert.match(await sheet('#a-box').textContent(), /tidak butuh riset/); await sheet('#a-go').click(); await page.waitForSelector('#a-alur'); assert.equal(await sheet('[data-act="al-hook"]').count(), 2); await sheet('#a-hook').fill('Jadwal tanpa chat'); await plain(6); assert.equal(await sheet('#a-hook').inputValue(), 'Jadwal tanpa chat', 'the formula sheet keeps the hook'); await sheet('#a-go').click(); await slidesIn();
      assert.equal(await sheet('#e-alts button').count(), 2); await sheet('#e-alts button').first().click(); assert.match(await sheet('#e-threads').inputValue(), /^Chat jadwal itu melelahkan, jujur aja\. Aku dulu juga/); await sheet('#e-alts button').first().click(); assert.match(await sheet('#e-reply').inputValue(), /Rekorku/);
      assert.equal(await sheet('.pics [data-act="pic"]').count(), 6); assert.equal(await sheet('#e-title').inputValue(), 'Booking tanpa chat');
      assert.match(await sheet('#e-caption').inputValue(), /tujuh chat/); assert.equal(await sheet('#e-hashtags').inputValue(), '#personaltrainer #coachpt #ptindonesia'); assert.match(await sheet('#e-threads').inputValue(), /lewat chat/);
      await page.evaluate(() => { document.querySelector('#layers .sheet:last-child .sheet-body').scrollTop = 0; }); await page.waitForTimeout(400); await shot('20-carousel');
      await sheet('[data-act="cek"]').click(); await sheet('.issue').first().waitFor(); await sheet('#e-cek').scrollIntoViewIfNeeded(); await shot('21-cek-gaya'); assert.match(await sheet('#e-cek').textContent(), /agak kaku/);
      await sheet('[data-act="pic"]').nth(0).click(); await sheet('[data-act="pic-edit"]').click(); await page.waitForSelector('#k-lay'); await page.waitForTimeout(400); await shot('22-slide'); const lk = sheet('[data-act="k-look"]'); assert.equal(await lk.count(), 6); await sheet('[data-act="k-look"][aria-pressed="false"]').first().click(); assert.equal(await sheet('[data-act="k-look"][aria-pressed="true"]').count(), 1); await sheet('[data-kf="title"]').fill('Klien booking sendiri tanpa harus chat aku'); await page.waitForFunction(() => /^7 kata/.test(document.getElementById('k-n-title').textContent));
      await sheet('#k-hint').fill('lebih pendek'); await sheet('[data-act="k-again"]').click(); await page.waitForFunction(() => document.querySelector('[data-kf="title"]').value === 'Klien pilih jam sendiri');
      await sheet('#k-lay').selectOption('s-title'); assert.equal(await sheet('[data-act="k-screen"]').count(), 0); await sheet('#k-lay').selectOption('s-phone'); await sheet('[data-act="k-screen"]').click(); await page.waitForSelector('[data-act="s-one"]'); await shot('23-pilih-layar'); await sheet('[data-act="s-one"]').first().click(); await page.waitForFunction(() => document.querySelectorAll('[data-act="s-one"]').length === 0);
      await sheet('[data-act="k-save"]').click(); await page.waitForFunction(() => !document.querySelector('#k-cv') && document.querySelectorAll('.pics [data-act="pic"]').length === 6 && !document.querySelector('.pics .up'));
      // Again with fewer slides: asks once, replaces the old ones, leaves the caption alone.
      await sheet('#e-caption').fill('Caption tulisan sendiri'); await sheet('[data-act="ai"]').click(); await sheet('#a-go').click(); await page.waitForSelector('#a-story, [data-q]'); await sheet('#a-go').click(); await page.waitForSelector('#a-alur'); assert.equal(await sheet('#a-hook').inputValue(), 'Jadwal tanpa chat', 'kept'); await sheet('#a-n').selectOption('4'); await sheet('#a-go').click(); assert.match(await page.textContent('#toast'), /6 slide lama/); await sheet('#a-go').click(); await slidesIn();
      await page.waitForFunction(() => document.querySelectorAll('.pics [data-act="pic"]').length === 4); assert.equal(await sheet('#e-caption').inputValue(), 'Caption tulisan sendiri');
      await sheet('[data-act="ai"]').click(); await sheet('[data-act="ai-what"][data-v="caption"]').click(); await sheet('#a-go').click(); await slidesIn(); await page.waitForFunction(() => /tujuh chat/.test(document.getElementById('e-caption').value));
      await tap('#toast button'); assert.equal(await sheet('#e-caption').inputValue(), 'Caption tulisan sendiri', 'undo');
      await sheet('.foot [data-act="close"]').click(); await idle();
      let c = (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.title === 'Booking tanpa chat')[0];
      assert.deepEqual(c.media.map(m => m.tpl), ['s-phone', 's-number', 's-title', 's-end']); assert.match(c.threads, /lewat chat/); assert.match(c.idea, /Klien booking/);
      assert.deepEqual(c.media.map(m => m.mark), ['xnk||1/4', 'xnk||2/4', 'xnk||3/4', 'xnk||4/4'], 'each slide knows its number');
      const pic1 = await D.ask(D.tok, 'kontenMediaGet', c.media[0].id); assert.match(pic1.data, /^data:image\/png/);
      if (phone && scheme === 'light') { fs.mkdirSync(path.join(OUT, 'slide'), { recursive: true }); for (const [i, m] of c.media.entries()) fs.writeFileSync(path.join(OUT, 'slide', (i + 1) + '.png'), Buffer.from((await D.ask(D.tok, 'kontenMediaGet', m.id)).data.split(',')[1], 'base64')); }
      // A slide moved in as text only is drawn when the post opens. Threads has its own copy button.
      await D.sql`insert into hq_content_media (id, content_id, pos, type, design) values ('tunda1', ${c.id}, 9, '', ${D.sql.json({ tpl: 's-title', f: { title: 'Belum digambar', hand: 'pindahan' } })})`;
      await page.reload(); await page.waitForSelector('.next-t'); await page.goto(D.url + '?buka=' + c.id); await page.waitForSelector('#g-share:not([disabled])'); await page.waitForTimeout(500); await shot('24-posting-threads');
      await sheet('[data-act="g-copy"][data-v="threads"]').click(); await page.waitForTimeout(100); assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Kalian masih atur/);
      c = (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.id === c.id)[0]; assert.equal(c.media.length, 5); assert.match((await D.ask(D.tok, 'kontenMediaGet', c.media[4].id)).data, /^data:image\/png/);
      await page.keyboard.press('Escape'); await page.waitForSelector('#layers .sheet', { state: 'detached' });

      // Photos and memes: a photo waits for the mark; then the AI uses both in a Coach post, with a paper and the owner's own story.
      await tap('[data-tab="set"]'); await tap('[data-act="pics"]'); await sheet('#p-file').setInputFiles({ name: 'IMG_1.png', mimeType: 'image/png', buffer: photo });
      await page.waitForSelector('#p-name'); await sheet('#p-name').fill('Membetulkan squat'); await sheet('#p-words').fill('squat, pemula'); await shot('25-foto'); await sheet('[data-act="p-save"]').click(); await page.waitForSelector('[data-act="p-one"].wait'); await page.waitForFunction(() => /Membetulkan/.test(document.getElementById('p-list').textContent)); await shot('26-galeri');
      await sheet('[data-act="p-one"]').click(); await sheet('[data-act="p-ok"]').click(); await sheet('[data-act="p-save"]').click(); await page.waitForFunction(() => document.querySelector('[data-act="p-one"]') && !document.querySelector('[data-act="p-one"].wait'));
      await sheet('[data-act="p-type"][data-v="meme"]').click(); await sheet('#p-file').setInputFiles({ name: 'Kucing kaget.png', mimeType: 'image/png', buffer: meme }); await page.waitForSelector('#p-name'); assert.equal(await sheet('#p-name').inputValue(), 'Kucing kaget'); await sheet('#p-words').fill('harga mahal'); await sheet('[data-act="p-save"]').click(); await page.waitForFunction(() => document.querySelectorAll('#layers .sheet').length === 1); await page.keyboard.press('Escape'); await page.waitForSelector('#layers .sheet', { state: 'detached' });
      await tap('[data-act="ai-style"]'); await page.waitForSelector('#y-nama'); assert.equal(await sheet('#y-nama').inputValue(), '@jiz.dan'); await shot('27-gaya-coach'); await page.keyboard.press('Escape'); await page.waitForSelector('#layers .sheet', { state: 'detached' });
      await tap('[data-tab="home"]'); await tap('[data-act="new"][data-kind="coach"]'); await sheet('[data-act="ai"]').click(); await sheet('[data-act="al-sudut"]').click(); await page.waitForSelector('[data-act="al-sudut1"]'); await shot('57-sudut'); await sheet('#a-idea').fill('Berapa protein yang cukup sehari?'); await sheet('#a-go').click();
      await page.waitForSelector('.paper'); assert.match(await sheet('.paper').textContent(), /Kuat · 49 studi · Morton dkk\. 2018/); assert.equal(await sheet('[data-act="ai-src"]').getAttribute('aria-checked'), 'true'); await sheet('[data-q]').first().fill('Sering, hampir tiap minggu.'); await shot('28-riset');
      // On a slow line the slides are still being numbered (drawn again, with a new id) when they are tapped: the slide opens, and saving it does not add another one.
      const slow = async (route) => { if (!/kontenMediaAdd/.test(route.request().postData() || '')) return route.continue(); const r = await route.fetch(); await page.waitForTimeout(700); return route.fulfill({ response: r }); };
      const ids = () => page.evaluate(() => [].map.call(document.querySelectorAll('.pics [data-act="pic"]'), b => b.getAttribute('data-id')));
      await sheet('#a-go').click(); await page.waitForSelector('#a-alur'); assert.equal(await sheet('[data-act="al-hook"]').count(), 3); await shot('58-alur'); await sheet('.help').first().click(); await shot('59-alur-bantuan'); await plain(6); await sheet('[data-act="al-hook"]').nth(1).click(); await page.route('**/*', slow); await sheet('#a-go').click(); await slidesIn(); await page.waitForSelector('.covs', { timeout: 30000 }); await shot('67-sampul'); await sheet('[data-act="id-co"]').first().click(); await page.waitForSelector('.covs', { state: 'detached' }); const ids0 = await ids(); await page.waitForTimeout(1000);
      await sheet('[data-act="pic"]').nth(1).click(); await sheet('[data-act="pic-edit"]').click(); await page.waitForSelector('#k-cv'); await sheet('[data-act="k-save"]').click(); await page.waitForSelector('#k-cv', { state: 'detached' });
      await page.waitForFunction(() => !document.querySelector('.pics .up'), null, { timeout: 60000 }); await page.waitForTimeout(300); assert.equal((await ids()).length, 6, 'saved over the slide, not next to it'); assert.notEqual((await ids())[1], ids0[1]);
      await page.unroute('**/*', slow);
      assert.match(await sheet('#e-caption').inputValue(), /Sumber:\nMorton dkk\. \(2018\)[\s\S]*doi\.org\/10\.1136/); await page.evaluate(() => { document.querySelector('#layers .sheet:last-child .sheet-body').scrollTop = 0; }); await shot('29-post-coach');
      // A line without proof: marked on the post, asked about once before Siap, and settled by the owner.
      assert.equal(await sheet('.pics .cek').count(), 1); assert.match(await sheet('#e-tanda').textContent(), /Fakta: Makanan biasa juga cukup[\s\S]*Slide 5/);
      await sheet('[data-act="status"][data-v="siap"]').click(); assert.match(await page.textContent('#toast'), /1 kalimat masih tanpa riset/); assert.equal(await sheet('[data-act="status"][data-v="siap"]').getAttribute('aria-pressed'), 'false');
      await sheet('#e-tanda [data-act="cek-one"]').click(); await shot('60-tanpa-riset'); await sheet('[data-act="cek-riset"]').click(); await page.waitForFunction(() => /Belum ada riset/.test(document.querySelector('[data-act="cek-riset"]').textContent)); await sheet('[data-act="cek-aku"]').click(); await sheet('#c-said').fill('Klienku cuma minum whey kalau tidak sempat makan'); await shot('61-pengalaman');
      await sheet('[data-act="cek-safe"]').click(); await page.waitForFunction(() => !document.querySelector('.pics .cek') && !document.querySelector('#e-tanda .row')); await shot('62-aman');
      const vs = await page.evaluate(() => [].map.call(document.querySelectorAll('.pics [data-act="pic"]'), b => b.getAttribute('data-id'))[4]), vd = (await D.ask(D.tok, 'kontenMediaGet', vs, 'poster')).design; assert.match(vd.f.points, /Fakta: Yang penting totalnya/); assert.ok(!vd.cek);
      await sheet('[data-act="pic"]').nth(1).click(); await sheet('[data-act="pic-edit"]').click(); await page.waitForSelector('#k-zoomw:not([hidden])'); await page.waitForTimeout(300); await shot('30-slide-meme'); await sheet('#k-lay').selectOption('s-number'); assert.equal(await sheet('[data-act="k-pic"]').count(), 0); await sheet('#k-lay').selectOption('s-list'); assert.equal(await sheet('[data-kf="title"]').inputValue(), 'Habis lihat harga whey'); await page.waitForTimeout(200); await shot('30-slide-daftar'); await sheet('#k-lay').selectOption('s-vs'); assert.equal(await sheet('[data-kf="title"]').count(), 0); await sheet('#k-lay').selectOption('s-pic'); await page.waitForFunction(() => document.getElementById('k-ph').textContent === 'Ganti gambar'); await sheet('.sheet-head [data-act="close"]').click(); await page.waitForSelector('#k-cv', { state: 'detached' });
      await sheet('[data-act="pic"]').nth(0).click(); await sheet('[data-act="pic-right"]').click(); await page.waitForFunction(() => document.querySelectorAll('#layers .sheet').length === 1); await sheet('.foot [data-act="close"]').click(); await idle();
      await page.locator('#view [data-act="post"]', { hasText: 'Protein secukupnya' }).first().waitFor(); await shot('31-minggu');
      let q = null; for (let i = 0; i < 100 && !(q && q.media.every((m, j) => m.mark === 'coach|@jiz.dan|' + (j + 1) + '/6')); i++) { await page.waitForTimeout(200); q = (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.title === 'Protein secukupnya')[0]; }
      assert.deepEqual(q.media.map(m => m.tpl + ' ' + m.mark.split('|')[2]), ['s-pic 1/6', 's-photo 2/6', 's-number 3/6', 's-number 4/6', 's-vs 5/6', 's-end 6/6'], 'a moved slide is drawn again with its new number'); assert.deepEqual([q.kind, q.answers, q.sources[0].pick], ['coach', 'Pernah ada yang tanya kamu soal protein? Sering, hampir tiap minggu.', true]);
      await page.goto(D.url + '?buka=' + q.id); await page.waitForSelector('#g-story:not([hidden])'); await page.waitForTimeout(200); await shot('32-posting-story');
      if (phone && scheme === 'light') { fs.writeFileSync(path.join(OUT, 'slide', 'story.jpg'), Buffer.from((await page.getAttribute('#g-story img', 'src')).split(',')[1], 'base64')); for (const [i, m] of q.media.entries()) fs.writeFileSync(path.join(OUT, 'slide', 'coach-' + (i + 1) + '.png'), Buffer.from((await D.ask(D.tok, 'kontenMediaGet', m.id)).data.split(',')[1], 'base64')); }
      await page.keyboard.press('Escape'); await page.waitForSelector('#layers .sheet', { state: 'detached' });

      // The other answers to a line without proof: in the caption (taken out, kept as an own experience), an app line that is true, and by hand on the slide.
      await D.sql`update hq_content set caption = 'Cek porsimu dulu. Whey bikin ginjal rusak. Susu malam bikin gemuk. Klien bayar otomatis tiap bulan.', marks = ${D.sql.json([['Whey bikin ginjal rusak.', false], ['Susu malam bikin gemuk.', false], ['Klien bayar otomatis tiap bulan.', true]].map(x => ({ f: 'caption', text: x[0], safe: '', app: x[1] })))} where id = ${q.id}`;
      await D.sql`update hq_content_media set design = design || ${D.sql.json({ cek: [{ f: 'body', text: (await D.ask(D.tok, 'kontenMediaGet', q.media[2].id, 'poster')).design.f.body, safe: '', app: false }] })} where id = ${q.media[2].id}`;
      await page.reload(); await page.waitForSelector('.next-t'); await page.locator('#view [data-act="post"]', { hasText: 'Protein secukupnya' }).first().click(); await page.waitForFunction(() => document.querySelectorAll('#e-tanda .row').length === 4); await shot('63-tanda');
      const mark = async t => { await sheet('#e-tanda .row:has-text("' + t + '")').click(); await page.waitForSelector('#c-acts'); }, left = n => page.waitForFunction(k => !document.querySelector('#c-acts') && document.querySelectorAll('#e-tanda .row').length === k, n);
      await mark('ginjal'); await sheet('[data-act="cek-hapus"]').click(); await left(3); await mark('Susu'); await sheet('[data-act="cek-aku"]').click(); await sheet('#c-said').fill('Klienku minum whey kalau tidak sempat makan'); await sheet('[data-act="cek-aku2"]').click(); await left(2);
      await mark('otomatis'); assert.equal(await sheet('[data-act="cek-riset"]').count(), 0); await sheet('[data-act="cek-ada"]').click(); await left(1); assert.equal(await sheet('#e-caption').inputValue(), 'Cek porsimu dulu. Di klienku, whey cuma dipakai kalau tidak sempat makan. Klien bayar otomatis tiap bulan.'); assert.match(await sheet('#e-notes').inputValue(), /Klien bayar otomatis/);
      await sheet('.pics [data-act="pic"]').nth(2).click(); assert.equal(await sheet('[data-act="cek-one"]').count(), 1); await shot('64-gambar-tanda'); await sheet('[data-act="cek-one"]').click(); await sheet('[data-act="cek-ubah"]').click(); await page.waitForSelector('#k-cv'); await sheet('[data-kf="body"]').fill('Aku tulis sendiri kalimat ini.'); await sheet('[data-act="k-save"]').click();
      await page.waitForFunction(() => !document.querySelector('#k-cv') && !document.querySelector('.pics .up') && !document.querySelector('#e-tanda .row')); assert.equal(await sheet('.pics [data-act="pic"]').count(), 6); await sheet('.foot [data-act="close"]').click(); await idle();

      // Riset (T-3656): one call opens it, search on the device, a paper added by its link, a post made from a paper.
      const n0 = calls.length; if (phone || dev.n === 'setengah') await tap('#book'); else await tap('[data-tab="riset"]');
      await page.waitForSelector('.rs-list .row'); assert.deepEqual(calls.slice(n0), ['kontenPapers']); await shot('33-riset');
      await page.locator('#view .help').click(); await shot('34-riset-bantuan'); await page.locator('#view .help').click();
      await page.fill('[data-rs="q"]', 'kreatin ginjal'); assert.equal(await page.locator('.rs-res .row').count(), 1); await page.fill('[data-rs="q"]', 'zumba air'); await shot('35-riset-kosong');
      await page.fill('[data-rs="q"]', ''); await page.selectOption('[data-rs="topic"]', 'pulih'); assert.ok(await page.locator('.rs-res .row').count() > 5); await shot('36-riset-topik'); await page.selectOption('[data-rs="topic"]', '');
      await tap('[data-act="new"]'); await sheet('#rs-new').fill('https://doi.org/10.1024/0300-9831/a000543'); await shot('37-tambah-riset'); await sheet('[data-act="rs-save"]').click(); await page.waitForSelector('#layers .sheet', { state: 'detached' });
      await page.locator('.rs-list .card').first().locator('.row').click(); assert.match(await sheet('.sheet-body').textContent(), /BCAA[\s\S]*Sedang[\s\S]*Fedewa/); await shot('38-satu-riset');
      await sheet('[data-act="rs-del"]').click(); await sheet('[data-act="rs-del"]').click(); await page.waitForSelector('#layers .sheet', { state: 'detached' }); await page.waitForFunction(() => !/BCAA setelah/.test(document.getElementById('view').textContent));
      await page.fill('[data-rs="q"]', 'gagal'); await page.locator('.rs-res .row').first().click(); await sheet('[data-act="rs-use"]').click(); await page.waitForSelector('[data-q]'); assert.equal(await sheet('[data-act="ai-src"][aria-checked="true"]').count(), 1); await shot('39-post-dari-riset');
      await sheet('[data-act="ai-pick"]').click(); await page.waitForSelector('#layers .sheet:last-child .rs-list .row'); await sheet('[data-rs="q"]').fill('istirahat antar set'); await shot('40-pilih-riset'); await sheet('.rs-res .row').first().click(); await sheet('[data-act="rs-use"]').click();
      await page.waitForFunction(() => document.querySelectorAll('#layers .sheet').length === 2 && document.querySelectorAll('[data-act="ai-src"][aria-checked="true"]').length === 2);
      await sheet('.sheet-head [data-act="close"]').click(); await page.waitForSelector('#a-box', { state: 'detached' }); await sheet('.foot [data-act="close"]').click(); await idle(); await page.fill('[data-rs="q"]', '');

      // Drop and paste (seret.js): a file, a picture of another website, a copied picture; anywhere, in a slide and in a post.
      const send = (type, o) => page.evaluate(({ type, o }) => {
        const dt = new DataTransfer(); for (const [n, b] of o.files || []) dt.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, { type: /png$/.test(n) ? 'image/png' : 'application/pdf' }));
        if (o.html) dt.setData('text/html', o.html); if (o.uri) dt.setData('text/uri-list', o.uri); if (o.text) dt.setData('text/plain', o.text);
        const el = (o.sel && document.querySelector(o.sel)) || document.elementFromPoint(o.x || 5, 200), at = { bubbles: true, cancelable: true, clientX: o.x || 5, clientY: 200 };
        const ev = type === 'paste' ? new ClipboardEvent('paste', Object.assign({ clipboardData: dt }, at)) : new DragEvent(type, Object.assign({ dataTransfer: dt }, at)); el.dispatchEvent(ev); return ev.defaultPrevented;
      }, { type, o });
      const file = (n, b) => ({ files: [[n, (b || meme).toString('base64')]] }), lib = async type => (await D.ask(D.tok, 'kontenPics')).filter(x => x.type === type), said = re => page.waitForFunction(re => new RegExp(re).test(document.getElementById('toast').textContent), re), closed = n => page.waitForFunction(n => document.querySelectorAll('#layers .sheet').length === n, n), esc = async (n) => { await page.keyboard.press('Escape'); await closed(n); };
      const right = dev.w - 60, m0 = (await lib('meme')).length, f0 = (await lib('foto')).length;
      await tap('[data-tab="home"]'); assert.equal(await send('dragover', file('Kucing bingung.png')), true); await shot('41-seret'); await page.waitForSelector('#drop', { state: 'hidden' });   // goes away when the picture leaves the page
      await send('dragover', file('Kucing bingung.png')); assert.equal(await page.locator('#drop > .on').textContent(), 'Meme'); await send('drop', file('Kucing bingung.png')); await page.waitForSelector('#p-name'); assert.equal(await sheet('#p-name').inputValue(), 'Kucing bingung'); assert.equal(await sheet('[data-act="p-ok"]').count(), 0);
      await esc(1); await shot('42-galeri-meme'); assert.equal(await sheet('[data-act="p-paste"]').count(), 1);
      // From another website: our server fetches it; the name comes from the address. A page address is refused.
      await send('drop', { html: '<a href="https://situs.example/"><img src="https://gambar.example/kecil.png" srcset="https://gambar.example/kecil.png 1x, https://gambar.example/kucing-besar.png 3x"></a>', uri: 'https://situs.example/' }); await page.waitForSelector('#p-name'); assert.equal(await sheet('#p-name').inputValue(), 'kucing besar'); await esc(1);
      quiet = true; await send('drop', { uri: 'https://situs.example/' }); await said('tidak bisa diambil'); await send('drop', file('a.pdf')); await said('bukan gambar'); quiet = false; assert.equal((await lib('meme')).length, m0 + 2); await esc(0);
      // Dropped on "Foto": it waits for the mark.
      await send('drop', Object.assign({ x: right }, file('Aku melatih.png', photo))); await page.waitForSelector('[data-act="p-ok"][aria-checked="false"]'); await esc(1); await esc(0); assert.equal((await lib('foto')).length, f0 + 1);
      // A copied picture: Ctrl+V anywhere asks once what it is; the Tempel button does the same for phones. Text still goes into the box.
      await page.evaluate(async (b) => navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: 'image/png' }) })]), meme.toString('base64'));
      await page.keyboard.press('Control+v'); await page.waitForSelector('[data-act="b-type"]'); await shot('43-tempel'); await sheet('[data-act="b-type"][data-v="meme"]').click(); await page.waitForSelector('#p-name'); assert.equal(await sheet('#p-name').inputValue(), 'Meme'); await esc(1);
      await sheet('[data-act="p-paste"]').click(); await page.waitForSelector('#p-name'); await esc(1); await esc(0); assert.equal((await lib('meme')).length, m0 + 4);
      // In a post it joins the post, also with the cursor in the caption; copied text stays text.
      await tap('[data-act="new"]'); await sheet('#e-title').fill('Post seret'); assert.equal(await send('paste', { sel: '#e-caption', text: 'halo' }), false); await sheet('#e-caption').focus(); await page.keyboard.press('Control+v'); await page.waitForFunction(() => document.querySelectorAll('.pics [data-act="pic"]').length === 1 && !document.querySelector('.pics .up'));
      await send('dragover', file('b.png')); assert.equal(await page.locator('#drop').textContent(), 'Lepas di sini'); await send('drop', file('b.png')); await page.waitForFunction(() => document.querySelectorAll('.pics [data-act="pic"]').length === 2 && !document.querySelector('.pics .up')); assert.equal(await sheet('#e-caption').inputValue(), ''); await sheet('.foot [data-act="close"]').click(); await idle();
      // In a slide with a meme it is used at once.
      await page.locator('#view [data-act="post"]', { hasText: 'Protein secukupnya' }).first().click(); await sheet('[data-act="pic"]').nth(0).click(); await sheet('[data-act="pic-edit"]').click(); await page.waitForSelector('#k-zoomw:not([hidden])'); const c0 = calls.filter(x => x === 'kontenPicGet').length;
      await send('drop', file('Kucing baru.png')); for (let i = 0; i < 50 && calls.filter(x => x === 'kontenPicGet').length === c0; i++) await page.waitForTimeout(100); assert.equal(calls.filter(x => x === 'kontenPicGet').length, c0 + 1); assert.equal((await lib('meme')).length, m0 + 5); await page.waitForTimeout(200);
      await sheet('[data-act="k-save"]').click(); await page.waitForSelector('#k-cv', { state: 'detached' }); await page.waitForFunction(() => !document.querySelector('.pics .up')); await sheet('.foot [data-act="close"]').click(); await idle();

      // A cut-out: its plain background turns white, and it stands on a slide without a box, with a side joke and a line of ranges.
      await tap('[data-act="new"]'); await sheet('#e-title').fill('Post potongan'); await sheet('[data-act="maker"]').click(); await sheet('[data-v="s-cut"]').click(); await page.waitForSelector('#k-lay'); await send('drop', file('Kucing sinis.png', lepas));
      await page.waitForFunction(() => document.getElementById('k-ph').textContent === 'Ganti gambar'); assert.equal((await lib('lepas')).length, 1); assert.equal((await lib('lepas'))[0].ok, true);
      await sheet('[data-kf="title"]').fill('5–10 set'); await sheet('[data-kf="body"]').fill('Paling worth it per set.'); await sheet('[data-kf="joke"]').fill('nah'); await sheet('[data-kf="bar"]').fill('4 10* 18 29'); await sheet('[data-kf="source"]').fill('Pelland et al. (2026)'); await page.waitForTimeout(200); await shot('44-potongan');
      const at = await sheet('#k-cv').boundingBox(), sum = () => page.evaluate(() => { const c = document.getElementById('k-cv'), d = c.getContext('2d').getImageData(0, 600, 1080, 400).data; let h = 0; for (let i = 0; i < d.length; i += 101) h = (h * 31 + d[i]) | 0; return h; }), h0 = await sum();
      await page.mouse.move(at.x + at.width * .7, at.y + at.height * .6); await page.mouse.down(); await page.mouse.move(at.x + at.width * .5, at.y + at.height * .6, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(150); assert.notEqual(await sum(), h0, 'dragging moves the cut-out');
      await sheet('[data-act="k-pic"]').click(); await page.waitForSelector('[data-act="p-one"]'); await shot('45-galeri-potongan'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
      await sheet('[data-act="k-save"]').click(); await page.waitForFunction(() => document.querySelectorAll('.pics [data-act="pic"]').length === 1 && !document.querySelector('.pics .up')); await sheet('.foot [data-act="close"]').click(); await idle();

      // Phase AX: an idea of the bank becomes a post in the formula that fits; three covers; Story set; the order kept as an own formula; a remix; a series; a client's question.
      await tap('[data-tab="home"]'); await page.locator('#view [data-act="id-all"]').scrollIntoViewIfNeeded(); await shot('70-bank-ide-beranda'); const nAi = calls.length;
      await tap('[data-act="id-all"]'); await page.waitForSelector('#id-box [data-act="id-use"]'); await shot('71-bank-ide'); await sheet('[data-act="id-tab"][data-v="facts"]').click(); await shot('72-bank-ide-aplikasi'); await sheet('[data-act="id-tab"][data-v="papers"]').click(); assert.deepEqual(calls.slice(nAi), ['kontenIdeas']);
      const idea = (await sheet('#id-box .id-t').first().textContent()).trim(); await sheet('#id-box [data-act="id-use"]').first().click(); await page.waitForSelector('#a-idea'); assert.equal(await sheet('#a-idea').inputValue(), idea); await page.waitForTimeout(200); await shot('73-dari-ide');
      await sheet('#a-go').click(); await page.waitForSelector('.paper'); assert.equal(calls.slice(nAi).filter(x => x === 'kontenRiset').length, 0, 'its paper is known: no search'); assert.equal(await sheet('[data-act="ai-src"][aria-checked="true"]').count(), 1); await sheet('#a-go').click(); await page.waitForSelector('#a-alur'); await sheet('[data-act="id-fm"]').scrollIntoViewIfNeeded(); await page.waitForTimeout(400); await shot('74-formula-dipilihkan');
      await sheet('[data-act="id-fm"]').click(); await page.waitForTimeout(700); await shot('75-formula'); assert.deepEqual([await sheet('[data-act="id-fm1"][data-v="cerita"]').isDisabled(), await sheet('.fm.no:has-text("Butuh ceritamu")').count(), await sheet('[data-act="id-fm1"][data-v="tangga"]').isDisabled()], [true, 1, true], 'a shape says what it still needs'); await sheet('[data-act="id-fm1"][data-v="mitos"]').click(); await page.waitForFunction(() => /Mitos beruntun/.test((document.querySelector('[data-act="id-fm"]') || {}).textContent)); await sheet('#a-go').click(); await slidesIn();
      await page.waitForSelector('.covs', { timeout: 30000 }); await page.waitForTimeout(300); await shot('76-sampul-formula'); const first = await sheet('[data-act="id-co"]').nth(1).getAttribute('aria-label'); await sheet('[data-act="id-co"]').nth(1).click(); await said('Sampul diganti'); assert.equal(await page.locator('#layers .sheet').count(), 1);
      let fx = null; const row1 = async () => (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => /^riset:/.test(x.origin))[0]; fx = await row1(); assert.deepEqual(fx.media.map(m => m.tpl), ['s-title', 's-vs', 's-vs', 's-vs', 's-end'], 'no other cut-out is free, so the second cover has words only'); assert.match(fx.origin, /^riset:/); assert.ok(first.includes((await D.ask(D.tok, 'kontenMediaGet', fx.media[0].id, 'poster')).design.f.title));
      await page.evaluate(() => { document.querySelector('#layers .sheet:last-child .sheet-body').scrollTop = 0; }); await page.waitForTimeout(300); await shot('77-post-formula');
      if (phone && scheme === 'light') for (const [i, m] of fx.media.entries()) fs.writeFileSync(path.join(OUT, 'slide', 'formula-' + (i + 1) + '.png'), Buffer.from((await D.ask(D.tok, 'kontenMediaGet', m.id)).data.split(',')[1], 'base64'));
      await sheet('[data-act="pic"]').first().click(); await sheet('[data-act="id-cov"]').click(); await page.waitForSelector('.covs'); await page.keyboard.press('Escape'); await page.waitForSelector('.covs', { state: 'detached' }); await page.keyboard.press('Escape'); await closed(1);
      await sheet('[data-act="id-again"]').click(); await shot('78-pakai-lagi'); await sheet('[data-act="id-fmnew"]').click(); await sheet('#id-name').fill('Mitos punyaku'); await sheet('[data-act="id-fmsave"]').click(); await closed(1); assert.equal((await D.ask(D.tok, 'kontenBoot')).formulas.length, 1);
      // Almost the same subject two days later: asked once before Siap.
      await D.ask(D.tok, 'kontenSave', { cid: 'kembar', title: fx.title, idea: fx.idea, day: day(5), time: '19:00', networks: ['instagram'], status: 'draf', caption: 'x', kind: 'coach' }); await sheet('#e-day').fill(day(3)); await sheet('#e-time').selectOption('19:00'); await sheet('.foot [data-act="close"]').click(); await idle(); fx = await row1(); assert.equal(fx.formula, 'mitos'); await page.reload(); await page.waitForSelector('.next-t');
      await page.goto(D.url + '?buka=' + fx.id); await page.waitForFunction(() => document.querySelectorAll('#g-story .story-t').length >= 2); await page.locator('#g-story').scrollIntoViewIfNeeded(); await shot('79-story'); if (phone && scheme === 'light') for (const [i, u] of (await page.locator('#g-story img').evaluateAll(l => l.map(x => x.src))).entries()) fs.writeFileSync(path.join(OUT, 'slide', 'story-' + (i + 1) + '.jpg'), Buffer.from(u.split(',')[1], 'base64'));
      await sheet('.sheet-head [data-act="close"]').click(); await closed(0); await page.locator('#view [data-act="post"]', { hasText: fx.title }).first().click(); await sheet('[data-act="status"][data-v="siap"]').click(); assert.match(await page.textContent('#toast'), /Mirip .*beda 2 hari/); await sheet('.foot [data-act="close"]').click(); await idle(); await D.sql`delete from hq_content where cid = 'kembar'`; await page.reload(); await page.waitForSelector('.next-t');
      // Remix: the same subject as a Threads text. The paper comes along, the old post stays.
      await page.locator('#view [data-act="post"]', { hasText: fx.title }).first().click(); await sheet('[data-act="id-again"]').click(); await sheet('[data-act="id-re-th"]').click(); await page.waitForSelector('#a-idea'); assert.equal(await sheet('[data-act="ai-what"][data-v="threads"]').getAttribute('aria-pressed'), 'true'); await page.keyboard.press('Escape'); await closed(1); await page.keyboard.press('Escape'); await closed(0); await idle();
      const rx = (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.origin === 'remix:' + fx.id); assert.equal(rx.length, 1); assert.deepEqual([rx[0].networks.join(), rx[0].sources[0].id, rx[0].status], ['threads', fx.sources[0].id, 'ide']);
      // A series: three posts that know each other. Left without saving would lose nothing but the first part.
      await tap('[data-act="new"][data-day=""]'); await sheet('[data-act="kind"][data-v="coach"]').click(); await sheet('#e-day').fill(day(20)); await sheet('#e-time').selectOption('19:00'); await sheet('[data-act="ai"]').click(); await sheet('#a-idea').fill('Semua soal protein'); await sheet('[data-act="id-seri"]').click(); await page.waitForSelector('[data-se]'); await shot('80-seri'); await sheet('[data-act="id-se"]').click(); await closed(2); assert.equal(await sheet('#a-idea').inputValue(), 'Berapa gram protein sehari yang cukup');
      await page.keyboard.press('Escape'); await closed(1); await sheet('.foot [data-act="close"]').click(); await idle(); const se = (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => /^seri:/.test(x.origin)).sort((a, b) => (a.origin < b.origin ? -1 : 1)); assert.deepEqual(se.map(x => [x.origin.split(':')[2], x.title, x.day]), [['1', 'Takarannya dulu', day(20)], ['2', 'Cara baginya', day(22)], ['3', 'Kalau kurang', day(24)]]); assert.equal(new Set(se.map(x => x.origin.split(':')[1])).size, 1); assert.equal(new Set(se.map(x => x.formula)).size, 3);
      // A client's question: who asked stays on this device.
      await tap('[data-act="id-ask"]'); await sheet('#id-q').fill('[12/12/26, 10.11] Sari Wulandari: Coach, WA aku 0812-3456-7890. Makan malam bikin gemuk nggak?'); await shot('81-tanya-klien'); await sheet('[data-act="id-ask1"]').click(); await said('Nama dan nomor dibuang'); assert.doesNotMatch(await sheet('#id-q').inputValue(), /Sari|0812/); await sheet('[data-act="id-ask1"]').click(); await page.waitForSelector('#a-idea'); assert.match(await sheet('#a-idea').inputValue(), /gemuk nggak\?$/); await page.keyboard.press('Escape'); await closed(1); await page.keyboard.press('Escape'); await closed(0); await idle();
      // The glass stands on the button of the screen; two phones take two screens. Deleted own formula.
      await tap('[data-act="new"]'); await sheet('#e-title').fill('Post kaca'); await sheet('[data-act="maker"]').click(); await sheet('[data-v="s-phone"]').click(); await page.waitForSelector('#k-lay'); await sheet('[data-act="k-screen"]').click(); await page.waitForSelector('[data-act="s-one"][data-k="app:c-program"]'); await sheet('[data-k="app:c-program"]').click(); await page.waitForTimeout(300); await sheet('[data-act="k-look"][data-v="f"]').click(); await page.waitForSelector('#k-zoomw:not([hidden])'); await page.waitForTimeout(300); await shot('82-kaca');
      await sheet('[data-act="k-look"][data-v="e"]').click(); await sheet('[data-act="k-screen"][data-v="screen2"]').click(); await sheet('[data-k="app:k-latihan"]').click(); await page.waitForTimeout(400); await shot('83-dua-layar'); await sheet('[data-act="k-save"]').click(); await page.waitForFunction(() => document.querySelectorAll('.pics [data-act="pic"]').length === 1 && !document.querySelector('.pics .up')); await sheet('.foot [data-act="close"]').click(); await idle();
      const gl = (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.title === 'Post kaca')[0], gd = (await D.ask(D.tok, 'kontenMediaGet', gl.media[0].id, 'poster')).design; assert.deepEqual([gd.screen, gd.screen2, gd.px, gd.py], ['app:c-program', 'app:k-latihan', 62, 20]);

      // Writing help (konten/pena.js): an old hook as a pattern for a new topic; two captions; simpler words on a slide; the sceptic; a description per picture.
      await D.sql`update hq_content set hook = 'Protein segunung itu boros', kind = 'coach' where id = (select id from hq_content where status = 'terbit' order by id limit 1)`; const hk = (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.hook === 'Protein segunung itu boros' && x.status === 'terbit')[0]; await D.ask(D.tok, 'kontenResultSave', hk.id, { instagram: { views: '12300', saves: '410', shares: '85' } });
      await tap('[data-tab="home"]'); const nH = calls.length; await tap('[data-act="pn-hooks"]'); await page.waitForSelector('#pn-list [data-act="pn-hook"]'); assert.deepEqual(calls.slice(nH), ['kontenHooks'], 'the list is asked for when it opens'); assert.match(await sheet('#pn-list .row').first().textContent(), /Protein segunung itu boros12\.300 tayangan · 410 simpan · 85 bagikan/); await shot('B1-hook');
      await sheet('.help').first().click(); await shot('B2-hook-bantuan'); await sheet('[data-act="pn-hook"]').first().click(); await sheet('#pn-topik').fill('Lari tiap hari buat turun berat'); await shot('B3-pola'); await sheet('[data-act="pn-pakai"]').click(); await page.waitForSelector('#a-idea'); assert.equal(await sheet('#a-idea').inputValue(), 'Lari tiap hari buat turun berat');
      for (let i = 0; i < 4 && !(await page.locator('#a-alur').count()); i++) { await sheet('#a-go').click(); await page.waitForFunction(() => document.querySelector('#a-alur') || (document.querySelector('#a-go') && !document.querySelector('#a-go').disabled)); await page.waitForTimeout(300); }
      assert.match(await sheet('#a-box').textContent(), /Pola: Protein segunung itu boros[\s\S]*Lari tiap hari itu boros/); await shot('B4-hook-dari-pola'); await sheet('.sheet-head [data-act="close"]').click(); await closed(1); await sheet('.foot [data-act="close"]').click(); await idle();
      await page.locator('#view [data-act="post"]', { hasText: 'Protein secukupnya' }).first().click(); assert.equal(await sheet('#e-caps').isVisible(), false); await sheet('[data-act="ai"]').click(); await sheet('[data-act="ai-what"][data-v="caption"]').click();
      for (let i = 0; i < 5 && await page.locator('#a-box').count(); i++) { await sheet('#a-go').click(); await page.waitForFunction(() => !document.querySelector('#a-box') || (document.querySelector('#a-go') && !document.querySelector('#a-go').disabled)); await page.waitForTimeout(400); }
      await page.waitForSelector('#e-caps:not([hidden])'); const full = await sheet('#e-caption').inputValue(); assert.match(full, /Punyamu berapa gram\?\s+Sumber:/); assert.match(await sheet('#e-caps').textContent(), /Pakai versi pendek[\s\S]*berat badan, latihan beban$/);
      await sheet('#e-caps').scrollIntoViewIfNeeded(); await shot('B5-dua-caption'); await sheet('[data-act="pn-cap"]').click(); assert.match(await sheet('#e-caption').inputValue(), /^Kebutuhan protein ada batasnya[\s\S]*Sumber:/); await shot('B6-caption-pendek'); await sheet('[data-act="pn-cap"]').click(); assert.equal(await sheet('#e-caption').inputValue(), full, 'the full one is still there');
      await sheet('.pics [data-act="pic"]').nth(3).click(); const idE = await page.evaluate(() => document.querySelectorAll('.pics [data-act="pic"]')[3].getAttribute('data-id')); await shot('B7-gambar'); await sheet('[data-act="pn-mudah"]').click(); await page.waitForSelector('#pn-to'); await shot('B8-kata-mudah'); assert.match(await sheet('#pn-to').textContent(), /ototnya nggak nambah lagi/);
      assert.match((await D.ask(D.tok, 'kontenMediaGet', idE, 'poster')).design.f.body, /tidak makin besar/, 'nothing changed yet'); await sheet('#pn-easy1').click(); await said('Slide diganti'); await closed(1); const idN = await page.evaluate(() => document.querySelectorAll('.pics [data-act="pic"]')[3].getAttribute('data-id')); assert.notEqual(idN, idE); assert.match((await D.ask(D.tok, 'kontenMediaGet', idN, 'poster')).design.f.body, /nggak nambah lagi/); assert.equal(await sheet('.pics [data-act="pic"]').count(), 6);
      await sheet('[data-act="pn-skeptis"]').click(); await page.waitForSelector('#pn-doubt [data-act="pn-copy"]'); await shot('B9-skeptis'); assert.match(await sheet('#pn-doubt').textContent(), /Morton dkk[\s\S]*belum menjawabnya/, 'an answer with a number that is in no paper is left out'); await sheet('[data-act="pn-copy"]').first().click(); await said('Tersalin'); await page.keyboard.press('Escape'); await closed(1);
      await sheet('.foot [data-act="close"]').click(); await idle(); await page.goto(D.url + '?buka=' + q.id); await page.waitForSelector('#g-share:not([disabled])'); await sheet('[data-act="pn-alts"]').scrollIntoViewIfNeeded(); await shot('B10-posting'); await sheet('[data-act="pn-alts"]').click(); await page.waitForSelector('[data-act="pn-alt1"]'); await shot('B11-deskripsi'); assert.equal(await sheet('[data-act="pn-alt1"]').count(), 6);
      await sheet('[data-act="pn-alt1"]').nth(3).click(); await said('Tersalin'); assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Angka besar\. 1,6 g\./); await page.keyboard.press('Escape'); await closed(1); await page.keyboard.press('Escape'); await closed(0);

      // New kinds of slides (T-4066 to T-4074).
      const pair = await bentuk({ page, D, sheet, tap, shot, idle }); if (phone && scheme === 'light') pair.forEach((u, i) => fs.writeFileSync(path.join(OUT, 'sambungan-' + (i + 1) + '.png'), Buffer.from(u.split(',')[1], 'base64')));

      // Planning and reuse (T-4065…T-4078): all slides at once, an earlier version back, another shape, a season, a tip, writing by voice.
      await page.addInitScript(() => { window.SpeechRecognition = window.webkitSpeechRecognition = function () { const r = this; window.__rec = r; r.start = () => { window.__lang = r.lang; }; r.stop = () => r.onend && r.onend(); }; });
      const now1 = async id => (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.id === id)[0], old = await now1(fx.id);
      await page.goto(D.url); const open1 = async k => { await page.waitForSelector('#view .card'); await page.evaluate(k => { k = JSON.parse(localStorage.getItem('xnkkonten:copy')).posts.filter(x => x.id === k)[0].key; const b = document.createElement('button'); b.setAttribute('data-act', 'post'); b.setAttribute('data-k', k); document.getElementById('view').appendChild(b); b.click(); }, k); await closed(1); };
      await page.waitForFunction(() => document.querySelector('#view [data-act="post"]')); await open1(fx.id); await page.waitForSelector('[data-act="rc-all"]'); await page.locator('#rc-pics').scrollIntoViewIfNeeded(); await shot('C1-tombol-semua-slide');
      await sheet('[data-act="rc-all"]').click(); await page.waitForSelector('.rc-slide textarea'); assert.equal(await sheet('.rc-slide').count(), old.media.filter(m => /^s-/.test(m.tpl)).length);
      await sheet('[data-rc="0"][data-f="title"]').fill('Judul baru yang sengaja dibuat terlalu panjang banget'); assert.match(await sheet('[data-rc="0"][data-f="title"] + .hint').textContent(), /8 kata/); await shot('C2-semua-slide'); await sheet('[data-rc="0"][data-f="title"]').fill('Judul baru dari daftar');
      await page.keyboard.press('Escape'); await closed(1); await said('Teks slide belum disimpan.'); await page.locator('#toast button').click(); await page.waitForSelector('.rc-slide textarea'); assert.equal(await sheet('[data-rc="0"][data-f="title"]').inputValue(), 'Judul baru dari daftar', 'left by accident: still there');
      await sheet('#rc-go').click(); await closed(1); await said('1 slide diganti.'); const done1 = await now1(fx.id), kept = done1.media.filter((m, i) => old.media[i].id === m.id).length;
      assert.equal(kept, old.media.length - 1, 'only the changed slide is new'); assert.deepEqual(done1.media.map(m => m.tpl), old.media.map(m => m.tpl));
      await sheet('#e-caption').fill('Caption yang baru diketik, belum disimpan.'); await sheet('[data-act="rc-vers"]').scrollIntoViewIfNeeded(); await shot('C3-baris-versi'); await sheet('[data-act="rc-vers"]').click(); await page.waitForSelector('[data-act="rc-ver"]'); await shot('C4-versi');
      await sheet('[data-act="rc-ver"]').first().click(); await shot('C5-satu-versi'); await sheet('[data-act="rc-ver-go"]').click(); await closed(1); await said('Versi lama kembali.'); let back1 = await now1(fx.id); for (let was = ''; was !== back1.media.map(m => m.id).join();) { was = back1.media.map(m => m.id).join(); await page.waitForTimeout(1500); back1 = await now1(fx.id); }   // drawn again, each under a new id
      const t1 = (await D.ask(D.tok, 'kontenMediaGet', back1.media[0].id, 'design')).design.f.title;
      assert.notEqual(t1, 'Judul baru dari daftar'); assert.equal(back1.media.length, old.media.length); assert.equal(await sheet('#e-caption').inputValue(), back1.caption); assert.ok((await D.ask(D.tok, 'kontenVersions', fx.id)).some(v => v.caption === 'Caption yang baru diketik, belum disimpan.'), 'what was typed is a version too');
      await sheet('[data-act="pic"]').nth(1).click(); await sheet('[data-act="rc-shape"]').click(); await page.waitForSelector('#rc-see img'); for (const s of ['kotak', 'lebar', 'status']) { await sheet('[data-act="rc-size"][data-v="' + s + '"]').click(); await page.waitForTimeout(150); await shot('C6-bentuk-' + s); assert.deepEqual(await sheet('#rc-see img').evaluate(i => [i.naturalWidth, i.naturalHeight]), { kotak: [1080, 1080], lebar: [1200, 628], status: [1080, 1920] }[s]); }
      if (phone) { await sheet('[data-act="rc-share"]').click(); await page.waitForFunction(() => window.__shared && /-status\.jpg image\/jpeg/.test(window.__shared[0])); }
      await page.keyboard.press('Escape'); await closed(2); await page.keyboard.press('Escape'); await closed(1); await sheet('.foot [data-act="close"]').click(); await closed(0); await idle();
      // The season card draws from a table in the page: a season is put in front of today, no call is made.
      const nSea = calls.length; await page.evaluate(d => { RENCANA.SEASONS.unshift({ key: 'ramadan', name: 'Ramadan', from: d[0], to: d[1], about: true, src: 'x' }); }, [day(5), day(12)]); await tap('[data-tab="cal"]'); await shot('C7-musim-kalender'); await tap('[data-tab="home"]'); await page.locator('#view [data-act="rc-idea"]').first().scrollIntoViewIfNeeded(); await shot('C8-musim-beranda'); assert.equal(calls.length, nSea);
      await page.locator('#view [data-act="rc-idea"]').first().click(); await page.waitForSelector('#a-idea'); assert.match(await sheet('#a-idea').inputValue(), /\S/); await sheet('#a-go').click(); await page.waitForSelector('.rc-mic'); await sheet('.rc-mic').first().scrollIntoViewIfNeeded(); await shot('C9-bicara');
      await sheet('[data-act="rc-mic"]').first().click(); await page.waitForSelector('[data-act="rc-mic-ok"]'); await shot('C10-bicara-izin'); await sheet('[data-act="rc-mic-ok"]').click(); await page.waitForFunction(() => window.__lang === 'id-ID');
      await page.evaluate(() => { const r = [{ transcript: 'kemarin klien datang telat' }]; r.isFinal = true; window.__rec.onresult({ resultIndex: 0, results: [r] }); }); const mt = sheet('[data-q], #a-story').first(); assert.equal(await mt.inputValue(), 'Kemarin klien datang telat'); await shot('C11-bicara-jalan'); await sheet('[data-act="rc-mic"]').first().click(); assert.equal(await sheet('[data-act="rc-mic"][aria-pressed="true"]').count(), 0);
      await page.goto(D.url); await page.waitForSelector('#view .card'); const tp = (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.kind === 'coach' && x.status === 'terbit' && x.caption)[0];
      await D.ask(D.tok, 'kontenSave', Object.assign({}, tp, { caption: 'Aku dulu juga bingung.\nJalan kaki setelah makan itu gampang dimulai.\nFollow buat tips lain, cuma Rp 59.000!\n#jalan' }));
      await page.goto(D.url); await page.waitForFunction(() => /Follow buat tips/.test(localStorage.getItem('xnkkonten:copy'))); await open1(tp.id); await sheet('[data-act="rc-tip"]').click(); await page.waitForSelector('#rc-tipsay'); await shot('C12-jadi-tips'); assert.match(await page.textContent('#rc-tipsay'), /Aku dulu juga bingung/); assert.ok(!/Rp|Follow|#jalan/.test(await sheet('[data-af="isi"], textarea').first().inputValue()));
      await sheet('textarea').first().fill('Jalan kaki setelah makan itu gampang dimulai.'); assert.match(await page.textContent('#rc-tipsay'), /Tidak ada cerita/); await sheet('.foot [data-act="close"]').click(); await page.waitForTimeout(600);
      const ti = (await D.ask(D.tok, 'kontenAppList')).items.filter(x => x.id === 'isi-post-' + tp.id)[0]; assert.ok(ti && !ti.live, 'a draft, not published'); await D.ask(D.tok, 'kontenAppDelete', ti.id).catch(() => {}); await page.goto(D.url); await page.waitForSelector('#view .card');

      // Background remover (T-3658): a meme with a busy background → its subject on white, saved as a cut-out; the meme stays. Runs in the page.
      const scene = busy || Buffer.from((await page.evaluate(() => {   // a round yellow figure in front of a wall of stripes
        const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 900; c.height = 700;
        for (let i = 0; i < 30; i++) { x.fillStyle = ['#2f5d7c', '#3d6f8f', '#27506c'][i % 3]; x.fillRect(i * 30, 0, 30, 700); } x.fillStyle = '#4b3a2a'; x.fillRect(0, 560, 900, 140);
        const dot = (a, b, r, f) => { x.fillStyle = f; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }; x.fillStyle = '#c0392b'; x.fillRect(340, 430, 220, 270); dot(450, 300, 190, '#ffd23f'); dot(385, 260, 34, '#fff'); dot(515, 260, 34, '#fff'); dot(390, 262, 15, '#111'); dot(510, 262, 15, '#111'); x.fillStyle = '#7a1f1f'; x.fillRect(380, 370, 140, 24);
        return c.toDataURL('image/png').split(',')[1];
      })), 'base64'), cuts = (await lib('lepas')).length, asked = [];
      page.on('request', r => { if (/latar-1/.test(r.url())) asked.push(r.url().split('/').pop()); });
      await tap('[data-tab="home"]'); await send('drop', file('Si kuning.png', scene)); await page.waitForSelector('[data-act="p-cut"]'); await shot('46-lepas-latar'); assert.deepEqual(asked, [], 'the model is fetched only when used');
      await sheet('[data-act="p-cut"]').click(); await page.waitForSelector('.cut-view', { timeout: 60000 }); await page.waitForTimeout(300); await shot('47-rapikan');
      // The brush: erase a spot, undo it, erase again; bring it back; the picture must follow each time.
      const spot = (fx, fy) => page.evaluate(([a, b]) => { const c = document.querySelector('.cut-view'); return [...c.getContext('2d').getImageData(c.width * a | 0, c.height * b | 0, 1, 1).data].slice(0, 3).join(); }, [fx, fy]);
      const swipe = async (a, b, c, d) => { const r = await page.locator('.cut-view').boundingBox(); await page.mouse.move(r.x + r.width * a, r.y + r.height * b); await page.mouse.down(); await page.mouse.move(r.x + r.width * c, r.y + r.height * d, { steps: 6 }); await page.mouse.up(); };
      if (!busy) {
      const kept = await spot(.5, .3); assert.notEqual(kept, '255,255,255'); await swipe(.42, .3, .58, .3); assert.equal(await spot(.5, .3), '255,255,255', 'erased');
      await sheet('[data-act="cut-undo"]').click(); assert.equal(await spot(.5, .3), kept, 'undone'); assert.equal(await sheet('[data-act="cut-undo"]').isDisabled(), true);
      await swipe(.42, .3, .58, .3); await sheet('[data-act="cut-way"][data-v="on"]').click(); assert.notEqual(await spot(.5, .3), '255,255,255', 'what is gone shows faintly'); await swipe(.42, .3, .58, .3); assert.equal(await spot(.5, .3), kept, 'brought back'); await shot('48-kembalikan');
      }
      if (process.env.CUT_DO) for (const [way, size, pts] of JSON.parse(process.env.CUT_DO)) { await sheet(`[data-act="cut-way"][data-v="${way}"]`).click(); await sheet(`[data-act="cut-size"][data-v="${size}"]`).click(); for (const p of pts) await swipe(...p); await shot('49-' + way); }
      await sheet('[data-act="cut-save"]').click(); await page.waitForFunction(() => /^(?!Melepas|Beri nama).+/.test(document.getElementById('toast').textContent) && document.getElementById('toast').className.includes('show'), null, { timeout: 60000 }); assert.equal(await page.locator('#toast').textContent(), 'Tersimpan di Potongan.'); assert.equal(await sheet('#p-name').inputValue(), 'Si kuning'); assert.equal(await sheet('[data-act="p-cut"]').count(), 0); await page.waitForFunction(() => document.querySelector('.view-img').naturalWidth > 240); await shot('50-lepas-hasil');
      assert.ok(asked.includes('u2netp.onnx')); assert.equal((await lib('lepas')).length, cuts + 1); assert.ok((await lib('meme')).some(x => x.name === 'Si kuning'), 'the meme itself stays');
      const seen = await page.evaluate(() => { const im = document.querySelector('.view-img'), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = im.naturalWidth; c.height = im.naturalHeight; x.drawImage(im, 0, 0); const at = (a, b) => [...x.getImageData(c.width * a | 0, c.height * b | 0, 1, 1).data].slice(0, 3); return [at(.01, .01), at(.5, .25)]; });
      if (!busy) { assert.ok(seen[0].every(v => v > 240), 'the corner is white: ' + seen[0]); assert.ok(seen[1][0] > 200 && seen[1][2] < 130, 'the figure is kept: ' + seen[1]); }
      // A picture that fails stays on screen with the reason (2027-01-01: it disappeared after a short message, and nothing reached the server).
      await esc(1); await esc(0); await tap(phone ? '#gear' : '[data-tab="set"]'); await tap('[data-act="pics"]'); await sheet('[data-act="p-type"][data-v="lepas"]').click(); const had = (await lib('lepas')).length;
      const flat = Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 800; for (let i = 0; i < 1600; i++) { x.fillStyle = 'hsl(' + (i * 47 % 360) + ',60%,55%)'; x.fillRect(i % 40 * 20, (i / 40 | 0) * 20, 20, 20); } return c.toDataURL('image/png'); })).split(',')[1], 'base64');
      await page.evaluate(() => { window.ortWas = window.ort; window.ort = Object.assign({}, window.ort, { Tensor: function () { throw new Error('Penghapus latar berhenti.'); } }); });
      await page.setInputFiles('#p-file', [{ name: 'acak.png', mimeType: 'image/png', buffer: flat }, { name: 'rusak.heic', mimeType: 'image/heic', buffer: Buffer.from('bukan gambar') }]);
      await sheet('.up').first().waitFor(); await page.waitForFunction(() => document.querySelectorAll('.up:not(:disabled)').length === 2, null, { timeout: 90000 }); await shot('47-belum-tersimpan');
      await sheet('.up').nth(1).click(); await page.waitForSelector('[data-act="p-upgo"]'); assert.match(await sheet('.sheet-body').innerText(), /HEIC/); assert.equal(await sheet('[data-v="utuh"]').count(), 0); await sheet('[data-v="buang"]').click(); await page.waitForFunction(() => document.querySelectorAll('.up').length === 1);
      await sheet('.up').first().click(); await page.waitForSelector('[data-v="utuh"]'); await shot('48-kenapa'); await sheet('[data-v="utuh"]').click(); await page.waitForSelector('#p-name'); assert.equal((await lib('lepas')).length, had + 1, 'saved with its background'); assert.equal(await page.locator('.up').count(), 0); await page.evaluate(() => { window.ort = window.ortWas; });
      await esc(1); await esc(0);

      // Delete asks first; then log out clears the device.
      await tap('[data-tab="home"]'); await page.locator('#view [data-act="post"]', { hasText: 'Ide tanpa sinyal' }).click(); await sheet('[data-act="del"]').click(); await shot('13-hapus'); await sheet('[data-act="del-go"]').click();
      await page.waitForFunction(() => !/Ide tanpa sinyal/.test(document.getElementById('view').textContent) && !document.querySelector('#layers .sheet'));
      await tap('[data-tab="set"]'); await tap('[data-act="logout"]'); await page.waitForSelector('#login:not(.hide)');
      assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), []);

      // Helper: no Terbit, no Setujui, no reminder, no delete; the owner sees "Perlu cek".
      await page.fill('#pin', '654321'); await tap('#login-go'); await page.waitForSelector('.next-t');
      await page.locator('#view [data-act="post"]', { hasText: 'Takut ribet' }).first().click();
      assert.equal(await sheet('[data-act="status"][data-v="terbit"], [data-act="del"], [data-act="approve"]').count(), 0);
      await sheet('[data-act="status"][data-v="siap"]').click(); await sheet('.foot [data-act="close"]').click(); await idle();
      await tap('[data-tab="set"]'); assert.equal(await page.locator('[data-act="push"], [data-act="ai-keys"], [data-act="ai-style"], [data-act="v-open"]').count(), 0); await tap('[data-act="logout"]');
      await page.fill('#pin', '123456'); await tap('#login-go'); await page.waitForSelector('.next-t'); await page.waitForFunction(() => /Perlu cek/.test(document.getElementById('view').textContent));
      await page.locator('#view [data-act="post"]', { hasText: 'Takut ribet' }).first().click(); await sheet('[data-act="approve"]').click(); await page.waitForFunction(() => /Disetujui/.test(document.getElementById('toast').textContent));
    } catch (e) { problems.push(tag + ': ' + (e.stack || e).toString().split('\n').slice(0, 6).join(' | ')); await page.screenshot({ path: path.join(OUT, tag + '-GAGAL.png') }).catch(() => {}); }
    if (dev === SIZES[0] && scheme === 'light') {   // every template × size × tone, for the eye
      const sheets = await page.evaluate(async () => { await POSTER.fonts(); const out = []; for (const t of POSTER.ORDER.concat(POSTER.SLIDES)) for (const s of POSTER.TPL[t].slide ? ['feed'] : Object.keys(POSTER.SIZES)) { const c = document.createElement('canvas'), d = POSTER.fresh(t); d.size = s; d.tone = s === 'kotak' ? 'putih' : d.tone; POSTER.draw(c, d, null, { scale: .5 }); out.push([t + '-' + s, c.toDataURL('image/png')]); } return out; });
      fs.mkdirSync(path.join(OUT, 'poster'), { recursive: true });
      for (const [n, u] of sheets) fs.writeFileSync(path.join(OUT, 'poster', n + '.png'), Buffer.from(u.split(',')[1], 'base64'));
    }
    await browser.close(); await D.stop();
  };
  const jobs = SIZES.flatMap(d => ['light', 'dark'].map(c => [d, c])).map((j, i) => () => one(j[0], j[1], (Number(process.env.PORT) || 8792) + i));
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));   // three at a time
  if (problems.length) { console.error([...new Set(problems)].join('\n')); process.exitCode = 1; } else console.log('konten-check: ok, shots in ' + path.relative(process.cwd(), OUT));
}
/** New kinds of slides (T-4066 to T-4074): an exercise, a client's result, a quiz, a marked word, one picture over two slides. */
async function bentuk({ page, D, sheet, tap, shot, idle }) {
  const lib = path.join(__dirname, '..', '..', '..', 'exercises'), seen = [], n = k => page.waitForFunction(x => document.querySelectorAll('.pics [data-act="pic"]').length === x && !document.querySelector('.pics .up'), k), said = re => page.waitForFunction(x => new RegExp(x).test(document.getElementById('toast').textContent), re.source);
  const post = async () => (await D.ask(D.tok, 'kontenBoot')).posts.filter(x => x.title === 'Bentuk baru')[0], design = async m => (await D.ask(D.tok, 'kontenMediaGet', m.id, 'poster')).design, make = async tpl => { await sheet('[data-act="maker"]').click(); await sheet('[data-act="tpl"][data-v="' + tpl + '"]').click(); await page.waitForSelector('#k-lay'); };
  const alone = async () => { for (let i = 0; i < 4 && await page.locator('#layers > .sheet').count() > 1; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(500); } assert.equal(await page.locator('#layers > .sheet').count(), 1); };   // only the post is open
  await page.route('https://xnk.my.id/exercises/**', r => { const f = r.request().url().split('/exercises/')[1]; seen.push(f); return r.fulfill({ path: path.join(lib, f), headers: { 'access-control-allow-origin': '*' } }); });
  await tap('[data-act="new"][data-day=""]'); await sheet('#e-title').fill('Bentuk baru'); await sheet('[data-act="kind"][data-v="xnk"]').click();
  await sheet('[data-act="maker"]').click(); assert.equal(await sheet('[data-act="tpl"][data-v="s-result"]').count(), 0, 'no client on an XNK post'); await page.keyboard.press('Escape'); await page.waitForFunction(() => document.querySelectorAll('#layers .sheet').length === 1);
  await sheet('[data-act="kind"][data-v="coach"]').click();
  // An exercise: our own picture, its muscle and three lines of the library; kept in the design.
  await make('s-move'); await sheet('[data-act="k-save"]').click(); await said(/Pilih gerakannya/); await sheet('[data-act="bn-move"]').click(); await page.waitForSelector('[data-act="bn-take"]'); await sheet('#bn-find').fill('squat barbell'); await page.waitForTimeout(400); await shot('A1-pilih-gerakan');
  const name = (await sheet('[data-act="bn-take"] .t').first().textContent()).trim(); await sheet('[data-act="bn-take"]').first().click(); await page.waitForFunction(t => (document.querySelector('[data-kf="title"]') || {}).value === t, name); await page.waitForTimeout(500);
  assert.equal((await sheet('[data-kf="points"]').inputValue()).split('\n').length, 3); await sheet('#bn-word').selectOption('squat'); await page.waitForTimeout(300); await shot('A2-gerakan');
  await sheet('[data-act="k-save"]').click(); await n(1); assert.ok(seen.every(f => /^(exercises\.min\.json|langkah\.min\.json|media\/[\w-]+\.jpg)$/.test(f)), 'nothing but our own pictures: ' + seen);
  // A client's numbers: nothing is stored before the consent.
  await make('s-result'); await sheet('[data-kf="title"]').fill('Empat bulan latihan'); await sheet('[data-act="k-save"]').click(); await said(/Isi dulu angka/); await sheet('[data-kf="points"]').fill('Squat: 20 kg → 45 kg\nPull-up: 0 → 6 kali\nPinggang: 92 cm → 84 cm'); await sheet('[data-act="k-save"]').click(); await said(/Klien setuju/); assert.equal(await sheet('[data-act="k-again"]').count(), 0, 'no AI here'); await sheet('[data-act="bn-ok"]').scrollIntoViewIfNeeded(); await sheet('[data-act="bn-ok"]').click(); await page.waitForFunction(() => !document.getElementById('toast').className.includes('show')); await shot('A3-hasil-klien');
  await sheet('[data-act="k-save"]').click(); await n(2); await sheet('[data-act="kind"][data-v="xnk"]').click(); await said(/tetap post Coach/); assert.equal(await sheet('[data-act="kind"][data-v="coach"]').getAttribute('aria-checked') || await sheet('[data-act="kind"][data-v="coach"]').getAttribute('aria-pressed'), 'true');
  // A quiz: a question, then its answer.
  await make('s-quiz'); await sheet('#bn-word').selectOption({ index: 1 }); await sheet('#bn-how').selectOption('line'); await page.waitForTimeout(300); await shot('A4-kuis'); await sheet('[data-act="k-save"]').click(); await n(3);
  await make('s-quiz'); await sheet('[data-act="k-look"][data-v="b"]').click(); await sheet('[data-act="k-save"]').click(); await n(4); await make('s-quiz'); await sheet('[data-act="k-save"]').click(); await said(/Satu kuis/); await alone();
  // One picture from slide 5 into slide 6; moved apart, both are whole again.
  await make('s-cut'); await sheet('[data-act="k-pic"]').click(); await page.waitForSelector('[data-act="p-one"]'); await sheet('[data-act="p-one"]').first().click(); await page.waitForTimeout(500); await sheet('[data-act="k-save"]').click(); await n(5);
  await make('s-cut'); await sheet('[data-act="k-save"]').click(); await n(6);
  await sheet('.pics [data-act="pic"]').nth(4).click(); await page.waitForTimeout(300); await shot('A5-sambung'); await sheet('[data-act="bn-span"]').click(); await said(/menyambung ke slide 6/); await page.waitForTimeout(400); await sheet('.pics').scrollIntoViewIfNeeded(); await shot('A6-tersambung');
  let p = await post(); assert.deepEqual(p.media.map(m => m.tpl), ['s-move', 's-result', 's-quiz', 's-quiz', 's-cut', 's-cut']); assert.deepEqual(p.media.map(m => (m.span || {}).side || ''), ['', '', '', '', 'r', 'l']);
  const a = await design(p.media[4]), b = await design(p.media[5]), pair = [(await D.ask(D.tok, 'kontenMediaGet', p.media[4].id)).data, (await D.ask(D.tok, 'kontenMediaGet', p.media[5].id)).data]; assert.deepEqual([a.pic, a.px, a.py, a.zoom], [b.pic, b.px, b.py, b.zoom]); assert.equal(a.span.key, b.span.key);
  const mv = await design(p.media[0]), rs = await design(p.media[1]); assert.ok(mv.move.v && mv.word.w === 'squat'); assert.equal(rs.ok, true);
  await sheet('.pics [data-act="pic"]').nth(4).click(); await sheet('[data-act="pic-edit"]').click(); await page.waitForSelector('#k-zoom'); await sheet('#k-zoom').fill('1.3'); await sheet('[data-act="k-save"]').click(); await page.waitForTimeout(600); await idle(); await page.waitForTimeout(1500);
  p = await post(); const both = [await design(p.media[4]), await design(p.media[5])]; assert.ok(both[0].zoom > 1.2); assert.equal(both[0].zoom, both[1].zoom, 'the other half follows'); assert.ok(both[1].span);
  await sheet('.pics [data-act="pic"]').nth(5).click(); await sheet('[data-act="pic-left"]').click(); await said(/sambungan dilepas/); for (let i = 0; i < 40 && (await post()).media.some(m => m.span); i++) await page.waitForTimeout(500); await alone(); await idle(); p = await post(); assert.deepEqual(p.media.map(m => m.span), [null, null, null, null, null, null], 'let go after the move');
  await sheet('.pics [data-act="pic"]').nth(0).click(); await sheet('[data-act="pic-edit"]').click(); await page.waitForSelector('#bn-word'); assert.equal(await sheet('#bn-word').inputValue(), 'squat'); await sheet('[data-kf="title"]').fill('Turun pelan'); assert.equal(await sheet('#bn-word').inputValue(), ''); await sheet('[data-act="k-save"]').click(); await page.waitForTimeout(1200); await idle(); p = await post(); assert.equal((await design(p.media[0])).word, undefined, 'the mark goes with its word');
  await sheet('.foot [data-act="close"]').click(); await idle(); return pair;
}
module.exports = { audit, bentuk };
if (require.main === module) {
  if (!process.env.XNK_PG_URL) { console.error('Set XNK_PG_URL (a local Postgres).'); process.exit(1); }
  run().catch((e) => { console.error(e); process.exit(1); });
}
