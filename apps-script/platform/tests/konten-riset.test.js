'use strict';
// Research for the AI writer (adapters/konten-riset.js + the new parts of konten-write.js, Phase AQ, T-3651). Pure; the search is a fake.
const test = require('node:test');
const assert = require('node:assert/strict');
const Rs = require('../adapters/konten-riset.js');
const W = require('../adapters/konten-write.js');

const ABS = '<h4>Results</h4>Data from 49 studies with 1863 participants showed that dietary protein supplementation significantly increased changes in FFM (MD 0.30 kg). Protein supplementation beyond total protein intakes of 1.62 g/kg/day resulted in no further RET-induced gains in FFM.';
const row = o => Object.assign({ pmid: '1', doi: '10.1/a', title: 'Protein and training: a meta-analysis.', authorString: 'Morton RW, Murphy KT, McKellar SR.', pubYear: '2018', citedByCount: 823, isOpenAccess: 'Y',
  journalInfo: { journal: { medlineAbbreviation: 'Br J Sports Med', title: 'British journal of sports medicine' } }, pubTypeList: { pubType: ['Meta-Analysis', 'Journal Article'] }, abstractText: ABS }, o);
const SAY = 'Data from 49 studies with 1863 participants showed that dietary protein supplementation significantly increased changes in FFM', LIMIT = 'Protein supplementation beyond total protein intakes of 1.62 g/kg/day resulted in no further RET-induced gains in FFM.';
const PICK = { n: 1, answer: 'Di atas 1,6 g per kg per hari, massa otot tidak bertambah lagi.', quotes: [LIMIT, SAY], studies: 49, studiesQuote: SAY };

