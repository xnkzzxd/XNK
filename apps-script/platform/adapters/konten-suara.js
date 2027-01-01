'use strict';
// XNK Konten: the owner's own words (T-3950…T-3952, docs/konten/README.md "Kata-kataku"). Pure: no network, no database, no clock.
// A row of hq_content_voice: { id, kind: coach|xnk|both, use, origin, text, before, ask, active }.
//   before = ''  a sample: something the owner wrote or said
//   before = …   a correction: what the AI wrote, and text = what the owner made of it
// Samples teach HOW the owner talks, never WHAT is true: nothing here is proof for a claim (konten-write.js judge / factCheck).
const USES = ['caption', 'threads', 'cerita', 'chat', 'slide'];
const ORIGINS = ['tempel', 'wa', 'wawancara', 'edit'];
const MAX_TEXT = 1500, MAX_SAMPLES = 5, MAX_CHARS = 2500, MAX_PAIRS = 6, MIN_SAMPLES = 5;

/** Everyday words a stiff text lacks. The groups hold the spellings of one word: the owner's usual one is named. */
const CASUAL = [['nggak', 'gak', 'ga', 'enggak', 'ngga', 'engga'], ['udah', 'sudah', 'dah'], ['aja', 'saja'], ['kayak', 'kaya', 'seperti'], ['gimana', 'bagaimana'], ['gitu', 'begitu'], ['gini', 'begini'], ['emang', 'memang'], ['cuma', 'cuman', 'hanya'], ['biar', 'supaya', 'agar'], ['banget', 'bgt', 'sangat'],
  ['sih'], ['kok'], ['dong'], ['kan'], ['deh'], ['tuh'], ['nih'], ['ya'], ['doang'], ['soalnya'], ['makanya'], ['padahal'], ['justru'], ['malah'], ['bikin'], ['jujur'], ['santai'], ['coba']];
const SELF = ['aku', 'gue', 'gua', 'gw', 'saya'], YOU = ['kamu', 'kalian', 'lo', 'lu', 'kak', 'anda'];
/** Turns of phrase that give an AI away in Indonesian. Flagged only when the owner never uses them. */
const AI_WORDS = [['bukan sekadar', /\bbukan sekadar\b/i], ['tidak hanya … tetapi juga', /\b(?:tidak|tak|nggak|bukan) (?:hanya|cuma)\b[^.?!\n]{1,80}\b(?:tetapi|tapi|melainkan) juga\b/i], ['di era', /\bdi era\b/i], ['mari kita', /\bmari kita\b/i], ['perlu diingat', /\b(?:perlu|penting untuk) diingat\b/i],
  ['oleh karena itu', /\boleh karena itu\b/i], ['dengan demikian', /\bdengan demikian\b/i], ['merupakan', /\bmerupakan\b/i], ['perjalanan kebugaran', /\bperjalanan (?:kebugaran|fitness|fitnes)\b/i], ['garis panjang (—)', /\u2014/]];

const words = s => (String(s || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
const COMMON = new Set('yang dan di ke dari itu ini ada untuk dengan atau juga kalau kamu aku saya kita bisa lebih buat sama karena tapi jadi akan pada satu'.split(' '));
const keyWords = s => new Set(words(s).filter(w => w.length > 2 && !COMMON.has(w)));
const flat = s => words(s).join(' ');
const sentences = s => String(s || '').split(/\n+|[.?!]+(?=\s|$)/).map(x => x.trim()).filter(x => words(x).length > 1);
const round = n => Math.round(n * 10) / 10;

/** A text before it is stored: no links, addresses or long numbers. A chat also loses the name after "Kak", "Mas" … */
function clean(text, origin) {
  let s = String(text == null ? '' : text).replace(/\r\n?/g, '\n').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  s = s.replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, '').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '').replace(/\+?\d(?:[\s.\-]?\d){7,}/g, '…');
  if (origin === 'wa') s = s.replace(/@\S+/g, '').replace(/\b([Kk]ak|[Mm]as|[Mm]ba[k]?|[Pp]ak|[Bb]u|[Bb]ang|[Cc]oach)\s+\p{Lu}[\p{L}']+/gu, '$1');
  return s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_TEXT);
}

const live = list => (list || []).filter(x => x.active !== false && !x.gone);
const samples = list => live(list).filter(x => !x.before);

/** How the owner talks, measured. null = too little to say anything. */
function habits(list) {
  const l = samples(list), all = l.map(x => x.text).join('\n'), w = words(all); if (l.length < MIN_SAMPLES || w.length < 60) return null;
  const count = {}; w.forEach(x => { count[x] = (count[x] || 0) + 1; });
  const most = g => g.filter(x => count[x]).sort((a, b) => count[b] - count[a])[0] || '', s = sentences(all), at = Math.max(2, w.length / 400);
  return { samples: l.length, length: round(s.reduce((n, x) => n + words(x).length, 0) / Math.max(1, s.length)), self: most(SELF), you: most(YOU),
    casual: CASUAL.map(g => [most(g), g.reduce((n, x) => n + (count[x] || 0), 0)]).filter(x => x[0] && x[1] >= at).sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]),
    emoji: round((all.match(/\p{Extended_Pictographic}/gu) || []).length / l.length) };
}

