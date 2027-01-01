'use strict';
// XNK Konten: what the AI is asked and how its answers are read (T-3553). Pure: no network, no database, no clock.
// From the owner's first XNK Konten (repo xnk-konten, prompts.js + gaya.js). The writing style itself (voice, words to avoid,
// fixed hashtags) is the owner's text in hq_content_settings, never typed here.

const Rs = require('./konten-riset.js');   // build-worker.js hands it in on the engine
const Fk = require('./konten-fakta.js');   // what the app really does: the proof for a line about the app (T-3659)
const La = require('../konten/layar.js');   // the app's own screens (T-4052)
const Su = require('./konten-suara.js');   // the owner's own words: how every text should sound (T-3950)
const Fo = require('../konten/formula.js');   // the shapes a carousel can have (T-4050)
const LAYOUTS = ['cut', 'photo', 'pic', 'phone', 'title', 'number', 'list', 'vs', 'end'];
// How many lines a kind of slide has, and how long one may be: [fewest, most, letters].
const POINTS = { list: [2, 5, 60], vs: [2, 2, 60], chat: [2, 5, 90], step: [2, 4, 50], pick: [2, 4, 70], study: [0, 3, 40], chart: [2, 5, 50], table: [3, 6, 70], quiz: [3, 3, 50] };
const ALL = LAYOUTS.concat(Object.keys(POINTS).filter(k => LAYOUTS.indexOf(k) < 0));
const PRODUCT = 'Daftar fitur XNK Coach (satu-satunya dasar klaim soal aplikasi, selain Catatan):\n' + Fk.TEXTS.map(x => '- ' + x).join('\n');
// docs/brand/README.md, content pillars and "Bukti, bukan janji": what each pillar is about, and what may be claimed.
const PILLAR = { data: 'The Data: ilmu latihan dan gizi dengan angka dan sumbernya', process: 'The Process: perjalanan klien, naik turunnya apa adanya', start: 'Start Here: untuk pemula, langkah pertama yang sederhana',
  roots: 'The Roots: cerita pribadi coach', built: 'Built by a Coach: di balik pembuatan aplikasi, kenapa sebuah fitur dibuat' };
// Two kinds of post (Phase AQ): who writes to whom. The owner's own writing rules (Setelan) come on top.
const KIND = {
  xnk: 'Jenis: XNK Coach. Pembaca: personal trainer. Tulis seperti satu coach cerita ke coach lain.',
  coach: 'Jenis: Coach. Yang menulis: seorang personal trainer ("aku"). Pembaca: siapa saja yang latihan ("kamu"), bukan coach. Jelaskan ilmunya dengan bahasa sehari-hari. Jangan jualan dan jangan sebut aplikasi, daftar, atau link.',
};
const COACH_STYLE = { suara: '"aku", santai, seperti teman di gym', pembaca: '"kamu"', cta: '', emoji: 'satu', panjang: 'pendek' };   // until the owner saves their own
const FACTS = `Aturan fakta (paling penting):
- Pakai hanya fakta dari Ide, Catatan, Jawaban coach, Riset, dan daftar fitur (kalau ada). Jangan mengarang pengalaman, percakapan, angka, hasil klien, atau testimoni.
- Cerita pribadi ("aku pernah", "dulu aku", "klienku") hanya boleh dari Jawaban coach. Kalau tidak ada Jawaban coach, jangan tulis cerita pribadi sama sekali; tulis situasi umum ("Kalau klien tanya sisa sesi...").
- Klaim kesehatan, gizi, atau hasil latihan hanya dari Riset. Jangan melebihkan: kalau riset bilang "tidak menambah lagi", jangan tulis "percuma" atau "bahaya". Tanpa Riset: jangan sebut manfaat atau bahaya; ubah jadi pertanyaan.
- Fitur aplikasi tidak butuh Riset, tapi hanya boleh dari daftar fitur atau Catatan: jangan menambah kemampuan atau angka lain, dan jangan bilang fitur aplikasi membuat badan berubah.
- Angka dari Riset ditulis cara Indonesia (1.863 orang, 1,6 g). Jangan menulis daftar sumber: sumber ditambah otomatis.
- Jangan menjanjikan hasil ("lebih cepat", "maksimal", "dijamin").
- Kalimat pendek, satu ide. Bukan iklan: hindari "solusi", "kunci", "praktis", "Yuk", "sebagai personal trainer".`;
const URL_END = 'xnkcoach.id/daftar';
const JSON_ONLY = 'Format: JSON saja, tanpa penjelasan.';
const EMOJI = { tanpa: 'Tanpa emoji.', satu: 'Maksimal 1 emoji.', bebas: 'Emoji boleh, secukupnya.' };
const PANJANG = { pendek: 'Caption pendek: 3–5 baris.', sedang: 'Caption sedang: 6–10 baris.', panjang: 'Caption panjang boleh, tetap mudah dibaca.' };

const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const block = (s, n) => String(s == null ? '' : s).replace(/\r\n?/g, '\n').trim().slice(0, n);

// ── Style: fields the owner fills in → the text every step gets ──
const listOf = t => (Array.isArray(t) ? t : String(t || '').split(/[,\n]/)).map(x => clip(x, 60)).filter(Boolean).slice(0, 40);
function cleanStyle(g) {
  g = g && typeof g === 'object' ? g : {};
  return { nama: clip(g.nama, 40).replace(/^(?=[^@\s])/, '@').replace(/\s+/g, ''), suara: clip(g.suara, 200), pembaca: clip(g.pembaca, 100), cta: clip(g.cta, 200), larangan: listOf(g.larangan), hindari: listOf(g.hindari), hashtag: clip(g.hashtag, 300),
    emoji: EMOJI[g.emoji] ? g.emoji : 'satu', panjang: PANJANG[g.panjang] ? g.panjang : 'pendek', catatan: block(g.catatan, 1500), contoh: block(g.contoh, 3000) };
}
function styleText(g) {
  g = g || {};
  const out = [], lar = listOf(g.larangan), hin = listOf(g.hindari);
  if (g.suara) out.push('Suara: ' + g.suara + '.');
  if (g.pembaca) out.push('Pembaca dipanggil: ' + g.pembaca + '.');
  if (g.cta) out.push('CTA: ' + g.cta);
  if (lar.length) out.push('Kata terlarang: ' + lar.map(w => '"' + w + '"').join(', ') + '.');
  if (hin.length) out.push('Hindari: ' + hin.join(', ') + '.');
  if (EMOJI[g.emoji]) out.push(EMOJI[g.emoji]);
  if (PANJANG[g.panjang]) out.push(PANJANG[g.panjang]);
  if (g.hashtag) out.push('Hashtag tetap: ' + g.hashtag);
  if (g.catatan) out.push(String(g.catatan).trim());
  if (g.contoh) out.push('Contoh tulisan:\n' + String(g.contoh).trim());
  return out.join('\n');
}

// ── Prompts ──
const isCoach = p => p.kind === 'coach';
const who = p => (isCoach(p) ? 'seorang personal trainer' : 'XNK Coach');
const sys = (p, job) => ((p.style || '') + (p.voice ? '\n' + p.voice : '') + '\n\n' + job + '\n' + KIND[isCoach(p) ? 'coach' : 'xnk'] + '\n' + FACTS + (isCoach(p) ? service(p) : '\n' + PRODUCT) + '\n' + JSON_ONLY).trim();
/** The dietitian is the owner's own service: only in Coach posts about food, never in an XNK post (T-4056). */
const service = p => (Fk.FOOD.test([p.idea, p.title, p.answers].join(' ')) ? '\nLayanan nyata penulis (boleh disebut paling banyak satu kali kalau pas, sebagai layanan penulis sendiri, bukan jualan):\n' + Fk.GIZI_TEXTS.map(x => '- ' + x).join('\n') : '');
/** Where the post comes from (hq_content.origin): a feature, a good old post, a client's question, one part of a series. */
const from = p => (p.fact ? 'Fitur yang dibahas: ' + p.fact + '\n' : '') + (p.old ? 'Post lama yang berhasil (ambil idenya, tulis ulang semua kalimatnya):\n' + p.old + '\n' : '') + (p.origin === 'tanya' ? 'Idenya pertanyaan dari seorang klien. Jawab pertanyaan itu, jangan sebut siapa yang bertanya.\n' : '') +
  (p.part ? 'Ini bagian ' + p.part.n + ' dari ' + p.part.of + ' sebuah seri. Bahas bagian ini saja.' + (p.part.others.length ? ' Bagian lain: ' + p.part.others.map(x => '"' + x + '"').join(', ') + '.' : '') + '\n' : '');
const picked = p => (p.sources || []).filter(x => x.pick);
const research = p => { const l = picked(p); return l.length ? 'Riset (satu-satunya dasar klaim):\n' + l.map((x, i) => (i + 1) + '. ' + Rs.short(x) + '\n   Intinya: ' + x.answer + '\n   Kutipan: ' + x.quotes.map(q => '"' + q + '"').join(' ')).join('\n') + '\n' : ''; };
const extra = p => from(p) + (PILLAR[p.pillar] ? 'Pilar: ' + PILLAR[p.pillar] + '\n' : '') + (p.notes ? 'Catatan:\n' + p.notes + '\n' : '') + (p.answers ? 'Jawaban coach (cerita nyata):\n' + p.answers + '\n' : '') + research(p) + (p.story ? 'Alur yang sudah disetujui penulis (ikuti urutan dan maksudnya; ini arahan, bukan bukti):\n' + p.story + '\n' : '');
/** Titles are drawn big, on two lines at most: more words than this look bad (docs/konten/README.md, design rules). */
const TITLE_WORDS = 6;
const wordsIn = s => clip(s, 300).split(' ').filter(Boolean).length;
const half = s => /^([^:]{1,16}):\s*(.+)$/.exec(s) || [s, '', s];   // "Mitos: Whey itu wajib"
const slideText = s => s.headline + (s.hand ? ' (' + s.hand + ')' : '') + (s.body ? ': ' + s.body : '') + ((s.points || []).length ? (s.headline ? ': ' : '') + s.points.join('; ') : '');
const slideList = slides => (slides || []).map((s, i) => (i + 1) + '. ' + slideText(s)).join('\n');

