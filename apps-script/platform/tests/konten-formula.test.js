'use strict';
// XNK Konten, Phase AX: the shapes of a carousel, how an answer is poured into them, ideas, and the app's own screens.
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../konten/formula.js'), S = require('../konten/slides.js'), L = require('../konten/layar.js'), W = require('../adapters/konten-write.js'), Fk = require('../adapters/konten-fakta.js'), J = require('../tools/layar-shot.js');

const PAPER = { id: 'p1', pick: true, by: 'Zhang dkk.', year: 2025, journal: 'Sports Med', type: 'meta', studies: 19, strength: 'kuat', topic: 'otot', answer: 'Superset menghemat waktu.', quotes: ['We included 19 studies with 313 participants. Time fell by 36% and volume by 7%.'] };
const PICS = [1, 2, 3].map(n => ({ id: 'c' + n, type: 'lepas', name: 'Kucing ' + n })), SCR = L.list('xnk', []);
const write = (key, slides, o) => W.parseCarousel(JSON.stringify({ title: 'Judul', slides }), SCR, Object.assign({ kind: F.get(key).kind || 'coach', pics: PICS, sources: [PAPER], formula: F.get(key) }, o));
const blankOf = key => F.get(key).slides.map((x, i) => ({ headline: 'Judul ' + i, body: 'Satu kalimat.' }));

test('every formula uses slides and looks that exist, never the same look twice in a row, and fits the ten slides of a carousel', () => {
  assert.equal(new Set(F.LIST.map(x => x.key)).size, F.LIST.length); assert.equal(F.LIST.length, 14);
  for (const f of F.LIST.filter(x => x.slides)) {
    assert.ok(F.GROUPS.includes(f.group) && f.slides.length >= 3 && f.slides.length <= 10, f.key);
    for (const [lay, look, say] of f.slides) { assert.ok(S.LOOKS[lay], f.key + ' ' + lay); assert.ok(!look || S.LOOKS[lay].some(x => x[0] === look), f.key + ' ' + lay + look); assert.ok(say); }
    const plan = S.plan(f.slides.map(x => ({ layout: x[0], look: x[1], headline: 'Satu' })), 2);
    plan.forEach((x, i) => { if (i && f.key !== 'dualayar' && f.key !== 'salah') assert.notEqual(f.slides[i][0] + x, f.slides[i - 1][0] + plan[i - 1], f.key + ' slide ' + (i + 1)); });
  }
});

test('"Pilihkan": only what fits, by the words of the idea, and not the last one again', () => {
  const c = { kind: 'coach', idea: 'Berapa set per minggu?', papers: 1, numbers: 3, used: [] };
  assert.equal(F.choose(c).key, 'tangga'); assert.equal(F.choose(c).key, F.choose(c).key);
  assert.notEqual(F.choose(Object.assign({}, c, { used: ['tangga'] })).key, 'tangga');
  for (const k of F.LIST) { const r = F.choose({ kind: 'coach', idea: k.sub, used: [] }); assert.ok(!r.need.papers && !r.need.answers, 'no paper, no story: ' + r.key); }
  assert.equal(F.choose({ kind: 'coach', idea: 'dulu aku burnout', answers: 1, used: [] }).key, 'cerita');
  assert.ok(F.choose({ kind: 'xnk', idea: 'jadwal' }).slides === null, 'without screens only the plain shape is left');
  const own = [{ key: 'my-1', name: 'Punyaku', kind: 'coach', slides: [['cut', 'a', 'x'], ['end', 'a', 'y']] }];
  assert.ok(F.all('coach', own).some(x => x.key === 'my-1' && x.group === 'Punyaku')); assert.ok(!F.all('xnk', own).some(x => x.key === 'my-1'));
  assert.equal(F.lacks(F.get('dualayar'), { pairs: 1 }), 'Butuh layar aplikasi.');
});

