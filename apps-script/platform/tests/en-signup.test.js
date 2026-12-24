'use strict';
// Phase AM Wave 6 (T-3406): English sign-up — xnkcoach.id/en/signup/ and lang 'en' in adapters/signup.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../adapters/signup.js');
const C = require('../adapters/countries.js');
const { createEngine } = require('../adapters/engine.js');
const { createMemoryStore } = require('../adapters/memory-store.js');
const { gsSource } = require('../tools/gs-source.js');
const { libSource } = require('../tools/build-worker.js');
const EN = require('../tools/build-en-site.js');
const SIG = require('../tools/build-signup.js');

const ROOT = path.resolve(__dirname, '..', '..');
const FORM = { name: 'Coach Sam', wa: '07911 123456', email: 'Sam@Example.com', slug: 'coach-sam', place: 'Iron Gym', city: 'London',
  pin: '482913', agree: true, turnstile: 'ok', lang: 'en', country: 'GB' };

test('countries: the dial codes are the same as Lokal.gs PHONE_DIAL', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pt-scheduler', 'src', 'Lokal.gs'), 'utf8');
  const list = /var PHONE_DIAL = \(function \(\) \{\n  var o = \{\};\n  '([^']*)'/.exec(src)[1];
  const o = {};
  list.split(',').forEach(x => { const p = x.split(':'); o[p[0]] = p[1]; });
  assert.deepEqual(C.DIAL, o);
});

test('numbers: local numbers of the chosen country, + for any other; Indonesian sign-ups unchanged', () => {
  assert.equal(S.waIntl('07911 123456', 'GB'), '+447911123456');
  assert.equal(S.waIntl('(415) 555-0100', 'US'), '+14155550100');
  assert.equal(S.waIntl('+61 412 345 678', 'GB'), '+61412345678');
  assert.equal(S.waIntl('0061 412 345 678', 'GB'), '+61412345678');
  assert.equal(S.waIntl('0812 3456 7890', 'ID'), '6281234567890');
  assert.equal(S.waIntl('123', 'GB'), '');
  assert.equal(S.waIntl('07911 123456', ''), '');
  assert.equal(S.waNorm('0812 3456 7890'), '6281234567890');
  const id = S.clean(Object.assign({}, FORM, { lang: undefined, country: undefined, wa: '0812 3456 7890' }));
  assert.equal(id.lang, undefined);
  assert.equal(id.wa, '6281234567890');
});

test('clean + props: an English account in US dollars, English panel', () => {
  const f = S.clean(FORM);
  assert.deepEqual([f.lang, f.country, f.currency, f.wa], ['en', 'GB', 'USD', '+447911123456']);
  assert.throws(() => S.clean(Object.assign({}, FORM, { country: 'XX' })), /negara/);
  const p = S.tenantProps(f, { now: Date.parse('2026-12-24T03:00:00Z') });
  assert.equal(p.COACH_LANG, 'en');
  assert.equal(p.COACH_COUNTRY, 'GB');
  assert.equal(p.COACH_CURRENCY, 'USD');
  assert.equal(p.PANEL_URL, 'https://coach.xnkcoach.id/coach-sam/en/');
  assert.equal(p.COACH_TZ, undefined, 'the panel sets the zone from the device');
  const q = S.tenantProps(S.clean(Object.assign({}, FORM, { lang: undefined, country: undefined, wa: '0812 3456 7890' })), { now: Date.now() });
  for (const k of ['COACH_LANG', 'COACH_COUNTRY', 'COACH_CURRENCY']) assert.equal(q[k], undefined, k);
});

