'use strict';
// Found on Google, step 1 (Zan's plan, 2027-01-01; docs/platform/SEO.md): the pages for people's searches on xnkcoach.id,
// in the look of the feature pages (build-fitur.js). Static pages without scripts.
//   /personal-trainer/<city>/   coaches with photo, lowest price, packages, home visits, and short questions and answers
//   /personal-trainer/          every city
//   /tentang/yandura-jizdan/    Zan as the maker of the app (the trainer page is xnkbooking.my.id/tentang/)
// Every fact comes from what the coach publishes (coach-data.js). "Ke rumah" and "Online" appear only when a coach sells it.
// A question without an honest answer on that page is left out. The old hub keeps its own city pages (build-hub.js cityPages).
const fs = require('fs');
const path = require('path');
const H = require(path.join(__dirname, '..', '..', 'xnk-library', 'tools', 'build-hub.js'));
const F = require('./build-fitur.js');

const { esc, svg } = F;
const ld = o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';
// What people also type for the city.
const ALSO = { yogyakarta: 'Jogja' };
// The owner's own card: his page is xnkbooking.my.id, where he states that he visits homes.
const OWN = { jizdan: { name: 'Coach Yandura Jizdan', home: true, photo: '/img/yandura-jizdan.jpg', who: /jizdan/i } };
const HOME_RE = /\b(home\s*(visit|service|private|training)|ke rumah|panggilan)\b/i, ONLINE_RE = /\bonline\b/i;
const MAKER = 'tentang/yandura-jizdan';

const CSS = `<style>
.k-hero { padding-bottom: 1.75rem; }
.cs { list-style: none; margin: 0; padding: 0; display: grid; gap: .75rem; }
.cs > li { background: var(--card); border: 1px solid var(--line); border-radius: 1.1rem; padding: 1rem; display: flex; flex-direction: column; gap: .8rem; }
.c-top { display: flex; gap: .9rem; align-items: center; }
.c-top > div { min-width: 0; }
.c-ph { width: 4.5rem; height: 4.5rem; border-radius: .9rem; object-fit: cover; flex: none; background: var(--ink); color: var(--on-ink); display: grid; place-items: center; font: 800 1.8rem var(--display); }
img.c-ph { font-size: 0; }
.cs h2 { font-size: 1.2rem; margin: 0; overflow-wrap: anywhere; line-height: 1.25; }
.c-pl { display: flex; gap: .35rem; align-items: flex-start; color: var(--mut); font-size: .95rem; margin-top: .2rem; line-height: 1.35; }
.c-pl .i { width: 1rem; height: 1rem; margin-top: .15rem; }
.c-sum { display: flex; flex-wrap: wrap; gap: .3rem 1.1rem; margin: 0; font-size: .95rem; }
.c-sum b { font-size: 1.1rem; }
.c-sum span { display: inline-flex; gap: .35rem; align-items: center; }
.pk { margin: 0; border-top: 1px solid var(--line); }
.pk div { display: flex; justify-content: space-between; gap: 1rem; padding: .5rem 0; border-bottom: 1px solid var(--line); font-size: .95rem; }
.pk dt { overflow-wrap: anywhere; min-width: 0; }
.pk dd { margin: 0; font-weight: 700; white-space: nowrap; }
.cs .btn { margin-top: auto; }
.years { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: .6rem; }
.years li { background: var(--card); border: 1px solid var(--line); border-radius: .9rem; padding: .9rem; line-height: 1.4; }
.years b { display: block; font: 800 1.5rem var(--display); margin-bottom: .2rem; }
.say { font-size: 1.1rem; max-width: 42rem; margin: 0 0 .8rem; }
.src { font-size: .9rem; color: var(--mut); }
@media (min-width: 768px) { .cs { grid-template-columns: 1fr 1fr; } .cs > li:only-child { grid-column: 1 / -1; } .years { grid-template-columns: repeat(4, 1fr); } }
</style>`;

const join = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' dan ' + l[l.length - 1];
const rp = n => 'Rp ' + Math.round(n).toLocaleString('id-ID');

