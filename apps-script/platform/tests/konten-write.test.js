'use strict';
// What the AI writer of XNK Konten asks and reads back (adapters/konten-write.js). Pure.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseJson, parseCarousel, parseSlide, parseCaption, parseThreads, parseStyle, styleCheck, styleText, cleanStyle, carouselPrompt } = require('../adapters/konten-write.js');

const style = { suara: 'aku, santai', cta: 'Coba gratis di xnkcoach.id/daftar', larangan: ['gila', 'wajib', 'coach PT'], hindari: ['hitung mundur', 'harga promo', 'nama pemilik'], emoji: 'satu' };

test('JSON is found inside fences and chatter', () => {
  assert.deepEqual(parseJson('Ini:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJson('[1,2]'), [1, 2]);
  assert.equal(parseJson('tidak ada'), null);
  assert.equal(parseJson('{rusak'), null);
});

test('carousel: layouts fixed, last slide is the end, screens matched by name', () => {
  const screens = [{ id: 's1', name: 'Booking · pilih jam' }];
  const r = parseCarousel('{"title":"Booking tanpa chat","slides":[{"layout":"phone","headline":"Satu","hand":"a","screen":"booking · PILIH jam"},{"layout":"aneh","headline":"Dua","screen":"x"},{"layout":"end","headline":"COBA GRATIS"},{"layout":"title","headline":"Tiga"}]}', screens);
  assert.equal(r.title, 'Booking tanpa chat');
  assert.equal(r.slides.length, 4);
  assert.deepEqual(r.slides.map((s) => s.layout), ['phone', 'title', 'title', 'end']);
  assert.equal(r.slides[0].screen, 's1');
  assert.equal(r.slides[1].screen, '');
});

test('carousel: a number slide without a number becomes a title slide', () => {
  const r = parseCarousel('{"slides":[{"layout":"number","headline":"7 chat"},{"layout":"number","headline":"Sering dihujani chat?"},{"layout":"end","headline":"C"}]}', []);
  assert.deepEqual(r.slides.map((s) => s.layout), ['number', 'title', 'end']);
});

test('carousel: no gallery means no phone slides; junk is refused', () => {
  const r = parseCarousel('{"slides":[{"layout":"phone","headline":"A"},{"layout":"phone","headline":"B"}]}', []);
  assert.deepEqual(r.slides.map((s) => s.layout), ['title', 'end']);
  assert.equal(parseCarousel('{"slides":[]}', []), null);
  assert.equal(parseCarousel('halo', []), null);
});

test('long text is clipped', () => {
  const r = parseSlide(JSON.stringify({ headline: 'x'.repeat(300), hand: 'y'.repeat(300) }));
  assert.equal(r.headline.length, 90);
  assert.equal(r.hand.length, 40);
  assert.equal(parseSlide('{"headline":" "}'), null);
});

test('caption and style answers', () => {
  assert.deepEqual(parseCaption('{"caption":" Halo ","hashtags":["a","#B","b"]}'), { caption: 'Halo', hashtags: '#a #B' });
  assert.deepEqual(parseCaption(JSON.stringify({ caption: 'Halo\n\n#a #b #c #d #e #f' })), { caption: 'Halo', hashtags: '#a #b #c #d #e' }, 'tags at the end move out, five at most');
  assert.deepEqual(parseThreads('{"threads":" Halo "}'), { threads: 'Halo' });
  assert.equal(parseThreads('halo'), null);
  assert.equal(parseCaption('{"caption":""}'), null);
  assert.deepEqual(parseStyle('{"ok":false,"issues":["Kaku"]}'), { issues: ['Kaku'] });
  assert.equal(parseStyle('tidak'), null);
});

test('prompt carries the style text and the screen names', () => {
  const p = carouselPrompt({ idea: 'booking', pillar: 'built', notes: 'Dipakai 3 coach', count: 6, style: 'Suara: aku.', screens: [{ id: 's1', name: 'Jadwal' }] });
  assert.match(p.system, /^Suara: aku\./);
  assert.match(p.prompt, /"Jadwal"/);
  assert.match(p.prompt, /Jumlah slide: 6/);
  assert.match(p.prompt, /Pilar: Built by a Coach: .+\nCatatan:\nDipakai 3 coach\n/);
  assert.match(p.system, /Jangan mengarang pengalaman/);
  assert.equal(p.json, true);
});

test('style check without AI: only what breaks the rules', () => {
  assert.deepEqual(styleCheck(style, { slides: [{ headline: 'Klien pilih jam sendiri', hand: 'jam kosong' }], caption: 'Aku capek chat bolak-balik.\nCoba gratis di xnkcoach.id/daftar' }), []);
  const bad = styleCheck(style, { slides: [{ headline: 'Ini gila', hand: '' }], caption: 'Kamu wajib coba, cuma Rp 50.000 🔥🔥' });
  assert.deepEqual(bad, ['Kata terlarang: "gila", "wajib"', 'Ada harga atau promo', 'Belum pakai suara "aku"', 'CTA xnkcoach.id/daftar belum ada di caption', 'Emoji terlalu banyak (2)']);
  assert.deepEqual(styleCheck(style, { slides: [{ headline: 'Bergilas' }] }), [], 'whole words only');
  assert.deepEqual(styleCheck({}, { slides: [{ headline: 'Tinggal 3 hari lagi' }] }), ['Ada hitung mundur']);
});

test('a health claim asks for its source; talk about the app does not', () => {
  const say = 'Klaim kesehatan perlu sumber (cari riset dulu)', has = (caption, slides) => styleCheck({ cta: 'xnkcoach.id/daftar' }, { caption: caption + '\nxnkcoach.id/daftar', slides }).includes(say);
  assert.equal(has('', [{ headline: 'Kenapa sarapan sebelum gym itu penting?', hand: '' }]), true);
  assert.equal(has('Nutrisi yang pas sebelum gym itu kunci performa mereka.'), true);
  assert.equal(has('Protein cukup meningkatkan massa otot.\nSumber: Morton dkk., 2018'), false);
  assert.equal(has('Catatan latihan klien ada di satu tempat. Klien pilih jam sendiri.'), false);
});

test('a list number is not a big number', () => {
  const r = parseCarousel('{"slides":[{"layout":"number","headline":"1. Isi Bensin"},{"layout":"number","headline":"7 chat"},{"layout":"end","headline":"C"}]}', []);
  assert.deepEqual(r.slides.map((s) => s.layout), ['title', 'number', 'end']);
});

test('style fields: cleaned, and turned into text for the AI', () => {
  const s = cleanStyle({ suara: ' aku ', larangan: 'gila, wajib\nmurah', emoji: 'x', panjang: 'sedang', evil: 1 });
  assert.deepEqual([s.suara, s.larangan, s.emoji, s.evil], ['aku', ['gila', 'wajib', 'murah'], 'satu', undefined]);
  assert.match(styleText(s), /^Suara: aku\.\nKata terlarang: "gila", "wajib", "murah"\.\nMaksimal 1 emoji\.\nCaption sedang/);
});

test('list and two sides: their lines are read, unusable ones become a plain title', () => {
  const r = parseCarousel(JSON.stringify({ slides: [{ layout: 'list', headline: 'Mulai dari sini', points: ['1. Protein di tiap makan', 'Catat tiga hari', '', 'Baru whey', 'Empat', 'Lima'], hand: 'x' }, { layout: 'vs', points: ['Mitos: Whey itu wajib', 'Fakta: Makanan biasa juga cukup'], paper: 1 }, { layout: 'vs', headline: 'Kurang satu', points: ['Mitos: A'] }, { layout: 'end', headline: 'Punyamu?' }] }), []).slides;
  assert.deepEqual(r.map(x => [x.layout, x.headline, x.points]), [['list', 'Mulai dari sini', ['Protein di tiap makan', 'Catat tiga hari', 'Baru whey', 'Empat']], ['vs', '', ['Mitos: Whey itu wajib', 'Fakta: Makanan biasa juga cukup']], ['title', 'Kurang satu', []], ['end', 'Punyamu?', []]]);
  const W = require('../adapters/konten-write.js');
  assert.deepEqual(W.parseSlide('{"points":["Dulu: A","Sekarang: B"]}', 'vs').points, ['Dulu: A', 'Sekarang: B']); assert.equal(W.parseSlide('{"headline":"A","points":["satu"]}', 'list'), null);
});
test('the editor: long titles and wrong claims are replaced in the same shape, unusable fixes are left out', () => {
  const W = require('../adapters/konten-write.js');
  const s = [{ layout: 'title', headline: 'Satu dua tiga empat lima enam', points: [] }, { layout: 'title', headline: 'Satu dua tiga empat lima enam tujuh', points: [] }, { layout: 'vs', headline: '', points: ['Mitos: satu dua tiga empat lima enam tujuh', 'Fakta: pendek'] }];
  const long = W.longTitles(s); assert.deepEqual(long.map(x => [x.i, x.k]), [[1, -1], [2, 0]]);
  W.applyFixes(s, [{ n: 2, headline: 'Satu dua tiga empat lima enam tujuh delapan' }, { n: 3, points: ['Mitos: Whey itu wajib', 'Fakta: pendek'] }, { n: 9, headline: 'x' }, null]);
  const t = [{ layout: 'list', headline: 'Lewat dari itu?', hand: '', body: '', points: ['Tidak tambah otot', 'Hanya jadi kalori'], source: 'Morton' }, { layout: 'number', headline: '1,62 g', hand: '', body: 'Batas maksimalnya.', points: [], source: 'Morton' }, { layout: 'title', headline: 'Udah pas?', hand: 'ingat ya', body: '', points: [], source: '' }];
  W.applyFixes(t, [{ n: 1, points: ['Otot tidak bertambah lagi', 'Cukup itu cukup'] }, { n: 2, headline: 'Segini cukup', body: 'Di atas ini ototnya tidak bertambah lagi.' }, { n: 3, headline: 'Punyamu sudah pas?', body: 'tambahan' }]);
  assert.deepEqual(t.map(x => [x.headline, x.hand, x.body, x.points.join('; '), x.source]), [['Lewat dari itu?', '', '', 'Otot tidak bertambah lagi; Cukup itu cukup', 'Morton'], ['1,62 g', '', 'Di atas ini ototnya tidak bertambah lagi.', '', 'Morton'], ['Punyamu sudah pas?', 'ingat ya', '', '', '']]);
  const src = [{ pick: true, by: 'Morton dkk.', year: 2018, journal: 'BJSM', type: 'meta', answer: 'Cukup', quotes: ['No further gains.'] }];
  assert.match(W.editPrompt({ kind: 'coach', sources: src }, t).prompt, /No further gains[\s\S]*Kutipan riset/); assert.match(W.editPrompt({ kind: 'coach' }, t).prompt, /tidak ada riset/);
  assert.deepEqual([s[1].headline, s[2].points[0]], ['Satu dua tiga empat lima enam tujuh', 'Mitos: Whey itu wajib']);
  assert.deepEqual(['Fokus Pada Angka Cukup', 'Coba XNK Coach Gratis', 'COBA GRATIS 14 HARI', 'Protein itu Cukup', 'Kapan? Coba Hari Ini'].map(h => W.parseSlide(JSON.stringify({ headline: h }), 'title').headline), ['Fokus pada angka cukup', 'Coba XNK Coach gratis', 'COBA GRATIS 14 HARI', 'Protein itu Cukup', 'Kapan? Coba hari ini']);
  assert.match(W.factCheck({ slides: s, idea: 'x' })[0], /Judul slide 2 lebih dari 6 kata/);
});
