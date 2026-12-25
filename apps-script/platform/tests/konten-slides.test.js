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
const design = (tpl, look, f, kind) => ({ v: 2, tpl, look, f, zoom: 1, px: 50, py: 50, kind, nama: '@jiz.dan', no: '2/6' });
const each = fn => { for (const k of Object.keys(S.LOOKS)) for (const [look] of S.LOOKS[k]) for (const len of Object.keys(TEXTS)) for (const kind of ['coach', 'xnk']) for (const n of k === 'number' ? ['1.863 orang', '1,6 g', '49 studi'] : [null]) fn(design('s-' + k, look, Object.assign({}, TEXTS[len], n && { title: n }), kind), [k, look, len, kind, n].filter(Boolean).join(' '), len); };
const lum = c => { const f = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const noOverlap = (boxes, name) => boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => {
  assert.ok(a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1, name + ': ' + a.what + ' over ' + b.what);
}));

test('feed: every look keeps its texts inside the 96 px margin, apart, readable and from the left', () => {
  each((d, name, len) => {
    const b = S.draw(canvas(), d, IM).boxes, text = b.filter(x => x.px && x.what !== 'foot');
    assert.ok(text.length, name);
    for (const x of b.filter(y => !/phone|pic|cut|sign/.test(y.what))) {
      assert.ok(x.x >= R.margin - 1 && x.x + x.w <= R.width - R.margin + 1, name + ' ' + x.what + ' left/right ' + Math.round(x.x) + '–' + Math.round(x.x + x.w));
      assert.ok(x.y >= R.margin - 1 && x.y + x.h <= R.feed - R.margin + 1, name + ' ' + x.what + ' top/bottom ' + Math.round(x.y));
    }
    noOverlap(b.filter(x => !(x.what === 'sign' && b.some(y => y.what === 'cut'))), name);   // the name may lie on a cut-out: it has a white edge
    for (const x of b.filter(y => y.what === 'sign')) assert.ok(x.x >= R.margin - 1 && x.x + x.w <= R.width - R.margin + 1 && x.y + x.h <= R.feed - 60 + 1, name + ' sign');
    for (const x of text) assert.ok(ratio(x.color, x.bg) >= 4.5, name + ' ' + x.what + ' contrast');
    for (const x of text.filter(y => y.what === 'title')) { assert.ok(x.lines <= 2, name + ': a title is two lines at most'); if (len !== 'long') assert.ok(x.px >= 44, name + ' title ' + x.px + ' px'); }
    if (len !== 'long') for (const x of text.filter(y => /body|hand|point/.test(y.what))) assert.ok(x.px >= 28, name + ' ' + x.what + ' ' + x.px + ' px');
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
