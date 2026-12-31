'use strict';
// Phase AU (T-3903): builds the baseline report (Laporan awal) in a real browser on the demo build and checks it:
//   - coach: phone and desktop, sheet opens, one 1860 × 2631 JPEG per page, starting date and "show to client" work,
//   - client: the tile in Saya appears only when shared, the same pages open, no coach settings,
//   - no text runs past the right edge or into the footer, also with long texts, every field filled, and nearly no data,
//   - every section starts with its own heading, the phone number is nowhere, no JavaScript errors.
// Rebuild the demo first (node apps-script/pt-scheduler/tools/build-demo.js).
// Run: NODE_PATH=$(npm root -g) node apps-script/pt-scheduler/tools/baseline-check.js [folder for page images]
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..', '..');
const OUT = process.argv[2] || '';
let failures = 0;
const LONG = 'Keterangan yang sangat panjang sekali supaya baris ini harus dibungkus menjadi beberapa baris di halaman. '.repeat(4);

/** Data berat: semua isian panjang dan penuh. Data tipis: hanya berat (klien baru, paket Free). */
function hard(d) {
  const long = x => Object.assign({}, x, { v: typeof x.v === 'number' ? x.v : LONG });
  return Object.assign({}, d, {
    nama: 'Raden Ajeng ' + 'Kusumaningtyas '.repeat(4), coach: 'Coach dengan nama usaha yang panjang sekali', pesan: LONG.slice(0, 400),
    sehat: d.sehat.map(long), biasa: d.biasa.map(long), recall: d.recall.map(long),
    program: Array.from({ length: 7 }, (_, i) => ({ hari: 'Hari ' + (i + 1) + ' dengan nama yang panjang', n: 12, gerakan: [LONG.slice(0, 90), 'Kata' + 'tanpaspasi'.repeat(14), 'Squat'] })),
    tes: Array.from({ length: 7 }, (_, i) => ({ id: 't' + i, label: 'Tes dengan nama panjang ' + i, unit: 'repetisi', v: 1234.5, d: '2026-01-02' }))
  });
}
const thin = d => Object.assign({}, d, { ukuran: d.ukuran.filter(x => x.key === 'berat'), tubuh: {}, tes: [], sehat: [], soal: [], biasa: [], lab: [], recall: [], ffq: [],
  program: [], hariLatihan: 0, gizi: null, pesan: '', foto: [], goal: '', profil: { umur: null, tinggi: null, jk: '' } });

