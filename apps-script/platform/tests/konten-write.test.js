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
test('the editor: a claim needs proof that is really in the paper; better lines keep their shape, the rest is named', () => {
  const W = require('../adapters/konten-write.js');
  const q = { kind: 'coach', title: 'Protein', sources: [{ pick: true, quotes: ['Protein beyond 1.62 g/kg/day resulted in no further gains in FFM.'] }, { pick: false, quotes: ['Excess protein is stored as calories.'] }] };
  const s = [{ layout: 'title', headline: 'Durasi proteinmu pas?', body: '', points: [] }, { layout: 'number', headline: '1,62 g', body: 'Di atas ini ototnya tidak bertambah lagi.', points: [] }, { layout: 'list', headline: 'Lewat dari itu?', body: '', points: ['Otot tidak bertambah lagi', 'Cuma jadi kalori', 'Bikin ginjal rusak'] }, { layout: 'vs', headline: '', body: '', points: ['Mitos: Makin banyak makin bagus', 'Fakta: Menurunkan lemak'] }];
  const l = W.slideLines(s), t = l.map(x => x.text); assert.deepEqual(t.slice(0, 4), ['Durasi proteinmu pas?', 'Di atas ini ototnya tidak bertambah lagi.', 'Lewat dari itu?', 'Otot tidak bertambah lagi']);
  const a = [{ n: 1, janggal: true, ganti: 'Proteinmu sudah pas?' }, { n: 2, klaim: true, bukti: 'resulted in no further gains', ganti: 'jangan dipakai' }, { n: 4, klaim: true, bukti: 'no further gains in FFM' }, { n: 5, klaim: true, bukti: 'is stored as calories', ganti: 'Secukupnya saja' }, { n: 6, klaim: true, bukti: '' }, { n: 8, klaim: true, bukti: '', ganti: 'Ada batasnya' }];
  const marks = W.editSlides(s, l, W.judge(q, t, a)); assert.deepEqual(marks.map(m => [m.i, m.f, m.text, m.safe]), [[2, 1, 'Cuma jadi kalori', 'Secukupnya saja'], [2, 2, 'Bikin ginjal rusak', ''], [3, 1, 'Fakta: Menurunkan lemak', 'Fakta: Ada batasnya']], 'proof from a paper that is not chosen does not count');
  assert.deepEqual([s[0].headline, s[1].body, s[2].points, s[3].points], ['Proteinmu sudah pas?', 'Di atas ini ototnya tidak bertambah lagi.', ['Otot tidak bertambah lagi', 'Cuma jadi kalori', 'Bikin ginjal rusak'], ['Mitos: Makin banyak makin bagus', 'Fakta: Menurunkan lemak']], 'clumsy wording is fixed, an unproven line stays as it was written');
  W.putMarks(s, marks); assert.deepEqual(s[2].cek.map(c => [c.f, c.text, c.safe]), [['points', 'Cuma jadi kalori', 'Secukupnya saja'], ['points', 'Bikin ginjal rusak', '']]); assert.equal(s[0].cek, undefined);
  const h = [{ headline: 'Kardio tiap hari boros', layout: 'title', points: [] }]; W.editSlides(h, W.slideLines(h), [{ bad: false, to: 'Kardio itu boros' }], 'Kardio tiap hari boros'); assert.equal(h[0].headline, 'Kardio tiap hari boros', 'the chosen hook is never reworded');
  assert.deepEqual(W.judge(q, ['a'], null), [{ bad: false, to: '' }], 'no answer changes nothing');
  assert.deepEqual(W.judge(q, ['Mitos: makin banyak makin bagus'], [{ n: 1, klaim: true, bukti: '' }]), [{ bad: false, to: '' }], 'a myth is there to be denied');
  assert.match(W.editPrompt(q, t).prompt, /no further gains/); assert.doesNotMatch(W.editPrompt(q, t).prompt, /stored as calories/); assert.match(W.editPrompt({ kind: 'coach' }, t).prompt, /Riset: tidak ada/);
  const cap = 'Sekitar 1,62 gram per kg sudah cukup.\n\nLebih dari itu jadi lemak semua! Punyamu berapa? 💪', cl = W.sentences(cap);
  assert.deepEqual(cl.slice(0, 3), ['Sekitar 1,62 gram per kg sudah cukup.', 'Lebih dari itu jadi lemak semua!', 'Punyamu berapa?']);
  assert.deepEqual(W.editText(cap, cl, [{ bad: true, to: '' }, { bad: true, to: 'Lebih dari itu, ototnya tidak bertambah lagi.' }, {}]), { text: cap, marks: [{ text: cl[0], safe: '', app: false }, { text: cl[1], safe: 'Lebih dari itu, ototnya tidak bertambah lagi.', app: false }] });
  assert.equal(W.editText(cap, cl, [{}, {}, { to: 'Kamu berapa?' }]).text.includes('Kamu berapa?'), true);
});
test('hooks: an opinion needs a paper, a story only the owner’s own answers, the chosen one is the cover word for word', () => {
  const W = require('../adapters/konten-write.js'), paper = { id: 'a', pick: true, answer: 'Cukup.', quotes: ['beyond 1.62 g/kg/day no further gains'] };
  assert.deepEqual(W.hookStyles({ kind: 'coach' }), ['tanya']); assert.deepEqual(W.hookStyles({ kind: 'coach', sources: [paper] }), ['opini', 'tanya']);
  assert.deepEqual(W.hookStyles({ kind: 'coach', sources: [Object.assign({}, paper, { pick: false })], answers: 'Pernah' }), ['tanya', 'cerita']); assert.deepEqual(W.hookStyles({ kind: 'xnk' }), ['opini', 'tanya']);
  const all = JSON.stringify({ alur: ['1. Orang kira makin banyak makin bagus.', 'Ada batasnya.', 'Cek dulu porsimu.'], hook: [{ gaya: 'opini', teks: 'Protein segunung itu boros' }, { gaya: 'cerita', teks: 'Klienku minum whey tiga kali' }, { gaya: 'tanya', teks: 'Protein segini cukup nggak?' }, { gaya: 'tanya', teks: 'Kenapa semua orang selalu salah hitung protein mereka?' }, { gaya: 'tanya', teks: 'Naik 90 kg?' }] });
  const r = W.parseStory(all, { kind: 'coach' }); assert.deepEqual(r.hooks.map(x => x.style), ['tanya'], 'no paper: no opinion; no answers: no story; too long or a made-up number: gone'); assert.equal(r.story.split('\n')[0], 'Orang kira makin banyak makin bagus.');
  assert.deepEqual(W.parseStory(all, { kind: 'coach', sources: [paper], answers: 'Klienku minum whey terus' }).hooks.map(x => x.style), ['opini', 'cerita', 'tanya']);
  assert.equal(W.parseStory('{"alur":["a","b"],"hook":[{"gaya":"tanya","teks":"Cukup nggak?"}]}', { kind: 'coach' }), null, 'three sentences or nothing');
  const s = { layout: 'list', headline: 'Lain', points: ['a', 'b'], source: '' }; W.putHook(s, 'Protein segini cukup nggak?'); assert.deepEqual([s.layout, s.headline, s.points], ['title', 'Protein segini cukup nggak?', []]);
  const c = W.carouselPrompt({ kind: 'coach', idea: 'x', count: 5, hook: 'Cukup nggak?', story: 'Satu\nDua\nTiga', screens: [], pics: [] }).prompt; assert.match(c, /headline persis "Cukup nggak\?"/); assert.match(c, /Alur yang sudah disetujui/); assert.match(c, /sambung/);
});
test('angles: about the body only with a paper; an own experience comes from the owner’s words only; flow check in the editor', () => {
  const W = require('../adapters/konten-write.js'), p = { kind: 'coach', papers: [{ id: 'x1', answer: 'Cukup.' }], said: [] };
  const r = W.parseAngles(JSON.stringify({ sudut: [{ dugaan: 'Makin banyak makin bagus', sudut: 'Menurutku protein berlebihan tidak menambah otot', riset: 1 }, { dugaan: 'x', sudut: 'Menurutku protein berlebihan bikin otot turun', riset: 7 }, { dugaan: 'Gym itu buat yang kuat', sudut: 'Menurutku malu di gym itu wajar', riset: 0 }] }), p);
  assert.deepEqual(r.angles.map(x => x.paper), ['x1', '']);
  const m = { text: 'x', said: 'klienku tidur lebih cepat', max: 20 }; assert.equal(W.parseMine('{"kalimat":"Di klienku, tidurnya jadi lebih cepat."}', m).text, 'Di klienku, tidurnya jadi lebih cepat.');
  assert.equal(W.parseMine('{"kalimat":"Latihan bikin tidur lebih cepat."}', m), null, 'a general rule is not an experience'); assert.equal(W.parseMine('{"kalimat":"Di klienku, 90 persen tidur cepat."}', m), null, 'no new numbers');
  const S = [{ headline: 'A' }, { headline: 'B' }, { headline: 'C' }]; assert.match(W.editPrompt({ kind: 'coach' }, ['A'], S).prompt, /"lompat":0/); assert.doesNotMatch(W.editPrompt({ kind: 'coach' }, ['A']).prompt, /lompat/);
  const t = W.parseThreads('{"threads":"Satu. Dua.","pembuka":["Tiga?","Satu."],"balasan":"Kalau kamu?"}'); assert.deepEqual(t, { threads: 'Satu. Dua.', alts: ['Tiga?'], reply: 'Kalau kamu?' });
});
test('titles: at most 6 words; longer ones are shortened, or named when that fails', () => {
  const W = require('../adapters/konten-write.js');
  const s = [{ layout: 'title', headline: 'Satu dua tiga empat lima enam', points: [] }, { layout: 'title', headline: 'Satu dua tiga empat lima enam tujuh', points: [] }, { layout: 'vs', headline: '', points: ['Mitos: satu dua tiga empat lima enam tujuh', 'Fakta: pendek'] }];
  const long = W.longTitles(s); assert.deepEqual(long.map(x => [x.i, x.k]), [[1, -1], [2, 0]]);
  W.shorten(s, long, ['Satu dua tiga empat lima enam tujuh delapan', 'Whey itu wajib']);
  assert.deepEqual([s[1].headline, s[2].points[0]], ['Satu dua tiga empat lima enam tujuh', 'Mitos: Whey itu wajib']);
  assert.deepEqual(['Fokus Pada Angka Cukup', 'Coba XNK Coach Gratis', 'COBA GRATIS 14 HARI', 'Protein itu Cukup', 'Kapan? Coba Hari Ini'].map(h => W.parseSlide(JSON.stringify({ headline: h }), 'title').headline), ['Fokus pada angka cukup', 'Coba XNK Coach gratis', 'COBA GRATIS 14 HARI', 'Protein itu Cukup', 'Kapan? Coba hari ini']);
  assert.match(W.factCheck({ slides: s, idea: 'x' })[0], /Judul slide 2 lebih dari 6 kata/);
});

