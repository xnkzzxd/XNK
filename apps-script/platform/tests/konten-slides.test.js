'use strict';
// XNK Konten slides (docs/konten/README.md, "Design rules"): every kind of slide and Story is drawn on a measuring canvas
// and checked against RULES. How it looks is checked in a real browser by tools/konten-check.js.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../konten/slides');
const R = S.RULES;

/** A canvas that only measures: letters are .6 (Anton .42) of their size wide, which is on the wide side. */
function canvas() {
  const g = { font: '', roundRect() {}, measureText: s => ({ width: String(s).length * Number(/(\d+(?:\.\d+)?)px/.exec(g.font)[1]) * (/Anton/.test(g.font) ? .42 : .6) }), createLinearGradient: () => ({ addColorStop() {} }) };
  for (const k of ['beginPath', 'fill', 'stroke', 'clip', 'save', 'restore', 'translate', 'scale', 'moveTo', 'lineTo', 'closePath', 'fillRect', 'strokeRect', 'rect', 'arc', 'rotate', 'quadraticCurveTo', 'fillText', 'strokeText', 'drawImage']) g[k] = () => {};
  return g;
}
const IM = { width: 1200, height: 1600 };
const TEXTS = {
  short: { title: 'Tidur', hand: 'ya', body: 'Tidur itu latihan juga.', source: 'WHO 2020', link: 'xnkcoach.id/daftar', points: 'Mitos: Whey wajib\nFakta: Nggak', joke: 'lah' },
  good: { title: 'Kamu, habis lihat harga whey', hand: 'pura-pura nggak lihat', body: 'Berat badan dikali 1,6. Berat 60 kg jadi 96 g sehari.', source: 'Morton dkk. 2018, Br J Sports Med (meta-analisis)', link: '', points: 'Dulu: Tujuh chat buat satu jadwal\nSekarang: Klien pilih jam sendiri\nCatat selama tiga hari\nBaru pikirkan whey', joke: 'tolong pulangin aku', bar: '4 10* 18 29' },
  long: { title: 'Kenapa latihan beban dua kali seminggu sudah cukup untuk pemula yang baru mulai ke gym?', hand: 'aku juga baru tahu setelah baca risetnya', body: 'Orang yang latihan dua kali seminggu naik hampir sama banyak dengan yang tiga kali, asal jumlah set per minggunya sama dan bebannya pelan-pelan ditambah. Jadi mulai saja dari dua.', source: 'Schoenfeld dkk. 2016, Sports Med (meta-analisis)', link: 'xnkcoach.id/daftar', points: 'Dulu: Satu jadwal itu bisa tujuh chat dengan satu klien saja\nSekarang: Klien pilih jam kosongnya sendiri di aplikasi\nTiga\nEmpat\nLima', joke: '“mesin itu cuma buat pemula, bang!” | “barbel itu cuma buat pamer ke orang!”', bar: '4 10* 18 29' },
};
/** The lines of the formula looks have a shape of their own; the longest ones are what the parser lets through. */
const OWN = {
  's-result': { short: 'Squat: 20 kg → 45 kg', good: 'Squat: 20 kg → 45 kg\nPush-up: 3 kali → 12 kali\nLingkar pinggang: 92 cm → 85 cm', long: 'Angkat beban dari lantai dengan dua tangan: 102,5 kg → 142,5 kg\nNaik\nx: → 3' },
  's-move': { short: 'Turun pelan.', good: 'Punggung lurus, dada terbuka, pandangan ke depan.\nTurun pelan sampai paha sejajar lantai.\nDorong lantai dengan seluruh telapak kaki.', long: 'Berdiri tegak, kaki selebar bahu, lalu tarik bahu ke belakang dan kencangkan perutnya dulu.\n' + 'kata '.repeat(18) + '\n' + 'kata '.repeat(18) },
  's-quiz': { short: 'Ya\nTidak*', good: 'Setiap hari\nDua kali seminggu*\nSebulan sekali', long: 'Latihan tiga kali seminggu selama satu jam*\nLatihan sekali saja tapi sampai tiga jam\nNggak usah latihan asal makannya dijaga' },
  's-chat': { short: 'Klien: Bisa?\nAku: Bisa', good: 'Klien: Coach, besok bisa jam berapa?\nAku: Jam 5 atau jam 7\nKlien: Jam 6 nggak bisa?\nAku: Udah ada orang\nKlien: Oke nanti aku kabari', long: 'Klien: ' + 'kata panjang '.repeat(7) + '\nAku: ' + 'kata panjang '.repeat(7) + '\nKlien: a\nAku: ' + 'kata panjang '.repeat(7) + '\nKlien: b' },
  's-step': { short: '1 set: naik', good: '4 set: mulai nambah\n5–10 set: paling worth it*\n11–18 set: masih nambah', long: '2 minggu: badan mulai hafal gerakannya\n1 bulan: beban mulai bisa naik*\n3 bulan: bentuknya mulai kelihatan\n1 tahun: orang mulai nanya' },
  's-pick': { short: 'Mau kuat → Berat', good: 'Mau kuat → Beban berat\nMau otot → Dua-duanya bisa\nWaktunya mepet → Drop set\nKurang tidur → Latihan pagi', long: 'Jarang tidur tujuh jam sehari → Kurangi setnya dulu minggu ini\nBaru mulai setelah lama berhenti → Setengah beban yang dulu\na → b\nc' },
  's-study': { short: '9: studi', good: '19: studi\n313: orang', long: '49: studi\n1.863: orang\n12: minggu' },
  's-chart': { short: 'A: 3\nB: 1', good: 'Latihan beban: 12%\nKardio saja: 7%\nDiet saja: 4%', long: 'Latihan beban plus kardio: 1.863 orang\nb: 12 minggu\nc: 9 minggu\nd: 1,6 g/kg\ne: 0%' },
  's-table': { short: 'Hari | Set\n2 | 5', good: 'Hari | Set per hari | Total\n2 hari | 5 set | 10\n3 hari | 3 set | 9\n5 hari | 2 set | 10', long: 'Makanan | Porsi | Protein | Harga\nTempe goreng | 2 potong | 20 gram | murah\nDada ayam | 1 potong | 31 gram | sedang\na | b\nc\nd | e | f | g' },
};
const design = (tpl, look, f, kind) => ({ v: 2, tpl, look, f, zoom: 1, px: 50, py: 50, kind, nama: '@jiz.dan', no: '2/6' });
const each = fn => { for (const k of Object.keys(S.LOOKS)) for (const [look] of S.LOOKS[k]) for (const len of Object.keys(TEXTS)) for (const kind of ['coach', 'xnk']) for (const n of k === 'number' ? ['1.863 orang', '1,6 g', '49 studi'] : [null]) fn(design('s-' + k, look, Object.assign({}, TEXTS[len], OWN['s-' + k] && { points: OWN['s-' + k][len] }, n && { title: n }), kind), [k, look, len, kind, n].filter(Boolean).join(' '), len); };
const lum = c => { const f = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const noOverlap = (boxes, name) => boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => {
  assert.ok(a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1, name + ': ' + a.what + ' over ' + b.what);
}));