// Which samples help which text, best first: a caption learns most from captions, a slide from short talk.
const NEAR = { caption: ['caption', 'cerita', 'threads', 'chat'], threads: ['threads', 'chat', 'cerita', 'caption'], slide: ['threads', 'chat', 'cerita', 'caption'] };
function cut(s, n) { if (s.length <= n) return s; const t = s.slice(0, n), i = Math.max(t.lastIndexOf('\n'), t.lastIndexOf('. '), t.lastIndexOf('? '), t.lastIndexOf('! ')); return t.slice(0, i > n / 2 ? i + 1 : t.lastIndexOf(' ')).trim(); }
function score(x, q, idea, i) {
  const near = NEAR[q.use] || NEAR.caption, r = near.indexOf(x.use), mine = keyWords(x.text + ' ' + (x.ask || ''));
  let same = 0; idea.forEach(w => { if (mine.has(w)) same++; });
  return (r === -1 ? 0 : 4 - r) + (x.kind === q.kind || x.kind === 'both' ? 1.5 : 0) + Math.min(3, same) - i / 1000;   // newest first when equal
}
/** At most 5 samples that fit this text, from more than one source when there is one. list = newest first. q = {kind, use, idea}. */
function pick(list, q) {
  const idea = keyWords(q.idea), l = samples(list).map((x, i) => [score(x, q, idea, i), x]).sort((a, b) => b[0] - a[0]).map(x => x[1]), out = [], n = {};
  let room = MAX_CHARS;
  for (const strict of [true, false]) for (const x of l) {
    if (out.length >= MAX_SAMPLES || out.some(y => y.id === x.id) || (strict && (n[x.origin] || 0) >= 3)) continue;
    const t = cut(x.text, 700); if (t.length > room) continue;
    out.push(Object.assign({}, x, { text: t })); n[x.origin] = (n[x.origin] || 0) + 1; room -= t.length;
  }
  return out;
}
/** What the owner said in the interview, closest to the subject first: where an angle of their own can start. */
function said(list, q) {
  const idea = keyWords((q.title || '') + ' ' + (q.idea || ''));
  return samples(list).filter(x => x.origin === 'wawancara').map((x, i) => [score(x, Object.assign({ use: 'slide' }, q), idea, i), x]).sort((a, b) => b[0] - a[0]).slice(0, 6).map(x => cut(x[1].text, 300).replace(/\s*\n\s*/g, ' '));
}
/** The corrections that fit this text best. */
function pairsFor(list, q) {
  const idea = keyWords(q.idea);
  return live(list).filter(x => x.before).map((x, i) => [score(x, q, idea, i) + (x.use === q.use ? 2 : 0), x]).sort((a, b) => b[0] - a[0]).slice(0, MAX_PAIRS).map(x => x[1]);
}

const quote = s => '"' + s.replace(/\s*\n\s*/g, ' / ') + '"';
function habitText(h) {
  if (!h) return '';
  return 'Kebiasaan penulis: kalimat rata-rata ' + Math.round(h.length) + ' kata' + (h.self ? ', menyebut diri "' + h.self + '"' : '') + (h.casual.length ? ', sering memakai ' + h.casual.map(x => '"' + x + '"').join(', ') : '') + '. Pakai secukupnya, jangan dijejalkan.';
}
const unused = list => { const own = samples(list).map(x => x.text).join('\n'); return AI_WORDS.filter(x => !x[1].test(own)); };
/** What every writing step gets about the owner's voice. */
function voiceText(list, q) {
  const s = pick(list, q), p = pairsFor(list, q), h = habitText(habits(list)), out = [];
  if (h) out.push(h);
  if (s.length) out.push('Tulisan asli penulis. Tiru cara ngomongnya: pilihan kata, panjang kalimat, urutannya. JANGAN ambil fakta, angka, atau ceritanya, dan jangan salin kalimatnya:\n' + s.map((x, i) => '[' + (i + 1) + '] ' + x.text).join('\n'));
  if (p.length) out.push('Penulis pernah membetulkan tulisan AI seperti ini. Belajar dari bedanya, bukan dari isinya:\n' + p.map(x => '- AI: ' + quote(x.before) + ' → penulis: ' + quote(x.text)).join('\n'));
  out.push('Hindari bahasa AI: ' + unused(list).map(x => '"' + x[0] + '"').join(', ') + '.');
  return out.join('\n');
}
/** Without AI: what in a text does not sound like the owner. parts = {caption, threads, slides: [text]} */
function voiceCheck(list, parts) {
  const own = t => String(t || '').replace(/\n*^\s*sumber\s*:[\s\S]*$/im, ''), all = [own(parts.caption), own(parts.threads)].concat(parts.slides || []).join('\n'), out = [], h = habits(list);
  const hit = unused(list).filter(x => x[1].test(all)).map(x => x[0]); if (hit.length) out.push('Terdengar seperti AI: ' + hit.join(', '));
  const s = sentences(own(parts.caption) + '\n' + own(parts.threads)), n = s.length ? s.reduce((a, x) => a + words(x).length, 0) / s.length : 0;
  if (h && s.length > 1 && n > 12 && n > h.length * 1.6) out.push('Kalimatnya lebih panjang dari biasamu: rata-rata ' + Math.round(n) + ' kata, biasanya ' + Math.round(h.length));
  return out;
}

