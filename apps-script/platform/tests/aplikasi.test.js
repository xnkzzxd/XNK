'use strict';
// T-3551: xnkcoach.id/aplikasi (+ /en/aplikasi) and coachvin.my.id/aplikasi (tools/build-aplikasi.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const A = require('../tools/build-aplikasi.js');

const release = { code: 34, files: { 'XNK-Android.apk': 2134181, 'XNK-Windows.msi': 3514368, 'XNK-macOS.dmg': 4081963, 'XNK-Coach-Android.apk': 2134209 } };

test('the device: Android, iPhone, iPadOS-as-Macintosh, Windows, Mac', () => {
  assert.equal(A.detect('Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36', 5), 'android');
  assert.equal(A.detect('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', 5), 'ios');
  assert.equal(A.detect('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'ios');
  assert.equal(A.detect('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0), 'windows');
  assert.equal(A.detect('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), 'mac');
  assert.equal(A.detect('Mozilla/5.0 (X11; Linux x86_64)', 0), 'other');
});

test('sizes come from version.json; a file missing from the release is not offered; a held app is refused', () => {
  const d = A.appData([['coach', 'coach'], ['klien', 'xnk']], release);
  assert.equal(d.version, 34);
  assert.equal(d.apps[0].android.size, 2134209);
  assert.equal(d.apps[0].windows, null, 'not in the release yet');
  assert.equal(d.apps[1].mac.url, A.DL + 'XNK-macOS.dmg');
  assert.ok(A.appData([['klien', 'xnk']], null).apps[0].windows, 'no version.json = every file, without sizes');
  assert.throws(() => A.appData([['x', 'baru']], null, { apps: [{ key: 'baru', name: 'Baru', hold: true }] }), /tidak dirilis/);
  assert.equal(A.mb(2134181, 'id'), '2,0 MB');
  assert.equal(A.mb(2134181, 'en'), '2.0 MB');
  assert.equal(A.mb(0, 'id'), '');
});

/** Runs the page script against a tiny fake DOM. */
function run(html, ua, search, hash) {
  const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
  const els = { main: {}, others: {}, logo: { style: {} } };
  const ctx = { navigator: { userAgent: ua, maxTouchPoints: /iPhone/.test(ua) ? 5 : 0 }, location: { search: search || '', hash: hash || '' }, history: { replaceState() {} },
    document: { getElementById: id => els[id], querySelectorAll: () => [], addEventListener() {} } };
  vm.runInNewContext(script, ctx);
  return els;
}

test('the one right button first, the others below, Vinna and both languages', () => {
  const files = A.aplikasiFiles({ release });
  const id = files['aplikasi/index.html'], en = files['en/aplikasi/index.html'];
  assert.ok(!/__[A-Z_]+__/.test(id + en));
  assert.match(id, /hreflang="en" href="https:\/\/xnkcoach\.id\/en\/aplikasi\/"/);
  assert.match(en, /<html lang="en">/);
  const a = run(id, 'Android', '?untuk=klien');
  assert.match(a.main.innerHTML, /Unduh XNK untuk Android/);
  assert.match(a.main.innerHTML, /href="[^"]*\/XNK-Android\.apk"/);
  assert.match(a.main.innerHTML, /2,0 MB · Versi 34/);
  assert.match(a.others.innerHTML, /XNK-Windows\.msi/);
  const c = run(id, 'Android', '?untuk=coach');
  assert.match(c.main.innerHTML, /Unduh XNK Coach untuk Android/);
  assert.match(c.main.innerHTML, /XNK-Coach-Android\.apk/);
  for (const q of ['', '?untuk=lain']) {
    const none = run(id, 'Android', q);
    assert.ok(none.main.hidden && none.others.hidden && !none.main.innerHTML, 'no app before coach or client is chosen');
  }
  assert.match(id, /<b>Saya coach<\/b><span>XNK Coach<\/span>[\s\S]*<b>Saya klien<\/b><span>XNK<\/span>/);
  const i = run(en, 'iPhone', '?untuk=klien');
  assert.match(i.main.innerHTML, /Add to Home Screen/);
  assert.match(i.main.innerHTML, /Notifications only work/);
  assert.ok(!/\.apk/.test(i.main.innerHTML));
  assert.match(run(id, 'Windows', '?untuk=coach', '#iphone').main.innerHTML, /Tambah ke Layar Utama/);
  const v = A.page({ lang: 'id', keys: [['coach', 'vinna-coach'], ['klien', 'vinna']], release: null, url: 'https://coachvin.my.id/aplikasi/', brand: 'Coach Vinna', logo: '/icon-192.png', theme: '/aplikasi/theme.x.css' });
  assert.match(run(v, 'Windows', '?untuk=coach').main.innerHTML, /Coach-Vinna-Windows\.msi/);
  assert.ok(!/border-radius:\s*999px/.test(id), 'no pill buttons');
  const css = /href="\/(aplikasi\/theme\.[0-9a-f]+\.css)"/.exec(id);
  assert.ok(css && files[css[1]] === A.themeFile().body, 'the panel theme, like the login page');
  assert.match(id, /class="auth-form"/);
});

test('a release without a file list offers only the files it held', () => {
  const f = require('path').join(require('os').tmpdir(), 'xnk-ver-' + process.pid + '.json');
  require('fs').writeFileSync(f, '{"code":33}');
  const r = require('../tools/build-aplikasi.js').readRelease(f);
  require('fs').unlinkSync(f);
  const [coach, klien] = require('../tools/build-aplikasi.js').appData([['coach', 'coach'], ['klien', 'xnk']], r).apps;
  assert.ok(coach.android && !coach.windows && !coach.mac);
  assert.ok(klien.android && klien.windows && klien.mac);
});
