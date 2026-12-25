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
    cut: [['a', 'Teks kiri', 'l'], ['b', 'Teks kanan', 'l'], ['c', 'Tengah', 'l']],
    title: [['a', 'Dua warna', 'm'], ['b', 'Tanda besar', 'l'], ['c', 'Panah', 'd']],
    number: [['a', 'Kotak kecil', 'l'], ['b', 'Raksasa', 'd'], ['c', 'Berdiri', 'm']],
    list: [['a', 'Nomor', 'l'], ['b', 'Centang', 'd']],
    vs: [['a', 'Putih dulu', 'm'], ['b', 'Hitam dulu', 'm']],
    photo: [['a', 'Teks di foto', 'd'], ['b', 'Teks di bawah', 'm'], ['c', 'Pita', 'd'], ['d', 'Huruf besar', 'd']],
    pic: [['a', 'Bingkai', 'l'], ['b', 'Selebar layar', 'd'], ['c', 'Polaroid', 'm']],
    phone: [['a', 'Miring', 'l'], ['b', 'Dari atas', 'd'], ['c', 'HP kanan', 'l'], ['d', 'HP kiri', 'l']],
    end: [['a', 'Balon kata', 'd'], ['b', 'Tanda besar', 'd']],
  };
  var LOUD = { photo: 'd', phone: 'cd' };   // a written carousel uses the owner's own looks; the others stay for choosing by hand
  var W = RULES.width, H = RULES.feed, M = RULES.margin, MW = W - 2 * M, FLOOR = H - M - 94;   // text never goes below FLOOR
  var FONT = { title: ['900', '"Montserrat", "Inter", system-ui, sans-serif'], number: ['400', 'Anton, Impact, sans-serif'], hand: ['700', '"Kalam", "Comic Sans MS", cursive'], note: ['700', '"Kalam", "Comic Sans MS", cursive'], joke: ['700', '"Kalam", "Comic Sans MS", cursive'], body: ['500', '"Inter", system-ui, sans-serif'], point: ['700', '"Inter", system-ui, sans-serif'], small: ['700', '"Inter", system-ui, sans-serif'] };
  var LOGO = ['487,417 540,417 740,660 687,660', '592,417 645,417 666,442 725,369 778,369 666,507', '793,417 846,417 747,540 846,660 793,660 692,540', '487,660 540,660 607.6,577.5 581.1,545.2', '552,709 607,709 661.3,642.8 633.8,609.3'];
  function font(k, px) { return FONT[k][0] + ' ' + px + 'px ' + FONT[k][1]; }
  /** A number stays with its unit: "60 kg" never breaks. */
  function glue(s) { return String(s || '').trim().replace(/(\d) (?=(?:kg|g|mg|kkal|cm|mm|ml|menit|detik|jam|hari|minggu|bulan|tahun|kali|set|rep|sesi|klien|orang|studi|gram|persen|x)(?![a-z]))/gi, '$1\u00a0'); }
  function words(s) { return String(s || '').trim().split(/\s+/).filter(Boolean).length; }

  /** Looks for a whole carousel. slides = [{layout, headline}]; seed = the post's number, so posts start differently. */
  function plan(slides, seed) {
    var used = {}, last = '', before = '', out = [];
    slides.forEach(function (x, i) {   // a black closing slide with the big sign never follows a title with the same sign
      var k = LOOKS[x.layout] ? x.layout : 'title', l = LOOKS[k].filter(function (y) { return !LOUD[k] || (LOUD[k].indexOf(y[0]) !== -1) !== (k === 'photo' && before === 'photod'); }), best = null, most = 1e9, n = counted(x.headline);
      if (k === 'number' && (n < 4 || n > 120)) l = l.slice(1); else if (k === 'number' && !used.numbera) l = l.slice(0, 1);   // squares only for what can be counted, and then first
      l.forEach(function (x, j) {
        var cost = (used[k + x[0]] || 0) * 4 + (x[2] === last && last !== 'm' ? 3 : 0) + (k + x[0] === 'endb' && before === 'titlea' ? 3 : 0) + ((j + (seed || 0) + i) % l.length) * .5;
        if (cost < most) { most = cost; best = x; }
      });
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
  /** Lines from the left edge x; the top of the block is y. bg = the colour behind it (measured by the tests). */
  function put(g, b, x, y, color, bg, o) {
    if (!b) return y;
    g.font = font(b.kind, b.px); g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    b.ls.forEach(function (l, i) { g.fillText(l, x, y + i * b.lh + b.lh / 2 + b.px * .35); });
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
    g.fillStyle = color; b.ls.forEach(function (l, i) { g.fillText(l, x, at(i)); });
    box(o, b.kind, left, y, b.w, b.h, { px: b.px, color: color, bg: bg, lines: b.ls.length });
    return y + b.h;
  }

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
      a.ls.forEach(function (l, i) { g.font = font('title', a.px); g.fillStyle = i === n ? P : K; g.fillText(l, M, y + i * a.lh + a.lh / 2 + a.px * .35); });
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
      a.ls.forEach(function (l, i) { g.font = font('title', a.px); var w = g.measureText(l).width; rect(g, M, y + i * sh, w + 48, sh + 1, P); g.fillStyle = K; g.fillText(l, M + 24, y + i * sh + sh / 2 + a.px * .35); });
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
    var text = function (s, w, at, yy) { g.font = font('hand', px); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.strokeStyle = bg; g.lineWidth = 12; g.lineJoin = 'round'; if (bg === P) g.strokeText(s, at, yy); g.fillStyle = color; g.fillText(s, at, yy); };
    var all = one ? a + gap + r.w : a, at = align === 'right' ? x - all : x;
    if (name) text(name, a, at, y);
    if (one) text(r.ls[0], r.w, at + a + gap, y); else if (r) r.ls.forEach(function (l, i) { var w = g.measureText(l).width; text(l, w, align === 'right' ? x - w : x, y - (r.ls.length - i) * 38); });
    box(o, 'sign', Math.min(at, r && !one && align === 'right' ? x - r.w : at), y - 28 - (r && !one ? r.ls.length * 38 : 0), Math.max(all, r && !one ? r.w : 0), 28 + (r && !one ? r.ls.length * 38 : 0), { px: px, color: color, bg: bg, lines: 1 });
  }
  /** The side joke, a little askew. x = left or right edge, y = its middle. */
  function aside(g, b, align, x, y, tilt, o) {
    if (!b) return;
    g.save(); g.translate(align === 'right' ? x - b.w / 2 : x + b.w / 2, y); g.rotate(tilt); say(g, b, 'center', 0, -b.h / 2, K, P, { boxes: [] }, true); g.restore();
    box(o, 'joke', align === 'right' ? x - b.w : x, y - b.h / 2, b.w, b.h, { px: b.px, color: K, bg: P, lines: b.ls.length });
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
  function bar(g, l, y, o) {
    var max = l[l.length - 1].n, from = 0;
    l.forEach(function (x) {
      var to = MW * x.n / max; rect(g, M + from + (from ? 10 : 0), y, to - from - (from ? 10 : 0), 20, x.on ? K : '#D9D9D5');
      g.font = font('hand', 36); g.fillStyle = K; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; var w = g.measureText(x.t).width; g.fillText(x.t, Math.max(M + w / 2, Math.min(W - M - w / 2, M + to)), y + 62); from = to;
    });
    box(o, 'bar', M, y, MW, 72);
  }
  /** "2 set × 2 hari = 4: otot mulai nambah" → big sum, small words below. */
  function sums(g, d, align, x, y, o) {
    points(d.f).slice(0, 3).forEach(function (s) {
      var m = /^([^:]{1,28}):\s*(.+)$/.exec(s) || [0, s, ''];
      y = say(g, block(g, m[1], 'title', RULES.sum, MW), align, x, y + 36, K, P, o); y = say(g, block(g, m[2], 'note', [46, 36, 1, 1.2], MW), align, x, y, K, P, o);
    });
    return y;
  }
  /** Where the cut-out may stand, and how big: as large as fits, on the bottom edge; zoom, px and py move it from there. */
  function cutout(g, im, d, side, top, floor, wide, o) {
    var s = im ? size(im) : [900, 1000], k = Math.min(wide / s[0], (floor - top) / s[1]), w = s[0] * k, h = s[1] * k, x = side === 'right' ? W - w : side === 'left' ? 0 : (W - w) / 2;
    var zw = w * d.zoom, zh = h * d.zoom, zx = (side === 'right' ? W - zw : side === 'left' ? 0 : x + (w - zw) / 2) + (d.px - 50) / 100 * W, zy = floor + (floor === H ? 6 : 0) - zh + (d.py - 50) / 100 * H;   // a little past the edge, so no line shows there
    if (im) { g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(im, zx, zy, zw, zh); g.restore(); } else { rect(g, zx + 40, zy + 40, zw - 80, zh - 40, '#E4E4DF', 40); g.font = font('small', 40); g.fillStyle = '#6B6B66'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('Gambar', zx + zw / 2, zy + zh / 2); }
    box(o, 'cut', x, floor - h, w, h); o.at = { x: 0, y: 0, w: W, h: H, free: true };
    return { x: x, y: floor - h, w: w, h: h };
  }
  function cut(side) {   // side = where the text stands
    var align = side === 'center' ? 'center' : side, x = side === 'left' ? M : side === 'right' ? W - M : W / 2, away = side === 'left' ? 'right' : side === 'right' ? 'left' : 'center';
    return function (g, d, im, o) {
      var y = loud(g, d, align, x, M, K, P, o), l = ranges(d.f), two = String(d.f.joke || '').split('|');
      y = say(g, block(g, d.f.body, 'note', RULES.note, MW), align, x, y + 20, K, P, o); y = sums(g, d, align, x, y, o);
      var j = joke(g, two[0], two[1] ? 400 : RULES.jokeW), j2 = joke(g, two[1], 400), pair = j && j2, room = j && !pair ? (side === 'center' ? j.w + 40 : j.w + M + 30) : 0;
      var p = cutout(g, im, d, away, y + 24 + (pair ? Math.max(j.h, j2.h) + 30 : 0), l.length ? H - 230 : H, W - room - (side === 'center' && room ? M : 0), o), mid = Math.max(p.y + p.h * .36, y + 40 + (j ? j.h / 2 : 0));
      if (pair) { aside(g, j, 'left', M, y + 40 + j.h / 2, -.05, o); aside(g, j2, 'right', W - M, y + 40 + j2.h / 2, .05, o); } else if (side === 'left') aside(g, j, 'left', M, mid, -.07, o); else aside(g, j, 'right', W - M, mid, .07, o);
      if (l.length) bar(g, l, H - 206, o);
      var right = side === 'right' || pair; signature(g, d, right ? 'right' : 'left', right ? W - M : M, K, P, o);
    };
  }
  DR.cut = { a: cut('left'), b: cut('right'), c: cut('center') };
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

  function look(d) { var k = d.tpl.slice(2), l = LOOKS[k]; return l.some(function (x) { return x[0] === d.look; }) ? d.look : l[0][0]; }
  /** One slide, 1080 × 1350, on a context that is already scaled. d = design with v: 2, plus kind, nama, no. */
  function draw(g, d, im, o) {
    o = o || {}; o.boxes = []; if ('letterSpacing' in g) g.letterSpacing = '0px';
    var f = d.f; rect(g, 0, 0, W, H, P);
    DR[d.tpl.slice(2)][look(d)](g, d, im, o, function (k, r, w, fo) { return block(g, f[k] || (k === 'title' ? ' .' : ''), fo, r, w); });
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
  /** Dark slides get a light Story and the other way round. */
  function dark(d) { var l = LOOKS[d.tpl.slice(2)], k = look(d); return l.filter(function (x) { return x[0] === k; })[0][2] !== 'l'; }
  return { RULES: RULES, LOOKS: LOOKS, draw: draw, story: story, glue: glue, words: words, plan: plan, look: look, points: points, dark: dark };
})();
if (typeof module !== 'undefined') module.exports = SLIDES;
