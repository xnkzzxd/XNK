'use strict';
// Situs hub xnk.web.id: aturan slug, hasil build, dan isolasi penyimpanan antar coach di satu domain.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const hub = require('../tools/build-hub');

const EXEC = n => `https://script.google.com/macros/s/AKfycbHUBTEST${String(n).padStart(12, '0')}abcdef/exec`;
const CFG = {
  contactUrl: 'https://wa.me/6281234567890',
  coaches: [
    { slug: 'claudia', brand: 'Claudia Fit', exec: EXEC(1) },
    { slug: 'claudia-2', brand: 'Claudia Dua', exec: EXEC(2) },
  ],
};

test('slug: huruf kecil, angka, tanda hubung; 3 sampai 30; kata sistem ditolak', () => {
  for (const ok of ['claudia', 'gym-andi', 'budi2', 'a1b', 'x'.repeat(30)]) assert.equal(hub.slugError(ok), '', ok);
  for (const bad of ['', 'ab', 'x'.repeat(31), 'Claudia', 'gym andi', '-abc', 'abc-', 'a--b', 'a_b', 'a/b', 'a.b', 'claudia/', '../x', 'été']) {
    assert.notEqual(hub.slugError(bad), '', JSON.stringify(bad));
  }
  for (const r of hub.RESERVED.filter(x => /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(x))) assert.match(hub.slugError(r), /dipakai sistem/, r);
  assert.match(hub.slugError('admin'), /dipakai sistem/);
  assert.match(hub.slugError('klien'), /dipakai sistem/);
});

test('hub.json: galat berbahasa Indonesia sebelum apa pun dibangun', () => {
  const mk = c => ({ coaches: [Object.assign({ slug: 'claudia', brand: 'C', exec: EXEC(1) }, c)] });
  assert.throws(() => hub.readHub(null), /coaches/);
  assert.throws(() => hub.readHub({ coaches: 'x' }), /coaches/);
  assert.throws(() => hub.readHub(mk({ slug: 'Admin' })), /coach ke-1.*tidak valid/);
  assert.throws(() => hub.readHub(mk({ slug: 'api' })), /dipakai sistem/);
  assert.throws(() => hub.readHub(mk({ exec: 'https://contoh.com/exec' })), /"claudia".*\/exec/);
  assert.throws(() => hub.readHub(mk({ exec: 'https://script.google.com/macros/s/AKfycbyVOm1Csc7UmCxPe3buHUkZkIaskguIRgT8dvTJw_aaTAX5UYY_-irjDi1X6vOD1BgJ/exec' })), /xnk\.my\.id/);
  assert.throws(() => hub.readHub(mk({ brand: '' })), /nama usaha/);
  assert.throws(() => hub.readHub(mk({ contactUrl: 'x' }).coaches && { coaches: [], contactUrl: 'http://x.y' }), /contactUrl/);
  assert.throws(() => hub.readHub({ coaches: [mk({}).coaches[0], mk({}).coaches[0]] }), /dua kali/);
  assert.throws(() => hub.readHub({ coaches: [mk({}).coaches[0], Object.assign({}, mk({}).coaches[0], { slug: 'budi' })] }), /\/exec yang sama/);
  assert.deepEqual(hub.readHub({ coaches: [] }).coaches, []);
});

test('build: landing di akar, panel di /<slug>/, portal di /<slug>/klien/, 404 ada', () => {
  const { files } = hub.build(CFG);
  for (const n of ['index.html', '404.html', '.nojekyll']) assert.ok(n in files, n);
  for (const s of ['claudia', 'claudia-2']) {
    for (const d of [s + '/', s + '/klien/']) for (const n of ['index.html', 'config.js', 'sw-app.js', 'icon.svg'].filter(n => !(n === 'icon.svg' && d.endsWith('klien/')))) assert.ok(d + n in files, d + n);
  }
  assert.match(files['claudia/config.js'], /"site":"app"/);
  assert.match(files['claudia/klien/config.js'], /"site":"client"/);
  assert.ok(files['claudia/config.js'].includes(EXEC(1)) && !files['claudia/config.js'].includes(EXEC(2)));
  assert.ok(files['claudia-2/klien/config.js'].includes(EXEC(2)));
  assert.match(files['claudia/index.html'], /<title>Claudia Fit<\/title>/);
  assert.match(files['index.html'], /href="https:\/\/wa\.me\/6281234567890"/);
  assert.ok(!hub.build({ coaches: [] }).files['index.html'].includes('Hubungi XNK'), 'tanpa kontak, tombolnya tidak ada');
  assert.ok(!files['index.html'].includes('<!--CONTACT-->'));
  // Tanpa coach pun situs jadi (hanya landing).
  const empty = hub.build({ coaches: [] }).files;
  assert.deepEqual(Object.keys(empty).filter(n => !n.startsWith('img/') && !n.startsWith('fonts/')).sort(), ['.nojekyll', '404.html', '_hub/versions.json', 'adminxnk/index.html', 'favicon.ico', 'index.html', 'llms.txt', 'manifest.webmanifest', 'robots.txt', 'sitemap.xml', 'sw.js']);
  assert.ok(Buffer.isBuffer(empty['img/og.jpg']) && empty['img/og.jpg'].length > 1000, 'gambar landing ikut dibangun');
});

test('landing: daftar coach dari hub.json, nama di-escape, gambar yang dirujuk ada', () => {
  const { files } = hub.build(CFG);
  const html = files['index.html'];
  // T-2241: kartu coach membuka halaman info coach itu.
  assert.match(html, /href="\/claudia\/info\/"[\s\S]*Claudia Fit/);
  assert.match(html, /href="\/claudia-2\/info\/"/);
  assert.ok(!html.includes('<!--COACHES-->') && !html.includes('<!--CONTACT-->'));
  // T-2265: hero = Coba demo + Lihat harga; kontak di penutup, form daftar membuka WhatsApp yang sama.
  assert.equal(html.split('Hubungi XNK').length - 1, 1, 'kontak di penutup');
  for (const m of html.matchAll(/(?:src|content)="(?:https:\/\/xnk\.web\.id\/)?(img\/[^"]+)"/g)) assert.ok(m[1] in files, m[1]);
  // Form masuk tetap sama (hub-check dan link lama bergantung padanya).
  for (const id of ['id="f"', 'id="slug"', 'id="err"', 'data-to="klien"', 'data-to="panel"', '<title>XNK Coach | Aplikasi Personal Trainer &amp; Manajemen Klien</title>']) assert.ok(html.includes(id), id);
  const evil = hub.build({ coaches: [{ slug: 'evil', brand: '<img src=x onerror=alert(1)>', exec: EXEC(3) }] }).files['index.html'];
  assert.ok(!evil.includes('<img src=x') && evil.includes('&lt;img src=x'), 'nama usaha di-escape');
  const evilInfo = hub.build({ coaches: [{ slug: 'evil', brand: '<img src=x onerror=alert(1)>', exec: EXEC(3) }] }).files['evil/info/index.html'];
  assert.ok(!evilInfo.includes('<img src=x') && evilInfo.includes('&lt;img src=x'), 'nama usaha di-escape di halaman info');
  const none = hub.build({ coaches: [] }).files['index.html'];
  assert.ok(!none.includes('data-coaches') && !none.includes('href="#coach"'), 'tanpa coach, bagian dan tautannya hilang');
  assert.match(hub.slugError('img'), /dipakai sistem/);
});