test('feed: every look keeps its texts inside the 96 px margin, apart, readable and from the left', () => {
  each((d, name, len) => {
    const b = S.draw(canvas(), d, IM).boxes, text = b.filter(x => x.px && x.what !== 'foot');
    assert.ok(text.length, name);
    for (const x of b.filter(y => !/phone|pic|cut|sign|glass|tag/.test(y.what))) {
      assert.ok(x.x >= R.margin - 1 && x.x + x.w <= R.width - R.margin + 1, name + ' ' + x.what + ' left/right ' + Math.round(x.x) + '–' + Math.round(x.x + x.w));
      assert.ok(x.y >= R.margin - 1 && x.y + x.h <= R.feed - R.margin + 1, name + ' ' + x.what + ' top/bottom ' + Math.round(x.y));
    }
    noOverlap(b.filter(x => !(x.what === 'sign' && b.some(y => y.what === 'cut')) && !/glass|tag/.test(x.what)), name);   // the name may lie on a cut-out: it has a white edge
    for (const x of b.filter(y => y.what === 'sign')) assert.ok(x.x >= R.margin - 1 && x.x + x.w <= R.width - R.margin + 1 && x.y + x.h <= R.feed - 60 + 1, name + ' sign');
    for (const x of text) assert.ok(ratio(x.color, x.bg) >= 4.5, name + ' ' + x.what + ' contrast');
    for (const x of text.filter(y => y.what === 'title')) { assert.ok(x.lines <= 2, name + ': a title is two lines at most'); if (len !== 'long') assert.ok(x.px >= 44, name + ' title ' + x.px + ' px'); }
    if (len !== 'long') for (const x of text.filter(y => /body|hand|point|cell|tag|joke/.test(y.what))) assert.ok(x.px >= 28, name + ' ' + x.what + ' ' + x.px + ' px');
    assert.ok(!(b.some(x => x.what === 'hand') && b.some(x => x.what === 'body' && x.px > R.source[0])), name + ': handwriting or a sentence, not both');
  });
});

