/* XNK Konten: carousel slides and Story pictures drawn with the design rules of docs/konten/README.md (Phase AQ, T-3650).
   Everything a designer decides once stands in RULES; the page has no setting for it. Designs from before (v: 1) are still
   drawn by poster.js as they were. draw() also returns where every text and picture landed, so the tests can measure it. */
var SLIDES = (function () {
  'use strict';
  var RULES = {
    width: 1080, feed: 1350, story: 1920, margin: 96, storyTop: 270, storyBottom: 384, radius: 24, phone: 560,
    // type: largest, smallest, most lines at the largest size, line height
    title: [132, 56, 4, 1.08], titleEnd: [136, 56, 4, 1.08], titlePhoto: [112, 56, 3, 1.08], titlePhone: [88, 56, 2, 1.08], titlePic: [80, 56, 2, 1.08], titleStory: [148, 56, 4, 1.08],
    number: [440, 96, 1, 1.1], hand: [54, 40, 1, 1.3], handBig: [64, 40, 1, 1.3], body: [50, 40, 4, 1.4], source: [30, 28, 2, 1.4], foot: 30, link: 52,
    white: { bg: '#FFFFFF', ink: '#161616', mut: '#555551' }, black: { bg: '#000000', ink: '#FFFFFF', mut: '#B5B5B0' },
  };
  var W = RULES.width, M = RULES.margin, MW = W - 2 * M;
  var FONT = { title: ['900', '"Montserrat", "Inter", system-ui, sans-serif'], number: ['400', 'Anton, Impact, sans-serif'], hand: ['700', '"Kalam", "Comic Sans MS", cursive'], body: ['500', '"Inter", system-ui, sans-serif'], small: ['600', '"Inter", system-ui, sans-serif'] };
  var LOGO = ['487,417 540,417 740,660 687,660', '592,417 645,417 666,442 725,369 778,369 666,507', '793,417 846,417 747,540 846,660 793,660 692,540', '487,660 540,660 607.6,577.5 581.1,545.2', '552,709 607,709 661.3,642.8 633.8,609.3'];
  function font(k, px) { return FONT[k][0] + ' ' + px + 'px ' + FONT[k][1]; }
  /** A number stays with its unit: "60 kg" never breaks. */
  function glue(s) { return String(s || '').trim().replace(/(\d) (?=(?:kg|g|mg|kkal|cm|mm|ml|menit|detik|jam|hari|minggu|bulan|tahun|kali|set|rep|sesi|klien|orang|studi|gram|persen|x)(?![a-z]))/gi, '$1\u00a0'); }

  // ── Text blocks ──
  function wrap(g, s, w) {
    var out = [];
    s.split('\n').forEach(function (par) {
      var cur = '';
      par.split(/[ \t]+/).filter(Boolean).forEach(function (x) { var t = cur ? cur + ' ' + x : x; if (cur && g.measureText(t).width > w) { out.push(cur); cur = x; } else cur = t; });
      if (cur) out.push(cur);
    });
    return out;
  }
  /** Largest size of rule r where s fits w and its lines, then lines of about the same length (no word left alone). */
  function block(g, s, kind, r, w) {
    s = glue(s); if (!s) return null;
    var px = r[0], ls, wide = function (l, x) { return l.some(function (t) { return g.measureText(t).width > x; }); };
    for (;; px -= 2) { g.font = font(kind, px); ls = wrap(g, s, w); if (px <= r[1] || (ls.length <= r[2] && !wide(ls, w))) break; }
    while (px > 28 && wide(ls, w)) { px -= 2; g.font = font(kind, px); ls = wrap(g, s, w); }   // one very long word
    var lo = w * .4, hi = w;
    for (var i = 0; i < 14; i++) { var m = (lo + hi) / 2, t = wrap(g, s, m); if (t.length <= ls.length && !wide(t, m)) hi = m; else lo = m; }
    ls = wrap(g, s, hi);
    return { ls: ls, px: px, lh: px * r[3], h: ls.length * px * r[3], kind: kind, w: Math.max.apply(null, ls.map(function (l) { return g.measureText(l).width; })) };
  }
  function put(g, b, y, color, o) {
    g.font = font(b.kind, b.px); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    b.ls.forEach(function (l, i) { g.fillText(l, W / 2, y + i * b.lh + b.lh / 2 + b.px * .35); });
    o.boxes.push({ what: b.kind, x: (W - b.w) / 2, y: y, w: b.w, h: b.h, px: b.px, color: color, lines: b.ls.length });
    return y + b.h;
  }
  function small(g, s, x, y, align, color, px, o) {
    g.font = font('small', px); g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y);
    var w = g.measureText(s).width; o.boxes.push({ what: 'foot', x: align === 'left' ? x : align === 'right' ? x - w : x - w / 2, y: y - px * .75, w: w, h: px, px: px, color: color, lines: 1 });
  }
  function logo(g, x, y, h, color) {
    var k = h / 340;
    g.save(); g.translate(x - 487 * k, y - 369 * k); g.scale(k, k); g.fillStyle = color;
    LOGO.forEach(function (p) { g.beginPath(); p.split(' ').forEach(function (q, i) { var a = q.split(','); g[i ? 'lineTo' : 'moveTo'](Number(a[0]), Number(a[1])); }); g.closePath(); g.fill(); });
    g.restore();
  }

  // ── Pictures ──
  function size(im) { return [im.naturalWidth || im.width, im.naturalHeight || im.height]; }
  /** The picture covers its box; d.zoom, d.px, d.py say which part. Without one: a grey place for it. */
  function cover(g, im, d, x, y, w, h, c, o) {
    if (im) { var s = size(im), k = Math.max(w / s[0], h / s[1]) * d.zoom, dw = s[0] * k, dh = s[1] * k; g.drawImage(im, x + (w - dw) * d.px / 100, y + (h - dh) * d.py / 100, dw, dh); } else {
      g.fillStyle = c.bg === '#000000' ? '#2A2A28' : '#E4E0D5'; g.fillRect(x, y, w, h); g.fillStyle = c.mut; g.font = font('small', 40); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('Gambar', x + w / 2, y + h / 2);
    }
    o.at = { x: x, y: y, w: w, h: h };
  }
  function frame(g, im, d, y, h, c, o) { g.save(); g.beginPath(); g.roundRect(M, y, MW, h, RULES.radius); g.clip(); cover(g, im, d, M, y, MW, h, c, o); g.restore(); o.boxes.push({ what: 'pic', x: M, y: y, w: MW, h: h }); }
  function fade(g, H) {
    var f = g.createLinearGradient(0, H * .3, 0, H);
    f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(.42, 'rgba(0,0,0,.72)'); f.addColorStop(1, 'rgba(0,0,0,.94)');
    g.fillStyle = f; g.fillRect(0, 0, W, H);
  }
  /** A phone with an app screen, cut by the bottom edge. Without a screen: a calm drawing of one. */
  function phone(g, im, y, H, o) {
    var w = RULES.phone, x = (W - w) / 2, iw = w - 48, h = H - y + 100;
    g.fillStyle = '#000'; g.beginPath(); g.roundRect(x, y, w, h, [72, 72, 0, 0]); g.fill();
    g.save(); g.beginPath(); g.roundRect(x + 24, y + 24, iw, h, [50, 50, 0, 0]); g.clip(); g.fillStyle = '#F5F5F4'; g.fillRect(x + 24, y + 24, iw, h);
    if (im) { var s = size(im); g.drawImage(im, x + 24, y + 24, iw, s[1] * iw / s[0]); } else {
      g.fillStyle = '#000'; g.fillRect(x + 24, y + 24, iw, 110); g.fillStyle = '#DADAD5';
      [180, 320, 460, 600].forEach(function (t) { g.beginPath(); g.roundRect(x + 64, y + t, iw - 80, 100, 12); g.fill(); });
    }
    g.restore(); o.boxes.push({ what: 'phone', x: x, y: y, w: w, h: H - y });
  }
  function foot(g, H, d, c, o) {
    var y = H - M;
    if (d.kind === 'coach') { if (d.nama) small(g, d.nama, M, y - 8, 'left', c.ink, RULES.foot, o); } else { logo(g, M, y - 46, 46, c.ink); o.boxes.push({ what: 'logo', x: M, y: y - 46, w: 50, h: 46 }); }
    if (d.no) small(g, d.no, W - M, y - 8, 'right', c.mut, RULES.foot, o);
  }

  /** One slide, 1080 × 1350, on a context that is already scaled. d = design with v: 2. */
  function draw(g, d, im, o) {
    o = o || {}; o.boxes = []; if ('letterSpacing' in g) g.letterSpacing = '0px';
    var H = RULES.feed, t = d.tpl.slice(2), f = d.f, c = RULES[t === 'end' ? 'black' : 'white'], floor = H - M - 94;   // text never goes below this line
    g.fillStyle = c.bg; g.fillRect(0, 0, W, H);
    var hand = block(g, f.hand, 'hand', t === 'title' || t === 'end' ? RULES.handBig : RULES.hand, MW), y;
    if (t === 'photo') {
      var w = RULES.black; cover(g, im, d, 0, 0, W, H, c, o); fade(g, H);
      var a = block(g, f.title, 'title', RULES.titlePhoto, MW); y = floor - (a ? a.h : 0) - (hand ? hand.h + 16 : 0);
      if (a) y = put(g, a, y, w.ink, o);
      if (hand) put(g, hand, y + 16, w.ink, o);
      foot(g, H, d, w, o); return o;
    }
    if (t === 'pic' || t === 'phone') {
      var b = block(g, f.title, 'title', t === 'pic' ? RULES.titlePic : RULES.titlePhone, MW); y = M;
      if (b) y = put(g, b, y, c.ink, o);
      if (t === 'phone') { if (hand) y = put(g, hand, y + 16, c.ink, o); phone(g, im, y + 48, H, o); } else {
        var top = b ? y + 40 : M, h = floor - (hand ? hand.h + 24 : 0) - top;
        frame(g, im, d, top, h, c, o); if (hand) put(g, hand, top + h + 24, c.ink, o);
      }
      foot(g, H, d, c, o); return o;
    }
    var num = t === 'number', body = t === 'end' ? null : block(g, f.body, 'body', RULES.body, MW), src = t === 'end' ? null : block(g, f.source, 'body', RULES.source, MW);
    if (body) hand = null;   // a handwritten line or a sentence, never both
    var link = t === 'end' && String(f.link || '').trim(), gap = num ? 24 : 32, end = floor - (src ? src.h + 40 : link ? 100 : 0);
    var hd = block(g, f.title, num ? 'number' : 'title', num ? RULES.number : t === 'end' ? RULES.titleEnd : RULES.title, MW), under = body || hand;
    y = M + (end - M - (hd ? hd.h : 0) - (under ? under.h + gap : 0)) / 2;
    if (hd) y = put(g, hd, y, c.ink, o);
    if (under) put(g, under, y + gap, body ? c.mut : c.ink, o);
    if (src) put(g, src, floor - src.h, c.mut, o);
    if (link) put(g, block(g, link, 'title', [RULES.link, 32, 1, 1.2], MW), floor - 62, c.ink, o);
    foot(g, H, d, c, o); return o;
  }

  /** The Story for a post, from its first slide; d = null: around the finished picture im. who = {kind, nama}. */
  function story(g, d, im, who, o) {
    o = o || {}; o.boxes = []; if ('letterSpacing' in g) g.letterSpacing = '0px';
    var H = RULES.story, top = RULES.storyTop, bot = H - RULES.storyBottom, t = d ? d.tpl.slice(2) : '', c = RULES[t === 'end' ? 'black' : 'white'], w = t === 'photo' ? RULES.black : c, free = top + 34 + 56;
    g.fillStyle = c.bg; g.fillRect(0, 0, W, H);
    var name = function () { if (who.kind === 'coach') { if (who.nama) small(g, who.nama, W / 2, bot - 8, 'center', w.ink, 34, o); } else { logo(g, W / 2 - 28, bot - 52, 52, w.ink); o.boxes.push({ what: 'logo', x: W / 2 - 28, y: bot - 52, w: 56, h: 52 }); } };
    if (t !== 'photo') small(g, 'Baru di feed', W / 2, top + 34, 'center', w.ink, 34, o);
    if (!d) {
      var s = size(im), fh = bot - 100 - free, k = Math.min(MW / s[0], fh / s[1]), iw = s[0] * k, ih = s[1] * k, x = (W - iw) / 2, y0 = free + (fh - ih) / 2;
      g.save(); g.beginPath(); g.roundRect(x, y0, iw, ih, RULES.radius); g.clip(); g.drawImage(im, x, y0, iw, ih); g.restore();
      g.strokeStyle = '#DADAD5'; g.lineWidth = 2; g.beginPath(); g.roundRect(x, y0, iw, ih, RULES.radius); g.stroke();
      o.boxes.push({ what: 'pic', x: x, y: y0, w: iw, h: ih }); name(); return o;
    }
    var f = d.f, hand = block(g, f.hand, 'hand', RULES.handBig, MW), y;
    if (t === 'pic' || t === 'phone') {
      var b = block(g, f.title, 'title', t === 'pic' ? RULES.titlePhone : RULES.titlePhoto, MW); y = free;
      if (b) y = put(g, b, y, c.ink, o);
      if (t === 'phone') { if (hand) y = put(g, hand, y + 16, c.ink, o); phone(g, im, y + 48, H, o); return o; }
      var h = bot - 90 - (hand ? hand.h + 24 : 0) - y - 40; frame(g, im, d, y + 40, h, c, o); if (hand) put(g, hand, y + 64 + h, c.ink, o);
      name(); return o;
    }
    if (t === 'photo') { cover(g, im, d, 0, 0, W, H, c, o); fade(g, H); }
    var hd = block(g, f.title, t === 'number' ? 'number' : 'title', t === 'number' ? RULES.number : RULES.titleStory, MW), un = hand || (t === 'number' ? block(g, f.body, 'body', RULES.body, MW) : null), all = (hd ? hd.h : 0) + (un ? un.h + 20 : 0);
    y = t === 'photo' ? bot - 90 - all : free + (bot - 90 - free - all) / 2;
    if (hd) y = put(g, hd, y, w.ink, o);
    if (un) put(g, un, y + 20, w.ink, o);
    name(); return o;
  }
  return { RULES: RULES, draw: draw, story: story, glue: glue };
})();
if (typeof module !== 'undefined') module.exports = SLIDES;