/** The idea → words to search papers with. Europe PMC is in English. tried = searches that found almost nothing. */
function searchPrompt(p, tried) {
  return { system: 'Kamu mencari riset untuk konten latihan dan gizi. ' + JSON_ONLY, json: true, maxTokens: 700, prompt: (p.kind === 'xnk' ? 'Post ini tentang XNK Coach, aplikasi untuk personal trainer. Fitur aplikasi, jadwal, booking, tagihan, menyusun program atau mencatat latihan di aplikasi, dan cara kerja coach tidak butuh riset: balas {"searches":[]}. Cari hanya kalau idenya bertanya apa yang terjadi pada tubuh.\n' : '') + 'Judul: ' + (p.title || '-') + '\nIde: ' + (p.idea || p.title) + `

Tulis istilah pencarian bahasa Inggris untuk mencari meta-analisis dan panduan tentang pertanyaan utamanya.
Satu pencarian = 2 atau 3 kelompok. Kelompok = 2–4 istilah yang artinya sama (1–3 kata per istilah). Buat 2 pencarian: yang tepat dan yang lebih umum.
Pakai istilah yang dipakai peneliti di judul riset, bukan terjemahan kata sehari-hari, termasuk sebutan untuk kebalikannya: sarapan sebelum latihan = "fasted training", "fasted exercise", "overnight fast", "pre-exercise meal"; pegal habis latihan = "muscle soreness", "DOMS".
${tried ? 'Pencarian ini hampir tidak menemukan apa-apa, jadi ganti dengan istilah lain yang lebih umum: ' + JSON.stringify(tried) + '\n' : ''}Kalau idenya bukan tentang latihan, gizi, tidur, atau kesehatan, balas {"searches":[]}.
Balas: {"searches":[[["protein intake","dietary protein"],["resistance training","strength training"],["muscle mass","hypertrophy"]],[["protein"],["resistance training"]]]}` };
}
const TOPIC_ASK = '- topic: satu dari otot (latihan beban), protein (protein dan gizi), suplemen, lemak (turun lemak), kardio, pulih (tidur dan pemulihan), cedera (nyeri dan cedera), sehat (penyakit dan kesehatan), melatih (kerja coach: mencatat, mendampingi, mengukur klien), lain.';
/** One paper the owner added by its link: what did it find? */
function readPrompt(x) {
  return { system: 'Kamu membaca abstrak riset dengan teliti dan jujur. ' + JSON_ONLY, json: true, maxTokens: 1500, prompt: x.title + ' (' + x.year + ', ' + Rs.TYPES[x.type] + ')\n' + x.abs.slice(0, 5000) + `

Ringkas hasil utamanya.
- quotes: 1–3 kalimat hasil, disalin PERSIS dari abstrak (bahasa Inggris, jangan diubah satu kata pun).
- studies: jumlah studi yang digabung (0 kalau tidak disebut), studiesQuote: kalimat tempat angka itu, disalin persis.
- answer: satu kalimat bahasa Indonesia sederhana, maksimal 25 kata, isinya sama dengan quotes, tidak dilebihkan.
${TOPIC_ASK}
Balas: {"papers":[{"n":1,"topic":"protein","answer":"...","quotes":["..."],"studies":0,"studiesQuote":""}]}` };
}
function pickPrompt(p, found) {
  return { system: 'Kamu membaca abstrak riset dengan teliti dan jujur. ' + JSON_ONLY, json: true, maxTokens: 2500, prompt: 'Pertanyaan: ' + [p.title, p.idea].filter(Boolean).join('. ') + '\n\n' + found.map((x, i) => '[' + (i + 1) + '] ' + x.title + ' (' + x.year + ', ' + Rs.TYPES[x.type] + ')\n' + (x.abs || x.quotes.join(' ')).slice(0, 2600)).join('\n\n') + `

Pilih paling banyak 3 yang BENAR-BENAR menjawab pertanyaan itu untuk orang dewasa sehat, yang paling kuat dulu. Tidak ada yang cocok: papers kosong.
- quotes: 1–3 kalimat hasil, disalin PERSIS dari abstrak (bahasa Inggris, jangan diubah satu kata pun).
- studies: jumlah studi yang digabung (0 kalau tidak disebut), studiesQuote: kalimat tempat angka itu, disalin persis.
- answer: satu kalimat bahasa Indonesia sederhana, maksimal 25 kata, isinya sama dengan quotes, tidak dilebihkan.
${TOPIC_ASK}
Balas: {"papers":[{"n":1,"topic":"protein","answer":"...","quotes":["..."],"studies":49,"studiesQuote":"..."}]}` };
}
/** One big subject in three posts (T-4059). */
function seriesPrompt(p) {
  return { system: sys(p, 'Kamu membagi satu topik besar jadi 3 carousel yang bersambung untuk ' + who(p) + '.'), json: true, maxTokens: 700, prompt: 'Topik: ' + (p.idea || p.title) + '\n' + research(p) + (p.notes ? 'Catatan:\n' + p.notes + '\n' : '') + `
Bagian 1 membuka masalahnya, bagian 2 menjelaskan, bagian 3 cara memakainya. Tiap bagian harus tetap berguna kalau dibaca sendiri, dan tidak mengulang bagian lain.
- judul: 2–6 kata, bahasa sehari-hari.
- ide: satu kalimat isi bagian itu, maksimal 20 kata, tanpa angka baru.
Balas: {"bagian":[{"judul":"...","ide":"..."},{"judul":"...","ide":"..."},{"judul":"...","ide":"..."}]}` };
}
function parseSeries(text) { const j = parseJson(text), l = (j && Array.isArray(j.bagian) ? j.bagian : []).map(x => ({ title: calm(clip(x && x.judul, 80)), idea: clip(x && x.ide, 300) })).filter(x => x.title && x.idea).slice(0, 3); return l.length === 3 ? { parts: l } : null; }
/** One or two short questions, so a personal story is the owner's own (K10). */
function askPrompt(p) {
  return { system: 'Kamu editor konten seorang personal trainer. ' + JSON_ONLY, json: true, maxTokens: 400, prompt: KIND[isCoach(p) ? 'coach' : 'xnk'] + '\nJudul: ' + (p.title || '-') + '\nIde: ' + (p.idea || p.title) + `

Tulis 2 pertanyaan pendek ke coach itu, supaya post ini punya cerita nyata darinya. Tanya kejadian yang pernah ia alami, bukan pendapat atau ilmu. Maksimal 12 kata, pakai "kamu".
Balas: {"questions":["...","..."]}` };
}