test('a cut-out slide: figure, ranges, sums, two jokes, and where the picture stands', () => {
  const boxes = (look, f, more) => S.draw(canvas(), Object.assign(design('s-cut', look, f, 'coach'), more), IM).boxes, of = (b, w) => b.filter(x => x.what === w);
  const a = boxes('a', { title: '5–10 set', body: 'Paling worth it per set.', joke: 'nah', bar: '4 10* 18 29', source: 'Pelland et al. (2026)' });
  assert.ok(of(a, 'title')[0].px > 200 && of(a, 'title').length === 2, 'the figure is far bigger than its unit'); assert.strictEqual(of(a, 'bar').length, 1);
  assert.strictEqual(of(boxes('a', { title: '2 hari? Tinggal dibagi.' }), 'title')[0].px, 92, 'a sentence that starts with a number is a title');
  for (const bar of ['', '4', '10 4', 'abc']) assert.strictEqual(of(boxes('a', { title: 'Tidur', bar }), 'bar').length, 0, bar);
  assert.strictEqual(of(boxes('a', { title: 'Dua tim', joke: 'satu | dua' }), 'joke').length, 2);
  const at = look => { const c = of(boxes(look, { title: 'Tidur' }), 'cut')[0]; return [c.x < 1, c.x + c.w > 1079]; };
  assert.deepStrictEqual([at('a'), at('b')], [[false, true], [true, false]], 'text left, picture right, and the other way round');
  assert.strictEqual(of(boxes('c', { title: 'XNK nyatet', body: 'Gratis 14 hari. xnkcoach.id/daftar' }, { kind: 'xnk' }), 'sign')[0].w, 0, 'the address is enough: no second name');
});

test('a written carousel gets the loud looks: photo in capitals, upright phones', () => {
  const l = ['photo', 'cut', 'phone', 'phone', 'cut', 'cut'].map(layout => ({ layout, headline: 'Satu' })), p = S.plan(l, 3);
  assert.strictEqual(p[0], 'd'); assert.deepStrictEqual([p[2], p[3]].sort(), ['c', 'd']); assert.notStrictEqual(p[4], p[5]);
});

test('formulas: a look that is asked for stays, and every third cut-out stands on black', () => {
  const l = [{ layout: 'cut' }, { layout: 'phone', look: 'f' }, { layout: 'cut' }, { layout: 'vs', look: 'c' }, { layout: 'cut' }, { layout: 'cut' }];
  for (let seed = 0; seed < 6; seed++) { const p = S.plan(l, seed); assert.deepStrictEqual([p[1], p[3]], ['f', 'c']); assert.match(p[0] + p[2] + p[5], /^[abcghijk]{3}$/); assert.match(p[4], /[def]/); }
  assert.match(S.plan([{ layout: 'phone' }], 0)[0], /[cd]/, 'two phones and the glass only when asked for');
});