test('cut-outs: only the ones in the library, a joke of a few words, and an XNK post closes with the address', () => {
  const pics = [{ id: 'k', type: 'lepas', name: 'Kucing sinis' }, { id: 'm', type: 'meme', name: 'Homer' }], answer = JSON.stringify({ slides: [
    { layout: 'cut', headline: '4 set', body: 'Per otot, per minggu.', joke: 'segini doang', pic: 'kucing sinis', paper: 1 }, { layout: 'cut', headline: 'A', pic: 'Homer', joke: 'x' }, { layout: 'cut', headline: 'B', pic: 'tidak ada' },
    { layout: 'pic', headline: 'C', pic: 'Kucing sinis', hand: 'halo' }, { layout: 'cut', headline: 'Kamu ngelatih', body: 'Gratis 14 hari di xnkcoach.id/daftar', joke: 'satu dua tiga empat lima enam tujuh', pic: 'Kucing sinis' }] });
  const of = kind => parseCarousel(answer, [], { kind, pics, sources: [] }).slides, x = of('xnk'), c = of('coach');
  assert.deepEqual(x.map(s => s.layout), ['cut', 'pic', 'title', 'cut', 'cut']);
  assert.deepEqual([x[0].pic, x[0].joke, x[1].joke, x[3].body], ['k', 'segini doang', '', 'halo']);
  assert.equal(x[4].joke, 'satu dua tiga empat lima enam'); assert.equal(x[4].body, 'Gratis 14 hari di xnkcoach.id/daftar'); assert.equal(c[4].body, 'Gratis 14 hari di xnkcoach.id/daftar');
  assert.equal(parseCarousel('{"slides":[{"layout":"title","headline":"A"},{"layout":"cut","headline":"B","pic":"x"}]}', [], { pics }).slides[1].layout, 'end');
  assert.deepEqual(parseSlide('{"headline":"Baru","body":"b","joke":"lah"}', 'cut'), { headline: 'Baru', hand: '', body: 'b', joke: 'lah', points: undefined });
});
