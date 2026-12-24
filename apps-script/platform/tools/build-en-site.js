'use strict';
// Phase AM Wave 6 (docs/world/README.md, T-3406): the English front page xnkcoach.id/en/.
//
// The Indonesian landing stays the one source. The English page is made from the finished Indonesian index.html:
//   1. the price block and the hero price fact are rendered again in US dollars (hub-harga.js render({en}));
//   2. every visible Indonesian text is replaced from the catalog i18n/site-en.json (same exact-match tool as the
//      English app, pt-scheduler/tools/i18n.js), meta descriptions and share texts included;
//   3. links go to the English pages (sign-up, terms, privacy, app download), lang / canonical / hreflang / og:locale
//      say English, the structured data says USD and English, and the CSP hashes follow the translated scripts.
// Nothing is written into the Indonesian page here; build-xnkcoach.js adds the hreflang link and the "English" footer
// link to it only when the English site is switched on (--en-site, repo variable XNK_EN_SITE).
//   enLanding(idHtml, { origin, harga }) → { html, missing: [segments without an English text] }
const crypto = require('crypto');
const path = require('path');
const I18N = path.join(__dirname, '..', '..', 'pt-scheduler', 'i18n');
const i18n = require(path.join(__dirname, '..', '..', 'pt-scheduler', 'tools', 'i18n.js'));

const CATALOG = path.join(I18N, 'site-en.json');
const KEEP = path.join(I18N, 'site-keep.json');

// Indonesian page → English page. Anything not listed keeps its address (coach pages, demo, fonts, images).
const LINKS = [['/daftar/', '/en/signup/'], ['/syarat/', '/en/terms/'], ['/privasi/', '/en/privacy/'], ['/aplikasi/', '/en/aplikasi/']];

const sha = s => "'sha256-" + crypto.createHash('sha256').update(s, 'utf8').digest('base64') + "'";
const load = f => { try { return JSON.parse(require('fs').readFileSync(f, 'utf8')); } catch (e) { return f === KEEP ? [] : {}; } };

/** Indonesian → English for one text, or null. Entities stay as they are in the page. */
function lookup(catalog, keep) {
  return core => (keep.has(core) || !catalog[core]) ? null : catalog[core];
}

/** Replace the content of <meta …content="…"> tags whose text is in the catalog. */
function metas(html, look) {
  return html.replace(/(<meta (?:name|property)="(?:description|og:title|og:description|og:image:alt|twitter:title|twitter:description|twitter:image:alt)" content=")([^"]*)(")/g,
    (m, a, v, b) => { const en = look(v); return en ? a + en + b : m; });
}