test('formula looks: nothing breaks without lines or pictures, and two phones get two screens', () => {
  for (const [k, look] of [['chat', 'a'], ['step', 'a'], ['pick', 'a'], ['study', 'a'], ['table', 'a'], ['list', 'c'], ['vs', 'c'], ['phone', 'e'], ['phone', 'f']]) for (const points of ['', 'satu']) S.draw(canvas(), design('s-' + k, look, { title: 'Judul', points }, 'coach'), null).boxes.forEach(b => assert.ok([b.x, b.y, b.w, b.h].every(Number.isFinite), k + ' ' + b.what));
  const g = canvas(), seen = []; g.drawImage = im => seen.push(im.n); S.draw(g, design('s-phone', 'e', { title: 'A', joke: 'kamu | klien' }, 'xnk'), [{ n: 1, width: 9, height: 9 }, { n: 2, width: 9, height: 9 }]); assert.deepStrictEqual(seen, [1, 2]);
});

test('a marked word: drawn around its word only, gone when the title no longer has it, and no text moves', () => {
  const draw = (tpl, look, title, w, k) => S.draw(canvas(), Object.assign(design(tpl, look, { title, body: 'Kalimat biasa.', points: 'a' }, 'coach'), w && { word: { w, k: k || 'circle' } }), IM);
  for (const [tpl, look] of [['s-cut', 'a'], ['s-cut', 'b'], ['s-cut', 'f'], ['s-title', 'a'], ['s-title', 'b'], ['s-title', 'c'], ['s-photo', 'c'], ['s-photo', 'd'], ['s-list', 'c'], ['s-quiz', 'b']]) {
    const a = draw(tpl, look, 'Ototmu nggak lihat kalender.', 'KALENDER'), plain = draw(tpl, look, 'Ototmu nggak lihat kalender.'), t = a.boxes.find(x => x.what === 'title');
    assert.ok(a.word, tpl + look); assert.ok(a.word.x >= t.x - 1 && a.word.x + a.word.w <= t.x + t.w + 1 && a.word.y >= t.y - 1 && a.word.y + a.word.h <= t.y + t.h + 1, tpl + look + ': inside the title');
    assert.deepStrictEqual(a.boxes, plain.boxes, tpl + look); assert.strictEqual(plain.word, undefined);
    assert.ok(a.word.h * .96 / .72 <= t.px * R.loud[3], 'the loop stays within its own line');
    assert.strictEqual(draw(tpl, look, 'Ototmu nggak lihat tanggal.', 'kalender').word, undefined, tpl + look + ': the word is gone');
  }
  assert.strictEqual(draw('s-cut', 'a', 'Otot, otot, otot', 'otot', 'line').word.k, 'line');
  assert.strictEqual(draw('s-cut', 'a', 'Tidur', 'biasa').word, undefined, 'only words of the title');
});

test('one picture over two slides: both halves meet on the edge, whatever the texts are', () => {
  for (const look of 'abcdef') for (const len of ['short', 'good']) for (const more of [{}, { zoom: 1.4, px: 60, py: 45 }]) {
    const half = (side, f) => { const d = Object.assign(design('s-cut', look, Object.assign({}, f, { points: '', bar: '' }), 'coach'), { span: { side, key: 'k1' } }, more); return [S.look(d), S.draw(canvas(), d, IM)]; };
    const [l, a] = half('r', TEXTS[len]), [r, b] = half('l', TEXTS.short);
    assert.deepStrictEqual([a.span.x - 1080, a.span.y, a.span.w, a.span.h].map(Math.round), [b.span.x, b.span.y, b.span.w, b.span.h].map(Math.round), look);
    assert.notStrictEqual(l, r); assert.strictEqual(S.dark({ tpl: 's-cut', look: l }), S.dark({ tpl: 's-cut', look: r }), 'the same page colour');
    if (!more.zoom) for (const o of [a, b]) noOverlap(o.boxes.filter(x => x.what !== 'sign'), look + len);
  }
});

