'use strict';
// XNK Konten: what the AI is asked and how its answers are read (T-3553). Pure: no network, no database, no clock.
// From the owner's first XNK Konten (repo xnk-konten, prompts.js + gaya.js). The writing style itself (voice, words to avoid,
// fixed hashtags) is the owner's text in hq_content_settings, never typed here.

const LAYOUTS = ['phone', 'title', 'number', 'end'];
const PRODUCT = 'XNK Coach: aplikasi untuk personal trainer (jadwal, booking klien tanpa chat, sisa sesi, susun program latihan, catatan latihan, rencana makan, progres klien, poster jam kosong, keuangan, pengingat). Coach baru dapat 14 hari Pro gratis, lalu tetap gratis untuk 3 klien. Daftar di xnkcoach.id/daftar.';
// docs/brand/README.md, content pillars and "Bukti, bukan janji": what each pillar is about, and what may be claimed.
const PILLAR = { data: 'The Data: ilmu latihan dan gizi dengan angka dan sumbernya', process: 'The Process: perjalanan klien, naik turunnya apa adanya', start: 'Start Here: untuk pemula, langkah pertama yang sederhana',
  roots: 'The Roots: cerita pribadi coach', built: 'Built by a Coach: di balik pembuatan aplikasi, kenapa sebuah fitur dibuat' };