test('landing bisa dipasang: manifest, ikon, service worker hanya untuk halaman depan, link unduhan aplikasi', () => {
  const { files } = hub.build(CFG);
  const m = JSON.parse(files['manifest.webmanifest']);
  assert.equal(m.display, 'standalone');
  for (const i of m.icons) assert.ok(i.src.slice(1) in files, i.src);
  assert.ok(m.icons.some(i => i.sizes === '512x512') && m.icons.some(i => i.sizes === '192x192'));
  assert.ok(files['index.html'].includes('<link rel="manifest" href="/manifest.webmanifest">'));
  const sw = files['sw.js'];
  assert.ok(!sw.includes('__HASH__'));
  const own = new Function(sw.match(/var OWN = .*;/)[0] + ' return OWN;')();
  for (const ok of ['/', '/index.html', '/img/og.jpg', '/manifest.webmanifest']) assert.ok(own.test(ok), ok);
  for (const no of ['/claudia/', '/claudia/klien/', '/claudia/sw-app.js', '/claudia/klien/index.html', '/404.html']) assert.ok(!own.test(no), no);
  assert.ok(sw.includes("k.indexOf('xnk-hub-') === 0 && k !== CACHE"), 'hanya menghapus cache miliknya sendiri');
  assert.notEqual(hub.build({ coaches: [] }).files['sw.js'], sw, 'nama cache ikut isi landing');
  // One card per app, so coaches and clients never get each other's app.
  for (const [role, title] of [['coach', 'Untuk coach'], ['klien', 'Untuk klien']]) {
    const card = files['index.html'].split('id="app-' + role + '"')[1].split('</ul>')[0];
    assert.ok(card.includes('<h3>' + title + '</h3>'), title);
    assert.deepEqual([...card.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(h => h[0] !== '#'),
      ['android', 'iphone', 'windows', 'mac'].map(o => 'https://xnkcoach.id/aplikasi/?untuk=' + role + '#' + o));
  }
  assert.ok(!files['index.html'].includes('/releases/download/'), 'no direct file links');
});

test('build: penyimpanan per slug dipasang inline sebelum skrip apa pun, service worker punya awalan dan hash unik', () => {
  const { files } = hub.build(CFG);
  const prefixes = new Set(), hashes = new Set();
  for (const s of ['claudia', 'claudia-2']) for (const [d, kind] of [[s + '/', 'panel'], [s + '/klien/', 'klien']]) {
    const html = files[d + 'index.html'];
    const shimAt = html.indexOf("var P = '" + s + ":';");
    assert.ok(shimAt > 0, d + ' memuat penyimpanan per slug');
    for (const needle of ['<script src=', '<link rel="stylesheet"']) assert.ok(html.indexOf(needle) > shimAt, `${d}: ${needle} harus setelah skrip penyimpanan`);
    assert.ok(!html.includes('__SLUG__'));
    const sw = files[d + 'sw-app.js'];
    const prefix = /^var PREFIX = "([^"]+)";$/m.exec(sw)[1];
    assert.equal(prefix, `xnk-page-${s}~${kind}~`);
    prefixes.add(prefix);
    hashes.add(/^var HASH = "([0-9a-f]+)";$/m.exec(sw)[1]);
  }
  assert.equal(prefixes.size, 4);
  assert.equal(hashes.size, 4, 'setiap worker punya versi cache sendiri');
  // Tidak ada awalan yang merupakan awalan awalan lain: worker yang aktif menghapus semua cache berawalan miliknya.
  for (const a of prefixes) for (const b of prefixes) if (a !== b) assert.ok(!b.startsWith(a), `${a} adalah awalan ${b}`);
});

test('build: tidak ada alamat aplikasi XNK atau berkas milik coach lain di halaman coach', () => {
  const { files } = hub.build(CFG);
  for (const [n, t] of Object.entries(files)) {
    if (typeof t !== 'string') continue;
    assert.ok(!t.includes('AKfycbyVOm1'), n + ' memuat link /exec produksi');
    if (n.startsWith('claudia/')) assert.ok(!t.includes(EXEC(2)), n + ' memuat link /exec coach lain');
    if (n.startsWith('claudia-2/')) assert.ok(!t.includes(EXEC(1)), n + ' memuat link /exec coach lain');
  }
});