test('an answer is poured into the formula: order and kinds are fixed, too few slides is no answer', () => {
  const l = blankOf('tangga'); l[1].points = ['4 set: mulai nambah', '10 set: pas*', '18 set: masih nambah*', 'tanpa angka arti']; l[3].points = ['Hari | Set | Total', '2 hari | 5 set | 99', '3 hari | 3,5 set | 1', 'rusak | satu'];
  const r = write('tangga', l).slides;
  assert.deepEqual(r.map(x => x.layout), ['cut', 'step', 'cut', 'table', 'cut']);
  assert.deepEqual(r[1].points, ['4 set: mulai nambah', '10 set: pas*', '18 set: masih nambah'], 'one marked step');
  assert.deepEqual(r[3].points, ['Hari | Set | Total', '2 hari | 5 set | 10', '3 hari | 3,5 set | 10,5'], 'the product is ours');
  assert.equal(new Set(r.filter(x => x.pic).map(x => x.pic)).size, 3, 'another picture on each slide, also when the AI names none');
  assert.equal(write('tangga', l.slice(0, 4)), null);
  l[1].points = ['ngawur']; assert.equal(write('tangga', l).slides[1].layout, 'title');
  assert.equal(write('tangga', l, { pics: [] }).slides[4].layout, 'end');
});

test('figures of a paper: how many studies comes from us, other numbers only when the abstract has them', () => {
  const b = blankOf('bedah'); b[1] = { headline: 'Ini risetnya', body: 'Hasilnya mirip.', paper: 1, points: ['313: orang', '900: gym', '40: studi'] }; b[2].points = ['Biasa: lebih lama', 'Superset: lebih singkat'];
  const s = write('bedah', b).slides;
  assert.deepEqual(s[1].points, ['19: studi', '313: orang']); assert.match(s[1].source, /^Zhang/); assert.deepEqual([s[2].layout, s[2].look], ['vs', 'c']);
  const c = blankOf('batang'); c[1].points = ['Waktu: 36%', 'Volume: 7%', 'Otot: 50%']; assert.deepEqual(write('batang', c).slides[1].points, ['Waktu: 36%', 'Volume: 7%']);
  c[1].points = ['Waktu: 36%', 'Otot: 50%']; assert.equal(write('batang', c).slides[1].layout, 'title', 'one real number is no chart');
});

test('app formulas: two phones show both sides, the glass needs a place to stand, an invented chat says so', () => {
  const d = blankOf('dualayar'); d[1].screen = 'Jadwal coach'; d[2].screen = 'Susun program'; d[2].screen2 = 'Latihan klien'; d[3].screen = 'Poster coach';
  const r = write('dualayar', d).slides;
  assert.deepEqual([r[1].screen, r[1].screen2, r[1].look], ['app:c-jadwal', 'app:k-jadwal', 'e'], 'the client side is found by itself'); assert.equal(r[2].screen2, 'app:k-latihan'); assert.deepEqual([r[3].look, r[3].screen2], ['c', undefined]);
  assert.match(r[4].body, /xnkcoach\.id\/daftar$/);
  const g = blankOf('langkah'); g[1].screen = 'Jadwal coach'; assert.equal(write('langkah', g).slides[1].look, 'c'); g[1].screen = 'Susun program'; assert.equal(write('langkah', g).slides[1].look, 'f');
  const c = blankOf('chat'); c[0].points = ['Klien: besok bisa?', 'Coach: jam 5', 'Sistem: pesan dihapus'];
  const s = write('chat', c).slides[0]; assert.deepEqual(s.points, ['Klien: besok bisa?', 'Aku: jam 5']); assert.equal(s.body, 'Contoh chat'); assert.equal(write('chat', c, { answers: 'ini nyata' }).slides[0].body, '');
});

test('a series: the cover says which part, the last slide leads to the next one', () => {
  const r = write('simpan', Object.assign(blankOf('simpan'), { 1: { headline: 'Simpan', points: ['a', 'b', 'c'] } }), { part: { n: 1, of: 3, next: 'Cara baginya', others: [] } }).slides;
  assert.equal(r[0].joke, 'bagian 1/3'); assert.equal(r[2].body, 'Lanjut di bagian 2: Cara baginya');
  assert.equal(W.parseSeries('{"bagian":[{"judul":"a","ide":"b"}]}'), null);
});

test('one slide again: its lines are read the same way, and the editor may not break them', () => {
  assert.deepEqual(W.parseSlide('{"headline":"Cari barismu","points":["Mau kuat -> Berat","x"]}', 'pick'), null);
  assert.deepEqual(W.parseSlide('{"headline":"Cari barismu","points":["Mau kuat -> Berat","Mepet => Drop set"]}', 'pick').points, ['Mau kuat → Berat', 'Mepet → Drop set']);
  const s = [{ layout: 'pick', headline: 'Cari', points: ['Mau kuat → Beban super berat'] }, { layout: 'table', headline: 'Tabel', points: ['a | b', '1 | 2'] }], l = W.slideLines(s);
  assert.deepEqual(l.map(x => x.text), ['Cari', 'Mau kuat → Beban super berat', 'Tabel'], 'a table is not judged line by line');
  W.editSlides(s, l, [{}, { to: 'Beban berat' }, {}]); assert.equal(s[0].points[0], 'Mau kuat → Beban berat');
});