test('the layouts of T-4082 draw their own shape, and go back to a plain one for a slide they have no room for', () => {
  const at = (look, f) => S.draw(canvas(), design('s-cut', look, Object.assign({ title: 'Nambah dua klien, bukan dua puluh', body: 'Minta satu nama.', joke: 'pelan, bos' }, f), 'xnk'), IM).boxes, one = (l, w) => l.find(x => x.what === w);
  assert.ok(one(at('g'), 'title').y > one(at('g'), 'cut').y, 'the words under the picture'); assert.ok(one(at('h'), 'cut').h > one(at('a'), 'cut').h, 'a bigger picture'); assert.ok(one(at('j'), 'joke').px > one(at('a'), 'joke').px, 'a bigger joke');
  for (const look of 'ghijk') for (const f of [{ points: '2 set: cukup' }, { bar: '4 10* 18' }]) assert.ok(at(look, f).some(x => x.what === 'bar' || x.what === 'title'), look);
  assert.deepStrictEqual(at('g', { points: '2 set: cukup' }), at('a', { points: '2 set: cukup' })); assert.deepStrictEqual(at('j', { joke: '' }), at('b', { joke: '' }));
});

test('quiz: the question never shows the right answer, the answer comes next', () => {
  const g = canvas(), seen = []; g.fillText = t => seen.push(t);
  S.draw(g, design('s-quiz', 'a', { title: 'Mana?', points: 'A. Satu\nB. Dua*\nTiga' }, 'coach'), null); assert.ok(seen.includes('Dua') && seen.includes('Satu') && !seen.join('').includes('*'));
  assert.deepStrictEqual(S.plan([{ layout: 'cut' }, { layout: 'quiz' }, { layout: 'quiz' }], 5).slice(1), ['a', 'b']);
  for (const k of ['result', 'move', 'quiz']) for (const look of 'ab') for (const points of ['', 'satu']) S.draw(canvas(), design('s-' + k, look, { title: 'Judul', points }, 'coach'), null).boxes.forEach(b => assert.ok([b.x, b.y, b.w, b.h].every(Number.isFinite), k));
});

test('a title breaks after its comma, and squares are only drawn for a number that can be counted', () => {
  assert.strictEqual(R.words, 6);
  const what = t => S.draw(canvas(), design('s-number', 'a', { title: t }, 'coach'), null).boxes.some(x => x.what === 'pic');
  assert.deepStrictEqual(['49 studi', '3 set', '1.863 orang', '1,6 g', '80%', '200 g'].map(what), [true, false, false, false, false, false]);
});

test('a carousel: slides next to each other never have the same look', () => {
  const l = ['photo', 'pic', 'number', 'number', 'title', 'title', 'title', 'list', 'vs', 'end'].map(layout => ({ layout, headline: '49 studi' }));
  for (let seed = 0; seed < 12; seed++) {
    const p = S.plan(l, seed);
    p.forEach((x, i) => { assert.ok(S.LOOKS[l[i].layout].some(y => y[0] === x)); if (i) assert.notStrictEqual(l[i].layout + x, l[i - 1].layout + p[i - 1], 'seed ' + seed + ' slide ' + (i + 1)); });
    assert.strictEqual(new Set(p.slice(4, 7)).size, 3, 'three title slides, three looks');
  }
  assert.notStrictEqual(S.plan([{ layout: 'number', headline: '1,6 g' }], 0)[0], 'a');
  assert.notDeepStrictEqual(S.plan(l, 0), S.plan(l, 1), 'the next post starts differently');
  [0, 1, 2, 3, 4, 5].forEach(seed => { const l = [{ layout: 'title', headline: 'Hemat waktu' }, { layout: 'end', headline: 'Coba gratis' }]; assert.notStrictEqual(S.plan(l, seed).join(''), 'ab', 'the big sign on black never comes twice in a row'); });
});