const TOWNS_MAX = 5, KNOWN = new Map(require('./kota-id.json').names.map(n => [H.citySlug(n), n]));
/**
 * Every city page (T-4002): cities where a coach is based, plus the towns coaches say they also train in. A town counts only
 * for a coach whose page has a photo, a bio and a price, max 5 per coach, and a page is made only for a real Indonesian
 * city or regency (kota-id.json), so a typed name can never become a page of its own. { key: { city, coaches, visit: Set } }.
 */
function townGroups(hub, data) {
  const g = {};
  for (const [k, x] of Object.entries(H.cityGroups(hub))) g[k] = { city: x.city, coaches: x.coaches.slice(), visit: new Set() };
  for (const c of hub.coaches) {
    if (c.inactive || !c.place || !c.place.city) continue;
    const x = facts(c, data && data[c.slug]);
    if (!x.price) continue;   // facts() already leaves out the towns of a coach without a photo or a bio
    for (const t of x.towns) {
      const k = H.citySlug(t);
      if (k === H.citySlug(c.place.city) || !(KNOWN.has(k) || g[k])) continue;
      g[k] = g[k] || { city: KNOWN.get(k), coaches: [], visit: new Set() };
      if (!g[k].coaches.includes(c)) { g[k].coaches.push(c); g[k].visit.add(c.slug); }
    }
  }
  return g;
}

/** What one coach publishes, ready for a card. d = coach-data.json entry or null. */
function facts(c, d) {
  const S = H.infoStatic(), own = OWN[c.slug] || {};
  const groups = S.packageGroups(d && d.prices), packs = groups.flatMap(g => g.items).filter(p => p && p.namaPaket && Number(p.harga) > 0);
  const only = d && d.coaches && d.coaches.length === 1 ? d.coaches[0] : null;
  // A team page: each coach's own answers count, the owner's card reads only the owner.
  const people = ((d && d.coaches) || []).filter(p => !own.who || own.who.test(p.name || '')), homes = people.map(p => p.homeVisit).filter(Boolean);
  const towns = [...new Set(people.filter(p => S.okPhoto(p.photo) && String(p.bio || '').trim() && Array.isArray(p.towns)).flatMap(p => p.towns.slice(0, TOWNS_MAX)))];
  const sells = re => packs.some(p => re.test(p.namaPaket + ' ' + (p.deskripsi || '')));
  return { c, name: own.name || c.brand, url: c.infoUrl || `/${c.slug}/`, packs, price: S.priceFact(groups),
    photo: only && S.okPhoto(only.photo) ? only.photo : own.photo || '', headline: only ? String(only.headline || '').trim() : '', rating: only && only.rating && only.rating.avg != null ? only.rating : null,
    towns, woman: !!(only && only.woman), home: homes.length ? homes.includes('ya') : !!own.home || sells(HOME_RE), online: c.online === true || sells(ONLINE_RE) };
}

function card(x, town) {
  const S = H.infoStatic(), pl = x.c.place;
  const sum = [x.price ? (x.price[1] === 'mulai per sesi' ? `<span>Mulai <b>${esc(x.price[0])}</b> / sesi</span>` : `<span>Paket mulai <b>${esc(x.price[0])}</b></span>`) : '',
    x.rating ? `<span>★ ${esc(S.num1(x.rating.avg))} (${x.rating.count} ulasan)</span>` : '', x.home ? `<span>${svg('home')}Ke rumah</span>` : '', x.online ? `<span>${svg('page')}Online</span>` : '', x.woman ? `<span>${svg('check')}Coach wanita</span>` : ''].filter(Boolean).join('');
  const ph = x.photo ? `<img class="c-ph" src="${esc(x.photo)}" alt="${esc(x.name)}" width="72" height="72" loading="lazy" referrerpolicy="no-referrer">`
    : `<span class="c-ph" aria-hidden="true">${esc((x.c.brand.replace(/^coach\s+/i, '').match(/[A-Za-z0-9]/) || ['?'])[0].toUpperCase())}</span>`;
  const show = x.packs.slice(0, 3), more = x.packs.length - show.length;
  return `<li><div class="c-top">${ph}<div><h2>${esc(x.name)}</h2><div class="c-pl">${svg('pin')}<span>${esc((town && x.visit ? `Melatih di ${town}, dari ` : '') + H.plText(pl, ', '))}</span></div></div></div>` +
    (x.headline ? `<p class="mut" style="margin:0">${esc(x.headline)}</p>` : '') + (sum ? `<p class="c-sum">${sum}</p>` : '') +
    (show.length ? `<dl class="pk">${show.map(p => `<div><dt>${esc(p.namaPaket)}</dt><dd>${esc(rp(p.harga))}</dd></div>`).join('')}</dl>` : '') +
    `<a class="btn" href="${esc(x.url)}">${more > 0 ? `Profil dan ${more} paket lain` : 'Lihat profil'}</a></li>`;
}