// ── Story and hook before the slides (T-3953, T-3954) ──
/** V5: how a cover may open. A blunt opinion needs something to stand on, a story only comes from the owner. */
const HOOKS = { opini: 'opini jujur yang membalik dugaan orang ("Kardio tiap hari itu boros")', tanya: 'pertanyaan yang memang ditanyakan orang ("Gym 2x seminggu, cukup nggak?")', cerita: 'potongan kejadian nyata dari Jawaban coach ("Klienku nangis di squat rack")' };
const hookStyles = p => ['opini', 'tanya', 'cerita'].filter(k => k === 'tanya' || (k === 'opini' ? picked(p).length > 0 || !isCoach(p) : !!String(p.answers || '').trim()));
/** What already worked for the owner (T-3957): the way it opens may be copied, never the words or the facts. */
const bestText = p => (p.best && p.best.length ? 'Hook penulis yang paling banyak disimpan dan dibagikan (lihat cara membukanya, jangan salin kalimat atau faktanya):\n' + p.best.map(x => '- ' + x).join('\n') + '\n' : '');
/** p.papers = what may be used, p.said = the owner's own interview answers. */
function anglePrompt(p) {
  return { system: sys(p, 'Kamu mencari sudut pandang untuk post ' + who(p) + '.'), json: true, maxTokens: 900, prompt: (p.idea || p.title ? 'Topik: ' + (p.idea || p.title) + '\n' : 'Topik bebas, pilih yang paling sering disalahpahami.\n') +
    (p.papers.length ? 'Riset yang tersedia:\n' + p.papers.map((x, i) => (i + 1) + '. ' + x.answer).join('\n') + '\n' : '') + (p.said.length ? 'Yang pernah penulis katakan:\n' + p.said.map(x => '- ' + x).join('\n') + '\n' : '') + bestText(p) + `
Tulis 3 sudut yang benar-benar berbeda. Setiap sudut membalik satu dugaan orang, bukan tips umum.
- dugaan: yang orang kira, maksimal 10 kata.
- sudut: pendapat penulis, satu kalimat, mulai dengan "Menurutku", maksimal 20 kata.
- riset: nomor Riset yang mendukung sudut itu. 0 kalau sudutnya bukan soal tubuh.
Balas: {"sudut":[{"dugaan":"...","sudut":"Menurutku ...","riset":1}]}` };
}
/** → [{flips, idea, paper}] (paper = id or ''). An angle about the body without a paper is left out. */
function parseAngles(text, p) {
  const j = parseJson(text), l = (j && Array.isArray(j.sudut) ? j.sudut : []).map(x => { const r = p.papers[Math.round(Number(x && x.riset)) - 1]; return { flips: clip(x && x.dugaan, 120), idea: clip(x && x.sudut, 300), paper: r ? r.id : '' }; })
    .filter(x => x.idea && (x.paper || !bodyClaim(x.idea))).slice(0, 3);
  return l.length ? { angles: l } : null;
}
/** Papers worth an angle: about the same words first, else another handful each time. seed = any number. */
function paperHand(list, idea, seed) {
  const w = new Set(Su.flat(idea).split(' ').filter(x => x.length > 3)), mix = s => { let h = seed >>> 0; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
  return list.filter(x => x.strength !== 'lemah').map(x => [Su.flat(x.answer + ' ' + x.topic).split(' ').filter(y => w.has(y)).length, mix(x.id), x]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 12).map(x => x[2]);
}
function storyPrompt(p) {
  const ok = hookStyles(p), th = p.what === 'threads';
  return { system: sys(p, 'Kamu menyusun alur post ' + who(p) + ' sebelum ditulis.'), json: true, maxTokens: 900, prompt: about(p) + '\n' + bestText(p) + `
Tulis dulu alurnya dalam TEPAT 3 kalimat biasa, seperti menjelaskan ke teman:
1. yang orang kira, 2. yang sebenarnya, 3. yang sebaiknya dilakukan.
Kalimat 2 harus menjawab kalimat 1, kalimat 3 harus lahir dari kalimat 2. Satu topik saja. Maksimal 18 kata per kalimat.
Lalu tulis 3 hook ${th ? '(kalimat pertama Threads, maksimal 12 kata)' : '(judul slide 1, 2–6 kata, tidak pernah lebih)'} untuk alur itu, dengan gaya: ${ok.map(k => '"' + k + '" = ' + HOOKS[k]).join('; ')}.
${ok.length === 3 ? 'Satu hook per gaya.' : 'Pakai tiap gaya itu minimal sekali. Jangan pakai gaya lain.'} Hook tidak boleh menjanjikan lebih dari isi alurnya.${p.pattern ? '\nPola yang penulis pilih, dari post lamanya: "' + p.pattern + '". Tiap hook meniru POLANYA saja: cara membuka, susunan dan iramanya. Jangan ulangi topik, klaim, angka atau kata kuncinya.' : ''}
Balas: {"alur":["...","...","..."],"hook":[{"gaya":"tanya","teks":"..."}]}` };
}
/** → {story, hooks: [{style, text}]}. A style that may not be used, a number nobody gave and a hook that is too long are left out. */
function parseStory(text, p) {
  const j = parseJson(text), story = (j && Array.isArray(j.alur) ? j.alur : []).map(x => clip(x, 200).replace(/^\d[.)]\s*/, '')).filter(Boolean).slice(0, 3), ok = hookStyles(p), max = p.what === 'threads' ? 14 : TITLE_WORDS, seen = Object.fromEntries((p.best || []).concat(p.pattern || []).map(x => [Su.flat(x), 1])), own = [p.answers, p.notes, p.idea, p.title].filter(Boolean).join('\n') + (isCoach(p) ? '' : '\n' + PRODUCT);
  const hooks = (j && Array.isArray(j.hook) ? j.hook : []).map(x => ({ style: x && x.gaya, text: calm(clip(x && x.teks, 90)).replace(/^["“]|["”]$/g, '') }))
    .filter(x => x.text && ok.indexOf(x.style) > -1 && wordsIn(x.text) <= max && !seen[Su.flat(x.text)] && (seen[Su.flat(x.text)] = 1) && !Rs.unsupported(x.text, picked(p), own).length).slice(0, 3);
  return story.length === 3 && hooks.length ? { story: story.join('\n'), hooks } : null;
}
/** "Ini pengalamanku" (T-3955): one unproven line becomes what the owner saw, from their own words only. p.text = the line, p.said = what they typed, p.max = most words. */
function minePrompt(p) {
  return { system: sys(p, 'Kamu mengubah SATU kalimat jadi pengalaman penulis sendiri.'), json: true, maxTokens: 300, prompt: 'Kalimat yang belum terbukti: "' + p.text + '"\nYang penulis alami sendiri: "' + p.said + `"
Tulis ulang jadi satu kalimat pengalaman, misalnya "Di klienku, ..." atau "Aku sendiri ...". Maksimal ${p.max} kata.
Hanya dari yang penulis alami. Jangan jadikan aturan umum, jangan tambah angka, hasil atau nama.
Balas: {"kalimat":"..."}` };
}
const EXPERIENCE = /\b(?:aku|ku|gue|gua|saya|klienku|\w+ku)\b/i;
function parseMine(text, p) {
  const j = parseJson(text), t = clip(j && j.kalimat, 300).replace(/^["“]|["”]$/g, '');
  return t && EXPERIENCE.test(t) && wordsIn(t) <= p.max + 4 && !Rs.unsupported(t, [], p.said).length ? { text: t } : null;
}
/** The chosen hook is the cover, word for word. Changes the slide. */
function putHook(s, hook) {
  if (!hook) return;
  s.headline = hook;
  if (s.layout === 'vs' || s.layout === 'list' || s.layout === 'number') { s.layout = 'title'; s.points = []; s.source = ''; }
}

