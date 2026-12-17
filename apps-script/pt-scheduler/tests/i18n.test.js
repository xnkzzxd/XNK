'use strict';
// Phase AM (docs/world, T-3401): the English build is made from the Indonesian files without touching them.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const path = require('path');
const fs = require('fs');
const I18N = require('../tools/i18n.js');
const STATIC = require('../tools/build-static.js');

const EXEC = 'https://example.test/exec';

test('text segments: HTML tags, attributes and white space stay as they are', () => {
  const cat = { 'Simpan': 'Save', 'Cari klien': 'Search clients', 'Hapus sesi?': 'Delete session?' };
  const look = s => cat[s] || null;
  assert.strictEqual(I18N.mapSegments('<button class="btn">  Simpan </button>', look), '<button class="btn">  Save </button>');
  assert.strictEqual(I18N.mapSegments('<input placeholder="Cari klien" id="q">', look), '<input placeholder="Search clients" id="q">');
  assert.strictEqual(I18N.mapSegments('Hapus sesi?', look), 'Delete session?');
  assert.strictEqual(I18N.mapSegments('<label class="label" for="po-', look), '<label class="label" for="po-');
  assert.strictEqual(I18N.mapSegments('Simpan perubahan', look), 'Simpan perubahan');   // only exact segments
});

test('code-looking strings are not text', () => {
  for (const s of ['btn-primary', '#detail-body', 'saveContent', 'xnk_admin_token', 'https://xnk.my.id/', 'var(--fg)', 'window.go()', 'MAX_DAYS'])
    assert.strictEqual(I18N.isText(s), false, s);
  for (const s of ['Simpan', 'Sisa sesi', 'Belum ada klien.']) assert.strictEqual(I18N.isText(s), true, s);
});

test('JavaScript: only visible strings change, comparisons and keys never', () => {
  const src = [
    "var a = 'Simpan';",
    "var b = { 'Simpan': 1, label: \"Simpan\" };",
    "if (x === 'Simpan') go();",
    "switch (y) { case 'Simpan': break; }",
    "document.getElementById('Simpan');",
    "var c = `<b>Simpan</b> ${n} Simpan`;",
    "var d = 'Simpan \\'x\\'';",
  ].join('\n');
  const out = I18N.jsTranslate(src, s => (s === 'Simpan' ? "Save 'it'" : null));
  assert.match(out, /var a = 'Save \\'it\\'';/);
  assert.match(out, /\{ 'Simpan': 1, label: "Save 'it'" \}/);
  assert.match(out, /x === 'Simpan'/);
  assert.match(out, /case 'Simpan':/);
  assert.match(out, /getElementById\('Simpan'\)/);
  assert.match(out, /`<b>Save 'it'<\/b> \$\{n\} Save 'it'`/);
  new vm.Script(out);
});

test('Indonesian build is unchanged and the English build still parses, whatever the catalog holds', () => {
  const before = STATIC.build({ site: 'app', exec: EXEC });
  const segs = I18N.extract(before);
  assert.ok(segs.size > 1000, 'segments found: ' + segs.size);
  const nasty = {};
  for (const k of segs.keys()) nasty[k] = 'EN «' + k + '» \'q" `b` ${x} \\ </script>';
  const en = STATIC.build({ site: 'app', exec: EXEC, lang: 'en', catalog: nasty, keep: [] });
  for (const [n, t] of Object.entries(en)) if (/\.js$/.test(n)) new vm.Script(t, { filename: n });
  assert.match(en['index.html'], /<html lang="en">/);
  assert.match(en['config.js'], /"lang":"en"/);
  const appJs = Object.keys(en).find(n => /^app\.[0-9a-f]{10}\.js$/.test(n));
  assert.ok(en['index.html'].includes(appJs), 'renamed app file is referenced');
  assert.ok(en['sw-app.js'].includes(appJs), 'service worker lists the renamed file');
  assert.notStrictEqual(en['sw-app.js'].match(/var HASH = "(\w+)"/)[1], before['sw-app.js'].match(/var HASH = "(\w+)"/)[1]);
  const after = STATIC.build({ site: 'app', exec: EXEC });
  assert.deepStrictEqual(after, before);
});

test('catalog file is valid: object of strings, keep list is an array', () => {
  const dir = path.join(__dirname, '..', 'i18n');
  const cat = JSON.parse(fs.readFileSync(path.join(dir, 'en.json'), 'utf8'));
  for (const [k, v] of Object.entries(cat)) assert.strictEqual(typeof v, 'string', k);
  assert.ok(Array.isArray(JSON.parse(fs.readFileSync(path.join(dir, 'keep.json'), 'utf8'))));
});

test('wave 3: server text table turns exact and joined server strings into English, values untouched', () => {
  const S = require('../tools/i18n-server.js');
  const vm = require('vm');
  const t = S.table({ 'Klien tidak ditemukan.': 'Client not found.', 'Sisa {} dari {} sesi': 'Left {} of {} sessions',
    'Berat {} ke {}': 'Weight {2} from {1}', 'Rabu': 'Wednesday', '{} sesi': '{} sessions', 'Kosong': '' });
  const box = { window: {} };
  vm.runInNewContext(S.runtime(t), box);
  const tr = box.window.XNK_TR;
  assert.strictEqual(tr('Klien tidak ditemukan.'), 'Client not found.');
  assert.strictEqual(tr('  Klien tidak ditemukan. '), '  Client not found. ');
  assert.strictEqual(tr('Sisa 3 dari 10 sesi'), 'Left 3 of 10 sessions', 'longer template first');
  assert.strictEqual(tr('5 sesi'), '5 sessions');
  assert.strictEqual(tr('Berat 70 ke 68'), 'Weight 68 from 70', 'values may be reordered');
  assert.strictEqual(tr('Sisa Rabu dari 2 sesi'), 'Left Wednesday of 2 sessions', 'a value that is itself server text');
  assert.strictEqual(tr('Kosong'), 'Kosong', 'untranslated stays');
  assert.strictEqual(tr('m123'), 'm123');
  assert.strictEqual(tr(42), 42);
  const seg = S.segments();
  assert.ok(seg.exact.has('Klien tidak ditemukan.'));
  assert.ok(seg.tpl.has('Sisa {} sesi'));
  assert.ok(![...seg.exact.keys()].some(k => /^(MemberData|WorkoutLog|ProgramItems)$/.test(k)), 'sheet names are not text');
  const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', 'server-en.json'), 'utf8'));
  for (const [k, v] of Object.entries(cat)) if (v) assert.strictEqual(k.split('{}').length, v.replace(/\{\d+\}/g, '{}').split('{}').length, 'same number of values: ' + k);
});

test('wave 3: only the English build loads the server table, right after config.js', () => {
  const S = require('../tools/build-static.js');
  const exec = 'https://example.supabase.co/functions/v1/xnk-engine/x';
  const id = S.build({ site: 'app', exec }), en = S.build({ site: 'app', exec, lang: 'en' });
  assert.ok(!Object.keys(id).some(n => /^srv-en\./.test(n)));
  const name = Object.keys(en).find(n => /^srv-en\.[0-9a-f]{10}\.js$/.test(n));
  assert.ok(name && en['index.html'].includes('<script src="config.js"></script>\n  <script src="' + name + '"></script>'));
  const sw = en['sw-app.js'];
  assert.ok(sw.includes(name), 'offline copy includes the table');
});
