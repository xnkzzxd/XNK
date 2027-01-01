'use strict';
// XNK Konten (docs/apps/T-3553-content-social.md): the rules the page and the server share, so they never disagree.
// The build puts this file in front of konten.js; adapters/konten.js requires it. Pure, no dates from the clock.
//
// Limits, checked 23 Dec 2026:
//   Instagram  caption 2,200 characters; 5 hashtags per post since Dec 2025 (@creators, 18 Dec 2025)
//   TikTok     photo post 4,000 UTF-16 units (developers.tiktok.com, photo post reference); video caption 2,200
//   Threads    500 characters, an emoji counts as its UTF-8 bytes; one topic tag per post (developers.facebook.com/docs/threads)
var KONTEN = (function () {
  var NETS = {
    instagram: { name: 'Instagram', short: 'IG', max: 2200, tags: 5, app: 'https://www.instagram.com/' },
    tiktok: { name: 'TikTok', short: 'TT', max: 4000, maxVideo: 2200, tags: 0, app: 'https://www.tiktok.com/' },
    threads: { name: 'Threads', short: 'TH', max: 500, tags: 1, app: 'https://www.threads.com/' },
  };
  var ORDER = ['instagram', 'tiktok', 'threads'];
  var STATUS = { ide: 'Ide', draf: 'Draf', siap: 'Siap', terbit: 'Terbit' };
  var STEPS = ['ide', 'draf', 'siap', 'terbit'];
  // docs/brand/README.md, content pillars with their share of the feed.
  var PILLARS = { data: ['The Data', 30], process: ['The Process', 20], start: ['Start Here', 20], roots: ['The Roots', 15], built: ['Built by a Coach', 15] };
  var MAX_MEDIA = 20;   // Instagram carousel
  // Phase AQ (docs/konten/README.md): two kinds of post on the same accounts, with the owner's rhythm per week.
  /** The paper database (T-3656): subjects, in the order the page shows them. */
  var TOPICS = { otot: 'Otot dan kekuatan', protein: 'Protein dan gizi', suplemen: 'Suplemen', lemak: 'Turun lemak', kardio: 'Kardio dan langkah', pulih: 'Tidur dan pemulihan', cedera: 'Nyeri dan cedera', sehat: 'Kesehatan', melatih: 'Kerja coach', lain: 'Lainnya' };
  var KINDS = { coach: ['Coach', 2], xnk: ['XNK Coach', 1] };

  /** The text that is pasted: caption, an empty line, hashtags. Threads gets its own text when there is one. */
  function text(p, net) {
    var th = String(p.threads || '').trim();
    if (net === 'threads' && th) return th;
    return [String(p.caption || '').trim(), String(p.hashtags || '').trim()].filter(Boolean).join('\n\n');
  }
  function tags(p, net) { return (text(p, net).match(/(^|[^\w&])#[\p{L}\p{N}_]+/gu) || []).length; }
  function utf8(cp) { return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4; }
  /** How long a network finds a text. */
  function length(net, s) {
    s = String(s || '');
    if (net === 'tiktok') return s.length;
    var n = 0;
    Array.from(s).forEach(function (c) {
      var cp = c.codePointAt(0);
      n += net === 'threads' && (cp > 0xffff || cp === 0xfe0f || cp === 0x200d || /\p{Extended_Pictographic}/u.test(c)) ? utf8(cp) : 1;
    });
    return n;
  }
  /** One row per chosen network: {net, name, n, max, over, tags, maxTags, overTags}. */
  function counts(p) {
    return ORDER.filter(function (k) { return (p.networks || []).indexOf(k) !== -1; }).map(function (k) {
      var N = NETS[k], s = text(p, k), t = tags(p, k), max = k === 'tiktok' && !(p.nMedia > 0) ? N.maxVideo : N.max, n = length(k, s);
      return { net: k, name: N.name, n: n, max: max, over: n > max, tags: t, maxTags: N.tags, overTags: !!N.tags && t > N.tags };
    });
  }
  /** Why a post can't be Siap yet, in words for the screen; '' when it can. */
  function notReady(p) {
    if (!(p.networks || []).length) return 'Pilih dulu jaringannya.';
    if (!p.day || !p.time) return 'Isi dulu tanggal dan jamnya.';
    if (!text(p) && !text(p, 'threads') && !(p.nMedia > 0)) return 'Isi dulu caption atau gambarnya.';
    var over = counts(p).filter(function (c) { return c.over; })[0];
    return over ? 'Caption ' + over.name + ' kepanjangan: ' + over.n + ' dari ' + over.max + '.' : '';
  }

  // ── Results (T-3956, T-3957): numbers the owner types, and what they say ──
  /** What each network shows, in the order of the form. */
  var COUNTS = { views: 'Tayangan', likes: 'Suka', comments: 'Komentar', saves: 'Simpan', shares: 'Bagikan', follows: 'Pengikut baru' };
  var RESULT = { instagram: ['views', 'likes', 'comments', 'saves', 'shares', 'follows'], tiktok: ['views', 'likes', 'comments', 'saves', 'shares', 'follows'], threads: ['views', 'likes', 'comments', 'shares'] };
  var ENOUGH = 5;      // posts before a comparison says anything
  var CLEAR = 1.15;    // a smaller lead is called the same
  /** A typed number: '1.234', '12,3 rb', '4.5K', '1,2 jt'. '' → null, not a number → NaN. */
  function count(s) {
    s = String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, '');
    if (!s) return null;
    var m = /^(\d+(?:[.,]\d+)?)(rb|k|jt|m)$/.exec(s), n = m ? Math.round(Number(m[1].replace(',', '.')) * (m[2] === 'rb' || m[2] === 'k' ? 1e3 : 1e6)) : /^\d+$|^\d{1,3}(?:[.,]\d{3})+$/.test(s) ? Number(s.replace(/[.,]/g, '')) : NaN;
    return n <= 2e9 ? n : NaN;
  }
  /** What people did that counts most, per view: saves and shares; on Threads (no saves) replies and shares. null = not filled in. */
  function rate(x) {
    var a = x.net === 'threads' ? x.comments : x.saves, b = x.shares;
    return !(x.views > 0) || (a == null && b == null) ? null : ((a || 0) + (b || 0)) / x.views;
  }
  function median(l) { l = l.slice().sort(function (a, b) { return a - b; }); var n = l.length, h = n >> 1; return !n ? 0 : n % 2 ? l[h] : (l[h - 1] + l[h]) / 2; }
  /** Part of the day a post went out in: few enough that five posts per part is within reach (T-4062). */
  var BANDS = { pagi: 'Pagi (sebelum 11)', siang: 'Siang (11–15)', sore: 'Sore (15–19)', malam: 'Malam (setelah 19)' };
  function band(t) { var h = parseInt(t, 10); return !(h >= 0) ? '' : h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 19 ? 'sore' : 'malam'; }
  /**
   * Each post against the owner's own middle post on the same network, then per group. list = [{id, title, hook, hookStyle, formula, hour, pillar, kind, rows}].
   * → {n: posts with numbers, need, groups: {hook, formula, hour, pillar, kind: [{key, n, x}]}, best: [{id, title, hook, kind, x}]}; x = times the usual, null below `need` posts.
   */
  function works(list) {
    var mid = {}, by = { hook: 'hookStyle', formula: 'formula', hour: 'hour', pillar: 'pillar', kind: 'kind' }, groups = {};
    ORDER.forEach(function (k) { var l = []; list.forEach(function (p) { p.rows.forEach(function (x) { if (x.net === k && rate(x) != null) l.push(rate(x)); }); }); if (l.length >= ENOUGH) mid[k] = median(l); });
    var all = list.filter(function (p) { return p.rows.some(function (x) { return rate(x) != null; }); }).map(function (p) {
      var l = p.rows.filter(function (x) { return mid[x.net] > 0 && rate(x) != null; }).map(function (x) { return rate(x) / mid[x.net]; });
      return { p: p, x: l.length ? l.reduce(function (a, b) { return a + b; }, 0) / l.length : null };
    });
    Object.keys(by).forEach(function (g) {
      var m = {}; all.forEach(function (q) { var k = q.p[by[g]]; if (k) (m[k] = m[k] || []).push(q); });
      groups[g] = Object.keys(m).map(function (k) { var l = m[k].filter(function (q) { return q.x != null; }); return { key: k, n: m[k].length, x: l.length >= ENOUGH ? median(l.map(function (q) { return q.x; })) : null }; })
        .sort(function (a, b) { return (b.x == null ? -1 : b.x) - (a.x == null ? -1 : a.x) || b.n - a.n; });
    });
    return { n: all.length, need: ENOUGH, groups: groups, best: all.filter(function (q) { return q.x >= CLEAR; }).sort(function (a, b) { return b.x - a.x; }).map(function (q) { return { id: q.p.id, title: q.p.title, hook: q.p.hook, kind: q.p.kind, x: q.x }; }) };
  }
  /** The winner of a group, or why there is none: {key, over, x: times the runner-up, 0 = not countable} | {same: true} | {wait: true}. */
  function winner(l) {
    var ok = l.filter(function (g) { return g.x != null; });
    if (ok.length < 2) return { wait: true };
    return ok[0].x < ok[1].x * CLEAR ? { same: true } : { key: ok[0].key, over: ok[1].key, x: ok[1].x ? ok[0].x / ok[1].x : 0 };
  }
  return { BANDS: BANDS, band: band, COUNTS: COUNTS, RESULT: RESULT, ENOUGH: ENOUGH, count: count, rate: rate, works: works, winner: winner, NETS: NETS, ORDER: ORDER, STATUS: STATUS, STEPS: STEPS, PILLARS: PILLARS, KINDS: KINDS, TOPICS: TOPICS, MAX_MEDIA: MAX_MEDIA, text: text, tags: tags, length: length, counts: counts, notReady: notReady };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = KONTEN;