test('a dietitian is the owner\'s own service: in Coach posts about food, never in an XNK post', () => {
  const sys = (kind, idea) => W.carouselPrompt({ kind, idea }).system;
  assert.match(sys('coach', 'Makan malam bikin gemuk?'), /dietisien/); assert.doesNotMatch(sys('coach', 'Berapa set buat dada?'), /dietisien/); assert.doesNotMatch(sys('xnk', 'Rencana makan klien'), /dietisien/i);
  assert.ok(!Fk.TEXTS.some(x => /dietisien/i.test(x))); assert.ok(!L.list('xnk', []).some(x => x.side === 'g' || /dietisien/i.test(x.name)));
});

test('a client question loses who asked it', () => {
  const t = F.anon('[12/12/26, 10.11] Sari Wulandari: Halo coach, nama saya Sari Wulandari, WA 0812-3456-7890 @sari.w sari@mail.com\nkalau lagi haid boleh latihan berat nggak?');
  assert.doesNotMatch(t, /sari|wulandari|0812|@|mail/i); assert.match(t, /kalau lagi haid boleh latihan berat nggak\?$/);
  for (const q of ['Boleh makan nasi malam?', 'Aku 60 kg, butuh protein berapa?', 'Squat 100 kg itu bagus nggak?']) assert.equal(F.anon(q), q);
});

test('ideas: nothing that was posted about, subjects in turn, new features first', () => {
  const papers = [['a', 'otot', 'Dua kali seminggu sudah cukup untuk otot.'], ['b', 'otot', 'Istirahat panjang menambah otot sedikit.'], ['c', 'protein', 'Protein total sehari paling menentukan.'], ['d', 'lain', 'Lemah sekali buktinya.']].map((x, i) => ({ id: x[0], topic: x[1], answer: x[2], strength: i === 3 ? 'lemah' : 'kuat', year: 2025 - i, by: 'X', quotes: ['12 and 14'] }));
  const facts = [{ key: 'lama', text: 'Klien pindah jadwal sendiri.', screen: '', since: '' }, { key: 'baru', text: 'Masuk pakai sidik jari.', screen: 'c-dashboard', since: '2026-12-26' }, { key: 'sudah', text: 'Kartu dibagikan.', screen: '', since: '' }];
  const r = F.ideas(papers, facts, [{ title: 'x', idea: '', origin: 'fakta:sudah', sources: [{ id: 'b', pick: true }], formula: 'tangga' }], '2027-01-01', { screens: 9, glass: 1, pairs: 5 });
  assert.deepEqual(r.papers.map(x => x.id), ['a', 'c']); assert.deepEqual(r.facts.map(x => [x.key, x.fresh]), [['baru', true], ['lama', false]]); assert.ok(r.papers.every(x => x.formula !== 'tanya'));
  assert.equal(F.ideas([], facts, [], '2027-03-01', {}).facts.some(x => x.fresh), false);
});

test('two posts on one subject within three weeks are named, parts of a series are not', () => {
  const a = { key: '1', day: '2027-01-20', title: 'Istirahat antar set', idea: 'berapa lama istirahat antar set', status: 'draf' }, b = { key: '2', day: '2027-01-08', title: 'Istirahat antar set berapa lama?', idea: '', status: 'terbit' };
  assert.equal(F.twin(a, [a, b]).days, 12); assert.equal(F.twin(a, [Object.assign({}, b, { day: '2026-12-01' })]), null); assert.equal(F.twin(a, [Object.assign({}, b, { status: 'ide' })]), null);
  assert.equal(F.twin(Object.assign({ origin: 'seri:x:1' }, a), [Object.assign({ origin: 'seri:x:2' }, b)]), null);
  assert.ok(F.twin({ key: '3', day: '2027-01-09', title: 'Lain', idea: '', sources: [{ id: 'p', pick: true }] }, [Object.assign({ sources: [{ id: 'p', pick: true }] }, b)]), 'the same paper');
});