test('aplikasi hanya memakai metode Storage yang ditangani awalan (getItem, setItem, removeItem, key, length, clear)', () => {
  const SRC = path.join(__dirname, '..', '..', 'pt-scheduler', 'src');
  const roots = [path.join(__dirname, '..', '..', '..')];
  const files = [...fs.readdirSync(SRC).filter(f => f.endsWith('.html')).map(f => path.join(SRC, f)),
    path.join(roots[0], 'host-local.js'), path.join(roots[0], 'offline.js')];
  for (const f of files) {
    const t = fs.readFileSync(f, 'utf8');
    const bad = t.match(/\b(?:localStorage|sessionStorage)\s*(?:\[|\.(?!getItem\b|setItem\b|removeItem\b|key\b|length\b|clear\b)[A-Za-z_]+)/g) || [];
    assert.deepEqual(bad, [], path.basename(f) + ' mengakses penyimpanan dengan cara lain');
    assert.ok(!/indexedDB|document\.cookie|addEventListener\(\s*['"]storage['"]/.test(t), path.basename(f) + ' memakai IndexedDB/cookie/event storage');
  }
});

// Penyimpanan palsu yang dipakai bersama oleh semua halaman satu domain.
function sharedStorage() {
  const data = new Map();
  class Storage {
    get length() { return data.size; }
    key(i) { return [...data.keys()][i] ?? null; }
    getItem(k) { return data.has(String(k)) ? data.get(String(k)) : null; }
    setItem(k, v) { data.set(String(k), String(v)); }
    removeItem(k) { data.delete(String(k)); }
    clear() { data.clear(); }
  }
  return { Storage, data };
}
function page(slug, shared) {
  // Setiap "halaman" punya kelas Storage sendiri (seperti jendela browser sendiri) yang berbagi data yang sama.
  const Base = shared.Storage;
  const Own = class extends Base {};
  // Di browser asli metode dan "length" adalah milik langsung Storage.prototype (bukan warisan).
  for (const m of ['getItem', 'setItem', 'removeItem', 'key', 'clear', 'length']) Object.defineProperty(Own.prototype, m, Object.getOwnPropertyDescriptor(Base.prototype, m));
  const ctx = { Storage: Own, Object };
  vm.createContext(ctx);
  const shim = fs.readFileSync(path.join(__dirname, '..', 'hub-site', 'storage-prefix.js'), 'utf8').split('__SLUG__').join(slug);
  vm.runInContext(shim, ctx);
  return new Own();
}

test('penyimpanan per slug: dua coach satu domain tidak saling melihat, menimpa, atau menghapus', () => {
  const shared = sharedStorage();
  const a = page('claudia', shared), b = page('claudia-2', shared), c = page('budi', shared);
  a.setItem('xnk_admin_token', 'TOKEN-A');
  b.setItem('xnk_admin_token', 'TOKEN-B');
  assert.equal(a.getItem('xnk_admin_token'), 'TOKEN-A');
  assert.equal(b.getItem('xnk_admin_token'), 'TOKEN-B');
  assert.equal(c.getItem('xnk_admin_token'), null);
  assert.deepEqual([...shared.data.keys()].sort(), ['claudia-2:xnk_admin_token', 'claudia:xnk_admin_token']);
  // "claudia" tidak boleh melihat kunci "claudia-2" walau namanya diawali sama.
  assert.equal(a.length, 1);
  assert.equal(a.key(0), 'xnk_admin_token');
  assert.equal(a.key(1), null);
  a.removeItem('xnk_admin_token');
  assert.equal(a.getItem('xnk_admin_token'), null);
  assert.equal(b.getItem('xnk_admin_token'), 'TOKEN-B');
  a.setItem('x', '1'); a.setItem('y', '2');
  a.clear();
  assert.equal(a.length, 0);
  assert.equal(b.getItem('xnk_admin_token'), 'TOKEN-B', 'clear() satu coach tidak menghapus data coach lain');
});

test('hub-edit: tambah, ubah, hapus; diperiksa penuh dan masukan tidak berubah', () => {
  const { edit } = require('../tools/hub-edit');
  const empty = { contactUrl: 'https://wa.me/62811', coaches: [] };
  const added = edit(empty, 'simpan', { slug: 'claudia', brand: 'Claudia Fit', exec: EXEC(1) });
  assert.deepEqual(empty.coaches, [], 'masukan tidak diubah');
  assert.equal(added.cfg.contactUrl, 'https://wa.me/62811', 'pengaturan lain tetap');
  assert.match(added.message, /ditambahkan/);
  const two = edit(added.cfg, 'simpan', { slug: 'budi', brand: 'Budi', exec: EXEC(2) });
  assert.deepEqual(two.cfg.coaches.map(c => c.slug), ['budi', 'claudia'], 'terurut');
  const changed = edit(two.cfg, 'simpan', { slug: 'claudia', brand: 'Claudia Baru', exec: EXEC(3) });
  assert.match(changed.message, /diperbarui/);
  assert.equal(changed.cfg.coaches.length, 2);
  assert.equal(changed.cfg.coaches.find(c => c.slug === 'claudia').brand, 'Claudia Baru');
  const removed = edit(changed.cfg, 'hapus', { slug: 'budi' });
  assert.deepEqual(removed.cfg.coaches.map(c => c.slug), ['claudia']);
  assert.match(removed.message, /tidak aktif lagi/);
  // Galat: semuanya berbahasa Indonesia, tidak ada yang tertulis.
  assert.throws(() => edit(empty, 'simpan', { slug: 'Admin', brand: 'X', exec: EXEC(1) }), /tidak valid/);
  assert.throws(() => edit(empty, 'simpan', { slug: 'api', brand: 'X', exec: EXEC(1) }), /dipakai sistem/);
  assert.throws(() => edit(empty, 'simpan', { slug: 'claudia', brand: '', exec: EXEC(1) }), /Nama usaha wajib/);
  assert.throws(() => edit(empty, 'simpan', { slug: 'claudia', brand: 'X', exec: '' }), /Link \/exec wajib/);
  assert.throws(() => edit(empty, 'simpan', { slug: 'claudia', brand: 'X', exec: 'https://contoh.com/exec' }), /\/exec/);
  assert.throws(() => edit(two.cfg, 'simpan', { slug: 'ani', brand: 'Ani', exec: EXEC(1) }), /\/exec yang sama/, 'dua coach tidak boleh berbagi spreadsheet');
  assert.throws(() => edit(empty, 'hapus', { slug: 'nobody' }), /tidak ada di daftar/);
  assert.throws(() => edit(empty, 'ubah', { slug: 'claudia' }), /Aksi harus/);
});

test('versi per coach (T-2220): halaman coach dibangun dari checkout commit Library-nya; lib-latest dan versions.json ditulis', () => {
  const os = require('os');
  const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'xnk-old-'));
  const tools = path.join(fake, 'apps-script', 'xnk-library', 'tools');
  fs.mkdirSync(tools, { recursive: true });
  // "Commit lama": build-tenant yang sama, ditandai supaya kelihatan halaman mana yang memakainya.
  fs.writeFileSync(path.join(tools, 'build-tenant.js'), `const real = require(${JSON.stringify(require.resolve('../tools/build-tenant'))});
module.exports = Object.assign({}, real, { build(c, o) { const r = real.build(c, o); r.files['lama.txt'] = 'lama'; r.hash = 'oldhash00000'; return r; } });`);
  const sha = 'a'.repeat(40);
  const { files } = hub.build(CFG, { versions: { claudia: { commit: sha, dir: fake } } });
  assert.equal(files['claudia/lama.txt'], 'lama');
  assert.ok(!('claudia-2/lama.txt' in files), 'coach lain memakai kode terbaru');
  const v = JSON.parse(files['_hub/versions.json']);
  assert.deepEqual(v.claudia, { commit: sha, hash: 'oldhash00000' });
  assert.equal(v['claudia-2'].commit, 'terbaru');
  // Cek kesehatan di spreadsheet coach membaca SITE_URL/lib-latest.json = sidik kode TERBARU, bukan versi coach itu.
  for (const s of ['claudia', 'claudia-2']) assert.equal(JSON.parse(files[s + '/lib-latest.json']).library.hash, v['claudia-2'].hash);
  assert.throws(() => hub.build(CFG, { versions: { claudia: { commit: sha, dir: path.join(fake, 'tidak-ada') } } }), /build-tenant\.js tidak ada/);
  fs.rmSync(fake, { recursive: true, force: true });
});

test('hub-versions: commit dari server, lalu build sebelumnya, lalu kode terbaru; isian aneh diabaikan', async () => {
  const hv = require('../tools/hub-versions');
  const { execSync } = require('child_process');
  const repo = path.join(__dirname, '..', '..', '..');
  const head = execSync('git rev-parse HEAD', { cwd: repo }).toString().trim();
  const reply = obj => ({ text: async () => JSON.stringify(obj) });
  const answers = {
    [EXEC(1)]: reply({ ok: true, v: 1, data: { api: 1, lib: { hash: 'x', commit: head } } }),
    [EXEC(2)]: reply({ ok: false, v: 1, error: 'Permintaan tidak valid.', code: 'unknown_fn' }),
  };
  const fetchImpl = async url => { if (answers[url]) return answers[url]; throw new Error('offline'); };
  assert.equal(await hv.askServer(EXEC(1), fetchImpl), head);
  assert.equal(await hv.askServer(EXEC(2), fetchImpl), '');
  assert.equal(await hv.askServer(EXEC(9), fetchImpl), '');
  assert.equal(await hv.askServer(EXEC(1), async () => reply({ ok: true, data: { lib: { commit: '../../etc' } } })), '', 'bukan sha 40 huruf');
  const prevFile = path.join(require('os').tmpdir(), 'xnk-prev-' + process.pid + '.json');
  fs.writeFileSync(prevFile, JSON.stringify({ 'claudia-2': { commit: head }, claudia: { commit: 'jelek' } }));
  const r = await hv.resolve(CFG, repo, { fetch: fetchImpl, previous: prevFile });
  assert.deepEqual(r.versions.claudia, { commit: head, source: 'server' }, 'commit = checkout ini: tanpa worktree');
  assert.deepEqual(r.versions['claudia-2'], { commit: head, source: 'sebelumnya' });
  const none = await hv.resolve(CFG, repo, { fetch: fetchImpl });
  assert.ok(!none.versions['claudia-2'] && none.notes.some(n => /claudia-2.*kode terbaru/.test(n)));
  fs.rmSync(prevFile, { force: true });
});

test('hub-verify (T-2221): build asli lolos; berkas yang rusak atau salah sambung ditolak sebelum tayang', () => {
  const { verifySite } = require('../tools/hub-verify');
  const os = require('os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xnk-site-'));
  hub.write(dir, hub.build(CFG).files);
  assert.deepEqual(verifySite(dir, CFG), []);
  const edit = (rel, fn) => fs.writeFileSync(path.join(dir, rel), fn(fs.readFileSync(path.join(dir, rel), 'utf8')));
  // /exec coach lain di config claudia, awalan penyimpanan hilang di portal, cache worker tertukar.
  edit('claudia/config.js', t => t.split(EXEC(1)).join(EXEC(2)));
  edit('claudia-2/klien/index.html', t => t.replace("'claudia-2:'", "'x:'"));
  edit('claudia/sw-app.js', t => t.replace('xnk-page-claudia~panel~', 'xnk-page-claudia-'));
  fs.rmSync(path.join(dir, 'claudia-2', 'lib-latest.json'));
  const p = verifySite(dir, CFG).join('\n');
  assert.match(p, /claudia \(panel\): config\.js tidak memanggil/);
  assert.match(p, /claudia\/config\.js memuat \/exec coach lain/);
  assert.match(p, /claudia-2 \(klien\): awalan penyimpanan/);
  assert.match(p, /claudia \(panel\): awalan cache/);
  assert.match(p, /claudia-2: lib-latest\.json/);
  fs.rmSync(path.join(dir, 'index.html'));
  assert.match(verifySite(dir, CFG).join('\n'), /index\.html tidak ada/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('pustaka sendiri (T-2222): gerakan, makanan, peta otot di /_lib/; halaman coach tidak memuatnya dari xnk.my.id', () => {
  const { files } = hub.build(CFG);
  for (const f of ['_lib/exercises/exercises.min.json', '_lib/exercises/howto.min.json', '_lib/exercises/langkah.min.json', '_lib/foods/foods.min.json', '_lib/figure/figure.min.json', '_lib/figure/rig.min.json', '_lib/figure/CREDITS.md']) assert.ok(f in files, f);
  // Fase AI Rilis 2a: video + poster gerakan ikut ke /_lib/exercises/media/, dan worker hub menyimpan poster dari situ.
  assert.ok('_lib/exercises/media/0739.mp4' in files && '_lib/exercises/media/0739.jpg' in files, 'media gerakan');
  assert.match(files['claudia/sw-app.js'], /MEDIA_BASE = self\.location\.origin \+ '\/_lib\/exercises\/media\/'/);
  const coach = Object.keys(files).filter(n => /^claudia(-2)?\//.test(n) && typeof files[n] === 'string');
  assert.ok(coach.every(n => !/https:\/\/xnk\.my\.id\/(exercises|foods|figure)\//.test(files[n])), 'tidak ada pustaka dari xnk.my.id');
  assert.ok(coach.some(n => files[n].includes('/_lib/exercises/exercises.min.json')), 'halaman memakai /_lib/');
  assert.match(files['claudia/sw-app.js'], /var LIBS = \[self\.location\.origin \+ '\/_lib\/exercises\/exercises\.min\.json'/, 'worker tetap mencocokkan alamat lengkap');
  new Function('self', files['claudia/sw-app.js'].match(/var LIBS = [\s\S]*?\];/)[0] + 'return LIBS;');   // tetap JavaScript yang sah
  assert.ok(!('_lib/exercises/exercises.min.json' in hub.build({ coaches: [] }).files), 'tanpa coach tidak perlu pustaka');
});

test('CSP (T-2223): halaman coach terkunci sumber skrip dan tujuan data; halaman depan dan 404 hanya skrip bersidik; tanpa Analytics XNK', () => {
  const crypto = require('crypto');
  const { files } = hub.build(CFG);
  for (const d of ['claudia/', 'claudia/klien/', 'claudia-2/']) {
    const html = files[d + 'index.html'];
    const head = html.slice(html.indexOf('<head>'));
    assert.ok(head.startsWith('<head>\n<meta http-equiv="Content-Security-Policy"'), d + ': CSP paling awal');
    assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'), d + ': CSP sebelum skrip apa pun');
    assert.ok(!/googletagmanager|G-93SRTYH3SG/.test(html), d + ': tanpa Google Analytics xnk.my.id');
  }
  for (const want of ["object-src 'none'", "base-uri 'none'", "frame-src 'none'", 'connect-src \'self\' data: blob: https://script.google.com']) assert.ok(hub.CSP_APP.includes(want), want);
  assert.ok(!/connect-src[^;]*(\*|https:)(;|\s|$)/.test(hub.CSP_APP), 'connect-src tanpa wildcard: data tidak bisa dikirim ke sembarang host');
  for (const f of ['index.html', '404.html']) {
    const html = files[f];
    const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
    assert.ok(m, f);
    assert.ok(!m[1].includes('unsafe-inline') || !/script-src[^;]*unsafe-inline/.test(m[1]), f + ': skrip tanpa unsafe-inline');
    for (const [, body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      assert.ok(m[1].includes(`'sha256-${crypto.createHash('sha256').update(body).digest('base64')}'`), f + ': sidik skrip inline cocok');
    }
  }
});

test('adminxnk (T-2234): halaman statis tanpa data, alamat XNK HQ dari hub.json, CSP ketat + Apps Script, nama di-escape', () => {
  const crypto = require('crypto');
  const PUSAT = 'https://script.google.com/macros/s/AKfycbPUSAT0000000000000000000/exec';
  assert.throws(() => hub.readHub({ pusatUrl: 'https://contoh.id/exec', coaches: [] }), /pusatUrl/);
  assert.throws(() => hub.readHub({ pusatUrl: EXEC(1), coaches: [{ slug: 'claudia', brand: 'C', exec: EXEC(1) }] }), /tidak boleh sama/);
  const cfg = Object.assign({}, CFG, { pusatUrl: PUSAT, coaches: [CFG.coaches[0], { slug: 'evil', brand: '</script><img src=x onerror=alert(1)>', exec: EXEC(3) }] });
  const html = hub.build(cfg).files['adminxnk/index.html'];
  assert.ok(html.includes(`var PUSAT = ${JSON.stringify(PUSAT)};`));
  assert.ok(!html.includes('</script><img'), 'nama usaha tidak bisa menutup <script>');
  assert.ok(!/\son[a-z]+="/.test(html), 'tanpa onclick');
  const csp = html.match(/content="([^"]+)"/)[1];
  assert.match(csp, /connect-src 'self' https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com/);
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
  for (const [, body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.ok(csp.includes(crypto.createHash('sha256').update(body).digest('base64')));
  assert.match(html, /noindex/);
  assert.match(html, /<title>XNK HQ<\/title>/);
  assert.ok(!/window\.(confirm|prompt)\(/.test(html), 'dialog sendiri, bukan window.confirm / prompt');
  assert.ok(hub.build(CFG).files['adminxnk/index.html'].includes('var PUSAT = "";'), 'tanpa pusatUrl: halaman memberi tahu, tidak memanggil apa pun');
});

test('adminxnk (T-3177): XNK HQ di mesin Supabase — alamat …/xnk-engine/hq, CSP hanya asal Supabase itu', () => {
  const HQ = 'https://fzxwcdlhxylzffmgfesu.supabase.co/functions/v1/xnk-engine/hq';
  assert.throws(() => hub.readHub({ pusatUrl: 'https://fzxwcdlhxylzffmgfesu.supabase.co/functions/v1/xnk-engine/xnk', coaches: [] }), /pusatUrl/);
  const html = hub.build(Object.assign({}, CFG, { pusatUrl: HQ })).files['adminxnk/index.html'];
  assert.ok(html.includes(`var PUSAT = ${JSON.stringify(HQ)};`));
  const csp = html.match(/content="([^"]+)"/)[1];
  assert.match(csp, /connect-src 'self' https:\/\/fzxwcdlhxylzffmgfesu\.supabase\.co;/);
  assert.ok(!csp.includes('script.google.com'));
});

test('adminxnk (HQ wave 4): with adminUrl the old address only forwards to xnkcoach.id, no data, no PUSAT', () => {
  const A = 'https://xnkcoach.id/adminxnk/';
  assert.throws(() => hub.readHub({ adminUrl: 'https://evil.example/adminxnk/', coaches: [] }), /adminUrl/);
  assert.throws(() => hub.readHub({ adminUrl: 'http://xnkcoach.id/adminxnk/', coaches: [] }), /adminUrl/);
  const html = hub.build(Object.assign({}, CFG, { adminUrl: A })).files['adminxnk/index.html'];
  assert.ok(html.includes(`location.replace(${JSON.stringify(A)})`));
  assert.ok(html.includes(`url=${A}`));
  assert.ok(!html.includes('PUSAT') && !html.includes('supabase'));
  assert.match(html.match(/content="([^"]+)"/)[1], /default-src 'self'/);
});

test('workflow Coach XNK: satu secret per job (secrets[matrix.secret]), tidak pernah toJSON(secrets)', () => {
  const root = path.join(__dirname, '..', '..', '..');
  const files = [path.join(__dirname, '..', 'hub-repo', '.github', 'workflows', 'coach.yml')]
    .concat(fs.readdirSync(path.join(root, '.github', 'workflows')).map(f => path.join(root, '.github', 'workflows', f)));
  for (const f of files) assert.ok(!/toJSON\(\s*secrets\s*\)/.test(fs.readFileSync(f, 'utf8')), f + ': GitHub menandai pengiriman semua secret sebagai berbahaya');
  const y = fs.readFileSync(files[0], 'utf8');
  assert.match(y, /CLASP_RC: \$\{\{ secrets\[matrix\.secret\] \}\}/);
  assert.match(y, /max-parallel: 1/);
  assert.match(y, /fail-fast: true/);
});

// T-2265: harga, form daftar WhatsApp, Instagram, coba demo, SEO.
const harga = require('../tools/hub-harga');
const PUSAT_SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'xnk-pusat', 'src', 'Pusat.gs'), 'utf8');

test('harga landing = harga XNK HQ (PUSAT_TIERS / PUSAT_SETUP / PUSAT_EXTRA_COACH / PUSAT_THANKS_MONTHS di Pusat.gs)', () => {
  const ctx = {};
  const one = re => PUSAT_SRC.match(re)[0];
  vm.runInNewContext(one(/var PUSAT_TIERS = \{[\s\S]*?\n\};/) + one(/var PUSAT_SETUP = \{[^\n]*\};/) + one(/var PUSAT_EXTRA_COACH = [^\n]*;/) +
    one(/var PUSAT_THANKS_MONTHS = \{[^\n]*\};/) +
    ';this.T = PUSAT_TIERS; this.S = PUSAT_SETUP; this.X = PUSAT_EXTRA_COACH; this.M = PUSAT_THANKS_MONTHS;', ctx);
  assert.deepEqual(JSON.parse(JSON.stringify({ tiers: ctx.T, setup: ctx.S, extraCoach: ctx.X, thanks: ctx.M })), harga.pusatShape(), 'ubah tools/hub-harga.js dan Pusat.gs bersama');
  // D90: tahunan = 10 × bulanan, lifetime = 36 × bulanan.
  for (const t of harga.TIERS) assert.deepEqual([t.tahunan, t.lifetime], [t.bulanan * 10, t.bulanan * 36], t.key);
  // Spasi tak terputus setelah "Rp" dan sebelum "jt": di kolom sempit angka tidak terpisah dari satuannya.
  assert.equal(harga.rp(149000), 'Rp\u00a0149.000');
  assert.equal(harga.rp(14900000), 'Rp\u00a014.900.000');
  assert.equal(harga.rpShort(1490000), 'Rp\u00a01,49\u00a0jt');
  assert.equal(harga.rpShort(2100000), 'Rp\u00a02,1\u00a0jt');
  assert.equal(harga.rpShort(124166.67), 'Rp\u00a0124rb');
  assert.equal(harga.mulai(), 'Gratis');
  assert.equal(harga.mulaiFakta(), 'Gratis sampai 3 klien');
});

test('landing: semua harga dari hub-harga.js, bulanan dan tahunan, setup, tabel perbandingan', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'hub-site', 'index.html'), 'utf8');
  assert.ok(!/Rp\s?\d/.test(src), 'hub-site/index.html tidak menulis harga sendiri');
  const html = hub.build(CFG).files['index.html'];
  for (const k of ['<!--HARGA-->', '<!--DAFTAR-->', '<!--/DAFTAR-->', '<!--PAKET-->', '<!--IG-->', '<!--IG-FOOT-->', '{{mulai}}', '{{mulaiFakta}}', '__WA__']) assert.ok(!html.includes(k), k);
  assert.deepEqual(harga.TIERS.map(t => t.key), ['free', 'starter', 'pro30', 'pro', 'studio']);
  for (const t of harga.TIERS) {
    const card = html.match(new RegExp(`<article class="card tier[^"]*" id="paket-${t.key}"[\\s\\S]*?</article>`))[0];
    assert.ok(card.includes(`href="#daftar" data-plan="${t.key}"`), t.key + ' tombol pilih');
    assert.ok(!card.includes('Bulan pertama gratis'), t.key + ': bulan pertama gratis dihapus (D88)');
    if (!t.bulanan) { assert.ok(card.includes('<p class="price"><b>Gratis</b></p>'), t.key + ' gratis'); continue; }
    assert.ok(card.includes(`<p class="price m"><b>${harga.rp(t.bulanan)}</b>`), t.key + ' bulanan');
    assert.ok(card.includes(`<p class="price y"><b>${harga.rp(t.tahunan)}</b>`), t.key + ' tahunan');
    assert.ok(html.includes(harga.rpShort(t.lifetime).replace('Rp\u00a0', 'Rp ')), t.key + ' lifetime');
  }
  assert.ok(!/beli putus/i.test(html), 'beli putus tidak dijual lagi');
  assert.ok(!/Setup Standar/.test(html), 'Setup Standar dihapus (D85)');
  assert.ok(/id="paket-studio"[\s\S]*?Rp\u00a099rb\/bulan per coach/.test(html), 'Studio: coach tambahan');
  assert.ok(/id="paket-pro30"[\s\S]{0,200}Disarankan/.test(html), 'Pro 30 disarankan');
  assert.ok(!html.includes('Paling dipilih'), 'tanpa klaim "paling dipilih"');
  for (const s of Object.values(harga.SETUP)) assert.ok(html.includes(`<b>${harga.rp(s.price)}</b>`), s.name);
  // Keputusan pemilik: halaman depan tidak menyebut Google atau spreadsheet (juga di data terstruktur dan tanya jawab).
  assert.ok(!/google|spreadsheet/i.test(html), 'halaman depan tidak menyebut Google / spreadsheet: ' + (html.match(/.{0,30}(google|spreadsheet).{0,30}/i) || [''])[0]);
  assert.ok(html.includes('Aplikasi dan tempat data khusus Anda kami siapkan tanpa biaya'), 'tempat data khusus disiapkan pemilik');
  // Fitur baru (Fase AD) dan program otomatis: Pro dan Studio saja; halaman info publik: semua paket.
  const row = name => html.match(new RegExp(`<tr><th scope="row">${name}</th>([\\s\\S]*?)</tr>`))[1].match(/aria-label="(Ya|Tidak)"/g).map(x => x.slice(12, -1));
  assert.deepEqual(row('Laporan PDF progres klien'), ['Tidak', 'Tidak', 'Ya', 'Ya', 'Ya']);
  assert.deepEqual(row('Program latihan otomatis'), ['Tidak', 'Tidak', 'Ya', 'Ya', 'Ya']);
  assert.deepEqual(row('Halaman info publik \\(paket, jam kosong, daftar\\)'), ['Ya', 'Ya', 'Ya', 'Ya', 'Ya']);
  assert.ok(html.includes('<li>' + harga.mulaiFakta() + '</li>') && html.includes('<dd>' + harga.mulai() + '</dd>'), 'hero dan ringkasan: mulai gratis');
  assert.ok(!/<meta name="description" content="[^"]*Rp/.test(html), 'deskripsi: tanpa harga (tidak terpotong di Google)');
});

test('landing: form daftar membuka WhatsApp (hanya kontak wa.me), Instagram, coba demo', () => {
  const html = hub.build(CFG).files['index.html'];
  assert.ok(html.includes('<form id="df" data-wa="https://wa.me/6281234567890"'), 'form memakai nomor kontak');
  assert.match(html, /<select id="df-paket" name="paket"><option value="">Belum tahu<\/option><option value="free">Free<\/option><option value="starter">Starter<\/option><option value="pro30">Pro 30<\/option><option value="pro">Pro Unlimited<\/option><option value="studio">Studio<\/option><\/select>/);
  assert.ok(!/<form[^>]*action=/.test(html.match(/<form id="df"[^>]*>/)[0]), 'form tidak dikirim ke server');
  // Kontak bukan wa.me / tanpa kontak: tidak ada form, halaman tetap jadi.
  const web = hub.build(Object.assign({}, CFG, { contactUrl: 'https://contoh.com/kontak' })).files['index.html'];
  assert.ok(!web.includes('id="df"') && web.includes('daftar-alt') && web.includes('href="https://contoh.com/kontak"'));
  const none = hub.build({ coaches: [] }).files['index.html'];
  assert.ok(!none.includes('id="df"') && none.includes('daftar-alt') && !none.includes('Hubungi XNK'));
  // Instagram (opsional).
  assert.ok(!html.includes('instagram.com'), 'tanpa instagramUrl tidak ada tautan');
  const ig = hub.build(Object.assign({}, CFG, { instagramUrl: 'https://www.instagram.com/jiz.dan/' })).files['index.html'];
  assert.ok(ig.includes('href="https://www.instagram.com/jiz.dan/" rel="noopener"><svg class="i" aria-hidden="true"><use href="#i-insta"/></svg>@jiz.dan</a>'));
  assert.ok(ig.includes('<a href="https://www.instagram.com/jiz.dan/" rel="noopener">Instagram</a>'), 'tautan di kaki halaman');
  for (const bad of ['javascript:alert(1)', 'http://instagram.com/jiz', 'https://evil.com/instagram.com/x', 'https://instagram.com/a"b', 'https://instagram.com/']) {
    assert.throws(() => hub.readHub({ coaches: [], instagramUrl: bad }), /instagramUrl/, bad);
  }
  // Coba demo: demo xnk.my.id (data contoh), tab baru.
  assert.ok(html.includes('href="https://xnk.my.id/demo/" target="_blank" rel="noopener"'));
  assert.ok(html.includes('href="https://xnk.my.id/demo/?klien" target="_blank" rel="noopener"'));
  for (const im of ['img/coach-klien.jpg', 'img/coach-laporan.jpg']) assert.ok(html.includes(`src="${im}"`) && im in hub.build(CFG).files, im);
});

test('landing: data terstruktur, robots.txt dan sitemap.xml', () => {
  const cfg = { contactUrl: CFG.contactUrl, coaches: CFG.coaches.concat([
    { slug: 'budi', brand: 'Budi', exec: EXEC(3), inactive: true },
    { slug: 'andi-baru', brand: 'Andi <b>', exec: EXEC(4), aliases: ['andi'] },
  ]) };
  const { files } = hub.build(cfg);
  const html = files['index.html'];
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.equal(ld.length, 4);
  for (const t of ld) assert.ok(!t.includes('<'), 'tanpa < mentah');
  const all = ld.map(t => JSON.parse(t)), by = k => all.find(o => o['@type'] === k);
  const app = by('SoftwareApplication'), faq = by('FAQPage');
  assert.ok(by('Organization') && by('WebSite'));
  assert.ok(files['llms.txt'].startsWith('# XNK') && files['llms.txt'].includes('/claudia/info/') && !files['llms.txt'].includes('/budi/'));
  assert.equal(app['@type'], 'SoftwareApplication');
  assert.deepEqual(app.offers.map(o => [o.name, Number(o.price), o.priceCurrency]), harga.TIERS.map(t => [t.name, t.bulanan, 'IDR']));
  assert.equal(faq['@type'], 'FAQPage');
  assert.equal(faq.mainEntity.length, (html.match(/<details><summary>/g) || []).length);
  assert.ok(faq.mainEntity.every(q => q.name && q.acceptedAnswer.text && !/<|&amp;/.test(q.name + q.acceptedAnswer.text)));
  // CSP: data terstruktur tidak dijalankan, jadi tidak perlu sidik; skrip yang dijalankan tetap bersidik.
  assert.ok(!/script-src[^;]*unsafe-inline/.test(html));
  const robots = files['robots.txt'];
  for (const l of ['Disallow: /adminxnk/', 'Disallow: /claudia/', 'Allow: /claudia/info/', 'Allow: /andi-baru/info/', 'Sitemap: https://xnk.web.id/sitemap.xml']) assert.ok(robots.split('\n').includes(l), l);
  assert.ok(!robots.includes('/budi/') && !robots.includes('/andi/'), 'coach tidak aktif dan alamat lama tidak disebut (noindex sendiri)');
  const locs = [...files['sitemap.xml'].matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  // Tanpa halaman depan: canonical-nya xnkcoach.id (Zan 2027-01-01).
  assert.deepEqual(locs, ['https://xnk.web.id/claudia/info/', 'https://xnk.web.id/claudia-2/info/', 'https://xnk.web.id/andi-baru/info/']);
});

test('landing (T-2265, tampilan baru): masuk di lembar, fitur bertab, huruf sendiri, gerak aman', () => {
  const { files } = hub.build(CFG);
  const html = files['index.html'];
  // Masuk = <dialog id="masuk"> dengan form nama coach dan daftar coach; #masuk dan tautan lama tetap membukanya.
  const sheet = html.match(/<dialog class="sheet" id="masuk"[\s\S]*?<\/dialog>/);
  assert.ok(sheet, 'lembar Masuk ada');
  for (const id of ['id="f"', 'id="slug"', 'id="coaches"', 'href="/claudia/info/"', 'id="masuk-x"']) assert.ok(sheet[0].includes(id), 'di lembar Masuk: ' + id);
  assert.ok((html.match(/href="#masuk"/g) || []).length >= 3, 'beberapa tautan membuka Masuk');
  // Fitur: 11 tab (7 coach, 4 klien), satu layar HP; semua gambar (src dan data-src) ikut dibangun.
  const tabs = html.match(/role="tab"[^>]*data-g="(coach|klien)"/g) || [];
  assert.equal(tabs.length, 11);
  assert.equal(tabs.filter(t => /data-g="coach"/.test(t)).length, 7);
  for (const m of html.matchAll(/(?:src|data-src)="(img\/[^"]+)"/g)) assert.ok(m[1] in files, m[1]);
  assert.equal((html.match(/class="cap2[^"]*" data-k=/g) || []).length, 11, 'satu keterangan per tab');
  // Angka di tab Program tidak boleh melebihi isi aplikasi.
  const lib = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'exercises', 'exercises.min.json'), 'utf8')).items.filter(x => !x.h);
  assert.ok(html.includes('Lebih dari 1.400 gerakan, 400 di antaranya dengan video') && lib.length > 1400 && lib.filter(x => x.v).length >= 400);
  assert.ok(html.includes('<b>30</b>template') && (JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'pt-scheduler', 'tools', 'program-templates.json'), 'utf8')).templates || []).length === 30);
  // Huruf dari situs sendiri (tanpa Google Fonts), lisensi OFL ikut; slug "fonts" dipakai sistem.
  for (const f of ['fonts/inter-tight.woff2', 'fonts/jetbrains-mono.woff2', 'fonts/OFL-InterTight.txt', 'fonts/OFL-JetBrainsMono.txt']) assert.ok(f in files, f);
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(html), 'tanpa Google Fonts');
  assert.match(hub.slugError('fonts'), /dipakai sistem/);
  const own = new Function(files['sw.js'].match(/var OWN = .*;/)[0] + ' return OWN;')();
  assert.ok(own.test('/fonts/inter-tight.woff2') && !own.test('/fonts/OFL-InterTight.txt'), 'service worker menyimpan huruf untuk tanpa sinyal');
  // Gerak: hanya bila tidak "kurangi gerakan"; pita berjalan dan isi dekoratif disembunyikan dari pembaca layar.
  assert.match(html, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(html, /<div class="marq" aria-hidden="true">/);
  assert.match(html, /<span class="vh">5 aplikasi\. 1 coach\. Capek\.<\/span><span class="mg" aria-hidden="true">/);
  assert.match(html, /<div class="dock" id="dock" aria-hidden="true" inert>/);
  // Bagian lama "Cara kerja" sudah masuk ke Daftar (4 langkah); tidak ada tautan ke bagian yang hilang.
  for (const m of html.matchAll(/href="#([a-z-]+)"/g)) assert.ok(html.includes('id="' + m[1] + '"'), 'tujuan tautan ada: #' + m[1]);
});

test('halaman kota: /personal-trainer/<kota>/ untuk pencarian lokal, di sitemap dan llms.txt', () => {
  const { files } = hub.build({ coaches: [
    { slug: 'satu', brand: 'Satu Fit', exec: EXEC(1), place: { name: 'Gym A', city: 'Purwokerto' } },
    { slug: 'dua', brand: 'Dua', exec: EXEC(2), place: { name: 'Gym B', city: 'Purwokerto' } },
    { slug: 'tiga', brand: 'Tiga', exec: EXEC(3), place: { name: 'Gym C', city: 'Jakarta Selatan' }, inactive: true },
  ] });
  const p = files['personal-trainer/purwokerto/index.html'];
  assert.ok(p && p.includes('<title>Personal Trainer Purwokerto · 2 coach</title>') && p.includes('/satu/info/') && p.includes('/dua/info/'));
  assert.ok(!files['personal-trainer/jakarta-selatan/index.html'], 'coach tidak aktif tidak dihitung');
  assert.ok(files['personal-trainer/index.html'].includes('/personal-trainer/purwokerto/'));
  // Zan 2027-01-01: the old hub stays open, but names xnkcoach.id as the real address, so these pages are not in its sitemap.
  assert.ok(p.includes('<link rel="canonical" href="https://xnkcoach.id/personal-trainer/purwokerto/">'));
  assert.ok(files['index.html'].includes('<link rel="canonical" href="https://xnkcoach.id/">'));
  assert.ok(!files['sitemap.xml'].includes('/personal-trainer/'));
  assert.ok(files['llms.txt'].includes('Personal Trainer Purwokerto'));
  assert.ok(files['satu/info/index.html'].includes('<title>Satu Fit · Personal Trainer Purwokerto</title>'));
  assert.match(hub.slugError('personal-trainer') || '', /./);
});

test('coach dengan situs sendiri (url): halaman info + pengalih, tanpa aplikasi', () => {
  const PROD = 'https://script.google.com/macros/s/AKfycbyVOm1Csc7UmCxPe3buHUkZkIaskguIRgT8dvTJw_aaTAX5UYY_-irjDi1X6vOD1BgJ/exec';
  const { files } = hub.build({ coaches: [{ slug: 'jizdan', brand: 'Coach Yandura', exec: PROD, url: 'https://xnkbooking.my.id/', klienUrl: 'https://book.xnkbooking.my.id/', place: { name: 'XNK Gym', city: 'Purwokerto' } }] });
  const info = files['jizdan/info/index.html'];
  assert.ok(info.includes('<title>Coach Yandura · Personal Trainer Purwokerto</title>') && info.includes('https://book.xnkbooking.my.id/'));
  assert.ok(files['jizdan/index.html'].includes('url=https://xnkbooking.my.id/') && files['jizdan/klien/index.html'].includes('url=https://book.xnkbooking.my.id/'));
  assert.ok(!Object.keys(files).some(n => n.startsWith('jizdan/') && /sw-app|lib-latest/.test(n)));
  assert.ok(files['personal-trainer/purwokerto/index.html'].includes('/jizdan/info/'));
  assert.ok(files['index.html'].includes('xnkbooking.my.id'));
  assert.throws(() => hub.build({ coaches: [{ slug: 'jizdan', brand: 'X', exec: PROD, url: 'http://x.id' }] }), /url/);
  const b = hub.build({ coaches: [{ slug: 'jizdan', brand: 'Jizdan', exec: PROD, url: 'https://xnkbooking.my.id/', klienUrl: 'https://book.xnkbooking.my.id/', panelUrl: 'https://xnk.my.id/', infoUrl: 'https://xnkbooking.my.id/', place: { name: 'Wellness Gym', city: 'Purwokerto' } }] }).files;
  assert.ok(b['jizdan/index.html'].includes('url=https://xnk.my.id/'));
  assert.ok(b['jizdan/info/index.html'].includes('url=https://xnkbooking.my.id/') && b['jizdan/info/index.html'].includes('noindex'));
  assert.ok(b['jizdan/klien/index.html'].includes('url=https://book.xnkbooking.my.id/'));
  assert.ok(b['personal-trainer/purwokerto/index.html'].includes('href="https://xnkbooking.my.id/"') && !b['sitemap.xml'].includes('/jizdan/'));
});

test('T-3140: coach yang pindah = pengalih yang membawa login miliknya saja; coach lain tidak berubah', () => {
  const ENG = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/claudia';
  const moved = { app: 'https://app.xnkcoach.id/claudia/', exec: ENG };
  const before = hub.build(CFG).files;
  const cfg = { contactUrl: CFG.contactUrl, coaches: [Object.assign({}, CFG.coaches[0], { moved }), CFG.coaches[1]] };
  const { files } = hub.build(cfg);
  for (const [sub, kind] of [['', 'panel'], ['klien/', 'klien']]) {
    const html = files[`claudia/${sub}index.html`];
    const to = sub ? moved.app + sub : 'https://coach.xnkcoach.id/claudia/';   // owner 2026-12-16: panel on coach.xnkcoach.id
    assert.ok(html.includes(JSON.stringify(to)), sub + ' ke alamat baru');
    assert.ok(html.includes('localStorage.getItem("claudia:" + k)'), sub + ' login milik claudia: saja');
    assert.ok(html.includes('r.scope.indexOf(location.origin + "/claudia/") === 0'), sub + ' worker /claudia/ saja');
    assert.ok(html.includes('k.indexOf("xnk-page-claudia~") === 0'), sub + ' cache claudia saja (bukan claudia-2)');
    assert.ok(!/script-src[^;]*unsafe-inline/.test(html) && html.includes('name="robots" content="noindex"'), sub + ' CSP ketat, noindex');
    assert.ok(!html.includes('fonts.googleapis') && !html.includes('>XNK<') && html.includes('<span>Claudia Fit</span>'), sub + ' nama coach, tanpa font luar');
    assert.ok(!html.includes(EXEC(1)) && !files[`claudia/${sub}config.js`], sub + ' tanpa aplikasi lama');
    assert.ok(files[`claudia/${sub}sw-app.js`].includes(`var PREFIX = "xnk-page-claudia~${kind}~";`), sub + ' worker pembersih');
  }
  // The checker in the hub workflow must accept what the builder writes (2026-12-17: it still expected app.xnkcoach.id).
  const fs = require('fs'), dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'hub-'));
  hub.write(dir, files);
  const problems = require('../tools/hub-verify').verifySite(dir, cfg);
  assert.deepEqual(problems.filter(p => p.includes('claudia/')), []);
  const info = files['claudia/info/index.html'];
  assert.ok(info.includes(ENG) && !info.includes(EXEC(1)) && info.includes('https://app.xnkcoach.id/claudia/klien/'), 'info: data dari mesin baru, daftar ke portal baru');
  assert.match(info, /connect-src 'self' https:\/\/abcdefghijklmnopqrst\.supabase\.co;/);
  for (const n of Object.keys(before).filter(n => n.startsWith('claudia-2/'))) assert.equal(String(files[n]), String(before[n]), n);
  for (const bad of [{ app: 'https://app.xnkcoach.id/claudia', exec: ENG }, { app: moved.app, exec: EXEC(9) }, { app: moved.app }]) {
    assert.throws(() => hub.readHub({ coaches: [Object.assign({}, CFG.coaches[0], { moved: bad })] }), /moved\./);
  }  // A coach's own domain (Vinna: coachvin.my.id) may be the new address too.
  const own = { app: 'https://coachvin.my.id/', exec: ENG };
  const f2 = hub.build({ contactUrl: CFG.contactUrl, coaches: [Object.assign({}, CFG.coaches[0], { moved: own }), CFG.coaches[1]] }).files;
  assert.ok(f2['claudia/klien/index.html'].includes(JSON.stringify('https://coachvin.my.id/klien/')), 'own domain klien');
});

