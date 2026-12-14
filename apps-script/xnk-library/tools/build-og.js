'use strict';
// Share images (Open Graph, 1200 × 630) for xnkcoach.id: the front page, sign-up, the city pages and each coach page.
// Brand: black and white only, Anton for English words and numbers, Inter for Indonesian text, flat ends, corners ≤ 4 px,
// one 50° cut per image (docs/brand/README.md). Fonts are the OFL files in tools/og/ (never served by the site).
//
// build-xnkcoach.js writes every page with its image address and copies the plain fallback (og/xnkcoach.jpg) to each
// coach and city path, so the site is complete without a browser. Then, with Playwright:
//   node apps-script/xnk-library/tools/build-og.js <site dir>          render og-jobs.json from the built site
//   node apps-script/xnk-library/tools/build-og.js --static            render the committed images (front, sign-up)
// A failed render keeps the fallback; it never fails the site build.
const fs = require('fs');
const path = require('path');

const OG_DIR = path.join(__dirname, 'og');
const STATIC_OUT = path.join(__dirname, '..', '..', 'platform', 'site', 'og');
const SHOT = path.join(__dirname, '..', 'hub-site', 'img');
const LOGO = 'M630 2L774 2L475 365L280 128L425 128L476 190ZM1 128L145 128L670 768L526 768L474 706L319 895L176 895L403 619L337 536L145 768L1 768L263 449ZM806 130L947 130L687 448L947 768L806 768L543 448Z';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const b64 = f => fs.readFileSync(f).toString('base64');

function css() {
  return `@font-face{font-family:Anton;src:url(data:font/woff2;base64,${b64(path.join(OG_DIR, 'anton.woff2'))}) format('woff2')}
@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${b64(path.join(OG_DIR, 'inter.woff2'))}) format('woff2')}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1200px;height:630px;overflow:hidden;background:#0B0B0B;color:#F4F4F2;font-family:Inter,sans-serif;-webkit-font-smoothing:antialiased}
.og{position:relative;width:1200px;height:630px}
.l{position:absolute;left:72px;top:64px;bottom:60px;width:var(--lw,620px);display:flex;flex-direction:column}
.brand{display:flex;align-items:center;gap:16px;font-weight:900;font-size:20px;letter-spacing:.3em}
.brand svg{width:34px;height:32px}
.kick{margin-top:auto;font-weight:700;font-size:20px;letter-spacing:.18em;text-transform:uppercase;color:#9A9A95}
h1{font-weight:800;font-size:68px;line-height:1.02;letter-spacing:-.02em;margin-top:18px}
.big{font-family:Anton,sans-serif;font-weight:400;text-transform:uppercase;line-height:.92;letter-spacing:.005em;margin-top:16px}
.sub{font-weight:500;font-size:26px;line-height:1.3;color:#C9C9C4;margin-top:20px}
.facts{display:flex;gap:44px;margin-top:34px;padding-top:26px;border-top:1px solid #2A2A28}
.facts b{display:block;font-family:Anton,sans-serif;font-weight:400;font-size:54px;line-height:1}
.facts span{display:block;font-weight:500;font-size:19px;color:#9A9A95;margin-top:8px}
.url{margin-top:28px;font-weight:500;font-size:22px;color:#9A9A95}
.r{position:absolute;top:0;right:0;bottom:0;width:var(--rw,430px);background:#FAFAF9;color:#0B0B0B;
  clip-path:polygon(var(--cut,264px) 0,100% 0,100% 100%,0 100%)}
.shot{position:absolute;top:58px;right:64px;width:300px;border-radius:4px;box-shadow:0 0 0 1px #DADAD5}
.mono{color:#0B0B0B;position:absolute;right:56px;bottom:52px;left:var(--cut,264px);display:flex;flex-direction:column;align-items:flex-end;text-align:right}
.mono .n{font-family:Anton,sans-serif;font-size:var(--nf,260px);line-height:.85;text-transform:uppercase}
.mono .t{font-weight:700;font-size:22px;letter-spacing:.18em;text-transform:uppercase;color:#555551;margin-top:18px}
.mono img{width:200px;height:200px;object-fit:contain;border-radius:4px}
.ph{position:absolute;inset:0;background-size:cover;background-position:center 22%;filter:grayscale(1) contrast(1.1)}
.r.has-ph{background:#161616}
.tag{position:absolute;right:40px;bottom:36px;padding:10px 14px;background:#0B0B0B;color:#F4F4F2;border-radius:4px;font-weight:700;font-size:17px;letter-spacing:.18em;text-transform:uppercase}`;
}

