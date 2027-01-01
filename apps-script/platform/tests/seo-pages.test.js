'use strict';
// SEO / GEO 2027-01-01: coach data in the HTML (coach-data.js, build-hub infoFill), feature pages and 404 (build-fitur.js),
// English share tags (seoEnglish), province as city.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = path.join(__dirname, '..', '..');
const { coachData } = require('../tools/coach-data.js');
const fitur = require('../tools/build-fitur.js');
const harga = require(path.join(R, 'xnk-library', 'tools', 'hub-harga.js'));
const { buildXnkcoach } = require(path.join(R, 'pt-scheduler', 'tools', 'build-xnkcoach.js'));
const PNG = Buffer.from('iVBORw0KGgo=', 'base64');
const COACH = { id: 'C1', name: 'Budi <Fit>', phone: '628123456789', headline: 'Latihan beban', bio: 'Melatih sejak 2015.', specialty: 'Kekuatan, Mobility', experience: '10 tahun', certifications: [], achievements: [],
  instagram: '@budi.fit', photo: 'https://drive.google.com/thumbnail?id=abc&sz=w400', rating: { count: 4, min: 3, avg: 4.8, dist: [3, 1, 0, 0, 0], recent: [{ stars: 5, text: 'Sabar', name: 'S***' }] } };
const PRICES = { categories: [{ id: 'regular', label: 'Regular' }], packages: [{ namaPaket: 'Regular 10', kategori: 'regular', harga: 1500000, jumlahSesi: 10 }] };

test('coach-data: phone and ID stay out, the photo is a data URL, a failing coach is left out after one retry', async () => {
  const tries = {};
  let now = 0, most = 0;
  const get = async (url, o) => {
    most = Math.max(most, ++now); await new Promise(f => setTimeout(f, 2)); now--;
    if (!o.body) { assert.match(url, /sz=w1000/); return { ok: true, headers: new Map([['content-type', 'image/png']]), arrayBuffer: async () => PNG }; }
    tries[url] = (tries[url] || 0) + 1;
    if (url === 'bad') throw new Error('mati');
    return { json: async () => ({ ok: true, data: JSON.parse(o.body).fn === 'getCoaches' ? [COACH] : PRICES }) };
  };
  const d = await coachData([{ slug: 'budi', exec: 'ok' }, { slug: 'rusak', exec: 'bad' }], get);
  assert.deepEqual(Object.keys(d), ['budi']);
  assert.equal(tries.bad, 2);   // one call per try: the prices are not asked for when the profile fails
  assert.equal(most, 1);        // never two calls at once, coaches use the same server
  assert.equal(JSON.stringify(d).includes('628123456789'), false);
  assert.equal(d.budi.coaches[0].id, undefined);
  assert.match(d.budi.photo, /^data:image\/png;base64,/);
});