/** Questions of one city: only the ones this page can answer. */
function cityFaq(city, xs) {
  const q = [], priced = xs.filter(x => x.price), home = xs.filter(x => x.home), net = xs.filter(x => x.online), gyms = xs.filter(x => x.c.place.name && !x.visit), women = xs.filter(x => x.woman);
  if (priced.length) q.push([`Berapa harga personal trainer di ${city}?`, priced.slice(0, 6).map(x => `${x.name}: ${x.price[1] === 'mulai per sesi' ? `mulai ${x.price[0]} per sesi` : `paket mulai ${x.price[0]}`}.`).join(' ') + ' Harga ditentukan tiap coach.']);
  if (home.length) q.push([`Apakah ada personal trainer yang datang ke rumah di ${city}?`, `Ada: ${join(home.map(x => x.name))}. Sepakati alamat dan jamnya dengan coach.`]);
  if (women.length) q.push([`Apakah ada personal trainer wanita di ${city}?`, `Ada: ${join(women.map(x => x.name))}.`]);
  if (net.length) q.push(['Apakah bisa latihan online?', `Bisa, dengan ${join(net.map(x => x.name))}.`]);
  if (gyms.length) q.push([`Di mana latihannya?`, gyms.map(x => `${x.name} di ${x.c.place.name}.`).join(' ')]);
  q.push(['Bagaimana cara mendaftar?', 'Buka profil coach, pilih paket, lalu isi nama dan nomor WhatsApp. Pembayaran langsung ke coach.']);
  return q;
}

const faqHtml = q => `<section class="f-sec"><h2>Tanya jawab</h2><div class="faq">${q.map(x => `<details><summary>${esc(x[0])}</summary><p>${esc(x[1])}</p></details>`).join('')}</div></section>`;

/** One page. crumb: [[href, text] …, text]. */
function page(o) {
  const t = F.TEXT.id, url = o.origin + '/' + o.dir + '/';
  const og = o.share === false ? '' : ['<meta property="og:type" content="website">', '<meta property="og:site_name" content="XNK Coach">', '<meta property="og:locale" content="id_ID">',
    `<meta property="og:title" content="${esc(o.title)}">`, `<meta property="og:description" content="${esc(o.desc)}">`, `<meta property="og:url" content="${url}">`].join('\n') + '\n';
  const last = o.crumb[o.crumb.length - 1];
  return F.head('id', o.title, o.desc, url, og).replace('</head>', () => CSS + '\n' + o.ld.map(ld).join('\n') + '\n</head>') + `
<body>
<header class="top"><div class="wrap">
  <a class="brand" href="/"><img src="/img/logo-64.png" alt="" width="64" height="64">XNK Coach</a>
  <div class="links"><a class="btn ghost" href="/#masuk">Masuk</a></div>
</div></header>
<main>
<section class="f-hero${o.shots ? '' : ' k-hero'}"><div class="wrap">
  <div>
    <nav class="crumb" aria-label="Remah roti">${o.crumb.slice(0, -1).map(x => `<a href="${x[0]}">${esc(x[1])}</a> › `).join('')}<span>${esc(last)}</span></nav>
    <h1>${esc(o.h1)}</h1>
    <p class="lead"${o.cta ? '' : ' style="margin-bottom:0"'}>${esc(o.lead)}</p>
    ${o.cta ? `<div class="cta">${o.cta}</div>` : ''}
  </div>
  ${o.shots || ''}
</div></section>
<div class="wrap">
${o.body}
</div>
</main>
<footer class="foot"><div class="wrap"><span>© XNK Coach</span>${t.foot.map(f => `<a href="${f[0]}">${esc(f[1])}</a>`).join('')}</div></footer>
</body>
</html>
`;
}

const crumbsLd = (O, l) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: l.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x[1], item: O + x[0] })) });