// ── Learning from edits ──
const pieces = t => sentences(String(t || '').replace(/\n*^\s*sumber\s*:[\s\S]*$/im, ''));
function alike(a, b) { const x = new Set(words(a)), y = new Set(words(b)); let n = 0; x.forEach(w => { if (y.has(w)) n++; }); return n / Math.max(1, x.size, y.size); }
/** What the AI wrote next to what the owner kept → [{before, text}]: only lines that were really reworded (not a comma or a capital). */
function changes(ai, own) {
  const had = new Set(ai.map(flat)), kept = new Set(own.map(flat)), gone = ai.filter(x => !kept.has(flat(x))), out = [];
  own.filter(x => !had.has(flat(x))).forEach(x => {
    const best = gone.map(y => [alike(x, y), y]).sort((a, b) => b[0] - a[0])[0];
    if (best && best[0] >= .3) { gone.splice(gone.indexOf(best[1]), 1); out.push({ before: best[1].slice(0, 300), text: x.slice(0, 300) }); }
  });
  return out;
}
const slideTexts = l => (l || []).reduce((a, s) => a.concat(s.headline, s.hand, s.body, s.joke, s.points || []), []).map(x => String(x || '').trim()).filter(x => words(x).length > 1);
/**
 * A finished post → what it teaches: [{use, before, text}]. ai = what the AI wrote for it: caption / threads '' = nothing, the owner typed it all;
 * a part that is missing = not known (an older post, or a helper typed in it), and teaches nothing.
 * A whole text is a sample only when the owner wrote it, or changed at least 4 in 10 of its lines.
 */
function lessons(ai, post) {
  if (!ai) return [];
  const out = [];
  ['caption', 'threads'].forEach(use => {
    const own = pieces(post[use]); if (!own.length || typeof ai[use] !== 'string') return;
    if (ai[use]) { changes(pieces(ai[use]), own).forEach(x => out.push(Object.assign({ use }, x))); const had = new Set(pieces(ai[use]).map(flat)); if (own.filter(x => !had.has(flat(x))).length / own.length < .4) return; }
    const text = clean(String(post[use]).replace(/\n*^\s*sumber\s*:[\s\S]*$/im, '')); if (words(text).length >= 8) out.push({ use, before: '', text });
  });
  if (ai.slides) changes(ai.slides, slideTexts(post.slides)).forEach(x => out.push(Object.assign({ use: 'slide' }, x)));
  return out.slice(0, 20);
}

/** ai_text with one more version of the AI's text. */
function addVersion(ai, part) {
  const o = Object.assign({}, ai);
  ['caption', 'threads'].forEach(k => { if (typeof part[k] === 'string') o[k] = ((o[k] ? o[k] + '\n' : '') + part[k].replace(/\n*^\s*sumber\s*:[\s\S]*$/im, '')).slice(-12000); });
  if (part.slides) o.slides = (o.slides || []).concat(part.slides).slice(-120);
  return o;
}
/** ai_text after a helper's save: a text they typed in themselves is no longer known. */
function keepKnown(ai, old, now) {
  const o = Object.assign({}, ai);
  ['caption', 'threads'].forEach(k => { if (now[k] === old[k] || typeof o[k] !== 'string') return; const had = new Set(pieces(o[k] + '\n' + old[k]).map(flat)); if (pieces(now[k]).some(x => !had.has(flat(x)))) delete o[k]; });
  return o;
}

module.exports = { said, addVersion, keepKnown, USES, ORIGINS, AI_WORDS, MIN_SAMPLES, clean, habits, habitText, pick, pairsFor, voiceText, voiceCheck, changes, slideTexts, lessons, flat };
