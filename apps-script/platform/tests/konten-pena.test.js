'use strict';
// XNK Konten: hook patterns, simpler words, the sceptic and the two captions (T-4063, T-4064, T-4069…T-4071): adapters/konten-write.js and the pure part of konten/pena.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../adapters/konten-write.js'), J = JSON.stringify;
const PAPER = { id: 'p1', pick: true, by: 'Zhang dkk.', year: 2025, journal: 'Sports Med', type: 'meta', studies: 19, strength: 'kuat', topic: 'otot', answer: 'Superset menghemat waktu.', quotes: ['Time fell by 36% with supersets.'] };

test('a hook as a pattern: asked for, and never handed back as it was', () => {
  const p = { kind: 'coach', idea: 'Kardio', what: 'carousel', sources: [PAPER], pattern: 'Protein segunung itu boros' };
  assert.match(W.storyPrompt(p).prompt, /Pola yang penulis pilih, dari post lamanya: "Protein segunung itu boros"[\s\S]*Jangan ulangi topik, klaim/);
  assert.ok(!/Pola yang penulis pilih/.test(W.storyPrompt(Object.assign({}, p, { pattern: '' })).prompt));
  const a = J({ alur: ['Satu dua.', 'Tiga empat.', 'Lima enam.'], hook: [{ gaya: 'opini', teks: 'Protein segunung itu boros' }, { gaya: 'opini', teks: 'Kardio tiap hari itu boros' }] });
  assert.deepEqual(W.parseStory(a, p).hooks.map(x => x.text), ['Kardio tiap hari itu boros']);
});

test('simpler words: numbers, sizes and the shape of a line stay, or the old words do', () => {
  const s = { layout: 'cut', headline: 'Sisakan 2 RIR', body: 'Hipertrofi butuh 10 set per minggu.', points: [] };
  assert.deepEqual(W.parseEasy(J({ headline: 'Sisakan 2 tenaga', body: 'Otot membesar butuh 10 set per minggu.', points: [] }), s), { headline: 'Sisakan 2 tenaga', body: 'Otot membesar butuh 10 set per minggu.', points: [] });
  assert.equal(W.parseEasy(J({ headline: 'Sisakan tenaga', body: 'Otot butuh 12 set.' }), s).headline, s.headline, 'a lost number'); assert.equal(W.parseEasy(J({ headline: 'Sisakan tenaga', body: 'Otot butuh 12 set.' }), s).body, s.body);
  assert.equal(W.parseEasy(J({ headline: 'Sisakan 2 kali angkat lagi sebelum kamu benar-benar capek', body: '' }), s).headline, s.headline, 'too long for two lines');
  const v = { layout: 'vs', headline: '', body: '', points: ['Mitos: Hipertrofi butuh whey', 'Fakta: Protein makanan cukup'] };
  assert.deepEqual(W.parseEasy(J({ points: ['Mitos: Otot besar butuh whey', 'Faktanya: Makanan cukup'] }), v).points, ['Mitos: Otot besar butuh whey', v.points[1]], 'the two sides keep their names');
  assert.deepEqual(W.parseEasy(J({ points: ['Mitos: Otot besar butuh whey'] }), v).points, v.points, 'a missing line');
  assert.equal(W.parseEasy(J({ headline: 'Empat puluh', body: '' }), { layout: 'number', headline: '49 studi', body: 'x', points: [] }).headline, '49 studi');
  assert.equal(W.parseEasy('ngawur', s), null);
});

test('the sceptic: three points at most, an answer with a number from nowhere is dropped', () => {
  const p = { kind: 'coach', idea: 'x', slides: [{ layout: 'cut', headline: 'Superset itu cepat', hand: '', body: '', points: [] }], sources: [PAPER] }, one = (jawab, riset) => ({ kalimat: 'Superset itu cepat', debat: 'Kan jadi capek?', jawab, ubah: 'Superset bisa lebih cepat', riset });
  assert.match(W.doubtPrompt(p).prompt, /Superset itu cepat[\s\S]*HANYA dari Riset di atas/);
  const r = W.parseDoubt(J({ kritik: [one('Waktunya turun 36 persen.', 1), one('Waktunya turun 50 persen.', 1), one('', 0), one('x', 0)] }), p);
  assert.equal(r.length, 3); assert.equal(r[0].answer, 'Waktunya turun 36 persen.'); assert.match(r[0].by, /Zhang/); assert.deepEqual([r[1].answer, r[1].by], ['', '']); assert.equal(r[1].fix, 'Superset bisa lebih cepat');
  assert.equal(W.parseDoubt(J({ kritik: [] }), p), null);
});

