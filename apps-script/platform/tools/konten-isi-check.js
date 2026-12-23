'use strict';
// XNK Konten, tab Aplikasi (T-3554), in a real browser: tips, exercise fixes, templates; draft, preview, publish, take back,
// earlier version, no signal, helper. Same look rules as konten-check.js (its audit), three sizes, light and dark.
//   XNK_PG_URL=postgres://… node apps-script/platform/tools/konten-isi-check.js [outDir]      (DPR=2 for screenshots to show)
// The clip conversion itself (MediaRecorder with H.264) is faked here: this Chromium has no H.264 encoder.
const path = require('path');
const fs = require('fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start } = require('./konten-dev.js');
const { audit } = require('./konten-check.js');
const OUT = path.resolve(process.argv[2] || 'dist/konten-isi-shots');
const LIB = path.join(__dirname, '..', '..', '..', 'exercises');
const TYPE = { '.json': 'application/json', '.mp4': 'video/mp4', '.jpg': 'image/jpeg' };

/** Stands in for the browser's own encoder: a clip with the boxes the server looks for. */
function fakeRecorder() {
  window.MediaRecorder = function (st, o) { this.o = o; };
  window.MediaRecorder.isTypeSupported = () => true;
  window.MediaRecorder.prototype.start = function () {};
  window.MediaRecorder.prototype.stop = function () { const t = '\0\0\0\x18ftypisom\0\0\0\0isomavc1' + 'x'.repeat(4000), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); this.ondataavailable({ data: new Blob([b]) }); this.onstop(); };
}