test('coach page: bio, rating, packages and price are in the HTML and the structured data; no phone number, no rating markup', () => {
  const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'xnkhub-'));
  const exec = n => 'https://script.google.com/macros/s/AKfycb' + n + '123456789012/exec';
  fs.writeFileSync(path.join(hub, 'hub.json'), JSON.stringify({ coaches: [{ slug: 'budi', brand: 'Budi Fit', exec: exec('Budi'), place: { name: 'Tanjung Pinang', city: 'Kepulauan Riau' } },
    { slug: 'sari', brand: 'Sari', exec: exec('Sari') }] }));
  const out = buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), hub, enSite: true, support: 'x@example.com', coachData: { budi: { coaches: [COACH], prices: PRICES, photo: 'data:image/png;base64,AAAA' } } });
  const rd = f => fs.readFileSync(path.join(out, f), 'utf8');
  const body = rd('budi/index.html').replace(/<script[\s\S]*?<\/script>/g, '');
  for (const t of ['Melatih sejak 2015.', 'Regular 10', 'Rp 1.500.000', 'Rp 150.000', '4,8', 'Budi &lt;Fit&gt;', 'Mulai Rp 150.000 per sesi.']) assert.ok(body.includes(t), t);
  assert.equal(rd('budi/index.html').includes('628123456789'), false);
  const ld = [...rd('budi/index.html').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])).find(o => /#coach$/.test(o['@id']));
  assert.equal(ld.makesOffer[0].price, '1500000');
  assert.equal(ld.employee.name, 'Budi <Fit>');
  assert.deepEqual(ld.employee.sameAs, ['https://www.instagram.com/budi.fit/']);
  assert.equal(JSON.stringify(ld).includes('aggregateRating'), false);
  // A page without data is still complete.
  assert.ok(rd('sari/index.html').includes('Sari'));
  // The province typed as the city: the place name is the city, the old address leads there.
  assert.ok(fs.existsSync(path.join(out, 'personal-trainer/tanjung-pinang/index.html')));
  assert.match(rd('_redirects'), /^\/personal-trainer\/kepulauan-riau\/ \/personal-trainer\/tanjung-pinang\/ 301$/m);
  const job = JSON.parse(rd('og-jobs.json')).find(j => j.out.endsWith('budi.jpg')).spec;
  assert.deepEqual(job.facts, [['150K', 'mulai per sesi'], ['4,8', '4 ulasan']]);
  assert.match(job.photo, /^data:/);

  // Every page: one title, description, canonical and share image that exists; the sitemap lists pages that exist.
  const urls = [...rd('sitemap.xml').matchAll(/<loc>https:\/\/xnkcoach\.id\/([^<]*)<\/loc>/g)].map(m => m[1]);
  assert.equal(new Set(urls).size, urls.length);
  for (const u of ['en/signup/', 'fitur/booking/', 'en/features/get-clients/']) assert.ok(urls.includes(u), u);
  for (const u of urls) {
    const h = rd(u + 'index.html');
    assert.ok(h.includes(`<link rel="canonical" href="https://xnkcoach.id/${u}">`), u);
    assert.equal((h.match(/<meta property="og:title"/g) || []).length, 1, u);
    const img = h.match(/<meta property="og:image" content="https:\/\/xnkcoach\.id\/([^"]+)">/);
    assert.ok(img && fs.existsSync(path.join(out, img[1])), u + ' og:image');
    if (/^en\/(|signup\/|help\/|terms\/|features\/.*)$/.test(u)) assert.match(img[1], /-en\.jpg$/, u);
    // hreflang goes both ways
    for (const [, l, to] of h.matchAll(/<link rel="alternate" hreflang="(id|en)" href="https:\/\/xnkcoach\.id\/([^"]*)">/g)) assert.ok(rd(to + 'index.html').includes(`href="https://xnkcoach.id/${u}"`), `${u} → ${l} ${to}`);
  }
  // The landing leads to the feature pages, in its own language.
  for (const f of fitur.fiturList(true)) assert.ok(rd(f.lang === 'en' ? 'en/index.html' : 'index.html').includes(`href="/${f.dir}/"`), f.dir);
  assert.match(rd('404.html'), /noindex/);
  assert.ok(rd('llms.txt').includes('/fitur/booking/') && rd('llms.txt').includes('/en/features/booking/'));
});

test('feature pages: both languages match, short titles, existing pictures, plans from hub-harga.js, no dietitian promise', () => {
  const a = fitur.TEXT.id.pages, b = fitur.TEXT.en.pages;
  assert.equal(a.length, 5);
  a.forEach((p, i) => { for (const k of ['tiles', 'steps', 'plan', 'faq', 'shots']) assert.equal(p[k].length, b[i][k].length, p.key + ' ' + k); assert.deepEqual(p.plan.map(x => x[0]), b[i].plan.map(x => x[0])); });
  for (const [n, h] of Object.entries(fitur.fiturFiles({ en: true, harga }))) {
    assert.ok(h.match(/<title>([^<]*)/)[1].length <= 60, n);
    assert.ok(h.match(/name="description" content="([^"]*)/)[1].length <= 160, n);
    for (const [, src] of h.matchAll(/<img src="\/img\/([^"]+)"/g)) if (!/^logo/.test(src)) assert.ok(fs.existsSync(path.join(R, 'xnk-library', 'hub-site', 'img', src)), src);
    assert.equal(/<script/.test(h), false);
  }
  assert.equal(fitur.planOf(harga, 'Program latihan otomatis'), 'Pro 30');
  assert.equal(fitur.planOf(harga, 'Poster jam kosong'), '');
  assert.throws(() => fitur.planOf(harga, 'Tidak ada'), /COMPARE/);
});

