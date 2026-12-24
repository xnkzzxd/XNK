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
  for (const k of ['beginPath', 'fill', 'stroke', 'clip', 'save', 'restore', 'translate', 'scale', 'moveTo', 'lineTo', 'closePath', 'fillRect', 'fillText', 'drawImage']) g[k] = () => {};
  return g;
}
const IM = { width: 1200, height: 1600 };
const TEXTS = {
  short: { title: 'Tidur', hand: 'ya', body: 'Tidur itu latihan juga.', source: 'WHO 2020', link: 'xnkcoach.id/daftar' },
  long: { title: 'Kenapa latihan beban dua kali seminggu sudah cukup untuk pemula yang baru mulai ke gym?', hand: 'aku juga baru tahu setelah baca risetnya', body: 'Orang yang latihan dua kali seminggu naik hampir sama banyak dengan yang tiga kali, asal jumlah set per minggunya sama dan bebannya pelan-pelan ditambah. Jadi mulai saja dari dua.', source: 'Schoenfeld dkk. 2016, Sports Med (meta-analisis)', link: 'xnkcoach.id/daftar' },
};
const design = (tpl, f, kind) => ({ v: 2, tpl, f, zoom: 1, px: 50, py: 50, kind, nama: '@jiz.dan', no: '2/6' });
const KINDS = ['s-photo', 's-pic', 's-phone', 's-title', 's-number', 's-end'];
const each = fn => { for (const tpl of KINDS) for (const len of ['short', 'long']) for (const kind of ['coach', 'xnk']) fn(tpl, Object.assign({}, TEXTS[len], tpl === 's-number' ? { title: '1.863 orang' } : null), kind, tpl + ' ' + len + ' ' + kind); };
const lum = c => { const f = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const noOverlap = (boxes, name) => boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => {
  assert.ok(a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1, name + ': ' + a.what + ' over ' + b.what);
}));

test('feed: every text and picture stays inside the 96 px margin, nothing overlaps, never more than three sizes', () => {
  each((tpl, f, kind, name) => {
    const b = S.draw(canvas(), design(tpl, f, kind), IM).boxes;
    for (const x of b.filter(y => y.what !== 'phone')) {
      assert.ok(x.x >= R.margin - 1 && x.x + x.w <= R.width - R.margin + 1, name + ' ' + x.what + ' left/right ' + Math.round(x.x));
      assert.ok(x.y >= R.margin - 1 && x.y + x.h <= R.feed - R.margin + 1, name + ' ' + x.what + ' top/bottom ' + Math.round(x.y));
    }
    noOverlap(b, name);
    const text = b.filter(x => x.px && x.what !== 'foot');
    assert.ok(new Set(text.map(x => x.px)).size <= 3, name);
    for (const x of text) assert.ok(x.px >= (x.what === 'body' && x.px <= R.source[0] ? 28 : x.what === 'title' && f.link && tpl === 's-end' ? 32 : 40), name + ' ' + x.what + ' ' + x.px + ' px');
    assert.ok(!(b.some(x => x.what === 'hand') && b.some(x => x.what === 'body' && x.px > R.source[0])), name + ': handwriting or a sentence, not both');
  });
});

test('story: text only between 270 px from the top and 384 px from the bottom', () => {
  each((tpl, f, kind, name) => {
    const b = S.story(canvas(), design(tpl, f, kind), IM, { kind, nama: '@jiz.dan' }).boxes;
    for (const x of b.filter(y => y.what !== 'phone')) assert.ok(x.y >= R.storyTop - 1 && x.y + x.h <= R.story - R.storyBottom + 1 && x.x >= R.margin - 1 && x.x + x.w <= R.width - R.margin + 1, name + ' ' + x.what + ' ' + Math.round(x.y) + '–' + Math.round(x.y + x.h));
    noOverlap(b, name);
  });
  const b = S.story(canvas(), null, { width: 2160, height: 2700 }, { kind: 'coach', nama: '@jiz.dan' }).boxes, pic = b.filter(x => x.what === 'pic')[0];
  assert.ok(Math.abs(pic.w / pic.h - .8) < .001, 'a finished picture keeps its shape'); noOverlap(b, 'plain');
});

test('whose post: the name on coach slides, the logo on XNK slides, the number on both', () => {
  const foot = kind => S.draw(canvas(), design('s-title', TEXTS.short, kind), null).boxes.filter(x => /foot|logo/.test(x.what)).map(x => x.what);
  assert.deepStrictEqual([foot('coach'), foot('xnk')], [['foot', 'foot'], ['logo', 'foot']]);
});

test('colours reach 4.5 : 1, and a number keeps its unit', () => {
  for (const c of [R.white, R.black]) { assert.ok(ratio(c.ink, c.bg) > 12); assert.ok(ratio(c.mut, c.bg) >= 4.5); }
  assert.strictEqual(S.glue('Berat 60 kg, 3 set, 2 gerakan'), 'Berat 60\u00a0kg, 3\u00a0set, 2 gerakan');
});
