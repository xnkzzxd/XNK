// Phase AM Wave 6 (T-3406): the English front page xnkcoach.id/en/ (tools/build-en-site.js, flag --en-site).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const { buildXnkcoach } = require(path.join(ROOT, 'apps-script', 'pt-scheduler', 'tools', 'build-xnkcoach.js'));
const en = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-en-site.js'));
const harga = require(path.join(ROOT, 'apps-script', 'xnk-library', 'tools', 'hub-harga.js'));

function fakeHub() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
  fs.writeFileSync(path.join(dir, 'hub.json'), JSON.stringify({
    contactUrl: 'https://wa.me/620000000000',
    coaches: [{
      slug: 'contoh', brand: 'Coach Contoh', exec: 'https://script.google.com/macros/s/AKfycbzTESTtestTESTtestTESTtestTESTtestTESTtest/exec',
      place: { name: 'Gym Contoh', city: 'Bandung' },
      moved: { app: 'https://app.xnkcoach.id/contoh/', exec: 'https://abcdefghijabcdefghij.supabase.co/functions/v1/xnk-engine/contoh' },
    }],
  }));
  return dir;
}

let off, on;
test.before(() => {
  const hub = fakeHub();
  off = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xc-off-')), hub });
  on = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xc-on-')), hub, enSite: true });
});
const read = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8');

test('without the flag there is no English page and the Indonesian page has no English link', () => {
  assert.ok(!fs.existsSync(path.join(off, 'en', 'index.html')));
  const id = read(off, 'index.html');
  assert.ok(!id.includes('hreflang="en"'));
  assert.ok(!id.includes('href="/en/"'));
});

test('with the flag only the Indonesian head, footer link and sitemap change', () => {
  const a = read(off, 'index.html'), b = read(on, 'index.html');
  const strip = h => h.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?/g, '').replace(/<a href="\/en\/" hreflang="en">English<\/a>/, '');
  assert.equal(strip(b), strip(a));
  assert.ok(/<footer[\s\S]*<a href="\/en\/" hreflang="en">English<\/a><\/nav>/.test(b), 'English link in the footer');
  assert.equal((b.match(/hreflang="en">English</g) || []).length, 1);
  assert.ok(read(on, 'sitemap.xml').includes('<loc>https://xnkcoach.id/en/</loc>'));
  assert.ok(read(on, '_redirects').includes('/en /en/ 301'));
  assert.ok(fs.existsSync(path.join(on, 'en', 'signup', 'index.html')));
  assert.ok(!fs.existsSync(path.join(off, 'en', 'signup', 'index.html')));
});

test('the English page is in English, in US dollars, with English links', () => {
  const h = read(on, 'en/index.html');
  assert.ok(h.startsWith('<!doctype html>') || h.startsWith('<!DOCTYPE html>'));
  assert.ok(h.includes('<html lang="en">'));
  assert.ok(h.includes('<link rel="canonical" href="https://xnkcoach.id/en/">'));
  assert.ok(h.includes('href="/en/signup/"'));
  assert.ok(!/href="\/daftar\/"/.test(h));
  for (const t of harga.TIERS.filter(t => t.usd)) assert.ok(h.includes('$' + t.usd), 'price $' + t.usd);
  const visible = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
  assert.ok(!/Rp\s?\d/.test(visible), 'no rupiah on the English page');
  for (const w of ['Daftar', 'Masuk sebagai', 'Coba demo', 'bulan', 'Tanya jawab']) assert.ok(!visible.includes(w), 'Indonesian left: ' + w);
  // Relative images would point under /en/.
  assert.ok(!/\s(?:data-)?src="img\//.test(h));
  // JSON-LD: English, USD.
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    const s = m[1];
    assert.ok(!s.includes('"IDR"'), 'IDR in JSON-LD');
    assert.ok(!/gratis|Daftar di/.test(s), 'Indonesian in JSON-LD');
  }
});

