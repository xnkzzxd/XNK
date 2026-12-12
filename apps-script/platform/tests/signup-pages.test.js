'use strict';
// T-3173: xnkcoach.id/daftar, /syarat, /privasi and /_taken.json (tools/build-signup.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { signupFiles, TEST_SITEKEY } = require('../tools/build-signup.js');

test('sign-up pages: every placeholder filled, engine and site key in, test key by default', () => {
  const { files } = signupFiles({ hub: { coaches: [{ slug: 'claudia', storageSlug: 'claudia' }, { slug: 'vinna-fit', aliases: ['vinna'] }] }, contact: 'https://wa.me/628123' });
  for (const n of ['daftar/index.html', 'syarat/index.html', 'privasi/index.html']) {
    assert.ok(!/__[A-Z_]+__/.test(files[n]), n);
    assert.match(files[n], /href="\/syarat\/"/);
    assert.match(files[n], /href="\/privasi\/"/);
  }
  assert.match(files['daftar/index.html'], /fzxwcdlhxylzffmgfesu\.supabase\.co\/functions\/v1\/xnk-engine\/_signup/);
  assert.ok(files['daftar/index.html'].includes("'" + TEST_SITEKEY + "'"));
  assert.match(files['syarat/index.html'], /href="https:\/\/wa\.me\/628123"/);
  assert.deepEqual(JSON.parse(files['_taken.json']), { slugs: ['claudia', 'vinna', 'vinna-fit'] });
  const own = signupFiles({ sitekey: '0x4AAAAAAAabcdefgh', engine: 'https://abc.supabase.co/functions/v1/xnk-engine' }).files['daftar/index.html'];
  assert.match(own, /'0x4AAAAAAAabcdefgh'/);
  assert.match(own, /abc\.supabase\.co\/functions\/v1\/xnk-engine\/_signup/);
  assert.throws(() => signupFiles({ engine: 'https://evil.example.com/' }), /engine/);
  assert.throws(() => signupFiles({ sitekey: '<script>' }), /SITEKEY/);
});

test('sign-up pages: the texts keep the owner decisions (trial, Free, PIN wording, deletion, 3×24 h)', () => {
  const { files } = signupFiles({});
  const syarat = files['syarat/index.html'], privasi = files['privasi/index.html'], daftar = files['daftar/index.html'];
  assert.match(syarat, /<h2 id="s7">7\. Masa coba 14 hari<\/h2>/, 'section 7 = the trial');
  assert.match(syarat, /pindah ke paket Free dengan sendirinya/);
  assert.match(syarat, /maksimal 3 klien aktif/);
  assert.match(privasi, /hari ke-30/);
  assert.match(privasi, /3 × 24 jam/);
  assert.match(privasi, /orang yang mengetahui nomor WhatsApp klien bisa membuka portal klien itu/, 'D106 said plainly');
  // Owner 2026-12-12: the PIN is not hashed, so the text never says so.
  assert.ok(!/hash|di-hash|dienkripsi satu arah|teracak/i.test(privasi + syarat), 'no hashing claim');
  assert.match(daftar, /14 hari Pro gratis/);
  // No pill-shaped controls (D113).
  assert.ok(!/border-radius:\s*999px/.test(daftar + syarat + privasi));
});