test('two captions and the search words: extras, an older answer is read as before', () => {
  assert.deepEqual(W.parseCaption(J({ caption: 'Satu dua tiga.', hashtags: '#a' })), { caption: 'Satu dua tiga.', hashtags: '#a' });
  const r = W.parseCaption(J({ caption: 'Latihan perut pemula itu mulai dari napas. Lalu pelan-pelan.', pendek: 'Latihan perut pemula mulai dari napas. #gym', cari: ['Latihan perut pemula', 'perut rata', 'latihan perut pemula'], hashtags: '#a' }));
  assert.equal(r.short, 'Latihan perut pemula mulai dari napas.'); assert.deepEqual(r.cari, ['latihan perut pemula'], 'only words that are in the caption, once');
  assert.equal(W.parseCaption(J({ caption: 'Pendek.', pendek: 'Ini malah lebih panjang dari caption-nya.' })).short, undefined);
  assert.match(W.captionPrompt({ kind: 'coach', idea: 'x' }).prompt, /kolom cari[\s\S]*Jangan menumpuk kata kunci[\s\S]*"pendek"/);
});

// The page part: only the functions without a screen.
const P = new Function('HELP', require('fs').readFileSync(require('path').join(__dirname, '..', 'konten', 'pena.js'), 'utf8') + '\nreturn { alt: pnAlt, cek: pnCek, num: pnNum };')({});
test('picture description: the words on the slide and the name of the picture, nothing else', () => {
  assert.equal(P.alt({ tpl: 's-cut', f: { title: 'Makan cukup', body: 'Nggak perlu segunung', joke: 'kenyang', source: '' } }, ['Kucing tidur 3']), 'Makan cukup. Nggak perlu segunung. kenyang. Gambar: Kucing tidur.');
  assert.equal(P.alt({ tpl: 's-chart', f: { title: 'Jarak ke gagal?', points: 'Gagal: 12 %\nSisa 2: 11 %', source: 'Sumber: Zhang 2025' } }, ['IMG_2031', 'foto 2']), 'Grafik batang. Jarak ke gagal? Gagal: 12 %; Sisa 2: 11 %. Sumber: Zhang 2025.');
  assert.equal(P.alt({ tpl: 's-table', f: { title: 'Set', points: 'Hari | Set\n2 | 5*' } }), 'Tabel. Set. Hari, Set; 2, 5.');
  assert.equal(P.alt({ tpl: 'teks', f: { label: 'XNK COACH', nomor: '1/6', title: 'Satu pesan.', kanan: 'Geser' } }), 'XNK COACH. Satu pesan.');
  assert.equal(P.alt({ tpl: 's-pic', f: {} }, ['Kucing']), '', 'no words, nothing to say');
});
test('a mark follows its line to the simpler words', () => {
  const was = { headline: 'RIR 2', body: 'Lama.', points: ['a: satu', 'b: dua'] }, to = { headline: 'Sisa 2', body: 'Baru.', points: ['a: satu', 'b: mudah'], cek: [{ f: 'body', text: 'Baru.', safe: 'x' }] };
  assert.deepEqual(P.cek([{ f: 'points', text: 'b: dua', safe: 's' }, { f: 'title', text: 'RIR 2', safe: '' }, { f: 'body', text: 'Lama.', safe: 'aman' }], was, to), [{ f: 'points', text: 'b: mudah', safe: 's' }, { f: 'title', text: 'Sisa 2', safe: '' }, { f: 'body', text: 'Baru.', safe: 'aman' }]);
});
