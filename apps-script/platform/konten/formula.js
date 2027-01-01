'use strict';
// XNK Konten (T-4050, docs/konten/README.md "Formula"): the shapes a carousel can have, and small rules about ideas.
// Shared by the page (built in front of konten.js) and the server (adapters/konten.js, konten-write.js). Pure: no clock, no network.
//
// slides: [kind of slide, look ('' = konten/slides.js plan() decides), what this slide has to do].
// need:   papers = at least that many chosen, answers = the owner's own story, screens = app screens, pairs = coach + client screen.
var FORMULA = (function () {
  var GROUPS = ['Ilmu', 'Praktik', 'Cerita', 'Aplikasi', 'Punyaku'];
  var CTA = 'Ajakan coba ke satu klien dulu.', ASK = 'Pertanyaan ke pembaca yang gampang dijawab di komentar.';
  var LIST = [
    { key: 'tanya', name: 'Tanya → jawab', group: 'Ilmu', kind: '', sub: 'Pertanyaan, jawabannya, cara pakainya.', need: {}, slides: null },
    { key: 'tangga', name: 'Tangga angka', group: 'Ilmu', kind: 'coach', sub: 'Satu angka naik, pembaca cari posisinya.', need: { papers: 1, numbers: 1 }, words: /berapa|minimal|maksimal|cukup|\bset\b|takaran/i, slides: [
      ['cut', '', 'Pertanyaan soal jumlah. body = kenapa orang salah kira.'], ['step', 'a', 'Angka dari Riset, dari kecil ke besar, dan arti tiap anak tangga.'], ['cut', '', 'headline = angka terbaiknya saja, misal "5–10 set". body = artinya.'], ['table', 'a', 'Cara membagi angka itu dalam seminggu atau sehari. Hitungannya harus benar.'], ['cut', '', ASK]] },
    { key: 'batang', name: 'Banding angka', group: 'Ilmu', kind: 'coach', sub: 'Dua sampai lima angka riset jadi batang.', need: { papers: 1, numbers: 2 }, words: /banding|lebih (?:baik|banyak|besar)|beda|persen|%/i, slides: [
      ['cut', '', 'Dua pilihan yang sering dibandingkan, jadi pertanyaan.'], ['chart', 'a', 'Angka tiap pilihan, semuanya dari satu Riset.'], ['cut', '', 'Arti selisihnya dalam bahasa sehari-hari.'], ['cut', '', ASK]] },
    { key: 'bedah', name: 'Bedah satu riset', group: 'Ilmu', kind: 'coach', sub: 'Satu riset, hasilnya, lalu batasnya.', need: { papers: 1 }, words: /riset|studi|penelitian|ternyata/i, slides: [
      ['cut', '', 'Pertanyaan yang dijawab riset itu.'], ['study', 'a', 'Hasil riset itu.'], ['vs', 'c', 'Dua hal yang dibandingkan riset itu, tiap baris "Nama: hasilnya". headline boleh kosong.'], ['cut', '', 'Batasnya: yang tidak dijawab atau sisi kurang enaknya, hanya dari Riset.'], ['cut', '', 'Kapan dipakai, lalu diserahkan ke pembaca.']] },
    { key: 'mitos', name: 'Mitos beruntun', group: 'Ilmu', kind: 'coach', sub: 'Tiga mitos satu topik, satu per slide.', need: { papers: 1 }, words: /mitos|katanya|padahal|salah kaprah|dikira/i, slides: [
      ['cut', '', 'Angka mitosnya dan topiknya, misal "3 mitos soal protein".'], ['vs', 'a', 'Mitos pertama dan faktanya.'], ['vs', 'b', 'Mitos kedua, beda dari yang pertama.'], ['vs', 'a', 'Mitos ketiga, yang paling sering didengar.'], ['cut', '', 'Tanya pembaca dulu percaya yang mana.']] },
    { key: 'kuis', name: 'Kuis', group: 'Ilmu', kind: 'coach', sub: 'Satu soal, tiga pilihan, geser untuk jawabannya.', need: { papers: 1 }, words: /kuis|tebak|quiz|mana yang|benar atau/i, slides: [
      ['cut', '', 'Ajakan menebak soal topiknya, belum menyebut jawabannya.'], ['quiz', 'a', 'Soalnya, tiga pilihan, satu yang benar menurut Riset.'], ['quiz', 'b', 'Jawabannya dan alasannya, dari Riset.'], ['cut', '', 'Cara memakai jawaban itu minggu ini.'], ['cut', '', ASK]] },
    { key: 'salah', name: 'Salah → benar', group: 'Praktik', kind: 'coach', sub: 'Kebiasaan keliru dan gantinya.', need: { papers: 1 }, words: /salah|keliru|jangan|hindari|kebiasaan|benerin/i, slides: [
      ['cut', '', 'Ada kebiasaan yang bikin hasilnya kurang.'], ['vs', 'c', 'headline = nama kebiasaannya (1–2 kata). points: "Salah: …" dan "Benar: …".'], ['vs', 'c', 'Kebiasaan kedua, bentuk yang sama.'], ['cut', '', 'Mulai dari satu dulu.']] },
    { key: 'simpan', name: 'Checklist simpan', group: 'Praktik', kind: 'coach', sub: 'Satu slide untuk dibuka lagi di gym.', need: {}, words: /checklist|cek|simpan|daftar|langkah|sebelum/i, slides: [
      ['cut', '', 'Pertanyaan: sudah beres atau belum?'], ['list', 'c', '3–5 hal yang bisa dicentang, tiap baris maksimal 6 kata.'], ['cut', '', 'Kurang satu tidak apa, mulai dari yang paling gampang.']] },
    { key: 'kalau', name: 'Kalau → maka', group: 'Praktik', kind: 'coach', sub: 'Pembaca mencari barisnya sendiri.', need: {}, words: /tergantung|pilih|kalau|atau|mana/i, slides: [
      ['cut', '', 'Pertanyaan dengan jawaban "tergantung".'], ['pick', 'a', 'Keadaan pembaca → yang dipilih.'], ['cut', '', 'Tanya pembaca baris yang mana.']] },
    { key: 'cerita', name: 'Cerita nyata', group: 'Cerita', kind: 'coach', sub: 'Kejadianmu sendiri, pelajarannya di akhir.', need: { answers: 1 }, words: /\baku\b|dulu|pernah|cerita|klienku/i, slides: [
      ['cut', '', 'Kejadiannya, langsung ke intinya.'], ['cut', '', 'Yang dulu dilakukan.'], ['cut', '', 'Yang lalu terjadi.'], ['vs', 'c', 'headline kosong. points: "Dulu: …" dan "Sekarang: …".'], ['cut', '', 'Satu pelajaran, lalu pertanyaan ke pembaca.']] },
    { key: 'chat', name: 'Chat', group: 'Cerita', kind: 'xnk', sub: 'Percakapan yang semua coach pernah alami.', need: { screens: 1 }, words: /chat|whatsapp|\bwa\b|tanya|booking|jadwal/i, slides: [
      ['chat', 'a', 'Percakapan coach dan klien soal masalah di Ide.'], ['cut', '', 'Akibatnya buat coach.'], ['phone', 'c', 'Layar yang membereskannya.'], ['cut', '', CTA]] },
    { key: 'langkah', name: 'Langkah demi langkah', group: 'Aplikasi', kind: 'xnk', sub: 'Satu fitur, satu langkah per slide.', need: { screens: 2, glass: 1 }, words: /cara|langkah|program|menit|bikin|susun|atur/i, slides: [
      ['cut', '', 'Pertanyaan: bisa secepat atau semudah itu?'], ['phone', 'f', 'headline "1. …". Tempat mengetuk pertama.'], ['phone', 'c', 'headline "2. …". Yang terjadi sesudahnya.'], ['phone', 'd', 'headline "3. …". Hasilnya, kalau bisa di HP klien.'], ['cut', '', CTA]] },
    { key: 'sehari', name: 'Sehari jadi coach', group: 'Aplikasi', kind: 'xnk', sub: 'Jam demi jam, satu layar per jam.', need: { screens: 3 }, words: /hari|pagi|malam|rutin|capek|waktu/i, slides: [
      ['cut', '', 'Satu hari seorang coach dimulai.'], ['phone', 'c', 'headline mulai dengan jam pagi, misal "06.00 Cek hari ini".'], ['phone', 'd', 'Jam siang, layar lain.'], ['phone', 'c', 'Jam malam, layar lain lagi.'], ['cut', '', CTA]] },
    { key: 'dualayar', name: 'Dua sisi layar', group: 'Aplikasi', kind: 'xnk', sub: 'Yang coach lihat di sebelah yang klien lihat.', need: { pairs: 3 }, words: /klien|lihat|bareng|sama|dua/i, slides: [
      ['cut', '', 'Pertanyaan: klien lihat apa?'], ['phone', 'e', 'Hal pertama yang sama di kedua HP.'], ['phone', 'e', 'Hal kedua, pasangan layar lain.'], ['phone', 'e', 'Hal ketiga, pasangan layar lain.'], ['cut', '', CTA]] },
  ];
  var MISS = { papers: 'Butuh riset.', numbers: 'Risetnya butuh angka.', answers: 'Butuh ceritamu.', screens: 'Butuh layar aplikasi.', glass: 'Butuh layar aplikasi.', pairs: 'Butuh layar aplikasi.' };

  /** All shapes for this kind of post. own = the owner's saved ones: [{key, name, kind, slides}]. */
  function all(kind, own) { return LIST.concat((own || []).map(function (x) { return Object.assign({ group: 'Punyaku', sub: x.slides.length + ' slide, urutan darimu.', need: {} }, x); })).filter(function (x) { return !x.kind || !kind || x.kind === kind; }); }
  function get(key, own) { return all('', own).filter(function (x) { return x.key === key; })[0] || null; }
  /** Why a shape does not fit what there is, in words for the screen; '' = it fits. */
  function lacks(f, have) { var k = Object.keys(f.need || {}).filter(function (x) { return !((have[x] || 0) >= f.need[x]); })[0]; return k ? MISS[k] : ''; }
  /**
   * The shape for a post nobody chose one for. c = {kind, idea, papers, numbers, answers, screens, glass, pairs, used: [keys, newest post first], own}.
   * What fits, then words of the idea, then the one that was not used for the longest time. The same input gives the same answer.
   */
  function choose(c) {
    var used = c.used || [], best = null, top = -1e9;
    all(c.kind, c.own).forEach(function (f, i) {
      if (lacks(f, c)) return;
      var ago = used.indexOf(f.key), n = (f.words && f.words.test(c.idea || '') ? 3 : 0) + (f.need.answers ? 2 : 0) + (ago === -1 ? 5 : Math.min(ago, 5)) - (ago === 0 ? 4 : 0) - i * .01 - (f.slides ? 0 : 3);   // the plain shape is there when nothing else fits
      if (n > top) { top = n; best = f; }
    });
    return best || LIST[0];
  }

  // ── Ideas ──
  var STOP = ' yang dari untuk dengan pada atau juga lebih bisa adalah akan kamu saya aku kita klien coach aplikasi tidak nggak kalau sama satu sudah lagi tiap setiap masih dalam antara seperti karena latihan post ';
  function bag(t) { var m = {}; String(t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).forEach(function (w) { if (w.length > 3 && STOP.indexOf(' ' + w + ' ') === -1) m[w] = 1; }); return Object.keys(m); }
  /** How much two texts are about the same thing: 0 to 1, by the words of the shorter one. */
  function same(a, b) { var x = bag(a), y = bag(b), s = x.length < y.length ? x : y, l = s === x ? y : x; return s.length < 2 ? 0 : s.filter(function (w) { return l.indexOf(w) !== -1; }).length / s.length; }
  var NEAR = 21;   // days
  /** Another post on almost the same subject within three weeks: {post, days} or null. Same paper counts too. Parts of one series belong together. */
  function twin(p, list) {
    if (!p.day) return null;
    var ids = function (x) { return (x.sources || []).filter(function (s) { return s.pick; }).map(function (s) { return s.id; }); }, mine = ids(p), ser = /^seri:([^:]+):/.exec(p.origin || ''), best = null;
    list.forEach(function (x) {
      var d = Math.abs(Date.parse(x.day) - Date.parse(p.day)) / 864e5, s = /^seri:([^:]+):/.exec(x.origin || '');
      if (x.key === p.key || !x.day || x.status === 'ide' || !(d < NEAR) || (ser && s && ser[1] === s[1])) return;
      var o = ids(x), hit = (mine.length > 0 && mine.some(function (i) { return o.indexOf(i) !== -1; })) || same(p.title + ' ' + p.idea, x.title + ' ' + x.idea) >= .6;
      if (hit && (!best || d < best.days)) best = { post: x, days: Math.round(d) };
    });
    return best;
  }
  /** A client's question without who asked it: numbers, handles, links, WhatsApp heads and "nama saya X". The owner still reads it before it goes anywhere. */
  function anon(t) {
    return String(t || '').replace(/\r\n?/g, '\n')
      .replace(/^\s*\[?\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4},?\s+\d{1,2}[.:]\d{2}(?:[.:]\d{2})?\s*(?:[ap]m)?\]?\s*(?:-\s*)?[^:\n]{1,40}:\s*/gim, '')
      .replace(/https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+/gi, '').replace(/(^|[^\w])@[\w.]{2,}/g, '$1')
      .replace(/(?:\+?62|\b0)[\s-]?8(?:[\s-]?\d){7,11}\b/g, '')
      .replace(/[,.]?\s*\b(?:nama(?:ku| saya| aku)?|perkenalkan|kenalin)(?:\s+(?:nama(?:ku| saya| aku)|aku|saya))?(?:\s+adalah)?\s+\p{L}+(?:\s+\p{Lu}\p{L}+)*/giu, '')
      .replace(/\b([Ss]aya|[Aa]ku|[Ii]ni)\s+\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+)*(?=\s*[,.])/gu, '')
      .replace(/^[\s,.]+/gm, '').replace(/[ \t]{2,}/g, ' ').replace(/ +([,.?!])/g, '$1').replace(/\n{2,}/g, '\n').trim();
  }
  /**
   * What was never posted about. papers = the database, facts = [{key, text, screen, since}], posts = [{title, idea, origin, sources, formula, kind, status, caption}], today = 'YYYY-MM-DD'.
   * → {papers: [{id, text, by, formula}], facts: [{key, text, formula, screen, fresh}]}, newest features and strongest papers first.
   */
  function ideas(papers, facts, posts, today, have) {
    var origin = {}, src = {}, txt = posts.map(function (p) { return p.title + ' ' + p.idea + ' ' + (p.caption || ''); });
    posts.forEach(function (p) { if (p.origin) origin[p.origin] = 1; (p.sources || []).forEach(function (s) { if (s.pick) src[s.id] = 1; }); });
    var used = posts.map(function (p) { return p.formula; }).filter(Boolean), next = function (c) { var f = choose(Object.assign({ used: used }, have, c)).key; used = [f].concat(used); return f; };
    var rank = { kuat: 0, sedang: 1 };
    var ps = papers.filter(function (x) { return x.strength in rank && !src[x.id] && !origin['riset:' + x.id] && !txt.some(function (t) { return same(x.answer, t) >= .6; }); });
    // One per subject in turn, the strongest of each first: five protein ideas in a row is not a list of ideas.
    var turn = {}; ps = ps.sort(function (a, b) { return rank[a.strength] - rank[b.strength] || (b.year || 0) - (a.year || 0) || (a.id < b.id ? -1 : 1); }).map(function (x) { turn[x.topic] = (turn[x.topic] || 0) + 1; return [turn[x.topic], x]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
    var fs = facts.filter(function (x) { return !origin['fakta:' + x.key] && !txt.some(function (t) { return same(x.text, t) >= .6; }); }).map(function (x) { return [x.since && (Date.parse(today) - Date.parse(x.since)) / 864e5 <= 45 ? x.since : '', x]; })
      .sort(function (a, b) { return a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0; });
    return { papers: ps.slice(0, 60).map(function (x) { return { id: x.id, text: x.answer, topic: x.topic, by: x.by + ' ' + x.year, formula: next({ kind: 'coach', idea: x.answer, papers: 1, numbers: numbersIn(x.quotes) }) }; }),
      facts: fs.slice(0, 60).map(function (x) { return { key: x[1].key, text: x[1].text, screen: x[1].screen || '', fresh: !!x[0], formula: next({ kind: 'xnk', idea: x[1].text }) }; }) };
  }
  /** Figures a paper's own sentences hold, years and p-values aside. */
  function numbersIn(quotes) { var m = {}; String((quotes || []).join(' ')).replace(/\bp\s*[<=>]\s*[\d.]+/gi, '').replace(/\b(?:19|20)\d\d\b/g, '').replace(/\d+(?:[.,]\d+)?/g, function (x) { m[x] = 1; return x; }); return Object.keys(m).length; }

  return { GROUPS: GROUPS, LIST: LIST, all: all, get: get, lacks: lacks, choose: choose, same: same, twin: twin, anon: anon, ideas: ideas, numbersIn: numbersIn, NEAR: NEAR };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = FORMULA;