test('no Indonesian word is left on the English page as a lone word', () => {
  const nodes = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, '')
    .split(/<[^>]+>/).map(x => x.trim()).filter(Boolean);
  const id = new Set(nodes(read(off, 'index.html')));
  const left = nodes(read(on, 'en/index.html')).filter(x => id.has(x) && /^[a-z][a-z.]+$/.test(x));
  assert.deepEqual(left, []);
});

test('the English page keeps a valid CSP for every inline script', () => {
  const h = read(on, 'en/index.html');
  const csp = (h.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/) || [])[1];
  if (!csp) return;
  const crypto = require('crypto');
  for (const m of h.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)) {
    const hash = "'sha256-" + crypto.createHash('sha256').update(m[1]).digest('base64') + "'";
    assert.ok(csp.includes(hash), 'inline script without hash');
  }
});

test('every text of the Indonesian page has an English line (or is kept as is)', () => {
  const r = en.enLanding(read(off, 'index.html'), { harga });
  assert.deepEqual(r.missing, []);
});

test('USD prices match docs/world/Prices.md', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'world', 'Prices.md'), 'utf8');
  for (const t of harga.TIERS.filter(t => t.usd)) assert.ok(doc.includes('$' + t.usd), 'Prices.md lacks $' + t.usd);
  assert.equal(harga.SETUP.custom.usd, 149);
  assert.equal(harga.EXTRA_COACH_USD, 15);
});

test('English Terms, Privacy Policy and DPA: built with the flag, support email from the build only', () => {
  const s = require(path.join(ROOT, 'apps-script', 'platform', 'tools', 'build-signup.js'));
  const files = s.legalEnFiles({ support: 'help@example.com' });
  assert.deepEqual(Object.keys(files).sort(), ['en/dpa/index.html', 'en/privacy/index.html', 'en/terms/index.html']);
  for (const [f, h] of Object.entries(files)) {
    assert.ok(h.includes('<html lang="en">'), f);
    assert.ok(h.includes('<a href="mailto:help@example.com">help@example.com</a>'), f + ' support email');
    assert.ok(!/__[A-Z_]+__/.test(h), f);
  }
  const p = files['en/privacy/index.html'];
  assert.ok(/no password or code/.test(p), 'number-only client login stated plainly');
  assert.ok(/Standard Contractual Clauses/.test(p) && /Singapore/.test(p));
  assert.ok(/complain to a data protection authority/.test(p));
  assert.ok(s.legalEnFiles({ contact: 'https://wa.me/620000000000' })['en/terms/index.html'].includes('contact XNK Coach'), 'no email = contact link');
  for (const f of ['en/terms/index.html', 'en/privacy/index.html', 'en/dpa/index.html']) {
    assert.ok(fs.existsSync(path.join(on, f)), f + ' in the build');
    assert.ok(!fs.existsSync(path.join(off, f)), f + ' not without the flag');
  }
  // No email address in the page sources (it comes from the repo variable XNK_SUPPORT_EMAIL).
  for (const n of ['en-terms.html', 'en-privacy.html', 'en-dpa.html']) assert.ok(!/@[a-z0-9-]+\.[a-z]/i.test(fs.readFileSync(path.join(ROOT, 'apps-script', 'platform', 'site', n), 'utf8')), n);
});

test('the English help page comes only with the flag, in the sitemap, and the English footer links to it', () => {
  assert.ok(!fs.existsSync(path.join(off, 'en', 'help', 'index.html')));
  assert.match(read(on, 'en/help/index.html'), /<html lang="en">/);
  assert.match(read(on, 'sitemap.xml'), /<loc>https:\/\/xnkcoach\.id\/en\/help\/<\/loc>/);
  assert.match(read(on, 'en/index.html'), /<a href="\/en\/help\/">Help<\/a>/);
  assert.match(read(on, '_redirects'), /^\/en\/help \/en\/help\/ 301$/m);
});