async function run() {
  fs.mkdirSync(OUT, { recursive: true });
  const problems = [], browser = await chromium.launch();
  const SIZES = [{ n: 'hp', w: 390, h: 844 }, { n: 'setengah', w: 716, h: 767 }, { n: 'laptop', w: 1366, h: 768 }];
  const one = async (dev, scheme, port) => {
    const D = await start(port), tag = dev.n + '-' + (scheme === 'dark' ? 'gelap' : 'terang'), phone = dev.w < 900;
    const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, colorScheme: scheme, deviceScaleFactor: Number(process.env.DPR || 1), hasTouch: phone, locale: 'id-ID', timezoneId: 'Asia/Jakarta', reducedMotion: 'reduce' });
    const page = await ctx.newPage(), calls = []; page.setDefaultTimeout(12000);
    await page.addInitScript(fakeRecorder);
    page.on('pageerror', e => problems.push(tag + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|502/.test(m.text())) problems.push(tag + ' console: ' + m.text()); });
    page.on('request', r => { if (r.method() === 'POST') try { calls.push(JSON.parse(r.postData()).fn); } catch (e) { /* not ours */ } });
    await page.route('https://xnk.my.id/exercises/**', r => { const f = path.join(LIB, new URL(r.request().url()).pathname.replace('/exercises/', '')); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: TYPE[path.extname(f)], headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404 }); });
    const shot = async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, tag + '-' + n + '.png') }); for (const p of await page.evaluate(audit)) problems.push(tag + ' ' + n + ': ' + p); };
    const tap = s => page.locator(s).filter({ visible: true }).first().click(), sheet = (s, o) => page.locator('#layers > .sheet').last().locator(s, o), toast = re => page.waitForFunction(r => new RegExp(r).test(document.getElementById('toast').textContent), re.source);
    const tapTab = t => phone && t === 'set' ? tap('#gear') : tap('[data-tab="' + t + '"]'), gone = () => page.waitForSelector('#layers .sheet', { state: 'detached' });
    const list = async () => (await D.ask(D.tok, 'kontenAppList')).items, find = async (kind, ref) => (await list()).filter(x => x.kind === kind && x.ref === ref)[0];
    const row = t => page.locator('#view [data-act="ap-open"]', { hasText: t }).first();
    try {
      await page.goto(D.url); await page.fill('#pin', '123456'); await tap('#login-go'); await page.waitForSelector('.next-t');
      assert.deepEqual(calls.filter(f => /App/.test(f)), [], 'nothing of this tab is asked for before it opens');
      await shot('00-beranda'); await tapTab('app'); await row('Protein cukup').waitFor(); await shot('01-tips');

      // A tip: nutrition needs a source; the preview follows the audience; publishing shows it once more.
      await tap('#view [data-act="ap-new"]'); await sheet('[data-af="judul"]').fill('Air putih sebelum makan'); await sheet('[data-af="isi"]').fill('Segelas air putih sebelum makan membantu lebih cepat kenyang.');
      await sheet('[data-af="kategori"]').selectOption('Gizi'); await sheet('[data-act="ap-pub"]').click(); await toast(/sumber/i); assert.equal(await page.locator('#layers > .sheet').count(), 1);
      await sheet('[data-act="help"]').click(); await sheet('[data-af="sumber"]').fill('Dennis dkk., Obesity, 2010 (uji acak)'); await sheet('[data-af="untuk"]').selectOption('klien'); await shot('02-tips-ubah');
      assert.match(await sheet('#ap-prev').textContent(), /Dari XNK/); await sheet('[data-act="ap-see"][data-v="coach"]').click(); assert.match(await sheet('#ap-prev').textContent(), /Coach tidak melihat/);
      await sheet('[data-act="ap-pub"]').click(); await sheet('[data-act="ap-pub-go"]').waitFor(); assert.match(await sheet('.ap-who').textContent(), /12 coach/); await shot('03-terbitkan'); await sheet('[data-act="ap-pub-go"]').click(); await toast(/Terbit untuk 12/); await gone();
      let it = (await list()).filter(x => x.draft.judul === 'Air putih sebelum makan')[0]; assert.equal(it.live, true); assert.equal(it.draft.untuk, 'klien');
      // Edit it: the live one stays until published again; then back to the earlier version; then taken back.
      await row('Air putih').click(); await sheet('[data-af="judul"]').fill('Air putih dulu'); await sheet('.foot [data-act="close"]').click(); await gone(); await page.locator('#view .row', { hasText: 'Air putih dulu' }).locator('.tag', { hasText: 'Ada draf' }).waitFor();
      await row('Air putih dulu').click(); await sheet('[data-act="ap-pub"]').click(); await sheet('[data-act="ap-pub-go"]').click(); await gone();
      await row('Air putih dulu').click(); await sheet('[data-act="ap-revert"]').waitFor(); await sheet('[data-act="ap-revert"]').scrollIntoViewIfNeeded(); await shot('04-tips-terbit'); await sheet('[data-act="ap-revert"]').click(); await toast(/Ketuk lagi/); await sheet('[data-act="ap-revert"]').click(); await toast(/terbit lagi/); await gone();
      await row('Air putih sebelum makan').click(); await sheet('[data-act="ap-pull"]').click(); await sheet('[data-act="ap-pull"]').click(); await toast(/Ditarik/); await gone();
      it = (await list()).filter(x => x.id === it.id)[0]; assert.equal(it.live, false); assert.equal(it.draft.judul, 'Air putih sebelum makan');
      // No signal: the draft waits on this device.
      D.st.down = true; await row('Cara catat').click(); await sheet('[data-af="isi"]').fill('Ditulis tanpa sinyal'); await sheet('.foot [data-act="close"]').click(); await gone(); assert.match(await page.evaluate(() => localStorage.getItem('xnkkonten:app') || ''), /tanpa sinyal/);
      D.st.down = false; await page.reload(); await page.waitForSelector('.next-t'); await tapTab('app'); await page.waitForFunction(() => !localStorage.getItem('xnkkonten:app')); assert.ok((await list()).some(x => x.draft.isi === 'Ditulis tanpa sinyal'));

      // An exercise: found by any words, new name and steps, hidden, a clip.
      await tap('[data-act="ap-kind"][data-v="gerakan"]'); await row('Barbell Bench Press').waitFor(); await shot('05-gerakan');
      await tap('#view [data-act="ap-new"]'); await sheet('#a-find').fill('goblet squat'); await shot('06-cari'); await sheet('[data-act="ap-pick"]').first().click(); await sheet('#a-n').waitFor(); await page.waitForFunction(() => document.getElementById('a-c').placeholder.length > 10);
      const name = await sheet('#a-n').getAttribute('placeholder'); await sheet('#a-n').fill('Goblet Squat Test'); await page.waitForTimeout(400); await shot('07-gerakan-ubah');
      await sheet('.sw').click(); await sheet('.foot [data-act="close"]').click(); await gone(); await row('Goblet Squat Test').waitFor(); assert.match(await row('Goblet Squat Test').textContent(), /Nama, disembunyikan/); assert.notEqual(name, '');
      await row('Barbell Bench Press').click(); await sheet('#a-file').setInputFiles(path.join(LIB, 'media', '0025.mp4'));
      const said = await page.waitForFunction(() => /siap|tidak bisa/.test(document.getElementById('toast').textContent) && document.getElementById('toast').textContent, null, { timeout: 25000 }).then(h => h.jsonValue());
      if (/siap/.test(said)) { await sheet('[data-act="ap-video-x"]').waitFor(); assert.match(await sheet('.ap-vid').getAttribute('src'), /xnk-public/); } else console.log(tag + ': clip not played by this browser (' + said + ')');
      await sheet('.foot [data-act="close"]').click(); await gone();

      // A template: the built-in ones, edited, previewed as the engine gives it, hidden, a new one.
      await tap('[data-act="ap-kind"][data-v="template"]'); await page.waitForFunction(() => document.querySelectorAll('#view [data-act="ap-open"]').length >= 30); await shot('08-template');
      const first = await page.locator('#view [data-act="ap-open"]').first().getAttribute('data-k'); await page.locator('#view [data-act="ap-open"]').first().click(); await sheet('.ap-day').first().waitFor(); await shot('09-template-ubah');
      const n0 = await sheet('.ap-day').first().locator('.ap-it').count(); await sheet('[data-act="ap-add"]').first().click(); await sheet('#a-find').fill('hammer curl'); await sheet('[data-act="ap-pick"]').first().click(); await page.waitForFunction(n => document.querySelectorAll('.ap-day')[0].querySelectorAll('.ap-it').length === n, n0 + 1);
      await sheet('[data-act="ap-it"]').first().click(); await shot('10-gerakan-menu'); await sheet('[data-act="ap-down"]').click(); await page.waitForFunction(() => document.querySelectorAll('#layers > .sheet').length === 1);
      await sheet('[data-set="0.0"]').selectOption('4'); if (phone) await sheet('[data-act="ap-look"]').click(); await page.waitForFunction(() => /4 × .*Hammer Curl/i.test((document.getElementById('a-look') || {}).textContent || '')); await shot('11-template-pratinjau');
      const eqs = await sheet('#a-eq option:not([hidden])').evaluateAll(o => o.map(x => x.value)); if (eqs.length > 1) { await sheet('#a-eq').selectOption(eqs[1]); await sheet('.ap-pd').first().waitFor(); }
      if (phone) { await page.keyboard.press('Escape'); await page.waitForFunction(() => document.querySelectorAll('#layers > .sheet').length === 1); } await sheet('.foot [data-act="close"]').click(); await gone();
      const t = await (async () => { for (let i = 0; i < 30; i++) { const x = await find('template', first); if (x) return x; await page.waitForTimeout(100); } })(); assert.equal(t.live, false); assert.equal(t.draft.d[0][1].length, n0 + 1);
      await page.locator('#view [data-k="' + first + '"]').click(); await sheet('[data-act="ap-pub"]').click(); await sheet(phone ? '.ap-pd' : '.ap-who').first().waitFor(); await shot('12-template-terbitkan'); await sheet('[data-act="ap-pub-go"]').click(); await toast(/Terbit/); await gone();
      await page.locator('#view [data-act="ap-open"]').nth(3).click(); await sheet('[data-act="ap-off"]').scrollIntoViewIfNeeded(); await sheet('[data-act="ap-off"]').click(); await sheet('.empty', { hasText: 'disembunyikan' }).waitFor(); await sheet('.foot [data-act="close"]').click(); await gone(); assert.match(await page.locator('#view').textContent(), /Disembunyikan/);
      await tap('#view [data-act="ap-new"]'); await sheet('[data-af="title"]').fill('XNK Test Plan'); await sheet('[data-act="ap-add"]').click(); await sheet('#a-find').fill('leg press'); await sheet('[data-act="ap-pick"]').first().click(); await page.waitForFunction(() => document.querySelectorAll('.ap-it').length === 1); await sheet('[data-act="ap-day"]').click(); await shot('13-template-baru'); await sheet('.foot [data-act="close"]').click(); await gone();
      // A draft can be deleted; two taps.
      await row('XNK Test Plan').click(); await sheet('[data-act="ap-del"]').waitFor(); await sheet('[data-act="ap-del"]').click(); await sheet('[data-act="ap-del"]').click(); await toast(/Draf dihapus/); await gone(); assert.ok(!(await list()).some(x => x.draft.title === 'XNK Test Plan'));

      // Helper: writes and previews, never publishes. The gear keeps Setelan reachable on a phone.
      await tapTab('set'); await tap('[data-act="logout"]'); await page.fill('#pin', '654321'); await tap('#login-go'); await page.waitForSelector('.next-t'); await tapTab('app'); await row('Protein cukup').click();
      assert.equal(await sheet('[data-act="ap-pub"], [data-act="ap-pull"], [data-act="ap-revert"], [data-act="ap-del"]').count(), 0); await sheet('.foot [data-act="close"]').click(); await gone();
    } catch (e) { problems.push(tag + ': ' + (e.stack || e).toString().split('\n').filter((l, i) => i < 4 || /isi-check/.test(l)).slice(0, 7).join(' | ')); await page.screenshot({ path: path.join(OUT, tag + '-GAGAL.png') }).catch(() => {}); }
    await ctx.close(); await D.stop();
  };
  const jobs = SIZES.flatMap(d => ['light', 'dark'].map(c => [d, c])).filter(j => !process.env.ONLY || process.env.ONLY === j[0].n + '-' + j[1]).map((j, i) => () => one(j[0], j[1], 8892 + i));
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
  await browser.close();
  if (problems.length) { console.error([...new Set(problems)].join('\n')); process.exitCode = 1; } else console.log('konten-isi-check: ok, shots in ' + path.relative(process.cwd(), OUT));
}
if (!process.env.XNK_PG_URL) { console.error('Set XNK_PG_URL (a local Postgres).'); process.exit(1); }
run().catch((e) => { console.error(e); process.exit(1); });