test('story: the first slide as a card, text only between 270 px from the top and 384 px from the bottom', () => {
  for (const kind of ['coach', 'xnk']) for (const slide of [null, () => {}]) for (const dark of [true, false]) {
    const b = S.story(canvas(), slide, { width: 2160, height: 2700 }, { kind, nama: '@jiz.dan' }, null, dark).boxes, pic = b.filter(x => x.what === 'pic')[0];
    for (const x of b) assert.ok(x.y >= R.storyTop - 1 && x.y + x.h <= R.story - R.storyBottom + 1 && x.x >= R.margin - 1 && x.x + x.w <= R.width - R.margin + 1, x.what + ' ' + Math.round(x.y) + '–' + Math.round(x.y + x.h));
    assert.ok(Math.abs(pic.w / pic.h - .8) < .001, 'the slide keeps its shape'); noOverlap(b, kind);
  }
});

test('whose post: the name on coach slides, the logo on XNK slides, the number on both', () => {
  const foot = kind => S.draw(canvas(), design('s-title', 'b', TEXTS.short, kind), null).boxes.filter(x => /foot|logo/.test(x.what)).map(x => x.what);
  assert.deepStrictEqual([foot('coach'), foot('xnk')], [['foot', 'foot'], ['logo', 'foot']]);
});

test('a design from before the looks gets the first one; a number keeps its unit', () => {
  assert.strictEqual(S.look({ tpl: 's-title' }), 'a'); assert.strictEqual(S.look({ tpl: 's-title', look: 'zz' }), 'a'); assert.strictEqual(S.look({ tpl: 's-title', look: 'c' }), 'c');
  assert.strictEqual(S.glue('Berat 60 kg, 3 set, 2 gerakan'), 'Berat 60\u00a0kg, 3\u00a0set, 2 gerakan');
});

test('another shape: square, wide and status keep every word inside the picture, apart and readable', () => {
  const flat = s => String(s).replace(/[*|→\s\u00a0]|->|=>/g, '').toUpperCase();
  const P = new Function('SLIDES', require('fs').readFileSync(require.resolve('../konten/poster'), 'utf8').replace('__PRICES__', '[]') + '; return POSTER;')(S);   // which fields a look shows
  for (const size of Object.keys(S.FORMATS)) each((d, name, len) => {
    const f = {}; P.fieldsOf(d).forEach(x => { f[x[0]] = d.f[x[0]]; }); d = Object.assign({}, d, { f });
    for (const im of /cut|photo|pic$|phone/.test(d.tpl) ? [IM, null] : [null]) {
      const g = canvas(), said = []; g.fillText = t => said.push(t);
      const b = S.format(g, d, im, size).boxes, [w, h, mx, my] = S.FORMATS[size], n = size + ' ' + name + (im ? ' + gambar' : ''), all = flat(said.join(''));
      for (const x of b.filter(y => y.what !== 'pic')) assert.ok(x.x >= mx - 1 && x.x + x.w <= w - mx + 1 && x.y >= my - 2 && x.y + x.h <= h - my + 2, n + ' ' + x.what + ' ' + [x.x, x.y, x.w, x.h].map(Math.round));
      for (const x of b.filter(y => y.what === 'pic')) assert.ok(x.w > 90 && x.h > 90 && x.x >= 0 && x.y >= 0 && x.x + x.w <= w + 1 && x.y + x.h <= h + 1, n + ' picture ' + [x.x, x.y, x.w, x.h].map(Math.round));
      noOverlap(b, n);
      for (const x of b.filter(y => y.px)) { assert.ok(ratio(x.color, x.bg) >= 7, n + ' contrast ' + x.what); if (len !== 'long') assert.ok(x.px >= 18, n + ' ' + x.what + ' ' + x.px + ' px'); }
      for (const k of ['title', 'body', 'source', 'link']) if (d.f[k]) assert.ok(d.tpl === 's-number' && k === 'title' ? flat(d.f[k]).split('').every(c => all.includes(c)) : all.includes(flat(d.f[k])), n + ' lost its ' + k);
    }
  });
});