/** JSON-LD: English, USD offers, translated names / answers from the catalog. */
function ld(html, look, harga, origin, extra) {
  return html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (m, body) => {
    let o;
    try { o = JSON.parse(body); } catch (e) { return m; }
    const tr = s => (typeof s === 'string' && ((extra && extra[s]) || look(s.replace(/&/g, '&amp;')) || look(s))) || s;
    const walk = x => {
      if (Array.isArray(x)) return x.map(walk);
      if (!x || typeof x !== 'object') return typeof x === 'string' ? tr(x) : x;
      const y = {};
      for (const [k, v] of Object.entries(x)) {
        if (k === 'inLanguage' || k === 'availableLanguage') y[k] = Array.isArray(v) ? ['en'] : 'en';
        else if (k === 'offers' && Array.isArray(v)) y[k] = harga.offers(origin + '/en/', { en: true });
        else if (/^(@|url|logo|image|screenshot|sameAs|item)/.test(k) || k === '@id') y[k] = v;
        else y[k] = walk(v);
      }
      return y;
    };
    if (o['@type'] === 'FAQPage') {
      // Rebuilt from the English page itself, like build-hub.js landingLd does for the Indonesian one.
      const box = (html.match(/<div class="faq">([\s\S]*?)<\/div>/) || [])[1] || '';
      const plain = x => String(x).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      o.mainEntity = [...box.matchAll(/<details><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
        .map(m => ({ '@type': 'Question', name: plain(m[1]), acceptedAnswer: { '@type': 'Answer', text: plain(m[2]) } }));
      return '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';
    }
    o = walk(o);
    if (o['@type'] === 'WebSite' || o['@type'] === 'SoftwareApplication') o.url = origin + '/en/';
    return '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';
  });
}

/** The landing's data blocks: coach cards and the city picker. */
function dataParts(h) {
  return [(h.match(/<div class="coach-list" id="coach" data-coaches>[\s\S]*?<\/div><!--\/coaches-->/) || [''])[0],
    (h.match(/<select id="cities"[\s\S]*?<\/select>/) || [''])[0]];
}

/** Texts that are rewritten in dollars instead of translated (the FAQ price answer). */
function priceFaq(h, harga) {
  const m = /<summary>Berapa harga XNK Coach\?<\/summary><p>([^<]*)<\/p>/.exec(h);
  return new Set(m ? [m[1].trim()] : []);
}

const RAW = [
  ['</span></span></span> aplikasi.</span>', '</span></span></span> apps.</span>'],
  ['<b>1:30</b>istirahat</span>', '<b>1:30</b>rest</span>'],
  ['<br>ditanyakan.', '<br>asked questions.'],
];

function enLanding(idHtml, opts) {
  const o = opts || {};
  const origin = o.origin || 'https://xnkcoach.id';
  const harga = o.harga;
  const catalog = o.catalog || load(CATALOG);
  const keep = new Set(o.keep || load(KEEP));
  let h = idHtml;
  // 1. Prices in US dollars (the Indonesian render is deterministic, so it is found as it is).
  // On xnkcoach.id the plan buttons open the sign-up page (build-hub.js landingSignup), so look for both forms.
  const toSignup = s => s.split('href="#daftar" data-plan').join('href="/daftar/" data-plan');
  let idPrice = harga.render(), enPrice = harga.render({ en: true });
  if (!h.includes(idPrice)) { idPrice = toSignup(idPrice); enPrice = toSignup(enPrice); }
  if (!h.includes(idPrice)) throw new Error('build-en-site: price block not found in the landing.');
  h = h.split(idPrice).join(enPrice).split(harga.planOptions()).join(harga.planOptions({ en: true }));
  // 2. Text.
  const look = lookup(catalog, keep);
  const before = i18n.extract({ 'index.html': h });
  // Segments that only the dollar render has are English already (amounts, "/month" …).
  const idSeg = i18n.extract({ 'a.html': idPrice });
  const enOnly = new Set([...i18n.extract({ 'a.html': enPrice }).keys()].filter(k => !idSeg.has(k)));
  // Coach cards and the city picker are data (names, places, counts), never catalog text.
  const data = new Set(i18n.extract({ 'a.html': dataParts(h).join('\n') }).keys());
  const missing = [...before.keys()].filter(k => !keep.has(k) && !catalog[k] && !enOnly.has(k) && !data.has(k) && !priceFaq(h, harga).has(k));
  const oldScripts = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  h = i18n.translate({ 'index.html': h }, catalog, keep).files['index.html'];
  // Single lower-case words are not text to i18n.js (they look like keys), so the few on this page are swapped here.
  for (const [from, to] of RAW) h = h.split(from).join(to);
  h = metas(h, look);
  h = h.replace(/(<select id="cities"[^>]*>)([\s\S]*?)(<\/select>)/, (m, x, body, y) => x + body.replace(/>Semua kota \((\d+)\)</, '>All cities ($1)<') + y);
  // The FAQ price answer and the share image text carry rupiah amounts: written again in dollars.
  const t = k => harga.TIERS.find(x => x.key === k);
  h = h.replace(/(<summary>How much is XNK Coach\?<\/summary><p>)[^<]*(<\/p>)/, (m, a, b) =>
    `${a}Free for 3 active clients. Starter ${harga.usd(t('starter').usd)} a month for 10 clients. Pro 30 ${harga.usd(t('pro30').usd)} a month. New accounts try Pro free for 14 days.${b}`);
  h = h.replace(/(<meta property="og:image:alt" content=")[^"]*(")/, (m, a, b) =>
    `${a}XNK Coach: personal trainer app. Free for 3 clients, Starter ${harga.usd(t('starter').usd)} a month, Pro free for 14 days.${b}`);
  const faqId = [...priceFaq(idHtml, harga)][0];
  const faqEn = (/<summary>How much is XNK Coach\?<\/summary><p>([^<]*)<\/p>/.exec(h) || [])[1];
  h = ld(h, look, harga, origin, faqId && faqEn ? { [faqId]: faqEn } : {});
  // CSP: the inline scripts changed, so their hashes change.
  const newScripts = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  oldScripts.forEach((s, i) => { if (newScripts[i] !== undefined && newScripts[i] !== s) h = h.split(sha(s)).join(sha(newScripts[i])); });
  // 3. Addresses and language.
  for (const [a, b] of LINKS) h = h.split(`href="${a}`).join(`href="${b}`).split(`href="${origin}${a}`).join(`href="${origin}${b}`);
  // Relative files (img/…, icon-192.png) would resolve under /en/: make them absolute.
  h = h.replace(/(\s(?:src|href)=")(?!\/|#|https?:|data:|mailto:|tel:)([\w.-]+(?:\/[\w.-]+)*\.(?:png|jpe?g|webp|svg|ico|woff2))"/g, '$1/$2"');
  h = h.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?/g, '');
  h = h.replace('<html lang="id">', '<html lang="en">')
    .replace(`<link rel="canonical" href="${origin}/">`, `<link rel="canonical" href="${origin}/en/">\n<link rel="alternate" hreflang="id" href="${origin}/">\n<link rel="alternate" hreflang="en" href="${origin}/en/">\n<link rel="alternate" hreflang="x-default" href="${origin}/">`)
    .replace(`<meta property="og:url" content="${origin}/">`, `<meta property="og:url" content="${origin}/en/">`)
    .replace('<meta property="og:locale" content="id_ID">', '<meta property="og:locale" content="en_US">');
  // The footer's language link points back to Indonesian.
  h = h.replace(/<a href="\/en\/" hreflang="en">English<\/a>/, '<a href="/" hreflang="id">Bahasa Indonesia</a>');
  return { html: h, missing };
}

/** The Indonesian page with the hreflang links and the footer "English" link (only when the English site is on). */
function idWithEn(idHtml, origin) {
  return idHtml
    .replace(`<link rel="canonical" href="${origin}/">`, m => `${m}\n<link rel="alternate" hreflang="id" href="${origin}/">\n<link rel="alternate" hreflang="en" href="${origin}/en/">\n<link rel="alternate" hreflang="x-default" href="${origin}/">`)
    .replace(/(<footer[\s\S]*?<nav class="links"[^>]*>[\s\S]*?)(<\/nav>)/, '$1<a href="/en/" hreflang="en">English</a>$2');
}

module.exports = { enLanding, idWithEn, LINKS, CATALOG, KEEP };
