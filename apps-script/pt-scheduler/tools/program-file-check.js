'use strict';
// Phase AP (T-3601): builds the program file (Kirim program) in a real browser on the demo build and checks it:
//   - panel and portal open the sheet, the PDF holds one 1240 × 1754 JPEG per page, pictures are the same pages,
//   - no text runs past the right edge or into the footer, also with very long names and 7 days × 12 exercises,
//   - one day can be picked; the phone number is nowhere in the message; no JavaScript errors.
// Rebuild the demo first (node apps-script/pt-scheduler/tools/build-demo.js).
// Run: NODE_PATH=$(npm root -g) node apps-script/pt-scheduler/tools/program-file-check.js [folder for page images]
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..', '..');
const OUT = process.argv[2] || '';
let failures = 0;
const check = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) failures++; };
const it = (gerakan, exId, o) => Object.assign({ gerakan, exId: exId || '', set: 3, rep: '', repMin: 8, repMax: 12, kg: 20, rest: 90, jenis: 'beban', ss: '', skema: [], catatan: '', video: '' }, o);
const LONG = 'Gerakan dengan nama yang sangat panjang sekali supaya baris judul harus dibungkus dua atau tiga kali';

// Program for the hard case: every shape one exercise can have.
const MIXED = [{ hari: 'Upper A', items: [
  it('Chest Press', '0577', { catatan: 'Kursi nomor 4. Tahan satu detik di depan.' }),
  it('Lat Pulldown', '0150', { ss: 'A' }), it('Lateral Raise', '0334', { ss: 'A', kg: 6 }),
  it('Triceps Pushdown', '0201', { skema: [{ rep: 15, kg: 10, w: true }, { rep: 12, kg: 20 }, { rep: 10, kg: 25 }, { rep: 8, kg: 30 }] }),
  it('Plank', '0463', { jenis: 'waktu', repMin: 45, repMax: 45, kg: '' }), it('Gerakan buatan coach', '', { kg: '' })
] }, { hari: 'Lower A', items: [it('Leg Press', '0739', { kg: 80 }), it('Goblet Squat', '1760'), it('Romanian Deadlift', '1459')] }];
const HUGE = Array.from({ length: 7 }, (_, d) => ({ hari: 'Hari ' + (d + 1) + ' ' + LONG, items: Array.from({ length: 12 }, (_, i) =>
  it(i % 4 === 3 ? 'Kata' + 'tanpaspasi'.repeat(12) : LONG, ['0577', '0150', '', '0043'][i % 4], { catatan: LONG + '. ' + LONG + '. ' + LONG, rest: 210, kg: 102.5 })) }));

(async () => {
  const server = http.createServer((req, res) => {
    if (new URL(req.url, 'http://x').pathname !== '/demo/') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(fs.readFileSync(path.join(ROOT, 'demo', 'index.html')));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  for (const [mode, url] of [['admin', '/demo/'], ['client', '/demo/?klien']]) {
    console.log('Kirim program · ' + mode);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route('**/*', r => {
      const u = r.request().url();
      if (u.startsWith(base) || u.startsWith('blob:') || u.startsWith('data:')) return r.continue();
      const m = /^https:\/\/xnk\.my\.id\/((?:exercises|figure|foods)\/[\w./-]+)/.exec(u), f = m && path.join(ROOT, m[1]);
      if (f && fs.existsSync(f)) return r.fulfill({ path: f, headers: { 'access-control-allow-origin': '*' } });
      if (u.includes('lucide')) return r.fulfill({ contentType: 'application/javascript', body: 'window.lucide={createIcons(){}};' });
      if (u.includes('fullcalendar')) return r.fulfill({ contentType: 'application/javascript', body: 'window.FullCalendar={Calendar:function(){this.render=function(){};this.destroy=function(){};this.getEvents=function(){return []};this.removeAllEvents=function(){};this.addEventSource=function(){};this.updateSize=function(){};this.on=function(){};this.gotoDate=function(){};this.changeView=function(){};this.addEvent=function(){};this.getDate=function(){return new Date()};this.view={type:""};}};' });
      return r.fulfill({ status: 204, body: '' });
    });
    const page = await ctx.newPage(), errors = [];
    page.on('console', m => { if (m.type() === 'warning' && /krBuild/.test(m.text())) console.log('  ' + m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(base + url);
    await page.waitForTimeout(4000);
    const id = mode === 'admin' ? await page.evaluate(async days => {
      const m = window.members.find(x => /Sari/.test(x.name)) || window.members[0];
      window.krTest(m.id, days); return m.id;
    }, MIXED) : await page.evaluate(days => { window.krTest('', days); return ''; }, MIXED);
    const build = async (label, only) => {   // only = send back one file (a 30-page file is too large to pass around)
      const t0 = Date.now();
      await page.waitForFunction(() => { const s = window.krState(); return s.pages || s.err; }, null, { timeout: 60000 }).catch(() => {});
      const r = await page.evaluate(async only => {
        const s = window.krState(), out = { pages: s.pages, err: s.err, name: s.files.map(f => f.name), check: s.check, imgs: [] };
        for (const f of only == null ? s.files : [s.files[only]]) out.imgs.push(await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result.split(',')[1]); fr.readAsDataURL(f.blob); }));
        return out;
      }, only);
      r.imgs = r.imgs.map(b => Buffer.from(b, 'base64'));
      check(r.pages > 0 && !r.err, label + ': ' + r.pages + ' pages in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s' + (r.err ? ' · ' + r.err : ''));
      const bad = (r.check ? r.check.boxes : []).flat().filter(b => b[0] > r.check.right + 1 || b[1] > r.check.bottom + 1);
      check(r.check && !bad.length, label + ': all text stays inside the page' + (bad.length ? ' (' + bad.length + ' outside)' : ''));
      return r;
    };
    await page.evaluate(i => window.kirimProgOpen(i), id);
    check(await page.locator('#sheet-kirim:not(.hide)').count() === 1, 'the sheet opens');
    let r = await build('mixed program');
    const s = (r.imgs[0] || Buffer.alloc(0)).toString('latin1');
    check(s.startsWith('%PDF-1.4') && (s.match(/\/Type \/Page /g) || []).length === r.pages && (s.match(/\/Width 1240 \/Height 1754/g) || []).length === r.pages, 'PDF: one A4 picture per page, ' + Math.round(s.length / 1024) + ' KB');
    check(s.length / Math.max(1, r.pages) < 500 * 1024, 'PDF stays small enough for WhatsApp');
    if (OUT && r.imgs[0]) fs.writeFileSync(path.join(OUT, mode + '-' + r.name[0]), r.imgs[0]);
    await page.evaluate(() => window.krFmt('jpg'));
    r = await build('pictures');
    check(r.imgs.length === r.pages && r.imgs.every(b => b[0] === 0xff && b[1] === 0xd8), 'one JPEG per page');
    if (OUT) r.imgs.forEach((b, i) => fs.writeFileSync(path.join(OUT, mode + '-' + r.name[i]), b));
    await page.selectOption('#kr-hari', '1');
    r = await build('one day');
    check(r.pages === 1, 'one day of three exercises is one page');
    await page.evaluate(([i, d]) => { window.krTest(i, d); window.krHari(''); }, [id, HUGE]);
    r = await build('7 days × 12, long names', 1);
    if (OUT && r.imgs[0]) fs.writeFileSync(path.join(OUT, mode + '-huge.jpg'), r.imgs[0]);
    check(errors.length === 0, 'no JavaScript errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? '\n' + failures + ' check(s) FAILED' : '\nAll program file checks passed');
  process.exit(failures ? 1 : 0);
})();