test('app screens: one picture job per screen, old uploads point to the new one, every fact shows a real screen', () => {
  assert.deepEqual(Object.keys(J.JOBS).sort(), L.LIST.map(x => x.key).sort());
  const old = L.LIST.flatMap(x => x.was); assert.equal(new Set(old).size, old.length); assert.equal(L.now(old[0]), 'app:' + L.LIST.find(x => x.was[0] === old[0]).key); assert.equal(L.now('abc'), 'abc');
  assert.deepEqual(L.list('coach', [{ id: old[0], name: 'x' }, { id: 'mine', name: 'Punyaku' }]).filter(x => !/^app:/.test(x.id)).map(x => x.id), ['mine']);
  L.PAIRS.forEach(p => p.forEach(k => assert.ok(L.get('app:' + k), k)));
  for (const x of Fk.LIST.concat(Fk.GIZI)) if (x[3]) { assert.ok(L.get('app:' + x[3].s), x[3].s); if (x[3].d) assert.match(x[3].d, /^202\d-\d\d-\d\d$/); }
  const api = require('fs').readFileSync(__dirname + '/../../pt-scheduler/src/Api.gs', 'utf8'); for (const x of Fk.GIZI) for (const fn of x[2].split(' ')) assert.ok(api.includes(fn), fn);
  const d = J.clock('2027-01-03T00:00:00Z'); assert.deepEqual([d.getUTCDay(), d.getUTCDate(), d.toISOString().slice(11, 16)], [3, 20, '02:10']);
});

test('which hour did best needs the parts of the day', () => { const R = require('../konten/rules.js'); assert.deepEqual(['05:00', '11:00', '15:30', '19:00', ''].map(R.band), ['pagi', 'siang', 'sore', 'malam', '']); });

test('quiz (T-4074): one question, its answer with the same options, and never a second quiz', () => {
  const o = { kind: 'coach', sources: [PAPER], pics: [] }, q = (h, pts, more) => Object.assign({ layout: 'quiz', headline: h, points: pts || [] }, more), three = ['A. Mirip saja*', 'B. Dua kali lipat', 'C. Malah turun'];
  const f = F.get('kuis'), raw = f.slides.map((x, i) => ({ layout: x[0], headline: 'Judul ke ' + i, body: 'Isi.' })); Object.assign(raw[1], q('Superset bikin hasil beda?', three)); Object.assign(raw[2], q('Hasilnya mirip', [], { body: 'Superset menghemat waktu.', paper: 1 }));
  const s = W.parseCarousel(JSON.stringify({ title: 't', slides: raw }), [], Object.assign({ formula: f }, o)).slides;
  assert.deepEqual(s.slice(1, 3).map(x => [x.layout, x.look]), [['quiz', 'a'], ['quiz', 'b']]); assert.deepEqual(s[2].points, ['Mirip saja*', 'Dua kali lipat', 'Malah turun']); assert.deepEqual(s[1].points, s[2].points); assert.equal(s[1].body, ''); assert.match(s[2].source, /^Zhang/);
  // Free order: two quizzes come back as one; without a right answer, or without the answer slide, it is no quiz.
  const free = l => W.parseCarousel(JSON.stringify({ title: 't', slides: l.concat({ layout: 'end', headline: 'Selesai' }) }), [], o).slides.map(x => x.layout);
  assert.deepEqual(free([q('Satu?', three), q('Ini'), q('Dua?', three), q('Itu')]), ['quiz', 'quiz', 'title', 'title', 'end']);
  assert.deepEqual(free([q('Satu?', ['a', 'b', 'c']), q('Ini')]), ['title', 'title', 'end']); assert.deepEqual(free([q('Satu?', three)]), ['title', 'end']);
  // The answer is judged, the guesses are not; its numbers are looked up, those of the wrong options are not.
  assert.deepEqual(W.slideLines(s.slice(1, 3)).map(x => x.f), ['headline', 'headline', 'body']);
  const nums = W.factCheck({ kind: 'coach', sources: [PAPER], slides: [q('Berapa?', ['77 kg*', '88 kg', '99 kg'])] }).join(' '); assert.match(nums, /77/); assert.doesNotMatch(nums, /88|99/);
  // Written again: the options stand on two slides, so they stay.
  assert.deepEqual(W.parseSlide(JSON.stringify({ headline: 'Sama saja', body: 'Waktunya yang beda.', points: ['x'] }), 'quiz', { look: 'b' }), { headline: 'Sama saja', hand: '', body: 'Waktunya yang beda.' });
  assert.match(W.carouselPrompt(Object.assign({ idea: 'x', title: '' }, o)).prompt, /"quiz" \(paling banyak satu kuis/); assert.doesNotMatch(W.carouselPrompt(Object.assign({ idea: 'x', title: '' }, o)).prompt, /"result"|"move"/);
});