// What the AI has to hand in for the kinds of slide a formula uses.
const SHAPE = {
  cut: 'headline, body = satu kalimat pendek maksimal 12 kata, pic = nama gambar potongan, joke = celetukan 1–4 kata huruf kecil',
  phone: 'headline, screen = nama layar aplikasi, hand = satu kalimat kecil maksimal 5 kata, joke = celetukan 1–4 kata',
  two: 'headline, screen = layar HP coach, screen2 = layar HP klien yang menunjukkan hal yang sama, hand = satu kalimat kecil maksimal 5 kata',
  chat: 'headline, points = 3–5 chat bergantian, tiap baris "Klien: ..." atau "Aku: ...", maksimal 9 kata, bahasa WhatsApp',
  step: 'headline, points = 2–4 anak tangga dari kecil ke besar, tiap baris "angka satuan: artinya" (misal "4 set: mulai nambah"), arti maksimal 4 kata, tanda * di akhir satu baris yang terbaik',
  pick: 'headline, points = 2–4 baris "keadaan pembaca → pilihannya", tiap sisi maksimal 4 kata',
  study: 'headline, body = hasil riset itu dalam satu atau dua kalimat, maksimal 20 kata, paper = nomor Riset',
  chart: 'headline, points = 2–5 baris "nama: angka dan satuan", semua angka dari satu Riset dan satuannya sama, paper = nomor Riset',
  table: 'headline, points = 3–5 baris, sel dipisah " | ", baris pertama judul kolom, jumlah kolom selalu sama (2–4), tiap sel maksimal 3 kata; kolom hasil kali diberi judul "Total"',
  quiz: 'dua slide berurutan. Yang pertama: headline = pertanyaannya, points = tepat 3 pilihan, maksimal 5 kata, tanpa huruf A B C, tanda * di akhir satu pilihan yang benar, body kosong. Yang kedua: headline = jawabannya, body = alasannya dalam satu kalimat maksimal 20 kata, points kosong, paper = nomor Riset',
  list: 'headline, points = 3–5 baris, maksimal 6 kata per baris',
  vs: 'points tepat 2 baris "Nama: isi", maksimal 5 kata setelah titik dua',
  title: 'headline, body = satu kalimat', number: 'headline = satu angka dan satuannya, body menjelaskan angkanya', photo: 'headline, pic = nama foto', pic: 'headline, pic = nama meme atau foto, hand = lucunya', end: 'headline, hand',
};
const shapeKey = x => (x[0] === 'phone' && x[1] === 'e' ? 'two' : x[0]);
/** The part of the prompt that says slide by slide what a formula wants. */
function formulaText(f, p) {
  const kinds = f.slides.map(shapeKey).filter((k, i, l) => l.indexOf(k) === i);
  return 'Bentuk carousel: ' + f.name + '. TEPAT ' + f.slides.length + ' slide, urutan dan layout sudah ditentukan:\n' + f.slides.map((x, i) => (i + 1) + '. layout "' + x[0] + '": ' + x[2]).join('\n') +
    '\nIsi tiap layout:\n' + kinds.map(k => '- ' + (k === 'two' ? 'phone' : k) + ': ' + SHAPE[k] + '.').join('\n') + (kinds.indexOf('chat') > -1 && !p.answers ? '\nChat itu contoh yang umum: jangan pakai nama orang.' : '') + '\n';
}
function carouselPrompt(p) {
  const f = p.formula && p.formula.slides ? p.formula : null;
  const n = f ? f.slides.length : Math.min(Math.max(Number(p.count) || 6, 3), 10), screens = isCoach(p) ? [] : p.screens || [], pics = p.pics || [], foto = pics.filter(x => x.type === 'foto'), meme = pics.filter(x => x.type === 'meme'), cuts = pics.filter(x => x.type === 'lepas');
  const names = l => l.map(x => '"' + x.name + '"' + (x.words ? ' (' + x.words + ')' : '')).join(', ');
  const lay = [cuts.length ? '"cut" (gaya utama coach: judul besar, body = satu kalimat pendek maksimal 12 kata, gambar potongan besar di sebelahnya, joke = celetukan; headline boleh angka saja, misal "4 set")' : '', foto.length ? '"photo" (foto penuh + judul; bagus untuk slide 1)' : '', foto.length + meme.length ? '"pic" (judul di atas, gambar di tengah, hand = lucunya di bawah)' : '', screens.length ? '"phone" (judul + layar HP, hand = satu kalimat kecil, joke = celetukan di samping HP)' : '',
    '"title" (judul + satu kalimat body)', '"number" (headline = satu angka dan satuannya dari Riset, Ide atau Catatan, misal "49 studi"; body menjelaskan angkanya; bukan nomor urut)',
    '"list" (headline + points: 3–4 langkah atau contoh, tiap baris maksimal 4 kata)', '"vs" (dua sisi, tanpa headline; points tepat 2 baris: "Mitos: ..." dan "Fakta: ...", atau "Dulu: ..." dan "Sekarang: ..."; tiap baris maksimal 5 kata setelah titik dua)', '"quiz" (paling banyak satu kuis, selalu ' + SHAPE.quiz + ')', '"end" (penutup)'].filter(Boolean).join(', ');
  return { system: sys(p, 'Kamu menulis carousel Instagram untuk ' + who(p) + '.'), json: true, maxTokens: 3000, prompt: `Ide: ${p.idea}
${extra(p)}${f ? formulaText(f, p) : 'Jumlah slide: ' + n + ' (slide terakhir = penutup).'}
${foto.length ? 'Foto yang ada (nama persis, untuk "photo" atau "pic"): ' + names(foto) + '.\n' : ''}${meme.length ? 'Meme yang ada (nama persis, untuk "pic"; pakai paling banyak 1, hanya kalau lucunya pas): ' + names(meme) + '.\n' : ''}${cuts.length ? 'Gambar potongan yang ada (nama persis, hanya untuk "cut"; pakai "cut" di hampir semua slide, tiap slide gambar yang berbeda, pilih yang ekspresinya pas): ' + names(cuts) + '.\n' : ''}${screens.length ? 'Layar aplikasi yang ada (nama persis, hanya untuk "phone"): ' + screens.map(s => '"' + s.name + '"').join(', ') + '.\n' : ''}
Aturan slide:
- ${f ? (p.hook ? 'Slide 1: headline persis "' + p.hook + '". ' : '') + 'Ikuti tugas tiap slide di atas. Jangan menambah, menghapus, atau menukar slide.' : (p.hook ? 'Slide 1: headline persis "' + p.hook + '". Slide 2' : 'Urutan: slide 1 = pertanyaan yang memang ditanyakan pembaca sendiri ("Gym 2x seminggu, cukup nggak?"), slide 2') + ' = jawabannya membalik dugaan ("Ototmu nggak lihat kalender."), lalu fakta, cara memakainya, dan slide terakhir = kalimat yang diingat ("Hari itu alat. Set itu target.").'} Satu cerita dari awal sampai akhir, satu pesan per slide. Istilah gym tetap bahasa Inggris (set, rep, squat).
- Tiap slide harus menjawab pertanyaan yang muncul dari slide sebelumnya. Dibaca berurutan tanpa gambar, semua slide harus terdengar seperti satu orang yang sedang menjelaskan satu hal. sambung: pertanyaan yang muncul setelah slide ini dan dijawab slide berikutnya (tidak digambar).
- headline: 2–6 kata, tidak pernah lebih. Ditulis sangat besar, jadi pilih kata pendek; detailnya pindah ke body. Tulis seperti orang ngomong, bukan judul makalah, huruf besar hanya di awal: "Makin banyak, makin besar?", "Whey itu wajib?", "Hitung punyamu dulu". Jangan: "Tambahan Berlebih Tidak Berpengaruh", "Fokus Pada Angka Cukup".
${f ? '' : `- Pakai layout yang berbeda-beda: jangan memakai layout yang sama dua kali berurutan (kecuali "cut" dan pasangan "quiz"), dan pakai "list" atau "vs" kalau isinya cocok.
- body: satu atau dua kalimat, maksimal 20 kata, hanya di "cut", "title", dan "number". Boleh kosong.
`}- joke: hanya di "cut" dan "phone": 1–4 kata huruf kecil, isi pikiran si gambar atau pembaca ("segini doang?", "bodo amat", "tolong pulangin aku"). Bukan fakta, bukan penjelasan.
${f ? '' : `- hand: tulisan tangan kecil, maksimal 5 kata, huruf kecil, celetukan yang bikin senyum ("ternyata ada batasnya"). Isi di minimal 2 slide "photo", "pic", "phone", "title", atau "end" yang body-nya kosong.
- layout: ${lay}.
`}- paper: nomor Riset yang dipakai slide itu, 0 kalau tidak ada.
- Sebelum menjawab, baca ulang tiap kalimat keras-keras: setiap kata harus masuk akal untuk topiknya (protein dihitung dalam gram, bukan gelas atau durasi) dan terdengar wajar.
- Slide terakhir${f ? '' : ' wajib ' + (cuts.length ? '"cut" atau "end"' : '"end"')}: ${isCoach(p) ? 'pertanyaan ke pembaca atau ajakan simpan. Bukan jualan.' : 'ajakan coba gratis. URL ditambah otomatis, jangan tulis URL atau "link di bio".'}

Balas: {"title":"judul post 2-5 kata","slides":[{"layout":"title","headline":"...","body":"...","hand":"","joke":"","points":[],"paper":0,"screen":""${f && f.slides.some(x => x[1] === 'e') ? ',"screen2":""' : ''},"pic":"","sambung":"..."}]}` };
}
const about = p => 'Judul: ' + (p.title || '-') + '\nIde: ' + (p.idea || p.title || '-') + '\n' + extra(p);
function captionPrompt(p) {
  return { system: sys(p, 'Kamu menulis caption Instagram dan TikTok untuk ' + who(p) + '.'), json: true, maxTokens: 1900,
    prompt: about(p) + (p.slides && p.slides.length ? 'Isi slide:\n' + slideList(p.slides) + '\n' : '') + '\nTulis caption sesuai aturan gaya. ' + (p.hook && !(p.slides && p.slides.length) ? 'Baris pertama persis: "' + p.hook + '". ' : '') + (isCoach(p) ? 'Akhiri dengan satu pertanyaan ke pembaca.' : 'Akhiri dengan CTA.') + ` Hashtag dipisah, maksimal 5.
- cari: 2–3 frasa (1–4 kata) yang benar-benar diketik orang Indonesia di kolom cari untuk topik ini, misal "latihan perut pemula". Pakai tiap frasa SATU kali di dalam kalimat caption, yang paling penting di dua kalimat pertama, dan kalimatnya tetap wajar. Jangan menumpuk kata kunci.
- pendek: versi pendek dari caption yang sama, 2 kalimat, maksimal 30 kata, tanpa klaim atau angka baru, tanpa hashtag.
Balas: {"caption":"...","pendek":"...","cari":["...","..."],"hashtags":"#satu #dua"}` };
}
function threadsPrompt(p) {
  return { system: sys(p, 'Kamu menulis post Threads untuk ' + who(p) + '.'), json: true, maxTokens: 900,
    prompt: about(p) + (p.caption ? 'Caption Instagram:\n' + p.caption + '\n' : '') + (p.slides && p.slides.length ? 'Isi slide:\n' + slideList(p.slides) + '\n' : '') +
      '\nTulis satu post Threads: maksimal 450 karakter, satu ide, ditulis seperti ngobrol, tanpa hashtag, boleh berakhir dengan pertanyaan.' + (p.hook && p.what === 'threads' ? ' Kalimat pertama persis: "' + p.hook + '".' : '') +
      '\n- pembuka: 2 kalimat pertama lain yang bisa menggantikan kalimat pertamamu, maksimal 14 kata, tanpa klaim baru.\n- balasan: satu balasan pertama dari penulis sendiri yang mengajak orang cerita, maksimal 25 kata, tanpa klaim baru.\nBalas: {"threads":"...","pembuka":["...","..."],"balasan":"..."}' };
}
function slidePrompt(p) {
  const s = p.slides[p.index], cut = s.layout === 'cut', side = cut || s.layout === 'phone', list = s.layout === 'list', vs = s.layout === 'vs', own = SHAPE[s.layout] && ALL.indexOf(s.layout) >= LAYOUTS.length;
  return { system: sys(p, 'Kamu menulis ulang SATU slide carousel ' + who(p) + '.'), json: true, maxTokens: 400,
    prompt: 'Judul post: ' + (p.title || '-') + '\n' + extra(p) + 'Slide:\n' + p.slides.map((x, i) => (i + 1) + '. [' + x.layout + '] ' + slideText(x) + (i === p.index ? '  ← tulis ulang ini' : '')).join('\n') +
      (p.hint ? '\nArahan: ' + p.hint : '') + '\nLayout tetap "' + s.layout + '". ' + (s.layout === 'quiz' ? (s.look === 'b' ? 'headline = jawabannya, 2–6 kata, body = alasannya maksimal 20 kata' : 'headline = pertanyaannya, 2–6 kata, body kosong') + ', points kosong karena pilihannya tetap' : own ? SHAPE[s.layout] + '. headline 2–6 kata' : vs ? (s.headline ? 'headline 1–3 kata' : 'headline kosong') + ', points tepat 2 baris seperti sekarang ("Mitos: ...", "Fakta: ..."), maksimal 5 kata setelah titik dua' : 'headline 2–6 kata, ' + (list ? 'points 3–4 baris, maksimal 4 kata per baris' : cut ? 'body maksimal 12 kata, hand kosong' : 'body maksimal 20 kata, hand maksimal 5 kata; ' + (s.body ? 'hand kosong' : 'body kosong')) + (side ? ', joke 1–4 kata huruf kecil' : '')) + '. Beda dari versi sekarang, cocok dengan slide di sekitarnya.\nBalas: {"headline":"...","body":"...","hand":"...","joke":"...","points":[]}' };
}
/** The big texts that are too long: [{i: slide, k: point (-1 = headline), text}]. */
function longTitles(slides) {
  const out = [];
  (slides || []).forEach((s, i) => {
    if (wordsIn(s.headline) > TITLE_WORDS) out.push({ i, k: -1, text: s.headline });
    if (s.layout === 'vs') s.points.forEach((x, k) => { const h = half(x); if (wordsIn(h[2]) > TITLE_WORDS) out.push({ i, k, text: h[2] }); });
  });
  return out;
}
function shortPrompt(p, long) {
  return { system: sys(p, 'Kamu memendekkan judul slide carousel ' + who(p) + '.'), json: true, maxTokens: 500,
    prompt: 'Pendekkan tiap judul ini jadi 2–6 kata, tidak pernah lebih. Artinya tetap, angkanya tetap, bahasanya tetap wajar.\n' + long.map((x, n) => (n + 1) + '. ' + x.text).join('\n') + '\nBalas: {"titles":["...","..."]}' };
}
/** Puts the shorter titles in place; one that is still too long keeps the old text. Changes slides. */
function shorten(slides, long, titles) {
  long.forEach((x, n) => {
    const t = calm(clip(titles[n], 90)); if (!t || wordsIn(t) > TITLE_WORDS) return;
    if (x.k < 0) slides[x.i].headline = t; else { const h = half(slides[x.i].points[x.k]); slides[x.i].points[x.k] = h[1] ? h[1] + ': ' + t : t; }
  });
  return slides;
}
/** The editor: every line judged on its own, with its proof copied from the paper. konten.js asks, judge() checks the proof. */
function editPrompt(p, texts, slides) {
  const l = picked(p);
  return { system: 'Kamu pemeriksa fakta dan editor bahasa Indonesia yang teliti. ' + JSON_ONLY, json: true, maxTokens: 3000, prompt: `Topik: ${p.title || p.idea}
${l.length ? 'Kutipan riset:\n' + l.map(x => x.quotes.map(q => '- ' + q).join('\n')).join('\n') : 'Riset: tidak ada.'}
${isCoach(p) ? '' : PRODUCT + '\n'}${isCoach(p) || !p.notes ? '' : 'Catatan:\n' + p.notes + '\n'}${p.answers ? 'Cerita nyata dari coach:\n' + p.answers + '\n' : ''}
Baris:
${texts.map((t, i) => (i + 1) + '. ' + t).join('\n')}

Nilai SEMUA baris, satu per satu:
- klaim: true kalau baris itu menyatakan sesuatu soal tubuh, otot, latihan, makanan, atau kesehatan sebagai fakta (juga akibat dan alasan, misal "sisanya jadi lemak"). Pertanyaan, ajakan, langkah menghitung, cerita, dan baris "Mitos: …" (memang dibantah): false.${isCoach(p) ? '' : `
- soal: "tubuh" untuk klaim di atas. "aplikasi" kalau baris itu menyatakan apa yang bisa dilakukan aplikasi XNK, angkanya, paketnya, atau harganya: klaim juga true. Selain itu "".`}
- bukti: untuk klaim, salin persis 4–12 kata dari Kutipan riset yang mengatakan hal YANG SAMA. Tidak ada yang mengatakannya: "".${isCoach(p) ? '' : ' Untuk soal "aplikasi": salin 3–12 kata dari Daftar fitur atau Catatan, bukan dari riset.'}
- janggal: true kalau ada kata yang salah pasang atau kalimatnya tidak wajar.
- ganti: hanya kalau klaim tanpa bukti atau janggal: tulis ulang barisnya, sama pendeknya, tanpa klaim baru, bahasa sehari-hari, tetap nyambung dengan baris sebelum dan sesudahnya.${p.habit ? ' ' + p.habit : ''} Selain itu "".
${slides ? `Lalu baca slide ini berurutan, seperti pembaca yang menggeser:
${slideList(slides)}
- lompat: nomor SATU slide (2 sampai ${slides.length - 1}) yang paling tidak nyambung dengan slide sebelumnya atau pindah topik, kenapa: alasannya maksimal 12 kata. Semua nyambung: 0.
` : ''}Balas: {"baris":[{"n":1,"klaim":false,${isCoach(p) ? '' : '"soal":"",'}"bukti":"","janggal":false,"ganti":""}]${slides ? ',"lompat":0,"kenapa":""' : ''}}` };
}
function parseEdit(text) { const j = parseJson(text), l = Array.isArray(j) ? j : j && j.baris; return Array.isArray(l) && l.length ? Object.assign(l, { jump: Math.round(Number(j.lompat)) || 0, why: clip(j.kenapa, 120) }) : null; }
/** Which of these papers holds the proof the editor copied for this line: the paper, or null. */
const provenBy = (p, text, answers) => picked(p).filter(x => { const a = (answers || [])[0]; return a && a.klaim === true && String(a.bukti || '').trim() && !judge(Object.assign({}, p, { kind: 'coach', sources: [x] }), [text], answers)[0].bad; })[0] || null;
/**
 * The editor's answers per line, checked: [{ bad: no proof, app: it is about the app, to: the better line or '' }]. A myth is there to be denied, so it needs no proof.
 * Body: words of a chosen paper. App: words of the feature list or the owner's notes, and every number in them. The AI can't call a body claim an app line: bodyClaim() has the last word.
 */
