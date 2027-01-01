/* XNK Konten: the season calendar (T-4068) and turning a post into a tip for the app (T-4075). Plain rules without a screen,
   in front of the page script like formula.js, so tests/konten-rencana.test.js can read them. */
var RENCANA = (function () {
  'use strict';
  // Every date has a source. RMD = RMD_HOLIDAYS in pt-scheduler/src/ReminderTeks.gs, the table the reminders already use (a test
  // keeps them equal). Dates by the Islamic calendar may move a day: about = true. Nothing is worked out here: a year that is
  // not in the table has no season. School holidays differ per province and have no source in this repo, so they are not listed.
  var RMD = 'RMD_HOLIDAYS, ReminderTeks.gs';
  var SEASONS = [
    { key: 'tahunbaru', name: 'Tahun baru', from: '2027-01-01', to: '2027-01-01', src: RMD }, { key: 'tahunbaru', name: 'Tahun baru', from: '2028-01-01', to: '2028-01-01', src: RMD },
    { key: 'tahunbaru', name: 'Tahun baru', from: '2029-01-01', to: '2029-01-01', src: RMD }, { key: 'tahunbaru', name: 'Tahun baru', from: '2030-01-01', to: '2030-01-01', src: RMD },
    { key: 'ramadan', name: 'Ramadan', from: '2027-02-08', to: '2027-03-09', about: true, src: RMD }, { key: 'lebaran', name: 'Lebaran', from: '2027-03-10', to: '2027-03-10', about: true, src: RMD },
    { key: 'ramadan', name: 'Ramadan', from: '2028-01-28', to: '2028-02-26', about: true, src: RMD }, { key: 'lebaran', name: 'Lebaran', from: '2028-02-27', to: '2028-02-27', about: true, src: RMD },
    { key: 'ramadan', name: 'Ramadan', from: '2029-01-16', to: '2029-02-14', about: true, src: RMD }, { key: 'lebaran', name: 'Lebaran', from: '2029-02-15', to: '2029-02-15', about: true, src: RMD },
    { key: 'ramadan', name: 'Ramadan', from: '2030-01-05', to: '2030-02-03', about: true, src: RMD }, { key: 'lebaran', name: 'Lebaran', from: '2030-02-04', to: '2030-02-04', about: true, src: RMD },
  ];
  // What to write about: questions and stories, no claims (those need research first).
  var IDEAS = {
    tahunbaru: [['coach', 'Target tahun baru: kenapa banyak yang berhenti di minggu ketiga?'], ['coach', 'Baru mau mulai latihan tahun ini: minggu pertama ngapain aja?'], ['xnk', 'Coach: rapikan jadwal dan tagihan klien sebelum tahun baru ramai']],
    ramadan: [['coach', 'Puasa tetap latihan: enaknya jam berapa?'], ['coach', 'Sahur dan buka kalau lagi jaga otot: mulai dari mana?'], ['xnk', 'Jam latihan klien berubah selama Ramadan: atur sekali, klien tinggal pilih']],
    lebaran: [['coach', 'Balik latihan setelah libur Lebaran: mulai dari beban berapa?'], ['coach', 'Makan pas Lebaran tanpa merasa bersalah'], ['xnk', 'Klien mudik: tahan paketnya, sesinya nggak hangus']],
  };
  var LEAD = 14;   // days before a season starts
  function add(ymd, n) { return new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  /** The season to write for on a day: from two weeks before until its last day; the one that starts last wins (Lebaran over Ramadan). */
  function now(day) { return SEASONS.filter(function (s) { return day >= add(s.from, -LEAD) && day <= s.to; }).sort(function (a, b) { return a.from < b.from ? 1 : -1; })[0] || null; }
  /** Its ideas that no post was made from yet: [{kind, text, origin}]. used = the origins of all posts. */
  function ideas(s, used) { return IDEAS[s.key].map(function (x, i) { return { kind: x[0], text: x[1], origin: 'musim:' + s.key + '-' + s.from.slice(0, 4) + ':' + (i + 1) }; }).filter(function (x) { return used.indexOf(x.origin) === -1; }); }
  function on(day) { return SEASONS.filter(function (s) { return day >= s.from && day <= s.to; })[0] || null; }
  function inMonth(ym) { return SEASONS.filter(function (s) { return s.from.slice(0, 7) <= ym && s.to.slice(0, 7) >= ym; }); }

  // ── Post → tip ──
  var PRICE = /\brp\.?\s*\d|\b\d[\d.,]*\s*(?:rb|ribu|jt|juta)\b|\b(?:harga|diskon|promo|gratis|bayar)\b/i;
  var INVITE = /\b(?:follow|ikuti (?:aku|akun|saya)|save|simpan (?:dulu|post|ini|biar)|share|bagikan|tag (?:teman|temen|satu)|kirim ke|komen|komentar|dm|inbox|link di bio|bio|geser|swipe|daftar|booking|chat (?:aku|saya|coach|wa)|whatsapp|wa|hubungi|slot|coba (?:sekarang|xnk|aplikasi))\b|https?:\/\/|\b[a-z0-9-]+\.(?:id|com|my\.id)\b|@[a-z0-9_.]+/i;
  var ME = /\b(?:aku|saya|gue|gua|gw|kami)\b|\b(?:klien|murid|member|pengalaman|tim|studio|gym)ku\b/i;
  function sentences(s) { return String(s || '').split(/(?<=[.!?…])\s+/).filter(function (x) { return x.trim(); }); }
  /** {judul, isi, sumber} from a post: without hashtags, invitations, prices and addresses. The source moves to its own field. */
  function tip(p) {
    var cap = String(p.caption || '').replace(/\r/g, ''), src = '', m = /(?:^|\n)\s*sumber\s*:\s*([\s\S]*)$/i.exec(cap);
    if (m) { src = m[1]; cap = cap.slice(0, m.index); }
    var clean = function (x) { return x.replace(/(^|\s)#[^\s#]+/g, '$1').replace(/[ \t]{2,}/g, ' ').trim(); }, bad = function (x) { return PRICE.test(x) || INVITE.test(x); };
    var isi = cap.split('\n').map(function (l) { return sentences(clean(l)).filter(function (x) { return !bad(x); }).join(' '); }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    var heads = [p.hook, p.title].map(function (x) { return clean(String(x || '')); }).filter(function (x) { return x && !bad(x); });
    if (!src) src = (p.sources || []).filter(function (x) { return x.pick; }).map(function (x) { return [x.by, x.year].filter(Boolean).join(' '); }).join('; ');
    src = src.split('\n').map(function (x) { return clean(x.replace(/^\s*[-•\d.)]+\s+/, '')); }).filter(Boolean).join('; ');
    return { judul: (heads[0] || '').slice(0, 80), isi: isi.slice(0, 2000), sumber: src.slice(0, 300) };
  }
  /** Sentences of a tip that speak for the owner ("aku", "saya") or sell something: clients of every coach read it. */
  function personal(d) { return sentences(String(d.judul || '') + '\n' + String(d.isi || '').replace(/\n/g, ' \n')).map(function (x) { return x.trim(); }).filter(function (x) { return ME.test(x) || PRICE.test(x) || INVITE.test(x); }); }
  return { SEASONS: SEASONS, IDEAS: IDEAS, LEAD: LEAD, now: now, ideas: ideas, on: on, inMonth: inMonth, tip: tip, personal: personal };
})();
if (typeof module !== 'undefined') module.exports = RENCANA;
