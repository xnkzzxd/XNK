'use strict';
// XNK Konten, the page (apps-script/platform/konten/, tools/build-konten.js). The server is in konten.test.js, the browser in tools/konten-check.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { kontenFiles, prices } = require('../tools/build-konten');
const R = require('../konten/rules');

const SRC = path.join(__dirname, '..', 'konten');
const read = n => fs.readFileSync(path.join(SRC, n), 'utf8');

test('build: no leftover markers, strict CSP, engine meta, own Worker without a domain, not in search', () => {
  const { files } = kontenFiles({ engine: 'https://abc.supabase.co/functions/v1/xnk-engine/' });
  const html = files['index.html'];
  assert.match(html, /content="https:\/\/abc\.supabase\.co\/functions\/v1\/xnk-engine\/konten"/);
  assert.match(html, /connect-src 'self' https:\/\/abc\.supabase\.co https:\/\/xnk\.my\.id;/);
  assert.match(html, /script-src 'self' 'wasm-unsafe-eval';/);
  assert.ok(!/<script>/.test(html), 'no inline script');
  for (const n of ['index.html', 'konten.js']) assert.ok(!/__(CSP|ENGINE|V|PRICES)__|__POSTER_HELPERS__|__ISI__/.test(files[n]), n);
  new vm.Script(files['konten.js']);
  const w = JSON.parse(files['wrangler.jsonc']);
  // The owner's yes, 2026-12-24: the new app has the address; the earlier one (repo xnk-konten) stays on its Pages project.
  assert.deepStrictEqual([w.name, w.routes], ['xnkcoach-konten', [{ pattern: 'konten.xnkcoach.id', custom_domain: true }]]);
  assert.match(files['robots.txt'], /Disallow: \//);
  assert.throws(() => kontenFiles({ engine: 'https://evil.example.com/functions/v1/xnk-engine/' }));
});

test('every icon and file the page and the worker name is in the build', () => {
  const { files } = kontenFiles();
  const named = [...(files['index.html'].match(/(?:href|src)="([^":]+)"/g) || [])].map(s => s.replace(/^.*?"|"$/g, '').split('?')[0]).filter(n => n && !n.startsWith('#'))
    .concat((files['sw.js'].match(/[\w-]+\.png/g) || []), JSON.parse(files['manifest.webmanifest']).icons.map(i => i.src));
  named.push(...files['konten.css'].match(/fonts\/[\w-]+\.woff2/g));
  assert.ok(named.length > 8);
  for (const n of named) assert.ok(files[n], n + ' is missing from the build');
});

test('konten.js and the files put into it share one scope: a function name is used once', () => {
  const all = ['konten.js', 'isi.js', 'riset.js', 'suara.js', 'alur.js', 'hasil.js', 'ide.js', 'pena.js', 'bentuk.js', 'rencana.js', 'seret.js', 'latar.js'].map(read).join('\n'), names = (all.match(/^  function (\w+)/gm) || []).map(x => x.trim().split(' ')[1]);
  assert.ok(names.length > 100);
  assert.deepStrictEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
});

test('background remover: files of this site only, loaded at first use, under the 25 MB limit of a Worker asset', () => {
  const { files } = kontenFiles(), js = files['konten.js'], html = files['index.html'];
  for (const n of ['ort.wasm.min.js', 'ort-wasm-simd-threaded.js', 'ort-wasm-simd-threaded.wasm', 'u2netp.onnx', 'LISENSI.txt']) assert.ok(files['latar-1/' + n], n);
  for (const [n, b] of Object.entries(files)) assert.ok(b.length < 25 * 1024 * 1024, n);
  assert.ok(js.includes("latar-1/u2netp.onnx") && !js.includes('__LATAR__') && !html.includes('latar-1'));
  assert.ok(!/https?:/.test(read('latar.js').replace(/^\s*\/\/.*$/gm, '')), 'no other website');
  assert.match(files._headers, /\/latar-1\/\*\n  Cache-Control: public, max-age=31536000, immutable/);
});

test('the page calls only functions of the konten route, never XNK HQ', () => {
  const js = read('konten.js') + read('ide.js') + read('pena.js') + read('bentuk.js') + read('rencana.js'), api = fs.readFileSync(path.join(__dirname, '..', 'adapters', 'konten.js'), 'utf8');
  const names = [...new Set((js.match(/'konten[A-Z][A-Za-z]*'/g) || []).map(s => s.slice(1, -1)))];
  assert.ok(names.length >= 10);
  for (const n of names) assert.ok(new RegExp('\\b' + n + '\\b').test(api), n + ' is not on the route');
  assert.ok(!/'(hq|pusat)[A-Z]/.test(js));
});

test('prices on posters are the prices of hub-harga.js, typed nowhere', () => {
  const { TIERS } = require('../../xnk-library/tools/hub-harga');
  assert.deepStrictEqual(prices().map(p => [p.key, p.bulanan, p.tahunan]), TIERS.map(t => [t.key, t.bulanan, t.tahunan]));
  assert.ok(kontenFiles().files['konten.js'].includes(JSON.stringify(prices())));
  assert.ok(!/\b(99|249|399|699)\.?000\b/.test(read('poster.js') + read('konten.js')));
});

test('owner UI rules: no pill or chip classes, no endless animation', () => {
  const all = (read('konten.css') + read('konten.js') + read('index.html')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/class="[^"]*\b(pill|chip)s?\b/i.test(all));
  assert.ok(!/infinite/.test(read('konten.css')));
});

test('rules: networks are the three the owner picked', () => {
  assert.deepStrictEqual(R.ORDER, ['instagram', 'tiktok', 'threads']);
});

test('another kind of slide keeps the written words and never takes the samples along', () => {   // a sample line once went out on a post (2026-12-31)
  const P = new Function('SLIDES', read('poster.js').split('__PRICES__').join('[]') + ';return POSTER;')(require('../konten/slides.js'));
  const d = P.fresh('s-title', { kind: 'coach', nama: '@a' }); d.f.title = 'Cukup segini'; d.f.hand = '';
  const l = P.recast(d, 's-list', { kind: 'coach' }); assert.equal(l.d.f.title, 'Cukup segini'); assert.equal(l.d.f.points, '', 'no sample lines');
  l.d.f.points = 'Telur\nTempe'; const t = P.recast(l.d, 's-title', { kind: 'coach' }, l.memo), b = P.recast(t.d, 's-vs', { kind: 'coach' }, t.memo); assert.equal(b.d.f.points, 'Telur\nTempe', 'nothing written gets lost');
  const own = P.fresh('s-list', { kind: 'coach' }), sample = own.f.title; assert.equal(P.recast(own, 's-title', { kind: 'coach' }, Object.assign({}, own.f)).d.f.title, sample, 'on a saved slide the same words are the owner\'s');
  const old = P.tidy({ v: 2, tpl: 's-list', look: 'a', f: { title: 'Cukup' } }); assert.equal(old.f.points, '', 'a field that was never stored is empty');
});
test('the Story set: every words-only picture is drawn on a full Story canvas', () => {
  let n = null; const P = new Function('SLIDES', read('poster.js').split('__PRICES__').join('[]') + ';return POSTER;')(Object.assign({}, require('../konten/slides.js'), { storyText: (g, t, who, o, ask) => { n = [t.title, who.kind, ask]; } }));
  const c = { getContext: () => ({}) }; P.storyText(c, { title: 'Kamu tim mana?' }, { kind: 'coach' }, true); assert.deepEqual([c.width, c.height, n], [1080, 1920, ['Kamu tim mana?', 'coach', true]]);
});
