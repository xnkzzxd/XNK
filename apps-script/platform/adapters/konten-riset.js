'use strict';
// XNK Konten: research papers for the AI writer (docs/konten/README.md, T-3651). Pure rules plus one search; the network is passed in.
// The AI only proposes: words to search for, which papers answer the question and the sentences it relies on. This file does
// the search itself, keeps a sentence only when it really is in the abstract, and gives each paper its strength.
// Source: Europe PMC (free, no key). Only the search words leave the server.

const API = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search?';
// ACSM and ISSN position stands are filed as plain "Review", so they are found by title. SRC:MED = PubMed, no preprints.
const STRONG = 'SRC:MED AND (PUB_TYPE:"meta-analysis" OR PUB_TYPE:"systematic-review" OR PUB_TYPE:"practice guideline" OR TITLE:"position stand" OR TITLE:"position statement") NOT PUB_TYPE:"retracted publication"';
const MAX_FOUND = 12, MAX_PICK = 3, ENOUGH = { kuat: 10, sedang: 5 };   // studies in the review; our own scale, shown to the owner as such
const TYPES = { panduan: 'panduan resmi', cochrane: 'tinjauan Cochrane', meta: 'meta-analisis', tinjauan: 'tinjauan sistematis', ulasan: 'ulasan', studi: 'satu studi' };   // the last two only when the owner adds one by its link
const WEAK = /high risk of bias|(?:very )?low[- ](?:certainty|quality)|(?:certainty|quality) of (?:the )?evidence (?:was|is|were|ranged)[^.]{0,30}low|quality was low|confidence[^.]{0,60}\bwas (?:very )?low|\bof low quality|quality of evidence[^.]{0,60}"low"/i;
const FAIR = /moderate[- ](?:certainty|quality)|graded as moderate/i;   // weak in parts, but its main result is moderate
const WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
['twenty', 'thirty', 'forty', 'fifty', 'sixty'].forEach((t, i) => { WORDS[t] = (i + 2) * 10; Object.keys(WORDS).slice(0, 8).concat('one').forEach(w => { WORDS[t + '-' + w] = (i + 2) * 10 + (w === 'one' ? 1 : WORDS[w]); }); });   // Twenty-one studies