test('search words: only plain words reach the search, and only strong kinds of paper come back', () => {
  const q = Rs.queryOf([['protein intake', 'x" OR *:*'], ['resistance training']]);
  assert.match(q, /^\(TITLE_ABS:"protein intake" OR TITLE_ABS:"x or"\) AND \(TITLE_ABS:"resistance training"\) AND SRC:MED AND \(PUB_TYPE:"meta-analysis"/);
  assert.match(q, /TITLE:"position stand"/); assert.match(q, /NOT PUB_TYPE:"retracted publication"$/);
  assert.equal(Rs.queryOf([]), ''); assert.equal(Rs.queryOf('x'), '');
});

test('a paper: names, kind and link; protocols, retracted ones and rows without an abstract are left out', () => {
  const p = Rs.paper(row());
  assert.deepEqual([p.id, p.by, p.year, p.type, p.url, p.title], ['10.1/a', 'Morton dkk.', 2018, 'meta', 'https://doi.org/10.1/a', 'Protein and training: a meta-analysis']);
  assert.equal(Rs.paper(row({ authorString: 'Iraki J, Fitschen P.' })).by, 'Iraki & Fitschen');
  assert.equal(Rs.paper(row({ title: 'ACSM position stand. Progression', pubTypeList: { pubType: ['Review'] } })).type, 'panduan');
  assert.equal(Rs.paper(row({ journalInfo: { journal: { title: 'Cochrane database of systematic reviews (Online)' } } })).type, 'cochrane');
  assert.equal(Rs.paper(row({ doi: 'javascript:x', pmid: '77' })).url, 'https://pubmed.ncbi.nlm.nih.gov/77/');
  for (const bad of [{ abstractText: '' }, { title: 'Protein: protocol for a systematic review' }, { title: 'Retracted: Protein' }, { pubTypeList: { pubType: ['Retracted Publication'] } }, { doi: '', pmid: '' }]) assert.equal(Rs.paper(row(bad)), null);
});

test('search: best match and most cited, each paper once; a busy service is said plainly', async () => {
  const urls = [], f = async u => { urls.push(new URL(u)); return new Response(JSON.stringify({ resultList: { result: /CITED/.test(decodeURIComponent(u)) ? [row(), row({ doi: '10.1/c' })] : [row({ doi: '10.1/b' }), row()] } })); };
  assert.deepEqual((await Rs.search(f, [[['protein']]])).map(p => p.id), ['10.1/a', '10.1/b', '10.1/c']);
  assert.match(urls[0].searchParams.get('query'), /^\(TITLE:"protein"\)/, 'papers with the subject in their title come first');
  assert.ok(urls.length === 3 && urls.every(u => u.hostname === 'www.ebi.ac.uk'));
  assert.deepEqual(await Rs.search(f, []), []);
  urls.length = 0; await Rs.search(f, [[['protein']], [['creatine']]]); assert.ok(urls.every(u => /^\(TITLE(?:_ABS)?:"/.test(u.searchParams.get('query'))), 'every search names its field');
  let n = 0; assert.deepEqual((await Rs.search(async u => (n++ ? f(u) : new Response('', { status: 500 })), [[['protein']]])).map(p => p.id), ['10.1/b', '10.1/a', '10.1/c'], 'one failed search does not spoil the rest');
  await assert.rejects(Rs.search(async () => new Response('', { status: 503 }), [[['protein']]]), /sedang sibuk/);
});

test('check: only sentences that are really in the abstract; strength from the kind and the number of studies', () => {
  const found = [Rs.paper(row()), Rs.paper(row({ doi: '10.1/b', abstractText: ABS.replace('49 studies', 'four studies') + ' Three were at high risk of bias.' }))];
  const l = Rs.check(found, [{ n: 2, answer: 'x', quotes: [LIMIT] }, PICK]);
  assert.deepEqual(l.map(p => [p.id, p.strength, p.studies, p.pick]), [['10.1/a', 'kuat', 49, true], ['10.1/b', 'lemah', 0, false]]);
  assert.equal(l[0].abs, undefined, 'the abstract is not kept');
  assert.deepEqual(Rs.check(found, [{ n: 1, answer: 'x', quotes: ['Protein makes muscles grow twice as fast in everybody.'] }, { n: 9, quotes: [LIMIT] }]), []);
  assert.equal(Rs.check(found, [Object.assign({}, PICK, { studies: 94 })])[0].strength, 'lemah', 'a count the sentence does not hold is not believed');
  assert.equal(Rs.countOf(found[1], 4, 'Data from four studies with 1863 participants showed'), 4);
  assert.equal(Rs.check(found, [{ n: 2, answer: '', quotes: [LIMIT] }])[0].pick, false, 'a weak paper is never picked by itself');
});

test('numbers: from a source, from the owner, or calculated from a source; anything else is named', () => {
  const src = Rs.check([Rs.paper(row())], [PICK]);
  assert.deepEqual(Rs.numbers('1.863 orang, 1,6 g', 'id'), [1863, 1.6]); assert.deepEqual(Rs.numbers('1,863 at 1.62', 'en'), [1863, 1.62]);
  assert.deepEqual(Rs.unsupported('49 studi, 1.863 orang. 1,6 g per kg. Berat 60 kg? Sekitar 96 g.', src, ''), []);
  assert.deepEqual(Rs.unsupported('Cukup 200 g. 3 porsi.', src, 'aku makan 3 porsi'), [200]);
  assert.deepEqual(Rs.unsupported('Sumber: Morton 2018. https://doi.org/10.1/999', src, ''), []);
  assert.match(Rs.refs(src), /^Sumber:\nMorton dkk\. \(2018\)\. Protein and training: a meta-analysis\. Br J Sports Med\. https:\/\/doi\.org\/10\.1\/a$/);
});

test('prompts: a coach post never sells the app; picked papers and answers reach the AI, others do not', () => {
  const s = Rs.check([Rs.paper(row())], [PICK]), p = { kind: 'coach', idea: 'protein', answers: 'Pernah ditanya soal whey', sources: s.concat(Object.assign({}, s[0], { pick: false, answer: 'JANGAN' })), screens: [{ id: 's', name: 'Jadwal' }], pics: [{ id: 'p', type: 'foto', name: 'Squat' }, { id: 'm', type: 'meme', name: 'Kucing', words: 'kaget' }] };
  const c = W.carouselPrompt(p), all = c.system + c.prompt;
  assert.match(all, /1\.62 g\/kg\/day/); assert.match(all, /Pernah ditanya soal whey/); assert.match(all, /"Squat"/); assert.match(all, /"Kucing" \(kaget\)/);
  assert.doesNotMatch(all, /JANGAN\b.*Intinya|xnkcoach\.id|XNK Coach: aplikasi|"Jadwal"/); assert.doesNotMatch(all, /Intinya: JANGAN/);
  assert.match(W.carouselPrompt(Object.assign({}, p, { kind: 'xnk' })).prompt, /"Jadwal"/);
  const r = W.parseCarousel('{"slides":[{"layout":"photo","headline":"A","pic":"squat"},{"layout":"photo","headline":"B","pic":"Kucing","hand":"kaget"},{"layout":"number","headline":"1,6 g","body":"per kg per hari","hand":"x","paper":1},{"layout":"pic","headline":"C","pic":"tidak ada"},{"layout":"end","headline":"D","paper":1}]}', [], p).slides;
  assert.deepEqual(r.map(x => [x.layout, x.pic, x.source]), [['photo', 'p', ''], ['pic', 'm', ''], ['number', '', 'Morton dkk. 2018, Br J Sports Med (meta-analisis)'], ['title', '', ''], ['end', '', '']]);
  assert.deepEqual([r[2].hand, r[2].body], ['', 'per kg per hari'], 'a sentence or handwriting, never both');
});

test('facts a machine can see: a story nobody told, a number nobody gave', () => {
  const s = Rs.check([Rs.paper(row())], [PICK]);
  assert.deepEqual(W.factCheck({ kind: 'coach', caption: 'Dulu aku pernah salah soal ini.' }), ['Cerita yang belum kamu tulis: "Dulu aku"']);
  assert.deepEqual(W.factCheck({ kind: 'coach', caption: 'Dulu aku pernah salah soal ini.', answers: 'pernah salah hitung' }), []);
  assert.deepEqual(W.factCheck({ kind: 'coach', sources: s, slides: [{ headline: '1,6 g', body: 'protein, dari 49 studi' }], caption: 'Minimal 250 g.' }), ['Angka tanpa sumber: 250']);
  assert.deepEqual(W.factCheck({ kind: 'xnk', caption: 'Coba 14 hari, gratis untuk 3 klien. 7 chat untuk satu jadwal.' }), []);
  assert.deepEqual(W.parseAsk('{"questions":["Kapan?","Siapa?","Tiga"]}'), { questions: ['Kapan?', 'Siapa?'] }); assert.equal(W.parseAsk('{}'), null);
  assert.equal(W.cleanStyle({ nama: ' jiz.dan ' }).nama, '@jiz.dan'); assert.equal(W.cleanStyle({}).nama, '');
});

test('quote: a sentence the AI copied almost right becomes the real one; a changed number or meaning does not', () => {
  const abs = 'BACKGROUND: Protein matters. Data from 49 studies with 1863 participants showed that protein supplementation significantly (all p < 0.05) increased changes in strength. Intakes beyond 1.62 g/kg/day resulted in no further gains in fat-free mass.';
  assert.equal(Rs.realQuote(abs, 'Data from 49 studies with 1863 participants showed that protein supplementation significantly increased changes in strength'), 'Data from 49 studies with 1863 participants showed that protein supplementation significantly (all p < 0.05) increased changes in strength.');
  assert.equal(Rs.realQuote(abs, 'Data from 94 studies with 1863 participants showed that protein supplementation significantly increased changes in strength'), '');
  assert.equal(Rs.realQuote(abs, 'Intakes beyond 2.2 g/kg/day resulted in no further gains in fat-free mass.'), '');
  assert.equal(Rs.realQuote(abs, 'Intakes beyond 1.62 g/kg/day resulted in further gains in fat-free mass.'), '');
  assert.equal(Rs.realQuote(abs, 'Protein makes muscles grow twice as fast in everybody who trains.'), '');
});

test('kinds: every spelling of Cochrane; a plain review or one study is never strong', () => {
  const kind = o => Rs.paper(row(o)).type, j = title => ({ journalInfo: { journal: { title } } });
  assert.equal(kind(j('The Cochrane database of systematic reviews')), 'cochrane');
  assert.equal(kind({ title: 'Stretching: a systematic review', pubTypeList: { pubType: ['Review'] } }), 'tinjauan');
  assert.equal(kind({ title: 'Protein and you', pubTypeList: { pubType: ['Review'] } }), 'ulasan'); assert.equal(kind({ title: 'Protein in 12 men', pubTypeList: { pubType: ['Journal Article'] } }), 'studi');
  const s = (type, abs, n) => Rs.strength({ type, abs }, n);
  assert.deepEqual([s('ulasan', '', 40), s('studi', '', 40), s('meta', 'Most evidence was of low quality.', 40), s('meta', 'Low certainty for A, moderate-certainty evidence for B.', 40), s('cochrane', 'High-certainty evidence for falls, low-certainty for fractures.', 40)], ['lemah', 'lemah', 'lemah', 'sedang', 'kuat']);
  assert.deepEqual([Rs.countOf({ abs: 'Twenty-one studies were located and pooled.' }, 21, 'Twenty-one studies were located and pooled.'), Rs.countOf({ abs: 'Twenty-one studies were located and pooled.' }, 20, 'Twenty-one studies were located and pooled.')], [21, 0]);
});

test('a pasted link: DOI, PubMed, a number; anything else is a question', async () => {
  for (const [t, id] of [['https://doi.org/10.1136/bjsports-2017-097608', '10.1136/bjsports-2017-097608'], ['doi:10.1016/s0140-6736(18)31809-9.', '10.1016/s0140-6736(18)31809-9'], ['https://pubmed.ncbi.nlm.nih.gov/28698222/', '28698222'], ['PMID: 28698222', '28698222'], ['berapa protein sehari?', ''], ['1,6 g', ''], ['', '']]) assert.equal(Rs.idIn(t), id, t);
  let url; const f = async u => { url = new URL(u); return new Response(JSON.stringify({ resultList: { result: [row()] } })); };
  assert.equal((await Rs.byId(f, ['10.1/a"x', '77']))[0].id, '10.1/a'); assert.equal(url.searchParams.get('query'), 'DOI:"10.1/ax" OR (EXT_ID:77 AND SRC:MED)');
  await assert.rejects(Rs.byId(async () => { throw new Error('x'); }, ['1']), /sedang sibuk/);
});

test('starter papers: the built file fits its source, and a search finds the right ones', () => {
  const P = require('../adapters/konten-papers.js'), T = require('../konten/rules.js').TOPICS;
  assert.equal(new Set(P.LIST.map(x => x.id)).size, P.LIST.length); assert.ok(P.LIST.length >= 60);
  for (const x of P.LIST) { assert.ok(T[x.topic] && Rs.TYPES[x.type] && x.answer.length <= 240 && x.quotes.length && /^https:\/\//.test(x.url) && x.id === x.id.toLowerCase(), x.id); assert.doesNotMatch(x.answer, /[—–]/, x.id); }
  for (const t of Object.keys(T).filter(k => k !== 'lain')) assert.ok(P.LIST.some(x => x.topic === t && x.strength === 'kuat'), t);
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'tools', 'konten-papers-src.txt'), 'utf8').split('\n').filter(l => /^10\./.test(l)).map(l => l.split('|')[0].trim().toLowerCase());
  assert.deepEqual(P.LIST.map(x => x.id).sort(), src.sort(), 'run tools/konten-papers.js after changing the source');
  const top = s => Rs.match(P.LIST, s).slice(0, 3).map(x => x.topic);
  assert.ok(top([[['protein supplementation'], ['muscle mass']]]).every(t => t === 'protein')); assert.ok(top([[['creatine'], ['strength']]]).every(t => t === 'suplemen'));
  assert.deepEqual(Rs.match(P.LIST, [[['zumba'], ['blood']]]), []); assert.deepEqual(Rs.match(null, [[['protein']]]), []);
});

test('the AI answer about papers: with or without its wrapper', () => {
  const one = { n: 1, answer: 'x', quotes: ['y'] };
  for (const t of [{ papers: [one] }, [one], one]) assert.deepEqual(W.parsePick(JSON.stringify(t)), [one]);
  assert.deepEqual(W.parsePick(JSON.stringify([one, one])), [one, one]); assert.deepEqual(W.parsePick('{"papers":[]}'), []); assert.equal(W.parsePick('{"a":1}'), null); assert.equal(W.parsePick('maaf'), null);
});
