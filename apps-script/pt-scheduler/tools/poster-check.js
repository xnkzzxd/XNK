'use strict';
// Fase AG (T-2706): draws every coach poster in a real browser (the demo build, panel) and checks it:
//   - every type × size (9:16, 4:5) × design (6) draws with the longest names; the content ends inside its box, above
//     the footer, and the footer ends inside the 72 px page margin,
//   - T-3505: free slots by day, week and a full month (also the month after a year end), a 45-minute coach, hiding by
//     hand, ranges, large text, photo and logo, and "Kembali ke awal",
//   - on xnk.my.id the bottom corner strip stays empty (the small "Didukung" mark is Library only) and the brand is XNK,
//     and the owner also gets the "XNK Coach" type,
//   - the editor opens on a phone and on a desktop, every tool pane renders, and Bagikan is enabled.
// Rebuild the demo first (node apps-script/pt-scheduler/tools/build-demo.js).
// Run: NODE_PATH=$(npm root -g) node apps-script/pt-scheduler/tools/poster-check.js [outDir for PNGs]
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..', '..');
const OUT = process.argv[2] || '';
let failures = 0;
const check = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) failures++; };

(async () => {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname !== '/demo/') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(path.join(ROOT, 'demo', 'index.html')));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  for (const vp of [{ name: 'phone', width: 390, height: 844 }, { name: 'desktop', width: 1440, height: 900 }]) {
    console.log('Poster · ' + vp.name);
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
    await ctx.route('**/*', r => {
      const u = r.request().url();
      if (u.startsWith(base)) return r.continue();
      if (process.env.POSTER_FONTS && /fonts\.(googleapis|gstatic)\.com/.test(u)) return r.continue();   // screenshots with the real fonts
      if (u.includes('lucide')) return r.fulfill({ contentType: 'application/javascript', body: 'window.lucide={createIcons(){},icons:{},createElement(){return document.createElementNS("http://www.w3.org/2000/svg","svg")}};' });
      if (u.includes('fullcalendar')) return r.fulfill({ contentType: 'application/javascript', body: 'window.FullCalendar={Calendar:function(){this.render=function(){};this.destroy=function(){};this.getEvents=function(){return []};this.removeAllEvents=function(){};this.addEventSource=function(){};this.changeView=function(){};this.gotoDate=function(){};this.updateSize=function(){};}};' });
      if (u.includes('cropper.min.js')) return r.fulfill({ contentType: 'application/javascript', body: 'window.Cropper=function(){};' });
      return r.fulfill({ status: 204, body: '' });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(base + '/demo/');
    await page.waitForTimeout(4000);
    await page.evaluate(() => window.posterOpen());
    await page.waitForFunction(() => { const b = document.getElementById('po-go'); return b && !b.disabled; }, null, { timeout: 20000 }).catch(() => {});
    check(await page.locator('#sheet-poster:not(.hide)').count() === 1, 'the poster editor opens');
    check(await page.locator('#po-go:not([disabled])').count() === 1, 'data loaded, Bagikan is enabled');
    await page.waitForFunction(() => { const im = document.getElementById('po-img'); return im && im.naturalWidth > 0; }, null, { timeout: 10000 }).catch(() => {});
    check(await page.evaluate(() => document.getElementById('po-img').naturalWidth === 1080), 'the preview is a 1080 px wide PNG');
    for (const tool of ['jenis', 'isi', 'teks', 'gaya', 'ukuran']) {
      await page.click('.sh-tool[data-tool="' + tool + '"]');
      await page.waitForTimeout(80);
      const ok = await page.evaluate(t => !!document.querySelector('#po-body .sh-pane[data-pane="' + t + '"]'), tool);
      check(ok, 'tool pane "' + tool + '" renders');
      if (vp.name === 'phone') await page.click('.sh-tool[data-tool="' + tool + '"]');
    }
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check(scroll, 'no sideways scroll');
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, 'editor-' + vp.name + '.png') }); }
    if (vp.name === 'phone') {
      const types = await page.evaluate(() => window.posterCheck.types());
      check(types.includes('xnk') && types.includes('rating') && types.length === 8, 'owner on xnk.my.id: 8 types including XNK Coach and Rating (' + types.join(', ') + ')');
      check(await page.evaluate(() => window.posterCheck.brand()) === 'XNK', 'brand on xnk.my.id is XNK');
      // kisah klien: give the first client consent through the demo server, then load the story
      const sid = await page.evaluate(() => (window.members[0] || {}).id);
      await page.evaluate(async id => { window.posterCheck.setStory({ first: 'Sari', weeks: 12, sessions: 24, prs: 5, berat: { from: 72, to: 67.4, change: -4.6 }, pinggang: { from: 84, to: 78, change: -6 }, lift: { gerakan: 'Leg Press (Machine)', from: 60, to: 95 } }); }, sid);
      await page.evaluate(() => { const d = window.posterCheck.data(); d.testimonials = [{ name: 'Sari W.', stars: 5, text: 'Latihannya terarah dan coach selalu menjelaskan alasan tiap gerakan. Dalam tiga bulan berat turun dan punggung tidak pegal lagi.', date: '2026-11-20' }]; d.rating = { count: 23, min: 3, avg: 4.8, dist: [19, 3, 1, 0, 0], aspects: null, recent: [{ key: 'sesi:1', name: 'Sari W.', stars: 5, text: 'Latihannya terarah dan coach selalu menjelaskan alasan tiap gerakan. Dalam tiga bulan berat turun dan punggung tidak pegal lagi.', date: '2026-11-20', src: 'sesi' }] }; });
      const draw = async (type, size, style, label) => {
        const r = await page.evaluate(a => window.posterCheck.draw(a[0], a[1], a[2]), [type, size, style]);
        const H = size === 'story' ? 1920 : 1350;
        const inBox = r.box.y + r.box.h <= r.foot.y && r.end <= r.box.y + r.box.h + 1 && r.foot.y + r.foot.h <= H - 72 + 1 && r.H === H;
        const corner = style === 'foto' || await page.evaluate(async a => {
          const im = new Image(); im.src = a.url; await im.decode();
          const c = document.createElement('canvas'); c.width = 1080; c.height = a.H; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
          // the strip below the footer holds only the (gradient) background: every pixel equals the bottom pixel of its column
          const d = g.getImageData(0, a.H - 48, 1080, 48).data, bg = g.getImageData(0, a.H - 1, 1080, 1).data;
          for (let i = 0; i < d.length; i += 4) { const x = (i / 4) % 1080; if (Math.abs(d[i] - bg[x * 4]) > 6 || Math.abs(d[i + 1] - bg[x * 4 + 1]) > 6 || Math.abs(d[i + 2] - bg[x * 4 + 2]) > 6) return false; }
          return true;
        }, { url: r.url, H: H });
        check(inBox && corner, label || type + ' · ' + size + ' · ' + style + ': layout inside the margins, empty corner strip');
        if (OUT) fs.writeFileSync(path.join(OUT, (label || type + '-' + size + '-' + style).replace(/[^a-z0-9]+/gi, '-') + '.png'), Buffer.from(r.url.split(',')[1], 'base64'));
      };
      // longest names on every type
      await page.evaluate(() => {
        const d = window.posterCheck.data();
        d.coach = Object.assign({}, d.coach, { name: 'Muhammad Rizky Ramadhan Kusumawardhana', headline: 'Pelatih pribadi bersertifikat untuk kekuatan, postur, dan penurunan berat badan jangka panjang', location: 'Fitness Hub Sudirman, Jakarta Pusat, lantai 3 sebelah lift timur' });
        d.packages.forEach(p => { p.nama = 'Paket Transformasi Tubuh Premium Tiga Bulan ' + p.nama; });
      });
      for (const type of types) for (const size of ['story', 'portrait']) for (const style of ['gelap', 'terang', 'garis', 'blok', 'warna', 'foto']) {
        await page.evaluate(a => window.posterCheck.opts(a[0], { place: true }), [type]);
        await draw(type, size, style);
      }
      // T-3505: slot periods
      const slot = async (label) => { await page.waitForFunction(() => window.posterCheck.slotReady(), null, { timeout: 10000 }); for (const size of ['story', 'portrait']) await draw('slot', size, 'terang', 'slot ' + label + ' · ' + size); };
      const set = (g, v) => page.evaluate(a => window.posterCheck.set(a[0], a[1]), [g, v]);
      const state = () => page.evaluate(() => window.posterCheck.slotState());
      await set('type', 'slot');
      await set('mode', 'bulan'); await set('move', '1');
      await slot('next month');
      const month = await state();
      check(month.rows.length === 7 && /^Slot kosong \S+ \d{4}$/.test(month.title), 'month poster: 7 weekday rows, title "' + month.title + '"');
      await page.evaluate(() => window.posterCheck.opts('slot', { big: true, place: true }));
      await slot('next month large text');
      await page.evaluate(() => window.posterCheck.opts('slot', { big: false }));
      await set('hide', month.rows[0].key); await set('hide', month.rows[1].key + ' ' + month.rows[1].items[0].t);
      const hid = await state();
      check(hid.rows.length === 6 && hid.rows[0].items.length === month.rows[1].items.length - 1, 'a day and an hour can be hidden by hand');
      await set('mode', 'hari');
      await page.waitForFunction(() => window.posterCheck.slotState().dates.length === 1, null, { timeout: 10000 });
      await slot('one day');
      const first = (await state()).dates[0], base = new Date(first + 'T00:00:00Z');
      for (let i = 1; i <= 3; i++) await set('day', new Date(base.getTime() + i * 86400000).toISOString().slice(0, 10));
      check((await state()).dates.length === 3, 'at most 3 dates');
      await slot('three days');
      check(await page.evaluate(() => window.posterCheck.ranges([{ t: '08:00' }, { t: '08:45' }, { t: '09:30' }, { t: '16:00' }], { dur: 45, gap: 0 }).join(' ')) === '08.00–10.15 16.00', 'ranges end when the last session ends');
      // a full month for a 45-minute coach, today = 31 December (next month is in the next year)
      await page.evaluate(() => {
        const d = window.posterCheck.data(), t = [];
        for (let m = 6 * 60; m + 45 <= 22 * 60; m += 45) t.push(('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2));
        const days = [];
        for (let i = 0; i < 7; i++) { const iso = new Date(Date.parse('2026-12-31T00:00:00Z') + i * 86400000).toISOString().slice(0, 10); days.push({ date: iso, dow: new Date(iso + 'T00:00:00Z').getUTCDay(), closed: false, times: t }); }
        window.posterCheck.setData(Object.assign({}, d, { today: '2026-12-31', last: '2027-03-31', sesi: { dur: 45, gap: 0 }, slots: days }));
      });
      await set('mode', 'minggu');
      check((await state()).title === 'Slot kosong minggu ini', 'week across the year end');
      await slot('45 minute full week');
      await page.evaluate(() => window.posterCheck.set('type', 'slot'));
      await set('mode', 'bulan');
      check((await state()).title.indexOf('2026') !== -1 || (await state()).title.indexOf('2027') !== -1, 'month title has the year');
    }
    if (vp.name === 'desktop') {
      // photo and logo from the device stay on the device; reset brings the type back to its defaults
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
      const sent = []; page.on('request', r => { if (r.method() === 'POST') sent.push(r.url()); });
      await page.click('.sh-tool[data-tool="gaya"]');
      await page.click('.po-design:has-text("Foto")');
      let chooser = page.waitForEvent('filechooser');
      await page.click('#po-body button:has-text("Pilih dari HP")');
      await (await chooser).setFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png });
      await page.waitForTimeout(400);
      check(await page.locator('#po-body .po-range').count() === 3, 'a device photo can be zoomed and moved');
      chooser = page.waitForEvent('filechooser');
      await page.click('#po-body button:has-text("Logo saya")');
      await (await chooser).setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
      await page.waitForTimeout(400);
      check(await page.evaluate(() => !!localStorage.getItem('xnk_poster_photo') && !!localStorage.getItem('xnk_poster_logo')), 'photo and logo are kept on the device');
      check(sent.length === 0, 'nothing is uploaded');
      await page.click('.sh-reset');
      await page.waitForTimeout(300);
      check(await page.locator('.po-design.active:has-text("Gelap")').count() === 1, '"Kembali ke awal" resets the design');
      const small = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-poster .po-opt, #sheet-poster .po-sw, #sheet-poster .po-design')).filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).length);
      check(small === 0, 'controls are at least 44 px high');
    }
    check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(failures ? failures + ' check(s) failed' : 'all poster checks passed');
  process.exit(failures ? 1 : 0);
})();