const plain = s => String(s == null ? '' : s).replace(/<\/h\d>/gi, ': ').replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const flat = s => plain(s).toLowerCase().replace(/[‐-―−]/g, '-').replace(/[“”"'’‘]/g, '').replace(/·|⋅/g, '.').replace(/\s*([<>=≥≤~])\s*/g, '$1');

/** The AI's words → one search: [["protein intake", "dietary protein"], ["resistance training"]] = (a OR b) AND (c). '' when unusable. */
function queryOf(groups, where) {
  const g = (Array.isArray(groups) ? groups : []).slice(0, 3).map(x => (Array.isArray(x) ? x : [x])
    .map(w => String(w == null ? '' : w).toLowerCase().replace(/[^a-z0-9 -]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(w => w.length > 2 && w.split(' ').length < 6).slice(0, 5)).filter(x => x.length);
  if (!g.length) return '';
  return g.map(x => '(' + x.map(w => (where || 'TITLE_ABS') + ':"' + w + '"').join(' OR ') + ')').join(' AND ') + ' AND ' + STRONG;
}
function typeOf(r) {
  const t = ((r.pubTypeList || {}).pubType || []).map(x => String(x).toLowerCase()), title = String(r.title || '');
  if (t.indexOf('practice guideline') !== -1 || /position (?:stand|statement)/i.test(title)) return 'panduan';
  if (/^(?:the )?cochrane database/i.test(((r.journalInfo || {}).journal || {}).title || '')) return 'cochrane';
  if (t.indexOf('meta-analysis') !== -1 || /meta-?analy/i.test(title)) return 'meta';
  return t.indexOf('systematic-review') !== -1 || t.indexOf('systematic review') !== -1 || /systematic(?:ally)? review/i.test(title) ? 'tinjauan' : t.indexOf('review') !== -1 || t.indexOf('review-article') !== -1 ? 'ulasan' : 'studi';
}
/** One search result → what we keep, or null (no abstract, a protocol, retracted). */
function paper(r) {
  const abs = plain(r.abstractText), title = plain(r.title).replace(/\.$/, ''), j = (r.journalInfo || {}).journal || {}, types = ((r.pubTypeList || {}).pubType || []).join(' ');
  if (abs.length < 200 || !title || /\bprotocol\b/i.test(title) || /^(?:retracted|withdrawn)/i.test(title) || /retract/i.test(types)) return null;
  const doi = /^10\.\S{3,120}$/.test(String(r.doi || '')) ? String(r.doi) : '', pmid = /^\d{1,10}$/.test(String(r.pmid || '')) ? String(r.pmid) : '';
  if (!doi && !pmid) return null;
  const a = String(r.authorString || '').replace(/\.$/, '').split(', ').filter(Boolean);
  const first = (a[0] || '').replace(/ [A-Z]{1,4}$/, '');
  return { id: doi || 'pmid' + pmid, title, by: a.length > 2 ? first + ' dkk.' : a.map(x => x.replace(/ [A-Z]{1,4}$/, '')).join(' & ') || String(j.title || ''), year: Number(r.pubYear) || 0,
    journal: String(j.medlineAbbreviation || j.isoabbreviation || j.title || '').slice(0, 80), type: typeOf(r), url: doi ? 'https://doi.org/' + doi : 'https://pubmed.ncbi.nlm.nih.gov/' + pmid + '/', open: r.isOpenAccess === 'Y', cited: Number(r.citedByCount) || 0, abs };
}
/** Up to MAX_FOUND papers for one or two searches. Each runs twice, best match and most cited, taken in turn: new reviews and
 *  the landmark ones. First come the papers with the first two groups in their title: those are about the question itself. */
async function search(fetchFn, list) {
  const qs = (list || []).map(g => queryOf(g)).filter(Boolean).slice(0, 2);
  const own = queryOf((Array.isArray(list && list[0]) ? list[0] : []).slice(0, 2), 'TITLE');
  const got = await Promise.allSettled((own ? [[own, 'CITED desc']] : []).concat(qs.flatMap(q => [[q, ''], [q, 'CITED desc']])).map(async ([q, sort]) => {
    const r = await fetchFn(API + new URLSearchParams(Object.assign({ query: q, format: 'json', resultType: 'core', pageSize: '10' }, sort ? { sort } : null)), { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return (((await r.json()).resultList || {}).result || []).map(paper).filter(Boolean);
  }));
  const all = got.filter(x => x.status === 'fulfilled').map(x => x.value);   // one slow search doesn't spoil the others
  if (got.length && !all.length) throw new Error('Pencarian riset sedang sibuk. Coba lagi sebentar.');
  const out = [], seen = {};
  for (let i = 0; i < 10 && out.length < MAX_FOUND; i++) for (const l of all) if (l[i] && !seen[l[i].id] && out.length < MAX_FOUND) { seen[l[i].id] = 1; out.push(l[i]); }
  return out;
}

/** Papers by their DOI or PubMed number: any kind, also a single study (the owner chose it). */
async function byId(fetchFn, ids) {
  const q = ids.map(x => (/^\d+$/.test(x) ? '(EXT_ID:' + x + ' AND SRC:MED)' : 'DOI:"' + String(x).replace(/["\\]/g, '') + '"')).join(' OR ');
  const r = await fetchFn(API + new URLSearchParams({ query: q, format: 'json', resultType: 'core', pageSize: '25' }), { signal: AbortSignal.timeout(40000) }).catch(() => null);
  if (!r || !r.ok) throw new Error('Pencarian riset sedang sibuk. Coba lagi sebentar.');
  return (((await r.json()).resultList || {}).result || []).map(paper).filter(Boolean);
}
/** What the owner pasted → a DOI, a PubMed number, or '' (then it is a question). */
function idIn(text) {
  const s = String(text == null ? '' : text).trim(), doi = /\b(10\.\d{4,9}\/[^\s"<>?#]+)/.exec(s), pm = /pubmed(?:\.ncbi\.nlm\.nih\.gov|\/)?\/?(\d{4,9})\b/i.exec(s) || /^(?:pmid:?\s*)?(\d{6,9})$/i.exec(s);
  return doi ? doi[1].replace(/[.,;)\]]+$/, '') : pm ? pm[1] : '';
}
/** Library papers that fit a search: at least two of its groups (or its only one) in the title, summary or sentences. Best first. */
function match(list, searches) {
  const rank = { kuat: 0, sedang: 1, lemah: 2 };
  const has = (text, w) => text.indexOf(w) !== -1 || (w.length > 4 && /s$/.test(w) && text.indexOf(w.slice(0, -1)) !== -1);
  return (list || []).map(p => {
    const text = flat([p.title, p.answer, (p.quotes || []).join(' ')].join(' ')).replace(/[^a-z0-9]+/g, ' ');
    const n = Math.max(0, ...(searches || []).map(g => {
      const hit = (Array.isArray(g) ? g : []).filter(x => (Array.isArray(x) ? x : [x]).some(w => { w = flat(w).replace(/[^a-z0-9]+/g, ' ').trim(); return w.length > 2 && has(text, w); })).length;
      return hit >= Math.min(2, (g || []).length) ? hit : 0;
    }));
    return { p, n };
  }).filter(x => x.n).sort((a, b) => b.n - a.n || rank[a.p.strength] - rank[b.p.strength]).map(x => x.p);
}

/** Is this sentence really in the abstract? Spaces, quotes and dashes don't count; every word and number does. */
function inAbstract(abs, q) { const s = flat(q).replace(/[.…]+$/, ''); return s.length >= 25 && flat(abs).indexOf(s) !== -1; }
/** The abstract's own sentence the AI meant: the quote itself, or the one sentence with nearly all of its words, every
 *  number and the same "no" or "not" (AIs drop a bracket or a heading). '' when there is none, so what is stored is always the abstract's text. */
function realQuote(abs, q) {
  if (inAbstract(abs, q)) return plain(q);
  const w = s => flat(s).match(/[a-z0-9.%-]*[a-z0-9%]/g) || [], mine = w(q), nums = numbers(flat(q), 'en'), NO = /\b(?:no|not|nor|neither|without|cannot)\b/;
  if (mine.length < 6) return '';
  let best = '', most = .8;
  plain(abs).split(/(?<=[.;])\s+(?=[A-Z(])/).forEach(s => {
    const own = w(s), has = new Set(own), n = mine.filter(x => has.has(x)).length / Math.max(mine.length, own.length * .7), sn = numbers(flat(s), 'en');
    if (n >= most && s.length >= 25 && nums.every(x => sn.indexOf(x) !== -1) && NO.test(flat(s)) === NO.test(flat(q))) { most = n; best = s; }
  });
  return best;
}
/** Are these few words really in the sentence? The proof an AI gives for one line. */
function holds(sentence, words) { const w = flat(words).replace(/^[.…]+|[.…]+$/g, '').trim(); return w.length >= 12 && flat(sentence).indexOf(w) !== -1; }
/** How many studies: only believed when that sentence is in the abstract and holds the number. */
function countOf(p, n, sentence) {
  n = Math.round(Number(n) || 0);
  const real = n < 1 ? '' : realQuote(p.abs, plain(sentence).slice(0, 600));
  if (!real) return 0;
  const s = flat(real), w = Object.keys(WORDS).filter(k => WORDS[k] === n)[0];
  return numbers(s, 'en').indexOf(n) !== -1 || (w && new RegExp('(?:^|[^a-z-])' + w + '(?![a-z-])').test(s)) ? n : 0;
}
function strength(p, studies) {
  if (p.type === 'panduan') return 'kuat';
  if (p.type === 'ulasan' || p.type === 'studi') return 'lemah';
  if (p.type === 'cochrane' && /high-(?:certainty|quality) evidence/i.test(p.abs)) return 'kuat';   // a Cochrane review names the weak parts too
  if (WEAK.test(p.abs)) return FAIR.test(p.abs) && studies >= ENOUGH.sedang ? 'sedang' : 'lemah';
  return p.type === 'cochrane' || studies >= ENOUGH.kuat ? 'kuat' : studies >= ENOUGH.sedang ? 'sedang' : 'lemah';
}
/** The AI's choice, checked: [{…paper, answer, quotes, studies, strength, pick}], strongest first. Papers without a real sentence are dropped. */
function check(found, picks) {
  const rank = { kuat: 0, sedang: 1, lemah: 2 }, used = {};
  const out = (Array.isArray(picks) ? picks : []).map(x => {
    const p = x && found[Math.round(Number(x.n)) - 1];
    if (!p || used[p.id]) return null;
    const text = p.abs || p.quotes.join(' ');   // a starter paper has no abstract here, only its checked sentences
    const quotes = (Array.isArray(x.quotes) ? x.quotes : []).map(q => realQuote(text, plain(q).slice(0, 600))).filter((q, i, l) => q && l.indexOf(q) === i).slice(0, 4);
    if (!quotes.length) return null;
    used[p.id] = 1;
    const studies = p.studies || countOf(p, x.studies, x.studiesQuote), { abs, origin, ...keep } = p;
    return Object.assign(keep, { topic: p.topic || String(x.topic || ''), answer: plain(x.answer).slice(0, 240), quotes, studies, strength: p.strength || strength(p, studies) });
  }).filter(Boolean).slice(0, MAX_PICK);
  out.sort((a, b) => rank[a.strength] - rank[b.strength]);
  out.forEach((p, i) => { p.pick = i === 0 && p.strength !== 'lemah'; });
  return out;
}

// ── Numbers: is each one in the sources (or in what the owner wrote)? ──
/** Numbers of a text. id: 1.863 = 1863 and 1,6 = 1.6; en: 1,863 = 1863 and 1.6 = 1.6. */
function numbers(s, lang) {
  return (String(s || '').match(/\d+(?:[.,]\d+)*/g) || []).map(t => {
    const th = lang === 'en' ? ',' : '.', dec = lang === 'en' ? '.' : ',';
    t = new RegExp('^\\d{1,3}(?:\\' + th + '\\d{3})+(?:\\' + dec + '\\d+)?$').test(t) ? t.split(th).join('') : t;
    return Number(t.replace(',', '.'));
  }).filter(n => isFinite(n));
}
const digits = n => (String(n).split('.')[1] || '').length;
const same = (n, src) => src.some(x => x === n || (digits(x) > digits(n) && Number(x.toFixed(digits(n))) === n));
/**
 * Numbers in `text` that no source and none of the owner's own words hold. A calculation with a source number is fine
 * ("60 kg × 1,6 = 96 g": 60 is the example, 96 the result).
 */
function unsupported(text, sources, own) {
  const src = (sources || []).reduce((l, p) => l.concat(numbers(p.quotes.join(' '), 'en'), p.studies || [], p.year || []), []), ok = src.concat(numbers(own, 'id'));
  const all = numbers(String(text || '').replace(/https?:\/\/\S+|\bdoi\.org\/\S+|^sumber\s*:.*$/gim, ''), 'id'), left = all.filter(n => !same(n, ok));
  const calc = {};
  left.forEach(a => left.forEach(b => { if (src.some(x => [x, Number(x.toFixed(1)), Math.round(x)].some(v => v > 0 && Math.abs(a * v - b) < Math.max(.51, b * .011)))) { if (a !== b) { calc[a] = 1; calc[b] = 1; } } }));
  return left.filter((n, i) => !calc[n] && left.indexOf(n) === i);
}

// ── How a source is written ──
const short = p => [p.by, p.year].filter(Boolean).join(' ') + (p.journal ? ', ' + p.journal : '') + ' (' + TYPES[p.type] + ')';                       // on the slide
const full = p => p.by + ' (' + p.year + '). ' + p.title + '. ' + p.journal + '. ' + p.url;                                                             // in the caption
const refs = list => (list && list.length ? 'Sumber:\n' + list.map(full).join('\n') : '');

module.exports = { TYPES, queryOf, paper, search, byId, idIn, match, inAbstract, holds, realQuote, countOf, strength, check, numbers, unsupported, short, full, refs, MAX_PICK };