test('T-3140: build-tenant CLI builds an own-domain site on the engine when config.json names it', () => {
  const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own-'));
  const ENG = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/vinna';
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ exec: ENG, brand: 'Coach Vinna' }));
  cp.execFileSync(process.execPath, [path.join(__dirname, '..', 'tools', 'build-tenant.js'), path.join(dir, 'out'), '--config', path.join(dir, 'config.json')]);
  assert.ok(fs.readFileSync(path.join(dir, 'out', 'config.js'), 'utf8').includes(ENG));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ exec: 'https://evil.example.com/x', brand: 'X' }));
  assert.throws(() => cp.execFileSync(process.execPath, [path.join(__dirname, '..', 'tools', 'build-tenant.js'), path.join(dir, 'out2'), '--config', path.join(dir, 'config.json')], { stdio: 'pipe' }));
});

test('T-3140: hub-edit pindah / batal-pindah; simpan tetap membawa "moved"', () => {
  const E = require('../tools/hub-edit');
  const ENG = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/claudia';
  const r = E.edit(CFG, 'pindah', { slug: 'claudia', app: '', engine: ENG });
  assert.deepEqual(r.cfg.coaches.find(c => c.slug === 'claudia').moved, { app: 'https://app.xnkcoach.id/claudia/', exec: ENG });
  assert.ok(E.edit(r.cfg, 'simpan', { slug: 'claudia', accent: 'biru' }).cfg.coaches.find(c => c.slug === 'claudia').moved);
  assert.equal(E.edit(r.cfg, 'batal-pindah', { slug: 'claudia' }).cfg.coaches.find(c => c.slug === 'claudia').moved, undefined);
  assert.throws(() => E.edit(CFG, 'pindah', { slug: 'claudia', engine: 'https://evil.example.com/x' }), /moved\.exec/);
  assert.throws(() => E.edit(CFG, 'pindah', { slug: 'budi', engine: ENG }), /tidak ada/);
});