/** City pages. hub = readHub result with sign-ups; data = coach-data.json. */
function kotaFiles(hub, o) {
  const O = o.origin, g = townGroups(hub, o.data), keys = Object.keys(g).sort(), out = {};
  if (!keys.length) return out;
  const label = k => g[k].city + (ALSO[k] ? ` (${ALSO[k]})` : '');
  const links = (l, head) => `<section class="f-sec"><h2>${head}</h2><nav class="more" aria-label="${head}">${l.map(k => `<a href="/personal-trainer/${k}/">${svg('pin')}<span>${esc(label(k))}<br><span class="mut" style="font-weight:400">${g[k].coaches.length} coach</span></span></a>`).join('')}</nav></section>`;
  for (const k of keys) {
    const { city, coaches } = g[k], also = ALSO[k], dir = 'personal-trainer/' + k, n = coaches.length;
    // Coaches with more on their page first; the order is stable otherwise.
    const xs = coaches.map(c => Object.assign(facts(c, o.data && o.data[c.slug]), { visit: g[k].visit.has(c.slug) })), score = x => (x.photo ? 2 : 0) + (x.price ? 2 : 0) + (x.c.infoUrl ? 1 : 0) - (x.visit ? 8 : 0);
    xs.sort((a, b) => score(b) - score(a));
    const has = [xs.some(x => x.price) && 'harga', xs.some(x => x.packs.length) && 'paket', 'profil'].filter(Boolean);
    const places = xs.some(x => x.home) ? (xs.some(x => !x.visit) ? 'di gym atau ke rumah' : 'bisa ke rumah') : '';
    const title = also ? `Personal Trainer ${also} (${city}) · ${n} coach` : `Personal Trainer ${city} · ${n} coach`;
    const desc = `${n} personal trainer di ${city}${also ? ` (${also})` : ''}: ${join(xs.slice(0, 5).map(x => x.name))}. Lihat ${join(has)}, lalu daftar online.`;
    out[dir + '/index.html'] = page({ origin: O, dir, title, desc, h1: also ? `Personal Trainer di ${also}` : `Personal Trainer di ${city}`,
      lead: `${n} personal trainer di ${city}${places ? ', ' + places : ''}. ${n > 1 ? 'Bandingkan' : 'Lihat profilnya'}, lalu daftar langsung ke coach.`,
      crumb: [['/', 'Beranda'], ['/personal-trainer/', 'Personal trainer'], city],
      ld: [{ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Personal Trainer ' + city, url: `${O}/${dir}/`,
        itemListElement: xs.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: x.c.infoUrl || O + x.url, name: x.name })) },
      crumbsLd(O, [['/', 'Beranda'], ['/personal-trainer/', 'Personal trainer'], [`/${dir}/`, city]])],
      body: `<section class="f-sec"><ul class="cs">${xs.map(x => card(x, city)).join('\n')}</ul></section>\n` + faqHtml(cityFaq(also ? also : city, xs)) + (keys.length > 1 ? '\n' + links(keys.filter(x => x !== k), 'Kota lain') : '') });
  }
  out['personal-trainer/index.html'] = page({ origin: O, dir: 'personal-trainer', title: 'Cari Personal Trainer per Kota · XNK Coach',
    desc: `Cari personal trainer di ${join(keys.slice(0, 8).map(label))}${keys.length > 8 ? ', dan kota lain' : ''}. Lihat profil dan harga, lalu daftar online.`,
    h1: 'Cari personal trainer di kota Anda', lead: `${keys.length} kota. Pilih kota untuk melihat coach dan harganya.`, crumb: [['/', 'Beranda'], 'Personal trainer'],
    ld: [{ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Personal Trainer per kota', url: O + '/personal-trainer/',
      itemListElement: keys.map((k, i) => ({ '@type': 'ListItem', position: i + 1, url: `${O}/personal-trainer/${k}/`, name: 'Personal Trainer ' + label(k) })) }, crumbsLd(O, [['/', 'Beranda'], ['/personal-trainer/', 'Personal trainer']])],
    body: links(keys, 'Kota') });
  return out;
}

/** Zan as the maker of the app. Facts only from his own pages (xnkbooking.my.id/tentang/, xnkproduction.web.id). */
const PERSON = { '@type': 'Person', '@id': 'https://xnkbooking.my.id/#coach', name: 'Yandura Jizdan', alternateName: ['Coach Yandura Jizdan', 'Coach Jizdan'],
  url: 'https://xnkcoach.id/' + MAKER + '/', image: 'https://xnkcoach.id/img/yandura-jizdan.jpg', sameAs: ['https://xnkbooking.my.id/tentang/', 'https://www.instagram.com/jiz.dan/'] };