const FACTS = `Aturan fakta (paling penting):
- Pakai hanya fakta dari Ide, Catatan, dan daftar fitur XNK Coach di bawah. Jangan mengarang pengalaman, percakapan, angka, hasil klien, atau testimoni. Tanpa cerita di Ide, tulis situasi umum ("Kalau klien tanya sisa sesi...") dan bukan "dulu aku...".
- Klaim kesehatan, gizi, atau hasil latihan hanya boleh kalau sumbernya ada di Ide atau Catatan; tulis "Sumber: ..." di caption. Tanpa sumber: jangan sebut manfaat atau bahaya. Ubah jadi pertanyaan, atau ceritakan cara coach mencatat dan memantaunya.
- Jangan menjanjikan hasil ("lebih cepat", "maksimal", "dijamin").
- Tulis seperti satu coach cerita ke coach lain: kalimat pendek, satu ide. Bukan iklan: hindari "solusi", "kunci", "praktis", "Yuk", "sebagai personal trainer".`;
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
  return { suara: clip(g.suara, 200), pembaca: clip(g.pembaca, 100), cta: clip(g.cta, 200), larangan: listOf(g.larangan), hindari: listOf(g.hindari), hashtag: clip(g.hashtag, 300),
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
const sys = (style, job) => ((style || '') + '\n\n' + job + '\n' + FACTS + '\n' + PRODUCT + '\n' + JSON_ONLY).trim();
const extra = p => (PILLAR[p.pillar] ? 'Pilar: ' + PILLAR[p.pillar] + '\n' : '') + (p.notes ? 'Catatan:\n' + p.notes + '\n' : '');
const slideList = slides => (slides || []).map((s, i) => (i + 1) + '. ' + s.headline + (s.hand ? ' (' + s.hand + ')' : '')).join('\n');

function carouselPrompt(p) {
  const n = Math.min(Math.max(Number(p.count) || 6, 3), 10), screens = p.screens || [];
  return { system: sys(p.style, 'Kamu menulis carousel Instagram untuk XNK Coach.'), json: true, maxTokens: 3000, prompt: `Ide: ${p.idea}
${extra(p)}Jumlah slide: ${n} (slide terakhir = penutup).
${screens.length ? 'Layar aplikasi yang ada (pakai nama persis, hanya untuk layout "phone"): ' + screens.map(s => '"' + s.name + '"').join(', ') + '.' : 'Belum ada layar aplikasi: pakai layout "title" atau "number".'}

Aturan slide:
- Slide 1 = pembuka yang bikin orang berhenti scroll, tanpa klaim yang belum ada sumbernya.
- Tiap slide melanjutkan slide sebelumnya, satu cerita dari awal sampai akhir.
- headline: satu kalimat pendek, maksimal 60 karakter. Boleh huruf besar semua hanya di penutup.
- hand: tulisan tangan kecil di bawah judul, maksimal 5 kata, huruf kecil, boleh kosong.
- layout: "phone" (judul + layar HP), "title" (judul saja), "number" (headline = angka nyata dari Ide atau Catatan, misal "7 chat"; bukan nomor urut), "end" (penutup).
- Slide terakhir wajib layout "end": ajakan coba gratis. URL ditambah otomatis, jangan tulis URL atau "link di bio".

Balas: {"title":"judul post 2-5 kata","slides":[{"layout":"phone","headline":"...","hand":"...","screen":"nama layar atau kosong"}]}` };
}
const about = p => 'Judul: ' + (p.title || '-') + '\nIde: ' + (p.idea || p.title || '-') + '\n' + extra(p);
function captionPrompt(p) {
  return { system: sys(p.style, 'Kamu menulis caption Instagram dan TikTok untuk XNK Coach.'), json: true, maxTokens: 1500,
    prompt: about(p) + (p.slides && p.slides.length ? 'Isi slide:\n' + slideList(p.slides) + '\n' : '') + '\nTulis caption sesuai aturan gaya. Akhiri dengan CTA. Hashtag dipisah, maksimal 5.\nBalas: {"caption":"...","hashtags":"#satu #dua"}' };
}
function threadsPrompt(p) {
  return { system: sys(p.style, 'Kamu menulis post Threads untuk XNK Coach.'), json: true, maxTokens: 900,
    prompt: about(p) + (p.caption ? 'Caption Instagram:\n' + p.caption + '\n' : '') + (p.slides && p.slides.length ? 'Isi slide:\n' + slideList(p.slides) + '\n' : '') +
      '\nTulis satu post Threads: maksimal 450 karakter, satu ide, ditulis seperti ngobrol, tanpa hashtag, boleh berakhir dengan pertanyaan.\nBalas: {"threads":"..."}' };
}
function slidePrompt(p) {
  const s = p.slides[p.index];
  return { system: sys(p.style, 'Kamu menulis ulang SATU slide carousel XNK Coach.'), json: true, maxTokens: 400,
    prompt: 'Judul post: ' + (p.title || '-') + '\nSlide:\n' + p.slides.map((x, i) => (i + 1) + '. [' + x.layout + '] ' + x.headline + (x.hand ? ' (' + x.hand + ')' : '') + (i === p.index ? '  ← tulis ulang ini' : '')).join('\n') +
      (p.hint ? '\nArahan: ' + p.hint : '') + '\nLayout tetap "' + s.layout + '". headline maksimal 60 karakter, hand maksimal 5 kata. Beda dari versi sekarang, cocok dengan slide di sekitarnya.\nBalas: {"headline":"...","hand":"..."}' };
}
function stylePrompt(p) {
  return { system: 'Kamu editor gaya tulisan XNK. Periksa teks terhadap aturan ini:\n' + (p.style || '(belum ada aturan)') + '\n' + JSON_ONLY, json: true, maxTokens: 500,
    prompt: 'Slide:\n' + (slideList(p.slides) || '-') + '\n\nCaption:\n' + (p.caption || '-') + '\n\nThreads:\n' + (p.threads || '-') +
      '\n\nCari yang melanggar aturan, klaim kesehatan tanpa sumber, cerita atau angka yang terdengar dikarang, atau kalimat yang kaku, hype, dan seperti iklan. Maksimal 3 catatan pendek.\nBalas: {"ok":true/false,"issues":["..."]}' };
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
/** → { title, slides: [{layout, headline, hand, screen}] } (screen = gallery id or '') or null when unusable. */
function parseCarousel(text, screens) {
  const j = parseJson(text), raw = Array.isArray(j) ? j : j && j.slides;
  screens = screens || [];
  const list = Array.isArray(raw) ? raw.slice(0, 10).filter(x => x && clip(x.headline, 90)) : [];
  if (list.length < 2) return null;
  const byName = new Map(screens.map(s => [String(s.name).toLowerCase(), s.id]));
  const slides = list.map((x, i) => {
    const last = i === list.length - 1;
    let layout = last ? 'end' : LAYOUTS.indexOf(x.layout) === -1 || x.layout === 'end' ? 'title' : x.layout;
    const screen = byName.get(clip(x.screen, 200).toLowerCase()) || '';
    if (layout === 'phone' && !screens.length) layout = 'title';
    if (layout === 'number' && (!/\d/.test(clip(x.headline, 90)) || /^\s*\d+[.)]\s/.test(x.headline))) layout = 'title'; // no number, or only a list number ("1. ...")
    return { layout, headline: clip(x.headline, 90), hand: clip(x.hand, 40), screen: layout === 'phone' ? screen : '' };
  });
  return { title: clip(j && j.title, 60), slides };
}
function parseSlide(text) {
  const j = parseJson(text), headline = j && typeof j.headline === 'string' ? clip(j.headline, 90) : '';
  return headline ? { headline, hand: clip(j.hand, 40) } : null;
}
/** Hashtags in their own field, 5 at most (Instagram); tags the AI left at the end of the caption move there too. */
function parseCaption(text) {
  const j = parseJson(text);
  let caption = j && typeof j.caption === 'string' ? block(j.caption, 6000) : '', tags = String((j && (Array.isArray(j.hashtags) ? j.hashtags.join(' ') : j.hashtags)) || '');
  const end = /(?:^|\n|\s)((?:#[\p{L}\p{N}_]+[\s,]*)+)$/u.exec(caption);
  if (end) { caption = caption.slice(0, end.index).trim(); tags = tags.trim() || end[1]; }
  if (!caption) return null;
  const seen = {};
  const list = (tags.match(/#?[\p{L}\p{N}_]+/gu) || []).map(t => '#' + t.replace(/^#/, '')).filter(t => { const k = t.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
  return { caption, hashtags: list.slice(0, 5).join(' ') };
}
function parseThreads(text) { const j = parseJson(text), t = j && typeof j.threads === 'string' ? block(j.threads, 2000) : ''; return t ? { threads: t } : null; }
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
const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function styleCheck(style, p) {
  style = style || {}; p = p || {};
  const caption = String(p.caption || ''), all = (p.slides || []).map(s => s.headline + ' ' + (s.hand || '')).concat(caption, String(p.threads || '')).join('\n'), out = [];
  const hit = listOf(style.larangan).filter(w => new RegExp('(^|[^\\p{L}])' + esc(w) + '($|[^\\p{L}])', 'iu').test(all));
  if (hit.length) out.push('Kata terlarang: ' + hit.map(w => '"' + w + '"').join(', '));
  if (PROMO.test(all)) out.push('Ada harga atau promo'); else if (COUNTDOWN.test(all)) out.push('Ada hitung mundur');
  const hin = listOf(style.hindari).filter(w => !/harga promo|hitung mundur|nama pemilik/i.test(w)).filter(w => new RegExp(esc(w), 'i').test(all));
  if (hin.length) out.push('Dihindari: ' + hin.join(', '));
  if (caption && /\baku\b/i.test(style.suara || '') && !/\b(aku|ku|kita)\b|\w+ku\b/i.test(caption)) out.push('Belum pakai suara "aku"');
  const m = style.cta ? /([a-z0-9-]+\.[a-z]{2,}(?:\/[\w-]+)*)/i.exec(style.cta) : null, cta = style.cta ? (m ? m[1] : style.cta) : URL_END;
  if (caption && caption.toLowerCase().indexOf(cta.toLowerCase()) === -1) out.push('CTA ' + cta + ' belum ada di caption');
  const max = style.emoji === 'tanpa' ? 0 : style.emoji === 'bebas' ? Infinity : 1, n = (all.match(/\p{Extended_Pictographic}/gu) || []).length;
  if (n > max) out.push('Emoji terlalu banyak (' + n + ')');
  if (!/\bsumber\s*:/i.test(all) && all.split(/[\n.?!]+/).some(x => TOPIC.test(x) && CLAIM.test(x))) out.push('Klaim kesehatan perlu sumber (tulis "Sumber: ...")');
  return out;
}

module.exports = { PILLAR, LAYOUTS, EMOJI, PANJANG, cleanStyle, styleText, listOf, carouselPrompt, captionPrompt, threadsPrompt, slidePrompt, stylePrompt, parseJson, parseCarousel, parseSlide, parseCaption, parseThreads, parseStyle, styleCheck };
