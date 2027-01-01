'use strict';
// Pictures of today's app for XNK Konten (T-4052): opens the demo (real app, sample people, tools/build-demo.js) at phone size and
// takes the screens of konten/layar.js. Runs in xnkcoach.yml at every publish, so the Content Manager never shows an old app.
//   NODE_PATH=$(npm root -g) node apps-script/platform/tools/layar-shot.js <dist/xnkcoach-konten/layar> [--demo demo/index.html] [--only key,key] [--keep https://konten.xnkcoach.id/layar/]
// A screen that cannot be taken keeps the picture that is live (--keep); nothing else stops, and the exit code says how many are missing.
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..', '..', '..');
const LAYAR = require('../konten/layar.js');

const nav = v => `window.navigate('${v}')`, tab = t => `window.cpTab('${t}')`;
const SARI = "window.members.find(x=>x.name.startsWith('Sari')).id", OPEN = "[...document.querySelectorAll('#client-list [onclick]')].find(e=>e.textContent.includes('Sari')).click()";
const sari = (q, ...js) => [q, nav('clients'), OPEN, ...js];
// key: [query of the demo, then every step, one second apart]. A step that throws counts as a screen that was not taken.
const JOBS = {
  'c-dashboard': ['?keuangan', nav('dashboard')], 'c-atur-dashboard': ['?keuangan', nav('dashboard'), 'window.dashOpen()'],
  'c-klien': ['?', nav('clients')], 'c-jadwal': ['?keuangan', nav('calendar')], 'c-coach': ['?', nav('coaches')],
  'c-keuangan': ['?keuangan', nav('finance')], 'c-tagihan': ['?keuangan', nav('finance'), "window.finTab('bills')"], 'c-laporan': ['?keuangan', nav('finance'), "window.finTab('report')"],
  'c-halaman-klien': sari('?kabar'), 'c-progres': sari('?', tab('progres')), 'c-latihan': sari('?', tab('latihan')), 'c-gizi': sari('?', tab('gizi')), 'c-data': sari('?awal', tab('data')),
  'c-program': sari('?', `window.openProgramEditor(${SARI})`), 'c-laporan-awal': sari('?awal', `window.awalOpen(${SARI})`),
  'c-poster': ['?', nav('coaches'), 'window.posterOpen()'], 'c-jam': ['?', nav('coaches'), 'window.openHoursPage()'], 'c-pengaturan': ['?kabar', nav('settings')],
  'k-hari-ini': ['?klien&kabar', nav('public-dashboard')], 'k-pesan': ['?klien&kabar', nav('public-dashboard'), "window.kabarBuka('sesi',window.schedules.filter(s=>new Date(s.start)>new Date()).sort((a,b)=>new Date(a.start)-new Date(b.start))[0].id)"],
  'k-jadwal': ['?klien', nav('calendar')], 'k-latihan': ['?klien', nav('public-program')], 'k-makan': ['?klien', nav('public-food')], 'k-rencana': ['?klien', nav('public-plan')],
  'k-progres': ['?klien', nav('public-progress')], 'k-saya': ['?klien', nav('public-more')], 'k-paket': ['?klien&keuangan', nav('public-pack')], 'k-invoice': ['?klien&keuangan', nav('public-pack'), "window.fdOpen('client',window.myBills[0].id)"],
  'k-pilih-paket': ['?klien', nav('public-pack'), 'window.openRenewSheet()'], 'k-coach': ['?klien', nav('public-coaches')], 'k-konsul': ['?klien&dietisien', nav('calendar'), "window.kgOpen('','')"],
  'g-dashboard': ['?dietisienlogin', nav('dashboard')], 'g-jadwal': ['?dietisienlogin', nav('gizi-jadwal')], 'g-klien': ['?dietisienlogin', nav('clients')], 'g-klien-gizi': sari('?dietisienlogin'),
  'g-menu': ['?dietisienlogin', nav('gizi-menu')], 'g-profil': ['?dietisienlogin', nav('gizi-me')],
};
/** Wednesday nearest the 20th of this month, 09:10 in Jakarta: a full month behind it, so money, charts and the week are never empty. */
function clock(now) { const d = new Date(now), a = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 20, 2, 10)), off = (3 - a.getUTCDay() + 7) % 7; return new Date(a.getTime() + (off > 3 ? off - 7 : off) * 864e5); }