test('every message the sign-up can show has an English line', () => {
  const src = fs.readFileSync(path.join(ROOT, 'platform', 'adapters', 'signup.js'), 'utf8');
  const msgs = new Set([...src.matchAll(/err\('([^']+)'/g)].map(m => m[1]).filter(m => !/ $/.test(m)));
  for (const m of src.matchAll(/return '([^']+)';/g)) if (/[A-Z][a-z]/.test(m[1])) msgs.add(m[1]);
  for (const m of msgs) {
    if (['Isi nama coach.', 'Email coach tidak valid.'].includes(m)) continue;   // HQ's direct account (owner only, Indonesian)
    assert.notEqual(S.enMsg(m), m, 'no English for: ' + m);
  }
  assert.equal(S.enMsg('Kode salah. Sisa 3 kali.'), 'Wrong code. 3 tries left.');
  assert.equal(S.enMsg('Kode sudah dikirim 5 kali. Isi formulir lagi nanti.'), 'The code was sent 5 times. Fill in the form again later.');
});

test('end to end: English code email, English links, account ready mail', async () => {
  const store = createMemoryStore();
  const engine = createEngine(gsSource(), { store, variants: { lib: async () => libSource().gs } });
  const mails = [];
  const su = S.createSignup({ db: S.memoryDb(), store, engine, now: () => Date.parse('2026-12-24T03:00:00Z'), open: true, vapidPublic: 'BPUB',
    turnstile: async t => t === 'ok', sendMail: async m => { mails.push(m); } });
  const s = await su.start(FORM, '1.1.1.1');
  assert.match(mails[0].subject, /^XNK Coach sign-up code: \d{6}$/);
  assert.match(mails[0].text, /^Hi Coach Sam,/);
  assert.match(mails[0].text, /https:\/\/xnkcoach\.id\/en\/signup\/\?k=/);
  const r = await su.verify({ id: s.id, code: /(\d{6})$/.exec(mails[0].subject)[1] });
  assert.equal(r.panel, 'https://coach.xnkcoach.id/coach-sam/en/');
  assert.equal(r.klien, 'https://app.xnkcoach.id/coach-sam/klien/en/');
  const t = await store.load('coach-sam');
  assert.equal(t.props.COACH_LANG, 'en');
  const m = S.readyMail(t.props, r);
  assert.equal(m.subject, 'Your XNK Coach account is ready');
  assert.match(m.text, /coach-sam\/en\//);
  assert.equal(S.readyMail({ BRAND_NAME: 'Budi' }, r).subject, 'Akun XNK Coach Anda siap');
});

test('the English sign-up page: English, a country list, every call in English', () => {
  const id = SIG.signupFiles({}).files['daftar/index.html'];
  const r = EN.enSignup(id);
  assert.deepEqual(r.missing, []);
  const h = r.html;
  assert.ok(h.includes('<html lang="en">'));
  assert.ok(h.includes('<link rel="canonical" href="https://xnkcoach.id/en/signup/">'));
  assert.ok(h.includes('<select id="f-country"'));
  assert.ok(h.includes('<option value="GB" data-dial="44">United Kingdom</option>'));
  assert.ok(h.includes("JSON.stringify(Object.assign({ lang: 'en' }, body))"));
  assert.ok(h.includes('href="/en/terms/"') && h.includes('href="/en/privacy/"'));
  assert.ok(!h.includes('href="/syarat/"') && !h.includes('href="/daftar/"'));
  const visible = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<select[\s\S]*?<\/select>/g, '').replace(/<[^>]+>/g, ' ');
  for (const w of [' dan ', 'opsional', 'Daftar', 'Kirim', 'Lanjut', 'Kembali']) assert.ok(!visible.includes(w), 'Indonesian left: ' + w);
  const js = /<script>([\s\S]*?)<\/script>\s*<\/body>/.exec(h)[1];
  assert.doesNotThrow(() => new Function(js));
  // The Indonesian page is untouched by all this.
  assert.ok(!id.includes('f-country'));
});

test('build-app: an English sign-up gets the English copies of its panel and portal', () => {
  const os = require('os');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'su-')), 'signups.json');
  fs.writeFileSync(f, JSON.stringify({ coaches: [{ slug: 'coach-sam', build: 'lib', brand: 'Coach Sam', lang: 'en' }, { slug: 'budi-fit', build: 'lib', brand: 'Budi' }] }));
  const list = require('../tools/build-app.js').readCoaches(undefined, f);
  assert.equal(list.find(c => c.slug === 'coach-sam').lang, 'en');
  assert.equal(list.find(c => c.slug === 'budi-fit').lang, undefined);
});

test('a real Turnstile site key (CI) is not reported as missing English text', () => {
  const id = SIG.signupFiles({ sitekey: '0x4AAAAAAGtDqY4KSdXl2Gab' }).files['daftar/index.html'];
  const r = EN.enSignup(id);
  assert.deepEqual(r.missing, []);
  assert.ok(r.html.includes('0x4AAAAAAGtDqY4KSdXl2Gab'));
});

test('the English sign-up page has an English meta description', () => {
  const O = 'https://xnkcoach.id';
  const seo = SIG.signupFiles({}).files['daftar/index.html'].replace('</head>', `<meta property="og:locale" content="id_ID">\n<meta property="og:url" content="${O}/daftar/">\n<meta property="og:image:alt" content="Daftar XNK Coach: Pro 14 hari gratis">\n` +
    `<script type="application/ld+json">{"@type":"WebPage","url":"${O}/daftar/","name":"Daftar sebagai coach","inLanguage":"id"}</script>\n` +
    `<script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":[{"name":"Beranda","item":"${O}/"},{"name":"Daftar sebagai coach","item":"${O}/daftar/"}]}</script>\n</head>`);
  const r = EN.enSignup(seo);
  assert.ok(!/daftar\/"|Beranda|Daftar sebagai|id_ID|hari gratis/.test(r.html.replace(/<link rel="alternate" hreflang="id"[^>]*>/, '')), 'Indonesian share data left');
  const m = r.html.match(/<meta name="description" content="([^"]*)"/);
  assert.ok(m && /^Create your XNK Coach account/.test(m[1]), m && m[1]);
  assert.ok(!/Buat akun/.test(r.html));
  assert.ok(r.html.includes('<meta property="og:url" content="https://xnkcoach.id/en/signup/"'));
});
