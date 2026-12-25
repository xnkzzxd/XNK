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
  var TOPICS = { otot: 'Otot dan kekuatan', protein: 'Protein dan gizi', suplemen: 'Suplemen', lemak: 'Turun lemak', kardio: 'Kardio dan langkah', pulih: 'Tidur dan pemulihan', cedera: 'Nyeri dan cedera', sehat: 'Kesehatan', lain: 'Lainnya' };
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
  return { NETS: NETS, ORDER: ORDER, STATUS: STATUS, STEPS: STEPS, PILLARS: PILLARS, KINDS: KINDS, TOPICS: TOPICS, MAX_MEDIA: MAX_MEDIA, text: text, tags: tags, length: length, counts: counts, notReady: notReady };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = KONTEN;
