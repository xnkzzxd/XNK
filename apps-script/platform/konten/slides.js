/* XNK Konten: carousel slides and Story pictures drawn with the design rules of docs/konten/README.md (Phase AQ, T-3650).
   Everything a designer decides once stands in RULES. Each kind of slide has two or three looks (LOOKS); plan() picks them
   so that two slides next to each other never look alike. Designs from before (v: 1) are still drawn by poster.js as they
   were. draw() also returns where every text and picture landed, so the tests can measure it. */
var SLIDES = (function () {
  'use strict';
  var RULES = {
    width: 1080, feed: 1350, story: 1920, margin: 96, storyTop: 270, storyBottom: 384, radius: 24, words: 6, lines: 2,
    // type: largest, smallest, most lines, line height. A title is never more than two lines.
    title: [136, 60, 2, 1.06], titleSide: [104, 56, 2, 1.06], strip: [92, 52, 2, 1.06], bar: [128, 60, 2, 1.24], number: [620, 120, 1, 1.02], unit: [84, 48, 1, 1.1],
    hand: [66, 44, 1, 1.25], body: [50, 40, 4, 1.38], point: [60, 40, 2, 1.24], source: [30, 28, 2, 1.4], foot: 30,
    // the owner's own style (docs/konten/README.md, "Potongan"): capitals, one written line, a cut-out picture, a side joke
    loud: [92, 56, 2, 1.04], loudNumber: [250, 120, 1, .94], note: [50, 40, 3, 1.22], joke: [46, 34, 3, 1.14], jokeW: 270, sum: [64, 40, 1, 1.15], link: [54, 34, 1, 1.2],
    ink: '#111111', paper: '#FFFFFF', mist: '#ECECE8', mut: '#555551', mutDark: '#B5B5B0', ghost: '#E9E9E4', ghostDark: '#262624',
  };
  // The looks of each kind: key, name on screen, tone (l = light, d = dark, m = both on one slide).
  var LOOKS = {
    cut: [['a', 'Teks kiri', 'l'], ['b', 'Teks kanan', 'l'], ['c', 'Tengah', 'l'], ['d', 'Hitam, teks kiri', 'd'], ['e', 'Hitam, teks kanan', 'd'], ['f', 'Hitam, tengah', 'd'],
      // T-4082: more ways to lay out the same slide
      ['g', 'Teks di bawah', 'm'], ['h', 'Gambar raksasa', 'l'], ['i', 'Judul raksasa', 'l'], ['j', 'Balon kata', 'l'], ['k', 'Dua warna', 'm']],
    title: [['a', 'Dua warna', 'm'], ['b', 'Tanda besar', 'l'], ['c', 'Panah', 'd']],
    number: [['a', 'Kotak kecil', 'l'], ['b', 'Raksasa', 'd'], ['c', 'Berdiri', 'm']],
    list: [['a', 'Nomor', 'l'], ['b', 'Centang', 'd'], ['c', 'Kotak centang', 'l']],
    vs: [['a', 'Putih dulu', 'm'], ['b', 'Hitam dulu', 'm'], ['c', 'Dua kotak', 'l']],
    photo: [['a', 'Teks di foto', 'd'], ['b', 'Teks di bawah', 'm'], ['c', 'Pita', 'd'], ['d', 'Huruf besar', 'd']],
    pic: [['a', 'Bingkai', 'l'], ['b', 'Selebar layar', 'd'], ['c', 'Polaroid', 'm']],
    phone: [['a', 'Miring', 'l'], ['b', 'Dari atas', 'd'], ['c', 'HP kanan', 'l'], ['d', 'HP kiri', 'l'], ['e', 'Dua HP', 'l'], ['f', 'Kaca pembesar', 'l']],
    // The formulas of T-4050 (konten/formula.js): one look each, in the owner's own style
    chat: [['a', 'Chat', 'l']], step: [['a', 'Tangga', 'l']], pick: [['a', 'Kalau → maka', 'l']], study: [['a', 'Kartu riset', 'm']], table: [['a', 'Tabel', 'l']], chart: [['a', 'Batang angka', 'l']],
    // T-4066, T-4067, T-4074: a client's numbers, one exercise, a question and its answer
    result: [['a', 'Putih', 'l'], ['b', 'Hitam', 'd']], move: [['a', 'Putih', 'l'], ['b', 'Hitam', 'd']], quiz: [['a', 'Pertanyaan', 'l'], ['b', 'Jawaban', 'd']],
    end: [['a', 'Balon kata', 'd'], ['b', 'Tanda besar', 'd']],
  };
  var LOUD = { cut: 'abcghijk', photo: 'd', phone: 'cd' }, BLACK = { a: 'd', b: 'e', c: 'f', g: 'd', h: 'f', i: 'd', j: 'e', k: 'd' };   // a written carousel uses the owner's own looks; the others stay for choosing by hand
  var W = RULES.width, H = RULES.feed, M = RULES.margin, MW = W - 2 * M, FLOOR = H - M - 94;   // text never goes below FLOOR
  var FONT = { title: ['900', '"Montserrat", "Inter", system-ui, sans-serif'], number: ['400', 'Anton, Impact, sans-serif'], hand: ['700', '"Kalam", "Comic Sans MS", cursive'], note: ['700', '"Kalam", "Comic Sans MS", cursive'], joke: ['700', '"Kalam", "Comic Sans MS", cursive'], body: ['500', '"Inter", system-ui, sans-serif'], point: ['700', '"Inter", system-ui, sans-serif'], small: ['700', '"Inter", system-ui, sans-serif'] };
  var LOGO = ['487,417 540,417 740,660 687,660', '592,417 645,417 666,442 725,369 778,369 666,507', '793,417 846,417 747,540 846,660 793,660 692,540', '487,660 540,660 607.6,577.5 581.1,545.2', '552,709 607,709 661.3,642.8 633.8,609.3'];
  function font(k, px) { return FONT[k][0] + ' ' + px + 'px ' + FONT[k][1]; }
  /** A number stays with its unit: "60 kg" never breaks. */
  function glue(s) { return String(s || '').trim().replace(/(\d) (?=(?:kg|g|mg|kkal|cm|mm|ml|menit|detik|jam|hari|minggu|bulan|tahun|kali|set|rep|sesi|klien|orang|studi|gram|persen|x)(?![a-z]))/gi, '$1\u00a0'); }
  function words(s) { return String(s || '').trim().split(/\s+/).filter(Boolean).length; }

  /** Looks for a whole carousel. slides = [{layout, headline, look?}]; seed = the post's number, so posts start differently. A look that a formula asks for stays. */
  function plan(slides, seed) {
    var used = {}, last = '', before = '', out = [], cuts = 0;
    slides.forEach(function (x, i) {   // a black closing slide with the big sign never follows a title with the same sign
      var k = LOOKS[x.layout] ? x.layout : 'title', l = LOOKS[k].filter(function (y) { return !LOUD[k] || (LOUD[k].indexOf(y[0]) !== -1) !== (k === 'photo' && before === 'photod'); }), best = null, most = 1e9, n = counted(x.headline);
      if (k === 'number' && (n < 4 || n > 120)) l = l.slice(1); else if (k === 'number' && !used.numbera) l = l.slice(0, 1);   // squares only for what can be counted, and then first
      l.forEach(function (x, j) {
        var cost = (used[k + x[0]] || 0) * 4 + (x[2] === last && last !== 'm' ? 3 : 0) + (k + x[0] === 'endb' && before === 'titlea' ? 3 : 0) + ((j + (seed || 0) + i) % l.length) * .5;
        if (cost < most) { most = cost; best = x; }
      });
      best = LOOKS[k].filter(function (y) { return y[0] === x.look; })[0] || best;
      if (k === 'quiz') best = LOOKS.quiz[before === 'quiza' ? 1 : 0];   // the question, then its answer
      if (k === 'cut' && ++cuts % 3 === 0 && last !== 'd' && BLACK[best[0]]) best = LOOKS.cut.filter(function (y) { return y[0] === BLACK[best[0]]; })[0];   // every third cut-out stands on black
      used[k + best[0]] = (used[k + best[0]] || 0) + 1; last = best[2]; before = k + best[0]; out.push(best[0]);
    });
    return out;
  }

  /** "49 studi" → 49, "1,6 g" → 0: what can be shown as that many squares. */
  function counted(s) { var m = /^\s*(\d{1,3})(?![\d.,%x])/.exec(String(s || '')); return m ? Number(m[1]) : 0; }

  // ── Text ──
  function wrap(g, s, w) {
    var out = [];
    s.split('\n').forEach(function (par) {
      var cur = '';
      par.split(/[ \t]+/).filter(Boolean).forEach(function (x) { var t = cur ? cur + ' ' + x : x; if (cur && g.measureText(t).width > w) { out.push(cur); cur = x; } else cur = t; });
      if (cur) out.push(cur);
    });
    return out;
  }
  /** Largest size of rule r where s fits w in its lines (smaller than the smallest when a text is far too long), lines of about the same length. */
  function block(g, s, kind, r, w) {
    s = glue(s); if (!s) return null;
    if (kind === 'title') return heading(g, s, r, w);
    var px = r[0], ls, wide = function (l, x) { return l.some(function (t) { return g.measureText(t).width > x; }); };
    for (;; px -= 2) { g.font = font(kind, px); ls = wrap(g, s, w); if (px <= 24 || (ls.length <= r[2] && !wide(ls, w))) break; }
    var lo = w * .4, hi = w;
    for (var i = 0; i < 14; i++) { var m = (lo + hi) / 2, t = wrap(g, s, m); if (t.length <= ls.length && !wide(t, m)) hi = m; else lo = m; }
    ls = wrap(g, s, hi);
    return { ls: ls, px: px, lh: px * r[3], h: ls.length * px * r[3], kind: kind, w: Math.max.apply(null, ls.map(function (l) { return g.measureText(l).width; })) };
  }
  /** A title: one line when it fits at full size, else two lines, broken after a comma when there is one. */
  function heading(g, s, r, w) {
    var a = s.split(/[ \t\n]+/), at = r[0], wide = function (l) { g.font = font('title', 100); return g.measureText(l).width / 100; }, ls = [s.replace(/\n/g, ' ')], best = 1e9;
    if (r[2] > 1 && a.length > 1 && wide(ls[0]) * at > w) for (var i = 1; i < a.length; i++) {
      var two = [a.slice(0, i).join(' '), a.slice(i).join(' ')], cost = Math.max(wide(two[0]), wide(two[1])) * (/[,.:;?!]$/.test(a[i - 1]) ? .8 : 1);
      if (cost < best) { best = cost; ls = two; }
    }
    var m = Math.max.apply(null, ls.map(wide)), px = Math.min(at, Math.floor(w / m));
    return { ls: ls, px: px, lh: px * r[3], h: ls.length * px * r[3], kind: 'title', w: m * px };
  }
  function box(o, what, x, y, w, h, more) { o.boxes.push(Object.assign({ what: what, x: x, y: y, w: w, h: h }, more)); }
  /**
   * The marked word of a title (T-4073): a marker behind it or a line under it, by hand.
   * MARK lives for one draw(); the first line that has the word takes it, and a title without the word gets nothing.
   */
  var MARK = null;
  function bare(x) { return String(x).toLowerCase().replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ''); }
  function marked(g, l, x, base, px, color, o) {
    if (!MARK || MARK.done) return;
    var re = /\S+/g, m; while ((m = re.exec(l)) && bare(m[0]) !== MARK.w); if (!m) return;
    var lead = m[0].search(/[\p{L}\d]/u), t = m[0].slice(lead).replace(/[^\p{L}\d]+$/u, ''), at = x + g.measureText(l.slice(0, m.index + lead)).width, w = g.measureText(t).width, pts = [];
    MARK.done = true; o.word = { k: MARK.k, x: at, y: base - px * .72, w: w, h: px * .72, px: px, color: color };
    g.save();
    if (MARK.k === 'line') {
      for (var i = 0; i <= 24; i++) pts.push([at - px * .05 + (w + px * .1) * i / 24, base + px * (.17 - .05 * Math.sin(i / 24 * Math.PI) - .02 * i / 24)]);
      line(g, pts, px * .075, color);
    } else {
      // a marker behind the word, drawn in one sweep: a little uphill, with a rough end (T-4082; a loop around a word never looked good)
      var l0 = at - px * .07, r0 = at + w + px * .09, t0 = base - px * .46, b0 = base + px * .1;
      g.fillStyle = color === RULES.ink ? '#D9D9D3' : '#555551'; g.beginPath(); g.moveTo(l0 + px * .03, t0 + px * .05); g.lineTo(r0, t0 - px * .03); g.lineTo(r0 - px * .05, t0 + (b0 - t0) * .4); g.lineTo(r0 + px * .03, b0 - px * .06); g.lineTo(l0, b0 + px * .02); g.lineTo(l0 + px * .04, t0 + (b0 - t0) * .55); g.closePath(); g.fill();
    }
    g.restore();
  }
  /** Lines from the left edge x; the top of the block is y. bg = the colour behind it (measured by the tests). */
  function put(g, b, x, y, color, bg, o) {
    if (!b) return y;
    g.font = font(b.kind, b.px); g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    b.ls.forEach(function (l, i) { var at = y + i * b.lh + b.lh / 2 + b.px * .35; if (b.kind === 'title') { marked(g, l, x, at, b.px, color, o); g.fillStyle = color; } g.fillText(l, x, at); });
    box(o, b.kind, x, y, b.w, b.h, { px: b.px, color: color, bg: bg, lines: b.ls.length });
    return y + b.h;
  }
  /** Handwriting, a little uphill. x, y = the left top of the flat text. */
  function scribble(g, b, x, y, color, bg, o) {
    if (!b) return;
    g.save(); g.translate(x, y + b.h); g.rotate(-.05); g.font = font('hand', b.px); g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(b.ls[0], 0, -b.h * .3); g.restore();
    box(o, 'hand', x, y - b.w * .05, b.w, b.h + b.w * .05, { px: b.px, color: color, bg: bg, lines: 1 });
  }
  function small(g, s, x, y, align, color, bg, px, o) {
    g.font = font('small', px); g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y);
    var w = g.measureText(s).width; box(o, 'foot', align === 'right' ? x - w : x, y - px * .75, w, px, { px: px, color: color, bg: bg, lines: 1 });
  }

  /** Text of the owner's style: from the left, from the right or centred; halo = a white edge, for text that may touch a picture. */
  function say(g, b, align, x, y, color, bg, o, halo) {
    if (!b) return y;
    var left = align === 'right' ? x - b.w : align === 'center' ? x - b.w / 2 : x;
    g.font = font(b.kind, b.px); g.textAlign = align; g.textBaseline = 'alphabetic';
    var at = function (i) { return y + i * b.lh + b.lh / 2 + b.px * .35; };
    if (halo) { g.strokeStyle = bg; g.lineWidth = 12; g.lineJoin = 'round'; b.ls.forEach(function (l, i) { g.strokeText(l, x, at(i)); }); }
    if (b.kind === 'title' && !b.what) b.ls.forEach(function (l, i) { var w = g.measureText(l).width; marked(g, l, align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, at(i), b.px, color, o); });
    g.fillStyle = color; b.ls.forEach(function (l, i) { g.fillText(l, x, at(i)); });
    box(o, b.what || b.kind, left, y, b.w, b.h, { px: b.px, color: color, bg: bg, lines: b.ls.length });
    return y + b.h;
  }
  /** A text in a box of its own (a cell, a bubble, a step), so the tests don't take it for the title. */
  function cell(g, s, kind, r, w) { var b = block(g, s, kind, r, w); if (b) b.what = 'cell'; return b; }

  // ── Shapes ──
  function rect(g, x, y, w, h, color, r) { g.fillStyle = color; if (!r) { g.fillRect(x, y, w, h); return; } g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
  function line(g, pts, width, color) { g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke(); }
  function logo(g, x, y, h, color) {
    var k = h / 340;
    g.save(); g.translate(x - 487 * k, y - 369 * k); g.scale(k, k); g.fillStyle = color;
    LOGO.forEach(function (p) { g.beginPath(); p.split(' ').forEach(function (q, i) { var a = q.split(','); g[i ? 'lineTo' : 'moveTo'](Number(a[0]), Number(a[1])); }); g.closePath(); g.fill(); });
    g.restore();
  }
  /** A weight plate seen from the front. */
  function plate(g, x, y, r, color, bg) {
    var ring = function (k, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r * k, 0, Math.PI * 2); g.fill(); };
    ring(1, color); ring(.9, bg); ring(.84, color); ring(.44, bg); ring(.38, color); ring(.1, bg);
    g.strokeStyle = bg; g.lineWidth = r * .15; g.lineCap = 'round';
    for (var i = 0; i < 3; i++) { var a = i * Math.PI * 2 / 3 - Math.PI / 2; g.beginPath(); g.arc(x, y, r * .64, a - .42, a + .42); g.stroke(); }
  }
  /** The big quiet sign behind a title: a question mark for a question, a plate for the coach, the X for XNK. */
  function sign(g, d, x, y, h, color, bg) {
    if (/\?/.test(d.f.title || '')) { g.font = font('number', h); g.fillStyle = color; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText('?', x, y + h * 1.02); } else if (d.kind === 'coach') plate(g, x - h * .42, y + h * .5, h * .56, color, bg); else logo(g, x - h * .98, y + h * .06, h * .94, color);
  }
  function arrow(g, x, y, w, color) { g.lineCap = 'butt'; rect(g, x, y - 32, w - 60, 64, color); g.beginPath(); [[-250, -190], [-150, -190], [0, 0], [-150, 190], [-250, 190], [-100, 0]].forEach(function (p, i) { g[i ? 'lineTo' : 'moveTo'](x + w + p[0], y + p[1]); }); g.closePath(); g.fill(); }

  // ── Pictures ──
  function size(im) { return [im.naturalWidth || im.width, im.naturalHeight || im.height]; }
  /** The picture covers its box; d.zoom, d.px, d.py say which part. Without one: a grey place for it. */
  function cover(g, im, d, x, y, w, h, o) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    if (im) { var s = size(im), k = Math.max(w / s[0], h / s[1]) * d.zoom, dw = s[0] * k, dh = s[1] * k; g.drawImage(im, x + (w - dw) * d.px / 100, y + (h - dh) * d.py / 100, dw, dh); } else {
      g.fillStyle = '#C9C9C3'; g.fillRect(x, y, w, h); g.fillStyle = '#6B6B66'; g.font = font('small', 40); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('Gambar', x + w / 2, y + h / 2);
    }
    g.restore(); o.at = { x: x, y: y, w: w, h: h };
  }
  function fade(g, from, to, dark) {
    var f = g.createLinearGradient(0, from, 0, to); f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(.5, 'rgba(0,0,0,' + dark * .8 + ')'); f.addColorStop(1, 'rgba(0,0,0,' + dark + ')');
    g.fillStyle = f; g.fillRect(0, from, W, to - from);
  }
  /** A phone with an app screen at 0,0. Without a screen: a calm drawing of one. */
  function phone(g, im, w, h) {
    var b = w * .04, iw = w - 2 * b, r = w * .13;
    rect(g, 0, 0, w, h, '#000000', r); g.strokeStyle = '#4A4A46'; g.lineWidth = 3; g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, r); g.stroke();
    g.save(); g.beginPath(); g.roundRect(b, b, iw, h - 2 * b, r - b); g.clip(); g.fillStyle = '#F5F5F4'; g.fillRect(b, b, iw, h);
    if (im) { var s = size(im); g.drawImage(im, b, b, iw, s[1] * iw / s[0]); } else { rect(g, b, b, iw, 120, '#000000'); [190, 330, 470, 610, 750].forEach(function (t) { rect(g, b + 36, b + t, iw - 72, 104, '#DADAD5', 12); }); }
    g.restore();
  }
  /** Name or logo on the left, "2/6" on the right. */
  function foot(g, d, ink, mut, bg, o) {
    var y = H - M;
    if (d.kind === 'coach') { if (d.nama) small(g, d.nama, M, y - 8, 'left', ink, bg, RULES.foot, o); } else { logo(g, M, y - 46, 46, ink); box(o, 'logo', M, y - 46, 50, 46); }
    if (d.no) small(g, d.no, W - M, y - 8, 'right', mut, bg, RULES.foot, o);
  }
  function points(f) { return String(f.points || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean); }

  // ── Kinds ── each gets (g, d, im, o, t) with t(field, rule, width, font) = a measured text
  var K = RULES.ink, P = RULES.paper, DR = {};
  function under(t, w) { var b = t('body', RULES.body, w, 'body'); return { body: b, hand: b ? null : t('hand', RULES.hand, w, 'hand') }; }   // a sentence or handwriting, never both
  DR.title = {
    a: function (g, d, im, o, t) {
      var cut = 800, a = t('title', RULES.title, MW, 'title'), u = under(t, MW), s = t('source', RULES.source, MW, 'body');
      rect(g, 0, 0, W, cut, K); sign(g, d, W + 40, -40, 640, RULES.ghostDark, K);
      put(g, a, M, cut - 72 - a.h, P, K, o);
      put(g, u.body, M, cut + 60, K, P, o); scribble(g, u.hand, M, cut + 80, K, P, o); put(g, s, M, FLOOR - (s ? s.h : 0), RULES.mut, P, o);
      foot(g, d, K, RULES.mut, P, o);
    },
    b: function (g, d, im, o, t) {
      var a = t('title', RULES.bar, MW - 24, 'title'), u = under(t, MW), s = t('source', RULES.source, MW, 'body'), low = u.body || u.hand;
      sign(g, d, W + 30, 30, 760, RULES.ghost, P);
      var y = FLOOR - (s ? s.h + 36 : 0) - (low ? low.h + 52 : 0) - a.h - 20, n = a.ls.length - 1;
      rect(g, M - 24, y + n * a.lh + 2, (g.font = font('title', a.px), g.measureText(a.ls[n]).width) + 48, a.lh, K);   // the last line stands on black
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      a.ls.forEach(function (l, i) { g.font = font('title', a.px); marked(g, l, M, y + i * a.lh + a.lh / 2 + a.px * .35, a.px, i === n ? P : K, o); g.fillStyle = i === n ? P : K; g.fillText(l, M, y + i * a.lh + a.lh / 2 + a.px * .35); });
      box(o, 'title', M, y, a.w, a.h, { px: a.px, color: K, bg: P, lines: a.ls.length }); y += a.h + 52;
      put(g, u.body, M, y, K, P, o); scribble(g, u.hand, M, y, K, P, o); put(g, s, M, FLOOR - (s ? s.h : 0), RULES.mut, P, o);
      foot(g, d, K, RULES.mut, P, o);
    },
    c: function (g, d, im, o, t) {
      rect(g, 0, 0, W, H, K);
      var y = put(g, t('title', RULES.title, MW, 'title'), M, M, P, K, o), u = under(t, MW - 56), s = t('source', RULES.source, MW - 56, 'body'), low = u.body || u.hand, lh = (low ? low.h : 0) + (s ? s.h + 24 : 0), top = FLOOR - lh;
      if (top - y > 440) arrow(g, M, (y + top) / 2, MW, P); else if (top - y > 90) rect(g, M, (y + top) / 2 - 6, MW, 12, P);
      if (lh) rect(g, M, top, 12, lh, P);
      put(g, u.body, M + 56, top, P, K, o); scribble(g, u.hand, M + 56, top, P, K, o); put(g, s, M + 56, FLOOR - (s ? s.h : 0), RULES.mutDark, K, o);
      foot(g, d, P, RULES.mutDark, K, o);
    },
  };
  /** "49 studi" → the figure and what it counts. */
  function figure(g, d, w, high) {
    var m = /^([^\d]*[\d.,]+(?:\s*[-–]\s*[\d.,]+)?\s*%?x?)\s*(.*)$/i.exec(String(d.f.title || '').trim()) || [0, d.f.title, ''], n = block(g, m[1], 'number', [high, 120, 1, 1.02], w), unit = block(g, m[2], 'title', RULES.unit, w), side = !!unit && m[2].length < 8;
    if (side) n = block(g, m[1], 'number', [high, 120, 1, 1.02], w - unit.w - 28);   // a short unit stands next to the figure
    return { n: n, side: side, unit: unit, count: counted(d.f.title) };
  }
  /** Anton without the empty room above and below its digits: y = top of the digits. Returns their bottom. */
  function digits(g, n, x, y, color, bg, o) { var h = n.px * .88; g.font = font('number', n.px); g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(n.ls[0], x, y + h); box(o, 'number', x, y, n.w, h, { px: n.px, color: color, bg: bg, lines: 1 }); return y + h; }
  DR.number = {
    a: function (g, d, im, o, t) {   // as many squares as the number says; another number falls back to the standing one
      var q = figure(g, d, MW, 300); if (q.count < 4 || q.count > 120) return DR.number.b(g, d, im, o, t);
      var u = under(t, MW), s = t('source', RULES.source, MW, 'body'), low = u.body || u.hand, nh = q.n.px * .88;
      var top = FLOOR - (s ? s.h + 36 : 0) - (low ? low.h + 40 : 0) - nh, room = top - 64 - M, cols = 1;
      while (Math.ceil(q.count / cols) * MW / cols > room) cols++;
      var cell = MW / cols, gap = Math.max(6, cell * .16);
      for (var i = 0; i < q.count; i++) rect(g, M + (i % cols) * cell + gap / 2 - gap / 2, M + Math.floor(i / cols) * cell, cell - gap, cell - gap, K, Math.min(10, cell * .1));
      box(o, 'pic', M, M, MW, Math.ceil(q.count / cols) * cell - gap);
      var y = digits(g, q.n, M, top, K, P, o); if (q.unit) put(g, q.unit, M + q.n.w + 28, y - q.unit.h + 8, K, P, o);
      put(g, u.body, M, y + 40, K, P, o); scribble(g, u.hand, M, y + 40, K, P, o); put(g, s, M, FLOOR - (s ? s.h : 0), RULES.mut, P, o);
      foot(g, d, K, RULES.mut, P, o);
    },
    b: function (g, d, im, o, t) {
      rect(g, 0, 0, W, H, K);
      var q = figure(g, d, MW, 720), u = under(t, MW), s = t('source', RULES.source, MW, 'body'), low = u.body || u.hand, y = digits(g, q.n, M, M, P, K, o);
      var top = FLOOR - (s ? s.h + 36 : 0) - (low ? low.h : 0); if (q.side) put(g, q.unit, M + q.n.w + 28, y - q.unit.h + 14, P, K, o); else if (q.unit) { put(g, q.unit, M, y + 28, P, K, o); y += 28 + q.unit.h; }
      if (top - y > 260 && d.kind === 'coach') barbell(g, (y + top) / 2, P); else if (top - y > 200) rect(g, M, (y + top) / 2 + 30, MW, 12, P);
      put(g, u.body, M, top, P, K, o); scribble(g, u.hand, M, top, P, K, o); put(g, s, M, FLOOR - (s ? s.h : 0), RULES.mutDark, K, o);
      foot(g, d, P, RULES.mutDark, K, o);
    },
    c: function (g, d, im, o, t) {   // the figure stands on the black floor
      var cut = 800, q = figure(g, d, MW, 660), u = under(t, MW), s = t('source', RULES.source, MW, 'body');
      rect(g, 0, 0, W, cut, RULES.mist); rect(g, 0, cut, W, H - cut, K);
      var tail = /,/.test(q.n.ls[0]) ? Math.round(q.n.px * .19) : 0;   // a comma hangs below the line: it stands on the floor, the digits above it
      digits(g, q.n, M, cut - tail - q.n.px * .88 + 2, K, RULES.mist, o);
      var y = cut + 36; if (q.side) put(g, q.unit, M + q.n.w + 28, cut - tail - q.unit.h - 12, K, RULES.mist, o); else if (q.unit) y = put(g, q.unit, M, cut + 44, P, K, o);
      put(g, u.body, M, y + 20, P, K, o); scribble(g, u.hand, M, y + 32, P, K, o); put(g, s, M, FLOOR - (s ? s.h : 0), RULES.mutDark, K, o);
      foot(g, d, P, RULES.mutDark, K, o);
    },
  };
  function barbell(g, y, color) {
    rect(g, M, y - 8, MW, 16, color, 8);
    [[90, 176, 34], [134, 120, 26], [170, 70, 18]].forEach(function (p) { rect(g, M + p[0] - p[2] / 2, y - p[1] / 2, p[2], p[1], color, 6); rect(g, W - M - p[0] - p[2] / 2, y - p[1] / 2, p[2], p[1], color, 6); });
  }
  function listed(dark) {
    return function (g, d, im, o, t) {
      var bg = dark ? K : P, ink = dark ? P : K, l = points(d.f).slice(0, 4), y;
      rect(g, 0, 0, W, H, bg); y = put(g, t('title', RULES.titleSide, MW, 'title'), M, M, ink, bg, o) + 56;
      var s = t('source', RULES.source, MW, 'body'), end = FLOOR - (s ? s.h + 28 : 0), rh = (end - y) / Math.max(l.length, 1), left = dark ? 132 : 150;
      l.forEach(function (x, i) {
        var b = block(g, x, 'point', RULES.point, MW - left), mid = y + rh * i + rh / 2;
        rect(g, M, y + rh * i, MW, dark ? 3 : 6, ink);
        if (dark) { g.strokeStyle = ink; g.lineWidth = 6; g.strokeRect(M + 3, mid - 38, 76, 76); line(g, [[M + 20, mid + 2], [M + 36, mid + 20], [M + 78, mid - 34]], 12, ink); } else { g.font = font('number', 120); g.fillStyle = ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(String(i + 1), M, mid + 53); }
        put(g, b, M + left, mid - b.h / 2, ink, bg, o);
      });
      put(g, s, M, FLOOR - (s ? s.h : 0), dark ? RULES.mutDark : RULES.mut, bg, o); foot(g, d, ink, dark ? RULES.mutDark : RULES.mut, bg, o);
    };
  }
  DR.list = { a: listed(false), b: listed(true) };
  /** Two halves: "Mitos: …" crossed out, "Fakta: …" ticked. */
  function versus(first, second) {
    return function (g, d, im, o, t) {
      var cut = 660, l = points(d.f).slice(0, 2).map(function (x) { var m = /^([^:]{1,16}):\s*(.+)$/.exec(x); return m ? [m[1], m[2][0].toUpperCase() + m[2].slice(1)] : ['', x]; });
      [[0, cut, first, second], [cut, H - cut, second, first]].forEach(function (h, i) {
        var bg = h[2], ink = h[3], x = l[i], yes = i === 1; rect(g, 0, h[0], W, h[1], bg);
        var top = h[0] + (yes ? 72 : M);
        line(g, yes ? [[W - M - 120, top + 66], [W - M - 76, top + 112], [W - M - 8, top + 12]] : [[W - M - 108, top + 8], [W - M - 8, top + 108]], 26, ink); if (!yes) line(g, [[W - M - 8, top + 8], [W - M - 108, top + 108]], 26, ink);
        if (!x) return;
        if (x[0]) { var tag = block(g, x[0].toUpperCase(), 'small', [36, 30, 1, 1.2], 460); rect(g, M, top, tag.w + 48, 72, ink, 10); put(g, tag, M + 24, top + 36 - tag.h / 2, bg, ink, o); }
        var b = block(g, x[1], 'title', RULES.titleSide, MW), end = yes ? FLOOR : cut - 72; put(g, b, M, end - b.h, ink, bg, o);
      });
      foot(g, d, first, first === K ? RULES.mut : RULES.mutDark, second, o);
    };
  }
  DR.vs = { a: versus(P, K), b: versus(K, P) };
  DR.photo = {
    a: function (g, d, im, o, t) {
      cover(g, im, d, 0, 0, W, H, o); fade(g, H * .36, H, .94);
      var a = t('title', RULES.title, MW, 'title'), h = t('hand', RULES.hand, MW, 'hand'); if (h) scribble(g, h, M, FLOOR - h.h, P, K, o);
      put(g, a, M, FLOOR - (h ? h.h + h.w * .05 + 12 : 0) - a.h, P, K, o); foot(g, d, P, RULES.mutDark, K, o);
    },
    b: function (g, d, im, o, t) {
      var a = t('title', RULES.titleSide, MW, 'title'), h = t('hand', RULES.hand, MW, 'hand'), top = FLOOR - (h ? h.h + h.w * .05 + 16 : 0) - a.h;
      cover(g, im, d, 0, 0, W, top - 64, o);
      put(g, a, M, top - 8, K, P, o); if (h) scribble(g, h, M, FLOOR - h.h, K, P, o); foot(g, d, K, RULES.mut, P, o);
    },
    c: function (g, d, im, o, t) {
      cover(g, im, d, 0, 0, W, H, o); fade(g, H * .8, H, .9);
      var a = t('title', RULES.strip, MW - 48, 'title'), h = t('hand', RULES.hand, MW, 'hand'), sh = a.px * 1.36, y = FLOOR - 30 - (h ? h.h + 40 : 0) - a.ls.length * sh;
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.font = font('title', a.px); a.ls.forEach(function (l, i) { rect(g, M, y + i * sh, g.measureText(l).width + 48, sh + 1, P); });
      a.ls.forEach(function (l, i) { marked(g, l, M + 24, y + i * sh + sh / 2 + a.px * .35, a.px, K, o); g.fillStyle = K; g.fillText(l, M + 24, y + i * sh + sh / 2 + a.px * .35); });
      box(o, 'title', M, y, a.w + 48, a.ls.length * sh, { px: a.px, color: K, bg: P, lines: a.ls.length });
      if (h) { var yy = y + a.ls.length * sh; rect(g, M, yy, h.w + 48, h.h + 24, K); put(g, h, M + 24, yy + 12, P, K, o); }
      foot(g, d, P, RULES.mutDark, K, o);
    },
  };
  DR.pic = {
    a: function (g, d, im, o, t) {
      var y = put(g, t('title', RULES.titleSide, MW, 'title'), M, M, K, P, o) + 40, h = t('hand', RULES.hand, MW - 130, 'hand'), ph = FLOOR + 10 - (h ? h.h + h.w * .05 + 24 : 0) - y;
      g.save(); g.beginPath(); g.roundRect(M, y, MW, ph, RULES.radius); g.clip(); cover(g, im, d, M, y, MW, ph, o); g.restore(); box(o, 'pic', M, y, MW, ph);
      if (h) { scribble(g, h, W - M - 70 - h.w, FLOOR + 10 - h.h, K, P, o); var ax = W - M - 26, ay = FLOOR - 6; g.strokeStyle = K; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(ax - 28, ay); g.quadraticCurveTo(ax + 14, ay - 8, ax, y + ph + 24); g.stroke(); line(g, [[ax - 20, y + ph + 42], [ax - 1, y + ph + 22], [ax + 18, y + ph + 44]], 7, K); }
      foot(g, d, K, RULES.mut, P, o);
    },
    b: function (g, d, im, o, t) {
      rect(g, 0, 0, W, H, K);
      var y = put(g, t('title', RULES.titleSide, MW, 'title'), M, M, P, K, o) + 48, h = t('hand', RULES.hand, MW, 'hand'), ph = FLOOR + 10 - (h ? h.h + h.w * .05 + 32 : 0) - y;
      cover(g, im, d, 0, y, W, ph, o); if (h) scribble(g, h, M, FLOOR + 10 - h.h, P, K, o); foot(g, d, P, RULES.mutDark, K, o);
    },
    c: function (g, d, im, o, t) {
      rect(g, 0, 0, W, H, RULES.mist);
      var a = t('title', RULES.titleSide, MW, 'title'), h = t('hand', RULES.hand, 640, 'hand'), top = FLOOR - a.h, w = 760, cap = h ? 128 : 48, ph = top - 72 - 100 - cap - 36;
      g.save(); g.translate(W / 2 + 40, 84 + (ph + cap + 36) / 2); g.rotate(.045);
      g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 50; g.shadowOffsetY = 20; rect(g, -w / 2, -(ph + cap + 36) / 2, w, ph + cap + 36, P); g.shadowColor = 'rgba(0,0,0,0)'; g.shadowBlur = 0; g.shadowOffsetY = 0;
      cover(g, im, d, -w / 2 + 36, -(ph + cap + 36) / 2 + 36, w - 72, ph, o);
      if (h) { g.font = font('hand', h.px); g.fillStyle = K; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(h.ls[0], -w / 2 + 40, (ph + cap + 36) / 2 - 42); }
      g.rotate(-.12); rect(g, -110, -(ph + cap + 36) / 2 - 26, 220, 60, 'rgba(17,17,17,.82)'); g.restore();   // tape
      o.at = { x: W / 2 + 40 - w / 2, y: 100, w: w, h: ph }; box(o, 'pic', W / 2 + 40 - w / 2, 100, w, ph + cap);
      put(g, a, M, top, K, RULES.mist, o); foot(g, d, K, RULES.mut, RULES.mist, o);
    },
  };
  // ── The owner's own style: white page, capitals, one written line, a cut-out without a box, a side joke ──
  /** Name and source on one line, or the source above the name when both are too long. */
  function signature(g, d, align, x, color, bg, o) {
    var name = d.kind === 'coach' ? d.nama : /xnkcoach\.id/.test(d.f.body || '') ? '' : 'XNK Coach', src = String(d.f.source || '').trim(), px = 28, y = H - 60, gap = 48;
    g.font = font('hand', px);
    var a = g.measureText(name).width, r = src ? block(g, src, 'hand', [px, 28, 2, 1.3], MW) : null, one = r && r.ls.length === 1 && a + gap + r.w <= MW * .75;
    var text = function (s, w, at, yy) { g.font = font('hand', px); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.strokeStyle = bg; g.lineWidth = 12; g.lineJoin = 'round'; if (bg === P || d.tpl === 's-cut') g.strokeText(s, at, yy); g.fillStyle = color; g.fillText(s, at, yy); };
    var all = one ? a + gap + r.w : a, at = align === 'right' ? x - all : x;
    if (name) text(name, a, at, y);
    if (one) text(r.ls[0], r.w, at + a + gap, y); else if (r) r.ls.forEach(function (l, i) { var w = g.measureText(l).width; text(l, w, align === 'right' ? x - w : x, y - (r.ls.length - i) * 38); });
    box(o, 'sign', Math.min(at, r && !one && align === 'right' ? x - r.w : at), y - 28 - (r && !one ? r.ls.length * 38 : 0), Math.max(all, r && !one ? r.w : 0), 28 + (r && !one ? r.ls.length * 38 : 0), { px: px, color: color, bg: bg, lines: 1 });
  }
  /** The side joke, a little askew. x = left or right edge, y = its middle. */
  function aside(g, b, align, x, y, tilt, o, ink, bg) {
    ink = ink || K; bg = bg || P;
    if (!b) return;
    g.save(); g.translate(align === 'right' ? x - b.w / 2 : x + b.w / 2, y); g.rotate(tilt); say(g, b, 'center', 0, -b.h / 2, ink, bg, { boxes: [] }, true); g.restore();
    box(o, 'joke', align === 'right' ? x - b.w : x, y - b.h / 2, b.w, b.h, { px: b.px, color: ink, bg: bg, lines: b.ls.length });
  }
  function joke(g, s, w) { return block(g, String(s || '').trim(), 'joke', RULES.joke, w); }
  /** Capitals, and a figure as big as it can be: "5–10 set". Returns the bottom. */
  function loud(g, d, align, x, y, color, bg, o) {
    var s = glue(d.f.title).toUpperCase(), m = /^([\d.,]+(?:\s*[-–]\s*[\d.,]+)?\s*%?)[\s\u00a0]*(\p{L}{1,9})?$/u.exec(s);
    if (!m) return say(g, block(g, s || ' ', 'title', RULES.loud, MW), align, x, y, color, bg, o);
    y = say(g, block(g, m[1], 'title', RULES.loudNumber, MW), align, x, y - 24, color, bg, o);
    return m[2] ? say(g, block(g, m[2], 'title', RULES.loud, MW), align, x, y, color, bg, o) : y;
  }
  /** "4 10* 18 29" → a line of ranges, the marked one black. Returns its height. */
  function ranges(f) { var l = String(f.bar || '').split(/[\s|;]+/).map(function (x) { return { on: /\*/.test(x), n: parseFloat(x.replace(/\*/g, '').replace(',', '.')), t: x.replace(/\*/g, '') }; }).filter(function (x) { return x.n > 0; }).slice(0, 6); return l.length > 1 && l.every(function (x, i) { return !i || x.n > l[i - 1].n; }) ? l : []; }
  function bar(g, l, y, o, ink) {
    var max = l[l.length - 1].n, from = 0;
    l.forEach(function (x) {
      var to = MW * x.n / max; rect(g, M + from + (from ? 10 : 0), y, to - from - (from ? 10 : 0), 20, x.on ? ink : ink === K ? '#D9D9D5' : '#4A4A46');
      g.font = font('hand', 36); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; var w = g.measureText(x.t).width; g.fillText(x.t, Math.max(M + w / 2, Math.min(W - M - w / 2, M + to)), y + 62); from = to;
    });
    box(o, 'bar', M, y, MW, 72);
  }
  /** "2 set × 2 hari = 4: otot mulai nambah" → big sum, small words below. */
  function sums(g, d, align, x, y, o, ink, bg) {
    points(d.f).slice(0, 3).forEach(function (s) {
      var m = /^([^:]{1,28}):\s*(.+)$/.exec(s) || [0, s, ''];
      y = say(g, block(g, m[1], 'title', RULES.sum, MW), align, x, y + 36, ink, bg, o); y = say(g, block(g, m[2], 'note', [46, 36, 1, 1.2], MW), align, x, y, ink, bg, o);
    });
    return y;
  }
  var STICK = typeof WeakMap === 'function' ? new WeakMap() : null;
  /**
   * A cut-out for a black page: the white around the figure goes (from the top and the sides inwards, so white inside it stays).
   * → {pic, edge: the same shape in white} or null when there is nothing to cut (no canvas, or an almost white picture).
   */
  function sticker(im) {
    if (typeof document === 'undefined' || !STICK) return null;
    if (STICK.has(im)) return STICK.get(im);
    var s = size(im), k = Math.min(1, 900 / Math.max(s[0], s[1])), w = Math.round(s[0] * k), h = Math.round(s[1] * k), a = document.createElement('canvas'), b = document.createElement('canvas'), out = null;
    a.width = b.width = w; a.height = b.height = h;
    var g = a.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
    try {
      var px = g.getImageData(0, 0, w, h), q = px.data, seen = new Uint8Array(w * h), todo = [], n = 0;
      var add = function (i) { if (!seen[i] && Math.min(q[i * 4], q[i * 4 + 1], q[i * 4 + 2]) > 232) { seen[i] = 1; todo.push(i); } };
      for (var x = 0; x < w; x++) add(x);
      for (var y = 0; y < h; y++) { add(y * w); add(y * w + w - 1); }
      while (todo.length) { var i = todo.pop(), cx = i % w; n++; q[i * 4 + 3] = 0; if (cx) add(i - 1); if (cx < w - 1) add(i + 1); if (i >= w) add(i - w); if (i < w * (h - 1)) add(i + w); }
      for (var z = Math.floor(w * h * .99 / w) * w; z < w * h; z++) { q[z * 4 + 3] = 0; seen[z] = 1; }   // many pictures have a thin line along the bottom
      var parts = [];   // specks that the picture's compression left behind are no part of the figure
      for (var j = 0; j < w * h; j++) if (!seen[j]) { var c = [j]; seen[j] = 1; for (var t = 0; t < c.length; t++) { var v = c[t], vx = v % w; [vx ? v - 1 : -1, vx < w - 1 ? v + 1 : -1, v - w, v + w].forEach(function (u) { if (u >= 0 && u < w * h && !seen[u]) { seen[u] = 1; c.push(u); } }); } parts.push(c); }
      var most = Math.max.apply(null, parts.map(function (c) { return c.length; }).concat(1)); parts.forEach(function (c) { if (c.length < most * .01) c.forEach(function (u) { q[u * 4 + 3] = 0; }); });
      if (n < w * h * .97) {
        g.putImageData(px, 0, 0); var e = b.getContext('2d'); e.drawImage(a, 0, 0); e.globalCompositeOperation = 'source-in'; e.fillStyle = P; e.fillRect(0, 0, w, h);
        out = { pic: a, edge: b };
      }
    } catch (err) { out = null; }
    STICK.set(im, out); return out;
  }
  /** The cut-out itself. On white it melts into the page; on black it gets a white edge, like a sticker. */
  function figureOn(g, im, x, y, w, h, bg) {
    g.save();
    if (bg === P) { g.globalCompositeOperation = 'multiply'; g.drawImage(im, x, y, w, h); g.restore(); return; }
    var s = sticker(im);
    if (!s) { g.beginPath(); g.roundRect(x, y, w, h, 24); g.clip(); g.drawImage(im, x, y, w, h); g.restore(); return; }
    for (var i = 0; i < 24; i++) g.drawImage(s.edge, x + Math.cos(i * Math.PI / 12) * 11, y + Math.sin(i * Math.PI / 12) * 11, w, h);
    g.drawImage(s.pic, x, y, w, h); g.restore();
  }
  /** Where the cut-out may stand, and how big: as large as fits, on the bottom edge; zoom, px and py move it from there. */
  function cutout(g, im, d, side, top, floor, wide, o, bg) {
    var s = im ? size(im) : [900, 1000], k = Math.min(wide / s[0], (floor - top) / s[1]), w = s[0] * k, h = s[1] * k, x = side === 'right' ? W - w : side === 'left' ? 0 : (W - w) / 2;
    var zw = w * d.zoom, zh = h * d.zoom, zx = (side === 'right' ? W - zw : side === 'left' ? 0 : x + (w - zw) / 2) + (d.px - 50) / 100 * W, zy = floor + (floor === H ? 6 : 0) - zh + (d.py - 50) / 100 * H;   // a little past the edge, so no line shows there
    if (im) figureOn(g, im, zx, zy, zw, zh, bg); else { rect(g, zx + 40, zy + 40, zw - 80, zh - 40, '#E4E4DF', 40); g.font = font('small', 40); g.fillStyle = '#6B6B66'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('Gambar', zx + zw / 2, zy + zh / 2); }
    box(o, 'cut', x, floor - h, w, h); o.at = { x: 0, y: 0, w: W, h: H, free: true };
    return { x: x, y: floor - h, w: w, h: h };
  }
  /**
   * One cut-out over two slides (T-4072): d.span = {side: 'r' | 'l', key}. It stands on the edge between them, as big and as high
   * on both, whatever their texts are; zoom, px and py are the same on both, so the halves meet.
   */
  function across(g, im, d, o, bg) {
    var s = im ? size(im) : [900, 1000], k = Math.min(1160 / s[0], 690 / s[1]) * d.zoom, w = s[0] * k, h = s[1] * k, x = (d.span.side === 'r' ? W : 0) + (Math.max(25, Math.min(75, d.px)) - 50) / 100 * W - w / 2, y = H + 6 - h + (d.py - 50) / 100 * H;
    if (im) figureOn(g, im, x, y, w, h, bg); else rect(g, x + 40, y + 40, w - 80, h - 40, '#E4E4DF', 40);
    var from = Math.max(0, x), to = Math.min(W, x + w); box(o, 'cut', from, y, Math.max(0, to - from), H - y); o.at = { x: 0, y: 0, w: W, h: H, free: true }; o.span = { x: x, y: y, w: w, h: h };
    return { x: x, y: y, w: w, h: h };
  }
  function cut(side, dark) {   // side = where the text stands
    var align = side === 'center' ? 'center' : side, x = side === 'left' ? M : side === 'right' ? W - M : W / 2, away = side === 'left' ? 'right' : side === 'right' ? 'left' : 'center', ink = dark ? P : K, bg = dark ? K : P;
    return function (g, d, im, o) {
      if (dark) rect(g, 0, 0, W, H, K);
      var y = loud(g, d, align, x, M, ink, bg, o), l = ranges(d.f), two = String(d.f.joke || '').split('|');
      y = say(g, block(g, d.f.body, 'note', RULES.note, MW), align, x, y + 20, ink, bg, o); y = sums(g, d, align, x, y, o, ink, bg);
      if (d.span) {
        var q = across(g, im, d, o, bg), js = joke(g, two.join(' ').trim(), RULES.jokeW); aside(g, js, side, x, Math.max(H - 420, y + 30 + (js ? js.h / 2 : 0)), side === 'left' ? -.07 : .07, o, ink, bg);
        signature(g, d, side, x, ink, bg, o); return q;
      }
      var j = joke(g, two[0], two[1] ? 400 : RULES.jokeW), j2 = joke(g, two[1], 400), pair = j && j2, room = j && !pair ? (side === 'center' ? j.w + 40 : j.w + M + 30) : 0;
      var p = cutout(g, im, d, away, y + 24 + (pair ? Math.max(j.h, j2.h) + 30 : 0), l.length ? H - 230 : H, W - room - (side === 'center' && room ? M : 0), o, bg), mid = Math.max(p.y + p.h * .36, y + 40 + (j ? j.h / 2 : 0));
      if (pair) { aside(g, j, 'left', M, y + 40 + j.h / 2, -.05, o, ink, bg); aside(g, j2, 'right', W - M, y + 40 + j2.h / 2, .05, o, ink, bg); } else if (side === 'left') aside(g, j, 'left', M, mid, -.07, o, ink, bg); else aside(g, j, 'right', W - M, mid, .07, o, ink, bg);
      if (l.length) bar(g, l, H - 206, o, ink);
      var right = side === 'right' || pair; signature(g, d, right ? 'right' : 'left', right ? W - M : M, ink, bg, o);
    };
  }
  DR.cut = { a: cut('left'), b: cut('right'), c: cut('center'), d: cut('left', true), e: cut('right', true), f: cut('center', true) };
  // ── More layouts for a cut-out (T-4082). A slide with sums or a scale keeps the plain layout: these have no room for them ──
  function plainCut(d) { return !!points(d.f).length || ranges(d.f).length > 0; }
  function jokeOf(d) { return String(d.f.joke || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean).join(' '); }
  /** A title in up to n lines that all run from edge to edge: short lines get bigger. */
  function tower(g, s, w, n, most, high) {
    var a = glue(s).toUpperCase().split(/[ \t\n]+/).filter(Boolean), best = null; if (!a.length) return { ls: [], h: 0 };
    g.font = font('title', 100);
    var wide = function (l) { return g.measureText(l).width / 100; }, size1 = function (l) { return Math.min(most, Math.floor(w / wide(l))); };
    (function split(i, ls) {
      if (i === a.length) { var px = ls.map(size1), h = px.reduce(function (x, y) { return x + y * .98; }, 0), low = Math.min.apply(null, px), k = Math.min(1, high / h), v = low * k + h * k * .05; if (!best || v > best.v) best = { v: v, ls: ls.map(function (l, j) { return { t: l, px: Math.floor(px[j] * k) }; }) }; return; }
      if (ls.length === n) return;
      for (var j = i + 1; j <= a.length; j++) split(j, ls.concat(a.slice(i, j).join(' ')));
    })(0, []);
    best.h = best.ls.reduce(function (x, l) { return x + l.px * .98; }, 0); best.w = Math.max.apply(null, best.ls.map(function (l) { g.font = font('title', l.px); return g.measureText(l.t).width; }));
    return best;
  }
  function putTower(g, b, x, y, color, bg, o) {
    var top = y; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    b.ls.forEach(function (l) { g.font = font('title', l.px); var at = y + l.px * .84; marked(g, l.t, x, at, l.px, color, o); g.fillStyle = color; g.fillText(l.t, x, at); y += l.px * .98; });
    if (b.ls.length) box(o, 'title', x, top, b.w, b.h, { px: Math.min.apply(null, b.ls.map(function (l) { return l.px; })), color: color, bg: bg, lines: Math.min(2, b.ls.length) });
    return y;
  }
  /** Black behind a word or a sentence, one strip per line. */
  function strips(g, b, x, y, ink, bg, o) {
    if (!b) return y; g.font = font(b.kind, b.px); var lh = Math.round(b.px * 1.3), pad = Math.round(b.px * .28), top = y;
    b.ls.forEach(function (l, i) { g.font = font(b.kind, b.px); rect(g, x, y + i * lh, g.measureText(l).width + pad * 2, lh + 1, bg); });
    b.ls.forEach(function (l, i) { g.font = font(b.kind, b.px); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; var at = y + i * lh + lh / 2 + b.px * .35; if (b.kind === 'title') marked(g, l, x + pad, at, b.px, ink, o); g.fillStyle = ink; g.fillText(l, x + pad, at); });
    box(o, b.kind, x, top, b.w + pad * 2, b.ls.length * lh, { px: b.px, color: ink, bg: bg, lines: b.ls.length }); return y + b.ls.length * lh;
  }
  DR.cut.g = function (g, d, im, o) {   // the figure stands on a black floor that holds the words
    if (plainCut(d)) return DR.cut.a(g, d, im, o);
    var a = block(g, glue(d.f.title).toUpperCase() || ' ', 'title', RULES.loud, MW), b = block(g, d.f.body, 'note', RULES.note, MW), j = joke(g, jokeOf(d), RULES.jokeW), src = !!String(d.f.source || '').trim(), top = H - (src ? 150 : 124) - (b ? b.h + 20 : 0) - a.h - 56;
    rect(g, 0, top, W, H - top, K); var p = cutout(g, im, d, j ? 'right' : 'center', 64, top, W - (j ? j.w + M + 30 : 2 * M), o, P);
    aside(g, j, 'left', M, Math.max(64 + (j ? j.h : 0), p.y + p.h * .32), -.07, o);
    var y = say(g, a, 'left', M, top + 56, P, K, o); say(g, b, 'left', M, y + 20, P, K, o); signature(g, d, 'left', M, P, K, o);
  };
  DR.cut.h = function (g, d, im, o) {   // the figure fills the page, the words stand on strips over it
    if (plainCut(d)) return DR.cut.a(g, d, im, o);
    var a = block(g, glue(d.f.title).toUpperCase() || ' ', 'title', [92, 50, 2, 1.12], MW - 56), b = block(g, d.f.body, 'note', RULES.note, MW - 40), j = joke(g, jokeOf(d), RULES.jokeW), th = a.ls.length * Math.round(a.px * 1.3), bh = b ? b.ls.length * Math.round(b.px * 1.3) : 0, y = H - 130 - bh - th - (b ? 12 : 0);
    cutout(g, im, d, 'center', j ? 40 + j.h : 48, H, W, o, P);
    aside(g, j, 'right', W - M, 72 + (j ? j.h / 2 : 0), .06, o);
    y = strips(g, a, M, y, P, K, o) + 12; if (b) strips(g, b, M, y, K, P, o); signature(g, d, 'left', M, K, P, o);
  };
  DR.cut.i = function (g, d, im, o) {   // the title is the picture: every line from edge to edge
    if (plainCut(d)) return DR.cut.a(g, d, im, o);
    var b = block(g, d.f.body, 'note', RULES.note, MW), y = putTower(g, tower(g, d.f.title, MW, 4, 260, 560), M, M, K, P, o), j = joke(g, jokeOf(d), RULES.jokeW);
    y = say(g, b, 'left', M, y + 24, K, P, o);
    var p = cutout(g, im, d, 'right', y + 24, H, W - (j ? j.w + M + 30 : M), o, P); aside(g, j, 'left', M, Math.max(p.y + p.h * .36, y + 40 + (j ? j.h / 2 : 0)), -.07, o); signature(g, d, 'left', M, K, P, o);
  };
  DR.cut.j = function (g, d, im, o) {   // the joke is what the figure says, big, in a balloon
    var s = jokeOf(d); if (plainCut(d) || !s) return DR.cut.b(g, d, im, o);
    var y = loud(g, d, 'left', M, M, K, P, o); y = say(g, block(g, d.f.body, 'note', RULES.note, MW), 'left', M, y + 20, K, P, o) + 40;
    var j = block(g, s, 'joke', [84, 44, 3, 1.14], 460); var bw = j.w + 96, bh = j.h + 72, bx = W - M - bw, by = y;
    var p = cutout(g, im, d, 'left', y + Math.min(bh * .55, 150), H, W - Math.min(bw, 420), o, P), tx = Math.min(bx + bw * .3, Math.max(bx + 60, p.x + p.w * .7));
    g.fillStyle = K; g.beginPath(); g.moveTo(tx - 10, by + bh - 30); g.lineTo(tx + 74, by + bh - 30); g.lineTo(tx - 46, by + bh + 84); g.closePath(); g.fill(); rect(g, bx, by, bw, bh, K, 44);
    j.what = 'joke'; say(g, j, 'center', bx + bw / 2, by + 36, P, K, o); signature(g, d, 'right', W - M, K, P, o);
  };
  DR.cut.k = function (g, d, im, o) {   // words on black, the figure steps out of the black onto the white
    if (plainCut(d)) return DR.cut.d(g, d, im, o);
    var a = block(g, glue(d.f.title).toUpperCase() || ' ', 'title', RULES.loud, MW), b = block(g, d.f.body, 'note', RULES.note, MW), j = joke(g, jokeOf(d), RULES.jokeW), end = M + a.h + (b ? b.h + 20 : 0), edge = Math.max(end + 60, 500);
    rect(g, 0, 0, W, edge, K); var y = say(g, a, 'left', M, M, P, K, o); say(g, b, 'left', M, y + 20, P, K, o);
    var p = cutout(g, im, d, 'right', end + 30, H, W - (j ? j.w + M + 30 : M), o, K); aside(g, j, 'left', M, Math.max(edge + 60 + (j ? j.h / 2 : 0), p.y + p.h * .5), -.07, o); signature(g, d, 'left', M, K, P, o);
  };
  DR.photo.d = function (g, d, im, o, t) {
    cover(g, im, d, 0, 0, W, H, o); fade(g, H * .34, H, .94);
    var a = block(g, String(d.f.title || '').toUpperCase(), 'title', RULES.loud, MW), h = t('hand', RULES.note, MW, 'note'), y = H - 130 - (h ? h.h + 20 : 0) - a.h;
    y = say(g, a, 'left', M, y, P, K, o); say(g, h, 'left', M, y + 20, P, K, o); signature(g, d, 'left', M, P, K, o);
  };
  /** An upright phone that runs off the page, the joke next to it. */
  function upright(side) {
    return function (g, d, im, o, t) {
      var x = side === 'left' ? M : W - M, y = loud(g, d, side, x, M, K, P, o), w = 600, px = side === 'left' ? W - M - w : M; y = say(g, t('hand', RULES.note, MW, 'note'), side, x, y + 20, K, P, o) + 48;
      g.save(); g.translate(px, y); phone(g, im, w, 1400); g.restore(); box(o, 'phone', px, y, w, H - y);
      aside(g, joke(g, d.f.joke, MW - w - 24), side, x, y + (H - y) * .5, side === 'left' ? -.07 : .07, o); signature(g, Object.assign({}, d, { f: {} }), side, x, K, P, o);
    };
  }
  DR.phone = {
    a: function (g, d, im, o, t) {
      rect(g, 0, 0, W, H, RULES.mist); g.save(); g.translate(430, 500); g.rotate(-.13); phone(g, im, 600, 1300); g.restore(); box(o, 'phone', 430, 430, 650, H - 430);
      var y = put(g, t('title', RULES.titleSide, MW, 'title'), M, M, K, RULES.mist, o), h = t('hand', RULES.hand, 420, 'hand');
      if (h) scribble(g, h, M, y + 40 + h.w * .05, K, RULES.mist, o);
      foot(g, Object.assign({}, d, { no: '' }), K, RULES.mut, RULES.mist, o); if (d.no) small(g, d.no, M + (d.kind === 'coach' ? 210 : 90), H - M - 8, 'left', RULES.mut, RULES.mist, RULES.foot, o);
    },
    b: function (g, d, im, o, t) {
      rect(g, 0, 0, W, H, K);
      var a = t('title', RULES.titleSide, MW, 'title'), h = t('hand', RULES.hand, MW, 'hand'), top = FLOOR - (h ? h.h + h.w * .05 + 12 : 0) - a.h;
      g.save(); g.beginPath(); g.rect(0, 0, W, top - 56); g.clip(); g.translate(W - M - 640, 72); phone(g, im, 640, 1300); g.restore(); box(o, 'phone', W - M - 640, 72, 640, top - 128); rect(g, 0, top - 60, W, 8, P);
      put(g, a, M, top, P, K, o); if (h) scribble(g, h, M, FLOOR - h.h, P, K, o); foot(g, d, P, RULES.mutDark, K, o);
    },
  };
  DR.phone.c = upright('left'); DR.phone.d = upright('right');
  // ── The looks of the formulas (T-4050) ──
  var SOFT = '#EDEDE9';
  function top(g, d, o, ink, bg) { var y = loud(g, d, 'left', M, M, ink || K, bg || P, o); return say(g, block(g, d.f.body, 'note', RULES.note, MW), 'left', M, y + 20, ink || K, bg || P, o); }
  function part(x) { var m = /^([^:]{1,24}):\s*(.+)$/.exec(x); return m ? [m[1].trim(), m[2].trim()] : ['', x]; }
  /** "Klien: …" on the left, "Aku: …" on the right. */
  DR.chat = { a: function (g, d, im, o) {
    var y = top(g, d, o) + 56, l = points(d.f).slice(0, 5), room = H - 150 - y, px = 46, hs;
    do {
      hs = l.map(function (x) { var p = part(x); return { me: /^(aku|coach)$/i.test(p[0]), b: cell(g, p[1], 'body', [px, 28, 4, 1.3], 620) }; });
      var all = hs.reduce(function (a, x) { return a + x.b.h + 84; }, 0); px -= 2;
    } while (all > room && px > 28);
    var gap = l.length ? Math.min(24, Math.max(0, (room - all) / l.length)) : 0;
    hs.forEach(function (x) {
      var w = x.b.w + 80, h = x.b.h + 60, bx = x.me ? W - M - w : M, bg = x.me ? K : SOFT;
      rect(g, bx, y, w, h, bg, 34); rect(g, x.me ? bx + w - 34 : bx, y, 34, 34, bg, 6);
      put(g, x.b, bx + 40, y + 30, x.me ? P : K, bg, { boxes: [] }); box(o, 'cell', bx + 40, y + 30, x.b.w, x.b.h, { px: x.b.px, color: x.me ? P : K, bg: bg, lines: x.b.ls.length }); y += h + 24 + gap;
    });
    signature(g, d, 'left', M, K, P, o);
  } };
  /** "4 set: mulai nambah", one step higher each time; * = the black one. */
  DR.step = { a: function (g, d, im, o) {
    var y = top(g, d, o) + 40, l = points(d.f).slice(0, 4).map(function (x) { var p = part(x.replace(/\*/g, '')); return { on: /\*/.test(x), t: p[0] || p[1], s: p[0] ? p[1] : '' }; });
    var n = l.length, gap = 20, cw = (MW - gap * (n - 1)) / Math.max(n, 1), base = H - 150, full = base - y - 180;
    l.forEach(function (x, i) {
      var h = full * (.34 + .66 * (i + 1) / n), bx = M + i * (cw + gap), by = base - h, ink = x.on ? P : K, bg = x.on ? K : SOFT; rect(g, bx, by, cw, h, bg, 18);
      var a = cell(g, x.t, 'title', [78, 34, 2, 1.02], cw - 8), b = cell(g, x.s, 'note', [44, 30, 5, 1.15], cw - 40); say(g, a, 'left', bx, by - a.h - 14, K, P, o);
      if (b) say(g, b, 'left', bx + 20, base - b.h - 24, ink, bg, o);
    });
    signature(g, d, 'left', M, K, P, o);
  } };
  /** "Mau kuat → Beban berat": the reader looks for the own row. */
  DR.pick = { a: function (g, d, im, o) {
    var y = top(g, d, o) + 50, l = points(d.f).slice(0, 4), rh = (H - 130 - y) / Math.max(l.length, 1);
    l.forEach(function (x, i) {
      var m = x.split(/\s*(?:→|->|=>)\s*/), cy = y + rh * i, h = rh - 28, mid = cy + h / 2, a = cell(g, m[0], 'note', [46, 34, 3, 1.15], 324), b = cell(g, m[1], 'title', [54, 34, 2, 1.1], MW - 490);
      rect(g, M, cy, 380, h, SOFT, 24); say(g, a, 'left', M + 28, mid - a.h / 2, K, SOFT, o);
      line(g, [[M + 396, mid], [M + 452, mid]], 9, K); line(g, [[M + 434, mid - 20], [M + 456, mid], [M + 434, mid + 20]], 9, K);
      if (b) say(g, b, 'left', M + 490, mid - b.h / 2, K, P, o);
    });
    signature(g, d, 'left', M, K, P, o);
  } };
  /** One paper as a card: where it was printed, what it found (marked), and its figures ("19: studi"). */
  DR.study = { a: function (g, d, im, o) {
    rect(g, 0, 0, W, H, K);
    var y = loud(g, d, 'left', M, M, P, K, o) + 64, l = points(d.f).slice(0, 3).map(part).filter(function (x) { return x[0]; }), src = String(d.f.source || '').trim(), h = H - 130 - y, in_ = MW - 120;
    var s = cell(g, src, 'body', [32, 28, 3, 1.35], in_), q = cell(g, d.f.body, 'note', [62, 34, 6, 1.22], in_ - 16);
    g.save(); g.translate(W / 2, y + h / 2); g.rotate(-.018); g.translate(-W / 2, -(y + h / 2)); rect(g, M, y, MW, h - 20, P, 10);
    var yy = y + 56; g.font = font('small', 28); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = RULES.mut; g.fillText(/meta/i.test(src) ? 'META-ANALISIS' : 'RISET', M + 60, yy + 20); yy += 56; rect(g, M + 60, yy, in_, 4, K); yy += 34;
    if (s) { say(g, s, 'left', M + 60, yy, RULES.mut, P, o); yy += s.h + 40; }
    if (q) { q.ls.forEach(function (t, i) { g.font = font('note', q.px); rect(g, M + 52, yy + i * q.lh + q.lh * .46, g.measureText(t).width + 16, q.lh * .42, '#DEDED8'); }); say(g, q, 'left', M + 60, yy, K, P, o); }
    if (l.length) {
      var bw = in_ / l.length, by = y + h - 210; rect(g, M + 60, by - 30, in_, 3, '#C9C9C3');
      l.forEach(function (x, i) { var n = cell(g, x[0], 'number', [112, 48, 1, 1], bw - 24), u = cell(g, x[1], 'body', [32, 28, 1, 1.2], bw - 16); say(g, n, 'left', M + 60 + i * bw, by, K, P, o); say(g, u, 'left', M + 60 + i * bw, by + n.h + 10, RULES.mut, P, o); });
    }
    g.restore(); signature(g, Object.assign({}, d, { f: {} }), 'left', M, P, K, o);
  } };
  /** "Latihan beban: 12%": each line a bar from zero, the longest one black. A line without a number has no bar. */
  function bars(f) { return points(f).slice(0, 5).map(function (x) { var p = part(x), t = p[0] ? p[1] : x, m = /\d+(?:\.\d{3})*(?:,\d+)?/.exec(t); return { name: p[0], t: t, n: m ? Number(m[0].replace(/\./g, '').replace(',', '.')) : 0 }; }); }
  DR.chart = { a: function (g, d, im, o) {
    var y = top(g, d, o) + 60, l = bars(d.f), rh = Math.min(260, (H - 140 - y) / Math.max(l.length, 1)), max = Math.max.apply(null, l.map(function (x) { return x.n; }).concat(0)), first = l.filter(function (x) { return x.n === max; })[0], room = MW - 300;
    l.forEach(function (x, i) {
      var cy = y + i * rh, a = cell(g, x.name, 'note', [44, 30, 1, 1.15], MW), h = Math.min(104, rh - 96), w = max ? Math.max(12, room * x.n / max) : 12, b = cell(g, x.t, 'title', [Math.min(84, h), 34, 1, 1], 270);
      if (a) say(g, a, 'left', M, cy, K, P, o);
      rect(g, M, cy + 62, w, h, x === first && max ? K : '#C9C9C3', 10); if (b) say(g, b, 'left', M + w + 26, cy + 62 + h / 2 - b.h / 2, K, P, o);
    });
    rect(g, M - 6, y + 52, 6, rh * l.length - 20, K); signature(g, d, 'left', M, K, P, o);
  } };
  /** "Hari | Set | Total", the first row is the head. */
  DR.table = { a: function (g, d, im, o) {
    var y = top(g, d, o) + 50, l = points(d.f).slice(0, 6).map(function (x) { return x.split('|').map(function (c) { return c.trim(); }).slice(0, 4); }), n = Math.max.apply(null, l.map(function (x) { return x.length; }).concat(2)), c0 = n > 3 ? 250 : 300, cw = (MW - c0) / (n - 1), rh = Math.min(230, (H - 140 - y) / Math.max(l.length, 1));
    l.forEach(function (r, i) {
      var cy = y + i * rh; if (!i) rect(g, M, cy, MW, rh - 10, K, 16); else rect(g, M, cy + rh - 5, MW, 3, '#C9C9C3');
      r.forEach(function (c, j) { var b = cell(g, c, j && i ? 'title' : 'note', j && i ? [46, 28, 2, 1.1] : [44, 28, 2, 1.1], (j ? cw : c0) - 30); if (b) say(g, b, 'left', M + 24 + (j ? c0 + (j - 1) * cw : 0), cy + (rh - 10) / 2 - b.h / 2, i ? K : P, i ? P : K, o); });
    });
    signature(g, d, 'left', M, K, P, o);
  } };
  /** A client's numbers, without a name: "Squat: 20 kg → 45 kg". The number of before is small and grey, the one of now is big. */
  function result(dark) {
    return function (g, d, im, o) {
      var ink = dark ? P : K, bg = dark ? K : P, mut = dark ? RULES.mutDark : RULES.mut; if (dark) rect(g, 0, 0, W, H, K);
      var y = top(g, d, o, ink, bg) + 60, l = points(d.f).slice(0, 3).map(part), rh = Math.min(330, (H - 140 - y) / Math.max(l.length, 1));
      l.forEach(function (x, i) {
        var m = x[1].split(/\s*(?:→|->|=>)\s*/), cy = y + i * rh, a = cell(g, x[0], 'note', [46, 32, 1, 1.15], MW), h = rh - 30 - (a ? a.h + 20 : 20), b = m[1] ? cell(g, m[0], 'title', [64, 34, 1, 1.05], 290) : null, c = cell(g, m[1] || m[0], 'title', [Math.min(150, h), 40, 1, 1.05], b ? MW - 430 : MW);
        rect(g, M, cy, MW, 4, ink); say(g, a, 'left', M, cy + 20, ink, bg, o);
        var mid = cy + 20 + (a ? a.h : 0) + h / 2 + 6; say(g, b, 'left', M, mid - (b ? b.h / 2 : 0), mut, bg, o);
        if (b) { line(g, [[M + 316, mid], [M + 384, mid]], 10, ink); line(g, [[M + 362, mid - 22], [M + 388, mid], [M + 362, mid + 22]], 10, ink); }
        say(g, c, 'left', b ? M + 430 : M, mid - c.h / 2, ink, bg, o);
      });
      signature(g, d, 'left', M, ink, bg, o);
    };
  }
  DR.result = { a: result(false), b: result(true) };
  /** One exercise of the library: its picture, the muscle next to it, three cues below. */
  function move(dark) {
    return function (g, d, im, o) {
      var ink = dark ? P : K, bg = dark ? K : P, mut = dark ? RULES.mutDark : RULES.mut; if (dark) rect(g, 0, 0, W, H, K);
      var y = loud(g, d, 'left', M, M, ink, bg, o) + 44, s = 500, l = points(d.f).slice(0, 3), x = M + s + 44, wide = MW - s - 44, a = cell(g, d.f.hand, 'title', [64, 34, 3, 1.08], wide);
      rect(g, M, y, s, s, dark ? P : SOFT, 28);
      if (im) { g.save(); g.beginPath(); g.roundRect(M, y, s, s, 28); g.clip(); if (!dark) g.globalCompositeOperation = 'multiply'; g.drawImage(im, M, y, s, s); g.restore(); } else { g.font = font('small', 40); g.fillStyle = '#6B6B66'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('Gerakan', M + s / 2, y + s / 2); }
      box(o, 'pic', M, y, s, s);
      if (a) { say(g, cell(g, 'Otot utama', 'note', [44, 34, 1, 1.2], wide), 'left', x, y + 6, mut, bg, o); say(g, a, 'left', x, y + 76, ink, bg, o); }
      y += s + 30; var rh = (H - 130 - y) / 3;
      l.forEach(function (t, i) {
        var mid = y + rh * i + rh / 2, n = cell(g, String(i + 1), 'number', [72, 60, 1, 1], 60), b = cell(g, t, 'point', [42, 28, 2, 1.2], MW - 84);
        say(g, n, 'left', M, mid - n.h / 2, ink, bg, o); say(g, b, 'left', M + 84, mid - b.h / 2, ink, bg, o);
      });
      signature(g, d, 'left', M, ink, bg, o);
    };
  }
  DR.move = { a: move(false), b: move(true) };
  /** A question with A, B and C, and on the next slide the same three with the right one (marked with *) lit. */
  function quiz(answer) {
    return function (g, d, im, o) {
      var ink = answer ? P : K, bg = answer ? K : P; if (answer) rect(g, 0, 0, W, H, K);
      var y = top(g, d, o, ink, bg) + 54, l = points(d.f).slice(0, 3), rh = Math.min(260, (H - 130 - y) / Math.max(l.length, 1)), h = rh - 26;
      l.forEach(function (t, i) {
        var on = answer && /\*/.test(t), cy = y + rh * i, mid = cy + h / 2, back = on ? P : answer ? '#262624' : SOFT, col = on ? K : answer ? RULES.mutDark : K, b = cell(g, option(t), 'title', [58, 32, 2, 1.1], MW - 220 - (on ? 90 : 0)), n = cell(g, 'ABC'.charAt(i), 'number', [Math.min(110, h - 20), 40, 1, 1], 90);
        rect(g, M, cy, MW, h, back, 24); say(g, n, 'left', M + 44, mid - n.h / 2, col, back, o); say(g, b, 'left', M + 160, mid - b.h / 2, col, back, o);
        if (on) line(g, [[W - M - 104, mid + 2], [W - M - 78, mid + 30], [W - M - 34, mid - 30]], 15, K);
      });
      signature(g, d, 'left', M, ink, bg, o);
    };
  }
  function option(t) { return t.replace(/\*/g, '').replace(/^\s*[a-c][.):]\s+/i, '').trim(); }
  DR.quiz = { a: quiz(false), b: quiz(true) };
  /** One slide to save: a box to tick for every line. */
  DR.list.c = function (g, d, im, o) {
    var y = top(g, d, o) + 44, l = points(d.f).slice(0, 5), rh = (H - 130 - y) / Math.max(l.length, 1);
    l.forEach(function (x, i) {
      var at = y + rh * i, mid = at + rh / 2, b = cell(g, x, 'title', [58, 34, 2, 1.1], MW - 130); rect(g, M, at, MW, 4, K);
      g.strokeStyle = K; g.lineWidth = 7; g.beginPath(); g.roundRect(M + 4, mid - 38, 76, 76, 14); g.stroke(); line(g, [[M + 20, mid + 2], [M + 38, mid + 22], [M + 84, mid - 38]], 12, K); say(g, b, 'left', M + 124, mid - b.h / 2, K, P, o);
    });
    signature(g, d, 'left', M, K, P, o);
  };
  /** "Salah: …" and "Benar: …" in two boxes, with a title when there is one. */
  DR.vs.c = function (g, d, im, o) {
    var l = points(d.f).slice(0, 2).map(part), y = String(d.f.title || '').trim() ? top(g, d, o) + 50 : M, h = (H - 140 - y - 28) / 2;
    l.forEach(function (m, i) {
      var bg = i ? K : SOFT, ink = i ? P : K, cy = y + i * (h + 28), cx = W - M - 92, a = cell(g, m[0].toUpperCase(), 'small', [36, 30, 1, 1.2], 500), b = cell(g, m[1], 'title', [76, 40, 2, 1.08], MW - 110); rect(g, M, cy, MW, h, bg, 28);
      if (a) say(g, a, 'left', M + 50, cy + 50, ink, bg, o); say(g, b, 'left', M + 50, cy + h - 50 - b.h, ink, bg, o);
      if (i) line(g, [[cx - 40, cy + 84], [cx - 10, cy + 114], [cx + 44, cy + 44]], 18, ink); else { line(g, [[cx - 32, cy + 46], [cx + 36, cy + 114]], 18, ink); line(g, [[cx + 36, cy + 46], [cx - 32, cy + 114]], 18, ink); }
    });
    signature(g, d, 'left', M, K, P, o);
  };
  /** Two phones side by side: im = [left, right], the joke "kamu | klien" names them. */
  DR.phone.e = function (g, d, im, o) {
    var y = loud(g, d, 'left', M, M, K, P, o), l = [].concat(im || []), j = String(d.f.joke || '').split('|'), w = 500, floor = H - 112; y = say(g, block(g, d.f.hand, 'note', RULES.note, MW), 'left', M, y + 20, K, P, o) + 50;
    g.save(); g.beginPath(); g.rect(0, 0, W, floor); g.clip();
    [[30, 90], [W - 30 - w, 0]].forEach(function (p, i) { g.save(); g.translate(p[0], y + p[1]); phone(g, l[i] || null, w, 1300); g.restore(); box(o, 'phone', p[0], y + p[1], w, floor - y - p[1]); }); g.restore();
    rect(g, 0, floor, W, 6, K);
    [30, W - 30 - w].forEach(function (x, i) { var t = block(g, String(j[i] || '').trim(), 'joke', [46, 34, 1, 1.14], w - 90); if (!t) return; t.what = 'tag'; rect(g, x + w / 2 - t.w / 2 - 28, floor - 60 - t.h, t.w + 56, t.h + 32, K, 16); say(g, t, 'center', x + w / 2, floor - 44 - t.h, P, K, o); });
    signature(g, Object.assign({}, d, { f: {} }), 'left', M, K, P, o);
  };
  /** A phone, and a magnifying glass on one place of its screen: d.px, d.py = that place, d.zoom = how close. */
  DR.phone.f = function (g, d, im, o) {
    var y = loud(g, d, 'left', M, M, K, P, o); y = say(g, block(g, d.f.hand, 'note', RULES.note, MW), 'left', M, y + 20, K, P, o) + 50; im = [].concat(im || [])[0];
    g.save(); g.translate(M, y); phone(g, im, 560, 1300); g.restore(); box(o, 'phone', M, y, 560, H - y);
    var t = joke(g, d.f.joke, 300), r = 262, cx = W - r - 50, cy = Math.min(y + (H - y) * .44, H - 164 - (t ? t.h + 10 : 0) - r);
    g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 50; g.fillStyle = P; g.beginPath(); g.arc(cx, cy, r + 14, 0, Math.PI * 2); g.fill(); g.restore();
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip(); g.fillStyle = '#F5F5F4'; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    if (im) { var s = size(im), k = 1200 / s[0] * d.zoom; g.drawImage(im, cx - s[0] * d.px / 100 * k, cy - s[1] * d.py / 100 * k, s[0] * k, s[1] * k); } g.restore();
    g.strokeStyle = K; g.lineWidth = 14; g.beginPath(); g.arc(cx, cy, r + 7, 0, Math.PI * 2); g.stroke(); box(o, 'glass', cx - r - 14, cy - r - 14, 2 * r + 28, 2 * r + 28); o.at = { x: 0, y: 0, w: W, h: H, free: true, glass: true };
    aside(g, t, 'right', W - M, cy + r + 40 + (t ? t.h / 2 : 0), -.05, o); signature(g, Object.assign({}, d, { f: {} }), 'right', W - M, K, P, o);
  };
  DR.end = {
    a: function (g, d, im, o, t) {
      rect(g, 0, 0, W, H, K);
      var a = t('title', RULES.title, MW - 144, 'title'), h = t('hand', RULES.hand, MW - 270, 'hand'), l = t('link', RULES.link, MW - 144, 'title'), bh = l ? 640 : 780;
      rect(g, M, M, MW, bh, P, 40); g.fillStyle = P; g.beginPath(); g.moveTo(M + 90, M + bh - 4); g.lineTo(M + 90, M + bh + 120); g.lineTo(M + 230, M + bh - 4); g.closePath(); g.fill();
      g.save(); g.beginPath(); g.roundRect(M, M, MW, bh, 40); g.clip(); sign(g, d, W - M + 20, M - 20, 620, RULES.ghost, P); g.restore();
      put(g, a, M + 72, M + bh - 72 - a.h, K, P, o);
      for (var i = 0; i < 3; i++) { g.fillStyle = K; g.beginPath(); g.arc(M + 92 + i * 62, M + 96, 20, 0, Math.PI * 2); g.fill(); }
      if (l) put(g, l, M, FLOOR - l.h, P, K, o);
      if (h) scribble(g, h, M + 270, M + bh + 70 + h.w * .05, P, K, o); foot(g, d, P, RULES.mutDark, K, o);
    },
    b: function (g, d, im, o, t) {
      rect(g, 0, 0, W, H, K); sign(g, d, W + 40, 20, 720, RULES.ghostDark, K);
      var a = t('title', RULES.title, MW, 'title'), h = t('hand', RULES.hand, MW, 'hand'), l = t('link', RULES.link, MW - 88, 'title'), y = FLOOR;
      if (l) { y -= l.h + 56; rect(g, M, y, l.w + 88, l.h + 56, P, 14); put(g, l, M + 44, y + 28, K, P, o); y -= 40; }
      if (h) { scribble(g, h, M, y - h.h, P, K, o); y -= h.h + h.w * .05 + 16; }
      put(g, a, M, y - a.h, P, K, o); foot(g, d, P, RULES.mutDark, K, o);
    },
  };

  function look(d) {
    var k = d.tpl.slice(2), l = LOOKS[k]; if (k === 'cut' && d.span) return 'abde'.charAt((/^[def]$/.test(d.look) ? 2 : 0) + (d.span.side === 'l' ? 1 : 0));   // the text stands away from the picture
    return l.some(function (x) { return x[0] === d.look; }) ? d.look : l[0][0]; }
  /** One slide, 1080 × 1350, on a context that is already scaled. d = design with v: 2, plus kind, nama, no. */
  function draw(g, d, im, o) {
    o = o || {}; o.boxes = []; if ('letterSpacing' in g) g.letterSpacing = '0px';
    var f = d.f, l = look(d); rect(g, 0, 0, W, H, P); if (Array.isArray(im) && d.tpl + l !== 's-phonee') im = im[0] || null;
    MARK = d.word && bare(d.word.w) ? { w: bare(d.word.w), k: d.word.k, done: false } : null;
    DR[d.tpl.slice(2)][l](g, d, im, o, function (k, r, w, fo) { return block(g, f[k] || (k === 'title' ? ' .' : ''), fo, r, w); });
    MARK = null;
    return o;
  }

  /** The Story for a post: its first slide as a card. slide(g) draws that slide (1080 × 1350); without it im is the finished picture. */
  function story(g, slide, im, who, o, dark) {
    o = o || {}; o.boxes = []; if ('letterSpacing' in g) g.letterSpacing = '0px';
    var h = RULES.story, top = RULES.storyTop, bot = h - RULES.storyBottom, bg = dark ? P : K, ink = dark ? K : P, s = slide ? [W, H] : size(im), mine = { f: {}, kind: who.kind };
    rect(g, 0, 0, W, h, bg); sign(g, mine, W + 120, h - 760, 900, dark ? RULES.ghost : RULES.ghostDark, bg);
    var hand = block(g, 'baru di feed', 'hand', RULES.hand, 500), y = top + hand.w * .05; scribble(g, hand, M, y, ink, bg, o); y += hand.h + 28;
    var room = bot - 84 - y, k = Math.min(MW / s[0], room / s[1]), w = s[0] * k, ch = s[1] * k;
    g.save(); g.beginPath(); g.roundRect(M, y, w, ch, RULES.radius); g.clip(); if (slide) { g.translate(M, y); g.scale(k, k); slide(g); } else g.drawImage(im, M, y, w, ch); g.restore();
    g.strokeStyle = dark ? '#C9C9C3' : '#4A4A46'; g.lineWidth = 2; g.beginPath(); g.roundRect(M, y, w, ch, RULES.radius); g.stroke(); box(o, 'pic', M, y, w, ch);
    if (who.kind === 'coach') { if (who.nama) small(g, who.nama, M, bot - 10, 'left', ink, bg, 38, o); } else { logo(g, M, bot - 52, 52, ink); box(o, 'logo', M, bot - 52, 56, 52); }
    return o;
  }
  /** A Story of its own words, for a set with the cover (T-4060): t = {small, title, body, source}; ask = a question with empty room for the sticker of Instagram. */
  function storyText(g, t, who, o, ask) {
    o = o || {}; o.boxes = []; if ('letterSpacing' in g) g.letterSpacing = '0px';
    var h = RULES.story, bot = h - RULES.storyBottom, bg = ask ? P : K, ink = ask ? K : P, mine = { f: {}, kind: who.kind }, y = RULES.storyTop;
    rect(g, 0, 0, W, h, bg); sign(g, mine, W + 120, h - 760, 900, ask ? RULES.ghost : RULES.ghostDark, bg);
    var hand = block(g, t.small, 'hand', RULES.hand, MW - 80); scribble(g, hand, M, y + hand.w * .05, ink, bg, o); y += hand.w * .05 + hand.h + 70;
    y = say(g, block(g, glue(t.title).toUpperCase(), 'title', [150, 64, 4, 1.04], MW), 'left', M, y, ink, bg, o) + 44;
    if (!ask) { y = say(g, block(g, t.body, 'note', [64, 44, 6, 1.24], MW), 'left', M, y, ink, bg, o) + 40; if (t.source) say(g, block(g, t.source, 'body', [32, 28, 2, 1.35], MW), 'left', M, y, RULES.mutDark, bg, o); }
    else box(o, 'room', M, y, MW, bot - 110 - y);   // nothing is drawn here: the sticker goes on it
    if (who.kind === 'coach') { if (who.nama) small(g, who.nama, M, bot - 10, 'left', ink, bg, 38, o); } else { logo(g, M, bot - 52, 52, ink); box(o, 'logo', M, bot - 52, 56, 52); }
    return o;
  }
  /** Dark slides get a light Story and the other way round. */
  function dark(d) { var l = LOOKS[d.tpl.slice(2)], k = look(d); return l.filter(function (x) { return x[0] === k; })[0][2] !== 'l'; }
  // ── A slide as a poster of its own (T-4078): square, wide (link, ad) or WhatsApp status ──
  var FORMATS = { kotak: [1080, 1080, 72, 72], lebar: [1200, 628, 56, 52], status: [1080, 1920, 96, 230] };   // width, height, side margin, top and bottom margin
  /** The words of slide d as pieces that know their height, at scale s. Every text is there: what does not fit gets smaller, never cut. */
  function pieces(g, d, s, w, c, o, part1) {
    var f = d.f, out = [], up = /^s-(cut|phone)$/.test(d.tpl) || d.tpl + look(d) === 's-photod', r = function (px, lines, lh) { return [Math.round(px * s), 24, lines, lh]; };
    var add = function (b, gap, color, center) { if (b) out.push({ h: b.h, gap: gap * s, at: function (x, y) { say(g, b, 'left', x, y, color || c.ink, c.bg, o); } }); };
    if (part1 !== 'rows') {
      if (d.tpl === 's-number') { var m = /^([^\d]*[\d.,]+(?:\s*[-–]\s*[\d.,]+)?\s*%?x?)\s*(.*)$/i.exec(String(f.title).trim()) || [0, f.title, '']; add(block(g, m[1], 'number', r(330, 1, 1.02), w), 0); add(block(g, m[2], 'title', r(84, 2, 1.06), w), 4); } else add(block(g, up ? glue(f.title).toUpperCase() : f.title, 'title', r(116, 2, 1.06), w), 0);
      add(block(g, f.body, 'body', r(46, 4, 1.38), w), 30); if (!f.body) add(block(g, f.hand, 'hand', r(60, 2, 1.25), w), 26);
      String(f.joke || '').split('|').forEach(function (x) { add(block(g, x, 'joke', r(44, 2, 1.14), w), 24, c.mut); });
      add(block(g, f.link, 'small', r(44, 1, 1.25), w), 34);
    }
    if (part1 !== 'head') {
      var scale = ranges(f), rows = points(f).slice(0, d.tpl === 's-cut' ? 3 : 6), nums = d.tpl === 's-chart' ? bars(f) : [], max = Math.max.apply(null, nums.map(function (x) { return x.n; }).concat(0));
      if (scale.length) { var bh = Math.max(22 * s, 12), t = Math.max(36 * s, 24); out.push({ h: bh + t * 1.5, gap: 40 * s, at: function (x, y) { var from = 0, last = scale[scale.length - 1].n; scale.forEach(function (v) { var to = w * v.n / last; rect(g, x + from + (from ? 8 : 0), y, to - from - (from ? 8 : 0), bh, v.on ? c.ink : c.soft); g.font = font('hand', t); g.fillStyle = c.ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; var tw = g.measureText(v.t).width; g.fillText(v.t, Math.max(x + tw / 2, Math.min(x + w - tw / 2, x + to)), y + bh + t * 1.1); from = to; }); box(o, 'bar', x, y, w, bh + t * 1.5); } }); }
      rows.forEach(function (line1, i) {
        var on = /\*/.test(line1) || (d.tpl === 's-table' && !i) || (d.tpl === 's-vs' && i === 1), pad = Math.round(18 * s) + 4, k = d.tpl === 's-study' ? [line1.replace(/\s*:\s*/, ' ')] : d.tpl === 's-pick' ? line1.split(/\s*(?:→|->|=>)\s*/) : part(line1), lab = k.length > 1 ? k[0] : '', side = lab && lab.length < 20 ? Math.round(w * .32) : 0, text = k.length > 1 ? k.slice(1).join(' ') : k[0];
        var cells = d.tpl === 's-table' ? line1.split('|').slice(0, 4) : [text], cw = (w - side - pad * (cells.length + 1)) / cells.length, bs = cells.map(function (x) { return cell(g, x.replace(/\*/g, '').trim(), 'point', r(40, 3, 1.24), cw); });
        var a = d.tpl === 's-table' ? null : cell(g, lab.replace(/\*/g, ''), 'small', r(32, 3, 1.25), side ? side - pad : w - 2 * pad), ah = a && !side ? a.h + 6 * s : 0, bh1 = Math.max.apply(null, bs.map(function (b) { return b ? b.h : 0; }).concat(24 * s, side ? a.h : 0)), h = ah + bh1 + 2 * pad + (nums[i] ? 12 : 0), share1 = nums[i] && max ? nums[i].n / max : 0;
        out.push({ h: h, gap: i ? 14 * s : 40 * s, at: function (x, y) {
          var bg = on ? c.ink : c.cell, ink = on ? c.bg : c.ink; rect(g, x, y, w, h, bg, 14); if (share1) rect(g, x, y + h - 10, Math.max(20, w * share1), 10, c.ink, 5);
          if (a) say(g, a, 'left', x + pad, y + pad + (side ? (bh1 - a.h) / 2 : 0), ink, bg, o); bs.forEach(function (b, j) { if (b) say(g, b, 'left', x + side + pad + j * (cw + pad), y + pad + ah + (bh1 - b.h) / 2, ink, bg, o); });
        } });
      });
    }
    if (part1 !== 'rows') add(block(g, f.source, 'body', r(30, 2, 1.35), w), 30, c.mut);
    return out;
  }
  /** One slide drawn again in another shape. d = like draw(); size = a key of FORMATS. */
  function format(g, d, im, size1, o) {
    o = o || {}; o.boxes = []; if ('letterSpacing' in g) g.letterSpacing = '0px';
    var F = FORMATS[size1], w = F[0], h = F[1], mx = F[2], my = F[3], wide = size1 === 'lebar', blk = dark(d), c = blk ? { bg: K, ink: P, mut: RULES.mutDark, cell: '#262624', soft: '#4A4A46' } : { bg: P, ink: K, mut: RULES.mut, cell: RULES.mist, soft: '#C9C9C3' };
    if (Array.isArray(im)) im = im[0] || im[1] || null;
    rect(g, 0, 0, w, h, c.bg);
    var fh = wide ? 34 : 44, floor = h - my - fh - (wide ? 22 : 34), room = floor - my, rows = points(d.f).length, split = wide && (im || (rows && (d.f.title || d.f.body || d.f.hand))), gap = 48, tw = split ? Math.round((w - 2 * mx - gap) * .54) : w - 2 * mx, rx = mx + tw + gap;
    var sum = function (l) { return l.reduce(function (n, x, i) { return n + x.h + (i ? x.gap : 0); }, 0); }, fit = function (which, cw, high, more) { for (var s = (d.f.title ? 1.3 : 2.4) * (wide ? .66 : 1), l; ; s *= .95) { l = pieces(g, d, s, cw, c, o, which); if (more && s < .68) { high = more; more = 0; s = .9; } l.s = s; if (sum(l) <= high || s < .2) return l; } };   // more = the picture gives some room before the words get small
    var put1 = function (l, x, y) { l.forEach(function (b, i) { y += i ? b.gap : 0; b.at(x, y); y += b.h; }); return y; };
    var beside = wide && !im && rows && (d.f.title || d.f.body || d.f.hand), text = fit(beside ? 'head' : 'all', tw, im && !wide ? room * .5 : room, im && !wide ? room * .74 : 0), th = sum(text), y = im && !wide ? my : my + Math.max(0, (room - th) / (wide ? 2 : 2.4));
    if (im && wide && rows && text.s < .5) return format(g, d, null, size1, o);   // no room for both: the words matter more than the picture
    y = put1(text, mx, y);
    if (beside) { var l2 = fit('rows', w - mx - rx, h - 2 * my); put1(l2, rx, my + (h - 2 * my - sum(l2)) / 2); }
    if (im) {
      var b = wide ? [rx, 0, w - rx, h] : [0, y + 40, w, floor - y - 40], s = size(im);
      if (d.tpl === 's-photo') { if (!wide) b = [mx, b[1], w - 2 * mx, b[3]]; cover(g, im, d, b[0], b[1], b[2], b[3], o); } else {
        if (wide || d.tpl !== 's-cut') b = [wide ? rx : mx, wide ? my : b[1], w - mx - (wide ? rx : mx), wide ? h - 2 * my : b[3]];
        var k = Math.min(b[2] / s[0], b[3] / s[1]), iw = s[0] * k, ih = s[1] * k, x0 = b[0] + (b[2] - iw) / 2, y0 = b[1] + (b[3] - ih) / (wide ? 2 : 1);
        if (d.tpl === 's-phone') { g.save(); g.translate(x0, y0); phone(g, im, iw, ih); g.restore(); } else if (d.tpl === 's-cut') figureOn(g, im, x0, y0, iw, ih, c.bg); else g.drawImage(im, x0, y0, iw, ih);
        b = [x0, y0, iw, ih];
      }
      box(o, 'pic', b[0], b[1], b[2], b[3]);
    }
    if (d.kind === 'coach') { if (d.nama) small(g, d.nama, mx, h - my - fh * .25, 'left', c.ink, c.bg, wide ? 26 : 32, o); } else { logo(g, mx, h - my - fh, fh, c.ink); box(o, 'logo', mx, h - my - fh, fh * 1.1, fh); }
    return o;
  }
  return { RULES: RULES, LOOKS: LOOKS, draw: draw, format: format, FORMATS: FORMATS, story: story, storyText: storyText, bars: bars, glue: glue, words: words, plan: plan, look: look, points: points, dark: dark, bare: bare };
})();
if (typeof module !== 'undefined') module.exports = SLIDES;