test('city pages and the maker page: real content from the coach, words only when they are true, old addresses lead on', () => {
  const kota = require('../tools/build-kota.js');
  const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'xnkhub-'));
  const exec = n => 'https://script.google.com/macros/s/AKfycb' + n + '123456789012/exec';
  fs.writeFileSync(path.join(hub, 'hub.json'), JSON.stringify({ coaches: [{ slug: 'budi', brand: 'Coach Budi', exec: exec('Budi'), place: { name: 'Gym A', city: 'Yogyakarta' } },
    { slug: 'sari', brand: 'Sari', exec: exec('Sari'), place: { name: 'Tuban', city: 'Tuban' } }] }));
  const visit = { categories: PRICES.categories, packages: PRICES.packages.concat({ namaPaket: 'Home Visit', kategori: 'regular', harga: 200000, jumlahSesi: 1 }) };
  const build = prices => buildXnkcoach({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xnkcoach-')), hub, enSite: true, support: 'x@example.com', coachData: { budi: { coaches: [COACH], prices, photo: '' } } });
  const out = build(visit), rd = (f, d) => fs.readFileSync(path.join(d || out, f), 'utf8');
  const jogja = rd('personal-trainer/yogyakarta/index.html'), tuban = rd('personal-trainer/tuban/index.html');
  assert.match(jogja, /<title>Personal Trainer Jogja \(Yogyakarta\)/);
  assert.match(jogja, /<h1>Personal Trainer di Jogja<\/h1>/);
  for (const t of ['Coach Budi', 'Gym A', 'Rp 1.500.000', 'Home Visit', 'Ke rumah', 'datang ke rumah di Jogja']) assert.ok(jogja.includes(t), t);
  assert.equal(jogja.includes('628123456789'), false);
  assert.equal(jogja.includes('aggregateRating'), false);
  // Nothing is promised that no coach on the page offers.
  const plain = rd('personal-trainer/yogyakarta/index.html', build(PRICES));
  for (const h of [plain, tuban]) assert.equal(/ke rumah|online\?|lansia|wanita/i.test(h.replace(/daftar online/g, '')), false);
  assert.equal(/Berapa harga|Rp /.test(tuban), false);
  assert.ok(tuban.includes('Yogyakarta (Jogja)'));
  // The maker page: the full name once, both ways linked, founder of the organisation.
  const me = rd(kota.MAKER + '/index.html');
  assert.match(me, /<title>Coach Yandura Jizdan, pembuat XNK Coach<\/title>/);
  assert.equal(me.split('Yandura Jizdan Hasya Husnayain').length, 2);
  for (const u of ['https://xnkbooking.my.id/tentang/', 'https://www.instagram.com/jiz.dan/']) assert.ok(me.includes(`href="${u}"`), u);
  assert.match(rd('_redirects'), /^\/tentang\/? \/tentang\/yandura-jizdan\/ 30[12]$/m);
  assert.ok(rd('index.html').includes(`/${kota.MAKER}/`) && rd('sitemap.xml').includes(`/${kota.MAKER}/`));
  for (const f of ['personal-trainer/index.html', 'personal-trainer/tuban/index.html', kota.MAKER + '/index.html']) {
    assert.equal(/<script(?! type="application\/ld\+json")/.test(rd(f)), false, f);
    assert.ok(rd(f).match(/name="description" content="([^"]*)/)[1].length <= 170, f);
  }
});

test('free, studio and article pages: plan facts from hub-harga.js, prices from the coaches, every source used and listed', () => {
  const H = require('../tools/build-halaman.js');
  const hubBuild = require(path.join(R, 'xnk-library', 'tools', 'build-hub.js'));
  const exec = n => 'https://script.google.com/macros/s/AKfycb' + n + '123456789012/exec';
  const hub = hubBuild.readHub({ coaches: ['budi', 'sari', 'tono'].map(s => ({ slug: s, brand: 'Coach ' + s, exec: exec(s), place: { name: 'Gym', city: 'Tuban' } })) });
  const one = { namaPaket: '1 Sesi', kategori: 'regular', harga: 200000, jumlahSesi: 1 }, pair = { namaPaket: '1 Sesi Couple', kategori: 'regular', harga: 90000, jumlahSesi: 1 };
  const data = Object.fromEntries(['budi', 'sari', 'tono'].map((s, i) => [s, { coaches: [COACH], prices: { categories: PRICES.categories, packages: [Object.assign({}, PRICES.packages[0], { harga: 1000000 + i * 500000 }), one].concat(i ? [] : pair) }, photo: '' }]));
  const files = H.halamanFiles({ origin: 'https://xnkcoach.id', hub, data, now: Date.parse('2027-01-02') });
  assert.equal(Object.keys(files).length, 7);
  for (const [n, h] of Object.entries(files)) {
    assert.ok(h.match(/<title>([^<]*)/)[1].length <= 60, n);
    assert.ok(h.match(/name="description" content="([^"]*)/)[1].length <= 165, n);
    assert.equal(/<script(?! type="application\/ld\+json")/.test(h), false, n);
    assert.equal(h.includes('628123456789'), false, n);
    // Each source mark leads to a listed source, and each listed paper is used.
    const used = new Set([...h.matchAll(/href="#s(\d+)"/g)].map(m => m[1])), listed = new Set([...h.matchAll(/<li id="s(\d+)">/g)].map(m => m[1]));
    assert.deepEqual([...used].sort(), [...listed].sort(), n);
  }
  const free = files['aplikasi/gratis/index.html'], studio = files['aplikasi/manajemen-gym/index.html'], cost = files['artikel/biaya-personal-trainer/index.html'];
  assert.ok(free.includes('3 klien aktif') && free.includes('Coba Pro 14 hari'));
  assert.ok(studio.includes(harga.rp(harga.TIERS.find(t => t.key === 'studio').bulanan)) && /Akses pintu/.test(studio) && /Kasir/.test(studio));
  assert.match(cost, /dari harga yang dipasang 3 coach di XNK Coach, Januari 2027/);
  assert.ok(cost.includes('Rp\u00a090.000 / sesi') && cost.includes('1 sesi saja Rp\u00a0200.000'));
  assert.ok((files['artikel/program-gym-pemula/index.html'].match(/<li id="s\d+">/g) || []).length >= 5);
  // Too few prices: no range is claimed.
  assert.equal(/Rp\s?\d+\.\d{3} \/ sesi/.test(H.halamanFiles({ origin: 'https://xnkcoach.id', hub, data: null })['artikel/biaya-personal-trainer/index.html']), false);
});