function judge(p, texts, answers) {
  const quotes = picked(p).reduce((l, x) => l.concat(x.quotes), []), said = isCoach(p) ? [] : Fk.TEXTS.concat([p.notes, p.answers].filter(Boolean));
  return texts.map((t, i) => {
    const a = (answers || []).filter(x => x && Math.round(Number(x.n)) === i + 1)[0] || {}, app = !isCoach(p) && a.soal === 'aplikasi' && !bodyClaim(t);
    const bad = a.klaim === true && !/^\s*mitos\b/i.test(t) && !(app ? said.some(q => Rs.holds(q, a.bukti)) && !Rs.unsupported(t, [], said.join('\n')).length : quotes.some(q => Rs.holds(q, a.bukti))), to = clip(a.ganti, 300);
    return Object.assign({ bad, to: (bad || a.janggal === true) && to && to !== t && to.length <= Math.max(60, t.length * 1.8) ? to : '' }, app ? { app } : null);
  });
}
// A chat is a scene, and the figures of these slides were checked against the paper when the answer was read.
// The options of a quiz are guesses: what is true stands in the answer's title and sentence, and those are judged.
const UNJUDGED = { chat: 1, study: 1, table: 1, chart: 1, quiz: 1 };
/** The texts of a carousel that can be judged and replaced one by one. */
function slideLines(slides) {
  const out = [];
  slides.forEach((s, i) => {
    if (s.headline && s.layout !== 'number') out.push({ i, f: 'headline', text: s.headline });
    if (s.body) out.push({ i, f: 'body', text: s.body });
    if (!UNJUDGED[s.layout]) (s.points || []).forEach((x, k) => out.push({ i, f: k, text: x, lay: s.layout }));
  });
  return out;
}
const noProof = (text, r) => '"' + text + '" ' + (r.app ? 'belum ada di daftar fitur. Kalau benar, tulis di Catatan' : 'tidak ada di riset yang dipilih');
/** A better line, cut to what the drawing allows; '' = it does not fit. */
function fitLine(l, to) {
  if (to && l.lay === 'pick') { const a = l.text.split('→')[0].trim(), b = to.split('→'); to = clip(a + ' → ' + (b[1] || b[0]).trim(), 70); return wordsIn(to.split('→')[1]) > TITLE_WORDS ? '' : to; }
  if (to && l.lay === 'step' && /\*/.test(l.text) && !/\*/.test(to)) to += '*';
  if (to && l.f === 'headline') to = calm(clip(to, 90)); else if (to && l.f !== 'body') { const side = half(l.text)[1]; to = clip(side && !half(to)[1] ? side + ': ' + to : to, 60); if (side && half(to)[1] !== side) to = ''; }
  return to && l.f !== 'body' && wordsIn(half(to)[2]) > TITLE_WORDS ? '' : to;
}
/**
 * A clumsy line is replaced by the better one. A claim without proof stays as it is and is marked (V4, T-3955): the owner decides.
 * → marks [{i: slide, f: 'headline' | 'body' | point, text, safe, app}]. Changes slides. hook = slide 1 is the owner's choice: never changed.
 */
function editSlides(slides, lines, found, hook) {
  const marks = [];
  lines.forEach((l, n) => {
    const s = slides[l.i], r = found[n], to = fitLine(l, r.to);
    if (r.bad) marks.push({ i: l.i, f: l.f, text: l.text, safe: to, app: !!r.app });
    else if (to && !(hook && l.i === 0 && l.f === 'headline')) { if (typeof l.f === 'number') s.points[l.f] = to; else s[l.f] = to; }
  });
  return marks;
}
/** The marks go with their slide (design.cek), with the words the slide has now. Changes slides. */
function putMarks(slides, marks) {
  marks.forEach(m => { const s = slides[m.i], text = typeof m.f === 'number' ? s.points[m.f] : s[m.f]; if (text) (s.cek = s.cek || []).push({ f: m.f === 'headline' ? 'title' : m.f === 'body' ? 'body' : 'points', text, safe: m.safe, app: m.app }); });
  return slides;
}
/** Sentences of a caption or a Threads post, and the same text with the better ones in place. */
const sentences = t => (String(t || '').match(/[^\n.!?]+(?:[.!?](?=\S)[^\n.!?]*)*[.!?]*/g) || []).map(x => x.trim()).filter(x => x.length > 12).slice(0, 20);
function editText(text, lines, found) {
  const marks = [];
  lines.forEach((l, n) => { if (found[n].bad) marks.push({ text: l, safe: found[n].to || '', app: !!found[n].app }); else if (found[n].to) text = text.split(l).join(found[n].to); });
  return { text, marks };
}
/** Lines the owner wrote that have no proof, named but never changed. */
const unproven = (texts, found) => texts.map((t, i) => (found[i].bad ? noProof(clip(t, 90), found[i]) : '')).filter(Boolean).slice(0, 5);
function stylePrompt(p) {
  return { system: 'Kamu editor gaya tulisan XNK. Periksa teks terhadap aturan ini:\n' + (p.style || '(belum ada aturan)') + '\n' + JSON_ONLY, json: true, maxTokens: 500,
    prompt: 'Slide:\n' + (slideList(p.slides) || '-') + '\n\nCaption:\n' + (p.caption || '-') + '\n\nThreads:\n' + (p.threads || '-') +
      '\n\nCari yang melanggar aturan, klaim soal tubuh atau kesehatan tanpa sumber, cerita atau angka yang terdengar dikarang, atau kalimat yang kaku, hype, dan seperti iklan. Maksimal 3 catatan pendek.' + (isCoach(p) ? '' : ' Fitur dan angka aplikasi XNK sudah dicek terpisah dan tidak butuh sumber: jangan dicatat.') + '\nBalas: {"ok":true/false,"issues":["..."]}' };
}

