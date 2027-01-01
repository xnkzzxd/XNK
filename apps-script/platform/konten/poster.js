/* XNK Konten: the poster maker's drawing (docs/apps/T-3553-content-social.md). Templates F1–F4 of docs/brand/moodboard
   (social-templates), a plain text slide for carousels, a price list, and the four carousel slides the AI writes for (the
   look of the owner's week 1 carousels: white page, heavy headline, handwritten line, a phone with a real app screen). The canvas text helpers are the ones of the
   coach posters: build-konten.js puts that block of pt-scheduler/parts/app/27-poster.part where the marker below is, so
   there is one copy. Prices come from hub-harga.js at build time and are never typed here. */
var POSTER = (function () {
  'use strict';
  var PRICES = __PRICES__;   // [{key, name, limit, bulanan, tahunan, items, popular}]
  var PO_COLORS = [['#0b0b0b', 'Hitam']];
  var KIT = {
    rrect: function (ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); else ctx.rect(x, y, w, h); },
    drawAvatar: function () {},
  };
  function kit() { return KIT; }
  /*__POSTER_HELPERS__*/

  var W = 1080, M = 72, MW = W - 2 * M;
  var SIZES = { feed: ['4:5', 1350], story: ['9:16', 1920], kotak: ['1:1', 1080] };
  var TONES = {
    hitam: { bg: '#000000', ink: '#FFFFFF', muted: '#B5B5B0', line: '#3A3A38', box: '#161616', dim: '#8A8A85' },
    putih: { bg: '#FFFFFF', ink: '#161616', muted: '#555551', line: '#DADAD5', box: '#FAFAF9', dim: '#8A8A85' },
  };
  // key, label, kind (text | area), first value (a sample, never text of a post: recast), longest, only on these looks
  var TPL = {
    teks: { name: 'Teks', size: 'feed', tone: 'hitam', fields: [['label', 'Label', 'text', 'XNK COACH', 40], ['nomor', 'Nomor slide', 'text', '1/6', 7], ['title', 'Judul', 'area', 'Satu slide, satu pesan.', 120], ['sub', 'Kalimat', 'area', 'Tulis satu kalimat pendek di sini.', 200], ['kanan', 'Kanan bawah', 'text', 'Geser →', 40]] },
    foto: { name: 'Foto', size: 'feed', tone: 'putih', photo: true, fields: [['label', 'Label', 'text', 'THE DATA', 40], ['title', 'Judul', 'area', 'Satu porsi nasi itu berapa kalori?', 120], ['sub', 'Kalimat', 'area', 'Kita hitung pakai makanan sehari-hari.', 200], ['kanan', 'Kanan bawah', 'text', 'Dibuat untuk bergerak.', 40]] },
    cerita: { name: 'Cerita', size: 'story', tone: 'hitam', photo: true, fields: [['title', 'Judul besar', 'area', 'START WHERE YOU ARE.', 60], ['sub', 'Kalimat', 'area', 'Pertama kali ke gym?', 120], ['link', 'Tautan', 'text', 'xnkcoach.id/daftar', 80]] },
    kamus: { name: 'Kamus XNK', size: 'feed', tone: 'putih', fields: [['label', 'Label', 'text', 'KAMUS XNK', 40], ['nomor', 'Nomor slide', 'text', '2/3', 7], ['huruf', 'Huruf', 'text', 'N', 2], ['title', 'Kata', 'text', 'PROCESS', 24], ['baris', 'Tiga baris', 'area', 'Naik.\nTurun.\nNaik lagi.', 90], ['sub', 'Kalimat', 'area', 'Progres tidak pernah lurus. Ada minggu yang turun, tapi garisnya selesai di atas.', 220], ['kanan', 'Kanan bawah', 'text', 'Geser untuk X dan K →', 40]] },
    produk: { name: 'Aplikasi', size: 'feed', tone: 'hitam', photo: true, fields: [['label', 'Label', 'text', 'XNK COACH', 40], ['title', 'Judul besar', 'area', 'BUILT BY A COACH, FOR COACHES.', 60], ['sub', 'Kalimat', 'area', 'Kamu melatih. Sisanya beres.', 120], ['link', 'Ajakan', 'text', 'Coba gratis 14 hari · xnkcoach.id/daftar', 80]] },
    harga: { name: 'Harga', size: 'feed', tone: 'hitam', price: true, fields: [['label', 'Label', 'text', 'XNK COACH', 40], ['title', 'Judul besar', 'area', 'MULAI GRATIS.', 60], ['link', 'Ajakan', 'text', 'Coba Pro 14 hari · xnkcoach.id/daftar', 80]] },
    's-cut': { name: 'Meme potongan', size: 'feed', tone: 'putih', slide: true, pic: 'lepas', cut: true, fields: [['title', 'Judul atau angka', 'area', 'Ototmu nggak lihat kalender.', 90], ['body', 'Kalimat', 'area', '', 110], ['joke', 'Celetukan di samping', 'text', 'bodo amat', 60], ['points', 'Hitungan (satu per baris)', 'area', '', 160], ['bar', 'Garis angka (* = hitam)', 'text', '', 40], ['source', 'Sumber', 'text', '', 160]] },
    's-phone': { name: 'Layar HP', size: 'feed', tone: 'putih', slide: true, screen: true, fields: [['title', 'Judul', 'area', 'Klien pilih jam sendiri', 90], ['hand', 'Tulisan tangan', 'text', 'tanpa chat', 40], ['joke', 'Celetukan di samping (HP kiri atau kanan)', 'text', '', 60]] },
    's-photo': { name: 'Foto penuh', size: 'feed', tone: 'putih', slide: true, pic: 'foto', fields: [['title', 'Judul', 'area', 'Makin banyak protein, makin besar?', 90], ['hand', 'Tulisan tangan', 'text', 'ternyata ada batasnya', 40]] },
    's-pic': { name: 'Meme', size: 'feed', tone: 'putih', slide: true, pic: 'meme', fields: [['title', 'Judul', 'area', 'Habis lihat harga whey', 90], ['hand', 'Tulisan tangan', 'text', 'pura-pura nggak lihat', 40]] },
    's-title': { name: 'Judul', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Judul', 'area', 'Satu slide, satu pesan.', 90], ['body', 'Kalimat', 'area', '', 180], ['hand', 'Tulisan tangan (tanpa kalimat)', 'text', 'geser ya', 40], ['source', 'Sumber', 'text', '', 160]] },
    's-number': { name: 'Angka', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Angka', 'text', '7 chat', 90], ['body', 'Kalimat', 'area', '', 180], ['hand', 'Tulisan tangan (tanpa kalimat)', 'text', 'untuk satu jadwal', 40], ['source', 'Sumber', 'text', '', 160]] },
    's-list': { name: 'Daftar', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Judul', 'area', 'Mulai dari sini', 90], ['body', 'Kalimat', 'area', '', 110, 'c'], ['points', 'Isi (satu per baris, maksimal 4)', 'area', 'Protein di tiap makan\nCatat selama tiga hari\nBaru pikirkan whey', 240], ['source', 'Sumber', 'text', '', 160]] },
    's-vs': { name: 'Dua sisi', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Judul (boleh kosong)', 'area', '', 90, 'c'], ['points', 'Dua baris', 'area', 'Mitos: Whey itu wajib\nFakta: Makanan biasa juga cukup', 160], ['source', 'Sumber', 'text', '', 160, 'c']] },
    's-chat': { name: 'Chat', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Judul', 'area', 'Satu jadwal, lima chat', 90], ['body', 'Kalimat', 'area', '', 110], ['points', 'Chat (Klien: … atau Aku: …, maksimal 5)', 'area', 'Klien: Coach, besok bisa jam berapa?\nAku: Jam 5 atau jam 7\nKlien: Jam 6 nggak bisa?\nAku: Udah ada orang', 480]] },
    's-step': { name: 'Tangga', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Judul', 'area', 'Naik pelan-pelan', 90], ['body', 'Kalimat', 'area', '', 110], ['points', 'Anak tangga (angka: arti, * = hitam, maksimal 4)', 'area', 'Minggu 1: belajar gerakan\nMinggu 4: beban mulai naik*\nMinggu 12: mulai kelihatan', 220], ['source', 'Sumber', 'text', '', 160]] },
    's-pick': { name: 'Kalau → maka', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Judul', 'area', 'Cari barismu', 90], ['body', 'Kalimat', 'area', '', 110], ['points', 'Baris (kalau → maka, maksimal 4)', 'area', 'Mau kuat → Beban berat\nMau otot → Dua-duanya bisa\nWaktunya mepet → Drop set', 280], ['source', 'Sumber', 'text', '', 160]] },
    's-study': { name: 'Kartu riset', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Judul', 'area', 'Ini risetnya', 90], ['body', 'Hasilnya', 'area', 'Satu kalimat hasil riset.', 200], ['points', 'Angka (19: studi, maksimal 3)', 'area', '49: studi\n1.863: orang', 90], ['source', 'Sumber', 'text', '', 160]] },
    's-chart': { name: 'Batang angka', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Judul', 'area', 'Mana yang lebih banyak?', 90], ['body', 'Kalimat', 'area', '', 110], ['points', 'Batang (nama: angka, 2 sampai 5)', 'area', 'Pilihan satu: 12%\nPilihan dua: 7%', 220], ['source', 'Sumber', 'text', '', 160]] },
    's-table': { name: 'Tabel', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Judul', 'area', 'Cara baginya', 90], ['body', 'Kalimat', 'area', '', 110], ['points', 'Baris (kolom dipisah |, baris 1 = kepala)', 'area', 'Hari | Set per hari | Total\n2 hari | 5 set | 10\n5 hari | 2 set | 10', 320], ['source', 'Sumber', 'text', '', 160]] },
    's-end': { name: 'Penutup', size: 'feed', tone: 'hitam', slide: true, fields: [['title', 'Judul', 'area', 'Coba gratis', 90], ['hand', 'Tulisan tangan', 'text', '14 hari', 40], ['link', 'Tautan', 'text', 'xnkcoach.id/daftar', 40]] },
    's-result': { name: 'Hasil klien', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Judul', 'area', '12 minggu latihan', 90], ['body', 'Kalimat (tanpa nama)', 'area', '', 110], ['points', 'Angka (apa: dulu → sekarang, 1 sampai 3)', 'area', 'Squat: 20 kg → 45 kg\nPush-up: 3 kali → 12 kali', 180]] },
    's-move': { name: 'Gerakan', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Nama gerakan', 'area', 'Pilih gerakan', 90], ['hand', 'Otot utama', 'text', '', 40], ['points', 'Cara (3 baris)', 'area', '', 300]] },
    's-quiz': { name: 'Kuis', size: 'feed', tone: 'putih', slide: true, fields: [['title', 'Pertanyaan', 'area', 'Mana yang paling pas?', 90], ['body', 'Kalimat', 'area', '', 110], ['points', 'Pilihan A, B, C (* = yang benar)', 'area', 'Setiap hari\nDua kali seminggu*\nSebulan sekali', 160], ['source', 'Sumber', 'text', '', 160, 'b']] },
  };
  var ORDER = ['teks', 'foto', 'cerita', 'kamus', 'produk', 'harga'], KINDS = ['s-cut', 's-photo', 's-pic', 's-phone', 's-title', 's-number', 's-list', 's-vs', 's-chat', 's-step', 's-pick', 's-quiz', 's-move', 's-result', 's-study', 's-chart', 's-table', 's-end'];

  /** who = {kind, nama} for a slide: whose post it is. mark = kind, name and "2/6" as drawn, so a moved slide can be drawn again. */
  function fresh(tpl, who) {
    var t = TPL[tpl], f = {}, w = who || {};
    t.fields.forEach(function (x) { f[x[0]] = x[3]; });
    if (t.slide && w.kind === 'coach' && 'link' in f) f.link = '';
    return { v: t.slide ? 2 : 1, tpl: tpl, size: t.size, tone: t.tone, f: f, zoom: 1, px: 50, py: 50, plan: '', per: 'bulanan', screen: '', screen2: '', pic: '', look: t.slide ? SLIDES.LOOKS[tpl.slice(2)][0][0] : '', mark: t.slide ? mark(w.kind, w.nama, '') : '' };
  }
  function mark(kind, nama, no) { return [kind === 'coach' ? 'coach' : 'xnk', kind === 'coach' ? String(nama || '').replace(/\|/g, '').slice(0, 40) : '', no || ''].join('|'); }
  function whose(d) { var a = String(d.mark || '').split('|'); return Object.assign({}, d, { kind: a[0] === 'coach' ? 'coach' : 'xnk', nama: a[1] || '', no: a[2] || '' }); }
  /**
   * Another kind of slide around the same words. memo = the words of every kind so far, so nothing written gets lost.
   * The samples of a kind never travel: once a slide has words of its own, an empty field stays empty.
   */
  function recast(was, tpl, who, memo) {
    memo = memo || {}; var hers = was.tpl === 's-result' && was.f.points; if (hers) { memo._r = hers; was = Object.assign({}, was, { f: Object.assign({}, was.f, { points: 0 }) }); delete memo.points; }   // a client's numbers never travel to another kind of slide
    TPL[was.tpl].fields.forEach(function (x) { var t = was.f[x[0]]; if (typeof t === 'string' && t !== x[3]) memo[x[0]] = t; else if (!(x[0] in memo) || memo[x[0]] === undefined) delete memo[x[0]]; });
    var d = fresh(tpl, who), own = Object.keys(memo).some(function (k) { return String(memo[k]).trim(); });
    Object.keys(d.f).forEach(function (k) { d.f[k] = k in memo ? memo[k] : own ? '' : d.f[k]; }); if (tpl === 's-result' && memo._r) d.f.points = memo._r;
    d.screen = was.screen; d.screen2 = was.screen2 || ''; d.pic = was.pic; if (was.mark) d.mark = was.mark; if (was.cek) d.cek = was.cek; if (was.word) d.word = was.word;
    return { d: d, memo: memo };
  }
  /** The fields a slide shows with the look it has now. */
  function fieldsOf(d) { return TPL[d.tpl].fields.filter(function (x) { return x[0] in d.f && !(d.span && /^(bar|points)$/.test(x[0])) && (!x[5] || x[5].indexOf(d.look) !== -1); }); }
  /** A stored design may be older than this page: unknown values fall back, texts stay. */
  function tidy(d) {
    if (!d || !TPL[d.tpl]) return null;
    var o = fresh(d.tpl);
    if (TPL[d.tpl].slide && d.v !== 2) { o.v = 1; ['body', 'source', 'link'].forEach(function (k) { delete o.f[k]; }); o.mark = ''; }   // from before the design rules: drawn as it was
    if (o.v === 2 && /^(xnk|coach)\|[^|]*\|(\d+\/\d+)?$/.test(d.mark)) o.mark = d.mark;
    if (o.v === 2) o.look = SLIDES.look(d);
    o.pic = String(d.pic || '').slice(0, 40);
    if (o.v === 2 && d.word && SLIDES.bare(d.word.w)) o.word = { w: String(d.word.w).slice(0, 40), k: d.word.k === 'line' ? 'line' : 'circle' };
    if (d.tpl === 's-cut' && o.v === 2 && d.span && /^[\w-]{1,20}$/.test(d.span.key)) { o.span = { side: d.span.side === 'l' ? 'l' : 'r', key: d.span.key }; o.look = SLIDES.look({ tpl: d.tpl, look: d.look, span: o.span }); }
    if (d.tpl === 's-result') o.ok = d.ok === true;   // the client agreed
    if (d.tpl === 's-move' && d.move && /^[\w-]{1,20}$/.test(d.move.v)) o.move = { id: String(d.move.id || '').slice(0, 20), v: d.move.v };
    if (o.v === 2 && Array.isArray(d.cek)) o.cek = d.cek.filter(function (x) { return x && x.f && x.text; });   // lines without proof: never drawn
    Object.keys(o.f).forEach(function (k) { o.f[k] = d.f && typeof d.f[k] === 'string' ? d.f[k] : ''; });   // a field it never had is empty, not the sample
    if (SIZES[d.size] && !TPL[d.tpl].slide) o.size = d.size;
    if (TONES[d.tone] && !TPL[d.tpl].slide) o.tone = d.tone;
    o.screen = String(d.screen || '').slice(0, 40); o.screen2 = String(d.screen2 || '').slice(0, 40);
    if (d.per === 'tahunan') o.per = 'tahunan';
    if (PRICES.some(function (p) { return p.key === d.plan; })) o.plan = d.plan;
    o.zoom = Math.max(TPL[d.tpl].cut ? .4 : 1, Math.min(3, Number(d.zoom) || 1));
    ['px', 'py'].forEach(function (k) { var n = Number(d[k]); o[k] = isFinite(n) && d[k] != null ? Math.max(0, Math.min(100, n)) : 50; });
    return o;
  }
  var rp = function (n) { return 'Rp ' + String(n).replace(/\B(?=(\d{3})+$)/g, '.'); };

  // ── Parts ──
  var LOGO = ['487,417 540,417 740,660 687,660', '592,417 645,417 666,442 725,369 778,369 666,507', '793,417 846,417 747,540 846,660 793,660 692,540', '487,660 540,660 607.6,577.5 581.1,545.2', '552,709 607,709 661.3,642.8 633.8,609.3'];
  function logo(ctx, x, y, h, color) {
    var k = h / 340;
    ctx.save(); ctx.translate(x - 487 * k, y - 369 * k); ctx.scale(k, k); ctx.fillStyle = color;
    LOGO.forEach(function (p) { ctx.beginPath(); p.split(' ').forEach(function (q, i) { var a = q.split(','); ctx[i ? 'lineTo' : 'moveTo'](Number(a[0]), Number(a[1])); }); ctx.closePath(); ctx.fill(); });
    ctx.restore();
  }
  function spaced(ctx, s, x, y, px, w, ls) { ctx.font = w + ' ' + px + 'px ' + PO_FONT; if (hasLS(ctx)) ctx.letterSpacing = ls + 'px'; ctx.textAlign = 'left'; ctx.fillText(s, x, y); if (hasLS(ctx)) ctx.letterSpacing = '0px'; }
  function label(ctx, s, x, y, c) { ctx.fillStyle = c.muted; spaced(ctx, String(s || '').toUpperCase(), x, y, 28, 700, 7); }
  function foot(ctx, H, right, c) {
    logo(ctx, M, H - M - 66, 66, c.ink);
    ctx.fillStyle = c.ink; spaced(ctx, 'XNK', M + 98, H - M - 20, 32, 900, 9);
    if (right) { var px = fitP(ctx, right, 32, 700, MW - 260); T(ctx, right, W - M, H - M - 21, px, 700, 1, 'right'); }
  }
  /** Anton, capitals. Breaks at line ends typed by hand first, then at words; shrinks until it fits maxLines. */
  function big(ctx, s, max, px, maxLines) {
    var F1 = function (p) { ctx.font = '400 ' + p + 'px Anton, Impact, "Arial Narrow", sans-serif'; if (hasLS(ctx)) ctx.letterSpacing = '0px'; };
    var cut = function (p) {
      F1(p); var out = [];
      String(s || '').toUpperCase().split('\n').forEach(function (par) {
        var cur = '';
        par.split(/\s+/).filter(Boolean).forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (!cur || ctx.measureText(t).width <= max) cur = t; else { out.push(cur); cur = w; } });
        if (cur) out.push(cur);
      });
      return out;
    };
    var ls = cut(px), wide = function () { return ls.some(function (l) { return ctx.measureText(l).width > max; }); };
    while (px > 40 && (ls.length > maxLines || wide())) { px -= 4; ls = cut(px); }
    return { lines: ls.slice(0, maxLines), px: px, lh: Math.round(px * 1.14), set: function () { F1(px); }, h: Math.min(ls.length, maxLines) * Math.round(px * 1.14) };
  }
  /** Draws a block from big(); y = top. Returns the bottom. */
  function bigAt(ctx, b, x, y, color) { b.set(); ctx.fillStyle = color; ctx.textAlign = 'left'; b.lines.forEach(function (l, i) { ctx.fillText(l, x, y + i * b.lh + b.px * .98); }); return y + b.h; }
  /** Inter block; y = top, returns the bottom. */
  function para(ctx, s, max, px, w, lh, maxLines) {
    var ls = [];
    String(s || '').split('\n').forEach(function (p) { if (p.trim()) ls = ls.concat(wrap(ctx, p, max, px, w)); });
    if (ls.length > maxLines) { ls = ls.slice(0, maxLines); ls[maxLines - 1] = ls[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
    return { ls: ls, px: px, w: w, lh: lh, h: ls.length * lh };
  }
  function paraAt(ctx, p, x, y, color) { ctx.fillStyle = color; lines(ctx, p.ls, x, y + p.px * .95, p.px, p.lh, p.w); return y + p.h; }
  function title(ctx, s, max, px, maxLines) {
    var p; do { p = para(ctx, s, max, px, 800, Math.round(px * 1.14), 99); px -= 4; } while (px > 40 && (p.ls.length > maxLines || p.ls.some(function (l) { return TW(ctx, l, p.px, 800) > max; })));
    p.ls = p.ls.slice(0, maxLines); p.h = p.ls.length * p.lh; return p;
  }
  /** The photo in a box, or a grey place for it while editing. cut = the 50° corner of F1. */
  function photo(ctx, d, im, x, y, w, h, c, o) {
    ctx.save(); ctx.beginPath();
    if (o.cut) { ctx.moveTo(x, y); ctx.lineTo(x + w - 114, y); ctx.lineTo(x + w, y + 136); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath(); } else if (o.r) KIT.rrect(ctx, x, y, w, h, o.r); else ctx.rect(x, y, w, h);
    ctx.clip();
    if (im) {
      var iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, sc = Math.max(w / iw, h / ih) * d.zoom, dw = iw * sc, dh = ih * sc;
      ctx.drawImage(im, x + (w - dw) * d.px / 100, y + (h - dh) * d.py / 100, dw, dh);
    } else { ctx.fillStyle = c.bg === '#000000' ? '#2A2A28' : '#E4E0D5'; ctx.fillRect(x, y, w, h); ctx.fillStyle = c.muted; T(ctx, 'Foto', x + w / 2, y + h / 2 + 14, 40, 700, 1, 'center'); }
    ctx.restore();
    o.at = { x: x, y: y, w: w, h: h };
  }

  // ── Carousel slides: centred, Montserrat 900, Kalam for the handwriting. Text sits on its top edge here. ──
  var SANS = '"Montserrat", "Inter", system-ui, sans-serif', HAND = '"Kalam", "Comic Sans MS", cursive', URL_END = 'xnkcoach.id/daftar', SW = W - 152;
  /** Largest size (down to min) where the text fits SW × maxH; a word that is too long shrinks instead of breaking. */
  function fitSlide(ctx, s, font, size, min, maxH, lh) {
    for (;; size -= 2) {
      ctx.font = font(size);
      var ls = [];
      s.split('\n').forEach(function (par) {
        var cur = '';
        par.split(/\s+/).filter(Boolean).forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (cur && ctx.measureText(t).width > SW) { ls.push(cur); cur = w; } else cur = t; });
        if (cur) ls.push(cur);
      });
      var h = ls.length * size * lh;
      if (size <= min || (h <= maxH && ls.every(function (l) { return ctx.measureText(l).width <= SW; }))) return { ls: ls, h: h, at: function (y) { ctx.font = font(size); ls.forEach(function (l, i) { ctx.fillText(l, W / 2, y + i * size * lh); }); } };
    }
  }
  function roundTop(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r); ctx.lineTo(x + w, y + h); ctx.closePath(); }
  /** Black frame, the screen cropped from its top, cut by the slide's bottom edge. Without a screen: a calm wireframe. */
  function phone(ctx, x, y, w, h, im) {
    ctx.fillStyle = '#000'; roundTop(ctx, x, y, w, h, 70); ctx.fill();
    var ix = x + 26, iy = y + 26, iw = w - 52, ih = h - 26;
    ctx.save(); roundTop(ctx, ix, iy, iw, ih, 44); ctx.clip();
    if (im) { var k = iw / im.naturalWidth; ctx.fillStyle = '#fff'; ctx.fillRect(ix, iy, iw, ih); ctx.drawImage(im, 0, 0, im.naturalWidth, Math.min(im.naturalHeight, ih / k), ix, iy, iw, Math.min(im.naturalHeight * k, ih)); } else {
      ctx.fillStyle = '#F5F5F4'; ctx.fillRect(ix, iy, iw, ih); ctx.fillStyle = '#000'; ctx.fillRect(ix, iy, iw, ih * .13); ctx.fillStyle = '#DADAD5';
      [[.22, 1], [.33, 1], [.44, 1], [.55, .6]].forEach(function (b) { KIT.rrect(ctx, ix + iw * .1, iy + ih * b[0], iw * .8 * b[1], ih * .06, 6); ctx.fill(); });
    }
    ctx.restore();
  }
  // size, smallest, highest block, handwriting size, room kept for it, its gap, lifted by, headline font
  var SL = { 's-phone': [93, 56, 330, 50, 82, 12, 0], 's-title': [124, 64, 700, 56, 110, 28, 0], 's-number': [420, 120, 560, 60, 100, 24, 0], 's-end': [112, 64, 560, 54, 110, 30, 40] };
  function slide(ctx, H, d, im, c) {
    var v = SL[d.tpl], num = d.tpl === 's-number', hand = String(d.f.hand || '').trim(), ph = d.tpl === 's-phone';
    if (hasLS(ctx)) ctx.letterSpacing = '0px';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = c.ink;
    var t = fitSlide(ctx, String(d.f.title || '').trim(), function (px) { return num ? '400 ' + px + 'px Anton, Impact, sans-serif' : '900 ' + px + 'px ' + SANS; }, v[0], v[1], v[2], num ? 1 : 1.08);
    var y = ph ? 119 : (H - t.h - (hand ? v[4] : 0)) / 2 - v[6];
    t.at(y); y += t.h;
    if (hand) { ctx.font = '700 ' + v[3] + 'px ' + HAND; ctx.fillText(hand, W / 2, y + v[5]); if (ph) y += v[4]; }
    if (ph) phone(ctx, (W - 540) / 2, y + 76, 540, H - y - 76, im);
    if (d.tpl === 's-end') { ctx.font = '800 54px ' + SANS; ctx.fillText(URL_END, W / 2, H - 140); }
    ctx.textBaseline = 'alphabetic';
  }

  // ── Templates: draw(ctx, H, d, im, c, o). o.edit = show the empty photo place; o.at = where the photo was drawn. ──
  var DRAW = {
    teks: function (ctx, H, d, im, c) {
      var f = d.f, floor = H - M - 66 - 60, y = M + 28;
      if (f.label) label(ctx, f.label, M, y, c);
      if (f.nomor) { ctx.fillStyle = c.ink; T(ctx, f.nomor, W - M, y + 4, 36, 800, 1, 'right'); }
      var s = para(ctx, f.sub, MW, 42, 500, 60, 5), t = title(ctx, f.title, MW, 116, 6);
      var h = t.h + (s.h ? 36 + s.h : 0), top = Math.max(y + 60, y + (floor - y - h) / 2);
      top = paraAt(ctx, t, M, top, c.ink);
      if (s.h) paraAt(ctx, s, M, top + 36, c.muted);
      foot(ctx, H, f.kanan, c);
    },
    foto: function (ctx, H, d, im, c, o) {
      var f = d.f, floor = H - M - 66 - 56, has = im || o.edit;
      var t = title(ctx, f.title, MW, has ? 70 : 116, has ? 3 : 6), s = para(ctx, f.sub, MW, 38, 500, 54, 3);
      var h = (f.label ? 62 : 0) + t.h + (s.h ? 20 + s.h : 0), y;
      if (has) { photo(ctx, d, im, M, M, MW, floor - h - 48 - M, c, Object.assign(o, { cut: true })); y = floor - h; } else y = Math.max(M, (floor - h) / 2);
      if (f.label) { label(ctx, f.label, M, y + 26, c); y += 62; }
      y = paraAt(ctx, t, M, y, c.ink);
      if (s.h) paraAt(ctx, s, M, y + 20, c.muted);
      foot(ctx, H, f.kanan, c);
    },
    cerita: function (ctx, H, d, im, c, o) {
      var f = d.f, floor = H - M - 66 - 60, has = im || o.edit;
      var t = big(ctx, f.title, MW, has ? 128 : 190, has ? 3 : 5), s = para(ctx, f.sub, MW, 54, 800, 68, 2), l = para(ctx, f.link, MW, 40, 500, 54, 1);
      var h = t.h + (s.h ? 26 + s.h : 0) + (l.h ? 22 + l.h : 0), y;
      if (has) { y = floor - h; photo(ctx, d, im, 0, 0, W, y - 64, c, o); } else y = Math.max(M, (floor - h) / 2);
      y = bigAt(ctx, t, M, y, c.ink);
      if (s.h) y = paraAt(ctx, s, M, y + 26, c.ink);
      if (l.h) paraAt(ctx, l, M, y + 22, c.muted);
      foot(ctx, H, '', c);
    },
    kamus: function (ctx, H, d, im, c) {
      var f = d.f, y = M + 28, floor = H - M - 66 - 50;
      if (f.label) label(ctx, f.label, M, y, c);
      if (f.nomor) { ctx.fillStyle = c.ink; T(ctx, f.nomor, W - M, y + 4, 36, 800, 1, 'right'); }
      var rows = String(f.baris || '').split('\n').filter(function (x) { return x.trim(); }).slice(0, 3);
      var t = big(ctx, f.title, MW, H > 1100 ? 250 : 180, 1), s = para(ctx, f.sub, MW, 38, 500, 54, 4), rh = H > 1100 ? 94 : 76, rpx = H > 1100 ? 84 : 66;
      var h = (f.huruf ? 92 : 0) + t.h + (rows.length ? 24 + rows.length * rh : 0) + (s.h ? 30 + s.h : 0);
      y = Math.max(y + 40, y + (floor - y - h) / 2);
      if (f.huruf) { ctx.font = '400 66px Anton, Impact, sans-serif'; ctx.fillStyle = c.ink; ctx.textAlign = 'left'; ctx.fillText(f.huruf.toUpperCase(), M, y + 62); var lw = ctx.measureText(f.huruf.toUpperCase()).width; ctx.fillStyle = c.muted; T(ctx, '[en]', M + lw + 18, y + 60, 38, 600); y += 92; }
      y = bigAt(ctx, t, M, y, c.ink) + 24;
      rows.forEach(function (r, i) { ctx.fillStyle = i % 2 ? c.dim : c.ink; T(ctx, r, M, y + rpx * .95, fitP(ctx, r, rpx, i % 2 ? 400 : 800, MW), i % 2 ? 400 : 800); y += rh; });
      if (s.h) paraAt(ctx, s, M, y + 20, c.muted);
      foot(ctx, H, f.kanan, c);
    },
    produk: function (ctx, H, d, im, c, o) {
      var f = d.f, y = M + 28, floor = H - M - 66 - 56, has = im || o.edit;
      if (f.label) { label(ctx, f.label, M, y, c); y += 26; }
      y = bigAt(ctx, big(ctx, f.title, MW, has ? 104 : 190, has ? 2 : 5), M, y, c.ink);
      var s = para(ctx, f.sub, MW, 46, 800, 60, 2), l = para(ctx, f.link, MW, 34, 700, 46, 1);
      if (s.h) y = paraAt(ctx, s, M, y + 18, c.ink);
      if (has) { var bottom = floor - (l.h ? l.h + 28 : 0); photo(ctx, d, im, M, y + 34, MW, bottom - y - 34, c, Object.assign(o, { r: 14 })); y = bottom; }
      if (l.h) paraAt(ctx, l, M, y + 28, has ? c.ink : c.muted);
      foot(ctx, H, '', c);
    },
    harga: function (ctx, H, d, im, c) {
      var f = d.f, y = M + 28, floor = H - M - 66 - 50, one = PRICES.filter(function (p) { return p.key === d.plan; })[0];
      var per = d.per === 'tahunan' ? '/tahun' : '/bulan', cost = function (p) { return p[d.per === 'tahunan' ? 'tahunan' : 'bulanan']; };
      var price = function (p) { return cost(p) ? rp(cost(p)) : 'Rp 0'; };
      if (f.label) { label(ctx, f.label, M, y, c); y += 26; }
      y = bigAt(ctx, big(ctx, f.title, MW, H > 1100 ? 120 : 96, H > 1100 ? 2 : 1), M, y, c.ink) + 30;
      var l = para(ctx, f.link, MW, 34, 700, 46, 1), end = floor - (l.h ? l.h + 26 : 0);
      if (one) {
        ctx.fillStyle = c.box; KIT.rrect(ctx, M, y, MW, end - y, 20); ctx.fill(); ctx.strokeStyle = c.line; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = c.ink; T(ctx, one.name, M + 44, y + 84, 50, 800);
        var px = fitP(ctx, price(one), 150, 400, MW - 250); ctx.font = '400 ' + px + 'px Anton, Impact, sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(price(one), M + 44, y + 116 + px); var w = ctx.measureText(price(one)).width;
        if (cost(one)) { ctx.fillStyle = c.muted; T(ctx, per, M + 60 + w, y + 116 + px, 38, 600); }
        var yy = y + 116 + px + 44, items = [one.limit].concat(one.items), room = Math.floor((end - yy - 24) / 62);
        items.slice(0, Math.max(1, room)).forEach(function (it) { ctx.strokeStyle = c.ink; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(M + 46, yy + 28); ctx.lineTo(M + 56, yy + 38); ctx.lineTo(M + 74, yy + 16); ctx.stroke(); ctx.fillStyle = c.ink; T(ctx, it, M + 98, yy + 40, fitP(ctx, it, 36, 500, MW - 150), 500); yy += 62; });
      } else {
        var n = PRICES.length, rh = Math.min(190, (end - y) / n), k = Math.min(1, rh / 146);   // smaller rows on 1:1
        PRICES.forEach(function (p, i) {
          var top = y + i * rh, mid = top + rh / 2, hot = p.popular;
          if (hot) { ctx.fillStyle = c.ink; KIT.rrect(ctx, M, top + 6, MW, rh - 12, 16); ctx.fill(); } else if (i && !PRICES[i - 1].popular) { ctx.fillStyle = c.line; ctx.fillRect(M, top, MW, 2); }
          var ink = hot ? c.bg : c.ink, mut = hot ? (c.bg === '#000000' ? '#3A3A38' : '#D6D3D1') : c.muted, pad = hot ? 32 : 0;
          ctx.fillStyle = ink; T(ctx, p.name, M + pad, mid - 6 * k, 44 * k, 800);
          ctx.fillStyle = mut; T(ctx, p.limit.replace(/^\d+ coach · /, function (m) { return m.charAt(0) === '1' ? '' : m; }), M + pad, mid + 38 * k, 30 * k, 500);
          ctx.fillStyle = ink; ctx.font = '400 ' + 60 * k + 'px Anton, Impact, sans-serif'; ctx.textAlign = 'right'; ctx.fillText(price(p), W - M - pad, mid + (cost(p) ? 10 : 24) * k);
          if (cost(p)) { ctx.fillStyle = mut; T(ctx, per, W - M - pad, mid + 44 * k, 26 * k, 600, 1, 'right'); }
        });
      }
      if (l.h) paraAt(ctx, l, M, end + 26, c.ink);
      foot(ctx, H, '', c);
    },
  };

  KINDS.forEach(function (k) { DRAW[k] = function (ctx, H, d, im, c, o) { if (d.v === 2) SLIDES.draw(ctx, whose(d), im, o); else slide(ctx, H, d, im, c); }; });

  var fontsP = null;
  function fonts() {
    if (!fontsP) fontsP = Promise.all(['400 60px Anton', '400 40px Inter', '500 40px Inter', '600 40px Inter', '700 40px Inter', '800 60px Inter', '900 40px Inter', '900 60px Montserrat', '800 40px Montserrat', '700 40px Kalam'].map(function (f) { return document.fonts ? document.fonts.load(f).catch(function () {}) : null; }));
    return fontsP;
  }
  /** Draw design d on a canvas, 1080 px wide × scale. Returns {photo: box or null}. Call fonts() first. */
  function draw(canvas, d, im, o) {
    o = o || {};
    var k = o.scale || 1, H = SIZES[d.size][1], c = TONES[d.tone], ctx = canvas.getContext('2d');
    canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = c.bg; ctx.fillRect(0, 0, W, H);
    var oo = { edit: !!o.edit };
    DRAW[d.tpl](ctx, H, d, Array.isArray(im) ? im : im && (im.naturalWidth || im.width) ? im : null, c, oo);
    return { photo: oo.at || null };
  }
  /** The Story picture of a post: from its first slide (d), or around a finished picture (d = null). */
  function story(canvas, d, im, who) {
    var ctx = canvas.getContext('2d'); canvas.width = W; canvas.height = 1920;
    var s = d && d.v === 2 ? whose(d) : null;
    SLIDES.story(ctx, s && function (g) { SLIDES.draw(g, s, im); }, im, who, null, !!s && SLIDES.dark(s));
  }
  /** One Story picture with words only; ask = leaves room for a sticker. */
  function storyText(canvas, t, who, ask) { canvas.width = W; canvas.height = 1920; SLIDES.storyText(canvas.getContext('2d'), t, who, null, ask); }
  /** Slide d in another shape (SLIDES.FORMATS); only the fields its look shows. */
  function format(canvas, d, im, size) {
    var s = whose(d), f = SLIDES.FORMATS[size]; s.f = {}; fieldsOf(d).forEach(function (x) { s.f[x[0]] = d.f[x[0]]; });
    if (d.tpl === 's-quiz') s.f.points = SLIDES.points(d.f).map(function (x, i) { return String(x).replace(/^(\s*\*?\s*)/, '$1' + 'ABC'.charAt(i) + '. '); }).join('\n');
    canvas.width = f[0]; canvas.height = f[1]; SLIDES.format(canvas.getContext('2d'), s, im, size);
  }
  return { format: format, storyText: storyText, TPL: TPL, ORDER: ORDER, SLIDES: KINDS, LOOKS: SLIDES.LOOKS, WORDS: SLIDES.RULES.words, words: SLIDES.words, points: SLIDES.points, lookOf: SLIDES.look, plan: SLIDES.plan, story: story, mark: mark, SIZES: SIZES, TONES: TONES, PRICES: PRICES, fresh: fresh, tidy: tidy, recast: recast, fieldsOf: fieldsOf, fonts: fonts, draw: draw, W: W };
})();