test('nearby towns (T-4002): a page only for a complete coach and a real city, home and woman only when chosen', () => {
  const kota = require('../tools/build-kota.js');
  const hubBuild = require(path.join(R, 'xnk-library', 'tools', 'build-hub.js'));
  const exec = n => 'https://script.google.com/macros/s/AKfycb' + n + '123456789012/exec';
  const hub = hubBuild.readHub({ coaches: [['budi', 'Purwokerto'], ['sari', 'Tuban']].map(([s, city]) => ({ slug: s, brand: 'Coach ' + s, exec: exec(s), place: { name: 'Gym ' + s, city } })) });
  const coach = (slug, more) => ({ coaches: [Object.assign({}, COACH, { bio: 'Melatih.', photo: 'https://lh3.googleusercontent.com/a', towns: ['banjarnegara', 'Tuban', 'Purwokerto', 'Kota Murah Sekali', 'Cilacap', 'Kebumen'] }, more)], prices: PRICES, photo: '' });
  const g = kota.townGroups(hub, { budi: coach('budi') });
  assert.deepEqual(Object.keys(g).sort(), ['banjarnegara', 'cilacap', 'purwokerto', 'tuban'], 'max 5 towns, no invented name, own city once');
  assert.equal(g.banjarnegara.city, 'Banjarnegara');
  assert.deepEqual([g.tuban.coaches.length, [...g.tuban.visit]], [2, ['budi']]);
  for (const more of [{ bio: '' }, { photo: '' }, { towns: undefined }]) assert.deepEqual(Object.keys(kota.townGroups(hub, { budi: coach('budi', more) })).sort(), ['purwokerto', 'tuban'], JSON.stringify(more));
  assert.deepEqual(Object.keys(kota.townGroups(hub, { budi: Object.assign(coach('budi'), { prices: null }) })).sort(), ['purwokerto', 'tuban']);
  // A team: a colleague without a photo adds nothing, the coach with a photo and a bio does.
  const team = coach('budi', { towns: ['Cilacap'] }); team.coaches.push(Object.assign({}, team.coaches[0], { name: 'Rina', photo: '', towns: ['Kebumen'] }));
  assert.deepEqual(Object.keys(kota.townGroups(hub, { budi: team })).sort(), ['cilacap', 'purwokerto', 'tuban']);
  const page = (data, k) => kota.kotaFiles(hub, { origin: 'https://xnkcoach.id', data })['personal-trainer/' + k + '/index.html'];
  const plain = page({ budi: coach('budi', { homeVisit: 'tidak' }) }, 'banjarnegara');
  assert.ok(plain.includes('Melatih di Banjarnegara, dari ') && !/wanita|ke rumah/i.test(plain) && !plain.includes('Di mana latihannya?'));
  const full = page({ budi: coach('budi', { homeVisit: 'ya', woman: true }) }, 'banjarnegara');
  assert.ok(full.includes('Coach wanita') && full.includes('Apakah ada personal trainer wanita di Banjarnegara?') && full.includes('Ke rumah'));
});