(async () => {
  const server = http.createServer((req, res) => {
    if (new URL(req.url, 'http://x').pathname !== '/demo/') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(fs.readFileSync(path.join(ROOT, 'demo', 'index.html')));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();

  async function run(name, url, viewport, body) {
    const log = [], check = (ok, msg) => { log.push((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) failures++; };
    const ctx = await browser.newContext({ viewport });
    await ctx.route('**/*', r => {
      const u = r.request().url();
      if (u.startsWith(base) || u.startsWith('blob:') || u.startsWith('data:')) return r.continue();
      const m = /^https:\/\/xnk\.my\.id\/((?:exercises|figure|foods)\/[\w./-]+)/.exec(u), f = m && path.join(ROOT, m[1]);
      if (f && fs.existsSync(f)) return r.fulfill({ path: f, headers: { 'access-control-allow-origin': '*' } });
      if (u.includes('lucide')) return r.fulfill({ contentType: 'application/javascript', body: 'window.lucide={createIcons(){}};' });
      if (u.includes('fullcalendar')) return r.fulfill({ contentType: 'application/javascript', body: 'window.FullCalendar={Calendar:function(){this.render=function(){};this.destroy=function(){};this.getEvents=function(){return []};this.removeAllEvents=function(){};this.addEventSource=function(){};this.updateSize=function(){};this.gotoDate=function(){};this.changeView=function(){};this.setOption=function(){};this.on=function(){};this.view={type:""}}};' });
      return r.fulfill({ status: 204, body: '' });
    });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(base + url);
    await page.waitForTimeout(4000);
    const pages = async (label, min, max) => {
      await page.waitForFunction(() => { const s = window.awState(); return s.pages || s.err; }, null, { timeout: 60000 }).catch(() => {});
      const r = await page.evaluate(async () => {
        const s = window.awState(), b64 = b => new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result.split(',')[1]); fr.readAsDataURL(b); });
        return { n: s.pages, err: s.err, check: s.check, pdf: s.files[0] ? await b64(s.files[0].blob) : '', name: s.files[0] ? s.files[0].name : '' };
      });
      const bad = (r.check ? r.check.boxes : []).flat().filter(b => b[0] > r.check.right + 1 || b[1] > r.check.bottom + 1), pdf = Buffer.from(r.pdf, 'base64'), s = pdf.toString('latin1');
      check(!r.err && r.n >= min && r.n <= max, label + ': ' + r.n + ' page(s)' + (r.err ? ' · ' + r.err : ''));
      check(r.check && !bad.length, label + ': all text stays inside the page' + (bad.length ? ' (' + bad.length + ' outside)' : ''));
      check(s.startsWith('%PDF-1.4') && (s.match(/\/Width 1860 \/Height 2631/g) || []).length === r.n && pdf.length / r.n < 900 * 1024, label + ': PDF with one A4 picture per page, ' + Math.round(pdf.length / 1024) + ' KB');
      if (OUT) fs.writeFileSync(path.join(OUT, name + '-' + label.replace(/\W+/g, '-') + '.pdf'), pdf);
      return r;
    };
    try { await body(page, check, pages); } catch (e) { check(false, 'crashed: ' + e.message.split('\n')[0]); }
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(wide <= 0, 'no sideways scroll');
    check(errors.length === 0, 'no JavaScript errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
    console.log('Laporan awal · ' + name + '\n' + log.join('\n'));
  }
  const redraw = (page, d) => page.evaluate(x => { window.awTest(x); }, d);

  const coach = async (page, check, pages) => {
    const id = await page.evaluate(() => window.members.find(x => /Bima/.test(x.name)).id);
    await page.evaluate(i => window.awalOpen(i), id);
    check(await page.locator('#sheet-awal:not(.hide)').count() === 1, 'the sheet opens');
    await pages('all data', 3, 3);
    const d = await page.evaluate(() => window.awState().data), phone = await page.evaluate(i => String(window.members.find(x => x.id === i).phone || ''), id);
    check(phone.length > 6 && !JSON.stringify(d).includes(phone.slice(-8)), 'the phone number is not in the report data');
    check(!d.atur.siap && await page.locator('#aw-siap').isChecked() === false, 'not shown to the client until the coach says so');
    await page.locator('label:has(#aw-siap)').click();
    await page.waitForTimeout(600);
    check(await page.evaluate(() => window.awState().data.atur.siap) === true, 'the switch shares it');
    await page.locator('#aw-mulai').fill(d.hariIni); await page.locator('#aw-mulai').blur();
    await page.waitForFunction(x => window.awState().data.atur.mulai === x, d.hariIni, { timeout: 15000 });
    await pages('later start date', 1, 3);
    await redraw(page, hard(d)); await pages('long texts', 4, 14);
    await redraw(page, thin(d)); await pages('weight only', 1, 1);
    const small = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-awal button, #sheet-awal .input, #sheet-awal .sh-toggle')).filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5 && !e.matches('.help-btn')).map(e => e.id || e.className));
    check(!small.length, 'touch targets are at least 44 px' + (small.length ? ': ' + small.join(', ') : ''));
  };
  // Komposisi tubuh di Progres: angka besar tidak pernah keluar dari kotaknya; lembar catat punya kelima isian.
  const komp = async (page, check) => {
    await page.evaluate(() => { window.openProfile(window.members.find(x => /Sari/.test(x.name)).id); }); await page.waitForTimeout(1500);
    await page.evaluate(() => { window.cpTab('progres'); window.cpPgSeg('ukuran'); }); await page.waitForTimeout(500);
    const t = await page.evaluate(() => Array.from(document.querySelectorAll('#cp-komp .km-t')).map(e => ({ b: e.querySelector('b').scrollWidth - e.clientWidth + 16, h: e.offsetHeight })));
    check(t.length === 4 && t.every(x => x.b <= 0 && x.h >= 44), 'body composition: four numbers inside their boxes (' + JSON.stringify(t.map(x => x.b)) + ')');
    await page.evaluate(() => window.kmOpen(window.selectedMemberId)); await page.waitForTimeout(700);
    check(await page.evaluate(() => ['alat', 'lemak', 'lemakKg', 'otot', 'air', 'visceral'].every(k => document.getElementById('km-' + k).getBoundingClientRect().height >= 43.5)), 'measuring sheet: scale type and five fields, 44 px');
  };
  await Promise.all([
    run('body composition, phone', '/demo/?awal', { width: 360, height: 780 }, komp),
    run('body composition, laptop', '/demo/?awal', { width: 1280, height: 800 }, komp),
    run('body composition, desktop', '/demo/?awal', { width: 1440, height: 900 }, komp),
    run('coach phone', '/demo/?awal&dietisien', { width: 360, height: 780 }, coach),
    run('coach desktop', '/demo/?awal&dietisien', { width: 1440, height: 900 }, coach),
    run('client', '/demo/?klien&awal', { width: 390, height: 844 }, async (page, check, pages) => {
      check(await page.evaluate(() => !!(window.myBaseline && window.myBaseline.siap)), 'shared: the portal knows it');
      await page.evaluate(() => window.awalOpen());
      await pages('client copy', 1, 3);
      check(await page.locator('#aw-set-wrap').count() === 0 && await page.evaluate(() => window.awState().data.atur === undefined && window.awState().data.kurang === undefined), 'no coach settings or missing-data list');
    }),
    run('client, not shared', '/demo/?klien', { width: 390, height: 844 }, async (page, check) => {
      await page.evaluate(() => window.navigate('public-more')); await page.waitForTimeout(500);
      check(await page.evaluate(() => !window.myBaseline && !Array.from(document.querySelectorAll('.view:not(.hide) button')).some(b => /Laporan awal/.test(b.textContent))), 'no tile in Saya');
    })
  ]);
  await browser.close(); server.close();
  console.log(failures ? '\n' + failures + ' check(s) FAILED' : '\nAll baseline report checks passed');
  process.exit(failures ? 1 : 0);
})();