function makerFiles(o) {
  const O = o.origin, trainer = 'https://xnkbooking.my.id/tentang/';
  const years = [['2009', 'Mulai bertanding sebagai atlet pencak silat'], ['2022', 'Pelatih pencak silat, mendirikan XNK sebagai studio video'], ['2025', 'Personal trainer di Purwokerto, membuat XNK Coach'], ['2026', 'XNK Coach dipakai coach lain']];
  const shot = (s, alt) => `<span><img src="/img/${s}.jpg" alt="${esc(alt)}" width="390" height="844"></span>`;
  const more = [[trainer, 'gym', 'Latihan dengan Coach Jizdan'], ['https://www.instagram.com/jiz.dan/', 'image', 'Instagram @jiz.dan'], ['/#fitur', 'grid', 'Fitur XNK Coach'], ['/bantuan/', 'chat', 'Bantuan']];
  return { 'img/yandura-jizdan.jpg': fs.readFileSync(path.join(__dirname, '..', 'site', 'yandura-jizdan.jpg')), [MAKER + '/index.html']: page({ origin: O, dir: MAKER, title: 'Coach Yandura Jizdan, pembuat XNK Coach',
    desc: 'Coach Yandura Jizdan, personal trainer di Purwokerto, membuat XNK Coach: aplikasi untuk jadwal, program latihan, gizi, dan pembayaran klien.',
    h1: 'Coach Yandura Jizdan', lead: 'Pembuat XNK Coach, dan personal trainer di Purwokerto.', crumb: [['/', 'Beranda'], 'Yandura Jizdan'],
    cta: `<a class="btn big" href="/demo/">Coba demo</a><a class="btn ghost big" href="${trainer}">Latihan dengan Coach Jizdan</a>`,
    shots: `<div class="shots">${shot('coach-dashboard', 'Panel XNK Coach untuk personal trainer')}${shot('klien-hari-ini', 'Aplikasi XNK Coach untuk klien')}</div>`,
    ld: [{ '@context': 'https://schema.org', '@type': 'ProfilePage', url: `${O}/${MAKER}/`, name: 'Coach Yandura Jizdan', inLanguage: 'id', isPartOf: { '@id': O + '/#website' },
      mainEntity: Object.assign({}, PERSON, { jobTitle: 'Personal Trainer, pembuat XNK Coach', award: ['Juara nasional pencak silat', 'Juara nasional senam aerobik'], homeLocation: { '@type': 'City', name: 'Purwokerto' }, worksFor: { '@id': O + '/#org' } }) },
    crumbsLd(O, [['/', 'Beranda'], ['/' + MAKER + '/', 'Yandura Jizdan']])],
    body: `<section class="f-sec"><h2>Dibuat oleh coach, untuk coach</h2>
<p class="say">Yandura Jizdan Hasya Husnayain menjadi atlet sejak 2009 sampai kuliah, dan bertanding dari tingkat daerah, nasional, sampai internasional. Ia juara nasional pencak silat dan senam aerobik, pernah melatih pencak silat di UNSOED, dan pernah menjadi head coach Lab Fitness.</p>
<p class="say">Sejak 2025 ia melatih klien personal di Purwokerto, lalu menulis sendiri aplikasi yang ia butuhkan.</p>
<p class="say">Sekarang XNK Coach juga dipakai coach di kota lain untuk jadwal, program latihan, gizi, dan pembayaran klien.</p></section>
<section class="f-sec"><h2>Perjalanan</h2><ol class="years">${years.map(y => `<li><b>${y[0]}</b>${esc(y[1])}</li>`).join('')}</ol></section>
<section class="f-sec"><h2>Lanjut ke</h2><nav class="more" aria-label="Lanjut ke">${more.map(m => `<a href="${m[0]}">${svg(m[1])}${esc(m[2])}</a>`).join('')}</nav></section>` }) };
}

module.exports = { townGroups, page, faqHtml, crumbsLd, kotaFiles, makerFiles, facts, cityFaq, MAKER, PERSON, ALSO };