// ── Answers ──
/** The first JSON object or array inside an AI answer (code fences, chatter around it). */
function parseJson(text) {
  const t = String(text || '').replace(/```(?:json)?/gi, '');
  for (const [a, b] of [['{', '}'], ['[', ']']]) {
    const i = t.indexOf(a), j = t.lastIndexOf(b);
    if (i >= 0 && j > i) { try { return JSON.parse(t.slice(i, j + 1)); } catch (e) { /* try the other shape */ } }
  }
  return null;
}
/** → { title, slides: [{layout, headline, hand, body, screen, pic, source}] } (screen, pic = gallery ids or '') or null when unusable. o = {pics, sources}. */
function parseCarousel(text, screens, o) {
  const j = parseJson(text), raw = Array.isArray(j) ? j : j && j.slides, pics = (o && o.pics) || [], src = ((o && o.sources) || []).filter(x => x.pick);
  screens = screens || [];
  const f = o && o.formula && o.formula.slides ? o.formula : null;
  if (f) { const l = Array.isArray(raw) ? raw.filter(x => x && typeof x === 'object').slice(0, f.slides.length) : []; return l.length < f.slides.length ? null : { title: clip(j && j.title, 60), slides: quizOnce(formed(l, f, screens, pics, src, o)) }; }
  const list = Array.isArray(raw) ? raw.slice(0, 10).filter(x => x && (clip(x.headline, 90) || (x.layout === 'vs' && pointsOf(x, 2).length === 2))) : [];
  if (list.length < 2) return null;
  const find = (all, name) => { const n = clip(name, 200).toLowerCase(); return (n && all.filter(s => String(s.name).toLowerCase() === n)[0]) || null; };
  const slides = list.map((x, i) => {
    const last = i === list.length - 1, screen = find(screens, x.screen), pic = find(pics, x.pic), paper = src[Math.round(Number(x.paper)) - 1];
    let layout = last ? (x.layout === 'cut' ? 'cut' : 'end') : x.layout === 'quiz' ? 'quiz' : LAYOUTS.indexOf(x.layout) === -1 || x.layout === 'end' ? 'title' : x.layout;
    if (layout === 'phone' && !screens.length) layout = 'title';
    if (layout === 'cut' && !(pic && pic.type === 'lepas')) layout = last ? 'end' : pic ? 'pic' : 'title';   // no cut-out by that name
    else if (layout !== 'cut' && pic && pic.type === 'lepas') layout = last ? 'end' : layout === 'photo' || layout === 'pic' ? 'cut' : layout;
    if (layout === 'photo' && !(pic && pic.type === 'foto')) layout = pic ? 'pic' : 'title';   // a meme never fills the whole slide
    if (layout === 'pic' && !pic) layout = 'title';
    if (layout === 'number' && (!/\d/.test(clip(x.headline, 90)) || /^\s*\d+[.)]\s/.test(x.headline) || clip(x.headline, 90).length > 16)) layout = 'title'; // no number, a list number ("1. ...") or a whole sentence
    const points = layout === 'list' ? pointsOf(x, 4) : layout === 'vs' ? pointsOf(x, 2) : layout === 'quiz' ? linesOf('quiz', x, src) : [];
    if ((layout === 'list' && points.length < 2) || (layout === 'vs' && points.length < 2)) { layout = 'title'; points.length = 0; }
    const headline = layout === 'vs' ? '' : calm(clip(x.headline, 90)) || clip(pointsOf(x, 1)[0], 90), plainHand = layout === 'list' || layout === 'vs';
    let body = layout === 'title' || layout === 'number' || layout === 'quiz' ? clip(x.body, 180) : layout === 'cut' ? clip(x.body, 110) || clip(x.hand, 40) : '';
    if (last && layout === 'cut' && o && o.kind !== 'coach') body = clip(clip(body.replace(/\S*xnkcoach\.id\S*/gi, ''), 80) + ' ' + URL_END, 110);   // an XNK post always closes with the address
    return { layout, headline, hand: body || plainHand ? '' : clip(x.hand, 40), body, joke: layout === 'cut' || layout === 'phone' ? jokeOf(x) : '', points, screen: layout === 'phone' && screen ? screen.id : '', pic: (layout === 'photo' || layout === 'pic' || layout === 'cut') ? pic.id : '', source: paper && layout !== 'end' && layout !== 'vs' ? Rs.short(paper) : '' };
  });
  return { title: clip(j && j.title, 60), slides: quizOnce(slides) };
}
/** The lines of one slide as its drawing needs them; [] = not usable. src = chosen papers. */
function linesOf(layout, x, src) {
  const [min, max, cl] = POINTS[layout]; let l = pointsOf(x, 8, cl);
  if (layout === 'chat') l = l.filter(t => /^(?:klien|aku|coach)\s*:\s*\S/i.test(t)).map(t => t.replace(/^coach\s*:/i, 'Aku:').replace(/^(klien|aku)\s*:\s*/i, (m, a) => (/^k/i.test(a) ? 'Klien: ' : 'Aku: ')));
  if (layout === 'pick') l = l.map(t => t.replace(/\s*(?:→|->|=>)\s*/, ' → ')).filter(t => /\S → \S/.test(t));
  if (layout === 'step') { let star = false; l = l.filter(t => /^[^:]{1,24}:\s*\S/.test(t)).map(t => { const on = /\*/.test(t) && !star; star = star || on; return t.replace(/\s*\*\s*/g, ' ').trim() + (on ? '*' : ''); }); }
  if (layout === 'quiz') { let star = false; l = l.map(t => { const on = /\*/.test(t) && !star; star = star || on; return t.replace(/\s*\*\s*/g, ' ').replace(/^[A-Ca-c][.):]\s+/, '').trim() + (on ? '*' : ''); }).filter(t => t.replace('*', '')); if (!star) l = []; }   // no right answer: no quiz
  if (layout === 'chart') l = l.filter(t => /^[^:]{1,24}:.*\d/.test(t) && !Rs.unsupported(t, src, '').length);
  if (layout === 'study') l = l.filter(t => /^[\d.,%]+\s*:\s*\S/.test(t) && !Rs.unsupported(t, src, '').length);
  if (layout === 'table') {
    const rows = l.map(t => t.split('|').map(c => c.trim())), n = (rows[0] || []).length, num = c => { const m = String(c).match(/\d+(?:[.,]\d+)?/g); return m && m.length === 1 ? Number(m[0].replace(',', '.')) : NaN; };
    l = n < 2 || n > 4 ? [] : rows.filter(r => r.length === n && r.every(Boolean)).map((r, i) => { if (i && n > 2 && /^total/i.test(rows[0][n - 1])) { const x = Math.round(r.slice(0, -1).map(num).reduce((m, v) => m * v, 1) * 100) / 100; if (x) r[n - 1] = String(x).replace('.', ',') + r[n - 1].replace(/^\D*\d+(?:[.,]\d+)?/, ''); } return r.join(' | '); });   // the sum is ours, never the AI's
  }
  l = l.slice(0, max);
  return l.length >= min ? l : [];
}
/** One quiz in a carousel: a question and, right after it, its answer with the same options. Anything else becomes a plain title. */
function quizOnce(slides) {
  let done = false;
  for (let i = 0; i < slides.length; i++) {
    const a = slides[i], b = slides[i + 1]; if (a.layout !== 'quiz') continue;
    if (!done && b && b.layout === 'quiz' && a.points.length === 3 && a.headline && b.headline) {
      done = true; Object.assign(a, { look: 'a', body: '', hand: '', source: '' }); Object.assign(b, { look: 'b', hand: '', points: a.points.slice() }); i++; continue;
    }
    Object.assign(a, { layout: 'title', look: '', points: [] });
  }
  return slides;
}
/** The answer poured into the slides of a formula: kind and order are fixed, what is missing gets a plainer slide. */
function formed(list, f, screens, pics, src, o) {
  const name = (all, n) => { n = clip(n, 200).toLowerCase(); return (n && all.filter(s => String(s.name).toLowerCase() === n)[0]) || null; }, used = {}, xnk = o.kind !== 'coach';
  const take = (all, x) => { const y = x && !used[x.id] ? x : all.filter(z => !used[z.id])[0] || x; if (y) used[y.id] = 1; return y || null; };
  list.forEach((x, i) => { if (f.slides[i][0] === 'cut') { const c = name(pics, x.pic); if (c && c.type === 'lepas') x.cutId = c; } });
  return list.map((x, i) => {
    let [layout, look] = f.slides[i], screen = null, screen2 = null, pic = null, points = [], body = '', hand = '', joke = '', source = '';
    const last = i === list.length - 1, paper = src[Math.round(Number(x.paper)) - 1];
    if (layout === 'cut') { pic = take(pics.filter(s => s.type === 'lepas'), x.cutId); if (!pic) layout = last ? 'end' : 'title'; }
    if (layout === 'photo' || layout === 'pic') { pic = name(pics, x.pic); if (!pic || pic.type === 'lepas' || (layout === 'photo' && pic.type !== 'foto')) { pic = null; layout = 'title'; } }
    if (layout === 'phone') {
      screen = name(screens, x.screen) || take(screens, null); if (!screen) layout = 'title'; else used[screen.id] = 1;
      if (look === 'e') { screen2 = name(screens, x.screen2); const t = screen && PAIR(screens, screen.id); if (!screen2 || screen2.id === (screen || {}).id) screen2 = t; if (!screen2) look = 'c'; }
      if (look === 'f' && !(screen && screen.spot)) look = 'c';
    }
    if (POINTS[layout] && layout !== 'quiz') { points = linesOf(layout, x, layout === 'study' || layout === 'chart' ? (paper ? [paper] : src) : src); if (points.length < POINTS[layout][0]) { layout = 'title'; points = []; } }
    if (layout === 'quiz') points = linesOf('quiz', x, src);
    if (layout === 'study') {   // how many studies were combined is known: never asked from the AI
      const p = paper || src[0]; if (!p) layout = 'title'; else { source = Rs.short(p); points = (p.studies ? [String(p.studies) + ': studi'] : []).concat(points.filter(t => !/:\s*stud/i.test(t))).slice(0, 3); }
    }
    if (layout === 'number' && !/\d/.test(clip(x.headline, 90))) layout = 'title';
    if (layout !== f.slides[i][0] || layout === 'title') look = '';
    const headline = calm(clip(x.headline, 90)) || (layout === 'vs' ? '' : clip(half(pointsOf(x, 1, 60)[0] || '')[2], 60) || clip(x.body, 60));
    if (layout === 'cut' || layout === 'title' || layout === 'number' || layout === 'study' || layout === 'quiz') body = clip(x.body, layout === 'cut' ? 110 : 180) || (layout === 'cut' ? clip(x.hand, 40) : '');
    if (layout === 'chat') body = xnk && !o.answers ? 'Contoh chat' : '';   // an invented talk is never shown as a real one
    if (layout === 'phone' || layout === 'pic' || layout === 'photo' || layout === 'end' || (layout === 'title' && !body)) hand = clip(x.hand, 40);
    if (layout === 'cut' || layout === 'phone') joke = look === 'e' ? 'kamu | klien' : jokeOf(x);
    if (last && layout === 'cut') {
      if (o.part && o.part.next) body = clip('Lanjut di bagian ' + (o.part.n + 1) + ': ' + o.part.next, 110);
      else if (xnk) body = clip(clip(body.replace(/\S*xnkcoach\.id\S*/gi, ''), 80) + ' ' + URL_END, 110);
    }
    if (!i && o.part && layout === 'cut') joke = 'bagian ' + o.part.n + '/' + o.part.of;
    if (!source && paper && layout !== 'end' && layout !== 'chat' && !(layout === 'vs' && look !== 'c')) source = Rs.short(paper);
    return Object.assign({ layout, look: look || '', headline: layout === 'vs' && look !== 'c' ? '' : headline, hand, body, joke, points, screen: screen && layout === 'phone' ? screen.id : '', pic: pic ? pic.id : '', source }, screen2 && look === 'e' ? { screen2: screen2.id } : null);
  });
}
/** The client's side of a coach screen (konten/layar.js), when it is in the list. */
const PAIR = (screens, id) => { const p = La.PAIRS.filter(x => La.PRE + x[0] === id)[0]; return (p && screens.filter(s => s.id === La.PRE + p[1])[0]) || null; };
/** "Fokus Pada Angka Cukup" → "Fokus pada angka cukup": some AIs write titles the English way. Names in capitals (XNK) stay. */
function calm(s) {
  const w = s.split(' ');
  if (w.length < 3 || !w.every(x => /^[^a-z]/.test(x))) return s;
  return w.map((x, i) => (i && /^\p{Lu}\p{Ll}/u.test(x) && !/[.?!:]$/.test(w[i - 1]) ? x[0].toLowerCase() + x.slice(1) : x)).join(' ').replace(/\bXNK coach\b/g, 'XNK Coach');
}
const jokeOf = x => clip(clip(x.joke, 60).split(' ').slice(0, 6).join(' '), 40);
const pointsOf = (x, n, len) => (Array.isArray(x.points) ? x.points : []).map(t => clip(t, len || 60).replace(/^\d+[.)]\s+/, '')).filter(Boolean).slice(0, n);
/** layout = the kind of the slide that is written again: a list needs its lines, "vs" its two sides, the others a headline. */
function parseSlide(text, layout, o) {
  const j = parseJson(text); o = o || {};
  if (j && layout === 'quiz') { const head = calm(clip(j.headline, 90)); return head ? { headline: head, hand: '', body: o.look === 'b' ? clip(j.body, 180) : '' } : null; }   // the options stand on two slides: they stay
  if (j && ALL.indexOf(layout) >= LAYOUTS.length) {
    const src = (o.sources || []).filter(x => x.pick), l = linesOf(layout, j, src), head = calm(clip(j.headline, 90));
    return !head || (layout !== 'study' && !l.length) || (layout === 'study' && !clip(j.body, 180)) ? null : Object.assign({ headline: head, hand: '', body: layout === 'study' ? clip(j.body, 180) : layout === 'chat' && o.kind !== 'coach' && !o.answers ? 'Contoh chat' : '' }, layout === 'study' ? null : { points: l });   // the figures of a paper stay
  }
  if (layout === 'vs' && o.look === 'c') { const l = j ? pointsOf(j, 2) : []; return l.length === 2 ? { headline: calm(clip(j.headline, 90)), hand: '', body: '', points: l } : null; }
  const headline = j && typeof j.headline === 'string' ? calm(clip(j.headline, 90)) : '', points = j ? pointsOf(j, layout === 'vs' ? 2 : 4) : [];
  if (layout === 'vs') return points.length === 2 ? { headline: '', hand: '', body: '', points } : null;
  if (!headline || (layout === 'list' && points.length < 2)) return null;
  return layout === 'list' ? { headline, hand: '', body: '', points } : { headline, hand: clip(j.body, 180) ? '' : clip(j.hand, 40), body: clip(j.body, layout === 'cut' ? 110 : 180), joke: layout === 'cut' || layout === 'phone' ? jokeOf(j) : '', points: layout === 'cut' ? undefined : [] };   // the sums of a cut-out slide are the owner's: they stay
}
function parseTitles(text) { const j = parseJson(text); return j && Array.isArray(j.titles) ? j.titles : null; }
function parseSearch(text) { const j = parseJson(text); return j && Array.isArray(j.searches) ? j.searches.filter(Array.isArray).slice(0, 2) : null; }
/** The list, also when the AI leaves "papers" out: a bare list, or one paper by itself. */
function parsePick(text) { const j = parseJson(text), l = Array.isArray(j) ? j : j && (Array.isArray(j.papers) ? j.papers : j.quotes ? [j] : null); return l ? l.slice(0, 5) : null; }
function parseAsk(text) { const j = parseJson(text), l = j && Array.isArray(j.questions) ? j.questions.map(x => clip(x, 120)).filter(Boolean).slice(0, 2) : []; return l.length ? { questions: l } : null; }
/** Hashtags in their own field, 5 at most (Instagram); tags the AI left at the end of the caption move there too. */
function parseCaption(text) {
  const j = parseJson(text);
  let caption = j && typeof j.caption === 'string' ? block(j.caption, 6000) : '', tags = String((j && (Array.isArray(j.hashtags) ? j.hashtags.join(' ') : j.hashtags)) || '');
  const end = /(?:^|\n|\s)((?:#[\p{L}\p{N}_]+[\s,]*)+)$/u.exec(caption);
  if (end) { caption = caption.slice(0, end.index).trim(); tags = tags.trim() || end[1]; }
  if (!caption) return null;
  const seen = {};
  const list = (tags.match(/#?[\p{L}\p{N}_]+/gu) || []).map(t => '#' + t.replace(/^#/, '')).filter(t => { const k = t.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
  // The short version and the search words are extras: without them (an older answer) the caption is the same as before.
  const short = block(j.pendek, 600).replace(/(?:\s*#[\p{L}\p{N}_]+)+$/u, '').trim(), flat = ' ' + Su.flat(caption) + ' ', cari = (Array.isArray(j.cari) ? j.cari : []).map(x => clip(x, 40).toLowerCase()).filter((x, i, l) => x && flat.indexOf(' ' + Su.flat(x) + ' ') > -1 && l.indexOf(x) === i).slice(0, 3);
  return Object.assign({ caption, hashtags: list.slice(0, 5).join(' ') }, short && wordsIn(short) <= 45 && short.length < caption.length ? { short } : null, cari.length ? { cari } : null);
}
/** → {threads, alts?: other first sentences, reply?} */
function parseThreads(text) {
  const j = parseJson(text), t = j && typeof j.threads === 'string' ? block(j.threads, 2000) : ''; if (!t) return null;
  const out = { threads: t }, alts = (Array.isArray(j.pembuka) ? j.pembuka : []).map(x => clip(x, 140)).filter(x => x && t.indexOf(x) === -1).slice(0, 2), reply = clip(j.balasan, 300);
  if (alts.length) out.alts = alts; if (reply) out.reply = reply;
  return out;
}
function parseStyle(text) {
  const j = parseJson(text);
  if (!j || typeof j !== 'object') return null;
  return { issues: (Array.isArray(j.issues) ? j.issues : []).map(x => clip(x, 140)).filter(Boolean).slice(0, 3) };
}

// ── Style check without AI: what breaks the owner's rules, in words for the screen ([] = fine) ──
const PROMO = /\bRp\.?\s?\d|\b\d+\s?(?:rb|ribu|k)\b|\bdiskon\b|\bpromo\b|\bharga spesial\b/i;
const COUNTDOWN = /hitung mundur|tinggal \d+ (?:hari|jam)|hari terakhir|sisa \d+ (?:slot|kursi)|\bsegera\b/i;
// A benefit or harm of food or training (docs/brand/README.md: "Klaim kesehatan selalu dengan sumber").
const TOPIC = /\b(?:sarapan|makan|nutrisi|gizi|protein|kalori|karbo\w*|lemak|tidur|cardio|kardio|latihan|olahraga|gym|otot|suplemen|kreatin|puasa)\b/i;
const CLAIM = /\b(?:penting|bikin|menyebabkan|mencegah|cegah|meningkatkan|menurunkan|mempercepat|membakar|bakar|terbukti|performa|lemes|lemas|cedera|sembuh|kunci)\b/i;
// A line about the app: it names a part of the app and doesn't say that a body changes ("Bikin program latihan klien, tinggal salin").
const APP = /\b(?:xnk|aplikasi\w*|fitur\w*|program\w*|jadwal\w*|booking|dicatat|catat\w*|mencatat|grafik\w*|poster\w*|pdf|invoice|kuitansi|tagihan|layar|library|template|rencana makan|notifikasi|pengingat|laporan|panel|salin|video(?:nya)?|gerakan)\b/i;
const BODY = /\b(?:otot\w*|lemak|massa|kekuatan|kuat|badan|berat|tubuh|tulang|jantung|hormon|metabolisme|kalori|protein|karbo\w*|nutrisi|gizi|suplemen|kreatin|creatine|sarapan|puasa|tidur|cedera|sembuh|performa|stamina|lemes|lemas|pegal|nyeri|sehat|kesehatan|kurus|langsing|hasil(?:nya)?|progres(?:nya)?)\b/i;
const EFFECT = /\b(?:nambah|bertambah|menambah|naik|naikin|menaikkan|turun|nurunin|tumbuh|hilang|gede|gedein|bagus|cepat|cepet|perlu|harus|wajib)\b/i;
const MAKES = /\bbikin(?:in)?\s+(?=(?:program|jadwal|poster|grafik|invoice|kuitansi|tagihan|laporan|template|catatan|rencana|menu|target|kartu)\b)/gi;   // making a thing in the app, not an effect
const bodyClaim = s => { const t = String(s).replace(MAKES, ''); return BODY.test(t) && (CLAIM.test(t) || EFFECT.test(t)); };
const appLine = s => APP.test(s) && !bodyClaim(s);
const lines = t => String(t || '').split(/\n|[.?!]+(?=\s|$)/).map(x => x.trim()).filter(Boolean);   // 1.486 stays one number
const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const STORY = /\b(?:dulu aku|aku (?:dulu|pernah|sempat|sering|biasa)|klien ?ku|klien aku|muridku|pengalamanku|kemarin aku|waktu aku|pas aku)\b/i;
/** What the facts rules forbid and a machine can see: a story nobody told, a number nobody gave. ([] = fine) p = {slides, caption, threads, answers, notes, idea, title, sources, kind}. */
function factCheck(p) {
  const text = (p.slides || []).map(s => [s.headline, s.hand, s.body].concat(s.layout === 'quiz' ? (s.points || []).filter(x => /\*/.test(x)) : UNJUDGED[s.layout] ? [] : s.points || []).filter(Boolean).join('. ')).concat(p.caption || '', p.threads || '').filter(Boolean).join('\n'), out = [];
  longTitles(p.slides).forEach(x => out.push('Judul slide ' + (x.i + 1) + ' lebih dari ' + TITLE_WORDS + ' kata: "' + x.text + '"'));
  const own = [p.answers, p.notes, p.idea, p.title].filter(Boolean).join('\n'), m = !String(p.answers || '').trim() && STORY.exec(text);
  if (m && !STORY.test(own)) out.push('Cerita yang belum kamu tulis: "' + m[0] + '"');
  const src = picked(p), all = lines(text.replace(/^\s*sumber\s*:.*$/gim, '')), rest = all.filter(x => !appLine(x)), say = n => n.slice(0, 4).map(x => String(x).replace('.', ',')).join(', ');
  if (src.length || rest.some(x => TOPIC.test(x) && /\d/.test(x))) {
    let n = Rs.unsupported(rest.join('\n'), src, own);
    if (n.length && !isCoach(p)) { const known = Rs.numbers(PRODUCT, 'id'), body = Rs.numbers(rest.filter(x => TOPIC.test(x) || BODY.test(x)).join('\n'), 'id'); n = n.filter(x => known.indexOf(x) === -1 || body.indexOf(x) !== -1); }   // "Gratis 14 hari" is on the list; "14 set per otot" isn't
    if (n.length) out.push('Angka tanpa sumber: ' + say(n));
  }
  const appNums = Rs.unsupported(all.filter(x => appLine(x) && TOPIC.test(x)).join('\n'), [], own + '\n' + PRODUCT);
  if (appNums.length) out.push('Angka aplikasi yang belum ada di daftar fitur: ' + say(appNums) + '. Kalau benar, tulis di Catatan');
  return out;
}
function styleCheck(style, p) {
  style = style || {}; p = p || {};
  const caption = String(p.caption || ''), all = (p.slides || []).map(s => [s.headline, s.hand, s.body, s.joke, (s.points || []).join('. '), s.source ? '\nSumber: ' + s.source : ''].filter(Boolean).join(' ')).concat(caption, String(p.threads || '')).join('\n'), out = [];
  const hit = listOf(style.larangan).filter(w => new RegExp('(^|[^\\p{L}])' + esc(w) + '($|[^\\p{L}])', 'iu').test(all));
  if (hit.length) out.push('Kata terlarang: ' + hit.map(w => '"' + w + '"').join(', '));
  if (PROMO.test(all)) out.push('Ada harga atau promo'); else if (COUNTDOWN.test(all)) out.push('Ada hitung mundur');
  const hin = listOf(style.hindari).filter(w => !/harga promo|hitung mundur|nama pemilik/i.test(w)).filter(w => new RegExp(esc(w), 'i').test(all));
  if (hin.length) out.push('Dihindari: ' + hin.join(', '));
  if (caption && /\baku\b/i.test(style.suara || '') && !/\b(aku|ku|kita)\b|\w+ku\b/i.test(caption)) out.push('Belum pakai suara "aku"');
  const m = style.cta ? /([a-z0-9-]+\.[a-z]{2,}(?:\/[\w-]+)*)/i.exec(style.cta) : null, cta = style.cta ? (m ? m[1] : style.cta) : isCoach(p) ? '' : URL_END;
  if (caption && caption.toLowerCase().indexOf(cta.toLowerCase()) === -1) out.push('CTA ' + cta + ' belum ada di caption');
  const max = style.emoji === 'tanpa' ? 0 : style.emoji === 'bebas' ? Infinity : 1, n = (all.match(/\p{Extended_Pictographic}/gu) || []).length;
  if (n > max) out.push('Emoji terlalu banyak (' + n + ')');
  if (!/\bsumber\s*:/i.test(all) && !picked(p).length && all.split(/[\n.?!]+/).some(x => TOPIC.test(x) && CLAIM.test(x) && !appLine(x))) out.push('Klaim kesehatan perlu sumber (cari riset dulu)');
  return factCheck(p).concat(out, Su.voiceCheck(p.voices, { caption, threads: p.threads, slides: Su.slideTexts(p.slides) }));
}


// ── Simpler words (T-4064): one slide, the same meaning and numbers, for somebody who just started ──
function easyPrompt(p) {
  const s = p.slides[p.index];
  return { system: sys(p, 'Kamu mengganti istilah sulit di satu slide supaya pemula langsung paham.'), json: true, maxTokens: 500, prompt: 'Judul post: ' + (p.title || '-') + `
Slide ini:
${JSON.stringify({ headline: s.headline, body: s.body, points: s.points })}

Ganti hanya istilah gym atau ilmiah yang tidak dipakai orang di obrolan sehari-hari (misal RIR, hipertrofi, deload, defisit, volume latihan) dengan kata sehari-hari. Kata yang sudah mudah jangan disentuh.
Artinya, angkanya, satuannya dan nama sumbernya tetap sama persis. Jangan tambah isi. headline maksimal 6 kata, body maksimal 20 kata, jumlah points, urutannya dan tanda ":" "|" "→" "*" di dalamnya tetap.
Sudah mudah semua: kembalikan teksnya apa adanya.
Balas: {"headline":"...","body":"...","points":[]}` };
}
const sums = t => Rs.numbers(String(t || ''), 'id').slice().sort().join(' '), signs = t => (String(t).match(/[:|→*]/g) || []).join('');
/** → {headline, body, points}: a field that lost a number, its shape or its size keeps the words it had. */
function parseEasy(text, s) {
  const j = parseJson(text); if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  const fit = (to, was, max) => (to && was && sums(to) === sums(was) && wordsIn(to) <= Math.max(max, wordsIn(was)) ? to : was);
  const old = s.points || [], l = (Array.isArray(j.points) ? j.points : []).map(x => clip(x, 90)), fixed = s.layout === 'vs' || s.layout === 'chat';
  const points = l.length !== old.length ? old : old.map((x, i) => (signs(l[i]) !== signs(x) || (fixed && half(l[i])[1] !== half(x)[1]) ? x : fit(l[i], x, s.layout === 'chat' ? 9 : TITLE_WORDS)));
  return { headline: s.layout === 'number' ? s.headline : fit(calm(clip(j.headline, 90)), s.headline, TITLE_WORDS), body: fit(clip(j.body, 180), s.body, 20), points };
}

// ── The sceptic (T-4070): what people will argue with, answered from the post's own papers ──
function doubtPrompt(p) {
  return { system: sys(p, 'Kamu coach senior yang skeptis dan membaca post orang lain sebelum tayang.'), json: true, maxTokens: 1200, prompt: about(p) + (p.slides.length ? 'Isi slide:\n' + slideList(p.slides) + '\n' : '') + (p.caption ? 'Caption:\n' + p.caption + '\n' : '') + (p.threads ? 'Threads:\n' + p.threads + '\n' : '') + `
Cari 2–3 hal di post ini yang paling mungkin didebat orang di komentar: klaim yang terlalu umum, pengecualian yang tidak disebut, atau angka yang bisa disalahpahami. Jangan cari-cari soal gaya bahasa.
- kalimat: salin kalimat dari post yang dipersoalkan, maksimal 15 kata.
- debat: bantahannya seperti orang menulis komentar, maksimal 20 kata.
- jawab: jawaban penulis, maksimal 35 kata, HANYA dari ${isCoach(p) ? 'Riset' : 'Riset, Daftar fitur dan Catatan'} di atas. Tidak ada dasarnya di situ: "".
- ubah: kalimat pengganti yang lebih aman, sama pendeknya, tanpa klaim atau angka baru.
- riset: nomor Riset yang dipakai di jawab, 0 kalau tidak ada.
Balas: {"kritik":[{"kalimat":"...","debat":"...","jawab":"...","ubah":"...","riset":0}]}` };
}
/** → [{line, doubt, answer, fix, by}]. An answer or a fix with a number that is in no paper is left out. */
function parseDoubt(text, p) {
  const j = parseJson(text), src = picked(p), own = [p.notes, p.answers].filter(Boolean).join('\n') + (isCoach(p) ? '' : '\n' + PRODUCT), mine = slideList(p.slides) + '\n' + (p.caption || '') + '\n' + (p.threads || ''), ok = (t, more) => (t && !Rs.unsupported(t, src, own + (more || '')).length ? t : '');
  const l = (j && Array.isArray(j.kritik) ? j.kritik : []).map(x => { const n = src[Math.round(Number(x && x.riset)) - 1], answer = ok(clip(x && x.jawab, 300)); return { line: clip(x && x.kalimat, 160), doubt: clip(x && x.debat, 200), answer, fix: ok(clip(x && x.ubah, 200), '\n' + mine), by: answer && n ? Rs.short(n) : '' }; }).filter(x => x.doubt).slice(0, 3);
  return l.length ? l : null;
}
module.exports = { easyPrompt, parseEasy, doubtPrompt, parseDoubt, sums, Fo, La, Fk, POINTS, ALL, linesOf, seriesPrompt, parseSeries, HOOKS, minePrompt, parseMine, hookStyles, anglePrompt, parseAngles, paperHand, storyPrompt, parseStory, putHook, provenBy, putMarks, Su, unproven, appLine, bodyClaim, TITLE_WORDS, longTitles, shortPrompt, shorten, parseTitles, editPrompt, parseEdit, judge, slideLines, editSlides, sentences, editText, PILLAR, LAYOUTS, KIND, COACH_STYLE, searchPrompt, pickPrompt, readPrompt, askPrompt, parseSearch, parsePick, parseAsk, factCheck, EMOJI, PANJANG, cleanStyle, styleText, listOf, carouselPrompt, captionPrompt, threadsPrompt, slidePrompt, stylePrompt, parseJson, parseCarousel, parseSlide, parseCaption, parseThreads, parseStyle, styleCheck };