async function shoot(out, o) {
  const { chromium } = require('playwright');
  const html = fs.readFileSync(o.demo), libs = o.libs || [], q = Object.keys(JOBS).filter(k => !o.only || o.only.includes(k)), done = {}, bad = [];
  fs.mkdirSync(out, { recursive: true });
  const sv = http.createServer((a, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(html); });
  await new Promise(r => sv.listen(0, '127.0.0.1', r));
  const at = 'http://127.0.0.1:' + sv.address().port + '/demo/', b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 900 / 390, isMobile: true, hasTouch: true, timezoneId: 'Asia/Jakarta', locale: 'id-ID' });
  await c.clock.install({ time: clock(Date.now()) });
  await c.route('**/*', r => {
    const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') return r.continue();
    for (const [re, f] of libs) if (re.test(u.href)) return r.fulfill({ path: f });
    if (u.hostname === 'xnk.my.id') { const f = path.join(ROOT, path.normalize(u.pathname)); return fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ path: f, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 204, body: '' }); }
    return /^(unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com)$/.test(u.hostname) && !o.libs ? r.continue() : r.fulfill({ status: 204, body: '' });
  });
  const one = async k => {
    const p = await c.newPage();
    try {
      await p.goto(at + JOBS[k][0]);
      await p.waitForFunction(() => window.navigate && ((window.members || []).length || window.publicLoggedMember), null, { timeout: 30000 });
      await p.waitForTimeout(2200);
      await p.evaluate(() => { [...document.body.children].forEach(e => { if (/^DEMO/.test((e.textContent || '').trim())) e.style.display = 'none'; }); const d = document.getElementById('sheet-badge'); if (d && !d.classList.contains('hide')) window.closeModal(); });
      await p.waitForTimeout(900);
      for (const js of JOBS[k].slice(1)) { await p.evaluate(js); await p.waitForTimeout(1000); }
      await p.waitForTimeout(2200);
      const spot = await p.evaluate(t => {
        document.querySelectorAll('.toast,#toast').forEach(e => { e.style.display = 'none'; });
        if (!t) return null;
        const l = [...document.querySelectorAll('button,a,[role=button],[onclick]')].filter(e => (e.textContent || '').includes(t)).map(e => [e, e.getBoundingClientRect()]).filter(([e, r]) => { const x = r.x + r.width / 2, y = r.y + r.height / 2, h = r.width > 20 && y > 0 && y < innerHeight && document.elementFromPoint(x, y); return h && (e.contains(h) || h.contains(e)); }).sort((a, z) => a[1].width * a[1].height - z[1].width * z[1].height)[0];
        return l ? [Math.round((l[1].x + l[1].width / 2) / innerWidth * 100), Math.round((l[1].y + l[1].height / 2) / innerHeight * 100)] : null;
      }, LAYAR.LIST.find(x => x.key === k).spot);
      const big = await p.screenshot({ type: 'jpeg', quality: 86 });
      const small = await p.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); const e = document.createElement('canvas'); e.width = 300; e.height = Math.round(300 * i.height / i.width); const g = e.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, e.width, e.height); return e.toDataURL('image/jpeg', .8); }, 'data:image/jpeg;base64,' + big.toString('base64'));
      fs.writeFileSync(path.join(out, k + '.jpg'), big); fs.writeFileSync(path.join(out, k + '-s.jpg'), Buffer.from(small.split(',')[1], 'base64'));
      done[k] = spot;
    } catch (e) { bad.push(k); console.log(k + ': ' + String(e).slice(0, 200)); }
    await p.close();
  };
  await Promise.all([0, 1, 2, 3].map(async () => { let k; while ((k = q.shift())) await one(k); }));
  await b.close(); sv.close();
  if (o.keep && bad.length) {
    const old = await fetch(o.keep + 'index.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
    for (const k of bad.slice()) try {
      const two = await Promise.all([k + '.jpg', k + '-s.jpg'].map(async n => { const r = await fetch(o.keep + n); if (!r.ok || !/jpeg/.test(r.headers.get('content-type') || '')) throw new Error(n); return [n, Buffer.from(await r.arrayBuffer())]; }));
      two.forEach(([n, x]) => fs.writeFileSync(path.join(out, n), x)); done[k] = old && old.spot && old.spot[k] || null; bad.splice(bad.indexOf(k), 1); console.log(k + ': kept the live picture');
    } catch (e) { /* stays missing */ }
  }
  const keys = Object.keys(done).sort(), h = crypto.createHash('sha256'); keys.forEach(k => h.update(fs.readFileSync(path.join(out, k + '.jpg'))));
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ v: h.digest('hex').slice(0, 10), keys, spot: Object.fromEntries(keys.filter(k => done[k]).map(k => [k, done[k]])) }) + '\n');
  return bad;
}
module.exports = { JOBS, clock, shoot };
if (require.main === module) {
  const a = process.argv.slice(2), arg = n => { const i = a.indexOf('--' + n); return i < 0 ? '' : a.splice(i, 2)[1]; }, demo = arg('demo') || path.join(ROOT, 'demo', 'index.html'), only = arg('only'), keep = arg('keep'), lib = arg('libs');
  const nm = lib && path.join(lib, 'node_modules');   // --libs: a folder with the npm packages, for a computer that cannot reach the CDNs
  shoot(path.resolve(a[0]), { demo, keep, only: only && only.split(','), libs: nm ? [[/lucide/, nm + '/lucide/dist/umd/lucide.min.js'], [/fullcalendar/, nm + '/fullcalendar/index.global.min.js'], [/cropper.min.js/, nm + '/cropperjs/dist/cropper.min.js'], [/cropper.min.css/, nm + '/cropperjs/dist/cropper.min.css']] : null })
    .then(bad => { console.log('layar: ' + (bad.length ? 'missing ' + bad.join(', ') : 'all taken')); process.exit(bad.length ? 1 : 0); }, e => { console.error(e); process.exit(1); });
}