const mark = '<svg viewBox="0 0 948 895" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="' + LOGO + '"/></svg>';

// Anton size so a name fits the left column on two lines at most.
function fitName(name, max, width) {
  const n = String(name).length || 1;
  return Math.max(64, Math.min(max, Math.floor(width / (n * 0.46))));
}

/** HTML for one image. spec.kind: home | signup | city | cities | coach. */
function ogHtml(spec) {
  const s = spec || {};
  let left = '', right = '', vars = '';
  const brand = `<div class="brand">${mark}<span>XNK COACH</span></div>`;
  if (s.kind === 'home') {
    left = `<div class="kick">Aplikasi personal trainer</div><h1>Anda melatih.<br>Sisanya beres.</h1>` +
      '<div class="facts"><div><b>FREE</b><span>3 klien</span></div><div><b>99K</b><span>Starter / bulan</span></div><div><b>14</b><span>hari Pro gratis</span></div></div>' +
      `<div class="url">${esc(s.host || 'xnkcoach.id')}</div>`;
    right = `<div class="r"></div><img class="shot" src="data:image/jpeg;base64,${b64(path.join(SHOT, 'klien-hari-ini.jpg'))}" alt="">`;
    vars = '--lw:640px;--rw:520px;--cut:150px';
  } else if (s.kind === 'signup') {
    left = '<div class="kick">Untuk personal trainer</div><h1>Daftar sebagai coach.</h1>' +
      '<div class="sub">Dua menit, tanpa kartu.<br>Lalu Free, 3 klien.</div>' +
      `<div class="url">${esc(s.host || 'xnkcoach.id')}/daftar</div>`;
    right = '<div class="r"></div><div class="mono"><div class="n">14</div><div class="t">Hari Pro gratis</div></div>';
    vars = '--lw:600px;--rw:520px;--cut:190px;--nf:300px';
  } else if (s.kind === 'city' || s.kind === 'cities') {
    const city = s.kind === 'city' ? s.city : 'per kota';
    left = '<div class="kick">Cari coach</div>' +
      `<div class="big" style="font-size:96px">Personal trainer</div>` +
      `<h1 style="font-size:60px;margin-top:14px">${esc(city)}</h1>` +
      `<div class="url">${esc(s.url)}</div>`;
    right = `<div class="r"></div><div class="mono"><div class="n">${esc(String(s.count))}</div><div class="t">${s.kind === 'city' ? 'Coach' : 'Kota'}</div></div>`;
    vars = '--lw:680px;--rw:440px;--cut:200px;--nf:280px';
  } else {
    // coach page: the name is the hero (Anton, it is a name, not a sentence), the place under it.
    const nf = fitName(s.name, s.photo ? 130 : 150, s.photo ? 560 : 640);
    left = `<div class="kick">Personal trainer${s.city ? ' · ' + esc(s.city) : ''}</div>` +
      `<div class="big" style="font-size:${nf}px">${esc(s.name)}</div>` +
      (s.place ? `<div class="sub">${esc(s.place)}</div>` : '') +
      '<div class="sub" style="color:#9A9A95;font-size:22px;margin-top:10px">Paket, harga, jam kosong, daftar online.</div>' +
      `<div class="url">${esc(s.url)}</div>`;
    if (s.photo) {
      // The coach's own profile photo (getCoaches, fetched at build): full height on the right, black and white.
      right = `<div class="r has-ph"><div class="ph" style="background-image:url('data:${s.photo.type};base64,${s.photo.body.toString('base64')}')"></div></div>` +
        `<div class="tag">${esc(s.slogan || 'Made to move')}</div>`;
      vars = '--lw:640px;--rw:520px;--cut:170px';
    } else {
      const logo = s.logo ? `<img src="data:${s.logo.type};base64,${s.logo.body.toString('base64')}" alt="">` : `<div class="n">${esc(s.initial || '?')}</div>`;
      right = `<div class="r"></div><div class="mono">${logo}<div class="t">${esc(s.slogan || 'Made to move')}</div></div>`;
      vars = '--lw:680px;--rw:420px;--cut:190px;--nf:260px';
    }
  }
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>${css()}</style></head><body><div class="og" style="${vars}">` +
    right + `<div class="l">${brand}${left}</div></div></body></html>`;
}

// Profile photo hosts the coach pages already show (Drive / Google, or the engine's public storage for moved coaches).
const PHOTO_RE = /^https:\/\/(drive\.google\.com|[a-z0-9-]+\.googleusercontent\.com|[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/)[^\s"'<>]*$/;
const PHOTO_MAX = 6 * 1024 * 1024;
const PHOTO_MIN = 400;   // shortest side in px; the photo fills 520 × 630

/** The one coach's profile photo from their backend ({type, body}) or null. Same rule as the coach page: one coach only. */
async function coachPhoto(exec, fetchFn) {
  const f = fetchFn || fetch;
  try {
    const r = await f(exec, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ fn: 'getCoaches', args: [] }), redirect: 'follow', signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    const cs = Array.isArray(j) ? j : Array.isArray(j && j.data) ? j.data : [];
    const u = cs.length === 1 ? String(cs[0].photo || '') : '';
    if (!PHOTO_RE.test(u)) return null;
    const p = await f(u, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
    const type = String(p.headers.get('content-type') || '').split(';')[0].trim();
    if (!p.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return null;
    const body = Buffer.from(await p.arrayBuffer());
    return body.length && body.length <= PHOTO_MAX ? { type, body } : null;
  } catch (e) { return null; }
}

/** Renders [{ spec, out }] to JPEG files. Needs Playwright (NODE_PATH or a global install). */
async function render(jobs) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    for (const j of jobs) {
      if (j.spec.photo) {
        // A photo too small (or not an image the browser reads) would look blurry: use the letter or logo instead.
        const w = await page.evaluate(src => new Promise(ok => { const i = new Image(); i.onload = () => ok(Math.min(i.naturalWidth, i.naturalHeight)); i.onerror = () => ok(0); i.src = src; }),
          `data:${j.spec.photo.type};base64,${j.spec.photo.body.toString('base64')}`);
        if (w < PHOTO_MIN) j.spec = Object.assign({}, j.spec, { photo: null });
      }
      await page.setContent(ogHtml(j.spec), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      fs.mkdirSync(path.dirname(j.out), { recursive: true });
      await page.screenshot({ path: j.out, type: 'jpeg', quality: 88 });
    }
  } finally { await browser.close(); }
}

const STATIC_JOBS = [
  { spec: { kind: 'home' }, out: path.join(STATIC_OUT, 'xnkcoach.jpg') },
  { spec: { kind: 'signup' }, out: path.join(STATIC_OUT, 'daftar.jpg') },
];

module.exports = { ogHtml, render, fitName, coachPhoto, PHOTO_RE, STATIC_JOBS, STATIC_OUT };

if (require.main === module) {
  const arg = process.argv[2];
  (async () => {
    if (arg === '--static') { await render(STATIC_JOBS); console.log('og: ' + STATIC_JOBS.length + ' gambar tetap'); return; }
    if (!arg) { console.error('pakai: build-og.js <site dir> | --static'); process.exit(1); }
    const site = path.resolve(arg), list = path.join(site, 'og-jobs.json');
    const jobs = [];
    for (const j of JSON.parse(fs.readFileSync(list, 'utf8'))) {
      const spec = Object.assign({}, j.spec);
      if (spec.logo) spec.logo = { type: spec.logo.type, body: fs.readFileSync(path.join(site, spec.logo.file)) };
      if (spec.exec) { spec.photo = await coachPhoto(spec.exec); delete spec.exec; console.log('og: ' + j.out + (spec.photo ? ' dengan foto' : ' tanpa foto')); }
      jobs.push({ spec, out: path.join(site, j.out) });
    }
    fs.rmSync(list);
    try { await render(jobs); console.log('og: ' + jobs.length + ' gambar'); } catch (e) {
      // The fallback images are already in place; a missing browser must not stop the site.
      console.log('og: gambar per halaman dilewati (' + e.message.split('\n')[0] + ')');
    }
  })();
}
